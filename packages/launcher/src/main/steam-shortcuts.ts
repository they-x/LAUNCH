/*
 * Steam keeps the games added by hand in userdata/<account>/config/shortcuts.vdf, a small binary tree,
 * and their pictures beside it, in grid/, named after the number of the shortcut.
 */
export type VdfValue = string | number | VdfMap;
export interface VdfMap { [key: string]: VdfValue }

export function readVdf(data: Buffer): VdfMap {
  let at = 0;
  const text = () => {
    const end = data.indexOf(0, at);
    if (end < 0) throw new Error('Invalid Steam shortcuts file');
    const value = data.toString('utf8', at, end);
    at = end + 1;
    return value;
  };
  const map = (): VdfMap => {
    const result: VdfMap = {};
    while (at < data.length) {
      const type = data[at++];
      if (type === 8) return result;
      const key = text();
      if (type === 0) result[key] = map();
      else if (type === 1) result[key] = text();
      else if (type === 2) { result[key] = data.readUInt32LE(at); at += 4; }
      else throw new Error('Unknown value in the Steam shortcuts file');
    }
    // A file cut short would silently drop games.
    throw new Error('Incomplete Steam shortcuts file');
  };
  return data.length ? map() : {};
}

export function writeVdf(root: VdfMap): Buffer {
  const parts: Buffer[] = [];
  const name = (type: number, key: string) => parts.push(Buffer.from([type]), Buffer.from(key + '\0', 'utf8'));
  const map = (value: VdfMap) => {
    for (const [key, item] of Object.entries(value)) {
      if (typeof item === 'string') { name(1, key); parts.push(Buffer.from(item + '\0', 'utf8')); }
      else if (typeof item === 'number') { name(2, key); const number = Buffer.alloc(4); number.writeUInt32LE(item >>> 0); parts.push(number); }
      else { name(0, key); map(item); }
    }
    parts.push(Buffer.from([8]));
  };
  map(root);
  return Buffer.concat(parts);
}

function crc32(data: Buffer) {
  let crc = ~0;
  for (const byte of data) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = crc >>> 1 ^ (crc & 1 ? 0xedb88320 : 0); }
  return ~crc >>> 0;
}

/** Steam itself numbers a shortcut from its program and its name. */
export const shortcutId = (exe: string, name: string) => (crc32(Buffer.from(exe + name, 'utf8')) | 0x80000000) >>> 0;

// Steam changed the case of these keys over the years.
export const field = (entry: VdfMap, key: string) => Object.entries(entry).find(([name]) => name.toLowerCase() === key.toLowerCase())?.[1];
const shortcuts = (root: VdfMap) => {
  const list = field(root, 'shortcuts');
  return list && typeof list === 'object' ? Object.values(list).filter((item): item is VdfMap => typeof item === 'object') : [];
};

/** The entry that opens this file, whatever its name in Steam. */
export function findShortcut(root: VdfMap, file: string) {
  return shortcuts(root).find(entry => String(field(entry, 'exe') ?? '').includes(file));
}

export function addShortcut(root: VdfMap, game: { name: string; file: string; icon: string }): { root: VdfMap; id: number } {
  const known = findShortcut(root, game.file);
  if (known) return { root, id: Number(field(known, 'appid')) };
  const exe = `"${game.file}"`;
  const id = shortcutId(exe, game.name);
  const entry: VdfMap = {
    appid: id, AppName: game.name, Exe: exe, StartDir: `"${game.file.slice(0, game.file.lastIndexOf('/') + 1)}"`, icon: game.icon,
    ShortcutPath: '', LaunchOptions: '', IsHidden: 0, AllowDesktopConfig: 1, AllowOverlay: 1, OpenVR: 0,
    Devkit: 0, DevkitGameID: '', DevkitOverrideAppID: 0, LastPlayTime: 0, FlatpakAppID: '', tags: {}
  };
  return { root: { shortcuts: Object.fromEntries([...shortcuts(root), entry].map((item, index) => [String(index), item])) }, id };
}

export function removeShortcut(root: VdfMap, file: string): VdfMap {
  const gone = findShortcut(root, file);
  return { shortcuts: Object.fromEntries(shortcuts(root).filter(item => item !== gone).map((item, index) => [String(index), item])) };
}
