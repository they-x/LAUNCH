import { createHash } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { IntegrationKeySchema, PartHashSchema, type ProgressCatalog, ProgressCatalogSchema, ProgressPageSchema, ProgressReportSchema, visibleCatalog, visiblePage } from '@packpanel/protocol/integrations';
import { query, withTransaction } from '../../db';
import { BOT_SETTINGS } from '../packs/bot';

const MAX_PLAYERS = 5000;
const BotStatusSchema = z.object({
  name: z.string().max(100), startedAt: z.number().int().nonnegative().max(8.64e15), connected: z.boolean(), gameOnline: z.boolean(), players: z.number().int().nonnegative().max(100_000),
  missing: z.array(z.string().max(100)).max(20), log: z.array(z.string().max(400)).max(100)
});
const isInstance = (value: string) => z.string().uuid().safeParse(value).success;
function bearer(req: FastifyRequest) {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
  return token ? createHash('sha256').update(token).digest('hex') : null;
}

/** Bodies stay raw here: a part is named after its exact content. */
function json(body: unknown): unknown {
  try { return JSON.parse((body as Buffer).toString('utf8')); } catch { return undefined; }
}
const wrong = (reply: FastifyReply, error: { issues: { message: string; path: PropertyKey[] }[] }) => reply.code(400).send({ error: error.issues[0].message, path: error.issues[0].path.join('.') });
function pictureType(body: Buffer) {
  if (body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return body.toString('latin1', 0, 4) === 'RIFF' && body.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : null;
}

/** Public side of the integrations: game servers write with their token, launchers read with their own secret. */
export async function integrationServiceRoutes(server: FastifyInstance) {
  server.removeAllContentTypeParsers();
  server.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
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
    return { integrations: rows.map(row => ({ ...row, catalog: visibleCatalog(row.catalog, row.players) })) };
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

  /** Parts named by the catalog and not received yet. */
  async function missing(client: Pick<PoolClient, 'query'>, integration: string, catalog: ProgressCatalog) {
    const wanted = [...new Set([catalog.icons?.part, ...catalog.pictures ?? [], ...catalog.groups.map(group => group.page)].filter(part => part !== undefined))];
    const { rows } = await client.query('SELECT hash FROM integration_parts WHERE integration_id = $1', [integration]);
    const held = new Set(rows.map(row => row.hash));
    return { wanted, missing: wanted.filter(part => !held.has(part)) };
  }

  server.put('/:id/integrations/:key/catalog', { bodyLimit: 1_048_576 }, async (req, reply) => {
    const integration = await open(req, reply);
    if (!integration) return reply;
    const catalog = ProgressCatalogSchema.safeParse(json(req.body));
    if (!catalog.success) return wrong(reply, catalog.error);
    return withTransaction(async client => {
      await client.query('UPDATE integrations SET catalog = $2 WHERE id = $1', [integration, JSON.stringify(catalog.data)]);
      const parts = await missing(client, integration, catalog.data);
      await client.query('DELETE FROM integration_parts WHERE integration_id = $1 AND NOT hash = ANY($2)', [integration, parts.wanted]);
      return { missing: parts.missing };
    });
  });

  server.put<{ Params: { hash: string } }>('/:id/integrations/:key/parts/:hash', { bodyLimit: 8_388_608 }, async (req, reply) => {
    const integration = await open(req, reply);
    if (!integration) return reply;
    const body = req.body as Buffer;
    const hash = req.params.hash;
    if (!Buffer.isBuffer(body) || createHash('sha256').update(body).digest('hex') !== hash) return reply.code(400).send({ error: 'The content does not match its SHA-256.' });
    const type = pictureType(body) ?? 'application/json';
    if (type === 'application/json') {
      const page = ProgressPageSchema.safeParse(json(body));
      if (!page.success) return wrong(reply, page.error);
    }
    const { rows: [row] } = await query('SELECT catalog FROM integrations WHERE id = $1', [integration]);
    const wanted = row?.catalog && (await missing({ query } as Pick<PoolClient, 'query'>, integration, row.catalog)).wanted;
    if (!wanted?.includes(hash)) return reply.code(409).send({ error: 'Send the catalog naming this part first.' });
    await query('INSERT INTO integration_parts (integration_id, hash, type, content) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [integration, hash, type, body]);
    return reply.code(204).send();
  });

  /** The icons for everyone, a page without what this reader has not discovered. */
  server.get<{ Params: { id: string; key: string; hash: string } }>('/:id/integrations/:key/parts/:hash', async (req, reply) => {
    const { id, key, hash } = req.params;
    if (!isInstance(id) || !IntegrationKeySchema.safeParse(key).success || !PartHashSchema.safeParse(hash).success) return reply.code(404).send();
    const { rows: [part] } = await query(
      `SELECT n.id, p.type, p.content FROM integration_parts p JOIN integrations n ON n.id = p.integration_id JOIN instances i ON i.id = n.instance_id
       WHERE n.instance_id = $1 AND n.key = $2 AND p.hash = $3 AND i.launcher_enabled`, [id, key, hash]);
    if (!part) return reply.code(404).send();
    if (part.type !== 'application/json') {
      return reply.header('Cache-Control', 'public, max-age=31536000, immutable').header('X-Content-Type-Options', 'nosniff').type(part.type).send(part.content);
    }
    const { rows: players } = await query(
      `SELECT progress->'steps' AS steps FROM integration_players WHERE integration_id = $1 AND readers @> ARRAY[$2]::text[] ORDER BY updated_at DESC LIMIT 8`, [part.id, bearer(req) ?? '']);
    return visiblePage(ProgressPageSchema.parse(json(part.content)), players);
  });

  /** The bot says how it is, and leaves with its settings, the last release and the restart asked for, if any. */
  server.post<{ Params: { id: string } }>('/:id/bot', { bodyLimit: 65_536 }, async (req, reply) => {
    const token = bearer(req);
    if (!token) return reply.code(401).send();
    if (!isInstance(req.params.id)) return reply.code(404).send();
    const { rows: [known] } = await query('SELECT 1 FROM pack_bots WHERE instance_id = $1 AND token_hash = $2', [req.params.id, token]);
    if (!known) return reply.code(401).send();
    const status = BotStatusSchema.safeParse(json(req.body));
    if (!status.success) return wrong(reply, status.error);
    const { rows: [bot] } = await query(
      'UPDATE pack_bots SET status = $2, last_seen_at = NOW() WHERE instance_id = $1 AND token_hash = $3 RETURNING settings, restart_at', [req.params.id, JSON.stringify(status.data), token]);
    if (!bot) return reply.code(401).send();
    const { rows: [release] } = await query(
      `SELECT r.version_num AS version, r.release_notes AS notes, e.name AS pack FROM instances i JOIN endpoints e ON e.id = i.endpoint_id
       JOIN releases r ON r.endpoint_id = e.id AND r.is_active AND r.status = 'published' WHERE i.id = $1`, [req.params.id]);
    return { settings: { ...BOT_SETTINGS, ...bot.settings }, restart: bot.restart_at, release: release ?? null };
  });

  server.put('/:id/integrations/:key/players', { bodyLimit: 368_000 }, async (req, reply) => {
    const integration = await open(req, reply);
    if (!integration) return reply;
    const report = ProgressReportSchema.safeParse(json(req.body));
    if (!report.success) return wrong(reply, report.error);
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
