import { api } from '@/lib/api';
import { client, refreshPack } from '@/lib/data';
import type { Pack, PackSettings } from '@/lib/types';

export async function savePack(pack: Pack, settings: Partial<PackSettings>) {
  const { pack: next } = await api<{ pack: Pack }>('PATCH', `/api/packs/${pack.id}`, settings);
  client.setQueryData<Pack[]>(['packs'], list => list?.map(item => item.id === pack.id ? next : item));
  refreshPack(pack.id);
}
