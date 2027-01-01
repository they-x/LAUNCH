import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import { post } from '@/lib/api';
import { refreshPack, useChanges } from '@/lib/data';
import { plural } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { Pack } from '@/lib/types';
import { AsyncButton, confirmDialog, Dialog, Field, openDialog, Spinner } from '@/components/ui';
import { FileChanges, SettingChanges, STATUS, tally } from './ChangeList';

export const publishDialog = (pack: Pack) => openDialog(close => <Publish pack={pack} close={() => close(null)} />);

function Publish({ pack, close }: { pack: Pack; close: () => void }) {
  const { data, error } = useChanges(pack.id);
  const [notes, setNotes] = useState('');
  const total = data ? data.files.length + data.settings.length : 0;
  const publish = async () => {
    const release = await post<{ version: number }>(`/api/packs/${pack.id}/publish`, { notes: notes.trim() || undefined });
    refreshPack(pack.id);
    close();
    toast(`Version ${release.version} en ligne. Les joueurs la recevront au prochain lancement.`);
  };
  const discard = async () => {
    const done = await confirmDialog({
      title: 'Tout abandonner', action: 'Abandonner les changements',
      text: `Le pack redevient identique à la version ${data?.activeVersion}. Tu pourras encore récupérer les fichiers dans l’historique ; les réglages changés, eux, sont perdus.`,
      run: () => post(`/api/packs/${pack.id}/discard`, { settings: true })
    });
    if (!done) return;
    refreshPack(pack.id);
    close();
    toast('Changements abandonnés.');
  };
  return (
    <Dialog title={pack.active ? 'Publier les changements' : 'Mettre en ligne'} width={620} guard={Boolean(notes)} onClose={close} footer={<>
      {pack.active && pack.access.write && total > 0 && <AsyncButton className="mr-auto" onClick={discard}><Undo2 size={16} />Tout abandonner</AsyncButton>}
      <AsyncButton onClick={close}>Fermer</AsyncButton>
      {pack.access.publish && <AsyncButton primary disabled={!total || !pack.files} onClick={publish}>Publier</AsyncButton>}
    </>}>
      {error ? <p className="text-danger-strong">{error.message}</p> : !data ? <Spinner /> : !total ? <p className="text-muted">Rien à publier : les joueurs ont déjà tout.</p> : (
        <div className="grid gap-6">
          {pack.access.publish && (
            <Field label="Nouveautés pour les joueurs" hint="Facultatif. Le texte s’affiche dans leur launcher.">
              <textarea className="field" rows={3} maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Ce qui change dans cette version" />
            </Field>
          )}
          {data.settings.length > 0 && <section><h3 className="mono-label mb-3 text-[11px] text-faint">Réglages</h3><SettingChanges settings={data.settings} /></section>}
          {data.files.length > 0 && (
            <section>
              <h3 className="mono-label mb-3 text-[11px] text-faint">{plural(data.files.length, 'fichier')} · {tally(data.files).map(item => `${item.total} ${STATUS[item.status].label.toLowerCase()}${item.total > 1 ? 's' : ''}`).join(', ')}</h3>
              <div className="max-h-[320px] overflow-y-auto rounded-[8px] border border-line bg-sunk p-2"><FileChanges files={data.files} /></div>
            </section>
          )}
        </div>
      )}
    </Dialog>
  );
}
