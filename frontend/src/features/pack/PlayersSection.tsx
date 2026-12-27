import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState, IconButton } from '@/socle';
import { api, get } from '@/lib/api';
import { client, useMe } from '@/lib/data';
import { ago, baseName, fullDate, packUrl, plural } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { Pack } from '@/lib/types';
import { AsyncButton, confirmDialog, Dialog, openDialog, Panel, Spinner, Toggle } from '@/components/ui';
import { PathList } from '@/components/PathList';
import { SaveBar, useDraft } from '@/components/useDraft';
import { savePack } from './save';

export function PlayersSection({ pack }: { pack: Pack }) {
  const { data: me } = useMe();
  const write = pack.access.write;
  const source = useMemo(() => ({ protectedPaths: pack.policies.protected, optionalMods: pack.policies.optional, defaultOn: pack.policies.defaultOn, cleanupRules: pack.policies.cleanup, playerBackup: pack.options.playerBackup }), [pack]);
  const { value, set, dirty, changed, reset } = useDraft(source);
  if (!pack.game) return <EmptyState text="Choisis d’abord la version de Minecraft du pack." action={<Link to={packUrl(pack.slug, 'reglages')} className="font-bold underline underline-offset-4">Ouvrir les réglages</Link>} />;
  const isOn = (path: string) => value.defaultOn.some(item => item.toLowerCase() === path.toLowerCase());
  return (
    <div>
      <div className="grid gap-4">
        <Panel title="Mods facultatifs" text="Chaque joueur choisit de les garder ou non. L’interrupteur dit s’ils sont cochés au départ.">
          {value.optionalMods.length ? (
            <ul className="divide-y divide-line">
              {value.optionalMods.map(path => (
                <li key={path} className="flex items-center gap-3 py-2">
                  <div className="min-w-0 flex-1"><Toggle on={isOn(path)} disabled={!write} label={baseName(path)} hint={<span className="font-mono text-[12px] break-all">{path}</span>} onChange={on => set({ defaultOn: on ? [...value.defaultOn, path] : value.defaultOn.filter(item => item.toLowerCase() !== path.toLowerCase()) })} /></div>
                  {write && <IconButton label={`Rendre obligatoire : ${baseName(path)}`} size={36} onClick={() => set({ optionalMods: value.optionalMods.filter(item => item !== path), defaultOn: value.defaultOn.filter(item => item.toLowerCase() !== path.toLowerCase()) })}><Trash2 size={16} /></IconButton>}
                </li>
              ))}
            </ul>
          ) : <p className="text-[14px] text-muted">Aucun pour l’instant. Dans Fichiers, fais un clic droit sur un mod puis « Pour les joueurs ».</p>}
        </Panel>
        <Panel title="Gardé chez les joueurs" text="Le pack installe ces fichiers la première fois, puis ne les remplace plus : options, mondes, captures… Un dossier finit par une barre oblique.">
          <PathList packId={pack.id} label="Fichier ou dossier à garder" placeholder="config/mon-mod.toml ou saves/" disabled={!write} empty="Tout suit le pack." value={value.protectedPaths} onChange={protectedPaths => set({ protectedPaths })} />
        </Panel>
        <Panel title="Dossiers nettoyés" text="Les fichiers ajoutés à la main par un joueur y sont retirés, pour éviter les mods en trop.">
          <PathList packId={pack.id} folders label="Dossier à nettoyer" placeholder="mods" disabled={!write} empty="Aucun nettoyage." value={value.cleanupRules} onChange={cleanupRules => set({ cleanupRules })} />
        </Panel>
        {me?.role === 'admin' && <>
          <Panel title="Sauvegarde des options">
            <Toggle on={value.playerBackup} onChange={playerBackup => set({ playerBackup })} label="Proposer aux joueurs de sauvegarder leurs options" hint="Touches, vidéo, sons. Elles sont gardées ici, liées à leur compte Minecraft, et reviennent sur un autre ordinateur." />
          </Panel>
          <Logs pack={pack} />
        </>}
      </div>
      <SaveBar show={changed && write} onCancel={reset} onSave={async () => { await savePack(pack, dirty); reset(); toast(pack.active ? 'Enregistré. Publie pour l’envoyer aux joueurs.' : 'Enregistré.'); }} />
    </div>
  );
}

interface Log { id: string; player: string | null; exitCode: number | null; at: string }
function Logs({ pack }: { pack: Pack }) {
  const { data } = useQuery({ queryKey: ['logs', pack.id], queryFn: () => get<{ logs: Log[] }>(`/api/packs/${pack.id}/logs`).then(result => result.logs) });
  const erase = () => confirmDialog({
    title: 'Effacer les journaux', action: 'Tout effacer', text: `${plural(data?.length ?? 0, 'journal', 'journaux')} de joueurs seront effacés pour toujours.`,
    run: async () => { await api('DELETE', `/api/packs/${pack.id}/logs`); await client.invalidateQueries({ queryKey: ['logs', pack.id] }); }
  });
  return (
    <Panel title="Journaux de jeu" text="Quand le jeu plante, un joueur peut t’envoyer son journal depuis le launcher. Ils s’effacent après 30 jours."
      action={data?.length ? <IconButton label="Tout effacer" onClick={() => void erase()}><Trash2 size={17} /></IconButton> : undefined}>
      {!data ? <Spinner /> : !data.length ? <p className="text-[14px] text-muted">Aucun journal reçu.</p> : (
        <ul className="divide-y divide-line">
          {data.map(log => (
            <li key={log.id}><button type="button" className="flex w-full items-center gap-4 rounded-[6px] px-2 py-3 text-left text-[14px] hover:bg-glass" onClick={() => void openDialog(close => <LogDialog pack={pack} log={log} close={() => close(null)} />)}>
              <b className="min-w-0 flex-1 truncate">{log.player ?? 'Joueur inconnu'}</b><span className="text-muted">{log.exitCode ? `Code ${log.exitCode}` : 'Fin normale'}</span><span className="text-muted" title={fullDate(log.at)}>{ago(log.at)}</span>
            </button></li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
function LogDialog({ pack, log, close }: { pack: Pack; log: Log; close: () => void }) {
  const { data, error } = useQuery({ queryKey: ['log', log.id], queryFn: () => get<{ log: string }>(`/api/packs/${pack.id}/logs/${log.id}`).then(result => result.log) });
  const [filter, setFilter] = useState('');
  const lines = data?.split('\n') ?? [];
  const shown = filter ? lines.filter(line => line.toLowerCase().includes(filter.toLowerCase())) : lines;
  const save = () => {
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([data ?? ''], { type: 'text/plain' })), download: `${pack.slug}-${log.player ?? 'joueur'}-${log.at.slice(0, 10)}.log` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  return (
    <Dialog title={`Journal de ${log.player ?? 'joueur inconnu'}`} width={1000} flush onClose={close} footer={<><span className="mr-auto text-[13px] text-muted">{fullDate(log.at)}</span><AsyncButton disabled={!data} onClick={save}><Download size={16} />Télécharger</AsyncButton></>}>
      <div className="sticky top-0 border-b border-line bg-floating p-3"><input className="field" placeholder="Chercher (error, exception…)" value={filter} onChange={event => setFilter(event.target.value)} /></div>
      {error ? <p className="p-5 text-muted">{error.message}</p> : !data ? <div className="p-5"><Spinner /></div> : <pre className="overflow-x-auto p-5 font-mono text-[12px] leading-relaxed whitespace-pre-wrap">{shown.slice(-5000).map((line, index) => <span key={index} className={/\b(ERROR|FATAL|Exception|Caused by)\b/.test(line) ? 'text-danger-strong' : ''}>{line}{'\n'}</span>)}</pre>}
    </Dialog>
  );
}
