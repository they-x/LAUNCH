import fs from 'fs';
import os from 'os';
import path from 'path';
import { createHash } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InstanceSynchronizer } from '../src/sync/synchronizer';
import type { InstanceManifestV2 } from '@packpanel/protocol';

describe('Player files and unsafe distribution manifests', () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'packpanel-sync-test-')); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); vi.unstubAllGlobals(); });
  const manifest = (files: any[], cleanupRules: string[] = ['mods']): InstanceManifestV2 => ({ formatVersion: 2, instanceId: '00000000-0000-0000-0000-000000000000', instanceName: 'Test', slug: 'test', minecraftVersion: '1.21.1', loader: { type: 'fabric' }, java: { majorVersion: 21 }, files, protectedPaths: [], cleanupRules, updatedAt: new Date().toISOString() });
  it('preserves unbound keys and excluded mod preferences during updates and cleanup', async () => {
    fs.mkdirSync(path.join(dir, 'config', 'jei'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'options.txt'), 'key_key.ftbultimine:key.keyboard.unknown');
    fs.writeFileSync(path.join(dir, 'config', 'ftbultimine-client.snbt'), '{ shape: "custom" }');
    fs.writeFileSync(path.join(dir, 'config', 'jei', 'bookmarks.ini'), 'player bookmarks');
    const pack = manifest([{ path: 'config/ftbultimine-client.snbt', policy: 'required' }], ['config']);
    pack.protectedPaths = ['config/ftbultimine-client.snbt', 'config/jei/'];
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    await new InstanceSynchronizer(dir).sync(pack);
    expect(fetch).not.toHaveBeenCalled();
    expect(fs.readFileSync(path.join(dir, 'options.txt'), 'utf8')).toContain('key.keyboard.unknown');
    expect(fs.readFileSync(path.join(dir, 'config', 'ftbultimine-client.snbt'), 'utf8')).toBe('{ shape: "custom" }');
    expect(fs.readFileSync(path.join(dir, 'config', 'jei', 'bookmarks.ini'), 'utf8')).toBe('player bookmarks');
  });
  it('says how much room is missing before the first download, and asks nothing when the pack is ready', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const disk = vi.spyOn(fs.promises, 'statfs').mockResolvedValue({ bavail: 1024, bsize: 1024 ** 2 } as any);
    try {
      const pack = manifest([{ path: 'mods/big.jar', policy: 'required', sha1: '0'.repeat(40), size: 2 * 1024 ** 3, url: 'https://example.test/big.jar' }]);
      await expect(new InstanceSynchronizer(dir).sync(pack)).rejects.toThrow('PACKPANEL_DISK_FULL 2.0');
      expect(fetch).not.toHaveBeenCalled();
      disk.mockResolvedValue({ bavail: 0, bsize: 1024 } as any);
      await new InstanceSynchronizer(dir).sync(manifest([]));
    } finally { disk.mockRestore(); }
  });
  it('rejects traversal before making a download or cleanup', async () => {
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    await expect(new InstanceSynchronizer(dir).sync(manifest([{ path: '../escape.txt' }]))).rejects.toThrow();
    await expect(new InstanceSynchronizer(dir).sync(manifest([], ['..']))).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('preserves player saves and options even if the manifest removes its protected paths', async () => {
    fs.mkdirSync(path.join(dir, 'saves', 'world'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'saves', 'world', 'level.dat'), 'world');
    fs.writeFileSync(path.join(dir, 'options.txt'), 'settings');
    await new InstanceSynchronizer(dir).sync(manifest([{ path: 'options.txt' }], ['saves']));
    expect(fs.readFileSync(path.join(dir, 'saves', 'world', 'level.dat'), 'utf8')).toBe('world');
    expect(fs.readFileSync(path.join(dir, 'options.txt'), 'utf8')).toBe('settings');
  });
  it('does not install a disabled optional mod and removes an obsolete required mod', async () => {
    fs.mkdirSync(path.join(dir, 'mods')); fs.writeFileSync(path.join(dir, 'mods', 'obsolete.jar'), 'old');
    await new InstanceSynchronizer(dir).sync(manifest([{ path: 'mods/optional.jar', policy: 'default_off' }]));
    expect(fs.readdirSync(path.join(dir, 'mods'))).toEqual([]);
  });
  it('keeps settings changed on this computer until the pack changes them', async () => {
    const entry = (name: string, bytes: string) => ({ path: name, policy: 'required', url: `https://example.com/${encodeURIComponent(bytes)}`, size: bytes.length, sha1: createHash('sha1').update(bytes).digest('hex') });
    vi.stubGlobal('fetch', vi.fn(async (url: any) => new Response(decodeURIComponent(String(url).split('/').pop()!))));
    const read = (name: string) => fs.readFileSync(path.join(dir, name), 'utf8');
    const write = (name: string, text: string) => fs.writeFileSync(path.join(dir, name), text);
    const first = manifest([entry('config/map.toml', 'pack one'), entry('config/hud.toml', 'same'), entry('mods/core.jar', 'mod')]);
    const synchronizer = new InstanceSynchronizer(dir);
    fs.mkdirSync(path.join(dir, 'config'));
    write('config/map.toml', 'from an older launcher');
    await synchronizer.sync(first);
    expect(read('config/map.toml')).toBe('pack one');
    write('config/map.toml', 'player'); write('config/hud.toml', 'player'); write('mods/core.jar', 'broken');
    await synchronizer.sync(first);
    expect([read('config/map.toml'), read('config/hud.toml'), read('mods/core.jar')]).toEqual(['player', 'player', 'mod']);
    await synchronizer.sync(manifest([entry('config/map.toml', 'pack two'), entry('config/hud.toml', 'same'), entry('mods/core.jar', 'mod')]));
    expect([read('config/map.toml'), read('config/hud.toml')]).toEqual(['pack two', 'player']);
    write('config/hud.toml', ''); write('config/map.toml', '\0\0');
    await synchronizer.sync(manifest([entry('config/map.toml', 'pack two'), entry('config/hud.toml', 'same')]));
    expect([read('config/map.toml'), read('config/hud.toml')]).toEqual(['pack two', 'same']);
  });
  it('gives kept files to a new player once and never replaces them', async () => {
    const entry = (name: string, bytes: string) => ({ path: name, policy: 'required', url: `https://example.com/${bytes}`, size: bytes.length, sha1: createHash('sha1').update(bytes).digest('hex') });
    let offline = true;
    vi.stubGlobal('fetch', vi.fn(async (url: any) => { if (offline && String(url).endsWith('pad')) return new Response('', { status: 404 }); return new Response(String(url).split('/').pop()!); }));
    const pack = manifest([entry('mods/core.jar', 'mod'), entry('config/pad.json', 'pad')]);
    pack.protectedPaths = ['config/pad.json'];
    const pad = path.join(dir, 'config', 'pad.json');
    const synchronizer = new InstanceSynchronizer(dir);
    await expect(synchronizer.sync(pack)).rejects.toThrow();
    offline = false;
    await synchronizer.sync(pack);
    expect(fs.readFileSync(pad, 'utf8')).toBe('pad');
    fs.writeFileSync(pad, 'mine');
    await synchronizer.sync(pack);
    expect(fs.readFileSync(pad, 'utf8')).toBe('mine');
    fs.rmSync(pad);
    await synchronizer.sync(pack);
    expect(fs.existsSync(pad)).toBe(false);
  });
  it('does not bring kept files back to a player installed by an older launcher', async () => {
    fs.mkdirSync(path.join(dir, 'mods')); fs.writeFileSync(path.join(dir, 'mods', 'core.jar'), 'mod');
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    await new InstanceSynchronizer(dir).sync(manifest([{ path: 'mods/core.jar', policy: 'required', url: 'https://example.com/mod', size: 3, sha1: createHash('sha1').update('mod').digest('hex') }, { path: 'saves/world/level.dat', policy: 'required', url: 'https://example.com/world', size: 5, sha1: 'a'.repeat(40) }]));
    expect(fetch).not.toHaveBeenCalled();
  });
  it('applies explicit optional choices without touching protected player files', async () => {
    const bytes = 'fixture';
    const sha1 = createHash('sha1').update(bytes).digest('hex');
    const optional = { path: 'mods/optional.jar', policy: 'optional', url: 'https://example.com/mod.jar', size: bytes.length, sha1 };
    const player = { ...optional, path: 'options.txt' };
    const pack = manifest([optional, player]);
    const synchronizer = new InstanceSynchronizer(dir);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(bytes)));
    fs.writeFileSync(path.join(dir, 'options.txt'), 'my settings');
    expect(synchronizer.listOptionalFiles(pack)).toEqual([{ path: optional.path, enabled: false }]);
    await synchronizer.sync(pack, undefined, 4, { optionalFiles: { [optional.path]: true } });
    expect(fs.readFileSync(path.join(dir, optional.path), 'utf8')).toBe(bytes);
    await synchronizer.sync(pack, undefined, 4, { optionalFiles: { [optional.path]: false, [player.path]: false } });
    expect(fs.existsSync(path.join(dir, optional.path))).toBe(false);
    expect(fs.readFileSync(path.join(dir, 'options.txt'), 'utf8')).toBe('my settings');
  });
  it('cancels all pack transfers and leaves player files intact', async () => {
    const files = ['a.jar', 'b.jar'].map(name => ({ path: 'mods/' + name, policy: 'required',
      url: 'https://example.com/' + name, size: 3, sha1: '0'.repeat(40) }));
    const controller = new AbortController();
    const stopped: string[] = [];
    const fetch = vi.fn((url: string, options: RequestInit) => new Promise<Response>((_resolve, reject) => {
      options.signal!.addEventListener('abort', () => { stopped.push(url); reject(options.signal!.reason); }, { once: true });
      if (fetch.mock.calls.length === 2) queueMicrotask(() => controller.abort(new Error('cancelled')));
    }));
    vi.stubGlobal('fetch', fetch);
    fs.mkdirSync(path.join(dir, 'mods'));
    fs.writeFileSync(path.join(dir, 'mods', 'old.jar'), 'original');
    await expect(new InstanceSynchronizer(dir).sync(manifest(files), undefined, 4, { signal: controller.signal })).rejects.toThrow('cancelled');
    expect(stopped).toHaveLength(2);
    expect(fs.readdirSync(path.join(dir, 'mods'))).toEqual(['old.jar']);
  });
});
