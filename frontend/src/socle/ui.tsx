// Composants communs de la suite (référence : DISTRACT, src/components/ui.tsx). Sans routeur : chaque app pose ses liens.
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react'
import { cx } from './cx'

/** Filtre ou onglet : pilule blanche quand il est actif */
export function Chip({ active, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cx(
        'h-10 shrink-0 rounded-[8px] px-[18px] text-[14px] whitespace-nowrap transition-[background-color,color,border-color] duration-150',
        active ? 'bg-text font-bold text-bg' : 'border border-line-strong font-medium text-muted hover:border-text/40 hover:text-text',
        className,
      )}
      {...p}
    >
      {children}
    </button>
  )
}

/** Étiquette : trait fin, rouge (accent) ou plein */
export function Badge({ accent, solid, className, children, style }: { accent?: boolean; solid?: boolean; className?: string; children: ReactNode; style?: CSSProperties }) {
  return (
    <span
      style={style}
      className={cx(
        'inline-flex h-7 items-center gap-1.5 rounded-[8px] px-3 text-[12px] font-bold whitespace-nowrap',
        solid ? 'bg-accent text-accent-ink' : accent ? 'border border-accent text-accent' : 'border border-line-strong text-text/85',
        className,
      )}
    >
      {children}
    </span>
  )
}

/** Surface plate à trait fin */
export function Surface({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('glass rounded-[10px]', className)}>{children}</div>
}

export function ProgressBar({ value, className, thin }: { value: number; className?: string; thin?: boolean }) {
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      className={cx('overflow-hidden rounded-full bg-track', thin ? 'h-[3px]' : 'h-1', className)}
    >
      <div className="h-full origin-left rounded-full bg-accent" style={{ transform: `scaleX(${Math.min(1, Math.max(0, value))})` }} />
    </div>
  )
}

/** Bouton d'action : rouge pour l'action principale, trait fin sinon */
export function PillButton({ primary, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex h-12 shrink-0 items-center gap-2.5 rounded-[8px] px-6 text-[15px] font-bold whitespace-nowrap transition-[transform,background-color,border-color] duration-150 active:scale-[.97] disabled:opacity-50',
        primary ? 'bg-accent text-accent-ink hover:brightness-105' : 'border border-line-strong hover:border-text/40 hover:bg-glass',
        className,
      )}
      {...p}
    >
      {children}
    </button>
  )
}

export const GhostButton = (p: ButtonHTMLAttributes<HTMLButtonElement>) => <PillButton {...p} className={cx('h-11 px-5 font-semibold', p.className)} />

/** Bouton rond à icône : nom accessible obligatoire */
export function IconButton({ label, className, children, size = 44, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: number }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'grid shrink-0 place-items-center rounded-full text-text/85 transition-[background-color,color] duration-150 hover:bg-glass-strong hover:text-text',
        className,
      )}
      style={{ width: size, height: size }}
      {...p}
    >
      {children}
    </button>
  )
}

/** Titre de section (Doto) et action à droite (« Tout voir ») */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-baseline justify-between gap-6">
      <h2 className="font-display text-[21px] font-bold">{children}</h2>
      {action}
    </div>
  )
}

/** En-tête de page : titre en capitales (Doto), actions transverses à droite */
export function PageTitle({ title, kicker, actions }: { title: string; kicker?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex min-h-[var(--orb)] flex-wrap items-center gap-x-8 gap-y-4">
      <div className="min-w-0">
        {kicker && <p className="mono-label mb-2 flex items-center gap-2 text-muted">{kicker}</p>}
        <h1 className="font-display text-[34px] leading-none uppercase max-md:text-[26px]">{title}</h1>
      </div>
      {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden className={cx('skeleton', className)} style={style} />
}

/** Liste vide ou panne : la raison, et l'action qui débloque */
export function EmptyState({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <div className="glass flex flex-wrap items-center justify-between gap-4 rounded-[10px] px-6 py-5">
      <p className="text-muted">{text}</p>
      {action}
    </div>
  )
}

/** Chargement impossible : jamais un « Chargement… » sans fin */
export function LoadFailed({ text, retry, className }: { text: string; retry: () => void; className?: string }) {
  return (
    <div className={cx('flex flex-wrap items-center gap-3', className)}>
      <p className="text-[14px] text-muted">{text}</p>
      <button type="button" onClick={retry} className="h-9 rounded-[8px] border border-line-strong px-3 text-[13px] font-semibold hover:border-text/40">
        Réessayer
      </button>
    </div>
  )
}

/** Couleurs des profils (index `color` d'une personne), comme DISTRACT */
export const PROFILE_COLORS = ['#e52222', '#f2b880', '#9fb8ff', '#f19bb4', '#c7a4ff', '#ffd76e', '#7fd4e8', '#e3a08a'] as const
export const profileColor = (i?: number) => PROFILE_COLORS[Math.abs(i ?? 0) % PROFILE_COLORS.length]

/** Avatar : photo, sinon l'initiale (Doto) sur la couleur du profil */
export function Avatar({ name, color, src, size = 44, className }: { name: string; color?: number; src?: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx('relative grid shrink-0 place-items-center overflow-hidden rounded-full font-display font-extrabold text-accent-ink', className)}
      style={{ width: size, height: size, fontSize: size * 0.42, background: profileColor(color) }}
    >
      {name.trim().charAt(0).toUpperCase()}
      {src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full object-cover"
          onError={(e) => (e.currentTarget.style.display = 'none')}
        />
      )}
    </span>
  )
}
