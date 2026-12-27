import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { get } from '@/lib/api';
import { LOADERS } from '@/lib/format';
import type { Loader } from '@/lib/types';
import { Field } from '@/components/ui';

export interface Game { minecraftVersion: string; loader: Loader; loaderVersion: string | null }
interface Release { id: string; type: string; isLatestRelease?: boolean }

export const useMinecraft = (snapshots = false) => useQuery({
  queryKey: ['minecraft', snapshots], staleTime: 600_000, queryFn: () => get<{ versions: Release[] }>(`/api/v2/catalog/minecraft?type=${snapshots ? 'all' : 'release'}`).then(data => data.versions)
});

/** Version de Minecraft, loader et version du loader : seulement des combinaisons qui existent */
export function GameFields({ value, onChange, disabled }: { value: Game; onChange: (game: Game) => void; disabled?: boolean }) {
  const [snapshots, setSnapshots] = useState(false);
  const minecraft = useMinecraft(snapshots);
  const loaders = useQuery({
    queryKey: ['loaders', value.minecraftVersion], enabled: Boolean(value.minecraftVersion), staleTime: 600_000,
    queryFn: () => get<{ loaders: { loader: Loader; available: boolean }[] }>(`/api/v2/catalog/loaders?minecraftVersion=${encodeURIComponent(value.minecraftVersion)}`).then(data => data.loaders)
  });
  const versions = useQuery({
    queryKey: ['loader-versions', value.minecraftVersion, value.loader], enabled: Boolean(value.minecraftVersion) && value.loader !== 'vanilla', staleTime: 600_000,
    queryFn: () => get<{ versions: { version: string; stable: boolean; isRecommended: boolean }[] }>(`/api/v2/catalog/loader-versions?minecraftVersion=${encodeURIComponent(value.minecraftVersion)}&loader=${value.loader}`).then(data => data.versions)
  });
  const list = minecraft.data ?? [];
  const recommended = versions.data?.find(item => item.isRecommended) ?? versions.data?.[0];
  const missing = loaders.data && !loaders.data.some(item => item.loader === value.loader && item.available);
  const down = minecraft.isError || loaders.isError || versions.isError;
  return (
    <div className="grid gap-5 md:grid-cols-3">
      <Field label="Minecraft" hint={<label className="inline-flex cursor-pointer items-center gap-2"><input type="checkbox" className="accent-[var(--accent)]" checked={snapshots} disabled={disabled} onChange={event => setSnapshots(event.target.checked)} />Snapshots aussi</label>}>
        <select className="field" value={value.minecraftVersion} disabled={disabled || !list.length} onChange={event => onChange({ ...value, minecraftVersion: event.target.value, loaderVersion: null })}>
          {!value.minecraftVersion && <option value="">Choisis une version</option>}
          {value.minecraftVersion && !list.some(item => item.id === value.minecraftVersion) && <option>{value.minecraftVersion}</option>}
          {list.map(item => <option key={item.id} value={item.id}>{item.id}{item.isLatestRelease && item.type === 'release' ? ' (dernière)' : ''}</option>)}
        </select>
      </Field>
      <Field label="Loader de mods" error={missing && `${LOADERS[value.loader]} n’existe pas pour cette version.`}>
        <select className="field" value={value.loader} disabled={disabled} onChange={event => onChange({ ...value, loader: event.target.value as Loader, loaderVersion: null })}>
          {(Object.keys(LOADERS) as Loader[]).map(loader => {
            const known = loaders.data?.find(item => item.loader === loader);
            return <option key={loader} value={loader} disabled={known ? !known.available : false}>{loader === 'vanilla' ? 'Aucun (Vanilla)' : LOADERS[loader]}{known && !known.available ? ' (indisponible)' : ''}</option>;
          })}
        </select>
      </Field>
      {value.loader !== 'vanilla' && (
        <Field label={`Version de ${LOADERS[value.loader]}`}>
          <select className="field" value={value.loaderVersion ?? ''} disabled={disabled || !versions.data?.length} onChange={event => onChange({ ...value, loaderVersion: event.target.value || null })}>
            <option value="">{recommended ? `Conseillée (${recommended.version})` : versions.isLoading ? 'Chargement…' : 'Aucune version'}</option>
            {value.loaderVersion && !versions.data?.some(item => item.version === value.loaderVersion) && <option>{value.loaderVersion}</option>}
            {versions.data?.map(item => <option key={item.version} value={item.version}>{item.version}{item.stable ? '' : ' (test)'}</option>)}
          </select>
        </Field>
      )}
      {down && <p className="text-[13px] text-danger-strong md:col-span-3">Le catalogue de Minecraft ne répond pas. Réessaie dans un instant.</p>}
    </div>
  );
}
