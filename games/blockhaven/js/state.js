import {
  DAY_DURATION,
  GRID_SIZE,
  PLAYER_CONFIG,
  getAxeStats,
  getRaidConfig,
  isBridgeCell,
  isCellUnlocked,
  isWaterCell,
} from './config.js';

const SAVE_KEY = 'bh:save:v2';

let nextId = 1;
export function genId(prefix = 'e') {
  return `${prefix}_${nextId++}`;
}

export function createInitialNodes(upgrades = { axe: 1 }) {
  const nodes = [];
  const { nodeSwings } = getAxeStats(upgrades);
  const occupied = new Set();

  // Keep central 4x4 around player spawn (12..15) clear
  for (let gx = 12; gx <= 15; gx++) {
    for (let gz = 12; gz <= 15; gz++) {
      occupied.add(`${gx},${gz}`);
    }
  }

  const fixedSpots = [
    // Close starter trees & rocks inside Lv.1 clearing (6..21)
    { type: 'tree', gx: 11, gz: 12, variant: 0 },
    { type: 'tree', gx: 16, gz: 12, variant: 1 },
    { type: 'rock', gx: 11, gz: 15, variant: 0 },
    { type: 'rock', gx: 16, gz: 15, variant: 1 },
    { type: 'tree', gx: 13, gz: 10, variant: 0 },
    { type: 'rock', gx: 14, gz: 17, variant: 0 },
    { type: 'tree', gx: 9, gz: 11, variant: 1 },
    { type: 'tree', gx: 18, gz: 10, variant: 0 },
    { type: 'rock', gx: 9, gz: 17, variant: 1 },
    { type: 'rock', gx: 18, gz: 18, variant: 0 },
    { type: 'tree', gx: 8, gz: 14, variant: 0 },
    { type: 'tree', gx: 21, gz: 13, variant: 1 },
    { type: 'rock', gx: 12, gz: 8, variant: 0 },
    { type: 'tree', gx: 15, gz: 19, variant: 0 },
    { type: 'rock', gx: 17, gz: 9, variant: 1 },
    { type: 'tree', gx: 10, gz: 19, variant: 1 },
    { type: 'tree', gx: 21, gz: 16, variant: 0 },
    { type: 'rock', gx: 8, gz: 9, variant: 0 },
    { type: 'tree', gx: 7, gz: 7, variant: 0 },
    { type: 'rock', gx: 7, gz: 20, variant: 1 },
    { type: 'tree', gx: 21, gz: 8, variant: 1 },
    { type: 'rock', gx: 21, gz: 20, variant: 0 },
    { type: 'tree', gx: 14, gz: 7, variant: 0 },
    { type: 'rock', gx: 10, gz: 7, variant: 1 },
    { type: 'tree', gx: 17, gz: 20, variant: 1 },
    { type: 'rock', gx: 13, gz: 20, variant: 0 },
    { type: 'tree', gx: 7, gz: 12, variant: 1 },
    { type: 'rock', gx: 18, gz: 14, variant: 0 },
    // Outer territory groves & quarry deposits (revealed as Storehouse expands)
    { type: 'tree', gx: 4, gz: 5, variant: 0 },
    { type: 'tree', gx: 3, gz: 10, variant: 1 },
    { type: 'rock', gx: 4, gz: 16, variant: 0 },
    { type: 'tree', gx: 3, gz: 22, variant: 0 },
    { type: 'rock', gx: 9, gz: 3, variant: 1 },
    { type: 'tree', gx: 15, gz: 3, variant: 0 },
    { type: 'rock', gx: 22, gz: 4, variant: 0 },
    { type: 'tree', gx: 24, gz: 9, variant: 1 },
    { type: 'rock', gx: 25, gz: 15, variant: 0 },
    { type: 'tree', gx: 24, gz: 21, variant: 0 },
    { type: 'rock', gx: 17, gz: 24, variant: 1 },
    { type: 'tree', gx: 11, gz: 25, variant: 0 },
    { type: 'rock', gx: 5, gz: 24, variant: 0 },
    { type: 'tree', gx: 1, gz: 14, variant: 1 },
    { type: 'rock', gx: 26, gz: 6, variant: 1 },
    { type: 'tree', gx: 26, gz: 25, variant: 0 },
    { type: 'rock', gx: 2, gz: 2, variant: 0 },
    { type: 'tree', gx: 2, gz: 26, variant: 1 },
    // Iron ore veins (4 inside Lv.1 clearing + 6 in outer territory)
    { type: 'iron', gx: 7, gz: 16, variant: 0 },
    { type: 'iron', gx: 18, gz: 7, variant: 1 },
    { type: 'iron', gx: 21, gz: 11, variant: 0 },
    { type: 'iron', gx: 8, gz: 20, variant: 1 },
    { type: 'iron', gx: 4, gz: 8, variant: 0 },
    { type: 'iron', gx: 23, gz: 6, variant: 1 },
    { type: 'iron', gx: 25, gz: 18, variant: 0 },
    { type: 'iron', gx: 19, gz: 24, variant: 1 },
    { type: 'iron', gx: 3, gz: 20, variant: 0 },
    { type: 'iron', gx: 13, gz: 2, variant: 1 },
  ];

  for (const spot of fixedSpots) {
    if (isWaterCell(spot.gx, spot.gz) || isBridgeCell(spot.gx, spot.gz)) continue;
    const key = `${spot.gx},${spot.gz}`;
    if (occupied.has(key)) continue;
    occupied.add(key);
    const hp = spot.type === 'iron' ? nodeSwings + 1 : nodeSwings;
    nodes.push({
      id: genId('n'),
      type: spot.type,
      gx: spot.gx,
      gz: spot.gz,
      hp,
      maxHp: hp,
      variant: spot.variant,
      shake: 0,
    });
  }
  return nodes;
}

export function respawnOuterNodes(state, targetTrees = 14, targetRocks = 10) {
  const { nodeSwings } = getAxeStats(state.upgrades);
  const occupied = new Set();
  for (const b of state.buildings) occupied.add(`${b.gx},${b.gz}`);
  for (const n of state.nodes) occupied.add(`${n.gx},${n.gz}`);

  const countByType = (t) =>
    state.nodes.filter((n) => n.type === t && isCellUnlocked(n.gx, n.gz, state.upgrades.storehouse)).length;

  const candidates = [];
  for (let gx = 1; gx < GRID_SIZE - 1; gx++) {
    for (let gz = 1; gz < GRID_SIZE - 1; gz++) {
      if (gx >= 12 && gx <= 15 && gz >= 12 && gz <= 15) continue;
      if (!isCellUnlocked(gx, gz, state.upgrades.storehouse)) continue;
      if (isWaterCell(gx, gz) || isBridgeCell(gx, gz)) continue;
      if (!occupied.has(`${gx},${gz}`)) candidates.push({ gx, gz });
    }
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  let idx = 0;
  while (countByType('tree') < targetTrees && idx < candidates.length) {
    const c = candidates[idx++];
    state.nodes.push({
      id: genId('n'),
      type: 'tree',
      gx: c.gx,
      gz: c.gz,
      hp: nodeSwings,
      maxHp: nodeSwings,
      variant: idx % 2,
      shake: 0,
    });
  }
  while (countByType('rock') < targetRocks && idx < candidates.length) {
    const c = candidates[idx++];
    state.nodes.push({
      id: genId('n'),
      type: 'rock',
      gx: c.gx,
      gz: c.gz,
      hp: nodeSwings,
      maxHp: nodeSwings,
      variant: idx % 2,
      shake: 0,
    });
  }
  while (countByType('iron') < 4 && idx < candidates.length) {
    const c = candidates[idx++];
    state.nodes.push({
      id: genId('n'),
      type: 'iron',
      gx: c.gx,
      gz: c.gz,
      hp: nodeSwings + 1,
      maxHp: nodeSwings + 1,
      variant: idx % 2,
      shake: 0,
    });
  }
}

export function createInitialSheep() {
  const spots = [
    { x: -3.2, z: -2.4 },
    { x: 2.8, z: -3.6 },
    { x: -4.2, z: 3.1 },
    { x: 3.4, z: 2.6 },
  ];
  return spots.map((s) => ({
    id: genId('sh'),
    x: s.x,
    z: s.z,
    facing: Math.random() * Math.PI * 2,
    walkCycle: 0,
    targetX: s.x,
    targetZ: s.z,
    waitTimer: 1 + Math.random() * 2,
  }));
}

export function createFreshState() {
  const upgrades = { walls: 1, towers: 1, axe: 1, storehouse: 1, gear: 1 };
  return {
    mode: 'TITLE', // TITLE | VILLAGE | RAID | GAME_OVER
    phase: 'FOUNDING', // FOUNDING | DAY | NIGHT
    resources: { wood: 0, stone: 0, iron: 0, loot: 0 },
    day: 1,
    dayTimer: DAY_DURATION,
    nightsSurvived: 0,
    raidsWon: 0,
    goblinsDefeated: 0,
    raidTier: 1,
    clearedCamps: [],
    claimedQuests: [],
    stats: { ironMined: 0, chestsOpened: 0 },
    upgrades,
    buildings: [], // Empty village! Nothing built at start.
    nodes: createInitialNodes(upgrades),
    player: {
      x: 0,
      z: 0,
      facing: 0,
      hp: PLAYER_CONFIG.maxHp,
      maxHp: PLAYER_CONFIG.maxHp,
      swingTimer: 0,
      swingAnim: 0,
      invulnTimer: 0,
      walkCycle: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashVx: 0,
      dashVz: 0,
      bowCooldown: 0,
      comboCount: 0,
      comboResetTimer: 0,
      spinAnim: 0,
      damageBuff: 0,
    },
    buildMode: false,
    selectedBuild: 'storehouse', // storehouse | wall | tower | demolish
    ghostTile: { gx: 13, gz: 15, valid: false },
    sheep: createInitialSheep(),
    allies: [],
    wildChest: null,
    wildGuards: [],
    merchant: { active: false, x: 4.5, z: -0.5 },
    camera: { yaw: 0, zoom: 1.0 },
    territoryDirty: true,
    goblins: [],
    projectiles: [],
    particles: [],
    lootDrops: [],
    floatingTexts: [],
    waveQueue: [],
    waveSpawnTimer: 0,
    flowField: null,
    savedVillage: null,
    raidData: null,
    meshDirty: true,
    shakeIntensity: 0,
  };
}

export function createRaidCamp(campId = 1) {
  const cfg = getRaidConfig(campId);
  const buildings = [];

  // Goblin Storehouse at center (13, 13) -> world (-0.5, -0.5)
  buildings.push({
    id: genId('rb'),
    type: 'storehouse',
    gx: 13,
    gz: 13,
    hp: cfg.storehouseHp,
    maxHp: cfg.storehouseHp,
    cooldown: 0,
    isEnemy: true,
  });

  for (const [gx, gz] of cfg.walls) {
    buildings.push({
      id: genId('rb'),
      type: 'wall',
      gx,
      gz,
      hp: cfg.wallHp,
      maxHp: cfg.wallHp,
      cooldown: 0,
      isEnemy: true,
    });
  }

  for (const [gx, gz] of cfg.towers) {
    buildings.push({
      id: genId('rb'),
      type: 'tower',
      gx,
      gz,
      hp: cfg.towerHp,
      maxHp: cfg.towerHp,
      cooldown: 0.9,
      damage: cfg.towerDamage,
      range: 5.8,
      fireRate: 1.4,
      isEnemy: true,
    });
  }

  const guards = cfg.guards.map((spec) => {
    const t = cfg.id;
    let hp = 38 + (t - 1) * 10;
    let speed = 2.15;
    let damage = 9 + t * 2;
    let attackRate = 1.0;
    let range = 1.05;
    if (spec.kind === 'archer') {
      hp = 34 + (t - 1) * 8;
      speed = 1.85;
      damage = 9 + t;
      attackRate = 1.5;
      range = 5.0;
    } else if (spec.kind === 'scout') {
      hp = 30 + (t - 1) * 7;
      speed = 2.65;
      damage = 8 + t;
      attackRate = 0.85;
    } else if (spec.kind === 'brute') {
      hp = 78 + (t - 1) * 16;
      speed = 1.55;
      damage = 15 + t * 2;
      attackRate = 1.15;
    } else if (spec.kind === 'boss') {
      hp = 260;
      speed = 1.45;
      damage = 22;
      attackRate = 1.2;
    }
    return {
      id: genId('rg'),
      kind: spec.kind,
      name: spec.name || null,
      x: spec.x,
      z: spec.z,
      facing: 0,
      hp,
      maxHp: hp,
      speed,
      damage,
      range,
      attackRate,
      attackTimer: 0,
      aggro: false,
      hitFlash: 0,
      walkCycle: 0,
      loot: spec.kind === 'boss' ? 20 : 3,
    };
  });

  return {
    campId: cfg.id,
    campName: cfg.name,
    tier: cfg.id,
    cfg,
    buildings,
    guards,
    allies: [],
    storehouseDestroyed: false,
    raidLootEarned: 0,
    victoryShown: false,
  };
}

export function saveGame(state) {
  if (state.mode === 'GAME_OVER') return;
  const target = state.mode === 'RAID' && state.savedVillage ? state.savedVillage : state;
  const payload = {
    version: 1,
    phase: target.phase === 'NIGHT' ? 'DAY' : target.phase,
    resources: state.resources,
    day: state.day,
    dayTimer: target.phase === 'FOUNDING' ? DAY_DURATION : Math.max(25, target.dayTimer ?? DAY_DURATION),
    nightsSurvived: state.nightsSurvived,
    raidsWon: state.raidsWon,
    goblinsDefeated: state.goblinsDefeated,
    raidTier: state.raidTier,
    clearedCamps: state.clearedCamps || [],
    claimedQuests: state.claimedQuests || [],
    stats: state.stats || { ironMined: 0, chestsOpened: 0 },
    upgrades: state.upgrades,
    buildings: target.buildings.map((b) => ({
      id: b.id,
      type: b.type,
      gx: b.gx,
      gz: b.gz,
      hp: b.hp,
      maxHp: b.maxHp,
      triggered: !!b.triggered,
      produceTimer: b.produceTimer || 0,
    })),
    nodes: target.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      gx: n.gx,
      gz: n.gz,
      hp: n.hp,
      maxHp: n.maxHp,
      variant: n.variant,
    })),
  };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

export function hasSavedGame() {
  try {
    return !!localStorage.getItem(SAVE_KEY);
  } catch {
    return false;
  }
}

export function loadSavedGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.version !== 1) return null;
    const state = createFreshState();
    state.phase = data.phase || 'FOUNDING';
    state.resources = {
      wood: data.resources?.wood ?? 0,
      stone: data.resources?.stone ?? 0,
      iron: data.resources?.iron ?? 0,
      loot: data.resources?.loot ?? 0,
    };
    state.day = data.day ?? 1;
    state.dayTimer = data.dayTimer ?? DAY_DURATION;
    state.nightsSurvived = data.nightsSurvived ?? 0;
    state.raidsWon = data.raidsWon ?? 0;
    state.goblinsDefeated = data.goblinsDefeated ?? 0;
    state.raidTier = data.raidTier ?? 1;
    state.clearedCamps = Array.isArray(data.clearedCamps) ? data.clearedCamps : [];
    state.claimedQuests = Array.isArray(data.claimedQuests) ? data.claimedQuests : [];
    state.stats = {
      ironMined: data.stats?.ironMined ?? 0,
      chestsOpened: data.stats?.chestsOpened ?? 0,
    };
    state.upgrades = {
      walls: data.upgrades?.walls ?? 1,
      towers: data.upgrades?.towers ?? 1,
      axe: data.upgrades?.axe ?? 1,
      storehouse: data.upgrades?.storehouse ?? 1,
      gear: data.upgrades?.gear ?? 1,
    };
    state.merchant.active = state.phase === 'DAY' && state.day >= 2;
    state.buildings = (data.buildings || []).map((b) => ({
      ...b,
      cooldown: 0,
      triggered: !!b.triggered,
      produceTimer: b.produceTimer || 0,
    }));
    state.nodes = (data.nodes || []).map((n) => ({ ...n, shake: 0 }));
    if (!state.buildings.some((b) => b.type === 'storehouse')) {
      state.phase = 'FOUNDING';
      state.selectedBuild = 'storehouse';
    } else {
      state.selectedBuild = 'wall';
    }
    return state;
  } catch {
    return null;
  }
}

export function clearSavedGame() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
}
