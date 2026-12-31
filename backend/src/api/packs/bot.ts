import { createHash, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { query } from '../../db';
import { getFilesBaseUrl } from '../../config';
import { recordAuditLog } from '../../auth/middleware';
import { PackError } from '../../packs/tree';
import { firstInstance } from '../../packs/settings';
import { type Need, packOf, parseInput } from './access';

/** What a team turns on or off from the panel. Reports and alerts to the staff are not listed: they always go through. */
export const BOT_SETTINGS = { chat: true, news: true, chronicle: true, gazette: true, photos: true };
export type BotSettings = typeof BOT_SETTINGS;
const ChangesSchema = z.object(Object.fromEntries(Object.keys(BOT_SETTINGS).map(key => [key, z.boolean().optional()]))).strict();
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

/** The Discord bot of a pack: its state, its settings and its restart. The bot calls LAUNCH, LAUNCH never calls it and never holds its Discord token. */
export async function botRoutes(server: FastifyInstance) {
  async function open(req: FastifyRequest, need: Need) {
    const pack = await packOf(req, need);
    const instance = await firstInstance({ query }, pack.id);
    if (!instance) throw new PackError('Choisis d’abord la version de Minecraft du pack.', 409, 'no_game');
    return { pack, instance };
  }
  async function show(instanceId: string, write: boolean) {
    const { rows: [row] } = await query(
      `SELECT settings, status, last_seen_at, restart_at, last_seen_at > NOW() - INTERVAL '1 minute' AS online FROM pack_bots WHERE instance_id = $1`, [instanceId]);
    if (!row) return null;
    const { log = [], ...status } = row.status ?? {};
    return {
      settings: { ...BOT_SETTINGS, ...row.settings }, online: Boolean(row.online), seenAt: row.last_seen_at, restartAt: row.restart_at,
      status: row.status ? status : null, log: write ? log : [], url: `${getFilesBaseUrl()}/player-services/${instanceId}/bot`
    };
  }

  server.get('/:id/bot', async req => {
    const pack = await packOf(req);
    const instance = await firstInstance({ query }, pack.id);
    return { bot: instance ? await show(instance.id, pack.access.write) : null };
  });

  /** Links a bot, or replaces its key: the former one stops working at once. */
  server.post('/:id/bot/token', async (req, reply) => {
    const { pack, instance } = await open(req, 'write');
    const token = randomBytes(32).toString('base64url');
    await query(
      `INSERT INTO pack_bots (instance_id, token_hash) VALUES ($1, $2) ON CONFLICT (instance_id) DO UPDATE SET token_hash = EXCLUDED.token_hash`, [instance.id, hash(token)]);
    await recordAuditLog(req.user!.userId, 'renew_bot_key', 'pack', pack.id, { slug: pack.slug }, req.ip);
    return reply.header('Cache-Control', 'no-store').send({ token, bot: await show(instance.id, true) });
  });

  server.patch('/:id/bot', async req => {
    const { pack, instance } = await open(req, 'write');
    const changes = parseInput(ChangesSchema, req.body);
    const { rowCount } = await query('UPDATE pack_bots SET settings = settings || $2::jsonb WHERE instance_id = $1', [instance.id, JSON.stringify(changes)]);
    if (!rowCount) throw new PackError('Aucun bot relié', 404);
    await recordAuditLog(req.user!.userId, 'update_bot', 'pack', pack.id, { slug: pack.slug, ...changes }, req.ip);
    return { bot: await show(instance.id, true) };
  });

  server.post('/:id/bot/restart', async req => {
    const { pack, instance } = await open(req, 'write');
    const { rowCount } = await query('UPDATE pack_bots SET restart_at = NOW() WHERE instance_id = $1', [instance.id]);
    if (!rowCount) throw new PackError('Aucun bot relié', 404);
    await recordAuditLog(req.user!.userId, 'restart_bot', 'pack', pack.id, { slug: pack.slug }, req.ip);
    return { bot: await show(instance.id, true) };
  });

  server.delete('/:id/bot', async req => {
    const { pack, instance } = await open(req, 'write');
    const { rowCount } = await query('DELETE FROM pack_bots WHERE instance_id = $1', [instance.id]);
    if (!rowCount) throw new PackError('Aucun bot relié', 404);
    await recordAuditLog(req.user!.userId, 'delete_bot', 'pack', pack.id, { slug: pack.slug }, req.ip);
    return { bot: null };
  });
}
