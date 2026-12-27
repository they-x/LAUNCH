// Contenus partagés : de quelle app ils viennent, où ils s'ouvrent, quelle image afficher
import { appUrl, type AppId } from '../apps'
import type { SharedMedia } from '../types'

export const KIND_LABEL: Record<SharedMedia['kind'], string> = {
  movie: 'Film',
  series: 'Série',
  episode: 'Épisode',
  album: 'Album',
  track: 'Titre',
  artist: 'Artiste',
  playlist: 'Playlist',
  channel: 'En direct',
  book: 'Livre',
  game: 'Jeu',
  party: 'Invitation',
  video: 'Vidéo',
  ytplaylist: 'Playlist vidéo',
  page: 'Page',
  database: 'Base de données',
}

/** App qui possède un contenu : celle qu'il nomme, sinon celle de son genre */
export function mediaApp(m: Pick<SharedMedia, 'kind' | 'app'>): AppId {
  if (m.app) return m.app
  return m.kind === 'page' || m.kind === 'database' ? 'organize' : 'distract'
}

/** Lien d'un contenu vu depuis l'app `here` : interne (même app) ou adresse absolue de l'autre app */
export function mediaLink(m: SharedMedia, here: AppId) {
  const app = mediaApp(m)
  const href = m.href.startsWith('/') ? m.href : '/'
  return app === here ? { app, href, external: false } : { app, href: appUrl(app, href), external: true }
}

/** Image d'un contenu : une adresse relative est servie par l'API de l'app qui le possède */
export function mediaImage(m: SharedMedia, here: AppId) {
  const src = m.imageUrl
  if (!src) return undefined
  if (/^https:\/\//.test(src)) return src
  if (!src.startsWith('/')) return undefined
  const app = mediaApp(m)
  return app === here ? src : appUrl(app, src)
}
