// Playable Warden classes, starter decks, passives, and Signature Arts

export const WARDENS = {
  rowan: {
    id: 'rowan',
    name: 'Rowan',
    title: 'The Galewarden',
    archetype: 'Wind, Push & Steel',
    color: '#3f7d65',
    accent: '#9bd1b5',
    maxHp: 24,
    baseEnergy: 3,
    baseSteps: 1,
    handSize: 5,
    unlockText: 'Unlocked from the start',
    passiveName: 'Tailwind Momentum',
    passiveDesc: 'Your first Push each turn deals +1 bonus collision damage.',
    signatureName: 'Tempest Surge',
    signatureDesc: 'Push every enemy within 2 tiles away by 2 tiles and gain +1 Flow.',
    starterCharm: 'gale_feather',
    starterDeck: [
      'hearth_slash',
      'hearth_slash',
      'hearth_slash',
      'iron_guard',
      'iron_guard',
      'shield_bash',
      'shield_bash',
      'gale_strike',
      'vaulting_leap',
      'tacticians_eye',
    ],
  },
  lyra: {
    id: 'lyra',
    name: 'Lyra',
    title: 'The Emberkeeper',
    archetype: 'Ember, Burn & Terrain Ignition',
    color: '#b4552d',
    accent: '#f0b673',
    maxHp: 22,
    baseEnergy: 3,
    baseSteps: 1,
    handSize: 5,
    unlockText: 'Defeat the Act I Boss or reach 50 Mastery XP',
    passiveName: 'Kindled Spark',
    passiveDesc: 'The first tile ignited each turn restores +1 Energy.',
    signatureName: 'Sunburst',
    signatureDesc: 'Detonate all Fire tiles and Burning foes for 4 damage to adjacent enemies.',
    starterCharm: 'cinder_brooch',
    starterDeck: [
      'hearth_slash',
      'hearth_slash',
      'iron_guard',
      'iron_guard',
      'cinder_dart',
      'cinder_dart',
      'ember_step',
      'forge_hammer',
      'wildfire_seed',
      'hearth_mending',
    ],
  },
  bram: {
    id: 'bram',
    name: 'Bram',
    title: 'The Rootshaper',
    archetype: 'Boulders, Brambles & Bastion',
    color: '#5a7043',
    accent: '#c4d89d',
    maxHp: 28,
    baseEnergy: 3,
    baseSteps: 1,
    handSize: 5,
    unlockText: 'Win a full run or reach 150 Mastery XP',
    passiveName: 'Stonecraft',
    passiveDesc: 'Whenever you create a Boulder, Bramble, or Forest tile, gain +2 Shield.',
    signatureName: 'Earthen Slam',
    signatureDesc: 'Pull all enemies 1 tile toward the nearest Boulder or edge; foes beside Boulders take 4 damage.',
    starterCharm: 'moss_cloak',
    starterDeck: [
      'hearth_slash',
      'hearth_slash',
      'iron_guard',
      'iron_guard',
      'iron_guard',
      'raise_boulder',
      'grow_bramble',
      'vine_snare',
      'shield_bash',
      'stone_shatter',
    ],
  },
};

export const WARDEN_ORDER = ['rowan', 'lyra', 'bram'];

export function getWarden(id) {
  return WARDENS[id] || WARDENS.rowan;
}

export function isWardenUnlocked(id, profile) {
  if (id === 'rowan') return true;
  if (!profile) return false;
  if (Array.isArray(profile.unlockedWardens) && profile.unlockedWardens.includes(id)) return true;
  if (id === 'lyra' && (profile.masteryXp >= 50 || profile.act1Cleared)) return true;
  if (id === 'bram' && (profile.masteryXp >= 150 || profile.runsWon >= 1)) return true;
  return false;
}
