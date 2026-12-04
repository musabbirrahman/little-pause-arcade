// Flat-top hexagonal grid geometry, axial coordinates, and rotation math for Willowbend

export const SQRT3 = Math.sqrt(3);

// Flat-top hex edge directions ordered clockwise from SE (edge 0):
// 0: SE (v0->v1), 1: S (v1->v2), 2: SW (v2->v3), 3: NW (v3->v4), 4: N (v4->v5), 5: NE (v5->v0)
export const HEX_DIRS = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];

export function hexKey(q, r) {
  return `${q},${r}`;
}

export function parseHexKey(key) {
  const [q, r] = key.split(',').map(Number);
  return { q, r };
}

export function oppositeEdge(dir) {
  return (dir + 3) % 6;
}

export function neighborCoord(q, r, dir) {
  const [dq, dr] = HEX_DIRS[dir];
  return { q: q + dq, r: r + dr };
}

export function hexDistance(a, b) {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  const ds = -(a.q + a.r) - -(b.q + b.r);
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(ds));
}

export function normalizeRotation(rot) {
  return ((rot % 6) + 6) % 6;
}

export function getEffectiveEdges(tile, rotation = 0) {
  const rot = normalizeRotation(rotation);
  const base = tile.baseEdges;
  return [
    base[(0 - rot + 6) % 6],
    base[(1 - rot + 6) % 6],
    base[(2 - rot + 6) % 6],
    base[(3 - rot + 6) % 6],
    base[(4 - rot + 6) % 6],
    base[(5 - rot + 6) % 6],
  ];
}

export function axialToPixel(q, r, size) {
  return {
    x: size * 1.5 * q,
    y: size * (SQRT3 * 0.5 * q + SQRT3 * r),
  };
}

export function cubeRound(qf, rf) {
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  let s = Math.round(sf);

  const qDiff = Math.abs(q - qf);
  const rDiff = Math.abs(r - rf);
  const sDiff = Math.abs(s - sf);

  if (qDiff > rDiff && qDiff > sDiff) {
    q = -r - s;
  } else if (rDiff > sDiff) {
    r = -q - s;
  }
  return { q: q || 0, r: r || 0 };
}

export function pixelToAxial(x, y, size) {
  const qf = ((2 / 3) * x) / size;
  const rf = ((-1 / 3) * x + (SQRT3 / 3) * y) / size;
  return cubeRound(qf, rf);
}

export function getHexVertices(cx, cy, size) {
  const verts = [];
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    verts.push({
      x: cx + size * Math.cos(angle),
      y: cy + size * Math.sin(angle),
    });
  }
  return verts;
}

export function getEdgeMidpoint(cx, cy, size, edgeIdx) {
  const a0 = (edgeIdx * Math.PI) / 3;
  const a1 = ((edgeIdx + 1) * Math.PI) / 3;
  const x0 = cx + size * Math.cos(a0);
  const y0 = cy + size * Math.sin(a0);
  const x1 = cx + size * Math.cos(a1);
  const y1 = cy + size * Math.sin(a1);
  return {
    x: (x0 + x1) * 0.5,
    y: (y0 + y1) * 0.5,
  };
}

export function getFrontierCoords(board) {
  const seen = new Set();
  const out = [];
  for (const key of Object.keys(board)) {
    const { q, r } = parseHexKey(key);
    for (let dir = 0; dir < 6; dir++) {
      const nb = neighborCoord(q, r, dir);
      const nbKey = hexKey(nb.q, nb.r);
      if (!board[nbKey] && !seen.has(nbKey)) {
        seen.add(nbKey);
        out.push(nb);
      }
    }
  }
  out.sort((a, b) => a.q - b.q || a.r - b.r);
  return out;
}
