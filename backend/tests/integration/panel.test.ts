import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { Client, utils } from 'ssh2';
import type { ConnectConfig, SFTPWrapper } from 'ssh2';
import AdmZip from 'adm-zip';
import pg from 'pg';

/**
 * Drives a running panel over HTTP and SFTP.
 * PACKPANEL_TEST_URL=http://127.0.0.1:3000 PACKPANEL_TEST_LOGIN=admin PACKPANEL_TEST_PASSWORD=… PACKPANEL_TEST_SFTP=127.0.0.1:2222
 */
const base = process.env.PACKPANEL_TEST_URL;
const [sftpHost, sftpPort] = (process.env.PACKPANEL_TEST_SFTP ?? '127.0.0.1:2222').split(':');
const suffix = crypto.randomBytes(3).toString('hex');

class Session {
  cookie = '';
  async call(method: string, url: string, body?: unknown, raw = false): Promise<{ status: number; data: any; headers: Headers }> {
    const stream = body instanceof Uint8Array;
    const response = await fetch(base + url, {
      method, body: body === undefined ? undefined : stream ? body as BodyInit : JSON.stringify(body),
      headers: { cookie: this.cookie, ...(body === undefined ? {} : { 'content-type': stream ? 'application/octet-stream' : 'application/json' }) }
    });
    const cookie = response.headers.getSetCookie()[0];
    if (cookie) this.cookie = cookie.split(';')[0];
    const data = raw ? Buffer.from(await response.arrayBuffer()) : await response.json().catch(() => null);
    return { status: response.status, data, headers: response.headers };
  }
  async ok(method: string, url: string, body?: unknown) {
    const { status, data } = await this.call(method, url, body);
    if (status >= 300) throw new Error(`${method} ${url} → ${status} ${JSON.stringify(data)}`);
    return data;
  }
}

const bytes = (text: string) => new Uint8Array(Buffer.from(text));
const until = async <T>(read: () => Promise<T | false | undefined | null>, ms = 30_000): Promise<T> => {
  for (const end = Date.now() + ms; Date.now() < end;) {
    const value = await read();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error('Timeout');
};

function connect(options: ConnectConfig): Promise<{ client: Client; sftp: SFTPWrapper }> {
  return new Promise((resolve, reject) => {
    const client = new Client();
    client.on('ready', () => client.sftp((error, sftp) => error ? reject(error) : resolve({ client, sftp })));
    client.on('error', reject);
    client.connect({ host: sftpHost, port: Number(sftpPort), ...options });
  });
}
const act = <T = void>(run: (done: (error?: any, value?: T) => void) => void) =>
  new Promise<T>((resolve, reject) => run((error, value) => error ? reject(error) : resolve(value as T)));

describe.skipIf(!base)('running panel', () => {
  const admin = new Session();
  let pack: string;
  let password: string;
  const files = async (path = '', session = admin) => (await session.ok('GET', `/api/packs/${pack}/files?path=${encodeURIComponent(path)}`)).entries;
  const put = (path: string, text: string, query = '') => admin.call('PUT', `/api/packs/${pack}/files/content?path=${encodeURIComponent(path)}${query}`, bytes(text));
  const read = async (path: string) => (await admin.call('GET', `/api/packs/${pack}/files/content?path=${encodeURIComponent(path)}`, undefined, true)).data.toString();

  beforeAll(async () => {
    await admin.ok('POST', '/api/auth/login', { username: process.env.PACKPANEL_TEST_LOGIN, password: process.env.PACKPANEL_TEST_PASSWORD, cookieOnly: true });
    const created = await admin.ok('POST', '/api/packs', { name: `Été Test ${suffix}`, minecraftVersion: '1.21.1', loader: 'fabric' });
    expect(created.slug).toBe(`ete-test-${suffix}`);
    pack = created.slug;
  });
  afterAll(async () => {
    if (pack) await admin.ok('DELETE', `/api/packs/${pack}`, { confirm: pack });
  });

  it('drives the Discord bot of a pack', async () => {
    const panel = `/api/packs/${pack}/bot`;
    expect((await admin.ok('GET', panel)).bot).toBeNull();
    expect((await admin.call('POST', `${panel}/restart`)).status).toBe(404);
    const { token, bot } = await admin.ok('POST', `${panel}/token`);
    expect(bot.online).toBe(false);
    const state = { name: 'Bot', startedAt: Date.now(), connected: true, gameOnline: true, players: 3, missing: ['news'], log: ['hello'] };
    const send = async (key: string, body: unknown = state) => {
      const response = await fetch(`${base}/api/v2/player-services/${bot.url.split('/').at(-2)}/bot`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
      return { status: response.status, data: await response.json().catch(() => null) as any };
    };
    expect((await send('x'.repeat(43))).status).toBe(401);
    expect((await send(token, { ...state, players: -1 })).status).toBe(400);
    const first = await send(token);
    expect(first.data.settings.chat).toBe(true);
    expect(first.data.restart).toBeNull();
    const shown = (await admin.ok('GET', panel)).bot;
    expect(shown.online).toBe(true);
    expect(shown.status.missing).toEqual(['news']);
    expect(shown.log).toEqual(['hello']);
    expect((await admin.call('PATCH', panel, { chat: 'no' })).status).toBe(400);
    expect((await admin.call('PATCH', panel, { other: true })).status).toBe(400);
    await admin.ok('PATCH', panel, { chat: false });
    await admin.ok('POST', `${panel}/restart`);
    const next = await send(token);
    expect(next.data.settings).toMatchObject({ chat: false, news: true });
    expect(Date.parse(next.data.restart)).toBeGreaterThanOrEqual(state.startedAt - 1000);
    const renewed = await admin.ok('POST', `${panel}/token`);
    expect(renewed.bot.settings.chat).toBe(false);
    expect((await send(token)).status).toBe(401);
    expect((await send(renewed.token)).status).toBe(200);
    expect((await new Session().call('GET', panel)).status).toBe(401);
    await admin.ok('DELETE', panel);
    expect((await send(renewed.token)).status).toBe(401);
  });

  it('keeps strangers out', async () => {
    const stranger = new Session();
    for (const [method, url] of [['GET', '/api/packs'], ['GET', `/api/packs/${pack}/files`], ['PUT', `/api/packs/${pack}/files/content?path=x`], ['GET', '/api/account/sftp'], ['GET', '/api/system/status']]) {
      expect((await stranger.call(method, url, method === 'PUT' ? bytes('x') : undefined)).status).toBe(401);
    }
    const forged = await fetch(`${base}/api/packs/${pack}`, { method: 'DELETE', headers: { cookie: admin.cookie, origin: 'https://evil.example', 'content-type': 'application/json' }, body: JSON.stringify({ confirm: pack }) });
    expect(forged.status).toBe(403);
  });

  it('writes, reads and protects concurrent edits', async () => {
    expect((await put('config/Server.toml', 'motd = 1')).status).toBe(200);
    expect(await read('config/server.toml')).toBe('motd = 1');
    const old = crypto.createHash('sha256').update('motd = 1').digest('hex');
    expect((await put('config/server.toml', 'motd = 2', `&match=${old}`)).status).toBe(200);
    expect((await put('config/server.toml', 'motd = 3', `&match=${old}`)).data.code).toBe('changed');
    expect((await files('CONFIG')).map((file: any) => file.name)).toEqual(['Server.toml']);
    expect((await put('empty.txt', '')).status).toBe(200);
    expect(await read('empty.txt')).toBe('');
    expect((await put('config/server.toml', 'x', '&conflict=fail')).data.code).toBe('exists');
    expect((await put('config/server.toml', 'x', '&conflict=rename')).data.path).toBe('config/Server (2).toml');
    for (const bad of ['../x', 'a/../../x', 'con/a', 'a<b', 'nul.txt', 'a\nb', 'x. ']) expect((await put(bad, 'x')).status, bad).toBe(400);
  });

  it('resumes a large upload', async () => {
    const id = crypto.randomUUID();
    const content = crypto.randomBytes(3_000_000);
    const send = (from: number, to: number) => admin.call('PUT', `/api/packs/${pack}/uploads/${id}?offset=${from}&total=${content.length}`, new Uint8Array(content.subarray(from, to)));
    expect((await send(0, 1_000_000)).data.received).toBe(1_000_000);
    expect((await send(2_000_000, 3_000_000)).data.code).toBe('offset');
    expect((await admin.ok('GET', `/api/packs/${pack}/uploads/${id}`)).received).toBe(1_000_000);
    expect((await admin.call('POST', `/api/packs/${pack}/uploads/${id}/finish`, { total: content.length, path: 'mods/big.jar' })).status).toBe(409);
    expect((await send(500_000, 2_000_000)).data.received).toBe(2_000_000);
    await send(2_000_000, 3_000_000);
    const saved = await admin.ok('POST', `/api/packs/${pack}/uploads/${id}/finish`, { total: content.length, path: 'mods/big.jar' });
    expect(saved.sha256).toBe(crypto.createHash('sha256').update(content).digest('hex'));
  });

  it('moves, copies, renames, deletes and undoes', async () => {
    await put('a/one.txt', '1'); await put('a/deep/two.txt', '2');
    await admin.ok('POST', `/api/packs/${pack}/files/folder`, { path: 'b' });
    expect((await admin.call('POST', `/api/packs/${pack}/files/move`, { paths: ['a'], to: 'a/deep' })).status).toBe(400);
    await admin.ok('POST', `/api/packs/${pack}/files/move`, { paths: ['a', 'a/one.txt'], to: 'b', copy: true });
    expect((await admin.call('POST', `/api/packs/${pack}/files/move`, { paths: ['a'], to: 'b' })).data.code).toBe('exists');
    expect((await admin.ok('POST', `/api/packs/${pack}/files/move`, { paths: ['a'], to: 'b', conflict: 'rename' })).paths).toEqual(['b/a (2)']);
    expect((await admin.ok('POST', `/api/packs/${pack}/files/rename`, { path: 'b/a', name: 'A' })).path).toBe('b/A');
    expect(await read('b/A/deep/two.txt')).toBe('2');
    const removed = await admin.ok('POST', `/api/packs/${pack}/files/delete`, { paths: ['b', 'b/A/one.txt'] });
    expect((await files()).some((file: any) => file.name === 'b')).toBe(false);
    await admin.ok('POST', `/api/packs/${pack}/history/${removed.batch}/undo`);
    expect(await read('b/a (2)/one.txt')).toBe('1');
    expect((await admin.call('POST', `/api/packs/${pack}/history/${removed.batch}/undo`)).status).toBe(404);
  });

  it('publishes, compares, restores and cleans versions', async () => {
    expect((await admin.ok('POST', `/api/packs/${pack}/publish`, { notes: 'Première' })).version).toBe(1);
    expect((await admin.call('POST', `/api/packs/${pack}/publish`, {})).data.code).toBe('unchanged');
    await put('mods/new.jar', 'new'); await put('config/server.toml', 'motd = 9');
    await admin.ok('POST', `/api/packs/${pack}/files/delete`, { paths: ['empty.txt'] });
    await admin.ok('PATCH', `/api/packs/${pack}`, { serverAddress: 'mc.example.com' });
    const changes = await admin.ok('GET', `/api/packs/${pack}/changes`);
    expect(changes.files.map((file: any) => [file.path, file.status])).toEqual([['config/Server.toml', 'modified'], ['empty.txt', 'removed'], ['mods/new.jar', 'added']]);
    expect(changes.settings).toEqual([{ key: 'server_address', before: null, after: 'mc.example.com' }]);
    expect((await files('mods')).find((file: any) => file.name === 'new.jar').status).toBe('added');
    await admin.ok('POST', `/api/packs/${pack}/discard`, { paths: ['empty.txt'] });
    expect(await read('empty.txt')).toBe('');
    expect((await admin.ok('POST', `/api/packs/${pack}/publish`, {})).version).toBe(2);
    const { versions } = await admin.ok('GET', `/api/packs/${pack}/versions`);
    expect((await admin.ok('GET', `/api/packs/${pack}/versions/${versions[0].id}/changes`)).files).toHaveLength(2);
    await admin.ok('POST', `/api/packs/${pack}/versions/${versions[1].id}/restore`);
    expect(await read('config/server.toml')).toBe('motd = 2');
    const { pack: state } = await admin.ok('GET', `/api/packs/${pack}`);
    expect([state.active.version, state.pending.files, state.pending.settings, state.game.serverAddress]).toEqual([1, 0, 0, '']);
    expect((await admin.call('DELETE', `/api/packs/${pack}/versions/${versions[1].id}`)).status).toBe(409);
    await admin.ok('PATCH', `/api/packs/${pack}/versions/${versions[0].id}`, { pinned: true, notes: 'Gardée' });
    expect((await admin.ok('POST', `/api/packs/${pack}/versions/cleanup`, { keep: 0 })).count).toBe(0);
    await admin.ok('PATCH', `/api/packs/${pack}/versions/${versions[0].id}`, { pinned: false });
    expect((await admin.ok('POST', `/api/packs/${pack}/versions/cleanup`, { keep: 0, preview: true })).count).toBe(1);
    await admin.ok('DELETE', `/api/packs/${pack}/versions/${versions[0].id}`);
  });

  it('keeps marks on moved files and sends them to players', async () => {
    await admin.ok('POST', `/api/packs/${pack}/files/policy`, { paths: ['mods/big.jar'], optional: 'on' });
    await admin.ok('POST', `/api/packs/${pack}/files/policy`, { paths: ['config'], protected: true });
    await admin.ok('POST', `/api/packs/${pack}/files/rename`, { path: 'mods/big.jar', name: 'bigger.jar' });
    expect((await files('mods'))[0]).toMatchObject({ name: 'bigger.jar', optional: 'on', protected: false });
    expect((await files()).find((file: any) => file.name === 'config').protected).toBe(true);
    await admin.ok('POST', `/api/packs/${pack}/publish`, {});
    const { pack: state } = await admin.ok('GET', `/api/packs/${pack}`);
    const manifest = await admin.ok('GET', `/api/v2/instances/${state.instanceId}/manifest`);
    expect(manifest.files.find((file: any) => file.path === 'mods/bigger.jar').policy).toBe('default_on');
    expect(manifest.protectedPaths).toContain('config/');
  });

  it('imports and extracts archives', async () => {
    const zip = new AdmZip();
    zip.addFile('MonPack/mods/zip.jar', Buffer.from('zip')); zip.addFile('MonPack/options.txt', Buffer.from('o')); zip.addFile('__MACOSX/x', Buffer.from(''));
    const archive = zip.toBuffer();
    const id = crypto.randomUUID();
    await admin.ok('PUT', `/api/packs/${pack}/uploads/${id}?offset=0&total=${archive.length}`, new Uint8Array(archive));
    const { task } = await admin.ok('POST', `/api/packs/${pack}/uploads/${id}/finish`, { total: archive.length, archive: { mode: 'merge', label: 'pack.zip' } });
    const done = await until(async () => (await admin.ok('GET', `/api/packs/${pack}/tasks`)).tasks.find((entry: any) => entry.id === task && ['completed', 'failed'].includes(entry.status)));
    expect([done.status, done.error, done.result?.files]).toEqual(['completed', null, 2]);
    expect(await read('mods/zip.jar')).toBe('zip');
    await admin.ok('PUT', `/api/packs/${pack}/files/content?path=inner.zip`, new Uint8Array(archive));
    await admin.ok('POST', `/api/packs/${pack}/files/extract`, { path: 'inner.zip', to: 'extracted' });
    await until(async () => (await files()).some((file: any) => file.name === 'extracted'));
    const { ticket } = await admin.ok('POST', `/api/packs/${pack}/files/archive`, { paths: ['extracted', 'mods/zip.jar'] });
    const { data } = await admin.call('GET', `/api/packs/${pack}/files/archive/${ticket}`, undefined, true);
    expect(new AdmZip(data).getEntries().map(entry => entry.entryName).sort()).toEqual(['extracted/', 'extracted/mods/', 'extracted/mods/zip.jar', 'extracted/options.txt', 'zip.jar']);
    const broken = crypto.randomUUID();
    await admin.ok('PUT', `/api/packs/${pack}/uploads/${broken}?offset=0&total=4`, bytes('nope'));
    const failed = await admin.ok('POST', `/api/packs/${pack}/uploads/${broken}/finish`, { total: 4, archive: {} });
    expect((await until(async () => (await admin.ok('GET', `/api/packs/${pack}/tasks`)).tasks.find((entry: any) => entry.id === failed.task && entry.status === 'failed'))).error).toContain('ZIP');
  });

  it('duplicates a pack and enforces limits', async () => {
    const { pack: state } = await admin.ok('GET', `/api/packs/${pack}`);
    const copy = await admin.ok('POST', '/api/packs', { name: `Copie ${suffix}`, minecraftVersion: '1.21.1', loader: 'fabric', copyFrom: state.id });
    const { pack: copied } = await admin.ok('GET', `/api/packs/${copy.slug}`);
    expect([copied.files, copied.bytes, copied.policies.protected.includes('config/')]).toEqual([state.files, state.bytes, true]);
    await admin.ok('PATCH', `/api/packs/${copy.slug}`, { quotaBytes: copied.bytes + 10 });
    const rejected = await admin.call('PUT', `/api/packs/${copy.slug}/files/content?path=huge`, bytes('x'.repeat(50)));
    expect(rejected.data.code).toBe('quota');
    expect((await admin.call('DELETE', `/api/packs/${copy.slug}`, { confirm: 'wrong' })).status).toBe(400);
    await admin.ok('DELETE', `/api/packs/${copy.slug}`, { confirm: copy.slug });
    expect((await admin.call('PATCH', `/api/packs/${pack}`, { minecraftVersion: '1.7.10', loader: 'neoforge' })).status).toBe(400);
  });

  it('serves files over SFTP', async () => {
    password = (await admin.ok('POST', '/api/account/sftp/password')).newPassword;
    const login = process.env.PACKPANEL_TEST_LOGIN!;
    const { client, sftp } = await connect({ username: login, password });
    const listing = await act<any[]>(done => sftp.readdir('/', done));
    expect(listing.map(entry => entry.filename)).toContain(pack);
    await expect(act(done => sftp.mkdir('/new-pack', done))).rejects.toThrow();
    const root = `/${pack}`;
    const content = crypto.randomBytes(700_000);
    await act(done => sftp.mkdir(`${root}/sftp`, done));
    await act(done => sftp.writeFile(`${root}/sftp/data.bin.part`, content, done));
    await act(done => sftp.rename(`${root}/sftp/data.bin.part`, `${root}/sftp/data.bin`, done));
    expect((await act<Buffer>(done => sftp.readFile(`${root}/sftp/data.bin`, done))).equals(content)).toBe(true);
    await act(done => sftp.appendFile(`${root}/sftp/data.bin`, 'tail', done));
    expect((await act<any>(done => sftp.stat(`${root}/sftp/data.bin`, done))).size).toBe(700_004);
    await act(done => sftp.utimes(`${root}/sftp/data.bin`, 1_600_000_000, 1_600_000_000, done));
    expect((await act<any>(done => sftp.stat(`${root}/SFTP/DATA.bin`, done))).mtime).toBe(1_600_000_000);
    await expect(act(done => sftp.rmdir(`${root}/sftp`, done))).rejects.toThrow('vide');
    await expect(act(done => sftp.readFile(`${root}/none`, done))).rejects.toMatchObject({ code: 2 });
    await expect(act(done => sftp.writeFile(`${root}/bad:name`, 'x', done))).rejects.toThrow('interdit');
    expect((await files('sftp'))[0].name).toBe('data.bin');
    // Closing the connection halfway must not change the pack.
    const handle = await act<Buffer>(done => sftp.open(`${root}/sftp/half.bin`, 'w', done));
    await act(done => sftp.write(handle, Buffer.from('half'), 0, 4, 0, done));
    await expect(act(done => client.exec('ls', error => done(error)))).rejects.toThrow();
    client.end();
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(await files('sftp')).toHaveLength(1);

    const single = await connect({ username: `${login}.${pack}`, password });
    expect((await act<any[]>(done => single.sftp.readdir('/', done))).map(entry => entry.filename)).toContain('sftp');
    await act(done => single.sftp.unlink('/sftp/data.bin', done));
    await act(done => single.sftp.rmdir('/sftp', done));
    single.client.end();
    const { history } = await admin.ok('GET', `/api/packs/${pack}/history`);
    expect(history[0].source).toBe('sftp');
  });

  it('accepts a one-time password once, then only for the same program', async () => {
    const username = process.env.PACKPANEL_TEST_LOGIN!;
    const { password: code } = await admin.ok('POST', '/api/account/sftp/code');
    await expect(connect({ username, password: `${code}x` })).rejects.toThrow();
    const first = await connect({ username, password: code });
    // Programs open more connections to send several files at once.
    const second = await connect({ username, password: code });
    second.client.end();
    first.client.end();
    const { password: expired } = await admin.ok('POST', '/api/account/sftp/code');
    if (process.env.DATABASE_URL) {
      const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
      await db.connect();
      await db.query('UPDATE sftp_codes SET expires_at = NOW() WHERE used_at IS NULL');
      await db.end();
      await expect(connect({ username, password: expired })).rejects.toThrow();
    }
  });

  it('gives a pack to someone else', async () => {
    const { user } = await admin.ok('POST', '/api/users', { username: `own-${suffix}`, password: `Test-${suffix}-Password1`, role: 'viewer' });
    const mine = async () => (await admin.ok('GET', `/api/packs/${pack}`)).pack;
    const before = await mine();
    expect(before.mine).toBe(true);
    expect((await admin.call('PUT', `/api/packs/${pack}/owner`, { userId: user.id })).status).toBe(409);
    await admin.ok('PUT', `/api/users/${user.id}`, { role: 'operator' });
    await admin.ok('PUT', `/api/packs/${pack}/owner`, { userId: user.id });
    expect(await mine()).toMatchObject({ mine: false, owner: { id: user.id } });
    const { permissions } = await admin.ok('GET', `/api/users/${user.id}/permissions`);
    expect(permissions.find((item: any) => item.endpoint_id === before.id)).toMatchObject({ can_write: true, can_publish: true });
    await admin.ok('PUT', `/api/packs/${pack}/owner`, { userId: before.owner.id });
    await admin.ok('DELETE', `/api/users/${user.id}`);
  });

  it('accepts SSH keys and closes revoked connections', async () => {
    const login = process.env.PACKPANEL_TEST_LOGIN!;
    const key = utils.generateKeyPairSync('ed25519');
    expect((await admin.call('POST', '/api/account/sftp/keys', { key: key.private })).status).toBe(400);
    const { keys } = await admin.ok('POST', '/api/account/sftp/keys', { name: 'test', key: key.public });
    const { client } = await connect({ username: login, privateKey: key.private });
    const closed = new Promise<void>(resolve => client.on('close', () => resolve()));
    await admin.ok('DELETE', `/api/account/sftp/keys/${keys.at(-1).id}`);
    await closed;
    await expect(connect({ username: login, privateKey: key.private })).rejects.toThrow();
    await admin.ok('DELETE', '/api/account/sftp/password');
    await expect(connect({ username: login, password })).rejects.toThrow();
  });

  it('applies the rights of each person', async () => {
    const secret = `Test-${suffix}-Password1`;
    const { user } = await admin.ok('POST', '/api/users', { username: `op-${suffix}`, password: secret, role: 'operator' });
    const operator = new Session();
    await operator.ok('POST', '/api/auth/login', { username: `op-${suffix}`, password: secret, cookieOnly: true });
    expect((await operator.call('POST', `/api/packs/${pack}/files/folder`, { path: 'x' })).status).toBe(403);
    const { pack: state } = await admin.ok('GET', `/api/packs/${pack}`);
    await admin.ok('PUT', `/api/users/${user.id}/permissions`, { permissions: [{ endpoint_id: state.id, can_write: true, can_publish: false }] });
    await operator.ok('POST', `/api/packs/${pack}/files/folder`, { path: 'x' });
    expect((await operator.call('POST', `/api/packs/${pack}/publish`, {})).status).toBe(403);
    expect((await operator.call('PATCH', `/api/packs/${pack}`, { autoPublish: true })).status).toBe(403);
    expect((await operator.call('DELETE', `/api/packs/${pack}`, { confirm: pack })).status).toBe(403);
    expect((await operator.call('GET', '/api/users')).status).toBe(403);
    const { newPassword } = await operator.ok('POST', '/api/account/sftp/password');
    const { client, sftp } = await connect({ username: `op-${suffix}`, password: newPassword });
    await act(done => sftp.writeFile(`/${pack}/x/from-operator.txt`, 'hi', done));
    await admin.ok('PUT', `/api/users/${user.id}/permissions`, { permissions: [] });
    await new Promise(resolve => setTimeout(resolve, 5200));
    await expect(act(done => sftp.writeFile(`/${pack}/x/again.txt`, 'hi', done))).rejects.toMatchObject({ code: 3 });
    const closed = new Promise<void>(resolve => client.on('close', () => resolve()));
    await admin.ok('DELETE', `/api/users/${user.id}`);
    await closed;
  });

  it('publishes automatically once files are quiet', async () => {
    await admin.ok('PATCH', `/api/packs/${pack}`, { autoPublish: true });
    const { pack: before } = await admin.ok('GET', `/api/packs/${pack}`);
    await put('auto.txt', 'auto');
    const after = await until(async () => { const { pack: state } = await admin.ok('GET', `/api/packs/${pack}`); return state.active.version > before.active.version && state; }, 45_000);
    expect(after.pending.files).toBe(0);
  });
});
