import { useState } from 'react';
import { X } from 'lucide-react';
import { IconButton, ProgressBar } from '@/socle';
import { useTasks } from '@/lib/data';
import { plural } from '@/lib/format';
import type { Pack, Task } from '@/lib/types';
import { Spinner } from '@/components/ui';

const NAMES: Record<string, string> = { import_archive: 'Import de l’archive', build_launcher: 'Préparation d’un installeur', gc_orphan_objects: 'Nettoyage' };
export const taskName = (task: { type: string; label?: string | null }) => task.type === 'import_archive' && task.label ? `Import de ${task.label}` : NAMES[task.type] ?? 'Tâche';

/** Ce que le serveur fait en ce moment pour ce pack, et les imports ratés */
export function Tasks({ pack }: { pack: Pack }) {
  const { data = [] } = useTasks(pack.id);
  const [hidden, setHidden] = useState<string[]>(() => JSON.parse(sessionStorage.getItem('launch.tasks') ?? '[]') as string[]);
  const hide = (id: string) => { const next = [...hidden, id]; sessionStorage.setItem('launch.tasks', JSON.stringify(next)); setHidden(next); };
  const shown = data.filter(task => task.type === 'import_archive' && !hidden.includes(task.id) && (task.status !== 'completed'));
  if (!shown.length) return null;
  return <ul className="mt-5 grid gap-2">{shown.map(task => <Row key={task.id} task={task} hide={() => hide(task.id)} />)}</ul>;
}
function Row({ task, hide }: { task: Task; hide: () => void }) {
  const progress = task.progress?.total ? task.progress.done / task.progress.total : 0;
  return (
    <li role="status" className={`glass flex items-center gap-3 rounded-[10px] py-2 pr-2 pl-4 text-[14px] ${task.status === 'failed' ? 'border-accent!' : ''}`}>
      {task.status !== 'failed' && <Spinner />}
      <span className="min-w-0 flex-1 py-1.5">
        <b className="block truncate">{taskName(task)}</b>
        <span className="block text-[13px] text-muted">{task.status === 'failed' ? task.error : task.progress?.total ? `${task.progress.done} sur ${plural(task.progress.total, 'fichier')}` : 'Lecture de l’archive…'}</span>
        {task.status !== 'failed' && <ProgressBar thin value={progress} className="mt-2" />}
      </span>
      {task.status === 'failed' && <IconButton label="Masquer" size={36} onClick={hide}><X size={16} /></IconButton>}
    </li>
  );
}
