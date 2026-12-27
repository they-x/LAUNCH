import { cx } from '@/socle';
import { bytes, count, LOADERS } from '@/lib/format';
import type { Changes, FileChange, Loader } from '@/lib/types';

export const STATUS = {
  added: { sign: '+', label: 'Ajouté', color: 'text-ok' },
  modified: { sign: '~', label: 'Modifié', color: 'text-text' },
  removed: { sign: '−', label: 'Supprimé', color: 'text-danger-strong' }
} as const;
const SETTINGS: Record<string, string> = {
  minecraft_version: 'Minecraft', loader_type: 'Loader', loader_version: 'Version du loader', java_version: 'Java', java_args: 'Options de Java', server_address: 'Adresse du serveur',
  server_name: 'Nom du serveur', protected_paths: 'Fichiers gardés chez les joueurs', optional_mods: 'Mods facultatifs', default_on: 'Facultatifs cochés au départ', cleanup_rules: 'Dossiers nettoyés'
};
const read = (value: unknown, key: string, other?: unknown) => {
  if (Array.isArray(value)) {
    const rest = value.filter(item => !(other as unknown[] | null)?.includes(item));
    return rest.length ? rest.slice(0, 4).join(', ') + (rest.length > 4 ? '…' : '') : '–';
  }
  if (value === null || value === '' || value === undefined) return '–';
  return key === 'loader_type' ? LOADERS[value as Loader] ?? String(value) : String(value);
};

const LIMIT = 400;
export function FileChanges({ files }: { files: FileChange[] }) {
  return (
    <ul className="grid gap-px font-mono text-[12.5px]">
      {files.slice(0, LIMIT).map(file => (
        <li key={file.path} className="flex items-baseline gap-3 px-1 py-1">
          <span title={STATUS[file.status].label} className={cx('w-3 shrink-0 text-center font-bold', STATUS[file.status].color)}>{STATUS[file.status].sign}</span>
          <span className={cx('min-w-0 flex-1 break-all', file.status === 'removed' && 'text-muted line-through')}>{file.path}</span>
          <span className="shrink-0 text-faint">{bytes(file.status === 'removed' ? file.previousSize : file.size)}</span>
        </li>
      ))}
      {files.length > LIMIT && <li className="px-1 py-2 text-muted">et {count(files.length - LIMIT)} autres</li>}
    </ul>
  );
}

export function SettingChanges({ settings }: { settings: Changes['settings'] }) {
  return (
    <ul className="grid gap-2 text-[13.5px]">
      {settings.map(item => (
        <li key={item.key}>
          <b>{SETTINGS[item.key] ?? item.key}</b>
          <span className="block break-words text-muted"><s>{read(item.before, item.key, item.after)}</s> → <span className="text-text">{read(item.after, item.key, item.before)}</span></span>
        </li>
      ))}
    </ul>
  );
}

export const tally = (files: FileChange[]) => (['added', 'modified', 'removed'] as const).map(status => ({ status, total: files.filter(file => file.status === status).length })).filter(item => item.total);
