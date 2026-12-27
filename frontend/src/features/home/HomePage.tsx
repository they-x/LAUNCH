import { MoreHorizontal, Plus } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import { Badge, buttonMenu, contextMenu, EmptyState, IconButton, LoadFailed, PageTitle, PillButton, Skeleton } from '@/socle';
import { useMe, usePacks } from '@/lib/data';
import { ago, bytes, fullDate, gameOf, packUrl, pendingCount, plural } from '@/lib/format';
import type { Pack } from '@/lib/types';
import { Dot, Page } from '@/components/ui';
import { PackIcon } from '@/components/PackIcon';
import { packMenu } from '@/features/pack/menu';
import { newPack } from './NewPack';

export function HomePage() {
  const { data: packs, error, refetch } = usePacks();
  const { data: me } = useMe();
  const navigate = useNavigate();
  const create = me && me.role !== 'viewer' && <PillButton primary={!packs?.length} className="h-11 px-5 text-[14px]" onClick={() => void newPack(navigate)}><Plus size={17} />Nouveau pack</PillButton>;
  return (
    <Page>
      <PageTitle title="Packs" actions={packs?.length ? create : undefined} />
      <div className="mt-8">
        {error && !packs ? <LoadFailed text={error.message} retry={() => void refetch()} />
          : !packs ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map(item => <Skeleton key={item} className="h-[178px] rounded-[10px]" />)}</div>
            : !packs.length ? <EmptyState text="Aucun pack pour l’instant. Crée le premier : un nom, une version de Minecraft, puis dépose tes mods." action={create} />
              : <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{packs.map(pack => <Card key={pack.id} pack={pack} />)}</ul>}
      </div>
    </Page>
  );
}

function Card({ pack }: { pack: Pack }) {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const waiting = pack.active ? pendingCount(pack) : 0;
  const menu = () => packMenu(pack, me!, navigate);
  return (
    <li className="glass relative rounded-[10px] transition-colors hover:border-line-strong" onContextMenu={event => contextMenu(event, menu)}>
      <Link to={packUrl(pack.slug)} className="flex h-full flex-col p-5">
        <span className="flex items-center gap-4 pr-9">
          <PackIcon pack={pack} size={52} />
          <span className="min-w-0">
            <span className="block truncate text-[17px] font-bold">{pack.name}</span>
            <span className="block truncate text-[13px] text-muted">{gameOf(pack.game)}</span>
          </span>
        </span>
        <span className="mt-5 flex flex-1 items-end justify-between gap-3 border-t border-line pt-4">
          <span className="min-w-0 text-[13px]">
            <span className="flex items-center gap-2 font-semibold" title={fullDate(pack.active?.publishedAt)}>
              <Dot className={pack.active ? 'bg-ok' : 'bg-track'} />
              {pack.active ? `Version ${pack.active.version} en ligne` : 'Pas encore en ligne'}
            </span>
            <span className="mt-0.5 block text-muted">{pack.active ? `${ago(pack.active.publishedAt)} · ` : ''}{plural(pack.files, 'fichier')} · {bytes(pack.bytes)}</span>
          </span>
          {waiting > 0 && <Badge accent>{plural(waiting, 'changement')}</Badge>}
        </span>
      </Link>
      <IconButton label={`Actions pour ${pack.name}`} size={36} className="absolute! top-4 right-3" onClick={event => buttonMenu(event.currentTarget, menu())}><MoreHorizontal size={18} /></IconButton>
    </li>
  );
}
