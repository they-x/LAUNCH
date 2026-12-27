import type { ChatMessage, SocialPerson } from '../types'

/** Heure (aujourd'hui), « hier », jour de la semaine, ou date */
export function shortTime(ms: number) {
  const d = new Date(ms)
  const days = Math.floor((new Date(new Date().toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000)
  if (days === 0) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  if (days === 1) return 'hier'
  if (days < 7) return d.toLocaleDateString('fr-FR', { weekday: 'short' })
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

/** Séparateur de jour dans une conversation */
export function dayLabel(ms: number) {
  const d = new Date(ms)
  const days = Math.floor((new Date(new Date().toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000)
  if (days === 0) return 'Aujourd’hui'
  if (days === 1) return 'Hier'
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })
}

export const fileSize = (n: number) =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`

const FILE_LABEL = { image: '📷 Photo', gif: 'GIF', video: '🎬 Vidéo', audio: '🎧 Son', file: '📎 Fichier' } as const

/** Contenu d'un message en une ligne */
export function snippet(m: ChatMessage) {
  if (m.deleted) return 'Message supprimé'
  const f = m.files?.[0]
  const head = m.media
    ? `📎 ${m.media.title}`
    : f
      ? (f.kind === 'file' ? `📎 ${f.name}` : FILE_LABEL[f.kind]) + (m.files!.length > 1 ? ` (${m.files!.length})` : '')
      : ''
  return [head, m.body].filter(Boolean).join(' · ')
}

/** Aperçu du dernier message dans la liste des conversations */
export function messagePreview(m: ChatMessage, meId: string | undefined, others: SocialPerson[]) {
  if (m.deleted) return 'Message supprimé'
  if (!m.authorId) return m.body
  const who = m.authorId === meId ? 'Toi : ' : others.length > 1 ? `${others.find((o) => o.id === m.authorId)?.name ?? '…'} : ` : ''
  return `${who}${snippet(m)}`
}
