import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { text } from 'node:stream/consumers';
import sharp from 'sharp';
import { openPromise } from 'yauzl';
import { appIcon, dmgBackground, PackArt, steamArt, toIcns } from './artwork';
import { finderLayout } from './dmg-layout';
import { buildWindowsInstaller } from './windows-installer';

const run = promisify(execFile);
export type PlayerPlatform = 'windows' | 'linux' | 'macos';
export const playerExtensions = { windows: '.exe', linux: '.AppImage', macos: '.dmg', 'macos-arm64': '.dmg' } as const;
const appImageRuntime = '/usr/local/share/packpanel/appimage-runtime';

async function unpackRuntime(zipPath: string, platform: PlayerPlatform, root: string) {
  const zip = await openPromise(zipPath, { lazyEntries: true });
  const prefix = platform + '/';
  try {
    for await (const entry of zip.eachEntry()) {
      if (!entry.fileName.startsWith(prefix) || entry.fileName.endsWith('/')) continue;
      const relative = entry.fileName.slice(prefix.length);
      if (relative.startsWith('run-launcher.')) continue;
      const destination = path.resolve(root, platform === 'windows' && relative === 'electron.exe' ? 'PackPanel.exe' : relative);
      if (!destination.startsWith(root + path.sep)) throw new Error('Invalid desktop runtime path');
      const mode = entry.externalFileAttributes >>> 16;
      await fs.promises.mkdir(path.dirname(destination), { recursive: true });
      const stream = await zip.openReadStreamPromise(entry);
      if ((mode & 0xf000) === 0xa000) {
        const link = await text(stream);
        if (platform !== 'macos' || path.isAbsolute(link) || !path.resolve(path.dirname(destination), link).startsWith(root + path.sep)) {
          throw new Error('Invalid desktop runtime symlink');
        }
        await fs.promises.symlink(link, destination);
      } else {
        await pipeline(stream, fs.createWriteStream(destination, { flags: 'wx', mode: mode & 0o777 || 0o644 }));
      }
    }
  } finally { zip.close(); }
}

interface Pack {
  id: string;
  slug: string;
  title: string;
  version: string;
}

/** The pack's name, without what file systems refuse. */
export const fileTitle = (title: string) =>
  title.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '') || 'Launcher';

const xml = (value: string) => value.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[char]!);

async function buildAppImage(work: string, root: string, output: string, pack: Pack, art: PackArt) {
  await fs.promises.writeFile(path.join(root, 'AppRun'),
    '#!/bin/sh\nset -eu\nDIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)\n' +
    // The window belongs to its menu entry, so the dock shows the pack's icon.
    `export CHROME_DESKTOP=packpanel-${pack.id}.desktop\nexec "$DIR/electron" --class=packpanel-${pack.id} "$@"\n`, { mode: 0o755 });
  await fs.promises.writeFile(path.join(root, 'packpanel.desktop'),
    `[Desktop Entry]\nName=${fileTitle(pack.title)}\nType=Application\nExec=AppRun\nIcon=packpanel\nStartupWMClass=packpanel-${pack.id}\nCategories=Game;\n`);
  await fs.promises.writeFile(path.join(root, 'packpanel.png'), await sharp(await appIcon(art)).resize(512).png({ compressionLevel: 9 }).toBuffer());
  const steam = path.join(root, 'resources', 'app', 'steam');
  await fs.promises.mkdir(steam);
  for (const [name, image] of Object.entries(await steamArt(art))) await fs.promises.writeFile(path.join(steam, name), image);
  await fs.promises.symlink('packpanel.png', path.join(root, '.DirIcon'));
  const squashfs = path.join(work, 'payload.squashfs');
  await run('mksquashfs', [root, squashfs, '-noappend', '-all-root', '-comp', 'gzip', '-processors', '2', '-quiet'], { timeout: 300_000 });
  await fs.promises.copyFile(appImageRuntime, output, fs.constants.COPYFILE_EXCL);
  await pipeline(fs.createReadStream(squashfs), fs.createWriteStream(output, { flags: 'a' }));
  await fs.promises.chmod(output, 0o755);
}

/** A disk with the application, a shortcut to Applications and the pack's picture behind them. */
async function buildDmg(root: string, output: string, pack: Pack, art: PackArt) {
  const name = fileTitle(pack.title);
  const bundle = path.join(root, `${name}.app`);
  await fs.promises.rename(path.join(root, 'Electron.app'), bundle);
  const resources = path.join(bundle, 'Contents', 'Resources');
  await fs.promises.writeFile(path.join(resources, 'electron.icns'), await toIcns(await appIcon(art, 'macos')));
  // Electron's licences go inside the application: the disk shows nothing but the two icons.
  for (const file of ['LICENSE', 'LICENSES.chromium.html']) await fs.promises.rename(path.join(root, file), path.join(resources, file));
  await fs.promises.rm(path.join(root, 'version'), { force: true });
  const info = path.join(bundle, 'Contents', 'Info.plist');
  const plist = await fs.promises.readFile(info, 'utf8');
  // The program inside keeps its name: installed launchers restart it by its path after an update.
  await fs.promises.writeFile(info, plist
    .replace(/(<key>CFBundle(?:DisplayName|Name)<\/key>\s*<string>)Electron(<\/string>)/g, (_, before, after) => before + xml(name) + after)
    .replace('<string>com.github.Electron</string>', `<string>com.packpanel.launcher.${pack.id}</string>`));
  const frameworks = path.join(bundle, 'Contents', 'Frameworks');
  for (const helper of await fs.promises.readdir(frameworks)) {
    if (!/^Electron Helper(?: \(GPU\)| \(Plugin\)| \(Renderer\))?\.app$/.test(helper)) continue;
    const contents = path.join(frameworks, helper, 'Contents');
    const executable = helper.slice(0, -4);
    await fs.promises.access(path.join(contents, 'MacOS', executable), fs.constants.X_OK);
    const helperInfo = path.join(contents, 'Info.plist');
    const helperPlist = await fs.promises.readFile(helperInfo, 'utf8');
    // Electron's upstream helper plists omit CFBundleExecutable. The signer needs it to seal each helper.
    if (!helperPlist.includes('<key>CFBundleExecutable</key>')) {
      await fs.promises.writeFile(helperInfo, helperPlist.replace('<dict>',
        `<dict>\n\t<key>CFBundleExecutable</key>\n\t<string>${executable}</string>`));
    }
  }
  await run('rcodesign', ['sign', bundle], { timeout: 300_000, maxBuffer: 4 * 1024 * 1024 });
  await fs.promises.symlink('/Applications', path.join(root, 'Applications'));
  await fs.promises.mkdir(path.join(root, '.background'));
  await fs.promises.writeFile(path.join(root, '.background', 'background.png'), await dmgBackground(art));
  await fs.promises.writeFile(path.join(root, '.DS_Store'), finderLayout(name, `${name}.app`));
  await run('packpanel-dmg', [root, output, name], { timeout: 300_000 });
}

export async function buildPlayerPackage(zip: string, output: string, platform: PlayerPlatform, pack: Pack, art: PackArt) {
  if (!/^[a-f0-9-]{36}$/.test(pack.id) || !/^[a-z0-9_-]{1,64}$/.test(pack.slug) ||
      !/^1\.0\.\d{1,5}$/.test(pack.version) || Number(pack.version.split('.')[2]) > 65535) {
    throw new Error('Invalid launcher package identifier or version');
  }
  const work = await fs.promises.mkdtemp(path.join(path.dirname(output), '.package-'));
  const root = path.join(work, 'application');
  try {
    await unpackRuntime(zip, platform, root);
    if (platform === 'windows') await buildWindowsInstaller(work, output, { ...pack, title: fileTitle(pack.title) }, art);
    else if (platform === 'linux') await buildAppImage(work, root, output, pack, art);
    else await buildDmg(root, output, pack, art);
  } catch (error: any) {
    throw new Error(`Package ${platform}: ${error.stderr?.trim() || error.message}`, { cause: error });
  } finally {
    await fs.promises.rm(work, { recursive: true, force: true });
  }
}
