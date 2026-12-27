import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MoreHorizontal, Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { Avatar, Badge, buttonMenu, Chip, contextMenu, IconButton, LoadFailed, PageTitle, PillButton, Skeleton, type MenuEntry } from '@/socle';
import { api, get, post } from '@/lib/api';
import { client, useMe, usePacks } from '@/lib/data';
import { ago, fullDate, LOADERS } from '@/lib/format';
import { toast } from '@/lib/toast';
import type { Role } from '@/lib/types';
import { AsyncButton, confirmDialog, Dialog, Field, openDialog, Page, Spinner } from '@/components/ui';
import { AdminOnly } from '@/features/nav/Shell';

interface User { id: string; username: string; role: Role; totp_enabled: boolean; last_login_at: string | null; display_name: string | null; email: string | null; avatar: string | null; suspended_at: string | null; connect: boolean }
const ROLES: Record<Role, { label: string; text: string }> = {
  admin: { label: 'Administration', text: 'Tout : packs, équipe, système' },
  operator: { label: 'Édition', text: 'Crée des packs, change et publie ceux choisis' },
  viewer: { label: 'Lecture', text: 'Regarde et télécharge les packs' }
};
const reload = () => client.invalidateQueries({ queryKey: ['users'] });
const nameOf = (user: User) => user.display_name || user.username;

export function TeamPage() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const journal = params.get('vue') === 'journal';
  const users = useQuery({ queryKey: ['users'], enabled: me?.role === 'admin', queryFn: () => get<{ users: User[] }>('/api/users').then(data => data.users) });
  if (me?.role !== 'admin') return <AdminOnly title="Équipe" />;
  return (
    <Page>
      <PageTitle title="Équipe" actions={<>
        <Chip active={!journal} onClick={() => setParams({})}>Comptes</Chip><Chip active={journal} onClick={() => setParams({ vue: 'journal' })}>Journal</Chip>
        {!journal && !me.connect && <PillButton className="h-11 px-5 text-[14px]" onClick={() => void openDialog(close => <NewUser close={() => close(null)} />)}><Plus size={17} />Ajouter</PillButton>}
      </>} />
      <div className="mt-8">
        {journal ? <Journal /> : users.error ? <LoadFailed text={users.error.message} retry={() => void users.refetch()} /> : !users.data ? <Skeleton className="h-[240px] rounded-[10px]" /> : <>
          <ul className="glass divide-y divide-line rounded-[10px]">{users.data.map(user => <Row key={user.id} user={user} self={user.id === me.id} />)}</ul>
          <p className="mt-4 text-[13px] text-muted">{me.connect ? 'Les comptes viennent de CONNECT : donne l’accès à LAUNCH là-bas. La personne apparaît ici après sa première connexion, en lecture. Choisis ensuite son rôle et ses packs.' : 'Choisis le rôle de chaque personne, puis ses packs.'}</p>
        </>}
      </div>
    </Page>
  );
}

function Row({ user, self }: { user: User; self: boolean }) {
  const { data: me } = useMe();
  const items = (): MenuEntry[] => [
    !self && !(user.connect && user.role === 'admin') && { label: 'Rôle', items: (Object.keys(ROLES) as Role[]).filter(role => !user.connect || role !== 'admin').map(role => ({ label: ROLES[role].label, checked: user.role === role, onClick: async () => { await api('PUT', `/api/users/${user.id}`, { role }); await reload(); toast(`${nameOf(user)} : ${ROLES[role].label.toLowerCase()}.`); } })) },
    user.role === 'operator' && { label: 'Packs et droits…', onClick: () => openDialog(close => <Permissions user={user} close={() => close(null)} />) },
    !user.connect && !me?.connect && !self && { label: 'Changer le mot de passe…', onClick: () => openDialog(close => <Reset user={user} close={() => close(null)} />) },
    !self && 'sep',
    !self && { label: 'Supprimer…', danger: true, onClick: () => confirmDialog({ title: `Supprimer ${nameOf(user)}`, action: 'Supprimer', text: user.connect ? 'Le compte quitte LAUNCH avec ses accès SFTP. Pour l’empêcher de revenir, retire LAUNCH de son compte dans CONNECT.' : 'Le compte et ses accès SFTP sont effacés. Les packs restent.', run: async () => { await api('DELETE', `/api/users/${user.id}`); await reload(); } }) }
  ];
  return (
    <li className="flex items-center gap-4 py-3 pr-2 pl-5 max-md:pl-4" onContextMenu={event => contextMenu(event, items)}>
      <Avatar name={nameOf(user)} src={user.avatar ?? undefined} size={42} />
      <span className="min-w-0 flex-1 text-[14px]">
        <span className="flex flex-wrap items-center gap-2"><b className="truncate">{nameOf(user)}</b>{self && <Badge>Toi</Badge>}{user.connect && <Badge>CONNECT</Badge>}{user.totp_enabled && <Badge>2FA</Badge>}{user.suspended_at && <Badge accent>Accès retiré</Badge>}</span>
        <span className="block truncate text-[13px] text-muted">{ROLES[user.role].label} · dernière connexion : <span title={fullDate(user.last_login_at)}>{ago(user.last_login_at)}</span></span>
      </span>
      {!self && <IconButton label={`Actions pour ${nameOf(user)}`} size={40} onClick={event => buttonMenu(event.currentTarget, items())}><MoreHorizontal size={18} /></IconButton>}
    </li>
  );
}

const RULE = '10 caractères au moins, avec une majuscule, une minuscule et un chiffre.';
function NewUser({ close }: { close: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('operator');
  return (
    <Dialog title="Ajouter un compte local" width={520} guard={Boolean(username)} onClose={close} footer={<><AsyncButton onClick={close}>Annuler</AsyncButton><AsyncButton primary disabled={!username.trim() || password.length < 10} onClick={async () => { await post('/api/users', { username: username.trim(), password, role }); await reload(); close(); toast(`${username.trim()} peut se connecter.`); }}>Ajouter</AsyncButton></>}>
      <div className="grid gap-5">
        <Field label="Nom d’utilisateur"><input className="field" autoComplete="off" spellCheck={false} maxLength={64} value={username} onChange={event => setUsername(event.target.value)} /></Field>
        <Field label="Mot de passe" hint={RULE}><input className="field" type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /></Field>
        <Field label="Rôle" hint={ROLES[role].text}><select className="field" value={role} onChange={event => setRole(event.target.value as Role)}>{(Object.keys(ROLES) as Role[]).map(item => <option key={item} value={item}>{ROLES[item].label}</option>)}</select></Field>
      </div>
    </Dialog>
  );
}
function Reset({ user, close }: { user: User; close: () => void }) {
  const [password, setPassword] = useState('');
  return (
    <Dialog title={`Mot de passe de ${nameOf(user)}`} width={460} onClose={close} footer={<><AsyncButton onClick={close}>Annuler</AsyncButton><AsyncButton primary disabled={password.length < 10} onClick={async () => { await api('PUT', `/api/users/${user.id}`, { password }); close(); toast('Mot de passe changé. Ses appareils sont déconnectés.'); }}>Changer</AsyncButton></>}>
      <Field label="Nouveau mot de passe" hint={RULE}><input className="field" type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /></Field>
    </Dialog>
  );
}

interface Permission { endpoint_id: string; endpoint_name?: string; can_write: boolean; can_publish: boolean }
function Permissions({ user, close }: { user: User; close: () => void }) {
  const { data: packs } = usePacks();
  const { data } = useQuery({ queryKey: ['permissions', user.id], gcTime: 0, queryFn: () => get<{ permissions: Permission[] }>(`/api/users/${user.id}/permissions`).then(result => result.permissions) });
  const [value, setValue] = useState<Record<string, string>>({});
  useEffect(() => { if (data) setValue(Object.fromEntries(data.map(item => [item.endpoint_id, item.can_publish ? 'publish' : item.can_write ? 'write' : 'read']))); }, [data]);
  const save = async () => {
    await api('PUT', `/api/users/${user.id}/permissions`, { permissions: Object.entries(value).map(([endpoint_id, level]) => ({ endpoint_id, can_write: level !== 'read', can_publish: level === 'publish' })) });
    close();
    toast('Droits enregistrés.');
  };
  return (
    <Dialog title={`Packs de ${nameOf(user)}`} width={600} onClose={close} footer={<><AsyncButton onClick={close}>Annuler</AsyncButton><AsyncButton primary disabled={!data} onClick={save}>Enregistrer</AsyncButton></>}>
      {!data || !packs ? <Spinner /> : !packs.length ? <p className="text-muted">Aucun pack pour l’instant.</p> : <>
        <p className="mb-4 text-[14px] text-muted">Toute l’équipe voit les packs. Choisis ce que cette personne peut changer.</p>
        <ul className="grid gap-3">{packs.map(pack => (
          <li key={pack.id} className="grid grid-cols-[1fr_210px] items-center gap-3 text-[14px] max-md:grid-cols-1">
            <span className="min-w-0"><b className="block truncate">{pack.name}</b><span className="block truncate text-[13px] text-muted">{pack.game ? `Minecraft ${pack.game.minecraftVersion} · ${LOADERS[pack.game.loader]}` : pack.slug}</span></span>
            <select className="field" aria-label={`Droits sur ${pack.name}`} value={value[pack.id] ?? 'read'} onChange={event => setValue({ ...value, [pack.id]: event.target.value })}>
              <option value="read">Voir</option><option value="write">Modifier</option><option value="publish">Modifier et publier</option>
            </select>
          </li>
        ))}</ul>
      </>}
    </Dialog>
  );
}

interface Log { id: string; user_name: string | null; action: string; resource_type: string; details: Record<string, any> | null; ip_address: string | null; created_at: string }
const ACTIONS: Record<string, string> = {
  publish: 'a publié', create: 'a créé', update: 'a modifié', delete: 'a supprimé', import: 'a importé dans', restore: 'a remis en ligne une version de', delete_version: 'a effacé des versions de',
  password_change: 'a changé son mot de passe', enable_2fa: 'a activé la double vérification', disable_2fa: 'a désactivé la double vérification', sftp_code: 'a créé un mot de passe SFTP à usage unique', sftp_password: 'a créé son mot de passe SFTP', sftp_password_removed: 'a supprimé son mot de passe SFTP',
  sftp_key: 'a changé ses clés SSH', update_permissions: 'a changé les droits de', enable_launcher: 'a activé le launcher de', disable_launcher: 'a éteint le launcher de', update_launcher: 'a changé le launcher de',
  build_launcher: 'a préparé un installeur pour', share_launcher: 'a partagé un installeur de', unshare_launcher: 'a retiré un installeur de', change_owner: 'a changé le propriétaire de', cleanup: 'a lancé un nettoyage', configure: 'a changé les adresses du serveur'
};
/** Accord neutre : on ne connaît pas le genre de la personne */
const verb = (action: string) => ({ login: 'connexion', logout: 'déconnexion', sftp_login: 'connexion SFTP' }[action] ?? ACTIONS[action] ?? action);
function Journal() {
  const [size, setSize] = useState(50);
  const { data, error, isFetching } = useQuery({ queryKey: ['audit', size], placeholderData: previous => previous, queryFn: () => get<{ total: number; logs: Log[] }>(`/api/audit-logs?limit=${size}&offset=0`) });
  if (error) return <p className="text-muted">{error.message}</p>;
  if (!data) return <Skeleton className="h-[300px] rounded-[10px]" />;
  return (
    <>
      <ul className="glass divide-y divide-line rounded-[10px]">{data.logs.map(log => (
        <li key={log.id} className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 py-3 text-[14px]">
          <span className="min-w-0"><b>{log.user_name ?? 'Compte supprimé'}</b> {verb(log.action)}{['pack', 'user'].includes(log.resource_type) && !/^(login|logout|sftp|password|enable_2fa|disable_2fa)/.test(log.action) && ` ${log.details?.name ?? log.details?.slug ?? log.details?.username ?? log.details?.file ?? ''}`}{log.action === 'publish' && log.details?.version ? ` (version ${log.details.version})` : ''}</span>
          <span className="text-[13px] text-muted" title={fullDate(log.created_at)}>{ago(log.created_at)}{log.ip_address && ` · ${log.ip_address}`}</span>
        </li>
      ))}</ul>
      {data.total > size && size < 200 && <AsyncButton className="mt-4" busy={isFetching} onClick={() => setSize(size + 50)}>Voir plus</AsyncButton>}
    </>
  );
}
