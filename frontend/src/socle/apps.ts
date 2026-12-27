// La suite They X. : CONNECT. est la base (identité, accès, canaux), les apps s'y branchent.
// Seule liste des apps connues des clients ; CONNECT dit lesquelles sont activées pour un compte.
import connectSymbol from './brand/connect.svg'
import distractSymbol from './brand/distract.svg'
import launchSymbol from './brand/launch.svg'
import organizeSymbol from './brand/organize.svg'
import type { AppId } from './types'

export type { AppId }

export interface SuiteApp {
  id: AppId
  /** Nom affiché, avec son point final quand la marque en a un */
  name: string
  /** Ce que fait l'app, en quelques mots (lanceur) */
  tagline: string
  /** Adresse publique ; remplaçable en développement par configureSuite */
  origin: string
  /** Symbole vectoriel (trame de points) */
  symbol: string
}

/**
 * Adresse par défaut d'une app : même domaine que la page ouverte (connect.exemple.com → distract.exemple.com). Celles que
 * CONNECT. annonce (`activeSuite`) la remplacent.
 */
function sibling(id: AppId) {
  if (typeof location === 'undefined') return ''
  const { protocol, hostname, port, origin } = location
  // Adresse IP, « localhost » ou domaine nu : pas de sous-domaine voisin
  if (!/^[^.]+(\.[^.]+){2,}$/.test(hostname) || /^[\d.]+$/.test(hostname)) return origin
  return `${protocol}//${id}.${hostname.slice(hostname.indexOf('.') + 1)}${port ? ':' + port : ''}`
}

const DEFAULTS: Record<AppId, SuiteApp> = {
  connect: { id: 'connect', name: 'CONNECT.', tagline: 'Compte, accès et appareils', origin: sibling('connect'), symbol: connectSymbol },
  distract: { id: 'distract', name: 'DISTRACT', tagline: 'Films, musique, vidéos et direct', origin: sibling('distract'), symbol: distractSymbol },
  organize: { id: 'organize', name: 'ORGANIZE.', tagline: 'Notes, documents et bases', origin: sibling('organize'), symbol: organizeSymbol },
  launch: { id: 'launch', name: 'LAUNCH', tagline: 'Packs Minecraft et launchers', origin: sibling('launch'), symbol: launchSymbol },
}

let suite: Record<AppId, SuiteApp> = { ...DEFAULTS }

/** Adresses propres à un environnement (développement, essais) : `configureSuite({ organize: 'http://localhost:5173' })` */
export function configureSuite(origins: Partial<Record<AppId, string>>) {
  suite = Object.fromEntries(
    (Object.keys(DEFAULTS) as AppId[]).map((id) => [id, { ...DEFAULTS[id], origin: (origins[id] ?? DEFAULTS[id].origin).replace(/\/$/, '') }]),
  ) as Record<AppId, SuiteApp>
}

export const suiteApp = (id: AppId) => suite[id]
export const suiteApps = () => Object.values(suite)
export const isAppId = (v: unknown): v is AppId => typeof v === 'string' && Object.hasOwn(DEFAULTS, v)

/** Adresse absolue d'une page d'une app de la suite */
export function appUrl(app: AppId, path = '/') {
  return suite[app].origin + (path.startsWith('/') ? path : '/' + path)
}

/** App activée pour le compte, telle que CONNECT la décrit (GET …/apps) */
export interface ActiveApp {
  id: string
  name: string
  uri: string | null
  icon: string | null
  /** L'app partage le canal social de celle qui demande (messages communs) */
  social: boolean
}

/** Apps activées, dans l'ordre de la suite. L'adresse déclarée dans CONNECT. fait foi, y compris pour les liens entre apps */
export function activeSuite(list: ActiveApp[] | undefined) {
  for (const a of list ?? []) if (isAppId(a.id) && a.uri && /^https?:\/\//.test(a.uri)) suite[a.id] = { ...suite[a.id], origin: new URL(a.uri).origin }
  const known = suiteApps()
  return (list ?? [])
    .map((a) => {
      const app = isAppId(a.id) ? suite[a.id] : undefined
      return {
        id: a.id,
        name: app?.name ?? a.name,
        tagline: app?.tagline ?? '',
        url: app?.origin ?? a.uri ?? '',
        symbol: app?.symbol ?? a.icon ?? '',
        social: a.social,
      }
    })
    .filter((a) => /^https?:\/\//.test(a.url))
    .sort((x, y) => {
      const ix = known.findIndex((k) => k.id === x.id)
      const iy = known.findIndex((k) => k.id === y.id)
      return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy)
    })
}
