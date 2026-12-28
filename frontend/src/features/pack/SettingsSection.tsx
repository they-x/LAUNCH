import { useMemo } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Chip } from '@/socle';
import { api, get, post } from '@/lib/api';
import { client, useMe } from '@/lib/data';
import { bytes } from '@/lib/format';
import { memoryOf, withMemory } from '@/lib/memory';
import { failed, toast } from '@/lib/toast';
import type { Pack, PackSettings, Role } from '@/lib/types';
import { AsyncButton, CopyLine, Dot, Field, Panel, Toggle } from '@/components/ui';
import { SaveBar, useDraft } from '@/components/useDraft';
import { GameFields } from './GameFields';
import { deletePack } from './menu';
import { savePack } from './save';

const STATUS: Record<string, string> = {
  invalid_address: 'Cette adresse n’est pas valable.', private_address: 'Adresse d’un réseau privé : les joueurs ne pourront pas la joindre.', unresolved: 'Ce nom de domaine n’existe pas.', no_response: 'Le serveur ne répond pas.'
};

export function SettingsSection({ pack }: { pack: Pack }) {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const write = pack.access.write;
  const source = useMemo(() => ({
    name: pack.name, description: pack.description, minecraftVersion: pack.game?.minecraftVersion ?? '', loader: pack.game?.loader ?? 'vanilla' as const, loaderVersion: pack.game?.loaderVersion ?? null,
    javaVersion: pack.game?.javaVersion ?? null as number | null, javaArgs: pack.game?.javaArgs ?? '', serverAddress: pack.game?.serverAddress ?? '', serverName: pack.game?.serverName ?? '',
    autoPublish: pack.options.autoPublish, autoClean: pack.options.autoClean, keepVersions: pack.options.keepVersions, retentionDays: pack.options.retentionDays, quotaBytes: pack.options.quotaBytes
  }), [pack]);
  const { value, set, dirty, changed, reset } = useDraft(source);
  const hasGame = Boolean(value.minecraftVersion);
  const save = async () => {
    const input: Partial<PackSettings> = { ...dirty };
    // Le serveur vérifie la combinaison entière
    if ('minecraftVersion' in input || 'loader' in input || 'loaderVersion' in input) Object.assign(input, { minecraftVersion: value.minecraftVersion, loader: value.loader, loaderVersion: value.loaderVersion });
    await savePack(pack, input);
    reset();
    toast(pack.active ? 'Réglages enregistrés. Les réglages du jeu partent avec la prochaine publication.' : 'Réglages enregistrés.');
  };
  const probe = useMutation({
    mutationFn: () => post<{ status: string; latencyMs?: number; players?: { online: number; max: number } | null }>(`/api/packs/${pack.id}/server-status`), onError: failed
  });
  const status = probe.data;
  return (
    <div>
      <div className="grid gap-4">
        <Panel title="Le pack">
          <div className="grid gap-5">
            <Field label="Nom"><input className="field" maxLength={128} disabled={!write} value={value.name} onChange={event => set({ name: event.target.value })} /></Field>
            <Field label="Description" hint="Affichée aux joueurs, sur la page de téléchargement et dans leur launcher."><textarea className="field" rows={3} maxLength={2000} disabled={!write} value={value.description} onChange={event => set({ description: event.target.value })} /></Field>
          </div>
        </Panel>
        <Panel title="Le jeu" text="Le changement arrive chez les joueurs à la prochaine publication.">
          <div className="grid gap-6">
            <GameFields disabled={!write} value={{ minecraftVersion: value.minecraftVersion, loader: value.loader, loaderVersion: value.loaderVersion }} onChange={set} />
            <div className="grid gap-5 md:grid-cols-3">
              <Field label="Java" hint="Installé tout seul chez les joueurs.">
                <select className="field" disabled={!write || !hasGame} value={value.javaVersion ?? ''} onChange={event => set({ javaVersion: event.target.value ? Number(event.target.value) : null })}>
                  <option value="">Automatique (conseillé)</option>
                  {[...new Set([8, 11, 16, 17, 21, 25, ...(value.javaVersion ? [value.javaVersion] : [])])].sort((a, b) => a - b).map(version => <option key={version} value={version}>Java {version}</option>)}
                </select>
              </Field>
              <Field label="Mémoire recommandée (Go)" hint="Donnée au jeu chez chaque joueur. Si son PC n’en a pas assez, notre launcher le prévient et réduit la dose. Chacun peut la changer. MineLaunched l’applique telle quelle.">
                <input className="field" type="number" min={1} max={64} step={0.5} disabled={!write || !hasGame} value={memoryOf(value.javaArgs) ?? ''} onChange={event => Number(event.target.value) >= 1 && set({ javaArgs: withMemory(value.javaArgs, Number(event.target.value)) })} />
              </Field>
            </div>
            <Field label="Options de Java" hint="Pour les réglages avancés. Laisse tel quel si tu ne sais pas."><textarea className="field font-mono text-[13px]!" rows={2} spellCheck={false} disabled={!write || !hasGame} value={value.javaArgs} onChange={event => set({ javaArgs: event.target.value })} /></Field>
          </div>
        </Panel>
        <Panel title="Le serveur" text="S’il est rempli, il apparaît tout seul dans la liste des serveurs des joueurs.">
          <div className="grid gap-5 md:grid-cols-2">
            <Field label="Nom"><input className="field" maxLength={128} disabled={!write || !hasGame} value={value.serverName} onChange={event => set({ serverName: event.target.value })} placeholder="Notre serveur" /></Field>
            <Field label="Adresse"><input className="field font-mono" maxLength={255} spellCheck={false} disabled={!write || !hasGame} value={value.serverAddress} onChange={event => set({ serverAddress: event.target.value })} placeholder="play.exemple.fr" /></Field>
          </div>
          {pack.game?.serverAddress && value.serverAddress === pack.game.serverAddress && (
            <div className="mt-4 flex flex-wrap items-center gap-3 text-[14px]">
              <AsyncButton small busy={probe.isPending} onClick={() => probe.mutate()}>Tester le serveur</AsyncButton>
              {status && <span role="status" className="inline-flex items-center gap-2"><Dot className={status.status === 'online' ? 'bg-ok' : 'bg-accent'} />{status.status === 'online' ? `En ligne${status.players ? `, ${status.players.online} sur ${status.players.max} joueurs` : ''} (${status.latencyMs} ms)` : STATUS[status.status]}</span>}
            </div>
          )}
        </Panel>
        <Panel title="Publication et versions">
          <div className="grid gap-5">
            <Toggle on={value.autoPublish} disabled={!pack.access.publish || !write} onChange={autoPublish => set({ autoPublish })} label="Publier automatiquement" hint="Chaque changement part chez les joueurs environ 20 secondes après le dernier envoi, sans cliquer sur Publier." />
            <Toggle on={value.autoClean} disabled={!write} onChange={autoClean => set({ autoClean })} label="Effacer les vieilles versions" hint="La version en ligne et les versions épinglées restent toujours." />
            {value.autoClean && (
              <div className="grid gap-5 md:grid-cols-2">
                <Field label="Versions à garder"><input className="field" type="number" min={1} max={1000} disabled={!write} value={value.keepVersions} onChange={event => set({ keepVersions: Math.max(1, Math.round(Number(event.target.value)) || 1) })} /></Field>
                <Field label="Garder au moins (jours)"><input className="field" type="number" min={0} max={3650} disabled={!write} value={value.retentionDays} onChange={event => set({ retentionDays: Math.max(0, Math.round(Number(event.target.value)) || 0) })} /></Field>
              </div>
            )}
            {me?.role === 'admin' && (
              <Field label="Taille maximale du pack (Go)" hint={`0 pour ne pas limiter. Le pack fait ${bytes(pack.bytes)}.`}>
                <input className="field md:max-w-[240px]" type="number" min={0} step={1} value={value.quotaBytes / 1e9} onChange={event => set({ quotaBytes: Math.max(0, Math.round(Number(event.target.value) * 1e9)) })} />
              </Field>
            )}
          </div>
        </Panel>
        <Panel title="Adresses" text="Pour MineLaunched ou un autre launcher qui lit ses fichiers en ligne.">
          <div className="grid gap-2">
            <CopyLine label="MineLaunched" value={pack.links.mineLaunched} />
            <CopyLine label="Manifeste" value={pack.links.manifest} />
          </div>
          <p className="mt-3 text-[13px] text-muted">Ces adresses ne changent jamais, même si tu renommes le pack.</p>
        </Panel>
        {me?.role === 'admin' && <Owner pack={pack} />}
        {me?.role === 'admin' && (
          <Panel title="Supprimer le pack" text="Efface les fichiers, toutes les versions et les installeurs. Les joueurs perdent l’accès au pack." action={<Chip onClick={() => void deletePack(pack, navigate)}><Trash2 size={15} />Supprimer</Chip>} />
        )}
      </div>
      <SaveBar show={changed && write} onSave={save} onCancel={reset} />
    </div>
  );
}

function Owner({ pack }: { pack: Pack }) {
  const { data: users } = useQuery({ queryKey: ['users'], queryFn: () => get<{ users: { id: string; username: string; display_name: string | null; role: Role; suspended_at: string | null }[] }>('/api/users').then(data => data.users) });
  const change = useMutation({
    mutationFn: (userId: string) => api('PUT', `/api/packs/${pack.id}/owner`, { userId }), onError: failed,
    onSuccess: async () => { await client.invalidateQueries({ queryKey: ['packs'] }); toast('Propriétaire changé.'); }
  });
  const choices = users?.filter(user => user.id === pack.owner?.id || user.role !== 'viewer' && !user.suspended_at) ?? [];
  return (
    <Panel title="Propriétaire" text="Le pack apparaît dans « Mes packs » chez cette personne, qui peut le modifier et le publier. La personne d’avant garde ses droits : ils se changent dans Équipe.">
      <select className="field md:max-w-[360px]" aria-label="Propriétaire" disabled={!users || change.isPending} value={pack.owner?.id ?? ''} onChange={event => change.mutate(event.target.value)}>
        {!pack.owner && <option value="" disabled>Personne</option>}
        {choices.map(user => <option key={user.id} value={user.id}>{user.display_name || user.username}</option>)}
      </select>
    </Panel>
  );
}
