import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, KeyRound, Plus, RotateCw, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState, IconButton } from '@/socle';
import { api, get, post } from '@/lib/api';
import { client, useMe } from '@/lib/data';
import { ago, baseName, fullDate, packUrl, plural } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { Pack } from '@/lib/types';
import { AsyncButton, confirmDialog, CopyLine, Dialog, Dot, openDialog, Panel, promptDialog, Spinner, Toggle } from '@/components/ui';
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
        <Integrations pack={pack} />
        <DiscordBot pack={pack} />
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

interface Integration { key: string; seenAt: string | null; ready: boolean; players: number; url: string }
interface NewToken { token: string; integrations: Integration[] }
function Integrations({ pack }: { pack: Pack }) {
  const queryKey = ['integrations', pack.id];
  const base = `/api/packs/${pack.id}/integrations`;
  const { data } = useQuery({ queryKey, queryFn: () => get<{ integrations: Integration[] }>(base).then(result => result.integrations) });
  const write = pack.access.write;
  const show = ({ token, integrations }: NewToken, key: string) => {
    client.setQueryData(queryKey, integrations);
    const url = integrations.find(one => one.key === key)?.url ?? '';
    void openDialog(close => (
      <Dialog title="Clé de l’intégration" onClose={() => close(null)} guard footer={<AsyncButton primary onClick={() => close(null)}>C’est copié</AsyncButton>}>
        <p className="mb-4 text-[15px] text-muted">Donne ces deux lignes au serveur de jeu. La clé ne sera plus affichée.</p>
        <div className="grid gap-2"><CopyLine label="Adresse" value={url} /><CopyLine label="Clé" value={token} secret /></div>
      </Dialog>
    ));
  };
  const add = async () => {
    let made: NewToken | undefined;
    const key = await promptDialog({ title: 'Ajouter une intégration', label: 'Nom', hint: 'Par exemple quests. Lettres minuscules, chiffres et tirets.', action: 'Ajouter', run: async value => { made = await post<NewToken>(base, { key: value }); } });
    if (key && made) show(made, key);
  };
  const renew = async (key: string) => {
    let made: NewToken | undefined;
    const done = await confirmDialog({ title: 'Changer la clé', action: 'Changer la clé', text: 'L’ancienne clé cesse tout de suite de fonctionner. La progression déjà reçue est gardée.', run: async () => { made = await post<NewToken>(`${base}/${key}/token`); } });
    if (done && made) show(made, key);
  };
  const remove = (key: string) => confirmDialog({
    title: `Retirer ${key}`, action: 'Retirer', text: 'La progression reçue est effacée et disparaît du launcher.',
    run: async () => { client.setQueryData(queryKey, (await api<{ integrations: Integration[] }>('DELETE', `${base}/${key}`)).integrations); }
  });
  return (
    <Panel title="Intégrations" text="Le serveur de jeu envoie la progression des joueurs, par exemple leurs quêtes. Chacun voit la sienne dans le launcher, même sans lancer le jeu."
      action={write ? <AsyncButton small onClick={add}><Plus size={16} />Ajouter</AsyncButton> : undefined}>
      {!data ? <Spinner /> : !data.length ? <p className="text-[14px] text-muted">Aucune pour l’instant.</p> : (
        <ul className="divide-y divide-line">
          {data.map(one => (
            <li key={one.key} className="flex items-center gap-3 py-2 text-[14px]">
              <div className="min-w-0 flex-1"><b>{one.key}</b><span className="block text-[13px] text-muted">{one.seenAt ? <>{plural(one.players, 'joueur suivi', 'joueurs suivis')}, vu {ago(one.seenAt)}</> : 'Le serveur ne s’est pas encore connecté.'}</span></div>
              {write && <><IconButton label={`Changer la clé : ${one.key}`} size={36} onClick={() => void renew(one.key)}><KeyRound size={16} /></IconButton>
                <IconButton label={`Retirer : ${one.key}`} size={36} onClick={() => void remove(one.key)}><Trash2 size={16} /></IconButton></>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

interface BotSettings { chat: boolean; news: boolean; chronicle: boolean; gazette: boolean; photos: boolean }
interface Bot {
  settings: BotSettings; online: boolean; seenAt: string | null; restartAt: string | null; log: string[]; url: string;
  status: { name: string; startedAt: number; connected: boolean; gameOnline: boolean; players: number; missing: string[] } | null;
}
const BOT_CHOICES: [keyof BotSettings, string, string][] = [
  ['chat', 'Chat relié', 'Les messages passent du jeu à Discord, et de Discord au jeu.'],
  ['news', 'Notes de version', 'Chaque version publiée ici sort dans le salon news, avec sa note.'],
  ['chronicle', 'Grands moments', 'Villages fondés, défis de la semaine, grands chantiers.'],
  ['gazette', 'Gazette du soir', 'Un seul message par jour, s’il s’est passé quelque chose.'],
  ['photos', 'Photos', 'Celles que les joueurs partagent dans le jeu.']
];
function DiscordBot({ pack }: { pack: Pack }) {
  const queryKey = ['bot', pack.id];
  const base = `/api/packs/${pack.id}/bot`;
  const { data: bot } = useQuery({ queryKey, queryFn: () => get<{ bot: Bot | null }>(base).then(result => result.bot), refetchInterval: 10_000 });
  const write = pack.access.write;
  const keep = (result: { bot: Bot | null }) => { client.setQueryData(queryKey, result.bot); };
  const link = async () => {
    let made: { token: string; bot: Bot } | undefined;
    const run = async () => { made = await post<{ token: string; bot: Bot }>(`${base}/token`); keep(made); };
    if (bot) await confirmDialog({ title: 'Changer la clé du bot', action: 'Changer la clé', text: 'L’ancienne clé cesse tout de suite de fonctionner. Le bot garde ses réglages.', run });
    else await run();
    if (!made) return;
    const { token, bot: { url } } = made;
    void openDialog(close => (
      <Dialog title="Clé du bot" onClose={() => close(null)} guard footer={<AsyncButton primary onClick={() => close(null)}>C’est copié</AsyncButton>}>
        <p className="mb-4 text-[15px] text-muted">Donne ces deux lignes au bot. La clé ne sera plus affichée. Ce n’est pas la clé Discord : celle-là reste chez le bot, LAUNCH ne la connaît pas.</p>
        <div className="grid gap-2"><CopyLine label="Adresse" value={url} /><CopyLine label="Clé" value={token} secret /></div>
      </Dialog>
    ));
  };
  const change = async (key: keyof BotSettings, on: boolean) => {
    try { keep(await api<{ bot: Bot }>('PATCH', base, { [key]: on })); } catch (error) { toast((error as Error).message); }
  };
  const restart = () => confirmDialog({
    title: 'Redémarrer le bot', action: 'Redémarrer', text: 'Il revient en quelques secondes. Le serveur de jeu n’est pas touché, et aucun message du jeu n’est perdu.',
    run: async () => keep(await post<{ bot: Bot }>(`${base}/restart`))
  });
  const remove = () => confirmDialog({
    title: 'Délier le bot', action: 'Délier', text: 'LAUNCH ne le suit plus. Le bot continue de tourner avec ses derniers réglages.',
    run: async () => keep(await api<{ bot: null }>('DELETE', base))
  });
  const restarting = Boolean(bot?.online && bot.restartAt && bot.status && Date.parse(bot.restartAt) > bot.status.startedAt);
  const state = () => {
    if (!bot?.seenAt || !bot.status) return ['bg-faint', 'Le bot ne s’est pas encore connecté.'];
    if (!bot.online) return ['bg-danger-strong', <>Sans nouvelles depuis {ago(bot.seenAt)}</>];
    if (restarting) return ['bg-faint', 'Redémarrage demandé…'];
    if (!bot.status.connected) return ['bg-danger-strong', 'Il tourne, mais Discord ne lui répond pas.'];
    return ['bg-ok', <><b className="text-text">{bot.status.name}</b> en ligne, {bot.status.gameOnline ? plural(bot.status.players, 'joueur en jeu', 'joueurs en jeu') : 'serveur de jeu arrêté'}</>];
  };
  const [color, text] = state();
  return (
    <Panel title="Bot Discord" text="Son état, ce qu’il publie et son redémarrage. Les signalements et alertes arrivent toujours à l’équipe."
      action={!write || bot === undefined ? undefined : !bot ? <AsyncButton small onClick={link}><Plus size={16} />Relier</AsyncButton> : (
        <div className="flex gap-1">
          <IconButton label="Redémarrer le bot" size={36} disabled={!bot.online || restarting} onClick={() => void restart()}><RotateCw size={16} /></IconButton>
          <IconButton label="Changer la clé du bot" size={36} onClick={() => void link()}><KeyRound size={16} /></IconButton>
          <IconButton label="Délier le bot" size={36} onClick={() => void remove()}><Trash2 size={16} /></IconButton>
        </div>)}>
      {bot === undefined ? <Spinner /> : !bot ? <p className="text-[14px] text-muted">Aucun bot relié.</p> : <>
        <p className="flex items-center gap-2 text-[14px] text-muted"><Dot className={color as string} /><span>{text}</span></p>
        {bot.online && bot.status?.connected && bot.status.missing.length > 0 && <p className="mt-2 text-[14px] text-danger-strong">Salons introuvables ou fermés au bot : {bot.status.missing.join(', ')}</p>}
        <div className="mt-4 grid gap-2 border-t border-line pt-4">
          {BOT_CHOICES.map(([key, label, hint]) => <Toggle key={key} on={bot.settings[key]} disabled={!write} label={label} hint={hint} onChange={on => void change(key, on)} />)}
        </div>
        {bot.log.length > 0 && <details className="mt-4 border-t border-line pt-4 text-[14px]">
          <summary className="cursor-pointer font-semibold">Journal du bot</summary>
          <pre className="mt-3 max-h-[320px] overflow-auto rounded-[8px] border border-line bg-sunk p-3 font-mono text-[12px] leading-relaxed whitespace-pre-wrap">{bot.log.join('\n')}</pre>
        </details>}
      </>}
    </Panel>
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
