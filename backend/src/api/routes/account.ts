import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '../../db';
import { sftpAddress } from '../../config';
import { authenticateRequest, recordAuditLog } from '../../auth/middleware';
import { PackError } from '../../packs/tree';
import { addKey, createCode, createPassword, sftpAccess } from '../../sftp/accounts';
import { disconnectUser, sftpFingerprint } from '../../sftp/server';
import { parseInput } from '../packs/access';

/** SFTP access of the signed-in person. */
export async function accountRoutes(server: FastifyInstance) {
  server.addHook('preHandler', authenticateRequest);
  const describe = async (userId: string) => {
    const { rows: [user] } = await query('SELECT email FROM users WHERE id = $1 AND connect_id IS NOT NULL', [userId]);
    return { ...sftpAddress(), hostKey: sftpFingerprint(), email: user?.email ?? null, ...await sftpAccess(userId) };
  };

  server.get('/sftp', async req => ({ ...await describe(req.user!.userId), username: req.user!.username }));

  server.post('/sftp/code', async (req, reply) => {
    if (!sftpAddress().enabled) throw new PackError('Le SFTP est coupé sur ce serveur.', 409);
    const code = await createCode(req.user!.userId);
    await recordAuditLog(req.user!.userId, 'sftp_code', 'user', req.user!.userId, {}, req.ip);
    return reply.header('Cache-Control', 'no-store').send(code);
  });

  server.post('/sftp/password', async (req, reply) => {
    const password = await createPassword(req.user!.userId);
    disconnectUser(req.user!.userId);
    await recordAuditLog(req.user!.userId, 'sftp_password', 'user', req.user!.userId, {}, req.ip);
    return reply.header('Cache-Control', 'no-store').send({ newPassword: password, ...await describe(req.user!.userId), username: req.user!.username });
  });

  server.delete('/sftp/password', async req => {
    await query('DELETE FROM sftp_passwords WHERE user_id = $1', [req.user!.userId]);
    disconnectUser(req.user!.userId);
    await recordAuditLog(req.user!.userId, 'sftp_password_removed', 'user', req.user!.userId, {}, req.ip);
    return { ...await describe(req.user!.userId), username: req.user!.username };
  });

  server.post('/sftp/keys', async req => {
    const input = parseInput(z.object({ name: z.string().trim().max(128).default(''), key: z.string().min(1, 'Colle une clé publique.').max(10_000) }), req.body);
    await addKey(req.user!.userId, input.name, input.key);
    await recordAuditLog(req.user!.userId, 'sftp_key', 'user', req.user!.userId, {}, req.ip);
    return { ...await describe(req.user!.userId), username: req.user!.username };
  });

  server.delete('/sftp/keys/:key', async req => {
    const { rowCount } = await query('DELETE FROM sftp_keys WHERE user_id = $1 AND id::text = $2', [req.user!.userId, (req.params as { key: string }).key]);
    if (!rowCount) throw new PackError('Clé introuvable', 404);
    disconnectUser(req.user!.userId);
    return { ...await describe(req.user!.userId), username: req.user!.username };
  });

  server.get('/sessions', async req => {
    const { rows } = await query(
      'SELECT id, ip_address, user_agent, created_at, last_active_at FROM sessions WHERE user_id = $1 AND expires_at > NOW() ORDER BY last_active_at DESC', [req.user!.userId]);
    return { sessions: rows.map(row => ({ id: row.id, ip: row.ip_address, agent: row.user_agent, createdAt: row.created_at, lastActiveAt: row.last_active_at, current: row.id === req.user!.sessionId })) };
  });

  server.delete('/sessions/:session', async req => {
    await query('DELETE FROM sessions WHERE id = $1 AND user_id = $2', [(req.params as { session: string }).session, req.user!.userId]);
    return { success: true };
  });
}
