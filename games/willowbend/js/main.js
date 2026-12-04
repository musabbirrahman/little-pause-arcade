// Main controller for Willowbend: wires game engine, 2.5D HexRenderer, audio, storage, mouse/touch/keyboard inputs

import { getTodayDateKey, makeDailySeed, makeRandomSeed } from './rng.js';
import { getFrontierCoords, hexKey, parseHexKey } from './engine/hex.js';
import { evaluatePlacement } from './engine/rules.js';
import {
  createNewRun,
  rotateActive,
  swapSatchel,
  undoLastPlacement,
  placeActiveTile,
  chooseKeepsake,
  computeRunSummary,
  buildShareText,
} from './engine/game.js';
import {
  loadProfile,
  saveProfile,
  loadActiveRun,
  saveActiveRun,
  clearActiveRun,
  recordRunToProfile,
} from './storage.js';
import { sound } from './audio.js';
import { HexRenderer } from './render/hexRenderer.js';
import {
  renderTitleScreen,
  startTitleHeroCanvas,
  renderGameShell,
  updateGameHUD,
  renderKeepsakeModal,
  renderPostcardModal,
  renderSummaryModal,
  renderGuideModal,
} from './render/uiRenderer.js';

const appEl = document.getElementById('app');
const modalEl = document.getElementById('wb-modal');
const toastEl = document.getElementById('wb-toast');

let profile = loadProfile();
sound.setSfxEnabled(profile.settings.sfxEnabled);

let activeRun = loadActiveRun();
let screen = 'title'; // 'title' | 'play'
let setup = {
  mode: 'classic',
  season: 'spring',
  timeOfDay: 'day',
  seed: '',
};

let renderer = null;
let stopHeroAnim = null;
let hoverCoord = null;
let touchCoord = null;
let currentPreview = null;
let tutorialStep = 0;

function showToast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.add('is-open');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.remove('is-open'), 2600);
}

function destroyRenderer() {
  if (renderer) {
    renderer.destroy();
    renderer = null;
  }
  hoverCoord = null;
  touchCoord = null;
  currentPreview = null;
}

function stopHero() {
  if (stopHeroAnim) {
    stopHeroAnim();
    stopHeroAnim = null;
  }
}

function render() {
  if (screen === 'title') {
    destroyRenderer();
    stopHero();
    activeRun = loadActiveRun();
    renderTitleScreen(appEl, profile, activeRun, setup);
    const heroCanvas = document.getElementById('wb-hero-canvas');
    stopHeroAnim = startTitleHeroCanvas(heroCanvas, setup.season);
    return;
  }

  stopHero();
  if (!activeRun) {
    screen = 'title';
    render();
    return;
  }

  if (!renderer) {
    renderGameShell(appEl);
    const canvas = document.getElementById('wb-board-canvas');
    const wrap = document.getElementById('wb-canvas-wrap');
    renderer = new HexRenderer(canvas, wrap);
    attachCanvasListeners(canvas);
    renderer.centerOnValley();
  }

  syncPlayState();
}

function syncPlayState() {
  if (!activeRun || !renderer) return;

  const coord = touchCoord || hoverCoord;
  const frontier = getFrontierCoords(activeRun.board);
  const onFrontier = coord && frontier.some((fc) => fc.q === coord.q && fc.r === coord.r);

  if (onFrontier && activeRun.activeTile && !activeRun.finished && !activeRun.pendingKeepsakeChoices) {
    currentPreview = evaluatePlacement(activeRun, coord.q, coord.r, activeRun.activeRotation);
  } else {
    currentPreview = null;
  }

  renderer.setState(activeRun, {
    hoverCoord,
    touchCoord,
    previewEval: currentPreview,
    showGridHints: profile.settings.showGridHints,
  });

  updateGameHUD(activeRun, profile, {
    touchCoord,
    previewEval: currentPreview,
    tutorialStep,
  });

  if (activeRun.pendingKeepsakeChoices) {
    renderKeepsakeModal(modalEl, activeRun.pendingKeepsakeChoices);
  }
}

function commitPlacement(q, r) {
  if (!activeRun || activeRun.finished || activeRun.pendingKeepsakeChoices) return;
  const res = placeActiveTile(activeRun, q, r);
  if (!res.ok) {
    sound.blocked();
    showToast(res.reason || 'Cannot place there');
    return;
  }

  const ev = res.events[0];
  sound.tilePlace(ev.streak, ev.isPerfect, ev.grandPerfectCount);
  if (ev.hasRiverMatch) sound.riverSplash();
  if (ev.newTrainSpawned) {
    sound.trainWhistle();
    showToast('🚂 A miniature steam train joined your railway!');
  } else if (ev.newBoatSpawned) {
    showToast('⛵ Boats are now sailing along your river!');
  }
  if (ev.completedQuests?.length) {
    sound.questComplete();
  }
  if (ev.newlyClosedRegions?.length) {
    sound.regionClosed();
  }
  if (ev.failedQuests?.length) {
    showToast(`Exact quest overshot (${ev.failedQuests[0].current}/${ev.failedQuests[0].target})`);
  }

  renderer?.triggerPlaceEffect(res.events);
  touchCoord = null;
  saveActiveRun(activeRun);
  syncPlayState();

  if (activeRun.finished) {
    finishRunFlow();
  }
}

function finishRunFlow() {
  clearActiveRun();
  const summary = computeRunSummary(activeRun);
  const grantInfo = recordRunToProfile(profile, activeRun, summary);
  if (grantInfo.newlyEarnedAchievements.length || grantInfo.newlyUnlockedSeasons.length) {
    sound.achievement();
  }
  const postcardUrl = renderer ? renderer.renderPostcardDataUrl(activeRun) : '';
  renderSummaryModal(modalEl, activeRun, summary, grantInfo, postcardUrl);
}

function attachCanvasListeners(canvas) {
  let dragging = false;
  let movedDist = 0;
  let lastX = 0;
  let lastY = 0;
  const pointers = new Map();
  let lastPinchDist = 0;

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!activeRun || activeRun.finished) return;
    if (rotateActive(activeRun, 1)) {
      sound.rotate();
      syncPlayState();
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    if (pointers.size === 1) {
      dragging = true;
      movedDist = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    } else if (pointers.size === 2) {
      dragging = false;
      const pts = [...pointers.values()];
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
    }

    if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist > 0 && dist > 0) {
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        renderer.zoomAtScreenPoint(dist / lastPinchDist, midX, midY);
      }
      lastPinchDist = dist;
      return;
    }

    if (dragging && e.buttons !== 2) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      movedDist += Math.hypot(dx, dy);
      lastX = e.clientX;
      lastY = e.clientY;
      if (movedDist > 6) {
        renderer.panByScreenDelta(dx, dy);
      }
    }

    if (e.pointerType !== 'touch') {
      const coord = renderer.screenToHex(e.clientX, e.clientY);
      if (!hoverCoord || hoverCoord.q !== coord.q || hoverCoord.r !== coord.r) {
        hoverCoord = coord;
        syncPlayState();
      }
    }
  });

  const endPointer = (e) => {
    const wasTap = pointers.size === 1 && dragging && movedDist <= 7 && e.button === 0;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = 0;
    if (pointers.size === 0) dragging = false;

    if (!wasTap || !activeRun || activeRun.finished || activeRun.pendingKeepsakeChoices) return;
    const coord = renderer.screenToHex(e.clientX, e.clientY);
    const frontier = getFrontierCoords(activeRun.board);
    const isFrontier = frontier.some((fc) => fc.q === coord.q && fc.r === coord.r);

    if (!isFrontier) {
      if (touchCoord) {
        touchCoord = null;
        syncPlayState();
      }
      return;
    }

    if (e.pointerType === 'touch') {
      if (touchCoord && touchCoord.q === coord.q && touchCoord.r === coord.r) {
        commitPlacement(coord.q, coord.r);
      } else {
        touchCoord = coord;
        sound.uiClick();
        syncPlayState();
      }
    } else {
      commitPlacement(coord.q, coord.r);
    }
  };

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', (e) => {
    pointers.delete(e.pointerId);
    dragging = false;
  });

  canvas.addEventListener('pointerleave', () => {
    if (hoverCoord) {
      hoverCoord = null;
      syncPlayState();
    }
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      renderer.zoomAtScreenPoint(factor, e.clientX, e.clientY);
    },
    { passive: false }
  );
}

// Global click delegation
document.addEventListener('click', (e) => {
  const el = e.target.closest(
    '[data-action], [data-select-mode], [data-select-season], [data-select-time], [data-pick-keepsake], [data-pan-hex]'
  );
  if (!el) return;

  if (el.dataset.selectMode) {
    sound.uiClick();
    setup.mode = el.dataset.selectMode;
    if (setup.mode !== 'zen' && !profile.unlockedSeasons.includes(setup.season)) {
      setup.season = 'spring';
    }
    render();
    return;
  }

  if (el.dataset.selectSeason) {
    sound.uiClick();
    setup.season = el.dataset.selectSeason;
    render();
    return;
  }

  if (el.dataset.selectTime) {
    sound.uiClick();
    setup.timeOfDay = el.dataset.selectTime;
    render();
    return;
  }

  if (el.dataset.pickKeepsake && activeRun) {
    const res = chooseKeepsake(activeRun, el.dataset.pickKeepsake);
    if (res.ok) {
      sound.keepsakePick();
      modalEl.hidden = true;
      showToast(`${res.keepsake.icon} ${res.keepsake.name} added!`);
      saveActiveRun(activeRun);
      syncPlayState();
    }
    return;
  }

  if (el.dataset.panHex && renderer) {
    sound.uiClick();
    const { q, r } = parseHexKey(el.dataset.panHex);
    renderer.panToHex(q, r);
    return;
  }

  const action = el.dataset.action;
  switch (action) {
    case 'resume-run':
      sound.uiClick();
      if (profile.settings.ambienceEnabled) sound.setAmbience(true);
      screen = 'play';
      render();
      break;
    case 'start-run':
    case 'play-again': {
      sound.uiClick();
      modalEl.hidden = true;
      const seedInput = document.getElementById('wb-seed-input');
      const customSeed = seedInput ? seedInput.value.trim().toUpperCase() : '';
      const seed =
        setup.mode === 'daily'
          ? makeDailySeed(getTodayDateKey())
          : customSeed || makeRandomSeed();
      activeRun = createNewRun({
        mode: setup.mode,
        seed,
        season: setup.season,
        timeOfDay: setup.timeOfDay,
      });
      saveActiveRun(activeRun);
      if (profile.settings.ambienceEnabled) sound.setAmbience(true);
      screen = 'play';
      destroyRenderer();
      render();
      break;
    }
    case 'back-title':
      sound.uiClick();
      modalEl.hidden = true;
      screen = 'title';
      render();
      break;
    case 'rotate-cw':
      if (rotateActive(activeRun, 1)) {
        sound.rotate();
        syncPlayState();
      }
      break;
    case 'rotate-ccw':
      if (rotateActive(activeRun, -1)) {
        sound.rotate();
        syncPlayState();
      }
      break;
    case 'swap-satchel': {
      const res = swapSatchel(activeRun);
      if (res.ok) {
        sound.satchelSwap();
        saveActiveRun(activeRun);
        syncPlayState();
      }
      break;
    }
    case 'undo': {
      const res = undoLastPlacement(activeRun);
      if (res.ok) {
        sound.undo();
        touchCoord = null;
        saveActiveRun(activeRun);
        syncPlayState();
      } else {
        showToast(res.reason || 'Cannot undo');
      }
      break;
    }
    case 'center-cam':
      sound.uiClick();
      renderer?.centerOnValley();
      break;
    case 'confirm-touch-place':
      if (touchCoord) commitPlacement(touchCoord.q, touchCoord.r);
      break;
    case 'cancel-touch':
      touchCoord = null;
      syncPlayState();
      break;
    case 'toggle-time':
      if (!activeRun) break;
      sound.uiClick();
      activeRun.timeOfDay = activeRun.timeOfDay === 'dusk' ? 'day' : 'dusk';
      saveActiveRun(activeRun);
      syncPlayState();
      break;
    case 'toggle-sfx':
      profile.settings.sfxEnabled = !profile.settings.sfxEnabled;
      sound.setSfxEnabled(profile.settings.sfxEnabled);
      saveProfile(profile);
      syncPlayState();
      break;
    case 'toggle-ambience':
      profile.settings.ambienceEnabled = !profile.settings.ambienceEnabled;
      sound.setAmbience(profile.settings.ambienceEnabled);
      saveProfile(profile);
      syncPlayState();
      break;
    case 'open-postcard':
      if (!activeRun || !renderer) break;
      sound.uiClick();
      renderPostcardModal(modalEl, renderer.renderPostcardDataUrl(activeRun), activeRun);
      break;
    case 'copy-share': {
      if (!activeRun) break;
      const text = buildShareText(activeRun);
      navigator.clipboard?.writeText(text).then(
        () => showToast('Result copied to clipboard!'),
        () => showToast('Ready to share!')
      );
      break;
    }
    case 'open-guide':
      sound.uiClick();
      renderGuideModal(modalEl, profile);
      break;
    case 'close-modal':
      sound.uiClick();
      modalEl.hidden = true;
      break;
    case 'next-tut':
      sound.uiClick();
      tutorialStep++;
      if (tutorialStep >= 3) {
        profile.tutorialDismissed = true;
        saveProfile(profile);
      }
      syncPlayState();
      break;
  }
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'Escape') {
    if (!modalEl.hidden && !activeRun?.pendingKeepsakeChoices) {
      modalEl.hidden = true;
    } else if (touchCoord) {
      touchCoord = null;
      syncPlayState();
    }
    return;
  }

  if (screen !== 'play' || !activeRun || !modalEl.hidden) return;
  const key = e.key.toLowerCase();

  if (key === 'r' || key === 'e' || e.key === ' ') {
    e.preventDefault();
    if (rotateActive(activeRun, 1)) {
      sound.rotate();
      syncPlayState();
    }
  } else if (key === 'q') {
    if (rotateActive(activeRun, -1)) {
      sound.rotate();
      syncPlayState();
    }
  } else if (key === 'h' || key === 's') {
    const res = swapSatchel(activeRun);
    if (res.ok) {
      sound.satchelSwap();
      saveActiveRun(activeRun);
      syncPlayState();
    }
  } else if (key === 'z') {
    const res = undoLastPlacement(activeRun);
    if (res.ok) {
      sound.undo();
      saveActiveRun(activeRun);
      syncPlayState();
    }
  } else if (key === 'c') {
    renderer?.centerOnValley();
  } else if (e.key === 'ArrowUp' || key === 'w') {
    renderer?.panByScreenDelta(0, 60);
  } else if (e.key === 'ArrowDown') {
    renderer?.panByScreenDelta(0, -60);
  } else if (e.key === 'ArrowLeft' || key === 'a') {
    renderer?.panByScreenDelta(60, 0);
  } else if (e.key === 'ArrowRight' || key === 'd') {
    renderer?.panByScreenDelta(-60, 0);
  } else if (e.key === '=' || e.key === '+') {
    renderer?.zoomAtScreenPoint(1.12, window.innerWidth / 2, window.innerHeight / 2);
  } else if (e.key === '-') {
    renderer?.zoomAtScreenPoint(0.89, window.innerWidth / 2, window.innerHeight / 2);
  }
});

// Close modal on backdrop click (unless Keepsake pick is required)
modalEl.addEventListener('click', (e) => {
  if (e.target === modalEl && !activeRun?.pendingKeepsakeChoices) {
    modalEl.hidden = true;
  }
});

render();
