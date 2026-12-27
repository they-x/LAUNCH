// Messages : conversations et amis à gauche, conversation ouverte à droite (l'une ou l'autre sur téléphone).
// Même disposition que la page Messages de DISTRACT ; l'app hôte pose l'en-tête et la hauteur.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, Bell, Check, Clapperboard, Maximize2, MessageSquarePlus, MoreHorizontal, Music2, Search, Send, Tv, Undo2, UserMinus, UserPlus, X } from 'lucide-react'
import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../cx'
import { buttonMenu } from '../menu/menu'
import { SheetBlock, SheetPresence, SheetToggle } from '../nav/AccountSheet'
import { useOverlay } from '../overlay'
import type { ChatSummary, SocialMe, SocialNotification, SocialPerson } from '../types'
import { Chip, EmptyState, LoadFailed, PillButton, Skeleton } from '../ui'
import { ChatError } from './client'
import { AdminBadge, ChatAvatar, ChatView, PersonAvatar, useSocialMe } from './ChatView'
import { messagePreview, shortTime } from './format'
import { useChatHost } from './host'
import { notificationLabel, presenceText } from './presence'

/** Page Messages : conversations et amis d'un côté, conversation de l'autre */
export function Inbox({ chatId, onOpen }: { chatId?: string; onOpen: (chatId: string | null) => void }) {
  const me = useSocialMe()
  const { requests } = useSocialCounts()
  const [creating, setCreating] = useState(false)
  const [tab, setTab] = useState<'chats' | 'friends'>('chats')

  if (me.isError)
    return (
      <EmptyState
        text={me.error instanceof ChatError && me.error.status === 403 ? 'Ce profil n’a pas accès aux messages.' : 'Les messages ne répondent pas.'}
        action={<PillButton onClick={() => void me.refetch()}>Réessayer</PillButton>}
      />
    )
  return (
    <main className="grid min-h-0 flex-1 grid-cols-[minmax(260px,340px)_minmax(0,1fr)] gap-4 max-md:grid-cols-[minmax(0,1fr)]">
      <aside className={cx('glass flex min-h-0 flex-col overflow-hidden rounded-[10px]', chatId && 'max-md:hidden')}>
        <div className="flex items-center gap-2 border-b border-line p-3">
          <Chip active={tab === 'chats'} className="h-9 px-3.5" onClick={() => setTab('chats')}>
            Conversations
          </Chip>
          <Chip active={tab === 'friends'} className="relative h-9 px-3.5" onClick={() => setTab('friends')}>
            Amis
            {requests > 0 && <span className="ml-1.5 inline-grid h-5 min-w-5 place-items-center rounded-[8px] bg-accent px-1 text-[11px] font-extrabold text-accent-ink">{requests}</span>}
          </Chip>
          <IconAction label="Nouveau message" className="ml-auto" onClick={() => setCreating(true)}>
            <MessageSquarePlus size={16} />
          </IconAction>
        </div>
        <div className={cx('min-h-0 flex-1 overflow-y-auto', tab === 'friends' ? 'p-3' : 'p-2')}>
          {tab === 'friends' ? <FriendsList onWrite={(id) => (setTab('chats'), onOpen(id))} /> : <ChatList active={chatId} onOpen={onOpen} />}
        </div>
      </aside>
      <section className={cx('glass min-h-0 overflow-hidden rounded-[10px]', !chatId && 'max-md:hidden')}>
        {chatId ? (
          <ChatView key={chatId} chatId={chatId} onBack={() => onOpen(null)} />
        ) : (
          <div className="grid h-full place-items-center p-6">
            <EmptyState text="Choisis une conversation, ou écris à un ami." action={<PillButton onClick={() => setCreating(true)}>Nouveau message</PillButton>} />
          </div>
        )}
      </section>
      {creating && <NewChatDialog onClose={() => setCreating(false)} onOpen={onOpen} />}
    </main>
  )
}

/** Onglet Messages du volet du compte : la liste, ou la conversation ouverte sur place ; `onExpand` ouvre la page entière */
export function SheetMessages({ chatId, onOpen, onExpand }: { chatId: string | null; onOpen: (chatId: string | null) => void; onExpand: (chatId: string | null) => void }) {
  const [creating, setCreating] = useState(false)
  if (chatId)
    return (
      <div className="flex h-full flex-col">
        <div className="mono-label flex shrink-0 items-center gap-2 border-b border-line py-1 pr-3 pl-4 text-[11px] text-muted">
          <button type="button" onClick={() => onOpen(null)} className="flex h-9 shrink-0 items-center gap-2 hover:text-text">
            <ArrowLeft size={14} /> Conversations
          </button>
          <SheetChatTitle chatId={chatId} />
          <IconAction bare label="Ouvrir en grand" onClick={() => onExpand(chatId)}>
            <Maximize2 size={14} />
          </IconAction>
        </div>
        <div className="min-h-0 flex-1">
          <ChatView key={chatId} chatId={chatId} compact />
        </div>
      </div>
    )
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 px-4 pt-3">
        <p className="mono-label flex-1 text-[11px] text-faint">Conversations</p>
        <IconAction bare label="Ouvrir en grand" onClick={() => onExpand(null)}>
          <Maximize2 size={14} />
        </IconAction>
        <IconAction label="Nouveau message" onClick={() => setCreating(true)}>
          <MessageSquarePlus size={16} />
        </IconAction>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        <ChatList onOpen={onOpen} />
      </div>
      {creating && <NewChatDialog onClose={() => setCreating(false)} onOpen={onOpen} />}
    </div>
  )
}

/** Avec qui : la conversation compacte n'a pas d'en-tête */
function SheetChatTitle({ chatId }: { chatId: string }) {
  const { api, key } = useChatHost()
  const { data } = useQuery({ queryKey: key('chat', chatId), queryFn: () => api.chat(chatId) })
  return <span className="min-w-0 flex-1 truncate text-right text-text">{data?.title}</span>
}

/** Demandes d'ami, conversations et notifications non lues (pastilles du menu et des onglets) */
export function useSocialCounts() {
  const { api, key, poll } = useChatHost()
  const every = poll ? Math.max(poll, 15_000) : false
  const chats = useQuery({ queryKey: key('chats'), queryFn: api.chats, refetchInterval: every, retry: false })
  const friends = useQuery({ queryKey: key('friends'), queryFn: api.friends, refetchInterval: every, retry: false })
  const notes = useQuery({ queryKey: key('notifications'), queryFn: api.notifications, refetchInterval: every, retry: false })
  return {
    chats: chats.data?.filter((c) => c.unread > 0).length ?? 0,
    requests: friends.data?.incoming.length ?? 0,
    // Une demande d'ami est déjà comptée avec les demandes
    notifications: notes.data?.items.filter((n) => !n.read && n.kind !== 'friend_request').length ?? 0,
  }
}

export function ChatList({ active, onOpen }: { active?: string; onOpen: (chatId: string) => void }) {
  const { api, key, poll } = useChatHost()
  const me = useSocialMe()
  const chats = useQuery({ queryKey: key('chats'), queryFn: api.chats, refetchInterval: poll || false })
  if (chats.isPending) return Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="mb-2 h-16 rounded-[10px]" />)
  if (chats.isError && !chats.data) return <LoadFailed className="p-4" text="Tes conversations ne se chargent pas." retry={() => void chats.refetch()} />
  if (!chats.data?.length) return <p className="p-4 text-[14px] text-muted">Aucune conversation. Écris à un ami avec le bouton « Nouveau message ».</p>
  return chats.data.map((c) => <ChatItem key={c.id} chat={c} meId={me.data?.id} active={c.id === active} onOpen={() => onOpen(c.id)} />)
}

export function ChatItem({ chat, meId, active, onOpen }: { chat: ChatSummary; meId?: string; active: boolean; onOpen: () => void }) {
  const { chatHref, live } = useChatHost()
  const typing = live.useTyping(chat.id).some((id) => id !== meId)
  const others = chat.members.filter((m) => m.id !== meId && m.relation !== 'self')
  const open = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    onOpen()
  }
  return (
    <a
      href={chatHref(chat.id)}
      onClick={open}
      aria-current={active ? 'page' : undefined}
      className={cx('flex items-center gap-3 rounded-[10px] px-2.5 py-2.5 transition-colors', active ? 'bg-glass-strong' : 'hover:bg-glass')}
    >
      <ChatAvatar chat={chat} meId={meId} size={44} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cx('flex-1 truncate text-[15px]', chat.unread ? 'font-extrabold' : 'font-bold')}>{chat.title}</span>
          {chat.last && <span className="shrink-0 text-[12px] text-faint">{shortTime(chat.last.createdAt)}</span>}
        </span>
        <span className="flex items-center gap-2">
          <span className={cx('flex-1 truncate text-[13px]', chat.unread ? 'text-text' : 'text-muted')}>
            {typing ? <i className="text-accent">écrit…</i> : chat.last ? messagePreview(chat.last, meId, others) : 'Nouvelle conversation'}
          </span>
          {chat.unread > 0 && (
            <span className="grid h-5 min-w-5 place-items-center rounded-[8px] bg-accent px-1 text-[11px] font-extrabold text-accent-ink">
              {chat.unread > 99 ? '99+' : chat.unread}
            </span>
          )}
        </span>
      </span>
    </a>
  )
}

/** Nouveau message : un ami (message privé) ou plusieurs (groupe, avec un nom facultatif) */
export function NewChatDialog({ onClose, onOpen }: { onClose: () => void; onOpen: (chatId: string) => void }) {
  const { api, key, toast } = useChatHost()
  const qc = useQueryClient()
  useOverlay(true, onClose)
  const friends = useQuery({ queryKey: key('friends'), queryFn: api.friends })
  const [picked, setPicked] = useState<string[]>([])
  const [filter, setFilter] = useState('')
  const [title, setTitle] = useState('')
  const list = useMemo(() => {
    const f = filter.trim().toLowerCase()
    return (friends.data?.friends ?? []).filter((p) => !f || p.name.toLowerCase().includes(f) || p.handle.includes(f))
  }, [friends.data, filter])
  const create = useMutation({
    mutationFn: () => api.openChat(picked, picked.length > 1 ? title.trim() || undefined : undefined),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: key('chats') })
      onClose()
      onOpen(c.id)
    },
    onError: () => toast('Impossible de créer la conversation'),
  })
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  return createPortal(
    <div className="fixed inset-0 z-[115] grid place-items-center bg-bg/60 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        data-over-sheet
        aria-label="Nouveau message"
        className="glass-float flex max-h-[80dvh] w-full max-w-[440px] flex-col rounded-[10px] p-5"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onClose())}
      >
        <div className="mb-3 flex items-center">
          <h2 className="flex-1 font-display text-[22px] font-bold">Nouveau message</h2>
          <button type="button" aria-label="Fermer" onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full hover:bg-glass-strong">
            <X size={18} />
          </button>
        </div>
        <label className="relative mb-3 block">
          <Search size={16} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" />
          <input
            autoFocus
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Chercher un ami…"
            aria-label="Chercher un ami"
            className="h-11 w-full rounded-[8px] border border-line-strong bg-transparent pr-4 pl-10 outline-none focus:border-text/50"
          />
        </label>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {!friends.data?.friends.length && <p className="p-2 text-[14px] text-muted">Ajoute d’abord des amis pour leur écrire.</p>}
          {list.map((p) => (
            <button key={p.id} type="button" onClick={() => toggle(p.id)} aria-pressed={picked.includes(p.id)} className="flex w-full items-center gap-3 rounded-[10px] px-2 py-2 text-left hover:bg-glass">
              <PersonAvatar person={p} size={38} />
              <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
              <span className={cx('grid h-6 w-6 place-items-center rounded-full border-2', picked.includes(p.id) ? 'border-accent bg-accent text-accent-ink' : 'border-line-strong')}>
                {picked.includes(p.id) && <Check size={14} />}
              </span>
            </button>
          ))}
        </div>
        {picked.length > 1 && (
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value.slice(0, 60))}
            placeholder="Nom du groupe (facultatif)"
            aria-label="Nom du groupe"
            className="mt-3 h-11 rounded-[8px] border border-line-strong bg-transparent px-4 outline-none focus:border-text/50"
          />
        )}
        <PillButton primary className="mt-4 h-11 justify-center" disabled={!picked.length || create.isPending} onClick={() => create.mutate()}>
          {picked.length > 1 ? `Créer le groupe (${picked.length + 1})` : 'Écrire'}
        </PillButton>
      </div>
    </div>,
    document.body,
  )
}

/** Amis : ajout par pseudo, demandes, en ligne et hors ligne, notifications, blocages et confidentialité */
export function FriendsList({ onWrite }: { onWrite: (chatId: string) => void }) {
  const { api, key, toast, poll, live, friendsTop, notice } = useChatHost()
  const qc = useQueryClient()
  const me = useSocialMe().data
  const friends = useQuery({ queryKey: key('friends'), queryFn: api.friends, refetchInterval: poll ? poll * 3 : false })
  const notes = useQuery({ queryKey: key('notifications'), queryFn: api.notifications })
  const [handle, setHandle] = useState('')
  const refresh = () => qc.invalidateQueries({ queryKey: key() })
  const fail = (text: string) => (e: unknown) => toast(e instanceof ChatError ? e.message : text)
  const add = useMutation({
    mutationFn: () => api.addFriend(handle.trim().replace(/^@/, '')),
    onSuccess: () => (setHandle(''), toast('Demande envoyée'), refresh()),
    onError: (e) => toast(e instanceof ChatError && e.status === 404 ? 'Personne avec ce pseudo.' : e instanceof ChatError ? e.message : 'Demande impossible'),
  })
  const act = { onSuccess: refresh, onError: fail('Action impossible') }
  const accept = useMutation({ mutationFn: api.accept, ...act })
  const remove = useMutation({ mutationFn: api.removeFriend, ...act })
  const block = useMutation({ mutationFn: api.block, ...act })
  const unblock = useMutation({ mutationFn: api.unblock, ...act })
  const write = useMutation({ mutationFn: (id: string) => api.openChat([id]), onSuccess: (c) => (refresh(), onWrite(c.id)), onError: fail('Impossible d’écrire') })
  const setMe = useMySettings()

  // Liste à l'écran = notifications lues ; celles qui étaient neuves restent marquées jusqu'à la prochaine visite
  const unread = notes.data?.items.some((n) => !n.read)
  const { onUnread } = live
  useEffect(() => {
    if (unread) api.readNotifications().then(() => onUnread({ notifications: 0 }), () => undefined)
  }, [api, onUnread, unread])

  const d = friends.data
  if (friends.isPending) return <Skeleton className="h-40 rounded-[10px]" />
  if (friends.isError || !d) return <LoadFailed className="p-4" text="Tes amis ne se chargent pas." retry={() => void friends.refetch()} />
  const online = d.friends.filter((p) => p.presence?.status === 'online')
  const offline = d.friends.filter((p) => p.presence?.status !== 'online')
  const items = (notes.data?.items ?? []).filter((n) => n.kind !== 'friend_request').slice(0, 8)
  const row = (p: SocialPerson, compact?: boolean) => (
    <Person key={p.id} person={p} compact={compact}>
      <IconAction label={`Écrire à ${p.name}`} onClick={() => write.mutate(p.id)}>
        <Send size={15} />
      </IconAction>
      {p.relation !== 'family' && (
        <IconAction
          bare
          label={`Plus d’actions pour ${p.name}`}
          onClick={(e) =>
            buttonMenu(e.currentTarget, [
              { label: 'Retirer de mes amis', icon: <UserMinus size={15} />, onClick: () => confirm(`Retirer ${p.name} de tes amis ?`) && remove.mutate(p.id) },
              { label: 'Bloquer', icon: <Ban size={15} />, danger: true, onClick: () => confirm(`Bloquer ${p.name} ?`) && block.mutate(p.id) },
            ])
          }
        >
          <MoreHorizontal size={16} />
        </IconAction>
      )}
    </Person>
  )
  return (
    <div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (handle.trim()) add.mutate()
        }}
      >
        <input
          value={handle}
          onChange={(e) => setHandle(e.target.value.slice(0, 22))}
          placeholder="Ajouter par pseudo (@…)"
          aria-label="Pseudo de l’ami à ajouter"
          className="h-11 min-w-0 flex-1 rounded-[8px] border border-line bg-raised px-3.5 text-[14px] outline-none placeholder:text-faint focus:border-line-strong"
        />
        <button type="submit" aria-label="Envoyer la demande" title="Envoyer la demande" disabled={!handle.trim() || add.isPending} className="grid h-11 w-11 shrink-0 place-items-center rounded-[8px] bg-text text-bg disabled:opacity-40">
          <UserPlus size={17} />
        </button>
      </form>
      {friendsTop}
      <div className="mt-5">
        {d.incoming.length > 0 && (
          <SheetBlock label={`Demandes (${d.incoming.length})`}>
            {d.incoming.map((p) => (
              <Person key={p.id} person={p} compact>
                <IconAction label={`Accepter ${p.name}`} primary onClick={() => accept.mutate(p.id)}>
                  <Check size={16} />
                </IconAction>
                <IconAction label={`Refuser ${p.name}`} onClick={() => remove.mutate(p.id)}>
                  <X size={16} />
                </IconAction>
              </Person>
            ))}
          </SheetBlock>
        )}
        <SheetBlock label={`En ligne (${online.length})`}>
          {online.length ? online.map((p) => row(p)) : <p className="py-2 text-[14px] text-muted">{d.friends.length ? 'Personne pour l’instant.' : 'Pas encore d’amis : ajoute-les par leur pseudo.'}</p>}
        </SheetBlock>
        {offline.length > 0 && <SheetBlock label={`Hors ligne (${offline.length})`}>{offline.map((p) => row(p, true))}</SheetBlock>}
        {items.length > 0 && (
          <SheetBlock label="Notifications" icon={<Bell size={12} />}>
            {items.map((n) => (
              <Notice key={n.id} n={n} text={notice?.(n) ?? notificationLabel(n)} />
            ))}
          </SheetBlock>
        )}
        {d.outgoing.length > 0 && (
          <SheetBlock label="En attente">
            {d.outgoing.map((p) => (
              <Person key={p.id} person={p} compact>
                <IconAction label={`Annuler la demande à ${p.name}`} onClick={() => remove.mutate(p.id)}>
                  <X size={16} />
                </IconAction>
              </Person>
            ))}
          </SheetBlock>
        )}
        {d.blocked.length > 0 && (
          <SheetBlock label="Bloqués">
            {d.blocked.map((p) => (
              <Person key={p.id} person={p} compact>
                <IconAction label={`Débloquer ${p.name}`} onClick={() => unblock.mutate(p.id)}>
                  <Undo2 size={15} />
                </IconAction>
              </Person>
            ))}
          </SheetBlock>
        )}
        {me && (
          <SheetBlock label="Confidentialité">
            <SheetToggle on={me.discoverable} onChange={(v) => setMe({ discoverable: v })} icon={<Search size={16} />} label="Trouvable par pseudo" hint="Les autres peuvent te chercher pour t’ajouter." />
          </SheetBlock>
        )}
      </div>
    </div>
  )
}

/** Change un de mes réglages sociaux (invisible, activité partagée, trouvable) */
export function useMySettings() {
  const { api, key, toast, live } = useChatHost()
  const qc = useQueryClient()
  const m = useMutation({
    mutationFn: api.updateMe,
    onSuccess: (me: SocialMe) => {
      qc.setQueryData(key('me'), me)
      live.onMe?.(me)
    },
    onError: () => toast('Réglage non enregistré'),
  })
  return m.mutate
}

/** Statut et partage, à poser dans l'onglet « Moi » du volet */
export function MyPresence() {
  const me = useSocialMe().data
  const set = useMySettings()
  return me ? <SheetPresence me={me} onChange={set} /> : null
}

const ACTIVITY_ICON = { video: Clapperboard, live: Tv, music: Music2 } as const

function Person({ person, compact, children }: { person: SocialPerson; compact?: boolean; children: ReactNode }) {
  const { app, transport, live, personHref, navigate } = useChatHost()
  const presence = live.usePresence(person)
  const href = personHref?.(person)
  const line = presence ? presenceText(presence) : person.bio
  // L'activité mène à sa page, dans l'app qui l'annonce
  const activity = presence?.activity
  const page = transport.owner === app && activity?.href && /^\/(?!\/)/.test(activity.href) ? activity.href : undefined
  const Icon = activity && ACTIVITY_ICON[activity.kind]
  const follow = (to: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    navigate(to)
  }
  const said = (
    <>
      {Icon && <Icon size={13} className="shrink-0 text-accent" aria-hidden />}
      <span className="truncate">{line}</span>
    </>
  )
  const lineClass = cx('flex min-w-0 items-center gap-1.5 text-[13px]', activity ? 'text-text/85' : 'text-muted')
  return (
    <div className={cx('flex items-center gap-3', compact ? 'py-1.5' : 'py-2')}>
      <PersonAvatar person={person} presence={presence} size={compact ? 38 : 44} />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1.5 text-[15px] font-bold">
          {href ? (
            <a
              href={href}
              className="truncate hover:underline"
              onClick={follow(href)}
            >
              {person.name}
            </a>
          ) : (
            <span className="truncate">{person.name}</span>
          )}
          {person.admin && <AdminBadge />}
          <span className="truncate text-[13px] font-normal text-faint">@{person.handle}</span>
          {person.relation === 'family' && <span className="shrink-0 text-[11px] font-semibold text-muted">· ton compte</span>}
        </p>
        {line &&
          (page ? (
            <a href={page} onClick={follow(page)} className={cx(lineClass, 'hover:text-text')}>
              {said}
            </a>
          ) : (
            <p className={lineClass}>{said}</p>
          ))}
      </div>
      <span className="flex shrink-0 items-center gap-1">{children}</span>
    </div>
  )
}

function Notice({ n, text }: { n: SocialNotification; text: string }) {
  const { app, transport, navigate } = useChatHost()
  // Les adresses d'une notification sont celles de l'app principale du canal
  const href = transport.owner === app && typeof n.data.href === 'string' && /^\/(?!\/)/.test(n.data.href) ? n.data.href : undefined
  const body = (
    <>
      {n.actor ? <PersonAvatar person={n.actor} size={34} /> : <Bell size={18} className="m-2 shrink-0 text-muted" />}
      <span className="min-w-0 flex-1">
        <span className={cx('block text-[14px] leading-snug', !n.read && 'font-bold')}>{text}</span>
        <span className="text-[12px] text-faint">{shortTime(n.createdAt)}</span>
      </span>
      {!n.read && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-accent" />}
    </>
  )
  const cls = 'flex w-full items-center gap-3 rounded-[10px] px-1 py-2 text-left'
  return href ? (
    <button type="button" onClick={() => navigate(href)} className={cx(cls, 'hover:bg-raised')}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

function IconAction({ label, primary, bare, className, onClick, children }: { label: string; primary?: boolean; bare?: boolean; className?: string; onClick: (e: MouseEvent<HTMLButtonElement>) => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors', primary ? 'bg-accent text-accent-ink hover:brightness-105' : bare ? 'text-muted hover:bg-glass-strong hover:text-text' : 'border border-line-strong hover:bg-glass-strong', className)}
    >
      {children}
    </button>
  )
}
