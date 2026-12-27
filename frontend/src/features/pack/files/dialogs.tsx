import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Folder, Undo2 } from 'lucide-react';
import { Link } from 'react-router';
import { cx, IconButton } from '@/socle';
import { refreshPack, useHistory, useSftp } from '@/lib/data';
import { ago, baseName, bytes, fullDate, plural } from '@/lib/format';
import { failed } from '@/lib/toast';
import type { Entry, HistoryItem, Pack } from '@/lib/types';
import { SftpConnect } from '@/components/SftpConnect';
import { AsyncButton, Dialog, openDialog, Spinner } from '@/components/ui';
import { download, folders, undo } from './actions';

// ---------------------------------------------------------------- choisir un dossier

export const pickFolder = (pack: Pack, moving: string[], copy: boolean) => openDialog<{ to: string }>(close => <FolderPicker pack={pack} moving={moving} copy={copy} close={close} />);
function FolderPicker({ pack, moving, copy, close }: { pack: Pack; moving: string[]; copy: boolean; close: (value: { to: string } | null) => void }) {
  const { data } = useQuery({ queryKey: ['folders', pack.id], queryFn: () => folders(pack) });
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<string | null>(null);
  const inside = (path: string) => !copy && moving.some(item => `${path}/`.toLowerCase().startsWith(`${item}/`.toLowerCase()));
  const list = ['', ...(data ?? [])].filter(path => !inside(path) && path.toLowerCase().includes(text.trim().toLowerCase()));
  return (
    <Dialog title={copy ? 'Copier vers' : 'Déplacer vers'} width={520} flush onClose={() => close(null)} footer={<>
      <AsyncButton onClick={() => close(null)}>Annuler</AsyncButton>
      <AsyncButton primary disabled={chosen === null} onClick={() => close({ to: chosen! })}>{copy ? 'Copier ici' : 'Déplacer ici'}</AsyncButton>
    </>}>
      <div className="sticky top-0 z-10 border-b border-line bg-floating p-3"><input className="field" placeholder="Chercher un dossier" value={text} onChange={event => setText(event.target.value)} /></div>
      <div className="h-[320px] p-2" role="listbox" aria-label="Dossiers">
        {!data && <div className="p-4"><Spinner /></div>}
        {list.slice(0, 500).map(path => (
          <button key={path} type="button" role="option" aria-selected={chosen === path} onClick={() => setChosen(path)} onDoubleClick={() => close({ to: path })}
            style={{ paddingLeft: text ? 12 : 12 + (path ? path.split('/').length : 0) * 18 }}
            className={cx('flex h-10 w-full items-center gap-2.5 rounded-[8px] pr-3 text-left text-[14px]', chosen === path ? 'bg-text text-bg' : 'hover:bg-glass')}>
            <Folder size={16} className="shrink-0" /><span className="truncate">{path ? text ? path : baseName(path) : 'Racine du pack'}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}

// ---------------------------------------------------------------- image

export const openImage = (pack: Pack, entry: Entry) => openDialog(close => (
  <Dialog title={entry.name} width={860} onClose={() => close(null)} footer={<><span className="mr-auto text-[13px] text-muted">{bytes(entry.size)}</span><AsyncButton onClick={() => download(pack, [entry])}>Télécharger</AsyncButton></>}>
    <div className="grid min-h-[200px] place-items-center rounded-[8px] bg-sunk p-4">
      <img src={`/api/packs/${pack.id}/files/content?path=${encodeURIComponent(entry.path)}`} alt={entry.name} className="max-h-[60dvh] max-w-full object-contain [image-rendering:auto]" />
    </div>
  </Dialog>
));

// ---------------------------------------------------------------- historique

const VERBS: Record<string, [string, string]> = {
  upload: ['a envoyé', 'fichier'], edit: ['a modifié', 'fichier'], create: ['a créé', 'fichier'], folder: ['a créé', 'dossier'], rename: ['a renommé', 'élément'], copy: ['a copié', 'élément'], move: ['a déplacé', 'élément'],
  delete: ['a supprimé', 'élément'], discard: ['a repris la version en ligne de', 'fichier'], undo: ['a annulé une action sur', 'élément'], restore: ['a repris une ancienne version :', 'fichier'], sftp: ['a changé par SFTP', 'élément'], import: ['a importé', 'fichier'], cleanup: ['a nettoyé', 'fichier']
};
const describe = (item: HistoryItem) => {
  const [verb, noun] = VERBS[item.action] ?? ['a changé', 'élément'];
  const total = noun === 'fichier' && item.files ? item.files : item.items;
  return `${verb} ${total === 1 ? `« ${baseName(item.paths[0] ?? '')} »` : plural(total, noun)}`;
};
export const openHistory = (pack: Pack) => openDialog(close => <HistoryDialog pack={pack} close={() => close(null)} />);
function HistoryDialog({ pack, close }: { pack: Pack; close: () => void }) {
  const { data, error } = useHistory(pack.id);
  return (
    <Dialog title="Historique des fichiers" width={620} flush onClose={close}>
      {error ? <p className="p-6 text-muted">{error.message}</p> : !data ? <div className="p-6"><Spinner /></div> : !data.length ? <p className="p-6 text-muted">Aucun changement pour l’instant.</p> : (
        <ul className="divide-y divide-line">
          {data.map(item => (
            <li key={item.id} className={cx('flex items-center gap-3 py-3 pr-3 pl-5', item.undone && 'opacity-50')}>
              <div className="min-w-0 flex-1">
                <p className="text-[14px]"><b>{item.user ?? 'LAUNCH'}</b> {describe(item)}{item.undone && ' (annulé)'}</p>
                <p className="truncate font-mono text-[12px] text-faint" title={item.paths.join('\n')}>{item.paths.join(', ')}</p>
                <p className="text-[12px] text-muted" title={fullDate(item.at)}>{ago(item.at)}</p>
              </div>
              {pack.access.write && !item.undone && <IconButton label="Annuler cette action" size={38} onClick={() => void undo(pack, item.id).catch(error => { refreshPack(pack.id); failed(error); })}><Undo2 size={17} /></IconButton>}
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

// ---------------------------------------------------------------- SFTP

export const openSftp = (pack: Pack) => openDialog(close => <SftpDialog pack={pack} close={() => close(null)} />);
function SftpDialog({ pack, close }: { pack: Pack; close: () => void }) {
  const { data } = useSftp();
  return (
    <Dialog title="Accès SFTP" width={560} onClose={close}>
      {!data ? <Spinner /> : !data.enabled ? <p className="text-muted">Le SFTP est coupé sur ce serveur.</p> : (
        <div className="grid gap-5">
          <p className="text-[14px] text-muted">Les mêmes fichiers qu’ici, dans ton logiciel. Ceux du pack sont dans le dossier <b className="font-mono text-text">/{pack.slug}</b>.</p>
          <SftpConnect access={data} folder={pack.slug} />
          <p className="border-t border-line pt-4 text-[14px] text-muted">Après ton envoi, clique sur <b className="text-text">Publier</b> : les joueurs ne voient rien avant. Pour un accès permanent, <Link to="/compte" onClick={close} className="underline underline-offset-4 hover:text-text">ajoute une clé SSH ou un mot de passe</Link>.</p>
        </div>
      )}
    </Dialog>
  );
}
