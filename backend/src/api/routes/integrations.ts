import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { IntegrationKeySchema, ProgressCatalogSchema, ProgressReportSchema } from '@packpanel/protocol/integrations';
import { query, withTransaction } from '../../db';

const MAX_PLAYERS = 5000;
const isInstance = (value: string) => z.string().uuid().safeParse(value).success;
function bearer(req: FastifyRequest) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
  return token ? createHash('sha256').update(token).digest('hex') : null;
}

/** Public side of the integrations: game servers write with their token, launchers read with their own secret. */
export async function integrationServiceRoutes(server: FastifyInstance) {
  server.addHook('onRequest', async (_req, reply) => {
    reply.header('Cache-Control', 'private, no-store').header('X-Robots-Tag', 'noindex');
  });

  server.get<{ Params: { id: string } }>('/:id/integrations', async (req, reply) => {
    if (!isInstance(req.params.id)) return reply.code(404).send();
    const { rowCount } = await query('SELECT 1 FROM instances WHERE id = $1 AND launcher_enabled', [req.params.id]);
    if (!rowCount) return reply.code(404).send();
    const { rows } = await query(
      `SELECT n.key, n.catalog, COALESCE((
         SELECT jsonb_agg(p.progress || jsonb_build_object('updatedAt', p.updated_at) ORDER BY p.updated_at DESC)
         FROM (SELECT progress, updated_at FROM integration_players WHERE integration_id = n.id AND readers @> ARRAY[$2]::text[] ORDER BY updated_at DESC LIMIT 8) p
       ), '[]'::jsonb) AS players
       FROM integrations n WHERE n.instance_id = $1 AND n.catalog IS NOT NULL ORDER BY n.created_at LIMIT 20`,
      [req.params.id, bearer(req) ?? '']);
    return { integrations: rows };
  });

  /** The integration named in the address, if the token is its own. */
  async function open(req: FastifyRequest, reply: FastifyReply): Promise<string | null> {
    const { id, key } = req.params as { id: string; key: string };
    const token = bearer(req);
    if (!token) { reply.code(401).send(); return null; }
    if (!isInstance(id) || !IntegrationKeySchema.safeParse(key).success) { reply.code(404).send(); return null; }
    const { rows: [row] } = await query(
      'UPDATE integrations SET last_seen_at = NOW() WHERE instance_id = $1 AND key = $2 AND token_hash = $3 RETURNING id', [id, key, token]);
    if (!row) { reply.code(401).send(); return null; }
    return row.id;
  }

  server.put('/:id/integrations/:key/catalog', { bodyLimit: 184_000 }, async (req, reply) => {
    const integration = await open(req, reply);
    if (!integration) return reply;
    const catalog = ProgressCatalogSchema.safeParse(req.body);
    if (!catalog.success) return reply.code(400).send({ error: catalog.error.issues[0].message, path: catalog.error.issues[0].path.join('.') });
    await query('UPDATE integrations SET catalog = $2 WHERE id = $1', [integration, JSON.stringify(catalog.data)]);
    return reply.code(204).send();
  });

  server.put('/:id/integrations/:key/players', { bodyLimit: 370_000 }, async (req, reply) => {
    const integration = await open(req, reply);
    if (!integration) return reply;
    const report = ProgressReportSchema.safeParse(req.body);
    if (!report.success) return reply.code(400).send({ error: report.error.issues[0].message, path: report.error.issues[0].path.join('.') });
    const accepted = await withTransaction(async client => {
      // One report at a time, so that the limit below holds.
      await client.query('SELECT 1 FROM integrations WHERE id = $1 FOR UPDATE', [integration]);
      for (const { player, readers, ...progress } of report.data.players) {
        if (!readers.length) await client.query('DELETE FROM integration_players WHERE integration_id = $1 AND player = $2', [integration, player]);
        else await client.query(
          `INSERT INTO integration_players (integration_id, player, readers, progress) VALUES ($1, $2, $3, $4)
           ON CONFLICT (integration_id, player) DO UPDATE SET readers = EXCLUDED.readers, progress = EXCLUDED.progress, updated_at = NOW()`,
          [integration, player, readers, JSON.stringify(progress)]);
      }
      await client.query(
        `DELETE FROM integration_players WHERE integration_id = $1 AND player IN (
           SELECT player FROM integration_players WHERE integration_id = $1 ORDER BY updated_at DESC, player OFFSET ${MAX_PLAYERS})`, [integration]);
      return report.data.players.length;
    });
    return { accepted };
  });
}
