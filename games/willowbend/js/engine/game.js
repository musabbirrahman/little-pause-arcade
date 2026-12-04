// Willowbend core game state machine: Classic Valley, Daily Seed, Zen Garden, Satchel, Undo, Keepsakes & Summary

import { SeededRNG, makeRandomSeed } from '../rng.js';
import {
  ALL_KEEPSAKE_IDS,
  KEEPSAKES,
  ACHIEVEMENTS,
  getRankForScore,
} from '../data/keepsakes.js';
import {
  hexKey,
  normalizeRotation,
  getEffectiveEdges,
} from './hex.js';
import {
  generateTile,
  evaluatePlacement,
  computeBiomeGroups,
  extractNetworkPaths,
  hasAnyValidPlacement,
} from './rules.js';

export const STARTING_CLASSIC_TILES = 32;
export const STARTING_UNDO_CHARGES = 2;

function drawValidTileFromRng(rng, index, board, keepsakes, options = {}) {
  // Check wildflower pouch cadence (every 10th tile drawn)
  const autoWild = keepsakes.includes('wildflower_pouch') && index > 1 && index % 10 === 0;
  let tile = generateTile(rng, index, { ...options, isWild: options.isWild || autoWild, keepsakes });
  if (!hasAnyValidPlacement(board, tile, keepsakes)) {
    // Anti-softlock: try up to 8 rerolls, then fall back to Blossom Wild tile
    let rescued = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = generateTile(rng, index, { ...options, suppressQuest: true, keepsakes });
      if (hasAnyValidPlacement(board, candidate, keepsakes)) {
        rescued = candidate;
        break;
      }
    }
    tile = rescued || generateTile(rng, index, { isWild: true, keepsakes });
  }
  return tile;
}

function refillQueue(run) {
  const rng = SeededRNG.fromState(run.rngState);
  const desiredQueueSize = 5;
  while (run.queue.length < desiredQueueSize) {
    const canGenerate = run.mode === 'zen' || run.queue.length < run.tilesRemaining - 1;
    if (!canGenerate) break;
    run.nextTileIndex++;
    const difficultyScale = Math.floor(run.stats.questsCompleted / 2);
    const tile = generateTile(rng, run.nextTileIndex, {
      keepsakes: run.keepsakes,
      forceBiome: run.zenFocusBiome || null,
      suppressQuest: run.mode === 'zen' ? false : false,
      difficultyScale,
    });
    run.queue.push(tile);
  }
  run.rngState = rng.getState();
}

function ensureActiveTilePlayable(run) {
  if (!run.activeTile) return;
  if (hasAnyValidPlacement(run.board, run.activeTile, run.keepsakes)) return;
  // Swap with first playable queue tile, or turn into Blossom Wild so the player is never soft-locked
  const rng = SeededRNG.fromState(run.rngState);
  run.activeTile = generateTile(rng, run.activeTile.index, { isWild: true, keepsakes: run.keepsakes });
  run.rngState = rng.getState();
}

export function createNewRun({
  mode = 'classic',
  seed = makeRandomSeed(),
  season = 'spring',
  timeOfDay = 'day',
  zenFocusBiome = null,
} = {}) {
  const rng = new SeededRNG(seed);

  // Iconic Hearthstone origin tile at (0, 0)
  const originTile = {
    uid: 't_origin',
    index: 0,
    q: 0,
    r: 0,
    rotation: 0,
    baseEdges: ['meadow', 'forest', 'field', 'village', 'meadow', 'river'],
    center: 'hearthstone',
    isWild: false,
    fromSatchel: false,
    quest: null,
    seedJitter: 0.42,
    placedTurn: 0,
  };

  const board = { [hexKey(0, 0)]: originTile };
  const keepsakes = [];

  const activeTile = drawValidTileFromRng(rng, 1, board, keepsakes, { suppressQuest: true, forceBiome: zenFocusBiome });
  const queue = [];
  for (let i = 2; i <= 6; i++) {
    queue.push(generateTile(rng, i, { keepsakes, forceBiome: zenFocusBiome }));
  }

  const run = {
    version: 1,
    mode, // 'classic' | 'daily' | 'zen'
    seed: String(seed),
    season,
    timeOfDay, // 'day' | 'dusk'
    zenFocusBiome,
    rngState: rng.getState(),
    turn: 0,
    score: 0,
    streak: 0,
    tilesRemaining: mode === 'zen' ? 9999 : STARTING_CLASSIC_TILES,
    undoCharges: mode === 'zen' ? 99 : STARTING_UNDO_CHARGES,
    nextTileIndex: 6,
    board,
    activeTile,
    activeRotation: 0,
    queue,
    satchel: null,
    keepsakes,
    pendingKeepsakeChoices: null,
    nextKeepsakeAtQuest: 3,
    activeQuests: [],
    closedRegionIds: [],
    railPaths: [],
    riverPaths: [],
    undoStack: [],
    forestQuestsDone: 0,
    finished: false,
    stats: {
      tilesPlaced: 0,
      perfectPlacements: 0,
      grandPerfects: 0,
      maxStreak: 0,
      questsCompleted: 0,
      exactQuestsCompleted: 0,
      questsFailed: 0,
      regionsClosed: 0,
      bridgesBuilt: 0,
      longestRail: 0,
      longestRiver: 0,
      satchelSwaps: 0,
      undosUsed: 0,
    },
  };

  return run;
}

export function rotateActive(run, delta = 1) {
  if (!run || !run.activeTile || run.finished || run.pendingKeepsakeChoices) return false;
  run.activeRotation = normalizeRotation(run.activeRotation + delta);
  return true;
}

export function swapSatchel(run) {
  if (!run || !run.activeTile || run.finished || run.pendingKeepsakeChoices) {
    return { ok: false, reason: 'Cannot swap right now' };
  }

  run.stats.satchelSwaps++;

  if (!run.satchel) {
    // Pocket current tile, draw next without reducing total tiles remaining
    const pocketed = { ...run.activeTile, fromSatchel: true };
    run.satchel = pocketed;

    if (run.queue.length > 0) {
      run.activeTile = run.queue.shift();
    } else {
      const rng = SeededRNG.fromState(run.rngState);
      run.nextTileIndex++;
      run.activeTile = drawValidTileFromRng(rng, run.nextTileIndex, run.board, run.keepsakes, {
        forceBiome: run.zenFocusBiome,
      });
      run.rngState = rng.getState();
    }
    run.activeRotation = 0;
    refillQueue(run);
    ensureActiveTilePlayable(run);
    return { ok: true, action: 'pocketed' };
  }

  const swappedIn = { ...run.satchel, fromSatchel: true };
  run.satchel = { ...run.activeTile, fromSatchel: true };
  run.activeTile = swappedIn;
  run.activeRotation = 0;
  ensureActiveTilePlayable(run);
  return { ok: true, action: 'swapped' };
}

function makeUndoSnapshot(run) {
  return JSON.parse(
    JSON.stringify({
      rngState: run.rngState,
      turn: run.turn,
      score: run.score,
      streak: run.streak,
      tilesRemaining: run.tilesRemaining,
      nextTileIndex: run.nextTileIndex,
      board: run.board,
      activeTile: run.activeTile,
      activeRotation: run.activeRotation,
      queue: run.queue,
      satchel: run.satchel,
      keepsakes: run.keepsakes,
      nextKeepsakeAtQuest: run.nextKeepsakeAtQuest,
      activeQuests: run.activeQuests,
      closedRegionIds: run.closedRegionIds,
      railPaths: run.railPaths,
      riverPaths: run.riverPaths,
      forestQuestsDone: run.forestQuestsDone,
      stats: run.stats,
    })
  );
}

export function undoLastPlacement(run) {
  if (!run || run.finished || run.pendingKeepsakeChoices) return { ok: false, reason: 'Unavailable' };
  if (!run.undoStack || run.undoStack.length === 0) return { ok: false, reason: 'Nothing to undo' };
  if (run.mode !== 'zen' && run.undoCharges <= 0) return { ok: false, reason: 'No Undo charges left' };

  const snap = run.undoStack.pop();
  Object.assign(run, snap);
  if (run.mode !== 'zen') {
    run.undoCharges = Math.max(0, run.undoCharges - 1);
  }
  run.stats.undosUsed++;
  run.finished = false;
  return { ok: true };
}

export function placeActiveTile(run, q, r) {
  if (!run || !run.activeTile || run.finished) {
    return { ok: false, reason: 'Run is finished' };
  }
  if (run.pendingKeepsakeChoices) {
    return { ok: false, reason: 'Choose a Valley Keepsake first' };
  }

  const evalRes = evaluatePlacement(run, q, r, run.activeRotation);
  if (!evalRes.valid) {
    return { ok: false, reason: evalRes.reason || 'Invalid placement', evalRes };
  }

  // Push compact undo snapshot (keep last 5)
  run.undoStack.push(makeUndoSnapshot(run));
  if (run.undoStack.length > 5) run.undoStack.shift();

  const placedTile = {
    ...run.activeTile,
    q,
    r,
    rotation: run.activeRotation,
    placedTurn: run.turn + 1,
  };
  const key = hexKey(q, r);
  run.board[key] = placedTile;
  run.turn++;
  run.stats.tilesPlaced++;

  if (evalRes.isPerfect) {
    run.stats.perfectPlacements++;
  }
  run.streak = evalRes.newStreak;
  if (run.streak > run.stats.maxStreak) {
    run.stats.maxStreak = run.streak;
  }
  if (evalRes.grandPerfectCount > 0) {
    run.stats.grandPerfects += evalRes.grandPerfectCount;
  }
  if (evalRes.bridgeCount > 0) {
    run.stats.bridgesBuilt += evalRes.bridgeCount;
  }

  // Attach new quest if tile carried one
  if (placedTile.quest) {
    run.activeQuests.push({
      ...placedTile.quest,
      anchorKey: key,
      current: 1,
      status: 'active',
    });
  }

  // Recompute biome groups & update active quests
  const { groups, byBiomeAndTile } = computeBiomeGroups(run.board, run.keepsakes);

  let longestRail = run.stats.longestRail;
  let longestRiver = run.stats.longestRiver;
  for (const g of groups) {
    if (g.biome === 'rail' && g.size > longestRail) longestRail = g.size;
    if (g.biome === 'river' && g.size > longestRiver) longestRiver = g.size;
  }
  run.stats.longestRail = longestRail;
  run.stats.longestRiver = longestRiver;

  // Update closed region IDs
  for (const reg of evalRes.newlyClosedRegions) {
    if (!run.closedRegionIds.includes(reg.id)) {
      run.closedRegionIds.push(reg.id);
      run.stats.regionsClosed++;
    }
  }

  // Update quests
  const completedIds = new Set(evalRes.completedQuests.map((x) => x.id));
  const failedIds = new Set(evalRes.failedQuests.map((x) => x.id));
  let slippedWild = false;

  run.activeQuests = run.activeQuests.filter((aq) => {
    if (completedIds.has(aq.id)) {
      run.stats.questsCompleted++;
      if (aq.op === 'exact') run.stats.exactQuestsCompleted++;
      if (aq.biome === 'forest' && run.keepsakes.includes('forester_flute')) {
        run.forestQuestsDone++;
        if (run.forestQuestsDone % 2 === 0) slippedWild = true;
      }
      return false;
    }
    if (failedIds.has(aq.id)) {
      run.stats.questsFailed++;
      return false;
    }
    const grp = byBiomeAndTile[aq.biome]?.[aq.anchorKey];
    aq.current = grp ? grp.size : 1;
    return true;
  });

  // Update score & tile stack
  run.score += evalRes.totalPoints;
  if (run.mode !== 'zen') {
    run.tilesRemaining = Math.max(0, run.tilesRemaining - 1 + evalRes.bonusTiles);
  }

  // Recompute living rail & river paths
  const prevRailCount = run.railPaths.length;
  const prevRiverCount = run.riverPaths.length;
  run.railPaths = extractNetworkPaths(run.board, 'rail');
  run.riverPaths = extractNetworkPaths(run.board, 'river');

  // Slip Blossom Wild from Forester's Flute if earned
  if (slippedWild) {
    const rng = SeededRNG.fromState(run.rngState);
    run.nextTileIndex++;
    run.queue.unshift(generateTile(rng, run.nextTileIndex, { isWild: true, keepsakes: run.keepsakes }));
    run.rngState = rng.getState();
  }

  // Trigger Keepsake milestone every 3 completed quests in Classic/Daily
  if (run.mode !== 'zen' && run.stats.questsCompleted >= run.nextKeepsakeAtQuest) {
    const available = ALL_KEEPSAKE_IDS.filter((id) => !run.keepsakes.includes(id));
    if (available.length > 0) {
      const rng = SeededRNG.fromState(run.rngState);
      run.pendingKeepsakeChoices = rng.shuffle(available).slice(0, 3);
      run.rngState = rng.getState();
    }
    run.nextKeepsakeAtQuest += 3;
  }

  // Draw next active tile
  if (run.mode === 'zen' || run.tilesRemaining > 0) {
    if (run.queue.length > 0) {
      run.activeTile = run.queue.shift();
    } else {
      const rng = SeededRNG.fromState(run.rngState);
      run.nextTileIndex++;
      run.activeTile = drawValidTileFromRng(rng, run.nextTileIndex, run.board, run.keepsakes, {
        forceBiome: run.zenFocusBiome,
      });
      run.rngState = rng.getState();
    }
    run.activeRotation = 0;
    refillQueue(run);
    ensureActiveTilePlayable(run);
  } else {
    // Classic/Daily out of tiles -> check if satchel has a tile? No, stack count represents total remaining plays!
    run.activeTile = null;
    run.finished = true;
  }

  // Collect events for audio & visual polish
  const events = [
    {
      type: 'place',
      q,
      r,
      totalPoints: evalRes.totalPoints,
      isPerfect: evalRes.isPerfect,
      grandPerfectCount: evalRes.grandPerfectCount,
      streak: run.streak,
      edgeResults: evalRes.edgeResults,
      newlyClosedRegions: evalRes.newlyClosedRegions,
      completedQuests: evalRes.completedQuests,
      failedQuests: evalRes.failedQuests,
      bonusTiles: evalRes.bonusTiles,
      newTrainSpawned: run.railPaths.length > prevRailCount,
      newBoatSpawned: run.riverPaths.length > prevRiverCount,
      hasRiverMatch: evalRes.edgeResults.some((e) => e.matched && (e.kind === 'river' || e.kind === 'bridge')),
      hasRailMatch: evalRes.edgeResults.some((e) => e.matched && (e.kind === 'rail' || e.kind === 'bridge')),
    },
  ];

  return { ok: true, evalRes, events };
}

export function chooseKeepsake(run, keepsakeId) {
  if (!run || !run.pendingKeepsakeChoices) return { ok: false, reason: 'No pending Keepsake choice' };
  if (!run.pendingKeepsakeChoices.includes(keepsakeId) || !KEEPSAKES[keepsakeId]) {
    return { ok: false, reason: 'Invalid Keepsake' };
  }

  run.keepsakes.push(keepsakeId);
  run.pendingKeepsakeChoices = null;

  // Immediate keepsake grants
  if (keepsakeId === 'cartographer_compass') {
    run.undoCharges += 2;
  } else if (keepsakeId === 'surveyor_satchel' && run.mode !== 'zen') {
    run.tilesRemaining += 3;
    refillQueue(run);
  } else if (keepsakeId === 'wildflower_pouch') {
    const rng = SeededRNG.fromState(run.rngState);
    run.nextTileIndex++;
    const wildTile = generateTile(rng, run.nextTileIndex, { isWild: true, keepsakes: run.keepsakes });
    run.rngState = rng.getState();
    if (!run.satchel) {
      run.satchel = wildTile;
    } else {
      run.queue.unshift(wildTile);
    }
  }

  return { ok: true, keepsake: KEEPSAKES[keepsakeId] };
}

export function getVisibleQueueCount(run) {
  return run.keepsakes.includes('cartographer_compass') ? 4 : 3;
}

export function computeRunSummary(run) {
  const rank = getRankForScore(run.score);
  const unlockedSeasons = ['spring'];
  if (run.mode !== 'zen') {
    if (run.score >= 1200) unlockedSeasons.push('autumn');
    if (run.stats.questsCompleted >= 6) unlockedSeasons.push('sakura');
    if (run.score >= 2500 || run.stats.questsCompleted >= 10) unlockedSeasons.push('winter');
  }

  const earnedAchievements = ACHIEVEMENTS.filter((a) => a.check(run)).map((a) => a.id);

  return {
    mode: run.mode,
    seed: run.seed,
    season: run.season,
    score: run.score,
    rank,
    stats: { ...run.stats },
    keepsakes: run.keepsakes.slice(),
    unlockedSeasons,
    earnedAchievements,
  };
}

export function buildShareText(run) {
  const rank = getRankForScore(run.score);
  const modeLabel = run.mode === 'daily' ? `Daily (${run.seed})` : run.mode === 'zen' ? 'Zen Garden' : `Classic (${run.seed})`;
  const rails = run.stats.longestRail >= 3 ? `🚂${run.stats.longestRail}` : '';
  const rivers = run.stats.longestRiver >= 3 ? `⛵${run.stats.longestRiver}` : '';
  const net = [rails, rivers].filter(Boolean).join(' · ');
  return [
    `🏡 Willowbend · ${modeLabel}`,
    `${rank.badge} ${rank.title} — ${run.score.toLocaleString()} pts`,
    `🧩 ${run.stats.tilesPlaced} tiles · ✨ ${run.stats.perfectPlacements} perfect · 📜 ${run.stats.questsCompleted} quests${net ? ` · ${net}` : ''}`,
  ].join('\n');
}
