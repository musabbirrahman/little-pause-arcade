import test from 'node:test';
import assert from 'node:assert/strict';

import { SeededRNG, makeDailySeed, getTodayDateKey } from '../js/rng.js';
import { WARDEN_ORDER } from '../js/data/wardens.js';
import { ALL_CARD_IDS, CARD_DEFS, createCardInstance } from '../js/data/cards.js';
import { ALL_CHARM_IDS, CHARM_DEFS } from '../js/data/charms.js';
import { ENEMY_DEFS, computeEnemyIntent } from '../js/data/enemies.js';
import { generateBattleBoard, createEmptyGrid, bfsReachable } from '../js/engine/grid.js';
import { generateActMap, getAvailableNodeIds, findNodeById } from '../js/engine/mapgen.js';
import {
  createBattleState,
  getValidTargets,
  getValidStepTargets,
  playCard,
  takeFreeStep,
  useSignatureArt,
  simulateCardPreview,
  resetTurnSundial,
  endPlayerTurn,
  pushUnit,
  getThreatSummary,
} from '../js/engine/combat.js';
import {
  createNewRun,
  enterNode,
  completeBattle,
  claimCardReward,
  finishRewardAndAdvance,
  applyCampfireAction,
  resolveEventChoice,
  computeRunScore,
} from '../js/engine/run.js';

test('SeededRNG determinism & serialization', () => {
  const s = makeDailySeed(getTodayDateKey(new Date('2026-12-04T00:00:00Z')));
  const r1 = new SeededRNG(s);
  const r2 = new SeededRNG(s);
  assert.equal(r1.int(1, 1000), r2.int(1, 1000));
  assert.equal(r1.int(1, 1000), r2.int(1, 1000));

  const saved = r1.getState();
  const r3 = SeededRNG.fromState(saved);
  assert.equal(r1.int(1, 1000), r3.int(1, 1000));
});

test('Data completeness: 36 cards, 24 charms, 17 enemies/bosses, 3 wardens', () => {
  assert.equal(WARDEN_ORDER.length, 3);
  assert.ok(ALL_CARD_IDS.length >= 36, `Expected >=36 cards, got ${ALL_CARD_IDS.length}`);
  assert.ok(ALL_CHARM_IDS.length >= 24, `Expected >=24 charms, got ${ALL_CHARM_IDS.length}`);
  assert.ok(Object.keys(ENEMY_DEFS).length >= 17);

  for (const cid of ALL_CARD_IDS) {
    assert.ok(CARD_DEFS[cid].name);
    assert.equal(typeof CARD_DEFS[cid].describe, 'function');
  }
  for (const ch of ALL_CHARM_IDS) {
    assert.ok(CHARM_DEFS[ch].name);
    assert.ok(CHARM_DEFS[ch].desc);
  }
});

test('Act map generation connectivity & reachability across Acts 1-3', () => {
  const rng = new SeededRNG('MAP-TEST');
  for (const act of [1, 2, 3]) {
    const map = generateActMap(act, rng, 0);
    assert.equal(map.rows.length, 6);
    const startIds = getAvailableNodeIds(map);
    assert.equal(startIds.length, 3);
    // BFS from row 0 to boss
    const visited = new Set(startIds);
    const queue = [...startIds];
    while (queue.length) {
      const id = queue.shift();
      const node = findNodeById(map, id);
      for (const nxt of node.next) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }
    assert.ok(visited.has(map.rows[5][0].id), `Boss unreachable in Act ${act}`);
  }
});

test('Board generation yields valid walkable Warden spawns', () => {
  const rng = new SeededRNG('BOARD-TEST');
  for (let i = 0; i < 15; i++) {
    const act = (i % 3) + 1;
    const { grid, hearths, wardenStart } = generateBattleBoard(act, 'skirmish', rng);
    assert.ok(hearths.length >= 1);
    const reach = bfsReachable(grid, wardenStart, 3);
    assert.ok(reach.length >= 3);
  }
});

test('Push collision, domino chain, water drowning, steam reaction, and intent redirection', () => {
  const run = createNewRun({ wardenId: 'rowan', seed: 'COMBAT-PUSH', blightLevel: 0 });
  const rng = new SeededRNG('COMBAT-PUSH');
  const battle = createBattleState(run, 'skirmish', rng);

  // Set deterministic clean grid for physics test
  battle.grid = createEmptyGrid();
  battle.grid[2][4].type = 'water';
  battle.grid[1][1].type = 'boulder';
  battle.grid[1][1].hp = 2;
  battle.grid[3][3].type = 'fire';

  battle.warden.x = 1;
  battle.warden.y = 2;
  battle.hearths = [{ uid: 'hearth_1', kind: 'hearth', name: 'Hearth', x: 0, y: 5, hp: 3, maxHp: 3 }];

  // Enemy 1 at (2,2) pushed east into Enemy 2 at (3,2) -> collision +2 each -> Enemy 2 domino into Water at (4,2) -> drown!
  const e1 = {
    uid: 'e_test_1',
    id: 'mire_spitter',
    name: 'Mire Spitter',
    kind: 'enemy',
    act: 1,
    isBoss: false,
    x: 2,
    y: 2,
    hp: 10,
    maxHp: 10,
    shield: 0,
    armored: false,
    armorBroken: false,
    flying: false,
    moveRange: 2,
    burn: 0,
    stunned: false,
    rooted: false,
    intent: null,
  };
  const e2 = {
    ...e1,
    uid: 'e_test_2',
    x: 3,
    y: 2,
    hp: 6,
    maxHp: 6,
  };
  battle.enemies = [e1, e2];
  e1.intent = computeEnemyIntent(battle, e1);
  e2.intent = computeEnemyIntent(battle, e2);

  const events = [];
  pushUnit(battle, e1, 1, 0, 2, { domino: true }, events);
  assert.ok(e1.hp < 10, 'e1 took collision damage');
  assert.equal(e2.hp, 0, 'e2 domino-pushed into water and drowned');
  assert.ok(events.some((ev) => ev.type === 'drown' && ev.unitId === 'e_test_2'));
  assert.ok(battle.flow > 0, 'Flow increased from collision/drown');

  // Test steam reaction: ignite Water at (4,2) while e3 is adjacent at (4,1)
  const e3 = { ...e1, uid: 'e_test_3', x: 4, y: 1, hp: 5, maxHp: 5, stunned: false };
  battle.enemies.push(e3);
  battle.hand = [createCardInstance('wildfire_seed')];
  battle.energy = 3;
  const res = playCard(battle, 0, { x: 4, y: 2 });
  assert.equal(res.ok, true);
  assert.equal(e3.stunned, true, 'Steam stunned enemy adjacent to water');
});

test('simulateCardPreview is 100% pure & non-mutating and matches actual playCard', () => {
  const run = createNewRun({ wardenId: 'rowan', seed: 'PREVIEW-TEST' });
  const rng = new SeededRNG('PREVIEW-TEST');
  const battle = createBattleState(run, 'skirmish', rng);

  const beforeJson = JSON.stringify(battle);
  for (let i = 0; i < battle.hand.length; i++) {
    const card = battle.hand[i];
    const targets = getValidTargets(battle, card);
    if (targets.length === 0) continue;
    const preview = simulateCardPreview(battle, i, targets[0]);
    assert.ok(preview !== null);
    assert.equal(JSON.stringify(battle), beforeJson, 'simulateCardPreview must never mutate battle state');

    const clone = JSON.parse(beforeJson);
    const playRes = playCard(clone, i, targets[0]);
    assert.equal(playRes.ok, true);
    assert.equal(clone.flow - battle.flow, preview.flowDelta);
    break;
  }
});

test('Sundial turn reset restores exact start-of-turn state and locks once per battle', () => {
  const run = createNewRun({ wardenId: 'rowan', seed: 'SUNDIAL-TEST' });
  const rng = new SeededRNG('SUNDIAL-TEST');
  const battle = createBattleState(run, 'skirmish', rng);
  const startHandIds = battle.hand.map((c) => c.uid);

  const stepTargets = getValidStepTargets(battle);
  assert.ok(stepTargets.length > 0);
  takeFreeStep(battle, stepTargets[0]);
  assert.equal(battle.stepsLeft, 0);

  const reset1 = resetTurnSundial(battle);
  assert.equal(reset1.ok, true);
  assert.equal(reset1.state.stepsLeft, 1);
  assert.deepEqual(reset1.state.hand.map((c) => c.uid), startHandIds);
  assert.equal(reset1.state.sundialUsed, true);

  const reset2 = resetTurnSundial(reset1.state);
  assert.equal(reset2.ok, false);
});

test('All 36 cards execute cleanly without errors when targeted validly', () => {
  for (const cid of ALL_CARD_IDS) {
    const run = createNewRun({ wardenId: 'rowan', seed: `CARD-${cid}` });
    const rng = new SeededRNG(`CARD-${cid}`);
    const battle = createBattleState(run, 'skirmish', rng);
    battle.grid = createEmptyGrid();
    battle.grid[1][2].type = 'boulder';
    battle.grid[1][2].hp = 2;
    battle.grid[3][3].type = 'water';
    battle.warden.x = 2;
    battle.warden.y = 3;
    battle.enemies[0].x = 2;
    battle.enemies[0].y = 2;
    battle.enemies[0].hp = 12;
    battle.enemies[0].burn = 2;
    battle.energy = 5;
    battle.flow = 3;
    battle.hand = [createCardInstance(cid, false, 'test_card')];

    const targets = getValidTargets(battle, battle.hand[0]);
    assert.ok(targets.length > 0, `Card ${cid} had no valid targets on test board`);
    const res = playCard(battle, 0, targets[0]);
    assert.equal(res.ok, true, `Card ${cid} failed to play: ${res.error}`);
  }
});

test('All 24 charms active in battle & Signature Art works for all 3 Wardens', () => {
  for (const wid of WARDEN_ORDER) {
    const run = createNewRun({ wardenId: wid, seed: `WARDEN-${wid}` });
    run.charms = ALL_CHARM_IDS.slice();
    const rng = new SeededRNG(`WARDEN-${wid}`);
    const battle = createBattleState(run, 'skirmish', rng);
    battle.sigCharge = 5;
    const sigRes = useSignatureArt(battle);
    assert.equal(sigRes.ok, true);

    const endRes = endPlayerTurn(battle);
    assert.equal(endRes.ok, true);
    assert.ok(['player', 'victory', 'defeat'].includes(endRes.state.phase));
  }
});

test('Full run lifecycle: enter node, win battle, claim reward, campfire, event, JSON roundtrip, score', () => {
  const run = createNewRun({ wardenId: 'lyra', seed: 'RUN-LIFECYCLE', isDaily: true, blightLevel: 1 });
  const startIds = getAvailableNodeIds(run.map);
  const enterRes = enterNode(run, startIds[0]);
  assert.equal(enterRes.ok, true);
  assert.equal(run.screen, 'battle');

  // Roundtrip JSON save/load mid-battle
  const reloaded = JSON.parse(JSON.stringify(run));
  assert.equal(reloaded.activeBattle.warden.id, 'lyra');

  completeBattle(reloaded, reloaded.activeBattle);
  assert.equal(reloaded.screen, 'reward');
  claimCardReward(reloaded, 0);
  finishRewardAndAdvance(reloaded);
  assert.equal(reloaded.screen, 'map');

  // Campfire action
  reloaded.hp = 10;
  applyCampfireAction(reloaded, 'rest');
  assert.ok(reloaded.hp > 10);

  // Event resolution
  enterNode(reloaded, reloaded.map.rows[1][0].id);
  if (reloaded.screen === 'event') {
    const choice = reloaded.pendingEvent.choices[0];
    resolveEventChoice(reloaded, choice.id);
  }

  const score = computeRunScore(reloaded);
  assert.ok(score.score > 0);
  assert.ok(score.masteryXp >= 10);
});

test('Cozy Explorer mode, Valley Blessings, and getThreatSummary', () => {
  const run = createNewRun({
    wardenId: 'rowan',
    seed: 'COZY-BLESSING',
    mode: 'cozy',
    blessings: ['gale_winds', 'flow_overdrive', 'rich_trail', 'hearth_blessing'],
  });

  assert.equal(run.mode, 'cozy');
  assert.equal(run.maxHp, 28); // 24 + 4
  assert.equal(run.valleyFlame, 10); // 8 + 2
  assert.equal(run.shards, 70); // 30 + 40
  assert.equal(run.charms.length, 2); // starter + bonus

  const rng = new SeededRNG('COZY-BLESSING');
  const battle = createBattleState(run, 'skirmish', rng);
  assert.equal(battle.stepsLeft, 2);
  assert.equal(battle.flow, 1);
  assert.equal(battle.sundialCharges, 2);

  const r1 = resetTurnSundial(battle);
  assert.equal(r1.ok, true);
  assert.equal(r1.state.sundialCharges, 1);
  assert.equal(r1.state.sundialUsed, false);

  const r2 = resetTurnSundial(r1.state);
  assert.equal(r2.ok, true);
  assert.equal(r2.state.sundialCharges, 0);
  assert.equal(r2.state.sundialUsed, true);

  const r3 = resetTurnSundial(r2.state);
  assert.equal(r3.ok, false);

  // Verify threat summary reports active enemies
  const threats = getThreatSummary(battle);
  assert.ok(Array.isArray(threats));
  assert.ok(threats.length > 0);
  assert.ok(typeof threats[0].dmg === 'number');
});
