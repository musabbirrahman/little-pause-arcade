// 12 Woodland Events, 6 Daily Mutators, and 16 Achievements

export const EVENT_DEFS = [
  {
    id: 'moss_shrine',
    title: 'The Mossy Hearthstone',
    icon: '⛩️',
    text: 'An overgrown wayside shrine hums softly beneath dripping ferns. A dry lantern wick awaits.',
    choices: [
      {
        id: 'offer_hp',
        label: 'Warm the shrine with your own vigor (-4 HP)',
        detail: 'Gain a random Common/Uncommon Charm.',
        action: 'sacrifice_hp_for_charm',
        hpCost: 4,
      },
      {
        id: 'rest_shrine',
        label: 'Rest beside the warm stone',
        detail: 'Heal +6 HP.',
        action: 'heal_hp',
        amount: 6,
      },
      {
        id: 'leave',
        label: 'Bow respectfully and move on',
        detail: 'Gain +15 Sun-Shards.',
        action: 'gain_shards',
        amount: 15,
      },
    ],
  },
  {
    id: 'wandering_tinker',
    title: 'The Wandering Tinker',
    icon: '🛠️',
    text: 'A badger in brass goggles spreads folded blueprints across a tree stump. "Care to refine your steel?"',
    choices: [
      {
        id: 'upgrade_pay',
        label: 'Pay 35 Sun-Shards to hone a card',
        detail: 'Upgrade a random un-upgraded card in your deck.',
        action: 'upgrade_for_shards',
        cost: 35,
      },
      {
        id: 'remove_card',
        label: 'Trade away old weight (-20 Shards)',
        detail: 'Remove a starter card from your deck.',
        action: 'remove_starter_for_shards',
        cost: 20,
      },
      {
        id: 'chat',
        label: 'Share trail tea instead',
        detail: 'Gain +1 Valley Flame.',
        action: 'gain_flame',
        amount: 1,
      },
    ],
  },
  {
    id: 'ancient_oak',
    title: 'Whispering Hollow Oak',
    icon: '🌳',
    text: 'Golden sap drips into a hollow basin. Voices of past Wardens linger in the bark.',
    choices: [
      {
        id: 'drink_sap',
        label: 'Drink the golden sap',
        detail: 'Gain +3 Max HP and heal +3 HP.',
        action: 'max_hp',
        amount: 3,
      },
      {
        id: 'etch_bark',
        label: 'Carve a memory into the oak',
        detail: 'Upgrade 1 random card, lose 2 HP.',
        action: 'upgrade_for_hp',
        hpCost: 2,
      },
    ],
  },
  {
    id: 'lost_lantern',
    title: 'The Sunken Lantern',
    icon: '🏮',
    text: 'A brass lantern gleams beneath shallow pond reeds, guarded by nipping blight-crabs.',
    choices: [
      {
        id: 'reach_in',
        label: 'Reach deep into the cold water (-3 HP)',
        detail: 'Gain 45 Sun-Shards and +1 Valley Flame.',
        action: 'shards_and_flame_for_hp',
        hpCost: 3,
        shards: 45,
        flame: 1,
      },
      {
        id: 'skim',
        label: 'Skim floating coins from the surface',
        detail: 'Gain 20 Sun-Shards safely.',
        action: 'gain_shards',
        amount: 20,
      },
    ],
  },
  {
    id: 'whispering_brook',
    title: 'The Mirror Brook',
    icon: '💧',
    text: 'Crystal springwater reflects your satchel clearly, revealing which techniques truly fit your hand.',
    choices: [
      {
        id: 'duplicate',
        label: 'Reflect a treasured technique',
        detail: 'Duplicate a random non-starter card into your deck.',
        action: 'duplicate_card',
      },
      {
        id: 'cleanse',
        label: 'Wash away worn habits',
        detail: 'Remove a random starter card.',
        action: 'remove_starter_free',
      },
    ],
  },
  {
    id: 'ember_kiln',
    title: 'Abandoned Charcoal Kiln',
    icon: '🔥',
    text: 'Warm ash still glows inside the brick dome. A forgotten Ember card rests in a copper tube.',
    choices: [
      {
        id: 'take_ember',
        label: 'Claim the Ember scroll',
        detail: 'Add an upgraded Ember card to your deck.',
        action: 'gain_upgraded_archetype_card',
        archetype: 'ember',
      },
      {
        id: 'stoke_flame',
        label: 'Carry coals back to the Valley',
        detail: 'Restore +2 Valley Flame.',
        action: 'gain_flame',
        amount: 2,
      },
    ],
  },
  {
    id: 'wind_spire',
    title: 'Chime Ridge',
    icon: '🎐',
    text: 'Hundreds of reed windchimes sing across a breezy pass, quickening your footing.',
    choices: [
      {
        id: 'learn_gale',
        label: 'Study the wind currents',
        detail: 'Add an upgraded Gale card to your deck.',
        action: 'gain_upgraded_archetype_card',
        archetype: 'gale',
      },
      {
        id: 'take_chime',
        label: 'Pocket a loose silver chime (-25 Shards)',
        detail: 'Gain a random Charm.',
        action: 'buy_random_charm',
        cost: 25,
      },
    ],
  },
  {
    id: 'root_cache',
    title: 'Rootbound Cache',
    icon: '🪴',
    text: 'Thick cedar roots cradle an ironbound chest from an earlier expedition.',
    choices: [
      {
        id: 'pry_open',
        label: 'Pry the roots apart (-4 HP)',
        detail: 'Gain a Charm and 25 Sun-Shards.',
        action: 'charm_and_shards_for_hp',
        hpCost: 4,
        shards: 25,
      },
      {
        id: 'learn_root',
        label: 'Trace the living root runes',
        detail: 'Add an upgraded Root card to your deck.',
        action: 'gain_upgraded_archetype_card',
        archetype: 'root',
      },
    ],
  },
  {
    id: 'traveler_camp',
    title: 'Fellow Wardens at Dusk',
    icon: '⛺',
    text: 'Two tired scouts wave you over to share roasted chestnuts around a low fire.',
    choices: [
      {
        id: 'swap_stories',
        label: 'Trade battle stories',
        detail: 'Gain +15 Mastery XP & +25 Sun-Shards.',
        action: 'xp_and_shards',
        xp: 15,
        shards: 25,
      },
      {
        id: 'mend_gear',
        label: 'Patch your cloak and rest',
        detail: 'Heal +5 HP and +1 Valley Flame.',
        action: 'heal_and_flame',
        hp: 5,
        flame: 1,
      },
    ],
  },
  {
    id: 'sunflower_field',
    title: 'Sun-Petal Clearing',
    icon: '🌻',
    text: 'An unblighted pocket of sunflowers turns toward the sky. Peace settles in your chest.',
    choices: [
      {
        id: 'gather_seeds',
        label: 'Gather golden seeds',
        detail: 'Gain 30 Sun-Shards.',
        action: 'gain_shards',
        amount: 30,
      },
      {
        id: 'breathe',
        label: 'Breathe deeply and rest',
        detail: 'Full Heal +5 HP and upgrade 1 random card.',
        action: 'heal_and_upgrade',
        hp: 5,
      },
    ],
  },
  {
    id: 'stone_cairn',
    title: 'The Fallen Cairn',
    icon: '🪨',
    text: 'A stack of river stones marks a forgotten skirmish. Heavy energy lingers beneath.',
    choices: [
      {
        id: 'rebuild',
        label: 'Rebuild the cairn stone by stone',
        detail: 'Gain +2 Max HP and +1 Valley Flame.',
        action: 'max_hp_and_flame',
        hp: 2,
        flame: 1,
      },
      {
        id: 'claim_rare',
        label: 'Take the sealed rare scroll (-40 Shards)',
        detail: 'Add a random Rare card to your deck.',
        action: 'buy_rare_card',
        cost: 40,
      },
    ],
  },
  {
    id: 'tea_hermit',
    title: 'The Hermit Kettle',
    icon: '🍵',
    text: 'Steam rises from a kettle perched beside a mossy boulder. The hermit nods silently toward two cups.',
    choices: [
      {
        id: 'green_cup',
        label: 'Drink the Pine Needle cup',
        detail: 'Heal +8 HP.',
        action: 'heal_hp',
        amount: 8,
      },
      {
        id: 'amber_cup',
        label: 'Drink the Spiced Ember cup',
        detail: 'Upgrade 2 random cards (lose 4 HP).',
        action: 'upgrade_two_for_hp',
        hpCost: 4,
      },
    ],
  },
];

export const DAILY_MUTATORS = [
  {
    id: 'gale_season',
    name: 'Gale Season',
    icon: '🌬️',
    desc: 'Every Push pushes +1 tile farther.',
  },
  {
    id: 'wildfire_bloom',
    name: 'Wildfire Bloom',
    icon: '🔥',
    desc: 'Battles start with 3 extra Fire tiles and +1 Burn damage.',
  },
  {
    id: 'glass_blades',
    name: 'Glass Blades',
    icon: '⚔️',
    desc: 'All direct card damage and enemy attacks deal +1 damage.',
  },
  {
    id: 'twin_hearths',
    name: 'Twin Hearths',
    icon: '🏮',
    desc: 'Every battle spawns 2 Hearths, and you start with +1 Energy on Turn 1.',
  },
  {
    id: 'flow_frenzy',
    name: 'Flow Frenzy',
    icon: '✨',
    desc: 'Start every battle at Flow Tier 1 (x1.5 Combo)!',
  },
  {
    id: 'bramble_kingdom',
    name: 'Bramble Kingdom',
    icon: '🌿',
    desc: 'Boards spawn extra Brambles; Bramble damage increases by +1.',
  },
];

export const ACHIEVEMENTS = [
  { id: 'first_blood', name: 'First Spark', icon: '⚔️', desc: 'Win your very first battle.' },
  { id: 'domino_master', name: 'Domino Tactician', icon: '💥', desc: 'Trigger 3+ collision impacts in a single run.' },
  { id: 'river_warden', name: 'Into the Deep', icon: '🌊', desc: 'Drown 5 enemies in Water.' },
  { id: 'perfect_hearth', name: 'Untouched Flame', icon: '🏮', desc: 'Win a battle without any Hearth taking damage.' },
  { id: 'flow_max', name: 'Peak Flow', icon: '✨', desc: 'Reach Flow Tier 3 (x2.0) in combat.' },
  { id: 'act1_clear', name: 'Meadow Protector', icon: '🌱', desc: 'Defeat The Hollow Stag (Act I Boss).' },
  { id: 'act2_clear', name: 'Kiln Quencher', icon: '🔥', desc: 'Defeat The Kiln Golem (Act II Boss).' },
  { id: 'victory_first', name: 'Hearthkeeper', icon: '🏆', desc: 'Complete a full 3-Act run.' },
  { id: 'lyra_win', name: 'Ember Sovereign', icon: '🪔', desc: 'Win a run with Lyra, the Emberkeeper.' },
  { id: 'bram_win', name: 'Root Bastion', icon: '🌳', desc: 'Win a run with Bram, the Rootshaper.' },
  { id: 'charm_collector', name: 'Relic Hunter', icon: '🎒', desc: 'Hold 5 or more Charms in a single run.' },
  { id: 'daily_player', name: 'Daily Sentinel', icon: '📅', desc: 'Complete a Daily Seed Challenge.' },
  { id: 'blight_climber', name: 'Into the Blight', icon: '🌑', desc: 'Win a run at Blight Level 1 or higher.' },
  { id: 'blight_5', name: 'Lantern in the Storm', icon: '🌟', desc: 'Win a run at Blight Level 5 or higher.' },
  { id: 'deck_curator', name: 'Sharp Focus', icon: '🃏', desc: 'Win a run with 14 or fewer cards in your deck.' },
  { id: 'mastery_200', name: 'Grand Warden', icon: '👑', desc: 'Reach 200 lifetime Mastery XP.' },
];

export function getDailyMutator(rng) {
  return rng.pick(DAILY_MUTATORS);
}
