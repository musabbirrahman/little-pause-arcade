// Handcrafted 2.5D painterly diorama Canvas renderer with directional intent arrows, hover-card highlights & speed settings

import { GRID_SIZE } from '../engine/grid.js';
import { ACT_THEMES } from '../engine/mapgen.js';
import { ENEMY_DEFS } from '../data/enemies.js';
import { getWarden } from '../data/wardens.js';
import { sound } from '../audio.js';

export class BoardRenderer {
  constructor(canvas, wrapEl) {
    this.canvas = canvas;
    this.wrap = wrapEl;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = 600;
    this.height = 500;

    this.tileSize = 68;
    this.boardX = 0;
    this.boardY = 0;
    this.boardW = 0;

    // Live view state
    this.state = null;
    this.validTargets = [];
    this.hoverCardTargets = [];
    this.stepTargets = [];
    this.hoverTile = null;
    this.preview = null;
    this.selectedCard = null;

    // Visual & speed settings
    this.settings = {
      animSpeed: 'normal',
      showIntentArrows: true,
      showTerrainHints: true,
      screenShake: true,
    };

    // Animation state
    this.animOffsets = new Map();
    this.particles = [];
    this.floatTexts = [];
    this.projectiles = [];
    this.shakeX = 0;
    this.shakeY = 0;
    this.shakeDecay = 0;
    this.rafId = null;
    this.lastTime = 0;
    this.ambientT = 0;

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.wrap);
    this.resize();
    this.startLoop();
  }

  setSettings(settings) {
    if (!settings) return;
    this.settings = { ...this.settings, ...settings };
  }

  getSpeedMult() {
    if (this.settings.animSpeed === 'instant') return 0.08;
    if (this.settings.animSpeed === 'fast') return 0.45;
    return 1.0;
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

    const padX = 20;
    const padY = 18;
    const avail = Math.min(this.width - padX * 2, this.height - padY * 2);
    this.tileSize = Math.max(36, Math.floor(avail / GRID_SIZE));
    this.boardW = this.tileSize * GRID_SIZE;
    this.boardX = Math.floor((this.width - this.boardW) / 2);
    this.boardY = Math.floor((this.height - this.boardW) / 2) - 2;
  }

  screenToGrid(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const gx = Math.floor((px - this.boardX) / this.tileSize);
    const gy = Math.floor((py - this.boardY) / this.tileSize);
    if (gx < 0 || gy < 0 || gx >= GRID_SIZE || gy >= GRID_SIZE) return null;
    return { x: gx, y: gy };
  }

  setState(
    state,
    { validTargets = [], hoverCardTargets = [], stepTargets = [], hoverTile = null, preview = null, selectedCard = null } = {}
  ) {
    this.state = state;
    this.validTargets = validTargets;
    this.hoverCardTargets = hoverCardTargets;
    this.stepTargets = stepTargets;
    this.hoverTile = hoverTile;
    this.preview = preview;
    this.selectedCard = selectedCard;
  }

  spawnParticles(gx, gy, color, count = 10, speed = 85) {
    const cx = this.boardX + (gx + 0.5) * this.tileSize;
    const cy = this.boardY + (gy + 0.5) * this.tileSize;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.6;
      const sp = speed * (0.4 + Math.random() * 0.7);
      this.particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 18,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
        size: 2.5 + Math.random() * 3.5,
        color,
      });
    }
  }

  addFloatText(gx, gy, text, color = '#fff7e6') {
    const cx = this.boardX + (gx + 0.5) * this.tileSize;
    const cy = this.boardY + (gy + 0.3) * this.tileSize;
    this.floatTexts.push({ x: cx, y: cy, text, color, life: 0, maxLife: 0.85 });
  }

  triggerShake(power = 5) {
    if (!this.settings.screenShake) return;
    this.shakeDecay = Math.max(this.shakeDecay, power);
  }

  async playEvents(events) {
    if (!events || events.length === 0) return;
    const sp = this.getSpeedMult();

    for (const ev of events) {
      if (ev.type === 'move') {
        const dx = ev.toX - ev.fromX;
        const dy = ev.toY - ev.fromY;
        const dur = Math.max(12, Math.round((ev.isPush ? 130 : 110) * sp));
        if (ev.isPush) sound.push();
        else sound.step();
        await this.tweenOffset(ev.unitId, -dx * this.tileSize, -dy * this.tileSize, 0, 0, dur);
      } else if (ev.type === 'projectile') {
        sound.push();
        this.projectiles.push({
          fx: ev.fromX,
          fy: ev.fromY,
          tx: ev.toX,
          ty: ev.toY,
          kind: ev.kind,
          progress: 0,
        });
        await this.waitMs(120 * sp);
      } else if (ev.type === 'damage') {
        if (ev.amount > 0) {
          sound.slash();
          this.spawnParticles(ev.x, ev.y, '#e86f4c', 8, 70);
          this.addFloatText(ev.x, ev.y, `-${ev.amount}`, '#ffdf9e');
          this.triggerShake(3);
        } else if (ev.blocked > 0) {
          sound.shield();
          this.addFloatText(ev.x, ev.y, 'BLOCKED', '#b9e3ff');
        }
        await this.waitMs(65 * sp);
      } else if (ev.type === 'collide') {
        sound.collision();
        this.spawnParticles(ev.x, ev.y, '#ffd478', 14, 110);
        this.addFloatText(ev.x, ev.y, 'COLLIDE!', '#ffe58f');
        this.triggerShake(7);
        await this.waitMs(95 * sp);
      } else if (ev.type === 'drown') {
        sound.drown();
        this.spawnParticles(ev.x, ev.y, '#7ecce0', 16, 95);
        this.addFloatText(ev.x, ev.y, 'DROWNED!', '#aeeaff');
        await this.waitMs(120 * sp);
      } else if (ev.type === 'steam') {
        sound.drown();
        this.spawnParticles(ev.x, ev.y, '#f2f7ff', 18, 90);
        this.addFloatText(ev.x, ev.y, 'STEAM STUN!', '#e0f4ff');
        await this.waitMs(110 * sp);
      } else if (ev.type === 'explode') {
        sound.fire();
        this.spawnParticles(ev.x, ev.y, '#ff984f', 16, 110);
        this.triggerShake(6);
        await this.waitMs(90 * sp);
      } else if (ev.type === 'shield') {
        sound.shield();
        this.spawnParticles(ev.x, ev.y, '#9bd1ff', 8, 55);
        this.addFloatText(ev.x, ev.y, `+${ev.amount} 🛡️`, '#bde3ff');
      } else if (ev.type === 'flow' && ev.leveledUp) {
        sound.flowNote(ev.tier);
        if (this.state?.warden) {
          this.addFloatText(
            this.state.warden.x,
            this.state.warden.y,
            `FLOW ×${ev.tier === 3 ? '2.0' : ev.tier === 2 ? '1.5' : '1.25'}`,
            '#ffe896'
          );
        }
      } else if (ev.type === 'hearth_hit') {
        sound.hearthHit();
        this.spawnParticles(ev.x, ev.y, '#ff5940', 14, 95);
        this.addFloatText(ev.x, ev.y, `HEARTH -${ev.amount}!`, '#ff9482');
        this.triggerShake(8);
        await this.waitMs(130 * sp);
      } else if (ev.type === 'enemy_attack') {
        await this.waitMs(110 * sp);
      } else if (ev.type === 'death') {
        this.spawnParticles(ev.x, ev.y, '#f7e5b7', 12, 80);
        await this.waitMs(60 * sp);
      } else if (ev.type === 'tile_change') {
        if (ev.tileType === 'fire') sound.fire();
        this.spawnParticles(ev.x, ev.y, ev.tileType === 'fire' ? '#ff9d47' : '#8ec47a', 9, 60);
      }
    }
  }

  waitMs(ms) {
    if (ms <= 5) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  tweenOffset(unitId, fromX, fromY, toX, toY, durationMs) {
    return new Promise((resolve) => {
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / durationMs);
        const ease = 1 - Math.pow(1 - t, 3);
        this.animOffsets.set(unitId, {
          x: fromX + (toX - fromX) * ease,
          y: fromY + (toY - fromY) * ease,
        });
        if (t < 1) {
          requestAnimationFrame(step);
        } else {
          this.animOffsets.delete(unitId);
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  startLoop() {
    this.lastTime = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.ambientT += dt;
      this.updateEffects(dt);
      this.draw();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  updateEffects(dt) {
    if (this.shakeDecay > 0.1) {
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeDecay;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeDecay;
      this.shakeDecay *= Math.pow(0.05, dt);
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
      this.shakeDecay = 0;
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 150 * dt;
      if (p.life >= p.maxLife) this.particles.splice(i, 1);
    }

    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const f = this.floatTexts[i];
      f.life += dt;
      f.y -= 28 * dt;
      if (f.life >= f.maxLife) this.floatTexts.splice(i, 1);
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.progress += dt * (this.settings.animSpeed === 'fast' ? 14 : 7);
      if (pr.progress >= 1) this.projectiles.splice(i, 1);
    }
  }

  draw() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    if (!this.state) {
      ctx.restore();
      return;
    }

    const theme = ACT_THEMES[this.state.act] || ACT_THEMES[1];
    const bgGrad = ctx.createLinearGradient(0, 0, 0, this.height);
    bgGrad.addColorStop(0, theme.skyTop);
    bgGrad.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.translate(this.shakeX, this.shakeY);

    const bx = this.boardX;
    const by = this.boardY;
    const bw = this.boardW;
    const ts = this.tileSize;

    // 2.5D Diorama Plinth Shadow & Edge
    ctx.fillStyle = 'rgba(22, 32, 24, 0.22)';
    this.roundRect(ctx, bx - 4, by + 12, bw + 8, bw + 12, 16);
    ctx.fill();

    ctx.fillStyle = theme.edgeDark;
    this.roundRect(ctx, bx - 4, by + 2, bw + 8, bw + 14, 15);
    ctx.fill();

    // Draw 6x6 Tiles
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        this.drawTile(ctx, x, y, this.state.grid[y][x], theme);
      }
    }

    // Draw Emergence Spawn Markers
    for (const sp of this.state.pendingSpawns || []) {
      const sx = bx + sp.x * ts;
      const sy = by + sp.y * ts;
      const pulse = 0.55 + 0.35 * Math.sin(this.ambientT * 4);
      ctx.save();
      ctx.strokeStyle = `rgba(192, 77, 52, ${pulse})`;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(sx + 5, sy + 5, ts - 10, ts - 10);
      ctx.fillStyle = 'rgba(192, 77, 52, 0.16)';
      ctx.fillRect(sx + 5, sy + 5, ts - 10, ts - 10);
      ctx.fillStyle = '#fff5e6';
      ctx.font = `700 ${Math.max(9, Math.floor(ts * 0.16))}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillText('SPAWN', sx + ts / 2, sy + ts - 8);
      ctx.restore();
    }

    // Hovering a card in hand softly highlights reachable targets
    if (!this.selectedCard && this.hoverCardTargets.length > 0) {
      for (const vt of this.hoverCardTargets) {
        const sx = bx + vt.x * ts;
        const sy = by + vt.y * ts;
        ctx.save();
        ctx.strokeStyle = 'rgba(230, 184, 77, 0.85)';
        ctx.fillStyle = 'rgba(255, 224, 130, 0.18)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 3]);
        this.roundRect(ctx, sx + 4, sy + 4, ts - 8, ts - 8, 8);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Enemy Telegraph Tiles + Directional Arrows
    this.drawEnemyIntents(ctx);

    // Free Step Targets (with subtle footprints)
    for (const st of this.stepTargets) {
      if (this.selectedCard || this.hoverCardTargets.length > 0) break;
      const sx = bx + st.x * ts;
      const sy = by + st.y * ts;
      const isHover = this.hoverTile && this.hoverTile.x === st.x && this.hoverTile.y === st.y;
      ctx.save();
      ctx.fillStyle = isHover ? 'rgba(99, 199, 138, 0.42)' : 'rgba(240, 248, 224, 0.34)';
      ctx.strokeStyle = isHover ? '#245e40' : '#3f7d65';
      ctx.lineWidth = isHover ? 2.8 : 1.8;
      this.roundRect(ctx, sx + 4, sy + 4, ts - 8, ts - 8, 8);
      ctx.fill();
      ctx.stroke();
      if (this.settings.showTerrainHints) {
        ctx.font = `${Math.max(12, Math.floor(ts * 0.25))}px system-ui`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.globalAlpha = isHover ? 0.95 : 0.65;
        ctx.fillText('👣', sx + ts * 0.5, sy + ts * 0.5);
      }
      ctx.restore();
    }

    // Active Card Valid Targets
    for (const vt of this.validTargets) {
      const sx = bx + vt.x * ts;
      const sy = by + vt.y * ts;
      const isHover = this.hoverTile && this.hoverTile.x === vt.x && this.hoverTile.y === vt.y;
      ctx.save();
      ctx.fillStyle = isHover ? 'rgba(244, 198, 92, 0.45)' : 'rgba(255, 224, 130, 0.25)';
      ctx.strokeStyle = isHover ? '#d97b24' : '#e6b84d';
      ctx.lineWidth = isHover ? 3 : 2;
      this.roundRect(ctx, sx + 3, sy + 3, ts - 6, ts - 6, 8);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Hearths
    for (const h of this.state.hearths) {
      if (h.hp > 0) this.drawHearth(ctx, h);
    }

    // Units sorted back-to-front
    const units = [
      ...(this.state.warden && this.state.warden.hp > 0 ? [this.state.warden] : []),
      ...this.state.enemies.filter((e) => e.hp > 0),
    ].sort((a, b) => a.y - b.y);

    for (const u of units) {
      const orderNum = u.kind === 'enemy' ? this.state.enemies.filter((e) => e.hp > 0).indexOf(u) + 1 : null;
      this.drawUnit(ctx, u, orderNum);
    }

    // Threat Damage Badges over Threatened Hearths/Warden
    if (this.settings.showIntentArrows) {
      this.drawThreatWarnings(ctx);
    }

    // Live Tactical Preview Overlay
    if (this.preview) {
      this.drawPreviewOverlay(ctx, this.preview);
    }

    this.drawProjectiles(ctx);
    this.drawParticles(ctx);
    this.drawFloatTexts(ctx);

    ctx.restore();
  }

  drawTile(ctx, x, y, tile, theme) {
    const ts = this.tileSize;
    const sx = this.boardX + x * ts;
    const sy = this.boardY + y * ts;
    const checker = (x + y) % 2 === 0;

    ctx.fillStyle = checker ? theme.grassA : theme.grassB;
    ctx.fillRect(sx, sy, ts, ts);

    if (tile.type === 'water') {
      ctx.fillStyle = theme.waterDeep;
      ctx.fillRect(sx, sy, ts, ts);
      ctx.fillStyle = theme.waterTop;
      ctx.fillRect(sx + 2, sy + 4, ts - 4, ts - 6);
      const wave = Math.sin(this.ambientT * 2.5 + x * 0.9 + y) * 3;
      ctx.strokeStyle = 'rgba(235, 250, 255, 0.5)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(sx + ts * 0.22 + wave, sy + ts * 0.42);
      ctx.lineTo(sx + ts * 0.56 + wave, sy + ts * 0.42);
      ctx.moveTo(sx + ts * 0.35 - wave, sy + ts * 0.68);
      ctx.lineTo(sx + ts * 0.72 - wave, sy + ts * 0.68);
      ctx.stroke();
    } else if (tile.type === 'highground') {
      ctx.fillStyle = '#dcd5bb';
      this.roundRect(ctx, sx + 3, sy + 2, ts - 6, ts - 6, 7);
      ctx.fill();
      ctx.strokeStyle = '#9c9273';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else if (tile.type === 'forest') {
      const sway = Math.sin(this.ambientT * 2 + x + y) * 1.5;
      ctx.fillStyle = 'rgba(30, 52, 34, 0.2)';
      ctx.beginPath();
      ctx.ellipse(sx + ts * 0.5, sy + ts * 0.78, ts * 0.28, ts * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#4e7849';
      ctx.beginPath();
      ctx.arc(sx + ts * 0.38 + sway, sy + ts * 0.52, ts * 0.18, 0, Math.PI * 2);
      ctx.arc(sx + ts * 0.62 + sway, sy + ts * 0.54, ts * 0.17, 0, Math.PI * 2);
      ctx.arc(sx + ts * 0.5 + sway, sy + ts * 0.36, ts * 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (tile.type === 'boulder') {
      ctx.fillStyle = 'rgba(25, 30, 26, 0.24)';
      ctx.beginPath();
      ctx.ellipse(sx + ts * 0.5, sy + ts * 0.78, ts * 0.34, ts * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = tile.hp === 1 ? '#7d7870' : '#969084';
      ctx.beginPath();
      ctx.moveTo(sx + ts * 0.18, sy + ts * 0.74);
      ctx.lineTo(sx + ts * 0.24, sy + ts * 0.32);
      ctx.lineTo(sx + ts * 0.52, sy + ts * 0.22);
      ctx.lineTo(sx + ts * 0.82, sy + ts * 0.42);
      ctx.lineTo(sx + ts * 0.78, sy + ts * 0.76);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#575249';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (tile.hp === 1) {
        ctx.beginPath();
        ctx.moveTo(sx + ts * 0.48, sy + ts * 0.26);
        ctx.lineTo(sx + ts * 0.42, sy + ts * 0.52);
        ctx.lineTo(sx + ts * 0.58, sy + ts * 0.68);
        ctx.stroke();
      }
    } else if (tile.type === 'bramble') {
      ctx.strokeStyle = '#4a3c29';
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 3; i++) {
        const yOff = sy + ts * (0.3 + i * 0.22);
        ctx.beginPath();
        ctx.moveTo(sx + ts * 0.14, yOff);
        ctx.quadraticCurveTo(sx + ts * 0.5, yOff - 8, sx + ts * 0.86, yOff + 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#c45e47';
      ctx.beginPath();
      ctx.arc(sx + ts * 0.34, sy + ts * 0.44, 3, 0, Math.PI * 2);
      ctx.arc(sx + ts * 0.65, sy + ts * 0.6, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (tile.type === 'fire') {
      ctx.fillStyle = 'rgba(255, 110, 38, 0.28)';
      ctx.fillRect(sx + 2, sy + 2, ts - 4, ts - 4);
      const flick = Math.sin(this.ambientT * 10 + x * 2 + y) * 3;
      ctx.fillStyle = '#ff7b29';
      ctx.beginPath();
      ctx.moveTo(sx + ts * 0.28, sy + ts * 0.78);
      ctx.quadraticCurveTo(sx + ts * 0.38, sy + ts * 0.25 + flick, sx + ts * 0.5, sy + ts * 0.22 - flick);
      ctx.quadraticCurveTo(sx + ts * 0.68, sy + ts * 0.3 + flick, sx + ts * 0.74, sy + ts * 0.78);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffe07d';
      ctx.beginPath();
      ctx.arc(sx + ts * 0.5, sy + ts * 0.62, ts * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle tile corner hint glyph when enabled
    if (this.settings.showTerrainHints && (tile.type === 'water' || tile.type === 'bramble' || tile.type === 'highground')) {
      ctx.save();
      ctx.font = `${Math.max(8, Math.floor(ts * 0.16))}px system-ui`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.globalAlpha = 0.72;
      const glyph = tile.type === 'water' ? '🌊' : tile.type === 'bramble' ? '🌿' : '⛰';
      ctx.fillText(glyph, sx + ts - 3, sy + 3);
      ctx.restore();
    }

    ctx.strokeStyle = 'rgba(33, 49, 43, 0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(sx, sy, ts, ts);
  }

  drawHearth(ctx, h) {
    const ts = this.tileSize;
    const cx = this.boardX + (h.x + 0.5) * ts;
    const cy = this.boardY + (h.y + 0.52) * ts;

    const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, ts * 0.75);
    glow.addColorStop(0, 'rgba(255, 196, 86, 0.48)');
    glow.addColorStop(1, 'rgba(255, 196, 86, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, ts * 0.75, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#5c4b3b';
    this.roundRect(ctx, cx - ts * 0.26, cy + ts * 0.04, ts * 0.52, ts * 0.26, 6);
    ctx.fill();
    ctx.strokeStyle = '#362a20';
    ctx.lineWidth = 2;
    ctx.stroke();

    const sway = Math.sin(this.ambientT * 7 + h.x) * 2.5;
    ctx.fillStyle = '#f26f29';
    ctx.beginPath();
    ctx.moveTo(cx - ts * 0.18, cy + ts * 0.06);
    ctx.quadraticCurveTo(cx - ts * 0.05 + sway, cy - ts * 0.34, cx + sway, cy - ts * 0.36);
    ctx.quadraticCurveTo(cx + ts * 0.14 + sway, cy - ts * 0.22, cx + ts * 0.18, cy + ts * 0.06);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffe58f';
    ctx.beginPath();
    ctx.arc(cx + sway * 0.4, cy - ts * 0.08, ts * 0.09, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < h.maxHp; i++) {
      const px = cx - ((h.maxHp - 1) * 9) / 2 + i * 9;
      const py = cy + ts * 0.37;
      ctx.fillStyle = i < h.hp ? '#ffb84d' : 'rgba(30,24,18,0.45)';
      ctx.beginPath();
      ctx.arc(px, py, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawEnemyIntents(ctx) {
    const ts = this.tileSize;
    const pulse = 0.5 + 0.35 * Math.sin(this.ambientT * 5);

    for (const e of this.state.enemies) {
      if (e.hp <= 0 || !e.intent || !e.intent.tiles || e.intent.tiles.length === 0) continue;

      for (const t of e.intent.tiles) {
        const sx = this.boardX + t.x * ts;
        const sy = this.boardY + t.y * ts;
        const hitsHearth = this.state.hearths.some((h) => h.hp > 0 && h.x === t.x && h.y === t.y);
        const hitsWarden = this.state.warden.x === t.x && this.state.warden.y === t.y;

        ctx.save();
        ctx.fillStyle = hitsHearth || hitsWarden ? `rgba(210, 56, 40, ${0.3 + pulse * 0.18})` : 'rgba(210, 90, 50, 0.13)';
        ctx.fillRect(sx + 2, sy + 2, ts - 4, ts - 4);
        ctx.strokeStyle = hitsHearth || hitsWarden ? '#d63222' : 'rgba(210, 90, 50, 0.6)';
        ctx.lineWidth = hitsHearth || hitsWarden ? 2.5 : 1.3;
        ctx.strokeRect(sx + 3, sy + 3, ts - 6, ts - 6);
        ctx.restore();
      }

      // Draw directional attack line arrow if enabled
      if (this.settings.showIntentArrows) {
        const ex = this.boardX + (e.x + 0.5) * ts;
        const ey = this.boardY + (e.y + 0.5) * ts;
        const last = e.intent.tiles[e.intent.tiles.length - 1];
        const tx = this.boardX + (last.x + 0.5) * ts;
        const ty = this.boardY + (last.y + 0.5) * ts;

        if (e.intent.kind !== 'cross_beam' && e.intent.kind !== 'mortar' && e.intent.kind !== 'quake_slam') {
          ctx.save();
          ctx.strokeStyle = 'rgba(206, 52, 34, 0.72)';
          ctx.lineWidth = 2.4;
          ctx.setLineDash([5, 4]);
          ctx.lineDashOffset = -this.ambientT * 18;
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(tx, ty);
          ctx.stroke();

          const ang = Math.atan2(ty - ey, tx - ex);
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(206, 52, 34, 0.85)';
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(tx - 9 * Math.cos(ang - 0.5), ty - 9 * Math.sin(ang - 0.5));
          ctx.lineTo(tx - 9 * Math.cos(ang + 0.5), ty - 9 * Math.sin(ang + 0.5));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  drawThreatWarnings(ctx) {
    const ts = this.tileSize;
    for (const e of this.state.enemies) {
      if (e.hp <= 0 || !e.intent?.tiles?.length || !e.intent.dmg) continue;
      for (const t of e.intent.tiles) {
        const hitsHearth = this.state.hearths.some((h) => h.hp > 0 && h.x === t.x && h.y === t.y);
        const hitsWarden = this.state.warden.x === t.x && this.state.warden.y === t.y;
        if (hitsHearth || hitsWarden) {
          const cx = this.boardX + (t.x + 0.78) * ts;
          const cy = this.boardY + (t.y + 0.22) * ts;
          this.drawBadge(ctx, cx, cy, `-${e.intent.dmg}!`, '#c03422');
        }
      }
    }
  }

  drawUnit(ctx, u, orderNum) {
    const ts = this.tileSize;
    const off = this.animOffsets.get(u.uid) || { x: 0, y: 0 };
    const bob = Math.sin(this.ambientT * 3.2 + u.x + u.y) * 1.8;
    const cx = this.boardX + (u.x + 0.5) * ts + off.x;
    const cy = this.boardY + (u.y + 0.52) * ts + off.y + bob;

    ctx.fillStyle = 'rgba(20, 28, 22, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + ts * 0.28 - bob, ts * 0.27, ts * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();

    if (u.kind === 'warden') {
      const wDef = getWarden(u.id);
      ctx.fillStyle = wDef.color;
      ctx.beginPath();
      ctx.moveTo(cx - ts * 0.25, cy + ts * 0.24);
      ctx.lineTo(cx - ts * 0.16, cy - ts * 0.12);
      ctx.lineTo(cx + ts * 0.16, cy - ts * 0.12);
      ctx.lineTo(cx + ts * 0.25, cy + ts * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1b2b22';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Scarf / Collar
      ctx.fillStyle = wDef.accent;
      ctx.beginPath();
      ctx.ellipse(cx, cy - ts * 0.07, ts * 0.17, ts * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f5e4c8';
      ctx.beginPath();
      ctx.arc(cx, cy - ts * 0.17, ts * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (u.shield > 0) {
        ctx.strokeStyle = '#73beff';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(cx, cy, ts * 0.34, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      const def = ENEMY_DEFS[u.id] || { color: '#5b664d', accent: '#c9d478' };
      const r = u.isBoss ? ts * 0.34 : ts * 0.26;

      if (u.isBoss) {
        ctx.strokeStyle = 'rgba(232, 196, 118, 0.5)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy - ts * 0.03, r * 1.18, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = def.color;
      ctx.beginPath();
      if (u.isBoss) {
        ctx.moveTo(cx - r, cy + r * 0.7);
        ctx.lineTo(cx - r * 0.85, cy - r * 0.55);
        ctx.lineTo(cx, cy - r * 1.05);
        ctx.lineTo(cx + r * 0.85, cy - r * 0.55);
        ctx.lineTo(cx + r, cy + r * 0.7);
        ctx.closePath();
      } else {
        ctx.arc(cx, cy - ts * 0.03, r, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.strokeStyle = '#1f1c18';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Beetle / Stalker horns
      if (u.id === 'blight_beetle' || u.id === 'shield_hulk') {
        ctx.strokeStyle = '#2d241b';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.45, cy - r * 0.75);
        ctx.lineTo(cx - r * 0.7, cy - r * 1.1);
        ctx.moveTo(cx + r * 0.45, cy - r * 0.75);
        ctx.lineTo(cx + r * 0.7, cy - r * 1.1);
        ctx.stroke();
      }

      ctx.fillStyle = u.stunned ? '#a8d5ff' : def.accent;
      ctx.beginPath();
      ctx.arc(cx - r * 0.32, cy - ts * 0.06, r * 0.16, 0, Math.PI * 2);
      ctx.arc(cx + r * 0.32, cy - ts * 0.06, r * 0.16, 0, Math.PI * 2);
      ctx.fill();

      if (orderNum !== null) {
        ctx.fillStyle = '#26211c';
        ctx.beginPath();
        ctx.arc(cx - ts * 0.28, cy - ts * 0.28, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff5dc';
        ctx.font = 'bold 10px system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(orderNum), cx - ts * 0.28, cy - ts * 0.28);
      }

      const tags = [];
      if (u.armored && !u.armorBroken) tags.push('🛡️');
      if (u.burn > 0) tags.push(`🔥${u.burn}`);
      if (u.stunned) tags.push('💫');
      if (u.rooted) tags.push('🌿');
      if (tags.length > 0) {
        ctx.font = '11px system-ui';
        ctx.textAlign = 'center';
        ctx.fillText(tags.join(' '), cx, cy - ts * 0.36);
      }
    }

    const barW = ts * 0.72;
    const barH = 7;
    const bxp = cx - barW / 2;
    const byp = cy + ts * 0.33 - bob;
    ctx.fillStyle = 'rgba(22, 20, 18, 0.8)';
    this.roundRect(ctx, bxp - 1, byp - 1, barW + 2, barH + 2, 4);
    ctx.fill();

    const pct = Math.max(0, u.hp / u.maxHp);
    ctx.fillStyle = u.kind === 'warden' ? '#63c78a' : '#df6248';
    if (pct > 0) {
      this.roundRect(ctx, bxp, byp, barW * pct, barH, 3);
      ctx.fill();
    }

    const delta = this.preview?.unitDeltas?.find((d) => d.uid === u.uid);
    if (delta && delta.hpDelta < 0) {
      const afterPct = Math.max(0, (u.hp + delta.hpDelta) / u.maxHp);
      const flashW = (pct - afterPct) * barW;
      ctx.fillStyle = '#ffe570';
      ctx.fillRect(bxp + afterPct * barW, byp, flashW, barH);
    }

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 9px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const shieldStr = u.shield > 0 ? `+${u.shield}` : '';
    ctx.fillText(`${u.hp}/${u.maxHp}${shieldStr}`, cx, byp + barH / 2 + 0.5);
  }

  drawPreviewOverlay(ctx, preview) {
    const ts = this.tileSize;
    const bx = this.boardX;
    const by = this.boardY;

    if (preview.wardenTo) {
      const cx = bx + (preview.wardenTo.x + 0.5) * ts;
      const cy = by + (preview.wardenTo.y + 0.5) * ts;
      ctx.save();
      ctx.strokeStyle = '#375a49';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(cx, cy, ts * 0.24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const d of preview.unitDeltas) {
      const fx = bx + (d.fromX + 0.5) * ts;
      const fy = by + (d.fromY + 0.5) * ts;
      const tx = bx + (d.toX + 0.5) * ts;
      const ty = by + (d.toY + 0.5) * ts;

      if (d.fromX !== d.toX || d.fromY !== d.toY) {
        ctx.save();
        ctx.strokeStyle = '#ffdf78';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        const ang = Math.atan2(ty - fy, tx - fx);
        ctx.fillStyle = '#ffdf78';
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx - 10 * Math.cos(ang - 0.5), ty - 10 * Math.sin(ang - 0.5));
        ctx.lineTo(tx - 10 * Math.cos(ang + 0.5), ty - 10 * Math.sin(ang + 0.5));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      const tag = d.drowned ? 'DROWN!' : d.ko ? 'KO!' : d.hpDelta < 0 ? `${d.hpDelta}` : d.stunned ? 'STUN!' : '';
      if (tag) {
        this.drawBadge(ctx, tx, ty - ts * 0.42, tag, d.ko || d.drowned ? '#c04d34' : '#263f36');
      }
    }

    for (const c of preview.collisions) {
      const cx = bx + (c.x + 0.5) * ts;
      const cy = by + (c.y + 0.5) * ts;
      this.drawBadge(ctx, cx, cy - 8, 'COLLIDE!', '#d97b24');
    }
  }

  drawBadge(ctx, x, y, text, bg) {
    ctx.save();
    ctx.font = '800 10px system-ui';
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = bg;
    this.roundRect(ctx, x - w / 2, y - 9, w, 18, 6);
    ctx.fill();
    ctx.strokeStyle = '#fff5dc';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  drawProjectiles(ctx) {
    const ts = this.tileSize;
    for (const pr of this.projectiles) {
      const x = this.boardX + (pr.fx + (pr.tx - pr.fx) * pr.progress + 0.5) * ts;
      const y = this.boardY + (pr.fy + (pr.ty - pr.fy) * pr.progress + 0.5) * ts;
      ctx.fillStyle = pr.kind === 'fire' ? '#ff8b38' : pr.kind === 'root' ? '#7ab562' : '#d8f5ea';
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawParticles(ctx) {
    for (const p of this.particles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawFloatTexts(ctx) {
    for (const f of this.floatTexts) {
      const alpha = Math.max(0, 1 - f.life / f.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 13px system-ui';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#1f1c18';
      ctx.lineWidth = 3;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
