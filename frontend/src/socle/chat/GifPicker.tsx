// GIF : récents, recherche (si le canal en a une) ou fichier de l'appareil
import { useQuery } from '@tanstack/react-query'
import { Search, Upload, X } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import type { ChatFile } from '../types'
import { fileUrl } from './client'
import { useChatHost } from './host'

export function GifPicker({ chatId, onPick, onUpload, onClose }: { chatId: string; onPick: (f: Promise<ChatFile>) => void; onUpload: () => void; onClose: () => void }) {
  const { api, key, transport } = useChatHost()
  const [q, setQ] = useState('')
  const query = useDeferredValue(q.trim())
  const gifs = useQuery({ queryKey: key('gifs', query), queryFn: () => api.gifs(query), staleTime: 60_000, retry: false })
  const d = gifs.data
  return (
    <div className="absolute right-3 bottom-full left-3 z-20 mb-2 flex max-h-[min(420px,60dvh)] flex-col rounded-[10px] border border-line-strong bg-floating">
      <div className="flex items-center gap-2 border-b border-line p-2">
        {d?.enabled ? (
          <label className="relative min-w-0 flex-1">
            <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && onClose()}
              placeholder="Chercher un GIF (GIPHY)…"
              aria-label="Chercher un GIF"
              className="h-9 w-full rounded-[6px] bg-glass pr-3 pl-9 text-[14px] outline-none"
            />
          </label>
        ) : (
          <p className="flex-1 px-2 text-[14px] font-semibold">GIF récents</p>
        )}
        <button type="button" onClick={onUpload} className="flex h-9 items-center gap-2 rounded-[6px] border border-line px-3 text-[13px] font-semibold hover:border-line-strong">
          <Upload size={14} /> Importer
        </button>
        <button type="button" aria-label="Fermer" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full hover:bg-glass-strong">
          <X size={16} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {gifs.isPending ? (
          <p className="p-2 text-[14px] text-muted">Chargement…</p>
        ) : gifs.isError ? (
          <p className="p-2 text-[14px] text-muted">GIF indisponibles pour l’instant : importe un fichier.</p>
        ) : (
          <>
            {!query && d?.recent.length ? (
              <div className="mb-2 grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                {d.recent.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    aria-label={`Envoyer ${g.name}`}
                    onClick={() => onPick(api.copyFile(chatId, { chatId: g.chatId, fileId: g.id }))}
                    className="overflow-hidden rounded-[6px] bg-glass"
                  >
                    <img src={fileUrl(transport, g)} alt="" loading="lazy" className="aspect-square w-full object-cover" />
                  </button>
                ))}
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {d?.items.map((g) => (
                <button key={g.id} type="button" aria-label={g.title || 'GIF'} onClick={() => onPick(api.addGif(chatId, g.id))} className="overflow-hidden rounded-[6px] bg-glass">
                  <img src={api.gifPreview(g.id)} alt={g.title} width={g.width} height={g.height} loading="lazy" className="h-28 w-full object-cover" />
                </button>
              ))}
            </div>
            {!d?.recent.length && !d?.items.length && <p className="p-2 text-[14px] text-muted">{query ? 'Aucun GIF.' : 'Importe un GIF : tes derniers restent ici.'}</p>}
          </>
        )}
      </div>
    </div>
  )
}
