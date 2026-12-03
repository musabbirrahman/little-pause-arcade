// Pure deterministic Tactical Grid Combat Engine (zero DOM/Canvas references)

import { SeededRNG } from '../rng.js';
import { getWarden } from '../data/wardens.js';
import {
  CARD_DEFS,
  getCardStats,
  getCardCost,
  getCardDisplayName,
} from '../data/cards.js';
import {
  ENEMY_DEFS,
  getEnemiesForAct,
  getBossForAct,
  computeEnemyIntent,
  refreshEnemyIntentAfterMove,
  chooseEnemyStepTowardTarget,
} from '../data/enemies.js';
import {
  GRID_SIZE,
  inBounds,
  manhattan,
  getNeighbors,
  lineRay,
  isTileWalkable,
  bfsReachable,
  generateBattleBoard,
} from './grid.js';

export function getFlowTier(flow) {
  if (flow >= 5) return 3;
  if (flow >= 3) return 2;
  if (flow >= 1) return 1;
  return 0;
}

export function getFlowMultiplier(flow) {
  const tier = getFlowTier(flow);
  if (tier === 3) return 2.0;
  if (tier === 2) return 1.5;
  if (tier === 1) return 1.25;
  return 1.0;
}

export function hasCharm(state, charmId) {
  return state.charms.includes(charmId);
}

export function getSignatureThreshold(state) {
  return hasCharm(state, 'crown_of_flow') ? 4 : 5;
}

export function cloneBattleState(state) {
  return JSON.parse(JSON.stringify(state));
}

export function getUnitAt(state, x, y) {
  if (state.warden && state.warden.hp > 0 && state.warden.x === x && state.warden.y === y) {
    return state.warden;
  }
  return state.enemies.find((e) => e.hp > 0 && e.x === x && e.y === y) || null;
}

export function getHearthAt(state, x, y) {
  return state.hearths.find((h) => h.hp > 0 && h.x === x && h.y === y) || null;
}

function isSquareOccupied(state, x, y) {
  if (getUnitAt(state, x, y)) return true;
  if (getHearthAt(state, x, y)) return true;
  return false;
}

function buildEnemyInstance(def, uid, x, y, act, blightLevel, extraHp = 0) {
  const actHpBonus = act >= 3 ? 2 : act === 2 ? 1 : 0;
  const blightHp = blightLevel >= 3 ? 1 : 0;
  const maxHp = def.hp + actHpBonus + blightHp + extraHp;
  return {
    uid,
    id: def.id,
    name: def.name,
    kind: 'enemy',
    act: def.act,
    isBoss: Boolean(def.isBoss),
    x,
    y,
    hp: maxHp,
    maxHp,
    shield: 0,
    armored: Boolean(def.armored),
    armorBroken: false,
    flying: Boolean(def.flying),
    moveRange: def.moveRange,
    burn: 0,
    stunned: false,
    rooted: false,
    bossPhaseOffset: 0,
    intent: null,
  };
}

function pickSpawnPositions(state, rng, count, excludeFn = () => false) {
  const candidates = [];
  for (let y = 0; y <= 2; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const tile = state.grid[y][x];
      if (!isTileWalkable(tile, false)) continue;
      if (tile.type === 'bramble' || tile.type === 'fire') continue;
      if (isSquareOccupied(state, x, y)) continue;
      if (excludeFn(x, y)) continue;
      candidates.push({ x, y, yBias: y });
    }
  }
  // Prefer top rows (0 and 1)
  candidates.sort((a, b) => a.yBias - b.yBias);
  const topPool = candidates.filter((c) => c.y <= 1);
  const pool = topPool.length >= count ? topPool : candidates;
  return rng.sample(pool, count);
}

function drawCards(state, rng, count, events) {
  for (let i = 0; i < count; i++) {
    if (state.hand.length >= 9) break;
    if (state.drawPile.length === 0) {
      if (state.discardPile.length === 0) break;
      state.drawPile = rng.shuffle(state.discardPile);
      state.discardPile = [];
      events?.push({ type: 'reshuffle' });
    }
    const card = state.drawPile.pop();
    if (card) state.hand.push(card);
  }
}

export function createBattleState(runState, encounterType, rng) {
  const act = runState.act;
  const blightLevel = runState.blightLevel || 0;
  const mutatorId = runState.mutatorId || null;
  const mode = runState.mode || 'standard';
  const blessings = Array.isArray(runState.blessings) ? runState.blessings : [];
  const isCozy = mode === 'cozy';
  const wardenDef = getWarden(runState.wardenId);
  const { grid, hearths, wardenStart } = generateBattleBoard(act, encounterType, rng, mutatorId);

  const hasStoneHeart = runState.charms.includes('stone_heart');
  const hasHearthCore = runState.charms.includes('hearthstone_core');
  const hearthHp = hasHearthCore ? 4 : 3;

  const hearthObjs = hearths.map((h, idx) => ({
    uid: `hearth_${idx + 1}`,
    kind: 'hearth',
    name: hearths.length > 1 ? `Hearth ${idx + 1}` : 'Village Hearth',
    x: h.x,
    y: h.y,
    hp: hearthHp,
    maxHp: hearthHp,
    armorUsed: false,
  }));

  const sundialCharges = isCozy ? 2 : 1;

  const state = {
    act,
    encounterType,
    blightLevel,
    mutatorId,
    mode,
    blessings,
    turn: 1,
    maxWaves: encounterType === 'boss' ? 4 : encounterType === 'elite' ? 3 : 2,
    phase: 'player', // 'player' | 'enemy' | 'victory' | 'defeat'
    outcomeReason: '',
    grid,
    hearths: hearthObjs,
    charms: runState.charms.slice(),
    warden: {
      uid: 'warden',
      id: wardenDef.id,
      name: wardenDef.name,
      kind: 'warden',
      x: wardenStart.x,
      y: wardenStart.y,
      hp: runState.hp,
      maxHp: runState.maxHp,
      shield: runState.charms.includes('sundial_shard') ? 4 : 0,
      counterReady: null,
      burn: 0,
    },
    enemies: [],
    pendingSpawns: [],
    nextEnemySeq: 1,
    drawPile: rng.shuffle(runState.deck.map((c) => ({ ...c }))),
    hand: [],
    discardPile: [],
    exhaustPile: [],
    energy: wardenDef.baseEnergy + (hasStoneHeart ? 1 : 0) + (runState.charms.includes('lantern_oil') || mutatorId === 'twin_hearths' ? 1 : 0),
    maxEnergy: wardenDef.baseEnergy + (hasStoneHeart ? 1 : 0),
    stepsLeft: wardenDef.baseSteps + (isCozy ? 1 : 0) + (runState.charms.includes('travelers_boot') ? 1 : 0) + (runState.charms.includes('carved_owl') ? 1 : 0),
    flow: runState.charms.includes('crown_of_flow') || mutatorId === 'flow_frenzy' || blessings.includes('flow_overdrive') ? 1 : 0,
    sigCharge: 0,
    echoNextCard: 0,
    cardsPlayedBattle: 0,
    cardsPlayedTurn: 0,
    pushedThisTurn: false,
    ignitedThisTurn: false,
    firstStepFlowUsed: false,
    sundialCharges,
    sundialUsed: false,
    actDmgBonus: Math.max(0, (act >= 3 ? 1 : 0) + (blightLevel >= 2 ? 1 : 0) + (mutatorId === 'glass_blades' ? 1 : 0) - (isCozy ? 1 : 0)),
    stats: {
      collisions: 0,
      drowned: 0,
      enemiesDefeated: 0,
      hearthDamageTaken: 0,
      maxFlowTier: 0,
      killsThisBattle: 0,
    },
    rngState: null,
    turnStartSnapshot: null,
  };

  // Initial enemy wave
  const enemyPool = getEnemiesForAct(act);
  const extraEnemyHp = hasStoneHeart ? 1 : 0;

  if (encounterType === 'boss') {
    const bossDef = getBossForAct(act);
    const bossSpot = pickSpawnPositions(state, rng, 1)[0] || { x: 2, y: 0 };
    const boss = buildEnemyInstance(bossDef, `e_${state.nextEnemySeq++}`, bossSpot.x, bossSpot.y, act, blightLevel, extraEnemyHp);
    state.enemies.push(boss);

    const escortSpots = pickSpawnPositions(state, rng, 2);
    for (const sp of escortSpots) {
      const def = rng.pick(enemyPool);
      state.enemies.push(buildEnemyInstance(def, `e_${state.nextEnemySeq++}`, sp.x, sp.y, act, blightLevel, extraEnemyHp));
    }
  } else {
    const initCount = encounterType === 'elite' ? 3 : act === 1 ? 2 : 3;
    const spots = pickSpawnPositions(state, rng, initCount);
    for (const sp of spots) {
      const def = rng.pick(enemyPool);
      state.enemies.push(buildEnemyInstance(def, `e_${state.nextEnemySeq++}`, sp.x, sp.y, act, blightLevel, extraEnemyHp));
    }
  }

  // Queue Turn 2 wave emergence markers
  const wave2Count = encounterType === 'boss' ? 2 : encounterType === 'elite' ? 2 : 2;
  const emergenceSpots = pickSpawnPositions(state, rng, wave2Count);
  for (const sp of emergenceSpots) {
    const def = rng.pick(enemyPool);
    state.pendingSpawns.push({
      x: sp.x,
      y: sp.y,
      enemyId: def.id,
      spawnTurn: 2,
    });
  }

  // Compute initial intents
  for (const e of state.enemies) {
    e.intent = computeEnemyIntent(state, e);
  }

  // Draw initial hand
  const drawBonus = runState.charms.includes('mirror_prism') ? 2 : 0;
  drawCards(state, rng, wardenDef.handSize + drawBonus, []);

  state.rngState = rng.getState();
  state.turnStartSnapshot = cloneBattleState(state);
  state.turnStartSnapshot.turnStartSnapshot = null;

  return state;
}

function addFlow(state, amount, events) {
  if (amount <= 0) return;
  const oldTier = getFlowTier(state.flow);
  state.flow = Math.min(8, state.flow + amount);
  const newTier = getFlowTier(state.flow);
  state.stats.maxFlowTier = Math.max(state.stats.maxFlowTier, newTier);
  const sigMax = getSignatureThreshold(state);
  state.sigCharge = Math.min(sigMax, state.sigCharge + amount);
  events.push({ type: 'flow', flow: state.flow, tier: newTier, leveledUp: newTier > oldTier });
}

function addShield(state, amount, events) {
  if (amount <= 0) return;
  state.warden.shield += amount;
  events.push({ type: 'shield', x: state.warden.x, y: state.warden.y, amount });
}

function gainEnergy(state, amount, events) {
  if (amount <= 0) return;
  state.energy += amount;
  events.push({ type: 'energy', amount });
}

function damageWarden(state, amount, events) {
  if (amount <= 0 || state.warden.hp <= 0) return 0;
  let rem = amount;
  const blocked = Math.min(state.warden.shield, rem);
  state.warden.shield -= blocked;
  rem -= blocked;
  if (rem > 0) {
    state.warden.hp = Math.max(0, state.warden.hp - rem);
    // Taking unblocked damage resets Flow by 1 tier step
    if (state.flow > 0) {
      state.flow = Math.max(0, state.flow - 2);
    }
  }
  events.push({
    type: 'damage',
    targetId: 'warden',
    x: state.warden.x,
    y: state.warden.y,
    amount: rem,
    blocked,
  });
  return rem;
}

function damageHearth(state, hearth, amount, events) {
  if (!hearth || hearth.hp <= 0 || amount <= 0) return;
  if (hasCharm(state, 'hearthstone_core') && !hearth.armorUsed) {
    hearth.armorUsed = true;
    events.push({ type: 'hearth_block', x: hearth.x, y: hearth.y });
    return;
  }
  const actual = Math.min(hearth.hp, amount);
  hearth.hp -= actual;
  state.stats.hearthDamageTaken += actual;
  events.push({ type: 'hearth_hit', x: hearth.x, y: hearth.y, amount: actual });
}

function igniteTile(state, x, y, events) {
  if (!inBounds(x, y)) return;
  const tile = state.grid[y][x];
  if (tile.type === 'boulder' || tile.type === 'hearth') return;

  // Steam reaction if Water!
  if (tile.type === 'water') {
    const steamDmg = 1 + (hasCharm(state, 'frost_signet') ? 2 : 0);
    events.push({ type: 'steam', x, y });
    for (const n of getNeighbors(x, y)) {
      const u = getUnitAt(state, n.x, n.y);
      if (u && u.kind === 'enemy') {
        u.stunned = true;
        u.intent = computeEnemyIntent(state, u);
        damageEnemy(state, u, steamDmg, { source: 'steam' }, events);
      }
    }
    return;
  }

  const wasFire = tile.type === 'fire';
  const wasForest = tile.type === 'forest';
  tile.type = 'fire';

  if (!wasFire) {
    events.push({ type: 'tile_change', x, y, tileType: 'fire' });
    // Lyra passive: first tile ignited each turn grants +1 Energy
    if (state.warden.id === 'lyra' && !state.ignitedThisTurn) {
      state.ignitedThisTurn = true;
      gainEnergy(state, 1, events);
    }
    // Ember Flask charm
    if (hasCharm(state, 'ember_flask')) {
      for (const n of getNeighbors(x, y)) {
        const u = getUnitAt(state, n.x, n.y);
        if (u && u.kind === 'enemy') {
          damageEnemy(state, u, 1, { source: 'charm' }, events);
        }
      }
    }
    // Forest spreads fire to adjacent forests
    if (wasForest) {
      for (const n of getNeighbors(x, y)) {
        if (state.grid[n.y][n.x].type === 'forest') {
          igniteTile(state, n.x, n.y, events);
        }
      }
    }
  }

  const u = getUnitAt(state, x, y);
  if (u && u.kind === 'enemy') {
    u.burn = (u.burn || 0) + 1;
  }
}

function createTerrainTile(state, x, y, newType, events) {
  if (!inBounds(x, y)) return false;
  const tile = state.grid[y][x];
  if (tile.type === 'hearth' || tile.type === 'water') return false;
  tile.type = newType;
  tile.hp = newType === 'boulder' ? 2 : 0;
  events.push({ type: 'tile_change', x, y, tileType: newType });
  if (state.warden.id === 'bram') {
    addShield(state, 2, events);
  }
  return true;
}

function crackBoulder(state, x, y, dmg, events) {
  const tile = state.grid[y]?.[x];
  if (!tile || tile.type !== 'boulder') return;
  tile.hp -= dmg;
  if (tile.hp <= 0) {
    tile.type = 'grass';
    tile.hp = 0;
    events.push({ type: 'boulder_break', x, y });
    if (hasCharm(state, 'root_pendant')) {
      for (const e of state.enemies.slice()) {
        if (e.hp > 0) damageEnemy(state, e, 1, { source: 'charm' }, events);
      }
    }
  } else {
    events.push({ type: 'boulder_crack', x, y, hp: tile.hp });
  }
}

function handleEnemyDeath(state, enemy, cause, events) {
  if (enemy._deathHandled) return;
  enemy._deathHandled = true;
  state.stats.enemiesDefeated += 1;
  state.stats.killsThisBattle += 1;
  events.push({ type: 'death', unitId: enemy.uid, x: enemy.x, y: enemy.y, cause });

  const def = ENEMY_DEFS[enemy.id];
  if (def?.explodesOnDeath) {
    events.push({ type: 'explode', x: enemy.x, y: enemy.y });
    for (const n of getNeighbors(enemy.x, enemy.y)) {
      const u = getUnitAt(state, n.x, n.y);
      if (u && u.kind === 'enemy') {
        damageEnemy(state, u, 2, { source: 'explosion' }, events);
        if (u.hp > 0) pushUnit(state, u, n.dx, n.dy, 1, { domino: false }, events);
      } else if (u && u.kind === 'warden') {
        damageWarden(state, 2, events);
      }
    }
  }

  if (def?.splitsOnDeath && cause !== 'drown') {
    // Spawn up to 2 mini slimes on adjacent empty tiles
    let spawned = 0;
    for (const n of getNeighbors(enemy.x, enemy.y)) {
      if (spawned >= 2) break;
      const tile = state.grid[n.y][n.x];
      if (!isTileWalkable(tile, false) || isSquareOccupied(state, n.x, n.y)) continue;
      const mini = buildEnemyInstance(ENEMY_DEFS.sporeling, `e_${state.nextEnemySeq++}`, n.x, n.y, state.act, state.blightLevel);
      mini.name = 'Mini Slime';
      mini.id = 'splitting_slime';
      mini.maxHp = 3;
      mini.hp = 3;
      mini.intent = computeEnemyIntent(state, mini);
      state.enemies.push(mini);
      events.push({ type: 'spawn', unitId: mini.uid, x: n.x, y: n.y });
      spawned++;
    }
  }
}

export function damageEnemy(state, enemy, amount, opts = {}, events = []) {
  if (!enemy || enemy.hp <= 0 || amount <= 0) return 0;
  let dmg = amount;
  // Armor reduces direct non-collision/non-drown/non-burn damage by 1 unless armorBroken
  if (enemy.armored && !enemy.armorBroken && !opts.ignoreArmor) {
    dmg = Math.max(0, dmg - 1);
  }
  const dealt = Math.min(enemy.hp, dmg);
  enemy.hp -= dealt;
  events.push({
    type: 'damage',
    targetId: enemy.uid,
    x: enemy.x,
    y: enemy.y,
    amount: dealt,
    source: opts.source || 'hit',
  });
  if (enemy.hp <= 0) {
    handleEnemyDeath(state, enemy, opts.source || 'hit', events);
  }
  return dealt;
}

function applyTileEntryEffects(state, unit, events, isPush = false) {
  const tile = state.grid[unit.y][unit.x];
  if (!tile || unit.hp <= 0) return;

  if (tile.type === 'water') {
    if (unit.kind === 'enemy' && !unit.flying) {
      if (unit.isBoss) {
        // Bosses resist instant-kill drown: take heavy 5 damage + stun + lose armor
        unit.armorBroken = true;
        unit.stunned = true;
        unit.intent = computeEnemyIntent(state, unit);
        damageEnemy(state, unit, 5, { source: 'water', ignoreArmor: true }, events);
        events.push({ type: 'splash', x: unit.x, y: unit.y });
      } else {
        unit.hp = 0;
        state.stats.drowned += 1;
        addFlow(state, 1, events);
        if (hasCharm(state, 'sunken_bell')) {
          state.warden.hp = Math.min(state.warden.maxHp, state.warden.hp + 2);
          addFlow(state, 1, events);
        }
        events.push({ type: 'drown', unitId: unit.uid, x: unit.x, y: unit.y });
        handleEnemyDeath(state, unit, 'drown', events);
      }
    }
    return;
  }

  if (tile.type === 'bramble') {
    const bDmg = 2 + (state.mutatorId === 'bramble_kingdom' ? 1 : 0) + (isPush && hasCharm(state, 'bramble_crown') ? 2 : 0);
    if (unit.kind === 'enemy') {
      damageEnemy(state, unit, bDmg, { source: 'bramble', ignoreArmor: true }, events);
      if (isPush) addFlow(state, 1, events);
    } else if (unit.kind === 'warden') {
      damageWarden(state, 1, events);
    }
    return;
  }

  if (tile.type === 'fire') {
    if (unit.kind === 'enemy') {
      unit.burn = (unit.burn || 0) + 2;
      damageEnemy(state, unit, 2, { source: 'fire', ignoreArmor: true }, events);
      if (isPush) addFlow(state, 1, events);
    } else if (unit.kind === 'warden') {
      damageWarden(state, 1, events);
    }
  }
}

export function pushUnit(state, unit, dx, dy, dist, opts = {}, events = []) {
  if (!unit || unit.hp <= 0 || dist <= 0) return;
  const blessingPush = state.blessings?.includes('gale_winds') && unit.kind === 'enemy' ? 1 : 0;
  const totalDist = dist + (state.mutatorId === 'gale_season' && unit.kind === 'enemy' ? 1 : 0) + blessingPush;

  let rowanBonus = 0;
  if (unit.kind === 'enemy' && state.warden.id === 'rowan' && !state.pushedThisTurn) {
    state.pushedThisTurn = true;
    rowanBonus = 1;
  }
  const windchimeBonus = hasCharm(state, 'windchime') ? 1 : 0;

  for (let step = 0; step < totalDist; step++) {
    if (unit.hp <= 0) break;
    const nx = unit.x + dx;
    const ny = unit.y + dy;

    if (!inBounds(nx, ny)) {
      // Wall bump
      const colDmg = 1 + rowanBonus + windchimeBonus;
      state.stats.collisions += 1;
      events.push({ type: 'collide', x: unit.x, y: unit.y, against: 'wall', dx, dy });
      if (unit.kind === 'enemy') {
        unit.armorBroken = true;
        damageEnemy(state, unit, colDmg, { source: 'collision', ignoreArmor: true }, events);
        addFlow(state, 1, events);
      } else {
        damageWarden(state, 1, events);
      }
      break;
    }

    const nextTile = state.grid[ny][nx];
    if (nextTile.type === 'boulder') {
      const colDmg = 2 + rowanBonus + windchimeBonus;
      state.stats.collisions += 1;
      events.push({ type: 'collide', x: nx, y: ny, against: 'boulder', dx, dy });
      if (unit.kind === 'enemy') {
        unit.armorBroken = true;
        damageEnemy(state, unit, colDmg, { source: 'collision', ignoreArmor: true }, events);
        addFlow(state, 1, events);
      } else {
        damageWarden(state, 2, events);
      }
      crackBoulder(state, nx, ny, 1, events);
      break;
    }

    const hearth = getHearthAt(state, nx, ny);
    if (hearth) {
      const colDmg = 1 + rowanBonus + windchimeBonus;
      state.stats.collisions += 1;
      events.push({ type: 'collide', x: nx, y: ny, against: 'hearth', dx, dy });
      if (unit.kind === 'enemy') {
        damageEnemy(state, unit, colDmg, { source: 'collision', ignoreArmor: true }, events);
        damageHearth(state, hearth, 1, events);
      }
      break;
    }

    const blocker = getUnitAt(state, nx, ny);
    if (blocker) {
      const colDmg = 2 + rowanBonus + windchimeBonus;
      state.stats.collisions += 1;
      events.push({ type: 'collide', x: nx, y: ny, against: 'unit', dx, dy });
      if (unit.kind === 'enemy') {
        unit.armorBroken = true;
        damageEnemy(state, unit, colDmg, { source: 'collision', ignoreArmor: true }, events);
      } else {
        damageWarden(state, 2, events);
      }
      if (blocker.kind === 'enemy') {
        blocker.armorBroken = true;
        damageEnemy(state, blocker, colDmg, { source: 'collision', ignoreArmor: true }, events);
      } else {
        damageWarden(state, 2, events);
      }
      addFlow(state, 1, events);

      if (opts.domino && blocker.hp > 0) {
        const remDist = totalDist - step - 1;
        if (remDist > 0) {
          pushUnit(state, blocker, dx, dy, remDist, { domino: false }, events);
        }
      }
      break;
    }

    // Move 1 square
    const fx = unit.x;
    const fy = unit.y;
    unit.x = nx;
    unit.y = ny;
    events.push({ type: 'move', unitId: unit.uid, fromX: fx, fromY: fy, toX: nx, toY: ny, isPush: true });
    applyTileEntryEffects(state, unit, events, true);
  }

  if (unit.kind === 'enemy' && unit.hp > 0) {
    refreshEnemyIntentAfterMove(state, unit);
  }
}

export function getValidStepTargets(state) {
  if (state.phase !== 'player' || state.stepsLeft <= 0) return [];
  const res = [];
  for (const n of getNeighbors(state.warden.x, state.warden.y)) {
    const tile = state.grid[n.y][n.x];
    if (!isTileWalkable(tile, false)) continue;
    if (isSquareOccupied(state, n.x, n.y)) continue;
    res.push({ x: n.x, y: n.y });
  }
  return res;
}

export function getValidTargets(state, card) {
  if (!card || state.phase !== 'player') return [];
  const def = CARD_DEFS[card.id];
  const stats = getCardStats(card);
  const range = stats.range ?? def.range;
  const w = state.warden;
  const out = [];

  if (def.targetType === 'self') {
    return [{ x: w.x, y: w.y }];
  }

  if (def.targetType === 'adjacent_enemy') {
    for (const n of getNeighbors(w.x, w.y)) {
      const u = getUnitAt(state, n.x, n.y);
      if (u && u.kind === 'enemy') out.push({ x: n.x, y: n.y });
    }
    return out;
  }

  if (def.targetType === 'cardinal_dir') {
    return getNeighbors(w.x, w.y).map((n) => ({ x: n.x, y: n.y }));
  }

  if (def.targetType === 'any_enemy') {
    for (const e of state.enemies) {
      if (e.hp > 0 && manhattan(w, e) <= range) out.push({ x: e.x, y: e.y });
    }
    return out;
  }

  if (def.targetType === 'empty_tile') {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (manhattan(w, { x, y }) === 0 || manhattan(w, { x, y }) > range) continue;
        if (!isTileWalkable(state.grid[y][x], false)) continue;
        if (isSquareOccupied(state, x, y)) continue;
        out.push({ x, y });
      }
    }
    return out;
  }

  if (def.targetType === 'line_empty') {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      for (let i = 1; i <= range; i++) {
        const nx = w.x + dx * i;
        const ny = w.y + dy * i;
        if (!inBounds(nx, ny)) break;
        const tile = state.grid[ny][nx];
        if (!isTileWalkable(tile, false) || isSquareOccupied(state, nx, ny)) break;
        out.push({ x: nx, y: ny });
      }
    }
    return out;
  }

  if (def.targetType === 'line_enemy') {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ray = lineRay(state.grid, w.x, w.y, dx, dy, range);
      for (const t of ray.tiles) {
        const u = getUnitAt(state, t.x, t.y);
        if (u && u.kind === 'enemy') {
          out.push({ x: t.x, y: t.y });
          break; // line hits first enemy
        }
        if (getHearthAt(state, t.x, t.y)) break;
      }
    }
    return out;
  }

  if (def.targetType === 'line_tile') {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ray = lineRay(state.grid, w.x, w.y, dx, dy, range);
      for (const t of ray.tiles) out.push(t);
    }
    return out;
  }

  if (def.targetType === 'boulder_tile') {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (state.grid[y][x].type === 'boulder' && manhattan(w, { x, y }) <= range) {
          out.push({ x, y });
        }
      }
    }
    return out;
  }

  if (def.targetType === 'any_tile') {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (manhattan(w, { x, y }) <= range) out.push({ x, y });
      }
    }
    return out;
  }

  return out;
}

function checkBattleEnd(state) {
  if (state.warden.hp <= 0) {
    state.phase = 'defeat';
    state.outcomeReason = 'Your Warden fell in battle.';
    return true;
  }
  if (state.hearths.every((h) => h.hp <= 0)) {
    state.phase = 'defeat';
    state.outcomeReason = 'All Village Hearths were extinguished.';
    return true;
  }
  const aliveEnemies = state.enemies.filter((e) => e.hp > 0);
  if (aliveEnemies.length === 0 && state.pendingSpawns.length === 0 && state.turn >= state.maxWaves) {
    state.phase = 'victory';
    state.outcomeReason = 'All waves cleared!';
    return true;
  }
  // Also allow early victory if all enemies + pending spawns cleared AND wave >= 2 (or non-boss wave cleared)
  if (aliveEnemies.length === 0 && state.pendingSpawns.length === 0) {
    state.phase = 'victory';
    state.outcomeReason = 'Field secured!';
    return true;
  }
  return false;
}

function resolveCardEffect(state, card, target, rng, events) {
  const stats = getCardStats(card);
  const w = state.warden;
  const mult = getFlowMultiplier(state.flow);
  const mutBonus = state.mutatorId === 'glass_blades' ? 1 : 0;
  const scaleDmg = (base) => Math.round((base + mutBonus) * mult);
  const meleeBonus = hasCharm(state, 'thorn_gauntlet') ? 1 : 0;
  const rangedBonus = hasCharm(state, 'amber_lens') ? 1 : 0;

  const enemy = target ? getUnitAt(state, target.x, target.y) : null;
  const dirFromWarden = target
    ? { dx: Math.sign(target.x - w.x), dy: Math.sign(target.y - w.y) }
    : { dx: 0, dy: 0 };

  switch (card.id) {
    case 'hearth_slash': {
      if (enemy?.kind === 'enemy') {
        damageEnemy(state, enemy, scaleDmg(stats.dmg + meleeBonus), { source: 'slash' }, events);
      }
      break;
    }
    case 'iron_guard': {
      addShield(state, stats.shield, events);
      break;
    }
    case 'shield_bash': {
      addShield(state, stats.shield, events);
      if (enemy?.kind === 'enemy') {
        damageEnemy(state, enemy, scaleDmg(stats.dmg + meleeBonus), { source: 'slash' }, events);
        if (enemy.hp > 0) pushUnit(state, enemy, dirFromWarden.dx, dirFromWarden.dy, stats.push, {}, events);
      }
      break;
    }
    case 'vaulting_leap': {
      const fx = w.x;
      const fy = w.y;
      w.x = target.x;
      w.y = target.y;
      events.push({ type: 'move', unitId: 'warden', fromX: fx, fromY: fy, toX: target.x, toY: target.y });
      applyTileEntryEffects(state, w, events, false);
      for (const n of getNeighbors(w.x, w.y)) {
        const u = getUnitAt(state, n.x, n.y);
        if (u?.kind === 'enemy') pushUnit(state, u, n.dx, n.dy, stats.push, {}, events);
      }
      break;
    }
    case 'whirlwind': {
      for (const n of getNeighbors(w.x, w.y)) {
        const u = getUnitAt(state, n.x, n.y);
        if (u?.kind === 'enemy') {
          damageEnemy(state, u, scaleDmg(stats.dmg + meleeBonus), { source: 'slash' }, events);
          if (u.hp > 0) pushUnit(state, u, n.dx, n.dy, stats.push, {}, events);
        }
      }
      break;
    }
    case 'crescendo_blade': {
      if (enemy?.kind === 'enemy') {
        const tier = getFlowTier(state.flow);
        damageEnemy(state, enemy, scaleDmg(stats.dmg + tier * stats.scale + meleeBonus), { source: 'slash' }, events);
      }
      break;
    }
    case 'momentum_strike': {
      if (enemy?.kind === 'enemy') {
        damageEnemy(state, enemy, scaleDmg(stats.dmg + meleeBonus), { source: 'slash' }, events);
        if (enemy.hp > 0) pushUnit(state, enemy, dirFromWarden.dx, dirFromWarden.dy, stats.push, {}, events);
      }
      break;
    }
    case 'counter_stance': {
      addShield(state, stats.shield, events);
      w.counterReady = { dmg: stats.counterDmg, push: stats.counterPush };
      break;
    }
    case 'twin_fang': {
      if (enemy?.kind === 'enemy') {
        for (let i = 0; i < stats.hits; i++) {
          if (enemy.hp <= 0) break;
          damageEnemy(state, enemy, scaleDmg(stats.dmg + meleeBonus), { source: 'slash' }, events);
        }
        addFlow(state, 1, events);
      }
      break;
    }
    case 'gale_strike': {
      if (enemy?.kind === 'enemy') {
        events.push({ type: 'projectile', fromX: w.x, fromY: w.y, toX: enemy.x, toY: enemy.y, kind: 'gale' });
        damageEnemy(state, enemy, scaleDmg(stats.dmg + rangedBonus), { source: 'gale' }, events);
        if (enemy.hp > 0) pushUnit(state, enemy, dirFromWarden.dx, dirFromWarden.dy, stats.push, {}, events);
      }
      break;
    }
    case 'zephyr_pull': {
      if (enemy?.kind === 'enemy') {
        events.push({ type: 'projectile', fromX: w.x, fromY: w.y, toX: enemy.x, toY: enemy.y, kind: 'gale' });
        damageEnemy(state, enemy, scaleDmg(stats.dmg + rangedBonus), { source: 'gale' }, events);
        if (enemy.hp > 0) pushUnit(state, enemy, -dirFromWarden.dx, -dirFromWarden.dy, stats.pull, {}, events);
      }
      break;
    }
    case 'cyclone_swap': {
      if (enemy?.kind === 'enemy') {
        const wx = w.x;
        const wy = w.y;
        const ex = enemy.x;
        const ey = enemy.y;
        w.x = ex;
        w.y = ey;
        enemy.x = wx;
        enemy.y = wy;
        events.push({ type: 'move', unitId: 'warden', fromX: wx, fromY: wy, toX: ex, toY: ey });
        events.push({ type: 'move', unitId: enemy.uid, fromX: ex, fromY: ey, toX: wx, toY: wy, isPush: true });
        refreshEnemyIntentAfterMove(state, enemy);
        addShield(state, stats.shield, events);
      }
      break;
    }
    case 'wind_wall': {
      const dx = Math.abs(target.x - w.x) >= Math.abs(target.y - w.y) ? Math.sign(target.x - w.x) : 0;
      const dy = dx === 0 ? Math.sign(target.y - w.y) : 0;
      const ray = lineRay(state.grid, w.x, w.y, dx, dy, 5);
      // Push farthest enemies first so they don't prematurely clog
      const hitEnemies = [];
      for (const t of ray.tiles) {
        const u = getUnitAt(state, t.x, t.y);
        if (u?.kind === 'enemy') hitEnemies.push(u);
      }
      hitEnemies.reverse();
      for (const u of hitEnemies) {
        damageEnemy(state, u, scaleDmg(stats.dmg + rangedBonus), { source: 'gale' }, events);
        if (u.hp > 0) pushUnit(state, u, dx, dy, stats.push, {}, events);
      }
      break;
    }
    case 'tempest_kick': {
      if (enemy?.kind === 'enemy') {
        damageEnemy(state, enemy, scaleDmg(stats.dmg + meleeBonus), { source: 'slash' }, events);
        if (enemy.hp > 0) pushUnit(state, enemy, dirFromWarden.dx, dirFromWarden.dy, stats.push, { domino: true }, events);
      }
      break;
    }
    case 'slipstream': {
      state.stepsLeft += stats.steps;
      if (stats.shield) addShield(state, stats.shield, events);
      drawCards(state, rng, stats.draw, events);
      break;
    }
    case 'vortex_call': {
      const affected = state.enemies
        .filter((e) => e.hp > 0 && manhattan(e, target) <= 2 && manhattan(e, target) > 0)
        .sort((a, b) => manhattan(a, target) - manhattan(b, target));
      for (const e of affected) {
        const dx = Math.abs(target.x - e.x) >= Math.abs(target.y - e.y) ? Math.sign(target.x - e.x) : 0;
        const dy = dx === 0 ? Math.sign(target.y - e.y) : 0;
        damageEnemy(state, e, scaleDmg(stats.dmg), { source: 'gale' }, events);
        if (e.hp > 0) pushUnit(state, e, dx, dy, 1, {}, events);
      }
      break;
    }
    case 'tailwind_step': {
      const fx = w.x;
      const fy = w.y;
      w.x = target.x;
      w.y = target.y;
      events.push({ type: 'move', unitId: 'warden', fromX: fx, fromY: fy, toX: target.x, toY: target.y });
      applyTileEntryEffects(state, w, events, false);
      addFlow(state, stats.flow, events);
      if (stats.draw) drawCards(state, rng, stats.draw, events);
      break;
    }
    case 'hurricane': {
      const dx = Math.sign(target.x - w.x);
      const dy = Math.sign(target.y - w.y);
      const ordered = state.enemies
        .filter((e) => e.hp > 0)
        .sort((a, b) => (b.x * dx + b.y * dy) - (a.x * dx + a.y * dy));
      for (const e of ordered) {
        damageEnemy(state, e, scaleDmg(stats.dmg), { source: 'gale' }, events);
        if (e.hp > 0) pushUnit(state, e, dx, dy, stats.push, {}, events);
      }
      break;
    }
    case 'cinder_dart': {
      if (enemy?.kind === 'enemy') {
        events.push({ type: 'projectile', fromX: w.x, fromY: w.y, toX: enemy.x, toY: enemy.y, kind: 'fire' });
        enemy.burn = (enemy.burn || 0) + stats.burn;
        damageEnemy(state, enemy, scaleDmg(stats.dmg + rangedBonus), { source: 'fire' }, events);
        igniteTile(state, target.x, target.y, events);
      }
      break;
    }
    case 'scorch_trail': {
      const dx = Math.sign(target.x - w.x);
      const dy = Math.sign(target.y - w.y);
      const dist = manhattan(w, target);
      const fx = w.x;
      const fy = w.y;
      for (let i = 0; i < dist; i++) {
        igniteTile(state, fx + dx * i, fy + dy * i, events);
      }
      w.x = target.x;
      w.y = target.y;
      events.push({ type: 'move', unitId: 'warden', fromX: fx, fromY: fy, toX: target.x, toY: target.y });
      break;
    }
    case 'wildfire_seed': {
      igniteTile(state, target.x, target.y, events);
      if (enemy?.kind === 'enemy') {
        enemy.burn = (enemy.burn || 0) + stats.burn;
        damageEnemy(state, enemy, scaleDmg(stats.dmg), { source: 'fire' }, events);
      }
      break;
    }
    case 'hearth_mending': {
      addShield(state, stats.shield, events);
      for (const h of state.hearths) {
        if (h.hp > 0 && h.hp < h.maxHp) {
          h.hp = Math.min(h.maxHp, h.hp + 1);
          events.push({ type: 'heal', x: h.x, y: h.y, amount: 1 });
        }
      }
      state.healValleyFlame = (state.healValleyFlame || 0) + stats.flame;
      break;
    }
    case 'pyroclasm': {
      for (const e of state.enemies.slice()) {
        if (e.hp > 0 && e.burn > 0) {
          events.push({ type: 'explode', x: e.x, y: e.y });
          damageEnemy(state, e, scaleDmg(stats.dmg), { source: 'fire' }, events);
          for (const n of getNeighbors(e.x, e.y)) {
            const adj = getUnitAt(state, n.x, n.y);
            if (adj?.kind === 'enemy') {
              adj.burn = (adj.burn || 0) + stats.burn;
              damageEnemy(state, adj, scaleDmg(stats.dmg), { source: 'fire' }, events);
            }
          }
        }
      }
      break;
    }
    case 'lantern_beam': {
      const dx = Math.abs(target.x - w.x) >= Math.abs(target.y - w.y) ? Math.sign(target.x - w.x) : 0;
      const dy = dx === 0 ? Math.sign(target.y - w.y) : 0;
      const ray = lineRay(state.grid, w.x, w.y, dx, dy, 5);
      for (const t of ray.tiles) {
        igniteTile(state, t.x, t.y, events);
        const u = getUnitAt(state, t.x, t.y);
        if (u?.kind === 'enemy') {
          u.burn = (u.burn || 0) + stats.burn;
          damageEnemy(state, u, scaleDmg(stats.dmg + rangedBonus), { source: 'fire' }, events);
        }
      }
      break;
    }
    case 'ember_step': {
      const fx = w.x;
      const fy = w.y;
      w.x = target.x;
      w.y = target.y;
      events.push({ type: 'move', unitId: 'warden', fromX: fx, fromY: fy, toX: target.x, toY: target.y });
      igniteTile(state, fx, fy, events);
      for (const n of getNeighbors(w.x, w.y)) {
        const u = getUnitAt(state, n.x, n.y);
        if (u?.kind === 'enemy') damageEnemy(state, u, scaleDmg(stats.dmg), { source: 'fire' }, events);
      }
      break;
    }
    case 'forge_hammer': {
      if (enemy?.kind === 'enemy') {
        const bonus = enemy.burn > 0 ? stats.bonusBurnDmg : 0;
        damageEnemy(state, enemy, scaleDmg(stats.dmg + bonus + meleeBonus), { source: 'slash' }, events);
        if (enemy.hp > 0) pushUnit(state, enemy, dirFromWarden.dx, dirFromWarden.dy, stats.push, {}, events);
      }
      break;
    }
    case 'solar_flare': {
      const spots = [
        target,
        ...getNeighbors(target.x, target.y).map((n) => ({ x: n.x, y: n.y })),
      ];
      for (const s of spots) {
        igniteTile(state, s.x, s.y, events);
        const u = getUnitAt(state, s.x, s.y);
        if (u?.kind === 'enemy') {
          u.stunned = true;
          u.burn = (u.burn || 0) + stats.burn;
          u.intent = computeEnemyIntent(state, u);
          damageEnemy(state, u, scaleDmg(stats.dmg), { source: 'fire' }, events);
        }
      }
      break;
    }
    case 'grow_bramble': {
      createTerrainTile(state, target.x, target.y, 'bramble', events);
      for (const n of getNeighbors(target.x, target.y)) {
        const u = getUnitAt(state, n.x, n.y);
        if (u?.kind === 'enemy') damageEnemy(state, u, scaleDmg(stats.dmg), { source: 'bramble' }, events);
      }
      break;
    }
    case 'raise_boulder': {
      createTerrainTile(state, target.x, target.y, 'boulder', events);
      for (const n of getNeighbors(target.x, target.y)) {
        const u = getUnitAt(state, n.x, n.y);
        if (u?.kind === 'enemy') {
          damageEnemy(state, u, scaleDmg(stats.dmg), { source: 'rock' }, events);
          if (u.hp > 0) pushUnit(state, u, n.dx, n.dy, stats.push, {}, events);
        }
      }
      break;
    }
    case 'vine_snare': {
      if (enemy?.kind === 'enemy') {
        events.push({ type: 'projectile', fromX: w.x, fromY: w.y, toX: enemy.x, toY: enemy.y, kind: 'root' });
        enemy.rooted = true;
        damageEnemy(state, enemy, scaleDmg(stats.dmg + rangedBonus), { source: 'root' }, events);
        if (enemy.hp > 0) pushUnit(state, enemy, -dirFromWarden.dx, -dirFromWarden.dy, stats.pull, {}, events);
      }
      break;
    }
    case 'stone_shatter': {
      if (state.grid[target.y][target.x].type === 'boulder') {
        crackBoulder(state, target.x, target.y, 99, events);
        for (const n of getNeighbors(target.x, target.y)) {
          const u = getUnitAt(state, n.x, n.y);
          if (u?.kind === 'enemy') {
            damageEnemy(state, u, scaleDmg(stats.dmg), { source: 'rock', ignoreArmor: true }, events);
            if (u.hp > 0) pushUnit(state, u, n.dx, n.dy, stats.push, {}, events);
          }
        }
      }
      break;
    }
    case 'living_canopy': {
      addShield(state, stats.shield, events);
      let made = 0;
      for (const n of getNeighbors(w.x, w.y)) {
        if (made >= stats.forests) break;
        if (state.grid[n.y][n.x].type === 'grass' && !isSquareOccupied(state, n.x, n.y)) {
          if (createTerrainTile(state, n.x, n.y, 'forest', events)) made++;
        }
      }
      break;
    }
    case 'quake_stomp': {
      for (const n of getNeighbors(w.x, w.y)) {
        const u = getUnitAt(state, n.x, n.y);
        if (u?.kind === 'enemy') {
          u.stunned = true;
          u.intent = computeEnemyIntent(state, u);
          damageEnemy(state, u, scaleDmg(stats.dmg), { source: 'rock' }, events);
        }
      }
      break;
    }
    case 'tacticians_eye': {
      drawCards(state, rng, stats.draw, events);
      addFlow(state, stats.flow, events);
      break;
    }
    case 'chrono_spark': {
      gainEnergy(state, stats.energy, events);
      drawCards(state, rng, stats.draw, events);
      break;
    }
    case 'sunstone_prism': {
      state.echoNextCard += stats.echoes;
      break;
    }
  }
}

export function playCard(state, handIndex, target) {
  if (state.phase !== 'player') return { ok: false, error: 'Not player phase', state, events: [] };
  const card = state.hand[handIndex];
  if (!card) return { ok: false, error: 'Invalid card index', state, events: [] };

  const cost = getCardCost(card, { flowTier: getFlowTier(state.flow) });
  if (state.energy < cost) return { ok: false, error: 'Not enough energy', state, events: [] };

  const valid = getValidTargets(state, card);
  const chosen = target || (CARD_DEFS[card.id].targetType === 'self' ? { x: state.warden.x, y: state.warden.y } : null);
  if (!chosen || !valid.some((v) => v.x === chosen.x && v.y === chosen.y)) {
    return { ok: false, error: 'Invalid target', state, events: [] };
  }

  const rng = SeededRNG.fromState(state.rngState);
  const events = [{ type: 'card_play', cardId: card.id, name: getCardDisplayName(card) }];

  state.energy -= cost;
  state.hand.splice(handIndex, 1);
  state.cardsPlayedBattle += 1;
  state.cardsPlayedTurn += 1;

  // Pebble of Echoes: every 4th card grants +1 Energy
  if (hasCharm(state, 'pebble_of_echoes') && state.cardsPlayedBattle % 4 === 0) {
    gainEnergy(state, 1, events);
  }

  const repeats = card.id !== 'sunstone_prism' && state.echoNextCard > 0 ? 2 : 1;
  if (card.id !== 'sunstone_prism' && state.echoNextCard > 0) {
    state.echoNextCard = Math.max(0, state.echoNextCard - 1);
  }

  for (let r = 0; r < repeats; r++) {
    resolveCardEffect(state, card, chosen, rng, events);
    if (checkBattleEnd(state)) break;
  }

  const def = CARD_DEFS[card.id];
  if (def.tags.includes('exhaust')) {
    state.exhaustPile.push(card);
  } else {
    state.discardPile.push(card);
  }

  // Refresh enemy intents in case tiles/positions changed
  for (const e of state.enemies) {
    if (e.hp > 0) refreshEnemyIntentAfterMove(state, e);
  }

  checkBattleEnd(state);
  state.rngState = rng.getState();

  return { ok: true, state, events };
}

export function takeFreeStep(state, target) {
  if (state.phase !== 'player' || state.stepsLeft <= 0) {
    return { ok: false, error: 'No steps left', state, events: [] };
  }
  const valid = getValidStepTargets(state);
  if (!target || !valid.some((v) => v.x === target.x && v.y === target.y)) {
    return { ok: false, error: 'Invalid step target', state, events: [] };
  }

  const events = [];
  const fx = state.warden.x;
  const fy = state.warden.y;
  state.warden.x = target.x;
  state.warden.y = target.y;
  state.stepsLeft -= 1;

  events.push({ type: 'move', unitId: 'warden', fromX: fx, fromY: fy, toX: target.x, toY: target.y });
  applyTileEntryEffects(state, state.warden, events, false);

  if (hasCharm(state, 'iron_stirrup')) {
    addShield(state, 2, events);
  }
  if (hasCharm(state, 'gale_feather') && !state.firstStepFlowUsed) {
    state.firstStepFlowUsed = true;
    addFlow(state, 1, events);
  }

  checkBattleEnd(state);
  return { ok: true, state, events };
}

export function useSignatureArt(state) {
  if (state.phase !== 'player') return { ok: false, error: 'Not player phase', state, events: [] };
  const threshold = getSignatureThreshold(state);
  if (state.sigCharge < threshold) {
    return { ok: false, error: 'Signature not ready', state, events: [] };
  }
  const events = [{ type: 'signature', wardenId: state.warden.id }];
  state.sigCharge = 0;

  if (state.warden.id === 'rowan') {
    for (const e of state.enemies.slice()) {
      if (e.hp > 0 && manhattan(state.warden, e) <= 2) {
        const dx = Math.abs(e.x - state.warden.x) >= Math.abs(e.y - state.warden.y) ? (Math.sign(e.x - state.warden.x) || 1) : 0;
        const dy = dx === 0 ? (Math.sign(e.y - state.warden.y) || 1) : 0;
        pushUnit(state, e, dx, dy, 2, { domino: true }, events);
      }
    }
    addFlow(state, 1, events);
  } else if (state.warden.id === 'lyra') {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (state.grid[y][x].type === 'fire') {
          events.push({ type: 'explode', x, y });
          for (const e of state.enemies.slice()) {
            if (e.hp > 0 && manhattan(e, { x, y }) <= 1) {
              damageEnemy(state, e, 4, { source: 'fire' }, events);
            }
          }
        }
      }
    }
    for (const e of state.enemies.slice()) {
      if (e.hp > 0 && e.burn > 0) {
        events.push({ type: 'explode', x: e.x, y: e.y });
        damageEnemy(state, e, 4, { source: 'fire' }, events);
      }
    }
  } else if (state.warden.id === 'bram') {
    // Pull every enemy 1 tile toward nearest boulder or edge, and deal 4 to enemies beside boulders
    for (const e of state.enemies.slice()) {
      if (e.hp <= 0) continue;
      let nearest = null;
      let bestDist = Infinity;
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          if (state.grid[y][x].type === 'boulder') {
            const d = manhattan(e, { x, y });
            if (d < bestDist) {
              bestDist = d;
              nearest = { x, y };
            }
          }
        }
      }
      if (nearest) {
        const dx = Math.abs(nearest.x - e.x) >= Math.abs(nearest.y - e.y) ? Math.sign(nearest.x - e.x) : 0;
        const dy = dx === 0 ? Math.sign(nearest.y - e.y) : 0;
        pushUnit(state, e, dx, dy, 1, {}, events);
      }
      const nextToBoulder = getNeighbors(e.x, e.y).some((n) => state.grid[n.y][n.x].type === 'boulder');
      if (e.hp > 0 && nextToBoulder) {
        damageEnemy(state, e, 4, { source: 'rock' }, events);
      }
    }
  }

  checkBattleEnd(state);
  return { ok: true, state, events };
}

export function resetTurnSundial(state) {
  const charges = state.sundialCharges ?? (state.sundialUsed ? 0 : 1);
  if (state.phase !== 'player' || charges <= 0 || !state.turnStartSnapshot) {
    return { ok: false, state };
  }
  const nextCharges = charges - 1;
  const restored = cloneBattleState(state.turnStartSnapshot);
  restored.sundialCharges = nextCharges;
  restored.sundialUsed = nextCharges <= 0;
  restored.turnStartSnapshot = cloneBattleState(restored);
  restored.turnStartSnapshot.turnStartSnapshot = null;
  return { ok: true, state: restored };
}

export function getThreatSummary(state) {
  if (!state) return [];
  const threats = [];
  const alive = state.enemies.filter((e) => e.hp > 0);
  alive.forEach((e, idx) => {
    const intent = e.intent;
    if (!intent || intent.kind === 'idle' || intent.kind === 'stunned' || !intent.tiles?.length) return;
    let hitsHearth = false;
    let hitsWarden = false;
    for (const t of intent.tiles) {
      if (state.hearths.some((h) => h.hp > 0 && h.x === t.x && h.y === t.y)) hitsHearth = true;
      if (state.warden && state.warden.hp > 0 && state.warden.x === t.x && state.warden.y === t.y) hitsWarden = true;
    }
    threats.push({
      order: idx + 1,
      enemyUid: e.uid,
      enemyName: e.name,
      intentLabel: intent.label,
      dmg: intent.dmg || 0,
      hitsHearth,
      hitsWarden,
    });
  });
  return threats;
}

// Pure, zero-mutation card preview simulation
export function simulateCardPreview(state, handIndex, target) {
  const card = state.hand[handIndex];
  if (!card) return null;
  const cost = getCardCost(card, { flowTier: getFlowTier(state.flow) });
  if (state.energy < cost) return null;

  const sim = cloneBattleState(state);
  const res = playCard(sim, handIndex, target);
  if (!res.ok) return null;

  const unitDeltas = [];
  for (const beforeE of state.enemies) {
    if (beforeE.hp <= 0) continue;
    const afterE = sim.enemies.find((e) => e.uid === beforeE.uid);
    const afterHp = afterE ? Math.max(0, afterE.hp) : 0;
    const hpDelta = afterHp - beforeE.hp;
    const moved = afterE && (afterE.x !== beforeE.x || afterE.y !== beforeE.y);
    const drowned = res.events.some((ev) => ev.type === 'drown' && ev.unitId === beforeE.uid);
    if (hpDelta !== 0 || moved || drowned || afterE?.stunned) {
      unitDeltas.push({
        uid: beforeE.uid,
        fromX: beforeE.x,
        fromY: beforeE.y,
        toX: afterE ? afterE.x : beforeE.x,
        toY: afterE ? afterE.y : beforeE.y,
        hpDelta,
        ko: afterHp <= 0,
        drowned,
        stunned: Boolean(afterE?.stunned && !beforeE.stunned),
      });
    }
  }

  const collisions = res.events.filter((ev) => ev.type === 'collide');
  const tileChanges = res.events.filter((ev) => ev.type === 'tile_change' || ev.type === 'boulder_break');
  const hearthRisk = res.events.some((ev) => ev.type === 'hearth_hit');

  return {
    target,
    wardenTo:
      sim.warden.x !== state.warden.x || sim.warden.y !== state.warden.y
        ? { x: sim.warden.x, y: sim.warden.y }
        : null,
    unitDeltas,
    collisions,
    tileChanges,
    hearthRisk,
    flowDelta: sim.flow - state.flow,
    shieldDelta: sim.warden.shield - state.warden.shield,
    nextIntents: sim.enemies.filter((e) => e.hp > 0).map((e) => ({ uid: e.uid, intent: e.intent })),
  };
}

export function endPlayerTurn(state) {
  if (state.phase !== 'player') return { ok: false, state, events: [] };
  const rng = SeededRNG.fromState(state.rngState);
  const events = [{ type: 'phase', phase: 'enemy' }];

  // End-of-turn Warden terrain & charm shields
  const wTile = state.grid[state.warden.y][state.warden.x];
  if (hasCharm(state, 'moss_cloak') && (wTile.type === 'forest' || wTile.type === 'highground')) {
    addShield(state, 2, events);
  }
  if (hasCharm(state, 'sun_compass')) {
    const tier = getFlowTier(state.flow);
    if (tier > 0) addShield(state, tier, events);
  }

  // Discard remaining hand
  while (state.hand.length > 0) {
    state.discardPile.push(state.hand.pop());
  }

  state.phase = 'enemy';

  // 1. Burn ticks on enemies
  const burnBonus = (hasCharm(state, 'cinder_brooch') ? 1 : 0) + (state.mutatorId === 'wildfire_bloom' ? 1 : 0);
  for (const e of state.enemies.slice()) {
    if (e.hp > 0 && e.burn > 0) {
      damageEnemy(state, e, e.burn + burnBonus, { source: 'fire', ignoreArmor: true }, events);
      e.burn = Math.max(0, e.burn - 1);
    }
  }

  if (checkBattleEnd(state)) {
    state.rngState = rng.getState();
    return { ok: true, state, events };
  }

  // 2. Enemy telegraphed attacks in numbered order
  for (const e of state.enemies.slice()) {
    if (e.hp <= 0) continue;
    if (e.stunned) {
      events.push({ type: 'enemy_stunned', unitId: e.uid, x: e.x, y: e.y });
      e.stunned = false;
      continue;
    }

    const intent = e.intent;
    if (!intent || intent.kind === 'idle' || intent.tiles.length === 0) continue;

    events.push({ type: 'enemy_attack', unitId: e.uid, x: e.x, y: e.y, kind: intent.kind, tiles: intent.tiles });

    if (intent.kind === 'charge_line') {
      const { dx, dy } = intent.dir;
      for (const t of intent.tiles) {
        const u = getUnitAt(state, t.x, t.y);
        const h = getHearthAt(state, t.x, t.y);
        if (h) {
          damageHearth(state, h, intent.dmg, events);
          break;
        }
        if (u?.kind === 'warden') {
          damageWarden(state, intent.dmg, events);
          if (u.hp > 0 && intent.push) pushUnit(state, u, dx, dy, intent.push, {}, events);
          break;
        }
        if (u?.kind === 'enemy') {
          damageEnemy(state, u, intent.dmg, { source: 'friendly_fire' }, events);
          break;
        }
      }
    } else if (intent.kind === 'line_shot' || intent.kind === 'pull_shot' || intent.kind === 'fire_line') {
      for (const t of intent.tiles) {
        if (intent.ignite) igniteTile(state, t.x, t.y, events);
        const h = getHearthAt(state, t.x, t.y);
        if (h) {
          damageHearth(state, h, intent.dmg, events);
          break;
        }
        const u = getUnitAt(state, t.x, t.y);
        if (u?.kind === 'warden') {
          damageWarden(state, intent.dmg, events);
          if (intent.pull && u.hp > 0) {
            pushUnit(state, u, -intent.dir.dx, -intent.dir.dy, intent.pull, {}, events);
          }
          break;
        }
        if (u?.kind === 'enemy') {
          damageEnemy(state, u, intent.dmg, { source: 'friendly_fire' }, events);
          break;
        }
      }
    } else {
      // Melee, cross_beam, mortar, bramble_slam, quake_slam
      for (const t of intent.tiles) {
        if (intent.spawnBramble && state.grid[t.y][t.x].type === 'grass' && !isSquareOccupied(state, t.x, t.y)) {
          state.grid[t.y][t.x].type = 'bramble';
          events.push({ type: 'tile_change', x: t.x, y: t.y, tileType: 'bramble' });
        }
        if (intent.ignite) igniteTile(state, t.x, t.y, events);

        const h = getHearthAt(state, t.x, t.y);
        if (h) {
          damageHearth(state, h, intent.dmg, events);
        }
        const u = getUnitAt(state, t.x, t.y);
        if (u?.kind === 'warden') {
          damageWarden(state, intent.dmg, events);
          if (u.hp > 0 && intent.push) {
            const dx = Math.sign(u.x - e.x);
            const dy = Math.sign(u.y - e.y);
            pushUnit(state, u, dx, dy, intent.push, {}, events);
          }
          if (state.warden.counterReady && state.warden.hp > 0 && manhattan(state.warden, e) === 1) {
            const ctr = state.warden.counterReady;
            state.warden.counterReady = null;
            damageEnemy(state, e, ctr.dmg, { source: 'counter' }, events);
            if (e.hp > 0) pushUnit(state, e, Math.sign(e.x - state.warden.x), Math.sign(e.y - state.warden.y), ctr.push, {}, events);
          }
        } else if (u?.kind === 'enemy' && u.uid !== e.uid) {
          damageEnemy(state, u, intent.dmg, { source: 'friendly_fire' }, events);
        }
      }
    }

    if (checkBattleEnd(state)) {
      state.rngState = rng.getState();
      return { ok: true, state, events };
    }
  }

  // 3. Advance turn & resolve emergence spawns
  state.turn += 1;
  const remainingSpawns = [];
  for (const sp of state.pendingSpawns) {
    if (sp.spawnTurn <= state.turn) {
      const blocker = getUnitAt(state, sp.x, sp.y);
      if (blocker) {
        // Blocking emergence prevents spawn and deals 1 bump damage to blocker!
        events.push({ type: 'spawn_blocked', x: sp.x, y: sp.y });
        if (blocker.kind === 'enemy') damageEnemy(state, blocker, 1, { source: 'spawn_block' }, events);
        else damageWarden(state, 1, events);
      } else {
        const def = ENEMY_DEFS[sp.enemyId];
        const spawned = buildEnemyInstance(
          def,
          `e_${state.nextEnemySeq++}`,
          sp.x,
          sp.y,
          state.act,
          state.blightLevel,
          hasCharm(state, 'stone_heart') ? 1 : 0
        );
        state.enemies.push(spawned);
        events.push({ type: 'spawn', unitId: spawned.uid, x: sp.x, y: sp.y });
      }
    } else {
      remainingSpawns.push(sp);
    }
  }
  state.pendingSpawns = remainingSpawns;

  // Queue next wave emergence if waves remain
  if (state.turn < state.maxWaves && state.enemies.filter((e) => e.hp > 0).length < 4) {
    const enemyPool = getEnemiesForAct(state.act);
    const waveSpots = pickSpawnPositions(state, rng, 1 + (state.encounterType === 'boss' ? 1 : 0));
    for (const sp of waveSpots) {
      state.pendingSpawns.push({
        x: sp.x,
        y: sp.y,
        enemyId: rng.pick(enemyPool).id,
        spawnTurn: state.turn + 1,
      });
    }
  }

  // 4. Surviving enemies reposition & telegraph new intents
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    const dest = chooseEnemyStepTowardTarget(state, e, (x, y) => isSquareOccupied(state, x, y));
    if (dest) {
      const fx = e.x;
      const fy = e.y;
      e.x = dest.x;
      e.y = dest.y;
      events.push({ type: 'move', unitId: e.uid, fromX: fx, fromY: fy, toX: dest.x, toY: dest.y });
      applyTileEntryEffects(state, e, events, false);
    }
    e.rooted = false;
    if (e.hp > 0) {
      e.intent = computeEnemyIntent(state, e);
    }
  }

  if (checkBattleEnd(state)) {
    state.rngState = rng.getState();
    return { ok: true, state, events };
  }

  // 5. Start next Player Turn
  state.phase = 'player';
  const wardenDef = getWarden(state.warden.id);
  const isCozy = state.mode === 'cozy';
  state.energy = wardenDef.baseEnergy + (hasCharm(state, 'stone_heart') ? 1 : 0);
  state.stepsLeft = wardenDef.baseSteps + (isCozy ? 1 : 0) + (hasCharm(state, 'travelers_boot') ? 1 : 0);
  state.warden.shield = 0;
  state.warden.counterReady = null;
  state.cardsPlayedTurn = 0;
  state.pushedThisTurn = false;
  state.ignitedThisTurn = false;

  drawCards(state, rng, wardenDef.handSize, events);
  events.push({ type: 'phase', phase: 'player', turn: state.turn });

  state.rngState = rng.getState();
  state.turnStartSnapshot = cloneBattleState(state);
  state.turnStartSnapshot.turnStartSnapshot = null;

  return { ok: true, state, events };
}
