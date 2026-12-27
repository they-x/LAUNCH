// Menu contextuel de la suite : une liste d'entrées, ouverte au clic droit (au pointeur) ou par un bouton (sous lui) ;
// feuille du bas sur téléphone.
// Un seul menu à la fois ; rendu par <ContextMenuHost /> (ContextMenu.tsx). ⇧ + clic droit : menu du navigateur.
import type { ReactNode } from 'react'

export interface MenuAction {
  label: string
  icon?: ReactNode
  hint?: string
  danger?: boolean
  disabled?: boolean
  /** Coche (choix en cours) ou interrupteur */
  checked?: boolean
  onClick?: () => unknown
  /** Sous-menu */
  items?: MenuEntry[]
}
export type MenuEntry = MenuAction | 'sep' | { title: string } | null | false | undefined

export interface OpenMenu {
  key: number
  /** Point (clic droit) ou rectangle du bouton */
  at: { x: number; y: number } | DOMRect
  items: MenuEntry[]
  /** Rendu sous le menu le temps qu'il est ouvert (élément visé mis en évidence) */
  target?: HTMLElement
}

let current: OpenMenu | null = null
let n = 0
const listeners = new Set<() => void>()
export const menuStore = {
  get: () => current,
  subscribe: (l: () => void) => (listeners.add(l), () => void listeners.delete(l)),
}
const set = (m: OpenMenu | null) => {
  current?.target?.removeAttribute('data-menu-open')
  current = m
  m?.target?.setAttribute('data-menu-open', '')
  listeners.forEach((l) => l())
}

/** Retire les séparateurs en trop (début, fin, doublés) */
export function tidy(items: MenuEntry[]): Exclude<MenuEntry, null | false | undefined>[] {
  const out: Exclude<MenuEntry, null | false | undefined>[] = []
  for (const it of items) {
    if (!it) continue
    if (typeof it === 'object' && 'items' in it && it.items && !tidy(it.items).length) continue
    if (it === 'sep' && (!out.length || out.at(-1) === 'sep')) continue
    out.push(it)
  }
  while (out.at(-1) === 'sep') out.pop()
  return out
}

type Ev = { clientX: number; clientY: number; shiftKey?: boolean; currentTarget: EventTarget | null; preventDefault: () => void; stopPropagation: () => void }

/** Clic droit : ouvre `items` au pointeur (⇧ laisse le menu du navigateur) */
export function contextMenu(e: Ev, items: MenuEntry[] | (() => MenuEntry[])) {
  if (e.shiftKey) return
  const list = tidy(typeof items === 'function' ? items() : items)
  if (!list.length) return
  e.preventDefault()
  e.stopPropagation()
  set({ key: ++n, at: { x: e.clientX, y: e.clientY }, items: list, target: e.currentTarget instanceof HTMLElement ? e.currentTarget : undefined })
}
/** Bouton « … » : ouvre le même menu sous lui */
export function buttonMenu(el: HTMLElement, items: MenuEntry[]) {
  set({ key: ++n, at: el.getBoundingClientRect(), items: tidy(items), target: el })
}
export const menuAt = (x: number, y: number, items: MenuEntry[]) => set({ key: ++n, at: { x, y }, items: tidy(items) })
export const closeMenu = () => set(null)
