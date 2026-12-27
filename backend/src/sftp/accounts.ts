import crypto from 'node:crypto';
import { utils } from 'ssh2';
import { query } from '../db';
import { hashPassword, verifyPassword } from '../auth/argon2';
import type { UserSession } from '../auth/tokens';
import { PackError } from '../packs/tree';

export interface SftpLogin { userId: string; username: string; role: UserSession['role']; slug: string | null }

/** "name" opens every pack, "name.pack-address" opens a single one. */
export async function findLogin(login: string): Promise<SftpLogin | null> {
  const { rows } = await query(
    `SELECT id, username, role FROM users WHERE suspended_at IS NULL AND (username = $1 OR starts_with($1, username || '.')) ORDER BY length(username) DESC`, [login]);
  for (const row of rows) {
    const slug = row.username === login ? null : login.slice(row.username.length + 1);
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

export async function createPassword(userId: string): Promise<string> {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const password = Array.from({ length: 24 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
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
