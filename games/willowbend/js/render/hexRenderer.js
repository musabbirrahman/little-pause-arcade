// Full-viewport 2.5D living hexagonal diorama renderer, animated trains & boats, particles, & postcard exporter

import {
  axialToPixel,
  pixelToAxial,
  getHexVertices,
  getEdgeMidpoint,
  getFrontierCoords,
  hexKey,
  parseHexKey,
} from '../engine/hex.js';
import { SEASONS, BIOMES, getRankForScore } from '../data/keepsakes.js';
import { drawHexTile } from './tilePreview.js';

const BASE_HEX_SIZE = 56;

function evalQuadratic(p0, p1, p2, t) {
  const mt = 1 - t;
  const x = mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x;
  const y = mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y;
  const dx = 2 * mt * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
  const dy = 2 * mt * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
  return { x, y, angle: Math.atan2(dy, dx) };
}

function samplePathPose(path, hexSize, progress) {
  const steps = path.steps;
  if (!steps || steps.length === 0) return null;
  const total = steps.length;
  let u;
  let reverse = false;

  if (path.isLoop) {
    u = ((progress % 1) + 1) % 1 * total;
  } else {
    const ping = ((progress % 2) + 2) % 2;
    if (ping <= 1) {
      u = ping * total;
    } else {
      u = (2 - ping) * total;
      reverse = true;
    }
  }

  const idx = Math.min(total - 1, Math.max(0, Math.floor(u)));
  const localT = Math.min(1, Math.max(0, u - idx));
  const step = steps[idx];
  const center = axialToPixel(step.q, step.r, hexSize);

  const pEntry =
    step.entryEdge !== null ? getEdgeMidpoint(center.x, center.y, hexSize, step.entryEdge) : center;
  const pExit =
    step.exitEdge !== null ? getEdgeMidpoint(center.x, center.y, hexSize, step.exitEdge) : center;

  const pose = evalQuadratic(pEntry, center, pExit, localT);
  if (reverse) pose.angle += Math.PI;
  return pose;
}

export class HexRenderer {
  constructor(canvas, wrapEl) {
    this.canvas = canvas;
    this.wrap = wrapEl;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = 800;
    this.height = 600;

    // Camera state (world -> screen)
    this.camX = 0;
    this.camY = 0;
    this.targetCamX = 0;
    this.targetCamY = 0;
    this.zoom = 1.05;
    this.targetZoom = 1.05;

    // Game & view state
    this.run = null;
    this.hoverCoord = null;
    this.touchCoord = null;
    this.previewEval = null;
    this.showGridHints = true;

    // Smooth visual rotation
    this.visualRotation = 0;
    this.targetRotation = 0;

    // Animations & atmospheric life
    this.tilePopTimes = new Map(); // hexKey -> startTimeSec
    this.particles = [];
    this.floatTexts = [];
    this.ambientMotes = Array.from({ length: 28 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      speed: 0.015 + (i % 5) * 0.006,
      phase: Math.random() * Math.PI * 2,
      size: 2 + (i % 3) * 1.2,
    }));
    this.birds = Array.from({ length: 4 }, (_, i) => ({
      x: -200 - i * 280,
      y: -140 + i * 75,
      vx: 22 + i * 4,
      vy: 4 + (i % 2) * 3,
      phase: i * 1.3,
    }));

    this.timeSec = 0;
    this.lastTs = 0;
    this.rafId = null;

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.wrap);
    this.resize();
    this.startLoop();
  }

  destroy() {
    this.resizeObserver.disconnect();
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }

  resize() {
    const rect = this.wrap.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.floor(rect.width);
    this.height = Math.floor(rect.height);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
  }

  setState(run, { hoverCoord = null, touchCoord = null, previewEval = null, showGridHints = true } = {}) {
    this.run = run;
    this.hoverCoord = hoverCoord;
    this.touchCoord = touchCoord;
    this.previewEval = previewEval;
    this.showGridHints = showGridHints;

    if (run) {
      // Shortest-arc rotation target
      const desired = run.activeRotation || 0;
      const curMod = ((this.targetRotation % 6) + 6) % 6;
      let diff = desired - curMod;
      if (diff > 3) diff -= 6;
      if (diff < -3) diff += 6;
      this.targetRotation += diff;
    }
  }

  screenToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - this.width / 2) / this.zoom + this.camX,
      y: (sy - this.height / 2) / this.zoom + this.camY,
    };
  }

  screenToHex(clientX, clientY) {
    const w = this.screenToWorld(clientX, clientY);
    return pixelToAxial(w.x, w.y, BASE_HEX_SIZE);
  }

  panByScreenDelta(dx, dy) {
    this.camX -= dx / this.zoom;
    this.camY -= dy / this.zoom;
    this.targetCamX = this.camX;
    this.targetCamY = this.camY;
  }

  zoomAtScreenPoint(factor, clientX, clientY) {
    const before = this.screenToWorld(clientX, clientY);
    const nextZoom = Math.min(1.85, Math.max(0.42, this.targetZoom * factor));
    this.zoom = nextZoom;
    this.targetZoom = nextZoom;
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    this.camX = before.x - (sx - this.width / 2) / nextZoom;
    this.camY = before.y - (sy - this.height / 2) / nextZoom;
    this.targetCamX = this.camX;
    this.targetCamY = this.camY;
  }

  centerOnValley() {
    if (!this.run) {
      this.targetCamX = 0;
      this.targetCamY = 0;
      this.targetZoom = 1.05;
      return;
    }
    const keys = Object.keys(this.run.board);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const k of keys) {
      const { q, r } = parseHexKey(k);
      const p = axialToPixel(q, r, BASE_HEX_SIZE);
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    this.targetCamX = (minX + maxX) * 0.5;
    this.targetCamY = (minY + maxY) * 0.5;
    const spanX = Math.max(220, maxX - minX + BASE_HEX_SIZE * 4);
    const spanY = Math.max(220, maxY - minY + BASE_HEX_SIZE * 4);
    const fit = Math.min(this.width / spanX, this.height / spanY) * 0.86;
    this.targetZoom = Math.min(1.22, Math.max(0.48, fit));
  }

  panToHex(q, r) {
    const p = axialToPixel(q, r, BASE_HEX_SIZE);
    this.targetCamX = p.x;
    this.targetCamY = p.y;
  }

  triggerPlaceEffect(events) {
    for (const ev of events || []) {
      if (ev.type !== 'place') continue;
      const key = hexKey(ev.q, ev.r);
      this.tilePopTimes.set(key, this.timeSec);
      const p = axialToPixel(ev.q, ev.r, BASE_HEX_SIZE);

      // Burst particles
      const count = ev.grandPerfectCount > 0 ? 22 : ev.isPerfect ? 14 : 7;
      const col = ev.grandPerfectCount > 0 ? '#ffd75e' : ev.isPerfect ? '#f7d86b' : '#ffffff';
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 45 + Math.random() * 75;
        this.particles.push({
          x: p.x,
          y: p.y - 6,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 20,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.35,
          color: col,
          size: 3 + Math.random() * 3,
        });
      }

      // Floating callout text
      let label = `+${ev.totalPoints}`;
      if (ev.grandPerfectCount > 0) label += ' · SIXFOLD! +1 Tile';
      else if (ev.isPerfect) label += ev.streak > 1 ? ` · Perfect ×${ev.streak}!` : ' · Perfect!';
      this.floatTexts.push({
        x: p.x,
        y: p.y - BASE_HEX_SIZE * 0.72,
        text: label,
        color: ev.isPerfect ? '#b35c14' : '#244232',
        bg: ev.isPerfect ? '#fff6dc' : '#f9fcf4',
        life: 0,
        maxLife: 1.5,
      });

      if (ev.completedQuests?.length) {
        ev.completedQuests.forEach((cq, idx) => {
          this.floatTexts.push({
            x: p.x,
            y: p.y - BASE_HEX_SIZE * (1.15 + idx * 0.45),
            text: `${BIOMES[cq.biome]?.icon || '📜'} Quest Done! +${cq.earnedTiles} Tiles`,
            color: '#fff',
            bg: '#355e48',
            life: -0.15 * idx,
            maxLife: 2.1,
          });
        });
      }

      if (ev.newlyClosedRegions?.length) {
        this.floatTexts.push({
          x: p.x,
          y: p.y - BASE_HEX_SIZE * 1.5,
          text: `🛡️ Region Sealed! +${ev.newlyClosedRegions.reduce((s, r) => s + r.bonusScore, 0)}`,
          color: '#fff',
          bg: '#8a502c',
          life: -0.1,
          maxLife: 2.0,
        });
      }
    }
  }

  startLoop() {
    const tick = (ts) => {
      if (!this.lastTs) this.lastTs = ts;
      const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      this.timeSec += dt;
      this.update(dt);
      this.draw();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  update(dt) {
    const lerp = 1 - Math.exp(-10 * dt);
    this.camX += (this.targetCamX - this.camX) * lerp;
    this.camY += (this.targetCamY - this.camY) * lerp;
    this.zoom += (this.targetZoom - this.zoom) * lerp;

    const rotLerp = 1 - Math.exp(-18 * dt);
    this.visualRotation += (this.targetRotation - this.visualRotation) * rotLerp;

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 80 * dt;
      if (pt.life >= pt.maxLife) this.particles.splice(i, 1);
    }

    // Update float texts
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.life += dt;
      if (ft.life > 0) ft.y -= 22 * dt;
      if (ft.life >= ft.maxLife) this.floatTexts.splice(i, 1);
    }

    // Update sky birds
    for (const b of this.birds) {
      b.x += b.vx * dt;
      b.y += Math.sin(this.timeSec * 0.7 + b.phase) * 8 * dt;
      if (b.x > 1100) {
        b.x = -1100;
        b.y = -320 + Math.random() * 640;
      }
    }
  }

  draw() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    const season = SEASONS[this.run?.season || 'spring'] || SEASONS.spring;
    const isDusk = this.run?.timeOfDay === 'dusk';

    // 1. Atmospheric watercolor mist background
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    if (isDusk) {
      bgGrad.addColorStop(0, '#37485e');
      bgGrad.addColorStop(1, '#7a6f7c');
    } else {
      bgGrad.addColorStop(0, season.bgTop);
      bgGrad.addColorStop(1, season.bgBottom);
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Warm sunlight glow top-left
    const sun = ctx.createRadialGradient(this.width * 0.18, this.height * 0.14, 10, this.width * 0.18, this.height * 0.14, this.width * 0.65);
    sun.addColorStop(0, isDusk ? 'rgba(255, 196, 130, 0.25)' : season.sunTint);
    sun.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, this.width, this.height);

    if (!this.run) {
      ctx.restore();
      return;
    }

    // 2. World camera transform
    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    // Drifting soft cloud shadows on valley floor
    ctx.fillStyle = isDusk ? 'rgba(18, 24, 40, 0.14)' : 'rgba(255, 255, 255, 0.18)';
    for (let c = 0; c < 3; c++) {
      const cx = ((this.timeSec * (11 + c * 4) + c * 430) % 1800) - 900;
      const cy = -280 + c * 260;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 180 + c * 40, 75 + c * 15, 0.15, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Frontier placement slots
    const activeCoord = this.touchCoord || this.hoverCoord;
    const frontier = getFrontierCoords(this.run.board);
    if (this.run.activeTile && !this.run.finished && !this.run.pendingKeepsakeChoices) {
      for (const fc of frontier) {
        const isSel = activeCoord && activeCoord.q === fc.q && activeCoord.r === fc.r;
        const p = axialToPixel(fc.q, fc.r, BASE_HEX_SIZE);
        const verts = getHexVertices(p.x, p.y, BASE_HEX_SIZE * 0.94);

        ctx.save();
        ctx.beginPath();
        verts.forEach((v, i) => (i === 0 ? ctx.moveTo(v.x, v.y) : ctx.lineTo(v.x, v.y)));
        ctx.closePath();

        if (isSel) {
          ctx.fillStyle = this.previewEval?.valid ? 'rgba(92, 168, 114, 0.22)' : 'rgba(192, 77, 52, 0.22)';
          ctx.fill();
        } else if (this.showGridHints) {
          ctx.fillStyle = isDusk ? 'rgba(255, 250, 232, 0.06)' : 'rgba(255, 255, 255, 0.22)';
          ctx.fill();
          ctx.setLineDash([5, 5]);
          ctx.strokeStyle = isDusk ? 'rgba(255, 240, 200, 0.25)' : 'rgba(65, 92, 72, 0.26)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 4. Depth-sorted tiles + ghost preview
    const renderList = Object.values(this.run.board).map((tile) => {
      const p = axialToPixel(tile.q, tile.r, BASE_HEX_SIZE);
      return { tile, px: p.x, py: p.y, isGhost: false };
    });

    const showGhost =
      this.run.activeTile &&
      !this.run.finished &&
      !this.run.pendingKeepsakeChoices &&
      activeCoord &&
      frontier.some((fc) => fc.q === activeCoord.q && fc.r === activeCoord.r);

    if (showGhost) {
      const gp = axialToPixel(activeCoord.q, activeCoord.r, BASE_HEX_SIZE);
      renderList.push({
        tile: this.run.activeTile,
        px: gp.x,
        py: gp.y,
        isGhost: true,
        q: activeCoord.q,
        r: activeCoord.r,
      });
    }

    renderList.sort((a, b) => a.py - b.py || a.px - b.px);

    for (const item of renderList) {
      if (item.isGhost) {
        const hoverBob = Math.sin(this.timeSec * 4.2) * 2.5 - 4;
        drawHexTile(ctx, item.px, item.py + hoverBob, BASE_HEX_SIZE, item.tile, this.visualRotation, season, this.timeSec, {
          extrude: BASE_HEX_SIZE * 0.14,
          isGhost: true,
          isDusk,
          edgeHints: this.previewEval?.edgeResults || null,
        });
      } else {
        const k = hexKey(item.tile.q, item.tile.r);
        let scale = 1;
        let offsetY = 0;
        const popStart = this.tilePopTimes.get(k);
        if (popStart !== undefined) {
          const elapsed = this.timeSec - popStart;
          if (elapsed < 0.35) {
            const t = elapsed / 0.35;
            // Ease-out back bounce
            const s = 1.70158;
            const u = t - 1;
            scale = 0.72 + 0.28 * (1 + u * u * ((s + 1) * u + s));
            offsetY = -(1 - t) * 14;
          } else {
            this.tilePopTimes.delete(k);
          }
        }
        drawHexTile(ctx, item.px, item.py + offsetY, BASE_HEX_SIZE, item.tile, item.tile.rotation, season, this.timeSec, {
          extrude: BASE_HEX_SIZE * 0.14,
          isDusk,
          scale,
        });
      }
    }

    // 5. Living Boats (on river networks >= 3) & Miniature Steam Trains (on rail networks >= 3)
    this.drawLivingBoats(ctx, season);
    this.drawLivingTrains(ctx, season, isDusk);

    // 6. Active Quest Badges floating above quest anchor tiles
    for (const aq of this.run.activeQuests || []) {
      const { q, r } = parseHexKey(aq.anchorKey);
      const p = axialToPixel(q, r, BASE_HEX_SIZE);
      const isHighlighted =
        this.previewEval?.valid &&
        this.previewEval.questDeltas?.some((qd) => qd.id === aq.id);
      const bob = Math.sin(this.timeSec * 2.6 + q + r) * 2.5;
      const py = p.y - BASE_HEX_SIZE * 0.78 + bob;
      const label = `${BIOMES[aq.biome]?.icon || '📜'} ${aq.op === 'exact' ? '=' : ''}${aq.current}/${aq.target}`;

      ctx.save();
      ctx.font = '700 12px "DM Sans", sans-serif';
      const tw = ctx.measureText(label).width;
      const pw = tw + 18;
      const ph = 24;

      ctx.fillStyle = isHighlighted ? '#2c5b43' : 'rgba(252, 248, 236, 0.96)';
      ctx.strokeStyle = isHighlighted ? '#ffd75e' : aq.op === 'exact' ? '#c04d34' : '#315442';
      ctx.lineWidth = isHighlighted ? 2.4 : 1.6;
      ctx.beginPath();
      ctx.roundRect(p.x - pw / 2, py - ph / 2, pw, ph, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isHighlighted ? '#fff' : '#223029';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, p.x, py + 0.5);
      ctx.restore();
    }

    // 7. Ghost score preview pill above hovered/touched slot
    if (showGhost && this.previewEval) {
      const gp = axialToPixel(activeCoord.q, activeCoord.r, BASE_HEX_SIZE);
      ctx.save();
      ctx.font = '800 12px "DM Sans", sans-serif';
      let pillText;
      let bgCol;
      let fgCol;
      if (!this.previewEval.valid) {
        pillText = '✕ River / Rail mismatch';
        bgCol = '#c04d34';
        fgCol = '#fff';
      } else {
        pillText = `+${this.previewEval.totalPoints}`;
        if (this.previewEval.grandPerfectCount > 0) pillText += ' ★ SIXFOLD!';
        else if (this.previewEval.isPerfect) pillText += ' ✨ Perfect';
        if (this.previewEval.bonusTiles > 0) pillText += ` (+${this.previewEval.bonusTiles} tile${this.previewEval.bonusTiles > 1 ? 's' : ''})`;
        bgCol = this.previewEval.isPerfect ? '#2f5d43' : '#fffbf0';
        fgCol = this.previewEval.isPerfect ? '#fff' : '#223029';
      }
      const tw = ctx.measureText(pillText).width;
      const pw = tw + 18;
      const ph = 25;
      const py = gp.y - BASE_HEX_SIZE * 0.92;
      ctx.fillStyle = bgCol;
      ctx.strokeStyle = this.previewEval.valid ? '#d4c6ad' : '#943520';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(gp.x - pw / 2, py - ph / 2, pw, ph, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = fgCol;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pillText, gp.x, py + 0.5);
      ctx.restore();
    }

    // 8. Soaring valley birds
    ctx.strokeStyle = isDusk ? 'rgba(240, 235, 220, 0.5)' : 'rgba(50, 68, 56, 0.45)';
    ctx.lineWidth = 1.6;
    for (const b of this.birds) {
      const flap = Math.sin(this.timeSec * 6.5 + b.phase) * 3.5;
      ctx.beginPath();
      ctx.moveTo(b.x - 6, b.y + flap);
      ctx.quadraticCurveTo(b.x - 3, b.y - 2, b.x, b.y);
      ctx.quadraticCurveTo(b.x + 3, b.y - 2, b.x + 6, b.y + flap);
      ctx.stroke();
    }

    // 9. Particles & floating callout texts
    for (const pt of this.particles) {
      const alpha = 1 - pt.life / pt.maxLife;
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (0.6 + alpha * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const ft of this.floatTexts) {
      if (ft.life < 0) continue;
      const alpha = Math.min(1, (1 - ft.life / ft.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = '800 13px "DM Sans", sans-serif';
      const tw = ctx.measureText(ft.text).width;
      const pw = tw + 18;
      ctx.fillStyle = ft.bg;
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(ft.x - pw / 2, ft.y - 12, pw, 24, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = ft.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore(); // End world camera

    // 10. Screen-space floating seasonal motes (pollen / petals / snow / fireflies)
    ctx.save();
    for (const m of this.ambientMotes) {
      const mx = ((m.x + this.timeSec * m.speed * 0.45) % 1) * this.width;
      const my = ((m.y + this.timeSec * m.speed) % 1) * this.height;
      ctx.fillStyle = isDusk ? 'rgba(255, 224, 120, 0.7)' : season.particleColor;
      ctx.beginPath();
      ctx.arc(mx + Math.sin(this.timeSec + m.phase) * 8, my, m.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.restore();
  }

  drawLivingBoats(ctx, season) {
    const paths = this.run?.riverPaths || [];
    for (let i = 0; i < paths.length; i++) {
      const path = paths[i];
      const speed = 0.22 / Math.max(3, path.length);
      const pose = samplePathPose(path, BASE_HEX_SIZE, this.timeSec * speed + i * 0.37);
      if (!pose) continue;

      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);

      // Gentle wake ripples
      ctx.strokeStyle = season.riverFoam;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-10, -3);
      ctx.lineTo(-16, -6);
      ctx.moveTo(-10, 3);
      ctx.lineTo(-16, 6);
      ctx.stroke();

      // Wooden hull
      ctx.fillStyle = '#7d4d2f';
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.quadraticCurveTo(3, 4.5, -8, 3.5);
      ctx.lineTo(-8, -3.5);
      ctx.quadraticCurveTo(3, -4.5, 9, 0);
      ctx.fill();

      // Tiny cream sail
      ctx.fillStyle = '#fffaf0';
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.lineTo(2, -11);
      ctx.lineTo(-4, -2);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }

  drawLivingTrains(ctx, season, isDusk) {
    const paths = this.run?.railPaths || [];
    for (let i = 0; i < paths.length; i++) {
      const path = paths[i];
      const speed = 0.42 / Math.max(3, path.length);
      const prog = this.timeSec * speed + i * 0.51;
      const loco = samplePathPose(path, BASE_HEX_SIZE, prog);
      const car = samplePathPose(path, BASE_HEX_SIZE, prog - 0.14 / path.length);
      if (!loco) continue;

      // Tender car behind locomotive
      if (car) {
        ctx.save();
        ctx.translate(car.x, car.y);
        ctx.rotate(car.angle);
        ctx.fillStyle = season.roofB;
        ctx.fillRect(-7, -4, 13, 8);
        ctx.fillStyle = '#d9b466';
        ctx.fillRect(-5, -2.5, 9, 5);
        ctx.restore();
      }

      // Steam locomotive
      ctx.save();
      ctx.translate(loco.x, loco.y);
      ctx.rotate(loco.angle);

      if (isDusk) {
        const beam = ctx.createRadialGradient(12, 0, 1, 22, 0, 22);
        beam.addColorStop(0, 'rgba(255, 226, 130, 0.72)');
        beam.addColorStop(1, 'rgba(255, 226, 130, 0)');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.arc(16, 0, 22, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#263830';
      ctx.fillRect(-8, -4.5, 16, 9);
      ctx.fillStyle = '#c04d34';
      ctx.fillRect(-7, -3.5, 6, 7);
      ctx.fillStyle = '#d9b466';
      ctx.beginPath();
      ctx.arc(5, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Tiny rising steam puff
      const puffPhase = (this.timeSec * 2.2 + i) % 1;
      ctx.fillStyle = `rgba(255, 255, 255, ${(1 - puffPhase) * 0.55})`;
      ctx.beginPath();
      ctx.arc(loco.x, loco.y - 6 - puffPhase * 16, 2.2 + puffPhase * 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  renderPostcardDataUrl(run) {
    if (!run) return '';
    const W = 1600;
    const H = 1050;
    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    const ctx = off.getContext('2d');
    const season = SEASONS[run.season || 'spring'] || SEASONS.spring;
    const isDusk = run.timeOfDay === 'dusk';

    // Outer warm parchment frame
    ctx.fillStyle = '#faf6eb';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d4c6ad';
    ctx.lineWidth = 4;
    ctx.strokeRect(28, 28, W - 56, H - 56);

    // Inner diorama window
    const winX = 56;
    const winY = 56;
    const winW = W - 112;
    const winH = H - 220;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(winX, winY, winW, winH, 20);
    ctx.clip();

    const bgGrad = ctx.createLinearGradient(0, winY, 0, winY + winH);
    if (isDusk) {
      bgGrad.addColorStop(0, '#37485e');
      bgGrad.addColorStop(1, '#7a6f7c');
    } else {
      bgGrad.addColorStop(0, season.bgTop);
      bgGrad.addColorStop(1, season.bgBottom);
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(winX, winY, winW, winH);

    // Auto-frame the whole valley
    const keys = Object.keys(run.board);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const k of keys) {
      const { q, r } = parseHexKey(k);
      const p = axialToPixel(q, r, BASE_HEX_SIZE);
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const spanX = Math.max(240, maxX - minX + BASE_HEX_SIZE * 3.5);
    const spanY = Math.max(220, maxY - minY + BASE_HEX_SIZE * 3.5);
    const fitZoom = Math.min(winW / spanX, winH / spanY) * 0.88;
    const cxWorld = (minX + maxX) * 0.5;
    const cyWorld = (minY + maxY) * 0.5;

    ctx.save();
    ctx.translate(winX + winW / 2, winY + winH / 2);
    ctx.scale(fitZoom, fitZoom);
    ctx.translate(-cxWorld, -cyWorld);

    const list = Object.values(run.board)
      .map((tile) => ({ tile, ...axialToPixel(tile.q, tile.r, BASE_HEX_SIZE) }))
      .sort((a, b) => a.y - b.y || a.x - b.x);
    for (const item of list) {
      drawHexTile(ctx, item.x, item.y, BASE_HEX_SIZE, item.tile, item.tile.rotation, season, 1.2, {
        extrude: BASE_HEX_SIZE * 0.14,
        isDusk,
      });
    }
    this.drawLivingBoats(ctx, season);
    this.drawLivingTrains(ctx, season, isDusk);
    ctx.restore();
    ctx.restore();

    ctx.strokeStyle = '#c9bba0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(winX, winY, winW, winH, 20);
    ctx.stroke();

    // Footer Typography & Wax Seal
    const rank = getRankForScore(run.score);
    ctx.fillStyle = '#223029';
    ctx.font = '700 44px "DM Serif Display", Georgia, serif';
    ctx.fillText('Greetings from Willowbend', 66, H - 102);

    ctx.fillStyle = '#657369';
    ctx.font = '600 22px "DM Sans", sans-serif';
    ctx.fillText(
      `${season.icon} ${season.name}  ·  Seed: ${run.seed}  ·  ${run.stats.tilesPlaced} Tiles  ·  ${run.stats.questsCompleted} Quests`,
      66,
      H - 64
    );

    // Gold stamp badge on bottom right
    ctx.fillStyle = '#315442';
    ctx.beginPath();
    ctx.roundRect(W - 430, H - 134, 368, 86, 18);
    ctx.fill();

    ctx.fillStyle = '#f5e6c8';
    ctx.font = '800 30px "DM Sans", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${run.score.toLocaleString()} pts`, W - 86, H - 94);
    ctx.fillStyle = '#d9e7d6';
    ctx.font = '600 20px "DM Sans", sans-serif';
    ctx.fillText(`${rank.badge} ${rank.title}`, W - 86, H - 64);

    return off.toDataURL('image/png');
  }
}
