// Clean DOM UI renderer & HUD mini-canvas previews for Willowbend

import {
  BIOMES,
  SEASONS,
  SEASON_ORDER,
  KEEPSAKES,
  ACHIEVEMENTS,
  getRankForScore,
} from '../data/keepsakes.js';
import { getTodayDateKey, makeDailySeed } from '../rng.js';
import { getVisibleQueueCount } from '../engine/game.js';
import { getEffectiveEdges, axialToPixel } from '../engine/hex.js';
import { drawHexTile } from './tilePreview.js';

export function esc(str) {
  return String(str ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

export function paintMiniHexCanvas(canvas, tile, rotation, seasonId, isDusk = false) {
  if (!canvas || !tile) return;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(48, Math.round(rect.width || canvas.width || 72));
  const h = Math.max(48, Math.round(rect.height || canvas.height || 66));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const season = SEASONS[seasonId] || SEASONS.spring;
  const size = Math.min(w, h) * 0.43;
  drawHexTile(ctx, w / 2, h / 2 - 2, size, tile, rotation, season, 0.5, {
    extrude: size * 0.14,
    isDusk,
    detailLevel: 'mini',
  });
  ctx.restore();
}

export function startTitleHeroCanvas(canvas, seasonId) {
  if (!canvas) return () => {};
  const season = SEASONS[seasonId] || SEASONS.spring;
  const demoTiles = [
    { q: 0, r: 0, rotation: 0, baseEdges: ['meadow', 'forest', 'field', 'village', 'meadow', 'river'], center: 'hearthstone', seedJitter: 0.42 },
    { q: 1, r: -1, rotation: 0, baseEdges: ['river', 'meadow', 'river', 'forest', 'forest', 'meadow'], center: 'watermill', seedJitter: 0.19 },
    { q: 1, r: 0, rotation: 0, baseEdges: ['forest', 'forest', 'meadow', 'meadow', 'field', 'river'], center: 'ancient_oak', seedJitter: 0.71 },
    { q: 0, r: 1, rotation: 0, baseEdges: ['field', 'field', 'field', 'field', 'field', 'field'], center: 'windmill', seedJitter: 0.33 },
    { q: -1, r: 1, rotation: 0, baseEdges: ['village', 'village', 'meadow', 'meadow', 'village', 'village'], center: 'cottage_square', seedJitter: 0.58 },
    { q: -1, r: 0, rotation: 0, baseEdges: ['rail', 'village', 'meadow', 'rail', 'meadow', 'meadow'], center: 'natural', seedJitter: 0.85 },
    { q: 0, r: -1, rotation: 0, baseEdges: ['wild', 'wild', 'wild', 'wild', 'wild', 'wild'], center: 'blossom_shrine', isWild: true, seedJitter: 0.11 },
  ].sort((a, b) => {
    const pa = axialToPixel(a.q, a.r, 40);
    const pb = axialToPixel(b.q, b.r, 40);
    return pa.y - pb.y || pa.x - pb.x;
  });

  let raf = 0;
  const start = performance.now();
  const draw = (now) => {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.round(rect.width || 340));
    const h = Math.max(160, Math.round(rect.height || 230));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    const t = (now - start) / 1000;
    ctx.save();
    ctx.scale(dpr, dpr);

    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, season.bgTop);
    bg.addColorStop(1, season.bgBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const hexSize = Math.min(w, h) * 0.185;
    for (const dt of demoTiles) {
      const p = axialToPixel(dt.q, dt.r, hexSize);
      drawHexTile(ctx, w / 2 + p.x, h / 2 + p.y - 3, hexSize, dt, dt.rotation, season, t, {
        extrude: hexSize * 0.14,
      });
    }
    ctx.restore();
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(raf);
}

export function renderTitleScreen(appEl, profile, activeRun, setup) {
  const today = getTodayDateKey();
  const dailySeed = makeDailySeed(today);
  const dailyBest = profile.bestDailyScores?.[dailySeed] || 0;

  const isZen = setup.mode === 'zen';
  const seasonCards = SEASON_ORDER.map((sid) => {
    const s = SEASONS[sid];
    const unlocked = isZen || profile.unlockedSeasons.includes(sid);
    const active = setup.season === sid;
    return `
      <button class="wb-season-pill ${active ? 'is-selected' : ''} ${!unlocked ? 'is-locked' : ''}"
        data-select-season="${sid}" ${!unlocked ? 'disabled' : ''} title="${esc(s.unlockHint)}">
        <span>${s.icon}</span>
        <div>
          <strong>${esc(s.name)}</strong>
          <small>${unlocked ? (isZen && !profile.unlockedSeasons.includes(sid) ? 'Open in Zen' : 'Ready') : esc(s.unlockHint)}</small>
        </div>
      </button>`;
  }).join('');

  appEl.innerHTML = `
    <div class="wb-title-screen">
      <div class="wb-title-card">
        <div class="wb-title-hero">
          <div class="wb-title-copy">
            <div class="wb-eyebrow">Living Hex Diorama</div>
            <h1>Willowbend</h1>
            <p class="wb-subtitle">
              Place sunlit tiles to weave winding rivers, miniature steam railways, swaying woodlands, and glowing villages. Chain Perfect harmonies, complete Quests, and frame your valley as a postcard.
            </p>
            <div class="wb-title-stats">
              <span>🏆 Best Classic: <b>${(profile.bestClassicScore || 0).toLocaleString()}</b></span>
              <span>📅 Today's Daily: <b>${dailyBest ? dailyBest.toLocaleString() : '—'}</b></span>
              <span>🏅 Badges: <b>${profile.achievements.length}/${ACHIEVEMENTS.length}</b></span>
            </div>
          </div>
          <div class="wb-hero-preview">
            <canvas id="wb-hero-canvas" aria-label="Animated Willowbend hex valley preview"></canvas>
          </div>
        </div>

        <div class="wb-setup-section">
          <div class="wb-section-label">Choose Mode</div>
          <div class="wb-mode-grid">
            <button class="wb-mode-card ${setup.mode === 'classic' ? 'is-selected' : ''}" data-select-mode="classic">
              <div class="wb-mode-head"><span>🏡</span><strong>Classic Valley</strong></div>
              <p>32 starting tiles. Earn Bonus Tiles from Quests & Sixfold surrounds, and pick Valley Keepsakes.</p>
            </button>
            <button class="wb-mode-card ${setup.mode === 'daily' ? 'is-selected' : ''}" data-select-mode="daily">
              <div class="wb-mode-head"><span>📅</span><strong>Daily Seed</strong></div>
              <p>Everyone gets the same tile sequence today (<code>${esc(dailySeed)}</code>). Compare scores!</p>
            </button>
            <button class="wb-mode-card ${setup.mode === 'zen' ? 'is-selected' : ''}" data-select-mode="zen">
              <div class="wb-mode-head"><span>🌿</span><strong>Zen Garden</strong></div>
              <p>Infinite tiles, unlimited Undo, and all seasons unlocked. Build purely for serenity.</p>
            </button>
          </div>
        </div>

        <div class="wb-setup-row">
          <div class="wb-setup-col">
            <div class="wb-section-label">Season Palette</div>
            <div class="wb-season-grid">${seasonCards}</div>
          </div>
          <div class="wb-setup-col wb-seed-col">
            <div class="wb-section-label">Options & Seed</div>
            <label class="wb-input-wrap">
              <span>Custom Seed (Classic)</span>
              <input id="wb-seed-input" type="text" maxlength="24" placeholder="Leave blank for random"
                value="${esc(setup.mode === 'daily' ? dailySeed : setup.seed)}" ${setup.mode === 'daily' ? 'disabled' : ''}>
            </label>
            <div class="wb-time-toggle">
              <span>Time of Day:</span>
              <button class="wb-chip ${setup.timeOfDay === 'day' ? 'is-selected' : ''}" data-select-time="day">☀️ Sunlit Day</button>
              <button class="wb-chip ${setup.timeOfDay === 'dusk' ? 'is-selected' : ''}" data-select-time="dusk">🏮 Lantern Dusk</button>
            </div>
          </div>
        </div>

        <div class="wb-title-actions">
          ${
            activeRun
              ? `<button class="wb-btn wb-btn-primary wb-btn-lg" data-action="resume-run">▶ Resume Saved Valley <small>${activeRun.score.toLocaleString()} pts · ${activeRun.mode === 'zen' ? 'Zen' : `${activeRun.tilesRemaining} tiles left`}</small></button>`
              : ''
          }
          <button class="wb-btn ${activeRun ? 'wb-btn-accent' : 'wb-btn-primary'} wb-btn-lg" data-action="start-run">
            ✦ ${activeRun ? 'Start Fresh Valley' : 'Begin Valley'}
          </button>
          <button class="wb-btn wb-btn-secondary" data-action="open-guide">📖 Guide & Badges</button>
        </div>
      </div>
    </div>`;
}

export function renderGameShell(appEl) {
  appEl.innerHTML = `
    <div class="wb-game-shell">
      <div class="wb-canvas-wrap" id="wb-canvas-wrap">
        <canvas id="wb-board-canvas"></canvas>

        <header class="wb-top-hud" id="wb-top-hud"></header>

        <aside class="wb-left-rail">
          <div class="wb-quests-panel" id="wb-quests-panel"></div>
          <div class="wb-keepsakes-strip" id="wb-keepsakes-strip"></div>
        </aside>

        <div class="wb-tutorial-bar" id="wb-tutorial-bar" hidden></div>
        <div class="wb-touch-bar" id="wb-touch-bar" hidden></div>
      </div>

      <footer class="wb-bottom-dock" id="wb-bottom-dock"></footer>
    </div>`;
}

export function updateGameHUD(run, profile, { touchCoord, previewEval, tutorialStep }) {
  const topEl = document.getElementById('wb-top-hud');
  const questsEl = document.getElementById('wb-quests-panel');
  const keepEl = document.getElementById('wb-keepsakes-strip');
  const dockEl = document.getElementById('wb-bottom-dock');
  const touchEl = document.getElementById('wb-touch-bar');
  const tutEl = document.getElementById('wb-tutorial-bar');
  if (!topEl || !run) return;

  const rank = getRankForScore(run.score);
  const season = SEASONS[run.season] || SEASONS.spring;
  const isDusk = run.timeOfDay === 'dusk';

  // Top HUD
  topEl.innerHTML = `
    <div class="wb-hud-group">
      <div class="wb-pill wb-score-pill">
        <span class="wb-rank-badge">${rank.badge}</span>
        <div>
          <strong>${run.score.toLocaleString()}</strong>
          <small>${esc(rank.title)}</small>
        </div>
      </div>
      <div class="wb-pill wb-tiles-pill ${run.mode !== 'zen' && run.tilesRemaining <= 5 ? 'is-low' : ''}">
        <span>🧩</span>
        <div>
          <strong>${run.mode === 'zen' ? '∞' : run.tilesRemaining}</strong>
          <small>${run.mode === 'zen' ? 'Zen Tiles' : 'Tiles Left'}</small>
        </div>
      </div>
      ${
        run.streak > 0
          ? `<div class="wb-pill wb-streak-pill">✨ Streak ×${run.streak}</div>`
          : ''
      }
    </div>

    <div class="wb-hud-group wb-hud-controls">
      <button class="wb-icon-btn" data-action="toggle-time" title="Switch Day / Lantern Dusk">${isDusk ? '🏮' : '☀️'}</button>
      <button class="wb-icon-btn ${profile.settings.sfxEnabled ? 'is-on' : ''}" data-action="toggle-sfx" title="Toggle Sound Effects">${profile.settings.sfxEnabled ? '🔊' : '🔇'}</button>
      <button class="wb-icon-btn ${profile.settings.ambienceEnabled ? 'is-on' : ''}" data-action="toggle-ambience" title="Toggle Valley Breeze & Birdsong">🍃</button>
      <button class="wb-icon-btn" data-action="open-postcard" title="Take Framed Postcard Snapshot">📷</button>
      <button class="wb-icon-btn" data-action="open-guide" title="Field Guide & Shortcuts">?</button>
      <button class="wb-icon-btn" data-action="back-title" title="Menu & Seasons">${season.icon} Menu</button>
    </div>`;

  // Active Quests Strip
  if (run.activeQuests.length === 0) {
    questsEl.innerHTML = `<div class="wb-quest-empty"><span>📜</span> Place tiles — new Valley Quests appear regularly.</div>`;
  } else {
    questsEl.innerHTML = run.activeQuests
      .map((aq) => {
        const b = BIOMES[aq.biome] || BIOMES.forest;
        const pct = Math.min(100, Math.round((aq.current / aq.target) * 100));
        return `
          <button class="wb-quest-card ${aq.op === 'exact' ? 'is-exact' : ''}" data-pan-hex="${esc(aq.anchorKey)}" title="Click to focus camera on this Quest">
            <div class="wb-quest-top">
              <span>${b.icon} ${esc(b.name)}</span>
              <b>${aq.op === 'exact' ? `=${aq.current}/${aq.target}` : `${aq.current}/${aq.target}`}</b>
            </div>
            <div class="wb-quest-bar"><i style="width:${pct}%"></i></div>
            <div class="wb-quest-foot">${aq.op === 'exact' ? 'Exact size' : 'Grow group'} · +${aq.rewardTiles} tiles</div>
          </button>`;
      })
      .join('');
  }

  // Keepsakes strip
  keepEl.innerHTML = run.keepsakes.length
    ? run.keepsakes
        .map((kid) => {
          const k = KEEPSAKES[kid];
          if (!k) return '';
          return `<div class="wb-keepsake-chip" title="${esc(k.name)}: ${esc(k.desc)}">${k.icon} <span>${esc(k.name)}</span></div>`;
        })
        .join('')
    : '';

  // Bottom Tile Dock
  const visibleQ = getVisibleQueueCount(run);
  const upcoming = run.queue.slice(0, visibleQ);
  const activeTile = run.activeTile;
  const eff = activeTile ? getEffectiveEdges(activeTile, run.activeRotation) : [];
  const uniqueBiomes = [...new Set(eff)].map((id) => `${BIOMES[id]?.icon || ''} ${BIOMES[id]?.name || id}`);
  const hasStrict = eff.includes('river') || eff.includes('rail');

  dockEl.innerHTML = `
    <div class="wb-dock-inner">
      <button class="wb-satchel-slot" data-action="swap-satchel" title="Hold or Swap Tile (Key: H or S)">
        <div class="wb-slot-label">Satchel [H]</div>
        ${
          run.satchel
            ? `<canvas class="wb-mini-hex" id="wb-satchel-canvas"></canvas>`
            : `<div class="wb-satchel-empty">🎒<small>Hold 1</small></div>`
        }
      </button>

      <div class="wb-active-slot">
        <button class="wb-active-hex-btn" data-action="rotate-cw" title="Click or press R / Right-Click to Rotate">
          ${activeTile ? `<canvas class="wb-active-hex" id="wb-active-canvas"></canvas>` : `<div class="wb-satchel-empty">Done</div>`}
        </button>
        <div class="wb-active-meta">
          <div class="wb-active-title">
            <strong>${activeTile?.isWild ? '🌸 Blossom Wild' : 'Next Tile'}</strong>
            ${activeTile?.quest ? `<span class="wb-tag-quest">📜 Quest</span>` : ''}
            ${hasStrict ? `<span class="wb-tag-strict">Strict Edge</span>` : ''}
          </div>
          <div class="wb-active-biomes">${uniqueBiomes.join(' · ')}</div>
          <div class="wb-dock-actions">
            <button class="wb-mini-btn" data-action="rotate-ccw" title="Rotate Left (Q)">⟲</button>
            <button class="wb-mini-btn" data-action="rotate-cw" title="Rotate Right (R / Space)">⟳ Rotate</button>
            <button class="wb-mini-btn" data-action="undo" ${
              !run.undoStack?.length || (run.mode !== 'zen' && run.undoCharges <= 0) ? 'disabled' : ''
            } title="Undo Last Tile (Z)">↶ Undo${run.mode === 'zen' ? '' : ` (${run.undoCharges})`}</button>
            <button class="wb-mini-btn" data-action="center-cam" title="Center Camera (C)">⌖</button>
          </div>
        </div>
      </div>

      <div class="wb-queue-group" aria-label="Upcoming tiles">
        <div class="wb-slot-label">Upcoming</div>
        <div class="wb-queue-list">
          ${upcoming
            .map(
              (qt, i) => `
              <div class="wb-queue-item" title="${qt.quest ? 'Carries a Valley Quest!' : 'Upcoming tile'}">
                <canvas class="wb-mini-hex" id="wb-queue-canvas-${i}"></canvas>
                ${qt.quest ? `<span class="wb-q-dot">📜</span>` : ''}
              </div>`
            )
            .join('')}
        </div>
      </div>
    </div>`;

  // Paint mini canvases identically to board
  if (activeTile) {
    paintMiniHexCanvas(document.getElementById('wb-active-canvas'), activeTile, run.activeRotation, run.season, isDusk);
  }
  if (run.satchel) {
    paintMiniHexCanvas(document.getElementById('wb-satchel-canvas'), run.satchel, 0, run.season, isDusk);
  }
  upcoming.forEach((qt, i) => {
    paintMiniHexCanvas(document.getElementById(`wb-queue-canvas-${i}`), qt, 0, run.season, isDusk);
  });

  // Touch confirmation bar
  if (touchCoord && activeTile && !run.finished && !run.pendingKeepsakeChoices) {
    touchEl.hidden = false;
    const valid = previewEval?.valid;
    touchEl.innerHTML = `
      <button class="wb-btn wb-btn-secondary wb-btn-sm" data-action="rotate-cw">⟳ Rotate</button>
      <button class="wb-btn wb-btn-primary wb-btn-sm" data-action="confirm-touch-place" ${!valid ? 'disabled' : ''}>
        ${valid ? `✓ Place (+${previewEval.totalPoints})` : '✕ Edge Mismatch'}
      </button>
      <button class="wb-btn wb-btn-secondary wb-btn-sm" data-action="cancel-touch">Cancel</button>`;
  } else {
    touchEl.hidden = true;
    touchEl.innerHTML = '';
  }

  // First-run coaching tip bar
  if (!profile.tutorialDismissed && tutorialStep < 3 && !run.finished) {
    const tips = [
      '1/3 · Hover or tap any glowing dotted hex to preview placement. Green pips match biomes; Rivers & Rails must align!',
      '2/3 · Right-click or press R / Space to rotate. Match every neighbor edge (min 2) for a Perfect Streak!',
      '3/3 · Press H (or click Satchel) to hold a tricky tile for later, and complete 📜 Quests to earn Bonus Tiles!',
    ];
    tutEl.hidden = false;
    tutEl.innerHTML = `<span>${tips[tutorialStep]}</span> <button class="wb-mini-btn" data-action="next-tut">${tutorialStep < 2 ? 'Next →' : 'Got it ✓'}</button>`;
  } else {
    tutEl.hidden = true;
    tutEl.innerHTML = '';
  }
}

export function renderKeepsakeModal(modalEl, choiceIds) {
  modalEl.hidden = false;
  modalEl.innerHTML = `
    <div class="wb-modal-card wb-keepsake-modal">
      <div class="wb-eyebrow">Valley Milestone Reached</div>
      <h2>Choose a Valley Keepsake</h2>
      <p class="wb-modal-sub">Every 3 completed Quests grants a lasting heirloom for this valley.</p>
      <div class="wb-keepsake-choices">
        ${choiceIds
          .map((kid) => {
            const k = KEEPSAKES[kid];
            return `
              <button class="wb-keepsake-choice" data-pick-keepsake="${esc(kid)}">
                <span class="wb-k-icon">${k.icon}</span>
                <strong>${esc(k.name)}</strong>
                <p>${esc(k.desc)}</p>
              </button>`;
          })
          .join('')}
      </div>
    </div>`;
}

export function renderPostcardModal(modalEl, dataUrl, run) {
  modalEl.hidden = false;
  modalEl.innerHTML = `
    <div class="wb-modal-card wb-postcard-modal">
      <div class="wb-modal-head">
        <h2>Valley Postcard</h2>
        <button class="wb-close-btn" data-action="close-modal">×</button>
      </div>
      <div class="wb-postcard-frame">
        <img src="${dataUrl}" alt="Framed Willowbend valley postcard">
      </div>
      <div class="wb-modal-actions">
        <a class="wb-btn wb-btn-primary" href="${dataUrl}" download="willowbend-${esc(run.seed)}.png">⬇ Download PNG Postcard</a>
        <button class="wb-btn wb-btn-secondary" data-action="copy-share">📋 Copy Result Text</button>
        <button class="wb-btn wb-btn-secondary" data-action="close-modal">Back to Valley</button>
      </div>
    </div>`;
}

export function renderSummaryModal(modalEl, run, summary, grantInfo, postcardUrl) {
  modalEl.hidden = false;
  const season = SEASONS[run.season] || SEASONS.spring;
  modalEl.innerHTML = `
    <div class="wb-modal-card wb-summary-modal">
      <div class="wb-eyebrow">${run.mode === 'daily' ? 'Daily Seed Complete' : 'Valley Complete'}</div>
      <h2>${summary.rank.badge} ${esc(summary.rank.title)}</h2>
      <div class="wb-summary-score">${summary.score.toLocaleString()} <span>points</span></div>

      ${
        postcardUrl
          ? `<div class="wb-postcard-frame wb-summary-postcard"><img src="${postcardUrl}" alt="Valley Postcard"></div>`
          : ''
      }

      <div class="wb-summary-stats">
        <div><b>${summary.stats.tilesPlaced}</b><span>Tiles Placed</span></div>
        <div><b>${summary.stats.perfectPlacements}</b><span>Perfects</span></div>
        <div><b>${summary.stats.maxStreak}</b><span>Best Streak</span></div>
        <div><b>${summary.stats.questsCompleted}</b><span>Quests Done</span></div>
        <div><b>${summary.stats.regionsClosed}</b><span>Regions Sealed</span></div>
        <div><b>${Math.max(summary.stats.longestRail, summary.stats.longestRiver)}</b><span>Longest Route</span></div>
      </div>

      ${
        grantInfo?.newlyUnlockedSeasons?.length
          ? `<div class="wb-unlock-banner">🎉 Unlocked Season: ${grantInfo.newlyUnlockedSeasons.map((s) => `${SEASONS[s].icon} ${SEASONS[s].name}`).join(', ')}!</div>`
          : ''
      }
      ${
        grantInfo?.newlyEarnedAchievements?.length
          ? `<div class="wb-unlock-banner">🏅 New Badges: ${grantInfo.newlyEarnedAchievements
              .map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.name)
              .filter(Boolean)
              .join(', ')}</div>`
          : ''
      }

      <div class="wb-modal-actions">
        ${postcardUrl ? `<a class="wb-btn wb-btn-primary" href="${postcardUrl}" download="willowbend-${esc(run.seed)}.png">⬇ Save Postcard</a>` : ''}
        <button class="wb-btn wb-btn-secondary" data-action="copy-share">📋 Share Result</button>
        <button class="wb-btn wb-btn-accent" data-action="play-again">↻ New Valley</button>
        <button class="wb-btn wb-btn-secondary" data-action="back-title">${season.icon} Title Screen</button>
      </div>
    </div>`;
}

export function renderGuideModal(modalEl, profile) {
  modalEl.hidden = false;
  modalEl.innerHTML = `
    <div class="wb-modal-card wb-guide-modal">
      <div class="wb-modal-head">
        <h2>Willowbend Field Guide & Badges</h2>
        <button class="wb-close-btn" data-action="close-modal">×</button>
      </div>
      <div class="wb-guide-body">
        <div class="wb-guide-grid">
          <section>
            <h3>Controls</h3>
            <ul>
              <li><b>Click / Tap twice</b>: Place tile on any highlighted hex</li>
              <li><b>Right-Click / R / Space / E</b>: Rotate clockwise (<b>Q</b> counter-clockwise)</li>
              <li><b>Drag / Middle-drag</b>: Pan camera · <b>Scroll / Pinch</b>: Zoom</li>
              <li><b>H or S</b>: Pocket or swap tile with your Satchel</li>
              <li><b>Z</b>: Undo last placement · <b>C</b>: Center valley</li>
            </ul>
          </section>
          <section>
            <h3>Rules & Mastery</h3>
            <ul>
              <li><b>Strict Edges</b>: Rivers & Railways must connect seamlessly (unless you find <em>Bridgewright's Timber</em>!).</li>
              <li><b>Living Networks</b>: Connect 3+ River tiles to launch drifting boats, or 3+ Railway tiles for steam trains!</li>
              <li><b>Perfect Streaks</b>: Match every neighboring edge (min 2) to build a Streak multiplier.</li>
              <li><b>Sixfold Harmony</b>: Surround all 6 edges cleanly to earn +80 pts and +1 Bonus Tile!</li>
              <li><b>Sealed Regions</b>: Close off all open edges of a biome (size 3+) for huge bonus points.</li>
            </ul>
          </section>
        </div>

        <h3>Valley Badges (${profile.achievements.length}/${ACHIEVEMENTS.length})</h3>
        <div class="wb-badges-grid">
          ${ACHIEVEMENTS.map((a) => {
            const got = profile.achievements.includes(a.id);
            return `
              <div class="wb-badge-card ${got ? 'is-earned' : ''}">
                <span>${got ? a.icon : '🔒'}</span>
                <div>
                  <strong>${esc(a.name)}</strong>
                  <small>${esc(a.desc)}</small>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>
    </div>`;
}
