import {
  BUILDINGS,
  DAY_DURATION,
  GRID_SIZE,
  HALF_GRID,
  MERCHANT_OFFERS,
  PLAYER_CONFIG,
  QUESTS,
  UPGRADES,
  getAxeStats,
  getBuildingCap,
  getGearStats,
  getMortarStats,
  getStorehouseMaxHp,
  getTerrainKind,
  getTowerStats,
  getUnlockedBounds,
  getWallMaxHp,
  getWaveConfig,
  gridToWorld,
  isBridgeCell,
  isCellUnlocked,
  isWaterCell,
  worldToGrid,
} from './config.js';
import { audio, vibrate } from './audio.js';
import { computeFlowField, getNextStep } from './pathfinding.js';
import { createRaidCamp, genId, respawnOuterNodes, saveGame, updateRecords } from './state.js';

export class GameEngine {
  constructor(state, callbacks) {
    this.state = state;
    this.cb = callbacks;
    this.notifiedQuests = new Set();
  }

  getClaimableQuests() {
    const claimed = this.state.claimedQuests || [];
    return QUESTS.filter((q) => !claimed.includes(q.id) && q.check(this.state));
  }

  claimQuest(questId) {
    const q = QUESTS.find((x) => x.id === questId);
    if (!q) return false;
    if (!this.state.claimedQuests) this.state.claimedQuests = [];
    if (this.state.claimedQuests.includes(q.id) || !q.check(this.state)) return false;

    this.state.claimedQuests.push(q.id);
    if (q.reward.wood) this.state.resources.wood += q.reward.wood;
    if (q.reward.stone) this.state.resources.stone += q.reward.stone;
    if (q.reward.iron) this.state.resources.iron += q.reward.iron;
    if (q.reward.loot) this.state.resources.loot += q.reward.loot;

    audio.chestOpen();
    saveGame(this.state);
    this.cb.toast(`Quest Claimed: ${q.title}!`);
    return true;
  }

  spawnFloatingText(x, y, z, text, color = '#ffffff') {
    this.state.floatingTexts.push({
      id: genId('ft'),
      x,
      y,
      z,
      text,
      color,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  spawnParticles(x, y, z, color, count = 6) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.1 + Math.random() * 2.4;
      this.state.particles.push({
        x,
        y: y + 0.25,
        z,
        vx: Math.cos(ang) * spd,
        vy: 1.8 + Math.random() * 2.4,
        vz: Math.sin(ang) * spd,
        color,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
      });
    }
  }

  getActiveBuildings() {
    return this.state.mode === 'RAID' && this.state.raidData
      ? this.state.raidData.buildings
      : this.state.buildings;
  }

  getActiveGoblins() {
    if (this.state.mode === 'RAID' && this.state.raidData) {
      return this.state.raidData.guards;
    }
    if (this.state.phase === 'NIGHT') {
      return this.state.goblins;
    }
    return this.state.wildGuards || [];
  }

  getVillageStorehouse() {
    return this.state.buildings.find((b) => b.type === 'storehouse') || null;
  }

  recomputeVillageFlow() {
    const sh = this.getVillageStorehouse();
    if (!sh) {
      this.state.flowField = null;
      return;
    }
    const bMap = new Map();
    for (const b of this.state.buildings) {
      bMap.set(`${b.gx},${b.gz}`, b);
    }
    const nSet = new Set();
    for (const n of this.state.nodes) {
      nSet.add(`${n.gx},${n.gz}`);
    }

    this.state.flowField = computeFlowField({ gx: sh.gx, gz: sh.gz }, (gx, gz) => {
      if (isWaterCell(gx, gz)) return 999;
      if (isBridgeCell(gx, gz)) return 1;
      const b = bMap.get(`${gx},${gz}`);
      if (b) {
        if (b.type === 'storehouse') return 0.5;
        if (b.type === 'trap') return 1;
        if (b.type === 'wall' || b.type === 'gate') return 6;
        return 5;
      }
      if (nSet.has(`${gx},${gz}`)) return 3.2;
      return 1;
    });
  }

  canPlaceAt(type, gx, gz) {
    if (this.state.mode !== 'VILLAGE' || this.state.phase === 'NIGHT') {
      return { ok: false, reason: 'Cannot build during night attack' };
    }
    if (gx < 0 || gx >= GRID_SIZE || gz < 0 || gz >= GRID_SIZE) {
      return { ok: false, reason: 'Out of plot bounds' };
    }
    if (isWaterCell(gx, gz) || isBridgeCell(gx, gz)) {
      return { ok: false, reason: 'Cannot build on river or bridge' };
    }
    if (!isCellUnlocked(gx, gz, this.state.upgrades.storehouse)) {
      return { ok: false, reason: 'Upgrade Fortified Hall to unlock more land!' };
    }

    const movingId = this.state.movingBuildingId;
    if (movingId) {
      const mb = this.state.buildings.find((b) => b.id === movingId);
      if (mb) {
        if (mb.gx === gx && mb.gz === gz) return { ok: true };
        const occupiedB = this.state.buildings.some((b) => b.id !== movingId && b.gx === gx && b.gz === gz);
        const occupiedN = this.state.nodes.some((n) => n.gx === gx && n.gz === gz);
        if (occupiedB || occupiedN) {
          return { ok: false, reason: 'Tile is occupied' };
        }
        const pCell = worldToGrid(this.state.player.x, this.state.player.z);
        if (pCell.gx === gx && pCell.gz === gz) {
          return { ok: false, reason: 'Step aside to move here' };
        }
        return { ok: true };
      }
    }

    if (type === 'demolish') {
      const b = this.state.buildings.find((x) => x.gx === gx && x.gz === gz);
      if (!b) return { ok: false, reason: 'Nothing here to demolish' };
      if (b.type === 'storehouse') return { ok: false, reason: 'Cannot demolish Storehouse' };
      return { ok: true };
    }

    const def = BUILDINGS[type];
    if (!def) return { ok: false, reason: 'Unknown building' };
    const hallLvl = this.state.upgrades.storehouse;
    if ((def.reqHall || 1) > hallLvl) {
      return { ok: false, reason: `Requires Fortified Hall Lv.${def.reqHall}` };
    }
    if (def.unique && this.getVillageStorehouse()) {
      return { ok: false, reason: 'Storehouse already built' };
    }
    const existingCount = this.state.buildings.filter((b) => b.type === type).length;
    const cap = getBuildingCap(type, hallLvl);
    if (existingCount >= cap) {
      return { ok: false, reason: `${def.name} cap (${cap}) reached — upgrade Hall` };
    }

    const occupiedB = this.state.buildings.some((b) => b.gx === gx && b.gz === gz);
    const occupiedN = this.state.nodes.some((n) => n.gx === gx && n.gz === gz);
    if (occupiedB || occupiedN) {
      return { ok: false, reason: 'Tile is occupied' };
    }

    const pCell = worldToGrid(this.state.player.x, this.state.player.z);
    if (pCell.gx === gx && pCell.gz === gz) {
      return { ok: false, reason: 'Step aside to place here' };
    }

    const needIron = def.iron || 0;
    if (
      this.state.resources.wood < def.wood ||
      this.state.resources.stone < def.stone ||
      this.state.resources.iron < needIron
    ) {
      return {
        ok: false,
        reason: needIron > 0
          ? `Need ${def.wood}W · ${def.stone}S · ${needIron} Iron`
          : `Need ${def.wood} Wood & ${def.stone} Stone`,
      };
    }

    return { ok: true };
  }

  canAffordBuild(type) {
    if (type === 'demolish' || this.state.movingBuildingId) return true;
    const def = BUILDINGS[type];
    if (!def) return false;
    const hallLvl = this.state.upgrades.storehouse;
    if ((def.reqHall || 1) > hallLvl) return false;
    if (def.unique && this.getVillageStorehouse()) return false;
    const existingCount = this.state.buildings.filter((b) => b.type === type).length;
    if (existingCount >= getBuildingCap(type, hallLvl)) return false;
    return (
      this.state.resources.wood >= def.wood &&
      this.state.resources.stone >= def.stone &&
      this.state.resources.iron >= (def.iron || 0)
    );
  }

  placeBuilding(type, gx, gz, opts = {}) {
    if (this.state.movingBuildingId) {
      const mb = this.state.buildings.find((b) => b.id === this.state.movingBuildingId);
      if (!mb) {
        this.state.movingBuildingId = null;
      } else {
        if (mb.gx === gx && mb.gz === gz) {
          this.state.movingBuildingId = null;
          this.state.buildMode = false;
          this.cb.toast('Move cancelled');
          return true;
        }
        const check = this.canPlaceAt(mb.type, gx, gz);
        if (!check.ok) {
          this.cb.toast(check.reason);
          return false;
        }
        mb.gx = gx;
        mb.gz = gz;
        mb.animAge = 0;
        const pos = gridToWorld(gx, gz);
        if (mb.type === 'barracks') {
          for (const a of this.state.allies || []) {
            if (a.barracksId === mb.id) {
              const isFoot = a.role === 'footman';
              a.homeX = pos.x + (isFoot ? -0.8 : 0.8);
              a.homeZ = pos.z + 0.9;
            }
          }
        }
        this.state.movingBuildingId = null;
        this.state.buildMode = false;
        this.state.meshDirty = true;
        this.spawnParticles(pos.x, 0.4, pos.z, 0xe8d9b5, 8);
        audio.placeBlock();
        this.recomputeVillageFlow();
        saveGame(this.state);
        this.cb.toast(`${BUILDINGS[mb.type].name} moved!`);
        return true;
      }
    }

    if (type === 'demolish') {
      const idx = this.state.buildings.findIndex((b) => b.gx === gx && b.gz === gz);
      if (idx === -1) {
        this.cb.toast('Select a Wall or Tower to demolish');
        return false;
      }
      const b = this.state.buildings[idx];
      if (b.type === 'storehouse') {
        this.cb.toast('Cannot demolish your Storehouse');
        return false;
      }
      if (this.state.selectedBuildingId === b.id) {
        this.state.selectedBuildingId = null;
      }
      const def = BUILDINGS[b.type];
      this.state.resources.wood += Math.ceil(def.wood * 0.5);
      this.state.resources.stone += Math.ceil(def.stone * 0.5);
      if (def.iron) this.state.resources.iron += Math.ceil(def.iron * 0.5);
      this.state.buildings.splice(idx, 1);
      const pos = gridToWorld(gx, gz);
      this.spawnParticles(pos.x, 0.3, pos.z, 0xb88754, 7);
      audio.demolish();
      this.state.meshDirty = true;
      this.syncBarracksAllies();
      this.recomputeVillageFlow();
      saveGame(this.state);
      this.cb.toast('Demolished (+50% resources)');
      return true;
    }

    const check = this.canPlaceAt(type, gx, gz);
    if (!check.ok) {
      if (!opts.silentFail && (!opts.isDrag || check.reason.startsWith('Need ') || check.reason.includes('cap'))) {
        this.cb.toast(check.reason);
      }
      return false;
    }

    const def = BUILDINGS[type];
    this.state.resources.wood -= def.wood;
    this.state.resources.stone -= def.stone;
    if (def.iron) this.state.resources.iron -= def.iron;

    let maxHp = def.maxHp;
    if (type === 'wall') maxHp = getWallMaxHp(this.state.upgrades);
    else if (type === 'tower') maxHp = getTowerStats(this.state.upgrades).maxHp;
    else if (type === 'mortar') maxHp = getMortarStats(this.state.upgrades).maxHp;
    else if (type === 'storehouse') maxHp = getStorehouseMaxHp(this.state.upgrades);

    this.state.buildings.push({
      id: genId('b'),
      type,
      gx,
      gz,
      hp: maxHp,
      maxHp,
      cooldown: 0,
      aimAngle: 0,
      triggered: false,
      produceTimer: 0,
      targeting: 'nearest',
      animAge: 0,
      wobble: 0,
      smokeTimer: 0,
    });

    const pos = gridToWorld(gx, gz);
    this.spawnParticles(pos.x, 0.4, pos.z, 0xe8d9b5, 8);
    audio.placeBlock();
    vibrate(10);
    this.state.meshDirty = true;
    if (type === 'barracks') this.syncBarracksAllies();
    this.recomputeVillageFlow();

    if (type === 'storehouse' && this.state.phase === 'FOUNDING') {
      this.state.phase = 'DAY';
      this.state.dayTimer = DAY_DURATION;
      this.state.selectedBuild = 'wall';
      this.state.buildMode = false;
      this.spawnWildChest();
      this.cb.toast('Storehouse built! Watch for wild Forest Chests & Night!');
    } else if (!opts.isDrag) {
      this.cb.toast(`${def.name} built!`);
    }

    saveGame(this.state);
    return true;
  }

  getBuildingAt(gx, gz) {
    if (this.state.mode !== 'VILLAGE') return null;
    return this.state.buildings.find((b) => b.gx === gx && b.gz === gz) || null;
  }

  selectBuilding(buildingId) {
    this.state.selectedBuildingId = buildingId || null;
    if (buildingId) {
      this.state.buildMode = false;
      this.state.movingBuildingId = null;
    }
  }

  setBuildingTargeting(buildingId, mode) {
    if (!['nearest', 'strongest', 'sapper'].includes(mode)) return false;
    const b = this.state.buildings.find((x) => x.id === buildingId);
    if (!b) return false;
    b.targeting = mode;
    saveGame(this.state);
    return true;
  }

  getSingleRepairCost(b) {
    if (!b || (b.hp >= b.maxHp && !(b.type === 'trap' && b.triggered))) {
      return { wood: 0, stone: 0 };
    }
    if (b.type === 'trap' && b.triggered && b.hp >= b.maxHp) {
      return { wood: 1, stone: 0 };
    }
    const def = BUILDINGS[b.type];
    const ratio = Math.max(0.1, (b.maxHp - b.hp) / b.maxHp);
    const wood = def.wood > 0 ? Math.max(1, Math.ceil(def.wood * ratio * 0.4)) : 0;
    const stone = def.stone > 0 ? Math.max(1, Math.ceil(def.stone * ratio * 0.4)) : 0;
    return { wood, stone };
  }

  repairSingleBuilding(buildingId) {
    if (this.state.mode !== 'VILLAGE' || this.state.phase === 'NIGHT') return false;
    const b = this.state.buildings.find((x) => x.id === buildingId);
    if (!b) return false;
    const cost = this.getSingleRepairCost(b);
    if (cost.wood === 0 && cost.stone === 0) return false;
    if (this.state.resources.wood < cost.wood || this.state.resources.stone < cost.stone) {
      this.cb.toast(`Need ${cost.wood}W · ${cost.stone}S to repair`);
      return false;
    }
    this.state.resources.wood -= cost.wood;
    this.state.resources.stone -= cost.stone;
    b.hp = b.maxHp;
    if (b.type === 'trap') b.triggered = false;
    b.animAge = 0.5;
    const pos = gridToWorld(b.gx, b.gz);
    this.spawnParticles(pos.x, 0.5, pos.z, 0x76e088, 7);
    audio.placeBlock();
    saveGame(this.state);
    this.cb.toast(`Repaired ${BUILDINGS[b.type].name}!`);
    return true;
  }

  startMoveBuilding(buildingId) {
    if (this.state.mode !== 'VILLAGE' || this.state.phase === 'NIGHT') return false;
    const b = this.state.buildings.find((x) => x.id === buildingId);
    if (!b) return false;
    this.state.movingBuildingId = b.id;
    this.state.selectedBuildingId = null;
    this.state.buildMode = true;
    this.state.selectedBuild = b.type;
    this.cb.toast(`Tap an empty tile to move ${BUILDINGS[b.type].name}`);
    return true;
  }

  cancelMoveBuilding() {
    this.state.movingBuildingId = null;
  }

  demolishBuildingById(buildingId) {
    const b = this.state.buildings.find((x) => x.id === buildingId);
    if (!b || b.type === 'storehouse') return false;
    const ok = this.placeBuilding('demolish', b.gx, b.gz);
    if (ok) this.state.selectedBuildingId = null;
    return ok;
  }

  repairAllBuildings() {
    if (this.state.mode !== 'VILLAGE' || this.state.phase === 'NIGHT') return;
    let damagedCount = 0;
    for (const b of this.state.buildings) {
      if (b.hp < b.maxHp) damagedCount++;
    }
    if (damagedCount === 0) {
      this.cb.toast('All buildings are at full health');
      return;
    }
    const costWood = Math.min(this.state.resources.wood, Math.max(1, Math.ceil(damagedCount / 2)));
    if (this.state.resources.wood < 1) {
      this.cb.toast('Need 1 Wood to repair buildings');
      return;
    }
    this.state.resources.wood -= costWood;
    for (const b of this.state.buildings) {
      b.hp = b.maxHp;
      if (b.type === 'trap') b.triggered = false;
    }
    audio.placeBlock();
    saveGame(this.state);
    this.cb.toast(`Repaired ${damagedCount} building(s) (-${costWood} Wood)`);
  }

  syncBarracksAllies() {
    if (!this.state.allies) this.state.allies = [];
    const barracksList = this.state.buildings.filter((b) => b.type === 'barracks');
    const barracksIds = new Set(barracksList.map((b) => b.id));
    this.state.allies = this.state.allies.filter((a) => barracksIds.has(a.barracksId));

    for (const b of barracksList) {
      const pos = gridToWorld(b.gx, b.gz);
      for (const role of ['footman', 'archer']) {
        const exists = this.state.allies.some((a) => a.barracksId === b.id && a.role === role);
        if (!exists) {
          const isFoot = role === 'footman';
          this.state.allies.push({
            id: genId('al'),
            barracksId: b.id,
            role,
            homeX: pos.x + (isFoot ? -0.8 : 0.8),
            homeZ: pos.z + 0.9,
            x: pos.x + (isFoot ? -0.8 : 0.8),
            z: pos.z + 0.9,
            facing: 0,
            hp: isFoot ? 75 : 55,
            maxHp: isFoot ? 75 : 55,
            speed: isFoot ? 3.1 : 2.8,
            damage: isFoot ? 14 : 11,
            range: isFoot ? 1.15 : 5.2,
            attackRate: isFoot ? 0.85 : 1.05,
            attackTimer: 0,
            walkCycle: 0,
            patrolAngle: Math.random() * Math.PI * 2,
          });
        }
      }
    }
  }

  buyUpgrade(key) {
    const cfg = UPGRADES[key];
    if (!cfg) return false;
    const lvl = this.state.upgrades[key];
    if (lvl >= cfg.maxLevel) return false;
    const cost = cfg.costs[lvl];
    if (this.state.resources.loot < cost) {
      this.cb.toast(`Need ${cost} Loot`);
      return false;
    }
    this.state.resources.loot -= cost;
    this.state.upgrades[key] = lvl + 1;

    // Immediately upgrade existing buildings & meshes
    for (const b of this.state.buildings) {
      if (key === 'walls' && b.type === 'wall') {
        const newMax = getWallMaxHp(this.state.upgrades);
        b.hp += newMax - b.maxHp;
        b.maxHp = newMax;
      } else if (key === 'towers' && b.type === 'tower') {
        const newMax = getTowerStats(this.state.upgrades).maxHp;
        b.hp += newMax - b.maxHp;
        b.maxHp = newMax;
      } else if (key === 'storehouse' && b.type === 'storehouse') {
        const newMax = getStorehouseMaxHp(this.state.upgrades);
        b.hp = Math.min(newMax, b.hp + 60);
        b.maxHp = newMax;
      }
    }
    this.state.meshDirty = true;
    if (key === 'storehouse') {
      this.state.territoryDirty = true;
    }
    audio.upgrade();
    saveGame(this.state);
    this.cb.toast(
      key === 'storehouse'
        ? `${cfg.name} Lv.${lvl + 1} — Hall fortified & building caps raised!`
        : `${cfg.name} upgraded to Lv.${lvl + 1}!`
    );
    return true;
  }

  startNight() {
    if (this.state.mode !== 'VILLAGE' || this.state.phase !== 'DAY') return;
    if (!this.getVillageStorehouse()) {
      this.cb.toast('Build your Storehouse first!');
      return;
    }
    this.state.buildMode = false;
    this.state.selectedBuildingId = null;
    this.state.movingBuildingId = null;
    this.state.phase = 'NIGHT';
    this.state.goblins = [];
    this.state.wildGuards = [];
    this.state.merchant.active = false;
    this.state.projectiles = [];
    const wave = getWaveConfig(this.state.day);
    this.state.waveQueue = wave.goblins;
    this.state.waveSpawnInterval = wave.spawnInterval;
    this.state.waveSpawnTimer = 0.4;
    this.recomputeVillageFlow();
    audio.nightHorn();
    this.cb.toast(`Night ${this.state.day}: ${wave.goblins.length} goblins approaching!`);
  }

  completeNight() {
    this.state.nightsSurvived += 1;
    this.state.day += 1;
    this.state.phase = 'DAY';
    this.state.dayTimer = DAY_DURATION;
    this.state.dayPaused = !!this.state.cozyMode;
    this.state.projectiles = [];

    // Dawn bonus + light building mend + re-arm traps + passive mill/quarry dawn payout
    let dawnWood = 3;
    let dawnStone = 2;
    for (const b of this.state.buildings) {
      b.hp = Math.min(b.maxHp, Math.round(b.hp + b.maxHp * 0.25));
      if (b.type === 'trap') b.triggered = false;
      if (b.type === 'lumbermill') dawnWood += BUILDINGS.lumbermill.dawnBonus;
      if (b.type === 'quarry') dawnStone += BUILDINGS.quarry.dawnBonus;
    }
    this.state.resources.wood += dawnWood;
    this.state.resources.stone += dawnStone;
    this.state.resources.loot += 10;
    this.state.player.hp = this.state.player.maxHp;
    this.state.player.damageBuff = 0;
    for (const a of this.state.allies || []) {
      a.hp = a.maxHp;
    }
    this.syncBarracksAllies();
    respawnOuterNodes(this.state, 18, 14);
    this.state.merchant.active = this.state.day >= 2;
    if (!this.state.wildChest) this.spawnWildChest();
    audio.dawnChime();
    saveGame(this.state);
    this.cb.toast(
      this.state.merchant.active
        ? `Dawn! +${dawnWood}W +${dawnStone}S +10 Loot · Merchant arrived!`
        : `Dawn! +${dawnWood} Wood, +${dawnStone} Stone, +10 Loot`
    );
  }

  spawnWildChest() {
    const b = getUnlockedBounds(this.state.upgrades.storehouse);
    const occupied = new Set();
    for (const bd of this.state.buildings) occupied.add(`${bd.gx},${bd.gz}`);
    for (const nd of this.state.nodes) occupied.add(`${nd.gx},${nd.gz}`);

    const cands = [];
    for (let gx = b.min + 1; gx <= b.max - 1; gx++) {
      for (let gz = b.min + 1; gz <= b.max - 1; gz++) {
        if (isWaterCell(gx, gz) || isBridgeCell(gx, gz)) continue;
        if (getTerrainKind(gx, gz) === 'path') continue;
        if (occupied.has(`${gx},${gz}`)) continue;
        const d = Math.hypot(gx - 17.5, gz - 17.5);
        if (d >= 5.5) cands.push({ gx, gz });
      }
    }
    if (cands.length === 0) return;
    const pick = cands[Math.floor(Math.random() * cands.length)];
    this.state.wildChest = {
      id: genId('wc'),
      gx: pick.gx,
      gz: pick.gz,
      hp: 3,
      maxHp: 3,
    };
    const pos = gridToWorld(pick.gx, pick.gz);
    const guardCount = this.state.day >= 3 ? 2 : 1;
    this.state.wildGuards = [];
    for (let i = 0; i < guardCount; i++) {
      this.state.wildGuards.push({
        id: genId('wg'),
        kind: i === 1 ? 'scout' : 'normal',
        x: pos.x + (i === 0 ? -0.9 : 0.9),
        z: pos.z + 0.8,
        facing: 0,
        hp: 34 + (this.state.day - 1) * 6,
        maxHp: 34 + (this.state.day - 1) * 6,
        speed: 2.0,
        damage: 7 + this.state.day,
        attackRate: 1.0,
        attackTimer: 0,
        aggro: false,
        hitFlash: 0,
        walkCycle: 0,
        loot: 3,
      });
    }
  }

  toggleDayPause() {
    if (this.state.mode !== 'VILLAGE' || this.state.phase !== 'DAY') return false;
    if (this.state.cozyMode) {
      this.cb.toast('Cozy Mode: Night only starts when you tap 🌙 Night');
      return false;
    }
    this.state.dayPaused = !this.state.dayPaused;
    saveGame(this.state);
    this.cb.toast(
      this.state.dayPaused ? '⏸ Daylight paused — build at your own pace' : '▶ Daylight timer resumed'
    );
    return this.state.dayPaused;
  }

  buyMerchantOffer(offerId) {
    const offer = MERCHANT_OFFERS.find((o) => o.id === offerId);
    if (!offer || !this.state.merchant.active) return false;
    const res = this.state.resources;
    for (const [k, v] of Object.entries(offer.cost)) {
      if ((res[k] || 0) < v) {
        this.cb.toast(`Need ${v} ${k}`);
        return false;
      }
    }
    for (const [k, v] of Object.entries(offer.cost)) {
      res[k] -= v;
    }
    if (offer.reward.loot) res.loot += offer.reward.loot;
    if (offer.reward.iron) res.iron += offer.reward.iron;
    if (offer.reward.buff === 'elixir') {
      this.state.player.damageBuff = 1;
      this.state.player.hp = this.state.player.maxHp;
    }
    audio.upgrade();
    saveGame(this.state);
    this.cb.toast(`Trade complete: ${offer.label}!`);
    return true;
  }

  startRaid(campId = 1) {
    if (this.state.mode !== 'VILLAGE' || this.state.phase !== 'DAY') {
      this.cb.toast('You can raid during Daylight after building your Storehouse');
      return;
    }
    this.state.buildMode = false;
    this.state.selectedBuildingId = null;
    this.state.movingBuildingId = null;
    this.state.savedVillage = {
      phase: this.state.phase,
      dayTimer: this.state.dayTimer,
      buildings: this.state.buildings,
      nodes: this.state.nodes,
      allies: this.state.allies || [],
      playerX: this.state.player.x,
      playerZ: this.state.player.z,
    };
    const raid = createRaidCamp(campId);
    const baseAllies = this.state.allies || [];
    raid.allies = baseAllies.map((a, idx) => ({
      ...a,
      id: genId('ral'),
      hp: a.maxHp,
      x: 0.5 + (idx - (baseAllies.length - 1) / 2) * 0.9,
      z: 6.8 + (idx % 2) * 0.5,
      attackTimer: 0,
      walkCycle: 0,
    }));
    this.state.raidData = raid;
    this.state.mode = 'RAID';
    this.state.goblins = [];
    this.state.projectiles = [];
    this.state.lootDrops = [];
    this.state.particles = [];
    this.state.player.x = 0.5;
    this.state.player.z = 6.0;
    this.state.player.facing = Math.PI;
    this.state.player.hp = this.state.player.maxHp;
    this.state.meshDirty = true;
    audio.nightHorn();
    this.cb.toast(
      raid.allies.length > 0
        ? `${raid.campName} — ${raid.allies.length} allies marching with you!`
        : `${raid.campName} — Smash the Goblin Vault!`
    );
  }

  returnFromRaid(wasDefeated = false) {
    if (this.state.mode !== 'RAID' || !this.state.savedVillage) return;
    const sv = this.state.savedVillage;
    if (wasDefeated && this.state.raidData) {
      const lost = Math.floor(this.state.raidData.raidLootEarned * 0.5);
      this.state.resources.loot = Math.max(0, this.state.resources.loot - lost);
    }
    this.state.buildings = sv.buildings;
    this.state.nodes = sv.nodes;
    this.state.allies = sv.allies || [];
    this.state.phase = sv.phase;
    this.state.dayTimer = Math.max(25, sv.dayTimer);
    this.state.player.x = sv.playerX;
    this.state.player.z = sv.playerZ;
    this.state.player.hp = this.state.player.maxHp;
    this.state.savedVillage = null;
    this.state.raidData = null;
    this.state.mode = 'VILLAGE';
    this.state.projectiles = [];
    this.state.lootDrops = [];
    this.state.particles = [];
    this.state.meshDirty = true;
    this.syncBarracksAllies();
    saveGame(this.state);
    this.cb.toast(wasDefeated ? 'Retreated to village with half raid loot' : 'Returned home safely!');
  }

  step(dt, input) {
    // Decay floating texts & particles
    for (let i = this.state.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.state.floatingTexts[i];
      ft.life -= dt;
      ft.y += dt * 1.1;
      if (ft.life <= 0) this.state.floatingTexts.splice(i, 1);
    }
    for (let i = this.state.particles.length - 1; i >= 0; i--) {
      const p = this.state.particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.isSmoke) {
        p.vy += 0.35 * dt;
      } else {
        p.vy -= 9.8 * dt;
        if (p.y < 0.08) p.y = 0.08;
      }
      if (p.life <= 0) this.state.particles.splice(i, 1);
    }
    for (const b of this.getActiveBuildings()) {
      if (b.animAge !== undefined && b.animAge < 1) {
        b.animAge = Math.min(1, b.animAge + dt * 3.8);
      }
      if (b.wobble > 0) {
        b.wobble = Math.max(0, b.wobble - dt);
      }
      if (b.hp > 0 && b.hp / b.maxHp < 0.5 && b.type !== 'trap') {
        b.smokeTimer = (b.smokeTimer || 0) + dt;
        if (b.smokeTimer >= 0.36) {
          b.smokeTimer = 0;
          const pos = gridToWorld(b.gx, b.gz);
          this.state.particles.push({
            x: pos.x + (Math.random() - 0.5) * 0.35,
            y: 1.05,
            z: pos.z + (Math.random() - 0.5) * 0.35,
            vx: (Math.random() - 0.5) * 0.35,
            vy: 1.15,
            vz: (Math.random() - 0.5) * 0.35,
            color: 0x4b5258,
            life: 0.75,
            maxLife: 0.75,
            isSmoke: true,
          });
        }
      }
    }
    for (const n of this.state.nodes) {
      if (n.shake > 0) n.shake = Math.max(0, n.shake - dt);
    }
    if (this.state.shakeIntensity > 0) {
      this.state.shakeIntensity = Math.max(0, this.state.shakeIntensity - dt * 1.4);
    }

    if (this.state.mode === 'TITLE' || this.state.mode === 'GAME_OVER') return;

    this.stepPlayer(dt, input);
    this.stepGhost(input);

    if (this.state.mode === 'VILLAGE') {
      this.stepSheep(dt);
      this.stepAllies(dt);
      if (this.state.phase === 'FOUNDING' || this.state.phase === 'DAY') {
        this.stepVillageEconomy(dt);
        this.stepDaytimeWild(dt);
      }
      if (this.state.phase === 'DAY' && !this.state.dayPaused && !this.state.cozyMode) {
        this.state.dayTimer -= dt;
        if (this.state.dayTimer <= 0) {
          this.startNight();
        }
      } else if (this.state.phase === 'NIGHT') {
        this.stepVillageNight(dt);
      }
    } else if (this.state.mode === 'RAID') {
      this.stepAllies(dt);
      this.stepRaid(dt);
    }

    this.stepProjectiles(dt);
    this.stepLootDrops(dt);

    for (const q of this.getClaimableQuests()) {
      if (!this.notifiedQuests.has(q.id)) {
        this.notifiedQuests.add(q.id);
        this.cb.toast(`Quest Ready: ${q.title}! Open 📜 Quests`);
      }
    }
  }

  stepPlayer(dt, input) {
    const pl = this.state.player;
    if (pl.swingTimer > 0) pl.swingTimer = Math.max(0, pl.swingTimer - dt);
    if (pl.swingAnim > 0) pl.swingAnim = Math.max(0, pl.swingAnim - dt * 3.4);
    if (pl.invulnTimer > 0) pl.invulnTimer = Math.max(0, pl.invulnTimer - dt);
    if (pl.dashCooldown > 0) pl.dashCooldown = Math.max(0, pl.dashCooldown - dt);
    if (pl.bowCooldown > 0) pl.bowCooldown = Math.max(0, pl.bowCooldown - dt);
    if (pl.spinAnim > 0) pl.spinAnim = Math.max(0, pl.spinAnim - dt * 2.8);
    if (pl.comboResetTimer > 0) {
      pl.comboResetTimer -= dt;
      if (pl.comboResetTimer <= 0) pl.comboCount = 0;
    }

    if (pl.dashTimer > 0) {
      pl.dashTimer = Math.max(0, pl.dashTimer - dt);
      const resolved = this.resolvePlayerCollisions(pl.x + pl.dashVx * dt, pl.z + pl.dashVz * dt);
      pl.x = resolved.x;
      pl.z = resolved.z;
      this.spawnParticles(pl.x, 0.25, pl.z, 0xe8efe2, 1);
      return;
    }

    const mv = input.getMoveVector();
    const moving = Math.hypot(mv.x, mv.z) > 0.05;
    if (moving) {
      const yaw = this.state.camera?.yaw ?? 0;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const wx = mv.x * cosY + mv.z * sinY;
      const wz = -mv.x * sinY + mv.z * cosY;

      pl.facing = Math.atan2(wx, wz);
      pl.walkCycle += dt;
      const nx = pl.x + wx * PLAYER_CONFIG.speed * dt;
      const nz = pl.z + wz * PLAYER_CONFIG.speed * dt;
      const resolved = this.resolvePlayerCollisions(nx, nz);
      pl.x = resolved.x;
      pl.z = resolved.z;
    }

    if (input.isActionHeld() && pl.swingTimer <= 0) {
      this.performPlayerAction();
    }
  }

  triggerDash(input) {
    if (this.state.mode !== 'VILLAGE' && this.state.mode !== 'RAID') return false;
    const pl = this.state.player;
    if (pl.dashCooldown > 0 || pl.dashTimer > 0) return false;
    const gear = getGearStats(this.state.upgrades);

    let dx = Math.sin(pl.facing);
    let dz = Math.cos(pl.facing);
    const mv = input.getMoveVector();
    if (Math.hypot(mv.x, mv.z) > 0.1) {
      const yaw = this.state.camera?.yaw ?? 0;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const wx = mv.x * cosY + mv.z * sinY;
      const wz = -mv.x * sinY + mv.z * cosY;
      const l = Math.hypot(wx, wz) || 1;
      dx = wx / l;
      dz = wz / l;
      pl.facing = Math.atan2(dx, dz);
    }

    pl.dashVx = dx * 14.5;
    pl.dashVz = dz * 14.5;
    pl.dashTimer = 0.18;
    pl.dashCooldown = gear.dashCooldown;
    pl.invulnTimer = Math.max(pl.invulnTimer, 0.35);
    this.spawnParticles(pl.x, 0.3, pl.z, 0xdbe8d5, 6);
    audio.dashWhoosh();
    return true;
  }

  triggerBow() {
    if (this.state.mode !== 'VILLAGE' && this.state.mode !== 'RAID') return false;
    if (this.state.buildMode) return false;
    const pl = this.state.player;
    if (pl.bowCooldown > 0) return false;

    const gear = getGearStats(this.state.upgrades);
    const mult = pl.damageBuff > 0 ? 1.35 : 1;
    const dmg = Math.round(gear.bowDamage * mult);
    pl.bowCooldown = gear.bowCooldown;
    pl.swingAnim = 0.7;

    // Soft auto-aim toward closest enemy/raid building in front 75-degree cone
    let fx = Math.sin(pl.facing);
    let fz = Math.cos(pl.facing);
    let bestD = 9.5;
    const targets = [...this.getActiveGoblins()];
    if (this.state.mode === 'RAID' && this.state.raidData) {
      for (const b of this.state.raidData.buildings) {
        const pos = gridToWorld(b.gx, b.gz);
        targets.push({ x: pos.x, z: pos.z });
      }
    }
    for (const t of targets) {
      const dx = t.x - pl.x;
      const dz = t.z - pl.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.3 || d >= bestD) continue;
      const dot = (dx * fx + dz * fz) / d;
      if (dot > 0.25) {
        bestD = d;
        fx = dx / d;
        fz = dz / d;
        pl.facing = Math.atan2(fx, fz);
      }
    }

    const spd = 14.5;
    this.state.projectiles.push({
      id: genId('p'),
      kind: 'heroArrow',
      x: pl.x + fx * 0.45,
      y: 1.05,
      z: pl.z + fz * 0.45,
      vx: fx * spd,
      vy: 0,
      vz: fz * spd,
      damage: dmg,
      isEnemy: false,
      hitsRaidBuildings: this.state.mode === 'RAID',
      life: 0.95,
    });
    audio.bowShoot();
    return true;
  }

  stepDaytimeWild(dt) {
    const guards = this.state.wildGuards || [];
    const pl = this.state.player;
    for (const g of guards) {
      if (g.hitFlash > 0) g.hitFlash = Math.max(0, g.hitFlash - dt);
      if (g.attackTimer > 0) g.attackTimer = Math.max(0, g.attackTimer - dt);
      const dx = pl.x - g.x;
      const dz = pl.z - g.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 4.2) g.aggro = true;
      if (!g.aggro) continue;
      g.facing = Math.atan2(dx, dz);
      if (dist > 1.0) {
        g.walkCycle += dt;
        const nx = g.x + (dx / (dist || 1)) * g.speed * dt;
        const nz = g.z + (dz / (dist || 1)) * g.speed * dt;
        const c = worldToGrid(nx, nz);
        if (!isWaterCell(c.gx, c.gz)) {
          g.x = nx;
          g.z = nz;
        }
      } else if (g.attackTimer <= 0) {
        g.attackTimer = g.attackRate;
        this.damagePlayer(g.damage);
      }
    }
  }

  hitWildChest() {
    const wc = this.state.wildChest;
    if (!wc) return;
    const pos = gridToWorld(wc.gx, wc.gz);
    wc.hp -= 1;
    this.spawnParticles(pos.x, 0.45, pos.z, 0xf2c44e, 6);
    if (wc.hp <= 0) {
      this.state.wildChest = null;
      this.state.resources.wood += 4;
      this.state.resources.stone += 3;
      this.state.resources.iron += 2;
      this.state.resources.loot += 12;
      if (!this.state.stats) this.state.stats = { ironMined: 0, chestsOpened: 0 };
      this.state.stats.chestsOpened += 1;
      this.spawnParticles(pos.x, 0.6, pos.z, 0xffdf6b, 16);
      this.spawnFloatingText(pos.x, 1.8, pos.z, '+4W +3S +2I +12🪙', '#ffe470');
      audio.chestOpen();
      saveGame(this.state);
      this.cb.toast('Forest Chest opened! +4W · +3S · +2 Iron · +12 Loot!');
    } else {
      audio.chopWood();
    }
  }

  resolvePlayerCollisions(nx, nz) {
    const minX = -HALF_GRID + 0.38;
    const maxX = HALF_GRID - 0.38;
    const minZ = -HALF_GRID + 0.38;
    const maxZ = HALF_GRID - 0.38;
    let x = Math.max(minX, Math.min(maxX, nx));
    let z = Math.max(minZ, Math.min(maxZ, nz));
    const r = PLAYER_CONFIG.radius;

    const obstacles = [];
    for (const b of this.getActiveBuildings()) {
      if (b.type === 'gate' || b.type === 'trap') continue;
      const pos = gridToWorld(b.gx, b.gz);
      obstacles.push({ x: pos.x, z: pos.z, half: b.type === 'storehouse' ? 0.54 : 0.46 });
    }
    if (this.state.mode === 'VILLAGE') {
      for (const n of this.state.nodes) {
        const pos = gridToWorld(n.gx, n.gz);
        obstacles.push({ x: pos.x, z: pos.z, half: 0.36 });
      }
      // Prevent walking into river water (except bridge tiles)
      const pCell = worldToGrid(x, z);
      for (let gz = Math.max(0, pCell.gz - 1); gz <= Math.min(GRID_SIZE - 1, pCell.gz + 1); gz++) {
        for (let gx = Math.max(0, pCell.gx - 1); gx <= Math.min(GRID_SIZE - 1, pCell.gx + 1); gx++) {
          if (isWaterCell(gx, gz)) {
            const pos = gridToWorld(gx, gz);
            obstacles.push({ x: pos.x, z: pos.z, half: 0.46 });
          }
        }
      }
    }

    for (const o of obstacles) {
      const dx = x - o.x;
      const dz = z - o.z;
      const minDist = o.half + r;
      if (Math.abs(dx) < minDist && Math.abs(dz) < minDist) {
        const overlapX = minDist - Math.abs(dx);
        const overlapZ = minDist - Math.abs(dz);
        if (overlapX < overlapZ) {
          x += dx >= 0 ? overlapX : -overlapX;
        } else {
          z += dz >= 0 ? overlapZ : -overlapZ;
        }
      }
    }
    return { x, z };
  }

  stepSheep(dt) {
    if (!this.state.sheep) return;
    const minX = -11;
    const maxX = 5.5;
    const minZ = -11;
    const maxZ = 11;
    for (const s of this.state.sheep) {
      const dx = s.targetX - s.x;
      const dz = s.targetZ - s.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.2) {
        s.waitTimer -= dt;
        if (s.waitTimer <= 0) {
          s.waitTimer = 1.5 + Math.random() * 2.5;
          const tx = minX + Math.random() * (maxX - minX);
          const tz = minZ + Math.random() * (maxZ - minZ);
          const cell = worldToGrid(tx, tz);
          if (!isWaterCell(cell.gx, cell.gz)) {
            s.targetX = tx;
            s.targetZ = tz;
          }
        }
      } else {
        s.facing = Math.atan2(dx, dz);
        s.walkCycle += dt;
        s.x += (dx / d) * 1.15 * dt;
        s.z += (dz / d) * 1.15 * dt;
      }
    }
  }

  stepGhost(input) {
    if (this.state.mode !== 'VILLAGE' || !this.state.buildMode) return;
    const hover = input.getRecentHoverCell();
    let gx;
    let gz;
    if (hover) {
      gx = hover.gx;
      gz = hover.gz;
    } else {
      const pl = this.state.player;
      const frontX = pl.x + Math.sin(pl.facing) * 1.15;
      const frontZ = pl.z + Math.cos(pl.facing) * 1.15;
      const cell = worldToGrid(frontX, frontZ);
      gx = cell.gx;
      gz = cell.gz;
    }
    const check = this.canPlaceAt(this.state.selectedBuild, gx, gz);
    this.state.ghostTile = { gx, gz, valid: check.ok };
  }

  performPlayerAction() {
    const pl = this.state.player;
    pl.swingTimer = PLAYER_CONFIG.swingCooldown;
    pl.swingAnim = 1;
    pl.comboResetTimer = 1.35;

    const { meleeDamage } = getAxeStats(this.state.upgrades);
    const buffMult = pl.damageBuff > 0 ? 1.35 : 1;
    const baseDmg = Math.round(meleeDamage * buffMult);

    const fx = Math.sin(pl.facing);
    const fz = Math.cos(pl.facing);
    const goblins = this.getActiveGoblins();

    // Advance 3-hit combo when enemies or raid buildings are in fight range (or during Night/Raid)
    const hasCombatTarget =
      goblins.some((g) => Math.hypot(g.x - pl.x, g.z - pl.z) <= 2.9) ||
      (this.state.mode === 'RAID' &&
        this.state.raidData?.buildings.some((b) => {
          const pos = gridToWorld(b.gx, b.gz);
          return Math.hypot(pos.x - pl.x, pos.z - pl.z) <= 2.6;
        }));

    if (hasCombatTarget || this.state.phase === 'NIGHT' || this.state.mode === 'RAID') {
      pl.comboCount = (pl.comboCount || 0) + 1;
    } else {
      pl.comboCount = 0;
    }

    const isCleave = pl.comboCount >= 3;
    if (isCleave) {
      pl.comboCount = 0;
      pl.spinAnim = 1.0;
      const cleaveDmg = Math.round(baseDmg * 1.6);
      let hitCleave = false;
      for (let i = goblins.length - 1; i >= 0; i--) {
        const g = goblins[i];
        const dx = g.x - pl.x;
        const dz = g.z - pl.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= 2.75) {
          hitCleave = true;
          g.hp -= cleaveDmg;
          g.hitFlash = 0.24;
          g.aggro = true;
          const k = dist > 0.01 ? 0.85 / dist : 0;
          g.x += dx * k;
          g.z += dz * k;
          this.spawnParticles(g.x, 0.5, g.z, 0xffd557, 6);
          this.spawnFloatingText(g.x, 1.5, g.z, `CLEAVE -${cleaveDmg}`, '#ffe66e');
          if (g.hp <= 0) this.handleGoblinDefeated(g, i, goblins);
        }
      }
      if (this.state.mode === 'RAID' && this.state.raidData) {
        for (let bi = this.state.raidData.buildings.length - 1; bi >= 0; bi--) {
          const b = this.state.raidData.buildings[bi];
          const pos = gridToWorld(b.gx, b.gz);
          if (Math.hypot(pos.x - pl.x, pos.z - pl.z) <= 2.55) {
            hitCleave = true;
            b.hp -= cleaveDmg;
            b.wobble = 0.28;
            this.spawnFloatingText(pos.x, 1.6, pos.z, `CLEAVE -${cleaveDmg}`, '#ffe66e');
            for (const g of this.state.raidData.guards) g.aggro = true;
            if (b.hp <= 0) this.handleRaidBuildingDestroyed(b);
          }
        }
      }
      this.spawnParticles(pl.x, 0.6, pl.z, 0xffdf6b, 12);
      audio.spinCleave();
      vibrate(18);
      if (hitCleave) return;
    }

    // 1. Check goblins in melee range
    let hitAny = false;
    for (let i = goblins.length - 1; i >= 0; i--) {
      const g = goblins[i];
      const dx = g.x - pl.x;
      const dz = g.z - pl.z;
      const dist = Math.hypot(dx, dz);
      if (dist > PLAYER_CONFIG.meleeRange) continue;
      const dot = dist > 0.01 ? (dx * fx + dz * fz) / dist : 1;
      if (dist <= 1.25 || dot >= -0.2) {
        hitAny = true;
        g.hp -= baseDmg;
        g.hitFlash = 0.18;
        g.aggro = true;
        const k = dist > 0.01 ? 0.45 / dist : 0;
        g.x += dx * k;
        g.z += dz * k;
        this.spawnParticles(g.x, 0.5, g.z, 0x6cb849, 5);
        this.spawnFloatingText(g.x, 1.4, g.z, `-${baseDmg}`, '#ffdf78');
        if (g.hp <= 0) {
          this.handleGoblinDefeated(g, i, goblins);
        }
      }
    }
    if (hitAny) {
      audio.hitEnemy();
      return;
    }

    // 2. In Raid mode, check enemy buildings in range
    if (this.state.mode === 'RAID' && this.state.raidData) {
      let bestB = null;
      let bestD = 2.25;
      for (const b of this.state.raidData.buildings) {
        const pos = gridToWorld(b.gx, b.gz);
        const d = Math.hypot(pos.x - pl.x, pos.z - pl.z);
        if (d < bestD) {
          bestD = d;
          bestB = b;
        }
      }
      if (bestB) {
        const pos = gridToWorld(bestB.gx, bestB.gz);
        pl.facing = Math.atan2(pos.x - pl.x, pos.z - pl.z);
        bestB.hp -= baseDmg;
        bestB.wobble = 0.28;
        this.spawnParticles(pos.x, 0.6, pos.z, bestB.type === 'storehouse' ? 0xf2c44e : 0x7a503a, 6);
        this.spawnFloatingText(pos.x, 1.5, pos.z, `-${baseDmg}`, '#ffd46b');
        audio.hitEnemy();
        for (const g of this.state.raidData.guards) g.aggro = true;
        if (bestB.hp <= 0) {
          this.handleRaidBuildingDestroyed(bestB);
        }
        return;
      }
    }

    // 3. In Village, check Wild Chest or mine nearest tree/rock/iron
    if (this.state.mode === 'VILLAGE') {
      if (this.state.wildChest) {
        const wcPos = gridToWorld(this.state.wildChest.gx, this.state.wildChest.gz);
        if (Math.hypot(wcPos.x - pl.x, wcPos.z - pl.z) < 2.2) {
          pl.facing = Math.atan2(wcPos.x - pl.x, wcPos.z - pl.z);
          this.hitWildChest();
          return;
        }
      }

      let bestNode = null;
      let bestDist = PLAYER_CONFIG.harvestRange;
      for (const n of this.state.nodes) {
        const pos = gridToWorld(n.gx, n.gz);
        const d = Math.hypot(pos.x - pl.x, pos.z - pl.z);
        if (d < bestDist) {
          bestDist = d;
          bestNode = n;
        }
      }
      if (bestNode) {
        const pos = gridToWorld(bestNode.gx, bestNode.gz);
        pl.facing = Math.atan2(pos.x - pl.x, pos.z - pl.z);
        bestNode.hp -= 1;
        bestNode.shake = 0.22;

        if (bestNode.type === 'tree') {
          this.state.resources.wood += 1;
          this.spawnParticles(pos.x, 0.7, pos.z, 0x6f4b2f, 5);
          this.spawnFloatingText(pos.x, 1.5, pos.z, '+1 Wood', '#cbe8a6');
          audio.chopWood();
        } else if (bestNode.type === 'iron') {
          this.state.resources.iron += 1;
          if (!this.state.stats) this.state.stats = { ironMined: 0, chestsOpened: 0 };
          this.state.stats.ironMined += 1;
          this.spawnParticles(pos.x, 0.5, pos.z, 0x7ad2f0, 5);
          this.spawnFloatingText(pos.x, 1.4, pos.z, '+1 Iron', '#9beeff');
          audio.mineIron();
        } else {
          this.state.resources.stone += 1;
          this.spawnParticles(pos.x, 0.5, pos.z, 0x9aa3ab, 5);
          this.spawnFloatingText(pos.x, 1.3, pos.z, '+1 Stone', '#d7e2ec');
          audio.mineStone();
        }

        if (bestNode.hp <= 0) {
          const idx = this.state.nodes.indexOf(bestNode);
          if (idx !== -1) this.state.nodes.splice(idx, 1);
          if (bestNode.type === 'tree') {
            this.state.resources.wood += 1;
            this.spawnFloatingText(pos.x, 1.9, pos.z, '+1 Bonus Wood!', '#f6e178');
          } else if (bestNode.type === 'iron') {
            this.state.resources.iron += 1;
            if (!this.state.stats) this.state.stats = { ironMined: 0, chestsOpened: 0 };
            this.state.stats.ironMined += 1;
            this.spawnFloatingText(pos.x, 1.8, pos.z, '+1 Bonus Iron!', '#8ef2ff');
          } else {
            this.state.resources.stone += 1;
            this.spawnFloatingText(pos.x, 1.7, pos.z, '+1 Bonus Stone!', '#f6e178');
          }
          audio.nodeBreak();
        }
        return;
      }
    }

    audio.axeSwing();
  }

  handleGoblinDefeated(g, idx, list) {
    list.splice(idx, 1);
    this.state.goblinsDefeated += 1;
    const lootVal = g.loot || 2;
    this.state.lootDrops.push({
      id: genId('l'),
      x: g.x,
      z: g.z,
      amount: lootVal,
      age: 0,
    });
    this.spawnParticles(g.x, 0.4, g.z, 0x5ca13e, 10);
  }

  handleRaidBuildingDestroyed(b) {
    const rd = this.state.raidData;
    const idx = rd.buildings.indexOf(b);
    if (idx !== -1) rd.buildings.splice(idx, 1);
    const pos = gridToWorld(b.gx, b.gz);
    this.state.shakeIntensity = 0.28;
    audio.nodeBreak();

    if (b.type === 'storehouse') {
      rd.storehouseDestroyed = true;
      const total = rd.cfg.lootReward;
      const instant = 15;
      this.state.resources.loot += instant;
      rd.raidLootEarned += instant;
      this.spawnFloatingText(pos.x, 2.0, pos.z, `+${instant} Loot!`, '#ffe270');
      this.spawnParticles(pos.x, 0.8, pos.z, 0xf2c44e, 18);

      const rem = total - instant;
      const count = 5;
      const per = Math.floor(rem / count);
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const amt = i === 0 ? rem - per * (count - 1) : per;
        this.state.lootDrops.push({
          id: genId('l'),
          x: pos.x + Math.cos(ang) * 0.9,
          z: pos.z + Math.sin(ang) * 0.9,
          amount: amt,
          age: 0,
          fromRaidVault: true,
        });
      }

      if (!rd.victoryShown) {
        rd.victoryShown = true;
        this.state.raidsWon += 1;
        if (!this.state.clearedCamps) this.state.clearedCamps = [];
        if (!this.state.clearedCamps.includes(rd.campId)) {
          this.state.clearedCamps.push(rd.campId);
        }
        this.state.raidTier = Math.max(this.state.raidTier, rd.campId + 1);
        const ironGain = rd.cfg.ironReward || 0;
        if (ironGain > 0) this.state.resources.iron += ironGain;
        vibrate([30, 20, 45]);
        this.cb.onRaidVictory({ loot: total, iron: ironGain, campName: rd.campName, campId: rd.campId });
      }
    } else {
      this.spawnParticles(pos.x, 0.5, pos.z, 0x6b4b32, 9);
    }
  }

  pickDefenseTarget(pos, minRange, maxRange, targeting = 'nearest') {
    let best = null;
    let bestScore = -Infinity;
    let bestDist = Infinity;

    if (targeting === 'sapper') {
      for (const g of this.state.goblins) {
        if (!(g.kind === 'sapper' || g.explosive)) continue;
        const d = Math.hypot(g.x - pos.x, g.z - pos.z);
        if (d >= minRange && d <= maxRange && d < bestDist) {
          bestDist = d;
          best = g;
        }
      }
      if (best) return best;
    }

    bestDist = Infinity;
    for (const g of this.state.goblins) {
      const d = Math.hypot(g.x - pos.x, g.z - pos.z);
      if (d < minRange || d > maxRange) continue;
      if (targeting === 'strongest') {
        if (g.hp > bestScore || (g.hp === bestScore && d < bestDist)) {
          bestScore = g.hp;
          bestDist = d;
          best = g;
        }
      } else if (d < bestDist) {
        bestDist = d;
        best = g;
      }
    }
    return best;
  }

  stepVillageNight(dt) {
    // Spawn queued goblins from treeline edges
    if (this.state.waveQueue.length > 0) {
      this.state.waveSpawnTimer -= dt;
      if (this.state.waveSpawnTimer <= 0) {
        this.state.waveSpawnTimer = this.state.waveSpawnInterval;
        const spec = this.state.waveQueue.shift();
        const bounds = getUnlockedBounds(this.state.upgrades.storehouse);
        const ringHalf = Math.min(HALF_GRID - 0.2, bounds.size / 2 + 1.2);
        let x = 0;
        let z = 0;
        for (let tries = 0; tries < 6; tries++) {
          const edge = Math.floor(Math.random() * 4);
          const span = (Math.random() - 0.5) * (bounds.size - 1.5);
          if (edge === 0) { x = span; z = -ringHalf; }
          else if (edge === 1) { x = span; z = ringHalf; }
          else if (edge === 2) { x = -ringHalf; z = span; }
          else { x = ringHalf; z = span; }
          const c = worldToGrid(x, z);
          if (!isWaterCell(c.gx, c.gz)) break;
        }

        this.state.goblins.push({
          id: genId('g'),
          ...spec,
          x,
          z,
          facing: 0,
          attackTimer: 0,
          hitFlash: 0,
          walkCycle: 0,
        });
      }
    }

    // Friendly towers, mortars, frost spires, and spike traps
    const tStats = getTowerStats(this.state.upgrades);
    const mStats = getMortarStats(this.state.upgrades);
    for (const b of this.state.buildings) {
      if (b.type === 'tower') {
        b.cooldown = Math.max(0, (b.cooldown || 0) - dt);
        const pos = gridToWorld(b.gx, b.gz);
        const target = this.pickDefenseTarget(pos, 0, tStats.range, b.targeting || 'nearest');
        if (target) {
          b.aimAngle = Math.atan2(target.x - pos.x, target.z - pos.z);
          if (b.cooldown <= 0) {
            b.cooldown = tStats.fireRate;
            const dx = target.x - pos.x;
            const dz = target.z - pos.z;
            const len = Math.hypot(dx, dz) || 1;
            const spd = 12.5;
            this.state.projectiles.push({
              id: genId('p'),
              kind: 'bolt',
              x: pos.x,
              y: 1.75,
              z: pos.z,
              vx: (dx / len) * spd,
              vy: 0,
              vz: (dz / len) * spd,
              damage: tStats.damage,
              isEnemy: false,
              life: 1.4,
            });
            audio.towerShoot();
          }
        }
      } else if (b.type === 'mortar') {
        b.cooldown = Math.max(0, (b.cooldown || 0) - dt);
        const pos = gridToWorld(b.gx, b.gz);
        const target = this.pickDefenseTarget(pos, mStats.minRange, mStats.range, b.targeting || 'nearest');
        if (target) {
          b.aimAngle = Math.atan2(target.x - pos.x, target.z - pos.z);
          if (b.cooldown <= 0) {
            b.cooldown = mStats.fireRate;
            const flight = 0.85;
            const dx = target.x - pos.x;
            const dz = target.z - pos.z;
            const y0 = 1.35;
            const gAcc = 14.0;
            const vy = (0.2 - y0 + 0.5 * gAcc * flight * flight) / flight;
            this.state.projectiles.push({
              id: genId('p'),
              kind: 'mortar',
              x: pos.x,
              y: y0,
              z: pos.z,
              vx: dx / flight,
              vy,
              vz: dz / flight,
              damage: mStats.damage,
              splashRadius: mStats.splashRadius,
              isEnemy: false,
              life: flight + 0.15,
            });
            audio.mortarBoom();
          }
        }
      } else if (b.type === 'frost') {
        b.cooldown = Math.max(0, (b.cooldown || 0) - dt);
        if (b.cooldown <= 0) {
          const pos = gridToWorld(b.gx, b.gz);
          const fCfg = BUILDINGS.frost;
          let chilled = false;
          for (let gi = this.state.goblins.length - 1; gi >= 0; gi--) {
            const g = this.state.goblins[gi];
            const d = Math.hypot(g.x - pos.x, g.z - pos.z);
            if (d <= fCfg.range) {
              chilled = true;
              g.slowTimer = fCfg.slowDuration;
              g.hp -= fCfg.damage;
              this.spawnParticles(g.x, 0.6, g.z, 0x8ef2ff, 2);
              if (g.hp <= 0) {
                this.handleGoblinDefeated(g, gi, this.state.goblins);
              }
            }
          }
          if (chilled) {
            b.cooldown = fCfg.fireRate;
            audio.frostPulse();
          }
        }
      } else if (b.type === 'trap' && !b.triggered) {
        const pos = gridToWorld(b.gx, b.gz);
        const tCfg = BUILDINGS.trap;
        const tripped = this.state.goblins.some((g) => Math.hypot(g.x - pos.x, g.z - pos.z) < 0.68);
        if (tripped) {
          b.triggered = true;
          this.spawnParticles(pos.x, 0.35, pos.z, 0xd8dfe6, 8);
          audio.trapSnap();
          for (let gi = this.state.goblins.length - 1; gi >= 0; gi--) {
            const g = this.state.goblins[gi];
            if (Math.hypot(g.x - pos.x, g.z - pos.z) <= tCfg.radius) {
              g.hp -= tCfg.damage;
              g.hitFlash = 0.2;
              this.spawnFloatingText(g.x, 1.4, g.z, `-${tCfg.damage}`, '#ffd9a0');
              if (g.hp <= 0) {
                this.handleGoblinDefeated(g, gi, this.state.goblins);
              }
            }
          }
        }
      }
    }

    // Move & attack goblins
    const sh = this.getVillageStorehouse();
    if (!sh) return;

    const bMap = new Map();
    for (const b of this.state.buildings) bMap.set(`${b.gx},${b.gz}`, b);

    for (let gi = this.state.goblins.length - 1; gi >= 0; gi--) {
      const g = this.state.goblins[gi];
      if (!g) continue;
      if (g.hitFlash > 0) g.hitFlash = Math.max(0, g.hitFlash - dt);
      if (g.attackTimer > 0) g.attackTimer = Math.max(0, g.attackTimer - dt);
      if (g.slowTimer > 0) g.slowTimer = Math.max(0, g.slowTimer - dt);

      if (g.kind === 'boss') {
        const busy = this.stepBossSpecials(g, dt, false, this.state.goblins, bMap);
        if (this.state.mode === 'GAME_OVER') return;
        if (busy) continue;
      }

      // Goblin Archer ranged attacks
      if (g.kind === 'archer') {
        const range = g.range || 5.0;
        let rTarget = null;
        let bestRD = range;
        const dp = Math.hypot(this.state.player.x - g.x, this.state.player.z - g.z);
        if (dp < bestRD) { bestRD = dp; rTarget = { x: this.state.player.x, z: this.state.player.z, canHitB: false }; }
        for (const a of this.state.allies || []) {
          const da = Math.hypot(a.x - g.x, a.z - g.z);
          if (da < bestRD) { bestRD = da; rTarget = { x: a.x, z: a.z, canHitB: false }; }
        }
        for (const b of this.state.buildings) {
          if (b.type === 'trap') continue;
          const bPos = gridToWorld(b.gx, b.gz);
          const db = Math.hypot(bPos.x - g.x, bPos.z - g.z);
          if (db < bestRD) { bestRD = db; rTarget = { x: bPos.x, z: bPos.z, canHitB: true }; }
        }
        if (rTarget) {
          const dx = rTarget.x - g.x;
          const dz = rTarget.z - g.z;
          g.facing = Math.atan2(dx, dz);
          if (g.attackTimer <= 0) {
            g.attackTimer = g.attackRate;
            const len = Math.hypot(dx, dz) || 1;
            const spd = 8.5;
            this.state.projectiles.push({
              id: genId('p'),
              kind: 'enemy',
              x: g.x,
              y: 1.0,
              z: g.z,
              vx: (dx / len) * spd,
              vy: 0,
              vz: (dz / len) * spd,
              damage: g.damage,
              isEnemy: true,
              canHitBuildings: rTarget.canHitB,
              life: 1.2,
            });
          }
          continue;
        }
      }

      // Fight adjacent ally unit if within melee reach
      let nearbyAlly = null;
      for (const a of this.state.allies || []) {
        if (Math.hypot(a.x - g.x, a.z - g.z) < 0.95) {
          nearbyAlly = a;
          break;
        }
      }
      if (nearbyAlly && !g.explosive) {
        g.facing = Math.atan2(nearbyAlly.x - g.x, nearbyAlly.z - g.z);
        if (g.attackTimer <= 0) {
          g.attackTimer = g.attackRate;
          nearbyAlly.hp -= g.damage;
          this.spawnParticles(nearbyAlly.x, 0.5, nearbyAlly.z, 0x62b7f5, 3);
          this.spawnFloatingText(nearbyAlly.x, 1.4, nearbyAlly.z, `-${g.damage}`, '#ff8d7a');
          if (nearbyAlly.hp <= 0) {
            const ai = this.state.allies.indexOf(nearbyAlly);
            if (ai !== -1) this.state.allies.splice(ai, 1);
          }
        }
        continue;
      }

      // Swipe player if right next to goblin
      const dPlayer = Math.hypot(this.state.player.x - g.x, this.state.player.z - g.z);
      if (dPlayer < 0.95 && !g.explosive) {
        g.facing = Math.atan2(this.state.player.x - g.x, this.state.player.z - g.z);
        if (g.attackTimer <= 0) {
          g.attackTimer = g.attackRate;
          this.damagePlayer(g.damage);
        }
        continue;
      }

      const cell = worldToGrid(g.x, g.z);
      const nextCell = this.state.flowField
        ? getNextStep(this.state.flowField, cell.gx, cell.gz)
        : { gx: sh.gx, gz: sh.gz };

      const candNext = bMap.get(`${nextCell.gx},${nextCell.gz}`);
      const candCurr = bMap.get(`${cell.gx},${cell.gz}`);
      const targetBuilding =
        candNext && candNext.type !== 'trap'
          ? candNext
          : candCurr && candCurr.type !== 'trap'
          ? candCurr
          : null;
      if (targetBuilding) {
        const bPos = gridToWorld(targetBuilding.gx, targetBuilding.gz);
        const distB = Math.hypot(bPos.x - g.x, bPos.z - g.z);
        if (distB < 1.15) {
          if (g.explosive) {
            // Sapper detonates against buildings!
            this.spawnParticles(bPos.x, 0.6, bPos.z, 0xff7b36, 16);
            this.spawnFloatingText(bPos.x, 1.8, bPos.z, `BOOM -${g.damage}!`, '#ff9c42');
            this.state.shakeIntensity = Math.max(this.state.shakeIntensity, 0.25);
            audio.mortarBoom();
            this.state.goblins.splice(gi, 1);
            for (let bi = this.state.buildings.length - 1; bi >= 0; bi--) {
              const ob = this.state.buildings[bi];
              const obPos = gridToWorld(ob.gx, ob.gz);
              const dOb = Math.hypot(obPos.x - bPos.x, obPos.z - bPos.z);
              if (ob === targetBuilding || (ob.type !== 'trap' && dOb <= 1.65)) {
                ob.hp -= ob === targetBuilding ? g.damage : 18;
                ob.wobble = 0.28;
                if (ob.hp <= 0) {
                  this.handleVillageBuildingDestroyed(ob, bMap);
                  if (this.state.mode === 'GAME_OVER') return;
                }
              }
            }
            continue;
          }

          g.facing = Math.atan2(bPos.x - g.x, bPos.z - g.z);
          if (g.attackTimer <= 0) {
            g.attackTimer = g.attackRate;
            targetBuilding.hp -= g.damage;
            targetBuilding.wobble = 0.28;
            this.spawnParticles(bPos.x, 0.5, bPos.z, 0xd4a46a, 4);
            audio.goblinHitBuilding();
            if (targetBuilding.hp <= 0) {
              this.handleVillageBuildingDestroyed(targetBuilding, bMap);
              if (this.state.mode === 'GAME_OVER') return;
            }
          }
          continue;
        }
      }

      const dest = gridToWorld(nextCell.gx, nextCell.gz);
      const dx = dest.x - g.x;
      const dz = dest.z - g.z;
      const d = Math.hypot(dx, dz) || 1;
      const spd = g.slowTimer > 0 ? g.speed * 0.5 : g.speed;
      g.facing = Math.atan2(dx, dz);
      g.walkCycle += dt;
      g.x += (dx / d) * spd * dt;
      g.z += (dz / d) * spd * dt;
    }

    if (this.state.waveQueue.length === 0 && this.state.goblins.length === 0) {
      this.completeNight();
    }
  }

  stepVillageEconomy(dt) {
    for (const b of this.state.buildings) {
      if (b.type === 'lumbermill' || b.type === 'quarry') {
        const def = BUILDINGS[b.type];
        b.produceTimer = (b.produceTimer || 0) + dt;
        if (b.produceTimer >= def.produceInterval) {
          b.produceTimer = 0;
          const pos = gridToWorld(b.gx, b.gz);
          if (b.type === 'lumbermill') {
            this.state.resources.wood += 1;
            this.spawnFloatingText(pos.x, 1.4, pos.z, '+1 Wood', '#cbe8a6');
          } else {
            this.state.resources.stone += 1;
            this.spawnFloatingText(pos.x, 1.4, pos.z, '+1 Stone', '#d7e2ec');
          }
        }
      } else if (b.type === 'barracks') {
        const count = (this.state.allies || []).filter((a) => a.barracksId === b.id).length;
        if (count < 2) {
          b.retrainTimer = (b.retrainTimer || 0) + dt;
          if (b.retrainTimer >= 12) {
            b.retrainTimer = 0;
            this.syncBarracksAllies();
          }
        }
      }
    }
  }

  cycleSquadMode() {
    if (this.state.mode !== 'VILLAGE' && this.state.mode !== 'RAID') return null;
    const order = ['guard', 'follow', 'charge'];
    const cur = order.indexOf(this.state.squadMode || 'guard');
    const next = order[(cur + 1) % order.length];
    this.state.squadMode = next;
    audio.rallyHorn();
    vibrate(14);
    const pl = this.state.player;
    this.spawnParticles(pl.x, 0.7, pl.z, 0x62c4ff, 10);
    saveGame(this.state);
    const labels = {
      guard: '🛡️ Squad: GUARD — holding Barracks & village',
      follow: '🏃 Squad: FOLLOW — escorting you closely',
      charge: '⚔️ Squad: CHARGE — hunting enemies across the map',
    };
    this.cb.toast(labels[next]);
    return next;
  }

  stepBossSpecials(g, dt, isRaid, list, bMap = null) {
    if (!g.warcryDone && g.hp > 0 && g.hp <= g.maxHp * 0.5) {
      g.warcryDone = true;
      const scale = 1 + (this.state.day - 1) * 0.12;
      const scoutHp = Math.round(32 * scale);
      for (const ox of [-1.1, 1.1]) {
        let sx = Math.max(-HALF_GRID + 0.8, Math.min(HALF_GRID - 0.8, g.x + ox));
        let sz = Math.max(-HALF_GRID + 0.8, Math.min(HALF_GRID - 0.8, g.z + 0.4));
        const sc = worldToGrid(sx, sz);
        if (!isRaid && isWaterCell(sc.gx, sc.gz)) {
          sx = g.x;
          sz = g.z;
        }
        list.push({
          id: genId('g'),
          kind: 'scout',
          hp: scoutHp,
          maxHp: scoutHp,
          speed: 2.55,
          damage: 9,
          attackRate: 0.85,
          loot: 2,
          aggro: true,
          x: sx,
          z: sz,
          facing: g.facing,
          hitFlash: 0,
          walkCycle: 0,
          attackTimer: 0.4,
        });
      }
      this.spawnParticles(g.x, 0.8, g.z, 0xff5a36, 16);
      this.spawnFloatingText(g.x, 2.2, g.z, 'WARCRY!', '#ff7354');
      this.state.shakeIntensity = Math.max(this.state.shakeIntensity, 0.26);
      audio.bossWarcry();
      vibrate([25, 25, 35]);
      this.cb.toast(`${g.name || 'Goblin Boss'} roared a Warcry and summoned scouts!`);
    }

    if (g.slamTelegraph > 0) {
      g.slamTelegraph = Math.max(0, g.slamTelegraph - dt);
      if (g.slamTelegraph <= 0) {
        const r = g.slamRadius || 2.85;
        const sx = g.slamX;
        const sz = g.slamZ;
        this.spawnParticles(sx, 0.45, sz, 0xff4d2e, 20);
        this.spawnFloatingText(sx, 1.9, sz, 'GROUND SLAM!', '#ff7354');
        this.state.shakeIntensity = Math.max(this.state.shakeIntensity, 0.34);
        audio.bossSlam();
        vibrate([35, 25, 50]);

        const pl = this.state.player;
        if (Math.hypot(pl.x - sx, pl.z - sz) <= r) {
          this.damagePlayer(Math.round(g.damage * 1.45));
          if (isRaid && this.state.mode !== 'RAID') return true;
        }

        const allies = isRaid ? (this.state.raidData?.allies || []) : (this.state.allies || []);
        for (let ai = allies.length - 1; ai >= 0; ai--) {
          const a = allies[ai];
          if (Math.hypot(a.x - sx, a.z - sz) <= r) {
            const dmg = Math.round(g.damage * 1.1);
            a.hp -= dmg;
            this.spawnParticles(a.x, 0.5, a.z, 0x62b7f5, 3);
            this.spawnFloatingText(a.x, 1.4, a.z, `-${dmg}`, '#ff8d7a');
            if (a.hp <= 0) allies.splice(ai, 1);
          }
        }

        if (!isRaid && bMap) {
          for (let bi = this.state.buildings.length - 1; bi >= 0; bi--) {
            const ob = this.state.buildings[bi];
            if (!ob || ob.type === 'trap') continue;
            const pos = gridToWorld(ob.gx, ob.gz);
            if (Math.hypot(pos.x - sx, pos.z - sz) <= r) {
              const bDmg = Math.round(g.damage * 1.2);
              ob.hp -= bDmg;
              ob.wobble = 0.28;
              this.spawnParticles(pos.x, 0.5, pos.z, 0xd4a46a, 4);
              if (ob.hp <= 0) {
                this.handleVillageBuildingDestroyed(ob, bMap);
                if (this.state.mode === 'GAME_OVER') return true;
              }
            }
          }
        }
        g.slamCooldown = 6.5;
      }
      return true;
    }

    g.slamCooldown = (g.slamCooldown ?? 3.8) - dt;
    if (g.slamCooldown <= 0 && (!isRaid || g.aggro)) {
      const pl = this.state.player;
      let triggered = Math.hypot(pl.x - g.x, pl.z - g.z) <= 3.0;
      if (!triggered) {
        const allies = isRaid ? (this.state.raidData?.allies || []) : (this.state.allies || []);
        triggered = allies.some((a) => Math.hypot(a.x - g.x, a.z - g.z) <= 3.0);
      }
      if (!triggered && !isRaid) {
        triggered = this.state.buildings.some((b) => {
          if (b.type === 'trap') return false;
          const pos = gridToWorld(b.gx, b.gz);
          return Math.hypot(pos.x - g.x, pos.z - g.z) <= 3.0;
        });
      }
      if (triggered) {
        g.slamTelegraph = 1.0;
        g.slamMaxTelegraph = 1.0;
        g.slamX = g.x;
        g.slamZ = g.z;
        g.slamRadius = 2.85;
        this.spawnFloatingText(g.x, 2.1, g.z, '⚠️ SLAM!', '#ffae42');
        audio.bossWindup();
        return true;
      }
    }
    return false;
  }

  stepAllies(dt) {
    const inRaid = this.state.mode === 'RAID' && this.state.raidData;
    const allies = inRaid ? this.state.raidData.allies : (this.state.allies || []);
    if (allies.length === 0) return;

    const mode = this.state.squadMode || 'guard';
    const pl = this.state.player;
    const enemies = inRaid
      ? this.state.raidData.guards
      : this.state.phase === 'NIGHT'
      ? this.state.goblins
      : (this.state.wildGuards || []);
    const canFight = inRaid || this.state.phase === 'NIGHT' || mode === 'follow' || mode === 'charge';

    for (let idx = 0; idx < allies.length; idx++) {
      const a = allies[idx];
      if (a.attackTimer > 0) a.attackTimer = Math.max(0, a.attackTimer - dt);

      let target = null;
      let targetBuilding = null;
      let bestD = mode === 'charge' ? (inRaid ? 24 : 28) : mode === 'follow' ? (inRaid ? 9.5 : 8.0) : inRaid ? 14 : 11.5;

      if (canFight) {
        for (const g of enemies) {
          if (mode === 'follow' && !inRaid && Math.hypot(g.x - pl.x, g.z - pl.z) > 10) continue;
          const d = Math.hypot(g.x - a.x, g.z - a.z);
          if (d < bestD) {
            bestD = d;
            target = g;
          }
        }
        if (!target && inRaid) {
          let bestBD = 18;
          for (const b of this.state.raidData.buildings) {
            const pos = gridToWorld(b.gx, b.gz);
            const d = Math.hypot(pos.x - a.x, pos.z - a.z);
            if (d < bestBD) {
              bestBD = d;
              targetBuilding = b;
            }
          }
        }
      }

      if (target || targetBuilding) {
        const tx = target ? target.x : gridToWorld(targetBuilding.gx, targetBuilding.gz).x;
        const tz = target ? target.z : gridToWorld(targetBuilding.gx, targetBuilding.gz).z;
        const dx = tx - a.x;
        const dz = tz - a.z;
        const d = Math.hypot(dx, dz) || 1;
        a.facing = Math.atan2(dx, dz);

        const effRange = targetBuilding ? Math.max(1.25, a.range) : a.range;
        if (d > effRange) {
          a.walkCycle += dt;
          const nx = a.x + (dx / d) * a.speed * dt;
          const nz = a.z + (dz / d) * a.speed * dt;
          const c = worldToGrid(nx, nz);
          if (inRaid || !isWaterCell(c.gx, c.gz)) {
            a.x = nx;
            a.z = nz;
          }
        } else if (a.attackTimer <= 0) {
          a.attackTimer = a.attackRate;
          if (a.role === 'footman') {
            if (target) {
              target.hp -= a.damage;
              target.hitFlash = 0.16;
              target.aggro = true;
              this.spawnParticles(target.x, 0.5, target.z, 0x62b7f5, 4);
              this.spawnFloatingText(target.x, 1.4, target.z, `-${a.damage}`, '#9cd8ff');
              audio.allyAttack();
              if (target.hp <= 0) {
                const gi = enemies.indexOf(target);
                if (gi !== -1) this.handleGoblinDefeated(target, gi, enemies);
              }
            } else if (targetBuilding) {
              targetBuilding.hp -= a.damage;
              targetBuilding.wobble = 0.28;
              this.spawnParticles(tx, 0.5, tz, 0x62b7f5, 4);
              this.spawnFloatingText(tx, 1.4, tz, `-${a.damage}`, '#9cd8ff');
              audio.allyAttack();
              if (targetBuilding.hp <= 0) {
                this.handleRaidBuildingDestroyed(targetBuilding);
              }
            }
          } else {
            const spd = 11.5;
            this.state.projectiles.push({
              id: genId('p'),
              kind: 'allyArrow',
              x: a.x,
              y: 1.0,
              z: a.z,
              vx: (dx / d) * spd,
              vy: 0,
              vz: (dz / d) * spd,
              damage: a.damage,
              isEnemy: false,
              hitsRaidBuildings: !!inRaid,
              life: 1.2,
            });
            audio.allyAttack();
          }
        }
      } else if (mode === 'follow') {
        const ang = idx * 2.1 + 0.5;
        const tx = pl.x + Math.cos(ang) * 1.65;
        const tz = pl.z + Math.sin(ang) * 1.65;
        const dx = tx - a.x;
        const dz = tz - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.35) {
          a.facing = Math.atan2(dx, dz);
          a.walkCycle += dt;
          const nx = a.x + (dx / d) * (a.speed * 0.95) * dt;
          const nz = a.z + (dz / d) * (a.speed * 0.95) * dt;
          const c = worldToGrid(nx, nz);
          if (inRaid || !isWaterCell(c.gx, c.gz)) {
            a.x = nx;
            a.z = nz;
          }
        }
      } else if (!inRaid) {
        // Calm daytime patrol near home Barracks
        a.patrolAngle += dt * 0.6;
        const tx = a.homeX + Math.cos(a.patrolAngle) * 1.4;
        const tz = a.homeZ + Math.sin(a.patrolAngle) * 1.4;
        const dx = tx - a.x;
        const dz = tz - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.15) {
          a.facing = Math.atan2(dx, dz);
          a.walkCycle += dt;
          const nx = a.x + (dx / d) * (a.speed * 0.55) * dt;
          const nz = a.z + (dz / d) * (a.speed * 0.55) * dt;
          const c = worldToGrid(nx, nz);
          if (!isWaterCell(c.gx, c.gz)) {
            a.x = nx;
            a.z = nz;
          }
        }
      }
    }
  }

  handleVillageBuildingDestroyed(b, bMap) {
    if (this.state.selectedBuildingId === b.id) {
      this.state.selectedBuildingId = null;
    }
    const idx = this.state.buildings.indexOf(b);
    if (idx !== -1) this.state.buildings.splice(idx, 1);
    bMap.delete(`${b.gx},${b.gz}`);
    const pos = gridToWorld(b.gx, b.gz);
    this.spawnParticles(pos.x, 0.5, pos.z, 0x8b5a36, 12);
    this.state.shakeIntensity = 0.25;

    if (b.type === 'storehouse') {
      this.state.mode = 'GAME_OVER';
      updateRecords(this.state);
      audio.gameOver();
      this.cb.onGameOver();
    } else {
      this.state.meshDirty = true;
      if (b.type === 'barracks') this.syncBarracksAllies();
      this.recomputeVillageFlow();
    }
  }

  stepRaid(dt) {
    const rd = this.state.raidData;
    if (!rd) return;
    const pl = this.state.player;
    const defenders = [{ isHero: true, x: pl.x, z: pl.z }, ...(rd.allies || [])];

    const pickTarget = (ox, oz, maxDist) => {
      let best = null;
      let bestD = maxDist;
      for (const df of defenders) {
        const d = Math.hypot(df.x - ox, df.z - oz);
        if (d < bestD) {
          bestD = d;
          best = df;
        }
      }
      return { best, dist: bestD };
    };

    // Enemy towers shoot dodgeable bolts at nearest defender (hero or ally)
    for (const b of rd.buildings) {
      if (b.type !== 'tower') continue;
      b.cooldown = Math.max(0, (b.cooldown || 0) - dt);
      const pos = gridToWorld(b.gx, b.gz);
      const { best, dist } = pickTarget(pos.x, pos.z, b.range);
      if (best) {
        const dx = best.x - pos.x;
        const dz = best.z - pos.z;
        b.aimAngle = Math.atan2(dx, dz);
        if (b.cooldown <= 0) {
          b.cooldown = b.fireRate;
          const spd = 7.0;
          this.state.projectiles.push({
            id: genId('p'),
            kind: 'enemy',
            x: pos.x,
            y: 1.75,
            z: pos.z,
            vx: (dx / (dist || 1)) * spd,
            vy: 0,
            vz: (dz / (dist || 1)) * spd,
            damage: b.damage,
            isEnemy: true,
            life: 1.8,
          });
          audio.towerShoot();
        }
      }
    }

    // Raid guards chase & fight nearest defender (hero or ally)
    for (const g of [...rd.guards]) {
      if (g.hitFlash > 0) g.hitFlash = Math.max(0, g.hitFlash - dt);
      if (g.attackTimer > 0) g.attackTimer = Math.max(0, g.attackTimer - dt);
      if (g.kind === 'boss') {
        const busy = this.stepBossSpecials(g, dt, true, rd.guards);
        if (this.state.mode !== 'RAID') return;
        if (busy) continue;
      }
      const { best, dist } = pickTarget(g.x, g.z, 14);
      if (!best) continue;
      if (dist < 6.0) g.aggro = true;
      if (!g.aggro) continue;

      const dx = best.x - g.x;
      const dz = best.z - g.z;
      g.facing = Math.atan2(dx, dz);
      const stopRange = g.kind === 'archer' ? (g.range || 5.0) : 1.05;
      if (dist > stopRange) {
        g.walkCycle += dt;
        g.x += (dx / (dist || 1)) * g.speed * dt;
        g.z += (dz / (dist || 1)) * g.speed * dt;
      } else if (g.attackTimer <= 0) {
        g.attackTimer = g.attackRate;
        if (g.kind === 'archer') {
          const spd = 8.5;
          this.state.projectiles.push({
            id: genId('p'),
            kind: 'enemy',
            x: g.x,
            y: 1.0,
            z: g.z,
            vx: (dx / (dist || 1)) * spd,
            vy: 0,
            vz: (dz / (dist || 1)) * spd,
            damage: g.damage,
            isEnemy: true,
            life: 1.2,
          });
        } else if (best.isHero) {
          this.damagePlayer(g.damage);
          if (this.state.mode !== 'RAID') return;
        } else {
          best.hp -= g.damage;
          this.spawnParticles(best.x, 0.5, best.z, 0x62b7f5, 3);
          this.spawnFloatingText(best.x, 1.4, best.z, `-${g.damage}`, '#ff8d7a');
          if (best.hp <= 0) {
            const ai = rd.allies.indexOf(best);
            if (ai !== -1) rd.allies.splice(ai, 1);
          }
        }
      }
    }
  }

  damagePlayer(amount) {
    const pl = this.state.player;
    if (pl.invulnTimer > 0) return;
    pl.hp = Math.max(0, pl.hp - amount);
    pl.invulnTimer = 0.4;
    this.spawnFloatingText(pl.x, 1.7, pl.z, `-${amount}`, '#ff6f59');
    this.state.shakeIntensity = 0.16;
    vibrate(22);

    if (pl.hp <= 0) {
      if (this.state.mode === 'RAID') {
        this.returnFromRaid(true);
      } else {
        // In village defense, hero revives at Storehouse with full HP after a quick knockback
        const sh = this.getVillageStorehouse();
        if (sh) {
          const pos = gridToWorld(sh.gx, sh.gz);
          pl.x = pos.x;
          pl.z = Math.min(HALF_GRID - 0.5, pos.z + 1.15);
        }
        pl.hp = pl.maxHp;
        pl.invulnTimer = 1.5;
        this.cb.toast('Knocked back to the Storehouse!');
      }
    }
  }

  stepProjectiles(dt) {
    const startMode = this.state.mode;
    const goblins = this.getActiveGoblins();
    for (let i = this.state.projectiles.length - 1; i >= 0; i--) {
      const p = this.state.projectiles[i];
      if (!p) continue;
      p.life -= dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;

      if (p.kind === 'mortar') {
        p.vy -= 14.0 * dt;
        p.y += p.vy * dt;
        if (p.y <= 0.25 || p.life <= 0) {
          this.spawnParticles(p.x, 0.4, p.z, 0xff7b36, 12);
          this.state.shakeIntensity = Math.max(this.state.shakeIntensity, 0.14);
          audio.mortarBoom();
          for (let gi = goblins.length - 1; gi >= 0; gi--) {
            const g = goblins[gi];
            if (Math.hypot(p.x - g.x, p.z - g.z) <= (p.splashRadius || 1.85)) {
              g.hp -= p.damage;
              g.hitFlash = 0.2;
              this.spawnFloatingText(g.x, 1.5, g.z, `-${p.damage}`, '#ffb35c');
              if (g.hp <= 0) {
                this.handleGoblinDefeated(g, gi, goblins);
              }
            }
          }
          this.state.projectiles.splice(i, 1);
        }
        continue;
      }

      if (p.life <= 0) {
        this.state.projectiles.splice(i, 1);
        continue;
      }

      if (p.isEnemy) {
        const d = Math.hypot(p.x - this.state.player.x, p.z - this.state.player.z);
        if (d < 0.55) {
          this.damagePlayer(p.damage);
          if (this.state.mode !== startMode) return;
          this.state.projectiles.splice(i, 1);
          continue;
        }
        const allies =
          this.state.mode === 'RAID' && this.state.raidData
            ? this.state.raidData.allies
            : (this.state.allies || []);
        let hitAlly = false;
        for (let ai = allies.length - 1; ai >= 0; ai--) {
          const a = allies[ai];
          if (Math.hypot(p.x - a.x, p.z - a.z) < 0.55) {
            a.hp -= p.damage;
            this.spawnParticles(a.x, 0.5, a.z, 0x62b7f5, 3);
            this.spawnFloatingText(a.x, 1.4, a.z, `-${p.damage}`, '#ff8d7a');
            if (a.hp <= 0) allies.splice(ai, 1);
            hitAlly = true;
            break;
          }
        }
        if (hitAlly) {
          this.state.projectiles.splice(i, 1);
          continue;
        }
        if (p.canHitBuildings && this.state.mode === 'VILLAGE') {
          const bMap = new Map();
          for (const b of this.state.buildings) bMap.set(`${b.gx},${b.gz}`, b);
          for (const b of this.state.buildings) {
            if (b.type === 'trap') continue;
            const pos = gridToWorld(b.gx, b.gz);
            if (Math.hypot(p.x - pos.x, p.z - pos.z) < 0.6) {
              b.hp -= p.damage;
              b.wobble = 0.28;
              this.spawnParticles(pos.x, 0.5, pos.z, 0xd4a46a, 4);
              this.state.projectiles.splice(i, 1);
              if (b.hp <= 0) {
                this.handleVillageBuildingDestroyed(b, bMap);
                if (this.state.mode !== startMode) return;
              }
              break;
            }
          }
        }
      } else {
        let hit = false;
        for (let gi = goblins.length - 1; gi >= 0; gi--) {
          const g = goblins[gi];
          if (Math.hypot(p.x - g.x, p.z - g.z) < 0.55) {
            g.hp -= p.damage;
            g.hitFlash = 0.15;
            g.aggro = true;
            const pCol = p.kind === 'allyArrow' ? 0xffe46b : p.kind === 'heroArrow' ? 0x8ef7a2 : 0x70e5ff;
            const tCol = p.kind === 'allyArrow' ? '#fff09c' : p.kind === 'heroArrow' ? '#a6ffb8' : '#8ff0ff';
            this.spawnParticles(g.x, 0.6, g.z, pCol, 4);
            this.spawnFloatingText(g.x, 1.4, g.z, `-${p.damage}`, tCol);
            if (g.hp <= 0) {
              this.handleGoblinDefeated(g, gi, goblins);
            }
            hit = true;
            break;
          }
        }
        if (!hit && p.kind === 'heroArrow' && this.state.mode === 'VILLAGE' && this.state.wildChest) {
          const wcPos = gridToWorld(this.state.wildChest.gx, this.state.wildChest.gz);
          if (Math.hypot(p.x - wcPos.x, p.z - wcPos.z) < 0.65) {
            this.hitWildChest();
            hit = true;
          }
        }
        if (!hit && p.hitsRaidBuildings && this.state.mode === 'RAID' && this.state.raidData) {
          for (const b of this.state.raidData.buildings) {
            const pos = gridToWorld(b.gx, b.gz);
            if (Math.hypot(p.x - pos.x, p.z - pos.z) < 0.65) {
              b.hp -= p.damage;
              b.wobble = 0.28;
              this.spawnParticles(pos.x, 0.6, pos.z, 0x8ef7a2, 4);
              this.spawnFloatingText(pos.x, 1.4, pos.z, `-${p.damage}`, '#a6ffb8');
              for (const g of this.state.raidData.guards) g.aggro = true;
              if (b.hp <= 0) this.handleRaidBuildingDestroyed(b);
              hit = true;
              break;
            }
          }
        }
        if (hit) this.state.projectiles.splice(i, 1);
      }
    }
  }

  stepLootDrops(dt) {
    const pl = this.state.player;
    for (let i = this.state.lootDrops.length - 1; i >= 0; i--) {
      const l = this.state.lootDrops[i];
      l.age += dt;
      const dx = pl.x - l.x;
      const dz = pl.z - l.z;
      const d = Math.hypot(dx, dz);
      const magnetRange = l.fromRaidVault ? 4.8 : 2.8;
      if (d < magnetRange) {
        const pull = 6.5;
        l.x += (dx / (d || 1)) * pull * dt;
        l.z += (dz / (d || 1)) * pull * dt;
      }
      if (d < 0.72) {
        this.state.resources.loot += l.amount;
        if (this.state.mode === 'RAID' && this.state.raidData) {
          this.state.raidData.raidLootEarned += l.amount;
        }
        this.spawnFloatingText(pl.x, 1.8, pl.z, `+${l.amount} Loot`, '#ffd857');
        audio.lootPickup();
        this.state.lootDrops.splice(i, 1);
      }
    }
  }
}
