// Cadre des menus d'actions : flottant sous son bouton (ou à l'endroit du clic droit) sur ordinateur, feuille du bas sur
// téléphone. Toujours plus petit que l'écran : une longue liste défile à l'intérieur.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useOverlay } from '../overlay'

export function PopMenu({ label, anchor, point, view = 'main', focus = '[role=menuitem]', close, children }: {
  label: string
  anchor?: HTMLElement
  point?: { x: number; y: number }
  /** Sous-page du menu : change la hauteur, donc la place */
  view?: string
  /** Élément à mettre au point à l'ouverture (clavier) */
  focus?: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const [sheet] = useState(() => matchMedia('(max-width: 767px)').matches)
  useOverlay(true, close)

  const px = point?.x
  const py = point?.y
  useLayoutEffect(() => {
    if (sheet) return
    const h = ref.current?.offsetHeight ?? 0
    const w = ref.current?.offsetWidth ?? 260
    const left = (x: number) => Math.max(8, Math.min(x, innerWidth - w - 8))
    if (px !== undefined && py !== undefined) {
      setPos({ top: py + h > innerHeight - 8 ? Math.max(8, py - h) : py, left: left(px) })
    } else if (anchor) {
      const r = anchor.getBoundingClientRect()
      setPos({ top: r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - 6 - h) : r.bottom + 6, left: left(r.right - w) })
    }
  }, [sheet, anchor, px, py, view])

  useEffect(() => {
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node) && close()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
      anchor?.focus()
    }
    // Page qui défile sous le menu : il se ferme. Son propre défilement ne compte pas.
    const onScroll = (e: Event) => !ref.current?.contains(e.target as Node) && close()
    addEventListener('keydown', onKey, true)
    if (!sheet) {
      addEventListener('pointerdown', onDown, true)
      addEventListener('scroll', onScroll, true)
      addEventListener('resize', close)
    }
    return () => {
      removeEventListener('pointerdown', onDown, true)
      removeEventListener('keydown', onKey, true)
      removeEventListener('scroll', onScroll, true)
      removeEventListener('resize', close)
    }
  }, [sheet, anchor, close])

  useEffect(() => {
    // Au doigt, viser le champ d'une sous-page ferait surgir le clavier par-dessus la liste
    if (!sheet) ref.current?.querySelector<HTMLElement>(focus)?.focus()
  }, [sheet, focus, view])

  const menu = (
    <div
      ref={ref}
      role="menu"
      data-context-menu
      aria-label={label}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        const items = [...(ref.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])]
        const i = items.indexOf(document.activeElement as HTMLElement)
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
      }}
      className={
        sheet
          ? 'suite-sheet no-scrollbar max-h-[75dvh] w-full overflow-y-auto overscroll-contain rounded-t-[14px] border-t border-line bg-floating p-2 pb-[max(12px,env(safe-area-inset-bottom))]'
          : 'no-scrollbar fixed z-[130] max-h-[calc(100dvh-16px)] w-[260px] overflow-y-auto overscroll-contain rounded-[10px] border border-line bg-floating p-1.5'
      }
      style={sheet ? undefined : (pos ?? { visibility: 'hidden', top: 0, left: 0 })}
    >
      {children}
    </div>
  )
  return createPortal(
    sheet ? (
      <div
        className="suite-scrim fixed inset-0 z-[130] flex items-end bg-black/60"
        onClick={(e) => {
          e.stopPropagation()
          close()
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {menu}
      </div>
    ) : (
      menu
    ),
    document.body,
  )
}
