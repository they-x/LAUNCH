import { useEffect, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { File, Folder, HardDrive, KeyRound, Users } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { cx, SearchFrame } from '@/socle';
import { get } from '@/lib/api';
import { useMe, usePacks } from '@/lib/data';
import { gameOf, packUrl, parentOf } from '@/lib/format';
import type { Entry } from '@/lib/types';
import { PackIcon } from '@/components/PackIcon';
import { Spinner, type Icon } from '@/components/ui';
import { SECTIONS } from '@/features/pack/menu';

interface Hit { key: string; group: string; title: string; detail: string; to: string; icon: React.ReactNode }
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function SearchOverlay({ initial, onClose }: { initial: string; onClose: () => void }) {
  const [text, setText] = useState(initial);
  const [asked, setAsked] = useState(initial.trim());
  const [cursor, setCursor] = useState(0);
  const { data: packs = [] } = usePacks();
  const { data: me } = useMe();
  const navigate = useNavigate();
  const here = useLocation().pathname.split('/')[2];
  useEffect(() => { const timer = setTimeout(() => setAsked(text.trim()), 200); return () => clearTimeout(timer); }, [text]);
  useEffect(() => setCursor(0), [text]);
  // Le pack ouvert d'abord
  const order = [...packs].sort((a, b) => Number(b.slug === here) - Number(a.slug === here));
  const files = useQueries({
    queries: order.map(pack => ({
      queryKey: ['search', pack.id, asked], enabled: asked.length > 1, staleTime: 30_000,
      queryFn: () => get<{ entries: Entry[] }>(`/api/packs/${pack.id}/files/search?q=${encodeURIComponent(asked)}`)
    }))
  });
  const words = plain(text).split(/\s+/).filter(Boolean);
  const match = (value: string) => words.every(word => plain(value).includes(word));
  const page = (title: string, detail: string, to: string, Glyph: Icon): Hit => ({ key: to, group: 'Pages', title, detail, to, icon: <Glyph size={18} strokeWidth={1.8} /> });
  const hits: Hit[] = [
    ...packs.filter(pack => match(`${pack.name} ${pack.slug}`)).map(pack => ({ key: pack.id, group: 'Packs', title: pack.name, detail: gameOf(pack.game), to: packUrl(pack.slug), icon: <PackIcon pack={pack} size={28} /> })),
    ...(words.length ? packs.flatMap(pack => SECTIONS.filter(item => match(`${pack.name} ${item.label}`) && !match(pack.name)).map(item => page(item.label, pack.name, packUrl(pack.slug, item.id), item.icon))) : []),
    ...[page('Mon compte et SFTP', 'Accès, mot de passe, appareils', '/compte', KeyRound), ...(me?.role === 'admin' ? [page('Équipe', 'Comptes et droits', '/equipe', Users), page('Système', 'Espace, tâches, adresses', '/systeme', HardDrive)] : [])].filter(item => match(`${item.title} ${item.detail}`)),
    ...(asked.length > 1 ? order.flatMap((pack, index) => (files[index].data?.entries ?? []).slice(0, pack.slug === here ? 20 : 6).map(entry => ({
      key: `${pack.id}/${entry.path}`, group: `Fichiers · ${pack.name}`, title: entry.name, detail: parentOf(entry.path) || 'Racine du pack',
      to: entry.isDir ? packUrl(pack.slug, 'fichiers', entry.path) : `${packUrl(pack.slug)}?${new URLSearchParams({ dossier: parentOf(entry.path), montrer: entry.path })}`,
      icon: entry.isDir ? <Folder size={18} strokeWidth={1.8} /> : <File size={18} strokeWidth={1.8} />
    }))) : [])
  ];
  const loading = text.trim().length > 1 && (asked !== text.trim() || files.some(item => item.isFetching && !item.data));
  const open = (hit?: Hit) => { if (hit) { onClose(); navigate(hit.to); } };
  return (
    <SearchFrame value={text} onChange={setText} onClose={onClose} placeholder="Un pack, un fichier, une page" actions={loading && <Spinner />}
      onKeyDown={event => {
        const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
        if (step) { event.preventDefault(); setCursor(value => (value + step + hits.length) % Math.max(1, hits.length)); }
        else if (event.key === 'Enter') { event.preventDefault(); open(hits[cursor]); }
      }}>
      <div className="p-2" role="listbox">
        {hits.map((hit, index) => (
          <div key={hit.key}>
            {hits[index - 1]?.group !== hit.group && <p className="mono-label truncate px-3 pt-3 pb-1.5 text-[10px] text-faint">{hit.group}</p>}
            <button type="button" role="option" aria-selected={index === cursor} ref={node => { if (index === cursor) node?.scrollIntoView({ block: 'nearest' }); }}
              onMouseMove={() => index !== cursor && setCursor(index)} onClick={() => open(hit)}
              className={cx('flex h-13 w-full items-center gap-3 rounded-[8px] px-3 text-left', index === cursor && 'bg-glass-strong')}>
              <span className="grid size-8 shrink-0 place-items-center text-muted">{hit.icon}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-semibold">{hit.title}</span><span className="block truncate text-[12px] text-muted">{hit.detail}</span></span>
            </button>
          </div>
        ))}
        {!hits.length && !loading && <p className="px-3 py-6 text-center text-[14px] text-muted">Rien ne correspond à « {text} ».</p>}
      </div>
    </SearchFrame>
  );
}
