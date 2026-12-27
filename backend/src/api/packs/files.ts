import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { query } from '../../db';
import { recordAuditLog } from '../../auth/middleware';
import { getObjectPath } from '../../storage/cas';
import { isPublicPackPath } from '../../storage/paths';
import { JobQueue } from '../../jobs/queue';
import { PackError, baseName, cleanPath, joinPath, parentOf } from '../../packs/tree';
import { ChangeContext, editWorkspace, loadTree } from '../../packs/workspace';
import { currentConfig } from '../../packs/publish';
import { firstInstance, followMoves, updateSettings } from '../../packs/settings';
import { receiveObject, storeFile, temporaryFile } from '../../packs/objects';
import { appendPiece, partialFile, receivedBytes } from '../../packs/uploads';
import { importPack } from '../../packs/archive';
import { findPack, packOf, parseInput } from './access';

const IMAGES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon' };
const conflictSchema = z.enum(['fail', 'replace', 'rename']);
const batchSchema = z.string().uuid().optional();
const pathsSchema = z.array(z.string().min(1)).min(1, 'Choisis un fichier ou un dossier.').max(5000);

const context = (req: FastifyRequest, action: string, batch?: string): ChangeContext =>
  ({ userId: req.user!.userId, source: 'web', action, batchId: batch ?? randomUUID() });
const body = (req: FastifyRequest) => (req.body as Readable | undefined) ?? Readable.from([]);
const like = (value: string) => value.toLowerCase().replace(/[\\%_]/g, '\\$&');
const attachment = (name: string) => `attachment; filename="${name.replace(/[^\x20-\x7e]|["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(name)}`;

interface Mark { protected: string[]; optional: Set<string>; defaultOn: Set<string> }
async function marks(endpointId: string): Promise<Mark> {
  const { file_policies: policies } = await currentConfig(endpointId);
  const lower = (list: string[]) => list.map(entry => entry.toLowerCase());
  return { protected: lower(policies.protected_paths), optional: new Set(lower(policies.optional_mods)), defaultOn: new Set(lower(policies.default_on)) };
}
function policyOf(file: string, isDir: boolean, mark: Mark) {
  const key = file.toLowerCase();
  const kept = mark.protected.some(entry => entry.endsWith('/') ? `${key}/`.startsWith(entry) : key === entry);
  return { protected: kept, optional: !isDir && mark.optional.has(key) ? mark.defaultOn.has(key) ? 'on' : 'off' : null };
}

const ACTIVE_FILES = `SELECT f.relative_path, f.sha256, f.size_bytes FROM release_files f JOIN releases r ON r.id = f.release_id WHERE r.endpoint_id = $1 AND r.is_active AND NOT f.is_dir`;

export async function fileRoutes(server: FastifyInstance) {
  // File contents are streamed to disk instead of being held in memory.
  server.addContentTypeParser('application/octet-stream', (_req, payload, done) => done(null, payload));

  server.get('/:id/files', async req => {
    const pack = await packOf(req);
    const folder = cleanPath((req.query as { path?: string }).path ?? '', true);
    const tree = await loadTree(pack.id, folder ? [folder] : []);
    const current = folder ? tree.get(folder) : null;
    if (folder && !current?.isDir) throw new PackError('Ce dossier n’existe plus.', 404, 'missing');
    const prefix = folder ? folder.toLowerCase() + '/' : '';
    const { rows } = await query(
      `WITH here AS (SELECT * FROM workspace_files WHERE endpoint_id = $1 AND starts_with(lower(path), $2)),
         live AS (SELECT * FROM (${ACTIVE_FILES}) l WHERE starts_with(lower(relative_path), $2)),
         joined AS (
           SELECT COALESCE(h.path, l.relative_path) AS path, COALESCE(h.is_dir, FALSE) AS is_dir, h.size_bytes, h.modified_at,
             CASE WHEN h.is_dir THEN NULL WHEN h.path IS NULL THEN 'removed' WHEN l.relative_path IS NULL THEN 'added' WHEN h.sha256 <> l.sha256 THEN 'modified' END AS status
           FROM here h FULL JOIN live l ON l.relative_path = h.path)
       SELECT split_part(substr(path, length($2) + 1), '/', 1) AS name,
         BOOL_OR(is_dir OR strpos(substr(path, length($2) + 1), '/') > 0) AS is_dir,
         BOOL_OR(status IS DISTINCT FROM 'removed') AS present,
         COALESCE(SUM(size_bytes), 0) AS size, COUNT(*) FILTER (WHERE NOT is_dir AND status IS DISTINCT FROM 'removed') AS files,
         COUNT(*) FILTER (WHERE status IS NOT NULL) AS changes, MIN(status) AS status, MAX(modified_at) AS modified_at
       FROM joined GROUP BY 1 ORDER BY 2 DESC, lower(split_part(substr(path, length($2) + 1), '/', 1))`, [pack.id, prefix]
    );
    const mark = await marks(pack.id);
    const { rowCount: published } = await query('SELECT 1 FROM releases WHERE endpoint_id = $1 AND is_active', [pack.id]);
    const entries = rows.map(row => {
      const file = joinPath(current?.path ?? '', row.name);
      return {
        name: row.name, path: file, isDir: row.is_dir, size: Number(row.size), files: Number(row.files), modifiedAt: row.modified_at,
        // Everything is new before the first publication: marking it would only add noise.
        status: !published ? null : row.is_dir ? Number(row.changes) ? 'modified' : null : row.status,
        changes: published ? Number(row.changes) : 0, removed: !row.present, hidden: !isPublicPackPath(file), ...policyOf(file, row.is_dir, mark)
      };
    });
    return { path: current?.path ?? '', entries: entries.filter(entry => !entry.removed), removed: entries.filter(entry => entry.removed) };
  });

  server.get('/:id/files/search', async req => {
    const pack = await packOf(req);
    const { q = '', path: base = '' } = req.query as { q?: string; path?: string };
    const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 8);
    if (!words.length) return { entries: [], more: false };
    const folder = cleanPath(base, true);
    const { rows } = await query(
      `SELECT path, name, is_dir, size_bytes, modified_at FROM workspace_files WHERE endpoint_id = $1 AND starts_with(lower(path), $2)
       AND lower(path) LIKE ALL($3::text[]) ORDER BY is_dir DESC, (lower(name) LIKE $4) DESC, lower(path) LIMIT 301`,
      [pack.id, folder ? folder.toLowerCase() + '/' : '', words.map(word => `%${like(word)}%`), `%${like(words[0])}%`]);
    const mark = await marks(pack.id);
    return {
      more: rows.length > 300,
      entries: rows.slice(0, 300).map(row => ({ name: row.name, path: row.path, isDir: row.is_dir, size: Number(row.size_bytes), files: 0, modifiedAt: row.modified_at, status: null, changes: 0, removed: false, hidden: !isPublicPackPath(row.path), ...policyOf(row.path, row.is_dir, mark) }))
    };
  });

  server.get('/:id/files/folders', async req => {
    const pack = await packOf(req);
    const { rows } = await query('SELECT path FROM workspace_files WHERE endpoint_id = $1 AND is_dir ORDER BY lower(path)', [pack.id]);
    return { folders: rows.map(row => row.path) };
  });

  server.get('/:id/files/content', async (req, reply) => {
    const pack = await packOf(req);
    const input = req.query as { path?: string; download?: string };
    const file = cleanPath(input.path ?? '');
    const node = (await loadTree(pack.id, [file])).get(file);
    if (!node?.sha256) throw new PackError('Ce fichier n’existe plus.', 404, 'missing');
    const image = IMAGES[node.path.split('.').pop()!.toLowerCase()];
    reply.header('ETag', `"${node.sha256}"`).header('X-File-Sha256', node.sha256).header('Cache-Control', 'private, no-cache')
      .header('X-Content-Type-Options', 'nosniff').header('Content-Security-Policy', "sandbox; default-src 'none'");
    if (req.headers['if-none-match'] === `"${node.sha256}"`) return reply.status(304).send();
    if (input.download !== undefined || !image) reply.header('Content-Disposition', attachment(baseName(node.path)));
    return reply.type(image ?? 'application/octet-stream').header('Content-Length', node.size).send(fs.createReadStream(getObjectPath(node.sha256)));
  });

  server.put('/:id/files/content', async req => {
    const pack = await packOf(req, 'write');
    const input = parseInput(z.object({ path: z.string(), conflict: conflictSchema.default('replace'), batch: batchSchema, match: z.string().regex(/^[a-f0-9]{64}$/).optional(), action: z.enum(['upload', 'edit', 'create']).default('upload') }), req.query);
    const file = cleanPath(input.path);
    const object = await receiveObject(body(req));
    const saved = await editWorkspace(pack.id, context(req, input.action, input.batch), tree => {
      if (input.match && tree.get(file)?.sha256 !== input.match) throw new PackError('Ce fichier a changé depuis son ouverture.', 409, 'changed');
      return tree.put(file, object, input.conflict);
    }, [file, ...(input.conflict === 'rename' ? await siblings(pack.id, file) : [])]);
    return { path: saved, sha256: object.sha256, size: object.size };
  });

  /** Tells how much of an interrupted upload arrived. */
  server.get('/:id/uploads/:upload', async req => {
    const pack = await packOf(req, 'write');
    return { received: await receivedBytes(partialFile(req.user!.userId, pack.id, (req.params as { upload: string }).upload)) };
  });

  server.put('/:id/uploads/:upload', async req => {
    const pack = await packOf(req, 'write');
    const { offset } = parseInput(z.object({ offset: z.coerce.number() }), req.query);
    const { total } = parseInput(z.object({ total: z.coerce.number() }), req.query);
    const file = partialFile(req.user!.userId, pack.id, (req.params as { upload: string }).upload);
    return { received: await appendPiece(file, body(req), offset, total) };
  });

  server.delete('/:id/uploads/:upload', async req => {
    const pack = await packOf(req, 'write');
    await fs.promises.rm(partialFile(req.user!.userId, pack.id, (req.params as { upload: string }).upload), { force: true });
    return { success: true };
  });

  /** Turns a complete upload into a pack file, or into an archive import. */
  server.post('/:id/uploads/:upload/finish', async (req, reply) => {
    const pack = await packOf(req, 'write');
    const input = parseInput(z.object({
      total: z.number().int().min(0), path: z.string().optional(), conflict: conflictSchema.default('replace'), batch: batchSchema,
      archive: z.object({ destination: z.string().default(''), mode: z.enum(['merge', 'replace']).default('merge'), label: z.string().max(255).default('ZIP') }).optional()
    }), req.body);
    const file = partialFile(req.user!.userId, pack.id, (req.params as { upload: string }).upload);
    const received = await receivedBytes(file);
    if (received !== input.total) throw new PackError('Une partie du fichier manque. L’envoi va reprendre.', 409, 'offset');
    if (input.total === 0) await fs.promises.writeFile(file, '');
    if (input.archive) {
      const target = temporaryFile('.zip');
      await fs.promises.rename(file, target);
      return reply.status(202).send(await startImport(req, pack.id, { file: target, ...input.archive }));
    }
    const destination = cleanPath(input.path ?? '');
    const object = await storeFile(file);
    const saved = await editWorkspace(pack.id, context(req, 'upload', input.batch), tree => tree.put(destination, object, input.conflict),
      [destination, ...(input.conflict === 'rename' ? await siblings(pack.id, destination) : [])]);
    return { path: saved, sha256: object.sha256, size: object.size };
  });

  async function siblings(endpointId: string, file: string) {
    const { rows } = await query('SELECT path FROM workspace_files WHERE endpoint_id = $1 AND lower(parent) = $2', [endpointId, parentOf(file).toLowerCase()]);
    return rows.map(row => row.path as string);
  }

  async function startImport(req: FastifyRequest, endpointId: string, input: { file?: string; source?: string; destination: string; mode: 'merge' | 'replace'; label: string }) {
    const { rowCount } = await query(`SELECT 1 FROM jobs WHERE endpoint_id = $1 AND job_type = 'import_archive' AND status IN ('pending', 'running')`, [endpointId]);
    if (rowCount) {
      if (input.file) await fs.promises.rm(input.file, { force: true });
      throw new PackError('Un import est déjà en cours pour ce pack.', 409);
    }
    const batchId = randomUUID();
    const task = await JobQueue.enqueue('import_archive', { endpointId, userId: req.user!.userId, batchId, ...input }, { endpointId, userId: req.user!.userId });
    await recordAuditLog(req.user!.userId, 'import', 'pack', endpointId, { file: input.label, mode: input.mode }, req.ip);
    return { task, batchId };
  }

  server.post('/:id/files/check', async req => {
    const pack = await packOf(req);
    const { paths } = parseInput(z.object({ paths: z.array(z.string()).max(50000) }), req.body);
    const wanted = paths.map(value => { try { return cleanPath(value).toLowerCase(); } catch { return ''; } });
    const { rows } = await query('SELECT path, is_dir FROM workspace_files WHERE endpoint_id = $1 AND lower(path) = ANY($2::text[])', [pack.id, wanted]);
    return { existing: rows.map(row => ({ path: row.path, isDir: row.is_dir })) };
  });

  server.post('/:id/files/folder', async req => {
    const pack = await packOf(req, 'write');
    const input = parseInput(z.object({ path: z.string(), batch: batchSchema, existing: z.boolean().default(false) }), req.body);
    const folder = cleanPath(input.path);
    const created = await editWorkspace(pack.id, context(req, input.batch ? 'upload' : 'folder', input.batch), tree => {
      const known = tree.get(folder);
      if (known && !input.existing) throw new PackError(`"${known.path}" existe déjà.`, 409, 'exists');
      return tree.mkdir(folder);
    }, [folder]);
    return { path: created };
  });

  server.post('/:id/files/rename', async req => {
    const pack = await packOf(req, 'write');
    const input = parseInput(z.object({ path: z.string(), name: z.string().trim().min(1, 'Donne un nom.') }), req.body);
    const from = cleanPath(input.path);
    if (/[\\/]/.test(input.name)) throw new PackError('Un nom ne peut pas contenir de barre oblique.');
    const target = cleanPath(joinPath(parentOf(from), input.name));
    const change = context(req, 'rename');
    const saved = await editWorkspace(pack.id, change, tree => ({ from: tree.get(from)?.path ?? from, to: tree.transfer(from, target) }));
    await followMoves(pack.id, [saved]);
    return { path: saved.to, batch: change.batchId };
  });

  server.post('/:id/files/move', async req => {
    const pack = await packOf(req, 'write');
    const input = parseInput(z.object({ paths: pathsSchema, to: z.string(), copy: z.boolean().default(false), conflict: conflictSchema.default('fail') }), req.body);
    const folder = cleanPath(input.to, true);
    const change = context(req, input.copy ? 'copy' : 'move');
    const moves = await editWorkspace(pack.id, change, tree => {
      if (folder && !tree.get(folder)?.isDir) throw new PackError('Ce dossier n’existe plus.', 404, 'missing');
      const paths = outermost(input.paths.map(value => cleanPath(value)));
      if (input.conflict === 'fail') {
        const taken = paths.filter(value => {
          const target = joinPath(folder, baseName(value));
          return target.toLowerCase() !== value.toLowerCase() && tree.get(target);
        });
        if (taken.length) throw new PackError(taken.map(baseName).slice(0, 5).join(', ') + ' existe déjà dans ce dossier.', 409, 'exists');
      }
      return paths.map(value => ({ from: tree.get(value)?.path ?? value, to: tree.transfer(value, joinPath(folder, baseName(tree.get(value)?.path ?? value)), input) }));
    });
    await followMoves(pack.id, moves, input.copy);
    return { paths: moves.map(move => move.to), batch: change.batchId };
  });

  server.post('/:id/files/delete', async req => {
    const pack = await packOf(req, 'write');
    const { paths } = parseInput(z.object({ paths: pathsSchema }), req.body);
    const change = context(req, 'delete');
    const count = await editWorkspace(pack.id, change, tree => {
      let total = 0;
      for (const value of outermost(paths.map(value => cleanPath(value)))) total += tree.remove(value);
      return total;
    });
    return { count, batch: change.batchId };
  });

  /** Marks files as optional for players, or keeps the copy players already have. */
  server.post('/:id/files/policy', async req => {
    const pack = await packOf(req, 'write');
    const input = parseInput(z.object({ paths: pathsSchema, optional: z.enum(['no', 'off', 'on']).optional(), protected: z.boolean().optional() }), req.body);
    const tree = await loadTree(pack.id, input.paths);
    const nodes = input.paths.map(value => tree.get(cleanPath(value))).filter(node => node !== undefined);
    const { file_policies: policies } = await currentConfig(pack.id);
    if (!await firstInstance({ query }, pack.id)) throw new PackError('Choisis d’abord la version de Minecraft du pack.', 409, 'no_game');
    const files = nodes.filter(node => !node.isDir).map(node => node.path);
    const without = (list: string[], removed: string[]) => { const keys = new Set(removed.map(entry => entry.toLowerCase())); return list.filter(entry => !keys.has(entry.toLowerCase())); };
    const change: Parameters<typeof updateSettings>[1] = {};
    if (input.optional) {
      change.optionalMods = [...without(policies.optional_mods, files), ...(input.optional === 'no' ? [] : files)];
      change.defaultOn = [...without(policies.default_on, files), ...(input.optional === 'on' ? files : [])];
    }
    if (input.protected !== undefined) {
      const entries = nodes.map(node => node.isDir ? `${node.path}/` : node.path);
      change.protectedPaths = [...without(policies.protected_paths, entries), ...(input.protected ? entries : [])];
    }
    await updateSettings(pack.id, change, req.user!.userId);
    return { success: true };
  });

  server.post('/:id/files/extract', async (req, reply) => {
    const pack = await packOf(req, 'write');
    const input = parseInput(z.object({ path: z.string(), to: z.string().default('') }), req.body);
    const source = cleanPath(input.path);
    const node = (await loadTree(pack.id, [source])).get(source);
    if (!node?.sha256) throw new PackError('Ce fichier n’existe plus.', 404, 'missing');
    return reply.status(202).send(await startImport(req, pack.id, { source: node.path, destination: cleanPath(input.to, true), mode: 'merge', label: baseName(node.path) }));
  });

  server.post('/:id/import-pack', async req => {
    const pack = await packOf(req, 'write');
    const input = parseInput(z.object({ source: z.string(), mode: z.enum(['merge', 'replace']).default('merge') }), req.body);
    const source = await findPack(req.user!, input.source);
    if (source.id === pack.id) throw new PackError('Choisis un autre pack.');
    const result = await importPack(pack.id, source.id, req.user!.userId, input.mode);
    await recordAuditLog(req.user!.userId, 'import', 'pack', pack.id, { from: source.slug, mode: input.mode }, req.ip);
    return result;
  });

  // Browsers download with a plain link, so the selection is kept for a moment.
  const selections = new Map<string, { pack: string; userId: string; paths: string[]; until: number }>();
  server.post('/:id/files/archive', async req => {
    const pack = await packOf(req);
    const { paths } = parseInput(z.object({ paths: z.array(z.string()).max(5000) }), req.body);
    for (const [key, value] of selections) if (value.until < Date.now()) selections.delete(key);
    const ticket = randomUUID();
    selections.set(ticket, { pack: pack.id, userId: req.user!.userId, paths: paths.map(value => cleanPath(value)), until: Date.now() + 10 * 60_000 });
    return { ticket };
  });

  server.get('/:id/files/archive/:ticket', async (req, reply) => {
    const pack = await packOf(req);
    const selection = selections.get((req.params as { ticket: string }).ticket);
    if (!selection || selection.pack !== pack.id || selection.userId !== req.user!.userId || selection.until < Date.now()) throw new PackError('Ce téléchargement a expiré. Relance-le.', 404);
    const tree = await loadTree(pack.id);
    const picked = selection.paths.length ? outermost(selection.paths) : [''];
    const { ZipArchive } = require('archiver');
    const archive = new ZipArchive({ zlib: { level: 1 } });
    archive.on('error', (error: Error) => { req.log.error({ err: error }, 'Archive failed'); reply.raw.destroy(); });
    reply.raw.on('close', () => { if (!reply.raw.writableFinished) archive.abort(); });
    for (const chosen of picked) {
      const parent = chosen && picked.length ? parentOf(chosen) : '';
      const cut = parent ? parent.length + 1 : 0;
      for (const node of tree.subtree(chosen)) {
        const name = node.path.slice(cut);
        if (node.isDir) archive.append('', { name: `${name}/` });
        else archive.file(getObjectPath(node.sha256!), { name, date: node.modifiedAt, store: /\.(jar|zip|png|jpg|ogg)$/i.test(name) });
      }
    }
    void archive.finalize();
    const single = picked.length === 1 && picked[0] ? baseName(picked[0]) : pack.slug;
    return reply.type('application/zip').header('Cache-Control', 'no-store').header('Content-Disposition', attachment(`${single}.zip`)).send(archive);
  });
}

/** Drops paths already covered by a selected parent folder. */
function outermost(paths: string[]): string[] {
  const sorted = [...new Map(paths.map(value => [value.toLowerCase(), value])).entries()].sort(([a], [b]) => a.length - b.length);
  const kept: Array<[string, string]> = [];
  for (const entry of sorted) if (!kept.some(([key]) => entry[0].startsWith(key + '/'))) kept.push(entry);
  return kept.map(([, value]) => value);
}
