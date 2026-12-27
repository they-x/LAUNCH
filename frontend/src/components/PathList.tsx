import { useId, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { IconButton } from '@/socle';
import { get } from '@/lib/api';
import type { Entry } from '@/lib/types';

/** Liste de fichiers ou dossiers du pack, avec propositions pendant la saisie */
export function PathList({ packId, value, onChange, label, placeholder, folders, disabled, empty }: {
  packId: string; value: string[]; onChange: (value: string[]) => void; label: string; placeholder: string; folders?: boolean; disabled?: boolean; empty: string;
}) {
  const [text, setText] = useState('');
  const id = useId();
  const asked = text.trim();
  const { data } = useQuery({
    queryKey: ['files', packId, 'suggest', asked], enabled: asked.length > 1, staleTime: 30_000,
    queryFn: () => get<{ entries: Entry[] }>(`/api/packs/${packId}/files/search?q=${encodeURIComponent(asked)}`).then(result => result.entries.filter(entry => !folders || entry.isDir).slice(0, 12))
  });
  const add = () => {
    if (!asked) return;
    if (!value.some(item => item.toLowerCase() === asked.toLowerCase())) onChange([...value, asked]);
    setText('');
  };
  return (
    <div>
      {value.length ? (
        <ul className="grid gap-1.5">
          {value.map(item => (
            <li key={item} className="flex h-10 items-center gap-2 rounded-[8px] border border-line bg-sunk pr-1 pl-3.5">
              <span className="min-w-0 flex-1 truncate font-mono text-[13px]" title={item}>{item}</span>
              {!disabled && <IconButton label={`Retirer ${item}`} size={32} onClick={() => onChange(value.filter(other => other !== item))}><X size={14} /></IconButton>}
            </li>
          ))}
        </ul>
      ) : <p className="text-[14px] text-muted">{empty}</p>}
      {!disabled && (
        <div className="mt-3 flex gap-2">
          <input className="field font-mono text-[13px]!" list={id} aria-label={label} placeholder={placeholder} value={text} spellCheck={false} onChange={event => setText(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); add(); } }} />
          <datalist id={id}>{data?.map(entry => <option key={entry.path} value={entry.isDir && !folders ? `${entry.path}/` : entry.path} />)}</datalist>
          <IconButton label={`Ajouter : ${label.toLowerCase()}`} disabled={!asked} onClick={add}><Plus size={18} /></IconButton>
        </div>
      )}
    </div>
  );
}
