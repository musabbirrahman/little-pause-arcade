import test from 'node:test';
import assert from 'node:assert/strict';

import { SeededRNG, makeDailySeed, getTodayDateKey } from '../js/rng.js';
import { ALL_KEEPSAKE_IDS, KEEPSAKES, ACHIEVEMENTS } from '../js/data/keepsakes.js';
import {
  HEX_DIRS,
  hexKey,
  oppositeEdge,
  neighborCoord,
  axialToPixel,
  pixelToAxial,
  getEffectiveEdges,
  getFrontierCoords,
} from '../js/engine/hex.js';
import {
  evaluateEdgePair,
  evaluatePlacement,
  computeBiomeGroups,
  extractNetworkPaths,
  hasAnyValidPlacement,
  generateTile,
} from '../js/engine/rules.js';
import {
  createNewRun,
  rotateActive,
  swapSatchel,
  undoLastPlacement,
  placeActiveTile,
  chooseKeepsake,
  computeRunSummary,
  buildShareText,
} from '../js/engine/game.js';

test('SeededRNG determinism, daily seed formatting, and state serialization', () => {
  const daily = makeDailySeed(getTodayDateKey(new Date('2026-12-04T00:00:00Z')));
  assert.equal(daily, 'WB-2026-12-04');
  const r1 = new SeededRNG(daily);
  const r2 = new SeededRNG(daily);
  assert.equal(r1.int(1, 10000), r2.int(1, 10000));
  assert.equal(r1.int(1, 10000), r2.int(1, 10000));

  const saved = r1.getState();
  const r3 = SeededRNG.fromState(saved);
  assert.equal(r1.int(1, 10000), r3.int(1, 10000));
});

test('Flat-top hex math: neighbor symmetry, axial<->pixel roundtrip, and edge rotation', () => {
  for (let dir = 0; dir < 6; dir++) {
    const nb = neighborCoord(2, -1, dir);
    const back = neighborCoord(nb.q, nb.r, oppositeEdge(dir));
    assert.deepEqual(back, { q: 2, r: -1 });

    // Verify axial<->pixel roundtrip at center of each hex
    const px = axialToPixel(nb.q, nb.r, 56);
    const round = pixelToAxial(px.x, px.y, 56);
    assert.deepEqual(round, nb);
  }

  const tile = { baseEdges: ['river', 'meadow', 'forest', 'rail', 'village', 'field'] };
  const rot0 = getEffectiveEdges(tile, 0);
  const rot1 = getEffectiveEdges(tile, 1);
  assert.equal(rot1[1], rot0[0]);
  assert.equal(rot1[0], rot0[5]);
  assert.deepEqual(getEffectiveEdges(tile, 6), rot0);
  assert.deepEqual(getEffectiveEdges(tile, -1), getEffectiveEdges(tile, 5));
});

test('Edge rules: strict river/rail, land matching, wild blossom, and Bridgewright viaducts', () => {
  assert.equal(evaluateEdgePair('river', 'river').valid, true);
  assert.equal(evaluateEdgePair('river', 'meadow').valid, false);
  assert.equal(evaluateEdgePair('rail', 'forest').valid, false);
  assert.equal(evaluateEdgePair('forest', 'meadow').valid, true);
  assert.equal(evaluateEdgePair('forest', 'meadow').matched, false);
  assert.equal(evaluateEdgePair('forest', 'forest').matched, true);

  // Wild matches any biome including river & rail
  assert.equal(evaluateEdgePair('wild', 'river').valid, true);
  assert.equal(evaluateEdgePair('wild', 'river').matched, true);

  // River-Rail Viaduct blocked without Bridgewright's Timber, allowed with it
  assert.equal(evaluateEdgePair('river', 'rail', []).valid, false);
  const bridge = evaluateEdgePair('river', 'rail', ['bridgewright_timber']);
  assert.equal(bridge.valid, true);
  assert.equal(bridge.matched, true);
  assert.equal(bridge.isBridge, true);
});

test('evaluatePlacement is 100% pure and matches actual placeActiveTile score & tiles delta', () => {
  const run = createNewRun({ mode: 'classic', seed: 'PURE-PREVIEW' });
  const before = JSON.stringify(run);

  const frontier = getFrontierCoords(run.board);
  let chosen = null;
  for (const fc of frontier) {
    for (let rot = 0; rot < 6; rot++) {
      const ev = evaluatePlacement(run, fc.q, fc.r, rot);
      if (ev.valid) {
        chosen = { ...fc, rot, ev };
        break;
      }
    }
    if (chosen) break;
  }
  assert.ok(chosen, 'Found valid placement on frontier');
  assert.equal(JSON.stringify(run), before, 'evaluatePlacement must never mutate run state');

  run.activeRotation = chosen.rot;
  const startScore = run.score;
  const startTiles = run.tilesRemaining;
  const res = placeActiveTile(run, chosen.q, chosen.r);
  assert.equal(res.ok, true);
  assert.equal(run.score - startScore, chosen.ev.totalPoints);
  assert.equal(run.tilesRemaining, startTiles - 1 + chosen.ev.bonusTiles);
});

test('Perfect streaks, Grand 6/6 Perfect surround, and Closed Region bonuses', () => {
  const run = createNewRun({ mode: 'classic', seed: 'SIX-FOLD' });
  // Build a ring around (0,0) with all meadow tiles except one gap at (1,0)
  // Origin has: ['meadow', 'forest', 'field', 'village', 'meadow', 'river']
  run.board = {
    '0,0': { uid: 'o', q: 0, r: 0, rotation: 0, baseEdges: ['meadow', 'meadow', 'meadow', 'meadow', 'meadow', 'meadow'], seedJitter: 0.1 },
  };
  for (let dir = 1; dir < 6; dir++) {
    const nb = neighborCoord(0, 0, dir);
    run.board[hexKey(nb.q, nb.r)] = {
      uid: `ring_${dir}`,
      q: nb.q,
      r: nb.r,
      rotation: 0,
      baseEdges: ['meadow', 'meadow', 'meadow', 'meadow', 'meadow', 'meadow'],
      seedJitter: 0.2,
    };
  }

  // Place final forest/meadow tile at dir=0 (1,0) — let's make it all-meadow so (0,0) completes 6/6 surround!
  run.activeTile = {
    uid: 'closer',
    index: 10,
    baseEdges: ['meadow', 'meadow', 'meadow', 'meadow', 'meadow', 'meadow'],
    center: 'natural',
    isWild: false,
    fromSatchel: false,
    quest: null,
    seedJitter: 0.5,
  };
  run.activeRotation = 0;

  const target = neighborCoord(0, 0, 0);
  const preview = evaluatePlacement(run, target.q, target.r, 0);
  assert.equal(preview.valid, true);
  assert.equal(preview.isPerfect, true);
  assert.equal(preview.grandPerfectCount, 1);
  assert.ok(preview.bonusTiles >= 1, 'Grand 6/6 surround awards +1 bonus tile');

  // Test closed forest region of size 3
  const regRun = createNewRun({ mode: 'classic', seed: 'REGION-SEAL' });
  regRun.board = {
    '0,0': { uid: 'f1', q: 0, r: 0, rotation: 0, baseEdges: ['forest', 'meadow', 'meadow', 'meadow', 'meadow', 'meadow'], seedJitter: 0.1 },
    '1,0': { uid: 'f2', q: 1, r: 0, rotation: 0, baseEdges: ['meadow', 'forest', 'meadow', 'forest', 'meadow', 'meadow'], seedJitter: 0.2 },
  };
  // dir 1 of (1,0) is (1,1). Opposite edge of dir 1 is dir 4 (N).
  regRun.activeTile = {
    uid: 'f3',
    index: 11,
    baseEdges: ['meadow', 'meadow', 'meadow', 'meadow', 'forest', 'meadow'],
    center: 'ancient_oak',
    isWild: false,
    fromSatchel: false,
    quest: null,
    seedJitter: 0.3,
  };
  regRun.activeRotation = 0;
  const regPrev = evaluatePlacement(regRun, 1, 1, 0);
  assert.equal(regPrev.newlyClosedRegions.length, 1);
  assert.equal(regPrev.newlyClosedRegions[0].biome, 'forest');
  assert.equal(regPrev.newlyClosedRegions[0].size, 3);
});

test('Quests progress, complete, trigger Keepsake modal every 3 quests, and apply all 12 Keepsakes', () => {
  assert.equal(ALL_KEEPSAKE_IDS.length, 12);
  const run = createNewRun({ mode: 'classic', seed: 'QUEST-RUN' });
  run.board = {
    '0,0': { uid: 'q_base', q: 0, r: 0, rotation: 0, baseEdges: ['forest', 'meadow', 'meadow', 'meadow', 'meadow', 'meadow'], seedJitter: 0.1 },
  };
  run.activeQuests = [
    { id: 'q1', anchorKey: '0,0', biome: 'forest', op: 'at_least', target: 2, current: 1, rewardTiles: 4, rewardScore: 150, status: 'active' },
  ];
  run.stats.questsCompleted = 2;
  run.nextKeepsakeAtQuest = 3;
  run.activeTile = {
    uid: 'q_fin',
    index: 12,
    baseEdges: ['meadow', 'meadow', 'meadow', 'forest', 'meadow', 'meadow'],
    center: 'natural',
    isWild: false,
    fromSatchel: false,
    quest: null,
    seedJitter: 0.4,
  };
  run.activeRotation = 0;

  const res = placeActiveTile(run, 1, 0);
  assert.equal(res.ok, true);
  assert.equal(run.stats.questsCompleted, 3);
  assert.equal(run.activeQuests.length, 0);
  assert.ok(Array.isArray(run.pendingKeepsakeChoices));
  assert.equal(run.pendingKeepsakeChoices.length, 3);

  const pickRes = chooseKeepsake(run, run.pendingKeepsakeChoices[0]);
  assert.equal(pickRes.ok, true);
  assert.equal(run.pendingKeepsakeChoices, null);
  assert.equal(run.keepsakes.length, 1);

  // Verify every single Keepsake ID can be applied via chooseKeepsake cleanly
  for (const kid of ALL_KEEPSAKE_IDS) {
    const kRun = createNewRun({ mode: 'classic', seed: `K-${kid}` });
    kRun.pendingKeepsakeChoices = [kid];
    const kr = chooseKeepsake(kRun, kid);
    assert.equal(kr.ok, true, `Keepsake ${kid} failed`);
    assert.ok(KEEPSAKES[kid].desc);
  }
});

test('Satchel swap is net-neutral on tilesRemaining and Undo restores exact state', () => {
  const run = createNewRun({ mode: 'classic', seed: 'SATCHEL-UNDO' });
  const initialTiles = run.tilesRemaining;
  const firstId = run.activeTile.uid;

  const swap1 = swapSatchel(run);
  assert.equal(swap1.ok, true);
  assert.equal(run.satchel.uid, firstId);
  assert.equal(run.tilesRemaining, initialTiles);

  const secondId = run.activeTile.uid;
  const swap2 = swapSatchel(run);
  assert.equal(swap2.ok, true);
  assert.equal(run.activeTile.uid, firstId);
  assert.equal(run.satchel.uid, secondId);
  assert.equal(run.tilesRemaining, initialTiles);

  // Place a tile, then undo
  const frontier = getFrontierCoords(run.board);
  let target = null;
  for (const fc of frontier) {
    for (let rot = 0; rot < 6; rot++) {
      if (evaluatePlacement(run, fc.q, fc.r, rot).valid) {
        target = { ...fc, rot };
        break;
      }
    }
    if (target) break;
  }
  run.activeRotation = target.rot;
  const snapScore = run.score;
  const snapTiles = run.tilesRemaining;
  placeActiveTile(run, target.q, target.r);
  assert.equal(run.stats.tilesPlaced, 1);

  const undoRes = undoLastPlacement(run);
  assert.equal(undoRes.ok, true);
  assert.equal(run.score, snapScore);
  assert.equal(run.tilesRemaining, snapTiles);
  assert.equal(run.stats.tilesPlaced, 0);
  assert.equal(run.undoCharges, 1);
});

test('extractNetworkPaths builds open chains and closed loops for living trains & boats', () => {
  const board = {
    '0,0': { uid: 'r1', q: 0, r: 0, rotation: 0, baseEdges: ['rail', 'meadow', 'meadow', 'meadow', 'meadow', 'meadow'] },
    '1,0': { uid: 'r2', q: 1, r: 0, rotation: 0, baseEdges: ['rail', 'meadow', 'meadow', 'rail', 'meadow', 'meadow'] },
    '2,0': { uid: 'r3', q: 2, r: 0, rotation: 0, baseEdges: ['meadow', 'meadow', 'meadow', 'rail', 'meadow', 'meadow'] },
  };
  const paths = extractNetworkPaths(board, 'rail');
  assert.equal(paths.length, 1);
  assert.equal(paths[0].length, 3);
  assert.equal(paths[0].isLoop, false);

  // Also test anti-softlock when no normal tile fits
  const lockedBoard = {
    '0,0': { uid: 'locked', q: 0, r: 0, rotation: 0, baseEdges: ['meadow', 'meadow', 'meadow', 'meadow', 'meadow', 'meadow'] },
  };
  const pureRail = { baseEdges: ['rail', 'rail', 'rail', 'rail', 'rail', 'rail'] };
  assert.equal(hasAnyValidPlacement(lockedBoard, pureRail, []), false);
  const wild = generateTile(new SeededRNG('W'), 1, { isWild: true });
  assert.equal(hasAnyValidPlacement(lockedBoard, wild, []), true);
});

test('Daily Seed determinism, Zen infinite mode, JSON roundtrip, and summary/achievements', () => {
  const d1 = createNewRun({ mode: 'daily', seed: 'WB-2026-12-04' });
  const d2 = createNewRun({ mode: 'daily', seed: 'WB-2026-12-04' });
  assert.deepEqual(d1.activeTile.baseEdges, d2.activeTile.baseEdges);
  assert.deepEqual(d1.queue.map((t) => t.baseEdges), d2.queue.map((t) => t.baseEdges));

  const zen = createNewRun({ mode: 'zen', seed: 'ZEN-VALE', season: 'sakura', timeOfDay: 'dusk' });
  assert.equal(zen.mode, 'zen');
  rotateActive(zen, 2);
  assert.equal(zen.activeRotation, 2);

  // Simulate playing 15 tiles in Zen
  for (let step = 0; step < 15; step++) {
    const frontier = getFrontierCoords(zen.board);
    let placed = false;
    for (const fc of frontier) {
      for (let rot = 0; rot < 6; rot++) {
        if (evaluatePlacement(zen, fc.q, fc.r, rot).valid) {
          zen.activeRotation = rot;
          const r = placeActiveTile(zen, fc.q, fc.r);
          assert.equal(r.ok, true);
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
    assert.equal(placed, true, `Failed to place tile on Zen step ${step}`);
  }

  const reloaded = JSON.parse(JSON.stringify(zen));
  assert.equal(reloaded.stats.tilesPlaced, 15);
  const summary = computeRunSummary(reloaded);
  assert.ok(summary.score > 0);
  assert.ok(summary.earnedAchievements.includes('first_valley'));
  assert.ok(ACHIEVEMENTS.length >= 12);
  const share = buildShareText(reloaded);
  assert.ok(share.includes('Willowbend'));
});
