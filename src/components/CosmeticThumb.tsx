import { useMemo } from 'react';
import type { CosmeticItem } from '../types/nutrition';
import { getCosmeticImageUrl } from '../utils/spriteRenderer';

interface CosmeticThumbProps {
  item: CosmeticItem;
  size?: number;
  className?: string;
}

export function CosmeticThumb({ item, size = 48, className = '' }: CosmeticThumbProps) {
  const src = useMemo(() => getCosmeticImageUrl(item, 4), [item]);

  return (
    <div
      className={`relative flex items-center justify-center rounded-xl bg-zinc-950/90 border border-zinc-800/80 overflow-hidden shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      {src ? (
        <img
          src={src}
          alt={item.name}
          referrerPolicy="no-referrer"
          className="pixelated w-[78%] h-[78%] object-contain"
        />
      ) : (
        <span className="text-xs font-medium text-zinc-400">{item.slot}</span>
      )}
    </div>
  );
}
