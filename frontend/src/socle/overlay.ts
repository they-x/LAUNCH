// Surcouches (menu, recherche, volet, dialogue) sur un appareil tactile : le geste ou le bouton Retour les ferme au lieu
// de quitter la page, et la page dessous ne défile plus. CloseWatcher là où il existe (Chrome, Edge, Samsung Internet) ;
// ailleurs, une entrée d'historique posée à l'ouverture. À la souris, rien ne change (Échap, clic à côté).
import { useEffect, useRef } from 'react'

interface Watcher extends EventTarget {
  destroy: () => void
}
type WatcherClass = new () => Watcher

export const coarsePointer = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

/** Clic venu d'un doigt (et non de la souris d'un appareil hybride) */
export const isTouch = (e: { nativeEvent: Event }) => {
  const type = (e.nativeEvent as PointerEvent).pointerType
  return type ? type === 'touch' : coarsePointer()
}

const isMarker = () => !!(history.state as { overlay?: boolean } | null)?.overlay

/** Surcouches ouvertes sans CloseWatcher, la plus récente en dernier */
const stack: (() => void)[] = []
let leaving = false
let skipping = false
let listening = false

function listen() {
  if (listening) return
  listening = true
  leaving = isMarker()
  addEventListener('popstate', () => {
    const fromMarker = leaving
    leaving = isMarker()
    const top = stack.pop()
    if (top) return top()
    if (skipping) return void (skipping = false)
    // Marqueur resté derrière une surcouche déjà fermée : invisible pour l'utilisateur. Arrivé dessus, on recule d'un cran
    // (la vraie page est juste avant) ; parti de lui, on n'a pas bougé pour l'utilisateur, on recule encore.
    if (leaving) skipping = true
    if (leaving || fromMarker) history.back()
  })
}

/** À chaque changement de page : l'entrée courante est-elle encore un marqueur ? */
export const noteLocation = () => {
  leaving = isMarker()
}

let locks = 0
function lockScroll() {
  if (locks++ === 0) document.documentElement.style.overflow = 'hidden'
  return () => {
    if (--locks === 0) document.documentElement.style.overflow = ''
  }
}

/** Surcouche ouverte tant que [open] : Retour appelle [close] ; [lock] = page dessous figée */
export function useOverlay(open: boolean, close: () => void, lock = true) {
  const latest = useRef(close)
  useEffect(() => {
    latest.current = close
  })
  useEffect(() => {
    if (!open || !coarsePointer()) return
    const unlock = lock ? lockScroll() : undefined
    const run = () => latest.current()
    const Closer = (window as unknown as { CloseWatcher?: WatcherClass }).CloseWatcher
    if (Closer) {
      const watcher = new Closer()
      watcher.addEventListener('close', run)
      return () => {
        watcher.removeEventListener('close', run)
        watcher.destroy()
        unlock?.()
      }
    }
    listen()
    stack.push(run)
    if (!isMarker()) history.pushState({ ...(history.state as object | null), overlay: true }, '')
    leaving = true
    return () => {
      const i = stack.indexOf(run)
      if (i >= 0) stack.splice(i, 1)
      unlock?.()
    }
  }, [open, lock])
}
