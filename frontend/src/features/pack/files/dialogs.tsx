import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Folder, FolderInput, Undo2 } from 'lucide-react';
import { Link } from 'react-router';
import { cx, IconButton } from '@/socle';
import { refreshPack, useHistory, useSftp } from '@/lib/data';
import { ago, baseName, bytes, fullDate, plural } from '@/lib/format';
import { failed } from '@/lib/toast';
import type { Entry, HistoryItem, Pack } from '@/lib/types';
import { AsyncButton, CopyLine, Dialog, openDialog, Spinner } from '@/components/ui';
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
const Step = ({ number, children }: { number: number; children: ReactNode }) => <li className="flex gap-3"><span className="font-display text-[18px] leading-6 text-faint">{number}</span><div className="min-w-0 flex-1 text-[14px]">{children}</div></li>;
function SftpDialog({ pack, close }: { pack: Pack; close: () => void }) {
  const { data } = useSftp();
  const ready = data && (data.password || data.keys.length > 0);
  return (
    <Dialog title="Accès SFTP" width={560} onClose={close}>
      {!data ? <Spinner /> : !data.enabled ? <p className="text-muted">Le SFTP est coupé sur ce serveur.</p> : (
        <div className="grid gap-5">
          <p className="text-[14px] text-muted">Ouvre les fichiers du pack avec FileZilla, WinSCP ou Cyberduck. Tu vois exactement les mêmes fichiers qu’ici.</p>
          <ol className="grid gap-5">
            <Step number={1}>
              {ready ? <>Ton accès est prêt : {[data.password && 'mot de passe SFTP', data.keys.length && plural(data.keys.length, 'clé SSH', 'clés SSH')].filter(Boolean).join(' et ')}. <Link to="/compte" onClick={close} className="underline underline-offset-4">Gérer</Link></>
                : <>Crée d’abord un mot de passe SFTP ou ajoute ta clé SSH. <Link to="/compte" onClick={close} className="font-bold underline underline-offset-4">Créer mon accès</Link></>}
            </Step>
            <Step number={2}>
              <p className="mb-3">Connecte-toi avec ces informations :</p>
              <div className="grid gap-2">
                <div className="grid grid-cols-[1fr_120px] gap-2"><CopyLine label="Hôte" value={data.host} /><CopyLine label="Port" value={String(data.port)} /></div>
                <CopyLine label="Utilisateur" value={data.username} />
                <CopyLine label="Dossier" value={`/${pack.slug}`} />
              </div>
            </Step>
            <Step number={3}>Dépose tes fichiers, puis clique sur <b>Publier</b> : les joueurs ne voient rien avant.</Step>
          </ol>
          <a href={`sftp://${encodeURIComponent(data.username)}@${data.host}:${data.port}/${pack.slug}`} className="inline-flex items-center gap-2 text-[14px] font-semibold underline underline-offset-4"><FolderInput size={16} />Ouvrir dans mon logiciel SFTP</a>
        </div>
      )}
    </Dialog>
  );
}
