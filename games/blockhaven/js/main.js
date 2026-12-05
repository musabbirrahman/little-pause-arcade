import { audio } from './audio.js';
import { clearSavedGame, createFreshState, loadSavedGame, saveGame } from './state.js';
import { World3D } from './world3d.js';
import { GameEngine } from './engine.js';
import { InputController } from './input.js';
import { GameUI } from './ui.js';

const viewport = document.getElementById('viewport');
const floatingLayer = document.getElementById('floating-layer');
const minimapCanvas = document.getElementById('minimap');

let state = createFreshState();
const world = new World3D(viewport, floatingLayer);

let ui = null;
const engine = new GameEngine(state, {
  toast: (msg) => ui?.showToast(msg),
  onRaidVictory: (loot) => ui?.showRaidVictoryModal(loot),
  onGameOver: () => ui?.showGameOverModal(),
});

ui = new GameUI(state, engine, {
  onBeginOrContinue: () => {
    audio.unlock();
    const saved = loadSavedGame();
    if (saved) {
      state = saved;
    } else {
      state = createFreshState();
    }
    state.mode = 'VILLAGE';
    state.meshDirty = true;
    state.territoryDirty = true;
    ui.setState(state);
    engine.syncBarracksAllies();
    engine.recomputeVillageFlow();
    ui.hideTitle();
    window.focus();
  },
  onNewVillage: () => {
    audio.unlock();
    clearSavedGame();
    state = createFreshState();
    state.mode = 'VILLAGE';
    state.meshDirty = true;
    state.territoryDirty = true;
    ui.setState(state);
    ui.hideTitle();
    ui.showToast('Empty plot ready — chop trees & mine stone!');
    window.focus();
  },
  onCozyVillage: () => {
    audio.unlock();
    clearSavedGame();
    state = createFreshState({ cozyMode: true });
    state.mode = 'VILLAGE';
    state.meshDirty = true;
    state.territoryDirty = true;
    ui.setState(state);
    ui.hideTitle();
    ui.showToast('🌿 Cozy Sandbox ready — build freely & tap 🌙 Night whenever you want!');
    window.focus();
  },
});

const input = new InputController(world, {
  isBuildMode: () => state.mode === 'VILLAGE' && state.buildMode,
  isPaintableBuild: () =>
    state.mode === 'VILLAGE' &&
    state.buildMode &&
    !state.movingBuildingId &&
    (state.selectedBuild === 'wall' || state.selectedBuild === 'trap'),
  canAffordSelected: () => engine.canAffordBuild(state.selectedBuild),
  onToggleBuild: () => ui.toggleBuildMode(),
  onToggleUpgrades: () => ui.toggleUpgrades(),
  onToggleQuests: () => ui.showQuestsModal(),
  onStartNight: () => engine.startNight(),
  onStartRaid: () => ui.showRaidMapModal(),
  onSelectBuild: (type) => ui.selectBuild(type),
  onPlaceAt: (gx, gz, opts) => engine.placeBuilding(state.selectedBuild, gx, gz, opts),
  onPlaceGhost: () => {
    if (state.mode === 'VILLAGE' && state.buildMode) {
      engine.placeBuilding(state.selectedBuild, state.ghostTile.gx, state.ghostTile.gz);
    }
  },
  onInspectCell: (gx, gz) => {
    if (state.mode !== 'VILLAGE' || state.phase === 'NIGHT') return false;
    const b = engine.getBuildingAt(gx, gz);
    if (!b) return false;
    engine.selectBuilding(b.id);
    return true;
  },
  onClearInspect: () => {
    if (state.selectedBuildingId) engine.selectBuilding(null);
  },
  onCancelBuild: () => {
    if (state.movingBuildingId) state.movingBuildingId = null;
    if (state.buildMode) state.buildMode = false;
  },
  onDash: () => engine.triggerDash(input),
  onBow: () => engine.triggerBow(),
  onCycleSquad: () => engine.cycleSquadMode(),
  onTogglePauseDay: () => engine.toggleDayPause(),
  onRotateCamera: (dir) => {
    state.camera.yaw += dir * (Math.PI / 4);
  },
  onZoomCamera: (delta) => {
    state.camera.zoom = Math.max(0.65, Math.min(1.85, state.camera.zoom + delta));
  },
  onEscape: () => ui.closeModals(),
});

window.addEventListener('pointerdown', () => audio.unlock(), { once: true });
window.addEventListener('keydown', () => audio.unlock(), { once: true });
window.addEventListener('resize', () => world.resize());
window.addEventListener('beforeunload', () => {
  if (state.mode === 'VILLAGE' || state.mode === 'RAID') saveGame(state);
});

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  engine.step(dt, input);
  audio.updateMusic(state, dt);
  world.render(state, dt);
  world.renderMinimap(state, minimapCanvas);
  ui.update();

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
