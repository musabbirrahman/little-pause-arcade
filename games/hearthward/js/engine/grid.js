// Pure 6x6 tactical grid utilities and procedural Act-themed board generator

export const GRID_SIZE = 6;

export const TILE_TYPES = {
  grass: { id: 'grass', name: 'Meadow', walkable: true, blocksLine: false, hazard: false },
  forest: { id: 'forest', name: 'Forest', walkable: true, blocksLine: false, hazard: false },
  highground: { id: 'highground', name: 'Ridge', walkable: true, blocksLine: false, hazard: false },
  water: { id: 'water', name: 'Deep Water', walkable: false, blocksLine: false, hazard: true },
  boulder: { id: 'boulder', name: 'Boulder', walkable: false, blocksLine: true, hazard: false },
  bramble: { id: 'bramble', name: 'Bramble', walkable: true, blocksLine: false, hazard: true },
  fire: { id: 'fire', name: 'Wildfire', walkable: true, blocksLine: false, hazard: true },
  hearth: { id: 'hearth', name: 'Hearth', walkable: false, blocksLine: true, hazard: false },
};

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < GRID_SIZE && y < GRID_SIZE;
}

export function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function getNeighbors(x, y) {
  const dirs = [
    { x: x + 1, y, dx: 1, dy: 0 },
    { x: x - 1, y, dx: -1, dy: 0 },
    { x, y: y + 1, dx: 0, dy: 1 },
    { x, y: y - 1, dx: 0, dy: -1 },
  ];
  return dirs.filter((d) => inBounds(d.x, d.y));
}

export function lineRay(grid, sx, sy, dx, dy, maxDist = GRID_SIZE) {
  const tiles = [];
  let blockedBy = null;
  for (let i = 1; i <= maxDist; i++) {
    const nx = sx + dx * i;
    const ny = sy + dy * i;
    if (!inBounds(nx, ny)) break;
    tiles.push({ x: nx, y: ny });
    const tile = grid[ny][nx];
    if (tile.type === 'boulder' || tile.type === 'hearth') {
      blockedBy = { x: nx, y: ny, type: tile.type };
      break;
    }
  }
  return { tiles, blockedBy };
}

export function isTileWalkable(tile, flying = false) {
  if (!tile) return false;
  if (tile.type === 'boulder' || tile.type === 'hearth') return false;
  if (tile.type === 'water' && !flying) return false;
  return true;
}

export function bfsReachable(grid, start, maxSteps, { flying = false, isOccupied = () => false } = {}) {
  const key = (x, y) => `${x},${y}`;
  const visited = new Map([[key(start.x, start.y), 0]]);
  const queue = [{ x: start.x, y: start.y, dist: 0 }];
  const out = [];

  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.dist > 0) out.push({ x: cur.x, y: cur.y, dist: cur.dist });
    if (cur.dist >= maxSteps) continue;
    for (const n of getNeighbors(cur.x, cur.y)) {
      const k = key(n.x, n.y);
      if (visited.has(k)) continue;
      const tile = grid[n.y][n.x];
      if (!isTileWalkable(tile, flying)) continue;
      if (isOccupied(n.x, n.y)) continue;
      visited.set(k, cur.dist + 1);
      queue.push({ x: n.x, y: n.y, dist: cur.dist + 1 });
    }
  }
  return out;
}

export function findPath(grid, start, goal, { flying = false, avoidHazards = true, isBlocked = () => false } = {}) {
  const key = (x, y) => `${x},${y}`;
  const open = [{ x: start.x, y: start.y, g: 0, f: manhattan(start, goal) }];
  const cameFrom = new Map();
  const gScore = new Map([[key(start.x, start.y), 0]]);

  while (open.length > 0) {
    open.sort((a, b) => a.f - b.f);
    const cur = open.shift();
    if (cur.x === goal.x && cur.y === goal.y) {
      const path = [{ x: cur.x, y: cur.y }];
      let ck = key(cur.x, cur.y);
      while (cameFrom.has(ck)) {
        const prev = cameFrom.get(ck);
        path.unshift(prev);
        ck = key(prev.x, prev.y);
      }
      return path;
    }

    for (const n of getNeighbors(cur.x, cur.y)) {
      const isGoal = n.x === goal.x && n.y === goal.y;
      const tile = grid[n.y][n.x];
      if (!isGoal) {
        if (!isTileWalkable(tile, flying)) continue;
        if (isBlocked(n.x, n.y)) continue;
      }
      let stepCost = 1;
      if (avoidHazards && !flying && (tile.type === 'bramble' || tile.type === 'fire')) {
        stepCost = 3.5;
      }
      const tentG = cur.g + stepCost;
      const nk = key(n.x, n.y);
      if (tentG < (gScore.get(nk) ?? Infinity)) {
        cameFrom.set(nk, { x: cur.x, y: cur.y });
        gScore.set(nk, tentG);
        open.push({ x: n.x, y: n.y, g: tentG, f: tentG + manhattan(n, goal) });
      }
    }
  }
  return null;
}

export function createEmptyGrid() {
  const grid = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const row = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      row.push({ x, y, type: 'grass', hp: 0 });
    }
    grid.push(row);
  }
  return grid;
}

export function generateBattleBoard(act, encounterType, rng, mutatorId = null) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const grid = createEmptyGrid();

    // Hearth placements on the bottom two rows (protected side)
    const hearthCount = mutatorId === 'twin_hearths' || encounterType === 'boss' || act >= 2 ? 2 : 1;
    const hearthCandidates = [
      { x: 1, y: 4 },
      { x: 4, y: 4 },
      { x: 2, y: 5 },
      { x: 3, y: 5 },
    ];
    const pickedHearths = rng.sample(hearthCandidates, hearthCount);
    for (const h of pickedHearths) {
      grid[h.y][h.x] = { x: h.x, y: h.y, type: 'hearth', hp: 0 };
    }

    // Warden starts near bottom center
    const wardenCandidates = [
      { x: 2, y: 4 },
      { x: 3, y: 4 },
      { x: 2, y: 3 },
      { x: 3, y: 3 },
    ].filter((p) => grid[p.y][p.x].type === 'grass');
    const wardenStart = rng.pick(wardenCandidates) || { x: 2, y: 3 };

    const isReserved = (x, y) =>
      (x === wardenStart.x && y === wardenStart.y) || grid[y][x].type === 'hearth';

    // Water tiles (3-5)
    const waterTarget = rng.int(3, 5);
    let placedWater = 0;
    for (let i = 0; i < 40 && placedWater < waterTarget; i++) {
      const x = rng.int(0, GRID_SIZE - 1);
      const y = rng.int(0, GRID_SIZE - 1);
      if (isReserved(x, y) || grid[y][x].type !== 'grass') continue;
      // Avoid crowding Hearth completely
      if (pickedHearths.some((h) => manhattan(h, { x, y }) === 1) && rng.chance(0.65)) continue;
      grid[y][x].type = 'water';
      placedWater++;
    }

    // Boulders (3-4, hp=2)
    const boulderTarget = rng.int(3, 4);
    let placedBoulders = 0;
    for (let i = 0; i < 40 && placedBoulders < boulderTarget; i++) {
      const x = rng.int(0, GRID_SIZE - 1);
      const y = rng.int(1, GRID_SIZE - 2);
      if (isReserved(x, y) || grid[y][x].type !== 'grass') continue;
      grid[y][x].type = 'boulder';
      grid[y][x].hp = 2;
      placedBoulders++;
    }

    // Forests (2-4)
    const forestTarget = rng.int(2, 4);
    let placedForest = 0;
    for (let i = 0; i < 30 && placedForest < forestTarget; i++) {
      const x = rng.int(0, GRID_SIZE - 1);
      const y = rng.int(0, GRID_SIZE - 1);
      if (isReserved(x, y) || grid[y][x].type !== 'grass') continue;
      grid[y][x].type = 'forest';
      placedForest++;
    }

    // Brambles (2-3, or more with Bramble Kingdom mutator)
    const brambleTarget = mutatorId === 'bramble_kingdom' ? rng.int(4, 5) : rng.int(2, 3);
    let placedBramble = 0;
    for (let i = 0; i < 30 && placedBramble < brambleTarget; i++) {
      const x = rng.int(0, GRID_SIZE - 1);
      const y = rng.int(0, GRID_SIZE - 2);
      if (isReserved(x, y) || grid[y][x].type !== 'grass') continue;
      grid[y][x].type = 'bramble';
      placedBramble++;
    }

    // Highground (1-2)
    const highTarget = rng.int(1, 2);
    let placedHigh = 0;
    for (let i = 0; i < 20 && placedHigh < highTarget; i++) {
      const x = rng.int(1, GRID_SIZE - 2);
      const y = rng.int(1, GRID_SIZE - 2);
      if (isReserved(x, y) || grid[y][x].type !== 'grass') continue;
      grid[y][x].type = 'highground';
      placedHigh++;
    }

    // Wildfire Bloom mutator adds 3 initial Fire tiles
    if (mutatorId === 'wildfire_bloom') {
      let fires = 0;
      for (let i = 0; i < 30 && fires < 3; i++) {
        const x = rng.int(0, GRID_SIZE - 1);
        const y = rng.int(0, GRID_SIZE - 2);
        if (isReserved(x, y) || grid[y][x].type === 'water' || grid[y][x].type === 'boulder') continue;
        grid[y][x].type = 'fire';
        fires++;
      }
    }

    // Verify Warden has at least 2 reachable neighbors and north row has >=3 walkable spawns
    const wardenReach = bfsReachable(grid, wardenStart, 3);
    const northSpawns = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      for (let y = 0; y <= 1; y++) {
        if (isTileWalkable(grid[y][x], false) && !isReserved(x, y)) {
          northSpawns.push({ x, y });
        }
      }
    }
    if (wardenReach.length >= 4 && northSpawns.length >= 4) {
      return { grid, hearths: pickedHearths, wardenStart };
    }
  }

  // Guaranteed fallback layout
  const grid = createEmptyGrid();
  grid[4][1].type = 'hearth';
  grid[1][1].type = 'water';
  grid[2][4].type = 'water';
  grid[3][1].type = 'boulder';
  grid[3][1].hp = 2;
  grid[2][3].type = 'boulder';
  grid[2][3].hp = 2;
  grid[1][3].type = 'forest';
  grid[2][1].type = 'bramble';
  grid[3][3].type = 'highground';
  return { grid, hearths: [{ x: 1, y: 4 }], wardenStart: { x: 2, y: 4 } };
}
