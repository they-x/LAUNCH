// Menu de la suite (référence : DISTRACT). Panneau flottant à gauche : logo et lanceur, recherche, sections de l'app,
// personne en bas. Il se replie en rail d'icônes (M) ; sur téléphone, barre du haut et le même panneau en tiroir.
// Sans routeur : l'app donne son composant de lien.
import { ChevronsLeft, ChevronsRight, Menu, Search, X } from 'lucide-react'
import { createContext, useContext, useEffect, useRef, type ComponentType, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import type { ActiveApp, AppId } from '../apps'
import { cx } from '../cx'
import { keys } from '../keys'
import { useOverlay } from '../overlay'
import { SuiteMenu } from '../SuiteMenu'

export interface SuiteLinkProps {
  to: string
  className?: string
  title?: string
  children?: ReactNode
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void
  onContextMenu?: (e: MouseEvent<HTMLAnchorElement>) => void
  'aria-label'?: string
  'aria-current'?: 'page' | undefined
}
type LinkComponent = ComponentType<SuiteLinkProps>

const NavCtx = createContext<{ Link: LinkComponent; expanded: boolean }>({
  Link: ({ to, ...p }) => <a href={to} {...p} />,
  expanded: true,
})
export const useSuiteNav = () => useContext(NavCtx)

/** Largeurs du panneau : rail d'icônes, déplié */
export const NAV_RAIL = 76
export const NAV_OPEN = 268
const GAP = 12

export interface SuiteNavPerson {
  name: string
  /** Avatar de l'app (photo, couleur du profil), à la taille demandée */
  avatar: (size: number) => ReactNode
  /** À côté du nom (badge d'administrateur) */
  mark?: ReactNode
  /** Sous le nom : « Amis · messages », ou « Compte » sans messagerie */
  line: string
  /** Nouveautés : demandes d'ami, messages et notifications non lus */
  badge: number
  open: boolean
  onOpen: () => void
  onContextMenu?: (e: MouseEvent) => void
}

export interface SuiteNavProps {
  here: AppId
  apps: ActiveApp[] | undefined
  /** Nom de l'app, tel qu'il s'écrit */
  name: string
  symbol: (size: number) => ReactNode
  wordmark: (height: number) => ReactNode
  /** Gélule de version sous le logotype */
  version?: ReactNode
  Link: LinkComponent
  expanded: boolean
  onExpanded: (v: boolean) => void
  drawer: boolean
  onDrawer: (v: boolean) => void
  onSearch: () => void
  /** À côté de la recherche (« Créer ») */
  action?: ReactNode
  /** Sous la recherche, panneau déplié (reprise de lecture) */
  below?: ReactNode
  /** Dans la barre du téléphone, avant la recherche */
  mobileAction?: ReactNode
  person?: SuiteNavPerson
  /** Bas du panneau, au-dessus de la personne */
  footer?: ReactNode
  /** Clic droit dans le vide du panneau */
  onContextMenu?: (e: MouseEvent) => void
  /** Écran sans menu : rien n'est affiché ni réservé */
  hidden?: boolean
  children: ReactNode
}

export function SuiteNav(p: SuiteNavProps) {
  const { expanded, hidden, drawer, onDrawer } = p
  // Largeur réservée au panneau (écart compris), publiée pour la mise en page de l'app
  useEffect(() => {
    const root = document.documentElement
    const mq = matchMedia('(min-width: 768px)')
    const apply = () => root.style.setProperty('--nav-w', !mq.matches || hidden ? '0px' : `${(expanded ? NAV_OPEN : NAV_RAIL) + GAP}px`)
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [expanded, hidden])
  useOverlay(drawer, () => onDrawer(false))
  useEffect(() => {
    if (!drawer) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onDrawer(false)
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [drawer, onDrawer])

  if (hidden) return null
  return (
    <>
      <aside
        aria-label="Navigation"
        className="no-print fixed z-[95] hidden flex-col rounded-[10px] border border-line bg-nav transition-[width] duration-300 ease-smooth md:flex"
        style={{ left: GAP, top: GAP, bottom: GAP, width: expanded ? NAV_OPEN : NAV_RAIL }}
      >
        <NavCtx.Provider value={{ Link: p.Link, expanded }}>
          <Panel {...p} />
        </NavCtx.Provider>
      </aside>
      <NavCtx.Provider value={{ Link: p.Link, expanded: true }}>
        <MobileBar {...p} />
        {drawer && (
          <>
            <div className="suite-scrim fixed inset-0 z-[96] bg-black/70 md:hidden" onClick={() => onDrawer(false)} />
            <aside
              aria-label="Navigation"
              className="suite-drawer fixed top-2 bottom-2 left-2 z-[97] flex w-[min(300px,86vw)] flex-col rounded-[10px] border border-line bg-nav md:hidden"
              onClick={(e) => (e.target as Element).closest('a') && onDrawer(false)}
            >
              <Panel {...p} expanded inDrawer />
            </aside>
          </>
        )}
      </NavCtx.Provider>
    </>
  )
}

const RoundButton = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line hover:border-line-strong">
    {children}
  </button>
)

const personLabel = (q: SuiteNavPerson) => `${q.name}, ${q.line.toLowerCase().replace(' · ', ' et ')}${q.badge ? ` (${q.badge} nouveautés)` : ''}`

function MobileBar({ name, symbol, wordmark, version, onDrawer, onSearch, mobileAction, person, Link }: SuiteNavProps) {
  return (
    <header className="no-print fixed inset-x-0 top-0 z-[90] flex h-[60px] items-center gap-2.5 border-b border-line bg-bg/90 px-4 md:hidden">
      <RoundButton label="Ouvrir la navigation" onClick={() => onDrawer(true)}>
        <Menu size={19} strokeWidth={1.8} />
      </RoundButton>
      <Link to="/" aria-label={`${name}, accueil`} className="flex min-w-0 flex-1 items-center gap-2.5">
        {symbol(32)}
        <span className="flex min-w-0 flex-col items-start gap-1 overflow-hidden">
          {wordmark(13)}
          {version}
        </span>
      </Link>
      {mobileAction}
      <RoundButton label="Rechercher" onClick={onSearch}>
        <Search size={18} strokeWidth={1.8} />
      </RoundButton>
      {person && (
        <button type="button" aria-label={personLabel(person)} onClick={person.onOpen} className="relative shrink-0">
          {person.avatar(40)}
          {person.badge > 0 && <span aria-hidden className="absolute -top-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-bg bg-accent" />}
        </button>
      )}
    </header>
  )
}

function Panel({ here, apps, name, symbol, wordmark, version, Link, expanded, onExpanded, onDrawer, onSearch, action, below, person, footer, onContextMenu, children, inDrawer }: SuiteNavProps & { inDrawer?: boolean }) {
  const fold = expanded ? 'Replier le menu (M)' : 'Déplier le menu (M)'
  return (
    <>
      <div className={cx('flex shrink-0 items-center gap-3 pt-5 pb-4', expanded ? 'pr-3 pl-5' : 'flex-col')}>
        <Link to="/" aria-label={`${name}, accueil`} className="flex min-w-0 items-center gap-3 select-none">
          {symbol(expanded ? 36 : 40)}
          {expanded && (
            <span className="flex min-w-0 flex-col items-start gap-1.5 overflow-hidden">
              {wordmark(15)}
              {version}
            </span>
          )}
        </Link>
        <div className={cx('flex shrink-0 items-center gap-0.5', expanded ? 'ml-auto' : 'flex-col')}>
          <SuiteMenu here={here} apps={apps} />
          {inDrawer ? (
            <button type="button" aria-label="Fermer" title="Fermer" onClick={() => onDrawer(false)} className="grid h-9 w-9 place-items-center rounded-full border border-line">
              <X size={17} strokeWidth={1.8} />
            </button>
          ) : (
            <button type="button" aria-label={fold} title={fold} onClick={() => onExpanded(!expanded)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-raised hover:text-text">
              {expanded ? <ChevronsLeft size={17} strokeWidth={1.8} /> : <ChevronsRight size={17} strokeWidth={1.8} />}
            </button>
          )}
        </div>
      </div>

      {/* Dans le tiroir, la recherche est déjà dans la barre du téléphone */}
      {(!inDrawer || action) && (
        <div className={cx('shrink-0 pb-3', expanded ? 'px-3' : 'px-[14px]')}>
          <div className={cx('flex gap-2', !expanded && 'flex-col')}>
            {!inDrawer && (
              <button
                type="button"
                onClick={onSearch}
                aria-label="Rechercher"
                title={expanded ? undefined : `Rechercher (${keys('⌘K')})`}
                className={cx(
                  'flex h-11 min-w-0 items-center gap-3 rounded-[8px] border border-line bg-raised text-[13px] text-faint transition-colors hover:border-line-strong',
                  expanded ? 'flex-1 px-3.5' : 'justify-center',
                )}
              >
                <Search size={17} strokeWidth={1.8} aria-hidden className="shrink-0" />
                {expanded && (
                  <>
                    <span className="flex-1 truncate text-left">Rechercher</span>
                    <kbd className="mono-label shrink-0 rounded-md border border-line px-1.5 text-[10px] tracking-normal">{keys('⌘K')}</kbd>
                  </>
                )}
              </button>
            )}
            {action}
          </div>
          {expanded && !inDrawer && below}
        </div>
      )}

      {/* Replié : rien ne défile, pour laisser sortir les volets des modules */}
      <nav aria-label="Sections" onContextMenu={onContextMenu} className={cx('min-h-0 flex-1 pb-3', expanded ? 'no-scrollbar overflow-y-auto px-3' : 'px-[14px]')}>
        {children}
      </nav>
      {footer}

      {person && !inDrawer && (
        <button
          type="button"
          onClick={person.onOpen}
          onContextMenu={person.onContextMenu}
          aria-expanded={person.open}
          aria-label={personLabel(person)}
          title={expanded ? undefined : person.name}
          className={cx(
            'relative mb-3 flex shrink-0 items-center gap-3 rounded-[10px] border text-left transition-colors',
            person.open ? 'border-text bg-raised' : 'border-line hover:border-line-strong',
            expanded ? 'mx-3 p-2' : 'mx-[14px] justify-center p-1.5',
          )}
        >
          {person.avatar(expanded ? 36 : 34)}
          {expanded && (
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[14px] font-semibold">
                <span className="truncate">{person.name}</span>
                {person.mark}
              </span>
              <span className="mono-label block truncate text-[10px] text-faint">{person.line}</span>
            </span>
          )}
          {person.badge > 0 && <NavBadge n={person.badge} className={expanded ? '' : 'absolute -top-1 -right-1'} />}
        </button>
      )}
    </>
  )
}

export const NavBadge = ({ n, className }: { n: number; className?: string }) => (
  <span className={cx('mono-label grid h-[18px] min-w-[18px] place-items-center rounded-[5px] bg-accent px-1 text-[10px] tracking-normal text-accent-ink', className)}>{n > 99 ? '99+' : n}</span>
)

/** Titre et liste d'une partie du menu ; replié, un simple trait */
export function NavGroup({ label, children }: { label: string; children: ReactNode }) {
  const { expanded } = useSuiteNav()
  return (
    <div className="mt-3 first:mt-0">
      {expanded ? <p className="mono-label px-3 pt-1 pb-2 text-[10px] text-faint">{label}</p> : <div aria-hidden className="mx-auto my-2 h-px w-6 bg-line" />}
      <ul className="grid gap-1">{children}</ul>
    </div>
  )
}

export interface NavTab {
  to: string
  label: string
  active: boolean
}
export interface NavItemProps {
  /** Page de l'entrée ; absente, `onClick` fait le travail (volet, menu) */
  to?: string
  onClick?: (e: MouseEvent<HTMLElement>) => void
  label: string
  icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string; style?: CSSProperties }>
  active: boolean
  badge?: number
  /** Onglets du module : empilés sous lui quand il est actif ; en volet au survol quand le menu est replié */
  tabs?: NavTab[]
  /** Volet du rail aligné par le bas (dernières entrées du menu) */
  up?: boolean
  onContextMenu?: (e: MouseEvent) => void
}

export function NavItem({ to, onClick, label, icon: Icon, active, badge, tabs = [], up, onContextMenu }: NavItemProps) {
  const { Link, expanded } = useSuiteNav()
  const ref = useRef<HTMLLIElement>(null)
  // Module actif amené dans la partie visible du panneau (ses onglets compris)
  useEffect(() => {
    if (!active || !expanded) return
    const t = setTimeout(() => ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 250)
    return () => clearTimeout(t)
  }, [active, expanded])
  const box = cx(
    'relative flex h-11 items-center gap-3 rounded-[8px] transition-colors duration-150',
    expanded ? 'px-3' : 'justify-center',
    active ? 'bg-text text-bg' : 'text-muted hover:bg-raised hover:text-text',
  )
  const inner = (
    <>
      <Icon size={20} strokeWidth={1.8} />
      {expanded && <span className="flex-1 truncate text-[14px] font-semibold">{label}</span>}
      {!!badge && <NavBadge n={badge} className={expanded ? '' : 'absolute top-0.5 right-0.5'} />}
      {expanded && active && !badge && <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent" />}
    </>
  )
  return (
    <li ref={ref} className="group relative">
      {to ? (
        <Link to={to} aria-label={label} aria-current={active ? 'page' : undefined} onClick={onClick} onContextMenu={onContextMenu} className={box}>
          {inner}
        </Link>
      ) : (
        <button type="button" aria-label={badge ? `${label} (${badge} non lues)` : label} aria-pressed={active} title={expanded || tabs.length ? undefined : label} onClick={onClick} onContextMenu={onContextMenu} className={cx(box, 'w-full text-left')}>
          {inner}
        </button>
      )}
      {expanded && active && tabs.length > 0 && (
        <ul className="suite-rise relative mx-1.5 -mt-1 grid gap-0.5 rounded-b-[10px] border border-t-0 border-line bg-raised px-1.5 pt-3 pb-1.5">
          {tabs.map((t) => (
            <SubTab key={t.to} t={t} />
          ))}
        </ul>
      )}
      {!expanded && (to || tabs.length > 0) && (
        <div
          className={cx(
            'pointer-events-none invisible absolute left-full z-10 pl-3 opacity-0 transition-[opacity,visibility] duration-150 group-focus-within:pointer-events-auto group-focus-within:visible group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:visible group-hover:opacity-100',
            up ? 'bottom-0' : 'top-0',
          )}
        >
          <div className="max-h-[calc(100dvh-32px)] min-w-[200px] overflow-y-auto rounded-[10px] border border-line bg-nav p-1.5">
            <p className="mono-label px-3 pt-2 pb-1.5 text-[10px] text-faint">{label}</p>
            <ul className="grid gap-0.5">
              {(tabs.length ? tabs : [{ to: to!, label: 'Ouvrir', active }]).map((t) => (
                <SubTab key={t.to} t={t} />
              ))}
            </ul>
          </div>
        </div>
      )}
    </li>
  )
}

function SubTab({ t }: { t: NavTab }) {
  const { Link } = useSuiteNav()
  return (
    <li>
      <Link
        to={t.to}
        aria-current={t.active ? 'page' : undefined}
        className={cx('flex h-9 items-center gap-2.5 rounded-[8px] px-3 text-[13px] transition-colors', t.active ? 'font-semibold text-text' : 'text-muted hover:bg-white/[0.04] hover:text-text')}
      >
        <span aria-hidden className={cx('h-1.5 w-1.5 shrink-0 rounded-full', t.active ? 'bg-accent' : 'bg-text/20')} />
        <span className="truncate">{t.label}</span>
      </Link>
    </li>
  )
}
