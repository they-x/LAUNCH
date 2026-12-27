import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { query } from '../db';
import { getObjectPath } from '../storage/cas';
import { findPack, Pack } from '../api/packs/access';
import { PackError, TreeNode, cleanPath } from '../packs/tree';
import { ChangeContext, editWorkspace, loadTree } from '../packs/workspace';
import { followMoves } from '../packs/settings';
import { storeFile, temporaryFile } from '../packs/objects';
import type { SftpLogin } from './accounts';

export interface Entry { name: string; isDir: boolean; size: number; modifiedAt: Date; writable: boolean }
interface Place { pack: Pack | null; path: string }
const missing = () => new PackError('Introuvable', 404, 'missing');
const denied = () => new PackError('Accès refusé', 403);
const BATCH_GAP = 2 * 60_000;

/** Shows packs as folders. One instance per connection. */
export class PackFilesystem {
  private packs = new Map<string, { pack: Pack; until: number }>();
  private batches = new Map<string, { id: string; at: number }>();

  constructor(private login: SftpLogin) {}

  normalize(input: string): string {
    const parts: string[] = [];
    for (const part of input.split('/')) {
      if (!part || part === '.') continue;
      if (part === '..') parts.pop(); else parts.push(part);
    }
    return '/' + parts.join('/');
  }

  private async pack(slug: string): Promise<Pack> {
    const known = this.packs.get(slug);
    if (known && known.until > Date.now()) return known.pack;
    const pack = await findPack(this.login, slug);
    if (pack.slug !== slug) throw missing();
    this.packs.set(slug, { pack, until: Date.now() + 5000 });
    return pack;
  }

  private async locate(input: string): Promise<Place> {
    const path = this.normalize(input).slice(1);
    if (this.login.slug) return { pack: await this.pack(this.login.slug), path: path && cleanPath(path) };
    if (!path) return { pack: null, path: '' };
    const slash = path.indexOf('/');
    const rest = slash < 0 ? '' : path.slice(slash + 1);
    return { pack: await this.pack(slash < 0 ? path : path.slice(0, slash)), path: rest && cleanPath(rest) };
  }

  private async writable(input: string): Promise<{ pack: Pack; path: string }> {
    const { pack, path } = await this.locate(input);
    if (!pack || !path || !pack.access.write) throw denied();
    return { pack, path };
  }

  /** Transfers close in time form one entry in the history. */
  private context(pack: Pack): ChangeContext {
    const now = Date.now();
    const known = this.batches.get(pack.id);
    const id = known && now - known.at < BATCH_GAP ? known.id : randomUUID();
    this.batches.set(pack.id, { id, at: now });
    return { userId: this.login.userId, source: 'sftp', action: 'sftp', batchId: id };
  }

  private entry(name: string, node: Pick<TreeNode, 'isDir' | 'size' | 'modifiedAt'>, pack: Pack | null): Entry {
    return { name, isDir: node.isDir, size: node.size, modifiedAt: node.modifiedAt, writable: Boolean(pack?.access.write) };
  }

  async stat(input: string): Promise<Entry> {
    const { pack, path } = await this.locate(input);
    if (!pack || !path) return this.entry('', { isDir: true, size: 0, modifiedAt: new Date() }, pack);
    const node = (await loadTree(pack.id, [path])).get(path);
    if (!node) throw missing();
    return this.entry(node.path.split('/').pop()!, node, pack);
  }

  async list(input: string): Promise<Entry[]> {
    const { pack, path } = await this.locate(input);
    if (!pack) {
      const { rows } = await query('SELECT slug, COALESCE(workspace_changed_at, updated_at) AS at FROM endpoints ORDER BY slug');
      return rows.map(row => this.entry(row.slug, { isDir: true, size: 0, modifiedAt: row.at }, null));
    }
    if (path && !(await loadTree(pack.id, [path])).get(path)?.isDir) throw missing();
    const { rows } = await query(
      'SELECT name, is_dir, size_bytes, modified_at FROM workspace_files WHERE endpoint_id = $1 AND lower(parent) = lower($2) ORDER BY lower(name)', [pack.id, path]);
    return rows.map(row => this.entry(row.name, { isDir: row.is_dir, size: Number(row.size_bytes), modifiedAt: row.modified_at }, pack));
  }

  async openRead(input: string) {
    const { pack, path } = await this.locate(input);
    const node = pack && path ? (await loadTree(pack.id, [path])).get(path) : null;
    if (!node?.sha256) throw missing();
    return { file: await fs.promises.open(getObjectPath(node.sha256), 'r'), size: node.size, modifiedAt: node.modifiedAt };
  }

  /** Writes go to a private copy. The pack only changes once the file is closed. */
  async openWrite(input: string, options: { create: boolean; truncate: boolean; exclusive: boolean }) {
    const { pack, path } = await this.writable(input);
    const node = (await loadTree(pack.id, [path])).get(path);
    if (node?.isDir) throw denied();
    if (node && options.exclusive) throw new PackError('Ce fichier existe déjà', 409, 'exists');
    if (!node && !options.create) throw missing();
    const temporary = temporaryFile();
    if (node && !options.truncate) await fs.promises.copyFile(getObjectPath(node.sha256!), temporary);
    const file = await fs.promises.open(temporary, node && !options.truncate ? 'r+' : 'w+', 0o640);
    return { file, temporary, commit: (modifiedAt?: Date) => this.commit(pack, path, temporary, modifiedAt) };
  }

  private async commit(pack: Pack, path: string, temporary: string, modifiedAt?: Date) {
    const object = await storeFile(temporary);
    await editWorkspace(pack.id, this.context(pack), tree => {
      const known = tree.get(path);
      if (known?.sha256 !== object.sha256) tree.put(path, object, 'replace', modifiedAt);
    }, [path]);
  }

  async touch(input: string, modifiedAt: Date) {
    const { pack, path } = await this.writable(input);
    const { rowCount } = await query('UPDATE workspace_files SET modified_at = $3 WHERE endpoint_id = $1 AND lower(path) = lower($2)', [pack.id, path, modifiedAt]);
    if (!rowCount) throw missing();
  }

  async makeDirectory(input: string) {
    const { pack, path } = await this.writable(input);
    await editWorkspace(pack.id, this.context(pack), tree => {
      if (tree.get(path)) throw new PackError('Ce dossier existe déjà', 409, 'exists');
      tree.mkdir(path);
    }, [path]);
  }

  async removeFile(input: string) {
    const { pack, path } = await this.writable(input);
    await editWorkspace(pack.id, this.context(pack), tree => {
      const node = tree.get(path);
      if (!node) throw missing();
      if (node.isDir) throw denied();
      tree.remove(path);
    }, [path]);
  }

  async removeDirectory(input: string) {
    const { pack, path } = await this.writable(input);
    await editWorkspace(pack.id, this.context(pack), tree => {
      if (!tree.get(path)?.isDir) throw missing();
      if (tree.subtree(path).length > 1) throw new PackError('Ce dossier n’est pas vide', 409, 'not_empty');
      tree.remove(path);
    });
  }

  async rename(from: string, to: string) {
    const source = await this.writable(from);
    const target = await this.writable(to);
    if (source.pack.id !== target.pack.id) throw denied();
    const move = await editWorkspace(source.pack.id, this.context(source.pack), tree => {
      const node = tree.get(source.path);
      if (!node) throw missing();
      const parent = target.path.includes('/') ? target.path.slice(0, target.path.lastIndexOf('/')) : '';
      if (parent && !tree.get(parent)?.isDir) throw missing();
      return { from: node.path, to: tree.transfer(source.path, target.path, { conflict: node.isDir ? 'fail' : 'replace' }) };
    });
    // Many programs send "file.part" and rename it: such files carry no marks.
    await followMoves(source.pack.id, [move]);
  }
}
