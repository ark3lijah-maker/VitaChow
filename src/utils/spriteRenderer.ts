import type { CharacterAvatarSpec, CosmeticItem } from '../types/nutrition';
import { getCharacterLevelProgress } from '../data/charactersSpec';
import {
  CHARACTER_UPGRADE_PROFILES,
  type AscensionBackStyle,
  type CharacterUpgradeProfile,
  type HeadUpgradeStyle,
  type WeaponVisualStyle,
} from '../data/characterUpgrades';

let logoPromise: Promise<string> | null = null;
let sheetSpritesPromise: Promise<HTMLCanvasElement[]> | null = null;
let cachedSheetSprites: HTMLCanvasElement[] | null = null;
const cosmeticThumbCache = new Map<string, string>();

export function getCachedSheetCharacterCanvases(): HTMLCanvasElement[] | null {
  return cachedSheetSprites;
}

export function getCleanLogoDataUrl(): Promise<string> {
  if (logoPromise) return logoPromise;
  logoPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve('/assets/aistudio/IMG_3221_bd302507.jpeg');
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const { data, width, height } = imgData;

      const visited = new Uint8Array(width * height);
      const queue = new Int32Array(width * height);
      let head = 0;
      let tail = 0;

      const isBgPixel = (idx: number): boolean => {
        const p = idx * 4;
        const r = data[p];
        const g = data[p + 1];
        const b = data[p + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        return max < 62 && max - min < 16;
      };

      const push = (x: number, y: number) => {
        if (x < 0 || y < 0 || x >= width || y >= height) return;
        const idx = y * width + x;
        if (visited[idx] || !isBgPixel(idx)) return;
        visited[idx] = 1;
        queue[tail++] = idx;
      };

      for (let x = 0; x < width; x++) {
        push(x, 0);
        push(x, height - 1);
      }
      for (let y = 0; y < height; y++) {
        push(0, y);
        push(width - 1, y);
      }

      while (head < tail) {
        const idx = queue[head++];
        data[idx * 4 + 3] = 0;
        const x = idx % width;
        const y = (idx - x) / width;
        push(x + 1, y);
        push(x - 1, y);
        push(x, y + 1);
        push(x, y - 1);
      }

      ctx.putImageData(imgData, 0, 0);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => resolve('/assets/aistudio/IMG_3221_bd302507.jpeg');
    img.src = '/assets/aistudio/IMG_3221_bd302507.jpeg';
  });
  return logoPromise;
}

export function getSheetCharacterCanvases(): Promise<HTMLCanvasElement[]> {
  if (sheetSpritesPromise) return sheetSpritesPromise;
  sheetSpritesPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const w = img.width;
      const h = img.height;
      const master = document.createElement('canvas');
      master.width = w;
      master.height = h;
      const mCtx = master.getContext('2d');
      if (!mCtx) {
        resolve([]);
        return;
      }
      mCtx.drawImage(img, 0, 0);
      const masterData = mCtx.getImageData(0, 0, w, h).data;

      const ink = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const p = i * 4;
        if (masterData[p] < 242 || masterData[p + 1] < 242 || masterData[p + 2] < 242) {
          ink[i] = 1;
        }
      }

      const dil = new Uint8Array(w * h);
      for (let y = 2; y < h - 2; y++) {
        for (let x = 2; x < w - 2; x++) {
          if (!ink[y * w + x]) continue;
          for (let dy = -2; dy <= 2; dy++) {
            const rowOff = (y + dy) * w;
            for (let dx = -2; dx <= 2; dx++) {
              dil[rowOff + (x + dx)] = 1;
            }
          }
        }
      }

      const compLabel = new Int16Array(w * h);
      const queue = new Int32Array(w * h);
      interface CompMeta {
        id: number;
        minX: number;
        maxX: number;
        minY: number;
        maxY: number;
        area: number;
        cx: number;
        cy: number;
      }
      const comps: CompMeta[] = [];
      let nextId = 1;

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const start = y * w + x;
          if (!dil[start] || compLabel[start] !== 0) continue;

          const id = nextId++;
          let head = 0;
          let tail = 0;
          queue[tail++] = start;
          compLabel[start] = id;

          let minX = x;
          let maxX = x;
          let minY = y;
          let maxY = y;
          let area = 0;

          while (head < tail) {
            const idx = queue[head++];
            const cx = idx % w;
            const cy = (idx - cx) / w;
            if (ink[idx]) area++;
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;

            if (cx > 0 && dil[idx - 1] && compLabel[idx - 1] === 0) {
              compLabel[idx - 1] = id;
              queue[tail++] = idx - 1;
            }
            if (cx + 1 < w && dil[idx + 1] && compLabel[idx + 1] === 0) {
              compLabel[idx + 1] = id;
              queue[tail++] = idx + 1;
            }
            if (cy > 0 && dil[idx - w] && compLabel[idx - w] === 0) {
              compLabel[idx - w] = id;
              queue[tail++] = idx - w;
            }
            if (cy + 1 < h && dil[idx + w] && compLabel[idx + w] === 0) {
              compLabel[idx + w] = id;
              queue[tail++] = idx + w;
            }
          }

          if (area > 400) {
            comps.push({
              id,
              minX,
              maxX,
              minY,
              maxY,
              area,
              cx: (minX + maxX) / 2,
              cy: (minY + maxY) / 2,
            });
          }
        }
      }

      comps.sort((a, b) => {
        const rowA = Math.floor(a.cy / 260);
        const rowB = Math.floor(b.cy / 260);
        if (rowA !== rowB) return rowA - rowB;
        return a.cx - b.cx;
      });

      const results: HTMLCanvasElement[] = [];

      for (const comp of comps) {
        const pad = 2;
        const x0 = Math.max(0, comp.minX - pad);
        const y0 = Math.max(0, comp.minY - pad);
        const x1 = Math.min(w - 1, comp.maxX + pad);
        const y1 = Math.min(h - 1, comp.maxY + pad);
        const sw = x1 - x0 + 1;
        const sh = y1 - y0 + 1;

        const cellCanvas = document.createElement('canvas');
        cellCanvas.width = sw;
        cellCanvas.height = sh;
        const cCtx = cellCanvas.getContext('2d')!;
        const cellImgData = cCtx.createImageData(sw, sh);
        const dst = cellImgData.data;

        for (let ly = 0; ly < sh; ly++) {
          const gy = y0 + ly;
          for (let lx = 0; lx < sw; lx++) {
            const gx = x0 + lx;
            const gIdx = gy * w + gx;
            const dOff = (ly * sw + lx) * 4;
            const belongsHere = compLabel[gIdx] === comp.id || ink[gIdx] === 0;
            if (belongsHere) {
              const sOff = gIdx * 4;
              dst[dOff] = masterData[sOff];
              dst[dOff + 1] = masterData[sOff + 1];
              dst[dOff + 2] = masterData[sOff + 2];
              dst[dOff + 3] = 255;
            } else {
              dst[dOff] = 255;
              dst[dOff + 1] = 255;
              dst[dOff + 2] = 255;
              dst[dOff + 3] = 255;
            }
          }
        }

        const visited = new Uint8Array(sw * sh);
        const cQueue = new Int32Array(sw * sh);
        let qHead = 0;
        let qTail = 0;

        const isWhiteBg = (idx: number): boolean => {
          const p = idx * 4;
          const r = dst[p];
          const g = dst[p + 1];
          const b = dst[p + 2];
          const lum = (r + g + b) / 3;
          const minC = Math.min(r, g, b);
          return lum > 246 && minC > 242;
        };

        const push = (lx: number, ly: number) => {
          if (lx < 0 || ly < 0 || lx >= sw || ly >= sh) return;
          const idx = ly * sw + lx;
          if (visited[idx] || !isWhiteBg(idx)) return;
          visited[idx] = 1;
          cQueue[qTail++] = idx;
        };

        for (let lx = 0; lx < sw; lx++) {
          push(lx, 0);
          push(lx, sh - 1);
        }
        for (let ly = 0; ly < sh; ly++) {
          push(0, ly);
          push(sw - 1, ly);
        }

        while (qHead < qTail) {
          const idx = cQueue[qHead++];
          dst[idx * 4 + 3] = 0;
          const lx = idx % sw;
          const ly = (idx - lx) / sw;
          push(lx + 1, ly);
          push(lx - 1, ly);
          push(lx, ly + 1);
          push(lx, ly - 1);
        }

        const pocketVis = new Uint8Array(sw * sh);
        const isPureCutoutWhite = (idx: number): boolean => {
          const p = idx * 4;
          return dst[p + 3] > 0 && dst[p] > 240 && dst[p + 1] > 240 && dst[p + 2] > 240;
        };
        for (let ly = 1; ly < sh - 1; ly++) {
          for (let lx = 1; lx < sw - 1; lx++) {
            const startIdx = ly * sw + lx;
            if (pocketVis[startIdx] || !isPureCutoutWhite(startIdx)) continue;
            let pHead = 0;
            let pTail = 0;
            pocketVis[startIdx] = 1;
            cQueue[pTail++] = startIdx;
            const cells: number[] = [];
            let pMinX = lx;
            let pMaxX = lx;
            let pMinY = ly;
            let pMaxY = ly;
            let borderTotal = 0;
            let borderColored = 0;

            while (pHead < pTail) {
              const cur = cQueue[pHead++];
              cells.push(cur);
              const cx = cur % sw;
              const cy = (cur - cx) / sw;
              if (cx < pMinX) pMinX = cx;
              if (cx > pMaxX) pMaxX = cx;
              if (cy < pMinY) pMinY = cy;
              if (cy > pMaxY) pMaxY = cy;
              const neighbors = [
                cx > 0 ? cur - 1 : -1,
                cx + 1 < sw ? cur + 1 : -1,
                cy > 0 ? cur - sw : -1,
                cy + 1 < sh ? cur + sw : -1,
              ];
              for (const nIdx of neighbors) {
                if (nIdx < 0 || dst[nIdx * 4 + 3] === 0) continue;
                if (isPureCutoutWhite(nIdx)) {
                  if (!pocketVis[nIdx]) {
                    pocketVis[nIdx] = 1;
                    cQueue[pTail++] = nIdx;
                  }
                } else {
                  borderTotal++;
                  const np = nIdx * 4;
                  if (Math.min(dst[np], dst[np + 1], dst[np + 2]) < 185) {
                    borderColored++;
                  }
                }
              }
            }

            const pw = pMaxX - pMinX + 1;
            const ph = pMaxY - pMinY + 1;
            if (
              cells.length >= 40 &&
              pw >= 5 &&
              ph >= 5 &&
              borderColored / (borderTotal || 1) >= 0.5
            ) {
              for (const cur of cells) {
                dst[cur * 4 + 3] = 0;
              }
            }
          }
        }

        const isTransparent = (lx: number, ly: number): boolean => {
          if (lx < 0 || ly < 0 || lx >= sw || ly >= sh) return true;
          return dst[(ly * sw + lx) * 4 + 3] === 0;
        };

        // Step 1: Trim only isolated near-white corner strays (>= 3 transparent 4-neighbors)
        const isolated: number[] = [];
        for (let ly = 0; ly < sh; ly++) {
          for (let lx = 0; lx < sw; lx++) {
            const idx = ly * sw + lx;
            const p = idx * 4;
            if (dst[p + 3] === 0) continue;
            const tCount =
              (isTransparent(lx - 1, ly) ? 1 : 0) +
              (isTransparent(lx + 1, ly) ? 1 : 0) +
              (isTransparent(lx, ly - 1) ? 1 : 0) +
              (isTransparent(lx, ly + 1) ? 1 : 0);
            if (tCount >= 3) {
              const lum = (dst[p] + dst[p + 1] + dst[p + 2]) / 3;
              const minC = Math.min(dst[p], dst[p + 1], dst[p + 2]);
              if (lum > 235 && minC > 228) isolated.push(idx);
            }
          }
        }
        for (const idx of isolated) {
          dst[idx * 4 + 3] = 0;
        }

        // Step 2: Smooth anti-halo alpha unmixing on 2px outer border
        // Removes chalky JPEG off-white fringe on dark UI without biting into white fur or silver hair
        const haloUpdates: Array<[number, number, number, number, number]> = [];
        for (let ly = 1; ly < sh - 1; ly++) {
          for (let lx = 1; lx < sw - 1; lx++) {
            const idx = ly * sw + lx;
            const p = idx * 4;
            if (dst[p + 3] === 0) continue;
            const touchesBg =
              isTransparent(lx - 1, ly) ||
              isTransparent(lx + 1, ly) ||
              isTransparent(lx, ly - 1) ||
              isTransparent(lx, ly + 1);
            const nearBg =
              touchesBg ||
              isTransparent(lx - 2, ly) ||
              isTransparent(lx + 2, ly) ||
              isTransparent(lx, ly - 2) ||
              isTransparent(lx, ly + 2);
            if (!nearBg) continue;

            let sr = 0;
            let sg = 0;
            let sb = 0;
            let count = 0;
            for (let dy = -2; dy <= 2; dy++) {
              for (let dx = -2; dx <= 2; dx++) {
                if (dx === 0 && dy === 0) continue;
                const nx = lx + dx;
                const ny = ly + dy;
                if (nx < 0 || ny < 0 || nx >= sw || ny >= sh) continue;
                if (isTransparent(nx, ny)) continue;
                const nTouchesBg =
                  isTransparent(nx - 1, ny) ||
                  isTransparent(nx + 1, ny) ||
                  isTransparent(nx, ny - 1) ||
                  isTransparent(nx, ny + 1);
                if (nTouchesBg) continue;
                const np = (ny * sw + nx) * 4;
                sr += dst[np];
                sg += dst[np + 1];
                sb += dst[np + 2];
                count++;
              }
            }
            if (count === 0) continue;
            const ir = Math.round(sr / count);
            const ig = Math.round(sg / count);
            const ib = Math.round(sb / count);
            const r = dst[p];
            const g = dst[p + 1];
            const b = dst[p + 2];
            const lum = (r + g + b) / 3;
            const iLum = (ir + ig + ib) / 3;
            const minC = Math.min(r, g, b);
            const iMin = Math.min(ir, ig, ib);

            if (iLum < 224 && lum > iLum + 16 && minC > iMin + 12) {
              const rawAlpha = (252 - lum) / Math.max(24, 252 - iLum);
              const clampedAlpha = Math.max(0, Math.min(1, rawAlpha));
              if (clampedAlpha < 0.16 && touchesBg) {
                haloUpdates.push([p, ir, ig, ib, 0]);
              } else {
                const blend = touchesBg ? Math.max(0.24, clampedAlpha) : Math.max(0.65, clampedAlpha);
                haloUpdates.push([p, ir, ig, ib, Math.round(blend * 255)]);
              }
            } else if (touchesBg && lum > 243 && minC > 238) {
              // Soften very bright outermost rim on white-fur/hair characters so edges aren't razor-jagged
              haloUpdates.push([p, r, g, b, 195]);
            }
          }
        }
        for (const [p, ir, ig, ib, a] of haloUpdates) {
          dst[p] = ir;
          dst[p + 1] = ig;
          dst[p + 2] = ib;
          dst[p + 3] = a;
        }

        let cMinX = sw;
        let cMinY = sh;
        let cMaxX = 0;
        let cMaxY = 0;
        for (let ly = 0; ly < sh; ly++) {
          for (let lx = 0; lx < sw; lx++) {
            if (dst[(ly * sw + lx) * 4 + 3] > 20) {
              if (lx < cMinX) cMinX = lx;
              if (lx > cMaxX) cMaxX = lx;
              if (ly < cMinY) cMinY = ly;
              if (ly > cMaxY) cMaxY = ly;
            }
          }
        }

        cCtx.putImageData(cellImgData, 0, 0);

        const cropW = Math.max(1, cMaxX - cMinX + 1);
        const cropH = Math.max(1, cMaxY - cMinY + 1);
        const cropped = document.createElement('canvas');
        cropped.width = cropW;
        cropped.height = cropH;
        cropped
          .getContext('2d')!
          .drawImage(cellCanvas, cMinX, cMinY, cropW, cropH, 0, 0, cropW, cropH);
        results.push(cropped);
      }

      cachedSheetSprites = results;
      resolve(results);
    };
    img.onerror = () => resolve([]);
    img.src = '/assets/aistudio/IMG_3138_c5205bd7.jpeg';
  });
  return sheetSpritesPromise;
}

export function getCosmeticImageUrl(cosmetic: CosmeticItem, scale = 5): string {
  const key = `${cosmetic.id}_${scale}`;
  const cached = cosmeticThumbCache.get(key);
  if (cached) return cached;

  const gridH = cosmetic.pixelGrid.length;
  const gridW = Math.max(16, ...cosmetic.pixelGrid.map((r) => r.length));
  const canvas = document.createElement('canvas');
  const pad = 2;
  const size = Math.max(gridW, gridH) + pad * 2;
  canvas.width = size * scale;
  canvas.height = size * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.imageSmoothingEnabled = false;

  const startY = Math.floor((size - gridH) / 2);
  for (let y = 0; y < gridH; y++) {
    const row = cosmetic.pixelGrid[y];
    const startX = Math.floor((size - row.length) / 2);
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const color = cosmetic.palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect((x + startX) * scale, (y + startY) * scale, scale, scale);
    }
  }

  const url = canvas.toDataURL('image/png');
  cosmeticThumbCache.set(key, url);
  return url;
}

export type HeadStyle = 'hair' | 'hat' | 'ears' | 'hood' | 'helm' | 'crown';

export interface CharacterAnatomy {
  totalRows: number;
  headRow: number;
  eyeRow: number;
  shoulderRow: number;
  chestRow: number;
  waistRow: number;
  feetRow: number;
  torsoHalfW: number;
  headHalfW: number;
  widthScale: number;
  hatTipRow?: number;
  headStyle: HeadStyle;
  weaponSide: 'left' | 'right';
  hasTail?: boolean;
  bareTorso?: boolean;
}

const CHARACTER_ANATOMY_MAP: Record<string, CharacterAnatomy> = {
  char_01_ember_witch: { totalRows: 21, headRow: 4, eyeRow: 7.5, shoulderRow: 12, chestRow: 14, waistRow: 16, feetRow: 20, torsoHalfW: 7, headHalfW: 7, widthScale: 0.90, hatTipRow: 0, headStyle: 'hat', weaponSide: 'left' },
  char_02_coral_diver: { totalRows: 20, headRow: 1, eyeRow: 6.5, shoulderRow: 11, chestRow: 13, waistRow: 15, feetRow: 19, torsoHalfW: 7, headHalfW: 7, widthScale: 0.90, headStyle: 'helm', weaponSide: 'right' },
  char_03_sun_paladin: { totalRows: 20, headRow: 2, eyeRow: 6.5, shoulderRow: 11, chestRow: 13, waistRow: 15, feetRow: 19, torsoHalfW: 7, headHalfW: 7, widthScale: 0.90, hatTipRow: 0, headStyle: 'helm', weaponSide: 'right' },
  char_04_bento_chef: { totalRows: 20, headRow: 3, eyeRow: 6.5, shoulderRow: 11, chestRow: 13, waistRow: 15, feetRow: 19, torsoHalfW: 7, headHalfW: 7, widthScale: 0.90, hatTipRow: 0, headStyle: 'hat', weaponSide: 'right' },
  char_05_neon_skater: { totalRows: 19, headRow: 0, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, headStyle: 'hat', weaponSide: 'right' },
  char_06_mushroom_druid: { totalRows: 20, headRow: 3, eyeRow: 6.5, shoulderRow: 11, chestRow: 13, waistRow: 15, feetRow: 19, torsoHalfW: 7, headHalfW: 7, widthScale: 0.92, hatTipRow: 0, headStyle: 'hat', weaponSide: 'right' },
  char_07_clockwork_tinker: { totalRows: 20, headRow: 2, eyeRow: 6.5, shoulderRow: 11, chestRow: 13, waistRow: 15, feetRow: 19, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, hatTipRow: 0, headStyle: 'hat', weaponSide: 'right' },
  char_08_phantom_duelist: { totalRows: 20, headRow: 2, eyeRow: 6.5, shoulderRow: 11, chestRow: 13, waistRow: 15, feetRow: 19, torsoHalfW: 7, headHalfW: 7, widthScale: 0.90, hatTipRow: 0, headStyle: 'hat', weaponSide: 'right' },
  char_09_bamboo_panda: { totalRows: 18, headRow: 1, eyeRow: 4, shoulderRow: 9, chestRow: 11, waistRow: 12, feetRow: 17, torsoHalfW: 8, headHalfW: 7, widthScale: 0.92, headStyle: 'ears', weaponSide: 'right' },
  char_10_citrus_ranger: { totalRows: 19, headRow: 2, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, hatTipRow: 0, headStyle: 'hood', weaponSide: 'right' },
  char_11_thunder_jarl: { totalRows: 19, headRow: 2, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 7, widthScale: 0.92, hatTipRow: 0, headStyle: 'helm', weaponSide: 'left' },
  char_12_cyber_medic: { totalRows: 19, headRow: 0, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, headStyle: 'helm', weaponSide: 'right' },
  char_13_honey_bee: { totalRows: 21, headRow: 3, eyeRow: 7, shoulderRow: 11, chestRow: 13, waistRow: 15, feetRow: 20, torsoHalfW: 6, headHalfW: 6, widthScale: 0.90, hatTipRow: 0, headStyle: 'hood', weaponSide: 'right' },
  char_14_desert_falconer: { totalRows: 19, headRow: 0, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, headStyle: 'hood', weaponSide: 'right' },
  char_15_koi_samurai: { totalRows: 19, headRow: 2, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 7, widthScale: 0.92, hatTipRow: 0, headStyle: 'helm', weaponSide: 'right' },
  char_16_cloud_monk: { totalRows: 19, headRow: 0, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, headStyle: 'hair', weaponSide: 'right' },
  char_17_alpine_yeti: { totalRows: 20, headRow: 1, eyeRow: 4.5, shoulderRow: 9, chestRow: 12, waistRow: 14, feetRow: 19, torsoHalfW: 6, headHalfW: 7, widthScale: 0.92, hatTipRow: 0, headStyle: 'ears', weaponSide: 'right' },
  char_18_rose_bard: { totalRows: 19, headRow: 2, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, hatTipRow: 0, headStyle: 'hat', weaponSide: 'right' },
  char_19_canyon_sheriff: { totalRows: 19, headRow: 2, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 7, widthScale: 0.90, hatTipRow: 0, headStyle: 'hat', weaponSide: 'right' },
  char_20_shadow_fox: { totalRows: 19, headRow: 2, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, hatTipRow: 0, headStyle: 'ears', weaponSide: 'right', hasTail: true },
  char_21_lava_forge: { totalRows: 19, headRow: 1, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 6, widthScale: 0.92, headStyle: 'helm', weaponSide: 'right' },
  char_22_astro_cat: { totalRows: 17, headRow: 1, eyeRow: 4, shoulderRow: 8, chestRow: 10, waistRow: 12, feetRow: 16, torsoHalfW: 8, headHalfW: 7, widthScale: 0.92, headStyle: 'helm', weaponSide: 'right', hasTail: true },
  char_23_cactus_amigo: { totalRows: 17, headRow: 2, eyeRow: 4, shoulderRow: 9, chestRow: 10, waistRow: 11, feetRow: 16, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, hatTipRow: 0, headStyle: 'crown', weaponSide: 'right' },
  char_24_star_mage: { totalRows: 20, headRow: 3, eyeRow: 6.5, shoulderRow: 11, chestRow: 13, waistRow: 15, feetRow: 19, torsoHalfW: 7, headHalfW: 7, widthScale: 0.90, hatTipRow: 0, headStyle: 'hat', weaponSide: 'left' },
  char_25_shark_swimmer: { totalRows: 19, headRow: 2, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, hatTipRow: 0, headStyle: 'hood', weaponSide: 'right' },
  char_26_lantern_ghost: { totalRows: 14, headRow: 1, eyeRow: 4, shoulderRow: 7, chestRow: 9, waistRow: 10, feetRow: 13, torsoHalfW: 7, headHalfW: 6, widthScale: 0.92, headStyle: 'hood', weaponSide: 'left', hasTail: true },
  char_27_emerald_dragon: { totalRows: 21, headRow: 2, eyeRow: 3, shoulderRow: 9, chestRow: 11, waistRow: 13, feetRow: 20, torsoHalfW: 8, headHalfW: 6, widthScale: 0.92, hatTipRow: 0, headStyle: 'ears', weaponSide: 'right', hasTail: true },
  char_28_penguin_knight: { totalRows: 17, headRow: 2, eyeRow: 4, shoulderRow: 7, chestRow: 9, waistRow: 11, feetRow: 16, torsoHalfW: 7, headHalfW: 6, widthScale: 0.92, hatTipRow: 0, headStyle: 'crown', weaponSide: 'right' },
  char_29_robot_bmo: { totalRows: 17, headRow: 2, eyeRow: 5, shoulderRow: 9, chestRow: 10, waistRow: 11, feetRow: 16, torsoHalfW: 7, headHalfW: 6, widthScale: 0.92, hatTipRow: 0, headStyle: 'helm', weaponSide: 'right' },
  char_30_frog_prince: { totalRows: 15, headRow: 1, eyeRow: 2, shoulderRow: 6, chestRow: 8, waistRow: 10, feetRow: 14, torsoHalfW: 8, headHalfW: 6, widthScale: 0.92, hatTipRow: 0, headStyle: 'crown', weaponSide: 'right' },
  char_31_phoenix_valkyrie: { totalRows: 19, headRow: 1, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, hatTipRow: 0, headStyle: 'crown', weaponSide: 'right' },
  char_32_owl_sage: { totalRows: 17, headRow: 1, eyeRow: 4, shoulderRow: 7, chestRow: 9, waistRow: 11, feetRow: 16, torsoHalfW: 7, headHalfW: 6, widthScale: 0.92, hatTipRow: 0, headStyle: 'ears', weaponSide: 'right' },
  char_33_slime_hero: { totalRows: 12, headRow: 1, eyeRow: 5, shoulderRow: 7, chestRow: 8, waistRow: 9, feetRow: 11, torsoHalfW: 7, headHalfW: 6, widthScale: 0.92, hatTipRow: 0, headStyle: 'helm', weaponSide: 'right', hasTail: true },
  char_34_sunflower_sprite: { totalRows: 19, headRow: 1, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 7, widthScale: 0.92, hatTipRow: 0, headStyle: 'crown', weaponSide: 'right' },
  char_35_vitachow_champion: { totalRows: 19, headRow: 0, eyeRow: 5.5, shoulderRow: 10, chestRow: 12, waistRow: 14, feetRow: 18, torsoHalfW: 7, headHalfW: 6, widthScale: 0.90, headStyle: 'hair', weaponSide: 'right' },
  char_36_celestial_wolf: { totalRows: 17, headRow: 2, eyeRow: 4, shoulderRow: 8, chestRow: 9, waistRow: 10, feetRow: 16, torsoHalfW: 8, headHalfW: 7, widthScale: 0.92, hatTipRow: 0, headStyle: 'ears', weaponSide: 'right', hasTail: true },
  char_37_thunder_tiger: { totalRows: 17, headRow: 2, eyeRow: 4, shoulderRow: 8, chestRow: 9, waistRow: 10, feetRow: 16, torsoHalfW: 8, headHalfW: 7, widthScale: 0.92, hatTipRow: 0, headStyle: 'ears', weaponSide: 'right', hasTail: true },
  char_38_jade_kirin: { totalRows: 18, headRow: 3, eyeRow: 4, shoulderRow: 9, chestRow: 10, waistRow: 11, feetRow: 17, torsoHalfW: 8, headHalfW: 6, widthScale: 0.92, hatTipRow: 0, headStyle: 'crown', weaponSide: 'right', hasTail: true },
  char_39_eclipse_panther: { totalRows: 16, headRow: 1, eyeRow: 4, shoulderRow: 7, chestRow: 8, waistRow: 9, feetRow: 15, torsoHalfW: 8, headHalfW: 7, widthScale: 0.92, hatTipRow: 0, headStyle: 'ears', weaponSide: 'right', hasTail: true },
  char_40_sunfire_griffin: { totalRows: 16, headRow: 1, eyeRow: 3, shoulderRow: 6, chestRow: 8, waistRow: 9, feetRow: 15, torsoHalfW: 8, headHalfW: 6, widthScale: 0.92, hatTipRow: 0, headStyle: 'crown', weaponSide: 'right', hasTail: true },
  char_41_abyssal_leviathan: { totalRows: 16, headRow: 1, eyeRow: 3, shoulderRow: 7, chestRow: 9, waistRow: 11, feetRow: 15, torsoHalfW: 8, headHalfW: 6, widthScale: 0.92, hatTipRow: 0, headStyle: 'crown', weaponSide: 'right', hasTail: true },
  char_42_aurora_stag: { totalRows: 17, headRow: 2, eyeRow: 4, shoulderRow: 8, chestRow: 9, waistRow: 10, feetRow: 16, torsoHalfW: 8, headHalfW: 6, widthScale: 0.92, hatTipRow: 0, headStyle: 'crown', weaponSide: 'right', hasTail: true },
};

const NATURAL_ANIMAL_IDS = new Set([
  'char_09_bamboo_panda',
  'char_22_astro_cat',
  'char_27_emerald_dragon',
  'char_28_penguin_knight',
  'char_30_frog_prince',
  'char_32_owl_sage',
  'char_36_celestial_wolf',
  'char_37_thunder_tiger',
  'char_38_jade_kirin',
  'char_39_eclipse_panther',
  'char_40_sunfire_griffin',
  'char_41_abyssal_leviathan',
  'char_42_aurora_stag',
]);

export function getCharacterAnatomy(charId: string): CharacterAnatomy {
  return (
    CHARACTER_ANATOMY_MAP[charId] ?? {
      totalRows: 20,
      headRow: 2,
      eyeRow: 6,
      shoulderRow: 10,
      chestRow: 12,
      waistRow: 14,
      feetRow: 19,
      torsoHalfW: 5,
      headHalfW: 5,
      widthScale: 0.90,
      headStyle: 'hair',
      weaponSide: 'right',
    }
  );
}

function adjustHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * factor)));
  const g = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * factor)));
  const b = Math.min(255, Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * factor)));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

interface SheetMeasurements {
  headMidColL: number;
  headMidColR: number;
  headCL: number;
  headCR: number;
  shoulderColL: number;
  shoulderColR: number;
  torsoCL: number;
  torsoCR: number;
  handColL: number;
  handColR: number;
  bootColL: number;
  bootColR: number;
}

/**
 * Measures true head center (headCL/headCR) separately from torso center (torsoCL/torsoCR)
 * so asymmetric characters with tails, bows, hammers, or scarves never get off-center crowns or glasses.
 */
function measureSheetCharacter(
  spriteCanvas: HTMLCanvasElement,
  anatomy: CharacterAnatomy,
  gridCols: number
): SheetMeasurements {
  const ctx = spriteCanvas.getContext('2d');
  const midL = Math.floor((gridCols - 1) / 2);
  const midR = Math.ceil((gridCols - 1) / 2);
  if (!ctx) {
    return {
      headMidColL: midL - 4, headMidColR: midR + 4,
      headCL: midL, headCR: midR,
      shoulderColL: midL - 4, shoulderColR: midR + 4,
      torsoCL: midL, torsoCR: midR,
      handColL: midL - 5, handColR: midR + 5,
      bootColL: midL - 3, bootColR: midR + 3,
    };
  }

  const sw = spriteCanvas.width;
  const sh = spriteCanvas.height;
  const img = ctx.getImageData(0, 0, sw, sh).data;

  // Find longest contiguous opaque segment on a scan row (ignores detached weapon/bow/scarf tips!)
  const spanAtRow = (rowIdx: number, preferBodySpan = true) => {
    const py = Math.max(0, Math.min(sh - 1, Math.round((rowIdx / anatomy.totalRows) * (sh - 1))));
    const segments: Array<{ start: number; end: number; len: number }> = [];
    let start = -1;
    for (let x = 0; x < sw; x++) {
      const opaque = img[(py * sw + x) * 4 + 3] > 90;
      if (opaque && start === -1) start = x;
      if (!opaque && start !== -1) {
        segments.push({ start, end: x - 1, len: x - start });
        start = -1;
      }
    }
    if (start !== -1) segments.push({ start, end: sw - 1, len: sw - start });

    if (segments.length === 0) {
      return { l: Math.max(0, midL - 4), r: Math.min(gridCols - 1, midR + 4) };
    }

    let chosen = segments[0];
    if (preferBodySpan) {
      for (const seg of segments) {
        if (seg.len > chosen.len) chosen = seg;
      }
    } else {
      chosen = { start: segments[0].start, end: segments[segments.length - 1].end, len: 0 };
    }

    const l = Math.max(0, Math.round((chosen.start / sw) * (gridCols - 1)));
    const r = Math.min(gridCols - 1, Math.round((chosen.end / sw) * (gridCols - 1)));
    return { l, r };
  };

  const headSpan = spanAtRow(anatomy.eyeRow, true);
  const headCL = Math.floor((headSpan.l + headSpan.r) / 2);
  const headCR = Math.ceil((headSpan.l + headSpan.r) / 2);

  const shSpanLongest = spanAtRow(anatomy.shoulderRow, true);
  const shSpanAll = spanAtRow(anatomy.shoulderRow, false);
  const armReachL = headCL - shSpanAll.l;
  const armReachR = shSpanAll.r - headCR;
  const isSymmetricArms = Math.abs(armReachL - armReachR) <= 2;
  const shSpan = isSymmetricArms ? shSpanAll : shSpanLongest;

  // Constrain shoulder edges around head center so left bows/quivers/scarves/capes
  // never drag torsoCL/torsoCR or shoulder pauldrons off the character's actual body.
  const maxTorsoReach = anatomy.torsoHalfW + 1;
  let shoulderColL = Math.max(headCL - maxTorsoReach, Math.min(shSpan.l, headCL - 2));
  let shoulderColR = Math.min(headCR + maxTorsoReach, Math.max(shSpan.r, headCR + 2));
  if (isSymmetricArms) {
    const symReach = Math.max(headCL - shoulderColL, shoulderColR - headCR);
    shoulderColL = Math.max(0, headCL - symReach);
    shoulderColR = Math.min(gridCols - 1, headCR + symReach);
  }
  const torsoSpanMid = (shoulderColL + shoulderColR) / 2;
  const headSpanMid = (headCL + headCR) / 2;
  const blendedMid = isSymmetricArms ? headSpanMid : headSpanMid * 0.65 + torsoSpanMid * 0.35;
  const torsoCL = Math.floor(blendedMid);
  const torsoCR = Math.ceil(blendedMid);

  const hSpan = spanAtRow(anatomy.shoulderRow + 3, false);
  const handColL = isSymmetricArms
    ? shoulderColL
    : Math.max(0, Math.max(torsoCL - anatomy.torsoHalfW - 2, Math.min(shoulderColL - 1, hSpan.l)));
  const handColR = isSymmetricArms
    ? shoulderColR
    : Math.min(gridCols - 1, Math.min(torsoCR + anatomy.torsoHalfW + 2, Math.max(shoulderColR + 1, hSpan.r)));

  const bootSpan = spanAtRow(anatomy.feetRow - 1, false);

  return {
    headMidColL: headSpan.l,
    headMidColR: headSpan.r,
    headCL,
    headCR,
    shoulderColL,
    shoulderColR,
    torsoCL,
    torsoCR,
    handColL,
    handColR,
    bootColL: Math.max(torsoCL - 4, Math.min(torsoCL - 1, bootSpan.l)),
    bootColR: Math.min(torsoCR + 4, Math.max(torsoCR + 1, bootSpan.r)),
  };
}

/**
 * Evolves sheet sprites directly at the pixel level:
 * - Lv 5+: Boot/foot cuff metallic upgrade
 * - Lv 15+: Richer armor/cloth contrast + collar/hem accent
 * - Lv 30+: Leg greaves & chest contrast boost
 */
function createEvolvedSheetSprite(
  base: HTMLCanvasElement,
  level: number,
  _profile: CharacterUpgradeProfile
): HTMLCanvasElement {
  if (level < 20) return base;
  const w = base.width;
  const h = base.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return base;
  ctx.drawImage(base, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // Smooth saturation & richness upgrade without any hard horizontal band cuts
  // or binary outline thresholds that create JPEG edge speckling.
  const satBoost = level >= 40 ? 1.16 : 1.09;
  const conBoost = level >= 40 ? 1.05 : 1.02;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 20) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];

    // Smooth skin protection (continuous weight instead of binary cutoff)
    const isWarmSkin = r > 185 && g > 135 && g < 225 && b > 85 && b < 180 && r > g && g > b;
    if (isWarmSkin) continue;

    const avg = (r + g + b) / 3;
    const nr = avg + (r - avg) * satBoost;
    const ng = avg + (g - avg) * satBoost;
    const nb = avg + (b - avg) * satBoost;

    data[i] = Math.min(255, Math.max(0, Math.round(128 + (nr - 128) * conBoost)));
    data[i + 1] = Math.min(255, Math.max(0, Math.round(128 + (ng - 128) * conBoost)));
    data[i + 2] = Math.min(255, Math.max(0, Math.round(128 + (nb - 128) * conBoost)));
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

const SHEET_COUSIN_HUE_SHIFTS: Record<number, number> = {
  1: 210, // Crimson -> Azure
  2: 330, // Blue -> Coral Pink
  3: 270, // Rose -> Royal Violet
  4: 195, // Amber -> Lunar Cyan
  5: 140, // Red/Blue -> Neon Emerald
  6: 205, // Orange -> Cobalt
  7: 35,  // Green -> Autumn Gold
  8: 45,  // Indigo -> Dawn Gold
  9: 170, // Ice -> Ember
  10: 215, // Pink -> Sapphire
  11: 180, // Brown -> Steel Silver
  12: 350, // Violet -> Crimson
  13: 150, // Cobalt -> Crimson
  14: 195, // Red -> Frost
  15: 345, // Emerald -> Ruby
  16: 210, // White/Ice -> Obsidian/Amber
  17: 275, // Green -> Dusk Violet
  18: 190, // Woodland -> Winter Cyan
  19: 220, // Gold -> Shadow Indigo
  20: 215, // Crimson -> Cobalt
  21: 155, // Sea -> Crimson
};

function createCousinSheetSprite(base: HTMLCanvasElement, charIndex: number): HTMLCanvasElement {
  const shiftDeg = SHEET_COUSIN_HUE_SHIFTS[charIndex] ?? 180;
  const w = base.width;
  const h = base.height;
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return base;
  ctx.drawImage(base, 0, 0);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 20) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;

    const r255 = data[i];
    const g255 = data[i + 1];
    const b255 = data[i + 2];
    const isWarmSkin =
      r255 > 180 && g255 > 130 && g255 < 230 && b255 > 80 && b255 < 185 && r255 > g255 && g255 > b255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    const l = (max + min) / 2;
    if (isWarmSkin || d < 0.08 || l < 0.12 || l > 0.92) continue;

    let hue = 0;
    if (max === r) hue = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) hue = ((b - r) / d + 2) / 6;
    else hue = ((r - g) / d + 4) / 6;

    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const nh = (hue + shiftDeg / 360) % 1;

    const hue2rgb = (p: number, q: number, t: number) => {
      let tt = t;
      if (tt < 0) tt += 1;
      if (tt > 1) tt -= 1;
      if (tt < 1 / 6) return p + (q - p) * 6 * tt;
      if (tt < 1 / 2) return q;
      if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
      return p;
    };

    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    data[i] = Math.round(hue2rgb(p, q, nh + 1 / 3) * 255);
    data[i + 1] = Math.round(hue2rgb(p, q, nh) * 255);
    data[i + 2] = Math.round(hue2rgb(p, q, nh - 1 / 3) * 255);
  }

  ctx.putImageData(imgData, 0, 0);
  return out;
}

function drawTailoredCosmetic(
  ctx: CanvasRenderingContext2D,
  cos: CosmeticItem,
  anatomy: CharacterAnatomy,
  headCx: number,
  torsoCx: number,
  topY: number,
  u: number,
  fittedHeadWidthCols: number,
  fittedShoulderWidthCols: number
) {
  const grid = cos.pixelGrid;
  const gridH = grid.length;
  const gridW = Math.max(16, ...grid.map((r) => r.length));
  const palette = cos.palette;

  let anchorRow: number;
  let targetSpanCols: number;
  let centerX: number;

  if (cos.slot === 'eyewear') {
    anchorRow = Math.round(anatomy.eyeRow - gridH * 0.45);
    targetSpanCols = Math.max(9, Math.min(14, fittedHeadWidthCols));
    centerX = headCx;
  } else if (cos.slot === 'head') {
    const isHat = anatomy.headStyle === 'hat' || anatomy.headStyle === 'helm' || anatomy.headStyle === 'crown';
    const baseRow = isHat && anatomy.hatTipRow !== undefined ? anatomy.hatTipRow : anatomy.headRow;
    const isCowl = cos.id.includes('hood');
    anchorRow = isCowl ? Math.round(baseRow - 1) : Math.round(baseRow - gridH + 1);
    targetSpanCols = Math.max(10, Math.min(16, Math.max(gridW, fittedHeadWidthCols + 2)));
    centerX = headCx;
  } else if (cos.slot === 'shoulders') {
    const isWings = cos.id.includes('wing') || gridW > 16;
    anchorRow = Math.round(anatomy.shoulderRow - (isWings ? 2.5 : cos.layer === 'front' ? 0.5 : 0));
    targetSpanCols = isWings
      ? Math.max(gridW, fittedShoulderWidthCols + 6)
      : Math.max(12, Math.min(16, fittedShoulderWidthCols + 2));
    centerX = torsoCx;
  } else {
    anchorRow = Math.round(anatomy.chestRow - gridH / 2);
    targetSpanCols = Math.max(gridW, Math.max(16, fittedShoulderWidthCols + 5));
    centerX = torsoCx;
  }

  const wScale = targetSpanCols / gridW;
  const startX = Math.round(centerX - (targetSpanCols * u) / 2);
  const startY = topY + anchorRow * u;

  for (let y = 0; y < gridH; y++) {
    const row = grid[y];
    const py = startY + y * u;
    const rowOffsetCols = Math.floor((gridW - row.length) / 2);
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const col = palette[ch];
      if (!col) continue;

      const gx = x + rowOffsetCols;
      const px1 = startX + Math.round(gx * wScale) * u;
      const px2 = startX + Math.round((gx + 1) * wScale) * u;
      const pw = Math.max(u, px2 - px1);

      ctx.fillStyle = col;
      ctx.fillRect(px1, py, pw, u);
    }
  }
}

class PixelGridLayer {
  private pixels = new Map<string, string>();
  private subRects: Array<{ col: number; row: number; w: number; h: number; color: string }> = [];

  set(col: number, row: number, color: string) {
    this.pixels.set(`${Math.round(col)},${Math.round(row)}`, color);
  }

  setIfEmpty(col: number, row: number, color: string) {
    const key = `${Math.round(col)},${Math.round(row)}`;
    if (!this.pixels.has(key)) {
      this.pixels.set(key, color);
    }
  }

  setSub(col: number, row: number, w: number, h: number, color: string) {
    this.subRects.push({ col, row, w, h, color });
  }

  render(ctx: CanvasRenderingContext2D, originX: number, originY: number, u: number, dpr = 1) {
    for (const [key, color] of this.pixels.entries()) {
      const comma = key.indexOf(',');
      const col = Number(key.slice(0, comma));
      const row = Number(key.slice(comma + 1));
      const x1 = Math.round((originX + col * u) * dpr) / dpr;
      const y1 = Math.round((originY + row * u) * dpr) / dpr;
      const x2 = Math.round((originX + (col + 1) * u) * dpr) / dpr;
      const y2 = Math.round((originY + (row + 1) * u) * dpr) / dpr;
      ctx.fillStyle = color;
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
    }
    for (const r of this.subRects) {
      const x1 = Math.round((originX + r.col * u) * dpr) / dpr;
      const y1 = Math.round((originY + r.row * u) * dpr) / dpr;
      const x2 = Math.round((originX + (r.col + r.w) * u) * dpr) / dpr;
      const y2 = Math.round((originY + (r.row + r.h) * u) * dpr) / dpr;
      ctx.fillStyle = r.color;
      ctx.fillRect(x1, y1, Math.max(1 / dpr, x2 - x1), Math.max(1 / dpr, y2 - y1));
    }
  }

  renderWithOutline(
    ctx: CanvasRenderingContext2D,
    originX: number,
    originY: number,
    u: number,
    dpr = 1,
    outlineColor = '#090C14'
  ) {
    const outlineCoords = new Set<string>();
    const dirs: Array<[number, number]> = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];
    for (const key of this.pixels.keys()) {
      const comma = key.indexOf(',');
      const col = Number(key.slice(0, comma));
      const row = Number(key.slice(comma + 1));
      for (const [dx, dy] of dirs) {
        const nKey = `${col + dx},${row + dy}`;
        if (!this.pixels.has(nKey)) {
          outlineCoords.add(nKey);
        }
      }
    }
    ctx.fillStyle = outlineColor;
    for (const nKey of outlineCoords) {
      const comma = nKey.indexOf(',');
      const col = Number(nKey.slice(0, comma));
      const row = Number(nKey.slice(comma + 1));
      const x1 = Math.round((originX + col * u) * dpr) / dpr;
      const y1 = Math.round((originY + row * u) * dpr) / dpr;
      const x2 = Math.round((originX + (col + 1) * u) * dpr) / dpr;
      const y2 = Math.round((originY + (row + 1) * u) * dpr) / dpr;
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
    }
    this.render(ctx, originX, originY, u, dpr);
  }
}

function paintCrossSpark(
  layer: PixelGridLayer,
  cx: number,
  cy: number,
  coreCol: string,
  armCol: string
) {
  layer.set(cx, cy, coreCol);
  layer.set(cx - 1, cy, armCol);
  layer.set(cx + 1, cy, armCol);
  layer.set(cx, cy - 1, armCol);
  layer.set(cx, cy + 1, armCol);
}

function paintOrbitOrb(
  layer: PixelGridLayer,
  cx: number,
  cy: number,
  coreCol: string,
  midCol: string,
  darkCol: string
) {
  // Luminous 5x5 multi-ring planetary sphere with glowing core, coronal rim & orbiting dust
  layer.set(cx, cy, '#FFFFFF');
  layer.set(cx - 1, cy, coreCol);
  layer.set(cx + 1, cy, coreCol);
  layer.set(cx, cy - 1, coreCol);
  layer.set(cx, cy + 1, coreCol);
  layer.set(cx - 1, cy - 1, midCol);
  layer.set(cx + 1, cy - 1, midCol);
  layer.set(cx - 1, cy + 1, darkCol);
  layer.set(cx + 1, cy + 1, darkCol);
  layer.set(cx - 2, cy, midCol);
  layer.set(cx + 2, cy, midCol);
  layer.set(cx, cy - 2, '#FFFFFF');
  layer.set(cx, cy + 2, darkCol);
}

function paintSovereignStarBurst(
  layer: PixelGridLayer,
  cl: number,
  cr: number,
  cy: number,
  glowCore: string
) {
  const gold = '#FACC15';
  const brightGold = '#FEF08A';
  const midX = Math.round((cl + cr) / 2);
  // Brilliant 8-pointed golden supernova starburst radiating across the crown
  for (let dx = -4; dx <= 4; dx++) {
    layer.set(midX + dx, cy, Math.abs(dx) <= 1 ? '#FFFFFF' : Math.abs(dx) <= 2 ? brightGold : gold);
  }
  for (let dy = -4; dy <= 4; dy++) {
    layer.set(midX, cy + dy, Math.abs(dy) <= 1 ? '#FFFFFF' : Math.abs(dy) <= 2 ? brightGold : gold);
  }
  // Diagonal rays
  for (let d = 1; d <= 3; d++) {
    const col = d === 1 ? '#FFFFFF' : d === 2 ? brightGold : glowCore;
    layer.set(midX - d, cy - d, col);
    layer.set(midX + d, cy - d, col);
    layer.set(midX - d, cy + d, col);
    layer.set(midX + d, cy + d, col);
  }
  // Floating crown apex diamond tip
  layer.set(midX, cy - 5, '#FFFFFF');
  layer.set(midX - 1, cy - 5, brightGold);
  layer.set(midX + 1, cy - 5, brightGold);
  layer.set(midX - 2, cy - 4, gold);
  layer.set(midX + 2, cy - 4, gold);
}

/**
 * Renders bold, character-specific Lv 10+ back gear (cape, scarf, fins, pack, poncho, mantle).
 * Substantially widens and evolves at Lv 20, 30, and 40 into a grand war mantle.
 */
function paintUniqueBackGear(
  backLayer: PixelGridLayer,
  profile: CharacterUpgradeProfile,
  level: number,
  torsoCL: number,
  torsoCR: number,
  shoulderColL: number,
  shoulderColR: number,
  shoulderY: number,
  waistY: number,
  feetY: number
) {
  const topY = shoulderY;
  const botY = Math.max(topY + 5, feetY - 1);
  const { capeDark, capeMid, capeTrim } = profile;

  if (profile.backStyle === 'scarf') {
    // Dynamic windswept scarf flowing cleanly off the left shoulder
    const scarfWidth = level >= 30 ? 4 : level >= 20 ? 3 : 2;
    for (let r = topY; r <= botY; r++) {
      const step = r - topY;
      const tailL = shoulderColL - 2 - Math.floor(step * 0.7);
      for (let dx = 0; dx < scarfWidth; dx++) {
        const isTrim = r === botY || (step >= 2 && dx === 0) || (level >= 30 && dx === scarfWidth - 1);
        backLayer.set(tailL + dx, r, isTrim ? (level >= 30 ? '#FACC15' : capeTrim) : (step % 2 === 0 ? capeMid : capeDark));
      }
    }
  } else if (profile.backStyle === 'fins') {
    for (let r = topY; r <= waistY + 3; r++) {
      const dy = r - topY;
      const out = (dy === 1 || dy === 2 ? 3 : dy === 3 ? 2 : 1) + (level >= 40 ? 2 : level >= 20 ? 1 : 0);
      backLayer.set(shoulderColL - out, r, capeTrim);
      backLayer.set(shoulderColL - out + 1, r, capeMid);
      if (out >= 3) backLayer.set(shoulderColL - out + 2, r, capeDark);
      backLayer.set(shoulderColR + out, r, capeTrim);
      backLayer.set(shoulderColR + out - 1, r, capeMid);
      if (out >= 3) backLayer.set(shoulderColR + out - 2, r, capeDark);
    }
  } else if (profile.backStyle === 'pack') {
    const packTop = shoulderY - (level >= 30 ? 2 : 1);
    const packBot = waistY + (level >= 20 ? 2 : 1);
    for (let r = packTop; r <= packBot; r++) {
      backLayer.set(shoulderColL - 1, r, r === packTop ? capeTrim : capeDark);
      backLayer.set(shoulderColR + 1, r, r === packTop ? capeTrim : capeDark);
      if (r >= packTop + 1 && r <= packBot - 1) {
        backLayer.set(shoulderColL - 2, r, r === packTop + 1 ? capeTrim : capeMid);
        backLayer.set(shoulderColR + 2, r, r === packTop + 1 ? capeTrim : capeMid);
        if (level >= 20 && r <= packBot - 1) {
          backLayer.set(shoulderColL - 3, r, capeTrim);
          backLayer.set(shoulderColR + 3, r, capeTrim);
        }
      }
    }
  } else if (profile.backStyle === 'poncho') {
    for (let r = topY; r <= waistY + (level >= 20 ? 3 : 2); r++) {
      const out = (r >= waistY ? 2 : 1) + (level >= 40 ? 2 : level >= 20 ? 1 : 0);
      for (let c = shoulderColL - out; c <= shoulderColR + out; c++) {
        const isHem = r === waistY + 2 || c === shoulderColL - out || c === shoulderColR + out;
        backLayer.set(c, r, isHem ? (level >= 30 ? '#FACC15' : capeTrim) : capeMid);
      }
    }
  } else if (profile.backStyle === 'mantle') {
    const mantleBot = Math.min(botY, waistY + (level >= 20 ? 3 : 2));
    for (let r = topY; r <= mantleBot; r++) {
      const flare = (r >= waistY ? 2 : 1) + (level >= 40 ? 2 : level >= 20 ? 1 : 0);
      const l = shoulderColL - flare;
      const rr = shoulderColR + flare;
      for (let c = l; c <= rr; c++) {
        const isEdge = c === l || c === rr || r === mantleBot;
        backLayer.set(c, r, isEdge ? (level >= 30 ? '#FACC15' : capeTrim) : capeMid);
      }
    }
  } else {
    // Grand War Cape flaring boldly beyond both shoulders with notched embroidered hem
    const extraFlare = level >= 40 ? 2 : level >= 20 ? 1 : 0;
    for (let r = topY; r <= botY; r++) {
      const progress = (r - topY) / Math.max(1, botY - topY);
      const flare = (progress > 0.55 ? 3 : progress > 0.2 ? 2 : 1) + extraFlare;
      const l = shoulderColL - flare;
      const rr = shoulderColR + flare;
      for (let c = l; c <= rr; c++) {
        if (r === botY && (c === torsoCL || c === torsoCR)) continue;
        const isEdge = c === l || c === rr || r >= botY - (level >= 40 ? 1 : 0);
        if (isEdge) {
          backLayer.set(c, r, level >= 30 || r === botY ? (level >= 40 ? '#FACC15' : capeTrim) : capeDark);
        } else if (c === l + 1 || c === rr - 1) {
          backLayer.set(c, r, capeMid);
        } else {
          backLayer.set(c, r, capeDark);
        }
      }
    }
  }

  // Lv 20+: Rising armored shoulder collar plumes & back banner tips
  if (level >= 20) {
    backLayer.set(shoulderColL - 1, topY - 1, capeTrim);
    backLayer.set(shoulderColL - 2, topY - 2, level >= 40 ? '#FEF08A' : profile.glowCore);
    backLayer.set(shoulderColR + 1, topY - 1, capeTrim);
    backLayer.set(shoulderColR + 2, topY - 2, level >= 40 ? '#FEF08A' : profile.glowCore);
    if (level >= 35) {
      backLayer.set(shoulderColL - 3, topY - 3, '#FFFFFF');
      backLayer.set(shoulderColR + 3, topY - 3, '#FFFFFF');
    }
  }
}

/**
 * Renders bold, multi-pixel Lv 20+ class weapons & relics held cleanly at the hand.
 * Dramatically expands in size, thickness, and radiant glow at Lv 30 and Lv 40.
 */
function paintUniqueWeapon(
  frontLayer: PixelGridLayer,
  style: WeaponVisualStyle,
  profile: CharacterUpgradeProfile,
  handCol: number,
  handRow: number,
  sideDir: -1 | 1,
  level: number
) {
  const { armorDark, armorMid, armorBright, glowCore, glowEdge } = profile;
  const wood = '#78350F';
  const woodLight = '#B45309';
  const outline = '#0F172A';
  const tipGlow = level >= 30;
  const masterGlow = level >= 40;
  const wx = handCol + sideDir * 2;

  if (
    style === 'rapier' ||
    style === 'holy_blade' ||
    style === 'sentinel_blade' ||
    style === 'plasma_sword' ||
    style === 'aero_blade' ||
    style === 'prism_blade'
  ) {
    const bladeLen = level >= 40 ? 10 : level >= 30 ? 8 : 7;
    const isEnergy = style === 'plasma_sword' || style === 'aero_blade' || style === 'prism_blade';
    const bladeCol = isEnergy ? glowEdge : armorBright;
    const edgeCol = isEnergy ? glowCore : armorMid;
    // Pommel & grip
    frontLayer.set(wx, handRow + 2, outline);
    frontLayer.set(wx, handRow + 1, level >= 40 ? '#FACC15' : woodLight);
    frontLayer.set(wx, handRow, wood);
    // Broad 3-pixel wide crossguard
    for (let dx = -2; dx <= 2; dx++) {
      frontLayer.set(wx + dx, handRow - 1, Math.abs(dx) === 2 ? armorDark : level >= 40 ? '#FEF08A' : armorBright);
    }
    // Solid 2-pixel wide blade with central glowing fuller
    for (let i = 2; i <= bladeLen; i++) {
      const isTip = i === bladeLen;
      const isTop = i >= bladeLen - 1;
      frontLayer.set(wx, handRow - i, isTip ? '#FFFFFF' : bladeCol);
      frontLayer.set(wx + sideDir, handRow - i, isTip ? '#FFFFFF' : isTop && tipGlow ? '#FFFFFF' : edgeCol);
    }
    // Diamond blade tip and radiant crossguard flares
    if (tipGlow) {
      frontLayer.set(wx, handRow - bladeLen - 1, '#FFFFFF');
      frontLayer.set(wx + sideDir, handRow - bladeLen - 1, glowCore);
    }
    if (masterGlow) {
      frontLayer.set(wx - sideDir, handRow - bladeLen, '#FEF08A');
      frontLayer.set(wx + sideDir * 2, handRow - bladeLen, '#FEF08A');
      frontLayer.set(wx, handRow - bladeLen - 2, '#FFFFFF');
      frontLayer.set(wx + sideDir, handRow - bladeLen - 2, '#FEF08A');
    }
  } else if (style === 'katana' || style === 'scimitar' || style === 'cutlass') {
    const bladeLen = (style === 'katana' ? 9 : 8) + (level >= 40 ? 2 : level >= 30 ? 1 : 0);
    // Hilt & gold tsuba
    frontLayer.set(wx, handRow + 2, outline);
    frontLayer.set(wx, handRow + 1, wood);
    frontLayer.set(wx, handRow, woodLight);
    for (let dx = -1; dx <= 1; dx++) {
      frontLayer.set(wx + dx, handRow - 1, level >= 40 ? '#FEF08A' : '#F59E0B');
    }
    // Curved razor edge
    for (let i = 2; i <= bladeLen; i++) {
      const curve = i >= bladeLen - 3 ? sideDir : 0;
      frontLayer.set(wx + curve, handRow - i, i === bladeLen ? '#FFFFFF' : armorBright);
      frontLayer.set(wx + curve + sideDir, handRow - i, i === bladeLen ? '#FFFFFF' : tipGlow ? glowEdge : armorMid);
    }
    if (tipGlow) frontLayer.set(wx + sideDir * 2, handRow - bladeLen, '#FFFFFF');
    if (masterGlow) {
      frontLayer.set(wx + sideDir * 2, handRow - bladeLen - 1, glowCore);
      frontLayer.set(wx + sideDir, handRow - bladeLen - 1, '#FFFFFF');
    }
  } else if (
    style === 'flame_staff' ||
    style === 'chrono_staff' ||
    style === 'lotus_staff' ||
    style === 'oak_staff' ||
    style === 'prayer_staff' ||
    style === 'royal_scepter'
  ) {
    const top = handRow - (level >= 40 ? 9 : level >= 30 ? 8 : 7);
    const bot = handRow + (level >= 30 ? 4 : 3);
    const shaftCol = style === 'royal_scepter' || level >= 40 ? '#F59E0B' : woodLight;
    // Solid 2-pixel wide polished staff shaft
    for (let r = top + 2; r <= bot; r++) {
      frontLayer.set(wx, r, r % 2 === 0 ? shaftCol : wood);
      if (level >= 30) frontLayer.set(wx + sideDir, r, r % 2 === 0 ? armorMid : armorDark);
    }
    // Crystal mounting bracket
    for (let dx = -1; dx <= 1; dx++) {
      frontLayer.set(wx + dx, top + 1, level >= 40 ? '#FACC15' : armorBright);
    }
    // Grand 3x3 crystal head with white core and orbiting aura ring
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const isCenter = dx === 0 && dy === 0;
        frontLayer.set(wx + dx, top + dy, isCenter ? '#FFFFFF' : dy === -1 ? glowCore : glowEdge);
      }
    }
    frontLayer.set(wx, top - 2, tipGlow ? '#FFFFFF' : glowCore);
    if (masterGlow) {
      frontLayer.set(wx - 2, top, glowCore);
      frontLayer.set(wx + 2, top, glowCore);
      frontLayer.set(wx, top - 3, '#FFFFFF');
      frontLayer.set(wx - 1, top - 2, '#FEF08A');
      frontLayer.set(wx + 1, top - 2, '#FEF08A');
    }
  } else if (style === 'trident' || style === 'ice_spear') {
    const top = handRow - (level >= 40 ? 10 : level >= 30 ? 9 : 8);
    for (let r = top + 3; r <= handRow + 3; r++) {
      frontLayer.set(wx, r, level >= 40 ? '#FACC15' : armorMid);
      if (level >= 30) frontLayer.set(wx + sideDir, r, armorDark);
    }
    if (style === 'trident') {
      // 3-pronged divine trident
      for (let dx = -2; dx <= 2; dx++) {
        frontLayer.set(wx + dx, top + 2, Math.abs(dx) === 1 ? armorDark : armorBright);
        if (Math.abs(dx) !== 1) {
          frontLayer.set(wx + dx, top + 1, glowEdge);
          frontLayer.set(wx + dx, top, Math.abs(dx) === 0 ? '#FFFFFF' : glowCore);
        }
      }
      frontLayer.set(wx, top - 1, '#FFFFFF');
      if (masterGlow) {
        frontLayer.set(wx - 2, top - 1, '#FEF08A');
        frontLayer.set(wx + 2, top - 1, '#FEF08A');
      }
    } else {
      // Colossal Glacier Halberd Blade
      for (let dy = 0; dy <= 2; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          frontLayer.set(wx + dx, top + dy, dx === 0 ? '#FFFFFF' : glowCore);
        }
      }
      frontLayer.set(wx, top - 1, '#FFFFFF');
      frontLayer.set(wx + sideDir * 2, top + 1, glowEdge);
      frontLayer.set(wx + sideDir * 2, top, '#FFFFFF');
      if (masterGlow) {
        frontLayer.set(wx - 1, top - 1, glowCore);
        frontLayer.set(wx + 1, top - 1, glowCore);
      }
    }
  } else if (
    style === 'forge_hammer' ||
    style === 'warhammer' ||
    style === 'oak_club' ||
    style === 'rune_axe' ||
    style === 'ice_axe'
  ) {
    const top = handRow - (level >= 40 ? 8 : level >= 30 ? 7 : 6);
    for (let r = top + 3; r <= handRow + 3; r++) {
      frontLayer.set(wx, r, level >= 40 ? '#FACC15' : woodLight);
    }
    if (style === 'rune_axe' || style === 'ice_axe') {
      // Grand double-bearded crescent war axe
      for (let dy = 0; dy <= 3; dy++) {
        for (let dx = 1; dx <= 3; dx++) {
          const isEdge = dx === 3 || dy === 0 || dy === 3;
          frontLayer.set(wx + sideDir * dx, top + dy, isEdge ? '#FFFFFF' : glowCore);
        }
      }
      if (masterGlow) {
        frontLayer.set(wx + sideDir * 3, top - 1, '#FEF08A');
        frontLayer.set(wx + sideDir * 3, top + 4, '#FEF08A');
      }
    } else {
      // Colossal 5x4 Warhammer / Forge Hammer Head
      for (let dy = 0; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const isCore = Math.abs(dx) <= 1 && dy === 1;
          frontLayer.set(wx + dx, top + dy, isCore ? '#FFFFFF' : dy === 0 ? armorBright : armorDark);
        }
      }
      if (tipGlow) frontLayer.set(wx, top + 1, glowCore);
      if (masterGlow) {
        frontLayer.set(wx - 2, top + 1, '#FEF08A');
        frontLayer.set(wx + 2, top + 1, '#FEF08A');
      }
    }
  } else if (style === 'emerald_bow') {
    const cy = handRow - 1;
    // Grand 7-row recurve war bow
    for (let dy = -3; dy <= 3; dy++) {
      const out = Math.abs(dy) <= 1 ? 2 : 1;
      frontLayer.set(wx + sideDir * out, cy + dy, Math.abs(dy) === 3 ? '#FFFFFF' : armorBright);
      frontLayer.set(wx, cy + dy, '#E2E8F0'); // Bowstring
    }
    // Blazing arrowhead nocked in bow
    frontLayer.set(wx + sideDir * 3, cy, '#FFFFFF');
    frontLayer.set(wx + sideDir * 2, cy, glowCore);
    if (masterGlow) {
      frontLayer.set(wx + sideDir * 4, cy, '#FEF08A');
      frontLayer.set(wx + sideDir * 3, cy - 1, glowEdge);
      frontLayer.set(wx + sideDir * 3, cy + 1, glowEdge);
    }
  } else if (style === 'twin_daggers') {
    // Dual serrated runic blades
    for (let dy = 0; dy <= 3; dy++) {
      frontLayer.set(wx, handRow - dy, dy === 3 ? '#FFFFFF' : armorBright);
      frontLayer.set(wx + sideDir, handRow - dy - 1, dy === 3 ? '#FFFFFF' : glowCore);
    }
    if (tipGlow) {
      frontLayer.set(wx, handRow - 4, '#FFFFFF');
      frontLayer.set(wx + sideDir, handRow - 5, glowCore);
    }
  } else if (style === 'power_gloves') {
    // Bold armored champion gauntlets wrapping both hands
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const isCore = dx === 0 && dy === 0;
        frontLayer.set(handCol + dx, handRow + dy, isCore ? '#FFFFFF' : dy < 0 ? armorBright : armorDark);
      }
    }
    if (masterGlow) {
      frontLayer.set(handCol + sideDir * 2, handRow - 1, glowCore);
      frontLayer.set(handCol + sideDir * 2, handRow + 1, glowCore);
    }
  } else if (style === 'frost_shield') {
    // Colossal 6x8 Tower Aegis Shield
    const sy = handRow - 1;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const isCorner = Math.abs(dy) === 3 && Math.abs(dx) === 2;
        if (isCorner) continue;
        const isRim = Math.abs(dy) === 3 || Math.abs(dx) === 2;
        const isCross = dy === 0 || dx === 0;
        frontLayer.set(wx + dx, sy + dy, isCross ? '#FFFFFF' : isRim ? (level >= 40 ? '#FACC15' : armorBright) : glowEdge);
      }
    }
    if (masterGlow) {
      frontLayer.set(wx, sy - 4, '#FFFFFF');
      frontLayer.set(wx, sy + 4, '#FEF08A');
    }
  } else if (style === 'star_tome') {
    const ty = handRow - 1;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const isEdge = Math.abs(dy) === 2 || Math.abs(dx) === 2;
        const isCore = dx === 0 && dy === 0;
        frontLayer.set(wx + dx, ty + dy, isCore ? '#FFFFFF' : isEdge ? armorDark : '#F8FAFC');
      }
    }
    frontLayer.set(wx, ty, glowCore);
    if (tipGlow) {
      frontLayer.set(wx, ty - 3, '#FFFFFF');
      frontLayer.set(wx + sideDir * 2, ty - 2, '#FEF08A');
    }
  } else {
    // Floating dragon orb (5x5 plasma sphere)
    const oy = handRow - 2;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
        const isCenter = dx === 0 && dy === 0;
        frontLayer.set(wx + dx, oy + dy, isCenter ? '#FFFFFF' : Math.abs(dx) <= 1 && Math.abs(dy) <= 1 ? glowCore : glowEdge);
      }
    }
    if (tipGlow) frontLayer.set(wx, oy - 3, '#FFFFFF');
  }
}

/**
 * Renders bold offhand combat relic (buckler shield, parrying dagger, or grimoire) at Lv 25+.
 */
function paintOffhandRelic(
  frontLayer: PixelGridLayer,
  profile: CharacterUpgradeProfile,
  handCol: number,
  handRow: number,
  sideDir: -1 | 1,
  level: number
) {
  const { armorDark, armorMid, armorBright, glowCore, glowEdge } = profile;
  const ox = handCol + sideDir * 2;
  const oy = handRow - 1;

  if (profile.weaponStyle === 'frost_shield' || profile.weaponStyle === 'star_tome') {
    // Glowing runic parrying dagger
    frontLayer.set(ox, oy + 2, armorDark);
    frontLayer.set(ox, oy + 1, armorBright);
    frontLayer.set(ox, oy, '#FFFFFF');
    frontLayer.set(ox, oy - 1, glowCore);
    frontLayer.set(ox - sideDir, oy + 1, armorDark);
  } else {
    // Solid offhand Heraldic Buckler Shield with glowing boss & gold trim
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (Math.abs(dy) === 2 && Math.abs(dx) === 1) continue;
        const isBorder = Math.abs(dy) === 2 || Math.abs(dx) === 1;
        frontLayer.set(ox + dx, oy + dy, isBorder ? (level >= 40 ? '#FACC15' : armorBright) : armorDark);
      }
    }
    frontLayer.set(ox, oy, '#FFFFFF');
    frontLayer.set(ox, oy - 1, glowCore);
    frontLayer.set(ox, oy + 1, glowEdge);
  }
}

/**
 * Renders bespoke character-specific head evolutions centered on headCL/headCR.
 * Lv 10: Ascended Brow Circlet & Horn Crest.
 * Lv 25: Full Battle Greathelm / Cyber Visor / Samurai Kabuto / Valkyrie Diadem.
 * Lv 35: Spired Crown / Titan Horns (4-5px spires).
 * Lv 40+: Colossal Ascended Titan Crown & Horn Spires (6-8px spires with divine apex flare).
 */
function paintUniqueHeadUpgrade(
  frontLayer: PixelGridLayer,
  style: HeadUpgradeStyle,
  profile: CharacterUpgradeProfile,
  level: number,
  headCL: number,
  headCR: number,
  headTopY: number,
  headRow: number,
  headColL: number,
  headColR: number
) {
  const { armorDark, armorMid, armorBright, glowCore, glowEdge } = profile;
  const gem = level >= 45 ? '#FFFFFF' : level >= 40 ? '#FEF08A' : glowCore;
  const baseY = headTopY - 1;
  const hRow = Math.round(headRow);

  // Lv 10–24: Ascended Brow Circlet & Archetype Horn Crest
  if (level >= 10 && level < 25) {
    for (let c = headCL - 3; c <= headCR + 3; c++) {
      frontLayer.set(c, baseY, Math.abs(c - headCL) <= 1 ? gem : armorMid);
    }
    frontLayer.set(headCL, baseY - 1, '#FFFFFF');
    frontLayer.set(headCR, baseY - 1, glowCore);
    frontLayer.set(headCL - 3, baseY - 1, armorBright);
    frontLayer.set(headCR + 3, baseY - 1, armorBright);
    return;
  }

  // Lv 25–34: Full Battle Greathelm / Cyber Visor / Samurai Kabuto / Valkyrie Diadem
  if (level >= 25 && level < 35) {
    // Solid 2-row forehead armor band spanning cheek to cheek
    for (let dy = 0; dy <= 1; dy++) {
      for (let c = headColL - 1; c <= headColR + 1; c++) {
        const isRim = c === headColL - 1 || c === headColR + 1 || dy === 0;
        frontLayer.set(c, baseY + dy, isRim ? armorBright : armorDark);
      }
    }
    // Radiant visor optic beam / greathelm eye slit
    for (let c = headCL - 2; c <= headCR + 2; c++) {
      frontLayer.set(c, baseY + 1, Math.abs(c - headCL) <= 1 ? '#FFFFFF' : glowCore);
    }
    // High central forehead crest
    frontLayer.set(headCL, baseY - 1, '#FFFFFF');
    frontLayer.set(headCR, baseY - 1, glowCore);
    frontLayer.set(headCL - 1, baseY - 1, armorBright);
    frontLayer.set(headCR + 1, baseY - 1, armorBright);
    frontLayer.set(headColL - 1, baseY - 1, armorMid);
    frontLayer.set(headColR + 1, baseY - 1, armorMid);
    return;
  }

  // Lv 35–39: Spired Crown / Titan Horns (4-5px towering spires)
  if (level >= 35 && level < 40) {
    if (style === 'ranger_feather') {
      frontLayer.set(headColR + 1, hRow + 1, armorMid);
      frontLayer.set(headColR + 2, hRow, glowEdge);
      frontLayer.set(headColR + 2, hRow - 1, armorBright);
      frontLayer.set(headColR + 3, hRow - 2, '#FFFFFF');
      frontLayer.set(headColR + 3, hRow - 3, '#FEF08A');
      return;
    }
    if (style === 'jarl_horns' || style === 'dragon_horns' || style === 'antlers') {
      for (let dy = 0; dy <= 3; dy++) {
        frontLayer.set(headColL - dy, baseY - dy, dy === 3 ? '#FFFFFF' : dy === 2 ? armorBright : armorMid);
        frontLayer.set(headColR + dy, baseY - dy, dy === 3 ? '#FFFFFF' : dy === 2 ? armorBright : armorMid);
      }
      frontLayer.set(headCL, baseY - 1, gem);
      frontLayer.set(headCR, baseY - 1, gem);
      return;
    }
    // Bold floating 5-pronged war crown with radiant diamond peak
    for (let c = headCL - 4; c <= headCR + 4; c++) {
      frontLayer.set(c, baseY, armorBright);
    }
    frontLayer.set(headCL - 4, baseY - 1, armorMid);
    frontLayer.set(headCL - 4, baseY - 2, armorBright);
    frontLayer.set(headCL - 2, baseY - 1, armorBright);
    frontLayer.set(headCL - 2, baseY - 2, '#FFFFFF');
    frontLayer.set(headCL, baseY - 1, gem);
    frontLayer.set(headCR, baseY - 1, gem);
    frontLayer.set(headCL, baseY - 2, '#FFFFFF');
    frontLayer.set(headCR, baseY - 2, '#FFFFFF');
    frontLayer.set(headCR + 2, baseY - 1, armorBright);
    frontLayer.set(headCR + 2, baseY - 2, '#FFFFFF');
    frontLayer.set(headCR + 4, baseY - 1, armorMid);
    frontLayer.set(headCR + 4, baseY - 2, armorBright);
    return;
  }

  // Lv 40+: Colossal Ascended Titan Crown & Dragon Horn Spires (rising 6-8px above skull)
  switch (style) {
    case 'wizard_crest': {
      const bandY = Math.max(0, hRow - 1);
      for (let c = headCL - 4; c <= headCR + 4; c++) {
        frontLayer.set(c, bandY, Math.abs(c - headCL) <= 1 ? gem : armorBright);
      }
      for (let dy = 1; dy <= 5; dy++) {
        frontLayer.set(headCL, baseY - dy, dy === 5 ? '#FFFFFF' : dy === 4 ? '#FEF08A' : gem);
        frontLayer.set(headCR, baseY - dy, dy === 5 ? '#FFFFFF' : dy === 4 ? '#FEF08A' : gem);
      }
      frontLayer.set(headCL - 2, baseY - 2, armorBright);
      frontLayer.set(headCR + 2, baseY - 2, armorBright);
      break;
    }
    case 'tiara':
    case 'star_tiara': {
      for (let c = headCL - 4; c <= headCR + 4; c++) {
        frontLayer.set(c, baseY, '#FACC15');
      }
      for (let dy = 1; dy <= 4; dy++) {
        frontLayer.set(headCL - 3, baseY - dy, dy === 4 ? '#FFFFFF' : '#FEF08A');
        frontLayer.set(headCR + 3, baseY - dy, dy === 4 ? '#FFFFFF' : '#FEF08A');
        frontLayer.set(headCL, baseY - dy, dy === 4 ? '#FFFFFF' : gem);
        frontLayer.set(headCR, baseY - dy, dy === 4 ? '#FFFFFF' : gem);
      }
      frontLayer.set(headCL, baseY - 5, '#FFFFFF');
      frontLayer.set(headCR, baseY - 5, '#FFFFFF');
      break;
    }
    case 'circlet':
    case 'champ_band': {
      const cy = baseY - 1;
      for (let c = headCL - 4; c <= headCR + 4; c++) {
        frontLayer.set(c, cy, '#FACC15');
      }
      frontLayer.set(headCL - 4, cy - 1, armorMid);
      frontLayer.set(headCL - 4, cy - 2, '#FFFFFF');
      frontLayer.set(headCL - 2, cy - 1, armorBright);
      frontLayer.set(headCL - 2, cy - 3, '#FEF08A');
      frontLayer.set(headCL, cy - 1, gem);
      frontLayer.set(headCR, cy - 1, gem);
      frontLayer.set(headCL, cy - 2, '#FFFFFF');
      frontLayer.set(headCR, cy - 2, '#FFFFFF');
      frontLayer.set(headCL, cy - 4, '#FFFFFF');
      frontLayer.set(headCR, cy - 4, '#FFFFFF');
      frontLayer.set(headCR + 2, cy - 1, armorBright);
      frontLayer.set(headCR + 2, cy - 3, '#FEF08A');
      frontLayer.set(headCR + 4, cy - 1, armorMid);
      frontLayer.set(headCR + 4, cy - 2, '#FFFFFF');
      break;
    }
    case 'jade_crest': {
      const y = hRow + 1;
      for (let c = headCL - 4; c <= headCR + 4; c++) {
        frontLayer.set(c, y, armorBright);
      }
      for (let dy = 1; dy <= 4; dy++) {
        frontLayer.set(headCL, y - dy, dy === 4 ? '#FFFFFF' : gem);
        frontLayer.set(headCR, y - dy, dy === 4 ? '#FFFFFF' : gem);
      }
      frontLayer.set(headColL - 1, y, armorMid);
      frontLayer.set(headColR + 1, y, armorMid);
      break;
    }
    case 'helm_trim': {
      const y = hRow;
      for (let c = headCL - 4; c <= headCR + 4; c++) {
        frontLayer.set(c, y, Math.abs(c - headCL) <= 1 ? gem : '#FACC15');
      }
      frontLayer.set(headCL, y - 1, '#FFFFFF');
      frontLayer.set(headCR, y - 1, '#FFFFFF');
      frontLayer.set(headCL, y - 2, '#FEF08A');
      frontLayer.set(headCR, y - 2, '#FEF08A');
      frontLayer.set(headCL - 3, y - 1, armorBright);
      frontLayer.set(headCR + 3, y - 1, armorBright);
      break;
    }
    case 'ranger_feather': {
      const y = hRow + 1;
      for (let c = headCL - 3; c <= headCR + 3; c++) {
        frontLayer.set(c, y, armorDark);
      }
      for (let dy = 0; dy <= 5; dy++) {
        frontLayer.set(headCR + 1 + Math.floor(dy * 0.5), y - dy, dy === 5 ? '#FFFFFF' : dy >= 3 ? '#FEF08A' : glowEdge);
      }
      break;
    }
    case 'laurel_crown': {
      const y = Math.max(0, hRow);
      for (let c = headCL - 4; c <= headCR + 4; c++) {
        frontLayer.set(c, y, Math.abs(c - headCL) <= 1 ? gem : '#FACC15');
      }
      for (let dy = 1; dy <= 3; dy++) {
        frontLayer.set(headCL - 3 - dy, y - dy, dy === 3 ? '#FFFFFF' : '#FEF08A');
        frontLayer.set(headCR + 3 + dy, y - dy, dy === 3 ? '#FFFFFF' : '#FEF08A');
      }
      break;
    }
    case 'mech_vfin': {
      const vy = hRow + 1;
      frontLayer.set(headCL, vy, gem);
      frontLayer.set(headCR, vy, gem);
      for (let dy = 1; dy <= 4; dy++) {
        frontLayer.set(headCL - dy, vy - dy, dy === 4 ? '#FFFFFF' : dy === 3 ? '#FEF08A' : armorBright);
        frontLayer.set(headCR + dy, vy - dy, dy === 4 ? '#FFFFFF' : dy === 3 ? '#FEF08A' : armorBright);
      }
      break;
    }
    case 'kabuto_moon':
    case 'oni_crest': {
      const cy = Math.max(0, hRow);
      frontLayer.set(headCL, cy, gem);
      frontLayer.set(headCR, cy, gem);
      for (let dy = 1; dy <= 4; dy++) {
        frontLayer.set(headCL - dy, cy - dy, dy === 4 ? '#FFFFFF' : '#FACC15');
        frontLayer.set(headCR + dy, cy - dy, dy === 4 ? '#FFFFFF' : '#FACC15');
      }
      break;
    }
    case 'jarl_horns':
    case 'dragon_horns':
    case 'antlers': {
      const y = hRow;
      for (let c = headCL - 3; c <= headCR + 3; c++) {
        frontLayer.set(c, y, armorDark);
      }
      frontLayer.set(headCL, y, gem);
      frontLayer.set(headCR, y, gem);
      for (let dy = 1; dy <= 5; dy++) {
        frontLayer.set(headColL - dy, y - dy, dy === 5 ? '#FFFFFF' : dy === 4 ? '#FEF08A' : armorBright);
        frontLayer.set(headColR + dy, y - dy, dy === 5 ? '#FFFFFF' : dy === 4 ? '#FEF08A' : armorBright);
      }
      break;
    }
    case 'valkyrie_wings': {
      for (let dy = 0; dy <= 5; dy++) {
        frontLayer.set(headColL - 1 - dy, hRow - dy, dy === 5 ? '#FFFFFF' : dy >= 3 ? '#FEF08A' : armorBright);
        frontLayer.set(headColR + 1 + dy, hRow - dy, dy === 5 ? '#FFFFFF' : dy >= 3 ? '#FEF08A' : armorBright);
      }
      frontLayer.set(headCL, baseY, gem);
      frontLayer.set(headCR, baseY, gem);
      break;
    }
    case 'visor_crest':
    case 'ace_goggles': {
      const vy = hRow + 1;
      for (let c = headCL - 4; c <= headCR + 4; c++) {
        frontLayer.set(c, vy, Math.abs(c - headCL) <= 1 ? '#FFFFFF' : '#38BDF8');
      }
      frontLayer.set(headCL, vy - 1, '#FFFFFF');
      frontLayer.set(headCR, vy - 1, '#FFFFFF');
      frontLayer.set(headCL, vy - 2, '#38BDF8');
      frontLayer.set(headCR, vy - 2, '#38BDF8');
      break;
    }
    case 'imperial_crown':
    default: {
      const cy = baseY - 1;
      for (let c = headCL - 4; c <= headCR + 4; c++) {
        frontLayer.set(c, cy, '#FACC15');
      }
      frontLayer.set(headCL - 4, cy - 1, armorMid);
      frontLayer.set(headCL - 4, cy - 2, '#FEF08A');
      frontLayer.set(headCL - 2, cy - 1, armorBright);
      frontLayer.set(headCL - 2, cy - 3, '#FFFFFF');
      frontLayer.set(headCL, cy - 1, gem);
      frontLayer.set(headCR, cy - 1, gem);
      frontLayer.set(headCL, cy - 2, '#FFFFFF');
      frontLayer.set(headCR, cy - 2, '#FFFFFF');
      frontLayer.set(headCL, cy - 4, '#FEF08A');
      frontLayer.set(headCR, cy - 4, '#FEF08A');
      frontLayer.set(headCL, cy - 5, '#FFFFFF');
      frontLayer.set(headCR, cy - 5, '#FFFFFF');
      frontLayer.set(headCR + 2, cy - 1, armorBright);
      frontLayer.set(headCR + 2, cy - 3, '#FFFFFF');
      frontLayer.set(headCR + 4, cy - 1, armorMid);
      frontLayer.set(headCR + 4, cy - 2, '#FEF08A');
      break;
    }
  }
}

/**
 * Renders connected, colossal 28-36px wide Lv 45+ & Lv 50 ascension back-pieces.
 * Sweeping majestic multi-layered wings, celestial mandalas, and dragon wings fanning across the canvas.
 */
function paintUniqueAscensionBack(
  backLayer: PixelGridLayer,
  style: AscensionBackStyle,
  profile: CharacterUpgradeProfile,
  level: number,
  shoulderColL: number,
  shoulderColR: number,
  shoulderY: number
) {
  const baseL = shoulderColL - 1;
  const baseR = shoulderColR + 1;
  const anchorY = shoulderY + 1;
  const core = level >= 50 ? '#FEF08A' : profile.glowCore;
  const mid = level >= 50 ? profile.armorMid : profile.glowEdge;
  const edge = profile.armorDark;
  const armorBright = profile.armorBright;

  if (style === 'solar_mandala') {
    const midC = Math.round((shoulderColL + shoulderColR) / 2);
    const cy = Math.max(2, anchorY - 4);
    const maxR = level >= 50 ? 12 : 10;
    for (let dx = -maxR; dx <= maxR; dx++) {
      for (let dy = -maxR; dy <= maxR; dy++) {
        const r2 = dx * dx + dy * dy;
        if (r2 >= 18 && r2 <= maxR * maxR) {
          const isCardinal = dx === 0 || dy === 0;
          const isDiag = Math.abs(dx) === Math.abs(dy);
          backLayer.set(midC + dx, cy + dy, isCardinal ? '#FFFFFF' : isDiag ? core : (r2 % 2 === 0 ? mid : edge));
        }
      }
    }
    return;
  }

  if (style === 'runic_sigil' || style === 'crescent_arcs') {
    const span = level >= 50 ? 12 : 9;
    for (let i = 0; i < span; i++) {
      const topY = anchorY - 2 - Math.floor(i * 0.7);
      const botY = anchorY + 2 + Math.floor(i * 0.6);
      for (let dy = topY; dy <= botY; dy++) {
        if (i >= 3 && Math.abs(dy - anchorY) <= i - 3) continue;
        const c = dy === topY || i === span - 1 ? '#FFFFFF' : dy === botY ? edge : (i % 2 === 0 ? core : mid);
        backLayer.set(baseL - i, dy, c);
        backLayer.set(baseR + i, dy, c);
      }
    }
    return;
  }

  if (style === 'dragon_wings') {
    // Colossal Spread Dragon Wings extending 12 to 14 columns on each side (28-36px wide!)
    const cols: Array<[number, number]> =
      level >= 50
        ? [
            [-1, 3], [-2, 3], [-3, 3], [-4, 2], [-5, 2], [-6, 1], [-7, 1],
            [-8, 0], [-9, 0], [-10, -1], [-11, -2], [-12, -3], [-13, -4]
          ]
        : [
            [-1, 3], [-2, 3], [-3, 2], [-4, 2], [-5, 1], [-6, 1],
            [-7, 0], [-8, 0], [-9, -1], [-10, -2], [-11, -3]
          ];
    for (let step = 0; step < cols.length; step++) {
      const [topDy, botDy] = cols[step];
      for (let dy = topDy; dy <= botDy; dy++) {
        const isSpine = dy === topDy;
        const isTip = step === cols.length - 1;
        const col = isTip ? '#FFFFFF' : isSpine ? (level >= 50 ? '#FACC15' : armorBright) : (dy === botDy ? core : mid);
        backLayer.set(baseL - step, anchorY + dy, col);
        backLayer.set(baseR + step, anchorY + dy, col);
      }
    }
    return;
  }

  // Feathered / Flame / Frost / Aurora Archangel Wings (Colossal 28-36px wide wingspan!)
  const wingCols: Array<[number, number]> =
    level >= 50
      ? [
          [-1, 4], [-2, 4], [-3, 3], [-4, 3], [-5, 2], [-6, 2], [-7, 1], [-8, 1],
          [-9, 0], [-10, 0], [-11, -1], [-12, -2], [-13, -3], [-14, -4], [-15, -5]
        ]
      : [
          [-1, 4], [-2, 4], [-3, 3], [-4, 3], [-5, 2], [-6, 2], [-7, 1], [-8, 1],
          [-9, 0], [-10, -1], [-11, -2], [-12, -3], [-13, -4]
        ];

  for (let step = 0; step < wingCols.length; step++) {
    const [topDy, botDy] = wingCols[step];
    for (let dy = topDy; dy <= botDy; dy++) {
      const isTopFlight = dy <= topDy + 1;
      const isOuterTip = step >= wingCols.length - 2;
      const col =
        isOuterTip && isTopFlight
          ? '#FFFFFF'
          : isTopFlight
            ? (level >= 50 ? '#FEF08A' : core)
            : dy === botDy
              ? edge
              : mid;
      backLayer.set(baseL - step, anchorY + dy, col);
      backLayer.set(baseR + step, anchorY + dy, col);
    }
  }
}

/**
 * Renders Bodhi Gale's four progressive elemental unlocks:
 * Lv 10: Wind (swirling gale wisps), Lv 20: Water (hydro wave ribbons),
 * Lv 30: Earth (floating stone crystals), Lv 40: Fire (blazing aura flames).
 */
function paintBodhiGaleElements(
  frontLayer: PixelGridLayer,
  level: number
) {
  if (level >= 10) {
    // Wind: sky-white & cyan swirling gale wisps flanking upper shoulders
    const wCore = '#F0F9FF';
    const wMid = '#7DD3FC';
    const wDark = '#38BDF8';
    frontLayer.set(1, 6, wDark);
    frontLayer.set(2, 5, wMid);
    frontLayer.set(3, 5, wCore);
    frontLayer.set(1, 7, wMid);
    frontLayer.set(2, 7, wCore);
    frontLayer.set(3, 8, wDark);

    frontLayer.set(21, 5, wCore);
    frontLayer.set(22, 5, wMid);
    frontLayer.set(23, 6, wDark);
    frontLayer.set(22, 7, wCore);
    frontLayer.set(21, 7, wMid);
    frontLayer.set(20, 8, wDark);
  }

  if (level >= 20) {
    // Water: flowing cyan/cobalt wave ribbons curling cleanly near lower outer hem
    const aDeep = '#0284C7';
    const aMid = '#22D3EE';
    const aFoam = '#ECFEFF';
    frontLayer.set(-1, 16, aDeep);
    frontLayer.set(0, 15, aMid);
    frontLayer.set(1, 15, aFoam);
    frontLayer.set(0, 17, aDeep);
    frontLayer.set(1, 17, aMid);
    frontLayer.set(2, 16, aFoam);

    frontLayer.set(22, 16, aFoam);
    frontLayer.set(23, 15, aFoam);
    frontLayer.set(24, 15, aMid);
    frontLayer.set(25, 16, aDeep);
    frontLayer.set(23, 17, aMid);
    frontLayer.set(24, 17, aDeep);
  }

  if (level >= 30) {
    // Earth: orbiting moss-trimmed stone monolith shards at mid flanks
    const eDark = '#78350F';
    const eMid = '#D97706';
    const eMoss = '#4ADE80';
    frontLayer.set(0, 10, eMoss);
    frontLayer.set(1, 10, eMoss);
    frontLayer.set(-1, 11, eDark);
    frontLayer.set(0, 11, eMid);
    frontLayer.set(1, 11, eDark);
    frontLayer.set(0, 12, eDark);
    frontLayer.set(1, 12, eMid);

    frontLayer.set(22, 10, eMoss);
    frontLayer.set(23, 10, eMoss);
    frontLayer.set(22, 11, eDark);
    frontLayer.set(23, 11, eMid);
    frontLayer.set(24, 11, eDark);
    frontLayer.set(22, 12, eMid);
    frontLayer.set(23, 12, eDark);
  }

  if (level >= 40) {
    // Fire: blazing twin flames crowning the upper outer corners
    const fRed = '#DC2626';
    const fOrg = '#F97316';
    const fGold = '#FEF08A';
    frontLayer.set(2, 0, fGold);
    frontLayer.set(1, 1, fOrg);
    frontLayer.set(2, 1, fGold);
    frontLayer.set(3, 1, fOrg);
    frontLayer.set(1, 2, fRed);
    frontLayer.set(2, 2, fOrg);
    frontLayer.set(3, 2, fRed);

    frontLayer.set(21, 0, fGold);
    frontLayer.set(20, 1, fOrg);
    frontLayer.set(21, 1, fGold);
    frontLayer.set(22, 1, fOrg);
    frontLayer.set(20, 2, fRed);
    frontLayer.set(21, 2, fOrg);
    frontLayer.set(22, 2, fRed);
  }
}

/**
 * At Lv 45+, replaces Cogsworth Tink's (char_07_clockwork_tinker) right blue monocle eye
 * with an unmistakable 8-tooth blue clockwork gear eye.
 */
function paintClockworkTinkerGearEye(
  frontLayer: PixelGridLayer,
  variant: 'primary' | 'cousin'
) {
  // Mask out the square monocle corners with warm skin first so the gear teeth pop cleanly
  for (let r = 6; r <= 7; r++) {
    for (let c = 13; c <= 15; c++) {
      frontLayer.set(c, r, '#FAD39C');
    }
  }

  const gDark = variant === 'cousin' ? '#BE123C' : '#0284C7';
  const gMid = variant === 'cousin' ? '#F43F5E' : '#38BDF8';
  const gLight = variant === 'cousin' ? '#FECDD3' : '#BAE6FD';
  const gCore = '#0F172A';

  const pattern = [
    'M..M..M',
    '.DCMCD.',
    '.CLLLC.',
    'MCLKCLM',
    '.CLLLC.',
    '.DCMCD.',
    'M..M..M',
  ];
  const colorMap: Record<string, string> = {
    M: gMid,
    D: gDark,
    C: gMid,
    L: gLight,
    K: gCore,
  };

  const cell = 0.45;
  const col0 = 13.02;
  const row0 = 4.72;
  for (let py = 0; py < 7; py++) {
    const rowStr = pattern[py];
    for (let px = 0; px < 7; px++) {
      const ch = rowStr[px];
      if (ch === '.') continue;
      frontLayer.setSub(col0 + px * cell, row0 + py * cell, cell, cell, colorMap[ch]);
    }
  }
  // Tiny specular tooth glint
  frontLayer.setSub(col0 + 2 * cell, row0 + 2 * cell, cell * 0.8, cell * 0.8, '#FFFFFF');
}

/**
 * Renders Bumble Buzz's (char_13_honey_bee) golden honey jar carried at Level 40+.
 * An overflowing honey pot complete with cork stopper, wooden dipper, amber honey, and glowing honey drops.
 */
function paintHoneyBeeHoneyJar(
  frontLayer: PixelGridLayer,
  handColL: number,
  shoulderY: number,
  variant: 'primary' | 'cousin'
) {
  const jGlass = variant === 'cousin' ? '#3B0764' : '#78350F';
  const jRim = variant === 'cousin' ? '#581C87' : '#92400E';
  const jCork = variant === 'cousin' ? '#4C1D95' : '#78350F';
  const jWood = variant === 'cousin' ? '#7C3AED' : '#B45309';
  const jHoney = variant === 'cousin' ? '#C084FC' : '#F59E0B';
  const jHoneyLight = variant === 'cousin' ? '#F3E8FF' : '#FEF08A';
  const jDrip = variant === 'cousin' ? '#E879F9' : '#FDE047';

  const jx = handColL - 2;
  const jy = shoulderY + 1;

  // Dipper wood handle & honey drip on tip
  frontLayer.set(jx + 1, jy - 2, jWood);
  frontLayer.set(jx, jy - 1, jHoneyLight);
  frontLayer.set(jx + 1, jy - 1, jWood);

  // Cork stopper
  frontLayer.set(jx + 2, jy - 1, jCork);
  frontLayer.set(jx + 3, jy - 1, jCork);

  // Jar rim
  frontLayer.set(jx + 1, jy, jRim);
  frontLayer.set(jx + 2, jy, jHoney);
  frontLayer.set(jx + 3, jy, jHoneyLight);
  frontLayer.set(jx + 4, jy, jRim);

  // Translucent jar body filled with glowing liquid nectar
  frontLayer.set(jx, jy + 1, jGlass);
  frontLayer.set(jx + 1, jy + 1, jHoneyLight);
  frontLayer.set(jx + 2, jy + 1, jHoney);
  frontLayer.set(jx + 3, jy + 1, jHoney);
  frontLayer.set(jx + 4, jy + 1, jHoneyLight);
  frontLayer.set(jx + 5, jy + 1, jGlass);

  frontLayer.set(jx, jy + 2, jGlass);
  frontLayer.set(jx + 1, jy + 2, jHoney);
  frontLayer.set(jx + 2, jy + 2, jHoneyLight);
  frontLayer.set(jx + 3, jy + 2, jHoney);
  frontLayer.set(jx + 4, jy + 2, jHoney);
  frontLayer.set(jx + 5, jy + 2, jGlass);

  // Jar base
  frontLayer.set(jx, jy + 3, jGlass);
  frontLayer.set(jx + 1, jy + 3, jHoney);
  frontLayer.set(jx + 2, jy + 3, jHoney);
  frontLayer.set(jx + 3, jy + 3, jHoney);
  frontLayer.set(jx + 4, jy + 3, jGlass);

  // Bottom rim
  frontLayer.set(jx + 1, jy + 4, jGlass);
  frontLayer.set(jx + 2, jy + 4, jGlass);
  frontLayer.set(jx + 3, jy + 4, jGlass);

  // Golden honey drip hanging off bottom
  frontLayer.set(jx, jy + 4, jDrip);
  frontLayer.set(jx, jy + 5, jHoneyLight);
}

/**
 * Renders Vespera's (char_08_phantom_duelist) split harlequin jester mask at Level 30+.
 */
function paintVesperaJesterMask(
  frontLayer: PixelGridLayer,
  variant: 'primary' | 'cousin'
) {
  const darkTrim = variant === 'cousin' ? '#450A0A' : '#1E1B4B';
  const leftMain = variant === 'cousin' ? '#DC2626' : '#6D28D9';
  const leftLite = variant === 'cousin' ? '#F87171' : '#A855F7';
  const rightMain = variant === 'cousin' ? '#0284C7' : '#DB2777';
  const rightLite = variant === 'cousin' ? '#38BDF8' : '#F472B6';
  const gold = variant === 'cousin' ? '#FDE047' : '#FACC15';
  const ivory = variant === 'cousin' ? '#FEF3C7' : '#F8FAFC';
  const eye = '#0F172A';

  // Row 5: Harlequin diamond peaks above eyes & golden fleur-de-lis crest
  frontLayer.set(8, 5, gold);
  frontLayer.set(9, 5, leftLite);
  frontLayer.set(11, 5, gold);
  frontLayer.set(12, 5, ivory);
  frontLayer.set(14, 5, rightLite);
  frontLayer.set(15, 5, gold);

  // Row 6: Winged temple mask + split harlequin eye plates
  frontLayer.set(4, 6, gold);
  frontLayer.set(5, 6, darkTrim);
  frontLayer.set(6, 6, leftLite);
  frontLayer.set(7, 6, leftMain);
  frontLayer.set(8, 6, leftMain);
  frontLayer.set(9, 6, eye);
  frontLayer.set(10, 6, ivory);
  frontLayer.set(11, 6, leftMain);
  frontLayer.set(12, 6, rightMain);
  frontLayer.set(13, 6, ivory);
  frontLayer.set(14, 6, eye);
  frontLayer.set(15, 6, rightMain);
  frontLayer.set(16, 6, rightMain);
  frontLayer.set(17, 6, rightLite);
  frontLayer.set(18, 6, darkTrim);
  frontLayer.set(19, 6, gold);

  // Row 7: Lower split cheek plates & gold bridge
  frontLayer.set(5, 7, leftMain);
  frontLayer.set(6, 7, gold);
  frontLayer.set(7, 7, leftLite);
  frontLayer.set(8, 7, leftMain);
  frontLayer.set(9, 7, eye);
  frontLayer.set(10, 7, leftMain);
  frontLayer.set(11, 7, gold);
  frontLayer.set(12, 7, gold);
  frontLayer.set(13, 7, rightMain);
  frontLayer.set(14, 7, eye);
  frontLayer.set(15, 7, rightMain);
  frontLayer.set(16, 7, rightLite);
  frontLayer.set(17, 7, gold);
  frontLayer.set(18, 7, rightMain);

  // Row 8: Lower diamond cheek tips (leaving her smile at cols 11-12 visible)
  frontLayer.set(8, 8, leftMain);
  frontLayer.set(9, 8, gold);
  frontLayer.set(14, 8, gold);
  frontLayer.set(15, 8, rightMain);

  // Crisp subtle eye glints
  frontLayer.setSub(9.1, 6.15, 0.38, 0.38, '#FFFFFF');
  frontLayer.setSub(14.1, 6.15, 0.38, 0.38, '#FFFFFF');
}

/**
 * Renders Vespera's (char_08_phantom_duelist) three-pronged belled jester hat at Level 40+.
 */
function paintVesperaJesterHat(
  frontLayer: PixelGridLayer,
  level: number,
  variant: 'primary' | 'cousin'
) {
  const darkTrim = variant === 'cousin' ? '#450A0A' : '#1E1B4B';
  const leftMain = variant === 'cousin' ? '#DC2626' : '#4F46E5';
  const leftLite = variant === 'cousin' ? '#F87171' : '#818CF8';
  const rightMain = variant === 'cousin' ? '#0284C7' : '#EC4899';
  const rightLite = variant === 'cousin' ? '#38BDF8' : '#F472B6';
  const gold = variant === 'cousin' ? '#FDE047' : '#FACC15';
  const bellBright = '#FEF9C3';

  // Scalloped harlequin crown band (row 3) & dome (row 2)
  for (let c = 6; c <= 17; c++) {
    const isGoldPoint = c === 6 || c === 9 || c === 11 || c === 12 || c === 14 || c === 17;
    const isLeft = c <= 11;
    frontLayer.set(c, 3, isGoldPoint ? gold : isLeft ? darkTrim : rightMain);
  }
  for (let c = 6; c <= 17; c++) {
    const isLeft = c <= 11;
    const col = c === 6 || c === 17 ? darkTrim : isLeft ? leftMain : rightMain;
    frontLayer.set(c, 2, col);
  }
  frontLayer.set(8, 2, leftLite);
  frontLayer.set(9, 2, leftLite);
  frontLayer.set(14, 2, rightLite);
  frontLayer.set(15, 2, rightLite);
  frontLayer.set(11, 2, gold);
  frontLayer.set(12, 2, gold);

  // Left sweeping jester horn + dangling golden bell
  frontLayer.set(6, 1, leftMain);
  frontLayer.set(7, 1, leftLite);
  frontLayer.set(8, 1, leftMain);
  frontLayer.set(4, 0, leftLite);
  frontLayer.set(5, 0, leftMain);
  frontLayer.set(6, 0, leftMain);
  frontLayer.set(3, 1, leftMain);
  frontLayer.set(4, 1, leftLite);
  frontLayer.set(2, 2, leftMain);
  frontLayer.set(3, 2, darkTrim);
  frontLayer.set(1, 3, gold);
  frontLayer.set(2, 3, bellBright);

  // Right sweeping jester horn + dangling golden bell
  frontLayer.set(15, 1, rightMain);
  frontLayer.set(16, 1, rightLite);
  frontLayer.set(17, 1, rightMain);
  frontLayer.set(17, 0, rightMain);
  frontLayer.set(18, 0, rightMain);
  frontLayer.set(19, 0, rightLite);
  frontLayer.set(19, 1, rightLite);
  frontLayer.set(20, 1, rightMain);
  frontLayer.set(20, 2, darkTrim);
  frontLayer.set(21, 2, rightMain);
  frontLayer.set(21, 3, bellBright);
  frontLayer.set(22, 3, gold);

  // Center tall arching jester horn + glowing bell at apex
  frontLayer.set(10, 1, leftLite);
  frontLayer.set(11, 1, leftMain);
  frontLayer.set(12, 1, rightMain);
  frontLayer.set(13, 1, rightLite);
  frontLayer.set(11, 0, leftLite);
  frontLayer.set(12, 0, rightLite);
  frontLayer.set(11, -1, leftMain);
  frontLayer.set(12, -1, rightMain);
  frontLayer.set(13, -1, rightLite);
  frontLayer.set(13, -2, gold);
  frontLayer.set(14, -2, bellBright);
  if (level >= 45) {
    frontLayer.set(14, -1, '#FFFFFF');
  }
}

/**
 * Renders Kitsune Yuki's (char_20_shadow_fox) lush multi-tailed kitsune fan at Level 30+.
 */
function paintYukiKitsuneTail(
  backLayer: PixelGridLayer,
  level: number,
  variant: 'primary' | 'cousin'
) {
  const furDark = variant === 'cousin' ? '#312E81' : '#991B1B';
  const furMain = variant === 'cousin' ? '#6366F1' : '#DC2626';
  const furLite = variant === 'cousin' ? '#A5B4FC' : '#F87171';
  const tip = variant === 'cousin' ? '#E0E7FF' : '#F8FAFC';
  const tipCore = '#FFFFFF';
  const spark = variant === 'cousin' ? '#38BDF8' : '#FACC15';

  // Left main sweeping tail (cols -1..5, rows 10..16)
  backLayer.set(4, 16, furDark);
  backLayer.set(3, 15, furDark);
  backLayer.set(4, 15, furMain);
  backLayer.set(2, 14, furMain);
  backLayer.set(3, 14, furMain);
  backLayer.set(4, 14, furLite);
  backLayer.set(0, 13, furMain);
  backLayer.set(1, 13, furMain);
  backLayer.set(2, 13, furLite);
  backLayer.set(-1, 12, furMain);
  backLayer.set(0, 12, furLite);
  backLayer.set(1, 12, tip);
  backLayer.set(-1, 11, tip);
  backLayer.set(0, 11, tipCore);
  backLayer.set(1, 11, tip);
  backLayer.set(0, 10, tipCore);

  // Upper fanning second tail on left (cols 0..5, rows 6..10)
  backLayer.set(4, 10, furDark);
  backLayer.set(3, 9, furMain);
  backLayer.set(4, 9, furMain);
  backLayer.set(2, 8, furMain);
  backLayer.set(3, 8, furLite);
  backLayer.set(1, 7, furLite);
  backLayer.set(2, 7, tip);
  backLayer.set(0, 6, tipCore);
  backLayer.set(1, 6, tipCore);
  backLayer.set(2, 6, tip);

  // Right sweeping third tail (cols 19..24, rows 9..16)
  backLayer.set(19, 16, furDark);
  backLayer.set(19, 15, furMain);
  backLayer.set(20, 15, furDark);
  backLayer.set(19, 14, furLite);
  backLayer.set(20, 14, furMain);
  backLayer.set(21, 14, furMain);
  backLayer.set(21, 13, furLite);
  backLayer.set(22, 13, furMain);
  backLayer.set(23, 13, furMain);
  backLayer.set(22, 12, tip);
  backLayer.set(23, 12, furLite);
  backLayer.set(24, 12, furMain);
  backLayer.set(22, 11, tip);
  backLayer.set(23, 11, tipCore);
  backLayer.set(24, 11, tip);
  backLayer.set(23, 10, tipCore);

  // Upper fanning fourth tail on right (cols 19..23, rows 6..10)
  backLayer.set(19, 10, furDark);
  backLayer.set(19, 9, furMain);
  backLayer.set(20, 9, furMain);
  backLayer.set(20, 8, furLite);
  backLayer.set(21, 8, furMain);
  backLayer.set(21, 7, tip);
  backLayer.set(22, 7, furLite);
  backLayer.set(21, 6, tip);
  backLayer.set(22, 6, tipCore);
  backLayer.set(23, 6, tipCore);

  if (level >= 40) {
    backLayer.set(-2, 11, spark);
    backLayer.set(-1, 6, spark);
    backLayer.set(25, 11, spark);
    backLayer.set(24, 6, spark);
  }
}

/**
 * Renders Kitsune Yuki's (char_20_shadow_fox) ceremonial porcelain kitsune mask at Level 40+.
 */
function paintYukiKitsuneMask(
  frontLayer: PixelGridLayer,
  variant: 'primary' | 'cousin'
) {
  const ivory = variant === 'cousin' ? '#E0E7FF' : '#F8FAFC';
  const shade = variant === 'cousin' ? '#C7D2FE' : '#E2E8F0';
  const mark = variant === 'cousin' ? '#4F46E5' : '#DC2626';
  const darkMark = variant === 'cousin' ? '#1E1B4B' : '#7F1D1D';
  const gold = variant === 'cousin' ? '#38BDF8' : '#FACC15';
  const eye = '#0F172A';

  // Row 4: Mask forehead & golden shrine seal
  frontLayer.set(7, 4, mark);
  frontLayer.set(8, 4, ivory);
  frontLayer.set(9, 4, ivory);
  frontLayer.set(10, 4, ivory);
  frontLayer.set(11, 4, gold);
  frontLayer.set(12, 4, gold);
  frontLayer.set(13, 4, ivory);
  frontLayer.set(14, 4, ivory);
  frontLayer.set(15, 4, ivory);
  frontLayer.set(16, 4, mark);

  // Row 5: Upper porcelain mask, crimson/indigo eye wings & dark eye slits
  frontLayer.set(6, 5, mark);
  frontLayer.set(7, 5, mark);
  frontLayer.set(8, 5, ivory);
  frontLayer.set(9, 5, eye);
  frontLayer.set(10, 5, ivory);
  frontLayer.set(11, 5, ivory);
  frontLayer.set(12, 5, ivory);
  frontLayer.set(13, 5, ivory);
  frontLayer.set(14, 5, eye);
  frontLayer.set(15, 5, ivory);
  frontLayer.set(16, 5, mark);
  frontLayer.set(17, 5, mark);

  // Row 6: Lower eye slits & painted kitsune cheek markings
  frontLayer.set(6, 6, shade);
  frontLayer.set(7, 6, mark);
  frontLayer.set(8, 6, ivory);
  frontLayer.set(9, 6, eye);
  frontLayer.set(10, 6, ivory);
  frontLayer.set(11, 6, shade);
  frontLayer.set(12, 6, shade);
  frontLayer.set(13, 6, ivory);
  frontLayer.set(14, 6, eye);
  frontLayer.set(15, 6, ivory);
  frontLayer.set(16, 6, mark);
  frontLayer.set(17, 6, shade);

  // Row 7: Fox snout cheeks, whisker curls & crimson nose
  frontLayer.set(7, 7, shade);
  frontLayer.set(8, 7, mark);
  frontLayer.set(9, 7, ivory);
  frontLayer.set(10, 7, ivory);
  frontLayer.set(11, 7, mark);
  frontLayer.set(12, 7, mark);
  frontLayer.set(13, 7, ivory);
  frontLayer.set(14, 7, ivory);
  frontLayer.set(15, 7, mark);
  frontLayer.set(16, 7, shade);

  // Row 8: Pointed fox mask chin
  frontLayer.set(9, 8, shade);
  frontLayer.set(10, 8, ivory);
  frontLayer.set(11, 8, darkMark);
  frontLayer.set(12, 8, darkMark);
  frontLayer.set(13, 8, ivory);
  frontLayer.set(14, 8, shade);

  // Subtle glowing kitsune eye glints inside the slits
  frontLayer.setSub(9.1, 5.2, 0.35, 0.35, gold);
  frontLayer.setSub(14.1, 5.2, 0.35, 0.35, gold);
}

function getAnimalSpineCol(
  grid: string[],
  headCR: number,
  shoulderColR: number,
  shoulderY: number
): number {
  const row = grid[Math.min(grid.length - 1, Math.max(0, shoulderY))] ?? '';
  let maxSolid = headCR + 2;
  for (let c = Math.max(0, headCR); c < row.length; c++) {
    if (row[c] !== '.' && row[c] !== ' ') maxSolid = c;
  }
  return Math.min(shoulderColR - 2, Math.round((headCR + maxSolid) * 0.5));
}

const MYSTICAL_BEAST_IDS = new Set([
  'char_36_celestial_wolf',
  'char_37_thunder_tiger',
  'char_38_jade_kirin',
  'char_39_eclipse_panther',
  'char_40_sunfire_griffin',
  'char_41_abyssal_leviathan',
  'char_42_aurora_stag',
]);

const BESPOKE_CLASSIC_ANIMAL_IDS = new Set([
  'char_27_emerald_dragon',
  'char_28_penguin_knight',
  'char_30_frog_prince',
]);

/**
 * Renders Kip Ollie's (char_05_neon_skater) 3-lobed fidget spinner hat atop his skate cap at Lv 35+.
 */
function paintKipFidgetSpinnerHat(
  frontLayer: PixelGridLayer,
  level: number,
  variant: 'primary' | 'cousin'
) {
  const darkRim = '#0F172A';
  const hubMetal = '#CBD5E1';
  const hubCore = '#FFFFFF';
  const lobeTop = variant === 'cousin' ? '#38BDF8' : '#F97316';
  const lobeTopHi = variant === 'cousin' ? '#E0F2FE' : '#FEF08A';
  const lobeL = variant === 'cousin' ? '#F43F5E' : '#22C55E';
  const lobeLHi = variant === 'cousin' ? '#FDA4AF' : '#86EFAC';
  const lobeR = variant === 'cousin' ? '#FACC15' : '#06B6D4';
  const lobeRHi = variant === 'cousin' ? '#FEF08A' : '#E0F2FE';

  // Mounting axle pin attached directly to top of Kip's skate cap (row 0, cols 11..12)
  frontLayer.set(11, 0, '#475569');
  frontLayer.set(12, 0, '#475569');

  // Slim connector arms forming an unmistakable 3-way fidget spinner Y-frame
  frontLayer.set(11, -3, '#64748B');
  frontLayer.set(12, -3, '#64748B');
  frontLayer.set(9, -1, '#64748B');
  frontLayer.set(10, -1, '#64748B');
  frontLayer.set(13, -1, '#64748B');
  frontLayer.set(14, -1, '#64748B');

  // Center spinner bearing hub (rows -2..-1, cols 11..12)
  frontLayer.set(11, -2, hubCore);
  frontLayer.set(12, -2, hubCore);
  frontLayer.set(11, -1, hubMetal);
  frontLayer.set(12, -1, hubMetal);

  // Top spinning lobe (cols 10..13, rows -5..-4) with hollow bearing dot
  frontLayer.set(10, -5, lobeTop);
  frontLayer.set(11, -5, lobeTopHi);
  frontLayer.set(12, -5, lobeTopHi);
  frontLayer.set(13, -5, lobeTop);
  frontLayer.set(10, -4, lobeTop);
  frontLayer.set(11, -4, darkRim);
  frontLayer.set(12, -4, darkRim);
  frontLayer.set(13, -4, lobeTop);

  // Wide lower-left lobe (cols 5..8, rows -2..0) cleanly separated from center
  frontLayer.set(6, -2, lobeL);
  frontLayer.set(7, -2, lobeLHi);
  frontLayer.set(8, -2, lobeL);
  frontLayer.set(5, -1, lobeL);
  frontLayer.set(6, -1, darkRim);
  frontLayer.set(7, -1, hubMetal);
  frontLayer.set(8, -1, lobeL);
  frontLayer.set(6, 0, lobeL);
  frontLayer.set(7, 0, lobeLHi);
  frontLayer.set(8, 0, lobeL);

  // Wide lower-right lobe (cols 15..18, rows -2..0) cleanly separated from center
  frontLayer.set(15, -2, lobeR);
  frontLayer.set(16, -2, lobeRHi);
  frontLayer.set(17, -2, lobeR);
  frontLayer.set(15, -1, lobeR);
  frontLayer.set(16, -1, hubMetal);
  frontLayer.set(17, -1, darkRim);
  frontLayer.set(18, -1, lobeR);
  frontLayer.set(15, 0, lobeR);
  frontLayer.set(16, 0, lobeRHi);
  frontLayer.set(17, 0, lobeR);

  // Subtle motion blur spin arcs at Lv 40+
  if (level >= 40) {
    frontLayer.set(9, -5, lobeTopHi);
    frontLayer.set(14, -5, lobeTopHi);
    frontLayer.set(4, -1, lobeLHi);
    frontLayer.set(19, -1, lobeRHi);
  }
}

/**
 * Renders Bit-800's (char_29_robot_bmo) retro video game light-gun at Lv 30+,
 * and dual-wielded second video game gun at Lv 40+.
 */
function paintBit800Blasters(
  frontLayer: PixelGridLayer,
  level: number,
  variant: 'primary' | 'cousin'
) {
  const gunDark = '#1E293B';
  const gunGray = '#94A3B8';
  const gunSlate = '#475569';
  const muzzle = variant === 'cousin' ? '#38BDF8' : '#F97316';
  const muzzleHi = variant === 'cousin' ? '#E0F2FE' : '#FACC15';
  const blast = variant === 'cousin' ? '#A855F7' : '#38BDF8';

  if (level >= 25 && level < 30) {
    // Lv 25–29: Glowing retro arcade turbo core on chest before blaster unlock
    frontLayer.set(10, 9, '#FEF08A');
    frontLayer.set(11, 9, muzzle);
    frontLayer.set(12, 9, muzzle);
    frontLayer.set(13, 9, '#FEF08A');
  }

  if (level >= 30) {
    // Right-hand retro 8-bit video game light-gun (pointing right, cols 20..26, rows 7..11)
    frontLayer.set(20, 10, gunDark);
    frontLayer.set(20, 11, gunSlate);
    frontLayer.set(21, 9, gunGray);
    frontLayer.set(21, 10, gunSlate);
    frontLayer.set(22, 10, gunDark); // trigger guard
    frontLayer.set(20, 8, gunSlate);
    frontLayer.set(21, 8, gunGray);
    frontLayer.set(22, 8, gunGray);
    frontLayer.set(22, 9, gunGray);
    // Bright arcade orange/cyan barrel & sight
    frontLayer.set(23, 7, muzzleHi);
    frontLayer.set(23, 8, muzzle);
    frontLayer.set(23, 9, gunDark);
    frontLayer.set(24, 8, muzzle);
    frontLayer.set(25, 8, muzzleHi);
    if (level >= 35) {
      frontLayer.set(26, 8, blast);
      frontLayer.set(26, 7, '#FFFFFF');
    }
  }

  if (level >= 40) {
    // Left-hand SECOND video game light-gun dual-wielded (pointing left, cols -3..3, rows 7..11)
    frontLayer.set(3, 10, gunDark);
    frontLayer.set(3, 11, gunSlate);
    frontLayer.set(2, 9, gunGray);
    frontLayer.set(2, 10, gunSlate);
    frontLayer.set(1, 10, gunDark);
    frontLayer.set(3, 8, gunSlate);
    frontLayer.set(2, 8, gunGray);
    frontLayer.set(1, 8, gunGray);
    frontLayer.set(1, 9, gunGray);
    frontLayer.set(0, 7, muzzleHi);
    frontLayer.set(0, 8, muzzle);
    frontLayer.set(0, 9, gunDark);
    frontLayer.set(-1, 8, muzzle);
    frontLayer.set(-2, 8, muzzleHi);
    frontLayer.set(-3, 8, blast);
    frontLayer.set(-3, 7, '#FFFFFF');
  }
}

/**
 * Renders Pico Verde's (char_23_cactus_amigo) crispy corn chips (Lv 25+) and guacamole bowl (Lv 35+).
 */
function paintCactusChipsAndGuac(
  frontLayer: PixelGridLayer,
  level: number,
  variant: 'primary' | 'cousin'
) {
  const chipMain = '#FACC15';
  const chipHi = '#FEF08A';
  const chipToast = '#D97706';
  const basketDark = variant === 'cousin' ? '#312E81' : '#78350F';
  const basketMid = variant === 'cousin' ? '#6366F1' : '#B45309';

  if (level >= 25) {
    // Left-hand woven basket filled with crispy triangular golden corn tortilla chips (cols -3..2, rows 6..11)
    // Top triangle chips fanned crisply
    frontLayer.set(-2, 6, chipHi);
    frontLayer.set(-1, 7, chipMain);
    frontLayer.set(-2, 7, chipToast);
    frontLayer.set(0, 6, chipHi);
    frontLayer.set(0, 7, chipMain);
    frontLayer.set(1, 7, chipToast);
    frontLayer.set(1, 6, chipMain);
    frontLayer.set(-1, 8, chipHi);
    frontLayer.set(0, 8, chipMain);
    frontLayer.set(1, 8, chipHi);
    // Terracotta / indigo woven chip basket (rows 9..11)
    for (let c = -2; c <= 2; c++) {
      frontLayer.set(c, 9, c === -2 || c === 2 ? basketDark : basketMid);
      frontLayer.set(c, 10, c === 0 ? chipToast : basketDark);
    }
    frontLayer.set(-1, 11, basketDark);
    frontLayer.set(0, 11, basketMid);
    frontLayer.set(1, 11, basketDark);
  }

  if (level >= 35) {
    // Right-hand stone molcajete bowl brimming with chunky green guacamole + dipped corn chip (cols 20..25, rows 6..11)
    const bowlDark = '#0F172A';
    const bowlStone = '#475569';
    const guacDark = '#4D7C0F';
    const guacMid = '#84CC16';
    const guacHi = '#BEF264';
    const tomato = '#EF4444';

    // Golden tortilla chip dipped cleanly into top-right of guacamole
    frontLayer.set(24, 6, chipHi);
    frontLayer.set(23, 7, chipMain);
    frontLayer.set(24, 7, chipToast);

    // Chunky avocado guacamole dome with red tomato & white onion salsa specks
    frontLayer.set(21, 7, guacMid);
    frontLayer.set(22, 7, guacHi);
    frontLayer.set(21, 8, tomato);
    frontLayer.set(22, 8, guacMid);
    frontLayer.set(23, 8, '#FFFFFF');
    frontLayer.set(24, 8, guacDark);

    // Dark volcanic stone molcajete bowl
    for (let c = 20; c <= 25; c++) {
      frontLayer.set(c, 9, c === 20 || c === 25 ? bowlDark : bowlStone);
    }
    for (let c = 21; c <= 24; c++) {
      frontLayer.set(c, 10, bowlDark);
    }
    frontLayer.set(21, 11, bowlStone);
    frontLayer.set(24, 11, bowlStone);
  }
}

/**
 * Renders Miso Kaze's (char_04_bento_chef) throwing shuriken at Lv 30+
 * and iconic Hokage kasa hat (red/white dome + center fire plaque + white neck flaps) at Lv 40+.
 */
function paintMisoShurikenAndHokage(
  backLayer: PixelGridLayer,
  frontLayer: PixelGridLayer,
  level: number,
  variant: 'primary' | 'cousin'
) {
  if (level >= 30) {
    // Gleaming 4-pointed steel ninja shuriken held beside right hand (cols 20..24, rows 10..14)
    const edge = '#0F172A';
    const steel = '#CBD5E1';
    const blade = variant === 'cousin' ? '#A7F3D0' : '#FFFFFF';
    const hole = '#1E293B';

    // Top blade
    frontLayer.set(22, 10, blade);
    frontLayer.set(21, 11, steel);
    frontLayer.set(22, 11, blade);
    // Left blade
    frontLayer.set(20, 12, blade);
    frontLayer.set(21, 12, blade);
    // Center ring
    frontLayer.set(22, 12, hole);
    // Right blade
    frontLayer.set(23, 12, blade);
    frontLayer.set(24, 12, blade);
    // Bottom blade
    frontLayer.set(22, 13, blade);
    frontLayer.set(23, 13, steel);
    frontLayer.set(22, 14, blade);
    // Crisp dark metal corners
    frontLayer.set(21, 13, edge);
    frontLayer.set(23, 11, edge);
    if (level >= 35) {
      frontLayer.set(25, 11, '#FFFFFF');
      frontLayer.set(25, 13, '#38BDF8');
    }
  }

  if (level >= 40) {
    // Naruto-style Hokage Kasa Hat: crimson conical crown, wide white-rimmed brim, center kanji plaque & white cloth veil
    const redDark = variant === 'cousin' ? '#065F46' : '#991B1B';
    const redMain = variant === 'cousin' ? '#059669' : '#DC2626';
    const redHi = variant === 'cousin' ? '#34D399' : '#EF4444';
    const white = '#FFFFFF';
    const ivory = '#F8FAFC';
    const shade = '#CBD5E1';

    // Conical apex & crown (rows -2..-1)
    frontLayer.set(11, -2, white);
    frontLayer.set(12, -2, white);
    frontLayer.set(10, -2, redHi);
    frontLayer.set(13, -2, redHi);
    for (let c = 8; c <= 15; c++) {
      frontLayer.set(c, -1, c === 11 || c === 12 ? white : c <= 9 || c >= 14 ? redDark : redMain);
    }

    // Upper wide sweeping brim (row 0, cols 5..18) with white vertical ribs
    for (let c = 5; c <= 18; c++) {
      const isWhiteRib = c === 7 || c === 16;
      frontLayer.set(c, 0, isWhiteRib ? ivory : c <= 6 || c >= 17 ? redDark : redMain);
    }

    // Lower wide flared kasa brim (row 1, cols 3..20) + crisp white rim (row 2, cols 3..20)
    for (let c = 3; c <= 20; c++) {
      frontLayer.set(c, 1, c === 3 || c === 20 ? redDark : redMain);
      frontLayer.set(c, 2, c === 3 || c === 20 ? shade : white);
    }

    // Iconic front white Hokage tile plaque with crimson fire kanji emblem (cols 10..13, rows 0..2)
    for (let r = 0; r <= 2; r++) {
      for (let c = 10; c <= 13; c++) {
        frontLayer.set(c, r, white);
      }
    }
    frontLayer.set(11, 0, redHi);
    frontLayer.set(12, 0, redHi);
    frontLayer.set(10, 1, redMain);
    frontLayer.set(11, 1, redDark);
    frontLayer.set(12, 1, redDark);
    frontLayer.set(13, 1, redMain);
    frontLayer.set(11, 2, redDark);
    frontLayer.set(12, 2, redDark);

    // Classic white hanging cloth flaps draping cleanly behind both cheeks (rows 3..7)
    for (let r = 3; r <= 7; r++) {
      frontLayer.set(3, r, r === 7 ? shade : ivory);
      backLayer.set(4, r, shade);
      frontLayer.set(20, r, r === 7 ? shade : ivory);
      backLayer.set(19, r, shade);
    }
  }
}

/**
 * Renders Nova Pulse's (char_12_cyber_medic) really cool icy over-ear headphones at Lv 35+.
 */
function paintNovaIcyHeadphones(
  frontLayer: PixelGridLayer,
  level: number,
  variant: 'primary' | 'cousin'
) {
  const iceDeep = variant === 'cousin' ? '#0F172A' : '#0369A1';
  const iceMid = variant === 'cousin' ? '#0EA5E9' : '#38BDF8';
  const iceBright = '#A5F3FC';
  const iceCore = '#FFFFFF';
  const led = variant === 'cousin' ? '#FACC15' : '#22D3EE';

  // Sleek arched icy headband over helmet top (rows -1..2, cols 4..19)
  for (let c = 7; c <= 16; c++) {
    frontLayer.set(c, -1, c >= 10 && c <= 13 ? iceCore : iceBright);
  }
  frontLayer.set(5, 0, iceDeep);
  frontLayer.set(6, 0, iceMid);
  frontLayer.set(7, 0, iceMid);
  frontLayer.set(16, 0, iceMid);
  frontLayer.set(17, 0, iceMid);
  frontLayer.set(18, 0, iceDeep);
  frontLayer.set(4, 1, iceDeep);
  frontLayer.set(5, 1, iceMid);
  frontLayer.set(18, 1, iceMid);
  frontLayer.set(19, 1, iceDeep);
  frontLayer.set(4, 2, iceMid);
  frontLayer.set(19, 2, iceMid);

  // Left sculpted icy earcup (cols 1..4, rows 3..7) + sharp ice crystal shards
  frontLayer.set(2, 2, iceCore); // top crystal spike
  frontLayer.set(3, 3, iceBright);
  frontLayer.set(4, 3, iceDeep);
  frontLayer.set(2, 4, iceDeep);
  frontLayer.set(3, 4, led);
  frontLayer.set(4, 4, iceMid);
  frontLayer.set(1, 5, iceBright);
  frontLayer.set(2, 5, iceMid);
  frontLayer.set(3, 5, iceCore);
  frontLayer.set(4, 5, iceMid);
  frontLayer.set(2, 6, iceDeep);
  frontLayer.set(3, 6, led);
  frontLayer.set(4, 6, iceMid);
  frontLayer.set(3, 7, iceBright);
  frontLayer.set(2, 8, iceCore); // bottom icicle

  // Right sculpted icy earcup (cols 19..22, rows 3..7) + sharp ice crystal shards
  frontLayer.set(21, 2, iceCore);
  frontLayer.set(20, 3, iceBright);
  frontLayer.set(19, 3, iceDeep);
  frontLayer.set(19, 4, iceMid);
  frontLayer.set(20, 4, led);
  frontLayer.set(21, 4, iceDeep);
  frontLayer.set(19, 5, iceMid);
  frontLayer.set(20, 5, iceCore);
  frontLayer.set(21, 5, iceMid);
  frontLayer.set(22, 5, iceBright);
  frontLayer.set(19, 6, iceMid);
  frontLayer.set(20, 6, led);
  frontLayer.set(21, 6, iceDeep);
  frontLayer.set(20, 7, iceBright);
  frontLayer.set(21, 8, iceCore);

  // Frost sparkle aura at Lv 40+
  if (level >= 40) {
    frontLayer.set(0, 4, iceCore);
    frontLayer.set(23, 4, iceCore);
    frontLayer.set(1, 7, iceBright);
    frontLayer.set(22, 7, iceBright);
  }
}

/**
 * Renders Yuzu Zephyr's (char_10_citrus_ranger) mystical wind-spirit bow (Yuno Black Clover style) at Lv 45+.
 */
function paintYuzuYunoMysticalBow(
  backLayer: PixelGridLayer,
  frontLayer: PixelGridLayer,
  variant: 'primary' | 'cousin'
) {
  const windDark = variant === 'cousin' ? '#6B21A8' : '#065F46';
  const windMid = variant === 'cousin' ? '#C084FC' : '#10B981';
  const windHi = variant === 'cousin' ? '#F5D0FE' : '#4ADE80';
  const gold = '#FACC15';
  const goldHi = '#FEF08A';
  const core = '#FFFFFF';
  const stringCol = variant === 'cousin' ? '#FCE7F3' : '#ECFDF5';

  // Sweeping mystical double-crescent spirit bow limbs (cols 19..24, rows 4..16)
  // Upper sweeping spirit wing-limb
  frontLayer.set(19, 4, core);
  frontLayer.set(20, 4, windHi);
  frontLayer.set(20, 5, windMid);
  frontLayer.set(21, 5, core);
  frontLayer.set(22, 5, windHi);
  frontLayer.set(21, 6, goldHi);
  frontLayer.set(22, 6, windMid);
  frontLayer.set(22, 7, windDark);
  frontLayer.set(23, 7, windHi);
  frontLayer.set(23, 8, windMid);
  frontLayer.set(22, 9, gold);
  frontLayer.set(23, 9, windHi);

  // Ornate golden wind-spirit grip at hand level (row 10..11, cols 21..23)
  frontLayer.set(21, 10, goldHi);
  frontLayer.set(22, 10, gold);
  frontLayer.set(23, 10, core);
  frontLayer.set(22, 11, gold);
  frontLayer.set(23, 11, windHi);

  // Lower sweeping spirit wing-limb
  frontLayer.set(23, 12, windMid);
  frontLayer.set(22, 13, windDark);
  frontLayer.set(23, 13, windHi);
  frontLayer.set(21, 14, goldHi);
  frontLayer.set(22, 14, windMid);
  frontLayer.set(20, 15, windMid);
  frontLayer.set(21, 15, core);
  frontLayer.set(22, 15, windHi);
  frontLayer.set(19, 16, core);
  frontLayer.set(20, 16, windHi);

  // Glowing ethereal bowstring
  for (let r = 6; r <= 14; r++) {
    if (r === 10) continue;
    frontLayer.set(20, r, stringCol);
  }

  // Nocked radiant Wind Spirit Arrow aimed forward
  frontLayer.set(19, 10, windHi); // fletching
  frontLayer.set(20, 10, core);
  frontLayer.set(24, 10, core);
  frontLayer.set(25, 10, windHi);
  frontLayer.set(26, 10, core);
  frontLayer.set(25, 9, goldHi);
  frontLayer.set(25, 11, goldHi);

  // Swirling emerald wind-magic particles in backLayer
  backLayer.set(18, 3, windHi);
  backLayer.set(24, 4, core);
  backLayer.set(25, 7, windHi);
  backLayer.set(25, 14, windHi);
  backLayer.set(24, 17, core);
}

/**
 * Surrounds Solana Blaze (char_31_phoenix_valkyrie) with 6 orbiting blazing fireballs at Lv 45+.
 */
function paintSolanaFireballs(
  frontLayer: PixelGridLayer,
  variant: 'primary' | 'cousin'
) {
  const core = '#FFFFFF';
  const inner = variant === 'cousin' ? '#A5F3FC' : '#FEF08A';
  const mid = variant === 'cousin' ? '#22D3EE' : '#F97316';
  const edge = variant === 'cousin' ? '#0284C7' : '#DC2626';

  const centers: Array<[number, number, number]> = [
    [-1, 4, -1],
    [-2, 10, -1],
    [0, 16, -1],
    [24, 4, 1],
    [25, 10, 1],
    [23, 16, 1],
  ];

  for (const [cx, cy, tailDir] of centers) {
    frontLayer.set(cx, cy, core);
    frontLayer.set(cx, cy - 1, mid);
    frontLayer.set(cx - tailDir, cy, inner);
    frontLayer.set(cx + tailDir, cy, mid);
    frontLayer.set(cx, cy + 1, inner);
    frontLayer.set(cx + tailDir, cy - 1, edge);
  }
}

/**
 * Renders Tex Maverick's (char_19_canyon_sheriff) coiled lasso (Lv 25+) & old-time revolver (Lv 35+).
 */
function paintTexLassoAndRevolver(
  frontLayer: PixelGridLayer,
  level: number,
  variant: 'primary' | 'cousin'
) {
  if (level >= 25) {
    // Coiled hemp cowboy lasso held/slung cleanly on left side (cols 0..4, rows 9..15)
    const ropeDark = variant === 'cousin' ? '#475569' : '#78350F';
    const ropeMid = variant === 'cousin' ? '#CBD5E1' : '#D97706';
    const ropeHi = variant === 'cousin' ? '#F8FAFC' : '#FDE047';

    // Rope line up to left hand
    frontLayer.set(4, 10, ropeDark);
    frontLayer.set(3, 10, ropeMid);
    // Coiled oval rope ring (cols 0..3, rows 11..15)
    frontLayer.set(1, 11, ropeHi);
    frontLayer.set(2, 11, ropeMid);
    frontLayer.set(0, 12, ropeMid);
    frontLayer.set(3, 12, ropeDark);
    frontLayer.set(0, 13, ropeHi);
    frontLayer.set(3, 13, ropeMid);
    frontLayer.set(0, 14, ropeDark);
    frontLayer.set(3, 14, ropeMid);
    frontLayer.set(1, 15, ropeMid);
    frontLayer.set(2, 15, ropeHi);
  }

  if (level >= 35) {
    // Old-Time Six-Shooter Revolver in right hand (cols 19..26, rows 10..14)
    const woodDark = '#451A03';
    const wood = '#92400E';
    const steelDark = '#1E293B';
    const steel = '#94A3B8';
    const steelHi = '#F8FAFC';

    // Curved walnut handle grip
    frontLayer.set(19, 13, woodDark);
    frontLayer.set(19, 14, wood);
    frontLayer.set(20, 13, wood);
    // Trigger guard & frame
    frontLayer.set(20, 12, steelDark);
    frontLayer.set(21, 13, steelDark);
    // Top hammer spur
    frontLayer.set(20, 10, steel);
    // Chunky rotating cylinder
    frontLayer.set(20, 11, steel);
    frontLayer.set(21, 11, steelHi);
    frontLayer.set(21, 12, steel);
    // Long polished barrel + front blade sight pointing right
    frontLayer.set(22, 11, steelHi);
    frontLayer.set(23, 11, steelHi);
    frontLayer.set(24, 11, steel);
    frontLayer.set(25, 11, steelHi);
    frontLayer.set(22, 12, steelDark);
    frontLayer.set(23, 12, steelDark);
    frontLayer.set(24, 12, steelDark);
    frontLayer.set(25, 10, steel);
    if (level >= 40) {
      frontLayer.set(26, 11, '#FACC15');
    }
  }
}

/**
 * Surrounds Lyric Forte (char_18_rose_bard) with crisp pixel musical notes (♪ & ♫).
 */
function paintLyricMusicalNotes(
  frontLayer: PixelGridLayer,
  level: number,
  variant: 'primary' | 'cousin'
) {
  if (level < 10) return;

  const gold = variant === 'cousin' ? '#38BDF8' : '#FDE047';
  const rose = variant === 'cousin' ? '#818CF8' : '#FB7185';
  const bright = '#FFFFFF';

  const drawSingleNote = (x: number, y: number, col: string) => {
    // 2px notehead + stem + flag (♪)
    frontLayer.set(x, y, col);
    frontLayer.set(x + 1, y, col);
    frontLayer.set(x + 1, y - 1, col);
    frontLayer.set(x + 1, y - 2, bright);
    frontLayer.set(x + 2, y - 2, col);
  };

  const drawBeamedNote = (x: number, y: number, col: string) => {
    // Two noteheads + dual stems + top beam (♫)
    frontLayer.set(x, y, col);
    frontLayer.set(x, y - 1, col);
    frontLayer.set(x, y - 2, bright);
    frontLayer.set(x + 1, y - 2, col);
    frontLayer.set(x + 2, y - 2, bright);
    frontLayer.set(x + 2, y - 1, col);
    frontLayer.set(x + 2, y, col);
  };

  // Lv 10+: Top-left and top-right notes flanking her beret & shoulders
  drawSingleNote(0, 5, gold);
  drawSingleNote(21, 5, rose);

  // Lv 25+: Mid-left and mid-right beamed notes framing torso
  if (level >= 25) {
    drawBeamedNote(-2, 11, rose);
    drawBeamedNote(23, 11, gold);
  }

  // Lv 35+: Lower-left & high-right notes completing full musical surround
  if (level >= 35) {
    drawBeamedNote(1, 17, gold);
    drawSingleNote(20, 1, bright);
  }
}

/**
 * Renders Vulcan Pyre's (char_21_lava_forge) glowing gauntlets (Lv 25-34),
 * Magma Warhammer (Lv 35-44), and swaps to a Heavy Rotary Minigun (Lv 45+).
 */
function paintVulcanHammerAndMinigun(
  frontLayer: PixelGridLayer,
  level: number,
  handColL: number,
  handColR: number,
  shoulderY: number,
  variant: 'primary' | 'cousin'
) {
  const hot = variant === 'cousin' ? '#38BDF8' : '#F97316';
  const bright = variant === 'cousin' ? '#E0F2FE' : '#FEF08A';
  const steelDark = '#1C1917';
  const steelMid = '#78716C';
  const steelHi = '#CBD5E1';

  if (level >= 25 && level < 35) {
    // Pre-hammer Lv 25-34: Molten forge gauntlets wrapping both fists
    for (let dy = 0; dy <= 2; dy++) {
      frontLayer.set(handColL, shoulderY + 1 + dy, dy === 1 ? bright : hot);
      frontLayer.set(handColR, shoulderY + 1 + dy, dy === 1 ? bright : hot);
    }
    return;
  }

  if (level >= 35 && level < 45) {
    // Lv 35-44: Massive Magma Forge Warhammer on right flank (cols 19..24, rows 5..15)
    for (let r = 8; r <= 15; r++) {
      frontLayer.set(21, r, r === 15 ? steelDark : '#B45309');
    }
    for (let c = 19; c <= 23; c++) {
      frontLayer.set(c, 5, c === 19 || c === 23 ? steelDark : steelHi);
      frontLayer.set(c, 6, c === 21 ? bright : c === 20 || c === 22 ? hot : steelMid);
      frontLayer.set(c, 7, c === 19 || c === 23 ? steelDark : steelMid);
    }
    frontLayer.set(24, 6, bright);
    return;
  }

  if (level >= 45) {
    // Lv 45+: Hammer swaps out for a Heavy Multi-Barrel Rotary Minigun! (cols 17..27, rows 10..15)
    const barrelDark = '#0F172A';
    const barrelMid = '#64748B';
    const barrelHi = '#E2E8F0';
    const brass = '#FACC15';

    // Top carry handle & rear drum receiver
    frontLayer.set(18, 10, barrelDark);
    frontLayer.set(19, 10, barrelHi);
    frontLayer.set(20, 10, barrelDark);
    frontLayer.set(17, 11, barrelDark);
    frontLayer.set(18, 11, barrelMid);
    frontLayer.set(19, 11, barrelMid);
    frontLayer.set(17, 12, barrelDark);
    frontLayer.set(18, 12, brass);
    frontLayer.set(19, 12, barrelDark);
    frontLayer.set(17, 13, barrelDark);
    frontLayer.set(18, 13, barrelMid);
    frontLayer.set(19, 13, barrelDark);
    frontLayer.set(18, 14, brass);

    // Chunky rotary motor housing (cols 20..21)
    for (let r = 11; r <= 14; r++) {
      frontLayer.set(20, r, r === 11 ? barrelHi : barrelDark);
      frontLayer.set(21, r, r === 12 ? brass : barrelMid);
    }

    // 3 Sleek Parallel Spinning Barrels extending right (cols 22..26, rows 11..13)
    for (let c = 22; c <= 26; c++) {
      const isClamp = c === 23 || c === 25;
      frontLayer.set(c, 11, isClamp ? barrelDark : barrelHi);
      frontLayer.set(c, 12, isClamp ? barrelDark : barrelMid);
      frontLayer.set(c, 13, isClamp ? barrelDark : barrelHi);
    }

    // Blazing muzzle fire at barrel tip!
    frontLayer.set(27, 11, hot);
    frontLayer.set(27, 12, '#FFFFFF');
    frontLayer.set(27, 13, bright);
  }
}

/**
 * Renders Finn Mako's (char_25_shark_swimmer) ferocious Apex Shark Jaw teeth on his hoodie at Lv 40+.
 */
function paintFinnSharkTeeth(
  frontLayer: PixelGridLayer,
  variant: 'primary' | 'cousin'
) {
  const hoodDark = variant === 'cousin' ? '#042F2E' : '#0F172A';
  const hoodMid = variant === 'cousin' ? '#0F766E' : '#334155';
  const sharkEye = variant === 'cousin' ? '#F43F5E' : '#38BDF8';
  const fangBright = '#FFFFFF';
  const fangShade = variant === 'cousin' ? '#FECDD3' : '#BAE6FD';

  // Fierce glowing shark eyes integrated cleanly into the curved shark hood brow (row 1, cols 8..15)
  frontLayer.set(8, 1, sharkEye);
  frontLayer.set(9, 1, fangBright);
  frontLayer.set(14, 1, fangBright);
  frontLayer.set(15, 1, sharkEye);

  // Dark high-contrast jaw gumline across upper hood opening (row 2, cols 5..18)
  for (let c = 5; c <= 18; c++) {
    frontLayer.set(c, 2, hoodDark);
  }

  // 6 razor-sharp serrated upper shark fangs with clean 1px dark spacing between every fang
  const upperFangs = [6, 8, 10, 13, 15, 17];
  for (const fc of upperFangs) {
    frontLayer.set(fc, 2, fangShade);
    frontLayer.set(fc, 3, fangBright);
  }

  // Side jaw canine fangs curving inward along the hood cheeks (rows 5 & 7, clear of eyes & blush)
  frontLayer.set(4, 5, hoodDark);
  frontLayer.set(5, 5, hoodMid);
  frontLayer.set(6, 5, fangBright);
  frontLayer.set(19, 5, hoodDark);
  frontLayer.set(18, 5, hoodMid);
  frontLayer.set(17, 5, fangBright);

  // Lower snapping corner fangs at hood chin (row 7)
  frontLayer.set(5, 7, hoodDark);
  frontLayer.set(6, 7, fangShade);
  frontLayer.set(7, 7, fangBright);
  frontLayer.set(18, 7, hoodDark);
  frontLayer.set(17, 7, fangShade);
  frontLayer.set(16, 7, fangBright);
}

/**
 * Renders bespoke ghostly spirit upgrades for Wisp Boo (char_26_lantern_ghost).
 */
function paintWispBooUpgrades(
  backLayer: PixelGridLayer,
  frontLayer: PixelGridLayer,
  profile: CharacterUpgradeProfile,
  level: number,
  variant: 'primary' | 'cousin'
) {
  const { capeDark, capeMid, capeTrim, armorDark, armorMid, armorBright, glowCore, glowEdge } = profile;
  const wispCore = variant === 'cousin' ? '#FEF08A' : '#FFFFFF';
  const wispMid = variant === 'cousin' ? '#FDA4AF' : '#5EEAD4';
  const flameHot = variant === 'cousin' ? '#FDE047' : '#FACC15';

  // Lv 5+: Spectral soul-knot sash across lower shroud
  if (level >= 5) {
    for (let c = 7; c <= 16; c++) {
      frontLayer.set(c, 9, c === 11 || c === 12 ? flameHot : capeMid);
    }
    frontLayer.set(11, 10, glowEdge);
    frontLayer.set(12, 10, wispCore);
  }

  // Lv 10+: Twin phantom flame cuffs hugging outer shroud
  if (level >= 10) {
    frontLayer.set(2, 7, glowEdge);
    frontLayer.set(3, 6, glowCore);
    frontLayer.set(21, 7, glowEdge);
    frontLayer.set(20, 6, glowCore);
  }

  // Lv 15+: Flared spectral flame mantles rising cleanly from shoulders
  if (level >= 15) {
    frontLayer.set(3, 5, capeDark);
    frontLayer.set(2, 4, wispMid);
    frontLayer.set(3, 4, armorBright);
    frontLayer.set(20, 5, capeDark);
    frontLayer.set(21, 4, wispMid);
    frontLayer.set(20, 4, armorBright);
  }

  // Lv 20+: Twin billowing ethereal mist tails curling behind shroud
  if (level >= 20) {
    const tailL: Array<[number, number, string]> = [
      [2, 9, capeDark], [1, 10, capeMid], [0, 11, wispMid], [1, 12, capeTrim], [0, 13, wispCore],
    ];
    const tailR: Array<[number, number, string]> = [
      [21, 9, capeDark], [22, 10, capeMid], [23, 11, wispMid], [22, 12, capeTrim], [23, 13, wispCore],
    ];
    for (const [x, y, col] of [...tailL, ...tailR]) backLayer.set(x, y, col);
  }

  // Lv 25+: Ornate Haunted Iron Soul Lantern suspended from crooked staff on left
  if (level >= 25) {
    // Staff pole on left (cols 0..1, rows 3..12)
    for (let r = 4; r <= 12; r++) {
      frontLayer.set(1, r, r === 4 ? '#64748B' : '#334155');
    }
    frontLayer.set(0, 3, '#94A3B8');
    frontLayer.set(-1, 3, '#64748B');
    frontLayer.set(-2, 4, '#475569');
    // Hanging iron lantern cage (cols -3..-1, rows 5..8)
    frontLayer.set(-3, 5, '#1E293B');
    frontLayer.set(-2, 5, '#64748B');
    frontLayer.set(-1, 5, '#1E293B');
    frontLayer.set(-3, 6, '#0F172A');
    frontLayer.set(-2, 6, flameHot);
    frontLayer.set(-1, 6, '#0F172A');
    frontLayer.set(-3, 7, '#0F172A');
    frontLayer.set(-2, 7, wispCore);
    frontLayer.set(-1, 7, '#0F172A');
    frontLayer.set(-2, 8, '#334155');
  }

  // Lv 30+: 3 Crisp Teardrop Will-o'-Wisps orbiting around Wisp Boo
  if (level >= 30) {
    const wisps: Array<[number, number]> = [[4, 1], [21, 1], [23, 7]];
    for (const [wx, wy] of wisps) {
      frontLayer.set(wx, wy - 1, wispMid);
      frontLayer.set(wx, wy, wispCore);
      frontLayer.set(wx - 1, wy, glowEdge);
      frontLayer.set(wx + 1, wy, glowEdge);
      frontLayer.set(wx, wy + 1, flameHot);
    }
  }

  // Lv 35+: Glowing spectral third-eye soul diamond on forehead
  if (level >= 35) {
    frontLayer.set(11, 2, flameHot);
    frontLayer.set(12, 2, flameHot);
    frontLayer.set(11, 3, wispCore);
    frontLayer.set(12, 3, wispCore);
  }

  // Lv 40+: 3-Pronged Spectral Soul Crown + Floating Spirit Horns above hood
  if (level >= 40) {
    const crown: Array<[number, number, string]> = [
      [8, 0, armorDark], [9, 0, armorMid], [10, 0, flameHot], [11, 0, wispCore],
      [12, 0, wispCore], [13, 0, flameHot], [14, 0, armorMid], [15, 0, armorDark],
      [8, -1, armorBright], [11, -1, flameHot], [12, -1, flameHot], [15, -1, armorBright],
      [8, -2, wispMid], [11, -2, wispCore], [12, -2, wispCore], [15, -2, wispMid],
      [11, -3, '#FFFFFF'], [12, -3, '#FFFFFF'],
    ];
    for (const [x, y, col] of crown) frontLayer.set(x, y, col);
  }

  // Lv 45+: Bold Sweeping Phantom Wraith Wings framing both sides cleanly
  if (level >= 45) {
    const wings: Array<[number, number, string]> = [
      [2, 4, '#0F172A'], [1, 3, '#0F172A'], [0, 2, capeDark], [-1, 1, wispMid], [-2, 0, wispCore],
      [0, 3, capeMid], [-1, 2, wispMid], [-2, 2, wispCore], [-3, 1, '#FFFFFF'],
      [1, 5, capeDark], [0, 5, capeMid], [-1, 4, glowEdge], [-2, 4, wispCore],
      [21, 4, '#0F172A'], [22, 3, '#0F172A'], [23, 2, capeDark], [24, 1, wispMid], [25, 0, wispCore],
      [23, 3, capeMid], [24, 2, wispMid], [25, 2, wispCore], [26, 1, '#FFFFFF'],
      [22, 5, capeDark], [23, 5, capeMid], [24, 4, glowEdge], [25, 4, wispCore],
    ];
    for (const [x, y, col] of wings) backLayer.set(x, y, col);
  }

  // Lv 50: Sovereign floating astral wisp orb
  if (level >= 50) {
    frontLayer.set(11, -5, '#FFFFFF');
    frontLayer.set(12, -5, glowCore);
  }
}

/**
 * Renders bespoke slime-knight upgrades for Gelato Blob (char_33_slime_hero).
 */
function paintGelatoBlobUpgrades(
  backLayer: PixelGridLayer,
  frontLayer: PixelGridLayer,
  profile: CharacterUpgradeProfile,
  level: number,
  variant: 'primary' | 'cousin'
) {
  const { capeDark, capeMid, capeTrim, armorDark, armorMid, armorBright, glowCore, glowEdge } = profile;
  const gemRed = variant === 'cousin' ? '#38BDF8' : '#EF4444';
  const gemCyan = variant === 'cousin' ? '#FACC15' : '#22D3EE';
  const crownGold = '#FACC15';
  const crownBright = '#FEF08A';

  // Lv 5+: Gleaming golden helm crest jewel & brow trim
  if (level >= 5) {
    frontLayer.set(11, 1, gemCyan);
    frontLayer.set(12, 1, '#FFFFFF');
    frontLayer.set(7, 2, crownGold);
    frontLayer.set(16, 2, crownGold);
  }

  // Lv 10+: Orbiting translucent jelly bubbles floating high above flanks (never overlaps shield/sword)
  if (level >= 10) {
    frontLayer.set(2, 2, glowEdge);
    frontLayer.set(3, 2, '#FFFFFF');
    frontLayer.set(2, 3, glowCore);
    frontLayer.set(20, 2, '#FFFFFF');
    frontLayer.set(21, 2, glowEdge);
    frontLayer.set(21, 3, glowCore);
  }

  // Lv 15+: Knight's heraldic kite shield held cleanly beside left flank (cols -1..2, rows 6..10)
  if (level >= 15) {
    for (let dy = 6; dy <= 10; dy++) {
      for (let dx = -1; dx <= 2; dx++) {
        if (dy === 10 && (dx === -1 || dx === 2)) continue;
        const isRim = dx === -1 || dx === 2 || dy === 6 || dy === 10;
        frontLayer.set(dx, dy, isRim ? crownGold : capeMid);
      }
    }
    frontLayer.set(0, 8, '#FFFFFF');
    frontLayer.set(1, 8, gemCyan);
  }

  // Lv 20+: Fluttering Heroic Knight Cape neatly framing lower slime shoulders (rows 5..11)
  if (level >= 20) {
    for (let r = 5; r <= 11; r++) {
      const flare = r >= 9 ? 1 : 0;
      for (let c = 2 - flare; c <= 21 + flare; c++) {
        if (c >= 4 && c <= 19) continue;
        const isTrim = r === 11 || c === 2 - flare || c === 21 + flare;
        backLayer.set(c, r, isTrim ? (level >= 30 ? capeTrim : capeDark) : capeMid);
      }
    }
  }

  // Lv 25+: Upright Paladin Broadsword held cleanly outside right flank (col 22)
  if (level >= 25) {
    const bladeEdge = '#FFFFFF';
    const bladeMid = gemCyan;
    frontLayer.set(22, 10, crownGold); // pommel
    frontLayer.set(22, 9, '#0F172A'); // grip
    frontLayer.set(20, 8, crownGold); // crossguard
    frontLayer.set(21, 8, crownBright);
    frontLayer.set(22, 8, crownBright);
    frontLayer.set(23, 8, crownGold);
    for (let by = 7; by >= 3; by--) {
      frontLayer.set(22, by, by <= 4 ? bladeEdge : bladeMid);
      frontLayer.set(21, by, by === 3 ? bladeEdge : armorBright);
    }
    frontLayer.set(22, 2, '#FFFFFF');
  }

  // Lv 30+: Glowing faceted crystal core inside chest + frothy gel splash
  if (level >= 30) {
    frontLayer.set(11, 8, '#FFFFFF');
    frontLayer.set(12, 8, glowCore);
    frontLayer.set(11, 9, gemCyan);
    frontLayer.set(12, 9, gemCyan);
    frontLayer.set(2, 11, '#FFFFFF');
    frontLayer.set(21, 11, '#FFFFFF');
  }

  // Lv 35+: Winged silver-gold knight helm plumes framing steel helm cleanly
  if (level >= 35) {
    frontLayer.set(6, 1, armorBright);
    frontLayer.set(5, 0, '#FFFFFF');
    frontLayer.set(5, 1, glowEdge);
    frontLayer.set(4, -1, '#FFFFFF');
    frontLayer.set(17, 1, armorBright);
    frontLayer.set(18, 0, '#FFFFFF');
    frontLayer.set(18, 1, glowEdge);
    frontLayer.set(19, -1, '#FFFFFF');
  }

  // Lv 40+: Iconic Jeweled King Slime Crown mounted atop the steel helm (rows -3..-1)
  if (level >= 40) {
    for (let c = 8; c <= 15; c++) {
      frontLayer.set(c, -1, c === 11 || c === 12 ? gemRed : crownGold);
    }
    frontLayer.set(8, -2, crownBright);
    frontLayer.set(9, -2, crownGold);
    frontLayer.set(11, -2, crownBright);
    frontLayer.set(12, -2, crownBright);
    frontLayer.set(14, -2, crownGold);
    frontLayer.set(15, -2, crownBright);
    frontLayer.set(8, -3, '#FFFFFF');
    frontLayer.set(11, -3, gemCyan);
    frontLayer.set(12, -3, gemCyan);
    frontLayer.set(15, -3, '#FFFFFF');
  }

  // Lv 45+: Sweeping Cresting Tidal Wave Wings rising high above shield & sword
  if (level >= 45) {
    const waveWings: Array<[number, number, string]> = [
      [2, 4, armorDark], [1, 3, capeDark], [0, 2, capeMid], [-1, 1, glowEdge], [-2, 0, '#FFFFFF'],
      [0, 3, capeMid], [-1, 2, glowEdge], [-2, 1, '#FFFFFF'], [-3, 1, glowCore],
      [1, 4, capeMid], [0, 4, glowEdge], [-1, 3, '#FFFFFF'],
      [21, 4, armorDark], [22, 3, capeDark], [23, 2, capeMid], [24, 1, glowEdge], [25, 0, '#FFFFFF'],
      [23, 3, capeMid], [24, 2, glowEdge], [25, 1, '#FFFFFF'], [26, 1, glowCore],
      [22, 4, capeMid], [23, 4, glowEdge], [24, 3, '#FFFFFF'],
    ];
    for (const [x, y, col] of waveWings) backLayer.set(x, y, col);
  }

  // Lv 50: Grand Golden Sovereign Star Burst above King Slime Crown
  if (level >= 50) {
    paintSovereignStarBurst(frontLayer, 11, 12, -5, glowCore);
  }
}

function paintNaturalAnimalBack(
  backLayer: PixelGridLayer,
  charId: string,
  activeGrid: string[],
  profile: CharacterUpgradeProfile,
  level: number,
  headCR: number,
  shoulderColL: number,
  shoulderColR: number,
  shoulderY: number,
  isUpright: boolean
) {
  const { capeDark, capeMid, capeTrim, armorDark, armorMid, armorBright, glowCore, glowEdge } = profile;
  const isBespokeClassic = BESPOKE_CLASSIC_ANIMAL_IDS.has(charId);

  if (isUpright) {
    // Bespoke upright evolutions for Spiro Drake & Pingu Frost
    if (charId === 'char_27_emerald_dragon') {
      if (level >= 15) {
        // Bold golden armored dorsal spine spikes & flaming tail blade fin
        backLayer.set(13, 6, armorMid);
        backLayer.set(14, 7, armorBright);
        backLayer.set(15, 8, glowCore);
        backLayer.set(16, 9, armorBright);
        backLayer.set(27, 8, glowCore);
        backLayer.set(28, 8, armorBright);
        backLayer.set(29, 8, armorBright);
        backLayer.set(30, 7, '#FFFFFF');
        backLayer.set(30, 8, glowCore);
      }
      if (level >= 20) {
        // Flared emerald/gold dragon crest frills & sweeping razor tail fin
        backLayer.set(12, 2, armorBright);
        backLayer.set(13, 3, capeTrim);
        backLayer.set(14, 4, capeMid);
        backLayer.set(14, 3, glowCore);
        backLayer.set(28, 7, capeTrim);
        backLayer.set(29, 6, glowEdge);
        backLayer.set(31, 6, glowCore);
        backLayer.set(31, 7, '#FFFFFF');
      }
      if (level >= 35) {
        // Extended curved elder dragon horns rising tall from skull (rows -2..1)
        backLayer.set(6, -1, armorBright);
        backLayer.set(5, -2, '#FFFFFF');
        backLayer.set(11, -1, armorBright);
        backLayer.set(12, -2, '#FFFFFF');
      }
      if (level >= 45) {
        // Bold spread bat-membrane Dragon Wings behind Spiro Drake!
        const dWingL: Array<[number, number, string]> = [
          [7, 7, '#0F172A'], [6, 6, '#0F172A'], [5, 5, armorDark], [4, 4, armorBright], [3, 3, '#FFFFFF'],
          [2, 2, glowCore],
          [6, 7, capeMid], [5, 6, capeTrim], [4, 5, capeTrim], [3, 4, capeMid], [2, 3, armorDark],
          [5, 8, capeDark], [4, 7, capeMid], [3, 6, glowEdge], [2, 5, capeDark], [1, 4, armorDark],
          [4, 9, capeDark], [3, 8, capeMid], [2, 7, glowEdge], [1, 6, '#0F172A'],
        ];
        const dWingR: Array<[number, number, string]> = [
          [16, 7, '#0F172A'], [17, 6, '#0F172A'], [18, 5, armorDark], [19, 4, armorBright], [20, 3, '#FFFFFF'],
          [21, 2, glowCore],
          [17, 7, capeMid], [18, 6, capeTrim], [19, 5, capeTrim], [20, 4, capeMid], [21, 3, armorDark],
          [18, 8, capeDark], [19, 7, capeMid], [20, 6, glowEdge], [21, 5, capeDark], [22, 4, armorDark],
          [19, 9, capeDark], [20, 8, capeMid], [21, 7, glowEdge], [22, 6, '#0F172A'],
        ];
        for (const [x, y, col] of [...dWingL, ...dWingR]) backLayer.set(x, y, col);
      }
      return;
    }

    if (charId === 'char_28_penguin_knight') {
      if (level >= 20) {
        // Royal polar knight cape with snow-white ermine lining & gold hem
        for (let r = shoulderY; r <= shoulderY + 6; r++) {
          const out = r >= shoulderY + 3 ? 2 : 1;
          for (let c = 3 - out; c <= 17 + out; c++) {
            const isHem = r === shoulderY + 6 || c === 3 - out || c === 17 + out;
            const isErmine = (r === shoulderY + 5 || r === shoulderY + 4) && (c <= 4 || c >= 16);
            backLayer.set(c, r, isErmine ? '#FFFFFF' : isHem ? capeTrim : capeMid);
          }
        }
      }
      if (level >= 45) {
        // Sweeping Crystal-Ice Emperor Wings fanning high & wide behind Pingu Frost
        const pWingL: Array<[number, number, string]> = [
          [3, 6, '#0F172A'], [2, 5, armorDark], [1, 4, armorBright], [0, 3, '#FFFFFF'], [-1, 2, glowCore],
          [2, 6, capeMid], [1, 5, glowEdge], [0, 4, '#FFFFFF'], [-1, 3, glowEdge],
          [1, 7, capeDark], [0, 6, glowEdge], [-1, 5, '#FFFFFF'], [-2, 4, glowCore],
          [1, 8, armorDark], [0, 7, capeMid], [-1, 6, glowEdge],
        ];
        const pWingR: Array<[number, number, string]> = [
          [17, 6, '#0F172A'], [18, 5, armorDark], [19, 4, armorBright], [20, 3, '#FFFFFF'], [21, 2, glowCore],
          [18, 6, capeMid], [19, 5, glowEdge], [20, 4, '#FFFFFF'], [21, 3, glowEdge],
          [19, 7, capeDark], [20, 6, glowEdge], [21, 5, '#FFFFFF'], [22, 4, glowCore],
          [19, 8, armorDark], [20, 7, capeMid], [21, 6, glowEdge],
        ];
        for (const [x, y, col] of [...pWingL, ...pWingR]) backLayer.set(x, y, col);
      }
      return;
    }

    // Other upright animals (Owl Sage base, etc.): cloak & dorsal wings behind upper shoulders
    const spanL = Math.max(shoulderColL, headCR - 7);
    const spanR = Math.min(shoulderColR, headCR + 6);
    if (level >= 20) {
      for (let r = shoulderY; r <= shoulderY + 4; r++) {
        const out = r >= shoulderY + 2 ? 2 : 1;
        for (let c = spanL - out; c <= spanR + out; c++) {
          const isEdge = c === spanL - out || c === spanR + out || r === shoulderY + 4;
          backLayer.set(c, r, isEdge ? (level >= 30 ? capeTrim : capeDark) : capeMid);
        }
      }
    }
    if (level >= 45) {
      paintUniqueAscensionBack(
        backLayer,
        profile.ascensionStyle,
        profile,
        level,
        spanL,
        spanR,
        shoulderY
      );
    }
    return;
  }

  // Quadrupeds & sitting animals
  const spineCol = getAnimalSpineCol(activeGrid, headCR, shoulderColR, shoulderY);
  const backY = Math.max(2, shoulderY - 1);
  const isMystical = MYSTICAL_BEAST_IDS.has(charId);

  if (!isMystical && !isBespokeClassic && level >= 10) {
    // Non-mystical classic quadrupeds (Bamboo Panda, Astro Cat): trailing heraldic mantle
    const shRow = activeGrid[Math.min(activeGrid.length - 1, shoulderY)] ?? '';
    let backEdge = spineCol + 2;
    for (let c = Math.max(0, headCR); c < shRow.length; c++) {
      if (shRow[c] !== '.' && shRow[c] !== ' ') backEdge = c;
      else if (c > headCR + 3) break;
    }
    const startCol = Math.max(spineCol, backEdge - 1);
    const scarfSteps = level >= 30 ? 7 : level >= 20 ? 6 : 5;
    for (let step = 0; step < scarfSteps; step++) {
      const sc = startCol + step;
      const sr = Math.max(1, backY - 2 - Math.floor(step * 0.5));
      backLayer.set(sc, sr, step >= 3 || level >= 30 ? (level >= 40 ? '#FACC15' : capeTrim) : capeMid);
      backLayer.set(sc, sr + 1, capeDark);
    }
    if (level >= 45) {
      paintUniqueAscensionBack(
        backLayer,
        profile.ascensionStyle,
        profile,
        level,
        shoulderColL,
        shoulderColR,
        shoulderY
      );
    }
  }

  // Bespoke back evolutions for Ribbit Croak (char_30_frog_prince)
  if (charId === 'char_30_frog_prince') {
    if (level >= 15) {
      // Flowing royal velvet mantle billowing off shoulders
      for (let step = 0; step < 5; step++) {
        backLayer.set(17 + step, 6 + Math.floor(step * 0.4), step >= 3 ? capeTrim : capeMid);
        backLayer.set(17 + step, 7 + Math.floor(step * 0.4), capeDark);
      }
    }
    if (level >= 20) {
      // Blooming emerald lilypad aura beneath feet
      for (let c = 0; c <= 20; c++) {
        if (c === 10 || c === 11) continue;
        backLayer.set(c, 15, c <= 2 || c >= 18 ? glowEdge : armorDark);
      }
    }
    if (level >= 45) {
      // Luminous Dewdrop Lily-Leaf Monarch Wings fanning boldly behind Ribbit Croak
      const fWing: Array<[number, number, string]> = [
        [15, 5, '#0F172A'], [16, 4, armorDark], [17, 3, armorMid], [18, 2, glowEdge], [19, 1, '#FFFFFF'],
        [20, 1, glowCore], [21, 2, '#FFFFFF'],
        [17, 4, armorMid], [18, 3, glowEdge], [19, 2, glowCore], [20, 2, '#FFFFFF'],
        [17, 5, armorDark], [18, 4, armorMid], [19, 4, glowEdge], [20, 3, glowCore],
        [18, 5, capeTrim], [19, 5, glowEdge],
      ];
      for (const [x, y, col] of fWing) backLayer.set(x, y, col);
    }
    return;
  }

  // Bespoke multi-stage mythological back evolutions for the 7 Mystical Beasts (Lv 20–49)
  if (charId === 'char_36_celestial_wolf') {
    if (level >= 20) {
      // Flowing starlight nebula ribbon arching smoothly behind spine & tail
      for (let i = 0; i < 7; i++) {
        const rx = spineCol + 3 + i;
        const ry = Math.max(1, backY - 1 - Math.round(Math.sin(i * 0.65) * 2));
        backLayer.set(rx, ry, i % 2 === 0 ? glowCore : glowEdge);
        if (i >= 2 && i <= 5) backLayer.set(rx, ry + 1, capeMid);
      }
    }
    if (level >= 25) {
      // Curved Moonfang Crescent arc gleaming behind hindquarters
      backLayer.set(spineCol + 8, backY - 3, '#FFFFFF');
      backLayer.set(spineCol + 9, backY - 4, glowCore);
      backLayer.set(spineCol + 9, backY - 2, armorBright);
      backLayer.set(spineCol + 8, backY - 1, armorMid);
    }
    if (level >= 30) {
      // Twin astral frost-fur shoulder plumes & lunar halos
      backLayer.set(spineCol - 1, backY - 2, armorBright);
      backLayer.set(spineCol, backY - 3, glowCore);
      backLayer.set(spineCol + 4, backY - 3, glowCore);
      backLayer.set(spineCol + 5, backY - 2, armorBright);
    }
    if (level >= 40) {
      // Grand luminous Crescent Moon Halo rising cleanly behind Fenris's ears
      const mc = headCR;
      const pts: Array<[number, number, string]> = [
        [mc - 5, 2, glowEdge],
        [mc - 5, 1, armorBright],
        [mc - 4, 0, glowCore],
        [mc - 3, -1, '#FFFFFF'],
        [mc - 2, -2, '#FFFFFF'],
        [mc - 1, -2, glowCore],
        [mc + 1, -2, glowCore],
        [mc + 2, -2, '#FFFFFF'],
        [mc + 3, -1, '#FFFFFF'],
        [mc + 4, 0, glowCore],
        [mc + 5, 1, armorBright],
        [mc + 5, 2, glowEdge],
      ];
      for (const [x, y, col] of pts) backLayer.set(x, y, col);
    }
    if (level >= 45) {
      // Swept Starlight Celestial Feathered Wings with crisp silhouette & star tips
      const wingCols: Array<[number, number, string]> = [
        [spineCol - 1, backY - 1, armorDark],
        [spineCol, backY - 2, armorMid],
        [spineCol + 1, backY - 3, armorBright],
        [spineCol + 2, backY - 4, glowCore],
        [spineCol + 3, backY - 5, '#FFFFFF'],
        [spineCol + 4, backY - 5, glowCore],
        [spineCol + 1, backY - 2, glowEdge],
        [spineCol + 2, backY - 3, armorBright],
        [spineCol + 3, backY - 4, glowEdge],
        [spineCol + 5, backY - 4, '#FFFFFF'],
        [spineCol + 2, backY - 1, armorDark],
        [spineCol + 3, backY - 2, armorMid],
        [spineCol + 4, backY - 3, glowEdge],
      ];
      for (const [x, y, col] of wingCols) backLayer.set(x, y, col);
    }
  } else if (charId === 'char_37_thunder_tiger') {
    if (level >= 20) {
      // Forked lightning bolt tail flare
      backLayer.set(27, 5, glowEdge);
      backLayer.set(28, 4, glowCore);
      backLayer.set(29, 3, '#FFFFFF');
      backLayer.set(29, 5, armorBright);
    }
    if (level >= 30) {
      // Raijin thundercloud drum-ring halo arching behind spine with floating drums
      const ring: Array<[number, number, string]> = [
        [spineCol - 2, backY - 2, armorMid],
        [spineCol - 1, backY - 4, glowCore],
        [spineCol + 1, backY - 5, '#FFFFFF'],
        [spineCol + 3, backY - 5, glowCore],
        [spineCol + 5, backY - 4, armorBright],
        [spineCol + 6, backY - 2, glowEdge],
      ];
      for (const [cx, cy, col] of ring) {
        backLayer.set(cx, cy, col);
        backLayer.set(cx + 1, cy + 1, armorDark);
      }
      // Three distinct Raijin taiko orbs
      backLayer.set(spineCol - 1, backY - 5, armorBright);
      backLayer.set(spineCol + 2, backY - 6, '#FFFFFF');
      backLayer.set(spineCol + 5, backY - 5, armorBright);
    }
    if (level >= 40) {
      // Twin arcing skyward storm bolts
      backLayer.set(headCR - 4, 0, glowCore);
      backLayer.set(headCR - 5, -1, '#FFFFFF');
      backLayer.set(headCR + 5, 0, glowCore);
      backLayer.set(headCR + 6, -1, '#FFFFFF');
    }
    if (level >= 45) {
      // Jagged lightning-bolt energy wings (zig-zag silhouette, not a triangle)
      const bolts: Array<[number, number, string]> = [
        [spineCol, backY - 1, armorBright],
        [spineCol + 1, backY - 2, glowCore],
        [spineCol + 2, backY - 2, '#FFFFFF'],
        [spineCol + 2, backY - 3, glowCore],
        [spineCol + 3, backY - 4, '#FFFFFF'],
        [spineCol + 4, backY - 4, glowEdge],
        [spineCol + 4, backY - 5, '#FFFFFF'],
        [spineCol + 5, backY - 6, glowCore],
        [spineCol + 3, backY - 1, armorMid],
        [spineCol + 4, backY - 2, glowCore],
        [spineCol + 5, backY - 2, '#FFFFFF'],
        [spineCol + 6, backY - 3, glowEdge],
      ];
      for (const [x, y, col] of bolts) backLayer.set(x, y, col);
    }
  } else if (charId === 'char_38_jade_kirin') {
    if (level >= 20) {
      // Branching tall golden antlers rising from brow
      backLayer.set(5, -1, armorMid);
      backLayer.set(4, -2, armorBright);
      backLayer.set(11, -1, armorMid);
      backLayer.set(12, -2, armorBright);
    }
    if (level >= 30) {
      // Swirling auspicious jade cloud-scroll aura behind spine
      const clouds: Array<[number, number, string]> = [
        [spineCol, backY - 2, capeTrim],
        [spineCol + 1, backY - 3, '#FFFFFF'],
        [spineCol + 2, backY - 3, glowCore],
        [spineCol + 3, backY - 2, armorBright],
        [spineCol + 4, backY - 3, '#FFFFFF'],
        [spineCol + 5, backY - 2, capeTrim],
        [spineCol + 6, backY - 1, armorMid],
      ];
      for (const [x, y, col] of clouds) backLayer.set(x, y, col);
    }
    if (level >= 40) {
      // Imperial second-tier radiant antler branches + floating Jade Dragon Pearl between antlers
      backLayer.set(4, -3, '#FFFFFF');
      backLayer.set(6, -2, glowCore);
      backLayer.set(12, -3, '#FFFFFF');
      backLayer.set(10, -2, glowCore);
      // Floating glowing pearl centered cleanly between antlers (cols 8, row -2)
      backLayer.set(8, -2, '#FFFFFF');
      backLayer.set(8, -1, glowCore);
    }
    if (level >= 45) {
      // Sweeping Emerald & Gold Leaf-Plume Spirit Wings
      const leafWing: Array<[number, number, string]> = [
        [spineCol, backY - 1, armorDark],
        [spineCol + 1, backY - 2, capeTrim],
        [spineCol + 2, backY - 3, armorBright],
        [spineCol + 3, backY - 4, glowCore],
        [spineCol + 4, backY - 5, '#FFFFFF'],
        [spineCol + 2, backY - 1, capeMid],
        [spineCol + 3, backY - 2, capeTrim],
        [spineCol + 4, backY - 3, glowCore],
        [spineCol + 5, backY - 3, armorBright],
        [spineCol + 6, backY - 4, '#FFFFFF'],
      ];
      for (const [x, y, col] of leafWing) backLayer.set(x, y, col);
    }
  } else if (charId === 'char_39_eclipse_panther') {
    if (level >= 20) {
      // Forked twin shadow-flame tail
      backLayer.set(27, 4, glowEdge);
      backLayer.set(28, 3, glowCore);
      backLayer.set(29, 2, '#FFFFFF');
      backLayer.set(28, 5, capeMid);
      backLayer.set(29, 6, glowEdge);
    }
    if (level >= 30) {
      // Orbiting dark eclipse moon with bright corona behind shoulders
      const ex = spineCol + 3;
      const ey = Math.max(1, backY - 3);
      backLayer.set(ex, ey, '#09090B');
      backLayer.set(ex - 1, ey, glowCore);
      backLayer.set(ex + 1, ey, glowCore);
      backLayer.set(ex, ey - 1, '#FFFFFF');
      backLayer.set(ex, ey + 1, glowEdge);
    }
    if (level >= 40) {
      // Grand Solar-Eclipse Crown Halo behind panther's brow
      const mc = headCR;
      backLayer.set(mc, -1, '#09090B');
      backLayer.set(mc - 1, -1, '#09090B');
      backLayer.set(mc - 2, -1, glowCore);
      backLayer.set(mc + 1, -1, glowCore);
      backLayer.set(mc, -2, '#FFFFFF');
      backLayer.set(mc - 1, -2, glowCore);
      backLayer.set(mc - 3, -2, glowEdge);
      backLayer.set(mc + 2, -2, glowEdge);
    }
    if (level >= 45) {
      // Sleek razor Void-Crescent shadow wings edged in glowing neon
      const batWing: Array<[number, number, string]> = [
        [spineCol - 1, backY - 1, '#09090B'],
        [spineCol, backY - 2, capeDark],
        [spineCol + 1, backY - 3, capeMid],
        [spineCol + 2, backY - 4, glowEdge],
        [spineCol + 3, backY - 5, '#FFFFFF'],
        [spineCol + 4, backY - 4, glowCore],
        [spineCol + 5, backY - 3, glowEdge],
        [spineCol + 2, backY - 2, '#09090B'],
        [spineCol + 3, backY - 3, capeMid],
        [spineCol + 4, backY - 2, glowCore],
        [spineCol + 6, backY - 2, '#FFFFFF'],
      ];
      for (const [x, y, col] of batWing) backLayer.set(x, y, col);
    }
  } else if (charId === 'char_40_sunfire_griffin') {
    if (level >= 20) {
      // Flaring golden wing-plumes rising behind shoulders
      for (let s = 0; s < 5; s++) {
        backLayer.set(spineCol + s, backY - 1 - Math.floor(s * 0.7), s >= 3 ? glowCore : armorBright);
        backLayer.set(spineCol + s + 1, backY - Math.floor(s * 0.5), capeMid);
      }
    }
    if (level >= 30) {
      // Flame crest + ember trail behind head
      backLayer.set(headCR + 1, 0, glowEdge);
      backLayer.set(headCR + 3, -1, glowCore);
      backLayer.set(headCR + 5, 0, glowEdge);
    }
    if (level >= 40) {
      // Radiant Sun-Disc Mandala Halo rays behind Sol Chick's head
      const mc = headCR;
      const sunRays: Array<[number, number, string]> = [
        [mc - 4, 0, glowEdge],
        [mc - 3, -1, glowCore],
        [mc - 1, -2, '#FFFFFF'],
        [mc + 1, -2, '#FFFFFF'],
        [mc + 3, -1, glowCore],
        [mc + 4, 0, glowEdge],
        [mc, -3, glowCore],
      ];
      for (const [x, y, col] of sunRays) backLayer.set(x, y, col);
    }
    if (level >= 45) {
      // Blazing multi-tiered Phoenix Sunfire Wings
      const sunWing: Array<[number, number, string]> = [
        [spineCol - 1, backY - 1, capeDark],
        [spineCol, backY - 2, capeMid],
        [spineCol + 1, backY - 3, armorMid],
        [spineCol + 2, backY - 4, glowCore],
        [spineCol + 3, backY - 5, '#FFFFFF'],
        [spineCol + 4, backY - 5, glowCore],
        [spineCol + 1, backY - 1, capeMid],
        [spineCol + 2, backY - 2, armorBright],
        [spineCol + 3, backY - 3, glowCore],
        [spineCol + 4, backY - 4, '#FFFFFF'],
        [spineCol + 5, backY - 3, glowCore],
        [spineCol + 6, backY - 2, armorBright],
      ];
      for (const [x, y, col] of sunWing) backLayer.set(x, y, col);
    }
  } else if (charId === 'char_41_abyssal_leviathan') {
    if (level >= 20) {
      // Sweeping abyssal coral crest & dorsal sea-frills
      for (let s = 0; s < 5; s++) {
        backLayer.set(headCR + 2 + s, Math.max(0, 2 + Math.floor(s * 0.6)), s % 2 === 0 ? glowEdge : glowCore);
      }
    }
    if (level >= 30) {
      // Floating hydro-vortex water pearls orbiting coils
      backLayer.set(spineCol - 1, backY - 3, '#ECFEFF');
      backLayer.set(spineCol + 4, backY - 4, glowEdge);
      backLayer.set(spineCol + 8, backY - 2, '#ECFEFF');
    }
    if (level >= 40) {
      // Orichalcum Sea-King Trident Crest Halo rising behind Leviathan's head
      const mc = headCR;
      backLayer.set(mc - 3, -1, glowEdge);
      backLayer.set(mc - 3, 0, armorBright);
      backLayer.set(mc, -2, '#FFFFFF');
      backLayer.set(mc, -1, glowCore);
      backLayer.set(mc + 3, -1, glowEdge);
      backLayer.set(mc + 3, 0, armorBright);
    }
    if (level >= 45) {
      // Spiky-rayed Abyssal Sea-Dragon Fin-Wings (translucent cyan spines + deep sapphire webbing)
      const fins: Array<[number, number, string]> = [
        [spineCol, backY - 1, armorDark],
        [spineCol + 1, backY - 2, armorMid],
        [spineCol + 2, backY - 3, glowEdge],
        [spineCol + 3, backY - 5, '#ECFEFF'],
        [spineCol + 2, backY - 1, armorDark],
        [spineCol + 4, backY - 3, glowEdge],
        [spineCol + 5, backY - 4, '#ECFEFF'],
        [spineCol + 3, backY - 1, capeMid],
        [spineCol + 5, backY - 2, glowEdge],
        [spineCol + 7, backY - 3, '#ECFEFF'],
      ];
      for (const [x, y, col] of fins) backLayer.set(x, y, col);
    }
  } else if (charId === 'char_42_aurora_stag') {
    if (level >= 20) {
      // Branching crystalline prism antlers
      backLayer.set(5, -1, '#F472B6');
      backLayer.set(4, -2, '#A5F3FC');
      backLayer.set(11, -1, '#F472B6');
      backLayer.set(12, -2, '#A5F3FC');
    }
    if (level >= 30) {
      // Flowing northern-lights aurora ribbon arcing across sky
      const cols = ['#22D3EE', '#818CF8', '#C084FC', '#F472B6', '#A5F3FC', '#FFFFFF'];
      for (let i = 0; i < cols.length; i++) {
        const ax = spineCol - 1 + i;
        const ay = Math.max(0, backY - 3 - Math.round(Math.sin(i * 0.8) * 1.5));
        backLayer.set(ax, ay, cols[i]);
        backLayer.set(ax, ay + 1, cols[(i + 2) % cols.length]);
      }
    }
    if (level >= 40) {
      // Grand Prism Crown Antler Spire + Hovering Aurora Star centered between antlers (no collision!)
      backLayer.set(4, -3, '#FFFFFF');
      backLayer.set(6, -2, '#22D3EE');
      backLayer.set(12, -3, '#FFFFFF');
      backLayer.set(10, -2, '#22D3EE');
      backLayer.set(8, -2, '#FFFFFF');
      backLayer.set(8, -1, '#F472B6');
    }
    if (level >= 45) {
      // Iridescent Crystal-Faceted Aurora Fairy-Stag Wings
      const auroraWing: Array<[number, number, string]> = [
        [spineCol, backY - 1, '#818CF8'],
        [spineCol + 1, backY - 2, '#C084FC'],
        [spineCol + 2, backY - 3, '#F472B6'],
        [spineCol + 3, backY - 4, '#A5F3FC'],
        [spineCol + 4, backY - 5, '#FFFFFF'],
        [spineCol + 2, backY - 1, '#22D3EE'],
        [spineCol + 4, backY - 2, '#C084FC'],
        [spineCol + 5, backY - 3, '#F472B6'],
        [spineCol + 6, backY - 3, '#FFFFFF'],
      ];
      for (const [x, y, col] of auroraWing) backLayer.set(x, y, col);
    }
  }

  if (!isMystical && !isBespokeClassic && level >= 45) {
    // Classic non-mystical quadruped ascension wing
    const wingSpan = level >= 50 ? 8 : 7;
    for (let step = 0; step < wingSpan; step++) {
      const wc = spineCol - 2 + step;
      const topDy = -2 - Math.floor(step * 0.75);
      const botDy = 1 - Math.floor(step * 0.25);
      for (let dy = topDy; dy <= botDy; dy++) {
        const isEdge = dy === topDy || step === wingSpan - 1;
        const col = isEdge ? glowCore : dy === botDy ? armorDark : armorBright;
        backLayer.set(wc, backY + dy, col);
      }
    }
  }
}

function paintNaturalAnimalFront(
  frontLayer: PixelGridLayer,
  charId: string,
  activeGrid: string[],
  anatomy: CharacterAnatomy,
  profile: CharacterUpgradeProfile,
  level: number,
  headColL: number,
  headColR: number,
  headCL: number,
  headCR: number,
  headTopY: number,
  shoulderColL: number,
  shoulderColR: number,
  shoulderY: number,
  feetY: number,
  isUpright: boolean
) {
  const { armorDark, armorMid, armorBright, glowCore, glowEdge, capeTrim } = profile;
  const isMystical = MYSTICAL_BEAST_IDS.has(charId);
  const isBespokeClassic = BESPOKE_CLASSIC_ANIMAL_IDS.has(charId);

  // Lv 5+: High-contrast armored collar / chest sash & pendant gem
  if (level >= 5) {
    const neckRow =
      charId === 'char_09_bamboo_panda'
        ? 7
        : Math.min(activeGrid.length - 2, Math.round(anatomy.eyeRow) + 2);
    const nRowStr = activeGrid[neckRow] ?? '';
    const solidCols: number[] = [];
    const scanL = Math.max(0, headColL);
    const scanR = Math.min(nRowStr.length - 1, headColR + 1);
    for (let c = scanL; c <= scanR; c++) {
      if (nRowStr[c] !== '.' && nRowStr[c] !== ' ') solidCols.push(c);
    }
    if (solidCols.length >= 2) {
      const cStart = solidCols[Math.min(1, solidCols.length - 1)];
      const cEnd = solidCols[Math.max(0, solidCols.length - 2)];
      for (let c = cStart; c <= cEnd; c++) {
        frontLayer.set(c, neckRow, c === cStart || c === cEnd ? armorDark : armorBright);
      }
      const pCol = Math.round((cStart + cEnd) / 2);
      frontLayer.set(pCol, neckRow, glowCore);
      const belowRow = activeGrid[neckRow + 1] ?? '';
      if (belowRow[pCol] && belowRow[pCol] !== '.') {
        frontLayer.set(pCol, neckRow + 1, level >= 30 ? '#FFFFFF' : glowEdge);
        if (belowRow[pCol - 1] && belowRow[pCol - 1] !== '.') {
          frontLayer.set(pCol - 1, neckRow + 1, armorDark);
        }
        if (belowRow[pCol + 1] && belowRow[pCol + 1] !== '.') {
          frontLayer.set(pCol + 1, neckRow + 1, armorDark);
        }
      }
    }
  }

  // Lv 10+: High-contrast armored paw / ankle bracers on every leg segment
  if (level >= 10) {
    const legRow = Math.max(shoulderY + 2, feetY - 1);
    const rStr = activeGrid[legRow] ?? '';
    let segStart = -1;
    for (let c = 0; c <= rStr.length; c++) {
      const solid = c < rStr.length && rStr[c] !== '.' && rStr[c] !== ' ';
      if (solid && segStart === -1) segStart = c;
      if (!solid && segStart !== -1) {
        const segLen = c - segStart;
        if (segLen >= 2) {
          for (let x = segStart; x < c; x++) {
            frontLayer.set(x, legRow, x === segStart ? armorBright : x === c - 1 ? armorDark : armorMid);
          }
        }
        segStart = -1;
      }
    }
  }

  // Lv 15+: Prominent shoulder/saddle armor plate with dark rim & bright gem
  if (level >= 15) {
    const padRow = Math.max(2, shoulderY);
    const rStr = activeGrid[padRow] ?? '';
    if (isUpright) {
      let sL = rStr.length;
      let sR = -1;
      for (let c = 0; c < rStr.length; c++) {
        if (rStr[c] !== '.' && rStr[c] !== ' ') {
          if (c < sL) sL = c;
          if (c > sR) sR = c;
        }
      }
      if (sL + 3 <= sR) {
        frontLayer.set(sL, padRow, armorBright);
        frontLayer.set(sL + 1, padRow, armorDark);
        frontLayer.set(sL, padRow - 1, armorMid);
        frontLayer.set(sR, padRow, armorBright);
        frontLayer.set(sR - 1, padRow, armorDark);
        frontLayer.set(sR, padRow - 1, armorMid);
      }
    } else {
      const spineCol = getAnimalSpineCol(activeGrid, headCR, shoulderColR, shoulderY);
      for (let dc = -3; dc <= 2; dc++) {
        const cc = spineCol + dc;
        if (rStr[cc] && rStr[cc] !== '.') {
          frontLayer.set(cc, padRow, dc === -3 || dc === 2 ? armorDark : armorBright);
        }
        const above = activeGrid[Math.max(0, padRow - 1)] ?? '';
        if (dc >= -2 && dc <= 1 && above[cc] && above[cc] !== '.') {
          frontLayer.set(cc, padRow - 1, dc === 0 ? glowCore : armorMid);
        }
        const below = activeGrid[padRow + 1] ?? '';
        if (below[cc] && below[cc] !== '.') {
          frontLayer.set(cc, padRow + 1, dc === 0 || dc === -1 ? glowEdge : armorDark);
        }
      }
    }
  }

  // Lv 20+: Classic non-mystical/non-bespoke animals carry their relic; Bespoke animals below!
  if (!isMystical && !isBespokeClassic && level >= 20) {
    const anchorCol = isUpright ? Math.min(activeGrid[0].length - 2, headCR + 5) : Math.min(activeGrid[0].length - 1, shoulderColR);
    const anchorRow = Math.max(5, shoulderY + 1);
    paintUniqueWeapon(
      frontLayer,
      profile.weaponStyle,
      profile,
      anchorCol,
      anchorRow,
      1,
      level
    );
  }

  // Lv 30+: Upper leg greaves + saddle/tail bright armor bands
  if (level >= 30) {
    const greaveRow = Math.max(shoulderY + 1, feetY - 2);
    const rStr = activeGrid[greaveRow] ?? '';
    let segStart = -1;
    for (let c = 0; c <= rStr.length; c++) {
      const solid = c < rStr.length && rStr[c] !== '.' && rStr[c] !== ' ';
      if (solid && segStart === -1) segStart = c;
      if (!solid && segStart !== -1) {
        const segLen = c - segStart;
        if (segLen >= 2 && segLen <= 6) {
          for (let x = segStart; x < c; x++) {
            frontLayer.set(x, greaveRow, x === segStart ? (level >= 40 ? '#FACC15' : capeTrim) : armorDark);
          }
        }
        segStart = -1;
      }
    }
    if (!isUpright) {
      const spineCol = getAnimalSpineCol(activeGrid, headCR, shoulderColR, shoulderY);
      const sRow = activeGrid[shoulderY] ?? '';
      if (sRow[spineCol] && sRow[spineCol] !== '.') {
        frontLayer.set(spineCol, shoulderY, level >= 40 ? '#FFFFFF' : glowCore);
        frontLayer.set(spineCol - 1, shoulderY, level >= 40 ? '#FEF08A' : glowCore);
      }
    }
  }

  // Lv 10+ / 25+ / 35+ / 40+: Classic animals get progressive head armor & crowns
  if (!isMystical && !isBespokeClassic && level >= 10) {
    paintUniqueHeadUpgrade(
      frontLayer,
      level >= 40 ? 'imperial_crown' : level >= 35 ? 'circlet' : 'champ_band',
      profile,
      level,
      headCL,
      headCR,
      headTopY,
      headTopY,
      headColL,
      headColR
    );
  }

  // Lv 35+: Titan Gilded Scale Cuirass & Power Conduits on Animals
  if (level >= 35 && !isUpright) {
    const spineCol = getAnimalSpineCol(activeGrid, headCR, shoulderColR, shoulderY);
    for (let dc = -4; dc <= 3; dc++) {
      const cc = spineCol + dc;
      frontLayer.set(cc, shoulderY - 1, dc === 0 ? '#FFFFFF' : '#FACC15');
      frontLayer.set(cc, shoulderY + 1, level >= 40 ? '#FEF08A' : profile.glowEdge);
    }
  }

  // Lv 40+: Roaring Elemental Breath Plume on Classic Animals
  if (level >= 40) {
    const snoutX = isUpright ? headCL - 3 : headColL - 2;
    const snoutY = Math.min(activeGrid.length - 2, Math.round(anatomy.eyeRow) + 1);
    frontLayer.set(snoutX, snoutY, '#FFFFFF');
    frontLayer.set(snoutX - 1, snoutY, '#FEF08A');
    frontLayer.set(snoutX - 2, snoutY, profile.glowCore);
    frontLayer.set(snoutX - 1, snoutY - 1, profile.glowEdge);
    frontLayer.set(snoutX - 1, snoutY + 1, profile.glowEdge);
  }

  if (!isMystical && !isBespokeClassic && level >= 50) {
    paintSovereignStarBurst(frontLayer, headCL, headCR, headTopY - 4, glowCore);
  }

  // Bespoke front evolutions for Spiro Drake, Pingu Frost & Ribbit Croak
  if (charId === 'char_27_emerald_dragon') {
    if (level >= 5) {
      // Gold armored belly breastplate & glowing ruby chest crest
      frontLayer.set(5, 8, armorDark);
      frontLayer.set(6, 8, armorBright);
      frontLayer.set(7, 8, armorMid);
      frontLayer.set(5, 9, armorBright);
      frontLayer.set(6, 9, '#EF4444');
      frontLayer.set(7, 9, armorBright);
      frontLayer.set(5, 10, armorBright);
      frontLayer.set(6, 10, glowCore);
      frontLayer.set(7, 10, armorMid);
      frontLayer.set(6, 11, armorMid);
      frontLayer.set(7, 11, armorDark);
      frontLayer.set(6, 12, armorBright);
    }
    if (level >= 10) {
      // Blazing dual claw & tail embers + gleaming horn tips
      paintCrossSpark(frontLayer, 1, 10, '#FFFFFF', '#F97316');
      paintCrossSpark(frontLayer, 29, 7, '#FFFFFF', glowCore);
      frontLayer.set(5, 1, '#FEF08A');
      frontLayer.set(6, 0, '#FFFFFF');
      frontLayer.set(12, 1, '#FEF08A');
      frontLayer.set(11, 0, '#FFFFFF');
    }
    if (level >= 20) {
      // Armored emerald-gold shin greaves & flared cheek plates
      frontLayer.set(9, 17, armorBright);
      frontLayer.set(10, 17, armorDark);
      frontLayer.set(15, 19, armorBright);
      frontLayer.set(16, 19, glowCore);
      frontLayer.set(19, 19, armorBright);
    }
    if (level >= 25) {
      // Blazing Dragonfire Orb cradled right in front of claws (connected cleanly to foreclaw)
      frontLayer.set(2, 11, '#EA580C');
      frontLayer.set(1, 10, '#F97316');
      frontLayer.set(2, 10, '#FACC15');
      frontLayer.set(1, 11, '#FFFFFF');
      frontLayer.set(0, 11, '#F97316');
      frontLayer.set(1, 12, '#DC2626');
    }
    if (level >= 30) {
      // Roaring ember plume beside snout + armored gold shoulder pauldrons + orbiting flame orb
      frontLayer.set(0, 4, '#F97316');
      frontLayer.set(-1, 4, '#FEF08A');
      frontLayer.set(1, 4, '#EA580C');
      frontLayer.set(11, 9, armorBright);
      frontLayer.set(12, 9, glowCore);
      paintOrbitOrb(frontLayer, 20, 4, '#FEF08A', '#F97316', '#9A3412');
    }
    if (level >= 40) {
      // 3-Point Elder Dragon Crown nested between curved horns
      frontLayer.set(7, -1, '#FACC15');
      frontLayer.set(8, -1, '#FEF08A');
      frontLayer.set(9, -1, '#FEF08A');
      frontLayer.set(10, -1, '#FACC15');
      frontLayer.set(8, -2, '#FFFFFF');
      frontLayer.set(9, -2, '#FFFFFF');
    }
    if (level >= 50) {
      paintSovereignStarBurst(frontLayer, 8, 9, -4, glowCore);
    }
    return;
  }

  if (charId === 'char_28_penguin_knight') {
    if (level >= 5) {
      // Glacier gold chest medallion on white plumage
      frontLayer.set(10, 7, armorBright);
      frontLayer.set(10, 8, glowCore);
      frontLayer.set(9, 8, armorMid);
      frontLayer.set(11, 8, armorMid);
    }
    if (level >= 15) {
      // Armored frost-plated flipper guards
      frontLayer.set(3, 10, armorBright);
      frontLayer.set(4, 10, glowEdge);
      frontLayer.set(17, 10, armorBright);
      frontLayer.set(16, 10, glowEdge);
    }
    if (level >= 25) {
      // Frosted Kite Shield (left flipper) & Bold Glacier Ice Halberd (right flipper)
      paintUniqueWeapon(frontLayer, 'frost_shield', profile, 2, 10, -1, level);
      paintUniqueWeapon(frontLayer, 'ice_spear', profile, 18, 10, 1, level);
      // Sharpened halberd frost axe crescent blade
      frontLayer.set(20, 4, '#FFFFFF');
      frontLayer.set(20, 5, '#38BDF8');
      frontLayer.set(21, 4, '#E0F2FE');
      frontLayer.set(21, 5, '#0EA5E9');
      frontLayer.set(21, 6, '#38BDF8');
    }
    if (level >= 30) {
      // Swirling pixel snowflakes around Pingu
      frontLayer.set(0, 2, '#FFFFFF');
      frontLayer.set(1, 14, glowCore);
      frontLayer.set(21, 2, '#FFFFFF');
      frontLayer.set(22, 13, glowEdge);
    }
    if (level >= 35) {
      // Sleek 3-pointed Emperor Frost Crown resting cleanly atop brow (rows -2..0)
      for (let c = 7; c <= 14; c++) {
        frontLayer.set(c, 0, c === 10 || c === 11 ? '#38BDF8' : '#FACC15');
      }
      if (level >= 40) {
        frontLayer.set(7, -1, '#FEF08A');
        frontLayer.set(10, -1, '#FFFFFF');
        frontLayer.set(11, -1, '#FFFFFF');
        frontLayer.set(14, -1, '#FEF08A');
        frontLayer.set(10, -2, '#38BDF8');
        frontLayer.set(11, -2, '#38BDF8');
      }
    }
    if (level >= 50) {
      paintSovereignStarBurst(frontLayer, 10, 11, -4, glowCore);
    }
    return;
  }

  if (charId === 'char_30_frog_prince') {
    if (level >= 5) {
      // Royal gold sash & ruby chest clasp
      frontLayer.set(4, 7, '#FACC15');
      frontLayer.set(5, 7, '#EF4444');
      frontLayer.set(6, 7, '#FACC15');
      frontLayer.set(5, 8, '#FEF08A');
    }
    if (level >= 10) {
      // Floating dewdrop water sparks beside Ribbit
      paintCrossSpark(frontLayer, 1, 3, '#FFFFFF', '#38BDF8');
      paintCrossSpark(frontLayer, 20, 3, '#FFFFFF', '#38BDF8');
    }
    if (level >= 25) {
      // Royal Lotus Scepter (right) & Notched Lilypad Shield (left)
      paintUniqueWeapon(frontLayer, 'royal_scepter', profile, 18, 9, 1, level);
      frontLayer.set(-1, 9, armorDark);
      frontLayer.set(0, 9, armorBright);
      frontLayer.set(1, 9, armorBright);
      frontLayer.set(-1, 10, armorMid);
      frontLayer.set(0, 10, '#F472B6');
      frontLayer.set(1, 10, armorMid);
      frontLayer.set(0, 11, armorDark);
      frontLayer.set(1, 11, armorDark);
    }
    if (level >= 30) {
      // Glowing pink/sky lotus buds blooming beside Ribbit
      frontLayer.set(0, 13, '#F472B6');
      frontLayer.set(1, 14, '#A3E635');
      frontLayer.set(21, 13, '#F472B6');
      frontLayer.set(20, 14, '#A3E635');
      paintOrbitOrb(frontLayer, -1, 5, '#FEF08A', '#F472B6', '#9D174D');
    }
    if (level >= 35) {
      // Tall Jeweled Frog-King Crown studded with gems perched cleanly on brow (rows -2..0)
      frontLayer.set(6, -1, '#FACC15');
      frontLayer.set(7, -1, '#FEF08A');
      frontLayer.set(8, -1, '#A855F7');
      frontLayer.set(9, -1, '#FEF08A');
      frontLayer.set(10, -1, '#A855F7');
      frontLayer.set(11, -1, '#FEF08A');
      frontLayer.set(12, -1, '#FACC15');
      if (level >= 40) {
        frontLayer.set(6, -2, '#FFFFFF');
        frontLayer.set(9, -2, '#22D3EE');
        frontLayer.set(12, -2, '#FFFFFF');
      }
    }
    if (level >= 50) {
      paintSovereignStarBurst(frontLayer, 9, 10, -4, glowCore);
    }
    return;
  }

  // Bespoke front mythological evolutions for the 7 Mystical Beasts (Lv 10–49)
  if (charId === 'char_36_celestial_wolf') {
    if (level >= 10) {
      paintCrossSpark(frontLayer, 0, 5, '#FFFFFF', glowCore);
      paintCrossSpark(frontLayer, 27, 6, '#FFFFFF', glowEdge);
    }
    if (level >= 25) {
      // Frosted astral paw sparks & chest starlight gem
      frontLayer.set(3, feetY, glowCore);
      frontLayer.set(17, feetY, glowEdge);
    }
    if (level >= 35) {
      // Silver-blue lunar star crest centered cleanly on brow
      frontLayer.set(headCR - 1, headTopY + 1, glowEdge);
      frontLayer.set(headCR, headTopY, glowCore);
      frontLayer.set(headCR, headTopY + 1, '#FFFFFF');
    }
  } else if (charId === 'char_37_thunder_tiger') {
    if (level >= 10) {
      paintCrossSpark(frontLayer, 0, 5, '#FFFFFF', glowCore);
      paintCrossSpark(frontLayer, 28, 6, '#FFFFFF', glowEdge);
    }
    if (level >= 25) {
      frontLayer.set(3, feetY, glowCore);
      frontLayer.set(17, feetY, '#FFFFFF');
    }
    if (level >= 35) {
      // Twin lightning Oni horns + glowing brow mark
      frontLayer.set(headCR - 2, headTopY, glowCore);
      frontLayer.set(headCR - 2, headTopY - 1, '#FFFFFF');
      frontLayer.set(headCR + 2, headTopY, glowCore);
      frontLayer.set(headCR + 2, headTopY - 1, '#FFFFFF');
      frontLayer.set(headCR, headTopY + 2, glowEdge);
    }
    if (level >= 40) {
      frontLayer.set(17, 7, '#FFFFFF');
      frontLayer.set(19, 8, glowEdge);
    }
  } else if (charId === 'char_38_jade_kirin') {
    if (level >= 10) {
      frontLayer.set(2, feetY, glowCore);
      frontLayer.set(10, feetY, glowEdge);
    }
    if (level >= 25) {
      // Floating lotus blossom petals near hooves
      frontLayer.set(1, feetY - 2, '#F9A8D4');
      frontLayer.set(22, 11, glowCore);
      frontLayer.set(23, 10, '#F9A8D4');
    }
    if (level >= 35) {
      // Golden Kirin cheek whiskers & jade forehead star
      frontLayer.set(3, 5, armorBright);
      frontLayer.set(2, 6, glowCore);
      frontLayer.set(8, 3, glowCore);
    }
  } else if (charId === 'char_39_eclipse_panther') {
    if (level >= 10) {
      frontLayer.set(2, 4, glowCore);
      frontLayer.set(13, 3, glowEdge);
    }
    if (level >= 25) {
      // Razor void-claw trails on forelegs
      frontLayer.set(2, feetY, '#FFFFFF');
      frontLayer.set(3, feetY - 1, glowCore);
      frontLayer.set(10, feetY, glowEdge);
    }
    if (level >= 35) {
      // Glowing third-eye star & violet lynx ear tufts
      frontLayer.set(6, 0, glowCore);
      frontLayer.set(11, 0, glowCore);
      frontLayer.set(headCR - 1, 2, '#FFFFFF');
    }
  } else if (charId === 'char_40_sunfire_griffin') {
    if (level >= 10) {
      frontLayer.set(1, feetY, glowCore);
      frontLayer.set(19, 5, glowEdge);
    }
    if (level >= 25) {
      // Ember talon glow & fiery chest crest
      frontLayer.set(2, feetY - 1, glowCore);
      frontLayer.set(8, feetY - 1, '#FFFFFF');
      frontLayer.set(23, 4, '#FFFFFF');
    }
    if (level >= 35) {
      // Swept-back golden temple ear-wings
      frontLayer.set(headCR - 2, 1, '#FFFFFF');
      frontLayer.set(headCR + 3, 1, glowCore);
      frontLayer.set(headCR + 4, 0, '#FFFFFF');
    }
  } else if (charId === 'char_41_abyssal_leviathan') {
    if (level >= 10) {
      frontLayer.set(9, 10, glowCore);
      frontLayer.set(12, 11, '#FFFFFF');
      frontLayer.set(15, 10, glowEdge);
    }
    if (level >= 25) {
      // Cresting seafoam water droplets & pearls around coils
      frontLayer.set(2, 14, '#ECFEFF');
      frontLayer.set(20, 12, glowCore);
      frontLayer.set(24, 9, '#ECFEFF');
    }
    if (level >= 35) {
      // Orichalcum & coral brow horns curving smoothly upward
      frontLayer.set(headCR - 2, headTopY, armorBright);
      frontLayer.set(headCR - 3, headTopY - 1, '#ECFEFF');
      frontLayer.set(headCR + 2, headTopY, armorBright);
      frontLayer.set(headCR + 3, headTopY - 1, '#ECFEFF');
    }
  } else if (charId === 'char_42_aurora_stag') {
    if (level >= 10) {
      frontLayer.set(2, feetY, glowCore);
      frontLayer.set(10, feetY, glowEdge);
    }
    if (level >= 25) {
      // Shimmering aurora frost crystals by hooves & tail
      frontLayer.set(1, feetY - 1, '#F472B6');
      frontLayer.set(11, feetY - 1, '#22D3EE');
      frontLayer.set(27, 7, '#FFFFFF');
    }
    if (level >= 35) {
      // Brow prism jewel & frost-crystal mane sheen
      frontLayer.set(8, 3, '#F472B6');
      frontLayer.set(7, 3, '#FFFFFF');
    }
  }
}


export function renderCharacterComposite(
  canvas: HTMLCanvasElement,
  character: CharacterAvatarSpec,
  xp: number,
  equippedCosmetics: CosmeticItem[],
  showCosmetics: boolean,
  sheetCanvases: HTMLCanvasElement[],
  dpr = 1,
  variant: 'primary' | 'cousin' = 'primary'
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width / dpr;
  const H = canvas.height / dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;

  const { level } = getCharacterLevelProgress(xp);
  const baseAnatomy = getCharacterAnatomy(character.id);
  const profile =
    CHARACTER_UPGRADE_PROFILES[character.id] ?? CHARACTER_UPGRADE_PROFILES.char_35_vitachow_champion;

  const isNaturalAnimal = NATURAL_ANIMAL_IDS.has(character.id);
  const isAdultLv50 = level >= 50 && Boolean(character.lv50PixelGrid?.length);
  const isTransformedLv40 = !isAdultLv50 && level >= 40 && Boolean(character.lv40PixelGrid?.length);
  const isTransformedForm = isAdultLv50 || isTransformedLv40;

  const anatomy: CharacterAnatomy = isTransformedLv40
    ? character.id === 'char_32_owl_sage'
      ? {
          ...baseAnatomy,
          totalRows: 22,
          headRow: 1,
          eyeRow: 5,
          shoulderRow: 9,
          chestRow: 11,
          waistRow: 15,
          feetRow: 21,
          torsoHalfW: 7,
          headHalfW: 6,
          hatTipRow: 0,
        }
      : character.id === 'char_17_alpine_yeti'
        ? {
            ...baseAnatomy,
            totalRows: 22,
            headRow: 1,
            eyeRow: 4,
            shoulderRow: 8,
            chestRow: 11,
            waistRow: 14,
            feetRow: 21,
            torsoHalfW: 11,
            headHalfW: 7,
            hatTipRow: 0,
          }
        : character.id === 'char_27_emerald_dragon'
          ? {
              ...baseAnatomy,
              totalRows: 22,
              headRow: 2,
              eyeRow: 3,
              shoulderRow: 10,
              chestRow: 12,
              waistRow: 15,
              feetRow: 21,
              torsoHalfW: 8,
              headHalfW: 7,
              hatTipRow: 0,
            }
          : baseAnatomy
    : baseAnatomy;

  let sheetCanvas: HTMLCanvasElement | undefined;
  if (character.origin === 'sheet') {
    const spriteIdx = (character.sheetRow ?? 0) * 7 + (character.sheetCol ?? 0);
    sheetCanvas = sheetCanvases[spriteIdx];
  }

  const activeGrid = isAdultLv50
    ? character.lv50PixelGrid
    : isTransformedLv40
      ? character.lv40PixelGrid
      : character.origin === 'original'
        ? character.pixelGrid
        : undefined;
  const rawGridCols = activeGrid ? Math.max(20, ...activeGrid.map((r) => r.length)) : 20;
  let opaqueMinC = 0;
  let opaqueMaxC = rawGridCols - 1;
  if (activeGrid) {
    let minC = rawGridCols;
    let maxC = -1;
    for (const rowStr of activeGrid) {
      for (let c = 0; c < rowStr.length; c++) {
        if (rowStr[c] !== '.' && rowStr[c] !== ' ') {
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
        }
      }
    }
    if (minC <= maxC) {
      opaqueMinC = minC;
      opaqueMaxC = maxC;
    }
  }
  const gridCols = isAdultLv50 ? Math.min(rawGridCols, opaqueMaxC + 2) : rawGridCols;
  const gridRows = activeGrid ? activeGrid.length : anatomy.totalRows;

  // Leave generous headroom so floating crowns, Lv 50 star bursts & wide ascension wings fit crisply inside canvas
  const padCols = level >= 45 || isAdultLv50 ? 8 : 6;
  const targetU = Math.min(W / (gridCols + padCols), H / (Math.max(26, gridRows + 7)));
  const u = Math.max(1.5, Math.floor(targetU * dpr) / dpr);

  const originX = Math.round(((W - gridCols * u) / 2) * dpr) / dpr;
  const vFrameRows = Math.max(25, gridRows + 6);
  const baseStageTopY = Math.round(((H - vFrameRows * u) / 2) * dpr) / dpr;
  const originY = Math.round((baseStageTopY + (vFrameRows - gridRows - 1) * u) * dpr) / dpr;

  let spriteW = 0;
  let spriteH = 0;
  if (character.origin === 'sheet') {
    spriteH = Math.round(anatomy.totalRows * u);
    const aspect = sheetCanvas ? sheetCanvas.width / sheetCanvas.height : 0.8;
    spriteW = Math.round(spriteH * aspect);
  }

  const shoulderY = Math.round(anatomy.shoulderRow);
  const waistY = Math.round(anatomy.waistRow);
  const feetY = isTransformedForm ? gridRows - 1 : Math.round(anatomy.feetRow);
  let headTopY = isTransformedForm ? 0 : anatomy.hatTipRow !== undefined ? Math.round(anatomy.hatTipRow) : Math.round(anatomy.headRow);

  const midColL = Math.floor((gridCols - 1) / 2);
  const midColR = Math.ceil((gridCols - 1) / 2);
  let headCL = midColL;
  let headCR = midColR;
  let torsoCL = midColL;
  let torsoCR = midColR;
  let headColL = midColL - 4;
  let headColR = midColR + 4;
  let shoulderColL = midColL - 5;
  let shoulderColR = midColR + 5;
  let handColL = midColL - 6;
  let handColR = midColR + 6;

  if (character.origin === 'sheet' && sheetCanvas) {
    const m = measureSheetCharacter(sheetCanvas, anatomy, gridCols);
    headColL = m.headMidColL;
    headColR = m.headMidColR;
    headCL = m.headCL;
    headCR = m.headCR;
    shoulderColL = m.shoulderColL;
    shoulderColR = m.shoulderColR;
    torsoCL = m.torsoCL;
    torsoCR = m.torsoCR;
    handColL = m.handColL;
    handColR = m.handColR;
  } else if (activeGrid) {
    const shRow = activeGrid[Math.min(activeGrid.length - 1, Math.max(0, shoulderY))] ?? '';
    let sL = gridCols;
    let sR = -1;
    if (isNaturalAnimal) {
      // Measure overall grounded animal silhouette span for centering halo & pedestal
      for (let r = Math.max(0, shoulderY - 1); r <= Math.min(activeGrid.length - 1, feetY); r++) {
        const rowStr = activeGrid[r] ?? '';
        for (let c = 0; c < rowStr.length; c++) {
          if (rowStr[c] !== '.' && rowStr[c] !== ' ') {
            if (c < sL) sL = c;
            if (c > sR) sR = c;
          }
        }
      }
    } else {
      for (let c = 0; c < shRow.length; c++) {
        if (shRow[c] !== '.' && shRow[c] !== ' ') {
          if (c < sL) sL = c;
          if (c > sR) sR = c;
        }
      }
    }
    if (sL <= sR) {
      shoulderColL = sL;
      shoulderColR = sR;
      torsoCL = Math.floor((sL + sR) / 2);
      torsoCR = Math.ceil((sL + sR) / 2);
      const handRowCheck = activeGrid[Math.min(activeGrid.length - 1, shoulderY + 3)] ?? '';
      const hasOuterArm =
        handRowCheck[sL] !== undefined &&
        handRowCheck[sL] !== '.' &&
        handRowCheck[sL] !== ' ';
      handColL = hasOuterArm ? sL : Math.max(1, sL - 1);
      handColR = hasOuterArm ? sR : Math.min(gridCols - 2, sR + 1);
    }

    const eyeIdx = Math.min(activeGrid.length - 1, Math.max(0, Math.round(anatomy.eyeRow)));
    const hRowStr = activeGrid[eyeIdx] ?? '';
    let hL = gridCols;
    let hR = -1;
    if (isNaturalAnimal) {
      // Pick the longest contiguous opaque segment on eyeRow (the head, never a raised tail tip)
      const segments: Array<{ l: number; r: number; len: number }> = [];
      let segStart = -1;
      for (let c = 0; c < hRowStr.length; c++) {
        const solid = hRowStr[c] !== '.' && hRowStr[c] !== ' ';
        if (solid && segStart === -1) segStart = c;
        if (!solid && segStart !== -1) {
          segments.push({ l: segStart, r: c - 1, len: c - segStart });
          segStart = -1;
        }
      }
      if (segStart !== -1) {
        segments.push({ l: segStart, r: hRowStr.length - 1, len: hRowStr.length - segStart });
      }
      if (segments.length > 0) {
        let best = segments[0];
        for (const seg of segments) {
          if (seg.len > best.len) best = seg;
        }
        hL = best.l;
        hR = best.r;
      }
    } else {
      for (let c = 0; c < hRowStr.length; c++) {
        if (hRowStr[c] !== '.' && hRowStr[c] !== ' ') {
          if (c < hL) hL = c;
          if (c > hR) hR = c;
        }
      }
    }
    if (hL <= hR) {
      headColL = hL;
      headColR = hR;
      headCL = Math.floor((hL + hR) / 2);
      headCR = Math.ceil((hL + hR) / 2);
      if (isNaturalAnimal) {
        // Check cranium/headRow so forward-pointing snouts don't pull crowns off the skull
        const skullIdx = Math.max(0, Math.min(activeGrid.length - 1, Math.round(anatomy.headRow)));
        const skStr = activeGrid[skullIdx] ?? '';
        let skL = gridCols;
        let skR = -1;
        for (let c = 0; c < skStr.length; c++) {
          if (skStr[c] !== '.' && skStr[c] !== ' ') {
            if (c < skL) skL = c;
            if (c > skR) skR = c;
          }
        }
        if (skL <= skR && skR - skL <= 14) {
          headCL = Math.floor((skL + skR) / 2);
          headCR = Math.ceil((skL + skR) / 2);
        }
        for (let r = 0; r <= eyeIdx; r++) {
          const rowStr = activeGrid[r] ?? '';
          let found = false;
          for (let c = Math.max(0, hL); c <= Math.min(rowStr.length - 1, hR); c++) {
            if (rowStr[c] !== '.' && rowStr[c] !== ' ') {
              headTopY = r;
              found = true;
              break;
            }
          }
          if (found) break;
        }
      }
    }
  }

  const headCx = Math.round(originX + ((headCL + headCR + 1) / 2) * u);
  const torsoCx = Math.round(originX + ((torsoCL + torsoCR + 1) / 2) * u);
  const fittedHeadWidthCols = headColR - headColL + 1;
  const fittedShoulderWidthCols = shoulderColR - shoulderColL + 1;

  // Crisp pixel ground pedestal platform under boots (dramatically upgrades across tiers!)
  ctx.save();
  const rawBarW = Math.max(u * 10, (fittedShoulderWidthCols - 2) * u) + (level >= 30 ? u * 2 : level >= 15 ? u : 0);
  const barW =
    isTransformedLv40 && character.id === 'char_32_owl_sage'
      ? Math.min(rawBarW, u * 16)
      : rawBarW;
  const barH = Math.max(2, Math.round(u * (level >= 50 || isAdultLv50 ? 1.15 : level >= 20 ? 0.9 : 0.72)));
  const barX = Math.round((torsoCx - barW / 2) * dpr) / dpr;
  const barY = Math.round((originY + (feetY + 1.0) * u) * dpr) / dpr;
  ctx.fillStyle =
    level >= 50 || isAdultLv50
      ? 'rgba(250, 204, 21, 0.92)'
      : level >= 40
        ? 'rgba(202, 138, 4, 0.88)'
        : level >= 30
          ? profile.glowEdge
          : level >= 15
            ? profile.armorMid
            : level >= 5
              ? 'rgba(100, 116, 139, 0.82)'
              : 'rgba(63, 63, 70, 0.55)';
  ctx.globalAlpha = level >= 30 || isAdultLv50 ? 0.88 : level >= 5 ? 0.78 : 0.55;
  ctx.fillRect(barX, barY, barW, barH);
  if (level >= 5) {
    // Glowing pedestal end-caps & center trim
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = level >= 50 || isAdultLv50 ? '#FFFFFF' : level >= 30 ? profile.glowCore : profile.armorBright;
    const capW = Math.max(2, Math.round(u));
    ctx.fillRect(barX, barY, capW, barH);
    ctx.fillRect(barX + barW - capW, barY, capW, barH);
    if (level >= 25) {
      ctx.fillRect(Math.round(torsoCx - u * 1.5), barY, Math.round(u * 3), Math.max(1, Math.round(barH * 0.45)));
    }
  }
  ctx.restore();

  // Luminous ambient radiant background aura disc starting at Lv 10
  if (level >= 10 && !isTransformedLv40) {
    ctx.save();
    const auraR = Math.max(gridCols * 0.38, gridRows * 0.44) * u;
    const auraCy = originY + (gridRows * 0.5) * u;
    const auraGrad = ctx.createRadialGradient(torsoCx, auraCy, u * 2, torsoCx, auraCy, auraR);
    const auraCol = level >= 40 ? '250, 204, 21' : level >= 20 ? '99, 102, 241' : '56, 189, 248';
    const auraOpacity = level >= 40 ? 0.28 : level >= 20 ? 0.22 : 0.16;
    auraGrad.addColorStop(0, `rgba(${auraCol}, ${auraOpacity})`);
    auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = auraGrad;
    ctx.beginPath();
    ctx.arc(torsoCx, auraCy, auraR, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Crisp geometric pixel halo ring (Lv 20+) + diamond star-cross sparkles (Lv 35+ & Adult Lv 50)
  if (level >= 20 || isAdultLv50) {
    ctx.save();
    const ringCy = originY + (gridRows * 0.48) * u;
    const ringR = Math.max(gridCols * 0.36, gridRows * 0.46) * u;
    ctx.strokeStyle = level >= 50 || isAdultLv50 ? '#FDE047' : level >= 40 ? profile.glowCore : level >= 30 ? profile.armorMid : profile.armorDark;
    ctx.globalAlpha = level >= 50 || isAdultLv50 ? 0.72 : level >= 45 ? 0.55 : level >= 35 ? 0.45 : 0.32;
    ctx.lineWidth = Math.max(1.5, u * (level >= 50 || isAdultLv50 ? 0.52 : level >= 40 ? 0.44 : 0.38));
    ctx.beginPath();
    ctx.arc(torsoCx, ringCy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // Double concentric golden/bright ring at Lv 50!
    if (level >= 50 || isAdultLv50) {
      ctx.strokeStyle = profile.glowCore;
      ctx.globalAlpha = 0.52;
      ctx.lineWidth = Math.max(1, u * 0.34);
      ctx.beginPath();
      ctx.arc(torsoCx, ringCy, ringR * 1.11, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (level >= 35 || isAdultLv50) {
      ctx.globalAlpha = level >= 45 || isAdultLv50 ? 0.98 : level >= 40 ? 0.88 : 0.75;
      const spSize = Math.max(2, Math.round(u * (level >= 50 || isAdultLv50 ? 0.95 : 0.85)));
    const offsets: Array<[number, number]> =
      level >= 45 || isAdultLv50
        ? [
            [-ringR * 0.88, -ringR * 0.56],
            [ringR * 0.86, -ringR * 0.46],
            [-ringR * 0.94, ringR * 0.48],
            [ringR * 0.92, ringR * 0.40],
            [0, -ringR * 1.04],
            [0, ringR * 1.04],
            [-ringR * 1.04, 0],
            [ringR * 1.04, 0],
          ]
        : level >= 40
          ? [
              [-ringR * 0.88, -ringR * 0.56],
              [ringR * 0.86, -ringR * 0.46],
              [-ringR * 0.94, ringR * 0.48],
              [ringR * 0.92, ringR * 0.40],
              [-ringR * 1.02, 0],
              [ringR * 1.02, 0],
            ]
          : [
              [-ringR * 0.88, -ringR * 0.56],
              [ringR * 0.86, -ringR * 0.46],
              [-ringR * 0.94, ringR * 0.48],
              [ringR * 0.92, ringR * 0.40],
            ];
    for (const [ox, oy] of offsets) {
      const cx = Math.round((torsoCx + ox) * dpr) / dpr;
      const cy = Math.round((ringCy + oy) * dpr) / dpr;
      ctx.fillStyle = level >= 45 || isAdultLv50 ? '#FFFFFF' : profile.glowCore;
      ctx.fillRect(cx - spSize / 2, cy - spSize / 2, spSize, spSize);
      if (level >= 40 || isAdultLv50) {
        // Crisp star-cross rays around orbiting ring jewels
        ctx.fillStyle = level >= 50 || isAdultLv50 ? '#FDE047' : profile.glowEdge;
        ctx.fillRect(cx - spSize * 1.25, cy - spSize * 0.3, spSize * 2.5, spSize * 0.6);
        ctx.fillRect(cx - spSize * 0.3, cy - spSize * 1.25, spSize * 0.6, spSize * 2.5);
      }
    }
    }
    ctx.restore();
  }

  const backLayer = new PixelGridLayer();
  const frontLayer = new PixelGridLayer();
  const isUprightAnimal =
    character.id === 'char_27_emerald_dragon' ||
    character.id === 'char_28_penguin_knight' ||
    character.id === 'char_32_owl_sage';

  // ===================================================================
  // BACK LAYER: Tapered Class Gear (Lv 20+) & Unique Ascension (Lv 45+)
  // ===================================================================
  if (isTransformedLv40) {
    if (character.id === 'char_17_alpine_yeti' && level >= 45) {
      // Bold frost-crystal spires & glacial shoulder guards rising cleanly above True Yeti's broad shoulders
      backLayer.set(3, 6, profile.armorMid);
      backLayer.set(4, 5, profile.glowEdge);
      backLayer.set(4, 4, '#FFFFFF');
      backLayer.set(5, 6, profile.armorDark);
      backLayer.set(5, 5, profile.armorBright);
      backLayer.set(22, 6, profile.armorDark);
      backLayer.set(22, 5, profile.armorBright);
      backLayer.set(23, 5, profile.glowEdge);
      backLayer.set(23, 4, '#FFFFFF');
      backLayer.set(24, 6, profile.armorMid);
    } else if (character.id === 'char_27_emerald_dragon' && level >= 45) {
      // Sweeping spread Dragon Wings rising behind the Big Dinosaur's muscular back (cols 14..27, rows 2..11)
      const dinoWing: Array<[number, number, string]> = [
        [15, 7, '#0F172A'], [16, 6, profile.armorDark], [17, 5, profile.armorMid],
        [18, 4, profile.armorBright], [19, 3, '#FFFFFF'], [20, 2, profile.glowCore],
        [16, 7, profile.capeMid], [17, 6, profile.capeTrim], [18, 5, profile.capeTrim],
        [19, 4, profile.capeMid], [20, 3, profile.armorDark],
        [17, 8, profile.capeDark], [18, 7, profile.capeMid], [19, 6, profile.glowEdge],
        [20, 5, profile.capeMid], [21, 4, profile.armorDark],
        [18, 9, profile.capeDark], [19, 8, profile.capeMid], [20, 7, profile.glowEdge],
        [21, 6, profile.capeDark], [22, 5, '#0F172A'],
        [20, 9, profile.armorDark], [21, 8, profile.capeMid], [22, 7, profile.glowEdge],
      ];
      for (const [x, y, col] of dinoWing) backLayer.set(x, y, col);
      paintCrossSpark(backLayer, 2, 1, '#FFFFFF', profile.glowCore);
      paintCrossSpark(backLayer, 28, 8, '#FFFFFF', profile.glowEdge);
    }
  } else if (isNaturalAnimal && activeGrid) {
    paintNaturalAnimalBack(
      backLayer,
      character.id,
      activeGrid,
      profile,
      level,
      headCR,
      shoulderColL,
      shoulderColR,
      shoulderY,
      isUprightAnimal
    );
  } else if (!isAdultLv50 && (character.id === 'char_26_lantern_ghost' || character.id === 'char_33_slime_hero')) {
    // Bespoke back + front creature upgrades painted in dedicated block below
  } else if (!isAdultLv50 && !isNaturalAnimal) {
    if (level >= 10) {
      paintUniqueBackGear(
        backLayer,
        profile,
        level,
        torsoCL,
        torsoCR,
        shoulderColL,
        shoulderColR,
        shoulderY,
        waistY,
        feetY
      );
    }

    if (character.id === 'char_20_shadow_fox' && level >= 30) {
      paintYukiKitsuneTail(backLayer, level, variant);
    }

    if (level >= 45) {
      paintUniqueAscensionBack(
        backLayer,
        profile.ascensionStyle,
        profile,
        level,
        shoulderColL,
        shoulderColR,
        shoulderY
      );
    }
  }

  if (character.id === 'char_04_bento_chef' && level >= 40) {
    // Hokage white cloth flaps behind cheeks (rows 3..7)
    for (let r = 3; r <= 7; r++) {
      backLayer.set(4, r, '#CBD5E1');
      backLayer.set(19, r, '#CBD5E1');
    }
  }

  if (character.id === 'char_26_lantern_ghost' && !isAdultLv50) {
    paintWispBooUpgrades(backLayer, frontLayer, profile, level, variant);
  } else if (character.id === 'char_33_slime_hero' && !isAdultLv50) {
    paintGelatoBlobUpgrades(backLayer, frontLayer, profile, level, variant);
  }

  if (character.id === 'char_10_citrus_ranger' && level >= 45) {
    // Add Yuno spirit-wind swirl sparks behind the bow
    paintYuzuYunoMysticalBow(backLayer, frontLayer, variant);
  }

  // Lv 10+: Flanking glowing corner energy motes (for non-transformed heroes + Adult Lv 50 mystical beasts)
  if ((!isTransformedForm || isAdultLv50) && level >= 10 && character.id !== 'char_18_rose_bard') {
    const sparkCore = level >= 40 ? '#FFFFFF' : profile.glowCore;
    const sparkArm = level >= 40 ? '#FDE047' : profile.glowEdge;
    if (isAdultLv50 || !isNaturalAnimal || (!MYSTICAL_BEAST_IDS.has(character.id) && !BESPOKE_CLASSIC_ANIMAL_IDS.has(character.id))) {
      const spL = isAdultLv50 ? Math.max(-1, opaqueMinC - 1) : -1;
      const spR = isAdultLv50 ? Math.min(gridCols, opaqueMaxC + 1) : gridCols;
      paintCrossSpark(backLayer, spL, Math.max(2, shoulderY - 6), sparkCore, sparkArm);
      paintCrossSpark(backLayer, spR, Math.max(2, shoulderY - 6), sparkCore, sparkArm);
    }
  }

  // Lv 30+: Orbiting diamond energy orbs flanking lower silhouette
  if ((!isTransformedForm || isAdultLv50) && level >= 30 && character.id !== 'char_18_rose_bard' && !(character.id === 'char_31_phoenix_valkyrie' && level >= 45)) {
    const orbY = Math.max(shoulderY + 4, feetY - 2);
    const orbL = isAdultLv50 ? Math.max(-1, opaqueMinC - 1) : -1;
    const orbR = isAdultLv50 ? Math.min(gridCols, opaqueMaxC + 1) : gridCols;
    paintOrbitOrb(backLayer, orbL, orbY, profile.glowCore, profile.glowEdge, profile.armorDark);
    paintOrbitOrb(backLayer, orbR, orbY, profile.glowCore, profile.glowEdge, profile.armorDark);
  }

  backLayer.render(ctx, originX, originY, u, dpr);

  if (showCosmetics && !isTransformedForm) {
    for (const cos of equippedCosmetics) {
      if (cos.layer === 'back') {
        drawTailoredCosmetic(
          ctx,
          cos,
          anatomy,
          headCx,
          torsoCx,
          originY,
          u,
          fittedHeadWidthCols,
          fittedShoulderWidthCols
        );
      }
    }
  }

  // ===================================================================
  // BASE CHARACTER SPRITE (Un-Outlined Chibi Humans + Outlined Natural Animals)
  // ===================================================================
  if (isTransformedForm && activeGrid) {
    const transformedGrid = new PixelGridLayer();
    const pal = isAdultLv50
      ? variant === 'cousin' && character.lv50CousinPalette
        ? character.lv50CousinPalette
        : (character.lv50PixelPalette ?? character.pixelPalette ?? {})
      : variant === 'cousin' && character.lv40CousinPalette
        ? character.lv40CousinPalette
        : (character.lv40PixelPalette ?? character.pixelPalette ?? {});
    for (let r = 0; r < activeGrid.length; r++) {
      const rowStr = activeGrid[r];
      for (let c = 0; c < rowStr.length; c++) {
        const ch = rowStr[c];
        if (ch === '.' || ch === ' ') continue;
        const col = pal[ch];
        if (col) transformedGrid.set(c, r, col);
      }
    }
    if (isNaturalAnimal || isTransformedLv40) {
      transformedGrid.renderWithOutline(ctx, originX, originY, u, dpr, '#0F172A');
    } else {
      transformedGrid.render(ctx, originX, originY, u, dpr);
    }
  } else if (character.origin === 'sheet') {
    if (sheetCanvas) {
      const baseVariant =
        variant === 'cousin' ? createCousinSheetSprite(sheetCanvas, character.index) : sheetCanvas;
      const evolvedSprite = createEvolvedSheetSprite(baseVariant, level, profile);
      const drawX = Math.round((originX + (gridCols * u - spriteW) / 2) * dpr) / dpr;
      const drawY = originY;
      let src: HTMLCanvasElement = evolvedSprite;
      if (spriteH * dpr < evolvedSprite.height * 0.52) {
        const half = document.createElement('canvas');
        half.width = Math.max(1, Math.round(evolvedSprite.width * 0.5));
        half.height = Math.max(1, Math.round(evolvedSprite.height * 0.5));
        const hCtx = half.getContext('2d');
        if (hCtx) {
          hCtx.imageSmoothingEnabled = true;
          hCtx.imageSmoothingQuality = 'high';
          hCtx.drawImage(evolvedSprite, 0, 0, half.width, half.height);
          src = half;
        }
      }
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, drawX, drawY, spriteW, spriteH);
      ctx.imageSmoothingEnabled = false;
    }
  } else if (character.pixelGrid) {
    const charGrid = new PixelGridLayer();
    const rows = character.pixelGrid;
    const pal =
      variant === 'cousin' && character.cousinPalette
        ? character.cousinPalette
        : (character.pixelPalette ?? {});

    const evolvedPal: Record<string, string> = { ...pal };
    if (level >= 25) {
      if (evolvedPal.c) evolvedPal.c = adjustHex(evolvedPal.c, 1.05);
      if (evolvedPal.h) evolvedPal.h = adjustHex(evolvedPal.h, 1.06);
    }

    const skipVesperaCavalierHat = character.id === 'char_08_phantom_duelist' && level >= 40;
    const skipMisoChefToque = character.id === 'char_04_bento_chef' && level >= 40;
    for (let r = 0; r < rows.length; r++) {
      if (skipVesperaCavalierHat && r <= 3) continue;
      if (skipMisoChefToque && r <= 2) continue;
      const rowStr = rows[r];
      for (let c = 0; c < rowStr.length; c++) {
        const ch = rowStr[c];
        if (ch === '.' || ch === ' ') continue;
        let color = evolvedPal[ch];
        if (!color) continue;

        // Clean boot armor cap & buckle accent at Lv 5+
        if (level >= 5 && ch === 'B') {
          color = level >= 50 ? '#FEF08A' : level >= 30 ? profile.armorBright : profile.armorMid;
        } else if (level >= 5 && r >= feetY - 1 && (ch === 'b' || ch === 'd')) {
          if (r === feetY && (c === torsoCL - 3 || c === torsoCR + 3)) {
            color = level >= 40 ? '#FACC15' : profile.armorBright;
          } else if (r === feetY - 1) {
            color = level >= 30 ? profile.armorMid : profile.armorDark;
          }
        }

        charGrid.set(c, r, color);
      }
    }

    if (isNaturalAnimal) {
      charGrid.renderWithOutline(ctx, originX, originY, u, dpr, '#0F172A');
    } else {
      charGrid.render(ctx, originX, originY, u, dpr);
    }
  }

  // ===================================================================
  // FRONT LAYER UPGRADES
  // ===================================================================
  if (isTransformedLv40) {
    if (character.id === 'char_32_owl_sage') {
      if (level >= 45) {
        // Astral starlight crest floating cleanly between the mystical owl's brow tufts
        frontLayer.set(midColL - 1, 0, profile.armorMid);
        frontLayer.set(midColL, 0, profile.glowCore);
        frontLayer.set(midColR, 0, profile.glowCore);
        frontLayer.set(midColR + 1, 0, profile.armorMid);
        frontLayer.set(midColL, -1, '#FFFFFF');
        frontLayer.set(midColR, -1, '#FFFFFF');
      }
      if (level >= 50) {
        paintUniqueHeadUpgrade(
          frontLayer,
          'laurel_crown',
          profile,
          level,
          midColL,
          midColR,
          0,
          0,
          midColL - 4,
          midColR + 4
        );
        paintSovereignStarBurst(frontLayer, midColL, midColR, -4, profile.glowCore);
      }
    } else if (character.id === 'char_17_alpine_yeti') {
      if (level >= 45) {
        // Icy frost aura tips on the true Yeti's curved horns
        frontLayer.set(5, -1, profile.glowCore);
        frontLayer.set(22, -1, profile.glowCore);
      }
      if (level >= 50) {
        paintUniqueHeadUpgrade(
          frontLayer,
          'imperial_crown',
          profile,
          level,
          midColL,
          midColR,
          0,
          0,
          midColL - 5,
          midColR + 5
        );
        paintSovereignStarBurst(frontLayer, midColL, midColR, -5, profile.glowCore);
      }
    } else if (character.id === 'char_27_emerald_dragon') {
      if (level >= 45) {
        // Blazing dragonfire plume roaring out from the Big Dinosaur's jaws + glowing shoulder pauldron
        frontLayer.set(0, 7, '#F97316');
        frontLayer.set(-1, 6, '#FACC15');
        frontLayer.set(-1, 7, '#FFFFFF');
        frontLayer.set(-2, 7, '#F97316');
        frontLayer.set(-1, 8, '#EA580C');
        frontLayer.set(11, 10, profile.armorBright);
        frontLayer.set(12, 10, profile.glowCore);
        paintOrbitOrb(frontLayer, 21, 9, '#FEF08A', '#F97316', '#9A3412');
      }
      if (level >= 50) {
        // Sovereign Gold Rex Crown nested between the dinosaur's horns + Apex StarBurst
        frontLayer.set(7, -1, '#FACC15');
        frontLayer.set(8, -1, '#FEF08A');
        frontLayer.set(9, -1, '#FEF08A');
        frontLayer.set(10, -1, '#FACC15');
        frontLayer.set(8, -2, '#FFFFFF');
        frontLayer.set(9, -2, '#FFFFFF');
        paintSovereignStarBurst(frontLayer, 8, 9, -4, profile.glowCore);
      }
    }
    frontLayer.render(ctx, originX, originY, u, dpr);
  } else if (isAdultLv50 && isNaturalAnimal && activeGrid) {
    paintNaturalAnimalFront(
      frontLayer,
      character.id,
      activeGrid,
      anatomy,
      profile,
      level,
      headColL,
      headColR,
      headCL,
      headCR,
      headTopY,
      shoulderColL,
      shoulderColR,
      shoulderY,
      feetY,
      isUprightAnimal
    );
    paintSovereignStarBurst(frontLayer, headCL, headCR, headTopY - 4, profile.glowCore);
    frontLayer.render(ctx, originX, originY, u, dpr);
  } else if (!isAdultLv50 && isNaturalAnimal && activeGrid) {
    paintNaturalAnimalFront(
      frontLayer,
      character.id,
      activeGrid,
      anatomy,
      profile,
      level,
      headColL,
      headColR,
      headCL,
      headCR,
      headTopY,
      shoulderColL,
      shoulderColR,
      shoulderY,
      feetY,
      isUprightAnimal
    );
    frontLayer.render(ctx, originX, originY, u, dpr);
  } else if (!isTransformedForm && (character.id === 'char_26_lantern_ghost' || character.id === 'char_33_slime_hero')) {
    frontLayer.render(ctx, originX, originY, u, dpr);
  } else if (!isTransformedForm) {
    // ===================================================================
    // EVOLUTION MILESTONE FRONT UPGRADES (Bold, Unmissable Visual Leaps!)
    // ===================================================================

    // Lv 5+: Heavy Armored Vanguard Breastplate, Cuirass, Faulds & Sabatons
    if (level >= 5) {
      // Solid Cuirass / Breastplate across chest
      const breastplateTop = Math.max(0, shoulderY);
      const breastplateBot = Math.max(breastplateTop + 1, waistY);
      for (let r = breastplateTop; r <= breastplateBot; r++) {
        const isBelt = r === breastplateBot;
        const bL = isBelt ? Math.max(shoulderColL + 1, torsoCL - 4) : torsoCL - 2;
        const bR = isBelt ? Math.min(shoulderColR - 1, torsoCR + 4) : torsoCR + 2;
        for (let c = bL; c <= bR; c++) {
          const isEdge = c === bL || c === bR || r === breastplateTop;
          const col = isEdge
            ? (level >= 40 ? '#FACC15' : profile.armorBright)
            : (level >= 30 ? profile.armorMid : profile.armorDark);
          frontLayer.set(c, r, col);
        }
      }
      // Glowing 3x3 Heraldic Center Crest with gem core
      const crestY = shoulderY + 1;
      frontLayer.set(torsoCL, crestY, '#FFFFFF');
      frontLayer.set(torsoCR, crestY, level >= 30 ? '#FFFFFF' : profile.glowCore);
      frontLayer.set(torsoCL, crestY + 1, profile.glowEdge);
      frontLayer.set(torsoCR, crestY + 1, profile.glowEdge);
      // Hanging Armored Faulds / Hip Tassets
      const fauldBot = Math.min(feetY - 1, waistY + 2);
      for (let r = waistY + 1; r <= fauldBot; r++) {
        frontLayer.set(torsoCL - 3, r, profile.armorBright);
        frontLayer.set(torsoCL - 2, r, profile.armorMid);
        frontLayer.set(torsoCR + 2, r, profile.armorMid);
        frontLayer.set(torsoCR + 3, r, profile.armorBright);
      }
      // Armored Forearm Vambraces on both sides
      const vamY = shoulderY + 2;
      frontLayer.set(handColL, vamY, profile.armorBright);
      frontLayer.set(handColL + 1, vamY, profile.armorDark);
      frontLayer.set(handColR, vamY, profile.armorBright);
      frontLayer.set(handColR - 1, vamY, profile.armorDark);
    }

    // Lv 10+: Spiked Knuckle Gauntlets + High Armored Gorget / Clasp
    if (level >= 10) {
      const cuffY = shoulderY + 1;
      const trim = level >= 40 ? '#FACC15' : level >= 35 ? profile.armorBright : profile.armorMid;
      const hi = level >= 30 ? '#FFFFFF' : profile.glowCore;
      const dark = profile.armorDark;
      // Sculpted 3-row spiked knuckle gauntlets on both hands
      for (let dy = 0; dy <= 2; dy++) {
        frontLayer.set(handColL, cuffY + dy, dy === 0 ? hi : dy === 1 ? trim : dark);
        frontLayer.set(handColL + 1, cuffY + dy, dy === 0 ? trim : dark);
        frontLayer.set(handColR, cuffY + dy, dy === 0 ? hi : dy === 1 ? trim : dark);
        frontLayer.set(handColR - 1, cuffY + dy, dy === 0 ? trim : dark);
      }
      // Spiked knuckle points
      frontLayer.set(handColL - 1, cuffY + 1, hi);
      frontLayer.set(handColR + 1, cuffY + 1, hi);
      // High Gorget Collar Pin Emblem
      frontLayer.set(torsoCL, shoulderY, level >= 30 ? '#FFFFFF' : profile.glowCore);
      frontLayer.set(torsoCR, shoulderY, level >= 30 ? '#FFFFFF' : profile.glowCore);
    }

    // Lv 15+: Colossal 2-Tier Heavy Battle Pauldrons (spreading 4-5px outward!)
    if (level >= 15) {
      const capCol = level >= 40 ? '#FACC15' : level >= 35 ? profile.armorBright : profile.armorMid;
      const padY = shoulderY - 1;
      const inL = shoulderColL + 1;
      const inR = shoulderColR - 1;
      // Left Colossal Pauldron (3 rows high, 5px wide)
      for (let dx = -4; dx <= 0; dx++) {
        frontLayer.set(inL + dx, padY, Math.abs(dx) === 4 ? profile.armorDark : capCol);
        frontLayer.set(inL + dx, padY - 1, dx === -2 ? '#FFFFFF' : profile.armorBright);
      }
      frontLayer.set(inL - 2, padY, profile.glowCore);
      frontLayer.set(inL - 3, padY - 2, '#FFFFFF'); // Pauldron upward spike
      // Right Colossal Pauldron (3 rows high, 5px wide)
      for (let dx = 0; dx <= 4; dx++) {
        frontLayer.set(inR + dx, padY, Math.abs(dx) === 4 ? profile.armorDark : capCol);
        frontLayer.set(inR + dx, padY - 1, dx === 2 ? '#FFFFFF' : profile.armorBright);
      }
      frontLayer.set(inR + 2, padY, profile.glowCore);
      frontLayer.set(inR + 3, padY - 2, '#FFFFFF'); // Pauldron upward spike
      // Reinforced abdominal armor plates
      if (waistY > shoulderY + 1) {
        frontLayer.set(torsoCL - 2, waistY - 1, profile.armorBright);
        frontLayer.set(torsoCR + 2, waistY - 1, profile.armorBright);
      }
    }

    // Lv 20+: Luminous 3x3 Chest Reactor Core / Arch-Paladin Crest
    if (level >= 20 && waistY > shoulderY + 1) {
      const ribL = Math.max(shoulderColL + 2, torsoCL - 3);
      const ribR = Math.min(shoulderColR - 2, torsoCR + 3);
      for (let r = shoulderY; r < waistY; r++) {
        frontLayer.set(ribL, r, r === shoulderY ? '#FFFFFF' : profile.armorBright);
        frontLayer.set(ribR, r, r === shoulderY ? '#FFFFFF' : profile.armorBright);
      }
      // Radiant 3x3 Reactor Core
      const coreY = shoulderY + 1;
      frontLayer.set(torsoCL, coreY, '#FFFFFF');
      frontLayer.set(torsoCR, coreY, '#FFFFFF');
      frontLayer.set(torsoCL - 1, coreY, profile.glowCore);
      frontLayer.set(torsoCR + 1, coreY, profile.glowCore);
      frontLayer.set(torsoCL, coreY + 1, profile.glowEdge);
      frontLayer.set(torsoCR, coreY + 1, profile.glowEdge);
    }

    // Lv 20+: Unique Class Weapon & Lv 25+ Offhand Combat Relic
    const skipGenericWeapon =
      character.id === 'char_29_robot_bmo' ||
      character.id === 'char_23_cactus_amigo' ||
      character.id === 'char_19_canyon_sheriff' ||
      character.id === 'char_21_lava_forge' ||
      (character.id === 'char_04_bento_chef' && level >= 30) ||
      (character.id === 'char_10_citrus_ranger' && level >= 45);
    if (level >= 20 && !skipGenericWeapon) {
      const sideDir: -1 | 1 = anatomy.weaponSide === 'left' ? -1 : 1;
      const handCol = sideDir === -1 ? handColL : handColR;
      const handRow = Math.min(feetY - 3, shoulderY + 3);
      paintUniqueWeapon(
        frontLayer,
        profile.weaponStyle,
        profile,
        handCol,
        handRow,
        sideDir,
        level
      );
      // Lv 25+: Offhand Combat Relic in opposite hand
      if (level >= 25) {
        const offCol = sideDir === -1 ? handColR : handColL;
        const offDir: -1 | 1 = sideDir === -1 ? 1 : -1;
        paintOffhandRelic(
          frontLayer,
          profile,
          offCol,
          handRow,
          offDir,
          level
        );
      }
    }

    if (character.id === 'char_29_robot_bmo') {
      paintBit800Blasters(frontLayer, level, variant);
    }

    if (character.id === 'char_23_cactus_amigo') {
      paintCactusChipsAndGuac(frontLayer, level, variant);
    }

    if (character.id === 'char_04_bento_chef') {
      paintMisoShurikenAndHokage(backLayer, frontLayer, level, variant);
    }

    if (character.id === 'char_19_canyon_sheriff') {
      paintTexLassoAndRevolver(frontLayer, level, variant);
    }

    if (character.id === 'char_18_rose_bard') {
      paintLyricMusicalNotes(frontLayer, level, variant);
    }

    if (character.id === 'char_21_lava_forge') {
      paintVulcanHammerAndMinigun(frontLayer, level, handColL, handColR, shoulderY, variant);
    }

    if (character.id === 'char_31_phoenix_valkyrie' && level >= 45) {
      paintSolanaFireballs(frontLayer, variant);
    }

    // Lv 30+: Articulated Multi-Row Knee & Shin Greaves with Gold Filigree
    if (level >= 30 && activeGrid) {
      const greaveTop = Math.max(waistY + 1, feetY - 2);
      const greaveBot = Math.max(greaveTop, feetY - 1);
      for (let gy = greaveTop; gy <= greaveBot; gy++) {
        const gRowStr = activeGrid[gy] ?? '';
        for (let c = torsoCL - 4; c <= torsoCR + 4; c++) {
          if (gRowStr[c] && gRowStr[c] !== '.' && gRowStr[c] !== ' ') {
            const isOuter = c === torsoCL - 3 || c === torsoCR + 3;
            const col =
              gy === greaveTop && isOuter
                ? '#FFFFFF'
                : isOuter
                  ? (level >= 40 ? '#FACC15' : profile.armorBright)
                  : level >= 40
                    ? '#FEF08A'
                    : profile.armorMid;
            frontLayer.set(c, gy, col);
          }
        }
      }
    }

    // Lv 35+: Radiant 3x3 Chest Reactor Core & Titan Juggernaut Pauldrons
    if (level >= 35) {
      const heartY = shoulderY + 1;
      frontLayer.set(torsoCL, heartY, '#FFFFFF');
      frontLayer.set(torsoCR, heartY, '#FFFFFF');
      frontLayer.set(torsoCL - 1, heartY, '#FEF08A');
      frontLayer.set(torsoCR + 1, heartY, '#FEF08A');
      frontLayer.set(torsoCL, heartY + 1, profile.glowCore);
      frontLayer.set(torsoCR, heartY + 1, profile.glowCore);
      // Titan Juggernaut outer tier on pauldrons (spreading to 6px out!)
      frontLayer.set(shoulderColL - 3, shoulderY - 2, '#FFFFFF');
      frontLayer.set(shoulderColL - 4, shoulderY - 1, profile.glowCore);
      frontLayer.set(shoulderColR + 3, shoulderY - 2, '#FFFFFF');
      frontLayer.set(shoulderColR + 4, shoulderY - 1, profile.glowCore);
    }

    // Lv 10+ / 25+ / 35+ / 40+: Character-Specific Head Evolution
    const skipGenericHeadUpgrade =
      (character.id === 'char_08_phantom_duelist' && level >= 40) ||
      (character.id === 'char_04_bento_chef' && level >= 40) ||
      (character.id === 'char_05_neon_skater' && level >= 35 && level < 40) ||
      (character.id === 'char_12_cyber_medic' && level >= 35 && level < 40);
    if (!skipGenericHeadUpgrade && level >= 10) {
      paintUniqueHeadUpgrade(
        frontLayer,
        profile.headUpgrade,
        profile,
        level,
        headCL,
        headCR,
        headTopY,
        anatomy.headRow,
        headColL,
        headColR
      );
    }

    if (character.id === 'char_05_neon_skater' && level >= 35) {
      paintKipFidgetSpinnerHat(frontLayer, level, variant);
    }

    if (character.id === 'char_12_cyber_medic' && level >= 35) {
      paintNovaIcyHeadphones(frontLayer, level, variant);
    }

    if (character.id === 'char_08_phantom_duelist') {
      if (level >= 30) {
        paintVesperaJesterMask(frontLayer, variant);
      }
      if (level >= 40) {
        paintVesperaJesterHat(frontLayer, level, variant);
      }
    }

    if (character.id === 'char_20_shadow_fox' && level >= 40) {
      paintYukiKitsuneMask(frontLayer, variant);
    }

    if (character.id === 'char_07_clockwork_tinker' && level >= 45) {
      paintClockworkTinkerGearEye(frontLayer, variant);
    }

    if (character.id === 'char_16_cloud_monk') {
      paintBodhiGaleElements(frontLayer, level);
    }

    if (character.id === 'char_13_honey_bee' && level >= 40) {
      paintHoneyBeeHoneyJar(frontLayer, handColL, shoulderY, variant);
    }

    if (character.id === 'char_25_shark_swimmer' && level >= 40) {
      paintFinnSharkTeeth(frontLayer, variant);
    }

    // Lv 40+: ASCENDED TITAN OVERLAY (Full Divine Gilded Armor & Visor Optic Beams)
    if (level >= 40) {
      // Divine Golden Cuirass Plates
      for (let r = shoulderY; r <= waistY; r++) {
        frontLayer.set(torsoCL - 2, r, '#FACC15');
        frontLayer.set(torsoCR + 2, r, '#FACC15');
      }
      frontLayer.set(torsoCL - 1, shoulderY + 1, '#FEF08A');
      frontLayer.set(torsoCL, shoulderY + 1, '#FFFFFF');
      frontLayer.set(torsoCR, shoulderY + 1, '#FFFFFF');
      frontLayer.set(torsoCR + 1, shoulderY + 1, '#FEF08A');
      // Visor / Eye Divine Optic Flare
      const eyeR = Math.max(0, Math.round(anatomy.eyeRow));
      frontLayer.set(headCL, eyeR, '#FFFFFF');
      frontLayer.set(headCR, eyeR, '#FFFFFF');
      frontLayer.set(headCL - 1, eyeR, profile.glowCore);
      frontLayer.set(headCR + 1, eyeR, profile.glowCore);
    }

    // Lv 50: Grand Golden Sovereign Star Halo Burst & golden boot trim for heroes
    if (level >= 50) {
      const starY =
        character.id === 'char_05_neon_skater'
          ? headTopY - 8
          : character.id === 'char_04_bento_chef'
            ? headTopY - 6
            : headTopY - 5;
      paintSovereignStarBurst(frontLayer, headCL, headCR, starY, profile.glowCore);
      if (activeGrid) {
        const toeStr = activeGrid[feetY] ?? '';
        for (let c = torsoCL - 4; c <= torsoCR + 4; c++) {
          if (toeStr[c] && toeStr[c] !== '.' && toeStr[c] !== ' ') {
            if (c === torsoCL - 3 || c === torsoCR + 3) {
              frontLayer.set(c, feetY, '#FEF08A');
            }
          }
        }
      }
    }

    frontLayer.render(ctx, originX, originY, u, dpr);
  }

  // ===================================================================
  // EQUIPPED FRONT COSMETICS (Centered on Measured Head/Torso!)
  // ===================================================================
  if (showCosmetics) {
    for (const cos of equippedCosmetics) {
      if (cos.layer === 'front') {
        drawTailoredCosmetic(
          ctx,
          cos,
          anatomy,
          headCx,
          torsoCx,
          originY,
          u,
          fittedHeadWidthCols,
          fittedShoulderWidthCols
        );
      }
    }
  }
}
