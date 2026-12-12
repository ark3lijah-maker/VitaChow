export type BackPackStyle = 'cape' | 'scarf' | 'fins' | 'pack' | 'poncho' | 'mantle';
export type ShoulderStyle = 'pauldron' | 'mantle' | 'fur' | 'leaf' | 'tech' | 'wraps' | 'spikes';
export type HeadUpgradeStyle =
  | 'wizard_crest'
  | 'tiara'
  | 'imperial_crown'
  | 'circlet'
  | 'visor_crest'
  | 'helm_trim'
  | 'leaf_crown'
  | 'oni_crest'
  | 'between_ears'
  | 'ear_bands'
  | 'mech_vfin'
  | 'paladin_plume'
  | 'jarl_horns'
  | 'dragon_horns'
  | 'lotus_bloom'
  | 'ranger_feather'
  | 'champ_band'
  | 'chrono_gear'
  | 'kabuto_moon'
  | 'valkyrie_wings'
  | 'antlers'
  | 'star_tiara'
  | 'ace_goggles'
  | 'jade_crest'
  | 'laurel_crown';

export type WeaponVisualStyle =
  | 'flame_staff'
  | 'trident'
  | 'royal_scepter'
  | 'rapier'
  | 'prism_blade'
  | 'forge_hammer'
  | 'emerald_bow'
  | 'katana'
  | 'ice_spear'
  | 'twin_daggers'
  | 'oak_club'
  | 'plasma_sword'
  | 'holy_blade'
  | 'warhammer'
  | 'dragon_orb'
  | 'frost_shield'
  | 'lotus_staff'
  | 'rune_axe'
  | 'power_gloves'
  | 'cutlass'
  | 'chrono_staff'
  | 'prayer_staff'
  | 'oak_staff'
  | 'star_tome'
  | 'aero_blade'
  | 'ice_axe'
  | 'scimitar'
  | 'sentinel_blade';

export type AscensionBackStyle =
  | 'feathered_wings'
  | 'flame_wings'
  | 'wave_fins'
  | 'prism_trails'
  | 'mech_thrusters'
  | 'leaf_wings'
  | 'crescent_arcs'
  | 'dragon_wings'
  | 'frost_wings'
  | 'solar_fronds'
  | 'runic_sigil'
  | 'jet_foils'
  | 'solar_mandala'
  | 'forge_sparks'
  | 'aurora_wings';

export interface CharacterUpgradeProfile {
  armorDark: string;
  armorMid: string;
  armorBright: string;
  capeDark: string;
  capeMid: string;
  capeTrim: string;
  glowCore: string;
  glowEdge: string;
  backStyle: BackPackStyle;
  shoulderStyle: ShoulderStyle;
  headUpgrade: HeadUpgradeStyle;
  weaponStyle: WeaponVisualStyle;
  ascensionStyle: AscensionBackStyle;
}

export const CHARACTER_UPGRADE_PROFILES: Record<string, CharacterUpgradeProfile> = {
  char_01_ember_witch: {
    armorDark: '#3B0764', armorMid: '#F97316', armorBright: '#FEF08A',
    capeDark: '#4C1D95', capeMid: '#7E22CE', capeTrim: '#F59E0B',
    glowCore: '#FEF08A', glowEdge: '#F97316',
    backStyle: 'mantle', shoulderStyle: 'mantle', headUpgrade: 'wizard_crest',
    weaponStyle: 'flame_staff', ascensionStyle: 'flame_wings',
  },
  char_02_coral_diver: {
    armorDark: '#0C4A6E', armorMid: '#F59E0B', armorBright: '#FEF08A',
    capeDark: '#0369A1', capeMid: '#0EA5E9', capeTrim: '#BAE6FD',
    glowCore: '#E0F2FE', glowEdge: '#38BDF8',
    backStyle: 'pack', shoulderStyle: 'pauldron', headUpgrade: 'helm_trim',
    weaponStyle: 'trident', ascensionStyle: 'wave_fins',
  },
  char_03_sun_paladin: {
    armorDark: '#78350F', armorMid: '#FBBF24', armorBright: '#FEF9C3',
    capeDark: '#991B1B', capeMid: '#DC2626', capeTrim: '#FDE047',
    glowCore: '#FEF9C3', glowEdge: '#F59E0B',
    backStyle: 'cape', shoulderStyle: 'pauldron', headUpgrade: 'paladin_plume',
    weaponStyle: 'holy_blade', ascensionStyle: 'feathered_wings',
  },
  char_04_bento_chef: {
    armorDark: '#334155', armorMid: '#F8FAFC', armorBright: '#FFFFFF',
    capeDark: '#991B1B', capeMid: '#DC2626', capeTrim: '#FACC15',
    glowCore: '#FEF08A', glowEdge: '#EF4444',
    backStyle: 'pack', shoulderStyle: 'wraps', headUpgrade: 'imperial_crown',
    weaponStyle: 'royal_scepter', ascensionStyle: 'prism_trails',
  },
  char_05_neon_skater: {
    armorDark: '#1E293B', armorMid: '#22C55E', armorBright: '#BBF7D0',
    capeDark: '#0F766E', capeMid: '#14B8A6', capeTrim: '#F97316',
    glowCore: '#FEF08A', glowEdge: '#22C55E',
    backStyle: 'pack', shoulderStyle: 'tech', headUpgrade: 'visor_crest',
    weaponStyle: 'aero_blade', ascensionStyle: 'prism_trails',
  },
  char_06_mushroom_druid: {
    armorDark: '#14532D', armorMid: '#84CC16', armorBright: '#ECFCCB',
    capeDark: '#7F1D1D', capeMid: '#DC2626', capeTrim: '#FEF3C7',
    glowCore: '#ECFCCB', glowEdge: '#4ADE80',
    backStyle: 'poncho', shoulderStyle: 'leaf', headUpgrade: 'antlers',
    weaponStyle: 'oak_staff', ascensionStyle: 'leaf_wings',
  },
  char_07_clockwork_tinker: {
    armorDark: '#451A03', armorMid: '#F59E0B', armorBright: '#FEF08A',
    capeDark: '#78350F', capeMid: '#B45309', capeTrim: '#38BDF8',
    glowCore: '#BAE6FD', glowEdge: '#F59E0B',
    backStyle: 'pack', shoulderStyle: 'tech', headUpgrade: 'chrono_gear',
    weaponStyle: 'forge_hammer', ascensionStyle: 'jet_foils',
  },
  char_08_phantom_duelist: {
    armorDark: '#1E1B4B', armorMid: '#A855F7', armorBright: '#F3E8FF',
    capeDark: '#0F172A', capeMid: '#312E81', capeTrim: '#FACC15',
    glowCore: '#FEF08A', glowEdge: '#EC4899',
    backStyle: 'cape', shoulderStyle: 'mantle', headUpgrade: 'ranger_feather',
    weaponStyle: 'rapier', ascensionStyle: 'crescent_arcs',
  },
  char_09_bamboo_panda: {
    armorDark: '#14532D', armorMid: '#22C55E', armorBright: '#DCFCE7',
    capeDark: '#166534', capeMid: '#15803D', capeTrim: '#86EFAC',
    glowCore: '#DCFCE7', glowEdge: '#4ADE80',
    backStyle: 'mantle', shoulderStyle: 'fur', headUpgrade: 'between_ears',
    weaponStyle: 'oak_club', ascensionStyle: 'leaf_wings',
  },
  char_10_citrus_ranger: {
    armorDark: '#365314', armorMid: '#F97316', armorBright: '#FED7AA',
    capeDark: '#14532D', capeMid: '#16A34A', capeTrim: '#FACC15',
    glowCore: '#FEF08A', glowEdge: '#84CC16',
    backStyle: 'cape', shoulderStyle: 'leaf', headUpgrade: 'ranger_feather',
    weaponStyle: 'emerald_bow', ascensionStyle: 'solar_fronds',
  },
  char_11_thunder_jarl: {
    armorDark: '#1E293B', armorMid: '#94A3B8', armorBright: '#F8FAFC',
    capeDark: '#7C2D12', capeMid: '#EA580C', capeTrim: '#FACC15',
    glowCore: '#E0F2FE', glowEdge: '#38BDF8',
    backStyle: 'mantle', shoulderStyle: 'fur', headUpgrade: 'jarl_horns',
    weaponStyle: 'rune_axe', ascensionStyle: 'forge_sparks',
  },
  char_12_cyber_medic: {
    armorDark: '#0F172A', armorMid: '#38BDF8', armorBright: '#E0F2FE',
    capeDark: '#0891B2', capeMid: '#06B6D4', capeTrim: '#F43F5E',
    glowCore: '#FFFFFF', glowEdge: '#22D3EE',
    backStyle: 'pack', shoulderStyle: 'tech', headUpgrade: 'mech_vfin',
    weaponStyle: 'prism_blade', ascensionStyle: 'mech_thrusters',
  },
  char_13_honey_bee: {
    armorDark: '#451A03', armorMid: '#FACC15', armorBright: '#FEF9C3',
    capeDark: '#78350F', capeMid: '#EAB308', capeTrim: '#FFFFFF',
    glowCore: '#FFFFFF', glowEdge: '#FACC15',
    backStyle: 'fins', shoulderStyle: 'wraps', headUpgrade: 'ear_bands',
    weaponStyle: 'royal_scepter', ascensionStyle: 'feathered_wings',
  },
  char_14_desert_falconer: {
    armorDark: '#78350F', armorMid: '#F59E0B', armorBright: '#FEF08A',
    capeDark: '#991B1B', capeMid: '#DC2626', capeTrim: '#FDE047',
    glowCore: '#FEF08A', glowEdge: '#F97316',
    backStyle: 'scarf', shoulderStyle: 'pauldron', headUpgrade: 'circlet',
    weaponStyle: 'scimitar', ascensionStyle: 'feathered_wings',
  },
  char_15_koi_samurai: {
    armorDark: '#881337', armorMid: '#FBBF24', armorBright: '#FEF3C7',
    capeDark: '#1E3A8A', capeMid: '#F43F5E', capeTrim: '#FDE047',
    glowCore: '#FFE4E6', glowEdge: '#FB7185',
    backStyle: 'scarf', shoulderStyle: 'pauldron', headUpgrade: 'kabuto_moon',
    weaponStyle: 'katana', ascensionStyle: 'crescent_arcs',
  },
  char_16_cloud_monk: {
    armorDark: '#9A3412', armorMid: '#FBBF24', armorBright: '#FEF9C3',
    capeDark: '#991B1B', capeMid: '#DC2626', capeTrim: '#FDE047',
    glowCore: '#FEF08A', glowEdge: '#F97316',
    backStyle: 'scarf', shoulderStyle: 'wraps', headUpgrade: 'circlet',
    weaponStyle: 'prayer_staff', ascensionStyle: 'solar_mandala',
  },
  char_17_alpine_yeti: {
    armorDark: '#0369A1', armorMid: '#7DD3FC', armorBright: '#F0F9FF',
    capeDark: '#075985', capeMid: '#0EA5E9', capeTrim: '#E0F2FE',
    glowCore: '#FFFFFF', glowEdge: '#38BDF8',
    backStyle: 'mantle', shoulderStyle: 'fur', headUpgrade: 'between_ears',
    weaponStyle: 'frost_shield', ascensionStyle: 'frost_wings',
  },
  char_18_rose_bard: {
    armorDark: '#4C0519', armorMid: '#FB7185', armorBright: '#FFE4E6',
    capeDark: '#881337', capeMid: '#E11D48', capeTrim: '#FDE047',
    glowCore: '#FEF08A', glowEdge: '#F43F5E',
    backStyle: 'cape', shoulderStyle: 'mantle', headUpgrade: 'ranger_feather',
    weaponStyle: 'rapier', ascensionStyle: 'prism_trails',
  },
  char_19_canyon_sheriff: {
    armorDark: '#451A03', armorMid: '#F59E0B', armorBright: '#FEF08A',
    capeDark: '#78350F', capeMid: '#B45309', capeTrim: '#DC2626',
    glowCore: '#FEF08A', glowEdge: '#F59E0B',
    backStyle: 'poncho', shoulderStyle: 'pauldron', headUpgrade: 'helm_trim',
    weaponStyle: 'cutlass', ascensionStyle: 'solar_fronds',
  },
  char_20_shadow_fox: {
    armorDark: '#7F1D1D', armorMid: '#F8FAFC', armorBright: '#FFFFFF',
    capeDark: '#991B1B', capeMid: '#DC2626', capeTrim: '#FACC15',
    glowCore: '#FEF08A', glowEdge: '#EF4444',
    backStyle: 'scarf', shoulderStyle: 'wraps', headUpgrade: 'ear_bands',
    weaponStyle: 'twin_daggers', ascensionStyle: 'crescent_arcs',
  },
  char_21_lava_forge: {
    armorDark: '#1C1917', armorMid: '#F97316', armorBright: '#FEF08A',
    capeDark: '#44403C', capeMid: '#EA580C', capeTrim: '#FACC15',
    glowCore: '#FEF08A', glowEdge: '#EF4444',
    backStyle: 'pack', shoulderStyle: 'spikes', headUpgrade: 'helm_trim',
    weaponStyle: 'warhammer', ascensionStyle: 'forge_sparks',
  },
  char_22_astro_cat: {
    armorDark: '#0369A1', armorMid: '#38BDF8', armorBright: '#E0F2FE',
    capeDark: '#C2410C', capeMid: '#F97316', capeTrim: '#FFFFFF',
    glowCore: '#FFFFFF', glowEdge: '#38BDF8',
    backStyle: 'pack', shoulderStyle: 'tech', headUpgrade: 'visor_crest',
    weaponStyle: 'plasma_sword', ascensionStyle: 'jet_foils',
  },
  char_23_cactus_amigo: {
    armorDark: '#14532D', armorMid: '#4ADE80', armorBright: '#DCFCE7',
    capeDark: '#BE123C', capeMid: '#F43F5E', capeTrim: '#FACC15',
    glowCore: '#FEF08A', glowEdge: '#22C55E',
    backStyle: 'poncho', shoulderStyle: 'leaf', headUpgrade: 'lotus_bloom',
    weaponStyle: 'lotus_staff', ascensionStyle: 'solar_fronds',
  },
  char_24_star_mage: {
    armorDark: '#1E1B4B', armorMid: '#818CF8', armorBright: '#E0E7FF',
    capeDark: '#312E81', capeMid: '#4F46E5', capeTrim: '#FDE047',
    glowCore: '#FEF08A', glowEdge: '#A5B4FC',
    backStyle: 'cape', shoulderStyle: 'mantle', headUpgrade: 'star_tiara',
    weaponStyle: 'star_tome', ascensionStyle: 'runic_sigil',
  },
  char_25_shark_swimmer: {
    armorDark: '#1E293B', armorMid: '#38BDF8', armorBright: '#E0F2FE',
    capeDark: '#0369A1', capeMid: '#0EA5E9', capeTrim: '#FFFFFF',
    glowCore: '#E0F2FE', glowEdge: '#38BDF8',
    backStyle: 'fins', shoulderStyle: 'wraps', headUpgrade: 'tiara',
    weaponStyle: 'trident', ascensionStyle: 'wave_fins',
  },
  char_26_lantern_ghost: {
    armorDark: '#0F766E', armorMid: '#5EEAD4', armorBright: '#ECFEFF',
    capeDark: '#134E4A', capeMid: '#14B8A6', capeTrim: '#FDE047',
    glowCore: '#FEF08A', glowEdge: '#2DD4BF',
    backStyle: 'cape', shoulderStyle: 'mantle', headUpgrade: 'circlet',
    weaponStyle: 'chrono_staff', ascensionStyle: 'crescent_arcs',
  },
  char_27_emerald_dragon: {
    armorDark: '#14532D', armorMid: '#FACC15', armorBright: '#FEF08A',
    capeDark: '#15803D', capeMid: '#22C55E', capeTrim: '#FDE047',
    glowCore: '#DCFCE7', glowEdge: '#4ADE80',
    backStyle: 'fins', shoulderStyle: 'spikes', headUpgrade: 'dragon_horns',
    weaponStyle: 'dragon_orb', ascensionStyle: 'dragon_wings',
  },
  char_28_penguin_knight: {
    armorDark: '#0F172A', armorMid: '#38BDF8', armorBright: '#FFFFFF',
    capeDark: '#1E293B', capeMid: '#0284C7', capeTrim: '#FACC15',
    glowCore: '#E0F2FE', glowEdge: '#38BDF8',
    backStyle: 'cape', shoulderStyle: 'fur', headUpgrade: 'imperial_crown',
    weaponStyle: 'ice_spear', ascensionStyle: 'frost_wings',
  },
  char_29_robot_bmo: {
    armorDark: '#0F766E', armorMid: '#5EEAD4', armorBright: '#ECFEFF',
    capeDark: '#115E59', capeMid: '#14B8A6', capeTrim: '#FACC15',
    glowCore: '#FEF08A', glowEdge: '#2DD4BF',
    backStyle: 'pack', shoulderStyle: 'tech', headUpgrade: 'mech_vfin',
    weaponStyle: 'plasma_sword', ascensionStyle: 'mech_thrusters',
  },
  char_30_frog_prince: {
    armorDark: '#365314', armorMid: '#A3E635', armorBright: '#ECFCCB',
    capeDark: '#581C87', capeMid: '#9333EA', capeTrim: '#FACC15',
    glowCore: '#FEF08A', glowEdge: '#84CC16',
    backStyle: 'cape', shoulderStyle: 'leaf', headUpgrade: 'imperial_crown',
    weaponStyle: 'royal_scepter', ascensionStyle: 'leaf_wings',
  },
  char_31_phoenix_valkyrie: {
    armorDark: '#7F1D1D', armorMid: '#FACC15', armorBright: '#FEF08A',
    capeDark: '#991B1B', capeMid: '#EF4444', capeTrim: '#FDE047',
    glowCore: '#FFFFFF', glowEdge: '#F97316',
    backStyle: 'cape', shoulderStyle: 'pauldron', headUpgrade: 'valkyrie_wings',
    weaponStyle: 'flame_staff', ascensionStyle: 'flame_wings',
  },
  char_32_owl_sage: {
    armorDark: '#451A03', armorMid: '#F59E0B', armorBright: '#FEF3C7',
    capeDark: '#7F1D1D', capeMid: '#92400E', capeTrim: '#FDE047',
    glowCore: '#FEF3C7', glowEdge: '#F59E0B',
    backStyle: 'cape', shoulderStyle: 'mantle', headUpgrade: 'laurel_crown',
    weaponStyle: 'star_tome', ascensionStyle: 'feathered_wings',
  },
  char_33_slime_hero: {
    armorDark: '#0E7490', armorMid: '#94A3B8', armorBright: '#F8FAFC',
    capeDark: '#0369A1', capeMid: '#06B6D4', capeTrim: '#FFFFFF',
    glowCore: '#ECFEFF', glowEdge: '#22D3EE',
    backStyle: 'cape', shoulderStyle: 'pauldron', headUpgrade: 'helm_trim',
    weaponStyle: 'holy_blade', ascensionStyle: 'wave_fins',
  },
  char_34_sunflower_sprite: {
    armorDark: '#14532D', armorMid: '#FACC15', armorBright: '#FEF08A',
    capeDark: '#166534', capeMid: '#22C55E', capeTrim: '#FDE047',
    glowCore: '#FEF08A', glowEdge: '#4ADE80',
    backStyle: 'poncho', shoulderStyle: 'leaf', headUpgrade: 'leaf_crown',
    weaponStyle: 'oak_staff', ascensionStyle: 'solar_fronds',
  },
  char_35_vitachow_champion: {
    armorDark: '#065F46', armorMid: '#F59E0B', armorBright: '#FEF08A',
    capeDark: '#064E3B', capeMid: '#10B981', capeTrim: '#FBBF24',
    glowCore: '#FEF08A', glowEdge: '#34D399',
    backStyle: 'cape', shoulderStyle: 'pauldron', headUpgrade: 'laurel_crown',
    weaponStyle: 'sentinel_blade', ascensionStyle: 'aurora_wings',
  },
  char_36_celestial_wolf: {
    armorDark: '#1E3A8A', armorMid: '#94A3B8', armorBright: '#F1F5F9',
    capeDark: '#0F172A', capeMid: '#1D4ED8', capeTrim: '#38BDF8',
    glowCore: '#E0F2FE', glowEdge: '#38BDF8',
    backStyle: 'cape', shoulderStyle: 'fur', headUpgrade: 'between_ears',
    weaponStyle: 'holy_blade', ascensionStyle: 'crescent_arcs',
  },
  char_37_thunder_tiger: {
    armorDark: '#78350F', armorMid: '#FACC15', armorBright: '#FEF08A',
    capeDark: '#1E293B', capeMid: '#D97706', capeTrim: '#38BDF8',
    glowCore: '#FFFFFF', glowEdge: '#38BDF8',
    backStyle: 'scarf', shoulderStyle: 'spikes', headUpgrade: 'oni_crest',
    weaponStyle: 'rune_axe', ascensionStyle: 'forge_sparks',
  },
  char_38_jade_kirin: {
    armorDark: '#064E3B', armorMid: '#FBBF24', armorBright: '#FEF3C7',
    capeDark: '#065F46', capeMid: '#10B981', capeTrim: '#FDE047',
    glowCore: '#ECFDF5', glowEdge: '#34D399',
    backStyle: 'mantle', shoulderStyle: 'leaf', headUpgrade: 'antlers',
    weaponStyle: 'lotus_staff', ascensionStyle: 'solar_fronds',
  },
  char_39_eclipse_panther: {
    armorDark: '#312E81', armorMid: '#A855F7', armorBright: '#F3E8FF',
    capeDark: '#0F172A', capeMid: '#4C1D95', capeTrim: '#C084FC',
    glowCore: '#F3E8FF', glowEdge: '#A855F7',
    backStyle: 'scarf', shoulderStyle: 'spikes', headUpgrade: 'ear_bands',
    weaponStyle: 'twin_daggers', ascensionStyle: 'crescent_arcs',
  },
  char_40_sunfire_griffin: {
    armorDark: '#991B1B', armorMid: '#F59E0B', armorBright: '#FEF08A',
    capeDark: '#7F1D1D', capeMid: '#DC2626', capeTrim: '#FDE047',
    glowCore: '#FFFFFF', glowEdge: '#F97316',
    backStyle: 'cape', shoulderStyle: 'pauldron', headUpgrade: 'valkyrie_wings',
    weaponStyle: 'flame_staff', ascensionStyle: 'flame_wings',
  },
  char_41_abyssal_leviathan: {
    armorDark: '#0C4A6E', armorMid: '#38BDF8', armorBright: '#E0F2FE',
    capeDark: '#164E63', capeMid: '#0284C7', capeTrim: '#FACC15',
    glowCore: '#FFFFFF', glowEdge: '#22D3EE',
    backStyle: 'fins', shoulderStyle: 'pauldron', headUpgrade: 'tiara',
    weaponStyle: 'trident', ascensionStyle: 'wave_fins',
  },
  char_42_aurora_stag: {
    armorDark: '#1E3A8A', armorMid: '#BAE6FD', armorBright: '#FFFFFF',
    capeDark: '#312E81', capeMid: '#38BDF8', capeTrim: '#F472B6',
    glowCore: '#FFFFFF', glowEdge: '#F472B6',
    backStyle: 'mantle', shoulderStyle: 'leaf', headUpgrade: 'antlers',
    weaponStyle: 'chrono_staff', ascensionStyle: 'aurora_wings',
  },
};
