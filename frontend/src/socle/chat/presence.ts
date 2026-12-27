// Présence et notifications en mots, les mêmes dans chaque app
import type { Activity, Presence, SocialNotification } from '../types'

const ago = (ms: number) => {
  const min = Math.round((Date.now() - ms) / 60_000)
  if (min < 2) return 'à l’instant'
  if (min < 60) return `il y a ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `il y a ${h} h`
  const d = Math.round(h / 24)
  return d < 30 ? `il y a ${d} j` : new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

export function activityVerb(a: Activity) {
  if (a.kind === 'music') return a.paused ? 'Musique en pause' : 'Écoute'
  if (a.kind === 'live') return 'En direct sur'
  return a.paused ? 'En pause sur' : 'Regarde'
}

/** « Regarde Dune · S1 E3 », « Écoute Bohemian Rhapsody · Queen », « En ligne », « Vu il y a 3 h » */
export function presenceText(p?: Presence) {
  if (!p) return ''
  if (p.activity) {
    const a = p.activity
    const main = a.kind === 'live' ? (a.subtitle ?? a.title) : a.title
    const extra = a.kind === 'live' ? (a.subtitle ? a.title : undefined) : a.subtitle
    return `${activityVerb(a)} ${main}${extra ? ` · ${extra}` : ''}`
  }
  if (p.status === 'online') return 'En ligne'
  return p.lastSeen ? `Vu ${ago(p.lastSeen)}` : 'Hors ligne'
}


export function notificationLabel(n: SocialNotification) {
  const who = n.actor?.name ?? 'Quelqu’un'
  switch (n.kind) {
    case 'friend_request':
      return `${who} veut t’ajouter en ami`
    case 'friend_accepted':
      return `${who} a accepté ta demande d’ami`
    default:
      return typeof n.data.text === 'string' ? n.data.text : 'Nouvelle notification'
  }
}

