import fs from 'node:fs';
import path from 'node:path';
import type { FileHandle } from 'node:fs/promises';
import { Server, utils } from 'ssh2';
import type { Attributes, Connection, ParsedKey, SFTPWrapper } from 'ssh2';
import { config, DATA_DIR } from '../config';
import { query } from '../db';
import { recordAuditLog } from '../auth/middleware';
import { PackError } from '../packs/tree';
import { MAX_FILE_BYTES } from '../packs/objects';
import { SftpLogin, checkCode, checkPassword, codeClosed, codeOpened, findLogin, fingerprint } from './accounts';
import { Entry, PackFilesystem } from './filesystem';

const { STATUS_CODE, OPEN_MODE } = utils.sftp;
const MAX_FAILURES = 10;
const FAILURE_WINDOW = 10 * 60_000;
const MAX_HANDLES = 256;

interface Logger { info(data: object, message: string): void; warn(data: object, message: string): void }
interface OpenHandle {
  file?: FileHandle;
  entries?: Entry[];
  size: number;
  modifiedAt: Date;
  setTime?: Date;
  append?: boolean;
  temporary?: string;
  commit?: (modifiedAt?: Date) => Promise<void>;
  failure?: unknown;
  pending: Promise<unknown>;
}

const connections = new Map<Connection, string>();
const failures = new Map<string, { count: number; until: number }>();
let hostFingerprint: string | null = null;

export const sftpFingerprint = () => hostFingerprint;

/** Ends the open connections of a person whose access was changed. */
export function disconnectUser(userId: string) {
  for (const [client, owner] of connections) if (owner === userId) client.end();
}

function hostKey(): string {
  const file = path.join(DATA_DIR, 'sftp', 'host_ed25519');
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, utils.generateKeyPairSync('ed25519', { comment: 'packpanel' }).private, { mode: 0o600, flag: 'wx' });
  }
  return fs.readFileSync(file, 'utf8');
}

function blocked(ip: string): boolean {
  const known = failures.get(ip);
  if (known && known.until < Date.now()) failures.delete(ip);
  return (failures.get(ip)?.count ?? 0) >= MAX_FAILURES;
}
function recordFailure(ip: string) {
  if (failures.size > 10_000) failures.clear();
  failures.set(ip, { count: (failures.get(ip)?.count ?? 0) + 1, until: Date.now() + FAILURE_WINDOW });
}

function attributes(entry: Pick<Entry, 'isDir' | 'size' | 'modifiedAt' | 'writable'>): Attributes {
  const seconds = Math.floor(new Date(entry.modifiedAt).getTime() / 1000);
  const permissions = entry.isDir ? (entry.writable ? 0o755 : 0o555) : entry.writable ? 0o644 : 0o444;
  return { mode: (entry.isDir ? fs.constants.S_IFDIR : fs.constants.S_IFREG) | permissions, uid: 0, gid: 0, size: entry.size, atime: seconds, mtime: seconds };
}

function longName(entry: Entry): string {
  const date = new Date(entry.modifiedAt);
  const month = date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
  const day = String(date.getUTCDate()).padStart(2);
  const recent = Date.now() - date.getTime() < 180 * 86400_000;
  const time = recent ? date.toISOString().slice(11, 16) : ` ${date.getUTCFullYear()}`;
  const mode = `${entry.isDir ? 'd' : '-'}r${entry.writable ? 'w' : '-'}${entry.isDir ? 'x' : '-'}r-${entry.isDir ? 'x' : '-'}r-${entry.isDir ? 'x' : '-'}`;
  return `${mode} 1 packpanel packpanel ${String(entry.size).padStart(10)} ${month} ${day} ${time} ${entry.name}`;
}

function statusOf(error: any): number {
  if (error instanceof PackError) {
    if (error.statusCode === 404) return STATUS_CODE.NO_SUCH_FILE;
    if (error.statusCode === 403) return STATUS_CODE.PERMISSION_DENIED;
  }
  return STATUS_CODE.FAILURE;
}

function serve(sftp: SFTPWrapper, login: SftpLogin, log: Logger): () => Promise<void> {
  const files = new PackFilesystem(login);
  const handles = new Map<number, OpenHandle>();
  let next = 0;

  const register = (handle: OpenHandle) => {
    if (handles.size >= MAX_HANDLES) throw new PackError('Trop de fichiers ouverts');
    const id = next++;
    handles.set(id, handle);
    const buffer = Buffer.alloc(4);
    buffer.writeUInt32BE(id);
    return buffer;
  };
  const find = (buffer: Buffer) => {
    const handle = buffer.length === 4 ? handles.get(buffer.readUInt32BE()) : undefined;
    if (!handle) throw new PackError('Fichier non ouvert');
    return handle;
  };
  const run = (id: number, action: () => Promise<void>) => {
    action().catch(error => {
      if (!(error instanceof PackError)) log.warn({ err: error }, 'SFTP request failed');
      // Programs show this text, so it names the real reason.
      sftp.status(id, statusOf(error), error instanceof PackError ? error.message : 'Erreur interne');
    });
  };
  const ok = (id: number) => sftp.status(id, STATUS_CODE.OK);

  sftp.on('REALPATH', (id, input) => run(id, async () => {
    const name = files.normalize(input);
    sftp.name(id, [{ filename: name, longname: name, attrs: attributes({ isDir: true, size: 0, modifiedAt: new Date(), writable: true }) }]);
  }));
  const stat = (id: number, input: string) => run(id, async () => sftp.attrs(id, attributes(await files.stat(input))));
  sftp.on('STAT', stat);
  sftp.on('LSTAT', stat);

  sftp.on('OPENDIR', (id, input) => run(id, async () => {
    const entries = await files.list(input);
    sftp.handle(id, register({ entries, size: 0, modifiedAt: new Date(), pending: Promise.resolve() }));
  }));
  sftp.on('READDIR', (id, buffer) => run(id, async () => {
    const handle = find(buffer);
    const page = handle.entries?.splice(0, 200) ?? [];
    if (!page.length) { sftp.status(id, STATUS_CODE.EOF); return; }
    sftp.name(id, page.map(entry => ({ filename: entry.name, longname: longName(entry), attrs: attributes(entry) })));
  }));

  sftp.on('OPEN', (id, input, flags) => run(id, async () => {
    if (handles.size >= MAX_HANDLES) throw new PackError('Trop de fichiers ouverts');
    if (flags & (OPEN_MODE.WRITE | OPEN_MODE.APPEND)) {
      const target = await files.openWrite(input, {
        create: Boolean(flags & OPEN_MODE.CREAT), truncate: Boolean(flags & OPEN_MODE.TRUNC), exclusive: Boolean(flags & OPEN_MODE.EXCL)
      });
      const { size } = await target.file.stat();
      sftp.handle(id, register({ ...target, size, modifiedAt: new Date(), append: Boolean(flags & OPEN_MODE.APPEND), pending: Promise.resolve() }));
    } else {
      sftp.handle(id, register({ ...await files.openRead(input), pending: Promise.resolve() }));
    }
  }));
  sftp.on('READ', (id, buffer, offset, length) => run(id, async () => {
    const handle = find(buffer);
    if (!handle.file) throw new PackError('Fichier non ouvert');
    const data = Buffer.allocUnsafe(Math.min(length, 256 * 1024));
    const { bytesRead } = await handle.file.read(data, 0, data.length, offset);
    if (!bytesRead) sftp.status(id, STATUS_CODE.EOF); else sftp.data(id, data.subarray(0, bytesRead));
  }));
  sftp.on('WRITE', (id, buffer, offset, data) => run(id, async () => {
    const handle = find(buffer);
    if (!handle.commit || !handle.file) throw new PackError('Accès refusé', 403);
    // The packet buffer is reused by the library once this call returns.
    const content = Buffer.from(data);
    const position = handle.append ? handle.size : offset;
    if (position + content.length > MAX_FILE_BYTES) throw new PackError('Fichier trop volumineux', 413);
    handle.size = Math.max(handle.size, position + content.length);
    const write = (async () => {
      for (let done = 0; done < content.length;) done += (await handle.file!.write(content, done, content.length - done, position + done)).bytesWritten;
    })();
    handle.pending = Promise.all([handle.pending, write]).catch(error => { handle.failure ??= error; });
    await write;
    ok(id);
  }));
  sftp.on('FSTAT', (id, buffer) => run(id, async () => {
    const handle = find(buffer);
    sftp.attrs(id, attributes({ isDir: Boolean(handle.entries), size: handle.size, modifiedAt: handle.setTime ?? handle.modifiedAt, writable: Boolean(handle.commit) }));
  }));
  sftp.on('FSETSTAT', (id, buffer, attrs) => run(id, async () => {
    const handle = find(buffer);
    if (!handle.commit) throw new PackError('Accès refusé', 403);
    if (attrs.size !== undefined && attrs.size !== handle.size) {
      if (attrs.size > MAX_FILE_BYTES) throw new PackError('Fichier trop volumineux', 413);
      await handle.pending;
      await handle.file!.truncate(attrs.size);
      handle.size = attrs.size;
    }
    if (attrs.mtime) handle.setTime = new Date(attrs.mtime * 1000);
    ok(id);
  }));
  sftp.on('CLOSE', (id, buffer) => run(id, async () => {
    const handle = find(buffer);
    handles.delete(buffer.readUInt32BE());
    if (handle.file) {
      await handle.pending;
      await handle.file.close();
    }
    if (handle.commit) {
      if (handle.failure) { await discard(handle); throw handle.failure; }
      await handle.commit(handle.setTime);
    }
    ok(id);
  }));

  sftp.on('SETSTAT', (id, input, attrs) => run(id, async () => {
    if (attrs.size !== undefined && attrs.size !== (await files.stat(input)).size) { sftp.status(id, STATUS_CODE.OP_UNSUPPORTED); return; }
    // Permissions and owners mean nothing for players: they are accepted and ignored.
    if (attrs.mtime) await files.touch(input, new Date(attrs.mtime * 1000));
    ok(id);
  }));
  sftp.on('MKDIR', (id, input) => run(id, async () => { await files.makeDirectory(input); ok(id); }));
  sftp.on('RMDIR', (id, input) => run(id, async () => { await files.removeDirectory(input); ok(id); }));
  sftp.on('REMOVE', (id, input) => run(id, async () => { await files.removeFile(input); ok(id); }));
  sftp.on('RENAME', (id, from, to) => run(id, async () => { await files.rename(from, to); ok(id); }));
  for (const unsupported of ['READLINK', 'SYMLINK', 'EXTENDED'] as const) {
    sftp.on(unsupported as 'READLINK', (id: number) => sftp.status(id, STATUS_CODE.OP_UNSUPPORTED));
  }

  // OpenSSH waits for the channel to close before it exits.
  sftp.on('end', () => {
    const channel = sftp as any;
    try { channel._protocol.exitStatus(channel.outgoing.id, 0); } catch { /* the connection is already gone */ }
    sftp.end();
  });

  // An interrupted transfer never reaches the pack.
  return async () => {
    for (const handle of handles.values()) {
      await handle.pending;
      await handle.file?.close().catch(() => {});
      await discard(handle);
    }
    handles.clear();
  };
}

async function discard(handle: OpenHandle) {
  if (handle.temporary) await fs.promises.rm(handle.temporary, { force: true });
}

async function authorizeKey(login: SftpLogin | null, offered: { algo: string; data: Buffer }, signature?: { blob: Buffer; signature: Buffer; hashAlgo?: string }) {
  if (!login) return false;
  const { rows: [row] } = await query('SELECT id, public_key FROM sftp_keys WHERE user_id = $1 AND fingerprint = $2', [login.userId, fingerprint(offered.data)]);
  if (!row) return false;
  if (!signature) return true;
  const key = utils.parseKey(row.public_key) as ParsedKey;
  if (key instanceof Error || (key as any).verify(signature.blob, signature.signature, signature.hashAlgo) !== true) return false;
  await query('UPDATE sftp_keys SET last_used_at = NOW() WHERE id = $1', [row.id]);
  return true;
}

export function startSftpServer(log: Logger, port = config.SFTP_PORT, host = config.HOST): Promise<Server> {
  const key = hostKey();
  hostFingerprint = fingerprint((utils.parseKey(key) as ParsedKey).getPublicSSH());
  const server = new Server({ hostKeys: [key], ident: 'LAUNCH', keepaliveInterval: 30_000, keepaliveCountMax: 4 } as any, (client, info) => {
    const ip = info.ip;
    let login: SftpLogin | null = null;
    const cleanups: Array<() => Promise<void>> = [];
    const deadline = setTimeout(() => client.end(), 60_000);
    client.on('error', () => {});
    client.on('authentication', context => {
      void (async () => {
        if (blocked(ip)) { context.reject(); client.end(); return; }
        const account = await findLogin(context.username);
        if (context.method === 'password') {
          const code = await checkCode(account, context.password, ip);
          if (code) { login = { ...account!, code }; context.accept(); return; }
          if (await checkPassword(account, context.password)) { login = account; context.accept(); return; }
          recordFailure(ip);
        } else if (context.method === 'publickey') {
          const signature = context.signature && context.blob ? { blob: context.blob, signature: context.signature, hashAlgo: (context as any).hashAlgo } : undefined;
          if (await authorizeKey(account, context.key, signature)) { if (signature) login = account; context.accept(); return; }
          if (signature) recordFailure(ip);
        }
        context.reject(['publickey', 'password']);
      })().catch(error => { log.warn({ err: error }, 'SFTP sign-in failed'); context.reject(); });
    });
    client.on('ready', () => {
      clearTimeout(deadline);
      const user = login!;
      failures.delete(ip);
      connections.set(client, user.userId);
      if (user.code) codeOpened(user.code);
      void recordAuditLog(user.userId, 'sftp_login', 'user', user.userId, { username: user.username, pack: user.slug }, ip).catch(() => {});
      client.on('session', accept => {
        const session = accept();
        session.on('sftp', acceptSftp => cleanups.push(serve(acceptSftp(), user, log)));
        for (const refused of ['shell', 'exec', 'pty'] as const) {
          session.on(refused as 'shell', (_accept: unknown, reject: (() => void) | undefined) => reject?.());
        }
      });
    });
    client.on('close', () => {
      clearTimeout(deadline);
      if (connections.delete(client) && login?.code) codeClosed(login.code);
      for (const cleanup of cleanups) void cleanup().catch(error => log.warn({ err: error }, 'SFTP cleanup failed'));
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.on('error', (error: Error) => log.warn({ err: error }, 'SFTP server error'));
      log.info({ port }, 'SFTP server ready');
      resolve(server);
    });
  });
}
