// Accès au canal social d'un profil : mêmes routes dans chaque app, seul le préfixe change
// (DISTRACT : /api/social ; ORGANIZE : /api/messages/<profil>, relayé par son serveur jusqu'à CONNECT).
import { appUrl, isAppId, type AppId } from '../apps'
import type { ChatFile, ChatMessage, ChatSummary, FriendsOverview, GifResults, SharedMedia, SocialMe, SocialNotification, SocialPerson } from '../types'

export interface ChatTransport {
  /** Préfixe des routes du profil, sans barre finale */
  base: string
  /** App principale du canal (photos de profil) */
  owner: string
}

export const REACTIONS = ['❤️', '😂', '😮', '😢', '🔥', '👍', '👎', '🍿']
export const MAX_FILES = 6
export const MAX_FILE_MB = 80

export class ChatError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function call<T>(t: ChatTransport, path: string, init: { method?: string; json?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const res = await fetch(t.base + path, {
    method: init.method ?? (init.json !== undefined ? 'POST' : 'GET'),
    credentials: 'same-origin',
    redirect: 'error',
    headers: init.json !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
    signal: init.signal,
  }).catch(() => {
    throw new ChatError(0, 'offline', 'Connexion interrompue')
  })
  const text = await res.text()
  let data: unknown
  try {
    data = text ? JSON.parse(text) : undefined
  } catch {
    data = undefined
  }
  if (!res.ok) {
    const d = (data ?? {}) as { error?: string; message?: string }
    throw new ChatError(res.status, d.error ?? String(res.status), d.message ?? (res.status === 403 ? 'Discussion inaccessible' : 'Action impossible'))
  }
  return data as T
}

/** Adresse d'une pièce jointe (`f.path` commence par /social/…) */
export const fileUrl = (t: ChatTransport, f: Pick<ChatFile, 'path'>) => t.base + f.path.replace(/^\/social(?=\/)/, '')

/** Photo d'une personne, servie par l'app principale du canal ; sinon l'initiale sur sa teinte */
export function avatarUrl(t: ChatTransport, p: Pick<SocialPerson, 'avatar'>, here: AppId) {
  const a = p.avatar
  if (!a || !/^\/avatars\/\d{1,10}\.\d{1,15}$/.test(a) || !isAppId(t.owner)) return undefined
  return t.owner === here ? '/api' + a : appUrl(t.owner, '/api' + a)
}

export const chatApi = (t: ChatTransport) => ({
  me: () => call<SocialMe>(t, '/me'),
  updateMe: (patch: Partial<Pick<SocialMe, 'shareActivity' | 'discoverable' | 'invisible' | 'bio'>>) => call<SocialMe>(t, '/me', { method: 'PATCH', json: patch }),
  friends: () => call<FriendsOverview>(t, '/friends'),
  addFriend: (handle: string) => call<{ ok: boolean }>(t, '/friends', { json: { handle } }),
  accept: (id: string) => call(t, `/friends/${id}/accept`, { method: 'POST' }),
  removeFriend: (id: string) => call(t, `/friends/${id}`, { method: 'DELETE' }),
  block: (id: string) => call(t, `/blocks/${id}`, { method: 'POST' }),
  unblock: (id: string) => call(t, `/blocks/${id}`, { method: 'DELETE' }),
  notifications: () => call<{ items: SocialNotification[]; unread: number }>(t, '/notifications'),
  readNotifications: () => call(t, '/notifications/read', { json: {} }),
  chats: () => call<ChatSummary[]>(t, '/chats'),
  chat: (id: string) => call<ChatSummary>(t, `/chats/${id}`),
  openChat: (members: string[], title?: string) => call<ChatSummary>(t, '/chats', { json: { members, ...(title ? { title } : {}) } }),
  rename: (id: string, title: string) => call(t, `/chats/${id}`, { method: 'PATCH', json: { title } }),
  addMembers: (id: string, members: string[]) => call(t, `/chats/${id}/members`, { json: { members } }),
  removeMember: (id: string, member: string) => call(t, `/chats/${id}/members/${member}`, { method: 'DELETE' }),
  messages: (id: string, before?: number) => call<ChatMessage[]>(t, `/chats/${id}/messages${before ? `?before=${before}` : ''}`),
  send: (id: string, m: { body: string; media?: SharedMedia; files?: string[]; replyTo?: number }) =>
    call<ChatMessage>(t, `/chats/${id}/messages`, {
      json: { body: m.body, ...(m.media ? { media: m.media } : {}), ...(m.files?.length ? { files: m.files } : {}), ...(m.replyTo ? { replyTo: m.replyTo } : {}) },
    }),
  edit: (id: string, mid: number, body: string) => call<ChatMessage>(t, `/chats/${id}/messages/${mid}`, { method: 'PATCH', json: { body } }),
  remove: (id: string, mid: number) => call(t, `/chats/${id}/messages/${mid}`, { method: 'DELETE' }),
  react: (id: string, mid: number, emoji: string) => call(t, `/chats/${id}/messages/${mid}/reactions`, { json: { emoji } }),
  read: (id: string, lastId: number) => call<{ unreadChats?: number }>(t, `/chats/${id}/read`, { json: { lastId } }),
  gifs: (q: string) => call<GifResults>(t, `/chats/gifs?q=${encodeURIComponent(q)}`),
  gifPreview: (gif: string) => `${t.base}/chats/gifs/${encodeURIComponent(gif)}/preview`,
  addGif: (id: string, gif: string) => call<ChatFile>(t, `/chats/${id}/gif`, { json: { gif } }),
  copyFile: (id: string, from: { chatId: string; fileId: string }) => call<ChatFile>(t, `/chats/${id}/files/copy`, { json: from }),
  discard: (f: ChatFile) => call(t, f.path.replace(/^\/social(?=\/)/, ''), { method: 'DELETE' }).catch(() => undefined),
  /** Envoi d'un fichier avec sa progression ; annulable */
  upload: (id: string, file: File, progress: (ratio: number) => void, signal: AbortSignal) =>
    new Promise<ChatFile>((resolve, reject) => {
      const x = new XMLHttpRequest()
      x.open('POST', `${t.base}/chats/${id}/files`)
      x.withCredentials = true
      x.setRequestHeader('content-type', 'application/octet-stream')
      x.setRequestHeader('x-file-name', encodeURIComponent(file.name))
      x.upload.onprogress = (e) => e.lengthComputable && progress(e.loaded / e.total)
      x.onload = () => {
        let d: { message?: string; error?: string } & Partial<ChatFile> = {}
        try {
          d = JSON.parse(x.responseText)
        } catch {
          /* réponse vide */
        }
        if (x.status >= 200 && x.status < 300 && d.id) resolve(d as ChatFile)
        else reject(new ChatError(x.status, d.error ?? String(x.status), d.message ?? 'Envoi du fichier impossible'))
      }
      x.onerror = () => reject(new ChatError(0, 'offline', 'Connexion interrompue'))
      x.onabort = () => reject(new ChatError(0, 'aborted', 'Envoi annulé'))
      signal.addEventListener('abort', () => x.abort())
      x.send(file)
    }),
})

export type ChatApi = ReturnType<typeof chatApi>
