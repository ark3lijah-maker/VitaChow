import { useEffect, useRef, useState } from 'react';
import type { CharacterAvatarSpec, CosmeticItem } from '../types/nutrition';
import {
  getCachedSheetCharacterCanvases,
  getSheetCharacterCanvases,
  renderCharacterComposite,
} from '../utils/spriteRenderer';

interface CharacterAvatarCanvasProps {
  character: CharacterAvatarSpec;
  xp: number;
  equippedCosmetics?: CosmeticItem[];
  showCosmetics?: boolean;
  size?: number;
  className?: string;
}

export function CharacterAvatarCanvas({
  character,
  xp,
  equippedCosmetics = [],
  showCosmetics = true,
  size = 112,
  className = '',
}: CharacterAvatarCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [sheetCanvases, setSheetCanvases] = useState<HTMLCanvasElement[]>(
    () => getCachedSheetCharacterCanvases() ?? []
  );

  useEffect(() => {
    if (sheetCanvases.length > 0) return;
    let mounted = true;
    getSheetCharacterCanvases().then((list) => {
      if (mounted) setSheetCanvases(list);
    });
    return () => {
      mounted = false;
    };
  }, [sheetCanvases.length]);

  const canvasW = size;
  const canvasH = Math.round(size * 1.14);
  const dpr =
    typeof window !== 'undefined'
      ? Math.min(3, Math.max(2, Math.round(window.devicePixelRatio || 2)))
      : 2;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (character.origin === 'sheet' && !character.pixelGrid && sheetCanvases.length === 0) return;
    renderCharacterComposite(
      canvas,
      character,
      xp,
      equippedCosmetics,
      showCosmetics,
      sheetCanvases,
      dpr,
      'primary'
    );
  }, [character, xp, equippedCosmetics, showCosmetics, sheetCanvases, size, dpr]);

  return (
    <canvas
      ref={canvasRef}
      width={Math.round(canvasW * dpr)}
      height={Math.round(canvasH * dpr)}
      style={{ width: `${canvasW}px`, height: `${canvasH}px` }}
      className={`select-none ${className}`}
      aria-label={`${character.name} pixel avatar`}
    />
  );
}
