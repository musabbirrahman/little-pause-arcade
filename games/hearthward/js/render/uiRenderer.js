// Clean, readable DOM UI renderers for Title, Setup, Map, Battle Sidebar/Hand, Piles, Options, Codex, Summary

import { getTodayDateKey, makeDailySeed, SeededRNG } from '../rng.js';
import { WARDENS, WARDEN_ORDER, isWardenUnlocked } from '../data/wardens.js';
import {
  CARD_DEFS,
  ALL_CARD_IDS,
  getCardCost,
  getCardDisplayName,
  describeCard,
} from '../data/cards.js';
import { CHARM_DEFS, ALL_CHARM_IDS } from '../data/charms.js';
import { ENEMY_DEFS } from '../data/enemies.js';
import { ACHIEVEMENTS, getDailyMutator } from '../data/events.js';
import { NODE_INFO, getAvailableNodeIds } from '../engine/mapgen.js';
import {
  getFlowTier,
  getFlowMultiplier,
  getSignatureThreshold,
  getThreatSummary,
} from '../engine/combat.js';
import { RUN_BLESSINGS } from '../engine/run.js';

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));
}

const ARCHETYPE_COLORS = {
  steel: '#4e5d6c',
  gale: '#357463',
  ember: '#b4552d',
  root: '#5c7542',
  tactic: '#6e5a8c',
};

const ARCHETYPE_ICONS = {
  steel: '⚔️',
  gale: '🌬️',
  ember: '🔥',
  root: '🌿',
  tactic: '✨',
};

function highlightKeywords(escapedDesc) {
  const words = [
    'Push',
    'Pull',
    'Burn',
    'Stun',
    'Root',
    'Shield',
    'Flow',
    'Exhaust',
    'Energy',
    'Boulder',
    'Bramble',
    'Forest',
    'Fire',
    'Valley Flame',
    'Free Steps?',
  ];
  const re = new RegExp(`\\b(${words.join('|')})\\b`, 'g');
  return escapedDesc.replace(re, '<b class="hw-kw">$1</b>');
}

export function renderCardHTML(
  card,
  ctx = null,
  { clickable = true, selected = false, unplayable = false, noTargets = false, indexAttr = '' } = {}
) {
  const def = CARD_DEFS[card.id];
  const cost = getCardCost(card, ctx);
  const name = getCardDisplayName(card);
  const descHtml = highlightKeywords(esc(describeCard(card, ctx)));
  const archColor = ARCHETYPE_COLORS[def.archetype] || '#4a554e';
  const archIcon = ARCHETYPE_ICONS[def.archetype] || '✨';
  const cls = [
    'hw-card',
    `rarity-${def.rarity}`,
    card.upgraded ? 'is-upgraded' : '',
    selected ? 'is-selected' : '',
    unplayable ? 'is-unplayable' : '',
    noTargets ? 'is-notargets' : '',
    clickable ? 'is-clickable' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `
    <div class="${cls}" ${indexAttr} role="button" tabindex="${clickable ? '0' : '-1'}">
      <div class="hw-card-top" style="background:${archColor}">
        <span class="hw-card-cost">${cost}</span>
        <span class="hw-card-arch">${archIcon} ${esc(def.archetype)}</span>
      </div>
      <div class="hw-card-body">
        <div class="hw-card-name">${esc(name)}</div>
        <div class="hw-card-desc">${descHtml}</div>
        ${noTargets ? '<div class="hw-card-notarget">No targets in range</div>' : ''}
        <div class="hw-card-tags">${def.tags.slice(0, 3).map((t) => `<span>${esc(t)}</span>`).join('')}</div>
      </div>
    </div>
  `;
}

export function renderRunTopBar(run, { showMapBack = false } = {}) {
  const w = WARDENS[run.wardenId];
  const charmsHtml = (run.charms || [])
    .map((cid) => {
      const ch = CHARM_DEFS[cid];
      return ch ? `<span class="hw-charm-pill" title="${esc(ch.name)}: ${esc(ch.desc)}">${ch.icon}</span>` : '';
    })
    .join('');

  return `
    <header class="hw-topbar">
      <div class="hw-topbar-left">
        <span class="hw-pill hw-pill-warden" style="--wcol:${w.color}">${esc(w.name)}</span>
        <span class="hw-pill">❤️ ${run.hp}/${run.maxHp}</span>
        <span class="hw-pill">🔥 Flame ${run.valleyFlame}/${run.maxValleyFlame}</span>
        <span class="hw-pill">🪙 ${run.shards}</span>
        <span class="hw-pill hw-pill-muted">Act ${run.act}/3${run.mode === 'cozy' ? ' · Cozy' : ''}${run.blightLevel ? ` · Blight ${run.blightLevel}` : ''}</span>
      </div>
      <div class="hw-topbar-right">
        <div class="hw-charm-strip">${charmsHtml}</div>
        <button class="hw-btn-sm" data-action="open-deck">🃏 Deck (${run.deck.length})</button>
        <button class="hw-btn-sm" data-action="open-options">⚙️ Options</button>
        ${showMapBack ? '<button class="hw-btn-sm" data-action="quit-to-title">🏠 Title</button>' : ''}
      </div>
    </header>
  `;
}

export function renderTitleScreen(container, profile, activeRun) {
  const todayKey = getTodayDateKey();
  const dailySeed = makeDailySeed(todayKey);
  const dailyMut = getDailyMutator(new SeededRNG(dailySeed));
  const dailyDone = Boolean(profile.daily?.completedDates?.[todayKey]);
  const sfxOn = profile.settings?.sfxEnabled ?? !profile.muted;

  container.innerHTML = `
    <div class="hw-screen hw-title-screen">
      <div class="hw-title-hero">
        <div class="hw-title-badge">TACTICAL GRID DECKBUILDER ROGUELIKE</div>
        <h1 class="hw-title-logo">HEARTHWARD</h1>
        <p class="hw-title-sub">Protect the Valley Hearths across three changing seasons. Knock enemies into rivers and brambles, build Flow chains, and master 36+ tactical cards.</p>

        <div class="hw-title-actions">
          ${
            activeRun
              ? `<button class="hw-btn hw-btn-primary hw-btn-lg" data-action="continue-run">
                   ▶ Continue Run <small>(Act ${activeRun.act} · ${esc(WARDENS[activeRun.wardenId].name)} · ${activeRun.hp}/${activeRun.maxHp} HP)</small>
                 </button>`
              : ''
          }
          <button class="hw-btn ${activeRun ? 'hw-btn-secondary' : 'hw-btn-primary'} hw-btn-lg" data-action="new-run">
            ⚔️ New Expedition
          </button>
          <button class="hw-btn hw-btn-accent hw-btn-lg" data-action="start-daily">
            📅 Daily Seed (${esc(todayKey)}) ${dailyDone ? '✓ Cleared' : ''}
            <small>${dailyMut.icon} ${esc(dailyMut.name)} · Streak: ${profile.daily?.streak || 0}</small>
          </button>
        </div>

        <div class="hw-title-footer-btns">
          <button class="hw-btn-sm" data-action="open-codex">📖 Warden's Codex (${profile.achievements.length}/${ACHIEVEMENTS.length})</button>
          <button class="hw-btn-sm" data-action="open-options">⚙️ Options</button>
          <button class="hw-btn-sm" data-action="open-help">❓ How to Play</button>
          <button class="hw-btn-sm" data-action="toggle-mute">${sfxOn ? '🔊 Sound On' : '🔇 Sound Off'}</button>
        </div>
      </div>

      <div class="hw-title-meta">
        <span>Mastery XP: <b>${profile.masteryXp}</b></span>
        <span>Runs Won: <b>${profile.runsWon}/${profile.runsPlayed}</b></span>
        <span>Highest Blight: <b>${profile.highestBlightUnlocked}/10</b></span>
      </div>
    </div>
  `;
}

export function renderSetupScreen(container, profile, selectedWardenId, selectedBlight, customSeed, selectedMode = 'standard', selectedBlessings = []) {
  const wardenCards = WARDEN_ORDER.map((id) => {
    const w = WARDENS[id];
    const unlocked = isWardenUnlocked(id, profile);
    const active = id === selectedWardenId;
    const starterCharm = CHARM_DEFS[w.starterCharm];
    return `
      <div class="hw-warden-card ${active ? 'is-selected' : ''} ${unlocked ? '' : 'is-locked'}"
           ${unlocked ? `data-select-warden="${id}"` : ''}>
        <div class="hw-warden-head" style="background:${w.color}">
          <strong>${esc(w.name)}</strong>
          <span>${esc(w.title)}</span>
        </div>
        <div class="hw-warden-body">
          <div class="hw-warden-stats">❤️ ${w.maxHp} HP · ⚡ ${w.baseEnergy} Energy · ${esc(w.archetype)}</div>
          <p><b>Passive — ${esc(w.passiveName)}:</b> ${esc(w.passiveDesc)}</p>
          <p><b>Art — ${esc(w.signatureName)}:</b> ${esc(w.signatureDesc)}</p>
          ${starterCharm ? `<div class="hw-warden-charm">${starterCharm.icon} Starts with <b>${esc(starterCharm.name)}</b></div>` : ''}
          ${unlocked ? '' : `<div class="hw-lock-note">🔒 ${esc(w.unlockText)}</div>`}
        </div>
      </div>
    `;
  }).join('');

  const blessingsHtml = RUN_BLESSINGS.map((b) => {
    const on = selectedBlessings.includes(b.id);
    return `
      <button class="hw-blessing-btn ${on ? 'is-active' : ''}" data-toggle-blessing="${b.id}" type="button">
        <span>${b.icon} <b>${esc(b.name)}</b></span>
        <small>${esc(b.desc)}</small>
      </button>
    `;
  }).join('');

  container.innerHTML = `
    <div class="hw-screen hw-setup-screen">
      <div class="hw-screen-header">
        <button class="hw-btn-sm" data-action="back-title">← Back</button>
        <h2>Prepare Expedition</h2>
        <span class="hw-pill">Mastery XP: ${profile.masteryXp}</span>
      </div>

      <div class="hw-warden-grid">${wardenCards}</div>

      <div class="hw-setup-options">
        <div class="hw-setup-box">
          <label>Play Mode</label>
          <div class="hw-mode-row">
            <button class="hw-mode-btn ${selectedMode === 'cozy' ? 'is-active' : ''}" data-select-mode="cozy" type="button">
              <b>🌿 Cozy Explorer</b>
              <small>+4 HP, +2 Flame, 2 Steps & 2 Resets</small>
            </button>
            <button class="hw-mode-btn ${selectedMode === 'standard' ? 'is-active' : ''}" data-select-mode="standard" type="button">
              <b>⚔️ Standard Warden</b>
              <small>Balanced tactical challenge</small>
            </button>
          </div>
        </div>

        <div class="hw-setup-box">
          <label>Blight Level (Ascension): <b>${selectedBlight}</b> / ${profile.highestBlightUnlocked}</label>
          <div class="hw-blight-row">
            <button class="hw-btn-sm" data-action="blight-down" ${selectedBlight <= 0 ? 'disabled' : ''}>−</button>
            <span>${selectedBlight === 0 ? 'No Blight' : `Blight ${selectedBlight} (+${selectedBlight * 15}% Score)`}</span>
            <button class="hw-btn-sm" data-action="blight-up" ${selectedBlight >= profile.highestBlightUnlocked ? 'disabled' : ''}>+</button>
          </div>
          <label for="hw-seed-input" style="margin-top:8px">Custom Seed (optional)</label>
          <input id="hw-seed-input" class="hw-input" type="text" value="${esc(customSeed)}" placeholder="Random seed" />
        </div>
      </div>

      <div class="hw-setup-box hw-blessings-box">
        <label>Optional Run Boosters ("Valley Blessings")</label>
        <div class="hw-blessings-grid">${blessingsHtml}</div>
      </div>

      <div class="hw-setup-start">
        <button class="hw-btn hw-btn-primary hw-btn-lg" data-action="begin-run">Begin Expedition →</button>
      </div>
    </div>
  `;
}

export function renderMapScreen(container, run) {
  const availIds = new Set(getAvailableNodeIds(run.map));
  const theme = run.map.theme;

  const colX = [20, 50, 80];
  const rowY = [88, 72, 56, 40, 24, 9];
  const lines = [];
  for (const row of run.map.rows) {
    for (const node of row) {
      const x1 = colX[node.col];
      const y1 = rowY[node.row];
      for (const nid of node.next) {
        for (const r2 of run.map.rows) {
          const t = r2.find((x) => x.id === nid);
          if (t) {
            const x2 = colX[t.col];
            const y2 = rowY[t.row];
            const activeEdge = availIds.has(t.id) && node.id === run.map.currentNodeId;
            lines.push(`<line x1="${x1}%" y1="${y1}%" x2="${x2}%" y2="${y2}%" class="hw-map-line ${activeEdge ? 'is-active' : ''}" />`);
          }
        }
      }
    }
  }

  const nodesHtml = run.map.rows
    .flat()
    .map((node) => {
      const info = NODE_INFO[node.type];
      const isAvail = availIds.has(node.id);
      const isCurrent = node.id === run.map.currentNodeId;
      const isDone = node.completed;
      const cls = [
        'hw-map-node',
        isAvail ? 'is-available' : '',
        isCurrent ? 'is-current' : '',
        isDone ? 'is-done' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `
        <button class="${cls}"
          style="left:${colX[node.col]}%; top:${rowY[node.row]}%"
          ${isAvail ? `data-enter-node="${node.id}"` : 'disabled'}
          title="${esc(info.label)}: ${esc(info.desc)}">
          <span class="hw-node-icon">${info.icon}</span>
          <span class="hw-node-label">${esc(info.label)}</span>
        </button>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="hw-screen hw-map-screen">
      ${renderRunTopBar(run, { showMapBack: true })}
      <div class="hw-map-banner" style="background:linear-gradient(120deg, ${theme.skyTop}, ${theme.skyBottom})">
        <div>
          <div class="hw-map-eyebrow">${esc(theme.subtitle)}</div>
          <h2>${esc(theme.name)}</h2>
        </div>
        ${run.mutator ? `<div class="hw-mutator-chip">${run.mutator.icon} <b>${esc(run.mutator.name)}:</b> ${esc(run.mutator.desc)}</div>` : ''}
      </div>

      <div class="hw-map-canvas-area">
        <svg class="hw-map-svg" viewBox="0 0 100 100" preserveAspectRatio="none">${lines.join('')}</svg>
        ${nodesHtml}
      </div>
    </div>
  `;
}

export function renderBattleShell(container) {
  container.innerHTML = `
    <div class="hw-screen hw-battle-screen">
      <div id="hw-battle-hud"></div>
      <div class="hw-battle-main">
        <div id="hw-board-wrap" class="hw-board-wrap">
          <canvas id="hw-board-canvas"></canvas>
          <div id="hw-tutorial-tip" class="hw-tutorial-tip" hidden></div>
          <div id="hw-touch-confirm" class="hw-touch-confirm" hidden></div>
        </div>
        <aside id="hw-side-panel" class="hw-side-panel"></aside>
      </div>
      <div id="hw-hand-tray" class="hw-hand-tray"></div>
    </div>
  `;
}

export function updateBattleHUD(hudEl, run, battle, settings, { preview }) {
  const speedLabel = settings.animSpeed === 'instant' ? '⚡ Instant' : settings.animSpeed === 'fast' ? '⏩ 2×' : '▶ 1×';
  const sfxOn = settings.sfxEnabled ?? true;
  const charmsHtml = (run.charms || [])
    .map((cid) => {
      const ch = CHARM_DEFS[cid];
      return ch ? `<span class="hw-charm-pill" title="${esc(ch.name)}: ${esc(ch.desc)}">${ch.icon}</span>` : '';
    })
    .join('');

  hudEl.innerHTML = `
    <div class="hw-bhud">
      <div class="hw-bhud-group">
        <span class="hw-pill">Act ${battle.act} · Turn ${battle.turn}/${battle.maxWaves}</span>
        <span class="hw-pill">❤️ ${battle.warden.hp}/${battle.warden.maxHp}${battle.warden.shield ? ` (+${battle.warden.shield}🛡️)` : ''}</span>
        <span class="hw-pill">🔥 Flame ${run.valleyFlame}/${run.maxValleyFlame}</span>
        <div class="hw-charm-strip">${charmsHtml}</div>
      </div>
      <div class="hw-bhud-group">
        <button class="hw-btn-sm" data-action="cycle-speed" title="Toggle animation speed">${speedLabel}</button>
        <button class="hw-btn-sm" data-action="toggle-mute" title="Toggle sound effects">${sfxOn ? '🔊' : '🔇'}</button>
        <button class="hw-btn-sm" data-action="open-options" title="Options">⚙️</button>
        <button class="hw-btn-sm" data-action="open-help" title="Tactical Guide">❓</button>
        <button class="hw-btn-sm" data-action="quit-to-title" title="Return to Title (progress auto-saved)">🏠</button>
      </div>
    </div>
    ${
      preview?.hearthRisk
        ? '<div class="hw-warning-strip">⚠️ Warning: Previewed action pushes a foe into a Hearth!</div>'
        : ''
    }
  `;
}

export function updateSidePanel(el, battle, hoverTile, preview, { isAnimating }) {
  if (!el) return;
  const tier = getFlowTier(battle.flow);
  const mult = getFlowMultiplier(battle.flow);
  const sigMax = getSignatureThreshold(battle);
  const sigReady = battle.sigCharge >= sigMax;
  const wDef = WARDENS[battle.warden.id];
  const sundialLeft = battle.sundialCharges ?? (battle.sundialUsed ? 0 : 1);

  // Flow progress pips
  const nextThreshold = tier === 0 ? 1 : tier === 1 ? 3 : tier === 2 ? 5 : 5;
  const flowHint = tier === 3 ? 'MAX FLOW!' : `${battle.flow}/${nextThreshold} to next`;

  let infoCardHtml = '';
  if (preview) {
    const kills = preview.unitDeltas.filter((d) => d.ko).length;
    const drowns = preview.unitDeltas.filter((d) => d.drowned).length;
    infoCardHtml = `
      <div class="hw-side-card hw-preview-box">
        <div class="hw-side-title">🎯 Action Preview</div>
        <div class="hw-side-line">${preview.unitDeltas.length} unit(s) affected · ${preview.collisions.length} collision(s)</div>
        <div class="hw-preview-tags">
          ${kills ? `<span class="hw-tag-good">${kills} KO!</span>` : ''}
          ${drowns ? `<span class="hw-tag-good">${drowns} Drowned!</span>` : ''}
          ${preview.flowDelta > 0 ? `<span class="hw-tag-flow">+${preview.flowDelta} Flow</span>` : ''}
          ${preview.shieldDelta > 0 ? `<span class="hw-tag-shield">+${preview.shieldDelta} Shield</span>` : ''}
        </div>
      </div>
    `;
  } else if (hoverTile) {
    const enemy = battle.enemies.find((e) => e.hp > 0 && e.x === hoverTile.x && e.y === hoverTile.y);
    if (enemy) {
      const def = ENEMY_DEFS[enemy.id];
      infoCardHtml = `
        <div class="hw-side-card">
          <div class="hw-side-title">${esc(enemy.name)} (${enemy.hp}/${enemy.maxHp} HP)</div>
          <div class="hw-side-line">${enemy.armored && !enemy.armorBroken ? '🛡️ Armored (−1 direct hit, broken by collisions) · ' : ''}${esc(def?.desc || '')}</div>
          ${enemy.intent ? `<div class="hw-tag-warn">Intent: ${esc(enemy.intent.label)}</div>` : ''}
        </div>
      `;
    } else {
      const tile = battle.grid[hoverTile.y][hoverTile.x];
      const tileDesc = {
        grass: 'Meadow — Safe footing.',
        forest: 'Forest — Ignites and spreads fire to adjacent forests.',
        highground: 'Ridge — Elevated ground (+2 Shield with Moss Cloak).',
        water: 'Deep Water — Drowns non-flying foes pushed in (+1 Flow)!',
        boulder: 'Boulder — Blocks lines; collisions deal +2 damage & crack it.',
        bramble: 'Bramble — Deals 2 damage on entry (+1 Flow when pushed in).',
        fire: 'Wildfire — Deals 2 damage & applies 2 Burn on entry.',
        hearth: 'Village Hearth — Guard this! Losing all Hearths ends the run.',
      }[tile.type];
      infoCardHtml = `
        <div class="hw-side-card">
          <div class="hw-side-title">Tile (${hoverTile.x + 1}, ${hoverTile.y + 1})</div>
          <div class="hw-side-line">${esc(tileDesc || '')}</div>
        </div>
      `;
    }
  } else {
    const threats = getThreatSummary(battle);
    const threatItems = threats.length
      ? threats
          .map((t) => {
            const targetTag = t.hitsHearth ? '🔥 Hearth!' : t.hitsWarden ? '🛡️ You' : 'Empty';
            const cls = t.hitsHearth ? 'is-danger' : t.hitsWarden ? 'is-warn' : '';
            return `<div class="hw-threat-row ${cls}"><span>#${t.order} ${esc(t.enemyName)}</span><b>${t.dmg} → ${targetTag}</b></div>`;
          })
          .join('')
      : '<div class="hw-tag-good">All Hearths safe this turn! ✓</div>';

    infoCardHtml = `
      <div class="hw-side-card">
        <div class="hw-side-title">⚠️ Incoming Threats</div>
        <div class="hw-threat-list">${threatItems}</div>
      </div>
    `;
  }

  el.innerHTML = `
    <div class="hw-side-card hw-resources-card">
      <div class="hw-res-row">
        <div class="hw-energy-orb" title="Energy available this turn">⚡ ${battle.energy}/${battle.maxEnergy}</div>
        <div class="hw-step-pill" title="Click a green 👣 tile beside you">👣 ${battle.stepsLeft} Step${battle.stepsLeft === 1 ? '' : 's'}</div>
      </div>
      <div class="hw-flow-box tier-${tier}">
        <div class="hw-flow-head"><span>✨ Flow <b>×${mult.toFixed(2).replace(/\.00$/, '.0')}</b></span><small>${flowHint}</small></div>
        <div class="hw-flow-pips">
          ${[1, 2, 3, 4, 5].map((n) => `<i class="${battle.flow >= n ? 'is-lit' : ''}"></i>`).join('')}
        </div>
      </div>
      <button class="hw-sig-btn ${sigReady ? 'is-ready' : ''}" data-action="use-signature" ${!sigReady || isAnimating ? 'disabled' : ''} title="${esc(wDef.signatureDesc)}">
        🌟 ${esc(wDef.signatureName)} (${battle.sigCharge}/${sigMax})
      </button>
    </div>

    ${infoCardHtml}

    <div class="hw-side-card hw-terrain-key">
      <div class="hw-side-title">🗺️ Terrain Combos</div>
      <div class="hw-key-grid">
        <span>🌊 Water: Drowns foes</span>
        <span>🪨 Boulder: +2 Collide</span>
        <span>🌿 Bramble: 2 Dmg</span>
        <span>🔥+🌊 Steam: Stuns</span>
      </div>
    </div>

    <div class="hw-turn-controls">
      <button class="hw-btn hw-btn-secondary hw-ctrl-btn" data-action="sundial-reset" ${sundialLeft <= 0 || isAnimating ? 'disabled' : ''} title="Rewind to turn start (Z)">
        ⏳ Reset (${sundialLeft})
      </button>
      <button class="hw-btn hw-btn-primary hw-ctrl-btn" data-action="end-turn" ${isAnimating ? 'disabled' : ''} title="Finish turn (Space)">
        End Turn ⏭
      </button>
    </div>
  `;
}

export function updateHandTray(trayEl, battle, { selectedCardIdx, isAnimating, validTargetsMap = {} }) {
  const ctx = { flowTier: getFlowTier(battle.flow) };
  const selectedCard = selectedCardIdx !== null ? battle.hand[selectedCardIdx] : null;

  const cardsHtml = battle.hand
    .map((card, idx) => {
      const cost = getCardCost(card, ctx);
      const hasTargets = (validTargetsMap[idx]?.length ?? 1) > 0;
      const unplayable = cost > battle.energy || isAnimating;
      return renderCardHTML(card, ctx, {
        clickable: !isAnimating,
        selected: idx === selectedCardIdx,
        unplayable,
        noTargets: !unplayable && !hasTargets,
        indexAttr: `data-hand-idx="${idx}"`,
      });
    })
    .join('');

  const bannerHtml = selectedCard
    ? `<div class="hw-select-banner">
         <span><b>${esc(getCardDisplayName(selectedCard))}</b> selected — ${
           CARD_DEFS[selectedCard.id].targetType === 'self'
             ? 'click Confirm or the card again to cast'
             : 'hover a highlighted tile to preview, click to cast'
         }</span>
         <button class="hw-btn-sm" data-action="cancel-card">Cancel (Esc)</button>
       </div>`
    : '';

  trayEl.innerHTML = `
    ${bannerHtml}
    <div class="hw-hand-row">
      <button class="hw-pile-btn" data-action="open-draw-pile" title="View remaining Draw Pile">
        🃏<span>Draw</span><b>${battle.drawPile.length}</b>
      </button>
      <div class="hw-hand-scroll">
        ${cardsHtml || '<div class="hw-empty-hand">No cards in hand — press End Turn ⏭</div>'}
      </div>
      <button class="hw-pile-btn" data-action="open-discard-pile" title="View Discard Pile">
        ♻️<span>Discard</span><b>${battle.discardPile.length}</b>
      </button>
    </div>
  `;
}

export function renderOptionsModal(modalEl, settings) {
  const toggleRow = (key, label, desc, checked) => `
    <label class="hw-opt-row">
      <div><b>${label}</b><small>${desc}</small></div>
      <input type="checkbox" data-setting-toggle="${key}" ${checked ? 'checked' : ''}>
    </label>
  `;

  modalEl.innerHTML = `
    <div class="hw-modal-card">
      <div class="hw-modal-head">
        <h3>⚙️ Gameplay & UI Options</h3>
        <button class="hw-btn-sm" data-action="close-modal">✕ Close</button>
      </div>
      <div class="hw-modal-body hw-options-body">
        <div class="hw-opt-row">
          <div><b>Animation Speed</b><small>Speed up card & enemy turn animations</small></div>
          <div class="hw-speed-pills">
            <button class="hw-btn-sm ${settings.animSpeed === 'normal' ? 'is-on' : ''}" data-set-speed="normal">1× Normal</button>
            <button class="hw-btn-sm ${settings.animSpeed === 'fast' ? 'is-on' : ''}" data-set-speed="fast">2× Fast</button>
            <button class="hw-btn-sm ${settings.animSpeed === 'instant' ? 'is-on' : ''}" data-set-speed="instant">⚡ Instant</button>
          </div>
        </div>
        ${toggleRow('quickCastSelf', 'Quick-Cast Self Cards', 'Cast Iron Guard / Tactician cards in 1 click on desktop', settings.quickCastSelf)}
        ${toggleRow('showIntentArrows', 'Enemy Intent Arrows & Damage Badges', 'Draw directional arrows and damage warnings on the board', settings.showIntentArrows)}
        ${toggleRow('showTerrainHints', 'Terrain Hint Icons & Step Footprints', 'Show subtle 🌊/🌿/⛰ and 👣 icons on tactical tiles', settings.showTerrainHints)}
        ${toggleRow('screenShake', 'Impact Screen Shake', 'Subtle camera shake on collisions and explosions', settings.screenShake)}
        ${toggleRow('sfxEnabled', 'Sound Effects', 'Tactile chimes, splashes, and collision audio', settings.sfxEnabled)}
        ${toggleRow('ambienceEnabled', 'Cozy Valley Ambience', 'Gentle procedural breeze and soft harp chimes', settings.ambienceEnabled)}
        <div class="hw-opt-footer">
          <button class="hw-btn-sm" data-action="reset-tutorial">🔄 Show First-Turn Tips Again</button>
        </div>
      </div>
    </div>
  `;
  modalEl.hidden = false;
}

export function renderPileModal(modalEl, title, cards) {
  const sorted = cards.slice().sort((a, b) => CARD_DEFS[a.id].name.localeCompare(CARD_DEFS[b.id].name));
  const cardsHtml = sorted.length
    ? sorted.map((c) => renderCardHTML(c, null, { clickable: false })).join('')
    : '<p class="hw-sub-note">This pile is currently empty.</p>';
  modalEl.innerHTML = `
    <div class="hw-modal-card">
      <div class="hw-modal-head">
        <h3>${esc(title)} (${cards.length})</h3>
        <button class="hw-btn-sm" data-action="close-modal">✕ Close</button>
      </div>
      <div class="hw-modal-body hw-deck-grid">${cardsHtml}</div>
    </div>
  `;
  modalEl.hidden = false;
}

export function renderRewardScreen(container, run) {
  const rw = run.pendingReward;
  const cardsHtml = rw.cardChoices
    .map((c, idx) => renderCardHTML(c, null, { clickable: !rw.cardPicked, indexAttr: `data-pick-reward="${idx}"` }))
    .join('');
  const charm = rw.charmReward ? CHARM_DEFS[rw.charmReward] : null;

  container.innerHTML = `
    <div class="hw-screen hw-sub-screen">
      ${renderRunTopBar(run)}
      <div class="hw-panel">
        <h2>✨ Victory!</h2>
        <div class="hw-reward-stats">
          <span class="hw-pill">🪙 +${rw.shardsEarned} Sun-Shards</span>
          ${charm ? `<span class="hw-pill">${charm.icon} Found Charm: <b>${esc(charm.name)}</b> — ${esc(charm.desc)}</span>` : ''}
        </div>
        ${
          rw.cardPicked
            ? '<p class="hw-sub-note">Card added to your deck!</p>'
            : `<h3>Choose 1 Card to Add to Your Deck</h3>
               <div class="hw-card-choices">${cardsHtml}</div>
               <button class="hw-btn-sm" data-action="skip-reward">Skip Card (+5 Sun-Shards)</button>`
        }
        <div class="hw-panel-actions">
          <button class="hw-btn hw-btn-primary hw-btn-lg" data-action="continue-map">
            ${rw.isBossReward && run.act < 3 ? `Advance to Act ${run.act + 1} →` : 'Return to Trail Map →'}
          </button>
        </div>
      </div>
    </div>
  `;
}

export function renderShopScreen(container, run, removeMode = false) {
  const shop = run.pendingShop;
  const cardsHtml = shop.cards
    .map((item, idx) => `
      <div class="hw-shop-slot ${item.sold ? 'is-sold' : ''}">
        ${renderCardHTML(item.card, null, { clickable: !item.sold && run.shards >= item.price, indexAttr: `data-buy-card="${idx}"` })}
        <div class="hw-price-tag">${item.sold ? 'SOLD' : `🪙 ${item.price}`}</div>
      </div>
    `)
    .join('');

  const charmsHtml = shop.charms
    .map((item, idx) => {
      const ch = CHARM_DEFS[item.charmId];
      const canBuy = !item.sold && run.shards >= item.price;
      return `
        <button class="hw-shop-charm ${item.sold ? 'is-sold' : ''}" ${canBuy ? `data-buy-charm="${idx}"` : 'disabled'}>
          <span class="hw-charm-ico">${ch.icon}</span>
          <div>
            <b>${esc(ch.name)}</b>
            <small>${esc(ch.desc)}</small>
          </div>
          <span class="hw-price-tag">${item.sold ? 'SOLD' : `🪙 ${item.price}`}</span>
        </button>
      `;
    })
    .join('');

  const deckRemoveHtml = removeMode
    ? `<div class="hw-remove-picker">
         <h3>Pick a Card to Remove from Deck (🪙 ${shop.removeCost})</h3>
         <div class="hw-card-choices small">
           ${run.deck.map((c) => renderCardHTML(c, null, { clickable: true, indexAttr: `data-remove-uid="${c.uid}"` })).join('')}
         </div>
         <button class="hw-btn-sm" data-action="cancel-remove">Cancel</button>
       </div>`
    : '';

  container.innerHTML = `
    <div class="hw-screen hw-sub-screen">
      ${renderRunTopBar(run)}
      <div class="hw-panel">
        <h2>🛒 The Peddler's Cart</h2>
        <p class="hw-sub-note">Spend your Sun-Shards wisely before the trail grows steeper.</p>
        ${deckRemoveHtml}
        <div class="hw-shop-grid">${cardsHtml}</div>
        <div class="hw-shop-charms">${charmsHtml}</div>
        <div class="hw-shop-services">
          <button class="hw-btn hw-btn-secondary" data-action="shop-heal" ${shop.healedUsed || run.shards < shop.healCost ? 'disabled' : ''}>
            🍵 Herbal Tonic (+8 HP) · 🪙 ${shop.healCost}
          </button>
          <button class="hw-btn hw-btn-secondary" data-action="shop-remove" ${shop.removedUsed || run.shards < shop.removeCost || run.deck.length <= 5 ? 'disabled' : ''}>
            ✂️ Thin Deck (Remove 1 Card) · 🪙 ${shop.removeCost}
          </button>
        </div>
        <div class="hw-panel-actions">
          <button class="hw-btn hw-btn-primary" data-action="leave-subscreen">Continue Trail →</button>
        </div>
      </div>
    </div>
  `;
}

export function renderCampfireScreen(container, run, honeMode = false) {
  const unupgraded = run.deck.filter((c) => !c.upgraded);
  const healAmt = Math.max(6, Math.round(run.maxHp * 0.35));

  container.innerHTML = `
    <div class="hw-screen hw-sub-screen">
      ${renderRunTopBar(run)}
      <div class="hw-panel">
        <h2>🏕️ Woodland Campfire</h2>
        <p class="hw-sub-note">Crackling cedar logs offer a rare moment of warmth.</p>
        ${
          honeMode
            ? `<h3>Choose a Card to Hone (+)</h3>
               <div class="hw-card-choices small">
                 ${unupgraded.map((c) => renderCardHTML(c, null, { clickable: true, indexAttr: `data-hone-uid="${c.uid}"` })).join('')}
               </div>
               <button class="hw-btn-sm" data-action="cancel-hone">← Back</button>`
            : `<div class="hw-camp-choices">
                 <button class="hw-camp-btn" data-action="camp-rest">
                   <span>🛌 Rest by the Fire</span>
                   <small>Recover +${healAmt} HP (${run.hp}/${run.maxHp})</small>
                 </button>
                 <button class="hw-camp-btn" data-action="camp-hone-mode" ${unupgraded.length === 0 ? 'disabled' : ''}>
                   <span>⚒️ Hone a Card</span>
                   <small>Upgrade any card in your deck (${unupgraded.length} eligible)</small>
                 </button>
                 <button class="hw-camp-btn" data-action="camp-stoke">
                   <span>🔥 Stoke Valley Flame</span>
                   <small>Restore +2 Valley Flame & +2 HP</small>
                 </button>
               </div>`
        }
      </div>
    </div>
  `;
}

export function renderEventScreen(container, run, eventResultMsg = null) {
  const ev = run.pendingEvent;
  container.innerHTML = `
    <div class="hw-screen hw-sub-screen">
      ${renderRunTopBar(run)}
      <div class="hw-panel hw-event-panel">
        <div class="hw-event-icon">${ev.icon}</div>
        <h2>${esc(ev.title)}</h2>
        <p class="hw-event-text">${esc(ev.text)}</p>
        ${
          eventResultMsg
            ? `<div class="hw-event-result">${esc(eventResultMsg)}</div>
               <button class="hw-btn hw-btn-primary" data-action="continue-map">Continue Trail →</button>`
            : `<div class="hw-event-choices">
                 ${ev.choices
                   .map((c) => {
                     const disabled = c.cost && run.shards < c.cost;
                     return `<button class="hw-camp-btn" data-event-choice="${c.id}" ${disabled ? 'disabled' : ''}>
                               <span>${esc(c.label)}</span>
                               <small>${esc(c.detail)}</small>
                             </button>`;
                   })
                   .join('')}
               </div>`
        }
      </div>
    </div>
  `;
}

export function renderSummaryScreen(container, run, scoreInfo, newAchievements) {
  const won = Boolean(run.stats.victory);
  const w = WARDENS[run.wardenId];
  container.innerHTML = `
    <div class="hw-screen hw-sub-screen">
      <div class="hw-panel hw-summary-panel">
        <div class="hw-event-icon">${won ? '🏆' : '🕯️'}</div>
        <h2>${won ? 'The Valley Endures!' : 'The Flame Faded…'}</h2>
        <p class="hw-sub-note">${esc(w.name)} (${esc(w.title)}) · Act ${run.act}/3${run.mode === 'cozy' ? ' · Cozy' : ''}${run.blightLevel ? ` · Blight ${run.blightLevel}` : ''}${run.isDaily ? ' · 📅 Daily Challenge' : ''}</p>
        <div class="hw-summary-stats">
          <div><b>${scoreInfo.score}</b><span>Run Score</span></div>
          <div><b>+${scoreInfo.masteryXp}</b><span>Mastery XP</span></div>
          <div><b>${run.stats.battlesWon}</b><span>Battles Won</span></div>
          <div><b>${run.stats.collisions}</b><span>Collisions</span></div>
          <div><b>${run.stats.drowned}</b><span>Drownings</span></div>
          <div><b>${run.stats.perfectHearths}</b><span>Perfect Hearths</span></div>
        </div>
        ${
          newAchievements.length > 0
            ? `<div class="hw-ach-unlocks">
                 <b>Unlocked Achievements:</b>
                 ${newAchievements.map((a) => `<span>${a.icon} ${esc(a.name)}</span>`).join('')}
               </div>`
            : ''
        }
        <div class="hw-panel-actions">
          <button class="hw-btn hw-btn-primary hw-btn-lg" data-action="summary-title">Return to Title</button>
        </div>
      </div>
    </div>
  `;
}

export function renderDeckModal(modalEl, deck) {
  renderPileModal(modalEl, 'Your Full Deck', deck);
}

export function renderCodexModal(modalEl, profile, activeTab = 'cards') {
  let body = '';
  if (activeTab === 'cards') {
    body = `<div class="hw-deck-grid">${ALL_CARD_IDS.map((cid) => {
      const seen = profile.discoveredCards.includes(cid) || CARD_DEFS[cid].rarity === 'starter';
      return seen
        ? renderCardHTML({ uid: cid, id: cid, upgraded: false }, null, { clickable: false })
        : `<div class="hw-card is-locked"><div class="hw-card-body"><div class="hw-card-name">???</div><div class="hw-card-desc">Undiscovered card</div></div></div>`;
    }).join('')}</div>`;
  } else if (activeTab === 'charms') {
    body = `<div class="hw-codex-list">${ALL_CHARM_IDS.map((id) => {
      const ch = CHARM_DEFS[id];
      const seen = profile.discoveredCharms.includes(id);
      return `<div class="hw-codex-item"><span>${seen ? ch.icon : '❔'}</span><div><b>${seen ? esc(ch.name) : 'Undiscovered Charm'}</b><small>${seen ? esc(ch.desc) : 'Find this Charm during a run.'}</small></div></div>`;
    }).join('')}</div>`;
  } else if (activeTab === 'enemies') {
    body = `<div class="hw-codex-list">${Object.values(ENEMY_DEFS).map((e) => {
      const seen = profile.discoveredEnemies.includes(e.id);
      return `<div class="hw-codex-item"><span class="hw-dot" style="background:${e.color}"></span><div><b>${seen ? esc(e.name) : 'Unknown Foe'}</b><small>${seen ? `Act ${e.act} · ${e.hp} HP · ${esc(e.desc)}` : 'Encounter this foe in battle.'}</small></div></div>`;
    }).join('')}</div>`;
  } else if (activeTab === 'achievements') {
    body = `<div class="hw-codex-list">${ACHIEVEMENTS.map((a) => {
      const got = profile.achievements.includes(a.id);
      return `<div class="hw-codex-item ${got ? 'is-got' : 'is-dim'}"><span>${got ? a.icon : '🔒'}</span><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div></div>`;
    }).join('')}</div>`;
  } else {
    body = `<div class="hw-codex-list">${
      profile.history.length
        ? profile.history
            .map(
              (h) => `<div class="hw-codex-item"><span>${h.victory ? '🏆' : '🕯️'}</span><div><b>${esc(WARDENS[h.wardenId]?.name || h.wardenId)} · Score ${h.score}</b><small>${esc(h.date)} · Act ${h.act}/3 · Blight ${h.blightLevel}${h.isDaily ? ' · Daily' : ''} · Seed ${esc(h.seed)}</small></div></div>`
            )
            .join('')
        : '<p>No completed runs yet. Begin an expedition!</p>'
    }</div>`;
  }

  modalEl.innerHTML = `
    <div class="hw-modal-card hw-modal-wide">
      <div class="hw-modal-head">
        <h3>📖 Warden's Codex</h3>
        <button class="hw-btn-sm" data-action="close-modal">✕ Close</button>
      </div>
      <div class="hw-tabs">
        <button class="hw-tab ${activeTab === 'cards' ? 'is-active' : ''}" data-codex-tab="cards">Cards (${profile.discoveredCards.length}/${ALL_CARD_IDS.length})</button>
        <button class="hw-tab ${activeTab === 'charms' ? 'is-active' : ''}" data-codex-tab="charms">Charms (${profile.discoveredCharms.length}/${ALL_CHARM_IDS.length})</button>
        <button class="hw-tab ${activeTab === 'enemies' ? 'is-active' : ''}" data-codex-tab="enemies">Foes (${profile.discoveredEnemies.length}/${Object.keys(ENEMY_DEFS).length})</button>
        <button class="hw-tab ${activeTab === 'achievements' ? 'is-active' : ''}" data-codex-tab="achievements">Awards (${profile.achievements.length}/${ACHIEVEMENTS.length})</button>
        <button class="hw-tab ${activeTab === 'history' ? 'is-active' : ''}" data-codex-tab="history">History</button>
      </div>
      <div class="hw-modal-body">${body}</div>
    </div>
  `;
  modalEl.hidden = false;
}

export function renderHelpModal(modalEl) {
  modalEl.innerHTML = `
    <div class="hw-modal-card">
      <div class="hw-modal-head">
        <h3>❓ Tactical Field Guide</h3>
        <button class="hw-btn-sm" data-action="close-modal">✕ Close</button>
      </div>
      <div class="hw-modal-body hw-help-body">
        <p><b>1. Stop Threats Before They Hit:</b> Red arrows and tiles show where enemies will strike. Push, pull, or stun them off-axis so their attacks miss your Hearths!</p>
        <p><b>2. Environmental Combos:</b></p>
        <ul>
          <li><b>Collisions:</b> Pushing a foe into a Boulder, Wall, or another Foe deals +2 collision damage and breaks Armor.</li>
          <li><b>Deep Water:</b> Pushing non-flying foes into Water drowns them instantly (+1 Flow)! Bosses take 5 damage & Stun.</li>
          <li><b>Bramble & Wildfire:</b> Deal 2 damage on entry; Wildfire + Water creates a Steam explosion that Stuns adjacent foes!</li>
        </ul>
        <p><b>3. Flow Combo & Signature Art:</b> Pushes, collisions, and drownings build <b>Flow</b> (up to <b>×2.0</b> card damage) and charge your Warden's <b>Signature Art</b>.</p>
        <p><b>4. Controls:</b> Hover any card in hand to preview reachable tiles. Click a card (or press <b>1–9</b>), hover/tap a gold tile to see exact damage/push previews, and click to cast. Press <b>Space</b> to End Turn, <b>Z</b> to Reset Turn.</p>
      </div>
    </div>
  `;
  modalEl.hidden = false;
}
