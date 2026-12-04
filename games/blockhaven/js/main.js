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
});

const input = new InputController(world, {
  isBuildMode: () => state.mode === 'VILLAGE' && state.buildMode,
  onToggleBuild: () => ui.toggleBuildMode(),
  onToggleUpgrades: () => ui.toggleUpgrades(),
  onToggleQuests: () => ui.showQuestsModal(),
  onStartNight: () => engine.startNight(),
  onStartRaid: () => ui.showRaidMapModal(),
  onSelectBuild: (type) => ui.selectBuild(type),
  onPlaceAt: (gx, gz) => engine.placeBuilding(state.selectedBuild, gx, gz),
  onPlaceGhost: () => {
    if (state.mode === 'VILLAGE' && state.buildMode) {
      engine.placeBuilding(state.selectedBuild, state.ghostTile.gx, state.ghostTile.gz);
    }
  },
  onCancelBuild: () => {
    if (state.buildMode) state.buildMode = false;
  },
  onDash: () => engine.triggerDash(input),
  onBow: () => engine.triggerBow(),
  onRotateCamera: (dir) => {
    state.camera.yaw += dir * (Math.PI / 4);
  },
  onZoomCamera: (delta) => {
    state.camera.zoom = Math.max(0.65, Math.min(1.65, state.camera.zoom + delta));
  },
  onEscape: () => ui.closeModals(),
});

window.addEventListener('resize', () => world.resize());
window.addEventListener('beforeunload', () => {
  if (state.mode === 'VILLAGE' || state.mode === 'RAID') saveGame(state);
});

let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  engine.step(dt, input);
  world.render(state, dt);
  world.renderMinimap(state, minimapCanvas);
  ui.update();

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
