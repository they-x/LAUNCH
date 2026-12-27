import { useEffect, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import qrcode from 'qrcode-generator';
import { KeyRound, Laptop, Plus, Trash2 } from 'lucide-react';
import { useLocation } from 'react-router';
import { Badge, IconButton, PageTitle } from '@/socle';
import { api, get, post } from '@/lib/api';
import { client, useMe, useSftp } from '@/lib/data';
import { ago, fullDate } from '@/lib/format';
import { copyText, toast } from '@/lib/toast';
import type { SftpAccess } from '@/lib/types';
import { AsyncButton, confirmDialog, CopyLine, Dialog, Field, openDialog, Page, Panel, Spinner } from '@/components/ui';

export function AccountPage() {
  const { data: me } = useMe();
  const { hash } = useLocation();
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [hash]);
  if (!me) return null;
  return (
    <Page>
      <PageTitle title="Mon compte" />
      <div className="mt-8 grid gap-4">
        <Sftp />
        <div id="securite" className="grid scroll-mt-6 gap-4">
          {me.connect ? <Panel title="Connexion" text="Ton nom, ta photo, ton mot de passe et la double vérification se règlent dans CONNECT." /> : <><Password /><TwoFactor on={me.totp_enabled} /></>}
          <Sessions />
        </div>
      </div>
    </Page>
  );
}

const setSftp = (value: SftpAccess) => client.setQueryData(['sftp'], value);
const reloadSftp = () => client.invalidateQueries({ queryKey: ['sftp'] });

function Sftp() {
  const { data } = useSftp();
  const create = async () => {
    if (data?.password && !await confirmDialog({ title: 'Nouveau mot de passe SFTP', action: 'Remplacer', text: 'L’ancien ne marchera plus. Pense à le changer dans ton logiciel SFTP.' })) return;
    const next = await post<SftpAccess>('/api/account/sftp/password');
    const secret = next.newPassword!;
    setSftp({ ...next, newPassword: undefined });
    await openDialog(close => (
      <Dialog title="Ton mot de passe SFTP" width={480} guard onClose={() => close(null)} footer={<AsyncButton primary onClick={() => close(null)}>C’est noté</AsyncButton>}>
        <p className="mb-4 text-[14px] text-muted">Copie-le maintenant : il ne sera plus jamais affiché. Si tu le perds, crées-en un autre.</p>
        <CopyLine label="Mot de passe" value={secret} secret />
      </Dialog>
    ));
  };
  return (
    <Panel title="Accès SFTP" text="Pour ouvrir les fichiers de tes packs avec FileZilla, WinSCP ou Cyberduck.">
      {!data ? <Spinner /> : !data.enabled ? <p className="text-muted">Le SFTP est coupé sur ce serveur.</p> : (
        <div className="grid gap-6">
          <div className="grid gap-2 md:grid-cols-[1fr_140px_1fr]"><CopyLine label="Hôte" value={data.host} /><CopyLine label="Port" value={String(data.port)} /><CopyLine label="Utilisateur" value={data.username} /></div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
            <span className="text-[14px]"><b className="block">Mot de passe SFTP</b><span className="text-muted">{data.password ? `Créé ${ago(data.password.createdAt)} · dernière connexion : ${ago(data.password.lastUsedAt)}` : 'Différent de ton mot de passe habituel. Aucun pour l’instant.'}</span></span>
            <span className="flex items-center gap-2">
              <AsyncButton small onClick={create}>{data.password ? 'Remplacer' : 'Créer un mot de passe'}</AsyncButton>
              {data.password && <IconButton label="Supprimer le mot de passe SFTP" size={40} onClick={() => void confirmDialog({ title: 'Supprimer le mot de passe SFTP', action: 'Supprimer', text: 'Les logiciels qui l’utilisent ne pourront plus se connecter.', run: async () => { await api('DELETE', '/api/account/sftp/password'); await reloadSftp(); } })}><Trash2 size={17} /></IconButton>}
            </span>
          </div>
          <div className="border-t border-line pt-5">
            <div className="flex items-center justify-between gap-3"><span className="text-[14px]"><b className="block">Clés SSH</b><span className="text-muted">Pour te connecter sans mot de passe.</span></span><IconButton label="Ajouter une clé SSH" size={40} onClick={() => void openDialog(close => <AddKey close={() => close(null)} />)}><Plus size={18} /></IconButton></div>
            {data.keys.length > 0 && <ul className="mt-3 divide-y divide-line">{data.keys.map(key => (
              <li key={key.id} className="flex items-center gap-3 py-2.5 text-[14px]"><KeyRound size={17} className="shrink-0 text-muted" />
                <span className="min-w-0 flex-1"><b className="block truncate">{key.name}</b><span className="block truncate font-mono text-[12px] text-faint">{key.fingerprint}</span><span className="block text-[12px] text-muted">Dernière connexion : {ago(key.lastUsedAt)}</span></span>
                <IconButton label={`Supprimer la clé ${key.name}`} size={38} onClick={() => void confirmDialog({ title: 'Supprimer la clé', action: 'Supprimer', text: `« ${key.name} » ne pourra plus se connecter.`, run: async () => { await api('DELETE', `/api/account/sftp/keys/${key.id}`); await reloadSftp(); } })}><Trash2 size={16} /></IconButton></li>
            ))}</ul>}
          </div>
          {data.hostKey && <button type="button" className="max-w-full justify-self-start truncate text-left font-mono text-[12px] text-faint hover:text-text" title="Copier l’empreinte du serveur" onClick={() => void copyText(data.hostKey!)}>Empreinte du serveur : {data.hostKey}</button>}
        </div>
      )}
    </Panel>
  );
}

function AddKey({ close }: { close: () => void }) {
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  return (
    <Dialog title="Ajouter une clé SSH" width={560} guard={Boolean(key)} onClose={close} footer={<><AsyncButton onClick={close}>Annuler</AsyncButton><AsyncButton primary disabled={!key.trim()} onClick={async () => {
      await post('/api/account/sftp/keys', { name: name.trim() || key.trim().split(/\s+/)[2] || 'Ma clé', key: key.trim() }); await reloadSftp(); close(); toast('Clé ajoutée.');
    }}>Ajouter</AsyncButton></>}>
      <div className="grid gap-5">
        <Field label="Clé publique" hint="Le contenu du fichier qui finit par .pub, par exemple id_ed25519.pub."><textarea className="field font-mono text-[13px]!" rows={4} spellCheck={false} placeholder="ssh-ed25519 AAAA…" value={key} onChange={event => setKey(event.target.value)} /></Field>
        <Field label="Nom" hint="Facultatif, pour la reconnaître."><input className="field" maxLength={64} placeholder="Mon ordinateur" value={name} onChange={event => setName(event.target.value)} /></Field>
      </div>
    </Dialog>
  );
}

function Password() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await api('PUT', '/api/auth/password', { currentPassword: current, newPassword: next }); setCurrent(''); setNext(''); toast('Mot de passe changé. Les autres appareils sont déconnectés.'); await client.invalidateQueries({ queryKey: ['sessions'] }); }
    catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  };
  return (
    <Panel title="Mot de passe">
      <form onSubmit={submit} className="grid items-start gap-5 md:grid-cols-2">
        <Field label="Mot de passe actuel"><input className="field" type="password" autoComplete="current-password" required value={current} onChange={event => setCurrent(event.target.value)} /></Field>
        <Field label="Nouveau mot de passe" error={error} hint="10 caractères au moins, avec une majuscule, une minuscule et un chiffre."><input className="field" type="password" autoComplete="new-password" minLength={10} required value={next} onChange={event => setNext(event.target.value)} /></Field>
        <AsyncButton type="submit" busy={busy} className="w-max">Changer le mot de passe</AsyncButton>
      </form>
    </Panel>
  );
}

function TwoFactor({ on }: { on: boolean }) {
  return (
    <Panel title="Double vérification" text={on ? 'Active : un code de ton téléphone est demandé à chaque connexion.' : 'Un code de ton téléphone en plus du mot de passe. Conseillé.'}
      action={on ? <AsyncButton onClick={() => openDialog(close => <Disable close={() => close(null)} />)}>Désactiver</AsyncButton> : <AsyncButton onClick={() => openDialog(close => <Enable close={() => close(null)} />)}>Activer</AsyncButton>} />
  );
}
function Disable({ close }: { close: () => void }) {
  const [password, setPassword] = useState('');
  return (
    <Dialog title="Désactiver la double vérification" width={440} onClose={close} footer={<><AsyncButton onClick={close}>Annuler</AsyncButton><AsyncButton primary disabled={!password} onClick={async () => { await post('/api/auth/2fa/disable', { password }); await client.invalidateQueries({ queryKey: ['me'] }); close(); }}>Désactiver</AsyncButton></>}>
      <Field label="Ton mot de passe"><input className="field" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} /></Field>
    </Dialog>
  );
}
function Enable({ close }: { close: () => void }) {
  const { data, error } = useQuery({ queryKey: ['2fa-setup'], gcTime: 0, staleTime: Infinity, retry: false, refetchOnMount: false, queryFn: () => post<{ secret: string; otpauthUri: string; recoveryCodes: string[] }>('/api/auth/2fa/setup') });
  const [code, setCode] = useState('');
  const [done, setDone] = useState(false);
  const qr = data && (() => { const image = qrcode(0, 'M'); image.addData(data.otpauthUri); image.make(); return image.createDataURL(5, 12); })();
  if (done && data) return (
    <Dialog title="Codes de secours" width={480} guard onClose={close} footer={<><AsyncButton onClick={() => copyText(data.recoveryCodes.join('\n'))}>Copier</AsyncButton><AsyncButton primary onClick={close}>C’est noté</AsyncButton></>}>
      <p className="mb-4 text-[14px] text-muted">Garde-les en lieu sûr : ils te font entrer si tu perds ton téléphone. Chacun sert une fois.</p>
      <ul className="grid grid-cols-2 gap-2 font-mono text-[14px]">{data.recoveryCodes.map(item => <li key={item} className="rounded-[6px] border border-line bg-sunk px-3 py-2">{item}</li>)}</ul>
    </Dialog>
  );
  return (
    <Dialog title="Activer la double vérification" width={460} onClose={close} footer={<><AsyncButton onClick={close}>Annuler</AsyncButton><AsyncButton primary disabled={code.trim().length < 6} onClick={async () => { await post('/api/auth/2fa/enable', { code: code.trim() }); setDone(true); await client.invalidateQueries({ queryKey: ['me'] }); }}>Activer</AsyncButton></>}>
      {error ? <p className="text-danger-strong">{error.message}</p> : !data ? <Spinner /> : (
        <div className="grid gap-5">
          <p className="text-[14px] text-muted">Scanne ce code avec ton application (Proton Pass, Google Authenticator…), puis écris le code à six chiffres.</p>
          <img src={qr} alt="Code QR à scanner" className="mx-auto size-[200px] rounded-[8px]" />
          <CopyLine label="Ou copie cette clé" value={data.secret} />
          <Field label="Code à six chiffres"><input className="field font-mono" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={event => setCode(event.target.value)} /></Field>
        </div>
      )}
    </Dialog>
  );
}

interface Session { id: string; ip: string | null; agent: string | null; createdAt: string; lastActiveAt: string; current: boolean }
const deviceName = (agent: string | null) => {
  if (!agent) return 'Appareil inconnu';
  const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : 'Navigateur';
  const system = /iPhone|iPad/.test(agent) ? 'iPhone ou iPad' : /Android/.test(agent) ? 'Android' : /Mac OS/.test(agent) ? 'Mac' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : '';
  return system ? `${browser} sur ${system}` : browser;
};
function Sessions() {
  const { data } = useQuery({ queryKey: ['sessions'], queryFn: () => get<{ sessions: Session[] }>('/api/account/sessions').then(result => result.sessions) });
  return (
    <Panel title="Appareils connectés">
      {!data ? <Spinner /> : <ul className="divide-y divide-line">{data.map(session => (
        <li key={session.id} className="flex items-center gap-3 py-2.5 text-[14px]"><Laptop size={18} className="shrink-0 text-muted" />
          <span className="min-w-0 flex-1"><span className="flex items-center gap-2"><b className="truncate">{deviceName(session.agent)}</b>{session.current && <Badge>Cet appareil</Badge>}</span><span className="block text-[13px] text-muted" title={fullDate(session.lastActiveAt)}>{session.ip} · actif {ago(session.lastActiveAt)}</span></span>
          {!session.current && <AsyncButton small onClick={async () => { await api('DELETE', `/api/account/sessions/${session.id}`); await client.invalidateQueries({ queryKey: ['sessions'] }); }}>Déconnecter</AsyncButton>}</li>
      ))}</ul>}
    </Panel>
  );
}
