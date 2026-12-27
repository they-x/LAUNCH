// Saisie d'un message : texte, pièces jointes (progression, annulation), GIF, émojis, contenus de l'app, réponse
import { useMutation } from '@tanstack/react-query'
import { Clapperboard, FileText, ImagePlus, Paperclip, Reply, SendHorizontal, Smile, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { cx } from '../cx'
import type { ChatFile, ChatMessage, SharedMedia } from '../types'
import { ChatError, fileUrl, MAX_FILE_MB, MAX_FILES } from './client'
import { snippet } from './format'
import { GifPicker } from './GifPicker'
import { useChatHost } from './host'
import { MediaThumb } from './MediaCard'

const EMOJIS = '😀 😂 🤣 😊 😍 😘 😎 🤔 😴 😭 😡 🥳 🤯 😱 🙄 😅 👍 👎 👏 🙏 💪 🔥 ❤️ 💔 ✨ 🎉 🎬 🍿 📺 🎵 🎧 🎮 📚 👀 💀 🤝'.split(' ')
const ACCEPT =
  'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm,audio/*,.pdf,.txt,.md,.csv,.json,.srt,.vtt,.docx,.xlsx,.pptx,.odt,.ods,.odp,.epub,.cbz,.zip,.7z,.rar'

interface Pending {
  key: number
  name: string
  preview?: string
  ratio: number
  file?: ChatFile
  abort: AbortController
}
let seq = 0

export interface ComposerHandle {
  addFiles: (files: File[]) => void
}

export function Composer({
  chatId,
  replyTo,
  replyName,
  onCancelReply,
  onSent,
  handle,
  onTyping,
}: {
  chatId: string
  replyTo: ChatMessage | null
  replyName?: string
  onCancelReply: () => void
  onSent: () => void
  handle?: RefObject<ComposerHandle | null>
  /** Prévenir les autres qu'on écrit (temps réel de l'app) */
  onTyping?: () => void
}) {
  const host = useChatHost()
  const { api, toast } = host
  const [text, setText] = useState('')
  const [media, setMedia] = useState<SharedMedia | null>(null)
  const [pending, setPending] = useState<Pending[]>([])
  const [panel, setPanel] = useState<'emoji' | 'gif' | 'content' | null>(null)
  const lastTyping = useRef(0)
  const area = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const gifPicker = useRef<HTMLInputElement>(null)
  const live = useRef(pending)
  useEffect(() => {
    live.current = pending
  }, [pending])
  // Conversation quittée : envois interrompus, fichiers jamais envoyés retirés
  useEffect(
    () => () => {
      for (const p of live.current) {
        p.abort.abort()
        if (p.preview) URL.revokeObjectURL(p.preview)
        if (p.file) void api.discard(p.file)
      }
    },
    [api],
  )
  const fail = (e: unknown, fallback: string) => {
    if (e instanceof ChatError && e.code === 'aborted') return
    toast(e instanceof ChatError && e.message ? e.message : fallback)
  }
  const patch = (key: number, p: Partial<Pending>) => setPending((l) => l.map((x) => (x.key === key ? { ...x, ...p } : x)))
  const drop = (key: number) =>
    setPending((l) => {
      const p = l.find((x) => x.key === key)
      if (p) {
        p.abort.abort()
        if (p.preview) URL.revokeObjectURL(p.preview)
        if (p.file) void api.discard(p.file)
      }
      return l.filter((x) => x.key !== key)
    })

  const track = (name: string, preview: string | undefined, start: (p: Pending) => Promise<ChatFile>) => {
    if (live.current.length >= MAX_FILES) return toast(`${MAX_FILES} fichiers par message au plus.`)
    const p: Pending = { key: ++seq, name, preview, ratio: 0, abort: new AbortController() }
    live.current = [...live.current, p]
    setPending(live.current)
    start(p).then(
      (file) => patch(p.key, { file, ratio: 1 }),
      (e) => {
        fail(e, 'Envoi du fichier impossible')
        setPending((l) => l.filter((x) => x.key !== p.key))
        if (preview) URL.revokeObjectURL(preview)
      },
    )
  }
  const addFiles = (files: File[]) => {
    for (const f of files) {
      if (!f.size) toast(`${f.name} est vide.`)
      else if (f.size > MAX_FILE_MB * 1024 * 1024) toast(`${f.name} : ${MAX_FILE_MB} Mo au plus.`)
      else
        track(f.name, f.type.startsWith('image/') ? URL.createObjectURL(f) : undefined, (p) =>
          api.upload(chatId, f, (ratio) => patch(p.key, { ratio }), p.abort.signal),
        )
    }
  }
  useEffect(() => {
    if (handle) handle.current = { addFiles }
  })
  useEffect(() => {
    if (replyTo) area.current?.focus()
  }, [replyTo])

  const send = useMutation({
    mutationFn: (m: { body: string; media?: SharedMedia; files: string[]; replyTo?: number }) => api.send(chatId, m),
    onError: (e, m) => {
      setText((t) => t || m.body)
      fail(e, 'Message non envoyé')
    },
    onSuccess: () => {
      for (const p of live.current) if (p.preview) URL.revokeObjectURL(p.preview)
      live.current = []
      setPending([])
      setMedia(null)
      onCancelReply()
      onSent()
    },
  })
  const uploading = pending.some((p) => !p.file)
  const ready = !!(text.trim() || media || pending.length) && !uploading && !send.isPending
  const submit = () => {
    if (!ready) return
    const body = text.trim()
    setText('')
    setPanel(null)
    send.mutate({ body, media: media ?? undefined, files: pending.map((p) => p.file!.id), replyTo: replyTo?.id })
  }
  useLayoutEffect(() => {
    const el = area.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
    el.style.overflowY = el.scrollHeight > 160 ? 'auto' : 'hidden'
  }, [text])

  return (
    <form
      className="relative border-t border-line p-3"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      {panel === 'content' && host.contentPicker?.({ onClose: () => setPanel(null), onPick: (m) => (setMedia(m), setPanel(null), area.current?.focus()) })}
      {panel === 'gif' && (
        <GifPicker chatId={chatId} onClose={() => setPanel(null)} onUpload={() => gifPicker.current?.click()} onPick={(f) => (setPanel(null), track('GIF', undefined, () => f))} />
      )}
      {panel === 'emoji' && (
        <div className="absolute right-3 bottom-full left-3 z-20 mb-2 flex flex-wrap rounded-[10px] border border-line-strong bg-floating p-2">
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => (setText((t) => t + e), area.current?.focus())}
              className="grid h-10 w-10 place-items-center rounded-[6px] text-[20px] hover:bg-glass-strong"
            >
              {e}
            </button>
          ))}
        </div>
      )}

      {replyTo && (
        <div className="mb-2 flex items-center gap-2 rounded-[8px] border-l-2 border-accent bg-glass px-3 py-1.5">
          <Reply size={14} className="shrink-0 text-accent" />
          <p className="min-w-0 flex-1 truncate text-[13px] text-muted">
            <b className="text-text">{replyName}</b> {snippet(replyTo)}
          </p>
          <button type="button" aria-label="Annuler la réponse" onClick={onCancelReply} className="grid h-7 w-7 place-items-center rounded-full hover:bg-glass-strong">
            <X size={14} />
          </button>
        </div>
      )}
      {(media || pending.length > 0) && (
        <div className="no-scrollbar mb-2 flex gap-2 overflow-x-auto">
          {media && (
            <Chip label={media.title} onRemove={() => setMedia(null)}>
              <MediaThumb media={media} className="h-12 w-12" />
            </Chip>
          )}
          {pending.map((p) => (
            <Chip key={p.key} label={p.file?.name ?? p.name} ratio={p.file ? undefined : p.ratio} onRemove={() => drop(p.key)}>
              {p.preview || p.file?.kind === 'gif' ? (
                <img src={p.preview ?? fileUrl(host.transport, p.file!)} alt="" className="h-12 w-12 rounded-[6px] object-cover" />
              ) : (
                <span className="grid h-12 w-12 place-items-center rounded-[6px] bg-glass">
                  <FileText size={20} strokeWidth={1.6} />
                </span>
              )}
            </Chip>
          ))}
        </div>
      )}

      <input ref={picker} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => (addFiles([...(e.target.files ?? [])]), (e.target.value = ''))} />
      <input
        ref={gifPicker}
        type="file"
        accept="image/gif"
        className="hidden"
        onChange={(e) => (addFiles([...(e.target.files ?? [])]), (e.target.value = ''), setPanel(null))}
      />
      <div className="flex items-end gap-1.5">
        <Tool label="Joindre une image ou un fichier" onClick={() => picker.current?.click()}>
          <Paperclip size={18} />
        </Tool>
        <Tool label="GIF" active={panel === 'gif'} onClick={() => setPanel(panel === 'gif' ? null : 'gif')}>
          <ImagePlus size={18} />
        </Tool>
        {host.contentPicker && (
          <Tool label={host.contentLabel ?? 'Envoyer un contenu'} active={panel === 'content'} onClick={() => setPanel(panel === 'content' ? null : 'content')}>
            <Clapperboard size={18} />
          </Tool>
        )}
        <textarea
          ref={area}
          rows={1}
          value={text}
          maxLength={2000}
          onChange={(e) => {
            setText(e.target.value)
            if (onTyping && Date.now() - lastTyping.current > 3000) {
              lastTyping.current = Date.now()
              onTyping()
            }
          }}
          onPaste={(e) => {
            const files = [...e.clipboardData.files]
            if (!files.length) return
            e.preventDefault()
            addFiles(files)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              if (panel) setPanel(null)
              else if (replyTo) onCancelReply()
            }
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              submit()
            }
          }}
          placeholder="Écris un message…"
          aria-label="Message"
          className="max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-[10px] border border-line-strong bg-transparent px-3.5 py-2.5 text-[15px] outline-none focus:border-text/50"
        />
        <Tool label="Émojis" active={panel === 'emoji'} className="max-sm:hidden" onClick={() => setPanel(panel === 'emoji' ? null : 'emoji')}>
          <Smile size={18} />
        </Tool>
        <button type="submit" aria-label="Envoyer" disabled={!ready} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent text-accent-ink disabled:opacity-40">
          <SendHorizontal size={18} />
        </button>
      </div>
    </form>
  )
}

function Tool({ label, active, className, onClick, children }: { label: string; active?: boolean; className?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className={cx('grid h-11 w-9 shrink-0 place-items-center rounded-[8px] transition-colors hover:text-text', active ? 'text-accent' : 'text-muted', className)}
    >
      {children}
    </button>
  )
}

function Chip({ label, ratio, onRemove, children }: { label: string; ratio?: number; onRemove: () => void; children: ReactNode }) {
  return (
    <div className="relative flex shrink-0 items-center gap-2 overflow-hidden rounded-[8px] border border-line p-1.5 pr-9">
      {children}
      <span className="max-w-[140px] truncate text-[13px]">{label}</span>
      <button
        type="button"
        aria-label={`Retirer ${label}`}
        onClick={onRemove}
        className="absolute top-1/2 right-1 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full hover:bg-glass-strong"
      >
        <X size={14} />
      </button>
      {ratio !== undefined && (
        <span aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-line">
          <span className="block h-full bg-accent transition-[width]" style={{ width: `${Math.max(4, ratio * 100)}%` }} />
        </span>
      )}
    </div>
  )
}
