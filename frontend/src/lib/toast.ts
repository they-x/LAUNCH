/** Message bref en bas de l'écran, avec une action facultative (« Annuler ») */
export interface Toast { id: number; text: string; bad?: boolean; action?: { label: string; run: () => unknown } }
let items: Toast[] = [];
let next = 0;
const listeners = new Set<() => void>();
const set = (list: Toast[]) => { items = list; listeners.forEach(run => run()); };
export const toastStore = { get: () => items, subscribe: (run: () => void) => { listeners.add(run); return () => { listeners.delete(run); }; } };
export const dismissToast = (id: number) => set(items.filter(item => item.id !== id));

export function toast(text: string, options: { bad?: boolean; action?: Toast['action'] } = {}) {
  const id = ++next;
  // Une seule action à annuler à la fois : la dernière ; les autres sont dans l’historique
  set([...items.filter(item => item.text !== text && !(options.action && item.action)).slice(-2), { id, text, ...options }]);
  setTimeout(() => dismissToast(id), options.action ? 9000 : options.bad ? 7000 : 3600);
}
export const failed = (error: unknown) => toast(error instanceof Error ? error.message : 'Action impossible', { bad: true });

export async function copyText(text: string, done = 'Copié') {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Sans HTTPS, le navigateur ferme le presse-papiers moderne
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;opacity:0';
    (document.querySelector('[role=dialog][aria-modal=true]') ?? document.body).append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    if (!copied) return toast('Copie impossible. Sélectionne le texte à la main.', { bad: true });
  }
  toast(done);
}
