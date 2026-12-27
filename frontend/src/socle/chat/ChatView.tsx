// Conversation : messages, réponses, réactions, modification, accusés de lecture, pièces jointes et contenus des apps
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, LogOut, MoreHorizontal, Pencil, Reply, SmilePlus, Trash2, UserPlus } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { suiteApps } from '../apps'
import { cx } from '../cx'
import type { ChatMessage, ChatSummary, Presence, SocialPerson } from '../types'
import { Avatar, Skeleton } from '../ui'
import { ChatError, REACTIONS } from './client'
import { Attachments } from './Attachments'
import { Composer, type ComposerHandle } from './Composer'
import { dayLabel } from './format'
import { useChatHost } from './host'
import { MediaCard } from './MediaCard'
import { presenceText } from './presence'

/** Avatar d'une personne du canal ; avec `presence`, une pastille : vert en ligne, rouge si elle regarde ou écoute */
export function PersonAvatar({ person, size = 44, presence }: { person: Pick<SocialPerson, 'name' | 'color' | 'avatar'>; size?: number; presence?: Presence }) {
  const { avatar } = useChatHost()
  const dot = Math.max(10, size * 0.28)
  return (
    <span className="relative shrink-0" style={{ width: size, height: size }}>
      <Avatar name={person.name} color={person.color} src={avatar(person)} size={size} />
      {presence?.status === 'online' && (
        <span aria-hidden className={cx('absolute right-0 bottom-0 rounded-full ring-[3px] ring-bg', presence.activity ? 'bg-accent' : 'bg-online')} style={{ width: dot, height: dot }} />
      )}
    </span>
  )
}

/** Moi dans ce canal */
export function useSocialMe() {
  const { api, key } = useChatHost()
  return useQuery({ queryKey: key('me'), queryFn: api.me, retry: false, staleTime: 60_000 })
}

/** Badge [ADMIN] rouge à côté du pseudo d'un administrateur (même badge dans toutes les apps) */
export function AdminBadge({ className }: { className?: string }) {
  return (
    <span
      title="Administrateur"
      className={cx(
        'inline-flex shrink-0 items-center rounded-[4px] bg-accent px-1.5 py-px font-mono text-[10px] leading-[14px] font-bold tracking-wider text-white uppercase',
        className,
      )}
    >
      [ADMIN]
    </span>
  )
}

/** Avatar d'une conversation : l'autre personne, ou deux avatars superposés pour un groupe */
export function ChatAvatar({ chat, meId, size }: { chat: ChatSummary; meId?: string; size: number }) {
  const others = chat.members.filter((m) => m.id !== meId && m.relation !== 'self')
  const first = others[0] ?? chat.members[0]
  const presence = useChatHost().live.usePresence(first ?? { id: '', presence: undefined })
  if ((chat.kind === 'direct' || others.length === 1) && first) return <PersonAvatar person={first} presence={chat.kind === 'direct' ? presence : undefined} size={size} />
  return (
    <span className="relative shrink-0" style={{ width: size, height: size }}>
      {others.slice(0, 2).map((m, i) => (
        <span key={m.id} className="absolute rounded-full ring-2 ring-bg" style={{ left: i * size * 0.32, top: i * size * 0.32 }}>
          <PersonAvatar person={m} size={size * 0.68} />
        </span>
      ))}
    </span>
  )
}

/** `compact` : sans en-tête, quand la conversation est déjà titrée par ce qui l'entoure (volet, salon d'une séance) */
export function ChatView({ chatId, compact, onBack }: { chatId: string; compact?: boolean; onBack?: () => void }) {
  const host = useChatHost()
  const { api, key, poll, live } = host
  const meId = useSocialMe().data?.id
  const { onView, onUnread, sendTyping } = live
  useEffect(() => {
    onView(chatId)
    return () => onView(null)
  }, [chatId, onView])
  const qc = useQueryClient()
  const chat = useQuery({ queryKey: key('chat', chatId), queryFn: () => api.chat(chatId), refetchInterval: poll || false, retry: false })
  const messages = useQuery({
    queryKey: key('chat', chatId, 'messages'),
    queryFn: () => api.messages(chatId),
    refetchInterval: poll || false,
    staleTime: poll ? 0 : Infinity,
  })
  const [older, setOlder] = useState<ChatMessage[]>([])
  const [noMore, setNoMore] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [dragging, setDragging] = useState(false)
  const composer = useRef<ComposerHandle>(null)

  // Les messages relus remplacent ceux qu'on avait (modifiés, supprimés) ; les plus anciens restent devant
  const recent = messages.data ?? []
  const all = [...older.filter((o) => !recent.some((m) => m.id === o.id)), ...recent]
  const lastId = all.at(-1)?.id ?? 0

  useLayoutEffect(() => {
    const el = scroller.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [lastId, recent.length])

  // Lu : dès que la conversation est visible
  const myRead = chat.data?.readBy[meId ?? ''] ?? 0
  useEffect(() => {
    if (!meId || !lastId || lastId <= myRead) return
    const go = () => {
      if (document.visibilityState !== 'visible') return
      api.read(chatId, lastId).then((r) => {
        if (r?.unreadChats !== undefined) onUnread({ chats: r.unreadChats })
        qc.setQueryData<ChatSummary>(key('chat', chatId), (c) => c && { ...c, unread: 0, readBy: { ...c.readBy, [meId ?? '']: lastId } })
        qc.setQueryData<ChatSummary[]>(key('chats'), (l) => l?.map((c) => (c.id === chatId ? { ...c, unread: 0 } : c)))
      }, () => undefined)
    }
    go()
    document.addEventListener('visibilitychange', go)
    return () => document.removeEventListener('visibilitychange', go)
  }, [api, chatId, key, lastId, meId, myRead, onUnread, qc])

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: key('chat', chatId) })
    void qc.invalidateQueries({ queryKey: key('chats') })
  }

  const loadOlder = async () => {
    const first = all[0]?.id
    if (!first) return
    const el = scroller.current
    const before = el?.scrollHeight ?? 0
    const more = await api.messages(chatId, first).catch(() => [])
    if (more.length < 50) setNoMore(true)
    stick.current = false
    setOlder((o) => [...more, ...o])
    requestAnimationFrame(() => el && (el.scrollTop = el.scrollHeight - before))
  }

  if (chat.isError) return <p className="p-6 text-muted">Conversation introuvable.</p>
  const c = chat.data
  const byId = new Map((c?.members ?? []).map((m) => [m.id, m]))

  return (
    <div
      className="relative flex h-full flex-col"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        setDragging(false)
        composer.current?.addFiles([...e.dataTransfer.files])
      }}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-30 grid place-items-center rounded-[10px] border-2 border-dashed border-accent bg-bg/80">
          <p className="font-bold">Dépose tes fichiers ici</p>
        </div>
      )}
      {compact ? null : c ? <ChatHeader chat={c} meId={meId} onBack={onBack} onChanged={refresh} /> : <div className="h-[68px] border-b border-line" />}
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pt-10 pb-3"
        role="log"
        aria-label="Messages"
      >
        {messages.isPending ? (
          <div className="space-y-3">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className={cx('h-10 w-1/2 rounded-[10px]', i % 2 === 1 && 'ml-auto')} />
            ))}
          </div>
        ) : (
          <>
            {all.length >= 50 && !noMore && (
              <button
                type="button"
                onClick={loadOlder}
                className="mx-auto mb-3 block rounded-[8px] border border-line-strong px-4 py-1.5 text-[13px] font-semibold text-muted hover:text-text"
              >
                Messages précédents
              </button>
            )}
            {all.map((m, i) => {
              const prev = all[i - 1]
              const next = all[i + 1]
              const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString()
              const sameAsPrev = !newDay && prev?.authorId === m.authorId && m.createdAt - prev.createdAt < 5 * 60_000
              const sameAsNext =
                next &&
                next.authorId === m.authorId &&
                next.createdAt - m.createdAt < 5 * 60_000 &&
                new Date(next.createdAt).toDateString() === new Date(m.createdAt).toDateString()
              return (
                <Fragment key={m.id}>
                  {newDay && <p className="my-4 text-center text-[12px] font-semibold text-faint first-letter:uppercase">{dayLabel(m.createdAt)}</p>}
                  {m.authorId == null ? (
                    <p className="my-2 text-center text-[12px] text-muted">{m.body}</p>
                  ) : (
                    <Bubble
                      chatId={chatId}
                      m={m}
                      meId={meId}
                      mine={m.authorId === meId}
                      author={byId.get(m.authorId)}
                      group={c?.kind !== 'direct'}
                      showName={!sameAsPrev}
                      showAvatar={!sameAsNext}
                      onReply={() => setReplyTo(m)}
                      onChanged={refresh}
                      nameOf={(id) => (id === meId ? 'Toi' : (byId.get(id ?? '')?.name ?? '…'))}
                    />
                  )}
                  {c && m.id === lastId && <ReadBy chat={c} lastId={lastId} meId={meId} mineLast={m.authorId === meId} />}
                </Fragment>
              )
            })}
            {!all.length && <p className="mt-10 text-center text-muted">Pas encore de message. Dis bonjour !</p>}
          </>
        )}
      </div>
      <Typing chatId={chatId} members={byId} meId={meId} />
      <Composer
        chatId={chatId}
        handle={composer}
        replyTo={replyTo}
        replyName={replyTo?.authorId === meId ? 'Toi' : byId.get(replyTo?.authorId ?? '')?.name}
        onCancelReply={() => setReplyTo(null)}
        onTyping={() => sendTyping(chatId)}
        onSent={() => {
          stick.current = true
          refresh()
        }}
      />
    </div>
  )
}

function ChatHeader({ chat, meId, onBack, onChanged }: { chat: ChatSummary; meId?: string; onBack?: () => void; onChanged: () => void }) {
  const { api, toast, live } = useChatHost()
  const other = chat.kind === 'direct' ? chat.members.find((m) => m.id !== meId && m.relation !== 'self') : undefined
  const presence = live.usePresence(other ?? { id: '', presence: undefined })
  const [menu, setMenu] = useState(false)
  const [adding, setAdding] = useState(false)
  const leave = useMutation({ mutationFn: () => api.removeMember(chat.id, 'me'), onSuccess: () => (onChanged(), onBack?.()) })
  const rename = useMutation({ mutationFn: (t: string) => api.rename(chat.id, t), onSuccess: onChanged, onError: () => toast('Impossible de renommer') })
  return (
    <div className="relative flex items-center gap-3 border-b border-line px-4 py-3">
      {onBack && (
        <button type="button" aria-label="Retour aux conversations" onClick={onBack} className="grid h-9 w-9 place-items-center rounded-full hover:bg-glass-strong md:hidden">
          <ArrowLeft size={18} />
        </button>
      )}
      <ChatAvatar chat={chat} meId={meId} size={42} />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-2 font-bold">
          <span className="truncate">{chat.title}</span>
          {other?.admin && <AdminBadge />}
        </p>
        <p className="truncate text-[13px] text-muted">
          {other ? presenceText(presence) || `@${other.handle}` : `${chat.members.length} membres · ${chat.members.map((m) => m.name).join(', ')}`}
        </p>
      </div>
      {chat.kind === 'group' && (
        <div className="relative">
          <button type="button" aria-label="Options du groupe" onClick={() => setMenu((v) => !v)} className="grid h-9 w-9 place-items-center rounded-full hover:bg-glass-strong">
            <MoreHorizontal size={18} />
          </button>
          {menu && (
            <div className="glass-float absolute top-11 right-0 z-10 w-56 rounded-[10px] p-1.5" onMouseLeave={() => setMenu(false)}>
              <MenuButton icon={<UserPlus size={16} />} onClick={() => (setMenu(false), setAdding(true))}>
                Ajouter des amis
              </MenuButton>
              <MenuButton
                icon={<Pencil size={16} />}
                onClick={() => {
                  setMenu(false)
                  const t = prompt('Nom du groupe', chat.title)
                  if (t != null) rename.mutate(t.slice(0, 60))
                }}
              >
                Renommer
              </MenuButton>
              <MenuButton icon={<LogOut size={16} />} danger onClick={() => (setMenu(false), leave.mutate())}>
                Quitter le groupe
              </MenuButton>
            </div>
          )}
        </div>
      )}
      {adding && <AddMembers chat={chat} onClose={() => setAdding(false)} onChanged={onChanged} />}
    </div>
  )
}

function AddMembers({ chat, onClose, onChanged }: { chat: ChatSummary; onClose: () => void; onChanged: () => void }) {
  const { api, key, toast } = useChatHost()
  const friends = useQuery({ queryKey: key('friends'), queryFn: api.friends })
  const inside = new Set(chat.members.map((m) => m.id))
  const add = useMutation({
    mutationFn: (id: string) => api.addMembers(chat.id, [id]),
    onSuccess: onChanged,
    onError: (e) => toast(e instanceof ChatError ? e.message : 'Ajout impossible'),
  })
  const candidates = (friends.data?.friends ?? []).filter((f) => !inside.has(f.id))
  return (
    <div className="glass-float absolute top-14 right-3 z-20 max-h-[50dvh] w-72 overflow-y-auto rounded-[10px] p-2" onMouseLeave={onClose}>
      {!candidates.length && <p className="p-2 text-[14px] text-muted">Tous tes amis sont déjà là.</p>}
      {candidates.map((p) => (
        <button key={p.id} type="button" onClick={() => (add.mutate(p.id), onClose())} className="flex w-full items-center gap-3 rounded-[6px] px-2 py-2 text-left hover:bg-glass">
          <PersonAvatar person={p} size={32} />
          <span className="truncate font-semibold">{p.name}</span>
        </button>
      ))}
    </div>
  )
}

function MenuButton({ icon, danger, onClick, children }: { icon: ReactNode; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx('flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[14px] hover:bg-glass-strong', danger && 'text-danger-strong')}
    >
      {icon}
      {children}
    </button>
  )
}

function Bubble({
  chatId,
  m,
  meId,
  mine,
  author,
  group,
  showName,
  showAvatar,
  onReply,
  onChanged,
  nameOf,
}: {
  chatId: string
  m: ChatMessage
  meId?: string
  mine: boolean
  author?: SocialPerson
  group: boolean
  showName: boolean
  showAvatar: boolean
  onReply: () => void
  onChanged: () => void
  nameOf: (id: string | null) => string
}) {
  const { api, toast } = useChatHost()
  const [picker, setPicker] = useState(false)
  const [actions, setActions] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const reactM = useMutation({ mutationFn: (e: string) => api.react(chatId, m.id, e), onSuccess: onChanged })
  const edit = useMutation({
    mutationFn: (b: string) => api.edit(chatId, m.id, b),
    onSuccess: () => (setEditing(null), onChanged()),
    onError: () => toast('Modification impossible'),
  })
  const del = useMutation({ mutationFn: () => api.remove(chatId, m.id), onSuccess: onChanged })
  const time = new Date(m.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  const reactions = Object.entries(m.reactions ?? {})
  const rich = !!m.media || !!m.files?.length || !!m.replyTo

  return (
    <div id={`msg-${m.id}`} className={cx('group flex items-end gap-2', mine ? 'flex-row-reverse' : '', showAvatar ? 'mb-2' : 'mb-0.5')}>
      {!mine && <span className="w-8 shrink-0">{showAvatar && author && <PersonAvatar person={author} size={32} />}</span>}
      <div className={cx('flex max-w-[78%] min-w-0 flex-col', mine ? 'items-end' : 'items-start')}>
        {group && !mine && showName && author && (
          <span className="mb-0.5 ml-3 flex items-center gap-1.5 text-[12px] font-semibold text-muted">
            {author.name}
            {author.admin && <AdminBadge />}
          </span>
        )}
        <div className="relative max-w-full min-w-0">
          {editing != null ? (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (editing.trim()) edit.mutate(editing.trim())
              }}
            >
              <input
                autoFocus
                value={editing}
                aria-label="Modifier le message"
                onChange={(e) => setEditing(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setEditing(null)}
                className="h-10 w-64 max-w-full rounded-[8px] border border-line-strong bg-transparent px-4 outline-none"
              />
            </form>
          ) : (
            <div
              title={time + (m.editedAt ? ' · modifié' : '')}
              // Téléphone : un toucher affiche les actions (pas de survol)
              onClick={(e) => !(e.target as HTMLElement).closest('a, button, video, audio') && setActions((v) => !v)}
              className={cx(
                'overflow-hidden rounded-[10px] text-[15px] leading-snug break-words whitespace-pre-wrap',
                m.deleted ? 'border border-line px-3.5 py-2 text-muted italic' : mine ? 'bg-accent text-accent-ink' : 'bg-glass-strong',
                !rich && !m.deleted && 'px-3.5 py-2',
              )}
            >
              {m.deleted ? (
                'Message supprimé'
              ) : (
                <>
                  {m.replyTo && (
                    <button
                      type="button"
                      onClick={() => {
                        const el = document.getElementById(`msg-${m.replyTo!.id}`)
                        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                        el?.animate([{ opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }], { duration: 900 })
                      }}
                      className="mx-1.5 mt-1.5 block max-w-[calc(100%-12px)] rounded-[7px] border-l-2 border-current bg-black/20 px-2.5 py-1 text-left text-[13px]"
                    >
                      <span className="block font-bold">{nameOf(m.replyTo.authorId)}</span>
                      <span className="line-clamp-2 opacity-80">{m.replyTo.text || 'Message supprimé'}</span>
                    </button>
                  )}
                  {m.media && <MediaCard media={m.media} />}
                  {!!m.files?.length && <Attachments files={m.files} />}
                  {m.body && (
                    <p className={cx(rich && 'px-3.5 pt-1 pb-2')}>
                      <RichText text={m.body} />
                    </p>
                  )}
                  {m.editedAt && <span className="ml-1 text-[11px] opacity-60">(modifié)</span>}
                </>
              )}
            </div>
          )}
          {/* Actions : au survol (ordinateur) ou au toucher (téléphone), au-dessus de la bulle */}
          {!m.deleted && editing == null && (
            <div
              className={cx(
                'glass-float absolute -top-9 z-10 flex gap-0.5 rounded-full p-0.5 transition-opacity',
                mine ? 'right-0' : 'left-0',
                actions || picker
                  ? 'opacity-100'
                  : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100',
              )}
            >
              {picker ? (
                REACTIONS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    aria-label={`Réagir ${e}`}
                    onClick={() => (reactM.mutate(e), setPicker(false), setActions(false))}
                    className="grid h-8 w-8 place-items-center rounded-full text-[18px] hover:bg-glass-strong"
                  >
                    {e}
                  </button>
                ))
              ) : (
                <>
                  <IconBtn label="Réagir" onClick={() => setPicker(true)}>
                    <SmilePlus size={15} />
                  </IconBtn>
                  <IconBtn label="Répondre" onClick={() => (onReply(), setActions(false))}>
                    <Reply size={15} />
                  </IconBtn>
                  {mine && (
                    <>
                      <IconBtn label="Modifier" onClick={() => (setEditing(m.body), setActions(false))}>
                        <Pencil size={14} />
                      </IconBtn>
                      <IconBtn label="Supprimer" onClick={() => confirm('Supprimer ce message ?') && del.mutate()}>
                        <Trash2 size={14} />
                      </IconBtn>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>
        {reactions.length > 0 && (
          <div className={cx('mt-1 flex flex-wrap gap-1', mine && 'justify-end')}>
            {reactions.map(([e, who]) => (
              <button
                key={e}
                type="button"
                onClick={() => reactM.mutate(e)}
                className={cx('flex h-7 items-center gap-1 rounded-[8px] border px-2 text-[13px]', who.includes(meId ?? '') ? 'border-accent bg-accent/15' : 'border-line-strong')}
              >
                {e} <span className="tabular font-semibold">{who.length}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

const URL_RE = /(https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]}])/g

/** Texte d'un message, liens cliquables : une page de l'app s'ouvre sur place, une autre app de la suite dans un onglet */
function RichText({ text }: { text: string }) {
  const { navigate } = useChatHost()
  const suite = suiteApps().map((a) => a.origin)
  return (
    <>
      {text.split(URL_RE).map((part, i) => {
        if (i % 2 === 0) return part
        if (part.startsWith(location.origin + '/'))
          return (
            <a
              key={i}
              href={part}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey) return
                e.preventDefault()
                navigate(part.slice(location.origin.length))
              }}
              className="underline underline-offset-2"
            >
              {part}
            </a>
          )
        const ours = suite.some((o) => part.startsWith(o + '/'))
        return (
          <a key={i} href={part} target="_blank" rel={ours ? 'noopener' : 'noopener noreferrer nofollow'} className="underline underline-offset-2">
            {part}
          </a>
        )
      })}
    </>
  )
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-glass-strong hover:text-text">
      {children}
    </button>
  )
}

/** Accusé de lecture sous le dernier message : « Vu » (privé) ou les avatars de ceux qui l'ont lu (groupe) */
function ReadBy({ chat, lastId, meId, mineLast }: { chat: ChatSummary; lastId: number; meId?: string; mineLast: boolean }) {
  const readers = chat.members.filter((m) => m.id !== meId && (chat.readBy[m.id] ?? 0) >= lastId)
  if (!readers.length || !mineLast) return null
  return chat.kind === 'direct' ? (
    <p className="-mt-1 mb-1 text-right text-[12px] text-faint">Vu</p>
  ) : (
    <div className="-mt-1 mb-1 flex justify-end gap-0.5" title={`Vu par ${readers.map((r) => r.name).join(', ')}`}>
      {readers.slice(0, 8).map((r) => (
        <PersonAvatar key={r.id} person={r} size={16} />
      ))}
    </div>
  )
}

function Typing({ chatId, members, meId }: { chatId: string; members: Map<string, SocialPerson>; meId?: string }) {
  const names = useChatHost()
    .live.useTyping(chatId)
    .filter((id) => id !== meId)
    .map((id) => members.get(id)?.name ?? '…')
  return <p className="h-5 px-5 text-[12px] text-muted italic">{names.length ? `${names.join(', ')} ${names.length > 1 ? 'écrivent' : 'écrit'}…` : ''}</p>
}
