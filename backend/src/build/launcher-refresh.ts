import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../config';
import { query, withTransaction } from '../db';
import { reserveLauncherBuild, type BuildLauncherOptions } from './launcher-builder';

const ATTEMPTS = 3;
// Older Windows installers were .msi files. Their replacement is the current kind.
const FORMAT = `CASE WHEN artifact_format = 'installer' THEN 'native' ELSE artifact_format END`;

/**
 * Prepares a new installer wherever a pack still offers one made from older launcher sources, on every instance and platform.
 * The old installer stays available until its replacement is ready. A replacement that fails is tried again later, three times in all.
 */
export async function refreshOutdatedBuilds(revision: string): Promise<number> {
  const { rows } = await query(
    `SELECT b.launcher_project_id, b.instance_id, b.target_os, b.format
     FROM (SELECT *, ${FORMAT} AS format FROM launcher_builds WHERE removed_at IS NULL AND instance_id IS NOT NULL) b
     WHERE EXISTS (SELECT 1 FROM launcher_project_instances l WHERE l.launcher_project_id = b.launcher_project_id AND l.instance_id = b.instance_id)
     GROUP BY 1, 2, 3, 4
     HAVING NOT bool_or(b.status IN ('pending', 'building'))
       AND (bool_or(b.status = 'completed' AND b.shared_at IS NOT NULL AND b.revision IS DISTINCT FROM $1)
         OR (bool_or(b.status = 'completed') AND NOT bool_or(b.status = 'completed' AND b.revision IS NOT DISTINCT FROM $1)))
       AND COUNT(*) FILTER (WHERE b.automatic AND b.status = 'failed' AND b.revision = $1) < ${ATTEMPTS}
       AND COALESCE(MAX(b.completed_at) FILTER (WHERE b.automatic AND b.status = 'failed' AND b.revision = $1), '-infinity') < NOW() - INTERVAL '10 minutes'
     ORDER BY bool_or(b.shared_at IS NOT NULL) DESC, MAX(b.created_at) DESC`, [revision]);
  let started = 0;
  for (const row of rows) {
    const build = await reserveLauncherBuild({
      launcherProjectId: row.launcher_project_id, instanceId: row.instance_id, targetOs: row.target_os as BuildLauncherOptions['targetOs'],
      artifactFormat: row.format, automatic: true
    }, true);
    if (build && !build.existing) started++;
  }
  return started;
}

/** Puts a finished replacement in the place of the older installers, shared if one of them was. Installers made by hand never replace anything. */
export async function replaceOlderBuilds(buildId: string): Promise<void> {
  const old = await withTransaction(async client => {
    const { rows: [build] } = await client.query(
      `SELECT id, launcher_project_id, instance_id, target_os, artifact_format, revision FROM launcher_builds
       WHERE id = $1 AND automatic AND status = 'completed' AND removed_at IS NULL AND revision IS NOT NULL`, [buildId]);
    if (!build) return [];
    // The panel takes the same lock before it changes what is shared.
    await client.query('SELECT id FROM instances WHERE id = $1 FOR UPDATE', [build.instance_id]);
    const { rows } = await client.query(
      `SELECT id, artifact_path, shared_at FROM launcher_builds
       WHERE launcher_project_id = $1 AND instance_id = $2 AND target_os = $3 AND ${FORMAT} = $4 AND id <> $5
         AND status = 'completed' AND removed_at IS NULL AND revision IS DISTINCT FROM $6 FOR UPDATE`,
      [build.launcher_project_id, build.instance_id, build.target_os, build.artifact_format, build.id, build.revision]);
    await client.query('UPDATE launcher_builds SET shared_at = NULL, removed_at = NOW() WHERE id = ANY($1::uuid[])', [rows.map(row => row.id)]);
    if (rows.some(row => row.shared_at)) await client.query('UPDATE launcher_builds SET shared_at = NOW() WHERE id = $1', [build.id]);
    return rows;
  });
  for (const { artifact_path: file } of old) {
    if (file && path.resolve(path.dirname(file)) === path.resolve(DATA_DIR, 'builds')) for (const suffix of ['', '.update.json']) await fs.promises.rm(file + suffix, { force: true });
  }
}
