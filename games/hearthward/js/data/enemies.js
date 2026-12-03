// 14 tactical enemies + 3 multi-behavior Act Bosses + deterministic intent planning

import { inBounds, manhattan, lineRay, findPath } from '../engine/grid.js';

export const ENEMY_DEFS = {
  // ===== ACT I: SUNLIT MEADOW =====
  blight_beetle: {
    id: 'blight_beetle',
    name: 'Blight Beetle',
    act: 1,
    hp: 6,
    moveRange: 3,
    flying: false,
    armored: false,
    color: '#4e5d42',
    accent: '#9fc47a',
    role: 'Melees & Pushes 1',
    desc: 'Stout shell-rammer that charges into adjacent Hearths or the Warden.',
  },
  mire_spitter: {
    id: 'mire_spitter',
    name: 'Mire Spitter',
    act: 1,
    hp: 5,
    moveRange: 2,
    flying: false,
    armored: false,
    color: '#5a7257',
    accent: '#d5df7c',
    role: 'Ranged Line Shot',
    desc: 'Fires acidic sap down a cardinal lane. Push it off-axis to save Hearths!',
  },
  thorn_hopper: {
    id: 'thorn_hopper',
    name: 'Thorn Hopper',
    act: 1,
    hp: 5,
    moveRange: 3,
    flying: true,
    armored: false,
    color: '#735a43',
    accent: '#e0a96d',
    role: 'Leaping Striker',
    desc: 'Hops over terrain to ambush the Warden from close range.',
  },
  bramble_creeper: {
    id: 'bramble_creeper',
    name: 'Bramble Creeper',
    act: 1,
    hp: 7,
    moveRange: 2,
    flying: false,
    armored: false,
    color: '#3f5939',
    accent: '#8cb369',
    role: 'Thorny Lash & Grow',
    desc: 'Whips nearby foes and sprouts thorny Bramble underfoot.',
  },
  sporeling: {
    id: 'sporeling',
    name: 'Sporeling',
    act: 1,
    hp: 3,
    moveRange: 3,
    flying: false,
    armored: false,
    explodesOnDeath: true,
    color: '#8f6579',
    accent: '#f0a8c0',
    role: 'Explodes on Death',
    desc: 'Volatile puffball: explodes on death, dealing 2 damage & pushing neighbors 1!',
  },

  // ===== ACT II: AMBER BOG =====
  mire_archer: {
    id: 'mire_archer',
    name: 'Bog Longbow',
    act: 2,
    hp: 7,
    moveRange: 2,
    flying: false,
    armored: false,
    color: '#7d5b34',
    accent: '#e5b869',
    role: 'Piercing Line Arrow',
    desc: 'Lines up long amber arrows aimed straight at Hearths.',
  },
  bog_leech: {
    id: 'bog_leech',
    name: 'Bog Leech',
    act: 2,
    hp: 8,
    moveRange: 2,
    flying: false,
    armored: false,
    color: '#4e3f5c',
    accent: '#b68cd9',
    role: 'Pulls & Bites',
    desc: 'Lashes out down a lane to yank the Warden out of position.',
  },
  shield_hulk: {
    id: 'shield_hulk',
    name: 'Bark Hulk',
    act: 2,
    hp: 10,
    moveRange: 2,
    flying: false,
    armored: true,
    color: '#5c4938',
    accent: '#c29970',
    role: 'Armored Slammer',
    desc: 'Thick bark Armor reduces direct strikes by 1 (broken by collisions!).',
  },
  splitting_slime: {
    id: 'splitting_slime',
    name: 'Amber Slime',
    act: 2,
    hp: 8,
    moveRange: 2,
    flying: false,
    armored: false,
    splitsOnDeath: true,
    color: '#a87c2d',
    accent: '#f5d278',
    role: 'Splits if not Drowned',
    desc: 'Splits into two 3-HP Slimes on death unless drowned in Water!',
  },
  cinder_mite: {
    id: 'cinder_mite',
    name: 'Cinder Mite',
    act: 2,
    hp: 6,
    moveRange: 3,
    flying: true,
    armored: false,
    color: '#9e4128',
    accent: '#ff9b6a',
    role: 'Ignites & Strikes',
    desc: 'Glides above hazards and scorches its target tile with Fire.',
  },

  // ===== ACT III: FROSTLIT SPIRE =====
  void_weaver: {
    id: 'void_weaver',
    name: 'Spire Weaver',
    act: 3,
    hp: 9,
    moveRange: 2,
    flying: true,
    armored: false,
    color: '#2d3f5e',
    accent: '#8cbef5',
    role: 'Cross-Beam',
    desc: 'Channels freezing beams in all 4 cardinal directions.',
  },
  blink_stalker: {
    id: 'blink_stalker',
    name: 'Blink Stalker',
    act: 3,
    hp: 8,
    moveRange: 4,
    flying: true,
    armored: false,
    color: '#3c2e54',
    accent: '#c79cf2',
    role: 'Flanking Assassin',
    desc: 'Strikes hard in melee and repositions unpredictably.',
  },
  siege_lobber: {
    id: 'siege_lobber',
    name: 'Frost Mortar',
    act: 3,
    hp: 10,
    moveRange: 1,
    flying: false,
    armored: true,
    color: '#485a6e',
    accent: '#a9d1e8',
    role: 'Area Bombard',
    desc: 'Telegraphs a 5-tile cross bombardment around a Hearth or Warden.',
  },
  frost_sentinel: {
    id: 'frost_sentinel',
    name: 'Frost Sentinel',
    act: 3,
    hp: 12,
    moveRange: 2,
    flying: false,
    armored: true,
    color: '#2f4e5c',
    accent: '#7cd8e6',
    role: 'Armored Heavy Push',
    desc: 'Armored sentinel that slams and pushes targets 2 tiles.',
  },

  // ===== ACT BOSSES =====
  hollow_stag: {
    id: 'hollow_stag',
    name: 'The Hollow Stag',
    act: 1,
    isBoss: true,
    hp: 24,
    moveRange: 3,
    flying: false,
    armored: false,
    color: '#324b37',
    accent: '#e8c476',
    role: 'Act I Boss',
    desc: 'Ancient briar guardian. Alternates full-lane antlers charge with Bramble growth.',
  },
  kiln_golem: {
    id: 'kiln_golem',
    name: 'The Kiln Golem',
    act: 2,
    isBoss: true,
    hp: 32,
    moveRange: 2,
    flying: false,
    armored: true,
    color: '#7a3b26',
    accent: '#ffb266',
    role: 'Act II Boss',
    desc: 'Molten clay colossus. Armored until stunned or collided; ignites lanes.',
  },
  eclipse_weaver: {
    id: 'eclipse_weaver',
    name: 'The Eclipse Weaver',
    act: 3,
    isBoss: true,
    hp: 40,
    moveRange: 3,
    flying: true,
    armored: false,
    color: '#222845',
    accent: '#f08ce0',
    role: 'Final Boss',
    desc: 'Sovereign of the Spire. Projects cross-beams and shifts into Eclipse Fury below 50% HP.',
  },
};

export function getEnemiesForAct(act) {
  return Object.values(ENEMY_DEFS).filter((e) => !e.isBoss && e.act <= act);
}

export function getBossForAct(act) {
  if (act === 1) return ENEMY_DEFS.hollow_stag;
  if (act === 2) return ENEMY_DEFS.kiln_golem;
  return ENEMY_DEFS.eclipse_weaver;
}

// Choose best target priority (either nearest Hearth or Warden)
function findPriorityTarget(state, enemy) {
  const candidates = [];
  if (state.warden && state.warden.hp > 0) {
    candidates.push({ type: 'warden', x: state.warden.x, y: state.warden.y, unit: state.warden });
  }
  for (const h of state.hearths) {
    if (h.hp > 0) {
      candidates.push({ type: 'hearth', x: h.x, y: h.y, unit: h });
    }
  }
  candidates.sort((a, b) => manhattan(enemy, a) - manhattan(enemy, b));
  return candidates[0] || null;
}

// Compute telegraphed intent for an enemy from its current position
export function computeEnemyIntent(state, enemy) {
  if (enemy.stunned) {
    return { kind: 'stunned', label: 'Stunned', dmg: 0, tiles: [], dir: { dx: 0, dy: 0 } };
  }
  const def = ENEMY_DEFS[enemy.id];
  const target = findPriorityTarget(state, enemy);
  if (!target) {
    return { kind: 'idle', label: 'Wait', dmg: 0, tiles: [], dir: { dx: 0, dy: 0 } };
  }

  // Boss intents rotate deterministically based on turn number + boss phase
  if (enemy.isBoss) {
    const cycle = (state.turn + (enemy.bossPhaseOffset || 0)) % 3;
    if (enemy.id === 'hollow_stag') {
      if (cycle === 1) {
        // Charge down axis toward target
        const dx = Math.abs(target.x - enemy.x) >= Math.abs(target.y - enemy.y)
          ? Math.sign(target.x - enemy.x) || 1
          : 0;
        const dy = dx === 0 ? (Math.sign(target.y - enemy.y) || 1) : 0;
        const ray = lineRay(state.grid, enemy.x, enemy.y, dx, dy, 5);
        return {
          kind: 'charge_line',
          label: `Antler Charge (${3 + state.actDmgBonus})`,
          dmg: 3 + state.actDmgBonus,
          push: 1,
          dir: { dx, dy },
          tiles: ray.tiles,
        };
      }
      if (cycle === 2) {
        const tiles = [
          { x: enemy.x + 1, y: enemy.y },
          { x: enemy.x - 1, y: enemy.y },
          { x: enemy.x, y: enemy.y + 1 },
          { x: enemy.x, y: enemy.y - 1 },
        ].filter((t) => inBounds(t.x, t.y));
        return {
          kind: 'bramble_slam',
          label: `Briar Slam (${2 + state.actDmgBonus})`,
          dmg: 2 + state.actDmgBonus,
          push: 1,
          spawnBramble: true,
          dir: { dx: 0, dy: 0 },
          tiles,
        };
      }
      const dx = Math.sign(target.x - enemy.x);
      const dy = dx === 0 ? Math.sign(target.y - enemy.y) : 0;
      const ray = lineRay(state.grid, enemy.x, enemy.y, dx || 1, dx ? 0 : (dy || 1), 3);
      return {
        kind: 'line_shot',
        label: `Thorn Volley (${2 + state.actDmgBonus})`,
        dmg: 2 + state.actDmgBonus,
        dir: { dx: dx || 1, dy: dx ? 0 : (dy || 1) },
        tiles: ray.tiles,
      };
    }

    if (enemy.id === 'kiln_golem') {
      if (cycle === 1) {
        const dx = Math.abs(target.x - enemy.x) >= Math.abs(target.y - enemy.y)
          ? (Math.sign(target.x - enemy.x) || 1)
          : 0;
        const dy = dx === 0 ? (Math.sign(target.y - enemy.y) || 1) : 0;
        const ray = lineRay(state.grid, enemy.x, enemy.y, dx, dy, 5);
        return {
          kind: 'fire_line',
          label: `Molten Jet (${3 + state.actDmgBonus})`,
          dmg: 3 + state.actDmgBonus,
          ignite: true,
          dir: { dx, dy },
          tiles: ray.tiles,
        };
      }
      if (cycle === 2) {
        const tiles = [];
        for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            if (ox === 0 && oy === 0) continue;
            const nx = enemy.x + ox;
            const ny = enemy.y + oy;
            if (inBounds(nx, ny)) tiles.push({ x: nx, y: ny });
          }
        }
        return {
          kind: 'quake_slam',
          label: `Kiln Quake (${3 + state.actDmgBonus})`,
          dmg: 3 + state.actDmgBonus,
          push: 1,
          dir: { dx: 0, dy: 0 },
          tiles,
        };
      }
      return {
        kind: 'mortar',
        label: `Boulder Mortar (${3 + state.actDmgBonus})`,
        dmg: 3 + state.actDmgBonus,
        dir: { dx: 0, dy: 0 },
        tiles: [
          { x: target.x, y: target.y },
          { x: target.x + 1, y: target.y },
          { x: target.x - 1, y: target.y },
          { x: target.x, y: target.y + 1 },
          { x: target.x, y: target.y - 1 },
        ].filter((t) => inBounds(t.x, t.y)),
      };
    }

    if (enemy.id === 'eclipse_weaver') {
      const enraged = enemy.hp <= Math.floor(enemy.maxHp / 2);
      const dmg = (enraged ? 4 : 3) + state.actDmgBonus;
      if (cycle === 1 || enraged) {
        // Cardinal cross beam
        const tiles = [];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ray = lineRay(state.grid, enemy.x, enemy.y, dx, dy, 5);
          for (const t of ray.tiles) tiles.push(t);
        }
        return {
          kind: 'cross_beam',
          label: `Eclipse Cross (${dmg})`,
          dmg,
          dir: { dx: 0, dy: 0 },
          tiles,
        };
      }
      return {
        kind: 'mortar',
        label: `Starfall (${dmg})`,
        dmg,
        dir: { dx: 0, dy: 0 },
        tiles: [
          { x: target.x, y: target.y },
          { x: target.x + 1, y: target.y },
          { x: target.x - 1, y: target.y },
          { x: target.x, y: target.y + 1 },
          { x: target.x, y: target.y - 1 },
        ].filter((t) => inBounds(t.x, t.y)),
      };
    }
  }

  // Standard enemies
  const d = manhattan(enemy, target);
  const dmgBase = (enemy.act >= 3 ? 3 : 2) + state.actDmgBonus;

  if (enemy.id === 'mire_spitter' || enemy.id === 'mire_archer') {
    const sameRow = enemy.y === target.y;
    const sameCol = enemy.x === target.x;
    const dx = sameRow ? Math.sign(target.x - enemy.x) : (!sameCol && Math.abs(target.x - enemy.x) >= Math.abs(target.y - enemy.y) ? Math.sign(target.x - enemy.x) : 0);
    const dy = dx === 0 ? (Math.sign(target.y - enemy.y) || 1) : 0;
    const ray = lineRay(state.grid, enemy.x, enemy.y, dx, dy, 5);
    return {
      kind: 'line_shot',
      label: `Spit/Arrow (${dmgBase})`,
      dmg: dmgBase,
      dir: { dx, dy },
      tiles: ray.tiles,
    };
  }

  if (enemy.id === 'bog_leech') {
    const dx = Math.abs(target.x - enemy.x) >= Math.abs(target.y - enemy.y) ? (Math.sign(target.x - enemy.x) || 1) : 0;
    const dy = dx === 0 ? (Math.sign(target.y - enemy.y) || 1) : 0;
    const ray = lineRay(state.grid, enemy.x, enemy.y, dx, dy, 4);
    return {
      kind: 'pull_shot',
      label: `Tongue Pull (${dmgBase})`,
      dmg: dmgBase,
      pull: 1,
      dir: { dx, dy },
      tiles: ray.tiles,
    };
  }

  if (enemy.id === 'void_weaver') {
    const tiles = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ray = lineRay(state.grid, enemy.x, enemy.y, dx, dy, 5);
      for (const t of ray.tiles) tiles.push(t);
    }
    return {
      kind: 'cross_beam',
      label: `Void Cross (${dmgBase})`,
      dmg: dmgBase,
      dir: { dx: 0, dy: 0 },
      tiles,
    };
  }

  if (enemy.id === 'siege_lobber') {
    return {
      kind: 'mortar',
      label: `Frost Mortar (${dmgBase})`,
      dmg: dmgBase,
      dir: { dx: 0, dy: 0 },
      tiles: [
        { x: target.x, y: target.y },
        { x: target.x + 1, y: target.y },
        { x: target.x - 1, y: target.y },
        { x: target.x, y: target.y + 1 },
        { x: target.x, y: target.y - 1 },
      ].filter((t) => inBounds(t.x, t.y)),
    };
  }

  // Melee / Leap enemies: if adjacent to target, lock on that tile; else telegraph facing step
  if (d === 1) {
    const dx = target.x - enemy.x;
    const dy = target.y - enemy.y;
    const push = enemy.id === 'blight_beetle' ? 1 : enemy.id === 'frost_sentinel' ? 2 : 0;
    const ignite = enemy.id === 'cinder_mite';
    const spawnBramble = enemy.id === 'bramble_creeper';
    return {
      kind: 'melee',
      label: `${push ? `Slam & Push ${push}` : ignite ? 'Scorch Strike' : 'Strike'} (${dmgBase})`,
      dmg: dmgBase,
      push,
      ignite,
      spawnBramble,
      dir: { dx, dy },
      tiles: [{ x: target.x, y: target.y }],
    };
  }

  // Not yet adjacent: telegraph attack at adjacent tile closest to target (will attempt to approach first if unrooted)
  const dx = Math.abs(target.x - enemy.x) >= Math.abs(target.y - enemy.y) ? Math.sign(target.x - enemy.x) : 0;
  const dy = dx === 0 ? Math.sign(target.y - enemy.y) : 0;
  const tx = enemy.x + dx;
  const ty = enemy.y + dy;
  return {
    kind: 'melee',
    label: `Advance & Strike (${dmgBase})`,
    dmg: dmgBase,
    push: enemy.id === 'blight_beetle' ? 1 : enemy.id === 'frost_sentinel' ? 2 : 0,
    ignite: enemy.id === 'cinder_mite',
    dir: { dx, dy },
    tiles: inBounds(tx, ty) ? [{ x: tx, y: ty }] : [],
  };
}

// Recompute line/melee tiles relative to enemy's NEW position if pushed/pulled!
export function refreshEnemyIntentAfterMove(state, enemy) {
  if (!enemy || enemy.hp <= 0 || enemy.stunned) return;
  const intent = enemy.intent;
  if (!intent || intent.kind === 'idle' || intent.kind === 'stunned' || intent.kind === 'mortar') return;

  if (intent.kind === 'cross_beam') {
    const tiles = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ray = lineRay(state.grid, enemy.x, enemy.y, dx, dy, 5);
      for (const t of ray.tiles) tiles.push(t);
    }
    intent.tiles = tiles;
    return;
  }

  if (intent.kind === 'bramble_slam') {
    intent.tiles = [
      { x: enemy.x + 1, y: enemy.y },
      { x: enemy.x - 1, y: enemy.y },
      { x: enemy.x, y: enemy.y + 1 },
      { x: enemy.x, y: enemy.y - 1 },
    ].filter((t) => inBounds(t.x, t.y));
    return;
  }

  if (intent.kind === 'quake_slam') {
    const tiles = [];
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        if (ox === 0 && oy === 0) continue;
        if (inBounds(enemy.x + ox, enemy.y + oy)) tiles.push({ x: enemy.x + ox, y: enemy.y + oy });
      }
    }
    intent.tiles = tiles;
    return;
  }

  // Keep locked cardinal direction! That's the Into-the-Breach magic: pushing an enemy shifts its locked lane!
  const { dx, dy } = intent.dir || { dx: 0, dy: 0 };
  if (dx === 0 && dy === 0) return;

  if (intent.kind === 'melee') {
    const nx = enemy.x + dx;
    const ny = enemy.y + dy;
    intent.tiles = inBounds(nx, ny) ? [{ x: nx, y: ny }] : [];
    return;
  }

  if (
    intent.kind === 'line_shot' ||
    intent.kind === 'pull_shot' ||
    intent.kind === 'charge_line' ||
    intent.kind === 'fire_line'
  ) {
    const ray = lineRay(state.grid, enemy.x, enemy.y, dx, dy, 5);
    intent.tiles = ray.tiles;
  }
}

export function chooseEnemyStepTowardTarget(state, enemy, isOccupiedFn) {
  if (enemy.rooted || enemy.stunned || enemy.moveRange <= 0) return null;
  const target = findPriorityTarget(state, enemy);
  if (!target) return null;
  const d = manhattan(enemy, target);
  const def = ENEMY_DEFS[enemy.id];

  // Ranged units try to align on row/col if not already aligned
  if (enemy.id === 'mire_spitter' || enemy.id === 'mire_archer' || enemy.id === 'bog_leech') {
    if (enemy.x === target.x || enemy.y === target.y) return null;
  }
  if (d <= 1) return null;

  const path = findPath(
    state.grid,
    { x: enemy.x, y: enemy.y },
    { x: target.x, y: target.y },
    {
      flying: Boolean(def?.flying),
      avoidHazards: true,
      isBlocked: (x, y) => {
        if (x === target.x && y === target.y) return false;
        return isOccupiedFn(x, y);
      },
    }
  );
  if (!path || path.length < 2) return null;
  const steps = Math.min(enemy.moveRange, path.length - 2);
  if (steps <= 0) return null;
  const dest = path[steps];
  if (isOccupiedFn(dest.x, dest.y)) return null;
  return dest;
}
