// Raccourcis communs : ⌘K ou « / » = rechercher, M = déplier ou replier le menu (tiroir sur téléphone)
import { useEffect, useRef } from 'react'

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
/** Raccourci affiché selon le clavier (⌘ sur Mac, Ctrl ailleurs) */
export const keys = (s: string) => (isMac ? s : s.replace('⌘', 'Ctrl+').replace('⇧', 'Maj+').replace('⌥', 'Alt+'))

export const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || !!t.closest('input, textarea, select'))

/** `menu` renvoie false quand l'écran n'a pas de menu (lecteur plein écran) */
export function useSuiteKeys(on: { search: () => void; menu: () => void | false }) {
  const latest = useRef(on)
  useEffect(() => {
    latest.current = on
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const mod = isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        return latest.current.search()
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('[role="dialog"][aria-modal="true"]')) return
      if (e.key === '/') {
        e.preventDefault()
        latest.current.search()
      } else if (e.key.toLowerCase() === 'm' && latest.current.menu() !== false) e.preventDefault()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])
}
