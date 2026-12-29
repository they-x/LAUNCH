import { useMemo, useState } from 'react';
import { Check, Download, ExternalLink, ImagePlus, MoreHorizontal, Share2, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import { Badge, buttonMenu, cx, EmptyState, IconButton, LoadFailed, Skeleton, type MenuEntry } from '@/socle';
import { api } from '@/lib/api';
import { client, refreshPack, useLauncher } from '@/lib/data';
import { ago, bytes, fullDate, packUrl, PLATFORMS } from '@/lib/format';
import { copyText, failed, toast } from '@/lib/toast';
import type { Build, LauncherState, Pack, Platform } from '@/lib/types';
import { pickFiles } from '@/lib/uploads';
import { AsyncButton, confirmDialog, CopyLine, Dialog, Field, openDialog, Panel, Spinner, Toggle } from '@/components/ui';
import { SaveBar, useDraft } from '@/components/useDraft';

const STAGES: Record<string, string> = { preparing: 'Préparation…', packaging: 'Assemblage…', archiving: 'Compression…', installer: 'Création de l’installeur…', verifying: 'Vérification…' };
const NONE = { title: '', accentColor: '#22a06b', discordUrl: '', websiteUrl: '' };

export function LauncherSection({ pack }: { pack: Pack }) {
  const { data, error, refetch } = useLauncher(pack.id);
  const set = (state: LauncherState) => { client.setQueryData(['launcher', pack.id], state); refreshPack(pack.id); };
  const call = async (method: string, path: string, body?: unknown) => set(await api<LauncherState>(method, `/api/packs/${pack.id}/launcher${path}`, body));
  if (error && !data) return <LoadFailed text={error.message} retry={() => void refetch()} />;
  if (!data) return <Skeleton className="h-[320px] rounded-[10px]" />;
  if (!data.hasGame) return <EmptyState text="Choisis d’abord la version de Minecraft du pack." action={<Link to={packUrl(pack.slug, 'reglages')} className="font-bold underline underline-offset-4">Ouvrir les réglages</Link>} />;
  if (!data.enabled) return (
    <Panel title="Un launcher à ton image" text="Tes joueurs installent une seule application, à tes couleurs. Elle prépare Java, Minecraft et les mods, puis suit chaque publication toute seule."
      action={pack.access.write && <AsyncButton onClick={() => call('PUT', '/enabled', { enabled: true })}>Activer</AsyncButton>} />
  );
  return <Enabled pack={pack} state={data} call={call} />;
}

type Call = (method: string, path: string, body?: unknown) => Promise<void>;
function Enabled({ pack, state, call }: { pack: Pack; state: LauncherState; call: Call }) {
  const write = pack.access.write;
  const source = useMemo(() => state.launcher ? { title: state.launcher.title, accentColor: state.launcher.accentColor, discordUrl: state.launcher.discordUrl, websiteUrl: state.launcher.websiteUrl } : NONE, [state.launcher]);
  const { value, set, dirty, changed, reset } = useDraft(source);
  const shared = state.builds.filter(build => build.shared);
  return (
    <div>
      <div className="grid gap-4">
        <Panel title="Page des joueurs" text={!state.published ? 'Publie d’abord le pack : la page s’ouvrira ensuite.' : !shared.length ? 'Prépare un installeur puis partage-le : il apparaîtra sur cette page.' : 'Envoie ce lien à tes joueurs. Ils y trouvent l’installeur de leur système.'}
          action={state.playUrl && <a href={state.playUrl} target="_blank" rel="noopener" aria-label="Ouvrir la page des joueurs" title="Ouvrir" className="grid size-11 place-items-center rounded-full hover:bg-glass"><ExternalLink size={18} /></a>}>
          {state.playUrl && <CopyLine label="Lien à envoyer" value={state.playUrl} />}
        </Panel>
        <Installers pack={pack} state={state} call={call} />
        <Panel title="Apparence" text="Les launchers déjà installés prennent ces changements au prochain démarrage. La fenêtre d’installation, elle, change avec le prochain installeur.">
          <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
            <div className="grid content-start gap-5">
              <Field label="Nom du launcher"><input className="field" maxLength={128} disabled={!write} value={value.title} onChange={event => set({ title: event.target.value })} /></Field>
              <Field label="Couleur">
                <span role="group" className="flex gap-2"><input type="color" aria-label="Choisir la couleur" className="h-11 w-14 shrink-0 cursor-pointer rounded-[8px] border border-line bg-sunk p-1" disabled={!write} value={/^#[0-9a-f]{6}$/i.test(value.accentColor) ? value.accentColor : '#22a06b'} onChange={event => set({ accentColor: event.target.value })} />
                  <input className="field font-mono" maxLength={7} aria-label="Code de la couleur" disabled={!write} value={value.accentColor} onChange={event => set({ accentColor: event.target.value })} /></span>
              </Field>
              <Field label="Lien Discord"><input className="field" type="url" disabled={!write} value={value.discordUrl} placeholder="https://discord.gg/…" onChange={event => set({ discordUrl: event.target.value })} /></Field>
              <Field label="Site web"><input className="field" type="url" disabled={!write} value={value.websiteUrl} placeholder="https://…" onChange={event => set({ websiteUrl: event.target.value })} /></Field>
            </div>
            <div className="grid content-start gap-4">
              <div aria-hidden className="relative flex h-[190px] flex-col justify-end overflow-hidden rounded-[8px] border border-line bg-sunk bg-cover bg-center p-4" style={state.launcher?.background ? { backgroundImage: `linear-gradient(0deg, #000c, #0002), url(${JSON.stringify(state.launcher.background)})` } : undefined}>
                <span className="flex items-center gap-3">{state.launcher?.logo && <img src={state.launcher.logo} alt="" className="size-11 rounded-[6px] object-contain" />}<b className={cx('truncate text-[18px]', state.launcher?.background && 'text-white')}>{value.title}</b></span>
                <span className="mt-3 w-max rounded-[6px] px-5 py-2 text-[14px] font-bold text-white" style={{ background: value.accentColor }}>Jouer</span>
              </div>
              <Media kind="logo" label="Logo" url={state.launcher?.logo} write={write} call={call} />
              <Media kind="background" label="Image de fond" url={state.launcher?.background} write={write} call={call} />
              <Media kind="icon" label="Icône de l’application" url={state.launcher?.icon} write={write} call={call} hint={state.launcher?.logo ? 'Dessinée à partir du logo' : 'Dessinée à la couleur du pack'}
                preview={`/api/packs/${pack.id}/launcher/app-icon?${new URLSearchParams({ from: [state.launcher?.icon, state.launcher?.logo, state.launcher?.background, state.launcher?.accentColor].join() })}`} />
            </div>
          </div>
        </Panel>
        {write && (
          <Panel title="Launcher activé">
            <Toggle on label="Proposer le launcher aux joueurs" hint="Si tu l’éteins, la page de téléchargement ferme et les launchers installés ne reçoivent plus ce pack. Rien n’est effacé." onChange={() => void confirmDialog({
              title: 'Éteindre le launcher', action: 'Éteindre', text: 'La page des joueurs ferme et les launchers installés ne reçoivent plus les mises à jour, jusqu’à ce que tu le rallumes.', run: () => call('PUT', '/enabled', { enabled: false })
            })} />
          </Panel>
        )}
      </div>
      <SaveBar show={changed && write} onCancel={reset} onSave={async () => { await call('PATCH', '', dirty); reset(); toast('Apparence enregistrée.'); }} />
    </div>
  );
}

function Media({ kind, label, url, write, call, preview = url, hint = 'Image par défaut' }: { kind: string; label: string; url?: string | null; write: boolean; call: Call; preview?: string | null; hint?: string }) {
  const choose = async () => {
    const { files: [picked] } = await pickFiles({ accept: 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml', single: true });
    if (!picked) return;
    if (picked.file.size > 10 * 1024 * 1024) throw new Error('L’image dépasse 10 Mo.');
    await call('PUT', `/media/${kind}`, new Blob([picked.file]));
  };
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-[8px] border border-line bg-sunk">{preview ? <img src={preview} alt="" className="size-full object-contain" /> : <ImagePlus size={18} className="text-faint" />}</span>
      <span className="min-w-0 flex-1 text-[14px]"><b className="block">{label}</b><span className="text-[13px] text-muted">{url ? 'Image choisie' : hint}</span></span>
      {write && <>
        <IconButton label={`${url ? 'Changer' : 'Choisir'} : ${label.toLowerCase()}`} size={38} onClick={() => void choose().catch(failed)}><ImagePlus size={17} /></IconButton>
        {url && <IconButton label={`Retirer : ${label.toLowerCase()}`} size={38} onClick={() => void call('DELETE', `/media/${kind}`).catch(failed)}><Trash2 size={16} /></IconButton>}
      </>}
    </div>
  );
}

function Installers({ pack, state, call }: { pack: Pack; state: LauncherState; call: Call }) {
  const prepare = () => openDialog(close => <Prepare call={call} close={() => close(null)} />);
  const share = async (build: Build) => { await call('PUT', `/builds/${build.id}/shared`, { shared: !build.shared }); toast(build.shared ? 'L’installeur n’est plus sur la page des joueurs.' : `L’installeur ${PLATFORMS[build.platform]} est sur la page des joueurs.`); };
  const items = (build: Build): MenuEntry[] => [
    build.available && { label: 'Télécharger', icon: <Download size={15} />, onClick: () => { location.href = `/api/packs/${pack.id}/launcher/builds/${build.id}/download`; } },
    build.available && pack.access.publish && { label: build.shared ? 'Retirer de la page des joueurs' : 'Partager aux joueurs', icon: <Share2 size={15} />, onClick: () => share(build) },
    Boolean(build.sha256) && { label: 'Copier l’empreinte SHA-256', icon: <Check size={15} />, onClick: () => copyText(build.sha256!) },
    pack.access.publish && !build.shared && ['completed', 'failed'].includes(build.status) && { label: 'Supprimer…', icon: <Trash2 size={15} />, danger: true, onClick: () => confirmDialog({ title: 'Supprimer l’installeur', action: 'Supprimer', text: 'Le fichier est effacé. Les launchers déjà installés continuent de marcher.', run: () => call('DELETE', `/builds/${build.id}`) }) }
  ];
  return (
    <Panel title="Installeurs" text="Un fichier par système. Une fois installé, le launcher se met à jour tout seul : pas besoin d’en refaire un à chaque publication."
      action={pack.access.write && <AsyncButton onClick={prepare}>Préparer</AsyncButton>}>
      {!state.builds.length ? <p className="text-[14px] text-muted">Aucun installeur pour l’instant.</p> : (
        <ul className="divide-y divide-line">
          {state.builds.map(build => {
            const working = !['completed', 'failed'].includes(build.status);
            return (
              <li key={build.id} className="flex items-center gap-3 py-2.5">
                {working && <Spinner />}
                <span className="min-w-0 flex-1 text-[14px]">
                  <span className="flex flex-wrap items-center gap-2"><b>{PLATFORMS[build.platform]}</b>{build.shared && <Badge accent>Partagé</Badge>}{build.automatic && working && <Badge>Remplacement automatique</Badge>}</span>
                  <span className={cx('block text-[13px]', build.status === 'failed' ? 'text-danger-strong' : 'text-muted')} title={fullDate(build.createdAt)}>
                    {build.status === 'failed' ? build.error ?? 'La préparation a échoué.' : working ? STAGES[build.stage ?? ''] ?? 'En attente…' : build.available ? `Version ${build.version} · ${bytes(build.size)} · ${ago(build.createdAt)}` : 'Fichier effacé'}
                  </span>
                </span>
                {!working && <IconButton label={`Actions pour l’installeur ${PLATFORMS[build.platform]}`} size={40} onClick={event => buttonMenu(event.currentTarget, items(build))}><MoreHorizontal size={18} /></IconButton>}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function Prepare({ call, close }: { call: Call; close: () => void }) {
  const [chosen, setChosen] = useState<Platform[]>(['windows']);
  return (
    <Dialog title="Préparer un installeur" width={480} onClose={close} footer={<><AsyncButton onClick={close}>Annuler</AsyncButton><AsyncButton primary disabled={!chosen.length} onClick={async () => { await call('POST', '/builds', { platforms: chosen }); close(); }}>Préparer</AsyncButton></>}>
      <p className="mb-4 text-[14px] text-muted">Pour quels systèmes ? La préparation prend quelques minutes, tu peux fermer la page.</p>
      <div className="grid gap-2">
        {(['windows', 'macos-arm64', 'macos', 'linux'] as Platform[]).map(platform => {
          const on = chosen.includes(platform);
          return <button key={platform} type="button" role="checkbox" aria-checked={on} onClick={() => setChosen(on ? chosen.filter(item => item !== platform) : [...chosen, platform])} className={cx('flex h-12 items-center gap-3 rounded-[8px] border px-4 text-left text-[14px] font-semibold', on ? 'border-text bg-raised' : 'border-line hover:border-line-strong')}>
            <span className={cx('grid size-5 place-items-center rounded-[6px] border', on ? 'border-text bg-text text-bg' : 'border-line-strong')}>{on && <Check size={13} strokeWidth={3} />}</span>{PLATFORMS[platform]}</button>;
        })}
      </div>
    </Dialog>
  );
}
