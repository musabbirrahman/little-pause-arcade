export const GRID_SIZE = 36;
export const HALF_GRID = GRID_SIZE / 2;

export function getUnlockedBounds() {
  return { min: 0, max: GRID_SIZE - 1, size: GRID_SIZE };
}

export function isCellUnlocked(gx, gz) {
  return gx >= 0 && gx < GRID_SIZE && gz >= 0 && gz < GRID_SIZE;
}

export function getRiverCol(gz) {
  return gz <= 11 ? 24 : gz <= 23 ? 25 : 24;
}

export function isBridgeCell(gx, gz) {
  return gx === getRiverCol(gz) && (gz === 17 || gz === 18 || gz === 8 || gz === 9);
}

export function isWaterCell(gx, gz) {
  return gx === getRiverCol(gz) && !isBridgeCell(gx, gz);
}

export function getTerrainKind(gx, gz) {
  if (isWaterCell(gx, gz)) return 'water';
  if (isBridgeCell(gx, gz)) return 'bridge';
  if ((gz === 17 || gz === 18) && gx >= 17 && gx <= 26) return 'path';
  if (Math.abs(gx - getRiverCol(gz)) === 1) return 'sand';
  if ((gx <= 11 && gz >= 23) || (gx <= 10 && gz <= 10)) return 'quarry';
  return 'meadow';
}

export function gridToWorld(gx, gz) {
  return {
    x: gx - HALF_GRID + 0.5,
    z: gz - HALF_GRID + 0.5,
  };
}

export function worldToGrid(x, z) {
  const gx = Math.floor(x + HALF_GRID);
  const gz = Math.floor(z + HALF_GRID);
  return {
    gx: Math.max(0, Math.min(GRID_SIZE - 1, gx)),
    gz: Math.max(0, Math.min(GRID_SIZE - 1, gz)),
  };
}

export const BUILDINGS = {
  storehouse: {
    id: 'storehouse',
    name: 'Storehouse',
    icon: '🏛️',
    wood: 4,
    stone: 2,
    maxHp: 200,
    unique: true,
    reqHall: 1,
    desc: 'Heart of your village. Protect it!',
  },
  wall: {
    id: 'wall',
    name: 'Wall',
    icon: '🧱',
    wood: 2,
    stone: 1,
    maxHp: 90,
    unique: false,
    reqHall: 1,
    desc: 'Blocks goblins and links into fortresses.',
  },
  gate: {
    id: 'gate',
    name: 'Gate',
    icon: '🚪',
    wood: 3,
    stone: 1,
    maxHp: 95,
    unique: false,
    reqHall: 1,
    desc: 'You & allies pass through; blocks goblins.',
  },
  tower: {
    id: 'tower',
    name: 'Tower',
    icon: '🗼',
    wood: 4,
    stone: 3,
    maxHp: 110,
    range: 5.8,
    fireRate: 1.05,
    damage: 15,
    unique: false,
    reqHall: 1,
    cap: (h) => 2 + h * 2,
    desc: 'Automatically fires bolts at goblins.',
  },
  trap: {
    id: 'trap',
    name: 'Spike Trap',
    icon: '⚠️',
    wood: 2,
    stone: 2,
    maxHp: 40,
    damage: 34,
    radius: 1.05,
    unique: false,
    reqHall: 1,
    cap: (h) => h * 4,
    desc: 'Floor spikes hurt goblins; re-arms at Dawn.',
  },
  lumbermill: {
    id: 'lumbermill',
    name: 'Lumbermill',
    icon: '🪚',
    wood: 5,
    stone: 3,
    maxHp: 115,
    unique: false,
    reqHall: 1,
    cap: (h) => Math.min(3, h),
    produceInterval: 11,
    dawnBonus: 3,
    desc: 'Generates Wood passively & at Dawn.',
  },
  quarry: {
    id: 'quarry',
    name: 'Quarry',
    icon: '⛏️',
    wood: 4,
    stone: 5,
    maxHp: 125,
    unique: false,
    reqHall: 1,
    cap: (h) => Math.min(3, h),
    produceInterval: 12,
    dawnBonus: 3,
    desc: 'Generates Stone passively & at Dawn.',
  },
  barracks: {
    id: 'barracks',
    name: 'Barracks',
    icon: '🛡️',
    wood: 6,
    stone: 4,
    maxHp: 140,
    unique: false,
    reqHall: 1,
    cap: (h) => Math.min(2, h),
    unitsPerBuilding: 2,
    desc: 'Trains a Footman & Archer to defend your village.',
  },
  mortar: {
    id: 'mortar',
    name: 'Mortar',
    icon: '💣',
    wood: 6,
    stone: 6,
    iron: 2,
    maxHp: 130,
    range: 7.8,
    minRange: 1.7,
    fireRate: 2.5,
    damage: 28,
    splashRadius: 1.85,
    unique: false,
    reqHall: 2,
    cap: (h) => Math.min(3, Math.max(0, h)),
    desc: 'Launches explosive AoE shells at goblin packs.',
  },
  frost: {
    id: 'frost',
    name: 'Frost Spire',
    icon: '❄️',
    wood: 5,
    stone: 5,
    iron: 2,
    maxHp: 120,
    range: 4.6,
    fireRate: 0.65,
    damage: 4,
    slowDuration: 1.8,
    unique: false,
    reqHall: 2,
    cap: (h) => Math.min(3, Math.max(0, h)),
    desc: 'Chills & slows nearby goblins by 50%.',
  },
};

export function getBuildingCap(type, hallLvl = 1) {
  const def = BUILDINGS[type];
  if (!def) return 0;
  if (def.unique) return 1;
  if (typeof def.cap === 'function') return def.cap(hallLvl);
  return 999;
}

export const UPGRADES = {
  walls: {
    id: 'walls',
    name: 'Stronger Walls',
    icon: '🧱',
    maxLevel: 5,
    costs: [0, 20, 35, 55, 80],
    desc: (lvl) => `Walls +${(lvl - 1) * 45} HP (next: +45 HP)`,
  },
  towers: {
    id: 'towers',
    name: 'Faster Towers',
    icon: '🗼',
    maxLevel: 5,
    costs: [0, 25, 40, 65, 95],
    desc: (lvl) => `+${(lvl - 1) * 25}% fire speed & +${(lvl - 1) * 5} dmg`,
  },
  axe: {
    id: 'axe',
    name: 'Sharper Axe',
    icon: '🪓',
    maxLevel: 5,
    costs: [0, 20, 35, 55, 80],
    desc: (lvl) => `Melee ${24 + (lvl - 1) * 8} dmg & faster mining`,
  },
  storehouse: {
    id: 'storehouse',
    name: 'Fortified Hall',
    icon: '🏛️',
    maxLevel: 5,
    costs: [0, 30, 50, 75, 110],
    desc: (lvl) => `Hall +60 HP, raises building caps & unlocks Mortar/Frost at Lv.2`,
  },
  gear: {
    id: 'gear',
    name: 'Bow & Boots',
    icon: '🏹',
    maxLevel: 5,
    costs: [0, 20, 35, 55, 80],
    desc: (lvl) => `Bow ${16 + (lvl - 1) * 5} dmg & faster Dash cooldown`,
  },
};

export const MERCHANT_OFFERS = [
  { id: 'sell_wood', label: 'Sell 8 Wood', cost: { wood: 8 }, reward: { loot: 10 }, desc: 'Trade timber for 10 Goblin Loot' },
  { id: 'sell_stone', label: 'Sell 8 Stone', cost: { stone: 8 }, reward: { loot: 10 }, desc: 'Trade stone for 10 Goblin Loot' },
  { id: 'buy_iron', label: 'Buy 4 Iron', cost: { loot: 10 }, reward: { iron: 4 }, desc: 'Refined iron ingots for advanced towers' },
  { id: 'elixir', label: 'Battle Elixir', cost: { loot: 12 }, reward: { buff: 'elixir' }, desc: '+35% Hero Damage & Full Heal until Dawn' },
];

export const DAY_DURATION = 65;

export const PLAYER_CONFIG = {
  speed: 5.4,
  radius: 0.36,
  maxHp: 100,
  swingCooldown: 0.36,
  harvestRange: 2.25,
  meleeRange: 2.45,
};

export function getWallMaxHp(upgrades) {
  return BUILDINGS.wall.maxHp + (upgrades.walls - 1) * 45;
}

export function getStorehouseMaxHp(upgrades) {
  return BUILDINGS.storehouse.maxHp + (upgrades.storehouse - 1) * 60;
}

export function getTowerStats(upgrades) {
  const lvl = upgrades.towers;
  return {
    maxHp: BUILDINGS.tower.maxHp + (lvl - 1) * 20,
    range: BUILDINGS.tower.range + (lvl - 1) * 0.3,
    fireRate: BUILDINGS.tower.fireRate * Math.pow(0.8, lvl - 1),
    damage: BUILDINGS.tower.damage + (lvl - 1) * 5,
  };
}

export function getMortarStats(upgrades) {
  const lvl = upgrades.towers;
  return {
    maxHp: BUILDINGS.mortar.maxHp + (lvl - 1) * 20,
    range: BUILDINGS.mortar.range + (lvl - 1) * 0.3,
    minRange: BUILDINGS.mortar.minRange,
    fireRate: BUILDINGS.mortar.fireRate * Math.pow(0.84, lvl - 1),
    damage: BUILDINGS.mortar.damage + (lvl - 1) * 8,
    splashRadius: BUILDINGS.mortar.splashRadius,
  };
}

export function getAxeStats(upgrades) {
  const lvl = upgrades.axe;
  const nodeSwings = [3, 2, 2, 1, 1][lvl - 1] ?? 1;
  return {
    meleeDamage: 24 + (lvl - 1) * 8,
    nodeSwings,
  };
}

export function getGearStats(upgrades) {
  const lvl = upgrades.gear || 1;
  return {
    bowDamage: 16 + (lvl - 1) * 5,
    bowCooldown: Math.max(0.32, 0.56 - (lvl - 1) * 0.05),
    dashCooldown: Math.max(1.25, 2.2 - (lvl - 1) * 0.22),
  };
}

export function getWaveConfig(night) {
  const count = 4 + night * 3;
  const goblins = [];
  const scale = 1 + (night - 1) * 0.14;

  for (let i = 0; i < count; i++) {
    let kind = 'normal';
    if (night >= 2 && i % 4 === 1) kind = 'scout';
    if (night >= 2 && i % 5 === 2) kind = 'archer';
    if (night >= 3 && i % 6 === 3) kind = 'sapper';
    if (night >= 3 && i % 5 === 4) kind = 'brute';

    if (kind === 'scout') {
      goblins.push({
        kind,
        hp: Math.round(30 * scale),
        maxHp: Math.round(30 * scale),
        speed: 2.55,
        damage: Math.round(7 * scale),
        attackRate: 0.85,
        loot: 2,
      });
    } else if (kind === 'archer') {
      goblins.push({
        kind,
        hp: Math.round(34 * scale),
        maxHp: Math.round(34 * scale),
        speed: 1.65,
        damage: Math.round(9 * scale),
        range: 5.0,
        attackRate: 1.55,
        loot: 4,
      });
    } else if (kind === 'sapper') {
      goblins.push({
        kind,
        hp: Math.round(32 * scale),
        maxHp: Math.round(32 * scale),
        speed: 2.35,
        damage: 65,
        explosive: true,
        attackRate: 1.0,
        loot: 4,
      });
    } else if (kind === 'brute') {
      goblins.push({
        kind,
        hp: Math.round(78 * scale),
        maxHp: Math.round(78 * scale),
        speed: 1.35,
        damage: Math.round(16 * scale),
        attackRate: 1.2,
        loot: 5,
      });
    } else {
      goblins.push({
        kind,
        hp: Math.round(42 * scale),
        maxHp: Math.round(42 * scale),
        speed: 1.78,
        damage: Math.round(10 * scale),
        attackRate: 1.0,
        loot: 3,
      });
    }
  }

  if (night % 5 === 0) {
    const bossHp = 240 + night * 25;
    goblins.push({
      kind: 'boss',
      name: 'Goblin Warlord',
      hp: bossHp,
      maxHp: bossHp,
      speed: 1.3,
      damage: 24,
      attackRate: 1.25,
      loot: 25,
    });
  }

  return {
    goblins,
    spawnInterval: Math.max(0.55, 1.35 - (night - 1) * 0.1),
  };
}

export const RAID_CAMPS = [
  {
    id: 1,
    name: 'Timber Outpost',
    stars: 1,
    lootReward: 35,
    ironReward: 0,
    storehouseHp: 135,
    wallHp: 50,
    towerHp: 85,
    towerDamage: 9,
    desc: 'A ramshackle palisade camp with one watchtower.',
    walls: [[15,15],[16,15],[17,15],[18,15],[19,15],[15,16],[19,16],[15,17],[19,17],[15,18],[19,18],[15,19],[16,19],[19,19]],
    towers: [[16,16]],
    guards: [
      { kind: 'normal', x: -0.6, z: 2.1 },
      { kind: 'normal', x: 1.4, z: 1.6 },
      { kind: 'normal', x: -1.6, z: -1.1 },
    ],
  },
  {
    id: 2,
    name: 'River Crossing',
    stars: 2,
    lootReward: 50,
    ironReward: 2,
    storehouseHp: 175,
    wallHp: 68,
    towerHp: 100,
    towerDamage: 10,
    desc: 'Twin towers guard a narrow choke point with a Goblin Archer.',
    walls: [[14,15],[15,15],[16,15],[17,15],[18,15],[19,15],[20,15],[14,16],[20,16],[14,17],[20,17],[14,18],[15,18],[19,18],[20,18],[15,19],[19,19]],
    towers: [[15,16],[19,16]],
    guards: [
      { kind: 'normal', x: -1.0, z: 2.2 },
      { kind: 'normal', x: 1.0, z: 2.2 },
      { kind: 'archer', x: 0, z: -1.4 },
      { kind: 'scout', x: 2.2, z: 0.4 },
    ],
  },
  {
    id: 3,
    name: 'Iron Quarry Camp',
    stars: 3,
    lootReward: 70,
    ironReward: 5,
    storehouseHp: 225,
    wallHp: 85,
    towerHp: 115,
    towerDamage: 11,
    desc: 'Fortified quarry vault rich in Iron ingots.',
    walls: [[15,14],[16,14],[17,14],[18,14],[19,14],[14,15],[20,15],[14,16],[20,16],[14,17],[20,17],[14,18],[20,18],[15,19],[16,19],[19,19],[16,16],[18,16]],
    towers: [[15,15],[19,15]],
    guards: [
      { kind: 'brute', x: 0, z: 1.8 },
      { kind: 'archer', x: -2.1, z: -0.5 },
      { kind: 'archer', x: 2.1, z: -0.5 },
      { kind: 'normal', x: -1.2, z: 2.6 },
      { kind: 'normal', x: 1.2, z: 2.6 },
    ],
  },
  {
    id: 4,
    name: 'Twin-Tower Keep',
    stars: 4,
    lootReward: 95,
    ironReward: 6,
    storehouseHp: 275,
    wallHp: 105,
    towerHp: 130,
    towerDamage: 12,
    desc: 'Three watchtowers & archer garrison defend an inner stone keep.',
    walls: [[14,14],[15,14],[16,14],[17,14],[18,14],[19,14],[20,14],[14,15],[20,15],[14,16],[20,16],[14,17],[20,17],[14,18],[20,18],[14,19],[15,19],[16,19],[19,19],[20,19]],
    towers: [[15,15],[19,15],[17,14]],
    guards: [
      { kind: 'brute', x: -1.5, z: 1.4 },
      { kind: 'brute', x: 1.5, z: 1.4 },
      { kind: 'archer', x: -2.2, z: -1.4 },
      { kind: 'archer', x: 2.2, z: -1.4 },
      { kind: 'scout', x: 0, z: 2.8 },
      { kind: 'normal', x: 0, z: -2.2 },
    ],
  },
  {
    id: 5,
    name: "Goblin King's Citadel",
    stars: 5,
    lootReward: 140,
    ironReward: 10,
    storehouseHp: 340,
    wallHp: 125,
    towerHp: 150,
    towerDamage: 13,
    bossName: 'Goblin King',
    desc: 'The Goblin King himself defends the grand crown vault!',
    walls: [[14,14],[15,14],[16,14],[17,14],[18,14],[19,14],[20,14],[14,15],[20,15],[14,16],[20,16],[14,17],[20,17],[14,18],[20,18],[14,19],[15,19],[19,19],[20,19]],
    towers: [[15,15],[19,15],[17,15]],
    guards: [
      { kind: 'boss', x: 0, z: 1.2, name: 'Goblin King' },
      { kind: 'brute', x: -2.2, z: 1.5 },
      { kind: 'archer', x: -2.2, z: -1.5 },
      { kind: 'archer', x: 2.2, z: -1.5 },
      { kind: 'scout', x: 2.2, z: 1.5 },
    ],
  },
];

export function getRaidConfig(campId = 1) {
  return RAID_CAMPS.find((c) => c.id === campId) || RAID_CAMPS[0];
}

export const QUESTS = [
  {
    id: 'found_village',
    title: 'Claim Blockhaven',
    desc: 'Build your Storehouse to found the village.',
    reward: { wood: 6, stone: 4 },
    check: (s) => s.buildings.some((b) => b.type === 'storehouse'),
  },
  {
    id: 'iron_prospector',
    title: 'Iron Prospector',
    desc: 'Mine 3 Iron Ore from glowing veins.',
    reward: { loot: 10 },
    check: (s) => (s.stats?.ironMined || 0) >= 3,
  },
  {
    id: 'fortify_perimeter',
    title: 'Fortify the Perimeter',
    desc: 'Build 4 Walls and 1 Wooden Gate.',
    reward: { loot: 15, wood: 4 },
    check: (s) =>
      s.buildings.filter((b) => b.type === 'wall').length >= 4 &&
      s.buildings.some((b) => b.type === 'gate'),
  },
  {
    id: 'industry_boom',
    title: 'Village Industry',
    desc: 'Build both a Lumbermill and a Quarry.',
    reward: { loot: 18, iron: 2 },
    check: (s) =>
      s.buildings.some((b) => b.type === 'lumbermill') &&
      s.buildings.some((b) => b.type === 'quarry'),
  },
  {
    id: 'raise_garrison',
    title: 'Raise a Garrison',
    desc: 'Build a Barracks to train your Ally Squad.',
    reward: { loot: 15, iron: 2 },
    check: (s) => s.buildings.some((b) => b.type === 'barracks'),
  },
  {
    id: 'first_raid',
    title: 'First Raid Victory',
    desc: 'Conquer Camp 1: Timber Outpost.',
    reward: { loot: 15, iron: 2 },
    check: (s) => (s.clearedCamps || []).includes(1),
  },
  {
    id: 'expand_realm',
    title: 'Expand the Realm',
    desc: 'Upgrade Fortified Hall to Lv.2.',
    reward: { loot: 20, iron: 3 },
    check: (s) => (s.upgrades?.storehouse || 1) >= 2,
  },
  {
    id: 'heavy_defense',
    title: 'Heavy Defenses',
    desc: 'Build a Mortar Tower or Frost Spire.',
    reward: { loot: 25, iron: 4 },
    check: (s) => s.buildings.some((b) => b.type === 'mortar' || b.type === 'frost'),
  },
  {
    id: 'raid_veteran',
    title: 'Raid Commander',
    desc: 'Conquer 3 different Goblin Raid Camps.',
    reward: { loot: 40, iron: 5 },
    check: (s) => (s.clearedCamps || []).length >= 3,
  },
  {
    id: 'king_slayer',
    title: 'Champion of Blockhaven',
    desc: "Conquer Goblin King's Citadel or survive Night 5.",
    reward: { loot: 100, iron: 10 },
    check: (s) => (s.clearedCamps || []).includes(5) || s.nightsSurvived >= 5,
  },
];
