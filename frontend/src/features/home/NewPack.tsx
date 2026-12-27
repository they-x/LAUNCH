import { useEffect, useState } from 'react';
import { Archive, Copy, FilePlus2 } from 'lucide-react';
import type { NavigateFunction } from 'react-router';
import { cx } from '@/socle';
import { post } from '@/lib/api';
import { client, usePacks } from '@/lib/data';
import { bytes, gameOf, packUrl } from '@/lib/format';
import { slugify } from '@/lib/slug';
import { toast } from '@/lib/toast';
import type { Pack } from '@/lib/types';
import { addUploads, pickFiles } from '@/lib/uploads';
import { AsyncButton, Dialog, Field, openDialog } from '@/components/ui';
import { GameFields, useMinecraft, type Game } from '@/features/pack/GameFields';

export const newPack = (navigate: NavigateFunction, source?: Pack) => openDialog(close => <NewPack navigate={navigate} source={source} close={() => close(null)} />);

type Start = 'empty' | 'zip' | 'copy';
const STARTS = [
  { id: 'empty' as const, label: 'Pack vide', text: 'Tu ajoutes les fichiers après', icon: FilePlus2 },
  { id: 'zip' as const, label: 'Archive ZIP', text: 'Elle contient mods, config…', icon: Archive },
  { id: 'copy' as const, label: 'Copie d’un pack', text: 'Fichiers et réglages repris', icon: Copy }
];

function NewPack({ navigate, source, close }: { navigate: NavigateFunction; source?: Pack; close: () => void }) {
  const { data: packs = [] } = usePacks();
  const latest = useMinecraft().data?.find(item => item.isLatestRelease)?.id;
  const [name, setName] = useState(source ? `${source.name} (copie)` : '');
  const [slug, setSlug] = useState<string | null>(null);
  const [start, setStart] = useState<Start>(source ? 'copy' : 'empty');
  const [copyFrom, setCopyFrom] = useState(source?.id ?? '');
  const [zip, setZip] = useState<File | null>(null);
  const [game, setGame] = useState<Game>(source?.game ?? { minecraftVersion: '', loader: 'vanilla', loaderVersion: null });
  useEffect(() => { if (latest && !game.minecraftVersion) setGame(value => ({ ...value, minecraftVersion: latest })); }, [latest, game.minecraftVersion]);
  const address = slug ?? slugify(name);

  const choose = async (next: Start) => {
    setStart(next);
    if (next !== 'zip') return;
    const picked = await pickFiles({ accept: '.zip,.mrpack', single: true });
    if (picked.files[0]) setZip(picked.files[0].file);
  };
  const create = async () => {
    const created = await post<{ id: string; slug: string }>('/api/packs', {
      name: name.trim(), minecraftVersion: game.minecraftVersion, loader: game.loader, loaderVersion: game.loaderVersion,
      ...(slug !== null ? { slug } : {}), ...(start === 'copy' && copyFrom ? { copyFrom } : {})
    });
    if (start === 'zip' && zip) addUploads({ id: created.id, name: name.trim() }, [{ file: zip, path: zip.name, archive: { destination: '', mode: 'merge', label: zip.name } }]);
    await client.invalidateQueries({ queryKey: ['packs'] });
    close();
    navigate(packUrl(created.slug));
    toast(`${name.trim()} est créé.`);
  };
  const ready = name.trim() && game.minecraftVersion && address && (start !== 'zip' || zip) && (start !== 'copy' || copyFrom);

  return (
    <Dialog title="Nouveau pack" width={680} guard onClose={close} footer={<>
      <AsyncButton onClick={close}>Annuler</AsyncButton>
      <AsyncButton primary disabled={!ready} onClick={create}>Créer le pack</AsyncButton>
    </>}>
      <div className="grid gap-6">
        <Field label="Nom" hint={slug === null
          ? <>Adresse : <span className="font-mono text-text">{address || '…'}</span>. Elle ne change plus ensuite. <button type="button" className="underline underline-offset-4" onClick={() => setSlug(address)}>Choisir une autre adresse</button></>
          : undefined}>
          <input className="field" autoFocus maxLength={128} placeholder="Le nom que verront les joueurs" value={name} onChange={event => setName(event.target.value)} />
        </Field>
        {slug !== null && <Field label="Adresse" hint="Minuscules, chiffres et tirets. Elle ne change plus ensuite."><input className="field font-mono" maxLength={64} spellCheck={false} value={slug} onChange={event => setSlug(event.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, ''))} /></Field>}
        <GameFields value={game} onChange={setGame} />
        <fieldset>
          <legend className="mb-2 text-[14px] font-semibold">Contenu de départ</legend>
          <div className="grid gap-2 md:grid-cols-3">
            {STARTS.filter(item => item.id !== 'copy' || packs.length).map(item => (
              <button key={item.id} type="button" aria-pressed={start === item.id} onClick={() => void choose(item.id)}
                className={cx('flex items-center gap-3 rounded-[8px] border px-4 py-3 text-left transition-colors', start === item.id ? 'border-text bg-raised' : 'border-line hover:border-line-strong')}>
                <item.icon size={20} strokeWidth={1.8} className="shrink-0" />
                <span className="min-w-0"><span className="block text-[14px] font-semibold">{item.label}</span><span className="block text-[12px] text-muted">{item.text}</span></span>
              </button>
            ))}
          </div>
        </fieldset>
        {start === 'zip' && <p className="-mt-3 text-[14px] text-muted">{zip ? <><b className="text-text">{zip.name}</b> ({bytes(zip.size)}). </> : 'Aucune archive choisie. '}<button type="button" className="underline underline-offset-4" onClick={() => void choose('zip')}>{zip ? 'Changer' : 'Choisir un fichier ZIP'}</button></p>}
        {start === 'copy' && (
          <Field label="Pack à copier">
            <select className="field" value={copyFrom} onChange={event => { setCopyFrom(event.target.value); const pack = packs.find(item => item.id === event.target.value); if (pack?.game) setGame(pack.game); }}>
              <option value="">Choisis un pack</option>
              {packs.map(pack => <option key={pack.id} value={pack.id}>{pack.name} · {gameOf(pack.game)}</option>)}
            </select>
          </Field>
        )}
      </div>
    </Dialog>
  );
}
