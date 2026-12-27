import { useEffect, useMemo, useState } from 'react';
import { failed } from '@/lib/toast';
import { AsyncButton } from './ui';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Formulaire modifié puis enregistré d'un coup : suit le serveur tant que rien n'est changé ici */
export function useDraft<T extends object>(source: T) {
  const [changes, setChanges] = useState<Partial<T>>({});
  const dirty = useMemo(() => Object.fromEntries(Object.entries(changes).filter(([key, value]) => !same(value, source[key as keyof T]))) as Partial<T>, [changes, source]);
  const changed = Object.keys(dirty).length > 0;
  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [changed]);
  return { value: { ...source, ...changes }, set: (next: Partial<T>) => setChanges(old => ({ ...old, ...next })), dirty, changed, reset: () => setChanges({}) };
}

export function SaveBar({ show, onSave, onCancel }: { show: boolean; onSave: () => Promise<unknown>; onCancel: () => void }) {
  const [busy, setBusy] = useState(false);
  if (!show) return null;
  return (
    <div role="region" aria-label="Changements à enregistrer" className="bottom-bar sticky bottom-5 z-[40] mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line-strong bg-floating py-3 pr-3 pl-5 max-md:bottom-3">
      <span className="text-[14px]">Changements pas encore enregistrés</span>
      <span className="flex gap-2">
        <AsyncButton small disabled={busy} onClick={onCancel}>Annuler</AsyncButton>
        <AsyncButton small primary busy={busy} onClick={async () => { setBusy(true); try { await onSave(); } catch (error) { failed(error); } finally { setBusy(false); } }}>Enregistrer</AsyncButton>
      </span>
    </div>
  );
}
