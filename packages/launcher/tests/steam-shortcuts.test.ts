import { describe, expect, it } from 'vitest';
import { addShortcut, findShortcut, readVdf, removeShortcut, shortcutId, writeVdf } from '../src/main/steam-shortcuts';

const game = { name: 'Goobert The Survival', file: '/home/deck/Applications/Goobert The Survival.AppImage', icon: '/home/deck/icon.png' };

describe('Steam shortcuts', () => {
  it('keeps the other games of the person, byte for byte', () => {
    const other = { shortcuts: { 0: { appid: 0xfedcba98, AppName: 'Émulateur', Exe: '"/usr/bin/emu"', Unknown: 'kept', tags: { 0: 'favori' } } } };
    const before = writeVdf(other);
    expect(writeVdf(readVdf(before)).equals(before)).toBe(true);
    const { root, id } = addShortcut(readVdf(before), game);
    const saved = readVdf(writeVdf(root)) as any;
    expect(Object.keys(saved.shortcuts)).toEqual(['0', '1']);
    expect(saved.shortcuts[0]).toEqual(other.shortcuts[0]);
    expect(saved.shortcuts[1]).toMatchObject({ appid: id, AppName: game.name, Exe: `"${game.file}"`, icon: game.icon });
    expect(writeVdf(removeShortcut(saved, game.file)).equals(before)).toBe(true);
  });

  it('adds a game once and starts from an empty library', () => {
    const first = addShortcut({}, game);
    const second = addShortcut(first.root, game);
    expect(second.id).toBe(first.id);
    expect(Object.keys((second.root as any).shortcuts)).toHaveLength(1);
    expect(findShortcut(second.root, '/somewhere/else')).toBeUndefined();
  });

  it('numbers shortcuts like Steam', () => {
    // CRC-32 of « 123456789 » is the reference value cbf43926.
    expect(shortcutId('12345', '6789')).toBe(0xcbf43926);
  });

  it('refuses a damaged file instead of emptying the library', () => {
    expect(() => readVdf(Buffer.from([0, 0x73, 0x68]))).toThrow();
    const whole = writeVdf(addShortcut({}, game).root);
    expect(() => readVdf(whole.subarray(0, -1))).toThrow();
    expect(readVdf(Buffer.alloc(0))).toEqual({});
    expect(() => readVdf(Buffer.from([7, 0x61, 0, 1]))).toThrow();
  });
});
