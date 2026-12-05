import * as THREE from 'three';
import { getTextures } from './textures.js';

const geoPool = new Map();
const matPool = new Map();

function getBoxGeo(w, h, d) {
  const key = `${w}|${h}|${d}`;
  let geo = geoPool.get(key);
  if (!geo) {
    geo = new THREE.BoxGeometry(w, h, d);
    geoPool.set(key, geo);
  }
  return geo;
}

function getLambertMat(matOpts = {}) {
  const key = [
    matOpts.color ?? '',
    matOpts.map ? matOpts.map.uuid : '',
    matOpts.emissive ?? '',
    matOpts.emissiveIntensity ?? '',
    matOpts.transparent ? 1 : 0,
    matOpts.opacity ?? 1,
    matOpts.side ?? '',
  ].join('|');
  let mat = matPool.get(key);
  if (!mat) {
    mat = new THREE.MeshLambertMaterial(matOpts);
    matPool.set(key, mat);
  }
  return mat;
}

function box(w, h, d, matOpts) {
  const mesh = new THREE.Mesh(getBoxGeo(w, h, d), getLambertMat(matOpts));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createHeroMesh(axeLevel = 1) {
  const group = new THREE.Group();

  const skinMat = { color: 0xf1c29b };
  const tunicMat = { color: 0x3b6e56 };
  const pantsMat = { color: 0x454f5e };
  const hairMat = { color: 0x4b3425 };

  const leftLeg = box(0.22, 0.42, 0.22, pantsMat);
  leftLeg.position.set(-0.13, 0.21, 0);
  group.add(leftLeg);

  const rightLeg = box(0.22, 0.42, 0.22, pantsMat);
  rightLeg.position.set(0.13, 0.21, 0);
  group.add(rightLeg);

  const body = box(0.52, 0.54, 0.3, tunicMat);
  body.position.set(0, 0.69, 0);
  group.add(body);

  const belt = box(0.54, 0.1, 0.32, { color: 0x6b4428 });
  belt.position.set(0, 0.48, 0);
  group.add(belt);

  const head = box(0.44, 0.44, 0.44, skinMat);
  head.position.set(0, 1.18, 0);
  group.add(head);

  const hair = box(0.46, 0.15, 0.46, hairMat);
  hair.position.set(0, 1.36, 0);
  group.add(hair);

  const eyeL = box(0.06, 0.06, 0.04, { color: 0x1c2520 });
  eyeL.position.set(-0.1, 1.18, 0.22);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.1;
  group.add(eyeL, eyeR);

  const leftArm = box(0.18, 0.46, 0.18, tunicMat);
  leftArm.position.set(-0.36, 0.72, 0);
  group.add(leftArm);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.36, 0.88, 0);
  const rightArm = box(0.18, 0.46, 0.18, tunicMat);
  rightArm.position.set(0, -0.16, 0);
  rightArmPivot.add(rightArm);

  const axeHandle = box(0.08, 0.08, 0.62, { color: 0x7b4f2b });
  axeHandle.position.set(0, -0.34, 0.26);
  rightArmPivot.add(axeHandle);

  const bladeColors = [0xa8b3bd, 0xc7d4de, 0x6ec3e8, 0xf2c249, 0xc973ff];
  const axeBlade = box(0.09, 0.24, 0.2, { color: bladeColors[Math.min(4, axeLevel - 1)] });
  axeBlade.position.set(0, -0.28, 0.52);
  rightArmPivot.add(axeBlade);

  group.add(rightArmPivot);

  group.userData = {
    leftLeg,
    rightLeg,
    leftArm,
    rightArmPivot,
    axeBlade,
  };
  return group;
}

export function createTreeMesh(variant = 0) {
  const tex = getTextures();
  const group = new THREE.Group();
  const h = variant % 2 === 0 ? 1.1 : 1.3;

  const trunk = box(0.36, h, 0.36, { map: tex.bark });
  trunk.position.y = h / 2;
  group.add(trunk);

  const crown1 = box(0.92, 0.66, 0.92, { map: tex.leaves });
  crown1.position.y = h + 0.24;
  group.add(crown1);

  const crown2 = box(0.62, 0.46, 0.62, { map: tex.leaves });
  crown2.position.y = h + 0.7;
  group.add(crown2);

  return group;
}

export function createRockMesh(variant = 0) {
  const tex = getTextures();
  const group = new THREE.Group();

  const base = box(0.76, 0.48, 0.72, { map: tex.stone });
  base.position.set(0, 0.24, 0);
  group.add(base);

  const top = box(0.46, 0.36, 0.44, { map: tex.stone });
  top.position.set(variant % 2 === 0 ? 0.08 : -0.08, 0.56, -0.05);
  group.add(top);

  const chip = box(0.28, 0.26, 0.3, { map: tex.stone });
  chip.position.set(-0.24, 0.13, 0.2);
  group.add(chip);

  return group;
}

export function createBuildingMesh(type, upgrades = { walls: 1, towers: 1, storehouse: 1 }, isEnemy = false, conn = 0) {
  const tex = getTextures();
  const group = new THREE.Group();

  if (type === 'wall') {
    if (isEnemy) {
      const base = box(0.94, 0.95, 0.94, { map: tex.raidTimber });
      base.position.y = 0.475;
      group.add(base);
      const spike = box(0.22, 0.35, 0.22, { color: 0x452a20 });
      spike.position.y = 1.1;
      group.add(spike);
      return group;
    }

    const lvl = upgrades.walls || 1;
    const matOpts = lvl === 1 ? { map: tex.woodPlank } : lvl <= 3 ? { map: tex.wallStone } : { map: tex.wallFortress };
    const h = 0.9 + Math.min(3, lvl - 1) * 0.12;
    const base = box(0.86, h, 0.86, matOpts);
    base.position.y = h / 2;
    group.add(base);

    // Auto-connect arms: 1=N(-z), 2=S(+z), 4=E(+x), 8=W(-x)
    const armH = h * 0.82;
    if (conn & 1) {
      const a = box(0.46, armH, 0.24, matOpts);
      a.position.set(0, armH / 2, -0.44);
      group.add(a);
    }
    if (conn & 2) {
      const a = box(0.46, armH, 0.24, matOpts);
      a.position.set(0, armH / 2, 0.44);
      group.add(a);
    }
    if (conn & 4) {
      const a = box(0.24, armH, 0.46, matOpts);
      a.position.set(0.44, armH / 2, 0);
      group.add(a);
    }
    if (conn & 8) {
      const a = box(0.24, armH, 0.46, matOpts);
      a.position.set(-0.44, armH / 2, 0);
      group.add(a);
    }

    if (lvl >= 2) {
      const cap = box(0.92, 0.14, 0.92, { color: lvl >= 4 ? 0xd9b252 : 0x737b82 });
      cap.position.y = h + 0.05;
      group.add(cap);
    }
    // Small torch ember on wall top
    const torch = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xffc65c })
    );
    torch.position.y = h + (lvl >= 2 ? 0.16 : 0.08);
    group.add(torch);
    return group;
  }

  if (type === 'gate') {
    const postMat = { map: tex.woodPlank };
    const pL = box(0.22, 1.12, 0.26, postMat);
    pL.position.set(-0.38, 0.56, 0);
    const pR = box(0.22, 1.12, 0.26, postMat);
    pR.position.set(0.38, 0.56, 0);
    const arch = box(1.0, 0.24, 0.3, { map: tex.wallStone });
    arch.position.set(0, 1.18, 0);
    const bar = box(0.56, 0.12, 0.1, { color: 0x6b4423 });
    bar.position.set(0, 0.92, 0);
    const lantern = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.16, 0.16),
      new THREE.MeshBasicMaterial({ color: 0xffd56b })
    );
    lantern.position.set(0, 1.38, 0);
    group.add(pL, pR, arch, bar, lantern);
    return group;
  }

  if (type === 'lumbermill') {
    const base = box(0.98, 0.28, 0.98, { map: tex.woodPlank });
    base.position.y = 0.14;
    const roof = box(0.92, 0.14, 0.65, { map: tex.roofTile });
    roof.position.set(0, 0.95, -0.14);
    const postL = box(0.14, 0.72, 0.14, { map: tex.bark });
    postL.position.set(-0.36, 0.6, -0.34);
    const postR = postL.clone();
    postR.position.x = 0.36;
    const log1 = box(0.56, 0.18, 0.18, { map: tex.bark });
    log1.position.set(-0.12, 0.37, 0.22);
    const log2 = log1.clone();
    log2.position.set(-0.12, 0.55, 0.22);
    const spinner = box(0.42, 0.42, 0.06, { color: 0xc8d2da });
    spinner.position.set(0.24, 0.52, 0.16);
    group.add(base, roof, postL, postR, log1, log2, spinner);
    group.userData.spinner = spinner;
    return group;
  }

  if (type === 'quarry') {
    const rim = box(1.0, 0.34, 1.0, { map: tex.stone });
    rim.position.y = 0.17;
    const pit = box(0.68, 0.36, 0.68, { color: 0x363b40 });
    pit.position.y = 0.18;
    const ore1 = box(0.28, 0.28, 0.28, { map: tex.wallStone });
    ore1.position.set(-0.26, 0.46, -0.22);
    const ore2 = box(0.24, 0.22, 0.24, { map: tex.stone });
    ore2.position.set(0.26, 0.43, 0.22);
    const crane = box(0.12, 0.75, 0.12, { map: tex.woodPlank });
    crane.position.set(0.32, 0.65, -0.32);
    const arm = box(0.56, 0.1, 0.1, { map: tex.woodPlank });
    arm.position.set(0.08, 0.98, -0.14);
    group.add(rim, pit, ore1, ore2, crane, arm);
    return group;
  }

  if (type === 'trap') {
    const pad = box(0.92, 0.08, 0.92, { color: 0x4f4338 });
    pad.position.y = 0.04;
    group.add(pad);
    const spikes = new THREE.Group();
    for (const [sx, sz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) {
      const sp = box(0.12, 0.26, 0.12, { color: 0xd0d8df });
      sp.position.set(sx, 0.19, sz);
      spikes.add(sp);
    }
    group.add(spikes);
    group.userData.spikes = spikes;
    return group;
  }

  if (type === 'barracks') {
    const base = box(1.02, 0.68, 1.02, { map: tex.wallStone });
    base.position.y = 0.34;
    const roof = box(1.12, 0.26, 1.12, { color: 0x2f6496 });
    roof.position.y = 0.81;
    const crest = box(0.32, 0.34, 0.08, { color: 0x62b7f5 });
    crest.position.set(0, 0.42, 0.52);
    const flag = box(0.1, 0.5, 0.28, { color: 0x5bc0ff });
    flag.position.set(0.34, 1.16, 0);
    group.add(base, roof, crest, flag);
    return group;
  }

  if (type === 'mortar') {
    const base = box(0.98, 0.72, 0.98, { map: tex.wallStone });
    base.position.y = 0.36;
    const rim = box(0.84, 0.18, 0.84, { color: 0x474f57 });
    rim.position.y = 0.81;
    const turret = new THREE.Group();
    turret.position.y = 1.02;
    const mount = box(0.46, 0.28, 0.46, { color: 0x2f353b });
    const barrel = box(0.28, 0.28, 0.62, { color: 0x1e2226 });
    barrel.rotation.x = -0.45;
    barrel.position.set(0, 0.2, 0.2);
    const fuse = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xff7b36 })
    );
    fuse.position.set(0, 0.36, 0.42);
    turret.add(mount, barrel, fuse);
    group.add(base, rim, turret);
    group.userData.turret = turret;
    return group;
  }

  if (type === 'frost') {
    const base = box(0.86, 0.56, 0.86, { map: tex.wallStone });
    base.position.y = 0.28;
    const obelisk = box(0.42, 0.95, 0.42, {
      color: 0x7ae8ff,
      emissive: 0x2299cc,
      emissiveIntensity: 0.5,
    });
    obelisk.position.y = 1.02;
    const spinner = new THREE.Group();
    spinner.position.y = 1.12;
    const s1 = box(0.78, 0.12, 0.12, { color: 0xbef6ff, emissive: 0x44ccee, emissiveIntensity: 0.4 });
    const s2 = box(0.12, 0.12, 0.78, { color: 0xbef6ff, emissive: 0x44ccee, emissiveIntensity: 0.4 });
    spinner.add(s1, s2);
    group.add(base, obelisk, spinner);
    group.userData.spinner = spinner;
    return group;
  }

  if (type === 'tower') {
    const lvl = isEnemy ? 1 : upgrades.towers || 1;
    const baseMat = isEnemy ? { map: tex.raidTimber } : { map: tex.wallStone };
    const base = box(0.84, 1.35, 0.84, baseMat);
    base.position.y = 0.675;
    group.add(base);

    const deck = box(0.98, 0.22, 0.98, { map: isEnemy ? tex.raidTimber : tex.woodPlank });
    deck.position.y = 1.44;
    group.add(deck);

    const turret = new THREE.Group();
    turret.position.y = 1.72;

    const crystalColor = isEnemy ? 0xe84d3d : lvl >= 3 ? 0xf6c347 : 0x5ed2f5;
    const head = box(0.42, 0.34, 0.42, { color: isEnemy ? 0x3b241c : 0x4f5a66 });
    const crystal = box(0.24, 0.3, 0.24, { color: crystalColor, emissive: crystalColor, emissiveIntensity: 0.45 });
    crystal.position.y = 0.28;
    const barrel = box(0.14, 0.14, 0.46, { color: 0x262d35 });
    barrel.position.set(0, 0, 0.3);
    turret.add(head, crystal, barrel);
    group.add(turret);

    group.userData.turret = turret;
    return group;
  }

  if (type === 'storehouse') {
    if (isEnemy) {
      const base = box(1.18, 0.96, 1.18, { map: tex.raidTimber });
      base.position.y = 0.48;
      group.add(base);

      const goldCore = box(0.86, 0.42, 0.86, { map: tex.goldVault, emissive: 0x5c3c00, emissiveIntensity: 0.35 });
      goldCore.position.y = 1.16;
      group.add(goldCore);

      const crest = box(0.45, 0.35, 0.45, { map: tex.goldVault, emissive: 0x7a5000, emissiveIntensity: 0.4 });
      crest.position.y = 1.5;
      group.add(crest);
      return group;
    }

    const lvl = upgrades.storehouse || 1;
    const stoneBase = box(1.12, 0.42, 1.12, { map: tex.wallStone });
    stoneBase.position.y = 0.21;
    group.add(stoneBase);

    const walls = box(1.04, 0.72, 1.04, { map: lvl >= 3 ? tex.wallStone : tex.woodPlank });
    walls.position.y = 0.78;
    group.add(walls);

    const door = box(0.32, 0.46, 0.08, { color: 0x4d311b });
    door.position.set(0, 0.44, 0.54);
    group.add(door);

    const roof1 = box(1.18, 0.26, 1.18, { map: lvl >= 4 ? tex.goldVault : tex.roofTile });
    roof1.position.y = 1.27;
    group.add(roof1);

    const roof2 = box(0.82, 0.24, 0.82, { map: lvl >= 4 ? tex.goldVault : tex.roofTile });
    roof2.position.y = 1.51;
    group.add(roof2);

    if (lvl >= 2) {
      for (const [px, pz] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
        const pil = box(0.18, 1.12, 0.18, { map: lvl >= 3 ? tex.wallFortress : tex.wallStone });
        pil.position.set(px, 0.56, pz);
        group.add(pil);
      }
    }

    const lantern = box(0.24, 0.22, 0.24, {
      color: 0xffd56b,
      emissive: 0xffae34,
      emissiveIntensity: 0.65,
    });
    lantern.position.y = 1.73;
    group.add(lantern);

    const light = new THREE.PointLight(0xffb85c, 1.2, 8.5, 1.8);
    light.position.set(0, 1.9, 0);
    group.add(light);
    group.userData.lanternLight = light;

    return group;
  }

  return group;
}

export function createGoblinMesh(kind = 'normal') {
  const group = new THREE.Group();
  const scale =
    kind === 'boss'
      ? 1.65
      : kind === 'brute'
      ? 1.28
      : kind === 'scout'
      ? 0.86
      : 1.0;
  const skinColor =
    kind === 'boss'
      ? 0x3b6e2c
      : kind === 'brute'
      ? 0x4a7a38
      : kind === 'scout'
      ? 0x7dbf44
      : kind === 'sapper'
      ? 0x6ca83b
      : 0x5ca13e;
  const armorColor =
    kind === 'boss'
      ? 0x99241b
      : kind === 'brute'
      ? 0x8f3328
      : kind === 'archer'
      ? 0x454f63
      : kind === 'sapper'
      ? 0x5c3c28
      : kind === 'scout'
      ? 0x4e4234
      : 0x6b4b32;

  const leftLeg = box(0.18, 0.34, 0.18, { color: armorColor });
  leftLeg.position.set(-0.11, 0.17, 0);
  const rightLeg = box(0.18, 0.34, 0.18, { color: armorColor });
  rightLeg.position.set(0.11, 0.17, 0);
  group.add(leftLeg, rightLeg);

  const body = box(0.44, 0.44, 0.28, { color: armorColor });
  body.position.set(0, 0.54, 0);
  group.add(body);

  const head = box(0.38, 0.36, 0.38, { color: skinColor });
  head.position.set(0, 0.94, 0);
  group.add(head);

  if (kind === 'archer') {
    const hood = box(0.42, 0.18, 0.42, { color: 0x383f54 });
    hood.position.set(0, 1.12, 0);
    group.add(hood);
  } else if (kind === 'boss') {
    const crown = box(0.44, 0.16, 0.44, { color: 0xf4c742, emissive: 0x6b4b00, emissiveIntensity: 0.35 });
    crown.position.set(0, 1.18, 0);
    group.add(crown);
  }

  const earL = box(0.16, 0.1, 0.08, { color: skinColor });
  earL.position.set(-0.24, 0.96, 0);
  const earR = earL.clone();
  earR.position.x = 0.24;
  group.add(earL, earR);

  const eyeL = box(0.06, 0.06, 0.04, { color: 0xff3d2e, emissive: 0xff2200, emissiveIntensity: 0.8 });
  eyeL.position.set(-0.09, 0.96, 0.19);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.09;
  group.add(eyeL, eyeR);

  const armPivot = new THREE.Group();
  armPivot.position.set(0.28, 0.68, 0);
  const arm = box(0.15, 0.36, 0.15, { color: skinColor });
  arm.position.y = -0.14;
  armPivot.add(arm);

  if (kind === 'archer') {
    const bow = box(0.08, 0.4, 0.12, { color: 0x7b4f2b });
    bow.position.set(0, -0.2, 0.22);
    armPivot.add(bow);
  } else if (kind === 'sapper') {
    const barrel = box(0.36, 0.38, 0.36, { color: 0xb84028, emissive: 0x6b1c08, emissiveIntensity: 0.4 });
    barrel.position.set(0, 1.34, 0.05);
    const fuse = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xffe054 })
    );
    fuse.position.set(0, 1.58, 0.05);
    group.add(barrel, fuse);
  } else if (kind === 'boss') {
    const haft = box(0.1, 0.1, 0.68, { color: 0x422416 });
    haft.position.set(0, -0.26, 0.28);
    const blade = box(0.12, 0.32, 0.26, { color: 0xe64535, emissive: 0x7a1208, emissiveIntensity: 0.4 });
    blade.position.set(0, -0.22, 0.56);
    armPivot.add(haft, blade);
  } else {
    const club = box(0.12, 0.12, 0.42, { color: 0x4a2f1c });
    club.position.set(0, -0.26, 0.2);
    armPivot.add(club);
  }
  group.add(armPivot);

  group.scale.setScalar(scale);
  group.userData = { leftLeg, rightLeg, armPivot, baseScale: scale };
  return group;
}

export function createGhostMesh() {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0x62e685,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), mat);
  block.position.y = 0.48;
  group.add(block);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x62e685,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.5, 4), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.rotation.z = Math.PI / 4;
  ring.position.y = 0.03;
  group.add(ring);

  group.userData = { mat, ringMat, block };
  return group;
}

export function createProjectileMesh(kind = 'bolt') {
  if (kind === 'mortar') {
    return new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.3, 0.3),
      new THREE.MeshBasicMaterial({ color: 0xff822e })
    );
  }
  const color =
    kind === 'enemy' || kind === true
      ? 0xff4938
      : kind === 'allyArrow'
      ? 0xffe46b
      : kind === 'heroArrow'
      ? 0x8ef7a2
      : 0x70e5ff;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.18, 0.32),
    new THREE.MeshBasicMaterial({ color })
  );
  return mesh;
}

export function createAllyMesh(role = 'footman') {
  const group = new THREE.Group();
  const armor = role === 'footman' ? 0x3b78b8 : 0x458b99;
  const helm = role === 'footman' ? 0xc2ccd4 : 0x34616b;

  const leftLeg = box(0.16, 0.32, 0.16, { color: 0x3c4552 });
  leftLeg.position.set(-0.1, 0.16, 0);
  const rightLeg = box(0.16, 0.32, 0.16, { color: 0x3c4552 });
  rightLeg.position.set(0.1, 0.16, 0);
  group.add(leftLeg, rightLeg);

  const body = box(0.42, 0.42, 0.26, { color: armor });
  body.position.set(0, 0.52, 0);
  group.add(body);

  const head = box(0.34, 0.34, 0.34, { color: 0xf1c29b });
  head.position.set(0, 0.9, 0);
  const hat = box(0.38, 0.16, 0.38, { color: helm });
  hat.position.set(0, 1.08, 0);
  group.add(head, hat);

  const armPivot = new THREE.Group();
  armPivot.position.set(0.27, 0.66, 0);
  const arm = box(0.14, 0.34, 0.14, { color: armor });
  arm.position.y = -0.14;
  armPivot.add(arm);

  if (role === 'footman') {
    const sword = box(0.08, 0.08, 0.46, { color: 0xdbe4ec });
    sword.position.set(0, -0.24, 0.22);
    const shield = box(0.08, 0.3, 0.28, { color: 0x62b7f5 });
    shield.position.set(-0.52, 0.56, 0.14);
    group.add(shield);
    armPivot.add(sword);
  } else {
    const bow = box(0.08, 0.38, 0.12, { color: 0x8d5b32 });
    bow.position.set(0, -0.18, 0.24);
    armPivot.add(bow);
  }
  group.add(armPivot);

  group.scale.setScalar(0.92);
  group.userData = { leftLeg, rightLeg, armPivot };
  return group;
}

export function createLootPickupMesh() {
  const group = new THREE.Group();
  const coin = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.34, 0.14),
    new THREE.MeshLambertMaterial({
      color: 0xf4c244,
      emissive: 0x996600,
      emissiveIntensity: 0.45,
    })
  );
  coin.position.y = 0.35;
  group.add(coin);
  return group;
}

export function createSheepMesh() {
  const group = new THREE.Group();
  const wool = { color: 0xf6f3ea };
  const dark = { color: 0x3b3530 };
  const face = { color: 0xd9c3a7 };

  for (const [lx, lz] of [[-0.14, -0.16], [0.14, -0.16], [-0.14, 0.16], [0.14, 0.16]]) {
    const leg = box(0.1, 0.22, 0.1, dark);
    leg.position.set(lx, 0.11, lz);
    group.add(leg);
  }
  const body = box(0.46, 0.34, 0.56, wool);
  body.position.set(0, 0.38, 0);
  group.add(body);

  const head = new THREE.Group();
  head.position.set(0, 0.44, 0.34);
  const snout = box(0.24, 0.22, 0.22, face);
  const topWool = box(0.26, 0.1, 0.18, wool);
  topWool.position.set(0, 0.12, -0.02);
  const eyeL = box(0.04, 0.04, 0.03, dark);
  eyeL.position.set(-0.07, 0.02, 0.11);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.07;
  head.add(snout, topWool, eyeL, eyeR);
  group.add(head);

  group.userData = { body, head };
  return group;
}

export function createCloudMesh() {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.65, 1.8), mat);
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 1.4), mat);
  c2.position.set(0.9, 0.25, 0.2);
  const c3 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 1.3), mat);
  c3.position.set(-0.9, 0.15, -0.15);
  group.add(c1, c2, c3);
  return group;
}

export function createBoundaryPostMesh() {
  const group = new THREE.Group();
  const post = box(0.14, 0.55, 0.14, { color: 0x6b472b });
  post.position.y = 0.275;
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(0.2, 0.14, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xf4c752 })
  );
  cap.position.y = 0.6;
  group.add(post, cap);
  return group;
}

export function createWaterTileMesh() {
  const tex = getTextures();
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.12, 1.0),
    new THREE.MeshLambertMaterial({ map: tex.water, transparent: true, opacity: 0.9 })
  );
  mesh.position.y = 0.02;
  mesh.receiveShadow = true;
  return mesh;
}

export function createBridgeTileMesh() {
  const tex = getTextures();
  const group = new THREE.Group();
  const deck = box(1.0, 0.16, 1.0, { map: tex.bridgeWood });
  deck.position.y = 0.12;
  group.add(deck);
  const railN = box(1.0, 0.22, 0.1, { color: 0x6b4423 });
  railN.position.set(0, 0.3, -0.45);
  const railS = railN.clone();
  railS.position.z = 0.45;
  group.add(railN, railS);
  return group;
}

export function createIronMesh(variant = 0) {
  const tex = getTextures();
  const group = new THREE.Group();
  const base = box(0.8, 0.5, 0.78, { map: tex.ironOre });
  base.position.y = 0.25;
  group.add(base);

  const crystalMat = {
    color: 0x7ae2ff,
    emissive: 0x1b6680,
    emissiveIntensity: 0.45,
  };
  const c1 = box(0.28, 0.38, 0.28, crystalMat);
  c1.position.set(variant % 2 === 0 ? 0.12 : -0.12, 0.56, 0.05);
  const c2 = box(0.22, 0.28, 0.22, crystalMat);
  c2.position.set(-0.18, 0.46, -0.16);
  group.add(c1, c2);
  return group;
}

export function createMerchantMesh() {
  const group = new THREE.Group();
  const cloak = { color: 0x6c4391 };
  const trim = { color: 0xeeb944 };

  const body = box(0.54, 0.76, 0.42, cloak);
  body.position.y = 0.42;
  const pack = box(0.42, 0.46, 0.26, { color: 0x7a4f2d });
  pack.position.set(0, 0.54, -0.28);
  const head = box(0.38, 0.38, 0.38, { color: 0xf1c29b });
  head.position.y = 0.98;
  const hat = box(0.54, 0.14, 0.54, trim);
  hat.position.y = 1.2;
  const hatTop = box(0.32, 0.2, 0.32, cloak);
  hatTop.position.y = 1.34;
  const staff = box(0.08, 1.35, 0.08, { color: 0x6b4423 });
  staff.position.set(0.38, 0.68, 0.15);
  const lantern = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.2, 0.18),
    new THREE.MeshBasicMaterial({ color: 0xffdf6b })
  );
  lantern.position.set(0.38, 1.38, 0.15);
  group.add(body, pack, head, hat, hatTop, staff, lantern);
  return group;
}

export function createWildChestMesh() {
  const group = new THREE.Group();
  const base = box(0.76, 0.42, 0.56, { color: 0x6b4425 });
  base.position.y = 0.21;
  const lid = box(0.8, 0.22, 0.6, { color: 0x82542e });
  lid.position.y = 0.51;
  const band = box(0.82, 0.1, 0.62, { color: 0xf2c44e, emissive: 0x7a5000, emissiveIntensity: 0.35 });
  band.position.y = 0.4;
  const latch = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.18, 0.1),
    new THREE.MeshBasicMaterial({ color: 0xffdf6b })
  );
  latch.position.set(0, 0.42, 0.32);
  group.add(base, lid, band, latch);
  return group;
}

export function createStoneBridgeTileMesh() {
  const tex = getTextures();
  const group = new THREE.Group();
  const deck = box(1.0, 0.2, 1.0, { map: tex.wallStone });
  deck.position.y = 0.14;
  group.add(deck);
  const railN = box(1.0, 0.24, 0.12, { map: tex.stone });
  railN.position.set(0, 0.34, -0.44);
  const railS = railN.clone();
  railS.position.z = 0.44;
  group.add(railN, railS);
  return group;
}

export function createFlowerClusterMesh(variant = 0) {
  const group = new THREE.Group();
  const colors = [0xf7dc5c, 0xf7f5eb, 0xc394f7];
  const col = colors[variant % colors.length];
  const spots = [
    [-0.18, -0.14],
    [0.16, 0.12],
    [-0.04, 0.22],
  ];
  for (const [sx, sz] of spots) {
    const stem = new THREE.Mesh(getBoxGeo(0.05, 0.14, 0.05), getLambertMat({ color: 0x3b7a3d }));
    stem.position.set(sx, 0.07, sz);
    const petal = new THREE.Mesh(getBoxGeo(0.11, 0.08, 0.11), getLambertMat({ color: col }));
    petal.position.set(sx, 0.16, sz);
    group.add(stem, petal);
  }
  return group;
}

export function createReedMesh() {
  const group = new THREE.Group();
  for (const [rx, rz, h] of [[-0.14, -0.1, 0.48], [0.1, 0.08, 0.56], [0.0, -0.16, 0.42]]) {
    const stalk = new THREE.Mesh(getBoxGeo(0.06, h, 0.06), getLambertMat({ color: 0x5c803c }));
    stalk.position.set(rx, h / 2, rz);
    const tip = new THREE.Mesh(getBoxGeo(0.08, 0.12, 0.08), getLambertMat({ color: 0x6b472b }));
    tip.position.set(rx, h + 0.04, rz);
    group.add(stalk, tip);
  }
  return group;
}

export function createCampfireMesh() {
  const group = new THREE.Group();
  const log1 = box(0.62, 0.12, 0.14, { color: 0x4f321c });
  log1.position.y = 0.06;
  log1.rotation.y = 0.7;
  const log2 = box(0.62, 0.12, 0.14, { color: 0x5e3c22 });
  log2.position.y = 0.06;
  log2.rotation.y = -0.7;
  const flame = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.36, 0.28),
    new THREE.MeshBasicMaterial({ color: 0xff8a2b })
  );
  flame.position.y = 0.26;
  const core = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.22, 0.16),
    new THREE.MeshBasicMaterial({ color: 0xffe46b })
  );
  core.position.y = 0.28;
  group.add(log1, log2, flame, core);
  group.userData = { flame };
  return group;
}

export function createSunMesh() {
  return new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 1.8, 1.8),
    new THREE.MeshBasicMaterial({ color: 0xffe066 })
  );
}

export function createMoonMesh() {
  return new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 1.5, 1.5),
    new THREE.MeshBasicMaterial({ color: 0xd8e6ff })
  );
}
