with open("src/utils/spriteRenderer.ts", "r") as f:
    code = f.read()

# Replace `if (character.pixelGrid)` in base sprite rendering with:
old_block = """  if (character.pixelGrid) {"""

new_block = """  if (lv50CustomGrid && lv50CustomPalette) {
    const customGrid = new PixelGridLayer();
    for (let r = 0; r < lv50CustomGrid.length; r++) {
      const rowStr = lv50CustomGrid[r];
      for (let c = 0; c < rowStr.length; c++) {
        const ch = rowStr[c];
        if (ch === '.') continue;
        const col = lv50CustomPalette[ch];
        if (col) customGrid.set(c, r, col);
      }
    }
    customGrid.render(ctx, originX, originY, u, dpr);
  } else if (character.origin === 'sheet') {
    if (sheetCanvas) {
      const evolvedSprite = createEvolvedSheetSprite(sheetCanvas, level, profile);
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
  } else if (character.pixelGrid) {"""

if old_block in code:
    code = code.replace(old_block, new_block, 1)
    with open("src/utils/spriteRenderer.ts", "w") as f:
        f.write(code)
    print("spriteRenderer.ts updated with sheet support!")
else:
    print("old_block not found in spriteRenderer.ts")

