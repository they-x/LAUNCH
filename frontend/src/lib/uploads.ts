// File d'envoi : quatre fichiers à la fois, reprise après une coupure, gros fichiers en morceaux.
import { useSyncExternalStore } from 'react';
import { ApiError, api, get, query, readError, toLogin } from './api';
import { client, refreshPack } from './data';
import type { Task } from './types';

export type Conflict = 'fail' | 'replace' | 'rename';
export interface Upload {
  id: string; packId: string; packName: string; batch: string; file: File; path: string; conflict: Conflict;
  archive?: { destination: string; mode: 'merge' | 'replace'; label: string };
  sent: number; status: 'waiting' | 'sending' | 'retrying' | 'done' | 'failed'; error?: string;
}

const PIECE = 8 * 1024 * 1024;
const PARALLEL = 4;
let items: Upload[] = [];
let shown: readonly Upload[] = [];
const running = new Map<string, AbortController>();
const listeners = new Set<() => void>();
let timer = 0;
/** L'affichage suit à 10 images par seconde, même avec des milliers de petits fichiers */
const publish = () => { timer ||= window.setTimeout(() => { timer = 0; shown = [...items]; listeners.forEach(run => run()); }, 100); };
export const useUploads = () => useSyncExternalStore(run => { listeners.add(run); return () => { listeners.delete(run); }; }, () => shown);

const busy = () => items.some(item => ['waiting', 'sending', 'retrying'].includes(item.status));
addEventListener('beforeunload', event => { if (busy()) event.preventDefault(); });

function send(method: string, url: string, body: Blob, signal: AbortSignal, progress: (sent: number) => void): Promise<any> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(method, url);
    request.setRequestHeader('content-type', 'application/octet-stream');
    request.upload.onprogress = event => progress(event.loaded);
    request.onload = async () => {
      if (request.status < 300) return resolve(JSON.parse(request.responseText));
      if (request.status === 401) toLogin();
      reject(await readError(request, request.responseText));
    };
    request.onerror = () => reject(new ApiError(0, 'La connexion a été coupée.'));
    request.onabort = () => reject(new DOMException('Annulé', 'AbortError'));
    signal.addEventListener('abort', () => request.abort(), { once: true });
    request.send(body);
  });
}
const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  const wait = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(wait); reject(new DOMException('Annulé', 'AbortError')); }, { once: true });
});
const temporary = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status === 429 || error.status >= 502 && error.status <= 504 || ['offset', 'busy'].includes(error.code ?? ''));

async function transfer(item: Upload, signal: AbortSignal) {
  const base = `/api/packs/${item.packId}`;
  const progress = (sent: number) => { item.sent = Math.min(sent, item.file.size); publish(); };
  if (item.file.size <= PIECE && !item.archive) {
    await send('PUT', `${base}/files/content${query({ path: item.path, conflict: item.conflict, batch: item.batch })}`, item.file, signal, progress);
    return;
  }
  // Le serveur dit ce qu'il a déjà reçu : un envoi coupé reprend là où il en était
  let { received } = await get<{ received: number }>(`${base}/uploads/${item.id}`);
  while (received < item.file.size) {
    const from = received;
    progress(from);
    ({ received } = await send('PUT', `${base}/uploads/${item.id}${query({ offset: from, total: item.file.size })}`, item.file.slice(from, from + PIECE), signal, sent => progress(from + sent)));
    item.status = 'sending';
  }
  progress(item.file.size);
  await api('POST', `${base}/uploads/${item.id}/finish`, { total: item.file.size, path: item.path, conflict: item.conflict, batch: item.batch, archive: item.archive });
}

async function work(item: Upload) {
  const control = new AbortController();
  running.set(item.id, control);
  item.status = 'sending';
  item.error = undefined;
  try {
    for (let attempt = 0; ; attempt++) {
      try { await transfer(item, control.signal); break; }
      catch (error) {
        if (!temporary(error) || attempt >= 7) throw error;
        item.status = 'retrying';
        publish();
        await pause(Math.min(20_000, 700 * 2 ** attempt), control.signal);
      }
    }
    item.status = 'done';
  } catch (error) {
    if ((error as Error).name === 'AbortError') return;
    item.status = 'failed';
    item.error = /could not be (found|read)|NotFound|NotReadable/i.test(`${(error as Error).name} ${(error as Error).message}`) ? 'Ce fichier a bougé sur ton ordinateur.' : (error as Error).message;
  } finally {
    running.delete(item.id);
    publish();
    if (!items.some(other => other.packId === item.packId && ['waiting', 'sending', 'retrying'].includes(other.status))) refreshPack(item.packId);
    pump();
  }
}

function pump() {
  for (const item of items) {
    if (running.size >= PARALLEL) break;
    if (item.status === 'waiting') void work(item);
  }
}

export function addUploads(pack: { id: string; name: string }, files: { file: File; path: string; conflict?: Conflict; archive?: Upload['archive'] }[], batch: string = uuid()) {
  // Une nouvelle série efface les envois finis de la précédente
  if (!busy()) items = items.filter(item => item.status === 'failed');
  items.push(...files.map(({ file, path, conflict = 'replace', archive }) => ({ id: uuid(), packId: pack.id, packName: pack.name, batch, file, path, conflict, archive, sent: 0, status: 'waiting' as const })));
  publish();
  pump();
  return batch;
}
export function cancelUpload(id: string) {
  const item = items.find(other => other.id === id);
  items = items.filter(other => other.id !== id);
  running.get(id)?.abort();
  if (item && item.sent && item.file.size > PIECE) void api('DELETE', `/api/packs/${item.packId}/uploads/${id}`).catch(() => {});
  publish();
}
export function cancelUploads() { for (const item of [...items]) if (item.status !== 'done') cancelUpload(item.id); }
export function retryUploads(id?: string) {
  for (const item of items) if (item.status === 'failed' && (!id || item.id === id)) { item.status = 'waiting'; item.error = undefined; }
  publish();
  pump();
}
export function clearUploads() { if (!busy()) items = []; publish(); }

/** crypto.randomUUID n'existe pas sans HTTPS */
export function uuid(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  const data = crypto.getRandomValues(new Uint8Array(16));
  data[6] = data[6] & 0x0f | 0x40;
  data[8] = data[8] & 0x3f | 0x80;
  const hex = [...data].map(value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// ---------------------------------------------------------------- choix sur l'ordinateur

export interface Picked { files: { file: File; path: string }[]; folders: string[] }
const JUNK = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|__MACOSX)(\/|$)/i;
const tidy = (picked: Picked): Picked => ({ files: picked.files.filter(item => !JUNK.test(item.path)), folders: picked.folders.filter(path => !JUNK.test(path)) });

export const pickFiles = (options: { folder?: boolean; accept?: string; single?: boolean } = {}): Promise<Picked> => new Promise(resolve => {
  const input = document.createElement('input');
  input.type = 'file';
  input.hidden = true;
  input.multiple = !options.single;
  input.accept = options.accept ?? '';
  input.webkitdirectory = Boolean(options.folder);
  const end = (files: File[]) => { input.remove(); resolve(tidy({ files: files.map(file => ({ file, path: file.webkitRelativePath || file.name })), folders: [] })); };
  input.addEventListener('change', () => end([...input.files ?? []]));
  input.addEventListener('cancel', () => end([]));
  document.body.append(input);
  input.click();
});

/** Fichiers et dossiers déposés, sous-dossiers vides compris */
export async function readDrop(data: DataTransfer): Promise<Picked> {
  // À lire avant toute attente : le navigateur vide la liste ensuite
  const entries = [...data.items].filter(item => item.kind === 'file').map(item => item.webkitGetAsEntry?.() ?? null);
  const plain = [...data.files];
  if (entries.some(entry => !entry)) return tidy({ files: plain.map(file => ({ file, path: file.name })), folders: [] });
  const picked: Picked = { files: [], folders: [] };
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    const path = entry.fullPath.replace(/^\/+/, '');
    if (entry.isFile) {
      picked.files.push({ path, file: await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)) });
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    let total = 0;
    for (;;) {
      const part = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (!part.length) break;
      total += part.length;
      for (const child of part) await walk(child);
    }
    if (!total) picked.folders.push(path);
  };
  for (const entry of entries) await walk(entry!);
  return tidy(picked);
}

/** Attend la fin d'un import (archive ouverte par le serveur) */
export async function waitTask(packId: string, id: string): Promise<Task> {
  for (;;) {
    const { tasks } = await get<{ tasks: Task[] }>(`/api/packs/${packId}/tasks`);
    const task = tasks.find(item => item.id === id);
    if (task && ['completed', 'failed'].includes(task.status)) { void client.invalidateQueries({ queryKey: ['tasks', packId] }); return task; }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}
