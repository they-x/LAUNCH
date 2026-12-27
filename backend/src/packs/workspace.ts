import fs from 'node:fs';
import path from 'node:path';
import type { PoolClient } from 'pg';
import { ENDPOINTS_DIR } from '../config';
import { query, withTransaction } from '../db';
import { PackError, PackTree, TreeNode, NodeChange, lookupKeys, parentOf, baseName } from './tree';

export interface ChangeContext {
  userId: string | null;
  source: 'web' | 'sftp' | 'import' | 'system';
  action: string;
  batchId: string;
}

const nodeOf = (row: any): TreeNode => ({
  path: row.path, isDir: row.is_dir, sha256: row.sha256, sha1: row.sha1,
  size: Number(row.size_bytes), modifiedAt: row.modified_at
});

export function lockWorkspace(client: PoolClient, endpointId: string) {
  return client.query(`SELECT pg_advisory_xact_lock(hashtext('workspace_' || $1::text))`, [endpointId]);
}

export async function loadTree(endpointId: string, paths?: string[], execute: typeof query = query): Promise<PackTree> {
  const result = paths
    ? await execute('SELECT * FROM workspace_files WHERE endpoint_id = $1 AND lower(path) = ANY($2::text[])',
      [endpointId, [...new Set(paths.flatMap(lookupKeys))]])
    : await execute('SELECT * FROM workspace_files WHERE endpoint_id = $1', [endpointId]);
  return new PackTree(result.rows.map(nodeOf));
}

export function notify(client: { query: typeof query } | PoolClient, type: 'files' | 'pack' | 'task', id: string) {
  return (client.query as typeof query)(`SELECT pg_notify('packpanel', $1)`, [JSON.stringify({ type, id })]);
}

/**
 * Runs an edit under the workspace lock. `paths` limits the loaded nodes to the
 * given paths and their parents, which keeps single-file writes cheap.
 */
export async function editWorkspace<T>(
  endpointId: string, context: ChangeContext, edit: (tree: PackTree) => T | Promise<T>, paths?: string[]
): Promise<T> {
  return withTransaction(async client => {
    await lockWorkspace(client, endpointId);
    const tree = await loadTree(endpointId, paths, client.query.bind(client) as typeof query);
    const result = await edit(tree);
    await saveChanges(client, endpointId, context, tree.changes());
    return result;
  });
}

export async function saveChanges(client: PoolClient, endpointId: string, context: ChangeContext, changes: NodeChange[]) {
  if (!changes.length) return;
  const grown = changes.reduce((sum, { before, after }) => sum + (after?.size ?? 0) - (before?.size ?? 0), 0);
  if (grown > 0) {
    const { rows: [usage] } = await client.query(
      `SELECT e.quota_bytes, COALESCE((SELECT SUM(size_bytes) FROM workspace_files WHERE endpoint_id = e.id), 0) AS used
       FROM endpoints e WHERE e.id = $1`, [endpointId]);
    if (Number(usage?.quota_bytes) > 0 && Number(usage.used) + grown > Number(usage.quota_bytes)) {
      throw new PackError('La taille maximale de ce pack est atteinte. Augmente-la dans les réglages.', 413, 'quota');
    }
  }
  const removed = changes.flatMap(({ before, after }) => before && before.path !== after?.path ? [before.path] : []);
  if (removed.length) {
    await client.query('DELETE FROM workspace_files WHERE endpoint_id = $1 AND path = ANY($2::text[])', [endpointId, removed]);
  }
  const written = changes.flatMap(({ after }) => after ? [after] : []);
  if (written.length) {
    await client.query(
      `INSERT INTO workspace_files (endpoint_id, path, parent, name, is_dir, sha256, sha1, size_bytes, modified_at)
       SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[], $5::boolean[], $6::text[], $7::text[], $8::bigint[], $9::timestamptz[])
       ON CONFLICT (endpoint_id, path) DO UPDATE SET is_dir = EXCLUDED.is_dir, sha256 = EXCLUDED.sha256,
         sha1 = EXCLUDED.sha1, size_bytes = EXCLUDED.size_bytes, modified_at = EXCLUDED.modified_at`,
      [endpointId, written.map(n => n.path), written.map(n => parentOf(n.path)), written.map(n => baseName(n.path)),
        written.map(n => n.isDir), written.map(n => n.sha256), written.map(n => n.sha1), written.map(n => n.size), written.map(n => n.modifiedAt)]);
  }
  await client.query(
    `INSERT INTO workspace_changes (batch_id, endpoint_id, user_id, source, action, path,
       before_path, before_dir, before_sha256, before_sha1, before_size, after_path, after_dir, after_sha256, after_sha1, after_size)
     SELECT $1, $2, $3, $4, $5, COALESCE(a, b), b, bd, bs, b1, bz, a, ad, "as", a1, az
     FROM unnest($6::text[], $7::boolean[], $8::text[], $9::text[], $10::bigint[], $11::text[], $12::boolean[], $13::text[], $14::text[], $15::bigint[])
       AS t(b, bd, bs, b1, bz, a, ad, "as", a1, az)`,
    [context.batchId, endpointId, context.userId, context.source, context.action,
      changes.map(c => c.before?.path ?? null), changes.map(c => c.before?.isDir ?? null), changes.map(c => c.before?.sha256 ?? null),
      changes.map(c => c.before?.sha1 ?? null), changes.map(c => c.before?.size ?? null),
      changes.map(c => c.after?.path ?? null), changes.map(c => c.after?.isDir ?? null), changes.map(c => c.after?.sha256 ?? null),
      changes.map(c => c.after?.sha1 ?? null), changes.map(c => c.after?.size ?? null)]);
  await touchPack(client, endpointId, context.userId);
}

/** Marks the pack as edited, so automatic publication can pick it up. */
export async function touchPack(client: PoolClient, endpointId: string, userId: string | null) {
  await client.query(
    `UPDATE endpoints SET updated_at = NOW(), workspace_changed_at = NOW(), workspace_changed_by = $2,
       auto_publish_pending = auto_publish WHERE id = $1`, [endpointId, userId]);
  await notify(client, 'files', endpointId);
}

export async function undoBatch(endpointId: string, batchId: string, context: ChangeContext): Promise<number> {
  return withTransaction(async client => {
    await lockWorkspace(client, endpointId);
    const { rows } = await client.query(
      'SELECT * FROM workspace_changes WHERE endpoint_id = $1 AND batch_id = $2 AND undone_at IS NULL ORDER BY id', [endpointId, batchId]);
    if (!rows.length) throw new PackError('Cette action est déjà annulée ou trop ancienne.', 404);
    const net = new Map<string, { before: any; after: any }>();
    for (const row of rows) {
      const before = row.before_path === null ? null : { path: row.before_path, isDir: row.before_dir, sha256: row.before_sha256, sha1: row.before_sha1, size: Number(row.before_size), modifiedAt: new Date() };
      const after = row.after_path === null ? null : { path: row.after_path, isDir: row.after_dir, sha256: row.after_sha256 };
      const key = row.path.toLowerCase();
      const known = net.get(key);
      if (known) known.after = after; else net.set(key, { before, after });
    }
    const tree = await loadTree(endpointId, undefined, client.query.bind(client) as typeof query);
    const entries = [...net.entries()];
    for (const [key, { after }] of entries) {
      const current = tree.get(key);
      if (after?.isDir || (!after && current?.isDir)) continue;
      if ((current?.sha256 ?? null) !== (after?.sha256 ?? null)) {
        throw new PackError(`"${current?.path ?? after?.path ?? key}" a changé depuis. Annule d’abord les actions plus récentes.`, 409);
      }
    }
    const isFolder = ([, change]: (typeof entries)[number]) => (change.before ?? change.after)?.isDir;
    for (const [key, { before }] of entries.filter(entry => !isFolder(entry) && !entry[1].before)) tree.restore(key, before);
    for (const [key] of entries.filter(entry => isFolder(entry) && !entry[1].before).sort(([a], [b]) => b.length - a.length)) tree.restore(key, null);
    for (const [key, { before }] of entries.filter(entry => entry[1].before?.isDir).sort(([a], [b]) => a.length - b.length)) tree.restore(key, before);
    for (const [key, { before }] of entries.filter(entry => entry[1].before && !entry[1].before.isDir)) tree.restore(key, before);
    const changes = tree.changes();
    await client.query('UPDATE workspace_changes SET undone_at = NOW() WHERE endpoint_id = $1 AND batch_id = $2', [endpointId, batchId]);
    await saveChanges(client, endpointId, context, changes);
    return changes.length;
  });
}

/** Replaces the workspace content with the files of a version, or an empty tree. */
export async function resetToRelease(client: PoolClient, endpointId: string, releaseId: string | null, context: ChangeContext, only?: string[]) {
  const execute = client.query.bind(client) as typeof query;
  await lockWorkspace(client, endpointId);
  const tree = await loadTree(endpointId, undefined, execute);
  const files = releaseId ? (await execute(
    'SELECT relative_path, sha256, sha1, size_bytes FROM release_files WHERE release_id = $1 AND NOT is_dir', [releaseId])).rows : [];
  const wanted = new Map(files.map(file => [file.relative_path.toLowerCase(), file]));
  const selected = only && new Set(only.map(path => path.toLowerCase()));
  for (const node of tree.all()) {
    if (node.isDir || (selected && !selected.has(node.path.toLowerCase()))) continue;
    if (!wanted.has(node.path.toLowerCase())) tree.restore(node.path, null);
  }
  for (const [key, file] of wanted) {
    if (selected && !selected.has(key)) continue;
    if (tree.get(key)?.sha256 === file.sha256 && tree.get(key)?.path === file.relative_path) continue;
    tree.restore(file.relative_path, { path: file.relative_path, isDir: false, sha256: file.sha256, sha1: file.sha1, size: Number(file.size_bytes), modifiedAt: new Date() });
  }
  if (!selected) for (const node of tree.all().filter(entry => entry.isDir).sort((a, b) => b.path.length - a.path.length)) {
    if (tree.subtree(node.path).length === 1) tree.restore(node.path, null);
  }
  await saveChanges(client, endpointId, context, tree.changes());
}

/** Fills workspaces created before the file manager had its own storage. */
/**
 * PackPanel 2 kept the game settings and the files apart: the first could be deleted while players still used the pack.
 * They are read back from the live version, so that the next publication does not lose the loader or the protected files.
 */
async function restoreGame(client: PoolClient, endpoint: { id: string; slug: string }) {
  const { rows: [named] } = await client.query(
    `UPDATE endpoints e SET name = i.name FROM (SELECT name FROM instances WHERE endpoint_id = $1 ORDER BY created_at LIMIT 1) i WHERE e.id = $1 RETURNING e.id`, [endpoint.id]);
  if (named) return;
  const { rows: [live] } = await client.query('SELECT game_config FROM releases WHERE endpoint_id = $1 AND is_active', [endpoint.id]);
  const game = typeof live?.game_config === 'string' ? JSON.parse(live.game_config) : live?.game_config;
  if (!game?.minecraft_version || !game.loader_type) return;
  let manifest: { instanceId?: string; slug?: string } = {};
  try { manifest = JSON.parse(fs.readFileSync(path.join(ENDPOINTS_DIR, endpoint.slug, 'packpanel.json'), 'utf8')); } catch { /* never published for launchers */ }
  const { rows: [created] } = await client.query(
    `INSERT INTO instances (id, endpoint_id, name, slug, description, minecraft_version, loader_type, loader_version, java_version, java_args, server_address, server_name, file_policies)
     SELECT COALESCE($2::uuid, gen_random_uuid()), e.id, e.name, $3::varchar, COALESCE(e.description, ''), $4, $5, $6, COALESCE($7::int, 17), $8, $9, $10, $11
     FROM endpoints e WHERE e.id = $1 AND NOT EXISTS (SELECT 1 FROM instances WHERE slug = $3::varchar OR id = $2::uuid) RETURNING id`,
    [endpoint.id, manifest.instanceId ?? null, manifest.slug ?? endpoint.slug, game.minecraft_version, game.loader_type, game.loader_version ?? null,
      game.java_version ?? null, game.java_args ?? '', game.server_address ?? null, game.server_name ?? null, JSON.stringify(game.file_policies ?? {})]);
  console.log(created ? `Game settings restored for ${endpoint.slug}` : `Game settings of ${endpoint.slug} could not be restored`);
}

/** Without its working files a pack looks empty, and publishing it would empty the players' game. */
export async function requireWorkspaces() {
  const { rowCount } = await query('SELECT 1 FROM endpoints WHERE NOT workspace_ready LIMIT 1');
  if (rowCount) throw new Error('The database migration is not finished. Run "node dist/db/migrate.js" first.');
}

export async function seedWorkspaces() {
  const { rows: endpoints } = await query('SELECT id, slug FROM endpoints WHERE NOT workspace_ready');
  for (const endpoint of endpoints) {
    await withTransaction(async client => {
      await lockWorkspace(client, endpoint.id);
      const { rows: [release] } = await client.query(
        `SELECT id FROM releases WHERE endpoint_id = $1 AND (is_active OR (status = 'draft' AND version_num > COALESCE(
           (SELECT MAX(version_num) FROM releases WHERE endpoint_id = $1 AND published_at IS NOT NULL), 0)))
         ORDER BY version_num DESC LIMIT 1`, [endpoint.id]);
      const files = release ? (await client.query(
        'SELECT relative_path, sha256, sha1, size_bytes, is_dir FROM release_files WHERE release_id = $1', [release.id])).rows : [];
      const tree = new PackTree();
      for (const file of files) {
        const path = file.relative_path.replace(/\/+$/, '');
        if (file.is_dir) tree.mkdir(path);
        else tree.put(path, { sha256: file.sha256, sha1: file.sha1, size: Number(file.size_bytes) });
      }
      const nodes = tree.all();
      if (nodes.length) await client.query(
        `INSERT INTO workspace_files (endpoint_id, path, parent, name, is_dir, sha256, sha1, size_bytes)
         SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[], $5::boolean[], $6::text[], $7::text[], $8::bigint[])`,
        [endpoint.id, nodes.map(n => n.path), nodes.map(n => parentOf(n.path)), nodes.map(n => baseName(n.path)),
          nodes.map(n => n.isDir), nodes.map(n => n.sha256), nodes.map(n => n.sha1), nodes.map(n => n.size)]);
      await restoreGame(client, endpoint);
      await client.query('UPDATE endpoints SET workspace_ready = TRUE WHERE id = $1', [endpoint.id]);
      console.log(`Workspace ready for ${endpoint.slug}: ${nodes.filter(node => !node.isDir).length} files`);
    });
  }
}
