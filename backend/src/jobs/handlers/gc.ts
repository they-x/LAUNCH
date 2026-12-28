import fs from 'node:fs';
import { query } from '../../db';
import { getObjectPath } from '../../storage/cas';
import { cleanTemporaryFiles } from '../../packs/objects';
import { cleanableVersions, deleteVersions } from '../../packs/publish';

const UNREFERENCED = `
  NOT EXISTS (SELECT 1 FROM release_files f WHERE f.sha256 = o.sha256)
  AND NOT EXISTS (SELECT 1 FROM workspace_files f WHERE f.sha256 = o.sha256)
  AND NOT EXISTS (SELECT 1 FROM workspace_changes c WHERE c.before_sha256 = o.sha256)
  AND NOT EXISTS (SELECT 1 FROM file_history h WHERE h.previous_sha256 = o.sha256 OR h.new_sha256 = o.sha256)
  AND NOT EXISTS (SELECT 1 FROM upload_files f JOIN upload_sessions s ON s.id = f.session_id
    WHERE f.sha256 = o.sha256 AND s.status NOT IN ('completed', 'failed', 'cancelled'))
  AND NOT EXISTS (SELECT 1 FROM launcher_projects p WHERE concat_ws(' ', p.logo_url, p.background_url, p.icon_url) LIKE '%' || o.sha256 || '%')
  AND NOT EXISTS (SELECT 1 FROM instances i WHERE i.icon_url LIKE '%' || o.sha256 || '%')`;

export async function handleGarbageCollection(): Promise<{ deletedVersions: number; deletedObjects: number; freedBytes: number }> {
  await query("DELETE FROM player_game_logs WHERE created_at < NOW() - INTERVAL '30 days'");
  await query("DELETE FROM integration_players WHERE updated_at < NOW() - INTERVAL '180 days'");
  await query("DELETE FROM workspace_changes WHERE created_at < NOW() - INTERVAL '30 days'");
  await query("DELETE FROM sessions WHERE expires_at < NOW()");
  await query("DELETE FROM jobs WHERE status IN ('completed', 'failed', 'cancelled') AND created_at < NOW() - INTERVAL '30 days'");
  await cleanTemporaryFiles();

  let deletedVersions = 0;
  const { rows: packs } = await query('SELECT id, min_retained_versions, default_retention_days FROM endpoints WHERE auto_clean');
  for (const pack of packs) {
    const old = await cleanableVersions(pack.id, pack.min_retained_versions, pack.default_retention_days);
    if (old.length) deletedVersions += await deleteVersions(pack.id, old.map(version => version.id));
  }

  let deletedObjects = 0;
  let freedBytes = 0;
  for (;;) {
    const { rows: orphans } = await query(
      `SELECT sha256, size_bytes FROM objects o WHERE created_at < NOW() - INTERVAL '1 day' AND ${UNREFERENCED} LIMIT 500`);
    let removed = 0;
    for (const object of orphans) {
      // Foreign keys refuse an object that has just been used again.
      const result = await query(`DELETE FROM objects o WHERE sha256 = $1 AND created_at < NOW() - INTERVAL '1 day' AND ${UNREFERENCED}`, [object.sha256])
        .catch(error => { if (error.code === '23503') return { rowCount: 0 }; throw error; });
      if (!result.rowCount) continue;
      await fs.promises.rm(getObjectPath(object.sha256), { force: true });
      removed++;
      freedBytes += Number(object.size_bytes);
    }
    deletedObjects += removed;
    if (!removed || orphans.length < 500) return { deletedVersions, deletedObjects, freedBytes };
  }
}
