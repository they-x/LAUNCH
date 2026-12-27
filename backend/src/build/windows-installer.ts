import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { NtExecutable, NtExecutableResource, Data, Resource } from 'resedit';
import { appIcon, PackArt, setupPanel, toIco } from './artwork';

const run = promisify(execFile);

/** Gives a Windows program its own icon and name: Explorer, the taskbar and the Task Manager read them from the file. */
export function brandExecutable(program: Buffer, icon: Buffer, title: string, version: string): Buffer {
  const executable = NtExecutable.from(program, { ignoreCert: true });
  const resources = NtExecutableResource.from(executable);
  const [group] = Resource.IconGroupEntry.fromEntries(resources.entries);
  Resource.IconGroupEntry.replaceIconsForResource(resources.entries, group?.id ?? 1, group?.lang ?? 1033, Data.IconFile.from(icon).icons.map(item => item.data));
  const [info] = Resource.VersionInfo.fromEntries(resources.entries);
  if (info) {
    const [major, minor, patch] = version.split('.').map(Number);
    info.setFileVersion(major, minor, patch, 0);
    info.setProductVersion(major, minor, patch, 0);
    for (const language of info.getAllLanguagesForStringValues()) info.setStringValues(language, {
      ProductName: title, FileDescription: title, InternalName: title, OriginalFilename: 'PackPanel.exe', CompanyName: 'LAUNCH', LegalCopyright: 'LAUNCH'
    });
    info.outputToResourceEntries(resources.entries);
  }
  resources.outputResource(executable);
  return Buffer.from(executable.generate());
}

async function folderSize(folder: string): Promise<number> {
  let bytes = 0;
  for (const entry of await fs.promises.readdir(folder, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) bytes += (await fs.promises.stat(path.join(entry.parentPath, entry.name))).size;
  }
  return bytes;
}

/** `work/application` holds the program. `title` is already safe for a file name. */
export async function buildWindowsInstaller(work: string, outputPath: string, pack: { id: string; slug: string; title: string; version: string }, art: PackArt): Promise<void> {
  const icon = await toIco(await appIcon(art));
  const program = path.join(work, 'application', 'PackPanel.exe');
  await fs.promises.writeFile(path.join(work, 'launcher.ico'), icon);
  await fs.promises.writeFile(program, brandExecutable(await fs.promises.readFile(program), icon, pack.title, pack.version));
  for (const scale of [1, 1.25, 1.5, 2]) await fs.promises.writeFile(path.join(work, `panel-${scale * 100}.bmp`), await setupPanel(art, scale));

  const source = path.join(__dirname, '../../src/build');
  await fs.promises.copyFile(path.join(source, 'windows-installer.nsi'), path.join(work, 'installer.nsi'));
  await fs.promises.copyFile(path.join(source, 'windows-starter.nsi'), path.join(work, 'starter.nsi'));
  const bytes = await folderSize(path.join(work, 'application'));
  const [red, green, blue] = [1, 3, 5].map(at => art.accent.slice(at, at + 2));
  // NSIS reads « $ » as the start of a variable and quotes as the end of a text.
  const defines = Object.entries({
    PACK_ID: pack.id, PACK_GUID: pack.id.toUpperCase(), PACK_SLUG: pack.slug, PACK_TITLE: pack.title.replace(/\$/g, '$$$$').replace(/[`']/g, '’'),
    PACK_VERSION: pack.version, PACK_ACCENT: `0x${blue}${green}${red}`, PACK_SIZE: Math.round(bytes / 1e6), PACK_KILOBYTES: Math.round(bytes / 1024)
  }).map(([name, value]) => `-D${name}=${value}`);
  const options = { cwd: work, env: { ...process.env, LC_ALL: 'C.UTF-8' }, timeout: 600_000 };
  for (const script of ['starter.nsi', 'installer.nsi']) {
    await run('makensis', ['-V2', '-INPUTCHARSET', 'UTF8', ...defines, script], options).catch(error => {
      throw new Error((error.stdout + error.stderr).trim() || error.message, { cause: error });
    });
  }
  await fs.promises.rename(path.join(work, 'PackPanelInstaller.exe'), outputPath);
}
