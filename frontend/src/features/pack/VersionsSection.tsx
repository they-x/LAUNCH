import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Eraser, MoreHorizontal, Pencil, Pin, PinOff, RotateCcw, Trash2 } from 'lucide-react';
import { Badge, buttonMenu, contextMenu, cx, EmptyState, IconButton, LoadFailed, Skeleton, type MenuEntry } from '@/socle';
import { api, get, post } from '@/lib/api';
import { refreshPack, useVersions } from '@/lib/data';
import { ago, bytes, fullDate, gameOf, pendingCount, plural } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { FileChange, Pack, Version } from '@/lib/types';
import { AsyncButton, confirmDialog, Dialog, Field, openDialog, Spinner } from '@/components/ui';
import { FileChanges, tally } from './ChangeList';

export function VersionsSection({ pack }: { pack: Pack }) {
  const { data, error, refetch } = useVersions(pack.id);
  const old = data?.filter(version => !version.active && !version.pinned).length ?? 0;
  if (error && !data) return <LoadFailed text={error.message} retry={() => void refetch()} />;
  if (!data) return <Skeleton className="h-[320px] rounded-[10px]" />;
  if (!data.length) return <EmptyState text="Aucune version pour l’instant. Ajoute des fichiers, puis publie : chaque publication est gardée ici." />;
  return (
    <section aria-label="Versions">
      <div className="mb-3 flex min-h-10 items-center justify-between gap-4 text-[14px] text-muted">
        <p>{plural(data.length, 'version')} · Reviens à une version en un clic, les joueurs suivent.</p>
        {pack.access.publish && old > 0 && <IconButton label="Faire le ménage" size={40} onClick={() => void openDialog(close => <Cleanup pack={pack} close={() => close(null)} />)}><Eraser size={18} /></IconButton>}
      </div>
      <ul className="glass divide-y divide-line rounded-[10px]">{data.map(version => <Row key={version.id} pack={pack} version={version} />)}</ul>
    </section>
  );
}

function Row({ pack, version }: { pack: Pack; version: Version }) {
  const [open, setOpen] = useState(false);
  const base = `/api/packs/${pack.id}/versions/${version.id}`;
  const publish = pack.access.publish;
  const restore = () => confirmDialog({
    title: `Revenir à la version ${version.version}`, action: 'Remettre en ligne',
    text: <>Les joueurs recevront la version {version.version} au prochain lancement, et les fichiers du pack redeviennent ceux de cette version.{pendingCount(pack) > 0 && pack.active && <b className="mt-3 block text-text">Tes {plural(pendingCount(pack), 'changement')} pas encore publiés seront retirés. Tu pourras récupérer les fichiers dans l’historique.</b>}</>,
    run: async () => { await post(`${base}/restore`); refreshPack(pack.id); toast(`Version ${version.version} remise en ligne.`); }
  });
  const notes = () => openDialog(close => <Notes base={base} pack={pack} version={version} close={() => close(null)} />);
  const items = (): MenuEntry[] => [
    { label: open ? 'Masquer les changements' : 'Voir les changements', icon: <ChevronDown size={15} />, onClick: () => setOpen(!open) },
    publish && !version.active && !version.draft && { label: 'Remettre en ligne…', icon: <RotateCcw size={15} />, onClick: restore },
    publish && { label: 'Modifier les nouveautés…', icon: <Pencil size={15} />, onClick: notes },
    publish && { label: version.pinned ? 'Ne plus épingler' : 'Épingler', icon: version.pinned ? <PinOff size={15} /> : <Pin size={15} />, onClick: async () => { await api('PATCH', base, { pinned: !version.pinned }); refreshPack(pack.id); } },
    publish && !version.active && !version.pinned && 'sep',
    publish && !version.active && !version.pinned && { label: 'Supprimer…', icon: <Trash2 size={15} />, danger: true, onClick: () => confirmDialog({ title: `Supprimer la version ${version.version}`, action: 'Supprimer', text: 'Tu ne pourras plus y revenir. Les joueurs ne voient aucune différence.', run: async () => { await api('DELETE', base); refreshPack(pack.id); } }) }
  ];
  return (
    <li onContextMenu={event => contextMenu(event, items)}>
      <div className="flex items-center gap-3 py-3 pr-2 pl-5 max-md:pl-4">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-4 text-left">
          <span className="w-14 shrink-0 font-display text-[24px] tabular-nums">{version.version}</span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2 text-[14px]">
              <b title={fullDate(version.createdAt)}>{ago(version.createdAt)}</b>{version.author && <span className="text-muted">par {version.author}</span>}
              {version.active && <Badge accent>En ligne</Badge>}{version.draft && <Badge>Brouillon</Badge>}{version.pinned && <Badge>Épinglée</Badge>}
            </span>
            {version.notes && <span className="mt-1 line-clamp-2 block text-[14px] whitespace-pre-wrap">{version.notes}</span>}
            <span className="mt-0.5 block text-[13px] text-muted">{plural(version.files, 'fichier')} · {bytes(version.bytes)}{version.minecraftVersion ? ` · ${gameOf(version)}` : ''}</span>
          </span>
          <ChevronDown size={17} className={cx('shrink-0 text-faint transition-transform', open && 'rotate-180')} />
        </button>
        <IconButton label={`Actions pour la version ${version.version}`} size={40} onClick={event => buttonMenu(event.currentTarget, items())}><MoreHorizontal size={18} /></IconButton>
      </div>
      {open && <VersionChanges base={base} />}
    </li>
  );
}

function VersionChanges({ base }: { base: string }) {
  const { data, error } = useQuery({ queryKey: ['version-changes', base], queryFn: () => get<{ comparedTo: number | null; files: FileChange[] }>(`${base}/changes`) });
  return (
    <div className="border-t border-line bg-sunk px-5 py-4">
      {error ? <p className="text-muted">{error.message}</p> : !data ? <Spinner /> : (<>
        <p className="mb-2 text-[13px] text-muted">{data.comparedTo ? `Par rapport à la version ${data.comparedTo}` : 'Première version gardée'} : {data.files.length ? tally(data.files).map(item => `${item.total} ${{ added: 'ajouté', modified: 'modifié', removed: 'supprimé' }[item.status]}${item.total > 1 ? 's' : ''}`).join(', ') : 'aucun fichier changé (réglages seulement)'}.</p>
        <div className="max-h-[320px] overflow-y-auto"><FileChanges files={data.files} /></div>
      </>)}
    </div>
  );
}

function Notes({ base, pack, version, close }: { base: string; pack: Pack; version: Version; close: () => void }) {
  const [text, setText] = useState(version.notes);
  return (
    <Dialog title={`Nouveautés de la version ${version.version}`} width={560} guard onClose={close} footer={<><AsyncButton onClick={close}>Annuler</AsyncButton><AsyncButton primary onClick={async () => { await api('PATCH', base, { notes: text }); refreshPack(pack.id); close(); }}>Enregistrer</AsyncButton></>}>
      <Field label="Texte montré aux joueurs"><textarea className="field" rows={7} maxLength={5000} value={text} onChange={event => setText(event.target.value)} /></Field>
    </Dialog>
  );
}

function Cleanup({ pack, close }: { pack: Pack; close: () => void }) {
  const [keep, setKeep] = useState(5);
  const { data } = useQuery({ queryKey: ['cleanup', pack.id, keep], queryFn: () => post<{ count: number }>(`/api/packs/${pack.id}/versions/cleanup`, { keep, preview: true }) });
  return (
    <Dialog title="Faire le ménage" width={460} onClose={close} footer={<>
      <AsyncButton onClick={close}>Annuler</AsyncButton>
      <AsyncButton primary disabled={!data?.count} onClick={async () => { const { count } = await post<{ count: number }>(`/api/packs/${pack.id}/versions/cleanup`, { keep }); refreshPack(pack.id); close(); toast(`${plural(count, 'version effacée', 'versions effacées')}.`); }}>{data?.count ? `Effacer ${plural(data.count, 'version')}` : 'Rien à effacer'}</AsyncButton>
    </>}>
      <Field label="Versions récentes à garder" hint="La version en ligne et les versions épinglées restent toujours. Les versions effacées ne reviennent pas."><input className="field" type="number" min={0} max={1000} value={keep} onChange={event => setKeep(Math.max(0, Math.round(Number(event.target.value)) || 0))} /></Field>
    </Dialog>
  );
}
