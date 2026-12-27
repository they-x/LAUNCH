import { lazy, Suspense } from 'react';
import { CloudOff, MoreHorizontal, Rocket } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { Badge, buttonMenu, contextMenu, EmptyState, IconButton, LoadFailed, PageTitle, PillButton, Skeleton } from '@/socle';
import { useMe, usePacks } from '@/lib/data';
import { ago, fullDate, gameOf, pendingCount, plural } from '@/lib/format';
import type { Pack } from '@/lib/types';
import { Dot, Page } from '@/components/ui';
import { packMenu } from './menu';
import { publishDialog } from './PublishDialog';
import { Tasks } from './Tasks';

const FilesSection = lazy(() => import('./files/FilesSection').then(module => ({ default: module.FilesSection })));
const VersionsSection = lazy(() => import('./VersionsSection').then(module => ({ default: module.VersionsSection })));
const LauncherSection = lazy(() => import('./LauncherSection').then(module => ({ default: module.LauncherSection })));
const PlayersSection = lazy(() => import('./PlayersSection').then(module => ({ default: module.PlayersSection })));
const SettingsSection = lazy(() => import('./SettingsSection').then(module => ({ default: module.SettingsSection })));
const PAGES: Record<string, React.ComponentType<{ pack: Pack }>> = { fichiers: FilesSection, versions: VersionsSection, launcher: LauncherSection, joueurs: PlayersSection, reglages: SettingsSection };

export function PackPage() {
  const { slug, section = 'fichiers' } = useParams();
  const { data: packs, error, refetch } = usePacks();
  const pack = packs?.find(item => item.slug === slug);
  const Section = PAGES[section];
  if (error && !packs) return <Page><LoadFailed text={error.message} retry={() => void refetch()} /></Page>;
  if (!packs) return <Page><Skeleton className="h-[72px] rounded-[10px]" /><Skeleton className="mt-8 h-[420px] rounded-[10px]" /></Page>;
  if (!pack || !Section) return <Page><EmptyState text={pack ? 'Cette page n’existe pas.' : 'Ce pack n’existe pas, ou tu n’y as pas accès.'} action={<Link to="/" className="font-bold underline underline-offset-4">Voir les packs</Link>} /></Page>;
  return (
    <Page>
      <Header pack={pack} />
      <Tasks pack={pack} />
      <div className="mt-7"><Suspense fallback={<Skeleton className="h-[420px] rounded-[10px]" />}><Section key={pack.id} pack={pack} /></Suspense></div>
    </Page>
  );
}

function Header({ pack }: { pack: Pack }) {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const waiting = pendingCount(pack);
  const menu = () => packMenu(pack, me!, navigate);
  return (
    <div onContextMenu={event => contextMenu(event, menu)}>
      <PageTitle title={pack.name} actions={<>
        {pack.access.publish && (pack.pending.automatic && waiting
          ? <Badge>Mise en ligne automatique…</Badge>
          : <PillButton primary={waiting > 0 && pack.files > 0} disabled={!waiting || !pack.files} className="h-11 px-5 text-[14px]" onClick={() => void publishDialog(pack)}><Rocket size={16} />Publier</PillButton>)}
        <IconButton label="Actions du pack" onClick={event => buttonMenu(event.currentTarget, menu())}><MoreHorizontal size={19} /></IconButton>
      </>} />
      <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted">
        <span className="inline-flex items-center gap-2" title={fullDate(pack.active?.publishedAt)}>
          {pack.active ? <Dot className="bg-ok" /> : <CloudOff size={15} />}
          {pack.active ? <span><b className="text-text">Version {pack.active.version}</b> en ligne, {ago(pack.active.publishedAt)}</span> : 'Pas encore en ligne'}
        </span>
        {pack.active && (waiting
          ? <button type="button" className="font-semibold text-text underline underline-offset-4" onClick={() => void publishDialog(pack)}>{plural(waiting, 'changement')} à publier</button>
          : <span>Tout est publié</span>)}
        <span>{gameOf(pack.game)}</span>
      </p>
    </div>
  );
}
