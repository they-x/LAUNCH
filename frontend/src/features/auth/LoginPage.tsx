import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { api, get } from '@/lib/api';
import { client } from '@/lib/data';
import { AsyncButton, Field, Logo, Wordmark } from '@/components/ui';

const ERRORS: Record<string, string> = {
  state: 'La connexion a expiré. Réessaie.',
  connect: 'CONNECT. ne répond pas ou a refusé la connexion.',
  access_denied: 'Ton compte n’a pas accès à LAUNCH. Demande-le à un administrateur.'
};
const inside = (next: string | null) => next && /^\/(?![/\\])/.test(next) ? next : '/';

export function LoginPage() {
  const [params] = useSearchParams();
  const next = inside(params.get('next'));
  const { data: options, isError } = useQuery({ queryKey: ['options'], queryFn: () => get<{ connect: boolean }>('/api/auth/options'), staleTime: Infinity });
  const [local, setLocal] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState(ERRORS[params.get('error') ?? ''] ?? (params.has('error') ? 'Connexion impossible.' : ''));
  const [busy, setBusy] = useState(false);
  const form = local || options?.connect === false || isError;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const answer = await api<{ require2FA?: boolean }>('POST', '/api/auth/login', { username: username.trim(), password, cookieOnly: true, ...(code ? { totpCode: code.trim() } : {}) });
      if (answer.require2FA) { setCode(''); setBusy(false); return; }
      client.clear();
      location.replace(next);
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-dvh place-items-center px-5 py-10">
      <div className="glass w-full max-w-[400px] rounded-[10px] p-8 max-md:p-6">
        <div className="flex flex-col items-center gap-6">
          <Logo size={72} />
          <Wordmark height={22} />
          <p className="text-center text-[14px] text-muted">Tes packs Minecraft et leurs launchers, au même endroit.</p>
        </div>
        {error && <p role="alert" className="mt-6 rounded-[8px] border border-accent bg-accent-soft px-4 py-3 text-[14px]">{error}</p>}
        {params.has('out') && !error && <p className="mt-6 text-center text-[14px] text-muted">Session fermée.</p>}
        {options?.connect && !form && (
          <div className="mt-8 grid gap-4">
            <a href={`/api/auth/connect?next=${encodeURIComponent(next)}`} className="flex h-12 items-center justify-center rounded-[8px] bg-accent font-bold text-accent-ink hover:brightness-105">Se connecter avec CONNECT.</a>
            <button type="button" onClick={() => setLocal(true)} className="text-[13px] text-muted underline-offset-4 hover:text-text hover:underline">Utiliser un compte local</button>
          </div>
        )}
        {form && (
          <form onSubmit={submit} className="mt-8 grid gap-5">
            {code === null ? <>
              <Field label="Nom d’utilisateur"><input className="field" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus required value={username} onChange={event => setUsername(event.target.value)} /></Field>
              <Field label="Mot de passe"><input className="field" name="password" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></Field>
            </> : (
              <Field label="Code de vérification" hint="Celui de ton application, ou un code de secours."><input className="field" name="code" autoComplete="one-time-code" autoFocus required value={code} onChange={event => setCode(event.target.value)} /></Field>
            )}
            <AsyncButton primary type="submit" busy={busy} className="justify-center">Se connecter</AsyncButton>
            {options?.connect && <button type="button" onClick={() => setLocal(false)} className="text-[13px] text-muted underline-offset-4 hover:text-text hover:underline">Revenir à CONNECT.</button>}
          </form>
        )}
      </div>
    </main>
  );
}
