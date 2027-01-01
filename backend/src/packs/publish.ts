import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { InstanceManifestV2Schema, playerNotes } from '@packpanel/protocol';
import { query, withTransaction } from '../db';
import { ENDPOINTS_DIR, getFilesBaseUrl } from '../config';
import { linkObjectToRelease } from '../storage/cas';
import { buildMineLaunchedManifest, validateMineLaunchedContract } from '../storage/manifest';
import { encodeUrlPath, isPublicPackPath } from '../storage/paths';
import { PackError } from './tree';
import { lockWorkspace, notify, resetToRelease } from './workspace';

export const DEFAULT_PROTECTED = ['saves/', 'screenshots/', 'options.txt', 'optionsof.txt', 'usercache.json', 'servers.dat'];

export interface GameConfig {
  minecraft_version: string | null;
  loader_type: string | null;
  loader_version: string | null;
  java_version: number | null;
  java_args: string | null;
  server_address: string | null;
  server_name: string | null;
  file_policies: { protected_paths: string[]; optional_mods: string[]; default_on: string[] };
  cleanup_rules: string[];
}

const parse = (value: any) => typeof value === 'string' ? JSON.parse(value) : value;

/** One shape for current settings and for snapshots saved by older versions. */
export function gameConfig(source: any): GameConfig {
  const policies = parse(source?.file_policies) ?? {};
  const text = (value: any) => value ? String(value) : null;
  return {
    minecraft_version: text(source?.minecraft_version),
    loader_type: text(source?.loader_type),
    loader_version: text(source?.loader_version),
    java_version: source?.java_version ? Number(source.java_version) : null,
    java_args: text(source?.java_args),
    server_address: text(source?.server_address),
    server_name: text(source?.server_name),
    file_policies: {
      protected_paths: policies.protected_paths ?? [],
      optional_mods: policies.optional_mods ?? [],
      default_on: policies.default_on ?? []
    },
    cleanup_rules: parse(source?.cleanup_rules) ?? ['mods']
  };
}

export async function currentConfig(endpointId: string, execute: typeof query = query): Promise<GameConfig> {
  const { rows: [row] } = await execute(
    `SELECT i.minecraft_version, i.loader_type, i.loader_version, i.java_version, i.java_args, i.server_address,
            i.server_name, i.file_policies, e.cleanup_rules
     FROM endpoints e LEFT JOIN LATERAL (SELECT * FROM instances WHERE endpoint_id = e.id ORDER BY created_at LIMIT 1) i ON TRUE
     WHERE e.id = $1`, [endpointId]);
  return gameConfig(row);
}

export function changedSettings(before: GameConfig, after: GameConfig): string[] {
  const sorted = (list: string[]) => JSON.stringify([...list].sort());
  const plain = (['minecraft_version', 'loader_type', 'loader_version', 'java_version', 'java_args', 'server_address', 'server_name'] as const)
    .filter(key => before[key] !== after[key]) as string[];
  for (const key of ['protected_paths', 'optional_mods', 'default_on'] as const) {
    if (sorted(before.file_policies[key]) !== sorted(after.file_policies[key])) plain.push(key);
  }
  if (sorted(before.cleanup_rules) !== sorted(after.cleanup_rules)) plain.push('cleanup_rules');
  return plain;
}

export interface FileDifference { path: string; status: 'added' | 'modified' | 'removed'; size: number; previousSize: number }

/** Compares two file sets. `null` stands for "nothing published yet". */
export async function workspaceDifferences(endpointId: string, releaseId: string | null, execute: typeof query = query): Promise<FileDifference[]> {
  const { rows } = await execute(
    `SELECT COALESCE(w.path, r.relative_path) AS path, w.size_bytes AS size, r.size_bytes AS previous,
            CASE WHEN r.relative_path IS NULL THEN 'added' WHEN w.path IS NULL THEN 'removed' ELSE 'modified' END AS status
     FROM (SELECT path, sha256, size_bytes FROM workspace_files WHERE endpoint_id = $1 AND NOT is_dir AND path !~ '(^|/)\\.') w
     FULL JOIN (SELECT relative_path, sha256, size_bytes FROM release_files WHERE release_id = $2 AND NOT is_dir) r ON r.relative_path = w.path
     WHERE w.sha256 IS DISTINCT FROM r.sha256 ORDER BY 1`, [endpointId, releaseId]);
  return rows.map(row => ({ path: row.path, status: row.status, size: Number(row.size ?? 0), previousSize: Number(row.previous ?? 0) }));
}

export async function pendingChanges(endpointId: string, execute: typeof query = query) {
  const { rows: [active] } = await execute('SELECT id, version_num, game_config FROM releases WHERE endpoint_id = $1 AND is_active LIMIT 1', [endpointId]);
  const files = await workspaceDifferences(endpointId, active?.id ?? null, execute);
  const settings = active ? changedSettings(gameConfig(parse(active.game_config)), await currentConfig(endpointId, execute)) : [];
  return { activeId: active?.id ?? null, activeVersion: active?.version_num ?? null, files, settings };
}

export async function publishPack(endpointId: string, userId: string | null, options: { notes?: string; automatic?: boolean } = {}) {
  let releaseDir = '';
  try {
    return await withTransaction(async client => {
      const execute = client.query.bind(client) as typeof query;
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('endpoint_pub_' || $1::text))`, [endpointId]);
      await lockWorkspace(client, endpointId);
      const { rows: [endpoint] } = await client.query('SELECT slug, auto_publish, auto_publish_pending FROM endpoints WHERE id = $1 FOR UPDATE', [endpointId]);
      if (!endpoint) throw new PackError('Pack introuvable', 404);
      if (options.automatic && !(endpoint.auto_publish && endpoint.auto_publish_pending)) return null;
      await client.query('UPDATE endpoints SET auto_publish_pending = FALSE WHERE id = $1', [endpointId]);
      const pending = await pendingChanges(endpointId, execute);
      const { rows: files } = await client.query(
        'SELECT path, sha256, sha1, size_bytes, is_dir FROM workspace_files WHERE endpoint_id = $1 ORDER BY path', [endpointId]);
      const published = files.filter(file => isPublicPackPath(file.path));
      const contents = published.filter(file => !file.is_dir);
      if (!pending.files.length && !pending.settings.length && pending.activeId) {
        if (options.automatic) return null;
        throw new PackError('Les joueurs ont déjà cette version. Il n’y a rien à publier.', 409, 'unchanged');
      }
      if (options.automatic && !contents.length) return null;
      const config = await currentConfig(endpointId, execute);
      const { rows: [{ version }] } = await client.query(
        'SELECT COALESCE(MAX(version_num), 0) + 1 AS version FROM releases WHERE endpoint_id = $1', [endpointId]);
      const releaseName = `r${String(version).padStart(4, '0')}`;
      const targetDir = path.join(ENDPOINTS_DIR, endpoint.slug, 'releases', releaseName);
      await fs.promises.rm(targetDir, { recursive: true, force: true });
      await fs.promises.mkdir(targetDir, { recursive: true, mode: 0o755 });
      releaseDir = targetDir;
      for (let index = 0; index < contents.length; index++) {
        linkObjectToRelease(contents[index].sha256, path.join(targetDir, contents[index].path));
        // Keep the panel responsive while linking thousands of files.
        if (index % 100 === 99) await new Promise(resolve => setImmediate(resolve));
      }
      const manifest = buildMineLaunchedManifest(
        published.map(file => ({ relativePath: file.is_dir ? `${file.path}/` : file.path, sha1: file.sha1, isDir: file.is_dir })),
        endpoint.slug, releaseName, getFilesBaseUrl(), config.cleanup_rules, config.file_policies.protected_paths);
      const contract = validateMineLaunchedContract(manifest);
      if (!contract.valid) throw new PackError(`Contrat MineLaunched non respecté : ${contract.errors.slice(0, 3).join(', ')}`, 409);
      const serialized = JSON.stringify(manifest, null, 2);
      await fs.promises.writeFile(path.join(targetDir, '.packpanel_manifest.json'), serialized);
      if (!contents.some(file => file.path.toLowerCase() === 'manifest.json')) {
        await fs.promises.writeFile(path.join(targetDir, 'manifest.json'), serialized);
      }
      const { rows: [release] } = await client.query(
        `INSERT INTO releases (endpoint_id, release_id, version_num, status, created_by_user_id, manifest_content, total_files, total_bytes, game_config, release_notes)
         VALUES ($1, $2, $3, 'published', $4, $5, $6, $7, $8, $9) RETURNING id`,
        [endpointId, releaseName, version, userId, serialized, contents.length,
          contents.reduce((sum, file) => sum + Number(file.size_bytes), 0), JSON.stringify(config), options.notes || null]);
      await client.query(
        `INSERT INTO release_files (release_id, relative_path, sha256, sha1, size_bytes, is_dir)
         SELECT $1, path, sha256, sha1, size_bytes, FALSE FROM workspace_files
         WHERE endpoint_id = $2 AND NOT is_dir AND path !~ '(^|/)\\.'`, [release.id, endpointId]);
      await activate(client, endpointId, endpoint.slug, { id: release.id, name: releaseName, manifest: serialized });
      return { id: release.id as string, version: Number(version), files: contents.length };
    });
  } catch (error) {
    if (releaseDir) await fs.promises.rm(releaseDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

/** Points players to a version. Database first, public files last. */
async function activate(client: PoolClient, endpointId: string, slug: string, release: { id: string; name: string; manifest: string }) {
  const execute = client.query.bind(client) as typeof query;
  const endpointDir = path.join(ENDPOINTS_DIR, slug);
  await fs.promises.mkdir(endpointDir, { recursive: true, mode: 0o755 });
  await fs.promises.chmod(endpointDir, 0o755);
  await fs.promises.chmod(path.join(endpointDir, 'releases'), 0o755);
  await client.query('UPDATE releases SET is_active = (id = $2) WHERE endpoint_id = $1 AND (is_active OR id = $2)', [endpointId, release.id]);
  await client.query(`UPDATE releases SET status = 'published', published_at = NOW() WHERE id = $1`, [release.id]);
  const { rows: instances } = await client.query('SELECT id FROM instances WHERE endpoint_id = $1 ORDER BY created_at LIMIT 1', [endpointId]);
  const playerManifest = instances[0] && await buildInstanceManifest(instances[0].id, execute);
  // Same check as the launcher: a list it would refuse never reaches players.
  const checked = playerManifest ? InstanceManifestV2Schema.safeParse(JSON.parse(JSON.stringify(playerManifest))) : null;
  if (checked && !checked.success) {
    const { path: where, message } = checked.error.issues[0];
    throw new PackError(`Le lanceur refuserait cette version, ${where.join('.')} : ${message}`, 409);
  }
  const nonce = `${process.pid}.${crypto.randomBytes(6).toString('hex')}`;
  const link = path.join(endpointDir, `active.tmp.${nonce}`);
  await fs.promises.symlink(path.join(endpointDir, 'releases', release.name), link, 'junction');
  await fs.promises.rename(link, path.join(endpointDir, 'active'));
  await replaceFile(path.join(endpointDir, 'index.php'), release.manifest, nonce);
  if (playerManifest) await replaceFile(path.join(endpointDir, 'packpanel.json'), JSON.stringify(playerManifest, null, 2), nonce);
  await notify(client, 'pack', endpointId);
}

async function replaceFile(target: string, content: string, nonce: string) {
  const temporary = `${target}.tmp.${nonce}`;
  const file = await fs.promises.open(temporary, 'w', 0o644);
  try { await file.writeFile(content); await file.sync(); } finally { await file.close(); }
  await fs.promises.rename(temporary, target);
}

/** Puts an existing version back online and loads its files in the workspace. */
export async function restoreVersion(endpointId: string, releaseId: string, userId: string) {
  return withTransaction(async client => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('endpoint_pub_' || $1::text))`, [endpointId]);
    const { rows: [release] } = await client.query(
      `SELECT r.*, e.slug FROM releases r JOIN endpoints e ON e.id = r.endpoint_id WHERE r.endpoint_id = $1 AND r.id::text = $2`, [endpointId, releaseId]);
    if (!release) throw new PackError('Version introuvable', 404);
    if (release.is_active) throw new PackError('Cette version est déjà en ligne.', 409);
    const endpointDir = path.join(ENDPOINTS_DIR, release.slug);
    const directory = path.join(endpointDir, 'releases', release.release_id);
    const draft = path.join(endpointDir, '.drafts', release.release_id);
    if (!fs.existsSync(directory)) {
      if (!fs.existsSync(draft)) throw new PackError('Les fichiers de cette version sont indisponibles.', 409);
      await fs.promises.mkdir(path.dirname(directory), { recursive: true, mode: 0o755 });
      await fs.promises.rename(draft, directory);
    }
    const saved = parse(release.game_config);
    if (saved?.minecraft_version) {
      const config = gameConfig(saved);
      await client.query(
        `UPDATE instances SET minecraft_version = $2, loader_type = $3, loader_version = $4, java_version = COALESCE($5, java_version),
           java_args = $6, server_address = $7, server_name = $8, file_policies = $9, updated_at = NOW() WHERE endpoint_id = $1`,
        [endpointId, config.minecraft_version, config.loader_type, config.loader_version, config.java_version, config.java_args ?? '',
          config.server_address, config.server_name, JSON.stringify(config.file_policies)]);
      await client.query('UPDATE endpoints SET cleanup_rules = $2 WHERE id = $1', [endpointId, JSON.stringify(config.cleanup_rules)]);
    }
    await resetToRelease(client, endpointId, release.id, { userId, source: 'web', action: 'restore', batchId: crypto.randomUUID() });
    await activate(client, endpointId, release.slug, {
      id: release.id, name: release.release_id,
      manifest: typeof release.manifest_content === 'string' ? release.manifest_content : JSON.stringify(release.manifest_content, null, 2)
    });
    await client.query('UPDATE endpoints SET auto_publish_pending = FALSE WHERE id = $1', [endpointId]);
    return { version: Number(release.version_num) };
  });
}

export async function deleteVersions(endpointId: string, releaseIds: string[]): Promise<number> {
  const removed = await withTransaction(async client => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('endpoint_pub_' || $1::text))`, [endpointId]);
    const { rows } = await client.query(
      `DELETE FROM releases r USING endpoints e WHERE e.id = r.endpoint_id AND r.endpoint_id = $1 AND r.id = ANY($2::uuid[])
       AND NOT r.is_active AND NOT r.is_pinned RETURNING r.release_id, e.slug`, [endpointId, releaseIds]);
    if (rows.length) await notify(client, 'pack', endpointId);
    return rows;
  });
  for (const { slug, release_id } of removed) {
    for (const folder of ['releases', '.drafts']) {
      await fs.promises.rm(path.join(ENDPOINTS_DIR, slug, folder, release_id), { recursive: true, force: true });
    }
  }
  return removed.length;
}

/** Old versions that a cleanup would remove. The live and pinned ones stay. */
export async function cleanableVersions(endpointId: string, keep: number, days = 0): Promise<{ id: string }[]> {
  const { rows } = await query(
    `SELECT id FROM (SELECT id, is_active, is_pinned, status, created_at,
       ROW_NUMBER() OVER (PARTITION BY status = 'draft' ORDER BY version_num DESC) AS position FROM releases WHERE endpoint_id = $1) v
     WHERE NOT is_active AND NOT is_pinned AND (status = 'draft' OR position > $2) AND created_at < NOW() - make_interval(days => $3)`,
    [endpointId, keep, days]);
  return rows;
}

export function recommendedMemory(javaArgs: string | null): number {
  const match = /-Xmx(\d+)([gmk]?)/i.exec(javaArgs ?? '');
  if (!match) return 4096;
  const unit = match[2].toLowerCase();
  const megabytes = Math.round(Number(match[1]) * (unit === 'g' ? 1024 : unit === 'm' ? 1 : unit === 'k' ? 1 / 1024 : 1 / 1048576));
  return Math.min(65536, Math.max(512, megabytes));
}

/** Player manifest (packpanel.json) read by launchers already installed. */
export async function buildInstanceManifest(instanceId: string, execute: typeof query = query): Promise<any | null> {
  const { rows: [row] } = await execute(
    `SELECT i.id, i.name, i.slug, e.slug AS endpoint_slug, r.id AS release_uuid, r.release_id, r.published_at, r.game_config, r.release_notes, e.id AS endpoint_id
     FROM instances i JOIN endpoints e ON e.id = i.endpoint_id JOIN releases r ON r.endpoint_id = e.id AND r.is_active
     WHERE i.id::text = $1 OR i.slug = $1 LIMIT 1`, [instanceId]);
  if (!row) return null;
  const saved = parse(row.game_config);
  const config = saved?.minecraft_version ? gameConfig(saved) : await currentConfig(row.endpoint_id, execute);
  const { rows: files } = await execute(
    'SELECT relative_path, sha1, sha256, size_bytes FROM release_files WHERE release_id = $1 AND NOT is_dir ORDER BY relative_path', [row.release_uuid]);
  const base = `${getFilesBaseUrl()}/${row.endpoint_slug}/releases/${row.release_id}`;
  const { optional_mods, default_on, protected_paths } = config.file_policies;
  return {
    formatVersion: 2,
    instanceId: row.id,
    instanceName: row.name,
    slug: row.slug,
    minecraftVersion: config.minecraft_version,
    loader: { type: config.loader_type, version: config.loader_version || undefined },
    java: {
      majorVersion: config.java_version || 17,
      recommendedMemoryMb: recommendedMemory(config.java_args),
      jvmArgs: (config.java_args || '').split(/\s+/).filter(Boolean)
    },
    server: config.server_address ? { address: config.server_address, name: config.server_name || undefined } : undefined,
    protectedPaths: protected_paths,
    cleanupRules: config.cleanup_rules,
    files: files.filter(file => isPublicPackPath(file.relative_path)).map(file => ({
      path: file.relative_path, sha1: file.sha1, sha256: file.sha256, size: Number(file.size_bytes),
      url: `${base}/${encodeUrlPath(file.relative_path)}`,
      policy: default_on.includes(file.relative_path) ? 'default_on' : optional_mods.includes(file.relative_path) ? 'optional' : 'required'
    })),
    releaseId: row.release_id,
    releaseNotes: row.release_notes ? playerNotes(row.release_notes) : undefined,
    updatedAt: row.published_at || new Date().toISOString()
  };
}

/** Refreshes packpanel.json after a change of name or release notes. */
export async function refreshPlayerManifest(endpointId: string) {
  await withTransaction(async client => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('endpoint_pub_' || $1::text))`, [endpointId]);
    const { rows: [row] } = await client.query(
      'SELECT i.id, e.slug FROM instances i JOIN endpoints e ON e.id = i.endpoint_id WHERE e.id = $1 ORDER BY i.created_at LIMIT 1', [endpointId]);
    const manifest = row && await buildInstanceManifest(row.id, client.query.bind(client) as typeof query);
    if (manifest) await replaceFile(path.join(ENDPOINTS_DIR, row.slug, 'packpanel.json'), JSON.stringify(manifest, null, 2), `${process.pid}.${crypto.randomBytes(6).toString('hex')}`);
  });
}
