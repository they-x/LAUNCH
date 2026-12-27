import { useState } from 'react';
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

const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** « / » : mes packs. « /packs » : ceux de toute l’équipe, avec un filtre. */
export function HomePage({ all = false }: { all?: boolean }) {
  const [filter, setFilter] = useState('');
  const { data, error, refetch } = usePacks();
  const packs = all ? data : data?.filter(pack => pack.mine);
  const wanted = plain(filter.trim());
  const shown = packs?.filter(pack => plain(`${pack.name} ${pack.slug} ${pack.owner?.name ?? ''} ${gameOf(pack.game)}`).includes(wanted));
  const { data: me } = useMe();
  const navigate = useNavigate();
  const create = me && me.role !== 'viewer' && <PillButton primary={!packs?.length} className="h-11 px-5 text-[14px]" onClick={() => void newPack(navigate)}><Plus size={17} />Nouveau pack</PillButton>;
  return (
    <Page>
      <PageTitle title={all ? 'Tous les packs' : 'Mes packs'} actions={packs?.length ? create : undefined} />
      <div className="mt-8">
        {error && !packs ? <LoadFailed text={error.message} retry={() => void refetch()} />
          : !packs ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map(item => <Skeleton key={item} className="h-[178px] rounded-[10px]" />)}</div>
            : !packs.length && data?.length ? <EmptyState text="Aucun pack à toi pour l’instant. Ceux de l’équipe sont dans Tous les packs." action={<span className="flex flex-wrap justify-center gap-3">{create}<Link to="/packs" className="inline-flex h-11 items-center rounded-full border border-line px-5 text-[14px] font-semibold hover:border-line-strong">Tous les packs</Link></span>} />
            : !packs.length ? <EmptyState text="Aucun pack pour l’instant. Crée le premier : un nom, une version de Minecraft, puis dépose tes mods." action={create} />
              : <>
                {packs.length > 6 && <input type="search" className="field mb-5 md:max-w-[360px]" aria-label="Filtrer les packs" placeholder={all ? 'Filtrer par nom, personne ou version' : 'Filtrer par nom ou version'} value={filter} onChange={event => setFilter(event.target.value)} />}
                {shown!.length ? <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{shown!.map(pack => <Card key={pack.id} pack={pack} owner={all} />)}</ul> : <p className="text-muted">Aucun pack ne correspond.</p>}
              </>}
      </div>
    </Page>
  );
}

function Card({ pack, owner }: { pack: Pack; owner: boolean }) {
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
            <span className="block truncate text-[13px] text-muted">{owner && pack.owner && <><b className="font-semibold text-text">{pack.owner.name}</b> · </>}{gameOf(pack.game)}</span>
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
