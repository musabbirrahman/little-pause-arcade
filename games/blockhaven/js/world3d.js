import * as THREE from 'three';
import {
  BUILDINGS,
  DAY_DURATION,
  GRID_SIZE,
  HALF_GRID,
  getMortarStats,
  getTerrainKind,
  getTowerStats,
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
  createCampfireMesh,
  createCloudMesh,
  createFlowerClusterMesh,
  createGoblinMesh,
  createHeroMesh,
  createIronMesh,
  createLootPickupMesh,
  createMerchantMesh,
  createMoonMesh,
  createProjectileMesh,
  createReedMesh,
  createRockMesh,
  createSheepMesh,
  createStoneBridgeTileMesh,
  createSunMesh,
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
    this.scene.fog = new THREE.Fog(0x95c5db, 34, 86);

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 160);
    this.camPos = new THREE.Vector3(0, 12, 11);
    this.camTarget = new THREE.Vector3(0, 0, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.prepend(this.renderer.domElement);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.container);
    }

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0xfff8e6, 0x456341, 0.9);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff1d4, 1.15);
    this.dirLight.position.set(16, 24, 14);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 76;
    this.dirLight.shadow.camera.left = -24;
    this.dirLight.shadow.camera.right = 24;
    this.dirLight.shadow.camera.top = 24;
    this.dirLight.shadow.camera.bottom = -24;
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
    this.outerGround = new THREE.Mesh(new THREE.RingGeometry(HALF_GRID, HALF_GRID + 30, 4), this.outerGroundMat);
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

    // River, Bridges, Biomes, Territory Boundary, Clouds, Fireflies, Weather, Torch Pool
    this.terrainGroup = new THREE.Group();
    this.waterMeshes = [];
    this.buildVillageTerrain();
    this.scene.add(this.terrainGroup);

    this.raidDecorGroup = new THREE.Group();
    this.raidCampfires = [];
    for (const [cx, cz] of [[-2.5, 4.5], [2.5, 4.5]]) {
      const cf = createCampfireMesh();
      cf.position.set(cx, 0, cz);
      this.raidDecorGroup.add(cf);
      this.raidCampfires.push(cf);
    }
    this.raidDecorGroup.visible = false;
    this.scene.add(this.raidDecorGroup);

    this.boundaryGroup = new THREE.Group();
    this.scene.add(this.boundaryGroup);

    this.cloudGroup = new THREE.Group();
    this.clouds = [];
    this.buildClouds();
    this.scene.add(this.cloudGroup);

    this.sunMesh = createSunMesh();
    this.moonMesh = createMoonMesh();
    this.scene.add(this.sunMesh, this.moonMesh);

    this.fireflies = this.createFireflies();
    this.fireflies.visible = false;
    this.scene.add(this.fireflies);

    this.weatherMat = new THREE.PointsMaterial({ color: 0xaad4f5, size: 0.2, transparent: true, opacity: 0.72 });
    this.weatherPoints = this.createWeatherParticles();
    this.weatherPoints.visible = false;
    this.scene.add(this.weatherPoints);

    this.torchPool = [];
    for (let i = 0; i < 4; i++) {
      const pt = new THREE.PointLight(0xffad4c, 0, 9.5, 1.8);
      this.scene.add(pt);
      this.torchPool.push(pt);
    }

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

    this.ghostMesh = new THREE.Group();
    this.ghostMat = new THREE.MeshLambertMaterial({
      color: 0x5de685,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.ghostRingMat = new THREE.MeshBasicMaterial({
      color: 0x5de685,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ghostTileRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 4), this.ghostRingMat);
    ghostTileRing.rotation.x = -Math.PI / 2;
    ghostTileRing.rotation.z = Math.PI / 4;
    ghostTileRing.position.y = 0.05;
    this.ghostMesh.add(ghostTileRing);
    this.ghostSilhouette = null;
    this.ghostKey = '';
    this.ghostMesh.visible = false;
    this.scene.add(this.ghostMesh);

    // Tower / Mortar / Frost Range Rings
    this.rangeRingGroup = new THREE.Group();
    this.rangeOuterMat = new THREE.MeshBasicMaterial({
      color: 0x5dd5ff,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.rangeOuterRing = new THREE.Mesh(new THREE.RingGeometry(0.955, 1.0, 56), this.rangeOuterMat);
    this.rangeOuterRing.rotation.x = -Math.PI / 2;
    this.rangeOuterRing.position.y = 0.07;

    this.rangeFillMat = new THREE.MeshBasicMaterial({
      color: 0x5dd5ff,
      transparent: true,
      opacity: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.rangeFillDisc = new THREE.Mesh(new THREE.CircleGeometry(1.0, 56), this.rangeFillMat);
    this.rangeFillDisc.rotation.x = -Math.PI / 2;
    this.rangeFillDisc.position.y = 0.06;

    this.rangeMinMat = new THREE.MeshBasicMaterial({
      color: 0xff6f59,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.rangeMinRing = new THREE.Mesh(new THREE.RingGeometry(0.94, 1.0, 40), this.rangeMinMat);
    this.rangeMinRing.rotation.x = -Math.PI / 2;
    this.rangeMinRing.position.y = 0.075;

    this.rangeRingGroup.add(this.rangeFillDisc, this.rangeOuterRing, this.rangeMinRing);
    this.rangeRingGroup.visible = false;
    this.scene.add(this.rangeRingGroup);

    // Selected Building Golden Ring
    this.selectRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.57, 4),
      new THREE.MeshBasicMaterial({
        color: 0xffdf59,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.selectRing.rotation.x = -Math.PI / 2;
    this.selectRing.rotation.z = Math.PI / 4;
    this.selectRing.position.y = 0.06;
    this.selectRing.visible = false;
    this.scene.add(this.selectRing);

    // Boss Ground Slam Warning Ring
    this.bossSlamGroup = new THREE.Group();
    this.bossSlamOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0xff3b2f,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.bossSlamOuter.rotation.x = -Math.PI / 2;
    this.bossSlamOuter.position.y = 0.08;
    this.bossSlamFill = new THREE.Mesh(
      new THREE.CircleGeometry(1.0, 48),
      new THREE.MeshBasicMaterial({
        color: 0xff3b2f,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.bossSlamFill.rotation.x = -Math.PI / 2;
    this.bossSlamFill.position.y = 0.07;
    this.bossSlamGroup.add(this.bossSlamFill, this.bossSlamOuter);
    this.bossSlamGroup.visible = false;
    this.scene.add(this.bossSlamGroup);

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
    for (let i = -22; i <= 22; i += 2.4) {
      const spots = [
        [i, -20.4],
        [i, 20.4],
        [-20.4, i],
        [20.4, i],
      ];
      for (const [x, z] of spots) {
        if (Math.abs(x) < 19.1 && Math.abs(z) < 19.1) continue;
        const tree = createTreeMesh(Math.abs(Math.round(x + z)) % 2);
        tree.position.set(x + Math.sin(x * 3) * 0.4, 0, z + Math.cos(z * 3) * 0.4);
        tree.scale.setScalar(0.95 + Math.abs(Math.sin(x * z)) * 0.35);
        borderGroup.add(tree);
      }
    }
    this.scene.add(borderGroup);
  }

  buildVillageTerrain() {
    const sandCells = [];
    const quarryCells = [];
    const pathCells = [];

    for (let gz = 0; gz < GRID_SIZE; gz++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        const kind = getTerrainKind(gx, gz);
        const pos = gridToWorld(gx, gz);
        if (kind === 'bridge') {
          const waterUnder = createWaterTileMesh();
          waterUnder.position.set(pos.x, 0.01, pos.z);
          this.terrainGroup.add(waterUnder);

          const bridge = gz <= 10 ? createStoneBridgeTileMesh() : createBridgeTileMesh();
          bridge.position.set(pos.x, 0, pos.z);
          this.terrainGroup.add(bridge);
        } else if (kind === 'water') {
          const water = createWaterTileMesh();
          water.position.set(pos.x, 0.02, pos.z);
          water.userData.phase = gz * 0.5;
          this.terrainGroup.add(water);
          this.waterMeshes.push(water);
        } else if (kind === 'sand') {
          sandCells.push(pos);
          if ((gx * 13 + gz * 29) % 7 === 0) {
            const reed = createReedMesh();
            reed.position.set(pos.x + ((gx % 2) - 0.5) * 0.25, 0, pos.z);
            this.terrainGroup.add(reed);
          }
        } else if (kind === 'quarry') {
          quarryCells.push(pos);
        } else if (kind === 'path') {
          pathCells.push(pos);
        } else if ((gx * 37 + gz * 91) % 29 === 0 && !(gx >= 16 && gx <= 19 && gz >= 16 && gz <= 19)) {
          const fl = createFlowerClusterMesh((gx + gz) % 3);
          fl.position.set(pos.x, 0, pos.z);
          this.terrainGroup.add(fl);
        }
      }
    }

    const addInstancedOverlay = (cells, tex) => {
      if (cells.length === 0) return;
      const geo = new THREE.PlaneGeometry(1, 1);
      const mat = new THREE.MeshLambertMaterial({ map: tex });
      const inst = new THREE.InstancedMesh(geo, mat, cells.length);
      inst.receiveShadow = true;
      const dummy = new THREE.Object3D();
      cells.forEach((pos, i) => {
        dummy.position.set(pos.x, 0.008, pos.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      this.terrainGroup.add(inst);
    };

    addInstancedOverlay(sandCells, this.textures.sand);
    addInstancedOverlay(quarryCells, this.textures.quarryFloor);
    addInstancedOverlay(pathCells, this.textures.stonePath);
  }

  createWeatherParticles() {
    const geo = new THREE.BufferGeometry();
    const pts = [];
    for (let i = 0; i < 90; i++) {
      pts.push((Math.random() - 0.5) * 34, 1 + Math.random() * 14, (Math.random() - 0.5) * 34);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return new THREE.Points(geo, this.weatherMat);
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
    if (!w || !h) return;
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
    const duskT =
      state.mode === 'VILLAGE' && state.phase === 'DAY' && state.dayTimer <= 14
        ? 1 - Math.max(0, state.dayTimer) / 14
        : 0;

    let targetBg = new THREE.Color(0x95c5db);
    let targetDirIntensity = 1.15;
    let targetDirColor = new THREE.Color(0xfff1d4);
    let targetHemi = 0.9;

    if (isRaid) {
      targetBg = new THREE.Color(0x2d2438);
      targetDirIntensity = 0.72;
      targetDirColor = new THREE.Color(0xffb17a);
      targetHemi = 0.62;
    } else if (isNight) {
      targetBg = new THREE.Color(0x16223c);
      targetDirIntensity = 0.45;
      targetDirColor = new THREE.Color(0x90b3ff);
      targetHemi = 0.48;
    } else if (duskT > 0) {
      targetBg.lerp(new THREE.Color(0xe59d63), duskT * 0.85);
      targetDirColor.lerp(new THREE.Color(0xffb464), duskT * 0.9);
      targetDirIntensity = 1.15 - duskT * 0.35;
      targetHemi = 0.9 - duskT * 0.2;
    }

    this.scene.background.lerp(targetBg, Math.min(1, dt * 3));
    this.scene.fog.color.copy(this.scene.background);
    this.dirLight.intensity += (targetDirIntensity - this.dirLight.intensity) * Math.min(1, dt * 3);
    this.dirLight.color.lerp(targetDirColor, Math.min(1, dt * 3));
    this.hemiLight.intensity += (targetHemi - this.hemiLight.intensity) * Math.min(1, dt * 3);

    this.stars.visible = isNight || isRaid;
    this.fireflies.visible = isNight;
    this.cloudGroup.visible = !isNight;
    this.terrainGroup.visible = !isRaid;
    this.raidDecorGroup.visible = isRaid;
    this.boundaryGroup.visible = !isRaid;
    this.sheepGroup.visible = !isRaid;
    this.allyGroup.visible = true;

    // Sun & Moon arc
    const pl = state.player;
    const dayProg = state.phase === 'FOUNDING' ? 0.35 : 1 - Math.max(0, state.dayTimer) / DAY_DURATION;
    const sunAngle = -0.7 + dayProg * 1.4;
    this.sunMesh.visible = !isNight && !isRaid;
    this.sunMesh.position.set(pl.x + Math.sin(sunAngle) * 26, 20 + Math.cos(sunAngle) * 6, pl.z - 22);
    this.moonMesh.visible = isNight || isRaid;
    this.moonMesh.position.set(pl.x - 14, 22, pl.z - 22);

    this.groundMat.map = isRaid ? this.textures.grassRaid : this.textures.grass;
    this.groundMat.needsUpdate = true;
    this.outerGroundMat.color.setHex(isRaid ? 0x3b482f : isNight ? 0x2c4a31 : 0x4e7c44);

    this.gridHelper.material.opacity = state.buildMode && state.mode === 'VILLAGE' ? 0.52 : 0.16;

    // Gentle cloud drift, water shimmer, campfire flicker & weather
    const nowSec = performance.now() * 0.001;
    for (const c of this.clouds) {
      c.position.x += c.userData.speed * dt;
      if (c.position.x > 26) c.position.x = -26;
    }
    for (const w of this.waterMeshes) {
      w.position.y = 0.015 + Math.sin(nowSec * 2.4 + w.userData.phase) * 0.012;
    }
    if (isNight) {
      this.fireflies.position.y = Math.sin(nowSec * 1.5) * 0.12;
    }
    if (isRaid) {
      this.raidCampfires.forEach((cf, idx) => {
        if (cf.userData.flame) {
          cf.userData.flame.scale.y = 0.85 + Math.sin(nowSec * 14 + idx * 2) * 0.25;
        }
      });
    }

    // Subtle weather on Day 2+ (autumn leaves on even days, light rain on every 3rd day)
    const isRain = !isRaid && state.day >= 2 && state.day % 3 === 0;
    const isLeaves = !isRaid && state.day >= 2 && !isRain && state.day % 2 === 0;
    if (isRain || isLeaves) {
      this.weatherPoints.visible = true;
      this.weatherMat.color.setHex(isRain ? 0xaad4f5 : 0xe8a84a);
      this.weatherMat.size = isRain ? 0.16 : 0.22;
      const posAttr = this.weatherPoints.geometry.getAttribute('position');
      for (let i = 0; i < posAttr.count; i++) {
        let x = posAttr.getX(i);
        let y = posAttr.getY(i);
        let z = posAttr.getZ(i);
        y -= (isRain ? 11.5 : 1.8) * dt;
        x += (isRain ? -1.0 : Math.sin(nowSec + i) * 0.9) * dt;
        if (y < 0.1) {
          y = 13 + Math.random() * 2;
          x = pl.x + (Math.random() - 0.5) * 30;
          z = pl.z + (Math.random() - 0.5) * 30;
        }
        posAttr.setXYZ(i, x, y, z);
      }
      posAttr.needsUpdate = true;
    } else {
      this.weatherPoints.visible = false;
    }

    // Pooled Night / Raid torchlights
    for (const pt of this.torchPool) pt.intensity = 0;
    if (isNight) {
      const lit = state.buildings
        .filter((b) => b.type === 'tower' || b.type === 'gate' || b.type === 'mortar' || b.type === 'barracks')
        .map((b) => {
          const pos = gridToWorld(b.gx, b.gz);
          return { pos, d: Math.hypot(pos.x - pl.x, pos.z - pl.z) };
        })
        .sort((a, b) => a.d - b.d)
        .slice(0, this.torchPool.length);
      lit.forEach((item, idx) => {
        this.torchPool[idx].position.set(item.pos.x, 1.8, item.pos.z);
        this.torchPool[idx].intensity = 1.65 + Math.sin(nowSec * 9 + idx) * 0.18;
      });
    } else if (isRaid) {
      this.torchPool[0].position.set(-2.5, 1.4, 4.5);
      this.torchPool[0].intensity = 1.9 + Math.sin(nowSec * 12) * 0.2;
      this.torchPool[1].position.set(2.5, 1.4, 4.5);
      this.torchPool[1].intensity = 1.9 + Math.cos(nowSec * 12) * 0.2;
      this.torchPool[2].position.set(-0.5, 2.0, -0.5);
      this.torchPool[2].intensity = 1.4;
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
      const t = b.animAge ?? 1;
      const pop = t < 1 ? (t < 0.62 ? 0.25 + (t / 0.62) * 0.87 : 1.12 - ((t - 0.62) / 0.38) * 0.12) : 1;
      const w = b.wobble || 0;
      if (w > 0) {
        const osc = Math.sin(w * 46) * (w / 0.28);
        m.rotation.z = osc * 0.15;
        m.scale.set(
          pop * (1 + Math.abs(osc) * 0.08),
          pop * (1 - Math.abs(osc) * 0.09),
          pop * (1 + Math.abs(osc) * 0.08)
        );
      } else {
        m.rotation.z = 0;
        m.scale.setScalar(pop);
      }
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
      const isWindup = g.kind === 'boss' && g.slamTelegraph > 0;
      m.userData.armPivot.rotation.x = isWindup ? -2.4 : g.attackTimer > 0.7 ? -1.1 : -swing * 0.4;
      const s = m.userData.baseScale * (g.hitFlash > 0 ? 1.12 : 1.0);
      if (isWindup) {
        m.scale.set(s * 1.08, s * 0.9, s * 1.08);
      } else {
        m.scale.setScalar(s);
      }
    }

    const slammingBoss = activeGoblins.find((g) => g.kind === 'boss' && g.slamTelegraph > 0);
    if (slammingBoss) {
      const r = slammingBoss.slamRadius || 2.85;
      const progress = Math.max(
        0,
        Math.min(1, 1 - slammingBoss.slamTelegraph / (slammingBoss.slamMaxTelegraph || 1.0))
      );
      this.bossSlamGroup.visible = true;
      this.bossSlamGroup.position.set(slammingBoss.slamX, 0, slammingBoss.slamZ);
      this.bossSlamOuter.scale.set(r, r, 1);
      const fillR = r * (0.15 + 0.85 * progress);
      this.bossSlamFill.scale.set(fillR, fillR, 1);
    } else {
      this.bossSlamGroup.visible = false;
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

    // Ghost preview, Range Ring & Selected Building Ring
    this.rangeRingGroup.visible = false;
    this.selectRing.visible = false;
    if (state.mode === 'VILLAGE' && state.buildMode) {
      this.updateGhostSilhouette(state.selectedBuild, state.upgrades);
      const pos = gridToWorld(state.ghostTile.gx, state.ghostTile.gz);
      this.ghostMesh.visible = true;
      this.ghostMesh.position.set(pos.x, 0, pos.z);
      const col =
        state.selectedBuild === 'demolish'
          ? state.ghostTile.valid
            ? 0xf2a744
            : 0x888888
          : state.ghostTile.valid
          ? 0x5de685
          : 0xe85143;
      this.ghostMat.color.setHex(col);
      this.ghostRingMat.color.setHex(col);
      this.updateRangeRingFor(state.selectedBuild, pos.x, pos.z, state.upgrades, !state.ghostTile.valid);
    } else {
      this.ghostMesh.visible = false;
      if (state.mode === 'VILLAGE' && state.selectedBuildingId) {
        const sb = state.buildings.find((b) => b.id === state.selectedBuildingId);
        if (sb) {
          const spos = gridToWorld(sb.gx, sb.gz);
          this.selectRing.visible = true;
          this.selectRing.position.set(spos.x, 0.06, spos.z);
          const pulse = 1 + Math.sin(performance.now() * 0.006) * 0.06;
          this.selectRing.scale.set(pulse, pulse, 1);
          this.updateRangeRingFor(sb.type, spos.x, spos.z, state.upgrades, false);
        }
      }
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

  updateGhostSilhouette(type, upgrades) {
    const key = `${type}:${upgrades.walls}:${upgrades.towers}:${upgrades.storehouse}`;
    if (key === this.ghostKey) return;
    this.ghostKey = key;

    if (this.ghostSilhouette) {
      this.ghostMesh.remove(this.ghostSilhouette);
      this.ghostSilhouette = null;
    }

    if (type === 'demolish') {
      const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.86, 0.86), this.ghostMat);
      boxMesh.position.y = 0.43;
      this.ghostSilhouette = boxMesh;
      this.ghostMesh.add(boxMesh);
      return;
    }

    const mesh = createBuildingMesh(type, upgrades, false, 0);
    const toRemove = [];
    mesh.traverse((child) => {
      if (child.isLight) {
        toRemove.push(child);
      } else if (child.isMesh) {
        child.material = this.ghostMat;
        child.castShadow = false;
        child.receiveShadow = false;
      }
    });
    for (const light of toRemove) {
      if (light.parent) light.parent.remove(light);
    }
    this.ghostSilhouette = mesh;
    this.ghostMesh.add(mesh);
  }

  updateRangeRingFor(type, wx, wz, upgrades, invalid = false) {
    let r = 0;
    let minR = 0;
    let baseCol = 0x5dd5ff;
    if (type === 'tower') {
      r = getTowerStats(upgrades).range;
      baseCol = 0x5dd5ff;
    } else if (type === 'mortar') {
      const ms = getMortarStats(upgrades);
      r = ms.range;
      minR = ms.minRange;
      baseCol = 0xff9c42;
    } else if (type === 'frost') {
      r = BUILDINGS.frost.range;
      baseCol = 0x8ef2ff;
    } else {
      this.rangeRingGroup.visible = false;
      return;
    }

    const col = invalid ? 0xe85143 : baseCol;
    this.rangeRingGroup.visible = true;
    this.rangeRingGroup.position.set(wx, 0, wz);
    this.rangeOuterMat.color.setHex(col);
    this.rangeFillMat.color.setHex(col);
    this.rangeOuterRing.scale.set(r, r, 1);
    this.rangeFillDisc.scale.set(r, r, 1);
    if (minR > 0) {
      this.rangeMinRing.visible = true;
      this.rangeMinRing.scale.set(minR, minR, 1);
    } else {
      this.rangeMinRing.visible = false;
    }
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
          const kind = getTerrainKind(gx, gz);
          if (kind === 'water') {
            ctx.fillStyle = '#3f9ec4';
            ctx.fillRect(gx * cellPx, gz * cellPx, Math.ceil(cellPx), Math.ceil(cellPx));
          } else if (kind === 'bridge') {
            ctx.fillStyle = gz <= 10 ? '#9aa3ab' : '#a47141';
            ctx.fillRect(gx * cellPx, gz * cellPx, Math.ceil(cellPx), Math.ceil(cellPx));
          } else if (kind === 'sand') {
            ctx.fillStyle = '#d5c592';
            ctx.fillRect(gx * cellPx, gz * cellPx, Math.ceil(cellPx), Math.ceil(cellPx));
          } else if (kind === 'quarry') {
            ctx.fillStyle = '#6f7982';
            ctx.fillRect(gx * cellPx, gz * cellPx, Math.ceil(cellPx), Math.ceil(cellPx));
          } else if (kind === 'path') {
            ctx.fillStyle = '#b8b099';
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
      ctx.fillRect(10 * cellPx, 10 * cellPx, 16 * cellPx, 16 * cellPx);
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
