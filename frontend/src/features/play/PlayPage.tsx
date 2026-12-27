import { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { useParams } from 'react-router';
import { Chip } from '@/socle';
import { copyText } from '@/lib/toast';
import { Spinner, Toasts, Wordmark } from '@/components/ui';

interface PlayerPack {
  name: string; description: string;
  release: { id: string; notes?: string; publishedAt?: string; minecraftVersion?: string; loader?: string };
  downloads: { platform: string; format?: 'zip' | 'installer' | 'native'; extension?: string; version: string; bytes: number; sha256: string; url: string }[];
}
type Language = 'fr' | 'en';
const LOADER: Record<string, string> = { vanilla: '', forge: 'Forge', neoforge: 'NeoForge', fabric: 'Fabric', quilt: 'Quilt' };
const SYSTEMS: Record<string, string> = { windows: 'Windows', linux: 'Linux et Steam Deck', macos: 'Mac Intel', 'macos-arm64': 'Mac Apple Silicon' };
const NATIVE: Record<Language, Record<string, string>> = {
  fr: { windows: 'Ouvre le fichier et laisse-toi guider. Le jeu arrive sur le Bureau et dans le menu Démarrer.', linux: 'Rends le fichier exécutable dans ses propriétés, puis ouvre-le. Le jeu rejoint le menu des applications.', macos: 'Ouvre le fichier et glisse l’application dans Applications.' },
  en: { windows: 'Open the file and follow the steps. The game lands on the desktop and in the Start menu.', linux: 'Make the file executable in its properties, then open it. The game joins the applications menu.', macos: 'Open the file and drag the app into Applications.' }
};
// Rien n'est signé avec un certificat payant : Windows et macOS préviennent à la première ouverture.
const HELP: Record<Language, Record<string, [string, string][]>> = {
  fr: {
    windows: [['Windows affiche « Windows a protégé votre ordinateur » ?', 'Le système ne connaît pas encore ce fichier. Clique sur « Informations complémentaires », puis « Exécuter quand même ».']],
    macos: [['macOS refuse d’ouvrir l’application ?', 'Ouvre Réglages Système, puis Confidentialité et sécurité. En bas de la page, clique sur « Ouvrir quand même ».']],
    linux: [['Sur Steam Deck', 'Passe en mode Bureau, télécharge le fichier, rends-le exécutable et ouvre-le une fois. Le jeu s’ajoute à Steam avec ses images. Retourne ensuite en mode Jeu : il est dans ta bibliothèque, onglet Hors Steam. Si les images manquent, redémarre Steam.'], ['Avec Steam sur un autre Linux', 'Ouvre les réglages du launcher et active « Dans Steam ».']]
  },
  en: {
    windows: [['Windows says “Windows protected your PC”?', 'The system does not know this file yet. Click “More info”, then “Run anyway”.']],
    macos: [['macOS refuses to open the app?', 'Open System Settings, then Privacy & Security. At the bottom of the page, click “Open Anyway”.']],
    linux: [['On a Steam Deck', 'Switch to Desktop Mode, download the file, make it executable and open it once. The game joins Steam with its pictures. Go back to Gaming Mode: it is in your library, under Non-Steam. Restart Steam if the pictures are missing.'], ['With Steam on another Linux', 'Open the launcher settings and turn on “In Steam”.']]
  }
};
const ZIP: Record<string, string> = { windows: 'windows/electron.exe', linux: 'linux/run-launcher.sh', macos: 'macos/Electron.app' };

/** Le système de la personne passe en premier. Un Mac ne dit pas son processeur : les deux restent en tête. */
const mine = (platform: string) => {
  const agent = navigator.userAgent;
  return /Windows/.test(agent) ? platform === 'windows' : /Macintosh/.test(agent) ? platform.startsWith('macos') : /Linux/.test(agent) && !/Android/.test(agent) ? platform === 'linux' : false;
};

export function PlayPage() {
  const { slug = '' } = useParams();
  const [language, setLanguage] = useState<Language>(() => (localStorage.getItem('launch.language') ?? navigator.language).startsWith('fr') ? 'fr' : 'en');
  const [state, setState] = useState<PlayerPack | 'loading' | 'missing' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const text = (fr: string, en: string) => language === 'fr' ? fr : en;
  const pack = typeof state === 'object' ? state : null;

  useEffect(() => {
    const control = new AbortController();
    setState('loading');
    fetch(`/play-api/${encodeURIComponent(slug)}`, { signal: control.signal, credentials: 'omit' }).then(async response => {
      if (response.status === 404) return setState('missing');
      if (!response.ok) throw new Error(String(response.status));
      setState(await response.json() as PlayerPack);
    }).catch(() => { if (!control.signal.aborted) setState('error'); });
    return () => control.abort();
  }, [slug, attempt]);
  useEffect(() => { document.documentElement.lang = language; document.title = pack?.name ?? 'LAUNCH'; return () => { document.title = 'LAUNCH'; document.documentElement.lang = 'fr'; }; }, [language, pack]);
  const choose = (value: Language) => { localStorage.setItem('launch.language', value); setLanguage(value); };
  const size = (value: number) => `${new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format(value / 1e6)} ${text('Mo', 'MB')}`;

  const downloads = [...pack?.downloads ?? []].sort((a, b) => Number(mine(b.platform)) - Number(mine(a.platform)));
  const main = downloads.filter(item => mine(item.platform)).length === 1 ? downloads[0].platform : null;
  return (
    <main className="mx-auto min-h-dvh max-w-[1040px] px-6 pb-20 max-md:px-4">
      <header className="flex h-20 items-center justify-between">
        <Wordmark height={15} />
        <span className="flex gap-1">{(['fr', 'en'] as const).map(value => <Chip key={value} lang={value} active={language === value} aria-pressed={language === value} onClick={() => choose(value)}>{value.toUpperCase()}</Chip>)}</span>
      </header>
      {!pack ? (
        <section className="glass mt-8 rounded-[10px] p-8" aria-live="polite">
          {state === 'loading' ? <Spinner size={22} /> : <>
            <h1 className="font-display text-[26px]">{state === 'missing' ? text('Ce téléchargement est fermé.', 'This download is closed.') : text('Le serveur ne répond pas.', 'The server is not responding.')}</h1>
            <p className="mt-2 text-muted">{state === 'missing' ? text('Demande un nouveau lien à la personne qui te l’a envoyé.', 'Ask whoever sent it to you for a new link.') : text('Vérifie ta connexion, puis réessaie.', 'Check your connection, then try again.')}</p>
            <button type="button" className="mt-5 font-bold underline underline-offset-4" onClick={() => setAttempt(value => value + 1)}>{text('Réessayer', 'Try again')}</button>
          </>}
        </section>
      ) : <>
        <section className="pt-10 pb-12 max-md:pt-4">
          <p className="mono-label text-[12px] text-muted">{[pack.release.minecraftVersion && `Minecraft ${pack.release.minecraftVersion}`, LOADER[pack.release.loader?.toLowerCase() ?? ''] ?? pack.release.loader].filter(Boolean).join(' · ')}</p>
          <img src={`/play-api/${encodeURIComponent(slug)}/icon`} alt="" width={96} height={96} className="mt-6 size-24" onError={event => { event.currentTarget.hidden = true; }} />
          <h1 className="mt-4 font-display text-[clamp(36px,7vw,72px)] leading-[1.02] break-words">{pack.name}</h1>
          {pack.description && <p className="mt-6 max-w-[62ch] text-[17px] break-words whitespace-pre-wrap text-muted">{pack.description}</p>}
        </section>
        <section aria-label={text('Téléchargements', 'Downloads')}>
          <ul className="grid gap-4 md:grid-cols-2">
            {downloads.map(item => (
              <li key={item.platform} className="glass flex flex-col rounded-[10px] p-6 max-md:p-5">
                <h2 className="font-display text-[23px]">{(language === 'en' && item.platform === 'linux' ? 'Linux and Steam Deck' : SYSTEMS[item.platform]) ?? text('Tous les systèmes', 'All systems')}</h2>
                <p className="mt-2 mb-6 text-[14px] text-muted">
                  {item.format === 'native' ? NATIVE[language][item.platform.startsWith('macos') ? 'macos' : item.platform] : item.format === 'installer' ? NATIVE[language].windows : `${text('Décompresse tout le ZIP, puis ouvre', 'Extract the whole ZIP, then open')} ${ZIP[item.platform] ?? 'README.txt'}.`}
                </p>
                <a href={item.url} className={`mt-auto flex h-12 items-center justify-center gap-2.5 rounded-[8px] font-bold ${main === item.platform ? 'bg-accent text-accent-ink hover:brightness-105' : 'border border-line-strong hover:bg-glass'}`}><Download size={18} />{text('Télécharger', 'Download')} <span className="font-normal opacity-80">{size(item.bytes)}</span></a>
                {item.format !== 'zip' && HELP[language][item.platform.startsWith('macos') ? 'macos' : item.platform]?.map(([title, help]) => (
                  <details key={title} className="mt-3 text-[13px] text-muted"><summary className="cursor-pointer font-semibold hover:text-text">{title}</summary><p className="mt-1.5">{help}</p></details>
                ))}
                {item.sha256 && <Checksum value={item.sha256} label={text('Copier l’empreinte SHA-256', 'Copy the SHA-256 checksum')} done={text('Empreinte copiée', 'Checksum copied')} />}
              </li>
            ))}
          </ul>
          {!downloads.length && <p className="glass rounded-[10px] p-6 text-muted">{text('Aucun installeur pour l’instant.', 'No installer yet.')}</p>}
          {downloads.some(item => item.platform.startsWith('macos')) && <p className="mt-4 text-[13px] text-muted">{text('Quel Mac ? Menu Pomme, puis « À propos de ce Mac » : une puce M1 ou plus récente est un Apple Silicon.', 'Which Mac? Apple menu, then “About This Mac”: an M1 chip or newer is Apple Silicon.')}</p>}
        </section>
        {pack.release.notes && (
          <section className="mt-12">
            <h2 className="font-display text-[23px]">{text('Nouveautés', 'What’s new')}</h2>
            {pack.release.publishedAt && <time className="mt-1 block text-[13px] text-muted" dateTime={pack.release.publishedAt}>{new Date(pack.release.publishedAt).toLocaleDateString(language, { dateStyle: 'long' })}</time>}
            <p className="mt-4 max-w-[72ch] break-words whitespace-pre-wrap">{pack.release.notes}</p>
          </section>
        )}
      </>}
      <Toasts />
    </main>
  );
}

function Checksum({ value, label, done }: { value: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false);
  return <button type="button" className="mt-3 inline-flex items-center gap-2 self-center text-[12px] text-faint hover:text-text" onClick={() => void copyText(value, done).then(() => setCopied(true))}>{copied ? <Check size={13} /> : <Copy size={13} />}{label}</button>;
}
