import { Copy, ExternalLink, FolderOpen, History, Link2, Rocket, Settings, Trash2, Users } from 'lucide-react';
import type { NavigateFunction } from 'react-router';
import type { MenuEntry } from '@/socle';
import { api } from '@/lib/api';
import { client } from '@/lib/data';
import { packUrl } from '@/lib/format';
import { copyText, toast } from '@/lib/toast';
import type { Me, Pack } from '@/lib/types';
import type { Icon } from '@/components/ui';
import { promptDialog } from '@/components/ui';
import { newPack } from '@/features/home/NewPack';

export const SECTIONS: { id: string; label: string; icon: Icon }[] = [
  { id: 'fichiers', label: 'Fichiers', icon: FolderOpen },
  { id: 'versions', label: 'Versions', icon: History },
  { id: 'launcher', label: 'Launcher', icon: Rocket },
  { id: 'joueurs', label: 'Joueurs', icon: Users },
  { id: 'reglages', label: 'Réglages', icon: Settings }
];

export const deletePack = (pack: Pack, navigate: NavigateFunction) => promptDialog({
  title: 'Supprimer le pack', action: 'Supprimer pour toujours', label: `Écris « ${pack.slug} » pour confirmer`, expect: pack.slug,
  text: <>Les fichiers, les versions et les installeurs de <b className="text-text">{pack.name}</b> seront effacés. Les joueurs ne pourront plus le télécharger. Personne ne pourra revenir en arrière.</>,
  run: async confirm => {
    await api('DELETE', `/api/packs/${pack.id}`, { confirm });
    navigate('/');
    await client.invalidateQueries({ queryKey: ['packs'] });
    toast(`${pack.name} est supprimé.`);
  }
});

export function packMenu(pack: Pack, me: Me, navigate: NavigateFunction): MenuEntry[] {
  return [
    ...SECTIONS.map(item => ({ label: item.label, icon: <item.icon size={15} />, onClick: () => navigate(packUrl(pack.slug, item.id)) })),
    'sep',
    { label: 'Copier l’adresse pour les launchers', icon: <Link2 size={15} />, onClick: () => copyText(pack.links.mineLaunched, 'Adresse copiée') },
    me.role !== 'viewer' && { label: 'Dupliquer…', icon: <Copy size={15} />, onClick: () => newPack(navigate, pack) },
    pack.active && { label: 'Voir le manifeste', icon: <ExternalLink size={15} />, onClick: () => void window.open(pack.links.manifest, '_blank', 'noopener') },
    'sep',
    me.role === 'admin' && { label: 'Supprimer…', icon: <Trash2 size={15} />, danger: true, onClick: () => deletePack(pack, navigate) }
  ];
}
