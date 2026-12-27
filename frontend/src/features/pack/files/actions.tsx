// Actions sur les fichiers d'un pack : appels au serveur, conflits, annulation.
import { ApiError, api, get, post, request } from '@/lib/api';
import { refreshPack } from '@/lib/data';
import { baseName, joinPath, parentOf, plural } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { Entry, Pack } from '@/lib/types';
import { addUploads, pickFiles, uuid, type Conflict, type Picked } from '@/lib/uploads';
import { AsyncButton, confirmDialog, Dialog, openDialog, promptDialog } from '@/components/ui';
import { isArchive } from './icons';

type Target = Pick<Pack, 'id' | 'name'>;
const url = (pack: Target, path: string) => `/api/packs/${pack.id}/${path}`;

export async function undo(pack: Target, batch: string) {
  await post(url(pack, `history/${batch}/undo`));
  refreshPack(pack.id);
  toast('Action annulée.');
}
/** Dernière action de ce navigateur, pour ⌘Z */
const last = new Map<string, string>();
export const lastAction = (pack: Target) => last.get(pack.id);
export function remember(pack: Target, text: string, batch: string) {
  last.set(pack.id, batch);
  refreshPack(pack.id);
  toast(text, { action: { label: 'Annuler', run: () => { last.delete(pack.id); return undo(pack, batch); } } });
}

const askConflict = (names: string[], options: { merge?: boolean } = {}) => openDialog<Conflict | 'skip'>(close => (
  <Dialog title="Déjà présent" width={520} onClose={() => close(null)} footer={<>
    <AsyncButton onClick={() => close('skip')}>Garder l’ancien</AsyncButton>
    <AsyncButton onClick={() => close('rename')}>Garder les deux</AsyncButton>
    <AsyncButton primary data-autofocus onClick={() => close('replace')}>Remplacer</AsyncButton>
  </>}>
    <p className="text-[15px] text-muted">{names.length === 1 ? 'Ce nom existe déjà ici.' : `${names.length} noms existent déjà ici.`}{options.merge ? ' Les dossiers du même nom sont réunis.' : ''}</p>
    <ul className="mt-4 max-h-[180px] overflow-y-auto rounded-[8px] border border-line bg-sunk px-3 py-2 font-mono text-[13px]">{names.slice(0, 100).map(name => <li key={name} className="truncate py-0.5">{name}</li>)}</ul>
  </Dialog>
));

const taken = async (pack: Target, paths: string[]) => (await post<{ existing: { path: string; isDir: boolean }[] }>(url(pack, 'files/check'), { paths })).existing;

/** Envoie des fichiers choisis ou déposés. Une archive seule propose d'être décompressée. */
export async function sendFiles(pack: Target, folder: string, picked: Picked) {
  const { files, folders } = picked;
  if (!files.length && !folders.length) return;
  if (files.length === 1 && !folders.length && isArchive(files[0].path)) {
    const choice = await openDialog<'extract' | 'keep'>(close => (
      <Dialog title="Archive ZIP" width={480} onClose={() => close(null)} footer={<>
        <AsyncButton onClick={() => close('keep')}>Envoyer le ZIP tel quel</AsyncButton>
        <AsyncButton primary data-autofocus onClick={() => close('extract')}>Décompresser ici</AsyncButton>
      </>}>
        <p className="text-[15px] text-muted"><b className="text-text">{files[0].path}</b> peut être ouvert directement dans {folder ? <b className="text-text">{baseName(folder)}</b> : 'le pack'}. Les fichiers du même nom sont remplacés.</p>
      </Dialog>
    ));
    if (!choice) return;
    if (choice === 'extract') {
      addUploads(pack, [{ file: files[0].file, path: files[0].path, archive: { destination: folder, mode: 'merge', label: files[0].path } }]);
      return;
    }
  }
  let list: { file: File; path: string; conflict?: Conflict }[] = files.map(item => ({ file: item.file, path: joinPath(folder, item.path) }));
  const existing = new Set((await taken(pack, list.map(item => item.path))).filter(item => !item.isDir).map(item => item.path.toLowerCase()));
  if (existing.size) {
    const busy = list.filter(item => existing.has(item.path.toLowerCase()));
    const choice = await askConflict(busy.map(item => folder ? item.path.slice(folder.length + 1) : item.path));
    if (!choice) return;
    list = choice === 'skip' ? list.filter(item => !existing.has(item.path.toLowerCase())) : list.map(item => existing.has(item.path.toLowerCase()) ? { ...item, conflict: choice } : item);
  }
  const batch = uuid();
  for (const path of folders) await post(url(pack, 'files/folder'), { path: joinPath(folder, path), batch, existing: true });
  if (list.length) addUploads(pack, list, batch);
  else refreshPack(pack.id);
  last.set(pack.id, batch);
}
export const chooseFiles = async (pack: Target, folder: string, whole = false) => sendFiles(pack, folder, await pickFiles({ folder: whole }));

export const newFolder = (pack: Target, folder: string) => promptDialog({
  title: 'Nouveau dossier', label: 'Nom', action: 'Créer', run: async name => {
    await post(url(pack, 'files/folder'), { path: joinPath(folder, name) });
    refreshPack(pack.id);
  }
});
export async function newFile(pack: Target, folder: string): Promise<string | null> {
  const name = await promptDialog({
    title: 'Nouveau fichier', label: 'Nom', value: 'nouveau.txt', stem: true, action: 'Créer', run: async value => {
      await api('PUT', url(pack, `files/content?${new URLSearchParams({ path: joinPath(folder, value), conflict: 'fail', action: 'create' })}`), new Blob([]));
      refreshPack(pack.id);
    }
  });
  return name && joinPath(folder, name);
}
export const renameEntry = (pack: Target, entry: Entry) => promptDialog({
  title: 'Renommer', label: 'Nouveau nom', action: 'Renommer', value: entry.name, stem: !entry.isDir, run: async name => {
    if (name === entry.name) return;
    const { batch } = await post<{ batch: string }>(url(pack, 'files/rename'), { path: entry.path, name });
    remember(pack, `« ${entry.name} » devient « ${name} ».`, batch);
  }
});

const things = (paths: string[]) => paths.length === 1 ? `« ${baseName(paths[0])} »` : plural(paths.length, 'élément');

export async function transfer(pack: Target, paths: string[], to: string, copy: boolean) {
  const place = to ? `dans « ${baseName(to)} »` : 'à la racine';
  if (!copy) {
    paths = paths.filter(path => parentOf(path) !== to && path !== to);
    if (!paths.length) return;
    if (paths.some(path => `${to}/`.toLowerCase().startsWith(`${path}/`.toLowerCase()))) throw new Error('Un dossier ne peut pas aller dans lui-même.');
  }
  const same = copy && paths.every(path => parentOf(path) === to);
  let conflict: Conflict = same ? 'rename' : 'fail';
  if (!same) {
    const existing = await taken(pack, paths.map(path => joinPath(to, baseName(path))));
    if (existing.length) {
      const choice = await askConflict(existing.map(item => baseName(item.path)), { merge: existing.some(item => item.isDir) });
      if (!choice) return;
      if (choice === 'skip') {
        const names = new Set(existing.map(item => baseName(item.path).toLowerCase()));
        paths = paths.filter(path => !names.has(baseName(path).toLowerCase()));
        if (!paths.length) return;
      } else conflict = choice;
    }
  }
  const { batch } = await post<{ batch: string }>(url(pack, 'files/move'), { paths, to, copy, conflict });
  remember(pack, `${things(paths)} ${copy ? (paths.length > 1 ? 'copiés' : 'copié') : (paths.length > 1 ? 'déplacés' : 'déplacé')} ${place}.`, batch);
}

export async function removeEntries(pack: Target, paths: string[]) {
  // Sans question : l'annulation est proposée aussitôt, et l'historique garde tout
  const { batch } = await post<{ batch: string }>(url(pack, 'files/delete'), { paths });
  remember(pack, `${things(paths)} supprimé${paths.length > 1 ? 's' : ''}.`, batch);
}
export async function restoreEntries(pack: Target, paths: string[]) {
  const { batchId } = await post<{ batchId: string }>(url(pack, 'discard'), { paths });
  remember(pack, `${things(paths)} : version en ligne reprise.`, batchId);
}
export async function setPolicy(pack: Target, paths: string[], policy: { optional?: 'no' | 'off' | 'on'; protected?: boolean }) {
  await post(url(pack, 'files/policy'), { paths, ...policy });
  refreshPack(pack.id);
  toast(policy.protected !== undefined ? (policy.protected ? 'La copie du joueur sera gardée.' : 'Ce fichier suivra le pack.')
    : policy.optional === 'no' ? 'Obligatoire pour tous les joueurs.' : `Facultatif, ${policy.optional === 'on' ? 'coché' : 'décoché'} au départ.`);
}

export async function download(pack: Target, entries: Pick<Entry, 'path' | 'isDir'>[]) {
  let href = url(pack, `files/content?${new URLSearchParams({ path: entries[0]?.path ?? '', download: '1' })}`);
  if (entries.length !== 1 || entries[0].isDir) {
    const { ticket } = await post<{ ticket: string }>(url(pack, 'files/archive'), { paths: entries.map(entry => entry.path) });
    href = url(pack, `files/archive/${ticket}`);
  }
  const link = document.createElement('a');
  link.href = href;
  link.download = '';
  document.body.append(link);
  link.click();
  link.remove();
}

export const extract = (pack: Target, entry: Entry) => confirmDialog({
  title: 'Décompresser', action: 'Décompresser', text: <>Le contenu de <b className="text-text">{entry.name}</b> arrive dans ce dossier. Les fichiers du même nom sont remplacés.</>,
  run: async () => { await post(url(pack, 'files/extract'), { path: entry.path, to: parentOf(entry.path) }); refreshPack(pack.id); }
});

export async function readText(pack: Target, path: string): Promise<{ text: string; sha: string }> {
  const response = await request('GET', url(pack, `files/content?${new URLSearchParams({ path })}`));
  const data = new Uint8Array(await response.arrayBuffer());
  if (data.includes(0)) throw new ApiError(415, 'Ce fichier n’est pas du texte. Télécharge-le pour l’ouvrir.');
  // Un texte mal encodé serait abîmé à l'enregistrement : on refuse de l'ouvrir
  try { return { text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data), sha: response.headers.get('X-File-Sha256')! }; }
  catch { throw new ApiError(415, 'Ce fichier n’est pas en UTF-8. Télécharge-le pour le modifier.'); }
}
export const saveText = (pack: Target, path: string, text: string, match?: string) =>
  api<{ sha256: string }>('PUT', url(pack, `files/content?${new URLSearchParams({ path, action: 'edit', ...(match ? { match } : {}) })}`), new Blob([text]));

export const folders = (pack: Target) => get<{ folders: string[] }>(url(pack, 'files/folders')).then(data => data.folders);
