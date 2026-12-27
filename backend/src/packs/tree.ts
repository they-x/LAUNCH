import { sanitizeRelativePath } from '../storage/paths';

export interface StoredObject { sha256: string; sha1: string; size: number }
export interface TreeNode {
  path: string;
  isDir: boolean;
  sha256: string | null;
  sha1: string | null;
  size: number;
  modifiedAt: Date;
}
export type Conflict = 'fail' | 'replace' | 'rename';
export interface NodeChange { before: TreeNode | null; after: TreeNode | null }

export class PackError extends Error {
  constructor(message: string, public statusCode = 400, public code?: string) {
    super(message);
    this.name = 'PackError';
  }
}

const MAX_PATH = 480;

/** Returns a pack path without leading or trailing slash. The root is ''. */
export function cleanPath(input: string, allowRoot = false): string {
  const value = String(input ?? '').replace(/\\+/g, '/').replace(/^\/+|\/+$/g, '');
  if (!value) {
    if (allowRoot) return '';
    throw new PackError('Choisis un fichier ou un dossier.');
  }
  const result = sanitizeRelativePath(value);
  if (!result.valid || !result.normalizedPath) throw new PackError(result.error || 'Chemin invalide');
  if (result.normalizedPath.length > MAX_PATH) throw new PackError('Ce chemin est trop long.');
  return result.normalizedPath;
}

export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const parentOf = (path: string) => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
export const joinPath = (parent: string, name: string) => parent ? `${parent}/${name}` : name;

/** Every ancestor of a path, then the path itself, in lower case. */
export function lookupKeys(path: string): string[] {
  const parts = path.toLowerCase().split('/');
  return parts.map((_, index) => parts.slice(0, index + 1).join('/'));
}

/**
 * Editable file tree. Names keep their case but compare without it, because
 * Windows players cannot hold two names that only differ by case.
 */
export class PackTree {
  private nodes = new Map<string, TreeNode>();
  private originals = new Map<string, TreeNode | null>();

  constructor(rows: Iterable<TreeNode> = []) {
    for (const row of rows) this.nodes.set(row.path.toLowerCase(), row);
  }

  get(path: string): TreeNode | undefined {
    return this.nodes.get(path.toLowerCase());
  }

  all(): TreeNode[] {
    return [...this.nodes.values()];
  }

  /** The node and everything below it, parents first. */
  subtree(path: string): TreeNode[] {
    const key = path.toLowerCase();
    return this.all().filter(node => {
      const current = node.path.toLowerCase();
      return !key || current === key || current.startsWith(key + '/');
    }).sort((left, right) => left.path.length - right.path.length || left.path.localeCompare(right.path));
  }

  /** Reuses the case of parent folders that already exist. */
  canonical(path: string): string {
    if (!path) return '';
    const parts = path.split('/');
    let current = '';
    for (const part of parts) {
      const candidate = joinPath(current, part);
      current = this.get(candidate)?.path ?? candidate;
    }
    return current;
  }

  private set(node: TreeNode) {
    const key = node.path.toLowerCase();
    if (!this.originals.has(key)) this.originals.set(key, this.nodes.get(key) ?? null);
    this.nodes.set(key, node);
  }

  private drop(path: string) {
    const key = path.toLowerCase();
    if (!this.originals.has(key)) this.originals.set(key, this.nodes.get(key) ?? null);
    this.nodes.delete(key);
  }

  mkdir(input: string): string {
    const path = this.canonical(input);
    const existing = this.get(path);
    if (existing && !existing.isDir) throw new PackError(`Un fichier porte déjà le nom "${existing.path}".`, 409, 'exists');
    if (existing || !path) return path;
    this.mkdir(parentOf(path));
    this.set({ path, isDir: true, sha256: null, sha1: null, size: 0, modifiedAt: new Date() });
    return path;
  }

  put(input: string, object: StoredObject, conflict: Conflict = 'replace', modifiedAt = new Date()): string {
    let path = this.canonical(input);
    const existing = this.get(path);
    if (existing?.isDir && conflict !== 'rename') throw new PackError(`Un dossier porte déjà le nom "${existing.path}".`, 409, 'exists');
    if (existing && conflict === 'fail') throw new PackError(`"${existing.path}" existe déjà.`, 409, 'exists');
    if (existing && conflict === 'rename') path = this.freeName(path);
    this.mkdir(parentOf(path));
    if (existing && existing.sha256 === object.sha256 && conflict === 'replace') return path;
    this.set({ path, isDir: false, sha256: object.sha256, sha1: object.sha1, size: object.size, modifiedAt });
    return path;
  }

  remove(path: string): number {
    const nodes = this.subtree(path);
    if (!path || !nodes.length) throw new PackError('Cet élément n’existe plus. Actualise la liste.', 404, 'missing');
    for (const node of nodes) this.drop(node.path);
    return nodes.length;
  }

  freeName(path: string): string {
    const name = baseName(path);
    const dot = this.get(path)?.isDir ? -1 : name.lastIndexOf('.');
    const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
    for (let index = 2; ; index++) {
      const candidate = joinPath(parentOf(path), `${stem} (${index})${extension}`);
      if (!this.get(candidate)) return candidate;
    }
  }

  transfer(from: string, target: string, options: { copy?: boolean; conflict?: Conflict } = {}): string {
    const { copy = false, conflict = 'fail' } = options;
    const source = this.get(from);
    if (!source) throw new PackError('Cet élément n’existe plus. Actualise la liste.', 404, 'missing');
    const sourceKey = source.path.toLowerCase();
    let destination = joinPath(this.canonical(parentOf(target)), baseName(target));
    const samePlace = destination.toLowerCase() === sourceKey;
    if (!samePlace && source.isDir && destination.toLowerCase().startsWith(sourceKey + '/')) {
      throw new PackError('Impossible de placer un dossier dans lui-même.');
    }
    const nodes = this.subtree(source.path);
    if (samePlace) {
      if (!copy && destination === source.path) return destination;
      if (copy) destination = this.freeName(source.path);
    } else {
      const existing = this.get(destination);
      if (existing && conflict === 'rename') destination = this.freeName(existing.path);
      else if (existing && conflict === 'fail') throw new PackError(`"${existing.path}" existe déjà.`, 409, 'exists');
      else if (existing && existing.isDir !== source.isDir) {
        throw new PackError(`"${existing.path}" existe déjà et n’est pas du même type.`, 409, 'exists');
      }
    }
    if (!copy) for (const node of nodes) this.drop(node.path);
    this.mkdir(parentOf(destination));
    for (const node of nodes) {
      const path = destination + node.path.slice(source.path.length);
      if (node.isDir) this.mkdir(path);
      else this.put(path, { sha256: node.sha256!, sha1: node.sha1!, size: node.size }, 'replace', node.modifiedAt);
    }
    return destination;
  }

  /** Restores one side of a recorded change. Null removes the node. */
  restore(path: string, state: TreeNode | null) {
    if (!state) {
      const node = this.get(path);
      if (node && (!node.isDir || this.subtree(path).length === 1)) this.drop(path);
      return;
    }
    if (state.isDir) { this.mkdir(state.path); return; }
    this.mkdir(parentOf(state.path));
    this.set({ ...state });
  }

  changes(): NodeChange[] {
    const result: NodeChange[] = [];
    for (const [key, before] of this.originals) {
      const after = this.nodes.get(key) ?? null;
      const same = before && after && before.path === after.path && before.isDir === after.isDir &&
        before.sha256 === after.sha256;
      if (same || (!before && !after)) continue;
      result.push({ before, after });
    }
    return result;
  }
}
