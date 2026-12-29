import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GAME_OPTIONS, GAME_SETTINGS, STARTING_OPTIONS, understood } from './game-settings';
import { PACK_SETTINGS_FILE, PackSettingsSchema, type PackSetting, type PackSettings } from '@packpanel/protocol/pack-settings';

const MAX_FILE = 512 * 1024;
const MAX_IMAGE = 1024 * 1024;
const TYPES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

export interface Machine { memoryMb: number; threads: number; card: string }
export type SettingView = PackSetting & { value: string; changed: boolean; advised?: string; images?: Record<string, string> };
export interface PackSettingsView {
  /** `first-launch` until the game has written its settings, when the pack brings none. */
  state: 'first-launch' | 'ready';
  /** Files that cannot be read any more, usually after the computer lost power. */
  damaged: string[];
  sections: Array<{ id: string; title: PackSettings['sections'][number]['title']; settings: SettingView[] }>;
}

/** Reads and writes the few game settings described by the pack. Everything else in those files is kept as it is. */
export class PackSettingsStore {
  constructor(private readonly directory: string) {}

  /** What the pack describes, otherwise the settings of Minecraft itself. */
  private described(): PackSettings | null {
    try { return PackSettingsSchema.parse(JSON.parse(this.text(PACK_SETTINGS_FILE) ?? '')); }
    catch { return this.game(); }
  }

  /** Only what the game or the pack has already written: a file made up here would hide the settings the pack starts with. */
  private game(): PackSettings | null {
    const from = STARTING_OPTIONS.find(name => { try { return this.text(name) !== undefined; } catch { return false; } });
    const start = from ? { [GAME_OPTIONS]: { from } } : undefined;
    let text: string;
    try { text = this.current(GAME_OPTIONS, start); }
    catch { return { ...GAME_SETTINGS, start }; }
    const sections = GAME_SETTINGS.sections
      .map(section => ({ ...section, settings: section.settings.filter(one => understood(one, valueOf(text, GAME_OPTIONS, one.read.key))) }))
      .filter(section => section.settings.length);
    return sections.length ? { ...GAME_SETTINGS, start, sections } : null;
  }

  /** A path from the pack never leaves its folder, not even through a link. */
  private locate(name: string) {
    const target = path.join(this.directory, name);
    for (let at = target; at !== path.dirname(this.directory) && at.length >= this.directory.length; at = path.dirname(at)) {
      if (fs.lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink() && at !== this.directory) throw new Error('Invalid settings path');
    }
    return target;
  }

  /** Undefined when missing. */
  private text(name: string): string | undefined {
    const target = this.locate(name);
    const stat = fs.lstatSync(target, { throwIfNoEntry: false });
    if (!stat) return undefined;
    if (!stat.isFile() || stat.size > MAX_FILE) throw new Error('Invalid settings file');
    const text = fs.readFileSync(target, 'utf8');
    if (text.includes('\0')) throw new Error('Damaged settings file');
    return text;
  }

  /** What the game would start from. */
  private current(name: string, start: PackSettings['start']) {
    const text = this.text(name);
    if (text !== undefined) return text;
    const first = start?.[name];
    return !first ? '' : 'text' in first ? first.text : this.text(first.from) ?? '';
  }

  private write(name: string, text: string) {
    const target = this.locate(name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temporary = path.join(path.dirname(target), `.packpanel-${randomBytes(12).toString('hex')}`);
    try {
      fs.writeFileSync(temporary, text, { flag: 'wx' });
      fs.renameSync(temporary, target);
    } finally { fs.rmSync(temporary, { force: true }); }
  }

  view(machine: Machine): PackSettingsView {
    const described = this.described();
    if (!described) return { state: 'first-launch', damaged: [], sections: [] };
    const files = new Map<string, string>(), damaged = new Set<string>();
    const read = (name: string) => {
      if (!files.has(name)) {
        try { files.set(name, this.current(name, described.start)); }
        catch { files.set(name, ''); damaged.add(name); }
      }
      return files.get(name)!;
    };
    const sections = described.sections.map(section => ({
      id: section.id, title: section.title, settings: section.settings.map((one): SettingView => {
        let value = valueOf(read(one.read.file), one.read.file, one.read.key) ?? one.default;
        if (one.read.prefix && value.startsWith(one.read.prefix)) value = value.slice(one.read.prefix.length);
        // The game also notes a modifier after the key, empty most of the time.
        if (one.type === 'key') value = value.replace(/:$/, '');
        const seen: SettingView = { ...one, value, changed: value !== one.default };
        if (one.type === 'choice') {
          seen.advised = one.advice?.find(rule => suits(rule, machine))?.value;
          const images = Object.fromEntries(one.choices.flatMap(choice => {
            const image = choice.image && this.image(choice.image);
            return image ? [[choice.value, image]] : [];
          }));
          if (Object.keys(images).length) seen.images = images;
        }
        if (one.type === 'skin') {
          const image = one.image && this.image(one.image);
          if (image) seen.images = { current: image };
        }
        return seen;
      })
    }));
    return { state: 'ready', damaged: [...damaged], sections };
  }

  private image(name: string) {
    try {
      const target = this.locate(name), stat = fs.lstatSync(target);
      if (!stat.isFile() || stat.size > MAX_IMAGE) return undefined;
      return `data:${TYPES[name.split('.').pop()!]};base64,${fs.readFileSync(target).toString('base64')}`;
    } catch { return undefined; }
  }

  set(id: string, value: string) {
    const described = this.described();
    const one = described?.sections.flatMap(section => section.settings).find(each => each.id === id);
    if (!described || !one || !accepts(one, value)) throw new Error('Invalid setting');
    const lines = [...(one.write ?? [{ file: one.read.file, key: one.read.key }])];
    if (one.type === 'choice') lines.push(...one.choices.find(choice => choice.value === value)?.write ?? []);
    const files = new Map<string, string>();
    for (const each of lines) {
      const text = files.get(each.file) ?? this.current(each.file, described.start);
      files.set(each.file, changed(text, each.file, each.key, (each.value ?? '{value}').replaceAll('{value}', () => value)));
    }
    for (const [name, text] of files) this.write(name, text);
  }

  /** Puts damaged files aside, never deletes them. The game writes new ones. */
  repair() {
    const described = this.described();
    if (!described) return;
    const names = new Set(described.sections.flatMap(section => section.settings.flatMap(one => [one.read.file, ...(one.write ?? []).map(each => each.file)])));
    for (const name of names) {
      try { this.text(name); }
      catch {
        const target = this.locate(name);
        if (!fs.lstatSync(target).isFile()) continue;
        fs.renameSync(target, `${target}.damaged-${randomBytes(4).toString('hex')}`);
      }
    }
  }
}

const separator = (file: string) => file.endsWith('.properties') ? '=' : ':';

/** The last line wins, as it does in the game. */
export function valueOf(text: string, file: string, key: string): string | undefined {
  let found: string | undefined;
  for (const line of text.split(/\r?\n/)) {
    const at = line.indexOf(separator(file));
    if (at > 0 && line.slice(0, at).trim() === key) found = line.slice(at + 1).trim();
  }
  return found;
}

export function changed(text: string, file: string, key: string, value: string) {
  const end = text.includes('\r\n') ? '\r\n' : '\n', lines = text === '' ? [] : text.replace(/\r?\n$/, '').split(/\r?\n/);
  let done = false;
  const out = lines.flatMap(line => {
    const at = line.indexOf(separator(file));
    if (at <= 0 || line.slice(0, at).trim() !== key) return [line];
    if (done) return [];
    done = true;
    return [key + separator(file) + value];
  });
  if (!done) out.push(key + separator(file) + value);
  return out.join(end) + end;
}

function accepts(one: PackSetting, value: string) {
  if (one.type === 'choice') return one.choices.some(choice => choice.value === value);
  if (one.type === 'key') return /^key\.(keyboard|mouse)\.[a-z0-9.]{1,30}$/.test(value);
  // The server decides which sites it accepts, this only keeps the line clean.
  if (one.type === 'skin') return /^(\w{0,16}|https:\/\/[\w.-]+\/[\w./?=&%~+-]{1,180})$/.test(value);
  const number = Number(value);
  return /^-?\d+(\.\d+)?$/.test(value) && number >= one.min && number <= one.max;
}

function suits(rule: NonNullable<Extract<PackSetting, { type: 'choice' }>['advice']>[number], { memoryMb, threads, card }: Machine) {
  const name = card.toLowerCase();
  return !(rule.memoryBelowMb && memoryMb >= rule.memoryBelowMb) && !(rule.memoryFromMb && memoryMb < rule.memoryFromMb)
    && !(rule.threadsAtMost && threads > rule.threadsAtMost) && !(rule.threadsFrom && threads < rule.threadsFrom)
    && !(rule.cards && !rule.cards.some(part => name.includes(part.toLowerCase())));
}
