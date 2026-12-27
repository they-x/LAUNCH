import { app, BrowserWindow, nativeImage, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { addToSteam, isSteamOs, outsideEnvironment, removeFromSteam, steamState } from './steam';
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

/** Linux finds the menu entry of a window, and so its icon, from the name of the program. */
export function nameProgram(identity: DesktopIdentity) {
  if (process.platform !== 'linux') return;
  // The data folder is named after the program too: it must not move.
  app.setPath('userData', app.getPath('userData'));
  app.setName(desktopId(identity));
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
  } else if (process.platform === 'linux' && icon) {
    // X11 drops icons that are too large.
    window.setIcon(icon.resize({ width: 256, height: 256, quality: 'best' }));
  }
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

type ShortcutKind = 'desktop' | 'menu' | 'steam';
export interface Shortcut { kind: ShortcutKind; enabled: boolean }

/** What the settings page can offer here. Nothing on macOS: the application sits in Applications. */
export function shortcuts(identity: DesktopIdentity): Shortcut[] {
  if (process.platform === 'win32') return [{ kind: 'desktop', enabled: windowsShortcuts(identity).length > 0 }];
  if (process.platform !== 'linux' || !process.env.APPIMAGE) return [];
  const steam = steamState(process.env.APPIMAGE);
  return [...steam.available ? [{ kind: 'steam' as const, enabled: steam.enabled }] : [], { kind: 'menu', enabled: fs.existsSync(linuxEntry(identity)) }];
}

function windowsShortcut(identity: DesktopIdentity, enabled: boolean) {
  if (!enabled) { for (const file of windowsShortcuts(identity)) fs.unlinkSync(file); return; }
  const target = windowsTarget(identity);
  const saved = shell.writeShortcutLink(path.join(app.getPath('desktop'), `${fileTitle(identity.title)}.lnk`), 'create', {
    target, cwd: path.dirname(target), description: identity.title, icon: windowsIcon(identity), iconIndex: 0,
    appUserModelId: `com.packpanel.launcher.${identity.instanceId}`
  });
  if (!saved) throw new Error('PACKPANEL_SHORTCUT');
}

function writeMenuEntry(identity: DesktopIdentity, entry: string) {
  const icon = path.join(identity.playerDirectory, 'menu-icon.png');
  fs.mkdirSync(path.dirname(entry), { recursive: true });
  fs.mkdirSync(identity.playerDirectory, { recursive: true });
  const image = launcherIcon(identity);
  if (image) fs.writeFileSync(icon, image.toPNG());
  const command = process.env.APPIMAGE!.replace(/(["\\`$])/g, '\\$1').replace(/%/g, '%%');
  fs.writeFileSync(entry, `[Desktop Entry]\nType=Application\nName=${fileTitle(identity.title)}\nExec="${command}"\nIcon=${icon}\nStartupWMClass=${desktopId(identity)}\nCategories=Game;\n`, { mode: 0o755 });
  return icon;
}

export async function setShortcut(identity: DesktopIdentity, kind: ShortcutKind, enabled: boolean) {
  if (!shortcuts(identity).some(item => item.kind === kind)) throw new Error('PACKPANEL_SHORTCUT');
  if (kind === 'desktop') windowsShortcut(identity, enabled);
  else if (kind === 'menu') {
    if (enabled) writeMenuEntry(identity, linuxEntry(identity));
    else fs.rmSync(linuxEntry(identity), { force: true });
  } else if (enabled) {
    // Steam takes the name, the command and the icon from a menu entry. This one is ours, hidden from the menu.
    const desktopEntry = path.join(identity.playerDirectory, 'steam.desktop');
    const icon = writeMenuEntry(identity, desktopEntry);
    await addToSteam({ name: fileTitle(identity.title), file: process.env.APPIMAGE!, icon, desktopEntry });
  } else removeFromSteam(process.env.APPIMAGE!);
}

/**
 * Linux only. The menu entry is made once, then follows the file. On a Steam Deck the game also joins Steam,
 * since that is where games are opened. Removing either one is remembered.
 */
export async function maintainShortcuts(identity: DesktopIdentity) {
  for (const { kind, enabled } of shortcuts(identity)) {
    if (kind === 'desktop' || (kind === 'steam' && !isSteamOs())) continue;
    const marker = path.join(identity.playerDirectory, `${kind}-entry`);
    if (fs.existsSync(marker) && (!enabled || kind === 'steam')) continue;
    await setShortcut(identity, kind, true);
    fs.writeFileSync(marker, '');
  }
}

/**
 * Linux only. A launcher opened from the downloads folder moves to ~/Applications, so cleaning that folder
 * never breaks the shortcuts. Returns true when the installed copy takes over.
 */
export function settleAppImage(identity: DesktopIdentity, sequence: number): boolean {
  const file = process.env.APPIMAGE;
  if (process.platform !== 'linux' || !file || app.commandLine.hasSwitch('packpanel-native-health')) return false;
  const record = path.join(identity.playerDirectory, 'installed-app.json');
  let installed: { path?: string; sequence?: number } = {};
  try { installed = JSON.parse(fs.readFileSync(record, 'utf8')); }
  catch { /* First start. */ }
  fs.mkdirSync(identity.playerDirectory, { recursive: true, mode: 0o700 });
  const remember = (target: string, number: number) => fs.writeFileSync(record, JSON.stringify({ path: target, sequence: number }));
  const downloads = app.getPath('downloads');
  if (!fs.existsSync(downloads) || path.dirname(fs.realpathSync(file)) !== fs.realpathSync(downloads)) { remember(file, sequence); return false; }

  const known = installed.path && fs.existsSync(installed.path) ? installed.path : undefined;
  const target = known ?? path.join(app.getPath('home'), 'Applications', `${fileTitle(identity.title)}.AppImage`);
  // An older download never replaces a launcher that has updated itself.
  if (!known || sequence >= (installed.sequence ?? 0)) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file, target + '.part');
    fs.chmodSync(target + '.part', 0o755);
    fs.renameSync(target + '.part', target);
    remember(target, sequence);
  }
  spawn(target, process.argv.slice(1).filter(value => value.startsWith('--user-data-dir=')), { detached: true, stdio: 'ignore', env: outsideEnvironment() }).unref();
  return true;
}
