import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Badge, LoadFailed, PageTitle, ProgressBar, Skeleton } from '@/socle';
import { api, get, post } from '@/lib/api';
import { client, useMe } from '@/lib/data';
import { ago, bytes, count, fullDate, packUrl, plural } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { Task } from '@/lib/types';
import { AsyncButton, confirmDialog, CopyLine, Dot, Field, Page, Panel, Spinner } from '@/components/ui';
import { SaveBar, useDraft } from '@/components/useDraft';
import { AdminOnly } from '@/features/nav/Shell';
import { taskName } from '@/features/pack/Tasks';

interface Status {
  disk: { total: number; free: number } | null; database: number; files: number; objects: number; versions: number; worker: boolean;
  sftp: { enabled: boolean; host: string; port: number; hostKey: string | null }; tasks: (Task & { pack: string | null; slug: string | null; user: string | null })[];
}
interface Addresses { adminFqdn: string; filesFqdn: string; sftpHost: string; sftpPort: number; filesBaseUrl?: string }

export function SystemPage() {
  const { data: me } = useMe();
  const status = useQuery({ queryKey: ['system'], enabled: me?.role === 'admin', refetchInterval: 15_000, queryFn: () => get<Status>('/api/system/status') });
  const addresses = useQuery({ queryKey: ['addresses'], enabled: me?.role === 'admin', queryFn: () => get<Addresses>('/api/system/public-config') });
  if (me?.role !== 'admin') return <AdminOnly title="Système" />;
  const data = status.data;
  const used = data?.disk ? 1 - data.disk.free / data.disk.total : 0;
  const clean = () => confirmDialog({
    title: 'Faire de la place', action: 'Nettoyer', text: 'LAUNCH efface les vieilles versions des packs qui le demandent, les fichiers que plus aucune version n’utilise et l’historique trop ancien. Les versions en ligne et épinglées restent.',
    run: async () => { await post('/api/system/cleanup'); await client.invalidateQueries({ queryKey: ['system'] }); toast('Nettoyage lancé.'); }
  });
  return (
    <Page>
      <PageTitle title="Système" />
      {status.error && !data ? <div className="mt-8"><LoadFailed text={status.error.message} retry={() => void status.refetch()} /></div> : !data ? <Skeleton className="mt-8 h-[320px] rounded-[10px]" /> : (
        <div className="mt-8 grid gap-4">
          <Panel title="Espace" action={<AsyncButton onClick={clean}>Faire de la place</AsyncButton>}>
            {data.disk && <><p className="mb-2 text-[14px]"><b>{bytes(data.disk.free)} libres</b> <span className="text-muted">sur {bytes(data.disk.total)}</span></p><ProgressBar value={used} />{used > 0.9 && <p className="mt-2 text-[14px] text-danger-strong">Le disque est presque plein.</p>}</>}
            <dl className="mt-5 grid grid-cols-2 gap-4 text-[14px] md:grid-cols-4">
              {[['Fichiers des packs', bytes(data.files)], ['Fichiers différents', count(data.objects)], ['Versions gardées', count(data.versions)], ['Base de données', bytes(data.database)]].map(([label, value]) => <div key={label}><dt className="text-muted">{label}</dt><dd className="font-bold">{value}</dd></div>)}
            </dl>
          </Panel>
          <Panel title="Services">
            <ul className="grid gap-2 text-[14px]">
              <li className="flex items-center gap-2.5"><Dot className={data.worker ? 'bg-ok' : 'bg-accent'} />{data.worker ? 'Les tâches de fond tournent.' : 'Les tâches de fond sont arrêtées : imports et installeurs attendent.'}</li>
              <li className="flex items-center gap-2.5"><Dot className={data.sftp.enabled ? 'bg-ok' : 'bg-track'} />{data.sftp.enabled ? `Le SFTP écoute sur ${data.sftp.host}, port ${data.sftp.port}.` : 'Le SFTP est coupé.'}</li>
            </ul>
            {data.sftp.hostKey && <div className="mt-4"><CopyLine label="Empreinte du serveur SFTP" value={data.sftp.hostKey} /></div>}
          </Panel>
          {addresses.data ? <AddressForm source={addresses.data} /> : <Panel title="Adresses"><Spinner /></Panel>}
          <Panel title="Dernières tâches">
            {!data.tasks.length ? <p className="text-[14px] text-muted">Aucune tâche récente.</p> : <ul className="divide-y divide-line">{data.tasks.map(task => (
              <li key={task.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-[14px]">
                {['pending', 'running'].includes(task.status) && <Spinner />}
                <span className="min-w-0 flex-1"><b>{taskName(task)}</b>{task.slug && <> · <Link to={packUrl(task.slug)} className="underline underline-offset-4">{task.pack}</Link></>}{task.error && <span className="block text-[13px] text-danger-strong">{task.error}</span>}{task.type === 'gc_orphan_objects' && task.result && <span className="block text-[13px] text-muted">{bytes(task.result.freedBytes ?? 0)} libérés, {plural(task.result.deletedVersions ?? 0, 'version effacée', 'versions effacées')}</span>}</span>
                {task.status === 'failed' && <Badge accent>Échec</Badge>}{task.status === 'pending' && <Badge>En attente</Badge>}
                <span className="text-[13px] text-muted" title={fullDate(task.createdAt)}>{ago(task.createdAt)}</span>
              </li>
            ))}</ul>}
          </Panel>
        </div>
      )}
    </Page>
  );
}

function AddressForm({ source: saved }: { source: Addresses }) {
  const source = useMemo(() => ({ adminFqdn: saved.adminFqdn, filesFqdn: saved.filesFqdn, sftpHost: saved.sftpHost, sftpPort: saved.sftpPort }), [saved]);
  const { value, set, changed, reset } = useDraft(source);
  return (
    <Panel title="Adresses" text="Celles que LAUNCH montre et donne aux launchers. Le proxy et le DNS doivent déjà les connaître.">
      <div className="grid gap-5 md:grid-cols-2">
        <Field label="Fichiers des joueurs" hint="La changer coupe les launchers qui utilisent l’ancienne, sauf si elle reste active."><input className="field font-mono" spellCheck={false} value={value.filesFqdn} onChange={event => set({ filesFqdn: event.target.value })} /></Field>
        <Field label="Panneau"><input className="field font-mono" spellCheck={false} value={value.adminFqdn} onChange={event => set({ adminFqdn: event.target.value })} /></Field>
        <Field label="Hôte SFTP"><input className="field font-mono" spellCheck={false} value={value.sftpHost} onChange={event => set({ sftpHost: event.target.value })} /></Field>
        <Field label="Port SFTP"><input className="field font-mono" type="number" min={1} max={65535} value={value.sftpPort} onChange={event => set({ sftpPort: Number(event.target.value) })} /></Field>
      </div>
      <SaveBar show={changed} onCancel={reset} onSave={async () => { await api('PUT', '/api/system/public-config', value); for (const key of ['addresses', 'system', 'sftp', 'packs']) await client.invalidateQueries({ queryKey: [key] }); reset(); toast('Adresses enregistrées.'); }} />
    </Panel>
  );
}
