import { useState } from 'react';
import { ChevronDown, ChevronUp, RotateCw, X } from 'lucide-react';
import { cx, IconButton, ProgressBar } from '@/socle';
import { bytes, plural } from '@/lib/format';
import { cancelUpload, cancelUploads, clearUploads, retryUploads, useUploads } from '@/lib/uploads';

/** Envois en cours, visibles sur toutes les pages : on peut continuer à travailler pendant ce temps */
export function UploadPanel() {
  const items = useUploads();
  const [open, setOpen] = useState(false);
  if (!items.length) return null;
  const failed = items.filter(item => item.status === 'failed');
  const done = items.filter(item => item.status === 'done').length;
  const active = items.length - done - failed.length;
  const total = items.reduce((sum, item) => sum + item.file.size, 0);
  const sent = items.reduce((sum, item) => sum + (item.status === 'done' ? item.file.size : item.sent), 0);
  const retrying = items.some(item => item.status === 'retrying');
  const rows = [...failed, ...items.filter(item => ['sending', 'retrying'].includes(item.status)), ...items.filter(item => item.status === 'waiting')].slice(0, 60);
  return (
    <section aria-label="Envois" className="uploads fixed right-5 bottom-5 z-[60] w-[360px] max-w-[calc(100vw-24px)] overflow-hidden rounded-[10px] border border-line-strong bg-floating max-md:right-3 max-md:bottom-3">
      <div className="flex items-center gap-1 py-2 pr-2 pl-4">
        <div className="min-w-0 flex-1" role="status">
          <b className="block truncate text-[14px]">{active ? `Envoi de ${plural(items.length, 'fichier')}` : failed.length ? `${plural(failed.length, 'envoi raté', 'envois ratés')}` : `${plural(done, 'fichier envoyé', 'fichiers envoyés')}`}</b>
          <span className="block text-[12px] text-muted">{retrying ? 'Connexion coupée, nouvelle tentative…' : active ? `${done} terminé${done > 1 ? 's' : ''} · ${bytes(sent)} sur ${bytes(total)}` : items[0].packName}</span>
        </div>
        {failed.length > 0 && <IconButton label="Réessayer" size={36} onClick={() => retryUploads()}><RotateCw size={16} /></IconButton>}
        {rows.length > 0 && <IconButton label={open ? 'Réduire' : 'Voir le détail'} size={36} onClick={() => setOpen(!open)}>{open ? <ChevronDown size={17} /> : <ChevronUp size={17} />}</IconButton>}
        <IconButton label={active ? 'Annuler les envois' : 'Fermer'} size={36} onClick={() => { cancelUploads(); clearUploads(); }}><X size={17} /></IconButton>
      </div>
      {active > 0 && <ProgressBar thin value={total ? sent / total : 0} className="mx-4 mb-3" />}
      {(open || failed.length > 0) && rows.length > 0 && (
        <ul className="max-h-[240px] overflow-y-auto border-t border-line py-1">
          {(open ? rows : failed.slice(0, 5)).map(item => (
            <li key={item.id} className="flex items-center gap-2 py-1 pr-2 pl-4 text-[13px]">
              <span className="min-w-0 flex-1"><span className="block truncate" title={item.path}>{item.path}</span><span className={cx('block text-[12px]', item.error ? 'text-danger-strong' : 'text-muted')}>{item.error ?? (item.status === 'waiting' ? bytes(item.file.size) : `${Math.round(item.sent / (item.file.size || 1) * 100)} %`)}</span></span>
              <IconButton label={`Retirer ${item.path}`} size={30} onClick={() => cancelUpload(item.id)}><X size={14} /></IconButton>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
