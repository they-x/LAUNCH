import { useCallback, useEffect, useState } from 'react';
import { HardDrive, KeyRound, Keyboard, LayoutGrid, Library, Plus, Settings, Users, ArrowUpRight } from 'lucide-react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import {
  AccountSheet, Avatar, ContextMenuHost, contextMenu, generalMenu, IconButton, keys, NavGroup, NavItem, noteLocation, PageTitle, SheetActions, SheetIdentity,
  SheetShortcut, SheetShortcuts, SuiteNav, useSuiteKeys, LoadFailed, type SheetTab
} from '@/socle';
import { client, signOut, useLiveUpdates, useMe, usePacks, useSuite } from '@/lib/data';
import { packUrl } from '@/lib/format';
import { failed, toast } from '@/lib/toast';
import type { Pack } from '@/lib/types';
import { type Icon, Dialog, DialogHost, Logo, openDialog, Page, Spinner, Toasts, Wordmark } from '@/components/ui';
import { PackIcon } from '@/components/PackIcon';
import { UploadPanel } from '@/features/pack/files/UploadPanel';
import { newPack } from '@/features/home/NewPack';
import { packMenu, SECTIONS } from '@/features/pack/menu';
import { SearchOverlay } from './SearchOverlay';

const ROLES = { admin: 'Administration', operator: 'Édition', viewer: 'Lecture' };

const MENU_PACKS = 8;

/** Un composant stable par image : sinon chaque rendu du menu la recharge */
const icons = new Map<string, Icon>();
function iconOf(pack: Pack): Icon {
  const key = pack.icon ?? '';
  let icon = icons.get(key);
  if (!icon) icons.set(key, icon = ({ size = 20 }) => <PackIcon pack={{ icon: pack.icon }} size={size + 4} className="rounded-[6px]! border-current/30! bg-transparent!" />);
  return icon;
}

export function Shell() {
  const { data: me, error, refetch } = useMe();
  if (!me) return (
    <div className="grid min-h-dvh place-items-center px-6">
      {error ? <LoadFailed text={error.message} retry={() => void refetch()} /> : <Spinner size={22} />}
    </div>
  );
  return <Inside />;
}

function Inside() {
  const { data: me } = useMe();
  const { data: packs } = usePacks();
  const { data: apps } = useSuite(Boolean(me?.connect));
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [expanded, setExpanded] = useState(() => localStorage.getItem('launch.menu') !== '0');
  const [drawer, setDrawer] = useState(false);
  const [sheet, setSheet] = useState<SheetTab | null>(null);
  const [search, setSearch] = useState<string | null>(null);
  useLiveUpdates();
  useEffect(() => { noteLocation(); setDrawer(false); setSheet(null); setSearch(null); }, [pathname]);
  const fold = useCallback((open: boolean) => { localStorage.setItem('launch.menu', open ? '1' : '0'); setExpanded(open); }, []);
  useSuiteKeys({
    search: () => setSearch(value => value === null ? '' : null),
    menu: () => matchMedia('(min-width: 768px)').matches ? fold(!expanded) : setDrawer(open => !open)
  });
  if (!me) return null;
  const mayCreate = me.role !== 'viewer';
  const create = () => void newPack(navigate);
  const connect = apps?.find(app => app.id === 'connect')?.uri;
  const [, area, slug, section = 'fichiers'] = pathname.split('/');
  const mine = packs?.filter(pack => pack.mine) ?? [];
  const opened = area === 'packs' ? packs?.find(pack => pack.slug === slug) : undefined;
  // Le menu reste court : les packs récents, plus celui qui est ouvert
  const shown = mine.filter((pack, index) => index < MENU_PACKS || pack === opened);
  const packItem = (pack: Pack) => {
    const active = pack === opened;
    return <NavItem key={pack.id} to={packUrl(pack.slug)} label={pack.name} active={active} icon={iconOf(pack)}
      onContextMenu={event => contextMenu(event, () => packMenu(pack, me, navigate))}
      tabs={SECTIONS.map(item => ({ to: packUrl(pack.slug, item.id), label: item.label, active: active && section === item.id }))} />;
  };

  return (
    <div onContextMenu={event => generalMenu(event, {
      navigate, back: delta => navigate(delta), search: (text = '') => setSearch(text), refresh: () => void client.invalidateQueries(), settings: '/compte', toast,
      items: () => [mayCreate && { label: 'Nouveau pack…', icon: <Plus size={15} />, onClick: create }]
    })}>
      <SuiteNav here="launch" apps={apps} name="LAUNCH" symbol={size => <Logo size={size} />} wordmark={height => <Wordmark height={height} />} Link={Link}
        expanded={expanded} onExpanded={fold} drawer={drawer} onDrawer={setDrawer} onSearch={() => setSearch('')}
        action={mayCreate && <IconButton label="Nouveau pack" onClick={create} className="rounded-[8px]! border border-line hover:border-line-strong"><Plus size={18} strokeWidth={1.8} /></IconButton>}
        person={{
          name: me.name, avatar: size => <Avatar name={me.name} src={me.avatar ?? undefined} size={size} />, line: ROLES[me.role], badge: 0, open: Boolean(sheet),
          onOpen: () => { setDrawer(false); setSheet(sheet ? null : 'me'); },
          onContextMenu: event => contextMenu(event, [
            { label: 'Mon compte', icon: <Settings size={15} />, onClick: () => navigate('/compte') },
            'sep', { label: 'Se déconnecter', danger: true, onClick: signOut }
          ])
        }}>
        <NavGroup label="Mes packs">
          <NavItem to="/" label="Vue d’ensemble" icon={LayoutGrid} active={pathname === '/'} />
          {shown.map(packItem)}
        </NavGroup>
        <NavGroup label="Toute l’équipe">
          <NavItem to="/packs" label="Tous les packs" icon={Library} active={area === 'packs' && !slug} />
          {opened && !opened.mine && packItem(opened)}
        </NavGroup>
        {me.role === 'admin' && (
          <NavGroup label="Gestion">
            <NavItem to="/equipe" label="Équipe" icon={Users} active={area === 'equipe'} up />
            <NavItem to="/systeme" label="Système" icon={HardDrive} active={area === 'systeme'} up />
          </NavGroup>
        )}
      </SuiteNav>
      <AccountSheet tab={sheet} onTab={setSheet} social={false} me={<>
        <SheetIdentity avatar={<Avatar name={me.name} src={me.avatar ?? undefined} size={56} />} name={me.name} line={me.email ?? `Identifiant : ${me.username}`} />
        <div className="mt-5">
          <SheetShortcuts>
            <SheetShortcut Link={Link} to="/compte" icon={<KeyRound size={18} />} label="Accès SFTP" onClick={() => setSheet(null)} />
            <SheetShortcut Link={Link} to="/compte#securite" icon={<Settings size={18} />} label="Mon compte" onClick={() => setSheet(null)} />
            <SheetShortcut icon={<Keyboard size={18} />} label="Raccourcis" onClick={() => { setSheet(null); void openDialog(close => <Shortcuts onClose={() => close(null)} />); }} />
            {connect && <SheetShortcut href={connect} icon={<ArrowUpRight size={18} />} label="CONNECT." />}
          </SheetShortcuts>
        </div>
        <SheetActions onSignOut={() => void signOut().catch(failed)} />
      </>} />
      <main className="min-h-dvh pr-[var(--page-x)] pl-[calc(var(--nav-w)+var(--page-x))] transition-[padding-left] duration-300 ease-smooth max-md:pt-[60px]"><Outlet /></main>
      {search !== null && <SearchOverlay initial={search} onClose={() => setSearch(null)} />}
      <UploadPanel />
      <DialogHost />
      <ContextMenuHost onError={text => toast(text, { bad: true })} />
      <Toasts />
    </div>
  );
}

const SHORTCUTS = [
  ['⌘K', 'Rechercher'], ['M', 'Replier le menu'], ['↑ ↓', 'Se déplacer dans les fichiers'], ['Entrée', 'Ouvrir'], ['Espace', 'Choisir'], ['⌘A', 'Tout choisir'],
  ['⌘C', 'Copier'], ['⌘X', 'Couper'], ['⌘V', 'Coller'], ['⌘Z', 'Annuler la dernière action'], ['F2', 'Renommer'], ['Suppr', 'Supprimer'], ['Retour arrière', 'Dossier parent'], ['⌘S', 'Enregistrer le fichier ouvert']
];
const Shortcuts = ({ onClose }: { onClose: () => void }) => (
  <Dialog title="Raccourcis" onClose={onClose} width={460}>
    <dl className="grid gap-3">
      {SHORTCUTS.map(([key, label]) => <div key={key} className="flex items-center justify-between gap-4 text-[14px]"><dt>{label}</dt><dd><kbd className="rounded-[6px] border border-line px-2 py-0.5 font-mono text-[12px] text-muted">{keys(key)}</kbd></dd></div>)}
    </dl>
  </Dialog>
);

/** Page réservée : dit pourquoi au lieu d'un écran vide */
export const AdminOnly = ({ title }: { title: string }) => <Page><PageTitle title={title} /><p className="mt-6 text-muted">Cette page est réservée à l’administration.</p></Page>;
