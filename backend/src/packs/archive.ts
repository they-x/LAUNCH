import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';
import { config } from '../config';
import { query } from '../db';
import { getObjectPath } from '../storage/cas';
import { sanitizeRelativePath } from '../storage/paths';
import { PackError, StoredObject, cleanPath, joinPath } from './tree';
import { editWorkspace, loadTree } from './workspace';
import { TEMP_DIR, receiveObject } from './objects';

export interface ImportPayload {
  endpointId: string;
  userId: string;
  /** Temporary archive received by the panel. */
  file?: string;
  /** Archive already stored in the pack. */
  source?: string;
  destination: string;
  mode: 'merge' | 'replace';
  batchId: string;
  label: string;
}

function openZip(file: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true, autoClose: false }, (error, archive) => error
      ? reject(new PackError('Ce fichier n’est pas une archive ZIP lisible.')) : resolve(archive));
  });
}

const IGNORED = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini)(\/|$)/i;
const PACK_FOLDERS = new Set(['mods', 'config', 'resourcepacks', 'shaderpacks', 'kubejs', 'scripts', 'defaultconfigs', 'datapacks']);

/** Finds a single wrapper folder ("MyPack/mods/…" or ".minecraft/mods/…"). */
export function wrapperFolder(names: string[]): string {
  const roots = new Set(names.map(name => name.split('/')[0]));
  if (roots.size !== 1 || !names.length) return '';
  const [root] = roots;
  if (PACK_FOLDERS.has(root.toLowerCase()) || names.some(name => !name.includes('/'))) return '';
  return names.some(name => PACK_FOLDERS.has(name.split('/')[1]?.toLowerCase())) ? root + '/' : '';
}

export async function importArchive(payload: ImportPayload, onProgress: (done: number, total: number) => Promise<void> = async () => {}): Promise<{ files: number }> {
  const { endpointId, userId, mode, batchId } = payload;
  const destination = cleanPath(payload.destination, true);
  let file = payload.file;
  if (file && path.dirname(path.resolve(file)) !== path.resolve(TEMP_DIR)) throw new Error('Unexpected archive location');
  if (!file) {
    const node = (await loadTree(endpointId, [payload.source!])).get(payload.source!);
    if (!node?.sha256) throw new PackError('Cette archive n’existe plus.', 404);
    file = getObjectPath(node.sha256);
  }
  const archive = await openZip(file);
  try {
    const entries: Array<{ entry: yauzl.Entry; name: string }> = [];
    let bytes = 0;
    for await (const entry of archive.eachEntry()) {
      if (archive.entryCount > config.MAX_ZIP_ENTRY_COUNT) {
        throw new PackError(`L'archive dépasse la limite maximale de ${config.MAX_ZIP_ENTRY_COUNT} entrées (protection zip bomb).`);
      }
      bytes += entry.uncompressedSize;
      if (bytes > config.MAX_ZIP_EXTRACT_SIZE_MIB * 1024 * 1024) {
        throw new PackError(`La taille décompressée dépasse la limite de ${config.MAX_ZIP_EXTRACT_SIZE_MIB} Mio (protection zip bomb).`);
      }
      const name = entry.fileName.replace(/\\+/g, '/');
      if (!name || IGNORED.test(name)) continue;
      entries.push({ entry, name });
    }
    const files = entries.filter(({ name }) => !name.endsWith('/'));
    if (!files.length) throw new PackError("L’archive ZIP ne contient aucun fichier.");
    const names = files.map(({ name }) => name);
    if (names.some(name => name === 'modrinth.index.json' || name === 'manifest.json') && !names.some(name => /(^|\/)mods\/.+\.jar$/i.test(name))) {
      throw new PackError("Cette archive est un export CurseForge ou Modrinth : elle liste les mods sans les contenir. Importe une archive avec les vrais dossiers mods et config.");
    }
    const wrapper = wrapperFolder(names);
    const stored: Array<{ path: string; object: StoredObject }> = [];
    const seen = new Set<string>();
    let lastReport = 0;
    const accepted: Array<{ entry: yauzl.Entry; target: string }> = [];
    for (const { entry, name } of files) {
      const relative = name.slice(wrapper.length);
      const checked = sanitizeRelativePath(relative);
      if (!checked.valid || !checked.normalizedPath) throw new PackError(`${checked.error ?? 'Chemin ZIP invalide'} (${relative})`);
      const target = joinPath(destination, checked.normalizedPath);
      if (seen.has(target.toLowerCase())) throw new PackError(`L'archive contient plusieurs fichiers au chemin "${relative}".`);
      seen.add(target.toLowerCase());
      accepted.push({ entry, target });
    }
    // Many small files spend their time waiting for the disk: write several at once.
    const waiting = accepted.values();
    let failed = false;
    const results = await Promise.allSettled(Array.from({ length: 6 }, async () => {
      for (const { entry, target } of waiting) {
        if (failed) return;
        try {
          stored.push({ path: target, object: await receiveObject(await archive.openReadStreamPromise(entry), entry.uncompressedSize) });
        } catch (error) { failed = true; throw error; }
        if (Date.now() - lastReport > 700) { lastReport = Date.now(); await onProgress(stored.length, files.length); }
      }
    }));
    const problem = results.find(result => result.status === 'rejected');
    if (problem) throw problem.reason;
    await onProgress(files.length, files.length);
    await editWorkspace(endpointId, { userId, source: 'import', action: 'import', batchId }, tree => {
      if (mode === 'replace') {
        const archivePath = payload.source?.toLowerCase();
        for (const node of tree.subtree(destination).reverse()) {
          const key = node.path.toLowerCase();
          if (node.isDir) { if (key !== destination.toLowerCase()) tree.restore(node.path, null); }
          else if (!seen.has(key) && key !== archivePath) tree.restore(node.path, null);
        }
      }
      for (const item of stored) tree.put(item.path, item.object);
    });
    return { files: stored.length };
  } finally {
    archive.close();
  }
}

/** Copies the working files of one pack to another. */
export async function importPack(endpointId: string, sourceId: string, userId: string, mode: 'merge' | 'replace') {
  const source = await loadTree(sourceId);
  const files = source.all().filter(node => !node.isDir);
  if (!files.length) throw new PackError('Le pack choisi ne contient aucun fichier.');
  const batchId = randomUUID();
  await editWorkspace(endpointId, { userId, source: 'import', action: 'import', batchId }, tree => {
    if (mode === 'replace') for (const node of tree.subtree('').reverse()) {
      if (!source.get(node.path)) tree.restore(node.path, null);
    }
    for (const node of files) tree.put(node.path, { sha256: node.sha256!, sha1: node.sha1!, size: node.size });
  });
  return { files: files.length, batchId };
}
