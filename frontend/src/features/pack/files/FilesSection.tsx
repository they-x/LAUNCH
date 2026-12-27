import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDown, ArrowUp, Check, ClipboardPaste, Copy, Download, FileArchive, FilePlus2, FileUp, FolderInput, FolderOpen, FolderPlus, FolderUp, History, Lock, MoreHorizontal, Pencil, Plus, RotateCcw,
  Scissors, Search, Server, ToggleLeft, Trash2, Upload, X
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Badge, buttonMenu, contextMenu, cx, EmptyState, IconButton, isTyping, keys, LoadFailed, PillButton, Skeleton, type MenuEntry } from '@/socle';
import { get } from '@/lib/api';
import { useListing } from '@/lib/data';
import { ago, baseName, bytes, fullDate, packUrl, parentOf, plural } from '@/lib/format';
import { copyText, failed, toast } from '@/lib/toast';
import type { Entry, Pack } from '@/lib/types';
import { readDrop } from '@/lib/uploads';
import { chooseFiles, download, extract, lastAction, newFile, newFolder, removeEntries, renameEntry, restoreEntries, sendFiles, setPolicy, transfer, undo } from './actions';
import { openHistory, openImage, openSftp, pickFolder } from './dialogs';
import { EntryIcon, isArchive, isEditable, isImage } from './icons';

const openEditor = async (pack: Pack, path: string) => (await import('./Editor')).openEditor(pack, path);
const STATUS = { added: 'Nouveau', modified: 'Modifié', removed: 'Supprimé' } as const;
type Sort = 'name' | 'size' | 'date';
const MOVE = 'application/x-launch-files';

/** Presse-papiers de fichiers : survit au changement de dossier */
let clipboard: { pack: string; paths: string[]; cut: boolean } | null = null;

export function FilesSection({ pack }: { pack: Pack }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const folder = params.get('dossier') ?? '';
  const target = params.get('montrer');
  const write = pack.access.write;
  const listing = useListing(pack.id, folder);
  const [filter, setFilter] = useState('');
  const [asked, setAsked] = useState('');
  const [sort, setSort] = useState<{ by: Sort; down: boolean }>({ by: 'name', down: false });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [dropping, setDropping] = useState<string | null>(null);
  const [, redraw] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => { setSelected(new Set()); setCursor(null); setAnchor(null); setFilter(''); setAsked(''); }, [folder]);
  useEffect(() => { const timer = setTimeout(() => setAsked(filter.trim()), 180); return () => clearTimeout(timer); }, [filter]);
  const results = useQuery({
    queryKey: ['files', pack.id, 'search', folder, asked], enabled: asked.length > 0,
    queryFn: () => get<{ entries: Entry[]; more: boolean }>(`/api/packs/${pack.id}/files/search?${new URLSearchParams({ q: asked, path: folder })}`)
  });
  const searching = filter.trim().length > 0;
  const shown = searching ? results.data?.entries : listing.data?.entries;
  const entries = useMemo(() => {
    const direction = sort.down ? -1 : 1;
    return [...shown ?? []].sort((a, b) => Number(b.isDir) - Number(a.isDir) || direction * (
      sort.by === 'size' ? a.size - b.size : sort.by === 'date' ? (a.modifiedAt ?? '').localeCompare(b.modifiedAt ?? '') : 0) || (sort.by === 'name' ? direction : 1) * a.name.localeCompare(b.name, 'fr', { numeric: true, sensitivity: 'base' }));
  }, [shown, sort]);
  const removed = searching ? [] : listing.data?.removed ?? [];
  const chosen = entries.filter(entry => selected.has(entry.path));

  // Un fichier supprimé ailleurs ne reste pas choisi
  useEffect(() => {
    if (!shown) return;
    const known = new Set(shown.map(entry => entry.path));
    setSelected(value => [...value].every(path => known.has(path)) ? value : new Set([...value].filter(path => known.has(path))));
  }, [shown]);
  // Arrivée depuis la recherche : le fichier est montré et choisi
  useEffect(() => {
    if (!target || !listing.data?.entries.some(entry => entry.path === target)) return;
    setSelected(new Set([target]));
    focus(target);
    navigate(packUrl(pack.slug, 'fichiers', folder), { replace: true });
  }, [target, listing.data]);

  const rowOf = (path: string) => list.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"]`);
  const focus = (path: string) => { setCursor(path); setAnchor(path); requestAnimationFrame(() => { const row = rowOf(path); row?.focus({ preventScroll: true }); row?.scrollIntoView({ block: 'nearest' }); }); };
  const go = useCallback((path: string) => navigate(packUrl(pack.slug, 'fichiers', path)), [navigate, pack.slug]);
  const run = (action: () => unknown) => void Promise.resolve().then(action).catch(failed);

  const open = (entry: Entry) => {
    if (entry.isDir) return go(entry.path);
    if (isImage(entry.name)) return void openImage(pack, entry);
    if (isEditable(entry)) return run(() => openEditor(pack, entry.path));
    toast(`« ${entry.name} » ne s’ouvre pas ici.`, { action: { label: 'Télécharger', run: () => download(pack, [entry]) } });
  };
  const range = (from: string, to: string) => {
    const [a, b] = [entries.findIndex(entry => entry.path === from), entries.findIndex(entry => entry.path === to)].sort((x, y) => x - y);
    return a < 0 ? [to] : entries.slice(a, b + 1).map(entry => entry.path);
  };
  const toggle = (path: string) => { setSelected(value => { const next = new Set(value); if (!next.delete(path)) next.add(path); return next; }); setCursor(path); setAnchor(path); };
  const click = (event: MouseEvent, entry: Entry) => {
    if (event.shiftKey && anchor) { event.preventDefault(); setSelected(new Set(range(anchor, entry.path))); setCursor(entry.path); }
    else if (event.metaKey || event.ctrlKey) toggle(entry.path);
    else open(entry);
  };
  const put = (paths: string[], cut: boolean) => { clipboard = { pack: pack.id, paths, cut }; redraw(value => value + 1); toast(`${plural(paths.length, 'élément')} ${cut ? 'à déplacer' : 'à copier'}. Ouvre un dossier et colle.`); };
  const canPaste = write && clipboard?.pack === pack.id;
  const paste = (to = folder) => run(async () => {
    if (!canPaste || !clipboard) return;
    await transfer(pack, clipboard.paths, to, !clipboard.cut);
    if (clipboard.cut) clipboard = null;
    redraw(value => value + 1);
  });
  const send = (copy: boolean, paths: string[]) => run(async () => { const place = await pickFolder(pack, paths, copy); if (place) await transfer(pack, paths, place.to, copy); });
  const undoLast = () => run(async () => { const batch = lastAction(pack); if (batch) await undo(pack, batch); else toast('Rien à annuler. Regarde l’historique.'); });

  // ---------------------------------------------------------------- menus

  const createItems = (to = folder): MenuEntry[] => write ? [
    { label: 'Envoyer des fichiers…', icon: <FileUp size={15} />, onClick: () => chooseFiles(pack, to) },
    { label: 'Envoyer un dossier…', icon: <FolderUp size={15} />, onClick: () => chooseFiles(pack, to, true) },
    'sep',
    { label: 'Nouveau dossier…', icon: <FolderPlus size={15} />, onClick: () => newFolder(pack, to) },
    { label: 'Nouveau fichier…', icon: <FilePlus2 size={15} />, onClick: async () => { const path = await newFile(pack, to); if (path && isEditable({ name: baseName(path), size: 0 })) await openEditor(pack, path); } }
  ] : [];
  const pageItems = (): MenuEntry[] => [
    ...createItems(), canPaste && { label: 'Coller', icon: <ClipboardPaste size={15} />, hint: keys('⌘V'), onClick: () => paste() }, 'sep',
    { label: folder ? 'Télécharger ce dossier' : 'Télécharger tout le pack', icon: <Download size={15} />, onClick: () => download(pack, folder ? [{ path: folder, isDir: true }] : []) },
    { label: 'Historique', icon: <History size={15} />, onClick: () => openHistory(pack) },
    { label: 'Accès SFTP', icon: <Server size={15} />, onClick: () => openSftp(pack) }
  ];
  const menuFor = (items: Entry[]): MenuEntry[] => {
    const one = items.length === 1 ? items[0] : null;
    const paths = items.map(entry => entry.path);
    const files = items.filter(entry => !entry.isDir);
    const optional = files.length === items.length && files.every(entry => entry.optional === files[0].optional) ? files[0].optional ?? 'no' : null;
    const kept = items.every(entry => entry.protected);
    const changed = items.filter(entry => entry.status);
    return [
      one && { label: 'Ouvrir', icon: one.isDir ? <FolderOpen size={15} /> : <EntryIcon entry={one} size={15} />, hint: 'Entrée', onClick: () => open(one) },
      searching && one && { label: 'Voir dans son dossier', icon: <FolderOpen size={15} />, onClick: () => navigate(`${packUrl(pack.slug)}?${new URLSearchParams({ dossier: parentOf(one.path), montrer: one.path })}`) },
      { label: one ? 'Télécharger' : 'Télécharger en ZIP', icon: <Download size={15} />, onClick: () => download(pack, items) },
      write && one && !one.isDir && isArchive(one.name) && { label: 'Décompresser ici…', icon: <FileArchive size={15} />, onClick: () => extract(pack, one) },
      one && { label: 'Copier le chemin', icon: <Copy size={15} />, onClick: () => copyText(one.path) },
      ...(write ? [
        'sep',
        one && { label: 'Renommer…', icon: <Pencil size={15} />, hint: 'F2', onClick: () => renameEntry(pack, one) },
        { label: 'Copier', icon: <Copy size={15} />, hint: keys('⌘C'), onClick: () => put(paths, false) },
        { label: 'Couper', icon: <Scissors size={15} />, hint: keys('⌘X'), onClick: () => put(paths, true) },
        one?.isDir && canPaste && { label: 'Coller dedans', icon: <ClipboardPaste size={15} />, onClick: () => paste(one.path) },
        { label: 'Déplacer vers…', icon: <FolderInput size={15} />, onClick: () => send(false, paths) },
        { label: 'Copier vers…', icon: <FolderInput size={15} />, onClick: () => send(true, paths) },
        'sep',
        files.length === items.length && {
          label: 'Pour les joueurs', icon: <ToggleLeft size={15} />, items: [
            { label: 'Obligatoire', checked: optional === 'no', onClick: () => setPolicy(pack, paths, { optional: 'no' }) },
            { label: 'Facultatif, coché au départ', checked: optional === 'on', onClick: () => setPolicy(pack, paths, { optional: 'on' }) },
            { label: 'Facultatif, décoché au départ', checked: optional === 'off', onClick: () => setPolicy(pack, paths, { optional: 'off' }) }
          ]
        },
        { label: 'Garder la copie du joueur', icon: <Lock size={15} />, checked: kept, onClick: () => setPolicy(pack, paths, { protected: !kept }) },
        pack.active && changed.length > 0 && { label: 'Reprendre la version en ligne', icon: <RotateCcw size={15} />, onClick: () => restoreEntries(pack, changed.map(entry => entry.path)) },
        'sep',
        { label: 'Supprimer', icon: <Trash2 size={15} />, danger: true, hint: 'Suppr', onClick: () => removeEntries(pack, paths) }
      ] as MenuEntry[] : [])
    ];
  };
  const scope = (entry: Entry) => selected.has(entry.path) && chosen.length > 1 ? chosen : [entry];

  // ---------------------------------------------------------------- clavier

  const acting = chosen.length ? chosen : entries.filter(entry => entry.path === cursor);
  const onKey = (event: globalThis.KeyboardEvent) => {
    if (event.defaultPrevented || isTyping(event.target) || document.querySelector('[role=dialog], [role=menu]')) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    const paths = acting.map(entry => entry.path);
    const done = (action: () => void) => { event.preventDefault(); action(); };
    if (mod && !event.shiftKey && !event.altKey) {
      if (key === 'a') done(() => setSelected(new Set(entries.map(entry => entry.path))));
      else if (key === 'v' && canPaste) done(() => paste());
      else if (key === 'z' && write) done(undoLast);
      // Du texte choisi à la souris se copie comme partout ailleurs
      else if ((key === 'c' || key === 'x') && write && paths.length && !getSelection()?.toString()) done(() => put(paths, key === 'x'));
      return;
    }
    if (mod || event.altKey) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') done(() => {
      const at = entries.findIndex(entry => entry.path === cursor);
      const next = entries[at < 0 ? 0 : Math.min(entries.length - 1, Math.max(0, at + (event.key === 'ArrowDown' ? 1 : -1)))];
      if (!next) return;
      const from = anchor ?? next.path;
      focus(next.path);
      if (event.shiftKey) { setSelected(new Set(range(from, next.path))); setAnchor(from); }
    });
    else if (event.key === 'Enter' && cursor && (document.activeElement as HTMLElement | null)?.dataset.path === cursor) done(() => { const entry = entries.find(item => item.path === cursor); if (entry) open(entry); });
    else if (event.key === ' ' && cursor && (document.activeElement as HTMLElement | null)?.dataset.path === cursor) done(() => toggle(cursor));
    else if (event.key === 'Escape' && (selected.size || searching)) done(() => { if (selected.size) setSelected(new Set()); else setFilter(''); });
    else if (event.key === 'F2' && write && acting.length === 1) done(() => void renameEntry(pack, acting[0]));
    else if (event.key === 'Delete' && write && paths.length) done(() => run(() => removeEntries(pack, paths)));
    else if (event.key === 'Backspace') { if (paths.length && chosen.length && write && navigator.platform.startsWith('Mac')) done(() => run(() => removeEntries(pack, paths))); else if (folder) done(() => go(parentOf(folder))); }
  };
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => { const listen = (event: globalThis.KeyboardEvent) => latest.current(event); addEventListener('keydown', listen); return () => removeEventListener('keydown', listen); }, []);

  // ---------------------------------------------------------------- glisser-déposer

  const drag = (event: DragEvent, entry: Entry) => {
    const paths = scope(entry).map(item => item.path);
    event.dataTransfer.setData(MOVE, JSON.stringify(paths));
    event.dataTransfer.effectAllowed = 'copyMove';
  };
  const zone = (to: string) => !write ? {} : {
    onDragOver: (event: DragEvent) => {
      const own = event.dataTransfer.types.includes(MOVE);
      if (!own && !event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.stopPropagation();
      event.dataTransfer.dropEffect = own && !event.altKey ? 'move' : 'copy';
      if (dropping !== to) setDropping(to);
    },
    onDragLeave: (event: DragEvent) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(null); },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      event.stopPropagation();
      setDropping(null);
      const own = event.dataTransfer.getData(MOVE);
      const copy = event.altKey;
      if (own) { run(() => transfer(pack, JSON.parse(own) as string[], to, copy)); return; }
      const picked = readDrop(event.dataTransfer);
      run(async () => sendFiles(pack, to, await picked));
    }
  };
  // Un fichier lâché à côté ne doit pas remplacer la page
  useEffect(() => {
    const stop = (event: globalThis.DragEvent) => { if (event.dataTransfer?.types.includes('Files')) event.preventDefault(); };
    addEventListener('dragover', stop); addEventListener('drop', stop);
    return () => { removeEventListener('dragover', stop); removeEventListener('drop', stop); };
  }, []);

  const crumbs = folder ? folder.split('/').map((name, index, all) => ({ name, path: all.slice(0, index + 1).join('/') })) : [];
  const allChosen = entries.length > 0 && chosen.length === entries.length;
  const heading = (by: Sort, label: string, className: string) => (
    <button type="button" onClick={() => setSort(value => ({ by, down: value.by === by ? !value.down : by !== 'name' }))} className={cx('mono-label inline-flex items-center gap-1.5 text-[10px] text-faint hover:text-text', className)}>
      {label}{sort.by === by && (sort.down ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
    </button>
  );

  return (
    <section aria-label="Fichiers" onContextMenu={event => contextMenu(event, pageItems)} {...zone(folder)}
      className={cx('glass rounded-[10px]', dropping === folder && 'outline-2 outline-accent')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-2 pr-2 pl-4">
        <nav aria-label="Dossier" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1 text-[14px]">
          {[{ name: 'Racine', path: '' }, ...crumbs].map((crumb, index, all) => (
            <span key={crumb.path} className="inline-flex min-w-0 items-center gap-1">
              {index > 0 && <span aria-hidden className="text-faint">/</span>}
              <Link to={packUrl(pack.slug, 'fichiers', crumb.path)} {...(index < all.length - 1 ? zone(crumb.path) : {})} aria-current={index === all.length - 1 ? 'page' : undefined}
                className={cx('truncate rounded-[6px] px-1.5 py-1.5 hover:bg-glass', index === all.length - 1 ? 'font-bold' : 'text-muted', dropping === crumb.path && crumb.path !== folder && 'bg-accent text-accent-ink')}>{crumb.name}</Link>
            </span>
          ))}
        </nav>
        <div className="flex items-center gap-1 max-md:w-full">
          <label className="relative mr-1 max-md:flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
            <input ref={field} className="field h-10! pl-9! md:w-[210px]!" placeholder={folder ? 'Chercher ici' : 'Chercher un fichier'} aria-label="Chercher un fichier" value={filter} onChange={event => setFilter(event.target.value)}
              onKeyDown={event => { if (event.key === 'Escape' && filter) { event.stopPropagation(); setFilter(''); } if (event.key === 'ArrowDown' && entries[0]) { event.preventDefault(); focus(entries[0].path); } }} />
          </label>
          {write && <IconButton label="Envoyer des fichiers" size={40} onClick={() => run(() => chooseFiles(pack, folder))}><Upload size={18} strokeWidth={1.8} /></IconButton>}
          {write && <IconButton label="Ajouter" size={40} onClick={event => buttonMenu(event.currentTarget, createItems())}><Plus size={19} strokeWidth={1.8} /></IconButton>}
          <IconButton label="Accès SFTP" size={40} onClick={() => void openSftp(pack)}><Server size={18} strokeWidth={1.8} /></IconButton>
          <IconButton label="Historique" size={40} onClick={() => void openHistory(pack)}><History size={18} strokeWidth={1.8} /></IconButton>
        </div>
      </div>

      {!searching && listing.error ? (
        <div className="p-6">{folder ? <EmptyState text={listing.error.message} action={<Link to={packUrl(pack.slug)} className="font-bold underline underline-offset-4">Retour à la racine</Link>} /> : <LoadFailed text={listing.error.message} retry={() => void listing.refetch()} />}</div>
      ) : !shown ? <div className="grid gap-2 p-4">{[1, 2, 3, 4, 5].map(item => <Skeleton key={item} className="h-10 rounded-[8px]" />)}</div>
        : !entries.length && !removed.length ? (
          searching ? <p className="p-8 text-center text-muted">Aucun fichier ne correspond.</p> : (
            <div className="flex min-h-[320px] flex-col items-center justify-center gap-5 px-6 py-12 text-center">
              <Upload size={34} strokeWidth={1.4} className="text-faint" />
              <p className="max-w-[46ch] text-muted">{write ? folder ? 'Ce dossier est vide. Dépose des fichiers ici.' : 'Dépose ici tes mods, tes configurations ou une archive ZIP. Les dossiers fonctionnent aussi.' : 'Ce dossier est vide.'}</p>
              {write && <div className="flex flex-wrap justify-center gap-2">
                <PillButton className="h-11 px-5 text-[14px]" onClick={() => run(() => chooseFiles(pack, folder))}>Choisir des fichiers</PillButton>
                <PillButton className="h-11 px-5 text-[14px]" onClick={() => void openSftp(pack)}>Utiliser le SFTP</PillButton>
              </div>}
            </div>
          )
        ) : (
          <div ref={list} role="grid" aria-label="Contenu du dossier" aria-multiselectable="true" className="pb-1">
            <div role="row" className="flex h-10 items-center gap-3 border-b border-line pr-2 pl-4">
              <Tick on={allChosen} some={chosen.length > 0} label={allChosen ? 'Ne rien choisir' : 'Tout choisir'} onClick={() => setSelected(allChosen ? new Set() : new Set(entries.map(entry => entry.path)))} />
              {heading('name', 'Nom', 'flex-1')}
              {heading('size', 'Taille', 'w-[84px] justify-end max-md:hidden')}
              {heading('date', 'Modifié', 'w-[130px] justify-end max-lg:hidden')}
              <span className="w-9" />
            </div>
            {entries.map((entry, index) => (
              <Row key={entry.path} entry={entry} on={selected.has(entry.path)} focusable={cursor ? cursor === entry.path : index === 0} faded={clipboard?.cut === true && clipboard.pack === pack.id && clipboard.paths.includes(entry.path)}
                where={searching ? parentOf(entry.path) || 'Racine' : undefined} target={entry.isDir && dropping === entry.path} zone={entry.isDir ? zone(entry.path) : {}}
                onClick={event => click(event, entry)} onTick={event => { if (event.shiftKey && anchor) setSelected(new Set([...selected, ...range(anchor, entry.path)])); else toggle(entry.path); }}
                onFocus={() => setCursor(entry.path)} onDragStart={write ? event => drag(event, entry) : undefined} menu={() => menuFor(scope(entry))} />
            ))}
            {removed.map(entry => (
              <div key={`-${entry.path}`} role="row" className="flex h-12 items-center gap-3 pr-2 pl-4 text-faint">
                <span className="w-5" /><EntryIcon entry={entry} />
                <span className="min-w-0 flex-1 truncate line-through">{entry.name}</span>
                <Badge>Supprimé</Badge>
                {write && <IconButton label={`Remettre ${entry.name}`} size={36} onClick={() => run(() => restoreEntries(pack, [entry.path]))}><RotateCcw size={16} /></IconButton>}
              </div>
            ))}
            {searching && results.data?.more && <p className="px-4 py-3 text-[13px] text-muted">Les 300 premiers résultats. Précise ta recherche.</p>}
          </div>
        )}
      {!searching && listing.data && entries.length > 0 && (
        <p className="border-t border-line px-4 py-3 text-[12px] text-faint">{plural(entries.length, 'élément')} · {bytes(entries.reduce((sum, entry) => sum + entry.size, 0))}{write && ' · Dépose des fichiers n’importe où dans cette liste'}</p>
      )}

      {chosen.length > 0 && (
        <div role="toolbar" aria-label="Actions sur la sélection" className="bottom-bar fixed bottom-5 left-1/2 z-[50] flex -translate-x-1/2 items-center gap-1 rounded-[10px] border border-line-strong bg-floating py-1.5 pr-1.5 pl-4 max-md:bottom-3">
          <span className="mr-2 text-[14px] font-semibold whitespace-nowrap">{chosen.length} <span className="max-md:hidden">{chosen.length > 1 ? 'choisis' : 'choisi'} · {bytes(chosen.reduce((sum, entry) => sum + entry.size, 0))}</span></span>
          <IconButton label="Télécharger" size={40} onClick={() => run(() => download(pack, chosen))}><Download size={17} /></IconButton>
          {write && <>
            <IconButton label="Copier" size={40} onClick={() => put(chosen.map(entry => entry.path), false)}><Copy size={17} /></IconButton>
            <IconButton label="Déplacer vers" size={40} onClick={() => send(false, chosen.map(entry => entry.path))}><FolderInput size={17} /></IconButton>
            <IconButton label="Supprimer" size={40} onClick={() => run(() => removeEntries(pack, chosen.map(entry => entry.path)))}><Trash2 size={17} /></IconButton>
            <IconButton label="Plus d’actions" size={40} onClick={event => buttonMenu(event.currentTarget, menuFor(chosen))}><MoreHorizontal size={18} /></IconButton>
          </>}
          <IconButton label="Ne rien choisir" size={40} onClick={() => setSelected(new Set())}><X size={17} /></IconButton>
        </div>
      )}
    </section>
  );
}

function Tick({ on, some, label, onClick }: { on: boolean; some?: boolean; label: string; onClick: (event: MouseEvent) => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={on ? true : some ? 'mixed' : false} aria-label={label} tabIndex={-1} onClick={event => { event.stopPropagation(); onClick(event); }}
      className="-m-2 grid size-9 shrink-0 place-items-center">
      <span className={cx('grid size-5 place-items-center rounded-[6px] border', on ? 'border-text bg-text text-bg' : 'border-line-strong')}>{on ? <Check size={13} strokeWidth={3} /> : some && <span className="h-0.5 w-2.5 bg-text" />}</span>
    </button>
  );
}

function Row({ entry, on, focusable, faded, where, target, zone, onClick, onTick, onFocus, onDragStart, menu }: {
  entry: Entry; on: boolean; focusable: boolean; faded: boolean; where?: string; target: boolean; zone: object; onClick: (event: MouseEvent) => void; onTick: (event: MouseEvent) => void; onFocus: () => void;
  onDragStart?: (event: DragEvent) => void; menu: () => MenuEntry[];
}) {
  return (
    <div role="row" data-path={entry.path} aria-selected={on} tabIndex={focusable ? 0 : -1} draggable={Boolean(onDragStart)} onDragStart={onDragStart} onClick={onClick} onFocus={onFocus}
      onKeyDown={(event: KeyboardEvent) => { if (event.key === 'ContextMenu') { event.preventDefault(); buttonMenu(event.currentTarget as HTMLElement, menu()); } }}
      onContextMenu={event => contextMenu(event, menu)} {...zone}
      className={cx('file-row flex h-12 cursor-pointer items-center gap-3 pr-2 pl-4 text-[14px] select-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-text', on ? 'bg-glass-strong' : 'hover:bg-glass', target && 'bg-accent-soft outline-2 -outline-offset-2 outline-accent', faded && 'opacity-45')}>
      <Tick on={on} label={`Choisir ${entry.name}`} onClick={onTick} />
      <EntryIcon entry={entry} />
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="min-w-0"><span className={cx('block truncate', entry.isDir && 'font-semibold')} title={entry.name}>{entry.name}</span>{where !== undefined && <span className="block truncate text-[12px] text-faint">{where}</span>}</span>
        {entry.protected && <Lock size={13} className="shrink-0 text-faint" aria-label="Copie du joueur gardée" />}
        {entry.optional && <Badge className="max-md:hidden">Facultatif</Badge>}
        {entry.hidden && <span title="Ce fichier reste ici : les joueurs ne le reçoivent jamais"><Badge>Privé</Badge></span>}
        {entry.status && <Badge accent={entry.status === 'added'}>{entry.isDir ? plural(entry.changes, 'changement') : STATUS[entry.status]}</Badge>}
      </span>
      <span className="w-[84px] shrink-0 text-right text-[13px] text-muted tabular-nums max-md:hidden" title={entry.isDir ? plural(entry.files, 'fichier') : undefined}>{entry.isDir && where !== undefined ? '' : bytes(entry.size)}</span>
      <span className="w-[130px] shrink-0 truncate text-right text-[13px] text-muted max-lg:hidden" title={fullDate(entry.modifiedAt)}>{entry.modifiedAt ? ago(entry.modifiedAt) : ''}</span>
      <IconButton label={`Actions pour ${entry.name}`} size={36} tabIndex={-1} onClick={event => { event.stopPropagation(); buttonMenu(event.currentTarget, menu()); }}><MoreHorizontal size={17} /></IconButton>
    </div>
  );
}
