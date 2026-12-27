import type { FastifyInstance } from 'fastify';
import { query } from '../../db';
import { getFilesBaseUrl } from '../../config';
import { authenticateRequest } from '../../auth/middleware';
import { launcherBranding } from '../../build/launcher-branding';
import { buildInstanceManifest } from '../../packs/publish';
import { PackError } from '../../packs/tree';

/** Addresses used by the SDK and by custom launchers. */
export async function compatibilityRoutes(server: FastifyInstance) {
  server.addHook('preHandler', authenticateRequest);

  server.get('/instances/:id/manifest', async req => {
    const manifest = await buildInstanceManifest((req.params as { id: string }).id);
    if (!manifest) throw new PackError('Manifeste introuvable ou aucune version active', 404);
    return manifest;
  });

  server.get('/launchers/:id/config', async req => {
    const { rows: [launcher] } = await query('SELECT * FROM launcher_projects WHERE id::text = $1 OR slug = $1', [(req.params as { id: string }).id]);
    if (!launcher) throw new PackError('Projet introuvable', 404);
    const { rows: instances } = await query(
      `SELECT i.id, i.name, i.slug, i.icon_url, l.is_default, e.slug AS endpoint_slug FROM launcher_project_instances l
       JOIN instances i ON i.id = l.instance_id LEFT JOIN endpoints e ON e.id = i.endpoint_id WHERE l.launcher_project_id = $1 ORDER BY l.sort_order`, [launcher.id]);
    return {
      formatVersion: 2, launcherId: launcher.id, name: launcher.name, slug: launcher.slug, template: launcher.template, branding: launcherBranding(launcher),
      auth: { microsoft: launcher.auth_microsoft, offline: launcher.auth_offline },
      instances: instances.map(instance => ({
        id: instance.id, slug: instance.slug, name: instance.name, manifestUrl: `${getFilesBaseUrl()}/${instance.endpoint_slug || instance.slug}/packpanel.json`,
        isDefault: instance.is_default, iconUrl: instance.icon_url || undefined
      }))
    };
  });
}
