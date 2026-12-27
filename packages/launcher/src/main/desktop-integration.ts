import { app, BrowserWindow, nativeImage, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { installedWindowsRoot } from './launcher-updater';

/** What the system shows of this launcher: its icon, its name in the taskbar and its shortcuts. */
export interface DesktopIdentity { instanceId: string; title: string; playerDirectory: string }

const fileTitle = (title: string) => title.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[. ]+$/, '') || 'Launcher';
const cachedIcon = (identity: DesktopIdentity) => path.join(identity.playerDirectory, 'icon.png');
const desktopId = (identity: DesktopIdentity) => `packpanel-${identity.instanceId}`;

export function launcherIcon(identity: DesktopIdentity) {
  for (const file of [cachedIcon(identity), path.join(app.getAppPath(), 'launcher-icon.png')]) {
    const image = nativeImage.createFromPath(file);
    if (!image.isEmpty()) return image;
  }
}

/** A .ico file holding one PNG: enough for shortcuts and the taskbar. */
export function pngToIco(png: Buffer) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
  head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
  head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
  return Buffer.concat([head, png]);
}

/** The program shortcuts must open: it survives updates, unlike the one that is running. */
function windowsTarget(identity: DesktopIdentity) {
  const root = installedWindowsRoot(identity.instanceId, process.execPath);
  const candidates = [root && path.join(root, 'PackPanelStart.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs', 'PackPanel', `${identity.instanceId}-msi`, 'PackPanel.exe')];
  return candidates.find((file): file is string => !!file && fs.existsSync(file)) ?? process.execPath;
}

function windowsIcon(identity: DesktopIdentity) {
  const icon = launcherIcon(identity);
  if (!icon) return process.execPath;
  const file = path.join(identity.playerDirectory, 'icon.ico');
  const content = pngToIco(icon.resize({ width: 256, height: 256, quality: 'best' }).toPNG());
  if (!fs.existsSync(file) || !fs.readFileSync(file).equals(content)) {
    fs.mkdirSync(identity.playerDirectory, { recursive: true });
    fs.writeFileSync(file, content);
  }
  return file;
}

export function applyIdentity(window: BrowserWindow, identity: DesktopIdentity) {
  const icon = launcherIcon(identity);
  if (process.platform === 'win32') {
    if (icon) window.setIcon(icon);
    // Someone who pins the running launcher must get its shortcut, not the inner program.
    window.setAppDetails({
      appId: `com.packpanel.launcher.${identity.instanceId}`, appIconPath: windowsIcon(identity), appIconIndex: 0,
      relaunchCommand: `"${windowsTarget(identity)}"`, relaunchDisplayName: identity.title
    });
  } else if (process.platform === 'linux' && icon) window.setIcon(icon);
}

/** Older installations have no icon of their own: they take the one the panel draws for the pack. */
export async function refreshIcon(identity: DesktopIdentity, address: string) {
  const response = await fetch(address, { redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!response.ok) return false;
  const png = Buffer.from(await response.arrayBuffer());
  if (png.length > 4 * 1024 * 1024 || nativeImage.createFromBuffer(png).isEmpty()) return false;
  const file = cachedIcon(identity);
  if (fs.existsSync(file) && fs.readFileSync(file).equals(png)) return false;
  fs.mkdirSync(identity.playerDirectory, { recursive: true, mode: 0o700 });
  fs.writeFileSync(file + '.tmp', png);
  fs.renameSync(file + '.tmp', file);
  return true;
}

const samePath = (a: string, b: string) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
function windowsShortcuts(identity: DesktopIdentity) {
  const folder = app.getPath('desktop');
  const target = windowsTarget(identity);
  return (fs.existsSync(folder) ? fs.readdirSync(folder) : []).filter(name => name.toLowerCase().endsWith('.lnk')).map(name => path.join(folder, name)).filter(file => {
    try { return samePath(shell.readShortcutLink(file).target, target); }
    catch { return false; }
  });
}

const linuxEntry = (identity: DesktopIdentity) =>
  path.join(process.env.XDG_DATA_HOME || path.join(app.getPath('home'), '.local', 'share'), 'applications', `${desktopId(identity)}.desktop`);

/** `kind` tells the settings page what to offer. Nothing on macOS: the application sits in Applications. */
export function shortcutState(identity: DesktopIdentity): { kind: 'desktop' | 'menu' | null; enabled: boolean } {
  if (process.platform === 'win32') return { kind: 'desktop', enabled: windowsShortcuts(identity).length > 0 };
  if (process.platform === 'linux' && process.env.APPIMAGE) return { kind: 'menu', enabled: fs.existsSync(linuxEntry(identity)) };
  return { kind: null, enabled: false };
}

export function setShortcut(identity: DesktopIdentity, enabled: boolean) {
  const { kind } = shortcutState(identity);
  if (kind === 'desktop') {
    if (!enabled) { for (const file of windowsShortcuts(identity)) fs.unlinkSync(file); return; }
    const target = windowsTarget(identity);
    const saved = shell.writeShortcutLink(path.join(app.getPath('desktop'), `${fileTitle(identity.title)}.lnk`), 'create', {
      target, cwd: path.dirname(target), description: identity.title, icon: windowsIcon(identity), iconIndex: 0,
      appUserModelId: `com.packpanel.launcher.${identity.instanceId}`
    });
    if (!saved) throw new Error('Impossible de créer le raccourci.');
  } else if (kind === 'menu') {
    const entry = linuxEntry(identity);
    if (!enabled) { fs.rmSync(entry, { force: true }); return; }
    const icon = path.join(identity.playerDirectory, 'menu-icon.png');
    fs.mkdirSync(path.dirname(entry), { recursive: true });
    fs.mkdirSync(identity.playerDirectory, { recursive: true });
    const image = launcherIcon(identity);
    if (image) fs.writeFileSync(icon, image.toPNG());
    const command = process.env.APPIMAGE!.replace(/(["\\`$])/g, '\\$1').replace(/%/g, '%%');
    fs.writeFileSync(entry, `[Desktop Entry]\nType=Application\nName=${fileTitle(identity.title)}\nExec="${command}"\nIcon=${icon}\nStartupWMClass=${desktopId(identity)}\nCategories=Game;\n`, { mode: 0o755 });
  }
}

/** Linux only: the menu entry is made once, then follows the file if it moves. Removing it is remembered. */
export function maintainMenuEntry(identity: DesktopIdentity) {
  if (shortcutState(identity).kind !== 'menu') return;
  const marker = path.join(identity.playerDirectory, 'menu-entry');
  if (fs.existsSync(marker) && !fs.existsSync(linuxEntry(identity))) return;
  setShortcut(identity, true);
  fs.writeFileSync(marker, '');
}
