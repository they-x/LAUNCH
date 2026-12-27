import { app } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { addShortcut, field, findShortcut, readVdf, removeShortcut, writeVdf, type VdfMap } from './steam-shortcuts';

export interface SteamGame { name: string; file: string; icon: string; desktopEntry: string }

/** Steam's own mode, full screen and without a desktop: on a Steam Deck, or in Big Picture under gamescope. */
export const inGameMode = process.platform === 'linux' && (process.env.SteamGamepadUI === '1' || process.env.XDG_CURRENT_DESKTOP === 'gamescope');

export function isSteamOs() {
  try { return /^ID(_LIKE)?=.*\b(steamos)\b/m.test(fs.readFileSync('/etc/os-release', 'utf8')); }
  catch { return false; }
}

function steamRoot() {
  const home = app.getPath('home');
  return ['.local/share/Steam', '.steam/steam', '.steam/debian-installation', '.var/app/com.valvesoftware.Steam/.local/share/Steam']
    .map(folder => path.join(home, folder)).find(folder => fs.existsSync(path.join(folder, 'userdata')));
}

/** Configuration folders of the accounts used on this computer, the latest first. */
function accounts(root: string) {
  const users = path.join(root, 'userdata');
  const used = (folder: string) => {
    try { return fs.statSync(path.join(folder, 'localconfig.vdf')).mtimeMs; }
    catch { return 0; }
  };
  return fs.readdirSync(users).filter(name => /^[1-9]\d*$/.test(name)).map(name => path.join(users, name, 'config'))
    .filter(folder => fs.existsSync(folder)).sort((a, b) => used(b) - used(a));
}

function steamRunning() {
  try {
    const pid = fs.readFileSync(path.join(app.getPath('home'), '.steam', 'steam.pid'), 'utf8').trim();
    return /^\d+$/.test(pid) && fs.readFileSync(`/proc/${pid}/comm`, 'utf8').trim() === 'steam';
  } catch { return false; }
}

const load = (config: string): VdfMap => {
  const file = path.join(config, 'shortcuts.vdf');
  return fs.existsSync(file) ? readVdf(fs.readFileSync(file)) : {};
};
function save(config: string, root: VdfMap) {
  const file = path.join(config, 'shortcuts.vdf');
  // The person's other games are in this file: a copy stays beside it.
  if (fs.existsSync(file)) fs.copyFileSync(file, file + '.launch-backup');
  fs.writeFileSync(file + '.tmp', writeVdf(root));
  fs.renameSync(file + '.tmp', file);
}

/** Cover, banner, hero, logo and icon, prepared with the installer. */
function dress(config: string, id: number) {
  const source = path.join(app.getAppPath(), 'steam');
  if (!fs.existsSync(source)) return;
  const grid = path.join(config, 'grid');
  fs.mkdirSync(grid, { recursive: true });
  for (const [from, to] of [['cover.jpg', 'p.jpg'], ['banner.jpg', '.jpg'], ['hero.jpg', '_hero.jpg'], ['logo.png', '_logo.png'], ['icon.png', '_icon.png']]) {
    fs.writeFileSync(path.join(grid, id + to), fs.readFileSync(path.join(source, from)));
  }
  fs.writeFileSync(path.join(grid, `${id}.json`), JSON.stringify({ nVersion: 1, logoPosition: { pinnedPosition: 'BottomLeft', nWidthPct: 42, nHeightPct: 60 } }));
}

export function steamState(file: string): { available: boolean; enabled: boolean } {
  try {
    const root = steamRoot();
    const configs = root ? accounts(root) : [];
    return { available: configs.length > 0, enabled: configs.some(config => findShortcut(load(config), file)) };
  } catch { return { available: false, enabled: false }; }
}

export async function addToSteam(game: SteamGame) {
  const root = steamRoot();
  const configs = root ? accounts(root) : [];
  if (!configs.length) throw new Error('PACKPANEL_STEAM_MISSING');
  if (!steamRunning()) {
    const added = addShortcut(load(configs[0]), game);
    save(configs[0], added.root);
    dress(configs[0], added.id);
    return;
  }
  // Steam rewrites its file when it closes, so a running Steam must add the game itself.
  // This is what « Add to Steam » does on a Steam Deck.
  if (!steamState(game.file).enabled) {
    fs.writeFileSync('/tmp/addnonsteamgamefile', '');
    const flatpak = root!.includes('com.valvesoftware.Steam');
    const link = `steam://addnonsteamgame/${encodeURIComponent(game.desktopEntry)}`;
    const child = flatpak ? spawn('flatpak', ['run', 'com.valvesoftware.Steam', link], { detached: true, stdio: 'ignore', env: outsideEnvironment() })
      : spawn('steam', [link], { detached: true, stdio: 'ignore', env: outsideEnvironment() });
    child.on('error', () => { /* Seen below: the entry never appears. */ });
    child.unref();
  }
  for (let attempt = 0; attempt < 40; attempt++) {
    for (const config of configs) {
      let entry;
      try { entry = findShortcut(load(config), game.file); }
      catch { /* Steam is writing the file. */ }
      if (entry) { dress(config, Number(field(entry, 'appid'))); return; }
    }
    await delay(500);
  }
  throw new Error('PACKPANEL_STEAM_FAILED');
}

export function removeFromSteam(file: string) {
  if (steamRunning()) throw new Error('PACKPANEL_STEAM_OPEN');
  const root = steamRoot();
  for (const config of root ? accounts(root) : []) {
    const known = load(config);
    const entry = findShortcut(known, file);
    if (!entry) continue;
    const id = Number(field(entry, 'appid'));
    save(config, removeShortcut(known, file));
    for (const suffix of ['p.jpg', '.jpg', '_hero.jpg', '_logo.png', '_icon.png', '.json']) fs.rmSync(path.join(config, 'grid', id + suffix), { force: true });
  }
}

/** Programs started from an AppImage must not believe they live inside it. */
export function outsideEnvironment() {
  const env = { ...process.env };
  for (const key of ['APPIMAGE', 'APPDIR', 'ARGV0', 'OWD', 'CHROME_DESKTOP']) delete env[key];
  return env;
}

export function openSteamKeyboard() {
  if (!inGameMode) return;
  const child = spawn('steam', ['steam://open/keyboard'], { detached: true, stdio: 'ignore', env: outsideEnvironment() });
  child.on('error', () => { /* Steam + X still opens it. */ });
  child.unref();
}
