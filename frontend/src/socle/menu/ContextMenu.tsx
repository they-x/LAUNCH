// Rendu du menu contextuel de la suite (un seul hôte par app) : flottant à la souris, feuille du bas sur téléphone.
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../cx'
import { useOverlay } from '../overlay'
import { closeMenu, menuStore, tidy, type MenuAction, type OpenMenu } from './menu'

type OnError = (text: string) => void
const isAction = (i: unknown): i is MenuAction => typeof i === 'object' && i !== null && 'label' in i

/** Une action qui échoue le dit toujours */
const launch = (it: MenuAction, onError: OnError) => {
  closeMenu()
  void Promise.resolve()
    .then(() => it.onClick?.())
    .catch((e) => onError((e as Error).message || 'Action impossible'))
}

function Row({ it, active, tall }: { it: MenuAction; active?: boolean; tall?: boolean }) {
  return (
    <span
      className={cx(
        'flex w-full items-center gap-3 rounded-[6px] px-3 text-left text-[14px]',
        tall ? 'h-12' : 'h-9',
        it.danger ? 'text-danger-strong' : 'text-text/85',
        active && 'bg-glass-strong',
      )}
    >
      {it.icon !== undefined && <span className={cx('grid size-5 shrink-0 place-items-center', !it.danger && 'text-text/60')}>{it.icon}</span>}
      <span className="min-w-0 flex-1 truncate">{it.label}</span>
      {it.hint && !tall && <span className="shrink-0 font-mono text-[11px] text-faint">{it.hint}</span>}
      {it.checked && <Check size={15} className="shrink-0 text-accent" />}
      {it.items && <ChevronRight size={14} className="shrink-0 text-faint" />}
    </span>
  )
}

function List({ items: raw, at, sub, onBack, onError }: { items: OpenMenu['items']; at: OpenMenu['at'] | DOMRect; sub?: boolean; onBack?: () => void; onError: OnError }) {
  const items = tidy(raw)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const [sel, setSel] = useState(-1)
  const [open, setOpen] = useState<{ i: number; rect: DOMRect; focus: boolean } | null>(null)
  const timer = useRef(0)
  const typed = useRef({ text: '', at: 0 })

  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = ref.current!
    const W = window.innerWidth
    const H = window.innerHeight
    let left: number
    let top: number
    if (!('width' in at)) {
      left = at.x + w > W - 8 ? at.x - w : at.x
      top = at.y + h > H - 8 ? at.y - h : at.y
    } else if (sub) {
      left = at.right - 2 + w > W - 8 ? at.left - w + 2 : at.right - 2
      top = at.top - 6
    } else {
      left = at.left + w > W - 8 ? at.right - w : at.left
      top = at.bottom + 6 + h > H - 8 ? at.top - h - 6 : at.bottom + 6
    }
    setPos({ left: Math.max(8, Math.min(left, W - w - 8)), top: Math.max(8, Math.min(top, H - h - 8)) })
  }, [at, sub])
  const focused = !open?.focus
  useEffect(() => {
    if (focused) ref.current?.focus({ preventScroll: true })
  }, [focused])
  useEffect(() => () => clearTimeout(timer.current), [])

  const enter = (i: number, focus: boolean) => {
    const el = ref.current?.querySelector(`[data-i="${i}"]`)
    if (el) setOpen({ i, rect: el.getBoundingClientRect(), focus })
  }
  const run = (it: MenuAction, i: number) => {
    if (it.disabled) return
    if (it.items) return enter(i, true)
    launch(it, onError)
  }
  const step = (d: 1 | -1) => {
    const idx = items.map((it, i) => (isAction(it) && !it.disabled ? i : -1)).filter((i) => i >= 0)
    if (!idx.length) return
    const k = idx.indexOf(sel)
    setSel(k < 0 ? (d === 1 ? idx[0] : idx.at(-1)!) : idx[(k + d + idx.length) % idx.length])
  }
  return (
    <>
      <div
        ref={ref}
        role="menu"
        tabIndex={-1}
        data-popover
        data-context-menu
        className="no-scrollbar fixed z-[130] max-h-[calc(100dvh-16px)] max-w-[320px] min-w-[230px] overflow-y-auto rounded-[10px] border border-line bg-floating p-1.5 text-text outline-none select-none"
        style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
        onContextMenu={(e) => e.preventDefault()}
        onMouseDown={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          e.stopPropagation()
          const it = items[sel]
          if (e.key === 'Escape') (onBack ?? closeMenu)()
          else if (e.key === 'ArrowDown') step(1)
          else if (e.key === 'ArrowUp') step(-1)
          else if (e.key === 'Tab') step(e.shiftKey ? -1 : 1)
          else if (e.key === 'ArrowLeft') onBack?.()
          else if (e.key === 'ArrowRight') {
            if (isAction(it) && it.items) enter(sel, true)
          } else if (e.key === 'Enter' || (e.key === ' ' && !typed.current.text)) {
            if (isAction(it)) run(it, sel)
          } else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
            // Saisie des premières lettres : va à l'entrée
            const t = typed.current
            t.text = Date.now() - t.at > 700 ? e.key.toLowerCase() : t.text + e.key.toLowerCase()
            t.at = Date.now()
            const i = items.findIndex((x) => isAction(x) && !x.disabled && x.label.toLowerCase().startsWith(t.text))
            if (i >= 0) setSel(i)
          } else return
          e.preventDefault()
        }}
      >
        {items.map((it, i) => {
          if (it === 'sep') return <div key={i} role="separator" className="my-1.5 h-px bg-line" />
          if (!isAction(it))
            return (
              <p key={i} className="mono-label truncate px-3 pt-2 pb-1.5 text-[10px] text-faint">
                {it.title}
              </p>
            )
          return (
            <button
              key={i}
              type="button"
              role={it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
              aria-checked={it.checked}
              aria-haspopup={it.items ? 'menu' : undefined}
              data-i={i}
              disabled={it.disabled}
              tabIndex={-1}
              onMouseEnter={() => {
                setSel(i)
                clearTimeout(timer.current)
                timer.current = window.setTimeout(() => (it.items ? enter(i, false) : setOpen(null)), it.items ? 90 : 160)
              }}
              onClick={() => run(it, i)}
              className="block w-full disabled:opacity-40"
            >
              <Row it={it} active={sel === i || open?.i === i} />
            </button>
          )
        })}
      </div>
      {open && isAction(items[open.i]) && (items[open.i] as MenuAction).items && (
        <div onMouseEnter={() => clearTimeout(timer.current)}>
          <List key={open.i} items={(items[open.i] as MenuAction).items!} at={open.rect} sub onBack={() => setOpen(null)} onError={onError} />
        </div>
      )}
    </>
  )
}

/** Téléphone : la même liste en feuille du bas ; un sous-menu remplace la liste, avec un retour */
function Sheet({ items, onError }: { items: OpenMenu['items']; onError: OnError }) {
  const [path, setPath] = useState<MenuAction[]>([])
  const top = path.at(-1)
  useOverlay(true, () => (path.length ? setPath((p) => p.slice(0, -1)) : closeMenu()))
  return (
    <div data-context-menu className="suite-scrim fixed inset-0 z-[130] flex items-end bg-black/60" onClick={(e) => e.target === e.currentTarget && closeMenu()} onContextMenu={(e) => e.preventDefault()}>
      <div role="menu" className="suite-sheet no-scrollbar max-h-[75dvh] w-full overflow-y-auto overscroll-contain rounded-t-[14px] border-t border-line bg-floating p-2 pb-[max(12px,env(safe-area-inset-bottom))] select-none">
        {top && (
          <button type="button" onClick={() => setPath((p) => p.slice(0, -1))} className="flex h-12 w-full items-center gap-3 px-3 text-left text-[14px] font-semibold">
            <ChevronLeft size={16} /> <span className="truncate">{top.label}</span>
          </button>
        )}
        {tidy(top?.items ?? items).map((it, i) => {
          if (it === 'sep') return <div key={i} role="separator" className="my-1.5 h-px bg-line" />
          if (!isAction(it))
            return (
              <p key={i} className="mono-label truncate px-3 pt-2 pb-1.5 text-[10px] text-faint">
                {it.title}
              </p>
            )
          return (
            <button key={i} type="button" role="menuitem" disabled={it.disabled} onClick={() => (it.items ? setPath((p) => [...p, it]) : launch(it, onError))} className="block w-full disabled:opacity-40">
              <Row it={it} tall />
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function ContextMenuHost({ onError }: { onError: OnError }) {
  const m = useSyncExternalStore(menuStore.subscribe, menuStore.get)
  const before = useRef<HTMLElement | null>(null)
  const outside = useCallback((e: Event) => {
    if (!(e.target as Element).closest?.('[data-context-menu]')) closeMenu()
  }, [])
  useEffect(() => {
    if (!m) return
    if (!(document.activeElement as HTMLElement | null)?.closest('[data-context-menu]')) before.current = document.activeElement as HTMLElement | null
    document.addEventListener('mousedown', outside, true)
    window.addEventListener('blur', closeMenu)
    window.addEventListener('resize', closeMenu)
    document.addEventListener('scroll', outside, true)
    return () => {
      document.removeEventListener('mousedown', outside, true)
      window.removeEventListener('blur', closeMenu)
      window.removeEventListener('resize', closeMenu)
      document.removeEventListener('scroll', outside, true)
    }
  }, [m, outside])
  useEffect(() => {
    if (m || !before.current) return
    // Le curseur revient où il était (éditeur, liste…)
    if (document.activeElement === document.body) before.current.focus({ preventScroll: true })
    before.current = null
  }, [m])
  if (!m) return null
  return createPortal(
    matchMedia('(max-width: 767px)').matches ? <Sheet key={m.key} items={m.items} onError={onError} /> : <List key={m.key} items={m.items} at={m.at} onError={onError} />,
    document.body,
  )
}
