import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { query } from '../../db';
import { getFilesBaseUrl } from '../../config';
import { recordAuditLog } from '../../auth/middleware';
import { PackError } from '../../packs/tree';
import { firstInstance } from '../../packs/settings';
import { type Need, packOf, parseInput } from './access';

const KeySchema = z.object({ key: z.string().trim().regex(/^[a-z0-9-]{1,32}$/, 'Utilise des lettres minuscules, des chiffres et des tirets, 32 au plus.') });
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/** Integrations of a pack: a name, and a token shown once for the game server. */
export async function integrationRoutes(server: FastifyInstance) {
  async function open(req: FastifyRequest, need: Need) {
    const pack = await packOf(req, need);
    const instance = await firstInstance({ query }, pack.id);
    if (!instance) throw new PackError('Choisis d’abord la version de Minecraft du pack.', 409, 'no_game');
    return { pack, instance };
  }
  async function list(instanceId: string) {
    const { rows } = await query(
      `SELECT n.key, n.created_at, n.last_seen_at, n.catalog IS NOT NULL AS ready,
              (SELECT COUNT(*)::int FROM integration_players p WHERE p.integration_id = n.id) AS players
       FROM integrations n WHERE n.instance_id = $1 ORDER BY n.created_at`, [instanceId]);
    return rows.map(row => ({
      key: row.key, createdAt: row.created_at, seenAt: row.last_seen_at, ready: row.ready, players: row.players,
      url: `${getFilesBaseUrl()}/player-services/${instanceId}/integrations/${row.key}`
    }));
  }

  server.get('/:id/integrations', async req => {
    const pack = await packOf(req);
    const instance = await firstInstance({ query }, pack.id);
    return { integrations: instance ? await list(instance.id) : [] };
  });

  server.post('/:id/integrations', async (req, reply) => {
    const { pack, instance } = await open(req, 'write');
    const { key } = parseInput(KeySchema, req.body);
    const token = randomBytes(32).toString('base64url');
    const { rowCount } = await query(
      `INSERT INTO integrations (instance_id, key, token_hash)
       SELECT $1, $2, $3 WHERE (SELECT COUNT(*) FROM integrations WHERE instance_id = $1) < 20 ON CONFLICT DO NOTHING`, [instance.id, key, hash(token)]);
    if (!rowCount) throw new PackError('Ce nom est déjà pris, ou le pack a déjà 20 intégrations.', 409);
    await recordAuditLog(req.user!.userId, 'create_integration', 'pack', pack.id, { slug: pack.slug, key }, req.ip);
    return reply.header('Cache-Control', 'no-store').status(201).send({ token, integrations: await list(instance.id) });
  });

  /** The former token stops working at once. */
  server.post('/:id/integrations/:key/token', async (req, reply) => {
    const { pack, instance } = await open(req, 'write');
    const { key } = parseInput(KeySchema, req.params);
    const token = randomBytes(32).toString('base64url');
    const { rowCount } = await query('UPDATE integrations SET token_hash = $3 WHERE instance_id = $1 AND key = $2', [instance.id, key, hash(token)]);
    if (!rowCount) throw new PackError('Intégration introuvable', 404);
    await recordAuditLog(req.user!.userId, 'renew_integration', 'pack', pack.id, { slug: pack.slug, key }, req.ip);
    return reply.header('Cache-Control', 'no-store').send({ token, integrations: await list(instance.id) });
  });

  server.delete('/:id/integrations/:key', async req => {
    const { pack, instance } = await open(req, 'write');
    const { key } = parseInput(KeySchema, req.params);
    const { rowCount } = await query('DELETE FROM integrations WHERE instance_id = $1 AND key = $2', [instance.id, key]);
    if (!rowCount) throw new PackError('Intégration introuvable', 404);
    await recordAuditLog(req.user!.userId, 'delete_integration', 'pack', pack.id, { slug: pack.slug, key }, req.ip);
    return { integrations: await list(instance.id) };
  });
}
