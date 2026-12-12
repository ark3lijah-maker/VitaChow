with open("src/utils/spriteRenderer.ts", "r") as f:
    code = f.read()

old_sig = """export function renderCharacterComposite(
  canvas: HTMLCanvasElement,
  character: CharacterAvatarSpec,
  xp: number,
  equippedCosmetics: CosmeticItem[],
  showCosmetics: boolean,
  _sheetCanvases: HTMLCanvasElement[],
  dpr = 1,
  variant: 'primary' | 'cousin' = 'primary'
) {"""

new_sig = """export function renderCharacterComposite(
  canvas: HTMLCanvasElement,
  character: CharacterAvatarSpec,
  xp: number,
  equippedCosmetics: CosmeticItem[],
  showCosmetics: boolean,
  sheetCanvases: HTMLCanvasElement[],
  dpr = 1,
  variant: 'primary' | 'cousin' = 'primary'
) {"""

code = code.replace(old_sig, new_sig)

# Also insert lv50 and sheet variable setup right after profile lookup:
profile_line = """  const profile =
    CHARACTER_UPGRADE_PROFILES[character.id] ?? CHARACTER_UPGRADE_PROFILES.char_35_dawn_sentinel;"""

vars_setup = """  const profile =
    CHARACTER_UPGRADE_PROFILES[character.id] ?? CHARACTER_UPGRADE_PROFILES.char_35_dawn_sentinel;

  const isRexLv50 = character.id === 'char_15_emerald_drake' && level >= 50;
  const isKodiakLv50 = character.id === 'char_16_arctic_ursine' && level >= 50;
  const lv50CustomGrid = isRexLv50 ? REX_LV50_GRID : isKodiakLv50 ? KODIAK_LV50_GRID : null;
  const baseLv50Palette = isRexLv50 ? REX_LV50_PALETTE : isKodiakLv50 ? KODIAK_LV50_PALETTE : null;
  const lv50CustomPalette = baseLv50Palette
    ? variant === 'cousin'
      ? isRexLv50
        ? REX_COUSIN_LV50_PALETTE
        : KODIAK_COUSIN_LV50_PALETTE
      : baseLv50Palette
    : null;

  let spriteW = 0;
  let spriteH = 0;
  let sheetCanvas: HTMLCanvasElement | undefined;
  if (character.origin === 'sheet') {
    const spriteIdx = (character.sheetRow ?? 0) * 7 + (character.sheetCol ?? 0);
    sheetCanvas = sheetCanvases[spriteIdx];
    spriteH = anatomy.totalRows * 4;
    const aspect = sheetCanvas ? sheetCanvas.width / sheetCanvas.height : 0.8;
    spriteW = Math.round(spriteH * aspect);
  }"""

code = code.replace(profile_line, vars_setup)

with open("src/utils/spriteRenderer.ts", "w") as f:
    f.write(code)

print("renderCharacterComposite fixed with sheetCanvas and lv50 variables!")
