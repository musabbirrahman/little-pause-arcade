// Willowbend rules: coherent tile generation, edge validation, pure placement preview, biome groups, & network paths

import {
  hexKey,
  parseHexKey,
  neighborCoord,
  oppositeEdge,
  getEffectiveEdges,
  getFrontierCoords,
} from './hex.js';

const LAND_BIOMES = ['meadow', 'forest', 'village', 'field'];

export function evaluateEdgePair(edgeA, edgeB, keepsakes = []) {
  if (edgeA === 'wild' || edgeB === 'wild') {
    return { valid: true, matched: true, isBridge: false, score: 20, kind: 'wild' };
  }
  if (edgeA === 'river' && edgeB === 'river') {
    return { valid: true, matched: true, isBridge: false, score: 25, kind: 'river' };
  }
  if (edgeA === 'rail' && edgeB === 'rail') {
    return { valid: true, matched: true, isBridge: false, score: 25, kind: 'rail' };
  }
  if ((edgeA === 'river' && edgeB === 'rail') || (edgeA === 'rail' && edgeB === 'river')) {
    if (keepsakes.includes('bridgewright_timber')) {
      return { valid: true, matched: true, isBridge: true, score: 35, kind: 'bridge' };
    }
    return { valid: false, matched: false, isBridge: false, score: 0, kind: 'blocked' };
  }
  if (edgeA === 'river' || edgeB === 'river' || edgeA === 'rail' || edgeB === 'rail') {
    return { valid: false, matched: false, isBridge: false, score: 0, kind: 'blocked' };
  }
  if (edgeA === edgeB) {
    return { valid: true, matched: true, isBridge: false, score: 15, kind: edgeA };
  }
  return { valid: true, matched: false, isBridge: false, score: 0, kind: 'mismatch' };
}

function scoreKeepsakeEdgeBonus(edgeKind, isBridge, keepsakes) {
  let bonus = 0;
  if (edgeKind === 'field' && keepsakes.includes('millwright_gear')) bonus += 10;
  if (edgeKind === 'village' && keepsakes.includes('lantern_keeper')) bonus += 10;
  if (edgeKind === 'forest' && keepsakes.includes('forester_flute')) bonus += 10;
  if (edgeKind === 'rail' && keepsakes.includes('stationmaster_bell')) bonus += 15;
  if (edgeKind === 'river' && keepsakes.includes('river_pilot_oar')) bonus += 15;
  if (isBridge && keepsakes.includes('stationmaster_bell')) bonus += 10;
  if (isBridge && keepsakes.includes('river_pilot_oar')) bonus += 10;
  return bonus;
}

export function generateTile(rng, index, options = {}) {
  const {
    isWild = false,
    keepsakes = [],
    forceBiome = null,
    suppressQuest = false,
    difficultyScale = 0,
  } = options;

  const uid = `t_${index}_${Math.floor(rng.next() * 1e6)}`;

  if (isWild) {
    return {
      uid,
      index,
      baseEdges: ['wild', 'wild', 'wild', 'wild', 'wild', 'wild'],
      center: 'blossom_shrine',
      isWild: true,
      fromSatchel: false,
      quest: null,
      seedJitter: rng.next(),
    };
  }

  const pickLand = (exclude = null) => {
    const pool = exclude ? LAND_BIOMES.filter((b) => b !== exclude) : LAND_BIOMES;
    if (forceBiome && pool.includes(forceBiome) && rng.next() < 0.6) return forceBiome;
    return rng.pick(pool);
  };

  // Pick a cohesive tile template
  const templateRoll = rng.weightedPick([
    { value: 'half', weight: 25 },
    { value: 'cove', weight: 22 },
    { value: 'pure', weight: 14 },
    { value: 'trio', weight: 11 },
    { value: 'river_bend', weight: 10 },
    { value: 'river_straight', weight: 7 },
    { value: 'river_spring', weight: 4 },
    { value: 'rail_bend', weight: 8 },
    { value: 'rail_straight', weight: 6 },
    { value: 'rail_station', weight: 3 },
  ]);

  let baseEdges;
  let center = 'natural';

  if (templateRoll === 'pure') {
    const b = pickLand();
    baseEdges = [b, b, b, b, b, b];
    if (b === 'field') center = 'windmill';
    else if (b === 'village') center = 'cottage_square';
    else if (b === 'forest') center = 'ancient_oak';
  } else if (templateRoll === 'half') {
    const a = pickLand();
    const b = pickLand(a);
    baseEdges = [a, a, a, b, b, b];
    if (a === 'field' && rng.next() < 0.35) center = 'windmill';
    else if (a === 'village' && rng.next() < 0.35) center = 'cottage_square';
  } else if (templateRoll === 'cove') {
    const a = pickLand();
    const b = pickLand(a);
    baseEdges = [a, a, a, a, b, b];
    if (a === 'forest' && rng.next() < 0.3) center = 'ancient_oak';
  } else if (templateRoll === 'trio') {
    const a = pickLand();
    const b = pickLand(a);
    const c = pickLand(b);
    baseEdges = [a, a, b, b, c, c];
  } else if (templateRoll === 'river_straight') {
    const a = pickLand();
    const b = rng.next() < 0.5 ? a : pickLand(a);
    baseEdges = ['river', a, b, 'river', b, a];
    center = rng.next() < 0.3 ? 'watermill' : 'natural';
  } else if (templateRoll === 'river_bend') {
    const a = pickLand();
    const b = rng.next() < 0.55 ? a : pickLand(a);
    const sharp = rng.next() < 0.45;
    baseEdges = sharp ? ['river', 'river', a, a, b, b] : ['river', a, 'river', b, b, a];
    center = rng.next() < 0.25 ? 'watermill' : 'natural';
  } else if (templateRoll === 'river_spring') {
    const a = pickLand();
    baseEdges = ['river', a, a, a, a, a];
    center = 'spring_pond';
  } else if (templateRoll === 'rail_straight') {
    const a = pickLand();
    const b = rng.next() < 0.5 ? a : pickLand(a);
    baseEdges = ['rail', a, b, 'rail', b, a];
  } else if (templateRoll === 'rail_bend') {
    const a = pickLand();
    const b = rng.next() < 0.5 ? a : pickLand(a);
    baseEdges = rng.next() < 0.5 ? ['rail', a, 'rail', b, b, a] : ['rail', 'rail', a, a, b, b];
  } else {
    // rail_station
    const a = pickLand();
    const b = rng.next() < 0.5 ? a : pickLand(a);
    baseEdges = ['rail', a, a, b, b, a];
    center = 'station';
  }

  // Randomize initial base orientation so templates feel organic
  const rot = rng.int(0, 5);
  const rotated = [];
  for (let i = 0; i < 6; i++) {
    rotated.push(baseEdges[(i - rot + 6) % 6]);
  }
  baseEdges = rotated;

  // Determine whether this tile carries a Valley Quest
  let quest = null;
  const shouldQuest =
    !suppressQuest &&
    (index === 2 || index === 5 || index === 9 || (index > 9 && index % 4 === 1));

  if (shouldQuest) {
    const counts = {};
    for (const e of baseEdges) {
      if (e !== 'meadow' && e !== 'wild') {
        counts[e] = (counts[e] || 0) + 1;
      }
    }
    const candidates = Object.keys(counts);
    const questBiome = candidates.length ? rng.pick(candidates) : 'forest';
    if (!candidates.length) {
      baseEdges[0] = questBiome;
      baseEdges[1] = questBiome;
    }

    const isExact = index >= 7 && rng.next() < 0.34 && questBiome !== 'river' && questBiome !== 'rail';
    let target;
    if (questBiome === 'river' || questBiome === 'rail') {
      target = rng.int(3, 4) + Math.min(2, Math.floor(difficultyScale / 3));
      if (questBiome === 'rail' && keepsakes.includes('stationmaster_bell')) {
        target = Math.max(3, target - 1);
      }
    } else if (isExact) {
      target = rng.int(3, 5);
    } else {
      target = rng.int(4, 6) + Math.min(3, Math.floor(difficultyScale / 2));
    }

    quest = {
      id: `q_${uid}`,
      biome: questBiome,
      op: isExact ? 'exact' : 'at_least',
      target,
      current: 1,
      rewardTiles: isExact ? 5 : 4,
      rewardScore: isExact ? 170 : 120 + target * 12,
      status: 'active',
    };
  }

  return {
    uid,
    index,
    baseEdges,
    center,
    isWild: false,
    fromSatchel: false,
    quest,
    seedJitter: rng.next(),
  };
}

export function computeBiomeGroups(board, keepsakes = []) {
  const biomes = ['forest', 'village', 'field', 'river', 'rail'];
  const groups = [];
  const byBiomeAndTile = {};

  for (const biome of biomes) {
    byBiomeAndTile[biome] = {};
    const visited = new Set();
    const keys = Object.keys(board);

    for (const startKey of keys) {
      if (visited.has(startKey)) continue;
      const startTile = board[startKey];
      const startEdges = getEffectiveEdges(startTile, startTile.rotation);
      if (!startEdges.includes(biome)) continue;

      const queue = [startKey];
      visited.add(startKey);
      const compTiles = [];
      let openEdges = 0;

      while (queue.length > 0) {
        const curKey = queue.shift();
        compTiles.push(curKey);
        const curTile = board[curKey];
        const curEdges = getEffectiveEdges(curTile, curTile.rotation);
        const { q, r } = parseHexKey(curKey);

        for (let dir = 0; dir < 6; dir++) {
          const edge = curEdges[dir];
          if (edge !== biome && edge !== 'wild') continue;

          const nb = neighborCoord(q, r, dir);
          const nbKey = hexKey(nb.q, nb.r);
          const nbTile = board[nbKey];
          if (!nbTile) {
            openEdges++;
            continue;
          }

          const nbEdges = getEffectiveEdges(nbTile, nbTile.rotation);
          const nbEdge = nbEdges[oppositeEdge(dir)];
          const connects =
            nbEdge === biome ||
            nbEdge === 'wild' ||
            (keepsakes.includes('bridgewright_timber') &&
              ((edge === 'river' && nbEdge === 'rail') || (edge === 'rail' && nbEdge === 'river')) &&
              (edge === biome || nbEdge === biome));

          if (connects && !visited.has(nbKey)) {
            // Only bridge through wild if it's wild or has this biome
            if (nbEdge === biome || nbEdge === 'wild') {
              visited.add(nbKey);
              queue.push(nbKey);
            }
          }
        }
      }

      const id = `${biome}:${compTiles.slice().sort()[0]}`;
      const group = {
        id,
        biome,
        tiles: compTiles,
        size: compTiles.length,
        openEdges,
        closed: compTiles.length >= 3 && openEdges === 0,
      };
      groups.push(group);
      for (const tk of compTiles) {
        byBiomeAndTile[biome][tk] = group;
      }
    }
  }

  return { groups, byBiomeAndTile };
}

export function extractNetworkPaths(board, biome) {
  const keys = Object.keys(board).filter((k) => {
    const t = board[k];
    return getEffectiveEdges(t, t.rotation).includes(biome);
  });

  const visited = new Set();
  const paths = [];

  for (const startKey of keys) {
    if (visited.has(startKey)) continue;

    // BFS component
    const comp = [];
    const q = [startKey];
    visited.add(startKey);
    const adj = {};

    while (q.length > 0) {
      const k = q.shift();
      comp.push(k);
      adj[k] = [];
      const tile = board[k];
      const edges = getEffectiveEdges(tile, tile.rotation);
      const coord = parseHexKey(k);

      for (let dir = 0; dir < 6; dir++) {
        if (edges[dir] !== biome) continue;
        const nb = neighborCoord(coord.q, coord.r, dir);
        const nbKey = hexKey(nb.q, nb.r);
        const nbTile = board[nbKey];
        if (!nbTile) continue;
        const nbEdges = getEffectiveEdges(nbTile, nbTile.rotation);
        if (nbEdges[oppositeEdge(dir)] === biome) {
          adj[k].push({ to: nbKey, exitEdge: dir, entryEdgeAtTo: oppositeEdge(dir) });
          if (!visited.has(nbKey)) {
            visited.add(nbKey);
            q.push(nbKey);
          }
        }
      }
    }

    if (comp.length < 3) continue;

    // Find an endpoint (degree 1) if open, otherwise build longest walk / cycle
    const endpoints = comp.filter((k) => adj[k].length === 1);
    let orderedKeys = [];
    let isLoop = false;

    if (endpoints.length > 0) {
      // Find longest simple path starting from any endpoint
      let bestPath = [];
      const dfs = (cur, seen, path) => {
        if (path.length > bestPath.length) bestPath = path.slice();
        for (const edge of adj[cur]) {
          if (!seen.has(edge.to)) {
            seen.add(edge.to);
            path.push(edge.to);
            dfs(edge.to, seen, path);
            path.pop();
            seen.delete(edge.to);
          }
        }
      };
      for (const ep of endpoints) {
        dfs(ep, new Set([ep]), [ep]);
      }
      orderedKeys = bestPath;
    } else {
      // All degrees >= 2 -> walk a cycle or longest path
      const walk = [comp[0]];
      const used = new Set([comp[0]]);
      let cur = comp[0];
      while (true) {
        const nextEdge = adj[cur].find((e) => !used.has(e.to));
        if (!nextEdge) break;
        used.add(nextEdge.to);
        walk.push(nextEdge.to);
        cur = nextEdge.to;
      }
      orderedKeys = walk;
      if (walk.length >= 3 && adj[walk[walk.length - 1]].some((e) => e.to === walk[0])) {
        isLoop = true;
      }
    }

    if (orderedKeys.length < 3) continue;

    const steps = [];
    for (let i = 0; i < orderedKeys.length; i++) {
      const k = orderedKeys[i];
      const { q: hq, r: hr } = parseHexKey(k);
      const prevK = i > 0 ? orderedKeys[i - 1] : isLoop ? orderedKeys[orderedKeys.length - 1] : null;
      const nextK = i < orderedKeys.length - 1 ? orderedKeys[i + 1] : isLoop ? orderedKeys[0] : null;

      let entryEdge = null;
      let exitEdge = null;
      if (prevK) {
        const link = adj[k].find((e) => e.to === prevK);
        if (link) entryEdge = link.exitEdge;
      }
      if (nextK) {
        const link = adj[k].find((e) => e.to === nextK);
        if (link) exitEdge = link.exitEdge;
      }
      steps.push({ key: k, q: hq, r: hr, entryEdge, exitEdge });
    }

    paths.push({
      id: `${biome}_net_${orderedKeys[0]}`,
      biome,
      isLoop,
      length: steps.length,
      steps,
    });
  }

  return paths;
}

export function evaluatePlacement(state, q, r, rotation) {
  const key = hexKey(q, r);
  const tile = state.activeTile;
  if (!tile || state.board[key]) {
    return { valid: false, reason: 'Occupied or no active tile' };
  }

  const keepsakes = state.keepsakes || [];
  const effEdges = getEffectiveEdges(tile, rotation);
  const edgeResults = [];
  let neighborCount = 0;
  let matchedCount = 0;
  let edgeScore = 0;
  let bridgeCount = 0;
  let allEdgesValid = true;
  const affectedNeighbors = [];

  for (let dir = 0; dir < 6; dir++) {
    const nb = neighborCoord(q, r, dir);
    const nbKey = hexKey(nb.q, nb.r);
    const nbTile = state.board[nbKey];
    if (!nbTile) {
      edgeResults.push({ dir, neighborKey: null, valid: true, matched: false, isBridge: false, score: 0, kind: 'open' });
      continue;
    }

    neighborCount++;
    const nbEdges = getEffectiveEdges(nbTile, nbTile.rotation);
    const nbEdge = nbEdges[oppositeEdge(dir)];
    const pair = evaluateEdgePair(effEdges[dir], nbEdge, keepsakes);
    if (!pair.valid) {
      allEdgesValid = false;
    }

    let pts = pair.score;
    if (pair.matched) {
      matchedCount++;
      pts += scoreKeepsakeEdgeBonus(pair.kind, pair.isBridge, keepsakes);
      if (pair.isBridge) bridgeCount++;
    }
    edgeScore += pts;
    edgeResults.push({
      dir,
      neighborKey: nbKey,
      valid: pair.valid,
      matched: pair.matched,
      isBridge: pair.isBridge,
      score: pts,
      kind: pair.kind,
    });
    affectedNeighbors.push(nbKey);
  }

  if (neighborCount === 0) {
    return { valid: false, reason: 'Must touch an existing tile' };
  }

  if (!allEdgesValid) {
    return {
      valid: false,
      reason: 'River or Rail edge mismatch',
      edgeResults,
      neighborCount,
      matchedCount,
    };
  }

  // Non-mutating board view to simulate biome group updates, grand perfects & closed regions
  const simBoard = {
    ...state.board,
    [key]: {
      ...tile,
      q,
      r,
      rotation,
    },
  };

  // Check if placed tile is Perfect (all neighbors match, min 2 neighbors)
  const isPerfect = neighborCount >= 2 && matchedCount === neighborCount;

  // Check Grand 6/6 Perfects: placed tile has all 6 neighbors & all 6 match, OR any neighbor just became 6/6 all-matched
  let grandPerfectCount = 0;
  const checkSixMatched = (ck) => {
    const ct = simBoard[ck];
    const cEdges = getEffectiveEdges(ct, ct.rotation);
    const { q: cq, r: cr } = parseHexKey(ck);
    for (let d = 0; d < 6; d++) {
      const nb = neighborCoord(cq, cr, d);
      const nbt = simBoard[hexKey(nb.q, nb.r)];
      if (!nbt) return false;
      const nbEdge = getEffectiveEdges(nbt, nbt.rotation)[oppositeEdge(d)];
      const res = evaluateEdgePair(cEdges[d], nbEdge, keepsakes);
      if (!res.valid || !res.matched) return false;
    }
    return true;
  };

  if (neighborCount === 6 && matchedCount === 6) {
    grandPerfectCount++;
  }
  for (const nbKey of affectedNeighbors) {
    if (checkSixMatched(nbKey)) {
      grandPerfectCount++;
    }
  }

  // Evaluate newly closed biome regions
  const prevClosedIds = new Set(state.closedRegionIds || []);
  const { groups, byBiomeAndTile } = computeBiomeGroups(simBoard, keepsakes);
  const newlyClosedRegions = [];
  let closedScore = 0;

  for (const g of groups) {
    if (g.closed && !prevClosedIds.has(g.id)) {
      let rScore = 50 + g.size * 18;
      if (g.biome === 'field' && keepsakes.includes('millwright_gear')) {
        rScore = Math.round(rScore * 1.5);
      }
      newlyClosedRegions.push({ ...g, bonusScore: rScore });
      closedScore += rScore;
    }
  }

  // Evaluate quest progress & completions
  const activeQuests = state.activeQuests || [];
  const simQuests = activeQuests.map((aq) => ({ ...aq }));
  if (tile.quest) {
    simQuests.push({
      ...tile.quest,
      anchorKey: key,
      current: 1,
      status: 'active',
    });
  }

  const completedQuests = [];
  const failedQuests = [];
  const questDeltas = [];
  let questScore = 0;
  let questBonusTiles = 0;

  for (const qItem of simQuests) {
    if (qItem.status !== 'active') continue;
    const grp = byBiomeAndTile[qItem.biome]?.[qItem.anchorKey];
    const nextCount = grp ? grp.size : 1;
    const prevCount = qItem.current;
    if (nextCount !== prevCount) {
      questDeltas.push({ id: qItem.id, anchorKey: qItem.anchorKey, biome: qItem.biome, prev: prevCount, next: nextCount, target: qItem.target });
    }

    if (qItem.op === 'exact') {
      if (nextCount > qItem.target) {
        failedQuests.push({ ...qItem, current: nextCount });
      } else if (nextCount === qItem.target) {
        let qs = qItem.rewardScore;
        let qt = qItem.rewardTiles;
        if (keepsakes.includes('artisan_seal')) {
          qs *= 2;
          qt += 1;
        }
        if (qItem.biome === 'village' && keepsakes.includes('lantern_keeper')) qt += 1;
        if (qItem.biome === 'river' && keepsakes.includes('river_pilot_oar')) qt += 1;
        completedQuests.push({ ...qItem, current: nextCount, earnedScore: qs, earnedTiles: qt });
        questScore += qs;
        questBonusTiles += qt;
      }
    } else if (nextCount >= qItem.target) {
      let qs = qItem.rewardScore;
      let qt = qItem.rewardTiles;
      if (qItem.biome === 'village' && keepsakes.includes('lantern_keeper')) qt += 1;
      if (qItem.biome === 'river' && keepsakes.includes('river_pilot_oar')) qt += 1;
      completedQuests.push({ ...qItem, current: nextCount, earnedScore: qs, earnedTiles: qt });
      questScore += qs;
      questBonusTiles += qt;
    }
  }

  // Score calculation
  const baseTileScore = 10;
  const newStreak = isPerfect ? (state.streak || 0) + 1 : 0;
  let perfectScore = 0;
  if (isPerfect) {
    let streakAdd = newStreak * 15;
    if (keepsakes.includes('harmony_chime')) {
      streakAdd = Math.round(streakAdd * 1.5) + 25;
    }
    perfectScore += streakAdd;
  }
  if (grandPerfectCount > 0) {
    perfectScore += grandPerfectCount * 80;
  }

  let satchelBonus = 0;
  if (tile.fromSatchel && keepsakes.includes('surveyor_satchel')) {
    satchelBonus = 15;
  }

  let sundialScore = 0;
  let sundialTile = 0;
  if (newlyClosedRegions.length > 0 && keepsakes.includes('golden_sundial')) {
    sundialScore = 40;
    sundialTile = 1;
  }

  const grandPerfectTiles = grandPerfectCount;
  const totalBonusTiles = questBonusTiles + grandPerfectTiles + sundialTile;
  const totalPoints = baseTileScore + edgeScore + perfectScore + closedScore + questScore + satchelBonus + sundialScore;

  return {
    valid: true,
    q,
    r,
    rotation,
    edgeResults,
    neighborCount,
    matchedCount,
    bridgeCount,
    isPerfect,
    grandPerfectCount,
    newStreak,
    newlyClosedRegions,
    completedQuests,
    failedQuests,
    questDeltas,
    bonusTiles: totalBonusTiles,
    pointsBreakdown: {
      base: baseTileScore,
      edges: edgeScore,
      perfect: perfectScore,
      closed: closedScore,
      quests: questScore,
      keepsakes: satchelBonus + sundialScore,
    },
    totalPoints,
  };
}

export function hasAnyValidPlacement(board, tile, keepsakes = []) {
  if (!tile) return false;
  const frontier = getFrontierCoords(board);
  const dummyState = {
    board,
    activeTile: tile,
    keepsakes,
    closedRegionIds: [],
    activeQuests: [],
    streak: 0,
  };
  for (const coord of frontier) {
    for (let rot = 0; rot < 6; rot++) {
      if (evaluatePlacement(dummyState, coord.q, coord.r, rot).valid) {
        return true;
      }
    }
  }
  return false;
}
