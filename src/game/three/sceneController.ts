import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import type { GameSimulation } from '../engine';
import type { Combatant } from '../types';
import {
  ARENA_METERS,
  type Arena3DHandle,
  buildArena3D,
  buildLoot3D,
  buildOperatorModel,
  type OperatorRig,
  syncOperatorRig,
  WORLD_SCALE,
} from './models';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';

import { lerpAngle } from '../physics';

export type CameraMode = 'tps' | 'fpp' | 'tactical';

// Pre-allocated scratch math helpers (Zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _shoulderOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.2);
const _aimHit = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _rayHits: THREE.Intersection[] = [];

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

interface BotHud3D {
  group: THREE.Group;
  hpFill: THREE.Mesh;
  lastHpRatio: number;
  dispose: () => void;
}

function buildBotHud3D(bot: Combatant): BotHud3D {
  const group = new THREE.Group();

  // Cached nameplate CanvasTexture
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 64);
  ctx.font = '700 32px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.fillText(bot.name.toUpperCase(), 130, 34);
  ctx.fillStyle = bot.accentColor;
  ctx.fillText(bot.name.toUpperCase(), 128, 32);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const labelMat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(labelMat);
  sprite.scale.set(2.2, 0.55, 1);
  sprite.position.set(0, 0.34, 0);
  group.add(sprite);

  const bgGeo = new THREE.PlaneGeometry(1.4, 0.14);
  const bgMat = new THREE.MeshBasicMaterial({
    color: 0x090b0a,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  const bgMesh = new THREE.Mesh(bgGeo, bgMat);
  bgMesh.position.set(0, 0, 0);
  group.add(bgMesh);

  const fillGeo = new THREE.PlaneGeometry(1.32, 0.085);
  const fillMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    side: THREE.DoubleSide,
  });
  const hpFill = new THREE.Mesh(fillGeo, fillMat);
  hpFill.position.set(0, 0, 0.01);
  group.add(hpFill);

  return {
    group,
    hpFill,
    lastHpRatio: 1,
    dispose: () => {
      tex.dispose();
      labelMat.dispose();
      bgGeo.dispose();
      bgMat.dispose();
      fillGeo.dispose();
      fillMat.dispose();
    },
  };
}

export class ThreeBattlegroundController {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly isSoftwareGl: boolean;

  private textures: ProceduralTextureSet;
  private envMap: THREE.Texture;
  private arena: Arena3DHandle;
  private sunLight: THREE.DirectionalLight;
  private muzzleLight: THREE.PointLight;

  private rigs = new Map<string, OperatorRig>();
  private botHuds = new Map<string, BotHud3D>();
  private lootMeshes = new Map<string, THREE.Group>();
  private activeLootIds = new Set<string>();

  private blueZoneWall: THREE.Mesh;
  private safeZoneRing: THREE.Mesh;
  private sniperLines: THREE.Line[] = [];
  private grenadePool: Array<{ group: THREE.Group; ring: THREE.Mesh }> = [];
  private tracerInst: THREE.InstancedMesh;
  private particleInst: THREE.InstancedMesh;
  private ringInst: THREE.InstancedMesh;

  private currentCamPos = new THREE.Vector3(38, 12, 64);
  private currentCamLook = new THREE.Vector3(48, 1.5, 64);
  private visualYaw = 0.15;
  private visualPitch = 0.32;
  private cameraInitialized = false;
  private contextLost = false;
  private afterDrawTimerId = 0;

  private readonly onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };
  private readonly onContextRestored = () => {
    this.contextLost = false;
  };

  constructor(mountEl: HTMLElement, sim: GameSimulation) {
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const dom = this.renderer.domElement;
    dom.tabIndex = 0;
    dom.dataset.testid = 'battleground-canvas';
    dom.style.display = 'block';
    dom.style.width = '100%';
    dom.style.height = '100%';
    dom.style.outline = 'none';
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);

    mountEl.innerHTML = '';
    mountEl.appendChild(dom);

    this.scene = new THREE.Scene();
    const fogColor = 0x9fb3b8;
    this.scene.background = new THREE.Color(fogColor);
    this.scene.fog = new THREE.FogExp2(fogColor, 0.0046);

    const w = Math.max(320, mountEl.clientWidth || window.innerWidth);
    const h = Math.max(240, mountEl.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h, false);

    this.camera = new THREE.PerspectiveCamera(54, w / h, 0.15, 650);

    // Studio PBR environment reflections (works identically on GPU + software WebGL)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envRoom = new RoomEnvironment();
    this.envMap = pmrem.fromScene(envRoom, 0.04).texture;
    this.scene.environment = this.envMap;
    envRoom.dispose();
    pmrem.dispose();

    // Procedural Daylight Sky Dome
    const sky = new Sky();
    sky.scale.setScalar(1000);
    const skyUniforms = sky.material.uniforms;
    skyUniforms.turbidity.value = 4.5;
    skyUniforms.rayleigh.value = 1.6;
    skyUniforms.mieCoefficient.value = 0.005;
    skyUniforms.mieDirectionalG.value = 0.82;
    const sunPos = new THREE.Vector3();
    const phi = THREE.MathUtils.degToRad(90 - 24);
    const theta = THREE.MathUtils.degToRad(142);
    sunPos.setFromSphericalCoords(1, phi, theta);
    skyUniforms.sunPosition.value.copy(sunPos);
    this.scene.add(sky);

    // 3-Point Warm/Cool Outdoor Lighting
    const hemi = new THREE.HemisphereLight(0xbbe0ff, 0x3b442e, 0.85);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
    this.sunLight.position.set(85, 92, 65);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 220;
    const d = 44;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x88b4e6, 0.36);
    rimLight.position.set(-70, 45, -80);
    this.scene.add(rimLight);

    this.muzzleLight = new THREE.PointLight(0xffb74d, 0, 14, 2);
    this.scene.add(this.muzzleLight);

    // Textures & Arena
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.arena = buildArena3D(sim, this.textures);
    this.scene.add(this.arena.group);

    // Operators (Player + 4 Bots)
    for (const c of sim.combatants) {
      const rig = buildOperatorModel(
        c.accentColor,
        c.isPlayer,
        this.textures.contactShadow
      );
      this.scene.add(rig.root);
      this.rigs.set(c.id, rig);

      if (!c.isPlayer) {
        const hud3d = buildBotHud3D(c);
        this.scene.add(hud3d.group);
        this.botHuds.set(c.id, hud3d);
      }
    }

    // Blue Zone Wall & Safe Ring
    const zoneGeo = new THREE.CylinderGeometry(1, 1, 24, 64, 1, true);
    const zoneMat = new THREE.MeshBasicMaterial({
      map: this.textures.zoneGrid,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    this.blueZoneWall = new THREE.Mesh(zoneGeo, zoneMat);
    this.blueZoneWall.position.y = 12;
    this.blueZoneWall.renderOrder = 4;
    this.scene.add(this.blueZoneWall);

    const safeGeo = new THREE.RingGeometry(0.99, 1.0, 72);
    const safeMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.safeZoneRing = new THREE.Mesh(safeGeo, safeMat);
    this.safeZoneRing.rotation.x = -Math.PI / 2;
    this.safeZoneRing.position.y = 0.06;
    this.scene.add(this.safeZoneRing);

    // Sniper Windup Lasers (pool of 4)
    for (let i = 0; i < 4; i++) {
      const lGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(),
        new THREE.Vector3(0, 0, 1),
      ]);
      const lMat = new THREE.LineBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.85,
      });
      const line = new THREE.Line(lGeo, lMat);
      line.visible = false;
      line.frustumCulled = false;
      this.scene.add(line);
      this.sniperLines.push(line);
    }

    // Grenade Pool (8)
    const grenGeo = new THREE.SphereGeometry(0.24, 10, 8);
    const grenMat = new THREE.MeshStandardMaterial({
      color: 0x365314,
      roughness: 0.5,
      metalness: 0.25,
    });
    const warnGeo = new THREE.RingGeometry(0.95, 1.0, 32);
    for (let i = 0; i < 8; i++) {
      const gg = new THREE.Group();
      const body = new THREE.Mesh(grenGeo, grenMat);
      body.position.y = 0.26;
      const warnMat = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(warnGeo, warnMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.07;
      gg.add(body, ring);
      gg.visible = false;
      this.scene.add(gg);
      this.grenadePool.push({ group: gg, ring });
    }

    // Pooled Bullet Tracers (InstancedMesh)
    const tracerGeo = new THREE.BoxGeometry(0.09, 0.09, 1.0);
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.tracerInst = new THREE.InstancedMesh(tracerGeo, tracerMat, 64);
    this.tracerInst.count = 0;
    this.tracerInst.frustumCulled = false;
    this.scene.add(this.tracerInst);

    // Pooled 3D Particles (InstancedMesh)
    const partGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    const partMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
    });
    this.particleInst = new THREE.InstancedMesh(partGeo, partMat, 180);
    this.particleInst.count = 0;
    this.particleInst.frustumCulled = false;
    this.scene.add(this.particleInst);

    // Pooled Blast Rings (InstancedMesh)
    const ringGeo = new THREE.RingGeometry(0.84, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ringInst = new THREE.InstancedMesh(ringGeo, ringMat, 16);
    this.ringInst.count = 0;
    this.ringInst.frustumCulled = false;
    this.scene.add(this.ringInst);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.update(0.016, sim, sim.getPlayer().angle, 'tps');
  }

  setSize(width: number, height: number): void {
    const w = Math.max(320, width);
    const h = Math.max(240, height);
    const aspect = w / h;
    this.camera.fov = aspect < 0.85 ? 62 : 54;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  setCursorVisible(visible: boolean): void {
    this.renderer.domElement.style.cursor = visible ? 'default' : 'none';
  }

  /**
   * Raycasts pointer NDC (-1..1) onto the chest-height combat plane (y = 1.2)
   * with horizon-safe forward projection for FPP / upward camera angles.
   */
  getAimWorld(ndcX: number, ndcY: number, sim: GameSimulation): { x: number; y: number } {
    _ndc.set(ndcX, ndcY);
    _raycaster.setFromCamera(_ndc, this.camera);
    const player = sim.getPlayer();
    const dir = _raycaster.ray.direction;

    if (dir.y < -0.03) {
      const hit = _raycaster.ray.intersectPlane(_aimPlane, _aimHit);
      if (hit && hit.distanceTo(_raycaster.ray.origin) < 130) {
        let wx = hit.x / WORLD_SCALE;
        let wy = hit.z / WORLD_SCALE;
        const d = Math.hypot(wx - player.x, wy - player.y);
        if (d < 22) {
          const fl = Math.hypot(dir.x, dir.z) || 1;
          wx = player.x + (dir.x / fl) * 200;
          wy = player.y + (dir.z / fl) * 200;
        }
        return { x: wx, y: wy };
      }
    }

    const forwardLen = Math.hypot(dir.x, dir.z) || 1;
    return {
      x: player.x + (dir.x / forwardLen) * 320,
      y: player.y + (dir.z / forwardLen) * 320,
    };
  }

  update(
    dt: number,
    sim: GameSimulation,
    camYaw: number,
    camMode: CameraMode,
    camPitch = 0.32,
    camZoom = 1.0
  ): void {
    const safeDt = Math.min(dt, 0.05);
    const yawRate = camMode === 'fpp' ? 28 : 16;
    if (!this.cameraInitialized) {
      this.visualYaw = camYaw;
      this.visualPitch = camPitch;
    } else {
      this.visualYaw = lerpAngle(this.visualYaw, camYaw, yawRate * safeDt);
      this.visualPitch += (camPitch - this.visualPitch) * (1 - Math.exp(-yawRate * safeDt));
    }

    // 1. Sync Combatant Rigs & Bot 3D Nameplates
    let sniperLineIdx = 0;
    let maxMuzzleIntensity = 0;
    let muzzleX = 0;
    let muzzleZ = 0;

    for (let i = 0; i < sim.combatants.length; i++) {
      const c = sim.combatants[i];
      const rig = this.rigs.get(c.id);
      if (rig) {
        const activeSlot = c.slots[c.activeSlot] ?? c.slots[0] ?? c.slots[1];
        const wepId = activeSlot ? activeSlot.id : 'p92';
        syncOperatorRig(rig, {
          x: c.x,
          y: c.y,
          angle: c.angle,
          vx: c.vx,
          vy: c.vy,
          walkCycle: c.walkCycle,
          recoilKick: c.recoilKick,
          weaponId: wepId,
          vestLevel: c.vestLevel,
          helmetLevel: c.helmetLevel,
          hitFlash: c.hitFlashTimer > 0,
          alive: c.alive,
          koTimer: c.koTimer,
          koAngle: c.koAngle,
        });

        if (c.alive && c.recoilKick > 4) {
          const intensity = Math.min(4.5, c.recoilKick * 0.45);
          if (intensity > maxMuzzleIntensity) {
            maxMuzzleIntensity = intensity;
            rig.muzzlePoint.getWorldPosition(_v1);
            muzzleX = _v1.x;
            muzzleZ = _v1.z;
          }
        }
      }

      const botHud = this.botHuds.get(c.id);
      if (botHud) {
        const showHud = sim.phase === 'playing' && c.alive;
        botHud.group.visible = showHud;
        if (showHud) {
          botHud.group.position.set(c.x * WORLD_SCALE, 2.58, c.y * WORLD_SCALE);
          botHud.group.quaternion.copy(this.camera.quaternion);
          const ratio = Math.max(0.001, c.hp / c.maxHp);
          if (Math.abs(ratio - botHud.lastHpRatio) > 0.005) {
            botHud.lastHpRatio = ratio;
            botHud.hpFill.scale.x = ratio;
            botHud.hpFill.position.x = -0.66 * (1 - ratio);
          }
        }
      }

      if (c.alive && c.windupTimer > 0 && c.windupKind === 'sniper' && sniperLineIdx < this.sniperLines.length) {
        const line = this.sniperLines[sniperLineIdx++];
        line.visible = true;
        const posAttr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, c.x * WORLD_SCALE, 1.4, c.y * WORLD_SCALE);
        posAttr.setXYZ(1, c.windupTargetX * WORLD_SCALE, 1.35, c.windupTargetY * WORLD_SCALE);
        posAttr.needsUpdate = true;
      }
    }
    for (let i = sniperLineIdx; i < this.sniperLines.length; i++) {
      this.sniperLines[i].visible = false;
    }

    if (maxMuzzleIntensity > 0) {
      this.muzzleLight.position.set(muzzleX, 1.5, muzzleZ);
      this.muzzleLight.intensity = maxMuzzleIntensity;
    } else {
      this.muzzleLight.intensity = 0;
    }

    // 2. Sync Destructible Obstacles
    for (let i = 0; i < sim.obstacles.length; i++) {
      const obs = sim.obstacles[i];
      if (!obs.destructible) continue;
      const mesh = this.arena.obstacleMeshes.get(obs.id);
      if (mesh) {
        mesh.visible = obs.hp > 0;
      }
    }

    // 3. Sync Ground Loot & Death Crates
    this.activeLootIds.clear();
    for (let i = 0; i < sim.loot.length; i++) {
      const item = sim.loot[i];
      this.activeLootIds.add(item.id);
      let mesh = this.lootMeshes.get(item.id);
      if (!mesh) {
        mesh = buildLoot3D(item);
        this.scene.add(mesh);
        this.lootMeshes.set(item.id, mesh);
      }
      if (item.kind !== 'deathbox') {
        mesh.rotation.y = (sim.matchElapsed + i * 0.4) * 1.4;
        mesh.position.y = Math.sin(sim.matchElapsed * 3 + i) * 0.08 + 0.06;
      }
    }
    for (const [id, mesh] of this.lootMeshes.entries()) {
      if (!this.activeLootIds.has(id)) {
        this.scene.remove(mesh);
        mesh.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.geometry) m.geometry.dispose();
          if (m.material) {
            if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
            else m.material.dispose();
          }
        });
        this.lootMeshes.delete(id);
      }
    }

    // 4. Sync Blue Zone & Safe Ring
    const zRadM = Math.max(2, sim.zone.currentRadius * WORLD_SCALE);
    this.blueZoneWall.position.set(
      sim.zone.centerX * WORLD_SCALE,
      14,
      sim.zone.centerY * WORLD_SCALE
    );
    this.blueZoneWall.scale.set(zRadM, 1, zRadM);
    this.textures.zoneGrid.offset.x = (sim.matchElapsed * 0.03) % 1;

    const sRadM = Math.max(1, sim.zone.targetRadius * WORLD_SCALE);
    this.safeZoneRing.position.set(
      sim.zone.targetCenterX * WORLD_SCALE,
      0.06,
      sim.zone.targetCenterY * WORLD_SCALE
    );
    this.safeZoneRing.scale.set(sRadM, sRadM, 1);

    // 5. Sync Grenades
    for (let i = 0; i < this.grenadePool.length; i++) {
      const slot = this.grenadePool[i];
      if (i < sim.grenades.length) {
        const g = sim.grenades[i];
        slot.group.visible = true;
        const gx = g.x * WORLD_SCALE;
        const gz = g.y * WORLD_SCALE;
        const arc = Math.sin((g.fuseTimer / g.maxFuse) * Math.PI) * 1.3;
        slot.group.position.set(gx, 0, gz);
        slot.group.children[0].position.y = 0.26 + arc;
        const rM = g.radius * WORLD_SCALE;
        slot.ring.scale.set(rM, rM, 1);
      } else {
        slot.group.visible = false;
      }
    }

    // 6. Sync Bullet Tracers (InstancedMesh)
    const pCount = Math.min(64, sim.projectiles.length);
    for (let i = 0; i < pCount; i++) {
      const p = sim.projectiles[i];
      const angle = Math.atan2(p.vy, p.vx);
      const lenM = p.weaponId === 'awm' ? 3.2 : 1.9;
      _dummy.position.set(
        (p.x - Math.cos(angle) * 14) * WORLD_SCALE,
        1.32,
        (p.y - Math.sin(angle) * 14) * WORLD_SCALE
      );
      _dummy.rotation.set(0, -angle + Math.PI / 2, 0);
      _dummy.scale.set(1, 1, lenM);
      _dummy.updateMatrix();
      this.tracerInst.setMatrixAt(i, _dummy.matrix);
      _color.set(p.color);
      this.tracerInst.setColorAt(i, _color);
    }
    this.tracerInst.count = pCount;
    this.tracerInst.instanceMatrix.needsUpdate = true;
    if (this.tracerInst.instanceColor) this.tracerInst.instanceColor.needsUpdate = true;

    // 7. Sync 3D Particles + Blast Rings
    let cubeIdx = 0;
    let ringIdx = 0;
    const parts = sim.particles.particles;
    for (let i = 0; i < parts.length; i++) {
      const pt = parts[i];
      if (!pt.active) continue;
      const t = 1 - pt.life / pt.maxLife;
      const r = Math.max(0.2, (pt.size + (pt.endSize - pt.size) * t) * WORLD_SCALE * 1.4);

      if (pt.kind === 'ring') {
        if (ringIdx < 16) {
          _dummy.position.set(pt.x * WORLD_SCALE, 0.14, pt.y * WORLD_SCALE);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(r, 1, r);
          _dummy.updateMatrix();
          this.ringInst.setMatrixAt(ringIdx++, _dummy.matrix);
        }
      } else if (cubeIdx < 180) {
        const yHeight =
          pt.kind === 'casing'
            ? Math.max(0.15, (1 - t) * 1.2)
            : pt.kind === 'muzzle'
              ? 1.32
              : 1.0 + t * 1.1;
        _dummy.position.set(pt.x * WORLD_SCALE, yHeight, pt.y * WORLD_SCALE);
        _dummy.rotation.set(pt.rotation, pt.rotation * 0.7, 0);
        const s = Math.max(0.15, r * 2.2 * Math.max(0.25, pt.alpha));
        _dummy.scale.set(s, s, s);
        _dummy.updateMatrix();
        this.particleInst.setMatrixAt(cubeIdx, _dummy.matrix);
        _color.set(pt.color);
        this.particleInst.setColorAt(cubeIdx, _color);
        cubeIdx++;
      }
    }
    this.particleInst.count = cubeIdx;
    this.particleInst.instanceMatrix.needsUpdate = true;
    if (this.particleInst.instanceColor) this.particleInst.instanceColor.needsUpdate = true;
    this.ringInst.count = ringIdx;
    this.ringInst.instanceMatrix.needsUpdate = true;

    // 8. Update Camera (Title Flyover OR 360° TPS / FPP / Tactical with Pitch, Zoom & Wall Pull-In)
    const playerRig = this.rigs.get('player');
    if (playerRig) {
      playerRig.setFirstPerson(sim.phase !== 'title' && camMode === 'fpp');
    }

    if (sim.phase === 'title') {
      const cx = ARENA_METERS * 0.5;
      const cz = ARENA_METERS * 0.5;
      const a = sim.titleTourAngle;
      _camTargetPos.set(
        cx + Math.cos(a) * 44,
        16.5 + Math.sin(a * 1.4) * 2.5,
        cz + Math.sin(a) * 44
      );
      _camTargetLook.set(cx, 3.2, cz);
      if (!this.cameraInitialized) {
        this.currentCamPos.copy(_camTargetPos);
        this.currentCamLook.copy(_camTargetLook);
        this.cameraInitialized = true;
      } else {
        const k = 1 - Math.exp(-5 * safeDt);
        this.currentCamPos.lerp(_camTargetPos, k);
        this.currentCamLook.lerp(_camTargetLook, k);
      }
    } else {
      const player = sim.getPlayer();
      const px = player.x * WORLD_SCALE;
      const pz = player.y * WORLD_SCALE;
      const fx = Math.cos(this.visualYaw);
      const fz = Math.sin(this.visualYaw);
      const rx = -fz;
      const rz = fx;
      const clampedPitch = THREE.MathUtils.clamp(this.visualPitch, -0.45, 0.85);

      if (camMode === 'fpp') {
        // First-Person Eye-Level 360° Camera
        _camTargetPos.set(px + fx * 0.12, 1.76, pz + fz * 0.12);
        _camTargetLook.set(
          px + fx * 18,
          1.76 - Math.sin(clampedPitch) * 18,
          pz + fz * 18
        );
        if (playerRig) {
          playerRig.weaponAnchor.position.x = 0.68 - player.recoilKick * 0.012;
          playerRig.weaponAnchor.rotation.z = -clampedPitch * 0.65;
        }
      } else if (camMode === 'tps') {
        if (playerRig) playerRig.weaponAnchor.rotation.z = 0;
        const dist = 7.8 * THREE.MathUtils.clamp(camZoom, 0.55, 1.65);
        const effPitch = THREE.MathUtils.clamp(clampedPitch, -0.35, 0.85);
        const horzDist = Math.cos(effPitch) * dist;
        const vertOffset = Math.sin(effPitch) * dist;

        _camTargetPos.set(
          px - fx * horzDist + rx * 1.2,
          Math.max(0.95, 1.65 + vertOffset),
          pz - fz * horzDist + rz * 1.2
        );
        _camTargetLook.set(
          px + fx * 11,
          1.5 - Math.sin(effPitch) * 11,
          pz + fz * 11
        );

        // Wall pull-in raycast from player shoulder toward desired camera
        _shoulderOrigin.set(px + rx * 0.45, 1.65, pz + rz * 0.45);
        _rayDir.copy(_camTargetPos).sub(_shoulderOrigin);
        const desiredDist = _rayDir.length();
        if (desiredDist > 0.1) {
          _rayDir.divideScalar(desiredDist);
          _raycaster.set(_shoulderOrigin, _rayDir);
          _raycaster.near = 0.2;
          _raycaster.far = desiredDist;
          _rayHits.length = 0;
          _raycaster.intersectObjects(this.arena.raycastMeshes, true, _rayHits);
          if (_rayHits.length > 0 && _rayHits[0].distance < desiredDist) {
            const clampedDist = Math.max(1.9, _rayHits[0].distance - 0.5);
            _camTargetPos.copy(_shoulderOrigin).addScaledVector(_rayDir, clampedDist);
          }
        }
      } else {
        if (playerRig) playerRig.weaponAnchor.rotation.z = 0;
        // Elevated Tactical 3D View with 360° orbit + pitch + zoom
        const dist = 18.5 * THREE.MathUtils.clamp(camZoom, 0.65, 1.65);
        const effPitch = THREE.MathUtils.clamp(clampedPitch + 0.56, 0.3, 1.22);
        const horzDist = Math.cos(effPitch) * dist;
        const vertOffset = Math.sin(effPitch) * dist;
        _camTargetPos.set(px - fx * horzDist, 1.6 + vertOffset, pz - fz * horzDist);
        _camTargetLook.set(px + fx * 3.5, 0.8, pz + fz * 3.5);
      }

      if (!this.cameraInitialized) {
        this.currentCamPos.copy(_camTargetPos);
        this.currentCamLook.copy(_camTargetLook);
        this.cameraInitialized = true;
      } else {
        const kPos = 1 - Math.exp(-(camMode === 'fpp' ? 32 : 13) * safeDt);
        const kLook = 1 - Math.exp(-(camMode === 'fpp' ? 32 : 16) * safeDt);
        this.currentCamPos.lerp(_camTargetPos, kPos);
        this.currentCamLook.lerp(_camTargetLook, kLook);
      }
    }

    // Apply trauma^2 camera shake
    const traumaSq = sim.cameraTrauma * sim.cameraTrauma;
    const shakeX = (Math.random() * 2 - 1) * traumaSq * 0.32;
    const shakeY = (Math.random() * 2 - 1) * traumaSq * 0.24;
    this.camera.position.set(
      this.currentCamPos.x + shakeX,
      Math.max(0.85, this.currentCamPos.y + shakeY),
      this.currentCamPos.z
    );
    this.camera.lookAt(this.currentCamLook);

    // Keep Sun directional shadow frustum centered near camera look target
    const focusX = this.currentCamLook.x;
    const focusZ = this.currentCamLook.z;
    this.sunLight.target.position.set(focusX, 0, focusZ);
    this.sunLight.position.set(focusX + 42, 68, focusZ + 32);
    this.sunLight.target.updateMatrixWorld();
  }

  snapCameraToPlayer(
    sim: GameSimulation,
    camYaw: number,
    camMode: CameraMode,
    camPitch = 0.32,
    camZoom = 1.0
  ): void {
    this.cameraInitialized = false;
    this.update(0.016, sim, camYaw, camMode, camPitch, camZoom);
  }

  render(): void {
    if (this.contextLost) return;
    this.renderer.render(this.scene, this.camera);
  }

  afterDraw(cb: () => void): void {
    if (this.contextLost) {
      this.afterDrawTimerId = window.setTimeout(cb, 100);
      return;
    }
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.afterDrawTimerId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.afterDrawTimerId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.afterDrawTimerId = window.setTimeout(cb, 80);
      }
    };
    this.afterDrawTimerId = window.setTimeout(poll, 5);
  }

  dispose(): void {
    window.clearTimeout(this.afterDrawTimerId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.rigs.forEach((r) => r.dispose());
    this.rigs.clear();
    this.botHuds.forEach((h) => h.dispose());
    this.botHuds.clear();
    this.lootMeshes.forEach((m) => {
      m.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          if (Array.isArray(mesh.material)) mesh.material.forEach((mt) => mt.dispose());
          else mesh.material.dispose();
        }
      });
    });
    this.lootMeshes.clear();

    this.arena.dispose();
    this.textures.dispose();
    this.envMap.dispose();

    this.blueZoneWall.geometry.dispose();
    (this.blueZoneWall.material as THREE.Material).dispose();
    this.safeZoneRing.geometry.dispose();
    (this.safeZoneRing.material as THREE.Material).dispose();
    this.sniperLines.forEach((l) => {
      l.geometry.dispose();
      (l.material as THREE.Material).dispose();
    });
    this.grenadePool.forEach((g, idx) => {
      if (idx === 0) {
        (g.group.children[0] as THREE.Mesh).geometry.dispose();
        ((g.group.children[0] as THREE.Mesh).material as THREE.Material).dispose();
        g.ring.geometry.dispose();
      }
      (g.ring.material as THREE.Material).dispose();
    });
    this.tracerInst.geometry.dispose();
    (this.tracerInst.material as THREE.Material).dispose();
    this.particleInst.geometry.dispose();
    (this.particleInst.material as THREE.Material).dispose();
    this.ringInst.geometry.dispose();
    (this.ringInst.material as THREE.Material).dispose();

    this.renderer.dispose();
    if (dom.parentNode) {
      dom.parentNode.removeChild(dom);
    }
  }
}
