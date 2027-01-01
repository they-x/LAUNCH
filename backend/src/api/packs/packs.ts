import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { MAX_RELEASE_NOTES } from '@packpanel/protocol';
import { query, withTransaction } from '../../db';
import { ENDPOINTS_DIR, getFilesBaseUrl } from '../../config';
import { recordAuditLog } from '../../auth/middleware';
import { PackError } from '../../packs/tree';
import { notify, resetToRelease, undoBatch } from '../../packs/workspace';
import { importPack } from '../../packs/archive';
import { SettingsSchema, firstInstance, resolveGame, updateSettings } from '../../packs/settings';
import {
  cleanableVersions, currentConfig, deleteVersions, gameConfig, pendingChanges, publishPack, refreshPlayerManifest, restoreVersion
} from '../../packs/publish';
import { probeMinecraftStatus } from '../minecraft-status';
import { accessOf, findPack, packOf, parseInput } from './access';

const slugPattern = /^[a-z0-9][a-z0-9-]*$/;
const RESERVED = new Set(['launcher-updates', 'player-services', 'play', 'play-api', 'assets', 'media', 'api', 'admin']);

export function slugify(name: string): string {
  return name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 55).replace(/-+$/, '') || 'pack';
}

async function freeSlug(base: string): Promise<string> {
  for (let index = 1; ; index++) {
    const slug = index === 1 ? base : `${base}-${index}`;
    if (RESERVED.has(slug)) continue;
    const { rowCount } = await query('SELECT 1 FROM endpoints WHERE slug = $1 UNION SELECT 1 FROM instances WHERE slug = $1', [slug]);
    if (!rowCount) return slug;
  }
}

const summary = `
  SELECT e.*, i.id AS instance_id, i.slug AS instance_slug, i.icon_url, i.minecraft_version, i.loader_type, i.loader_version, i.java_version, i.java_args,
    i.server_address, i.server_name, i.file_policies, i.player_options_backup, i.launcher_enabled, l.logo_url, l.accent_color,
    r.version_num AS active_version, r.published_at, r.total_files AS active_files, r.total_bytes AS active_bytes,
    COALESCE(w.files, 0) AS files, COALESCE(w.bytes, 0) AS bytes, u.username AS changed_by,
    COALESCE(p.can_write, FALSE) AS can_write, COALESCE(p.can_publish, FALSE) AS can_publish,
    COALESCE(o.display_name, o.username) AS owner_name, COALESCE(e.owner_id = $1 OR p.can_write, FALSE) AS mine
  FROM endpoints e
  LEFT JOIN users o ON o.id = e.owner_id
  LEFT JOIN LATERAL (SELECT * FROM instances WHERE endpoint_id = e.id ORDER BY created_at LIMIT 1) i ON TRUE
  LEFT JOIN launcher_projects l ON l.id = i.launcher_project_id
  LEFT JOIN LATERAL (SELECT * FROM releases WHERE endpoint_id = e.id AND is_active LIMIT 1) r ON TRUE
  LEFT JOIN LATERAL (SELECT COUNT(*) FILTER (WHERE NOT is_dir) AS files, SUM(size_bytes) AS bytes FROM workspace_files WHERE endpoint_id = e.id) w ON TRUE
  LEFT JOIN users u ON u.id = e.workspace_changed_by
  LEFT JOIN user_endpoint_permissions p ON p.endpoint_id = e.id AND p.user_id = $1`;

async function describe(row: any, role: any) {
  const pending = await pendingChanges(row.id);
  const base = getFilesBaseUrl();
  const media = /([a-f0-9]{64})$/i.exec(row.logo_url ?? row.icon_url ?? '')?.[1];
  const config = gameConfig(row);
  return {
    id: row.id, slug: row.slug, name: row.name, description: row.description ?? '',
    icon: media ? `/api/v2/media/${media}` : row.logo_url ?? row.icon_url ?? null, accent: row.accent_color ?? null,
    instanceId: row.instance_id ?? null, playSlug: row.instance_slug ?? null, launcherEnabled: Boolean(row.launcher_enabled),
    game: row.minecraft_version ? {
      minecraftVersion: row.minecraft_version, loader: row.loader_type, loaderVersion: row.loader_version,
      javaVersion: row.java_version, javaArgs: row.java_args ?? '', serverAddress: row.server_address ?? '', serverName: row.server_name ?? ''
    } : null,
    policies: { protected: config.file_policies.protected_paths, optional: config.file_policies.optional_mods, defaultOn: config.file_policies.default_on, cleanup: config.cleanup_rules },
    options: {
      autoPublish: row.auto_publish, autoClean: row.auto_clean, keepVersions: row.min_retained_versions, retentionDays: row.default_retention_days,
      quotaBytes: Number(row.quota_bytes), playerBackup: Boolean(row.player_options_backup)
    },
    files: Number(row.files), bytes: Number(row.bytes),
    active: row.active_version ? { version: row.active_version, publishedAt: row.published_at, files: Number(row.active_files), bytes: Number(row.active_bytes) } : null,
    pending: { files: pending.files.length, settings: pending.settings.length, automatic: Boolean(row.auto_publish && row.auto_publish_pending) },
    changedAt: row.workspace_changed_at, changedBy: row.changed_by ?? null, createdAt: row.created_at,
    links: { mineLaunched: `${base}/${row.slug}/index.php`, manifest: `${base}/${row.slug}/packpanel.json` },
    owner: row.owner_id ? { id: row.owner_id, name: row.owner_name } : null, mine: row.mine,
    access: accessOf(role, row)
  };
}

const CreateSchema = SettingsSchema.extend({
  name: z.string().trim().min(1, 'Donne un nom au pack.').max(128, 'Ce texte est trop long.'),
  slug: z.string().max(64).regex(slugPattern, 'L’adresse accepte les minuscules, chiffres et tirets.').optional(),
  minecraftVersion: z.string().min(1, 'Choisis une version de Minecraft.').max(32),
  loader: z.enum(['vanilla', 'forge', 'neoforge', 'fabric', 'quilt']).default('vanilla'),
  copyFrom: z.string().uuid().optional()
});

export async function packRoutes(server: FastifyInstance) {
  server.get('/', async req => {
    const { rows } = await query(`${summary} ORDER BY COALESCE(e.workspace_changed_at, e.updated_at) DESC`, [req.user!.userId]);
    const packs = [];
    for (const row of rows) packs.push(await describe(row, req.user!.role));
    return { packs };
  });

  server.post('/', async (req, reply) => {
    if (req.user!.role === 'viewer') throw new PackError('Tu ne peux pas créer de pack.', 403);
    const input = parseInput(CreateSchema, req.body);
    const source = input.copyFrom ? await findPack(req.user!, input.copyFrom) : null;
    const { slug: wanted, copyFrom: _copy, name, minecraftVersion, loader, loaderVersion, ...rest } = input;
    if (wanted) {
      const { rowCount } = await query('SELECT 1 FROM endpoints WHERE slug = $1', [wanted]);
      if (rowCount || RESERVED.has(wanted)) throw new PackError('Cette adresse est déjà prise. Choisis-en une autre.', 409);
    }
    await resolveGame(minecraftVersion, loader, loaderVersion);
    const slug = wanted ?? await freeSlug(slugify(name));
    const id = await withTransaction(async client => {
      const { rows: [created] } = await client.query(
        `INSERT INTO endpoints (slug, name, description, workspace_ready, owner_id) VALUES ($1, $2, $3, TRUE, $4) RETURNING id`, [slug, name, rest.description ?? '', req.user!.userId]);
      if (req.user!.role !== 'admin') await client.query(
        'INSERT INTO user_endpoint_permissions (user_id, endpoint_id, can_write, can_publish) VALUES ($1, $2, TRUE, TRUE)', [req.user!.userId, created.id]);
      return created.id as string;
    });
    try {
      const copied = source ? await currentConfig(source.id) : null;
      await updateSettings(id, {
        minecraftVersion, loader, loaderVersion: loaderVersion ?? null,
        ...(copied?.minecraft_version ? {
          javaVersion: copied.java_version, javaArgs: copied.java_args ?? '', serverAddress: copied.server_address ?? '', serverName: copied.server_name ?? '',
          protectedPaths: copied.file_policies.protected_paths, optionalMods: copied.file_policies.optional_mods, defaultOn: copied.file_policies.default_on
        } : {}),
        ...(copied ? { cleanupRules: copied.cleanup_rules } : {}), ...rest
      }, req.user!.userId);
      if (source && (await query('SELECT 1 FROM workspace_files WHERE endpoint_id = $1 AND NOT is_dir LIMIT 1', [source.id])).rowCount) {
        await importPack(id, source.id, req.user!.userId, 'replace');
      }
    } catch (error) {
      await query('DELETE FROM instances WHERE endpoint_id = $1', [id]);
      await query('DELETE FROM endpoints WHERE id = $1', [id]);
      throw error;
    }
    await recordAuditLog(req.user!.userId, 'create', 'pack', id, { slug, name, copiedFrom: source?.slug }, req.ip);
    return reply.status(201).send({ id, slug });
  });

  server.get('/:id', async req => {
    const pack = await packOf(req);
    const { rows: [row] } = await query(`${summary} WHERE e.id = $2`, [req.user!.userId, pack.id]);
    return { pack: await describe(row, req.user!.role) };
  });

  server.patch('/:id', async req => {
    const pack = await packOf(req, 'write');
    const input = parseInput(SettingsSchema, req.body);
    if (input.autoPublish && !pack.access.publish) throw new PackError('Tu ne peux pas publier ce pack.', 403);
    if (input.quotaBytes !== undefined && req.user!.role !== 'admin') throw new PackError('Seul un administrateur peut changer la taille maximale.', 403);
    if (input.playerBackup !== undefined && req.user!.role !== 'admin') throw new PackError('Seul un administrateur peut changer cette option.', 403);
    await updateSettings(pack.id, input, req.user!.userId);
    await recordAuditLog(req.user!.userId, 'update', 'pack', pack.id, { slug: pack.slug, settings: Object.keys(input) }, req.ip);
    const { rows: [row] } = await query(`${summary} WHERE e.id = $2`, [req.user!.userId, pack.id]);
    return { pack: await describe(row, req.user!.role) };
  });

  server.put('/:id/owner', async req => {
    if (req.user!.role !== 'admin') throw new PackError('Seul un administrateur peut changer le propriétaire.', 403);
    const pack = await packOf(req);
    const { userId } = parseInput(z.object({ userId: z.string().uuid() }), req.body);
    await withTransaction(async client => {
      const { rows: [owner] } = await client.query('SELECT role FROM users WHERE id = $1 AND suspended_at IS NULL FOR SHARE', [userId]);
      if (!owner) throw new PackError('Compte introuvable', 404);
      if (owner.role === 'viewer') throw new PackError('Ce compte est en lecture. Donne-lui d’abord le rôle Édition.', 409);
      await client.query('UPDATE endpoints SET owner_id = $2 WHERE id = $1', [pack.id, userId]);
      // An owner can always work on their pack. Administrators already can.
      if (owner.role !== 'admin') await client.query(
        `INSERT INTO user_endpoint_permissions (user_id, endpoint_id, can_write, can_publish) VALUES ($1, $2, TRUE, TRUE)
         ON CONFLICT (user_id, endpoint_id) DO UPDATE SET can_write = TRUE, can_publish = TRUE`, [userId, pack.id]);
      await notify(client, 'pack', pack.id);
    });
    await recordAuditLog(req.user!.userId, 'change_owner', 'pack', pack.id, { slug: pack.slug, name: pack.name, owner: userId }, req.ip);
    return { success: true };
  });

  server.delete('/:id', async req => {
    if (req.user!.role !== 'admin') throw new PackError('Seul un administrateur peut supprimer un pack.', 403);
    const pack = await packOf(req);
    const { confirm } = parseInput(z.object({ confirm: z.string() }), req.body);
    if (confirm !== pack.slug) throw new PackError('Le nom saisi ne correspond pas.');
    const directory = path.join(ENDPOINTS_DIR, pack.slug);
    const { rows: artifacts } = await query(
      'SELECT b.artifact_path FROM launcher_builds b JOIN instances i ON i.id = b.instance_id WHERE i.endpoint_id = $1 AND b.artifact_path IS NOT NULL', [pack.id]);
    await withTransaction(async client => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('endpoint_pub_' || $1::text))`, [pack.id]);
      await client.query(
        `DELETE FROM launcher_projects p USING instances i WHERE i.endpoint_id = $1 AND p.id = i.launcher_project_id
         AND NOT EXISTS (SELECT 1 FROM instances o WHERE o.launcher_project_id = p.id AND o.endpoint_id IS DISTINCT FROM $1)`, [pack.id]);
      await client.query('DELETE FROM instances WHERE endpoint_id = $1', [pack.id]);
      await client.query('DELETE FROM endpoints WHERE id = $1', [pack.id]);
      await notify(client, 'pack', pack.id);
    });
    await fs.promises.rm(directory, { recursive: true, force: true });
    for (const { artifact_path } of artifacts) for (const suffix of ['', '.update.json']) await fs.promises.rm(artifact_path + suffix, { force: true });
    await recordAuditLog(req.user!.userId, 'delete', 'pack', pack.id, { slug: pack.slug, name: pack.name }, req.ip);
    return { success: true };
  });

  server.get('/:id/changes', async req => {
    const pack = await packOf(req);
    const pending = await pendingChanges(pack.id);
    const current = await currentConfig(pack.id);
    const { rows: [active] } = await query('SELECT game_config FROM releases WHERE id = $1', [pending.activeId]);
    const before = active ? gameConfig(active.game_config) : null;
    const read = (config: any, key: string) => config?.[key] ?? config?.file_policies?.[key] ?? null;
    return {
      activeVersion: pending.activeVersion, files: pending.files,
      settings: pending.settings.map(key => ({ key, before: read(before, key), after: read(current, key) }))
    };
  });

  server.post('/:id/publish', async (req, reply) => {
    const pack = await packOf(req, 'publish');
    const { notes } = parseInput(z.object({ notes: z.string().trim().max(MAX_RELEASE_NOTES, 'Ce texte est trop long, 2 000 caractères au plus.').optional() }), req.body);
    const release = await publishPack(pack.id, req.user!.userId, { notes });
    await recordAuditLog(req.user!.userId, 'publish', 'pack', pack.id, { slug: pack.slug, version: release!.version }, req.ip);
    return reply.status(201).send(release);
  });

  /** Gives up unpublished changes and returns to the version players have. */
  server.post('/:id/discard', async req => {
    const pack = await packOf(req, 'write');
    const { paths, settings } = parseInput(z.object({ paths: z.array(z.string()).max(20000).optional(), settings: z.boolean().default(false) }), req.body);
    const { rows: [active] } = await query('SELECT id, game_config FROM releases WHERE endpoint_id = $1 AND is_active', [pack.id]);
    if (!active) throw new PackError('Ce pack n’a pas encore de version en ligne.', 409);
    const batchId = randomUUID();
    await withTransaction(async client => {
      if (settings && active.game_config?.minecraft_version) {
        const config = gameConfig(active.game_config);
        await client.query(
          `UPDATE instances SET minecraft_version = $2, loader_type = $3, loader_version = $4, java_version = COALESCE($5, java_version), java_args = $6,
             server_address = $7, server_name = $8, file_policies = $9, updated_at = NOW() WHERE endpoint_id = $1`,
          [pack.id, config.minecraft_version, config.loader_type, config.loader_version, config.java_version, config.java_args ?? '', config.server_address, config.server_name, JSON.stringify(config.file_policies)]);
        if (active.game_config.cleanup_rules) await client.query('UPDATE endpoints SET cleanup_rules = $2 WHERE id = $1', [pack.id, JSON.stringify(config.cleanup_rules)]);
      }
      if (!paths || paths.length) await resetToRelease(client, pack.id, active.id, { userId: req.user!.userId, source: 'web', action: 'discard', batchId }, paths);
      const pending = await pendingChanges(pack.id, client.query.bind(client) as typeof query);
      if (!pending.files.length && !pending.settings.length) await client.query('UPDATE endpoints SET auto_publish_pending = FALSE WHERE id = $1', [pack.id]);
      await notify(client, 'pack', pack.id);
    });
    return { success: true, batchId };
  });

  server.get('/:id/versions', async req => {
    const pack = await packOf(req);
    const { rows } = await query(
      `SELECT r.id, r.version_num, r.status, r.is_active, r.is_pinned, r.release_notes, r.total_files, r.total_bytes, r.created_at, r.published_at, r.game_config, u.username
       FROM releases r LEFT JOIN users u ON u.id = r.created_by_user_id WHERE r.endpoint_id = $1 ORDER BY r.version_num DESC`, [pack.id]);
    return {
      versions: rows.map(row => ({
        id: row.id, version: row.version_num, draft: !row.published_at && row.status !== 'published', active: row.is_active, pinned: row.is_pinned,
        notes: row.release_notes ?? '', files: row.total_files, bytes: Number(row.total_bytes), createdAt: row.published_at ?? row.created_at, author: row.username ?? null,
        minecraftVersion: row.game_config?.minecraft_version ?? null, loader: row.game_config?.loader_type ?? null, loaderVersion: row.game_config?.loader_version ?? null
      }))
    };
  });

  /** What changed in a version, compared with the one published before it. */
  server.get('/:id/versions/:version/changes', async req => {
    const pack = await packOf(req);
    const { version } = req.params as { version: string };
    const { rows: [target] } = await query('SELECT id, version_num FROM releases WHERE endpoint_id = $1 AND id::text = $2', [pack.id, version]);
    if (!target) throw new PackError('Version introuvable', 404);
    const { rows: [previous] } = await query(
      `SELECT id, version_num FROM releases WHERE endpoint_id = $1 AND version_num < $2 AND published_at IS NOT NULL ORDER BY version_num DESC LIMIT 1`, [pack.id, target.version_num]);
    const { rows } = await query(
      `SELECT COALESCE(n.relative_path, o.relative_path) AS path, n.size_bytes AS size, o.size_bytes AS previous,
         CASE WHEN o.relative_path IS NULL THEN 'added' WHEN n.relative_path IS NULL THEN 'removed' ELSE 'modified' END AS status
       FROM (SELECT * FROM release_files WHERE release_id = $1 AND NOT is_dir) n
       FULL JOIN (SELECT * FROM release_files WHERE release_id = $2 AND NOT is_dir) o ON o.relative_path = n.relative_path
       WHERE n.sha256 IS DISTINCT FROM o.sha256 ORDER BY 1`, [target.id, previous?.id ?? null]);
    return { comparedTo: previous?.version_num ?? null, files: rows.map(row => ({ path: row.path, status: row.status, size: Number(row.size ?? 0), previousSize: Number(row.previous ?? 0) })) };
  });

  server.post('/:id/versions/:version/restore', async req => {
    const pack = await packOf(req, 'publish');
    const result = await restoreVersion(pack.id, (req.params as { version: string }).version, req.user!.userId);
    await recordAuditLog(req.user!.userId, 'restore', 'pack', pack.id, { slug: pack.slug, version: result.version }, req.ip);
    return result;
  });

  server.patch('/:id/versions/:version', async req => {
    const pack = await packOf(req, 'publish');
    const input = parseInput(z.object({ pinned: z.boolean().optional(), notes: z.string().trim().max(MAX_RELEASE_NOTES, 'Ce texte est trop long, 2 000 caractères au plus.').optional() }), req.body);
    const { rows: [row] } = await query(
      `UPDATE releases SET is_pinned = COALESCE($3, is_pinned), release_notes = CASE WHEN $4::text IS NULL THEN release_notes ELSE NULLIF($4, '') END
       WHERE endpoint_id = $1 AND id::text = $2 RETURNING is_active`, [pack.id, (req.params as { version: string }).version, input.pinned ?? null, input.notes ?? null]);
    if (!row) throw new PackError('Version introuvable', 404);
    if (row.is_active && input.notes !== undefined) await refreshPlayerManifest(pack.id);
    await notify({ query }, 'pack', pack.id);
    return { success: true };
  });

  server.delete('/:id/versions/:version', async req => {
    const pack = await packOf(req, 'publish');
    const { version } = req.params as { version: string };
    if (!z.string().uuid().safeParse(version).success) throw new PackError('Version introuvable', 404);
    if (!await deleteVersions(pack.id, [version])) throw new PackError('Une version en ligne ou protégée ne peut pas être supprimée.', 409);
    await recordAuditLog(req.user!.userId, 'delete_version', 'pack', pack.id, { slug: pack.slug }, req.ip);
    return { success: true };
  });

  server.post('/:id/versions/cleanup', async req => {
    const pack = await packOf(req, 'publish');
    const { keep, days, preview } = parseInput(z.object({ keep: z.number().int().min(0).max(1000), days: z.number().int().min(0).max(3650).default(0), preview: z.boolean().default(false) }), req.body);
    const old = await cleanableVersions(pack.id, keep, days);
    if (preview) return { count: old.length };
    const count = old.length ? await deleteVersions(pack.id, old.map(version => version.id)) : 0;
    await recordAuditLog(req.user!.userId, 'delete_version', 'pack', pack.id, { slug: pack.slug, count }, req.ip);
    return { count };
  });

  server.get('/:id/history', async req => {
    const pack = await packOf(req);
    const { rows } = await query(
      `SELECT c.batch_id, MIN(c.source) AS source, (ARRAY_AGG(c.action ORDER BY c.id))[1] AS action, u.username, MAX(c.created_at) AS at, BOOL_AND(c.undone_at IS NOT NULL) AS undone,
         COUNT(DISTINCT lower(c.path)) FILTER (WHERE NOT COALESCE(c.after_dir, c.before_dir)) AS files, COUNT(DISTINCT lower(c.path)) AS items,
         (ARRAY_AGG(DISTINCT COALESCE(c.after_path, c.before_path)))[1:6] AS paths
       FROM workspace_changes c LEFT JOIN users u ON u.id = c.user_id WHERE c.endpoint_id = $1
       GROUP BY c.batch_id, u.username ORDER BY MAX(c.id) DESC LIMIT 100`, [pack.id]);
    return { history: rows.map(row => ({ id: row.batch_id, source: row.source, action: row.action, user: row.username, at: row.at, undone: row.undone, files: Number(row.files), items: Number(row.items), paths: row.paths })) };
  });

  server.post('/:id/history/:batch/undo', async req => {
    const pack = await packOf(req, 'write');
    const { batch } = req.params as { batch: string };
    if (!z.string().uuid().safeParse(batch).success) throw new PackError('Action introuvable', 404);
    const count = await undoBatch(pack.id, batch, { userId: req.user!.userId, source: 'web', action: 'undo', batchId: randomUUID() });
    return { count };
  });

  server.get('/:id/tasks', async req => {
    const pack = await packOf(req);
    const { rows } = await query(
      `SELECT id, job_type, status, progress, error_message, result, payload->>'label' AS label, created_at, completed_at FROM jobs
       WHERE endpoint_id = $1 AND (status IN ('pending', 'running') OR completed_at > NOW() - INTERVAL '1 day') ORDER BY created_at DESC LIMIT 20`, [pack.id]);
    return { tasks: rows.map(row => ({ id: row.id, type: row.job_type, status: row.status, progress: row.progress, error: row.error_message, result: row.result, label: row.label, createdAt: row.created_at, completedAt: row.completed_at })) };
  });

  const probes = new Set<string>();
  server.post('/:id/server-status', async (req, reply) => {
    const pack = await packOf(req);
    const instance = await firstInstance({ query }, pack.id);
    const address = instance?.server_address as string | null;
    if (!address?.trim()) return { address: null, status: 'invalid_address' };
    if (probes.has(pack.id) || probes.size >= 8) return reply.header('Retry-After', '5').status(429).send({ error: 'Vérification déjà en cours. Réessaie dans quelques secondes.' });
    probes.add(pack.id);
    try { return { ...await probeMinecraftStatus(address), address, checkedAt: new Date().toISOString() }; }
    finally { probes.delete(pack.id); }
  });

  server.get('/:id/logs', async (req, reply) => {
    if (req.user!.role !== 'admin') throw new PackError('Seul un administrateur peut lire les journaux des joueurs.', 403);
    const pack = await packOf(req);
    const { rows } = await query(
      `SELECT l.id, l.player, l.exit_code, l.created_at FROM player_game_logs l JOIN instances i ON i.id = l.instance_id
       WHERE i.endpoint_id = $1 AND l.created_at >= NOW() - INTERVAL '30 days' ORDER BY l.created_at DESC, l.id DESC LIMIT 200`, [pack.id]);
    return reply.header('Cache-Control', 'private, no-store').send({ logs: rows.map(row => ({ id: row.id, player: row.player, exitCode: row.exit_code, at: row.created_at })) });
  });

  server.get('/:id/logs/:log', async (req, reply) => {
    if (req.user!.role !== 'admin') throw new PackError('Seul un administrateur peut lire les journaux des joueurs.', 403);
    const pack = await packOf(req);
    const { rows: [row] } = await query(
      `SELECT l.log FROM player_game_logs l JOIN instances i ON i.id = l.instance_id WHERE i.endpoint_id = $1 AND l.id::text = $2
       AND l.created_at >= NOW() - INTERVAL '30 days'`, [pack.id, (req.params as { log: string }).log]);
    if (!row) throw new PackError('Journal introuvable', 404);
    return reply.header('Cache-Control', 'private, no-store').send(row);
  });

  server.delete('/:id/logs', async req => {
    if (req.user!.role !== 'admin') throw new PackError('Seul un administrateur peut lire les journaux des joueurs.', 403);
    const pack = await packOf(req);
    const { rowCount } = await query('DELETE FROM player_game_logs l USING instances i WHERE i.id = l.instance_id AND i.endpoint_id = $1', [pack.id]);
    return { count: rowCount };
  });
}
