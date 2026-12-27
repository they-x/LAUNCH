// Lanceur de la suite : les apps activées pour le compte (CONNECT en décide), l'app ouverte marquée.
// Place : à côté du logo, en haut du menu latéral, dans chaque app.
import { LayoutGrid } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { activeSuite, type ActiveApp, type AppId } from './apps'
import { cx } from './cx'

export function SuiteMenu({ here, apps, className }: { here: AppId; apps: ActiveApp[] | undefined; className?: string }) {
  const [at, setAt] = useState<DOMRect | null>(null)
  const open = !!at
  const box = useRef<HTMLDivElement>(null)
  const list = activeSuite(apps)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setAt(null)
    }
    addEventListener('pointerdown', close)
    addEventListener('keydown', close)
    return () => {
      removeEventListener('pointerdown', close)
      removeEventListener('keydown', close)
    }
  }, [open])
  if (list.length < 2) return null
  return (
    <div ref={box} className={cx('relative', className)}>
      <button
        type="button"
        aria-label="Apps de la suite"
        title="Apps de la suite"
        aria-expanded={open}
        onClick={(e) => setAt(at ? null : e.currentTarget.getBoundingClientRect())}
        className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-raised hover:text-text', open && 'bg-raised text-text')}
      >
        <LayoutGrid size={16} />
      </button>
      {at && (
        // Placé d'après le bouton : le tiroir du téléphone est plus étroit que la liste
        <div
          role="menu"
          aria-label="Apps de la suite"
          className="glass-float fixed z-[120] w-[260px] rounded-[10px] p-1.5"
          style={{ top: at.bottom + 8, left: Math.max(8, Math.min(at.left, innerWidth - 268)) }}
        >
          <p className="mono-label px-3 pt-2 pb-1.5 text-[10px] text-faint">Suite They X.</p>
          {list.map((a) => {
            const current = a.id === here
            return (
              <a
                key={a.id}
                role="menuitem"
                href={current ? '/' : a.url}
                aria-current={current ? 'true' : undefined}
                onClick={() => setAt(null)}
                className={cx('flex items-center gap-3 rounded-[8px] px-3 py-2.5 hover:bg-raised', current && 'bg-raised')}
              >
                {a.symbol ? <img src={a.symbol} alt="" className="h-8 w-8 shrink-0" /> : <span className="h-8 w-8 shrink-0 rounded-full bg-pill" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-bold">{a.name}</span>
                  {a.tagline && <span className="block truncate text-[12px] text-muted">{a.tagline}</span>}
                </span>
                {current && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
              </a>
            )
          })}
        </div>
      )}
    </div>
  )
}
