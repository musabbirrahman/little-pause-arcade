import { GRID_SIZE } from './config.js';

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export function computeFlowField(targetCell, getCellCost) {
  const dist = new Float32Array(GRID_SIZE * GRID_SIZE);
  dist.fill(1e9);

  if (!targetCell) return dist;
  const idx = (x, z) => z * GRID_SIZE + x;

  const queue = [{ x: targetCell.gx, z: targetCell.gz, d: 0 }];
  dist[idx(targetCell.gx, targetCell.gz)] = 0;

  // Small 256-cell Dijkstra via sorted insertion
  while (queue.length > 0) {
    let bestI = 0;
    for (let i = 1; i < queue.length; i++) {
      if (queue[i].d < queue[bestI].d) bestI = i;
    }
    const cur = queue.splice(bestI, 1)[0];
    if (cur.d > dist[idx(cur.x, cur.z)]) continue;

    for (const [dx, dz] of DIRS) {
      const nx = cur.x + dx;
      const nz = cur.z + dz;
      if (nx < 0 || nx >= GRID_SIZE || nz < 0 || nz >= GRID_SIZE) continue;
      const stepCost = getCellCost(nx, nz);
      const nd = cur.d + stepCost;
      const nIdx = idx(nx, nz);
      if (nd < dist[nIdx]) {
        dist[nIdx] = nd;
        queue.push({ x: nx, z: nz, d: nd });
      }
    }
  }
  return dist;
}

export function getNextStep(flowField, gx, gz) {
  let bestX = gx;
  let bestZ = gz;
  let bestD = flowField[gz * GRID_SIZE + gx];

  for (const [dx, dz] of DIRS) {
    const nx = gx + dx;
    const nz = gz + dz;
    if (nx < 0 || nx >= GRID_SIZE || nz < 0 || nz >= GRID_SIZE) continue;
    const d = flowField[nz * GRID_SIZE + nx];
    if (d < bestD) {
      bestD = d;
      bestX = nx;
      bestZ = nz;
    }
  }
  return { gx: bestX, gz: bestZ };
}
