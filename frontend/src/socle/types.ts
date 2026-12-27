// Contrat des canaux sociaux de CONNECT. (même modèle que DISTRACT, server/channel/types.ts de CONNECT)

/** Apps de la suite (ici plutôt que dans apps.ts : un serveur peut lire ces types sans charger les logos) */
export type AppId = 'connect' | 'distract' | 'organize' | 'launch'

export type Id = string

export interface Activity {
  kind: 'video' | 'live' | 'music'
  title: string
  subtitle?: string
  imageUrl?: string
  href?: string
  startedAt: number
  paused?: boolean
  at: number
}

export interface Presence {
  status: 'online' | 'offline'
  activity?: Activity
  lastSeen?: number
}

export type SocialRelation = 'self' | 'family' | 'friend' | 'incoming' | 'outgoing' | 'blocked' | 'blocked_by' | 'none'

export interface SocialPerson {
  id: Id
  handle: string
  name: string
  /** Teinte de l'avatar sans photo (0–359) */
  color?: number
  /** Photo relative à l'API de l'app principale du canal (« /avatars/12.1700000000 ») */
  avatar?: string
  bio?: string
  relation: SocialRelation
  admin?: boolean
  presence?: Presence
}

export interface SocialMe extends SocialPerson {
  shareActivity: boolean
  discoverable: boolean
  invisible: boolean
}

export interface SocialNotification {
  id: number
  kind: string
  actor?: SocialPerson
  data: Record<string, unknown>
  createdAt: number
  read: boolean
}

export interface FriendsOverview {
  friends: SocialPerson[]
  incoming: (SocialPerson & { at: number })[]
  outgoing: (SocialPerson & { at: number })[]
  blocked: SocialPerson[]
}

/** Contenus de DISTRACT */
export type DistractKind = 'movie' | 'series' | 'episode' | 'album' | 'track' | 'artist' | 'playlist' | 'channel' | 'book' | 'game' | 'party' | 'video' | 'ytplaylist'
/** Contenus d'ORGANIZE. */
export type OrganizeKind = 'page' | 'database'

/** Contenu d'une app partagé dans un message. `href` est relatif à l'app qui le possède (`app`, déduite du genre si absente). */
export interface SharedMedia {
  kind: DistractKind | OrganizeKind
  app?: AppId
  id: string
  title: string
  subtitle?: string
  imageUrl?: string
  href: string
}

/** Pièce jointe (adresse relative à l'API du canal, membres de la conversation seulement) */
export interface ChatFile {
  id: string
  kind: 'image' | 'gif' | 'video' | 'audio' | 'file'
  name: string
  mime: string
  size: number
  width?: number
  height?: number
  path: string
}

export interface ChatReply {
  id: number
  authorId: string | null
  text: string
}

export interface ChatMessage {
  id: number
  chatId: string
  /** null : message du système (« Lucas a ajouté Maïté ») */
  authorId: string | null
  body: string
  media?: SharedMedia
  files?: ChatFile[]
  replyTo?: ChatReply
  /** Emoji → ids des profils qui ont réagi */
  reactions: Record<string, string[]>
  createdAt: number
  editedAt?: number
  deleted?: boolean
}

export interface ChatSummary {
  id: string
  kind: 'direct' | 'group' | 'support' | 'party'
  title: string
  members: SocialPerson[]
  last?: ChatMessage
  unread: number
  readBy: Record<string, number>
  createdAt: number
  ownerId?: string
}

export interface GifResults {
  enabled: boolean
  recent: (ChatFile & { chatId: string })[]
  items: { id: string; title: string; width: number; height: number }[]
}
