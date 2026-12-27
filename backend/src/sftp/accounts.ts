import crypto from 'node:crypto';
import { utils } from 'ssh2';
import { query } from '../db';
import { hashPassword, verifyPassword } from '../auth/argon2';
import type { UserSession } from '../auth/tokens';
import { PackError } from '../packs/tree';

export interface SftpLogin { userId: string; username: string; role: UserSession['role']; slug: string | null; code?: string }

/** "name" opens every pack, "name.pack-address" opens a single one. The email address works like the name. */
export async function findLogin(login: string): Promise<SftpLogin | null> {
  const { rows } = await query(
    `SELECT u.id, u.username, u.role, n.name FROM users u CROSS JOIN LATERAL (VALUES (u.username::text, FALSE), (lower(u.email), TRUE)) n(name, email)
     WHERE u.suspended_at IS NULL AND n.name <> '' AND (NOT n.email OR u.connect_id IS NOT NULL)
       AND CASE WHEN n.email THEN lower($1) = n.name OR starts_with(lower($1), n.name || '.') ELSE $1 = n.name OR starts_with($1, n.name || '.') END
       AND (NOT n.email OR NOT EXISTS (SELECT 1 FROM users o WHERE o.id <> u.id AND lower(o.email) = n.name))
     ORDER BY n.email, length(n.name) DESC`, [login]);
  for (const row of rows) {
    const slug = row.name.length === login.length ? null : login.slice(row.name.length + 1);
    if (slug && !(await query('SELECT 1 FROM endpoints WHERE slug = $1', [slug])).rowCount) continue;
    return { userId: row.id, username: row.username, role: row.role, slug };
  }
  return null;
}

let decoy: Promise<string> | undefined;
export async function checkPassword(login: SftpLogin | null, password: string): Promise<boolean> {
  const { rows: [row] } = await query('SELECT password_hash FROM sftp_passwords WHERE user_id = $1', [login?.userId ?? null]);
  // Unknown accounts take as long as known ones.
  decoy ??= hashPassword(crypto.randomUUID());
  const valid = await verifyPassword(row?.password_hash ?? await decoy, password);
  if (!row || !valid) return false;
  await query('UPDATE sftp_passwords SET last_used_at = NOW() WHERE user_id = $1', [login!.userId]);
  return true;
}

const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomPassword = () => Array.from({ length: 24 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');

export const CODE_MINUTES = 10;
/** A used code only reopens connections for the program that used it: same address, still connected or cut for less than two minutes. */
const REOPEN_MS = 2 * 60_000;
const inUse = new Map<string, { ip: string; open: number; closedAt: number }>();
const codeHash = (code: string) => crypto.createHash('sha256').update(code).digest('hex');

export async function createCode(userId: string): Promise<{ password: string; expiresAt: string }> {
  const password = randomPassword();
  await query(`DELETE FROM sftp_codes WHERE expires_at < NOW() - INTERVAL '7 days'`);
  const { rows: [row] } = await query(
    `INSERT INTO sftp_codes (user_id, code_hash, expires_at) VALUES ($1, $2, NOW() + make_interval(mins => $3)) RETURNING expires_at`, [userId, codeHash(password), CODE_MINUTES]);
  return { password, expiresAt: row.expires_at };
}

export async function checkCode(login: SftpLogin | null, password: string, ip: string): Promise<string | null> {
  if (!login) return null;
  const hash = codeHash(password);
  // One statement, so two programs can never both be the first.
  const { rows: [first] } = await query(
    'UPDATE sftp_codes SET used_at = NOW() WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL AND expires_at > NOW() RETURNING id', [login.userId, hash]);
  if (first) { inUse.set(first.id, { ip, open: 0, closedAt: Date.now() }); return first.id; }
  const { rows: [used] } = await query('SELECT id FROM sftp_codes WHERE user_id = $1 AND code_hash = $2', [login.userId, hash]);
  const session = used && inUse.get(used.id);
  return session && session.ip === ip && (session.open > 0 || Date.now() - session.closedAt < REOPEN_MS) ? used.id : null;
}
export function codeOpened(id: string) { const session = inUse.get(id); if (session) session.open++; }
export function codeClosed(id: string) {
  const session = inUse.get(id);
  if (session) { session.open--; session.closedAt = Date.now(); }
  for (const [key, item] of inUse) if (!item.open && Date.now() - item.closedAt > REOPEN_MS) inUse.delete(key);
}

export async function createPassword(userId: string): Promise<string> {
  const password = randomPassword();
  await query(
    `INSERT INTO sftp_passwords (user_id, password_hash) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash, created_at = NOW(), last_used_at = NULL`, [userId, await hashPassword(password)]);
  return password;
}

export const fingerprint = (key: Buffer) => 'SHA256:' + crypto.createHash('sha256').update(key).digest('base64').replace(/=+$/, '');

export async function addKey(userId: string, name: string, text: string) {
  const line = text.trim().split(/\r?\n/).filter(value => value.trim() && !value.startsWith('#'));
  if (line.length !== 1 || /PRIVATE KEY/.test(text)) throw new PackError('Colle une seule clé publique. Elle commence par ssh-ed25519, ssh-rsa ou ecdsa-sha2.');
  const [type, data, ...comment] = line[0].trim().split(/\s+/);
  const parsed = utils.parseKey(`${type} ${data}`);
  if (parsed instanceof Error || Array.isArray(parsed) || parsed.isPrivateKey()) throw new PackError('Cette clé publique n’est pas valide.');
  const print = fingerprint(parsed.getPublicSSH());
  const { rowCount } = await query(
    `INSERT INTO sftp_keys (user_id, name, public_key, fingerprint) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
    [userId, (name || comment.join(' ') || type).slice(0, 128), `${type} ${data}`, print]);
  if (!rowCount) throw new PackError('Cette clé est déjà enregistrée.', 409);
}

export async function sftpAccess(userId: string) {
  const [{ rows: [password] }, { rows: keys }] = await Promise.all([
    query('SELECT created_at, last_used_at FROM sftp_passwords WHERE user_id = $1', [userId]),
    query('SELECT id, name, fingerprint, created_at, last_used_at FROM sftp_keys WHERE user_id = $1 ORDER BY created_at', [userId])
  ]);
  return {
    password: password ? { createdAt: password.created_at, lastUsedAt: password.last_used_at } : null,
    keys: keys.map(key => ({ id: key.id, name: key.name, fingerprint: key.fingerprint, createdAt: key.created_at, lastUsedAt: key.last_used_at }))
  };
}
