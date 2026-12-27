// Clic droit hors d'un élément qui a le sien : champ de saisie, lien, texte sélectionné, puis les entrées de l'app
import { ArrowLeft, ArrowRight, ClipboardPaste, Copy, ExternalLink, House, Link2, RefreshCw, Scissors, Search, Settings, TextSelect } from 'lucide-react'
import type { MouseEvent } from 'react'
import { keys } from '../keys'
import { coarsePointer } from '../overlay'
import { contextMenu, type MenuEntry } from './menu'

export interface GeneralMenu {
  navigate: (to: string) => void
  back: (delta: 1 | -1) => void
  /** Ouvre la recherche de l'app, avec un texte déjà saisi */
  search: (text?: string) => void
  refresh: () => void
  settings: string
  toast: (text: string) => void
  /** Entrées propres à l'app, en tête quand rien n'est visé */
  items?: () => MenuEntry[]
}

export function generalMenu(e: MouseEvent, o: GeneralMenu) {
  if (e.defaultPrevented) return
  const t = e.target as HTMLElement
  const copy = (text: string, done = 'Copié') => navigator.clipboard.writeText(text).then(() => o.toast(done))
  // Au doigt, un appui long hors d'un lien garde la sélection et le collage du téléphone
  if (coarsePointer() && !t.closest('a[href]')) return
  const field = t.closest<HTMLInputElement | HTMLTextAreaElement>('input, textarea')
  if (field && !['checkbox', 'radio', 'date', 'file', 'color', 'range'].includes(field.type)) {
    const [a, b] = [field.selectionStart ?? 0, field.selectionEnd ?? 0]
    const part = field.type === 'password' ? '' : field.value.slice(a, b)
    const focus = () => {
      field.focus()
      // Champs e-mail et nombre : la sélection n'est pas réglable
      if (field.selectionStart !== null) field.setSelectionRange(a, b)
    }
    // execCommand passe par l'historique d'annulation du champ, contrairement à une écriture directe de value
    return contextMenu(e, [
      { label: 'Couper', icon: <Scissors size={15} />, hint: keys('⌘X'), disabled: !part || field.readOnly, onClick: async () => (await navigator.clipboard.writeText(part), focus(), document.execCommand('delete')) },
      { label: 'Copier', icon: <Copy size={15} />, hint: keys('⌘C'), disabled: !part, onClick: () => copy(part) },
      {
        label: 'Coller',
        icon: <ClipboardPaste size={15} />,
        hint: keys('⌘V'),
        disabled: field.readOnly,
        onClick: async () => {
          const v = await navigator.clipboard.readText()
          focus()
          document.execCommand('insertText', false, v)
        },
      },
      'sep',
      { label: 'Tout sélectionner', icon: <TextSelect size={15} />, hint: keys('⌘A'), onClick: () => (field.focus(), field.select()) },
    ])
  }
  const sel = window.getSelection()?.toString().trim() ?? ''
  const a = t.closest<HTMLAnchorElement>('a[href]')
  const items: MenuEntry[] = []
  if (a)
    items.push(
      { label: 'Ouvrir', icon: <ExternalLink size={15} />, onClick: () => a.click() },
      { label: 'Ouvrir dans un nouvel onglet', icon: <ExternalLink size={15} />, onClick: () => void window.open(a.href, '_blank', 'noopener') },
      { label: 'Copier le lien', icon: <Link2 size={15} />, onClick: () => copy(a.href, 'Lien copié') },
      'sep',
    )
  if (sel)
    items.push(
      { label: 'Copier', icon: <Copy size={15} />, hint: keys('⌘C'), onClick: () => copy(sel) },
      { label: `Rechercher « ${sel.slice(0, 24)}${sel.length > 24 ? '…' : ''} »`, icon: <Search size={15} />, onClick: () => o.search(sel.slice(0, 200)) },
      'sep',
    )
  if (!a && !sel) items.push(...(o.items?.() ?? []), 'sep')
  items.push(
    { label: 'Précédent', icon: <ArrowLeft size={15} />, onClick: () => o.back(-1) },
    { label: 'Suivant', icon: <ArrowRight size={15} />, onClick: () => o.back(1) },
    { label: 'Actualiser', icon: <RefreshCw size={15} />, onClick: o.refresh },
    'sep',
    { label: 'Accueil', icon: <House size={15} />, onClick: () => o.navigate('/') },
    { label: 'Rechercher', icon: <Search size={15} />, hint: keys('⌘K'), onClick: () => o.search() },
    { label: 'Réglages', icon: <Settings size={15} />, onClick: () => o.navigate(o.settings) },
  )
  contextMenu(e, items)
}
