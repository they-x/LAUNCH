// Contenu d'une app dans une conversation : ouvre sa page (dans l'app qui le possède) ; un titre se lance sur place
import { BookOpen, Clapperboard, Database, Disc3, ExternalLink, FileText, Gamepad2, ListMusic, ListVideo, Mic2, Music, Play, Tv, Users } from 'lucide-react'
import { useState, type MouseEvent } from 'react'
import { suiteApp } from '../apps'
import { cx } from '../cx'
import type { SharedMedia } from '../types'
import { useChatHost } from './host'
import { KIND_LABEL, mediaImage, mediaLink } from './media'

const ICON: Record<SharedMedia['kind'], typeof Music> = {
  movie: Clapperboard,
  series: Clapperboard,
  episode: Clapperboard,
  album: Disc3,
  track: Music,
  artist: Mic2,
  playlist: ListMusic,
  channel: Tv,
  book: BookOpen,
  game: Gamepad2,
  party: Users,
  video: Play,
  ytplaylist: ListVideo,
  page: FileText,
  database: Database,
}

export function MediaThumb({ media, className }: { media: SharedMedia; className?: string }) {
  const { app } = useChatHost()
  const [failed, setFailed] = useState(false)
  const Icon = ICON[media.kind] ?? FileText
  const src = mediaImage(media, app)
  return src && !failed ? (
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={cx(
        'shrink-0 rounded-[6px]',
        media.kind === 'channel' ? 'bg-white/5 object-contain p-1.5' : 'object-cover',
        media.kind === 'artist' && 'rounded-full',
        className,
      )}
    />
  ) : (
    <span className={cx('grid shrink-0 place-items-center rounded-[6px] bg-black/25', className)}>
      <Icon size={22} strokeWidth={1.6} />
    </span>
  )
}

export function MediaCard({ media }: { media: SharedMedia }) {
  const host = useChatHost()
  const [busy, setBusy] = useState(false)
  const link = mediaLink(media, host.app)
  const tall = ['movie', 'series', 'book', 'game'].includes(media.kind)
  const play = async () => {
    if (!host.play) return
    setBusy(true)
    try {
      await host.play(media)
    } catch {
      host.toast('Lecture impossible pour l’instant')
    } finally {
      setBusy(false)
    }
  }
  const open = (e: MouseEvent) => {
    if (link.external || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    e.preventDefault()
    host.navigate(link.href)
  }
  const label = KIND_LABEL[media.kind] ?? 'Contenu'
  return (
    <div className="flex w-[290px] max-w-full items-center gap-3 p-2">
      <a
        href={link.href}
        onClick={open}
        target={link.external ? '_blank' : undefined}
        rel={link.external ? 'noopener' : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 hover:opacity-90"
      >
        <MediaThumb media={media} className={tall ? 'h-[84px] w-[58px]' : media.kind === 'episode' ? 'h-[58px] w-[92px]' : 'h-[64px] w-[64px]'} />
        <span className="min-w-0">
          <span className="mono-label flex items-center gap-1.5 text-[9.5px] opacity-70">
            {label}
            {link.external && (
              <>
                <span aria-hidden>·</span> {suiteApp(link.app).name}
                <ExternalLink size={10} aria-hidden />
              </>
            )}
          </span>
          <span className="line-clamp-2 leading-tight font-bold">{media.title}</span>
          {media.subtitle && <span className="block truncate text-[12.5px] opacity-75">{media.subtitle}</span>}
          {media.kind === 'party' && <span className="mt-1.5 inline-flex h-7 items-center rounded-[6px] bg-text px-3 text-[12px] font-bold text-bg">Rejoindre</span>}
        </span>
      </a>
      {media.kind === 'track' &&
        (host.play ? (
          <button
            type="button"
            aria-label={`Lire ${media.title}`}
            disabled={busy}
            onClick={(e) => (e.stopPropagation(), void play())}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-text text-bg disabled:opacity-50"
          >
            <Play size={16} fill="currentColor" />
          </button>
        ) : (
          <a
            href={link.href}
            target="_blank"
            rel="noopener"
            aria-label={`Écouter ${media.title} dans ${suiteApp(link.app).name}`}
            title={`Écouter dans ${suiteApp(link.app).name}`}
            onClick={(e) => e.stopPropagation()}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-text text-bg"
          >
            <Play size={16} fill="currentColor" />
          </a>
        ))}
    </div>
  )
}
