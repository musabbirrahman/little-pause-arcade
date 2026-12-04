import * as THREE from 'three';
import {
  GRID_SIZE,
  HALF_GRID,
  getUnlockedBounds,
  gridToWorld,
  isBridgeCell,
  isWaterCell,
} from './config.js';
import { getTextures } from './textures.js';
import {
  createAllyMesh,
  createBoundaryPostMesh,
  createBridgeTileMesh,
  createBuildingMesh,
  createCloudMesh,
  createGhostMesh,
  createGoblinMesh,
  createHeroMesh,
  createIronMesh,
  createLootPickupMesh,
  createMerchantMesh,
  createProjectileMesh,
  createRockMesh,
  createSheepMesh,
  createTreeMesh,
  createWaterTileMesh,
  createWildChestMesh,
} from './meshes.js';

export class World3D {
  constructor(container, floatingLayer) {
    this.container = container;
    this.floatingLayer = floatingLayer;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x95c5db);
    this.scene.fog = new THREE.Fog(0x95c5db, 30, 74);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 130);
    this.camPos = new THREE.Vector3(0, 12, 11);
    this.camTarget = new THREE.Vector3(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.prepend(this.renderer.domElement);

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0xfff8e6, 0x456341, 0.9);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff1d4, 1.15);
    this.dirLight.position.set(14, 22, 12);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 64;
    this.dirLight.shadow.camera.left = -20;
    this.dirLight.shadow.camera.right = 20;
    this.dirLight.shadow.camera.top = 20;
    this.dirLight.shadow.camera.bottom = -20;
    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    // Ground & Surroundings
    this.textures = getTextures();
    this.groundMat = new THREE.MeshLambertMaterial({ map: this.textures.grass });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(GRID_SIZE, GRID_SIZE), this.groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);

    this.outerGroundMat = new THREE.MeshLambertMaterial({ color: 0x4e7c44 });
    this.outerGround = new THREE.Mesh(new THREE.RingGeometry(HALF_GRID, HALF_GRID + 28, 4), this.outerGroundMat);
    this.outerGround.rotation.x = -Math.PI / 2;
    this.outerGround.rotation.z = Math.PI / 4;
    this.outerGround.position.y = -0.02;
    this.outerGround.receiveShadow = true;
    this.scene.add(this.outerGround);

    this.gridHelper = new THREE.GridHelper(GRID_SIZE, GRID_SIZE, 0x2f5335, 0x3b6340);
    this.gridHelper.position.y = 0.015;
    this.gridHelper.material.transparent = true;
    this.gridHelper.material.opacity = 0.22;
    this.scene.add(this.gridHelper);

    this.buildTreelineBorder();

    // River, Bridge, Territory Boundary, Clouds, Fireflies
    this.terrainGroup = new THREE.Group();
    this.waterMeshes = [];
    this.buildRiverAndBridge();
    this.scene.add(this.terrainGroup);

    this.boundaryGroup = new THREE.Group();
    this.scene.add(this.boundaryGroup);

    this.cloudGroup = new THREE.Group();
    this.clouds = [];
    this.buildClouds();
    this.scene.add(this.cloudGroup);

    this.fireflies = this.createFireflies();
    this.fireflies.visible = false;
    this.scene.add(this.fireflies);

    // Dynamic entity groups
    this.buildingGroup = new THREE.Group();
    this.nodeGroup = new THREE.Group();
    this.sheepGroup = new THREE.Group();
    this.allyGroup = new THREE.Group();
    this.goblinGroup = new THREE.Group();
    this.projGroup = new THREE.Group();
    this.particleGroup = new THREE.Group();
    this.lootGroup = new THREE.Group();
    this.scene.add(
      this.buildingGroup,
      this.nodeGroup,
      this.sheepGroup,
      this.allyGroup,
      this.goblinGroup,
      this.projGroup,
      this.particleGroup,
      this.lootGroup
    );

    this.buildingMeshes = new Map();
    this.nodeMeshes = new Map();
    this.sheepMeshes = new Map();
    this.allyMeshes = new Map();
    this.goblinMeshes = new Map();
    this.projMeshes = new Map();
    this.particleMeshes = [];
    this.lootMeshes = new Map();

    this.heroMesh = createHeroMesh(1);
    this.heroAxeLevel = 1;
    this.scene.add(this.heroMesh);

    this.ghostMesh = createGhostMesh();
    this.ghostMesh.visible = false;
    this.scene.add(this.ghostMesh);

    // Night stars
    this.stars = this.createStarfield();
    this.stars.visible = false;
    this.scene.add(this.stars);

    this.merchantMesh = createMerchantMesh();
    this.merchantMesh.visible = false;
    this.scene.add(this.merchantMesh);

    this.wildChestMesh = createWildChestMesh();
    this.wildChestMesh.visible = false;
    this.scene.add(this.wildChestMesh);

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.hpEls = new Map();
    this.floatEls = new Map();
  }

  buildTreelineBorder() {
    const borderGroup = new THREE.Group();
    for (let i = -18; i <= 18; i += 2.4) {
      const spots = [
        [i, -16.4],
        [i, 16.4],
        [-16.4, i],
        [16.4, i],
      ];
      for (const [x, z] of spots) {
        if (Math.abs(x) < 15.1 && Math.abs(z) < 15.1) continue;
        const tree = createTreeMesh(Math.abs(Math.round(x + z)) % 2);
        tree.position.set(x + Math.sin(x * 3) * 0.4, 0, z + Math.cos(z * 3) * 0.4);
        tree.scale.setScalar(0.95 + Math.abs(Math.sin(x * z)) * 0.35);
        borderGroup.add(tree);
      }
    }
    this.scene.add(borderGroup);
  }

  buildRiverAndBridge() {
    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        if (isBridgeCell(gx, gz)) {
          const waterUnder = createWaterTileMesh();
          const pos = gridToWorld(gx, gz);
          waterUnder.position.set(pos.x, 0.01, pos.z);
          this.terrainGroup.add(waterUnder);

          const bridge = createBridgeTileMesh();
          bridge.position.set(pos.x, 0, pos.z);
          this.terrainGroup.add(bridge);
        } else if (isWaterCell(gx, gz)) {
          const water = createWaterTileMesh();
          const pos = gridToWorld(gx, gz);
          water.position.set(pos.x, 0.02, pos.z);
          water.userData.phase = gz * 0.5;
          this.terrainGroup.add(water);
          this.waterMeshes.push(water);
        }
      }
    }
  }

  buildClouds() {
    for (let i = 0; i < 8; i++) {
      const c = createCloudMesh();
      c.position.set(-18 + i * 5.2, 13.5 + (i % 3) * 0.9, -15 + ((i * 7) % 30));
      c.userData.speed = 0.35 + (i % 3) * 0.14;
      this.cloudGroup.add(c);
      this.clouds.push(c);
    }
  }

  createFireflies() {
    const geo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < 45; i++) {
      pts.push((Math.random() - 0.5) * 24, 0.5 + Math.random() * 1.8, (Math.random() - 0.5) * 24);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffe47a, size: 0.18, transparent: true, opacity: 0.85 }));
  }

  rebuildTerritoryBoundary(storehouseLevel) {
    while (this.boundaryGroup.children.length > 0) {
      this.boundaryGroup.remove(this.boundaryGroup.children[0]);
    }
    const b = getUnlockedBounds(storehouseLevel);
    if (b.size >= GRID_SIZE) return;

    const minW = b.min - HALF_GRID;
    const maxW = b.max - HALF_GRID + 1;
    const span = maxW - minW;
    const mid = (minW + maxW) / 2;

    const lineMat = new THREE.MeshBasicMaterial({
      color: 0xf4c752,
      transparent: true,
      opacity: 0.45,
    });
    const thick = 0.08;
    const bars = [
      [span, thick, mid, minW],
      [span, thick, mid, maxW],
      [thick, span, minW, mid],
      [thick, span, maxW, mid],
    ];
    for (const [w, d, x, z] of bars) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), lineMat);
      m.position.set(x, 0.03, z);
      this.boundaryGroup.add(m);
    }

    for (const [cx, cz] of [[minW, minW], [maxW, minW], [minW, maxW], [maxW, maxW]]) {
      const post = createBoundaryPostMesh();
      post.position.set(cx, 0, cz);
      this.boundaryGroup.add(post);
    }
  }

  createStarfield() {
    const geo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < 120; i++) {
      pts.push((Math.random() - 0.5) * 44, 12 + Math.random() * 14, (Math.random() - 0.5) * 44);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xfff5d4, size: 0.25 }));
  }

  resize() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  screenToGrid(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    const gx = Math.floor(hit.x + HALF_GRID);
    const gz = Math.floor(hit.z + HALF_GRID);
    if (gx < 0 || gx >= GRID_SIZE || gz < 0 || gz >= GRID_SIZE) return null;
    return { gx, gz };
  }

  rebuildHeroIfNeeded(axeLevel) {
    if (this.heroAxeLevel === axeLevel) return;
    this.heroAxeLevel = axeLevel;
    this.scene.remove(this.heroMesh);
    this.heroMesh = createHeroMesh(axeLevel);
    this.scene.add(this.heroMesh);
  }

  syncMap(items, meshMap, parentGroup, creatorFn) {
    const liveIds = new Set(items.map((i) => i.id));
    for (const [id, mesh] of meshMap.entries()) {
      if (!liveIds.has(id)) {
        parentGroup.remove(mesh);
        meshMap.delete(id);
      }
    }
    for (const item of items) {
      if (!meshMap.has(item.id)) {
        const mesh = creatorFn(item);
        parentGroup.add(mesh);
        meshMap.set(item.id, mesh);
      }
    }
  }

  clearBuildingMeshes() {
    for (const mesh of this.buildingMeshes.values()) {
      this.buildingGroup.remove(mesh);
    }
    this.buildingMeshes.clear();
  }

  updateAtmosphere(state, dt) {
    const isNight = state.mode === 'VILLAGE' && state.phase === 'NIGHT';
    const isRaid = state.mode === 'RAID';

    const targetBg = isRaid
      ? new THREE.Color(0x2d2438)
      : isNight
      ? new THREE.Color(0x16223c)
      : new THREE.Color(0x95c5db);
    this.scene.background.lerp(targetBg, Math.min(1, dt * 3));
    this.scene.fog.color.copy(this.scene.background);

    const targetDirIntensity = isRaid ? 0.72 : isNight ? 0.45 : 1.15;
    this.dirLight.intensity += (targetDirIntensity - this.dirLight.intensity) * Math.min(1, dt * 3);

    const targetDirColor = isRaid
      ? new THREE.Color(0xffb17a)
      : isNight
      ? new THREE.Color(0x90b3ff)
      : new THREE.Color(0xfff1d4);
    this.dirLight.color.lerp(targetDirColor, Math.min(1, dt * 3));

    const targetHemi = isRaid ? 0.62 : isNight ? 0.48 : 0.9;
    this.hemiLight.intensity += (targetHemi - this.hemiLight.intensity) * Math.min(1, dt * 3);

    this.stars.visible = isNight || isRaid;
    this.fireflies.visible = isNight;
    this.cloudGroup.visible = !isNight;
    this.terrainGroup.visible = !isRaid;
    this.boundaryGroup.visible = !isRaid;
    this.sheepGroup.visible = !isRaid;
    this.allyGroup.visible = true;

    this.groundMat.map = isRaid ? this.textures.grassRaid : this.textures.grass;
    this.groundMat.needsUpdate = true;
    this.outerGroundMat.color.setHex(isRaid ? 0x3b482f : isNight ? 0x2c4a31 : 0x4e7c44);

    this.gridHelper.material.opacity = state.buildMode && state.mode === 'VILLAGE' ? 0.52 : 0.16;

    // Gentle cloud drift & water shimmer
    const nowSec = performance.now() * 0.001;
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 22) c.position.x = -22;
    }
    for (const w of this.waterMeshes) {
      w.position.y = 0.015 + Math.sin(nowSec * 2.4 + w.userData.phase) * 0.012;
    }
    if (isNight) {
      this.fireflies.position.y = Math.sin(nowSec * 1.5) * 0.12;
    }
  }

  render(state, dt) {
    this.updateAtmosphere(state, dt);
    this.rebuildHeroIfNeeded(state.upgrades.axe);

    if (state.territoryDirty) {
      this.rebuildTerritoryBoundary(state.upgrades.storehouse);
      state.territoryDirty = false;
    }

    if (state.meshDirty) {
      this.clearBuildingMeshes();
      state.meshDirty = false;
    }

    const activeBuildings = state.mode === 'RAID' && state.raidData ? state.raidData.buildings : state.buildings;
    const activeNodes = state.mode === 'RAID' ? [] : state.nodes;
    const activeGoblins =
      state.mode === 'RAID' && state.raidData
        ? state.raidData.guards
        : state.phase === 'NIGHT'
        ? state.goblins
        : (state.wildGuards || []);
    const activeSheep = state.mode === 'RAID' ? [] : (state.sheep || []);
    const activeAllies =
      state.mode === 'RAID' && state.raidData ? state.raidData.allies : (state.allies || []);

    if (state.mode === 'VILLAGE' && state.merchant?.active) {
      this.merchantMesh.visible = true;
      this.merchantMesh.position.set(state.merchant.x, Math.sin(performance.now() * 0.004) * 0.05, state.merchant.z);
    } else {
      this.merchantMesh.visible = false;
    }

    if (state.mode === 'VILLAGE' && state.wildChest) {
      const wcPos = gridToWorld(state.wildChest.gx, state.wildChest.gz);
      this.wildChestMesh.visible = true;
      this.wildChestMesh.position.set(wcPos.x, 0, wcPos.z);
    } else {
      this.wildChestMesh.visible = false;
    }

    const wallSet = new Set();
    for (const b of activeBuildings) {
      if (!b.isEnemy && (b.type === 'wall' || b.type === 'gate')) {
        wallSet.add(`${b.gx},${b.gz}`);
      }
    }

    // Sync buildings
    this.syncMap(activeBuildings, this.buildingMeshes, this.buildingGroup, (b) => {
      let conn = 0;
      if (!b.isEnemy && b.type === 'wall') {
        if (wallSet.has(`${b.gx},${b.gz - 1}`)) conn |= 1;
        if (wallSet.has(`${b.gx},${b.gz + 1}`)) conn |= 2;
        if (wallSet.has(`${b.gx + 1},${b.gz}`)) conn |= 4;
        if (wallSet.has(`${b.gx - 1},${b.gz}`)) conn |= 8;
      }
      return createBuildingMesh(b.type, state.upgrades, !!b.isEnemy, conn);
    });
    for (const b of activeBuildings) {
      const m = this.buildingMeshes.get(b.id);
      const pos = gridToWorld(b.gx, b.gz);
      m.position.set(pos.x, 0, pos.z);
      if (m.userData.turret && b.aimAngle !== undefined) {
        m.userData.turret.rotation.y = b.aimAngle;
      }
      if (m.userData.spinner) {
        if (b.type === 'lumbermill') m.userData.spinner.rotation.z += dt * 7;
        else m.userData.spinner.rotation.y += dt * 2.2;
      }
      if (m.userData.spikes) {
        m.userData.spikes.visible = !b.triggered;
      }
      if (m.userData.lanternLight) {
        m.userData.lanternLight.intensity = state.phase === 'NIGHT' ? 2.1 : 0.6;
      }
    }

    // Sync nodes
    this.syncMap(activeNodes, this.nodeMeshes, this.nodeGroup, (n) =>
      n.type === 'tree'
        ? createTreeMesh(n.variant)
        : n.type === 'iron'
        ? createIronMesh(n.variant)
        : createRockMesh(n.variant)
    );
    for (const n of activeNodes) {
      const m = this.nodeMeshes.get(n.id);
      const pos = gridToWorld(n.gx, n.gz);
      const jiggle = n.shake > 0 ? Math.sin(n.shake * 48) * 0.08 : 0;
      m.position.set(pos.x + jiggle, 0, pos.z);
    }

    // Sync sheep
    this.syncMap(activeSheep, this.sheepMeshes, this.sheepGroup, () => createSheepMesh());
    for (const s of activeSheep) {
      const m = this.sheepMeshes.get(s.id);
      m.position.set(s.x, Math.abs(Math.sin(s.walkCycle * 8)) * 0.05, s.z);
      m.rotation.y = s.facing;
    }

    // Sync allies
    this.syncMap(activeAllies, this.allyMeshes, this.allyGroup, (a) => createAllyMesh(a.role));
    for (const a of activeAllies) {
      const m = this.allyMeshes.get(a.id);
      m.position.set(a.x, 0, a.z);
      m.rotation.y = a.facing;
      const swing = Math.sin(a.walkCycle * 9) * 0.45;
      m.userData.leftLeg.rotation.x = swing;
      m.userData.rightLeg.rotation.x = -swing;
      m.userData.armPivot.rotation.x = a.attackTimer > 0.65 ? -1.1 : -swing * 0.35;
    }

    // Sync goblins
    this.syncMap(activeGoblins, this.goblinMeshes, this.goblinGroup, (g) => createGoblinMesh(g.kind));
    for (const g of activeGoblins) {
      const m = this.goblinMeshes.get(g.id);
      m.position.set(g.x, 0, g.z);
      m.rotation.y = g.facing;
      const swing = Math.sin(g.walkCycle * 9) * 0.45;
      m.userData.leftLeg.rotation.x = swing;
      m.userData.rightLeg.rotation.x = -swing;
      m.userData.armPivot.rotation.x = g.attackTimer > 0.7 ? -1.1 : -swing * 0.4;
      const s = m.userData.baseScale * (g.hitFlash > 0 ? 1.12 : 1.0);
      m.scale.setScalar(s);
    }

    // Sync projectiles
    this.syncMap(state.projectiles, this.projMeshes, this.projGroup, (p) =>
      createProjectileMesh(p.kind || (p.isEnemy ? 'enemy' : 'bolt'))
    );
    for (const p of state.projectiles) {
      const m = this.projMeshes.get(p.id);
      m.position.set(p.x, p.y, p.z);
      m.rotation.y = Math.atan2(p.vx, p.vz);
    }

    // Sync loot pickups
    this.syncMap(state.lootDrops, this.lootMeshes, this.lootGroup, () => createLootPickupMesh());
    for (const d of state.lootDrops) {
      const m = this.lootMeshes.get(d.id);
      m.position.set(d.x, Math.sin(d.age * 5) * 0.1 + 0.08, d.z);
      m.rotation.y = d.age * 3.2;
    }

    // Sync blocky particles
    while (this.particleMeshes.length < state.particles.length) {
      const pm = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.16, 0.16),
        new THREE.MeshLambertMaterial({ color: 0xffffff })
      );
      this.particleGroup.add(pm);
      this.particleMeshes.push(pm);
    }
    for (let i = 0; i < this.particleMeshes.length; i++) {
      const pm = this.particleMeshes[i];
      if (i < state.particles.length) {
        const p = state.particles[i];
        pm.visible = true;
        pm.position.set(p.x, p.y, p.z);
        pm.material.color.setHex(p.color);
        const s = Math.max(0.1, p.life / p.maxLife);
        pm.scale.setScalar(s);
      } else {
        pm.visible = false;
      }
    }

    // Hero animation
    const pl = state.player;
    this.heroMesh.position.set(pl.x, 0, pl.z);
    this.heroMesh.rotation.y = pl.facing + (pl.spinAnim > 0 ? (1 - pl.spinAnim) * Math.PI * 2 : 0);
    const legAngle = Math.sin(pl.walkCycle * 10) * 0.55;
    this.heroMesh.userData.leftLeg.rotation.x = legAngle;
    this.heroMesh.userData.rightLeg.rotation.x = -legAngle;
    this.heroMesh.userData.leftArm.rotation.x = -legAngle * 0.5;
    if (pl.swingAnim > 0) {
      const t = 1 - pl.swingAnim;
      this.heroMesh.userData.rightArmPivot.rotation.x = -1.6 + Math.sin(t * Math.PI) * 2.1;
    } else {
      this.heroMesh.userData.rightArmPivot.rotation.x = legAngle * 0.4;
    }

    // Ghost preview
    if (state.mode === 'VILLAGE' && state.buildMode) {
      const pos = gridToWorld(state.ghostTile.gx, state.ghostTile.gz);
      this.ghostMesh.visible = true;
      this.ghostMesh.position.set(pos.x, 0, pos.z);
      const col = state.selectedBuild === 'demolish'
        ? (state.ghostTile.valid ? 0xf2a744 : 0x888888)
        : (state.ghostTile.valid ? 0x5de685 : 0xe85143);
      this.ghostMesh.userData.mat.color.setHex(col);
      this.ghostMesh.userData.ringMat.color.setHex(col);
    } else {
      this.ghostMesh.visible = false;
    }

    // Camera follow with Orbit Yaw & Zoom
    const portrait = this.camera.aspect < 0.85;
    const zoom = state.camera?.zoom ?? 1.0;
    const yaw = state.camera?.yaw ?? 0;
    const dist = (portrait ? 12.6 : 11.0) * zoom;
    const camH = (portrait ? 13.2 : 11.6) * zoom;
    const shakeX = state.shakeIntensity > 0 ? (Math.random() - 0.5) * state.shakeIntensity : 0;
    const shakeZ = state.shakeIntensity > 0 ? (Math.random() - 0.5) * state.shakeIntensity : 0;

    const desiredCam = new THREE.Vector3(
      pl.x + Math.sin(yaw) * dist + shakeX,
      camH,
      pl.z + Math.cos(yaw) * dist + shakeZ
    );
    const desiredTarget = new THREE.Vector3(pl.x, 0.35, pl.z);
    this.camPos.lerp(desiredCam, Math.min(1, dt * 8));
    this.camTarget.lerp(desiredTarget, Math.min(1, dt * 9));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    this.dirLight.position.set(pl.x + 14, 22, pl.z + 12);
    this.dirLight.target.position.set(pl.x, 0, pl.z);
    this.dirLight.target.updateMatrixWorld();

    this.renderer.render(this.scene, this.camera);
    this.updateFloatingDOM(state, activeBuildings, activeGoblins, activeAllies);
  }

  renderMinimap(state, canvas) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const cellPx = w / GRID_SIZE;

    ctx.fillStyle = state.mode === 'RAID' ? '#2c3525' : '#2c4c30';
    ctx.fillRect(0, 0, w, h);

    if (state.mode === 'VILLAGE') {
      const b = getUnlockedBounds(state.upgrades.storehouse);
      ctx.fillStyle = '#689e50';
      ctx.fillRect(b.min * cellPx, b.min * cellPx, b.size * cellPx, b.size * cellPx);

      for (let gz = 0; gz < GRID_SIZE; gz++) {
        for (let gx = 0; gx < GRID_SIZE; gx++) {
          if (isWaterCell(gx, gz)) {
            ctx.fillStyle = '#3f9ec4';
            ctx.fillRect(gx * cellPx, gz * cellPx, Math.ceil(cellPx), Math.ceil(cellPx));
          } else if (isBridgeCell(gx, gz)) {
            ctx.fillStyle = '#a47141';
            ctx.fillRect(gx * cellPx, gz * cellPx, Math.ceil(cellPx), Math.ceil(cellPx));
          }
        }
      }

      for (const n of state.nodes) {
        ctx.fillStyle = n.type === 'tree' ? '#255a2a' : n.type === 'iron' ? '#6ad0f2' : '#8f979e';
        ctx.fillRect(n.gx * cellPx + 0.5, n.gz * cellPx + 0.5, Math.max(2, cellPx - 1), Math.max(2, cellPx - 1));
      }
      if (state.wildChest) {
        ctx.fillStyle = '#ffdf59';
        ctx.fillRect(state.wildChest.gx * cellPx, state.wildChest.gz * cellPx, 3.5, 3.5);
      }
      if (state.merchant?.active) {
        ctx.fillStyle = '#b97aff';
        ctx.fillRect((state.merchant.x + HALF_GRID) * cellPx - 2, (state.merchant.z + HALF_GRID) * cellPx - 2, 4, 4);
      }
    } else {
      ctx.fillStyle = '#4e5f3c';
      ctx.fillRect(6 * cellPx, 6 * cellPx, 16 * cellPx, 16 * cellPx);
    }

    const buildings = state.mode === 'RAID' && state.raidData ? state.raidData.buildings : state.buildings;
    for (const b of buildings) {
      if (b.isEnemy) {
        ctx.fillStyle = b.type === 'storehouse' ? '#f2c44e' : '#c94e3a';
      } else {
        const colMap = {
          storehouse: '#ffd85c',
          tower: '#5dd5ff',
          mortar: '#ff9642',
          frost: '#9cf4ff',
          barracks: '#4d98e8',
          lumbermill: '#9ed672',
          quarry: '#bfc7cf',
          gate: '#e3b278',
          trap: '#967652',
          wall: '#c7935b',
        };
        ctx.fillStyle = colMap[b.type] || '#c7935b';
      }
      ctx.fillRect(b.gx * cellPx, b.gz * cellPx, Math.max(2.5, cellPx), Math.max(2.5, cellPx));
    }

    const alliesList =
      state.mode === 'RAID' && state.raidData ? state.raidData.allies : (state.allies || []);
    ctx.fillStyle = '#62c4ff';
    for (const a of alliesList) {
      const mx = (a.x + HALF_GRID) * cellPx;
      const mz = (a.z + HALF_GRID) * cellPx;
      ctx.fillRect(mx - 1.5, mz - 1.5, 3, 3);
    }

    const goblins = state.mode === 'RAID' && state.raidData ? state.raidData.guards : state.goblins;
    ctx.fillStyle = '#ff3d2e';
    for (const g of goblins) {
      const mx = (g.x + HALF_GRID) * cellPx;
      const mz = (g.z + HALF_GRID) * cellPx;
      ctx.fillRect(mx - 1.5, mz - 1.5, 3, 3);
    }

    // Player marker
    const px = (state.player.x + HALF_GRID) * cellPx;
    const pz = (state.player.z + HALF_GRID) * cellPx;
    ctx.fillStyle = '#1b2620';
    ctx.beginPath();
    ctx.arc(px, pz, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(px, pz, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  updateFloatingDOM(state, buildings, goblins, allies = []) {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const project = (wx, wy, wz) => {
      const v = new THREE.Vector3(wx, wy, wz).project(this.camera);
      if (v.z > 1) return null;
      return {
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
      };
    };

    const activeHpIds = new Set();

    for (const b of buildings) {
      const showAlways = b.type === 'storehouse';
      if (!showAlways && b.hp >= b.maxHp) continue;
      const pos = gridToWorld(b.gx, b.gz);
      const scr = project(pos.x, b.type === 'storehouse' ? 2.15 : 1.7, pos.z);
      if (!scr) continue;
      const key = `b_${b.id}`;
      activeHpIds.add(key);
      let el = this.hpEls.get(key);
      if (!el) {
        el = document.createElement('div');
        el.className = `world-hp${b.type === 'storehouse' ? ' is-storehouse' : ''}${b.isEnemy && b.type === 'storehouse' ? ' is-raid-vault' : b.isEnemy ? ' is-enemy' : ''}`;
        el.innerHTML = '<div class="world-hp-fill"></div>';
        this.floatingLayer.appendChild(el);
        this.hpEls.set(key, el);
      }
      el.style.left = `${scr.x}px`;
      el.style.top = `${scr.y}px`;
      el.firstChild.style.width = `${Math.max(0, Math.min(100, (b.hp / b.maxHp) * 100))}%`;
    }

    for (const g of goblins) {
      if (g.hp >= g.maxHp) continue;
      const scr = project(g.x, 1.55, g.z);
      if (!scr) continue;
      const key = `g_${g.id}`;
      activeHpIds.add(key);
      let el = this.hpEls.get(key);
      if (!el) {
        el = document.createElement('div');
        el.className = 'world-hp is-enemy';
        el.innerHTML = '<div class="world-hp-fill"></div>';
        this.floatingLayer.appendChild(el);
        this.hpEls.set(key, el);
      }
      el.style.left = `${scr.x}px`;
      el.style.top = `${scr.y}px`;
      el.firstChild.style.width = `${Math.max(0, Math.min(100, (g.hp / g.maxHp) * 100))}%`;
    }

    for (const a of allies) {
      if (a.hp >= a.maxHp) continue;
      const scr = project(a.x, 1.5, a.z);
      if (!scr) continue;
      const key = `a_${a.id}`;
      activeHpIds.add(key);
      let el = this.hpEls.get(key);
      if (!el) {
        el = document.createElement('div');
        el.className = 'world-hp';
        el.innerHTML = '<div class="world-hp-fill"></div>';
        this.floatingLayer.appendChild(el);
        this.hpEls.set(key, el);
      }
      el.style.left = `${scr.x}px`;
      el.style.top = `${scr.y}px`;
      el.firstChild.style.width = `${Math.max(0, Math.min(100, (a.hp / a.maxHp) * 100))}%`;
    }

    for (const [key, el] of this.hpEls.entries()) {
      if (!activeHpIds.has(key)) {
        el.remove();
        this.hpEls.delete(key);
      }
    }

    const activeTxtIds = new Set();
    for (const ft of state.floatingTexts) {
      const scr = project(ft.x, ft.y, ft.z);
      if (!scr) continue;
      activeTxtIds.add(ft.id);
      let el = this.floatEls.get(ft.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'float-txt';
        el.textContent = ft.text;
        el.style.color = ft.color || '#ffffff';
        this.floatingLayer.appendChild(el);
        this.floatEls.set(ft.id, el);
      }
      el.style.left = `${scr.x}px`;
      el.style.top = `${scr.y}px`;
      el.style.opacity = `${Math.max(0, ft.life / ft.maxLife)}`;
    }
    for (const [id, el] of this.floatEls.entries()) {
      if (!activeTxtIds.has(id)) {
        el.remove();
        this.floatEls.delete(id);
      }
    }
  }
}
