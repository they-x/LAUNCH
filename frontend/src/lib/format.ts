import type { Loader, Pack } from './types';

export const LOADERS: Record<Loader, string> = { vanilla: 'Vanilla', fabric: 'Fabric', quilt: 'Quilt', neoforge: 'NeoForge', forge: 'Forge' };
export const PLATFORMS = { windows: 'Windows', macos: 'Mac Intel', 'macos-arm64': 'Mac Apple Silicon', linux: 'Linux', all: 'Tous les systèmes' } as const;

const number = new Intl.NumberFormat('fr-FR');
export const count = (value: number) => number.format(value);
/** « 1 fichier », « 3 fichiers » (0 et 1 au singulier) */
export const plural = (value: number, one: string, many = `${one}s`) => `${count(value)} ${value < 2 ? one : many}`;

export function bytes(value: number): string {
  const units = ['o', 'Ko', 'Mo', 'Go', 'To'];
  let index = 0;
  while (value >= 1000 && index < units.length - 1) { value /= 1000; index++; }
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: index && value < 100 ? 1 : 0 }).format(value)} ${units[index]}`;
}

const relative = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
export function ago(value: string | null | undefined): string {
  if (!value) return 'jamais';
  const seconds = (new Date(value).getTime() - Date.now()) / 1000;
  const size = Math.abs(seconds);
  if (size < 45) return 'à l’instant';
  if (size < 3570) return relative.format(Math.round(seconds / 60), 'minute');
  if (size < 86_000) return relative.format(Math.round(seconds / 3600), 'hour');
  if (size < 86_400 * 14) return relative.format(Math.round(seconds / 86_400), 'day');
  return new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}
export const fullDate = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '';

export const gameOf = (game: { minecraftVersion: string | null; loader: Loader | null; loaderVersion: string | null } | null) =>
  !game?.minecraftVersion ? 'Version de Minecraft à choisir'
    : `Minecraft ${game.minecraftVersion}` + (game.loader && game.loader !== 'vanilla' ? ` · ${LOADERS[game.loader]} ${game.loaderVersion ?? ''}`.trimEnd() : '');
export const pendingCount = (pack: Pack) => pack.pending.files + pack.pending.settings;

export const parentOf = (path: string) => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const joinPath = (folder: string, name: string) => folder ? `${folder}/${name}` : name;
export const packUrl = (slug: string, section = 'fichiers', folder = '') => `/packs/${slug}/${section}${folder ? `?dossier=${encodeURIComponent(folder)}` : ''}`;
