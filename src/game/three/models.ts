import * as THREE from 'three';
import type { GameSimulation } from '../engine';
import { WORLD_SIZE } from '../map';
import type { LootItem, Obstacle, WeaponId } from '../types';
import { WEAPON_SPECS } from '../weapons';
import type { ProceduralTextureSet } from './textures';

export const WORLD_SCALE = 0.08; // 2400px -> 192m x 192m playable island
export const ARENA_METERS = WORLD_SIZE * WORLD_SCALE;

export interface OperatorRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  headGroup: THREE.Group;
  weaponAnchor: THREE.Group;
  muzzlePoint: THREE.Object3D;
  vestPlate: THREE.Mesh;
  helmetDome: THREE.Mesh;
  helmetVisor: THREE.Mesh;
  weaponMeshes: Record<WeaponId, THREE.Group>;
  flashMaterials: THREE.MeshStandardMaterial[];
  baseColors: Map<THREE.MeshStandardMaterial, THREE.Color>;
  lastWeaponId: WeaponId;
  lastVestLevel: number;
  lastHelmetLevel: number;
  setFirstPerson: (isFpp: boolean) => void;
  dispose: () => void;
}

/**
 * Builds a multi-part 3D weapon group facing +X (origin at grip).
 */
export function buildWeaponMesh(weaponId: WeaponId): THREE.Group {
  const g = new THREE.Group();
  const darkSteel = new THREE.MeshStandardMaterial({
    color: 0x1e2226,
    roughness: 0.35,
    metalness: 0.85,
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: 0x2c302e,
    roughness: 0.78,
    metalness: 0.12,
  });
  const wood = new THREE.MeshStandardMaterial({
    color: 0x7c4a26,
    roughness: 0.68,
    metalness: 0.05,
  });
  const olive = new THREE.MeshStandardMaterial({
    color: 0x3b4d2b,
    roughness: 0.62,
    metalness: 0.25,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    roughness: 0.12,
    metalness: 0.9,
  });

  if (weaponId === 'p92') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.07), darkSteel);
    slide.position.set(0.14, 0.04, 0);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.065), polymer);
    grip.position.set(0.02, -0.06, 0);
    grip.rotation.z = -0.22;
    const barrelTip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.08, 8), darkSteel);
    barrelTip.rotation.z = Math.PI / 2;
    barrelTip.position.set(0.32, 0.045, 0);
    g.add(slide, grip, barrelTip);
  } else if (weaponId === 'ump45') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.085), polymer);
    receiver.position.set(0.15, 0.03, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 8), darkSteel);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.45, 0.04, 0);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.05), darkSteel);
    mag.position.set(0.22, -0.1, 0);
    mag.rotation.z = 0.15;
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.06), polymer);
    stock.position.set(-0.18, 0.01, 0);
    g.add(receiver, barrel, mag, stock);
  } else if (weaponId === 'm416') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.08), polymer);
    receiver.position.set(0.16, 0.03, 0);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.095, 0.085), darkSteel);
    handguard.position.set(0.48, 0.04, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 8), darkSteel);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.72, 0.04, 0);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.11, 0.07), polymer);
    stock.position.set(-0.18, 0.01, 0);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.19, 0.055), darkSteel);
    mag.position.set(0.24, -0.1, 0);
    mag.rotation.z = 0.2;
    const optic = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.055), darkSteel);
    optic.position.set(0.14, 0.11, 0);
    g.add(receiver, handguard, barrel, stock, mag, optic);
  } else if (weaponId === 'akm') {
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.085), darkSteel);
    receiver.position.set(0.16, 0.03, 0);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.07), wood);
    stock.position.set(-0.22, 0.0, 0);
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.095, 0.085), wood);
    handguard.position.set(0.46, 0.035, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.34, 8), darkSteel);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.7, 0.045, 0);
    const curvedMag = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.23, 0.055), darkSteel);
    curvedMag.position.set(0.26, -0.11, 0);
    curvedMag.rotation.z = 0.36;
    g.add(receiver, stock, handguard, barrel, curvedMag);
  } else if (weaponId === 's12k') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.14, 0.095), darkSteel);
    body.position.set(0.2, 0.03, 0);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.075), polymer);
    stock.position.set(-0.18, 0.0, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.38, 10), darkSteel);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.58, 0.05, 0);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12), polymer);
    drum.rotation.x = Math.PI / 2;
    drum.position.set(0.25, -0.11, 0);
    g.add(body, stock, barrel, drum);
  } else {
    // AWM Sniper
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.13, 0.09), olive);
    chassis.position.set(0.22, 0.02, 0);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.075), olive);
    stock.position.set(-0.24, 0.0, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.64, 10), darkSteel);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(0.84, 0.055, 0);
    const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.065), darkSteel);
    muzzleBrake.position.set(1.16, 0.055, 0);
    const scopeTube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.34, 10), darkSteel);
    scopeTube.rotation.z = Math.PI / 2;
    scopeTube.position.set(0.22, 0.145, 0);
    const scopeLens = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.02, 10), glass);
    scopeLens.rotation.z = Math.PI / 2;
    scopeLens.position.set(0.39, 0.145, 0);
    g.add(chassis, stock, barrel, muzzleBrake, scopeTube, scopeLens);
  }

  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
    }
  });
  return g;
}

/**
 * Builds an articulated 10+ part 3D tactical operator pivoted at bottom-center (y=0), facing +X.
 */
export function buildOperatorModel(
  accentHex: string,
  isPlayer: boolean,
  contactShadowTex: THREE.Texture
): OperatorRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const accentColor = new THREE.Color(accentHex);
  const flashMaterials: THREE.MeshStandardMaterial[] = [];
  const baseColors = new Map<THREE.MeshStandardMaterial, THREE.Color>();

  const registerMat = (mat: THREE.MeshStandardMaterial) => {
    flashMaterials.push(mat);
    baseColors.set(mat, mat.color.clone());
    return mat;
  };

  const pantsMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: isPlayer ? 0x3b4436 : 0x3d3834,
      roughness: 0.88,
      metalness: 0.05,
    })
  );
  const bootMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x1a1c1a, roughness: 0.65, metalness: 0.15 })
  );
  const shirtMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: isPlayer ? 0x4b5c42 : 0x4c3c3c,
      roughness: 0.82,
      metalness: 0.06,
    })
  );
  const vestMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a312c,
      roughness: 0.58,
      metalness: 0.25,
    })
  );
  const packMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x574c3a, roughness: 0.85, metalness: 0.08 })
  );
  const skinMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xd8b28e, roughness: 0.72, metalness: 0.02 })
  );
  const helmetMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x36432b, roughness: 0.48, metalness: 0.3 })
  );
  const visorMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.15, metalness: 0.85 })
  );
  const badgeMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.28,
      roughness: 0.4,
      metalness: 0.3,
    })
  );

  // Contact shadow disc on ground
  const shadowMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 1.75),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.02;
  root.add(shadowMesh);

  // Left & Right Legs (pivoted at hip y = 0.85)
  const makeLeg = (zOffset: number) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(0, 0.85, zOffset);
    const legMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.68, 0.26), pantsMat);
    legMesh.position.y = -0.34;
    legMesh.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.27), bootMat);
    boot.position.set(0.04, -0.76, 0);
    boot.castShadow = true;
    legGroup.add(legMesh, boot);
    return legGroup;
  };
  const leftLeg = makeLeg(-0.18);
  const rightLeg = makeLeg(0.18);
  bodyPivot.add(leftLeg, rightLeg);

  // Torso + Tactical Vest + Backpack + Squad Stripe
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.78, 0.62), shirtMat);
  torso.position.set(0, 1.26, 0);
  torso.castShadow = true;

  const vestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.64, 0.68), vestMat);
  vestPlate.position.set(0.02, 1.28, 0);
  vestPlate.castShadow = true;

  const squadStripe = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.7), badgeMat);
  squadStripe.position.set(0.02, 1.48, 0);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.6, 0.52), packMat);
  backpack.position.set(-0.34, 1.28, 0);
  backpack.castShadow = true;

  bodyPivot.add(torso, vestPlate, squadStripe, backpack);

  // Head + Curved Tactical Helmet + Visor
  const headGroup = new THREE.Group();
  headGroup.position.set(0.03, 1.84, 0);

  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 12), skinMat);
  headMesh.castShadow = true;

  const helmetDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.265, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    helmetMat
  );
  helmetDome.position.y = 0.03;
  helmetDome.castShadow = true;

  const helmetVisor = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.34), visorMat);
  helmetVisor.position.set(0.19, 0.02, 0);
  helmetVisor.visible = false;

  const helmetBand = new THREE.Mesh(
    new THREE.TorusGeometry(0.265, 0.022, 6, 16),
    badgeMat
  );
  helmetBand.rotation.x = Math.PI / 2;
  helmetBand.position.y = 0.06;

  headGroup.add(headMesh, helmetDome, helmetVisor, helmetBand);
  bodyPivot.add(headGroup);

  // Arms holding Weapon Anchor
  const weaponAnchor = new THREE.Group();
  weaponAnchor.position.set(0.26, 1.32, 0.2);

  const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.16), shirtMat);
  rightArm.position.set(-0.08, -0.02, 0.1);
  rightArm.rotation.y = 0.25;
  rightArm.castShadow = true;

  const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.15, 0.15), shirtMat);
  leftArm.position.set(0.08, -0.04, -0.22);
  leftArm.rotation.y = -0.52;
  leftArm.castShadow = true;

  weaponAnchor.add(rightArm, leftArm);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0.8, 0.05, 0);
  weaponAnchor.add(muzzlePoint);

  const weaponIds: WeaponId[] = ['p92', 'ump45', 'm416', 'akm', 's12k', 'awm'];
  const weaponMeshes = {} as Record<WeaponId, THREE.Group>;
  for (const wid of weaponIds) {
    const wm = buildWeaponMesh(wid);
    wm.visible = wid === 'p92';
    weaponAnchor.add(wm);
    weaponMeshes[wid] = wm;
  }

  bodyPivot.add(weaponAnchor);

  return {
    root,
    bodyPivot,
    leftLeg,
    rightLeg,
    headGroup,
    weaponAnchor,
    muzzlePoint,
    vestPlate,
    helmetDome,
    helmetVisor,
    weaponMeshes,
    flashMaterials,
    baseColors,
    lastWeaponId: 'p92',
    lastVestLevel: 0,
    lastHelmetLevel: 0,
    setFirstPerson: (isFpp: boolean) => {
      shadowMesh.visible = !isFpp;
      leftLeg.visible = !isFpp;
      rightLeg.visible = !isFpp;
      torso.visible = !isFpp;
      vestPlate.visible = !isFpp;
      squadStripe.visible = !isFpp;
      backpack.visible = !isFpp;
      headGroup.visible = !isFpp;
      weaponAnchor.position.y = isFpp ? 1.48 : 1.32;
      weaponAnchor.position.z = isFpp ? 0.28 : 0.2;
      weaponAnchor.position.x = isFpp ? 0.68 : 0.26;
    },
    dispose: () => {
      root.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
          else m.material.dispose();
        }
      });
    },
  };
}

/**
 * Updates operator armor, active weapon visibility, hit flash, walk cycle, and KO topple.
 */
export function syncOperatorRig(
  rig: OperatorRig,
  opts: {
    x: number;
    y: number;
    angle: number;
    vx: number;
    vy: number;
    walkCycle: number;
    recoilKick: number;
    weaponId: WeaponId;
    vestLevel: 0 | 1 | 2 | 3;
    helmetLevel: 0 | 1 | 2 | 3;
    hitFlash: boolean;
    alive: boolean;
    koTimer: number;
    koAngle: number;
  }
): void {
  rig.root.position.set(opts.x * WORLD_SCALE, 0, opts.y * WORLD_SCALE);

  if (!opts.alive) {
    rig.root.visible = opts.koTimer > 0;
    const t = 1 - Math.max(0, Math.min(1, opts.koTimer / 0.45));
    rig.root.rotation.y = -opts.koAngle;
    rig.bodyPivot.rotation.z = t * (Math.PI * 0.48);
    rig.bodyPivot.position.y = -t * 0.25;
    return;
  }

  rig.root.visible = true;
  rig.bodyPivot.rotation.z = 0;
  rig.root.rotation.y = -opts.angle;

  // Stride animation synced to distance traveled
  const speed = Math.hypot(opts.vx, opts.vy);
  const strideAmp = speed > 15 ? 0.55 : 0;
  const phase = opts.walkCycle * 1.45;
  rig.leftLeg.rotation.z = Math.sin(phase) * strideAmp;
  rig.rightLeg.rotation.z = -Math.sin(phase) * strideAmp;
  rig.bodyPivot.position.y = speed > 15 ? Math.abs(Math.sin(phase)) * 0.08 : 0;

  // Active weapon switching + recoil kickback
  if (rig.lastWeaponId !== opts.weaponId) {
    rig.weaponMeshes[rig.lastWeaponId].visible = false;
    rig.weaponMeshes[opts.weaponId].visible = true;
    rig.lastWeaponId = opts.weaponId;
    const barrelM = WEAPON_SPECS[opts.weaponId].barrelLength * WORLD_SCALE * 0.35 + 0.35;
    rig.muzzlePoint.position.set(barrelM, 0.05, 0);
  }
  rig.weaponAnchor.position.x = 0.26 - opts.recoilKick * 0.015;

  // Armor visual feedback
  if (rig.lastVestLevel !== opts.vestLevel) {
    rig.lastVestLevel = opts.vestLevel;
    const s = 1 + opts.vestLevel * 0.06;
    rig.vestPlate.scale.set(s, 1, s);
  }
  if (rig.lastHelmetLevel !== opts.helmetLevel) {
    rig.lastHelmetLevel = opts.helmetLevel;
    rig.helmetVisor.visible = opts.helmetLevel >= 2;
    rig.helmetDome.scale.setScalar(1 + opts.helmetLevel * 0.04);
  }

  // White hit flash
  for (let i = 0; i < rig.flashMaterials.length; i++) {
    const mat = rig.flashMaterials[i];
    if (opts.hitFlash) {
      mat.emissive.setHex(0xffffff);
      mat.emissiveIntensity = 0.85;
    } else {
      const base = rig.baseColors.get(mat);
      if (mat.emissiveIntensity > 0.3) {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
        if (base) mat.color.copy(base);
      }
    }
  }
}

export interface Arena3DHandle {
  group: THREE.Group;
  obstacleMeshes: Map<string, THREE.Object3D>;
  raycastMeshes: THREE.Object3D[];
  dispose: () => void;
}

/**
 * Builds the 3D island terrain, roads, compounds with jambs, tall landmarks,
 * shipping containers, destructible crates, sandbags, rocks, and InstancedMesh perimeter forest.
 */
export function buildArena3D(
  sim: GameSimulation,
  textures: ProceduralTextureSet
): Arena3DHandle {
  const group = new THREE.Group();
  const obstacleMeshes = new Map<string, THREE.Object3D>();
  const raycastMeshes: THREE.Object3D[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // 1. Extended Island Terrain (420m x 420m so no empty floating void!)
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.terrainAlbedo,
      bumpMap: textures.terrainBump,
      bumpScale: 0.14,
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  const ground = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(440, 440)), terrainMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(ARENA_METERS / 2, 0, ARENA_METERS / 2);
  ground.receiveShadow = true;
  group.add(ground);

  // Outer coastal sea ring around the island
  const seaMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e4d6b,
      roughness: 0.18,
      metalness: 0.55,
    })
  );
  const sea = new THREE.Mesh(trackGeo(new THREE.RingGeometry(155, 420, 48)), seaMat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(ARENA_METERS / 2, -0.18, ARENA_METERS / 2);
  group.add(sea);

  // 2. Asphalt Cross-Roads (offset +0.02 on Y to avoid Z-fighting)
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.roadAlbedo,
      roughness: 0.85,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const roadNS = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(120 * WORLD_SCALE, (WORLD_SIZE - 160) * WORLD_SCALE)),
    roadMat
  );
  roadNS.rotation.x = -Math.PI / 2;
  roadNS.position.set(1200 * WORLD_SCALE, 0.025, 1200 * WORLD_SCALE);
  roadNS.receiveShadow = true;
  group.add(roadNS);

  const roadEW = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry((WORLD_SIZE - 160) * WORLD_SCALE, 120 * WORLD_SCALE)),
    roadMat
  );
  roadEW.rotation.x = -Math.PI / 2;
  roadEW.rotation.z = Math.PI / 2;
  roadEW.position.set(1200 * WORLD_SCALE, 0.02, 1200 * WORLD_SCALE);
  roadEW.receiveShadow = true;
  group.add(roadEW);

  // 3. Compound Concrete Slabs + Tall Landmarks
  const slabMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x51544d,
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      bumpScale: 0.08,
      roughness: 0.88,
      metalness: 0.05,
    })
  );
  for (const b of sim.buildings) {
    const bw = b.w * WORLD_SCALE;
    const bh = b.h * WORLD_SCALE;
    const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(bw, 0.08, bh)), slabMat);
    slab.position.set((b.x + b.w / 2) * WORLD_SCALE, 0.04, (b.y + b.h / 2) * WORLD_SCALE);
    slab.receiveShadow = true;
    group.add(slab);
  }

  // Tall Landmark 1: Central Depot Steel Gantry & Overhead Roof Truss (visible from spawn!)
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.42, metalness: 0.78 })
  );
  const beaconMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.7,
      roughness: 0.3,
      metalness: 0.4,
    })
  );
  const cx = 1200 * WORLD_SCALE;
  const cz = 1200 * WORLD_SCALE;
  const gantry = new THREE.Group();
  gantry.position.set(cx, 0, cz);
  const legGeo = trackGeo(new THREE.BoxGeometry(0.55, 11.5, 0.55));
  for (const [lx, lz] of [
    [-12.5, -12.5],
    [12.5, -12.5],
    [-12.5, 12.5],
    [12.5, 12.5],
  ]) {
    const leg = new THREE.Mesh(legGeo, steelMat);
    leg.position.set(lx, 5.75, lz);
    leg.castShadow = true;
    gantry.add(leg);
  }
  const topFrame1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(26, 0.65, 1.2)), steelMat);
  topFrame1.position.set(0, 11.5, -12.5);
  const topFrame2 = topFrame1.clone();
  topFrame2.position.set(0, 11.5, 12.5);
  const crossBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.85, 26)), steelMat);
  crossBeam.position.set(0, 11.9, 0);
  const beacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.45, 10, 8)), beaconMat);
  beacon.position.set(0, 12.7, 0);
  gantry.add(topFrame1, topFrame2, crossBeam, beacon);
  group.add(gantry);

  // Tall Landmark 2: Radio Outpost Communications Tower (NE) + NW Barracks Watchtower
  const makeRadioTower = (wx: number, wz: number, height: number) => {
    const tower = new THREE.Group();
    tower.position.set(wx * WORLD_SCALE, 0, wz * WORLD_SCALE);
    const mast = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.22, 0.9, height, 6)),
      steelMat
    );
    mast.position.y = height / 2;
    mast.castShadow = true;
    const dish = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.9, 0.35, 0.4, 10)),
      beaconMat
    );
    dish.position.set(0.4, height * 0.78, 0);
    dish.rotation.z = -Math.PI * 0.35;
    const tip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 8, 8)), beaconMat);
    tip.position.y = height + 0.35;
    tower.add(mast, dish, tip);
    group.add(tower);
  };
  makeRadioTower(1820, 420, 15.5);
  makeRadioTower(610, 405, 11.5);

  // 4. Obstacles (Walls, Shipping Containers, Crates, Sandbags, Rocks)
  const wallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.concreteAlbedo,
      bumpMap: textures.concreteBump,
      bumpScale: 0.12,
      roughness: 0.86,
      metalness: 0.06,
    })
  );
  const wallCapMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3b4038, roughness: 0.7, metalness: 0.15 })
  );
  const crateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.woodAlbedo,
      roughness: 0.84,
      metalness: 0.05,
    })
  );
  const sandbagMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0xa48e6a, roughness: 0.94, metalness: 0.02 })
  );
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x5c625e, roughness: 0.9, metalness: 0.06 })
  );

  for (const obs of sim.obstacles) {
    const obj = buildObstacleMesh(obs, {
      wallMat,
      wallCapMat,
      crateMat,
      sandbagMat,
      rockMat,
      steelMat,
      containerBump: textures.containerBump,
      trackGeo,
      trackMat,
    });
    group.add(obj);
    obstacleMeshes.set(obs.id, obj);
    if (obs.blocksSight) {
      raycastMeshes.push(obj);
    }
  }

  // 5. Multi-part Trees (In-arena cover + dense InstancedMesh outer perimeter forest)
  const trunkMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x4b3624, roughness: 0.92, metalness: 0.02 })
  );
  const foliageMat1 = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x2d5128, roughness: 0.85, metalness: 0.03 })
  );
  const foliageMat2 = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x3c6834, roughness: 0.82, metalness: 0.03 })
  );

  for (const tr of sim.trees) {
    const treeGroup = new THREE.Group();
    treeGroup.position.set(tr.x * WORLD_SCALE, 0, tr.y * WORLD_SCALE);
    const trunkH = 3.2;
    const trunk = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.32, 0.52, trunkH, 8)),
      trunkMat
    );
    trunk.position.y = trunkH / 2;
    trunk.castShadow = true;

    const cRadius = tr.canopyRadius * WORLD_SCALE * 0.72;
    const cone1 = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(cRadius, 3.6, 8)),
      foliageMat1
    );
    cone1.position.y = 3.8;
    cone1.castShadow = true;

    const cone2 = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(cRadius * 0.76, 3.0, 8)),
      foliageMat2
    );
    cone2.position.y = 5.4;
    cone2.castShadow = true;

    treeGroup.add(trunk, cone1, cone2);
    group.add(treeGroup);
    raycastMeshes.push(trunk);
  }

  // Dense Perimeter Forest Ring outside playable border (InstancedMesh > 80 trees)
  const perimeterCount = 96;
  const pTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.4, 0.65, 4.2, 7));
  const pCanopyGeo = trackGeo(new THREE.ConeGeometry(3.2, 7.2, 7));
  const pTrunks = new THREE.InstancedMesh(pTrunkGeo, trunkMat, perimeterCount);
  const pCanopies = new THREE.InstancedMesh(pCanopyGeo, foliageMat1, perimeterCount);
  const dummy = new THREE.Object3D();
  const cColor = new THREE.Color();

  for (let i = 0; i < perimeterCount; i++) {
    const angle = (i / perimeterCount) * Math.PI * 2 + (i % 3) * 0.04;
    const radiusM = 104 + (i % 5) * 8.5;
    const tx = ARENA_METERS / 2 + Math.cos(angle) * radiusM;
    const tz = ARENA_METERS / 2 + Math.sin(angle) * radiusM;
    const scale = 0.85 + ((i * 37) % 30) / 100;

    dummy.position.set(tx, 2.1 * scale, tz);
    dummy.scale.set(scale, scale, scale);
    dummy.rotation.y = angle;
    dummy.updateMatrix();
    pTrunks.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tx, 6.4 * scale, tz);
    dummy.updateMatrix();
    pCanopies.setMatrixAt(i, dummy.matrix);

    cColor.setHSL(0.28 + (i % 4) * 0.015, 0.36, 0.2 + (i % 3) * 0.04);
    pCanopies.setColorAt(i, cColor);
  }
  pTrunks.instanceMatrix.needsUpdate = true;
  pCanopies.instanceMatrix.needsUpdate = true;
  if (pCanopies.instanceColor) pCanopies.instanceColor.needsUpdate = true;
  pTrunks.computeBoundingSphere();
  pCanopies.computeBoundingSphere();
  group.add(pTrunks, pCanopies);

  // 6. Low Coastal Perimeter Cliffs / Ridge Mounds (natural boundary)
  const cliffCount = 44;
  const cliffGeo = trackGeo(new THREE.DodecahedronGeometry(4.8, 0));
  const cliffInst = new THREE.InstancedMesh(cliffGeo, rockMat, cliffCount);
  for (let i = 0; i < cliffCount; i++) {
    const a = (i / cliffCount) * Math.PI * 2;
    const r = 138 + (i % 3) * 6;
    dummy.position.set(
      ARENA_METERS / 2 + Math.cos(a) * r,
      0.8,
      ARENA_METERS / 2 + Math.sin(a) * r
    );
    dummy.scale.set(1.8, 0.65 + (i % 3) * 0.25, 1.4);
    dummy.rotation.set(0, a, 0);
    dummy.updateMatrix();
    cliffInst.setMatrixAt(i, dummy.matrix);
  }
  cliffInst.instanceMatrix.needsUpdate = true;
  cliffInst.computeBoundingSphere();
  group.add(cliffInst);

  return {
    group,
    obstacleMeshes,
    raycastMeshes,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
    },
  };
}

function buildObstacleMesh(
  obs: Obstacle,
  ctx: {
    wallMat: THREE.MeshStandardMaterial;
    wallCapMat: THREE.MeshStandardMaterial;
    crateMat: THREE.MeshStandardMaterial;
    sandbagMat: THREE.MeshStandardMaterial;
    rockMat: THREE.MeshStandardMaterial;
    steelMat: THREE.MeshStandardMaterial;
    containerBump: THREE.Texture;
    trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
    trackMat: <T extends THREE.Material>(m: T) => T;
  }
): THREE.Group {
  const g = new THREE.Group();
  const w = obs.w * WORLD_SCALE;
  const d = obs.h * WORLD_SCALE;
  const cx = (obs.x + obs.w / 2) * WORLD_SCALE;
  const cz = (obs.y + obs.h / 2) * WORLD_SCALE;
  g.position.set(cx, 0, cz);

  if (obs.kind === 'wall') {
    const h = 3.4;
    const body = new THREE.Mesh(ctx.trackGeo(new THREE.BoxGeometry(w, h, d)), ctx.wallMat);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;

    const cap = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(w + 0.14, 0.22, d + 0.14)),
      ctx.wallCapMat
    );
    cap.position.y = h + 0.11;
    cap.castShadow = true;

    const plinth = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(w + 0.12, 0.28, d + 0.12)),
      ctx.wallCapMat
    );
    plinth.position.y = 0.14;
    g.add(body, cap, plinth);
  } else if (obs.kind === 'container') {
    const h = 2.95;
    const contMat = ctx.trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(obs.color),
        bumpMap: ctx.containerBump,
        bumpScale: 0.08,
        roughness: 0.55,
        metalness: 0.45,
      })
    );
    const hull = new THREE.Mesh(ctx.trackGeo(new THREE.BoxGeometry(w, h, d)), contMat);
    hull.position.y = h / 2;
    hull.castShadow = true;
    hull.receiveShadow = true;

    // Corner frame rails + roof rib trim
    const roofTrim = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(w + 0.08, 0.16, d + 0.08)),
      ctx.steelMat
    );
    roofTrim.position.y = h - 0.05;
    const baseSkirt = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(w + 0.08, 0.18, d + 0.08)),
      ctx.steelMat
    );
    baseSkirt.position.y = 0.09;
    g.add(hull, roofTrim, baseSkirt);
  } else if (obs.kind === 'crate') {
    const h = Math.min(w, d) * 0.92;
    const box = new THREE.Mesh(ctx.trackGeo(new THREE.BoxGeometry(w, h, d)), ctx.crateMat);
    box.position.y = h / 2;
    box.castShadow = true;
    box.receiveShadow = true;

    const band = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(w + 0.08, 0.22, d + 0.08)),
      ctx.steelMat
    );
    band.position.y = h * 0.5;
    const topLid = new THREE.Mesh(
      ctx.trackGeo(new THREE.BoxGeometry(w + 0.06, 0.14, d + 0.06)),
      ctx.crateMat
    );
    topLid.position.y = h + 0.05;
    g.add(box, band, topLid);
  } else if (obs.kind === 'sandbag') {
    // Low waist-high cover barrier (3 stacked rounded rows)
    const rows = 2;
    const bagCount = Math.max(3, Math.floor(Math.max(w, d) / 1.4));
    const alongX = w > d;
    for (let r = 0; r < rows; r++) {
      for (let b = 0; b < bagCount; b++) {
        const t = (b + 0.5) / bagCount - 0.5;
        const bag = new THREE.Mesh(
          ctx.trackGeo(new THREE.CapsuleGeometry(0.42, 0.72, 4, 8)),
          ctx.sandbagMat
        );
        bag.rotation.z = Math.PI / 2;
        if (!alongX) bag.rotation.y = Math.PI / 2;
        bag.position.set(
          alongX ? t * (w - 0.6) : 0,
          0.38 + r * 0.52,
          alongX ? 0 : t * (d - 0.6)
        );
        bag.castShadow = true;
        bag.receiveShadow = true;
        g.add(bag);
      }
    }
  } else {
    // Multi-part Rock Outcrop
    const main = new THREE.Mesh(
      ctx.trackGeo(new THREE.DodecahedronGeometry(Math.min(w, d) * 0.55, 0)),
      ctx.rockMat
    );
    main.scale.set(1.2, 0.85, 1.0);
    main.position.y = 1.25;
    main.castShadow = true;
    main.receiveShadow = true;

    const side = new THREE.Mesh(
      ctx.trackGeo(new THREE.DodecahedronGeometry(Math.min(w, d) * 0.36, 0)),
      ctx.rockMat
    );
    side.position.set(w * 0.25, 0.75, d * 0.2);
    side.castShadow = true;
    g.add(main, side);
  }

  return g;
}

/**
 * Builds a 3D Loot Item or Wooden Death Box pickup pivoted at bottom-center.
 */
export function buildLoot3D(item: LootItem): THREE.Group {
  const g = new THREE.Group();
  g.position.set(item.x * WORLD_SCALE, 0, item.y * WORLD_SCALE);

  const ringColor =
    item.kind === 'weapon' && item.weaponId
      ? WEAPON_SPECS[item.weaponId].accentColor
      : item.kind === 'medkit'
        ? '#22c55e'
        : item.kind === 'grenade'
          ? '#ef4444'
          : item.kind === 'vest' || item.kind === 'helmet'
            ? '#38bdf8'
            : '#f59e0b';

  const ringMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(ringColor),
    transparent: true,
    opacity: 0.7,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.65, 0.82, 20), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  g.add(ring);

  if (item.kind === 'deathbox') {
    const woodMat = new THREE.MeshStandardMaterial({
      color: 0x7c4a21,
      roughness: 0.8,
      metalness: 0.1,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.35,
      roughness: 0.4,
      metalness: 0.5,
    });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.85, 0.95), woodMat);
    crate.position.y = 0.425;
    crate.castShadow = true;
    const strap = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.14, 0.99), trimMat);
    strap.position.y = 0.65;
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 8), trimMat);
    beacon.position.y = 1.4;
    g.add(crate, strap, beacon);
  } else if (item.kind === 'weapon' && item.weaponId) {
    const wm = buildWeaponMesh(item.weaponId);
    wm.scale.setScalar(1.35);
    wm.position.set(-0.25, 0.55, 0);
    g.add(wm);
  } else if (item.kind === 'medkit') {
    const white = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const red = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0xdc2626,
      emissiveIntensity: 0.25,
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.35, 0.65), white);
    box.position.y = 0.35;
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.14), red);
    c1.position.y = 0.54;
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.4), red);
    c2.position.y = 0.54;
    g.add(box, c1, c2);
  } else if (item.kind === 'grenade') {
    const olive = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.5 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.25 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), olive);
    body.position.y = 0.42;
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.12), brass);
    pin.position.y = 0.72;
    g.add(body, pin);
  } else if (item.kind === 'vest' || item.kind === 'helmet') {
    const armorMat = new THREE.MeshStandardMaterial({
      color: item.armorLevel === 3 ? 0x1e293b : 0x334155,
      roughness: 0.4,
      metalness: 0.45,
    });
    const accent = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.3,
    });
    if (item.kind === 'vest') {
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.72, 0.42), armorMat);
      torso.position.y = 0.55;
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 0.46), accent);
      plate.position.y = 0.58;
      g.add(torso, plate);
    } else {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.36, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
        armorMat
      );
      dome.position.y = 0.45;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.03, 6, 14), accent);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.45;
      g.add(dome, rim);
    }
  } else {
    // Ammo crate
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x854d0e, roughness: 0.6, metalness: 0.2 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.3 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.42, 0.48), boxMat);
    box.position.y = 0.25;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.77, 0.1, 0.5), brassMat);
    stripe.position.y = 0.36;
    g.add(box, stripe);
  }

  return g;
}
