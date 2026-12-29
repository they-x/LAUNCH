import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { query, withTransaction } from '../../db';
import { config, getFilesBaseUrl } from '../../config';
import { recordAuditLog } from '../../auth/middleware';
import { reserveLauncherBuild } from '../../build/launcher-builder';
import { publicMediaUrl } from '../../build/launcher-branding';
import { getObjectPath, storeBufferInCas } from '../../storage/cas';
import { hashBuffer } from '../../storage/hasher';
import { PackError } from '../../packs/tree';
import { firstInstance } from '../../packs/settings';
import { launcherArchivePath, packIcon, sendLauncherArchive } from '../routes/player';
import { Need, Pack, packOf, parseInput } from './access';

export function imageMime(buffer: Buffer) {
  if (buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'image/png';
  if (buffer.subarray(0, 3).toString('hex') === 'ffd8ff') return 'image/jpeg';
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (/^GIF8[79]a$/.test(buffer.toString('ascii', 0, 6))) return 'image/gif';
  if (/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(buffer.toString('utf8', 0, 512).trimStart())) return 'image/svg+xml';
  return null;
}

const link = z.string().trim().max(500, 'Ce texte est trop long.').refine(value => !value || (/^https?:\/\//i.test(value) && URL.canParse(value)), 'Entre une adresse web complète, avec https://.');
const LauncherSchema = z.object({
  title: z.string().trim().min(1, 'Donne un nom au launcher.').max(128, 'Ce texte est trop long.'),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Couleur invalide'),
  discordUrl: link,
  websiteUrl: link,
  playerBackup: z.boolean()
}).partial();
const PLATFORMS = ['windows', 'linux', 'macos', 'macos-arm64'] as const;
const MEDIA = { logo: 'logo_url', background: 'background_url', icon: 'icon_url' } as const;

export async function launcherRoutes(server: FastifyInstance) {
  server.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: 10 * 1024 * 1024 }, (_req, payload, done) => done(null, payload));

  async function open(req: FastifyRequest, need: Need = 'read', required = true): Promise<{ pack: Pack; instance: any }> {
    const pack = await packOf(req, need);
    const instance = await firstInstance({ query }, pack.id);
    if (required && !instance?.launcher_project_id) throw new PackError('Active d’abord le launcher de ce pack.', 409);
    return { pack, instance };
  }

  async function describe(pack: Pack, instance: any) {
    const { rows: [project] } = await query('SELECT * FROM launcher_projects WHERE id = $1', [instance?.launcher_project_id ?? null]);
    const { rows: [state] } = await query('SELECT EXISTS (SELECT 1 FROM releases WHERE endpoint_id = $1 AND is_active) AS published', [pack.id]);
    const builds = project ? (await query(
      `SELECT b.*, u.username FROM launcher_builds b LEFT JOIN users u ON u.id = b.created_by_user_id
       WHERE b.launcher_project_id = $1 AND (b.instance_id = $2 OR b.instance_id IS NULL) AND b.removed_at IS NULL ORDER BY (b.shared_at IS NOT NULL) DESC, b.created_at DESC LIMIT 50`,
      [project.id, instance.id])).rows : [];
    const preview = (url: string | null) => {
      const stored = /\/media\/([a-f0-9]{64})$/i.exec(publicMediaUrl(url) ?? '');
      return stored ? `/api/v2/media/${stored[1]}` : url;
    };
    return {
      hasGame: Boolean(instance), enabled: Boolean(instance?.launcher_enabled), published: state.published,
      playUrl: instance ? `${getFilesBaseUrl()}/play/${instance.slug}` : null, playerBackup: Boolean(instance?.player_options_backup),
      launcher: project ? {
        title: project.title, accentColor: project.accent_color, discordUrl: project.discord_url ?? '', websiteUrl: project.website_url ?? '',
        logo: preview(project.logo_url), background: preview(project.background_url), icon: preview(project.icon_url)
      } : null,
      builds: await Promise.all(builds.map(async build => ({
        id: build.id, platform: build.target_os, format: build.artifact_format, version: build.version, status: build.status, stage: build.stage,
        error: build.error_message, size: Number(build.artifact_size), sha256: build.artifact_sha256, shared: Boolean(build.shared_at), automatic: build.automatic,
        available: Boolean(await launcherArchivePath(build.artifact_path)), createdAt: build.created_at, author: build.username ?? null
      })))
    };
  }

  server.get('/:id/launcher', async req => {
    const { pack, instance } = await open(req, 'read', false);
    return describe(pack, instance);
  });

  /** The application icon as players will see it, drawn from the pack's images. */
  server.get('/:id/launcher/app-icon', async (req, reply) => {
    const { instance } = await open(req);
    const { rows: [project] } = await query('SELECT accent_color, icon_url, logo_url, background_url FROM launcher_projects WHERE id = $1', [instance.launcher_project_id]);
    return reply.type('image/png').header('Cache-Control', 'private, no-cache').send(await packIcon(project));
  });

  server.put('/:id/launcher/enabled', async req => {
    const pack = await packOf(req, 'write');
    const { enabled } = parseInput(z.object({ enabled: z.boolean() }), req.body);
    await withTransaction(async client => {
      const instance = await firstInstance(client, pack.id, true);
      if (!instance) throw new PackError('Choisis d’abord la version de Minecraft du pack.', 409, 'no_game');
      let projectId = instance.launcher_project_id;
      if (!projectId && enabled) {
        const insert = `INSERT INTO launcher_projects (name, slug, title, template, accent_color, created_by_user_id, distribution_fqdn)
          VALUES ($1, $2, $3, 'community', '#22a06b', $4, $5) ON CONFLICT (slug) DO NOTHING RETURNING id`;
        const values = [instance.name, `${instance.slug.slice(0, 55)}-launcher`, instance.name, req.user!.userId, config.FILES_FQDN];
        projectId = (await client.query(insert, values)).rows[0]?.id;
        while (!projectId) {
          values[1] = `launcher-${randomUUID()}`;
          projectId = (await client.query(insert, values)).rows[0]?.id;
        }
      }
      if (projectId) await client.query(
        `INSERT INTO launcher_project_instances (launcher_project_id, instance_id, is_default, sort_order) VALUES ($1, $2, TRUE, 0) ON CONFLICT DO NOTHING`, [projectId, instance.id]);
      await client.query('UPDATE instances SET launcher_enabled = $2, launcher_project_id = $3 WHERE id = $1', [instance.id, enabled, projectId]);
    });
    await recordAuditLog(req.user!.userId, enabled ? 'enable_launcher' : 'disable_launcher', 'pack', pack.id, { slug: pack.slug }, req.ip);
    return describe(pack, await firstInstance({ query }, pack.id));
  });

  server.patch('/:id/launcher', async req => {
    const { pack, instance } = await open(req, 'write');
    const input = parseInput(LauncherSchema, req.body);
    if (input.playerBackup !== undefined && req.user!.role !== 'admin') throw new PackError('Seul un administrateur peut changer cette option.', 403);
    await query(
      `UPDATE launcher_projects SET title = COALESCE($2, title), accent_color = COALESCE($3, accent_color),
         discord_url = NULLIF(COALESCE($4, discord_url), ''), website_url = NULLIF(COALESCE($5, website_url), ''), updated_at = NOW() WHERE id = $1`,
      [instance.launcher_project_id, input.title ?? null, input.accentColor ?? null, input.discordUrl ?? null, input.websiteUrl ?? null]);
    if (input.playerBackup !== undefined) await query('UPDATE instances SET player_options_backup = $2 WHERE id = $1', [instance.id, input.playerBackup]);
    await recordAuditLog(req.user!.userId, 'update_launcher', 'pack', pack.id, { slug: pack.slug, settings: Object.keys(input) }, req.ip);
    return describe(pack, await firstInstance({ query }, pack.id));
  });

  const mediaColumn = (req: FastifyRequest) => {
    const column = MEDIA[(req.params as { kind: string }).kind as keyof typeof MEDIA];
    if (!column) throw new PackError('Image inconnue', 404);
    return column;
  };

  server.put('/:id/launcher/media/:kind', async req => {
    const { pack, instance } = await open(req, 'write');
    const column = mediaColumn(req);
    const buffer = req.body as Buffer;
    if (!Buffer.isBuffer(buffer) || !imageMime(buffer)) throw new PackError('Format d’image non pris en charge. Utilise PNG, JPG, WebP, GIF ou SVG.');
    const { sha1, sha256 } = hashBuffer(buffer);
    await storeBufferInCas(buffer, sha256, sha1);
    await query(`UPDATE launcher_projects SET ${column} = $2, updated_at = NOW() WHERE id = $1`, [instance.launcher_project_id, `${getFilesBaseUrl()}/media/${sha256}`]);
    return describe(pack, instance);
  });

  server.delete('/:id/launcher/media/:kind', async req => {
    const { pack, instance } = await open(req, 'write');
    await query(`UPDATE launcher_projects SET ${mediaColumn(req)} = NULL, updated_at = NOW() WHERE id = $1`, [instance.launcher_project_id]);
    return describe(pack, instance);
  });

  server.post('/:id/launcher/builds', async (req, reply) => {
    const { pack, instance } = await open(req, 'write');
    if (!instance.launcher_enabled) throw new PackError('Active d’abord le launcher de ce pack.', 409);
    const { platforms } = parseInput(z.object({ platforms: z.array(z.enum(PLATFORMS)).min(1, 'Choisis au moins un système.').transform(list => [...new Set(list)]) }), req.body);
    for (const targetOs of platforms) {
      const build = await reserveLauncherBuild({ launcherProjectId: instance.launcher_project_id, instanceId: instance.id, targetOs, artifactFormat: 'native', userId: req.user!.userId }, true);
      if (!build) throw new PackError('Launcher introuvable', 404);
    }
    await recordAuditLog(req.user!.userId, 'build_launcher', 'pack', pack.id, { slug: pack.slug, platforms }, req.ip);
    return reply.status(202).send(await describe(pack, instance));
  });

  server.put('/:id/launcher/builds/:build/shared', async req => {
    const { pack, instance } = await open(req, 'publish');
    const { build: buildId } = req.params as { build: string };
    const { shared } = parseInput(z.object({ shared: z.boolean() }), req.body);
    await withTransaction(async client => {
      await firstInstance(client, pack.id, true);
      const { rows: [build] } = await client.query(
        `SELECT id, target_os, artifact_path FROM launcher_builds WHERE id::text = $1 AND instance_id = $2 AND launcher_project_id = $3 AND status = 'completed'`,
        [buildId, instance.id, instance.launcher_project_id]);
      if (!build) throw new PackError('Installeur introuvable', 404);
      if (shared) {
        const { rowCount } = await client.query('SELECT 1 FROM releases WHERE endpoint_id = $1 AND is_active', [pack.id]);
        if (!rowCount || !instance.launcher_enabled || !await launcherArchivePath(build.artifact_path)) throw new PackError('Publie le pack et active le launcher avant de partager un installeur.', 409);
        await client.query('UPDATE launcher_builds SET shared_at = NULL WHERE instance_id = $1 AND target_os = $2 AND shared_at IS NOT NULL AND id <> $3', [instance.id, build.target_os, build.id]);
      }
      await client.query('UPDATE launcher_builds SET shared_at = CASE WHEN $2 THEN COALESCE(shared_at, NOW()) ELSE NULL END WHERE id = $1', [build.id, shared]);
    });
    await recordAuditLog(req.user!.userId, shared ? 'share_launcher' : 'unshare_launcher', 'pack', pack.id, { slug: pack.slug }, req.ip);
    return describe(pack, instance);
  });

  server.delete('/:id/launcher/builds/:build', async req => {
    const { pack, instance } = await open(req, 'publish');
    const { rows: [build] } = await query(
      `UPDATE launcher_builds SET removed_at = NOW() WHERE id::text = $1 AND launcher_project_id = $2 AND (instance_id = $3 OR instance_id IS NULL)
       AND status IN ('completed', 'failed') AND shared_at IS NULL AND removed_at IS NULL RETURNING artifact_path`,
      [(req.params as { build: string }).build, instance.launcher_project_id, instance.id]);
    if (!build) throw new PackError('Arrête le partage de cet installeur avant de le supprimer.', 409);
    const artifact = await launcherArchivePath(build.artifact_path);
    if (artifact) for (const suffix of ['', '.update.json']) await fs.promises.rm(artifact.file + suffix, { force: true });
    return describe(pack, instance);
  });

  server.route({
    method: ['GET', 'HEAD'], url: '/:id/launcher/builds/:build/download',
    handler: async (req, reply) => {
      const { instance } = await open(req);
      const { rows: [build] } = await query(
        `SELECT artifact_path, artifact_sha256, target_os, (SELECT title FROM launcher_projects WHERE id = launcher_project_id) AS title FROM launcher_builds WHERE id::text = $1 AND status = 'completed' AND launcher_project_id = $2 AND (instance_id = $3 OR instance_id IS NULL)`,
        [(req.params as { build: string }).build, instance.launcher_project_id, instance.id]);
      if (!build) throw new PackError('Installeur introuvable', 404);
      return sendLauncherArchive(req, reply, build);
    }
  });
}

/** Images shown by launchers. Their address contains the hash of the content. */
export async function mediaRoutes(server: FastifyInstance) {
  server.get('/media/:sha256', async (req, reply) => {
    const { sha256 } = req.params as { sha256: string };
    const missing = () => reply.status(404).send({ error: 'Image introuvable' });
    if (!/^[a-f0-9]{64}$/.test(sha256)) return missing();
    const { rowCount } = await query(
      `SELECT 1 FROM launcher_projects WHERE concat_ws(' ', logo_url, background_url, icon_url) LIKE '%' || $1 || '%'
       UNION ALL SELECT 1 FROM instances WHERE icon_url LIKE '%' || $1 || '%' LIMIT 1`, [sha256]);
    if (!rowCount) return missing();
    const buffer = await fs.promises.readFile(getObjectPath(sha256)).catch(() => null);
    const mime = buffer && buffer.length <= 10 * 1024 * 1024 && imageMime(buffer);
    if (!buffer || !mime) return missing();
    return reply.type(mime).header('X-Content-Type-Options', 'nosniff').header('Content-Security-Policy', "sandbox; default-src 'none'")
      .header('Cache-Control', 'public, max-age=31536000, immutable').send(buffer);
  });
}
