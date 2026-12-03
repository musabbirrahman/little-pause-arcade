// 24 build-defining Charms (Relics)

export const CHARM_DEFS = {
  pebble_of_echoes: {
    id: 'pebble_of_echoes',
    name: 'Pebble of Echoes',
    rarity: 'common',
    icon: '🪨',
    desc: 'Every 4th card you play in a battle grants +1 Energy.',
  },
  lantern_oil: {
    id: 'lantern_oil',
    name: 'Lantern Oil',
    rarity: 'common',
    icon: '🪔',
    desc: 'Start every battle with +1 Energy on Turn 1.',
  },
  windchime: {
    id: 'windchime',
    name: 'Silver Windchime',
    rarity: 'common',
    icon: '🎐',
    desc: 'Every Push deals +1 direct collision damage.',
  },
  cinder_brooch: {
    id: 'cinder_brooch',
    name: 'Cinder Brooch',
    rarity: 'common',
    icon: '🔥',
    desc: 'Burn stacks deal +1 extra damage per turn.',
  },
  bramble_crown: {
    id: 'bramble_crown',
    name: 'Bramble Crown',
    rarity: 'uncommon',
    icon: '🌿',
    desc: 'Bramble tiles deal +2 extra damage to enemies pushed into them.',
  },
  sundial_shard: {
    id: 'sundial_shard',
    name: 'Sundial Shard',
    rarity: 'uncommon',
    icon: '⏳',
    desc: 'Start every battle with +4 Shield.',
  },
  dewdrop_vial: {
    id: 'dewdrop_vial',
    name: 'Dewdrop Vial',
    rarity: 'common',
    icon: '💧',
    desc: 'Heal +3 HP after winning any battle.',
  },
  iron_stirrup: {
    id: 'iron_stirrup',
    name: 'Iron Stirrup',
    rarity: 'common',
    icon: '🥾',
    desc: 'Moving onto a new tile grants +2 Shield.',
  },
  gilded_acorn: {
    id: 'gilded_acorn',
    name: 'Gilded Acorn',
    rarity: 'common',
    icon: '🌰',
    desc: 'Earn +35% more Sun-Shards from victories.',
  },
  mirror_prism: {
    id: 'mirror_prism',
    name: 'Mirror Prism',
    rarity: 'boss',
    icon: '🔮',
    desc: 'At the start of Turn 1, draw +2 extra cards.',
  },
  moss_cloak: {
    id: 'moss_cloak',
    name: 'Moss Cloak',
    rarity: 'common',
    icon: '🧥',
    desc: 'Standing on Forest or Highground grants +2 Shield at turn end.',
  },
  hearthstone_core: {
    id: 'hearthstone_core',
    name: 'Hearthstone Core',
    rarity: 'boss',
    icon: '🧡',
    desc: 'Hearths gain +1 Armor (absorb 1 damage per battle) and +2 Max Valley Flame.',
  },
  thorn_gauntlet: {
    id: 'thorn_gauntlet',
    name: 'Thorn Gauntlet',
    rarity: 'uncommon',
    icon: '🥊',
    desc: 'Adjacent melee attacks deal +1 damage.',
  },
  gale_feather: {
    id: 'gale_feather',
    name: 'Gale Feather',
    rarity: 'common',
    icon: '🪶',
    desc: 'Your first Free Step each battle grants +1 Flow.',
  },
  amber_lens: {
    id: 'amber_lens',
    name: 'Amber Lens',
    rarity: 'uncommon',
    icon: '🟡',
    desc: 'Ranged line cards deal +1 damage.',
  },
  carved_owl: {
    id: 'carved_owl',
    name: 'Carved Owl',
    rarity: 'uncommon',
    icon: '🦉',
    desc: 'Start each turn with +1 extra Free Step on Turn 1.',
  },
  sunken_bell: {
    id: 'sunken_bell',
    name: 'Sunken Bell',
    rarity: 'uncommon',
    icon: '🔔',
    desc: 'Drowning an enemy in Water restores +2 HP and +1 Flow.',
  },
  ember_flask: {
    id: 'ember_flask',
    name: 'Ember Flask',
    rarity: 'uncommon',
    icon: '🧪',
    desc: 'Igniting a tile deals 1 damage to enemies on adjacent tiles.',
  },
  stone_heart: {
    id: 'stone_heart',
    name: 'Stone Heart',
    rarity: 'boss',
    icon: '🗿',
    desc: '+1 Base Energy every turn. Enemies gain +1 HP.',
  },
  sun_compass: {
    id: 'sun_compass',
    name: 'Sun Compass',
    rarity: 'uncommon',
    icon: '🧭',
    desc: 'Every Flow Tier grants +1 additional Shield when you end your turn.',
  },
  root_pendant: {
    id: 'root_pendant',
    name: 'Root Pendant',
    rarity: 'common',
    icon: '🪴',
    desc: 'Whenever a Boulder cracks or shatters, all enemies take 1 damage.',
  },
  frost_signet: {
    id: 'frost_signet',
    name: 'Frost Signet',
    rarity: 'uncommon',
    icon: '❄️',
    desc: 'Steam reactions (Fire + Water) deal +2 extra damage.',
  },
  travelers_boot: {
    id: 'travelers_boot',
    name: "Traveler's Boot",
    rarity: 'boss',
    icon: '👢',
    desc: 'Gain 2 Free Steps every turn instead of 1.',
  },
  crown_of_flow: {
    id: 'crown_of_flow',
    name: 'Crown of Flow',
    rarity: 'boss',
    icon: '👑',
    desc: 'Flow Tier starts at 1 each battle and Signature Art needs only 4 charges.',
  },
};

export const ALL_CHARM_IDS = Object.keys(CHARM_DEFS);
export const SHOP_CHARM_IDS = ALL_CHARM_IDS.filter((id) => CHARM_DEFS[id].rarity !== 'boss');
export const BOSS_CHARM_IDS = ALL_CHARM_IDS.filter((id) => CHARM_DEFS[id].rarity === 'boss');

export function getCharm(id) {
  return CHARM_DEFS[id];
}
