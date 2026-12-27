// Volet du compte, ouvert par la personne en bas du menu, à côté de lui (plein écran sur téléphone).
// Moi : identité, statut, raccourcis, déconnexion. Amis et Messages : la messagerie commune, sans quitter la page.
import { EyeOff, LogOut, Radio, X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../cx'
import { useOverlay } from '../overlay'
import type { SocialMe } from '../types'
import { useSuiteNav, type SuiteLinkProps } from './SuiteNav'
import type { ComponentType } from 'react'

export type SheetTab = 'me' | 'friends' | 'messages'
const TABS: { id: SheetTab; label: string }[] = [
  { id: 'me', label: 'Moi' },
  { id: 'friends', label: 'Amis' },
  { id: 'messages', label: 'Messages' },
]

export interface AccountSheetProps {
  tab: SheetTab | null
  onTab: (t: SheetTab | null) => void
  /** Sans messagerie (pas de droit, ou CONNECT.) : l'onglet « Moi » seul */
  social: boolean
  badges?: Partial<Record<SheetTab, number>>
  me: ReactNode
  friends?: ReactNode
  messages?: ReactNode
}

export function AccountSheet({ tab, onTab, social, badges = {}, me, friends, messages }: AccountSheetProps) {
  const open = !!tab
  useOverlay(open, () => onTab(null))
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      // Un menu ou un dialogue ouvert par-dessus se ferme d'abord
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[data-context-menu], [role="dialog"][data-over-sheet]')) onTab(null)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, onTab])
  if (!tab) return null
  const shown = social ? tab : 'me'
  return createPortal(
    <>
      <div className="suite-scrim fixed inset-0 z-[93] bg-black/50" onClick={() => onTab(null)} />
      <aside
        role="dialog"
        aria-label={social ? 'Profil, amis et messages' : 'Compte'}
        className="suite-sheet-side fixed z-[98] flex flex-col overflow-hidden border border-line bg-nav max-md:inset-0 max-md:border-0 md:top-3 md:bottom-3 md:left-[calc(var(--nav-w)+12px)] md:w-[400px] md:rounded-[10px]"
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-line p-3">
          {social ? (
            <div role="tablist" className="flex flex-1 gap-1 rounded-[8px] border border-line p-1">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  type="button"
                  aria-selected={shown === t.id}
                  onClick={() => onTab(t.id)}
                  className={cx('mono-label relative flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[6px] text-[11px] transition-colors', shown === t.id ? 'bg-text text-bg' : 'text-muted hover:text-text')}
                >
                  {t.label}
                  {!!badges[t.id] && <span aria-label={`${badges[t.id]} non lus`} className="h-1.5 w-1.5 rounded-full bg-accent" />}
                </button>
              ))}
            </div>
          ) : (
            <p className="mono-label flex-1 px-2 text-[11px] text-muted">Compte</p>
          )}
          <button type="button" aria-label="Fermer" title="Fermer" onClick={() => onTab(null)} className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line hover:border-line-strong">
            <X size={17} strokeWidth={1.8} />
          </button>
        </div>
        <div className={cx('min-h-0 flex-1', shown !== 'messages' && 'overflow-y-auto p-4')}>{shown === 'me' ? me : shown === 'friends' ? friends : messages}</div>
      </aside>
    </>,
    document.body,
  )
}

/** Carte d'identité en tête de « Moi » */
export function SheetIdentity({ avatar, name, mark, line }: { avatar: ReactNode; name: string; mark?: ReactNode; line?: string }) {
  return (
    <div className="flex items-center gap-4 rounded-[10px] border border-line p-4">
      {avatar}
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-display text-[24px] leading-tight uppercase">
          <span className="truncate">{name}</span>
          {mark}
        </p>
        {line && <p className="truncate font-mono text-[11px] text-faint">{line}</p>}
      </div>
    </div>
  )
}

export function SheetBlock({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-5 first:mt-0">
      <h3 className="mono-label mb-2 flex items-center gap-1.5 text-[10px] text-faint">
        {icon}
        {label}
      </h3>
      {children}
    </section>
  )
}

export function SheetToggle({ on, onChange, icon, label, hint }: { on: boolean; onChange: (v: boolean) => void; icon: ReactNode; label: string; hint: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-3 rounded-[8px] p-2 text-left hover:bg-raised">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-line">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold">{label}</span>
        <span className="block text-[12px] text-muted">{hint}</span>
      </span>
      <span aria-hidden className={cx('relative h-6 w-11 shrink-0 rounded-full border transition-colors', on ? 'border-accent bg-accent' : 'border-line-strong bg-transparent')}>
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full transition-[left]', on ? 'left-[22px] bg-accent-ink' : 'left-0.5 bg-text')} />
      </span>
    </button>
  )
}

/** Statut et partage d'activité, les deux mêmes réglages partout */
export function SheetPresence({ me, onChange }: { me: SocialMe; onChange: (p: Partial<Pick<SocialMe, 'invisible' | 'shareActivity'>>) => void }) {
  return (
    <SheetBlock label="Visible par tes amis">
      <SheetToggle
        on={!me.invisible}
        onChange={(v) => onChange({ invisible: !v })}
        icon={me.invisible ? <EyeOff size={16} /> : <span className="h-2 w-2 rounded-full bg-online" />}
        label={me.invisible ? 'Invisible' : 'En ligne'}
        hint={me.invisible ? 'Tes amis te voient hors ligne.' : 'Tes amis voient que tu es là.'}
      />
      <SheetToggle
        on={me.shareActivity}
        onChange={(v) => onChange({ shareActivity: v })}
        icon={<Radio size={16} />}
        label="Partager mon activité"
        hint="Ce que tu regardes et écoutes apparaît chez tes amis."
      />
    </SheetBlock>
  )
}

export const SheetShortcuts = ({ children }: { children: ReactNode }) => (
  <SheetBlock label="Raccourcis">
    <div className="grid grid-cols-2 gap-2">{children}</div>
  </SheetBlock>
)

const shortcutClass = 'flex h-12 items-center gap-2.5 rounded-[8px] border border-line px-3 text-left text-[14px] font-semibold transition-colors hover:border-line-strong'

/** Raccourci vers une page (`to`), une autre app (`href`) ou une action */
export function SheetShortcut({ to, href, icon, label, onClick, Link: Given }: { to?: string; href?: string; icon: ReactNode; label: string; onClick?: () => void; Link?: ComponentType<SuiteLinkProps> }) {
  const { Link: Inherited } = useSuiteNav()
  const Link = Given ?? Inherited
  const body = (
    <>
      <span className="shrink-0 text-muted">{icon}</span>
      <span className="min-w-0 truncate">{label}</span>
    </>
  )
  if (to)
    return (
      <Link to={to} onClick={onClick} className={shortcutClass}>
        {body}
      </Link>
    )
  if (href)
    return (
      <a href={href} onClick={onClick} className={shortcutClass}>
        {body}
      </a>
    )
  return (
    <button type="button" onClick={onClick} className={shortcutClass}>
      {body}
    </button>
  )
}

/** Bas de « Moi » : actions propres à l'app, puis la déconnexion */
export function SheetActions({ children, onSignOut }: { children?: ReactNode; onSignOut: () => void }) {
  return (
    <div className="mt-5 grid auto-cols-fr grid-flow-col gap-2">
      {children}
      <button type="button" onClick={onSignOut} className="flex h-11 items-center justify-center gap-2 rounded-[8px] border border-line text-[14px] font-semibold text-muted hover:border-accent hover:text-accent">
        <LogOut size={16} /> Se déconnecter
      </button>
    </div>
  )
}
