// Cadre de la recherche, le même dans chaque app : voile, champ, fermeture (Échap, clic à côté, Retour au doigt).
// L'app fournit ses résultats ; `wide` pour une recherche en vignettes (DISTRACT).
import { Search, X } from 'lucide-react'
import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cx } from './cx'
import { useOverlay } from './overlay'

export interface SearchFrameProps {
  value: string
  onChange: (v: string) => void
  onClose: () => void
  placeholder: string
  /** Touches propres à l'app (flèches, Entrée) ; Échap est déjà traité */
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void
  /** Collage reconnu par l'app (lien YouTube) */
  onPaste?: (e: ClipboardEvent<HTMLInputElement>) => void
  /** Boutons à droite du champ, avant « Fermer » */
  actions?: ReactNode
  /** Ligne sous le champ (filtres) */
  filters?: ReactNode
  wide?: boolean
  children: ReactNode
}

export function SearchFrame({ value, onChange, onClose, placeholder, onKeyDown, onPaste, actions, filters, wide, children }: SearchFrameProps) {
  const input = useRef<HTMLInputElement>(null)
  useOverlay(true, onClose)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    input.current?.focus()
    input.current?.select()
    return () => before?.focus?.({ preventScroll: true })
  }, [])
  return createPortal(
    <div
      className="suite-scrim fixed inset-0 z-[110] flex items-start justify-center px-4 pt-[10vh] pb-6 max-md:px-2 max-md:pt-2"
      style={{ background: 'var(--scrim)' }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.stopPropagation()
        if (value) onChange('')
        else onClose()
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Rechercher" className={cx('glass-float flex max-h-full w-full flex-col overflow-hidden rounded-[10px]', wide ? 'max-w-[1080px]' : 'max-w-[640px]')}>
        <div className="flex shrink-0 items-center gap-3 border-b border-line pr-2 pl-4">
          <Search size={17} strokeWidth={1.8} className="shrink-0 text-faint" aria-hidden />
          <input
            ref={input}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            placeholder={placeholder}
            aria-label="Rechercher"
            autoComplete="off"
            spellCheck={false}
            className="h-14 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint"
          />
          {actions}
          <button type="button" aria-label="Fermer" title="Fermer" onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted hover:bg-glass-strong hover:text-text">
            <X size={17} strokeWidth={1.8} />
          </button>
        </div>
        {filters && <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto border-b border-line px-4 py-3">{filters}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>,
    document.body,
  )
}
