import { useEffect, useState } from 'react';
import { FolderInput } from 'lucide-react';
import { post } from '@/lib/api';
import { failed, toast } from '@/lib/toast';
import type { SftpAccess } from '@/lib/types';
import { sftpLink } from '@/lib/sftp';
import { AsyncButton, CopyLine } from './ui';

interface Code { password: string; expiresAt: string }
const newCode = () => post<Code>('/api/account/sftp/code');
const windows = /Windows/.test(navigator.userAgent);

/** Se connecter au SFTP sans rien préparer : un clic, ou des identifiants qui ne servent qu'une fois */
export function SftpConnect({ access, folder = '' }: { access: SftpAccess; folder?: string }) {
  const [code, setCode] = useState<Code | null>(null);
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!code) return;
    const tick = () => { const rest = Date.parse(code.expiresAt) - Date.now(); setLeft(Math.ceil(rest / 60_000)); if (rest <= 0) setCode(null); };
    tick();
    const timer = setInterval(tick, 5000);
    return () => clearInterval(timer);
  }, [code]);
  const user = access.email ?? access.username;
  const open = async () => {
    try {
      const { password } = await newCode();
      location.href = sftpLink({ host: access.host, port: access.port, user, password, folder, winscp: windows });
      toast(windows ? 'WinSCP s’ouvre. La première fois, il demande de confirmer le serveur.' : 'Ton logiciel SFTP s’ouvre. Autorise-le si le navigateur le demande.');
    } catch (error) { failed(error as Error); }
  };
  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <AsyncButton primary className="w-full justify-center" onClick={open}><FolderInput size={17} />{windows ? 'Se connecter avec WinSCP' : 'Se connecter avec mon logiciel SFTP'}</AsyncButton>
        <p className="text-[13px] text-muted">{windows ? <>Rien ne s’ouvre ? <a className="underline underline-offset-4 hover:text-text" href="https://winscp.net/eng/download.php" target="_blank" rel="noreferrer">Installe WinSCP</a>, ou utilise les identifiants ci-dessous.</> : 'Rien ne s’ouvre ? Installe Cyberduck ou FileZilla, ou utilise les identifiants ci-dessous.'}</p>
      </div>
      <div className="grid gap-2">
        <div className="grid grid-cols-[1fr_120px] gap-2"><CopyLine label="Hôte" value={access.host} /><CopyLine label="Port" value={String(access.port)} /></div>
        <CopyLine label="Utilisateur" value={user} />
        {code && <CopyLine label="Mot de passe" value={code.password} secret />}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
          <span className="min-w-0 flex-1 text-[13px] text-muted">{code ? `Sert une seule fois, à utiliser dans les ${left > 1 ? `${left} minutes` : 'prochaines secondes'}.` : 'Le mot de passe est à usage unique : crées-en un à chaque connexion.'}</span>
          <AsyncButton small onClick={async () => setCode(await newCode())}>{code ? 'En créer un autre' : 'Créer un mot de passe à usage unique'}</AsyncButton>
        </div>
      </div>
    </div>
  );
}
