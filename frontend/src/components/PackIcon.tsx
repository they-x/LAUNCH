import { useState } from 'react';
import { Package } from 'lucide-react';
import { cx } from '@/socle';
import type { Pack } from '@/lib/types';

export function PackIcon({ pack, size = 48, className }: { pack: Pick<Pack, 'icon'>; size?: number; className?: string }) {
  const [broken, setBroken] = useState('');
  return (
    <span aria-hidden style={{ width: size, height: size }} className={cx('grid shrink-0 place-items-center overflow-hidden rounded-[8px]', !(pack.icon && broken !== pack.icon) && 'border border-line bg-raised', className)}>
      {pack.icon && broken !== pack.icon
        ? <img src={pack.icon} alt="" className="size-full object-contain" onError={() => setBroken(pack.icon!)} />
        : <Package size={size * 0.5} strokeWidth={1.6} />}
    </span>
  );
}
