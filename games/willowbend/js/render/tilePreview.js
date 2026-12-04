// Shared handcrafted 2.5D hex tile renderer used by both the main board diorama and HUD mini-canvases

import { getEffectiveEdges, getHexVertices, getEdgeMidpoint } from '../engine/hex.js';

function hashFloat(seed, idx) {
  let x = Math.sin(seed * 9301.7 + idx * 49297.3) * 233280.1;
  return x - Math.floor(x);
}

function drawTree(ctx, x, y, r, season, sway, isPine) {
  // Ground shadow
  ctx.fillStyle = 'rgba(22, 36, 26, 0.22)';
  ctx.beginPath();
  ctx.ellipse(x + r * 0.14, y + r * 0.16, r * 0.42, r * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Trunk
  ctx.fillStyle = '#5c4433';
  ctx.fillRect(x - r * 0.08, y - r * 0.15, r * 0.16, r * 0.28);

  const tx = x + sway;
  if (isPine) {
    // Layered conical pine
    const tiers = [
      { dy: -0.1, w: 0.48, h: 0.45, col: season.treeDark },
      { dy: -0.34, w: 0.4, h: 0.42, col: season.treeMid },
      { dy: -0.56, w: 0.3, h: 0.36, col: season.treeLight },
    ];
    for (const t of tiers) {
      ctx.fillStyle = t.col;
      ctx.beginPath();
      ctx.moveTo(tx, y + (t.dy - t.h) * r);
      ctx.lineTo(tx + t.w * r, y + t.dy * r);
      ctx.lineTo(tx - t.w * r, y + t.dy * r);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Rounded broadleaf canopy
    ctx.fillStyle = season.treeDark;
    ctx.beginPath();
    ctx.arc(tx, y - r * 0.34, r * 0.42, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = season.treeMid;
    ctx.beginPath();
    ctx.arc(tx - r * 0.06, y - r * 0.4, r * 0.34, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = season.treeLight;
    ctx.beginPath();
    ctx.arc(tx - r * 0.12, y - r * 0.46, r * 0.21, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawCottage(ctx, x, y, s, season, roofAlt, isDusk, timeSec, phase) {
  const w = s * 0.56;
  const h = s * 0.36;

  // Drop shadow
  ctx.fillStyle = 'rgba(28, 24, 18, 0.24)';
  ctx.beginPath();
  ctx.ellipse(x + s * 0.08, y + h * 0.55, w * 0.65, h * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Chimney + gentle smoke wisp
  const chimX = x + w * 0.24;
  const chimY = y - h * 1.15;
  ctx.fillStyle = '#8b7d70';
  ctx.fillRect(chimX, chimY, w * 0.16, h * 0.55);

  if (s > 10) {
    const puff = ((timeSec * 0.45 + phase) % 1);
    ctx.fillStyle = `rgba(255, 252, 245, ${(1 - puff) * 0.42})`;
    ctx.beginPath();
    ctx.arc(chimX + w * 0.08 + Math.sin(puff * 5) * s * 0.08, chimY - puff * s * 0.42, s * (0.07 + puff * 0.08), 0, Math.PI * 2);
    ctx.fill();
  }

  // Cream walls
  ctx.fillStyle = season.wall;
  ctx.fillRect(x - w * 0.5, y - h * 0.45, w, h * 0.9);

  // Side shade
  ctx.fillStyle = 'rgba(40, 32, 24, 0.1)';
  ctx.fillRect(x + w * 0.1, y - h * 0.45, w * 0.4, h * 0.9);

  // Pitched roof
  ctx.fillStyle = roofAlt ? season.roofB : season.roofA;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.62, y - h * 0.42);
  ctx.lineTo(x, y - h * 1.18);
  ctx.lineTo(x + w * 0.62, y - h * 0.42);
  ctx.closePath();
  ctx.fill();

  // Roof ridge highlight
  ctx.strokeStyle = 'rgba(255, 248, 232, 0.38)';
  ctx.lineWidth = Math.max(0.8, s * 0.05);
  ctx.beginPath();
  ctx.moveTo(x - w * 0.56, y - h * 0.42);
  ctx.lineTo(x, y - h * 1.15);
  ctx.stroke();

  // Door & glowing window
  ctx.fillStyle = '#6b4d37';
  ctx.fillRect(x - w * 0.1, y + h * 0.05, w * 0.2, h * 0.4);

  ctx.save();
  if (isDusk) {
    ctx.shadowColor = season.windowGlow;
    ctx.shadowBlur = s * 0.45;
  }
  ctx.fillStyle = isDusk ? season.windowGlow : '#f2c15a';
  ctx.fillRect(x - w * 0.36, y - h * 0.18, w * 0.16, h * 0.22);
  ctx.fillRect(x + w * 0.2, y - h * 0.18, w * 0.16, h * 0.22);
  ctx.restore();
}

function drawWindmill(ctx, cx, cy, size, season, timeSec) {
  const s = size * 0.26;
  // Stone tower
  ctx.fillStyle = 'rgba(26, 22, 18, 0.22)';
  ctx.beginPath();
  ctx.ellipse(cx + s * 0.14, cy + s * 0.45, s * 0.65, s * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = season.wall;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.42, cy + s * 0.4);
  ctx.lineTo(cx - s * 0.26, cy - s * 0.58);
  ctx.lineTo(cx + s * 0.26, cy - s * 0.58);
  ctx.lineTo(cx + s * 0.42, cy + s * 0.4);
  ctx.closePath();
  ctx.fill();

  // Conical cap
  ctx.fillStyle = season.roofA;
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.36, cy - s * 0.56);
  ctx.lineTo(cx, cy - s * 1.0);
  ctx.lineTo(cx + s * 0.36, cy - s * 0.56);
  ctx.closePath();
  ctx.fill();

  // Spinning sails
  const hubX = cx;
  const hubY = cy - s * 0.46;
  const angle = timeSec * 1.1;
  ctx.save();
  ctx.translate(hubX, hubY);
  ctx.rotate(angle);
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.strokeStyle = '#6f523a';
    ctx.lineWidth = Math.max(1, size * 0.025);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -s * 1.25);
    ctx.stroke();

    ctx.fillStyle = season.windmillSail;
    ctx.fillRect(s * 0.05, -s * 1.2, s * 0.28, s * 0.85);
  }
  ctx.fillStyle = '#4e3929';
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.11, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHearthstone(ctx, cx, cy, size, timeSec) {
  const r = size * 0.25;
  ctx.fillStyle = 'rgba(40, 35, 25, 0.2)';
  ctx.beginPath();
  ctx.arc(cx, cy + 2, r * 1.15, 0, Math.PI * 2);
  ctx.fill();

  // Ring of stones
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + 0.3;
    ctx.fillStyle = '#b4ab9a';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r * 0.72, cy + Math.sin(a) * r * 0.72, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm central ember glow
  const pulse = 0.85 + Math.sin(timeSec * 3.1) * 0.15;
  const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 0.85 * pulse);
  grad.addColorStop(0, '#fff5cc');
  grad.addColorStop(0.45, '#f0a63b');
  grad.addColorStop(1, 'rgba(240, 166, 59, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.85 * pulse, 0, Math.PI * 2);
  ctx.fill();
}

function drawBlossomShrine(ctx, cx, cy, size, season, timeSec) {
  const r = size * 0.24;
  ctx.fillStyle = '#e8dfd3';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.75, 0, Math.PI * 2);
  ctx.fill();

  const pulse = 0.9 + Math.sin(timeSec * 2.5) * 0.1;
  ctx.fillStyle = season.wildAccent;
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 + timeSec * 0.35;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r * 0.42 * pulse, cy + Math.sin(a) * r * 0.42 * pulse, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#fff5cc';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
  ctx.fill();
}

function drawRiverCurves(ctx, cx, cy, size, effEdges, season, timeSec, hasCenterPond) {
  const riverDirs = [];
  for (let d = 0; d < 6; d++) {
    if (effEdges[d] === 'river') riverDirs.push(d);
  }
  if (riverDirs.length === 0) return;

  const mids = riverDirs.map((d) => getEdgeMidpoint(cx, cy, size, d));

  const tracePath = () => {
    ctx.beginPath();
    if (riverDirs.length === 1) {
      ctx.moveTo(cx, cy);
      ctx.lineTo(mids[0].x, mids[0].y);
    } else if (riverDirs.length === 2) {
      ctx.moveTo(mids[0].x, mids[0].y);
      ctx.quadraticCurveTo(cx, cy, mids[1].x, mids[1].y);
    } else {
      for (const m of mids) {
        ctx.moveTo(cx, cy);
        ctx.lineTo(m.x, m.y);
      }
    }
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Pebbled bank
  ctx.strokeStyle = '#c4ba99';
  ctx.lineWidth = size * 0.3;
  tracePath();
  ctx.stroke();

  // Water bed
  ctx.strokeStyle = season.riverBed;
  ctx.lineWidth = size * 0.21;
  tracePath();
  ctx.stroke();

  if (riverDirs.length === 1 || hasCenterPond) {
    ctx.fillStyle = season.riverBed;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.19, 0, Math.PI * 2);
    ctx.fill();
  }

  // Animated water current highlight
  ctx.strokeStyle = season.riverHighlight;
  ctx.lineWidth = size * 0.085;
  ctx.setLineDash([size * 0.16, size * 0.14]);
  ctx.lineDashOffset = -timeSec * size * 0.35;
  tracePath();
  ctx.stroke();

  ctx.restore();
}

function drawRailCurves(ctx, cx, cy, size, effEdges, season, isStation) {
  const railDirs = [];
  for (let d = 0; d < 6; d++) {
    if (effEdges[d] === 'rail') railDirs.push(d);
  }
  if (railDirs.length === 0) return;

  const mids = railDirs.map((d) => getEdgeMidpoint(cx, cy, size, d));

  const traceRail = () => {
    ctx.beginPath();
    if (railDirs.length === 1) {
      ctx.moveTo(cx, cy);
      ctx.lineTo(mids[0].x, mids[0].y);
    } else if (railDirs.length === 2) {
      ctx.moveTo(mids[0].x, mids[0].y);
      ctx.quadraticCurveTo(cx, cy, mids[1].x, mids[1].y);
    } else {
      for (const m of mids) {
        ctx.moveTo(cx, cy);
        ctx.lineTo(m.x, m.y);
      }
    }
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Gravel ballast bed
  ctx.strokeStyle = season.railBed;
  ctx.lineWidth = size * 0.22;
  traceRail();
  ctx.stroke();

  // Wooden sleepers via dashed stroke
  ctx.strokeStyle = season.railTimber;
  ctx.lineWidth = size * 0.17;
  ctx.setLineDash([size * 0.045, size * 0.095]);
  traceRail();
  ctx.stroke();
  ctx.setLineDash([]);

  // Outer steel casing + inner dark tie gap
  ctx.strokeStyle = season.railSteel;
  ctx.lineWidth = size * 0.105;
  traceRail();
  ctx.stroke();

  ctx.strokeStyle = season.railBed;
  ctx.lineWidth = size * 0.048;
  traceRail();
  ctx.stroke();

  // Cozy terminus station roof on single-rail ends
  if (railDirs.length === 1 || isStation) {
    const sw = size * 0.34;
    const sh = size * 0.22;
    ctx.fillStyle = season.wall;
    ctx.fillRect(cx - sw * 0.5, cy - sh * 0.4, sw, sh * 0.8);
    ctx.fillStyle = season.roofA;
    ctx.beginPath();
    ctx.moveTo(cx - sw * 0.6, cy - sh * 0.38);
    ctx.lineTo(cx, cy - sh * 1.05);
    ctx.lineTo(cx + sw * 0.6, cy - sh * 0.38);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export function drawHexTile(ctx, cx, cy, size, tile, rotation, season, timeSec = 0, opts = {}) {
  const {
    extrude = size * 0.14,
    isGhost = false,
    isDusk = false,
    dim = false,
    edgeHints = null,
    scale = 1,
    detailLevel = 'full', // 'full' | 'mini'
  } = opts;

  const r = size * scale;
  if (r < 4) return;
  const verts = getHexVertices(cx, cy, r);
  const effEdges = getEffectiveEdges(tile, rotation);
  const seed = tile.seedJitter ?? 0.5;

  ctx.save();
  if (isGhost) ctx.globalAlpha = 0.88;
  else if (dim) ctx.globalAlpha = 0.5;

  // 1. Soft drop shadow
  if (!isGhost && extrude > 0) {
    ctx.fillStyle = 'rgba(26, 40, 28, 0.18)';
    ctx.beginPath();
    verts.forEach((v, i) => {
      const sy = v.y + extrude + r * 0.07;
      if (i === 0) ctx.moveTo(v.x + r * 0.03, sy);
      else ctx.lineTo(v.x + r * 0.03, sy);
    });
    ctx.closePath();
    ctx.fill();
  }

  // 2. 2.5D Extruded bottom faces (edges 0, 1, 2)
  if (extrude > 0) {
    const faces = [
      { i0: 0, i1: 1, col: season.bevel },
      { i0: 1, i1: 2, col: season.bevelDeep },
      { i0: 2, i1: 3, col: season.bevel },
    ];
    for (const f of faces) {
      const a = verts[f.i0];
      const b = verts[f.i1];
      ctx.fillStyle = f.col;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(b.x, b.y + extrude);
      ctx.lineTo(a.x, a.y + extrude);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 3. Top Hex Clip & Base Meadow Fill
  ctx.save();
  ctx.beginPath();
  verts.forEach((v, i) => {
    if (i === 0) ctx.moveTo(v.x, v.y);
    else ctx.lineTo(v.x, v.y);
  });
  ctx.closePath();
  ctx.clip();

  ctx.fillStyle = season.meadow;
  ctx.fillRect(cx - r - 2, cy - r - 2, r * 2 + 4, r * 2 + 4);

  // Subtle top-left sunlight gradient
  const sunGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  sunGrad.addColorStop(0, 'rgba(255, 252, 232, 0.18)');
  sunGrad.addColorStop(1, 'rgba(20, 35, 25, 0.10)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(cx - r - 2, cy - r - 2, r * 2 + 4, r * 2 + 4);

  // 4. Sector biome fills
  for (let d = 0; d < 6; d++) {
    const biome = effEdges[d];
    if (biome === 'meadow' || biome === 'river' || biome === 'rail') continue;

    const a = verts[d];
    const b = verts[(d + 1) % 6];
    const ax = cx + (a.x - cx) * 1.15;
    const ay = cy + (a.y - cy) * 1.15;
    const bx = cx + (b.x - cx) * 1.15;
    const by = cy + (b.y - cy) * 1.15;

    let fill = season.meadow;
    if (biome === 'forest') fill = season.forestGround;
    else if (biome === 'village') fill = season.villageGround;
    else if (biome === 'field') fill = season.fieldBase;
    else if (biome === 'wild') fill = season.wildBase;

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.closePath();
    ctx.fill();

    // Wheatfield furrow stripes
    if (biome === 'field') {
      const mid = getEdgeMidpoint(cx, cy, r * 0.62, d);
      ctx.strokeStyle = season.fieldFurrow;
      ctx.lineWidth = Math.max(1, r * 0.045);
      const perpAngle = (d * Math.PI) / 3 + Math.PI / 6 + Math.PI / 2;
      for (let k = -1; k <= 1; k++) {
        const ox = Math.cos(perpAngle) * r * 0.14 * k;
        const oy = Math.sin(perpAngle) * r * 0.14 * k;
        ctx.beginPath();
        ctx.moveTo(mid.x - Math.cos(perpAngle + Math.PI / 2) * r * 0.18 + ox, mid.y - Math.sin(perpAngle + Math.PI / 2) * r * 0.18 + oy);
        ctx.lineTo(mid.x + Math.cos(perpAngle + Math.PI / 2) * r * 0.18 + ox, mid.y + Math.sin(perpAngle + Math.PI / 2) * r * 0.18 + oy);
        ctx.stroke();
      }
    }
  }

  // 5. Rivers & Railways
  drawRiverCurves(ctx, cx, cy, r, effEdges, season, timeSec, tile.center === 'spring_pond');
  drawRailCurves(ctx, cx, cy, r, effEdges, season, tile.center === 'station');

  // 6. Handcrafted biome props per sector
  for (let d = 0; d < 6; d++) {
    const biome = effEdges[d];
    const mid = getEdgeMidpoint(cx, cy, r * 0.6, d);
    const j1 = hashFloat(seed, d * 7 + 1);
    const j2 = hashFloat(seed, d * 7 + 2);

    if (biome === 'meadow') {
      if (detailLevel === 'full') {
        const count = 3;
        for (let f = 0; f < count; f++) {
          const fx = cx + (mid.x - cx) * (0.45 + f * 0.25) + (hashFloat(seed, d * 13 + f) - 0.5) * r * 0.26;
          const fy = cy + (mid.y - cy) * (0.45 + f * 0.25) + (hashFloat(seed, d * 19 + f) - 0.5) * r * 0.26;
          ctx.fillStyle = season.flowers[(d + f) % season.flowers.length];
          ctx.beginPath();
          ctx.arc(fx, fy, Math.max(1.2, r * 0.048), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (biome === 'forest') {
      const sway = Math.sin(timeSec * 1.7 + seed * 10 + d) * r * 0.025;
      const treeR = r * (detailLevel === 'mini' ? 0.26 : 0.24);
      const p1x = cx + (mid.x - cx) * 0.65 + (j1 - 0.5) * r * 0.16;
      const p1y = cy + (mid.y - cy) * 0.65 + (j2 - 0.5) * r * 0.12;
      drawTree(ctx, p1x, p1y, treeR, season, sway, (d + Math.floor(j1 * 3)) % 2 === 0);
      if (detailLevel === 'full') {
        const p2x = cx + (mid.x - cx) * 0.92 + (j2 - 0.5) * r * 0.22;
        const p2y = cy + (mid.y - cy) * 0.92 + (j1 - 0.5) * r * 0.16;
        drawTree(ctx, p2x, p2y, treeR * 0.85, season, sway * 0.9, (d + 1) % 2 === 0);
      }
    } else if (biome === 'village') {
      const vx = cx + (mid.x - cx) * 0.68 + (j1 - 0.5) * r * 0.12;
      const vy = cy + (mid.y - cy) * 0.68 + (j2 - 0.5) * r * 0.08;
      drawCottage(ctx, vx, vy, r * (detailLevel === 'mini' ? 0.34 : 0.32), season, d % 2 === 1, isDusk, timeSec, seed + d * 0.17);
    } else if (biome === 'field' && detailLevel === 'full' && j1 > 0.45) {
      // Tiny golden hay bale
      const hx = cx + (mid.x - cx) * 0.72;
      const hy = cy + (mid.y - cy) * 0.72;
      ctx.fillStyle = '#c8952e';
      ctx.beginPath();
      ctx.ellipse(hx, hy, r * 0.09, r * 0.065, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (biome === 'wild') {
      const wx = cx + (mid.x - cx) * 0.64;
      const wy = cy + (mid.y - cy) * 0.64;
      ctx.fillStyle = season.wildAccent;
      ctx.beginPath();
      ctx.arc(wx, wy, Math.max(1.5, r * 0.065), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff9df';
      ctx.beginPath();
      ctx.arc(wx, wy, Math.max(0.8, r * 0.03), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 7. Centerpiece landmarks
  if (tile.center === 'windmill') {
    drawWindmill(ctx, cx, cy, r, season, timeSec);
  } else if (tile.center === 'hearthstone') {
    drawHearthstone(ctx, cx, cy, r, timeSec);
  } else if (tile.center === 'blossom_shrine' || tile.isWild) {
    drawBlossomShrine(ctx, cx, cy, r, season, timeSec);
  } else if (tile.center === 'ancient_oak' && detailLevel === 'full') {
    drawTree(ctx, cx, cy, r * 0.34, season, Math.sin(timeSec * 1.4 + seed) * r * 0.02, false);
  } else if (tile.center === 'cottage_square' && detailLevel === 'full') {
    drawCottage(ctx, cx, cy + r * 0.04, r * 0.34, season, false, isDusk, timeSec, seed);
  }

  // Dusk atmosphere wash inside clip
  if (isDusk) {
    ctx.fillStyle = season.duskOverlay;
    ctx.fillRect(cx - r - 2, cy - r - 2, r * 2 + 4, r * 2 + 4);
  }

  ctx.restore(); // End top hex clip

  // 8. Crisp sunlit rim border
  ctx.strokeStyle = isGhost ? '#fffdf0' : season.rim;
  ctx.lineWidth = isGhost ? Math.max(1.6, r * 0.045) : Math.max(1, r * 0.028);
  ctx.beginPath();
  verts.forEach((v, i) => {
    if (i === 0) ctx.moveTo(v.x, v.y);
    else ctx.lineTo(v.x, v.y);
  });
  ctx.closePath();
  ctx.stroke();

  // 9. Edge match / mismatch indicators (for ghost placement preview)
  if (edgeHints) {
    for (const eh of edgeHints) {
      if (!eh.neighborKey) continue;
      const m = getEdgeMidpoint(cx, cy, r, eh.dir);
      ctx.save();
      if (!eh.valid) {
        ctx.fillStyle = '#c04d34';
        ctx.beginPath();
        ctx.arc(m.x, m.y, r * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = Math.max(1.4, r * 0.04);
        ctx.beginPath();
        ctx.moveTo(m.x - r * 0.06, m.y - r * 0.06);
        ctx.lineTo(m.x + r * 0.06, m.y + r * 0.06);
        ctx.moveTo(m.x + r * 0.06, m.y - r * 0.06);
        ctx.lineTo(m.x - r * 0.06, m.y + r * 0.06);
        ctx.stroke();
      } else if (eh.isBridge) {
        ctx.fillStyle = '#e9b949';
        ctx.beginPath();
        ctx.arc(m.x, m.y, r * 0.14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (eh.matched) {
        ctx.fillStyle = '#4a9b68';
        ctx.beginPath();
        ctx.arc(m.x, m.y, r * 0.125, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f8fff5';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(130, 125, 112, 0.72)';
        ctx.beginPath();
        ctx.arc(m.x, m.y, r * 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  ctx.restore();
}
