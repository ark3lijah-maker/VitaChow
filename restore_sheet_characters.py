import re

with open("src/data/charactersSpec.ts", "r") as f:
    spec = f.read()

# Let's define SHEET_CHARACTERS as origin: 'sheet' with sheetRow and sheetCol for characters 1 to 21.
# Names and roles for 1 to 21:
sheet_chars_data = [
    (1, "Alder Pyre", "Crimson Arcanist", 0, 0),
    (2, "Nerissa Vale", "Tide Weaver", 0, 1),
    (3, "Rosalind Crest", "Rose Regent", 0, 2),
    (4, "Clara Solis", "Amber Duelist", 0, 3),
    (5, "Zak Laser", "Optic Hero", 0, 4),
    (6, "Bram Forge", "Iron Rigger", 0, 5),
    (7, "Sylas Thorne", "Sylvan Archer", 0, 6),
    (8, "Kuro Kage", "Dusk Shinobi", 1, 0),
    (9, "Pip Frost", "Glacier Cub", 1, 1),
    (10, "Barnaby Hop", "Crimson Hare", 1, 2),
    (11, "Grizz Stone", "Grizzly Warden", 1, 3),
    (12, "Unit 734", "Void Cyberknight", 1, 4),
    (13, "Sir Tristan", "Cobalt Paladin", 1, 5),
    (14, "Torin Redbeard", "Forge Berserker", 1, 6),
    (15, "Rexy Scale", "Emerald Drake", 2, 0),
    (16, "Kodiak Snow", "Arctic Ursine", 2, 1),
    (17, "Prickle Bloom", "Bloom Warden", 2, 2),
    (18, "Rowan Fletcher", "Woodland Hunter", 2, 3),
    (19, "Valdemar Gold", "Auric Thane", 2, 4),
    (20, "Rocco Fist", "Iron Pugilist", 2, 5),
    (21, "Captain Coral", "Storm Corsair", 2, 6),
]

sheet_code_lines = [
    "// 21 Classic Sheet Characters (Characters 1 - 21) from IMG_3138",
    "export const SHEET_CHARACTERS: CharacterAvatarSpec[] = ["
]

for idx, name, role, row, col in sheet_chars_data:
    id_str = f"char_{idx:02d}_{role.lower().replace(' ', '_')}"
    titles = ["Novice", "Adept", "Veteran", "Expert", "Master", "Champion", "Hero", "Legend", "Mythic", "Sovereign"]
    upgrades = ["Bronze trim", "Silver guard", "Gold plates", "Spark aura", "War harness", "Royal cape", "Halo ring", "Crown", "Wings", "Apex crest"]
    sheet_code_lines.append(f"""  {{
    id: '{id_str}',
    index: {idx},
    name: '{name}',
    role: '{role}',
    origin: 'sheet',
    sheetRow: {row},
    sheetCol: {col},
    primaryColor: '#3B82F6',
    accentColor: '#F59E0B',
    baseDesignNotes: '{name} — classic sheet sprite character.',
    progressionStages: buildStages(
      ['Novice', 'Adept', 'Veteran', 'Expert', 'Master', 'Champion', 'Hero', 'Legend', 'Mythic', 'Sovereign'],
      ['Bronze trim', 'Silver guard', 'Gold plates', 'Spark aura', 'War harness', 'Royal cape', 'Halo ring', 'Crown', 'Wings', 'Apex crest'],
      ['#3B82F6', '#F59E0B', '#FDE047']
    ),
  }},""")

sheet_code_lines.append("];")

# Find where SHEET_CHARACTERS is defined in charactersSpec.ts
sp = spec.find("const HANDCRAFTED_CHAR_DEFS:")
if sp == -1:
    sp = spec.find("export const SHEET_CHARACTERS")

ep = spec.find("const ORIGINAL_CHAR_DEFS:")

if sp == -1 or ep == -1:
    print("Could not find markers in charactersSpec.ts")
    exit(1)

new_spec = spec[:sp] + "\n".join(sheet_code_lines) + "\n\n" + spec[ep:]

with open("src/data/charactersSpec.ts", "w") as f:
    f.write(new_spec)

print("Restored SHEET_CHARACTERS to origin: 'sheet'!")
