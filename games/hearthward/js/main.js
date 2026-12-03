// Main controller wiring Hearthward engine, 2.5D Canvas renderer, clean DOM UI, persistence, audio & options

import { getTodayDateKey, makeDailySeed, makeRandomSeed } from './rng.js';
import { CARD_DEFS, getCardCost, getCardDisplayName } from './data/cards.js';
import {
  getFlowTier,
  getValidTargets,
  getValidStepTargets,
  playCard,
  takeFreeStep,
  useSignatureArt,
  simulateCardPreview,
  resetTurnSundial,
  endPlayerTurn,
} from './engine/combat.js';
import {
  createNewRun,
  enterNode,
  completeBattle,
  claimCardReward,
  finishRewardAndAdvance,
  buyShopCard,
  buyShopCharm,
  buyShopRemoveCard,
  buyShopHeal,
  leaveSubScreen,
  applyCampfireAction,
  resolveEventChoice,
  computeRunScore,
} from './engine/run.js';
import {
  loadProfile,
  saveProfile,
  loadActiveRun,
  saveActiveRun,
  recordCompendiumFromRun,
  evaluateAchievements,
  finalizeRunToProfile,
} from './storage.js';
import { sound } from './audio.js';
import { BoardRenderer } from './render/boardRenderer.js';
import {
  esc,
  renderTitleScreen,
  renderSetupScreen,
  renderMapScreen,
  renderBattleShell,
  updateBattleHUD,
  updateSidePanel,
  updateHandTray,
  renderOptionsModal,
  renderPileModal,
  renderRewardScreen,
  renderShopScreen,
  renderCampfireScreen,
  renderEventScreen,
  renderSummaryScreen,
  renderDeckModal,
  renderCodexModal,
  renderHelpModal,
} from './render/uiRenderer.js';

const appEl = document.getElementById('app');
const modalEl = document.getElementById('hw-modal');
const toastEl = document.getElementById('hw-toast');

let profile = loadProfile();
sound.setSfxEnabled(profile.settings?.sfxEnabled ?? !profile.muted);

let run = loadActiveRun();
let uiScreen = run ? run.screen : 'title';
let setupWardenId = 'rowan';
let setupBlight = 0;
let setupSeed = '';
let setupMode = 'standard';
let setupBlessings = [];
let codexTab = 'cards';
let shopRemoveMode = false;
let campHoneMode = false;
let eventResultMsg = null;
let summaryData = null;

// Battle view state
let boardRenderer = null;
let selectedCardIdx = null;
let hoveredHandIdx = null;
let hoverTile = null;
let touchPendingTile = null;
let currentPreview = null;
let isAnimating = false;
let tutorialStep = 0;

function showToast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.add('is-open');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.remove('is-open'), 2600);
}

function applySettingsToServices() {
  const s = profile.settings;
  profile.muted = !s.sfxEnabled;
  sound.setSfxEnabled(s.sfxEnabled);
  sound.setAmbience(s.ambienceEnabled);
  boardRenderer?.setSettings(s);
}

function checkMidRunAchievements() {
  if (!run) return;
  recordCompendiumFromRun(profile, run);
  const newly = evaluateAchievements(profile, run);
  if (newly.length > 0) {
    sound.achievement();
    showToast(`🏅 Achievement: ${newly[0].name}!`);
  }
  saveProfile(profile);
}

function persistRun() {
  if (run && run.screen !== 'summary') {
    saveActiveRun(run);
  }
}

function destroyBoard() {
  if (boardRenderer) {
    boardRenderer.destroy();
    boardRenderer = null;
  }
  selectedCardIdx = null;
  hoveredHandIdx = null;
  hoverTile = null;
  touchPendingTile = null;
  currentPreview = null;
}

function render() {
  if (uiScreen === 'title') {
    destroyBoard();
    renderTitleScreen(appEl, profile, run);
    return;
  }

  if (uiScreen === 'setup') {
    destroyBoard();
    renderSetupScreen(appEl, profile, setupWardenId, setupBlight, setupSeed, setupMode, setupBlessings);
    return;
  }

  if (!run) {
    uiScreen = 'title';
    render();
    return;
  }

  if (run.screen === 'map') {
    destroyBoard();
    renderMapScreen(appEl, run);
    return;
  }

  if (run.screen === 'battle') {
    if (!boardRenderer) {
      renderBattleShell(appEl);
      const canvas = document.getElementById('hw-board-canvas');
      const wrap = document.getElementById('hw-board-wrap');
      boardRenderer = new BoardRenderer(canvas, wrap);
      boardRenderer.setSettings(profile.settings);
      attachBoardListeners(canvas);
      attachHandHoverListeners();
    }
    syncBattleUI();
    return;
  }

  if (run.screen === 'reward') {
    destroyBoard();
    renderRewardScreen(appEl, run);
    return;
  }

  if (run.screen === 'shop') {
    destroyBoard();
    renderShopScreen(appEl, run, shopRemoveMode);
    return;
  }

  if (run.screen === 'campfire') {
    destroyBoard();
    renderCampfireScreen(appEl, run, campHoneMode);
    return;
  }

  if (run.screen === 'event') {
    destroyBoard();
    renderEventScreen(appEl, run, eventResultMsg);
    return;
  }

  if (run.screen === 'summary') {
    destroyBoard();
    if (!summaryData) {
      const scoreInfo = computeRunScore(run);
      const newAch = finalizeRunToProfile(profile, run, scoreInfo);
      summaryData = { scoreInfo, newAch };
    }
    renderSummaryScreen(appEl, run, summaryData.scoreInfo, summaryData.newAch);
  }
}

function syncBattleUI() {
  const battle = run?.activeBattle;
  if (!battle || !boardRenderer) return;

  const ctx = { flowTier: getFlowTier(battle.flow) };
  let selectedCard = selectedCardIdx !== null ? battle.hand[selectedCardIdx] : null;
  if (selectedCard && getCardCost(selectedCard, ctx) > battle.energy) {
    selectedCard = null;
    selectedCardIdx = null;
  }

  const validTargetsMap = {};
  battle.hand.forEach((c, idx) => {
    validTargetsMap[idx] = getValidTargets(battle, c);
  });

  const validTargets = selectedCard && !isAnimating ? (validTargetsMap[selectedCardIdx] || []) : [];
  const hoveredCard = !selectedCard && hoveredHandIdx !== null ? battle.hand[hoveredHandIdx] : null;
  const hoverCardTargets =
    hoveredCard && getCardCost(hoveredCard, ctx) <= battle.energy && !isAnimating
      ? (validTargetsMap[hoveredHandIdx] || [])
      : [];
  const stepTargets = !selectedCard && !isAnimating ? getValidStepTargets(battle) : [];

  currentPreview = null;
  if (selectedCard && !isAnimating) {
    const def = CARD_DEFS[selectedCard.id];
    if (def.targetType === 'self') {
      currentPreview = simulateCardPreview(battle, selectedCardIdx, { x: battle.warden.x, y: battle.warden.y });
    } else if (hoverTile && validTargets.some((t) => t.x === hoverTile.x && t.y === hoverTile.y)) {
      currentPreview = simulateCardPreview(battle, selectedCardIdx, hoverTile);
    }
  }

  boardRenderer.setState(battle, {
    validTargets,
    hoverCardTargets,
    stepTargets,
    hoverTile,
    preview: currentPreview,
    selectedCard,
  });

  const hudEl = document.getElementById('hw-battle-hud');
  const sideEl = document.getElementById('hw-side-panel');
  const trayEl = document.getElementById('hw-hand-tray');
  const touchChip = document.getElementById('hw-touch-confirm');
  const tutEl = document.getElementById('hw-tutorial-tip');

  if (hudEl) updateBattleHUD(hudEl, run, battle, profile.settings, { preview: currentPreview });
  if (sideEl) updateSidePanel(sideEl, battle, hoverTile, currentPreview, { isAnimating });
  if (trayEl) updateHandTray(trayEl, battle, { selectedCardIdx, isAnimating, validTargetsMap });

  if (touchChip) {
    const showSelfPill =
      selectedCard &&
      CARD_DEFS[selectedCard.id].targetType === 'self' &&
      !profile.settings.quickCastSelf;
    if (showSelfPill) {
      touchChip.hidden = false;
      touchChip.innerHTML = `<button class="hw-btn hw-btn-primary hw-btn-sm" data-action="confirm-self-card">Cast ${esc(getCardDisplayName(selectedCard))} ✓</button> <button class="hw-btn-sm" data-action="cancel-card">Cancel</button>`;
    } else if (selectedCard && touchPendingTile) {
      touchChip.hidden = false;
      touchChip.innerHTML = `<button class="hw-btn hw-btn-primary hw-btn-sm" data-action="confirm-tile-card">Cast on (${touchPendingTile.x + 1},${touchPendingTile.y + 1}) ✓</button> <button class="hw-btn-sm" data-action="cancel-card">Cancel</button>`;
    } else {
      touchChip.hidden = true;
      touchChip.innerHTML = '';
    }
  }

  if (tutEl) {
    if (!profile.tutorialDismissed && run.act === 1 && battle.turn === 1 && tutorialStep < 3) {
      const tips = [
        '1/3 · Red arrows show enemy attacks. Push foes off-axis or into Water to cancel their threats!',
        '2/3 · Hover a card to see reachable tiles. Click a card & hover a gold tile to preview exact knockbacks!',
        '3/3 · Tap any glowing green 👣 tile beside your Warden for a Free Step — no card needed!',
      ];
      tutEl.hidden = false;
      tutEl.innerHTML = `<span>${tips[tutorialStep]}</span> <button class="hw-btn-sm" data-action="next-tut">${tutorialStep < 2 ? 'Next →' : 'Got it ✓'}</button>`;
    } else {
      tutEl.hidden = true;
      tutEl.innerHTML = '';
    }
  }
}

function attachHandHoverListeners() {
  const trayEl = document.getElementById('hw-hand-tray');
  if (!trayEl) return;

  trayEl.addEventListener('pointerover', (e) => {
    const cardEl = e.target.closest('[data-hand-idx]');
    const idx = cardEl ? Number(cardEl.dataset.handIdx) : null;
    if (idx === hoveredHandIdx) return;
    hoveredHandIdx = idx;
    if (!isAnimating && selectedCardIdx === null && boardRenderer && run?.activeBattle) {
      const battle = run.activeBattle;
      const card = idx !== null ? battle.hand[idx] : null;
      const ctx = { flowTier: getFlowTier(battle.flow) };
      const targets = card && getCardCost(card, ctx) <= battle.energy ? getValidTargets(battle, card) : [];
      boardRenderer.setState(battle, {
        validTargets: [],
        hoverCardTargets: targets,
        stepTargets: getValidStepTargets(battle),
        hoverTile,
        preview: null,
        selectedCard: null,
      });
    }
  });

  trayEl.addEventListener('pointerleave', () => {
    if (hoveredHandIdx !== null) {
      hoveredHandIdx = null;
      if (!isAnimating && selectedCardIdx === null && boardRenderer && run?.activeBattle) {
        const battle = run.activeBattle;
        boardRenderer.setState(battle, {
          validTargets: [],
          hoverCardTargets: [],
          stepTargets: getValidStepTargets(battle),
          hoverTile,
          preview: null,
          selectedCard: null,
        });
      }
    }
  });
}

async function handleBattleOutcomeIfFinished() {
  const battle = run?.activeBattle;
  if (!battle) return;

  if (battle.phase === 'victory') {
    sound.victory();
    await boardRenderer.waitMs(350 * boardRenderer.getSpeedMult());
    completeBattle(run, battle);
    checkMidRunAchievements();
    persistRun();
    if (run.screen === 'summary') {
      summaryData = null;
    }
    render();
  } else if (battle.phase === 'defeat') {
    sound.defeat();
    await boardRenderer.waitMs(380 * boardRenderer.getSpeedMult());
    run.hp = 0;
    run.activeBattle = null;
    run.screen = 'summary';
    summaryData = null;
    render();
  }
}

async function executeCardAt(idx, target) {
  const battle = run?.activeBattle;
  if (!battle || isAnimating) return;
  isAnimating = true;
  try {
    const res = playCard(battle, idx, target);
    if (!res.ok) return;
    sound.cardPlay();
    selectedCardIdx = null;
    hoveredHandIdx = null;
    hoverTile = null;
    touchPendingTile = null;
    currentPreview = null;
    syncBattleUI();
    await boardRenderer.playEvents(res.events);
    persistRun();
    syncBattleUI();
    await handleBattleOutcomeIfFinished();
  } finally {
    isAnimating = false;
    syncBattleUI();
  }
}

async function executeFreeStep(target) {
  const battle = run?.activeBattle;
  if (!battle || isAnimating) return;
  isAnimating = true;
  try {
    const res = takeFreeStep(battle, target);
    if (!res.ok) return;
    hoverTile = null;
    syncBattleUI();
    await boardRenderer.playEvents(res.events);
    persistRun();
    syncBattleUI();
    await handleBattleOutcomeIfFinished();
  } finally {
    isAnimating = false;
    syncBattleUI();
  }
}

async function executeSignature() {
  const battle = run?.activeBattle;
  if (!battle || isAnimating) return;
  isAnimating = true;
  try {
    const res = useSignatureArt(battle);
    if (!res.ok) return;
    sound.bossHorn();
    selectedCardIdx = null;
    hoverTile = null;
    touchPendingTile = null;
    syncBattleUI();
    await boardRenderer.playEvents(res.events);
    persistRun();
    syncBattleUI();
    await handleBattleOutcomeIfFinished();
  } finally {
    isAnimating = false;
    syncBattleUI();
  }
}

async function executeEndTurn() {
  const battle = run?.activeBattle;
  if (!battle || isAnimating || battle.phase !== 'player') return;
  isAnimating = true;
  selectedCardIdx = null;
  hoveredHandIdx = null;
  hoverTile = null;
  touchPendingTile = null;
  currentPreview = null;
  try {
    syncBattleUI();
    const res = endPlayerTurn(battle);
    if (!res.ok) return;
    await boardRenderer.playEvents(res.events);
    persistRun();
    syncBattleUI();
    await handleBattleOutcomeIfFinished();
  } finally {
    isAnimating = false;
    syncBattleUI();
  }
}

function attachBoardListeners(canvas) {
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || isAnimating || !run?.activeBattle) return;
    const cell = boardRenderer.screenToGrid(e.clientX, e.clientY);
    if (!cell && !hoverTile) return;
    if (cell && hoverTile && cell.x === hoverTile.x && cell.y === hoverTile.y) return;
    hoverTile = cell;
    syncBattleUI();
  });

  canvas.addEventListener('pointerleave', () => {
    if (hoverTile) {
      hoverTile = null;
      syncBattleUI();
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (isAnimating || !run?.activeBattle) return;
    const battle = run.activeBattle;
    const cell = boardRenderer.screenToGrid(e.clientX, e.clientY);
    if (!cell) return;

    if (selectedCardIdx !== null) {
      const card = battle.hand[selectedCardIdx];
      if (!card) return;
      const valid = getValidTargets(battle, card);
      if (!valid.some((v) => v.x === cell.x && v.y === cell.y)) {
        selectedCardIdx = null;
        touchPendingTile = null;
        hoverTile = cell;
        syncBattleUI();
        return;
      }

      if (e.pointerType === 'touch') {
        if (touchPendingTile && touchPendingTile.x === cell.x && touchPendingTile.y === cell.y) {
          executeCardAt(selectedCardIdx, cell);
        } else {
          touchPendingTile = cell;
          hoverTile = cell;
          sound.cardHover();
          syncBattleUI();
        }
        return;
      }

      executeCardAt(selectedCardIdx, cell);
      return;
    }

    const stepValid = getValidStepTargets(battle);
    if (stepValid.some((v) => v.x === cell.x && v.y === cell.y)) {
      executeFreeStep(cell);
      return;
    }

    hoverTile = cell;
    syncBattleUI();
  });
}

// Options modal checkbox changes
modalEl.addEventListener('change', (e) => {
  const key = e.target.dataset.settingToggle;
  if (!key) return;
  profile.settings[key] = Boolean(e.target.checked);
  applySettingsToServices();
  saveProfile(profile);
  if (run?.screen === 'battle') syncBattleUI();
  else if (uiScreen === 'title') render();
});

// Global delegated click handlers
document.addEventListener('click', (e) => {
  const btn = e.target.closest(
    '[data-action], [data-select-warden], [data-select-mode], [data-toggle-blessing], [data-set-speed], [data-enter-node], [data-hand-idx], [data-pick-reward], [data-buy-card], [data-buy-charm], [data-remove-uid], [data-hone-uid], [data-event-choice], [data-codex-tab]'
  );
  if (!btn) return;

  if (btn.dataset.selectWarden) {
    sound.uiClick();
    setupWardenId = btn.dataset.selectWarden;
    render();
    return;
  }

  if (btn.dataset.selectMode) {
    sound.uiClick();
    setupMode = btn.dataset.selectMode;
    render();
    return;
  }

  if (btn.dataset.toggleBlessing) {
    sound.uiClick();
    const bid = btn.dataset.toggleBlessing;
    if (setupBlessings.includes(bid)) {
      setupBlessings = setupBlessings.filter((x) => x !== bid);
    } else {
      setupBlessings = [...setupBlessings, bid];
    }
    render();
    return;
  }

  if (btn.dataset.setSpeed) {
    sound.uiClick();
    profile.settings.animSpeed = btn.dataset.setSpeed;
    applySettingsToServices();
    saveProfile(profile);
    renderOptionsModal(modalEl, profile.settings);
    if (run?.screen === 'battle') syncBattleUI();
    return;
  }

  if (btn.dataset.enterNode) {
    sound.uiClick();
    enterNode(run, btn.dataset.enterNode);
    shopRemoveMode = false;
    campHoneMode = false;
    eventResultMsg = null;
    persistRun();
    render();
    return;
  }

  if (btn.dataset.handIdx !== undefined) {
    if (isAnimating || !run?.activeBattle) return;
    const idx = Number(btn.dataset.handIdx);
    const battle = run.activeBattle;
    const card = battle.hand[idx];
    const cost = getCardCost(card, { flowTier: getFlowTier(battle.flow) });
    if (cost > battle.energy) return;

    const isSelf = CARD_DEFS[card.id].targetType === 'self';

    // Quick-cast self card on 1 click if enabled (non-touch or quickCastSelf)
    if (isSelf && profile.settings.quickCastSelf) {
      executeCardAt(idx, { x: battle.warden.x, y: battle.warden.y });
      return;
    }

    if (selectedCardIdx === idx) {
      if (isSelf) {
        executeCardAt(idx, { x: battle.warden.x, y: battle.warden.y });
      } else {
        selectedCardIdx = null;
        touchPendingTile = null;
        syncBattleUI();
      }
      return;
    }

    sound.cardHover();
    selectedCardIdx = idx;
    touchPendingTile = null;
    syncBattleUI();
    return;
  }

  if (btn.dataset.pickReward !== undefined) {
    sound.uiClick();
    claimCardReward(run, Number(btn.dataset.pickReward));
    checkMidRunAchievements();
    persistRun();
    render();
    return;
  }

  if (btn.dataset.buyCard !== undefined) {
    if (buyShopCard(run, Number(btn.dataset.buyCard))) {
      sound.uiClick();
      checkMidRunAchievements();
      persistRun();
      render();
    }
    return;
  }

  if (btn.dataset.buyCharm !== undefined) {
    if (buyShopCharm(run, Number(btn.dataset.buyCharm))) {
      sound.achievement();
      checkMidRunAchievements();
      persistRun();
      render();
    }
    return;
  }

  if (btn.dataset.removeUid) {
    if (buyShopRemoveCard(run, btn.dataset.removeUid)) {
      sound.uiClick();
      shopRemoveMode = false;
      persistRun();
      render();
    }
    return;
  }

  if (btn.dataset.honeUid) {
    const res = applyCampfireAction(run, 'hone', btn.dataset.honeUid);
    if (res.ok) {
      sound.achievement();
      campHoneMode = false;
      persistRun();
      showToast(res.message);
      render();
    }
    return;
  }

  if (btn.dataset.eventChoice) {
    const res = resolveEventChoice(run, btn.dataset.eventChoice);
    if (res.ok) {
      sound.uiClick();
      eventResultMsg = res.message;
      run.screen = 'event';
      checkMidRunAchievements();
      persistRun();
      render();
    } else {
      showToast(res.message);
    }
    return;
  }

  if (btn.dataset.codexTab) {
    sound.uiClick();
    codexTab = btn.dataset.codexTab;
    renderCodexModal(modalEl, profile, codexTab);
    return;
  }

  const action = btn.dataset.action;
  switch (action) {
    case 'continue-run':
      sound.uiClick();
      if (profile.settings.ambienceEnabled) sound.setAmbience(true);
      uiScreen = run.screen;
      render();
      break;
    case 'new-run':
      sound.uiClick();
      setupBlight = Math.min(setupBlight, profile.highestBlightUnlocked);
      uiScreen = 'setup';
      render();
      break;
    case 'back-title':
      sound.uiClick();
      uiScreen = 'title';
      render();
      break;
    case 'blight-down':
      sound.uiClick();
      setupBlight = Math.max(0, setupBlight - 1);
      render();
      break;
    case 'blight-up':
      sound.uiClick();
      setupBlight = Math.min(profile.highestBlightUnlocked, setupBlight + 1);
      render();
      break;
    case 'begin-run': {
      sound.uiClick();
      if (profile.settings.ambienceEnabled) sound.setAmbience(true);
      const inputEl = document.getElementById('hw-seed-input');
      const custom = inputEl ? inputEl.value.trim() : '';
      const seed = custom || makeRandomSeed();
      run = createNewRun({
        wardenId: setupWardenId,
        seed,
        isDaily: false,
        blightLevel: setupBlight,
        mode: setupMode,
        blessings: setupBlessings,
      });
      summaryData = null;
      uiScreen = 'map';
      persistRun();
      render();
      break;
    }
    case 'start-daily': {
      sound.uiClick();
      if (profile.settings.ambienceEnabled) sound.setAmbience(true);
      const seed = makeDailySeed(getTodayDateKey());
      run = createNewRun({ wardenId: 'rowan', seed, isDaily: true, blightLevel: 0 });
      summaryData = null;
      uiScreen = 'map';
      persistRun();
      render();
      break;
    }
    case 'cycle-speed': {
      sound.uiClick();
      const order = ['normal', 'fast', 'instant'];
      const cur = order.indexOf(profile.settings.animSpeed);
      profile.settings.animSpeed = order[(cur + 1) % order.length];
      applySettingsToServices();
      saveProfile(profile);
      syncBattleUI();
      showToast(`Animation Speed: ${profile.settings.animSpeed.toUpperCase()}`);
      break;
    }
    case 'toggle-mute':
      profile.settings.sfxEnabled = !profile.settings.sfxEnabled;
      applySettingsToServices();
      saveProfile(profile);
      if (run?.screen === 'battle') syncBattleUI();
      else render();
      break;
    case 'open-options':
      sound.uiClick();
      renderOptionsModal(modalEl, profile.settings);
      break;
    case 'reset-tutorial':
      sound.uiClick();
      profile.tutorialDismissed = false;
      tutorialStep = 0;
      saveProfile(profile);
      modalEl.hidden = true;
      if (run?.screen === 'battle') syncBattleUI();
      showToast('First-turn tips will appear on Turn 1.');
      break;
    case 'open-codex':
      sound.uiClick();
      renderCodexModal(modalEl, profile, codexTab);
      break;
    case 'open-help':
      sound.uiClick();
      renderHelpModal(modalEl);
      break;
    case 'open-deck':
      if (!run) break;
      sound.uiClick();
      renderDeckModal(modalEl, run.deck);
      break;
    case 'open-draw-pile':
      if (!run?.activeBattle) break;
      sound.uiClick();
      renderPileModal(modalEl, 'Draw Pile', run.activeBattle.drawPile);
      break;
    case 'open-discard-pile':
      if (!run?.activeBattle) break;
      sound.uiClick();
      renderPileModal(modalEl, 'Discard Pile', run.activeBattle.discardPile);
      break;
    case 'close-modal':
      sound.uiClick();
      modalEl.hidden = true;
      break;
    case 'quit-to-title':
      sound.uiClick();
      persistRun();
      uiScreen = 'title';
      render();
      break;
    case 'use-signature':
      executeSignature();
      break;
    case 'sundial-reset': {
      if (isAnimating || !run?.activeBattle) break;
      const res = resetTurnSundial(run.activeBattle);
      if (res.ok) {
        sound.uiClick();
        run.activeBattle = res.state;
        selectedCardIdx = null;
        touchPendingTile = null;
        hoverTile = null;
        persistRun();
        syncBattleUI();
        showToast('⏳ Turn rewound to start!');
      }
      break;
    }
    case 'end-turn':
      executeEndTurn();
      break;
    case 'confirm-self-card':
      if (selectedCardIdx !== null && run?.activeBattle) {
        executeCardAt(selectedCardIdx, { x: run.activeBattle.warden.x, y: run.activeBattle.warden.y });
      }
      break;
    case 'confirm-tile-card':
      if (selectedCardIdx !== null && touchPendingTile) {
        executeCardAt(selectedCardIdx, touchPendingTile);
      }
      break;
    case 'cancel-card':
      selectedCardIdx = null;
      touchPendingTile = null;
      syncBattleUI();
      break;
    case 'next-tut':
      tutorialStep += 1;
      if (tutorialStep >= 3) {
        profile.tutorialDismissed = true;
        saveProfile(profile);
      }
      syncBattleUI();
      break;
    case 'skip-reward':
      sound.uiClick();
      run.shards += 5;
      claimCardReward(run, null);
      persistRun();
      render();
      break;
    case 'continue-map':
      sound.uiClick();
      if (run.screen === 'reward') finishRewardAndAdvance(run);
      else run.screen = 'map';
      eventResultMsg = null;
      persistRun();
      render();
      break;
    case 'shop-heal':
      if (buyShopHeal(run)) {
        sound.uiClick();
        persistRun();
        render();
      }
      break;
    case 'shop-remove':
      sound.uiClick();
      shopRemoveMode = true;
      render();
      break;
    case 'cancel-remove':
      sound.uiClick();
      shopRemoveMode = false;
      render();
      break;
    case 'leave-subscreen':
      sound.uiClick();
      shopRemoveMode = false;
      leaveSubScreen(run);
      persistRun();
      render();
      break;
    case 'camp-rest': {
      const res = applyCampfireAction(run, 'rest');
      sound.uiClick();
      persistRun();
      showToast(res.message);
      render();
      break;
    }
    case 'camp-hone-mode':
      sound.uiClick();
      campHoneMode = true;
      render();
      break;
    case 'cancel-hone':
      sound.uiClick();
      campHoneMode = false;
      render();
      break;
    case 'camp-stoke': {
      const res = applyCampfireAction(run, 'stoke');
      sound.uiClick();
      persistRun();
      showToast(res.message);
      render();
      break;
    }
    case 'summary-title':
      sound.uiClick();
      run = null;
      summaryData = null;
      uiScreen = 'title';
      render();
      break;
  }
});

// Keyboard shortcuts during battle & modals
document.addEventListener('keydown', (e) => {
  if (!modalEl.hidden && e.key === 'Escape') {
    modalEl.hidden = true;
    return;
  }
  if (run?.screen !== 'battle' || isAnimating) return;

  if (e.key >= '1' && e.key <= '9') {
    const idx = Number(e.key) - 1;
    const battle = run.activeBattle;
    if (battle?.hand[idx]) {
      const card = battle.hand[idx];
      const cost = getCardCost(card, { flowTier: getFlowTier(battle.flow) });
      if (cost <= battle.energy) {
        if (CARD_DEFS[card.id].targetType === 'self' && profile.settings.quickCastSelf) {
          executeCardAt(idx, { x: battle.warden.x, y: battle.warden.y });
        } else {
          selectedCardIdx = selectedCardIdx === idx ? null : idx;
          touchPendingTile = null;
          syncBattleUI();
        }
      }
    }
  } else if (e.key === ' ') {
    e.preventDefault();
    executeEndTurn();
  } else if (e.key.toLowerCase() === 'z') {
    const btn = document.querySelector('[data-action="sundial-reset"]');
    btn?.click();
  } else if (e.key === 'Escape') {
    selectedCardIdx = null;
    touchPendingTile = null;
    syncBattleUI();
  }
});

appEl.addEventListener('input', (e) => {
  if (e.target.id === 'hw-seed-input') setupSeed = e.target.value;
});

render();
