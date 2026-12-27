import { cloneElement, useEffect, useId, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ComponentType, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Copy, LoaderCircle, X } from 'lucide-react';
import { cx, IconButton, PillButton, useOverlay } from '@/socle';
import { copyText, dismissToast, failed, toastStore } from '@/lib/toast';

export type Icon = ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
export const Spinner = ({ size = 16 }: { size?: number }) => <LoaderCircle size={size} className="shrink-0 animate-spin" aria-label="Chargement" />;
export const Logo = ({ size }: { size: number }) => <img src="/symbol.svg" width={size} height={size} alt="" draggable={false} className="shrink-0" />;
export const Wordmark = ({ height }: { height: number }) => <img src="/wordmark.svg" alt="LAUNCH" draggable={false} style={{ height }} />;

/** Page : marges de la suite */
export const Page = ({ children, className }: { children: ReactNode; className?: string }) =>
  <div className={cx('mx-auto w-full max-w-[1280px] pt-[var(--page-top)] pb-24', className)}>{children}</div>;

/** Bouton qui attend la fin de son action et dit son erreur */
export function AsyncButton({ onClick, busy: outside, primary, small, children, disabled, className, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & { onClick?: () => unknown; busy?: boolean; primary?: boolean; small?: boolean }) {
  const [inside, setBusy] = useState(false);
  const busy = inside || outside;
  return (
    <PillButton primary={primary} disabled={disabled || busy} aria-busy={busy} className={cx(small ? 'h-10 px-4 text-[14px]' : 'h-11 px-5 text-[14px]', className)}
      onClick={async () => {
        if (!onClick) return;
        setBusy(true);
        try { await onClick(); } catch (error) { failed(error); } finally { setBusy(false); }
      }} {...rest}>
      {busy && <Spinner />}
      {children}
    </PillButton>
  );
}

export function Toasts() {
  const items = useSyncExternalStore(toastStore.subscribe, toastStore.get);
  return createPortal(
    <div className="toasts pointer-events-none fixed bottom-5 left-1/2 z-[140] flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 flex-col items-center gap-2" aria-live="polite">
      {items.map(item => (
        <div key={item.id} role="status" className={cx('pointer-events-auto flex items-center gap-4 rounded-[10px] border bg-floating py-3 pr-2 pl-4 text-[14px]', item.bad ? 'border-accent' : 'border-line-strong')}>
          <span className="min-w-0 break-words">{item.text}</span>
          {item.action && (
            <button type="button" className="shrink-0 font-bold underline underline-offset-4" onClick={() => {
              dismissToast(item.id);
              void Promise.resolve().then(item.action!.run).catch(failed);
            }}>{item.action.label}</button>
          )}
          <IconButton label="Fermer" size={28} onClick={() => dismissToast(item.id)}><X size={14} /></IconButton>
        </div>
      ))}
    </div>, document.body);
}

// ---------------------------------------------------------------- fenêtres

interface OpenDialog { key: number; node: ReactNode }
let dialogs: OpenDialog[] = [];
let dialogKey = 0;
const dialogListeners = new Set<() => void>();
const setDialogs = (list: OpenDialog[]) => { dialogs = list; dialogListeners.forEach(run => run()); };
const subscribeDialogs = (run: () => void) => { dialogListeners.add(run); return () => { dialogListeners.delete(run); }; };

/** Ouvre une fenêtre depuis n'importe quel endroit ; `close(valeur)` la ferme et rend la valeur */
export function openDialog<T>(render: (close: (value: T | null) => void) => ReactNode): Promise<T | null> {
  return new Promise(resolve => {
    const key = ++dialogKey;
    const close = (value: T | null) => { setDialogs(dialogs.filter(item => item.key !== key)); resolve(value); };
    setDialogs([...dialogs, { key, node: render(close) }]);
  });
}
export const closeDialogs = () => setDialogs([]);
export function DialogHost() {
  const list = useSyncExternalStore(subscribeDialogs, () => dialogs);
  return <>{list.map(item => <div key={item.key}>{item.node}</div>)}</>;
}

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled):not([hidden]), textarea:not(:disabled), select:not(:disabled), [tabindex="0"], [contenteditable=true]';

/** Fenêtre centrée (feuille du bas sur téléphone) : Échap ou clic dehors la ferme, la tabulation y reste */
export function Dialog({ title, onClose, children, footer, width = 480, flush, guard }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number;
  /** Contenu sans marge (listes, éditeur) */
  flush?: boolean;
  /** Clic dehors sans effet : une saisie longue ne se perd pas */
  guard?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useOverlay(true, onClose);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(document.activeElement)) (box.current?.querySelector<HTMLElement>('[data-autofocus], input:not([type=hidden]):not([type=checkbox]):not([hidden]), textarea') ?? box.current)?.focus();
    return () => before?.focus?.({ preventScroll: true });
  }, []);
  return createPortal(
    <div className="suite-scrim fixed inset-0 z-[112] flex items-center justify-center p-4 max-md:items-end max-md:p-0" style={{ background: 'var(--scrim)' }}
      onMouseDown={event => event.target === event.currentTarget && !guard && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} style={{ maxWidth: width }}
        className="flex max-h-[min(860px,calc(100dvh-32px))] w-full flex-col overflow-hidden rounded-[10px] border border-line bg-floating outline-none max-md:max-h-[92dvh] max-md:max-w-none! max-md:rounded-b-none"
        onKeyDown={event => {
          event.stopPropagation();
          if (event.key === 'Escape' && !event.defaultPrevented) onClose();
          if (event.key !== 'Tab' || event.defaultPrevented) return;
          const all = [...box.current!.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(item => item.offsetParent !== null);
          const last = all.at(-1);
          if (!last) return;
          if (event.shiftKey && (document.activeElement === all[0] || document.activeElement === box.current)) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); all[0].focus(); }
        }}>
        <header className="flex shrink-0 items-center gap-3 border-b border-line py-2.5 pr-2.5 pl-5">
          <h2 className="min-w-0 flex-1 truncate font-display text-[19px]">{title}</h2>
          <IconButton label="Fermer" size={36} onClick={onClose}><X size={17} strokeWidth={1.8} /></IconButton>
        </header>
        <div className={cx('min-h-0 flex-1 overflow-y-auto', !flush && 'px-5 py-5')}>{children}</div>
        {footer && <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3 max-md:pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</footer>}
      </div>
    </div>, document.body);
}

export const confirmDialog = (options: { title: string; text: ReactNode; action: string; run?: () => unknown }) =>
  openDialog<true>(close => (
    <Dialog title={options.title} width={440} onClose={() => close(null)} footer={<>
      <AsyncButton onClick={() => close(null)}>Annuler</AsyncButton>
      <AsyncButton primary data-autofocus onClick={async () => { await options.run?.(); close(true); }}>{options.action}</AsyncButton>
    </>}>
      <div className="text-[15px] text-muted">{options.text}</div>
    </Dialog>
  ));

function Prompt({ options, close }: { options: PromptOptions; close: (value: string | null) => void }) {
  const [value, setValue] = useState(options.value ?? '');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Un nom de fichier se renomme sans toucher à son extension
    const dot = options.stem ? value.lastIndexOf('.') : -1;
    input.current?.focus();
    input.current?.setSelectionRange(0, dot > 0 ? dot : value.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const submit = async () => {
    if (!value.trim() || busy) return;
    setBusy(true);
    try { await options.run?.(value.trim()); close(value.trim()); } catch (error) { failed(error); setBusy(false); }
  };
  return (
    <Dialog title={options.title} width={440} onClose={() => close(null)} footer={<>
      <AsyncButton onClick={() => close(null)}>Annuler</AsyncButton>
      <AsyncButton primary busy={busy} disabled={!value.trim() || (options.expect !== undefined && value.trim() !== options.expect)} onClick={submit}>{options.action}</AsyncButton>
    </>}>
      {options.text && <div className="mb-4 text-[15px] text-muted">{options.text}</div>}
      <Field label={options.label} hint={options.hint}>
        <input ref={input} className="field" value={value} spellCheck={false} autoComplete="off" onChange={event => setValue(event.target.value)}
          onKeyDown={event => event.key === 'Enter' && (options.expect === undefined || value.trim() === options.expect) && void submit()} />
      </Field>
    </Dialog>
  );
}
interface PromptOptions { title: string; label: string; action: string; value?: string; hint?: ReactNode; text?: ReactNode; stem?: boolean; expect?: string; run?: (value: string) => unknown }
export const promptDialog = (options: PromptOptions) => openDialog<string>(close => <Prompt options={options} close={close} />);

// ---------------------------------------------------------------- champs

/** Libellé, champ et aide : l'aide est lue après le champ, sans faire partie de son nom */
export function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: ReactNode; children: ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }> }) {
  const id = useId();
  const help = error || hint;
  return (
    <div>
      <label htmlFor={id} className="mb-2 block w-max max-w-full text-[14px] font-semibold">{label}</label>
      {cloneElement(children, { id, 'aria-describedby': help ? `${id}-aide` : undefined, 'aria-invalid': error ? true : undefined })}
      {help && <div id={`${id}-aide`} className={cx('mt-2 text-[13px]', error ? 'text-danger-strong' : 'text-muted')}>{help}</div>}
    </div>
  );
}

export function Toggle({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (value: boolean) => void; label: string; hint?: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex w-full items-center gap-4 py-1 text-left disabled:opacity-50">
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold">{label}</span>
        {hint && <span className="mt-0.5 block text-[13px] text-muted">{hint}</span>}
      </span>
      <span aria-hidden className={cx('relative h-6 w-11 shrink-0 rounded-full border transition-colors', on ? 'border-accent bg-accent' : 'border-line-strong')}>
        <span className={cx('absolute top-0.5 h-[18px] w-[18px] rounded-full transition-[left]', on ? 'left-[22px] bg-accent-ink' : 'left-0.5 bg-text')} />
      </span>
    </button>
  );
}

/** Texte à copier : adresse, commande, clé */
export function CopyLine({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  return (
    <div className="flex items-center gap-2 rounded-[8px] border border-line bg-sunk py-1 pr-1 pl-3.5">
      <span className="min-w-0 flex-1 py-1">
        <span className="mono-label block text-[10px] text-faint">{label}</span>
        <span className={cx('block truncate font-mono text-[13px] select-all', secret && 'font-bold')} title={value}>{value}</span>
      </span>
      <IconButton label={`Copier : ${label.toLowerCase()}`} size={38} onClick={() => void copyText(value)}><Copy size={16} strokeWidth={1.8} /></IconButton>
    </div>
  );
}

/** Bloc de réglages : titre, ce qu'il fait, contenu */
export function Panel({ title, text, action, children, className }: { title: string; text?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <section className={cx('glass rounded-[10px] p-6 max-md:p-4', className)}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-[21px] leading-tight">{title}</h2>
          {text && <p className="mt-1.5 max-w-[68ch] text-[14px] text-muted">{text}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children && <div className="mt-5">{children}</div>}
    </section>
  );
}

export const Dot = ({ className }: { className?: string }) => <span aria-hidden className={cx('h-2 w-2 shrink-0 rounded-full', className)} />;
