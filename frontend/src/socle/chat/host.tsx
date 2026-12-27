// Ce que l'app hôte fournit à la messagerie commune : son nom, l'accès au canal et ses gestes propres
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import type { AppId } from '../apps'
import type { Presence, SharedMedia, SocialMe, SocialNotification, SocialPerson } from '../types'
import { avatarUrl, chatApi, type ChatApi, type ChatTransport } from './client'

export interface ChatHostProps {
  /** App qui affiche la messagerie */
  app: AppId
  transport: ChatTransport
  /** Message bref (toast de l'app) */
  toast: (text: string) => void
  /** Ouvrir une page de l'app (lien interne, sans recharger) */
  navigate: (href: string) => void
  /** Adresse d'une conversation dans l'app (« /messages/12 ») */
  chatHref: (chatId: string) => string
  /** Sans temps réel : relecture des conversations toutes les `poll` ms (0 : l'app reçoit les événements) */
  poll: number
  /** Lecture sur place d'un titre (DISTRACT) ; absente : la carte ouvre le contenu */
  play?: (m: SharedMedia) => Promise<void>
  /** Sélecteur de contenus propres à l'app (films, pages…), affiché au-dessus de la saisie */
  contentPicker?: (p: { onPick: (m: SharedMedia) => void; onClose: () => void }) => ReactNode
  /** Libellé du bouton du sélecteur */
  contentLabel?: string
  /** Fiche d'une personne dans l'app */
  personHref?: (p: SocialPerson) => string | undefined
  /** Temps réel de l'app, quand elle en a un ; sans lui, relecture toutes les `poll` ms */
  live?: ChatLive
  /** Clé de cache des requêtes, si l'app tient déjà ce cache à jour (événements de son serveur) */
  cacheKey?: string
  /** Blocs de l'app en tête de l'onglet Amis (invitations, écoutes à plusieurs) */
  friendsTop?: ReactNode
  /** Notification propre à l'app, en mots ; absente : le texte commun */
  notice?: (n: SocialNotification) => string | undefined
}

/** Ce qu'une app en temps réel ajoute. Les `use…` sont des hooks : toujours les mêmes fonctions d'un rendu à l'autre. */
export interface ChatLive {
  /** Moi, tel que la connexion l'annonce */
  onMe?: (me: SocialMe) => void
  usePresence: (p: Pick<SocialPerson, 'id' | 'presence'>) => Presence | undefined
  /** Profils en train d'écrire dans une conversation */
  useTyping: (chatId: string) => string[]
  sendTyping: (chatId: string) => void
  /** Conversation à l'écran (pas d'alerte pour ses messages), ou aucune */
  onView: (chatId: string | null) => void
  onUnread: (n: { chats?: number; notifications?: number }) => void
}

const SILENT: ChatLive = { usePresence: (p) => p.presence, useTyping: () => NOBODY, sendTyping: () => undefined, onView: () => undefined, onUnread: () => undefined }
const NOBODY: string[] = []

interface ChatHost extends Omit<ChatHostProps, 'live'> {
  live: ChatLive
  api: ChatApi
  /** Clé de cache propre au profil (changer de profil isole les requêtes) */
  key: (...parts: unknown[]) => unknown[]
  avatar: (p: Pick<SocialPerson, 'avatar'>) => string | undefined
}

const Ctx = createContext<ChatHost | null>(null)

export function ChatHostProvider({ children, ...props }: ChatHostProps & { children: ReactNode }) {
  const { base, owner } = props.transport
  const { app, cacheKey } = props
  const tools = useMemo(() => {
    const transport = { base, owner }
    return {
      api: chatApi(transport),
      key: (...parts: unknown[]) => [...(cacheKey ? [cacheKey] : ['socle-chat', base]), ...parts],
      avatar: (p: Pick<SocialPerson, 'avatar'>) => avatarUrl(transport, p, app),
    }
  }, [base, owner, app, cacheKey])
  return <Ctx.Provider value={{ ...props, live: props.live ?? SILENT, ...tools }}>{children}</Ctx.Provider>
}

export function useChatHost() {
  const v = useContext(Ctx)
  if (!v) throw new Error('ChatHostProvider manquant')
  return v
}
