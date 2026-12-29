import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PackSettingsStore } from '../src/main/pack-settings';

const machine = { memoryMb: 32768, threads: 20, card: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 5070 Direct3D11)' };
const described = {
  protocol: 1, start: { 'options.txt': { from: 'config/defaultoptions/options.txt' }, 'config/pack.properties': { text: 'help=ask\n' } },
  sections: [{ id: 'graphics', title: { en: 'Graphics', fr: 'Graphismes' }, settings: [
    { id: 'quality', title: 'Quality', type: 'choice', default: 'ask', read: { file: 'config/pack.properties', key: 'quality', prefix: 'set:' },
      write: [{ file: 'config/pack.properties', key: 'quality', value: 'set:{value}' }],
      choices: [{ value: 'low', title: 'Low', write: [{ file: 'options.txt', key: 'renderDistance', value: '8' }] }, { value: 'high', title: 'High', image: 'pictures/high.png' }],
      advice: [{ value: 'low', memoryBelowMb: 12288 }, { value: 'high', cards: ['rtx 50'] }] },
    { id: 'volume', title: 'Volume', type: 'range', min: 0, max: 1, step: 0.05, unit: '%', default: '1.0', read: { file: 'options.txt', key: 'soundCategory_master' } },
    { id: 'forward', title: 'Forward', type: 'key', default: 'key.keyboard.w', read: { file: 'options.txt', key: 'key_key.forward' } }
  ] }]
};
let directory: string;
const file = (name: string) => path.join(directory, name);
const put = (name: string, text: string) => { fs.mkdirSync(path.dirname(file(name)), { recursive: true }); fs.writeFileSync(file(name), text); };
const get = (name: string) => fs.readFileSync(file(name), 'utf8');
const value = (id: string) => new PackSettingsStore(directory).view(machine).sections[0].settings.find(one => one.id === id)!;
const shown = () => new PackSettingsStore(directory).view(machine).sections.flatMap(section => section.settings.map(one => one.id));
beforeEach(() => {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'pack-settings-'));
  put('launcher-settings.json', JSON.stringify(described));
  put('config/defaultoptions/options.txt', 'version:3955\nmaxFps:260\nsoundCategory_master:0.8\n');
});
afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

describe('Pack settings', () => {
  it('reads what the game would start from before its first launch, and keeps it when writing', () => {
    expect(value('volume')).toMatchObject({ value: '0.8', changed: true });
    new PackSettingsStore(directory).set('volume', '0.5');
    expect(get('options.txt')).toBe('version:3955\nmaxFps:260\nsoundCategory_master:0.5\n');
    new PackSettingsStore(directory).set('quality', 'low');
    expect(get('config/pack.properties')).toBe('help=ask\nquality=set:low\n');
    expect(get('options.txt')).toContain('renderDistance:8\n');
    expect(value('quality').value).toBe('low');
  });

  it('changes one line only, and leaves the default file of the pack alone', () => {
    put('options.txt', 'lang:fr_fr\r\nkey_key.forward:key.keyboard.w\r\nresourcePacks:["a:b"]\r\n');
    new PackSettingsStore(directory).set('forward', 'key.keyboard.z');
    expect(get('options.txt')).toBe('lang:fr_fr\r\nkey_key.forward:key.keyboard.z\r\nresourcePacks:["a:b"]\r\n');
    expect(get('config/defaultoptions/options.txt')).toContain('maxFps:260');
  });

  it('reads a key without the empty modifier the game adds', () => {
    put('options.txt', 'key_key.forward:key.keyboard.w:\n');
    expect(value('forward')).toMatchObject({ value: 'key.keyboard.w', changed: false });
    put('options.txt', 'key_key.forward:key.keyboard.w:ALT\n');
    expect(value('forward').value).toBe('key.keyboard.w:ALT');
  });

  it('takes a nickname or a clean https link as a skin', () => {
    put('launcher-settings.json', JSON.stringify({ protocol: 1, sections: [{ id: 'skin', title: 'Skin', settings: [{ id: 'skin', title: 'Skin', type: 'skin', default: '', image: 'config/skin.png', link: { title: 'Find one', url: 'https://namemc.com' }, read: { file: 'config/skin.properties', key: 'wish' } }] }] }));
    const store = new PackSettingsStore(directory);
    for (const good of ['Notch', 'https://textures.minecraft.net/texture/ab12', '']) { store.set('skin', good); expect(value('skin').value).toBe(good); }
    for (const bad of ['two words', 'http://a.b/c', 'https://a.b/c d', 'https://user@a.b/c', 'https://a.b:8080/c', 'x\nslim=true']) expect(() => store.set('skin', bad)).toThrow();
    expect((value('skin') as { images?: object }).images).toBeUndefined();
    put('config/skin.png', 'picture');
    expect(value('skin')).toMatchObject({ images: { current: expect.stringMatching(/^data:image\/png;base64,/) } });
  });

  it('advises from the machine', () => {
    expect(value('quality').advised).toBe('high');
    expect(new PackSettingsStore(directory).view({ ...machine, memoryMb: 8192 }).sections[0].settings[0].advised).toBe('low');
    expect(new PackSettingsStore(directory).view({ ...machine, card: '' }).sections[0].settings[0].advised).toBeUndefined();
  });

  it('refuses unknown settings and values the pack did not offer', () => {
    const store = new PackSettingsStore(directory);
    for (const [id, wanted] of [['nothing', 'low'], ['quality', 'ultra'], ['volume', '2'], ['volume', '0.5\nlang:xx'], ['forward', 'w']]) expect(() => store.set(id, wanted)).toThrow('Invalid setting');
    expect(fs.existsSync(file('options.txt'))).toBe(false);
  });

  it('puts a damaged file aside without deleting it', () => {
    put('options.txt', '\0\0\0\0');
    const store = new PackSettingsStore(directory);
    expect(store.view(machine).damaged).toEqual(['options.txt']);
    expect(() => store.set('volume', '0.5')).toThrow();
    store.repair();
    expect(store.view(machine)).toMatchObject({ damaged: [], state: 'ready' });
    expect(fs.readdirSync(directory).filter(name => name.startsWith('options.txt.damaged-'))).toHaveLength(1);
    expect(value('volume').value).toBe('0.8');
  });

  it('falls back on the game without a valid description, and never leaves the pack folder', () => {
    for (const bad of ['', '{', JSON.stringify({ ...described, protocol: 2 }), JSON.stringify(described).replaceAll('options.txt', '../options.txt'), JSON.stringify(described).replaceAll('config/pack.properties', 'C:/x.properties')]) {
      put('launcher-settings.json', bad);
      expect(shown()).toEqual(['fps', 'volume']);
    }
  });

  it('gives pictures only when they are there', () => {
    expect(value('quality').images).toBeUndefined();
    put('pictures/high.png', 'x');
    expect(value('quality').images).toEqual({ high: 'data:image/png;base64,eA==' });
  });
});

describe('Game settings, for a pack that describes none', () => {
  const modern = 'version:3955\nenableVsync:false\nfullscreen:true\ngraphicsMode:1\nguiScale:2\nmaxFps:260\nrenderDistance:16\nlang:fr_fr\nkey_key.forward:key.keyboard.w\nkey_key.chat:key.keyboard.t:\nsoundCategory_master:1.0\nsoundCategory_music:0.5\n';
  beforeEach(() => { fs.rmSync(file('launcher-settings.json')); fs.rmSync(file('config/defaultoptions/options.txt')); });

  it('shows what the game wrote and changes one line only', () => {
    put('options.txt', modern);
    expect(shown()).toEqual(['graphics', 'view', 'fps', 'vsync', 'fullscreen', 'volume', 'music', 'language', 'scale', 'key.forward', 'key.chat']);
    new PackSettingsStore(directory).set('view', '8');
    expect(get('options.txt')).toBe(modern.replace('renderDistance:16', 'renderDistance:8'));
    expect(() => new PackSettingsStore(directory).set('view', '99')).toThrow();
  });

  it('waits for the first launch rather than hide the settings the pack starts with', () => {
    expect(new PackSettingsStore(directory).view(machine)).toEqual({ state: 'first-launch', damaged: [], sections: [] });
    expect(() => new PackSettingsStore(directory).set('view', '8')).toThrow();
    expect(fs.existsSync(file('options.txt'))).toBe(false);
  });

  it('starts from the settings of the pack when it brings some', () => {
    for (const from of ['config/defaultoptions/options.txt', 'configureddefaults/options.txt', 'config/yosbr/options.txt']) {
      put(from, modern);
      new PackSettingsStore(directory).set('volume', '0.3');
      expect(get('options.txt')).toBe(modern.replace('master:1.0', 'master:0.3'));
      expect(get(from)).toBe(modern);
      fs.rmSync(file('options.txt')); fs.rmSync(file(from));
    }
  });

  it('leaves out what an old version of the game writes differently', () => {
    put('options.txt', 'version:1343\nrenderDistance:12\nfancyGraphics:true\nlang:en_US\nkey_key.forward:17\nsoundCategory_master:1.0\n');
    expect(shown()).toEqual(['view', 'volume']);
  });

  it('puts a damaged game file aside', () => {
    put('options.txt', 'renderDistance:1\0');
    expect(new PackSettingsStore(directory).view(machine).damaged).toEqual(['options.txt']);
    new PackSettingsStore(directory).repair();
    expect(fs.existsSync(file('options.txt'))).toBe(false);
  });
});
