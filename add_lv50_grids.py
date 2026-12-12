with open("src/utils/spriteRenderer.ts", "r") as f:
    code = f.read()

rex_kodiak_code = """
const REX_LV50_GRID: string[] = [
  '...................................',
  '.....kGGGG.........................',
  '....kGYYYYkkkk.....................',
  '...kghhhccchhhkk...................',
  '...khhYkhccchhhhk..................',
  '..kddhhhkkkkkkkk...................',
  '..kdccchhhhhdk.....................',
  '..kddccchhhdk......................',
  '..ksddccchdk.......................',
  '...kgGGcchdk.................kkkk..',
  '...kGYGddchk...............kkhhhhk.',
  '....kggddcckkk..gggg.....kkhcccccck',
  '....kddGGYYGGckkGGGGkkkkkhccccddddk',
  '...ksGGgGGGGgccccccchhhhccccdddk...',
  '...kddggcccccccchhhccccccdddk......',
  '....kdcckGhhccccccGGYYGGdddk.......',
  '....kddk.kGhdccccggGGGGddk.........',
  '...kddk..khhkddcccccccdsk..........',
  '...kdk...khk.kddcccccddsk..........',
  '..kwdk..kdhk..kdcchccdk............',
  '..kwk...kwdk..kdkkcccdk............',
  '........kwk..kdk..kccdk............',
  '............kddk..kGcdk............',
  '...........kwwdk..kGcdk............',
  '...........kkkkk..kccdk............',
  '.................kdcchdk...........',
  '................kwddwcwdk..........',
  '................kkkkkkkkk..........',
  '...................................',
  '...................................',
];

const REX_LV50_PALETTE: Record<string, string> = {
  k: '#0F172A',
  d: '#14532D',
  c: '#16A34A',
  h: '#4ADE80',
  s: '#64748B',
  w: '#E2E8F0',
  g: '#D97706',
  G: '#FACC15',
  Y: '#FEF08A',
};

const KODIAK_LV50_GRID: string[] = [
  '...................................',
  '..........kkk......................',
  '.......kkkwwkk.....kkkkkkk.........',
  '.....kkwwwwwskkkkkkwwwwwwwkkk......',
  '...kkwwwkwwwwwwwdccBBBcwwwwwwkk    ',
  '.kkwwwwwwwwwwwwsdcbWWWBbccwwwwwwwk.',
  'kkwwwwwwwwwwwwwddcbBBBcwwwwwwwwwwk.',
  'kwwkkwwwwwwwwssddccbbbccwwwwwwwwwk.',
  '.kkkkwwwwwwwdBBdccbWBbcccwwwwwwwwk.',
  '     kkkkwwwdBBdcccccccccwwwwwwwwk.',
  '        kssdBBdccccccccswwwwwwwwwk.',
  '       ksswddBddccccccdsssssssswwk.',
  '      ksswwk.kddddddddsssssssssswk.',
  '     ksswwwk.kwwwwwwsk.ksssssssswk.',
  '     kBWwwwk.kccBBccsk.kssswkksswk.',
  '      kkkkk..kccBBccsk.kwwwwk.ksswk',
  '             kwwwwwwsk.kwwwwk.ksswk',
  '             kwwwwwwsk.kwwwwk.ksswk',
  '             kwwwwwwsk.kwwssk.ksswk',
  '            kBWwwwwssk.kBWwwk.kBWsk',
  '            kkkkkkkkkk.kkkkkk.kkkkk',
  '...................................',
  '...................................',
];

const KODIAK_LV50_PALETTE: Record<string, string> = {
  k: '#0F172A',
  w: '#F8FAFC',
  s: '#BAE6FD',
  d: '#0369A1',
  c: '#0EA5E9',
  b: '#38BDF8',
  B: '#7DD3FC',
  W: '#FFFFFF',
};

"""

# Insert before paintBramMinigun
target = "function paintBramMinigun("
if target in code:
    code = code.replace(target, rex_kodiak_code + "\n" + target, 1)

# Update renderCharacterComposite to check isRexLv50 and isKodiakLv50
comp_old = """  const activeGrid = lv50CustomGrid ?? character.pixelGrid;"""
comp_new = """  const isRexLv50 = character.id === 'char_15_emerald_drake' && level >= 50;
  const isKodiakLv50 = character.id === 'char_16_arctic_ursine' && level >= 50;
  const lv50CustomGrid = isRexLv50 ? REX_LV50_GRID : isKodiakLv50 ? KODIAK_LV50_GRID : null;
  const baseLv50Palette = isRexLv50 ? REX_LV50_PALETTE : isKodiakLv50 ? KODIAK_LV50_PALETTE : null;
  const lv50CustomPalette = baseLv50Palette
    ? variant === 'cousin'
      ? isRexLv50
        ? REX_LV50_PALETTE
        : KODIAK_LV50_PALETTE
      : baseLv50Palette
    : null;
  const effectiveAnatomy: CharacterAnatomy = isRexLv50
    ? { ...anatomy, headRow: 2, eyeRow: 4, shoulderRow: 11, chestRow: 13, waistRow: 15, feetRow: 27, hatTipRow: 1 }
    : isKodiakLv50
    ? { ...anatomy, headRow: 2, eyeRow: 4, shoulderRow: 9, chestRow: 11, waistRow: 13, feetRow: 20, hatTipRow: 2 }
    : anatomy;

  const activeGrid = lv50CustomGrid ?? character.pixelGrid;"""

if comp_old in code:
    code = code.replace(comp_old, comp_new, 1)

with open("src/utils/spriteRenderer.ts", "w") as f:
    f.write(code)

print("spriteRenderer.ts updated with Lv50 custom grids for Rexy and Kodiak!")
