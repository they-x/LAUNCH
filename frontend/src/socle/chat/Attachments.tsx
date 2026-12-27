// Pièces jointes d'un message : images et GIF en mosaïque, vidéos et sons lisibles sur place, documents à télécharger
import { Download, FileText, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../cx'
import { useOverlay } from '../overlay'
import type { ChatFile } from '../types'
import { fileUrl } from './client'
import { fileSize } from './format'
import { useChatHost } from './host'

export function Attachments({ files }: { files: ChatFile[] }) {
  const { transport } = useChatHost()
  const url = (f: ChatFile) => fileUrl(transport, f)
  const [open, setOpen] = useState<number | null>(null)
  const pics = files.filter((f) => f.kind === 'image' || f.kind === 'gif')
  const rest = files.filter((f) => !pics.includes(f))
  return (
    <div className="grid gap-1 p-1">
      {pics.length > 0 && (
        <div className={cx('grid gap-1', pics.length > 1 && 'grid-cols-2')}>
          {pics.map((f, i) => (
            <button
              key={f.id}
              type="button"
              aria-label={`Agrandir ${f.name}`}
              onClick={(e) => (e.stopPropagation(), setOpen(i))}
              className="overflow-hidden rounded-[7px] bg-black/30"
            >
              <img
                src={url(f)}
                alt={f.name}
                loading="lazy"
                width={f.width}
                height={f.height}
                className={cx('block', pics.length > 1 ? 'aspect-square w-[150px] object-cover' : 'h-auto max-h-[340px] w-auto max-w-full object-contain')}
              />
            </button>
          ))}
        </div>
      )}
      {rest.map((f) =>
        f.kind === 'video' ? (
          <video
            key={f.id}
            src={url(f)}
            controls
            preload="metadata"
            playsInline
            width={f.width}
            height={f.height}
            className="max-h-[340px] w-full max-w-[420px] rounded-[7px] bg-black"
          />
        ) : f.kind === 'audio' ? (
          <div key={f.id} className="p-1.5">
            <p className="mb-1 truncate text-[12.5px] opacity-75">{f.name}</p>
            <audio src={url(f)} controls preload="metadata" className="h-9 w-[260px] max-w-full" />
          </div>
        ) : (
          <a
            key={f.id}
            href={`${url(f)}?dl`}
            download={f.name}
            onClick={(e) => e.stopPropagation()}
            className="flex w-[270px] max-w-full items-center gap-3 rounded-[7px] bg-black/20 px-3 py-2.5 hover:bg-black/35"
          >
            <FileText size={22} strokeWidth={1.6} className="shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold">{f.name}</span>
              <span className="block text-[12px] opacity-70">{fileSize(f.size)}</span>
            </span>
            <Download size={16} className="shrink-0 opacity-70" />
          </a>
        ),
      )}
      {open !== null && <Lightbox files={pics} url={url} start={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

function Lightbox({ files, url, start, onClose }: { files: ChatFile[]; url: (f: ChatFile) => string; start: number; onClose: () => void }) {
  const [i, setI] = useState(start)
  useOverlay(true, onClose)
  const f = files[i]
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
      if (e.key === 'ArrowRight') setI((v) => (v + 1) % files.length)
      if (e.key === 'ArrowLeft') setI((v) => (v - 1 + files.length) % files.length)
    }
    addEventListener('keydown', onKey, true)
    return () => removeEventListener('keydown', onKey, true)
  }, [files.length, onClose])
  return createPortal(
    <div role="dialog" aria-label={f.name} className="fixed inset-0 z-[120] grid place-items-center bg-black/90 p-4" onClick={(e) => (e.stopPropagation(), onClose())}>
      <img
        src={url(f)}
        alt={f.name}
        className="max-h-full max-w-full object-contain"
        onClick={(e) => (e.stopPropagation(), files.length > 1 && setI((v) => (v + 1) % files.length))}
      />
      <div className="absolute top-4 right-4 flex gap-2" onClick={(e) => e.stopPropagation()}>
        <a href={`${url(f)}?dl`} download={f.name} aria-label="Télécharger" className="grid h-11 w-11 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          <Download size={18} />
        </a>
        <button type="button" aria-label="Fermer" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          <X size={18} />
        </button>
      </div>
      {files.length > 1 && (
        <p className="tabular absolute bottom-5 text-[13px] text-white/70">
          {i + 1} / {files.length}
        </p>
      )}
    </div>,
    document.body,
  )
}
