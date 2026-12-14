import { BOT_ROSTER, computeBotInput } from './botAi';
import { createBattlegroundMap, WORLD_SIZE } from './map';
import { ParticlePool } from './particles';
import {
  clamp,
  computeMitigatedDamage,
  dist,
  lerpAngle,
  resolveCircleRect,
  segmentCircleHit,
  segmentRectHit,
} from './physics';
import { AMMO_PACK_AMOUNTS, WEAPON_SPECS } from './weapons';
import type {
  AmmoType,
  BuildingZone,
  Combatant,
  Difficulty,
  GamePhase,
  Grenade,
  HudSnapshot,
  KillFeedEntry,
  LootItem,
  MatchSummary,
  Obstacle,
  PlayerInput,
  Projectile,
  SoundEvent,
  TreeProp,
  WeaponId,
  ZoneState,
} from './types';

const ZONE_PHASES = [
  { wait: 18, shrink: 18, radius: 980, dmg: 3 },
  { wait: 14, shrink: 16, radius: 640, dmg: 6 },
  { wait: 12, shrink: 14, radius: 360, dmg: 10 },
  { wait: 10, shrink: 14, radius: 130, dmg: 16 },
];

export class GameSimulation {
  phase: GamePhase = 'title';
  difficulty: Difficulty = 'veteran';
  width = WORLD_SIZE;
  height = WORLD_SIZE;

  buildings: BuildingZone[] = [];
  obstacles: Obstacle[] = [];
  trees: TreeProp[] = [];
  loot: LootItem[] = [];
  combatants: Combatant[] = [];
  projectiles: Projectile[] = [];
  grenades: Grenade[] = [];
  killFeed: KillFeedEntry[] = [];
  soundQueue: SoundEvent[] = [];
  particles = new ParticlePool();

  zone: ZoneState = this.createInitialZone();
  matchElapsed = 0;
  hitstopTimer = 0;
  cameraTrauma = 0;
  damageFlash = 0;
  koDelayTimer = 0;
  pendingOutcome: 'victory' | 'defeat' | null = null;
  eliminatedByName: string | null = null;
  summary: MatchSummary | null = null;

  cameraX = WORLD_SIZE / 2;
  cameraY = WORLD_SIZE / 2;
  titleTourAngle = 0;

  private nextProjId = 1;
  private nextGrenadeId = 1;
  private nextKillId = 1;
  private nextDropId = 1;
  private zoneTickAccum = 0;

  constructor() {
    this.setupWorld('veteran');
  }

  private createInitialZone(): ZoneState {
    return {
      phase: 1,
      centerX: WORLD_SIZE / 2,
      centerY: WORLD_SIZE / 2,
      currentRadius: 1720,
      startCenterX: WORLD_SIZE / 2,
      startCenterY: WORLD_SIZE / 2,
      startRadius: 1720,
      targetCenterX: WORLD_SIZE / 2 + 60,
      targetCenterY: WORLD_SIZE / 2 - 40,
      targetRadius: ZONE_PHASES[0].radius,
      phaseTimer: ZONE_PHASES[0].wait,
      waitDuration: ZONE_PHASES[0].wait,
      shrinkDuration: ZONE_PHASES[0].shrink,
      isShrinking: false,
      damagePerSec: ZONE_PHASES[0].dmg,
    };
  }

  setupWorld(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    const map = createBattlegroundMap(2026);
    this.buildings = map.buildings;
    this.obstacles = map.obstacles;
    this.trees = map.trees;
    this.loot = map.loot;
    this.projectiles = [];
    this.grenades = [];
    this.killFeed = [];
    this.soundQueue = [];
    this.particles.clear();
    this.zone = this.createInitialZone();
    this.matchElapsed = 0;
    this.hitstopTimer = 0;
    this.cameraTrauma = 0;
    this.damageFlash = 0;
    this.koDelayTimer = 0;
    this.pendingOutcome = null;
    this.eliminatedByName = null;
    this.summary = null;
    this.zoneTickAccum = 0;

    // Create 1 Player + 4 Distinct Bots
    const pSpawn = map.spawnPoints[0];
    const player = this.createCombatant({
      id: 'player',
      name: 'YOU',
      isPlayer: true,
      personality: 'player',
      accentColor: '#22c55e',
      x: pSpawn.x,
      y: pSpawn.y,
      angle: pSpawn.angle,
      starterWeapon: 'p92',
    });
    // Give player 1 starter medkit & 1 frag grenade so tactical kit is usable early
    player.medkits = 1;
    player.grenades = 1;

    this.combatants = [player];

    for (let i = 0; i < BOT_ROSTER.length; i++) {
      const cfg = BOT_ROSTER[i];
      const sp = map.spawnPoints[i + 1];
      const botStarter: WeaponId =
        cfg.personality === 'rusher'
          ? 'ump45'
          : cfg.personality === 'breacher'
            ? 's12k'
            : 'p92';
      const bot = this.createCombatant({
        id: cfg.id,
        name: cfg.name,
        isPlayer: false,
        personality: cfg.personality,
        accentColor: cfg.accentColor,
        x: sp.x,
        y: sp.y,
        angle: sp.angle,
        starterWeapon: botStarter,
      });
      bot.medkits = 1;
      bot.grenades = cfg.personality === 'breacher' ? 2 : 1;
      this.combatants.push(bot);
    }

    this.cameraX = player.x;
    this.cameraY = player.y;
  }

  private createCombatant(opts: {
    id: string;
    name: string;
    isPlayer: boolean;
    personality: Combatant['personality'];
    accentColor: string;
    x: number;
    y: number;
    angle: number;
    starterWeapon: WeaponId;
  }): Combatant {
    const spec = WEAPON_SPECS[opts.starterWeapon];
    return {
      id: opts.id,
      name: opts.name,
      isPlayer: opts.isPlayer,
      personality: opts.personality,
      accentColor: opts.accentColor,
      x: opts.x,
      y: opts.y,
      vx: 0,
      vy: 0,
      angle: opts.angle,
      radius: 18,
      hp: 100,
      maxHp: 100,
      helmetLevel: 0,
      vestLevel: 0,
      armorHp: 0,
      maxArmorHp: 100,
      boost: 100,
      slots: [
        { id: opts.starterWeapon, ammoInMag: spec.magSize },
        null,
      ],
      activeSlot: 0,
      reserveAmmo: {
        '9mm': opts.starterWeapon === 'ump45' || opts.starterWeapon === 'p92' ? 45 : 30,
        '556': 0,
        '762': 0,
        '12g': opts.starterWeapon === 's12k' ? 12 : 0,
        '300m': 0,
      },
      medkits: 0,
      grenades: 0,
      healingTimer: 0,
      reloadTimer: 0,
      fireCooldown: 0,
      hitFlashTimer: 0,
      koTimer: 0,
      koAngle: opts.angle,
      alive: true,
      kills: 0,
      damageDealt: 0,
      walkCycle: 0,
      recoilKick: 0,
      windupTimer: 0,
      windupMax: 0,
      windupTargetX: 0,
      windupTargetY: 0,
      windupKind: 'none',
      aiState: 'ROAM',
      aiTargetId: null,
      aiWaypointX: 0,
      aiWaypointY: 0,
      aiDecisionTimer: Math.random() * 0.3,
      aiStrafeDir: Math.random() < 0.5 ? 1 : -1,
      aiStuckTimer: 0,
      aiLastX: opts.x,
      aiLastY: opts.y,
      aiGrenadeCooldown: 3,
    };
  }

  startMatch(difficulty: Difficulty): void {
    this.setupWorld(difficulty);
    this.phase = 'playing';
  }

  getPlayer(): Combatant {
    return this.combatants[0];
  }

  stepTitleCamera(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.titleTourAngle += dt * 0.14;
    this.cameraX = WORLD_SIZE / 2 + Math.cos(this.titleTourAngle) * 420;
    this.cameraY = WORLD_SIZE / 2 + Math.sin(this.titleTourAngle * 0.85) * 340;
  }

  step(rawDt: number, playerInput: PlayerInput): void {
    if (this.phase !== 'playing') return;

    const dt = Math.min(rawDt, 0.05);

    // Real-time visual juice timers keep ticking even during sim hitstop
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.9);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    this.particles.update(dt);

    for (let i = 0; i < this.combatants.length; i++) {
      const c = this.combatants[i];
      c.hitFlashTimer = Math.max(0, c.hitFlashTimer - dt);
      c.recoilKick = Math.max(0, c.recoilKick - dt * 36);
      if (!c.alive && c.koTimer > 0) {
        c.koTimer = Math.max(0, c.koTimer - dt);
      }
    }

    // Delayed end-of-match beat (0.55s) so final kill/explosion plays cleanly
    if (this.pendingOutcome) {
      this.koDelayTimer -= dt;
      if (this.koDelayTimer <= 0) {
        this.finalizeMatch(this.pendingOutcome === 'victory');
        return;
      }
    }

    // Sim-level hitstop freeze (pauses movement/projectiles briefly on heavy impacts)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    this.matchElapsed += dt;

    // 1. Update Blue Zone
    this.updateZone(dt);

    // 2. Process Player + 4 Bot Controllers
    for (let i = 0; i < this.combatants.length; i++) {
      const actor = this.combatants[i];
      if (!actor.alive) continue;

      const input = actor.isPlayer
        ? playerInput
        : computeBotInput(
            actor,
            dt,
            this.matchElapsed,
            this.combatants,
            this.obstacles,
            this.loot,
            this.zone,
            this.difficulty
          );

      this.updateCombatant(actor, dt, input);
    }

    // 3. Separate overlapping combatants gently
    for (let i = 0; i < this.combatants.length; i++) {
      const a = this.combatants[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.combatants.length; j++) {
        const b = this.combatants[j];
        if (!b.alive) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius;
        if (d > 0.001 && d < minDist) {
          const push = (minDist - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }

    // 4. Update Projectiles (swept collision)
    this.updateProjectiles(dt);

    // 5. Update Frag Grenades
    this.updateGrenades(dt);

    // 6. Smooth camera follow on player
    const player = this.getPlayer();
    const aimOffsetX = clamp((playerInput.aimWorldX - player.x) * 0.14, -120, 120);
    const aimOffsetY = clamp((playerInput.aimWorldY - player.y) * 0.14, -90, 90);
    const targetCamX = player.alive ? player.x + aimOffsetX : player.x;
    const targetCamY = player.alive ? player.y + aimOffsetY : player.y;
    const camLerp = 1 - Math.exp(-10 * dt);
    this.cameraX += (targetCamX - this.cameraX) * camLerp;
    this.cameraY += (targetCamY - this.cameraY) * camLerp;

    // 7. Check Victory / Defeat triggers
    if (!this.pendingOutcome) {
      const aliveBots = this.combatants.filter((c) => !c.isPlayer && c.alive).length;
      if (!player.alive) {
        this.pendingOutcome = 'defeat';
        this.koDelayTimer = 0.55;
      } else if (aliveBots === 0) {
        this.pendingOutcome = 'victory';
        this.koDelayTimer = 0.55;
      }
    }
  }

  private updateCombatant(actor: Combatant, dt: number, input: PlayerInput): void {
    actor.fireCooldown = Math.max(0, actor.fireCooldown - dt);

    // Switch weapon slot
    if (input.switchSlot !== null && input.switchSlot !== actor.activeSlot) {
      if (actor.slots[input.switchSlot]) {
        actor.activeSlot = input.switchSlot;
        actor.reloadTimer = 0;
        actor.windupTimer = 0;
        actor.windupKind = 'none';
      }
    }

    // Handle active healing timer
    if (actor.healingTimer > 0) {
      actor.healingTimer -= dt;
      if (actor.healingTimer <= 0) {
        actor.healingTimer = 0;
        actor.hp = Math.min(actor.maxHp, actor.hp + 60);
        if (actor.isPlayer) {
          this.particles.spawnText(actor.x, actor.y - 26, '+60 HP', '#4ade80', 0.9);
          this.pushSound('heal', undefined, 1);
        }
      }
    }

    // Start Medkit heal
    if (
      input.healJustPressed &&
      actor.healingTimer <= 0 &&
      actor.medkits > 0 &&
      actor.hp < actor.maxHp
    ) {
      actor.medkits -= 1;
      actor.healingTimer = 1.15;
      actor.reloadTimer = 0;
    }

    // Movement & Sprint
    let mx = input.moveX;
    let my = input.moveY;
    const mLen = Math.hypot(mx, my);
    if (mLen > 1) {
      mx /= mLen;
      my /= mLen;
    }

    const isMoving = mLen > 0.08;
    const sprinting = input.sprintHeld && isMoving && actor.boost > 4 && actor.healingTimer <= 0;
    if (sprinting) {
      actor.boost = Math.max(0, actor.boost - 24 * dt);
    } else {
      actor.boost = Math.min(100, actor.boost + 14 * dt);
    }

    const baseSpeed = actor.isPlayer ? 226 : 206;
    const healSlow = actor.healingTimer > 0 ? 0.45 : 1;
    const sprintMult = sprinting ? 1.32 : 1;
    const targetSpeed = baseSpeed * sprintMult * healSlow;

    actor.vx = mx * targetSpeed;
    actor.vy = my * targetSpeed;
    actor.x += actor.vx * dt;
    actor.y += actor.vy * dt;

    // Distance-synced gait bob
    actor.walkCycle += Math.hypot(actor.vx, actor.vy) * dt * 0.055;

    // Clamp to map bounds & resolve obstacle + tree trunk collisions
    actor.x = clamp(actor.x, actor.radius + 16, WORLD_SIZE - actor.radius - 16);
    actor.y = clamp(actor.y, actor.radius + 16, WORLD_SIZE - actor.radius - 16);

    for (let i = 0; i < this.obstacles.length; i++) {
      const obs = this.obstacles[i];
      if (obs.hp <= 0) continue;
      const res = resolveCircleRect(actor.x, actor.y, actor.radius, obs);
      if (res.collided) {
        actor.x = res.x;
        actor.y = res.y;
      }
    }

    for (let i = 0; i < this.trees.length; i++) {
      const tr = this.trees[i];
      const dx = actor.x - tr.x;
      const dy = actor.y - tr.y;
      const d = Math.hypot(dx, dy);
      const minD = actor.radius + tr.trunkRadius;
      if (d > 0.001 && d < minD) {
        const push = minD - d;
        actor.x += (dx / d) * push;
        actor.y += (dy / d) * push;
      }
    }

    // Smooth aiming angle
    const targetAngle = Math.atan2(input.aimWorldY - actor.y, input.aimWorldX - actor.x);
    actor.angle = actor.isPlayer
      ? targetAngle
      : lerpAngle(actor.angle, targetAngle, 12 * dt);

    // Reloading
    const activeWep = actor.slots[actor.activeSlot];
    if (actor.reloadTimer > 0) {
      actor.reloadTimer -= dt;
      if (actor.reloadTimer <= 0 && activeWep) {
        actor.reloadTimer = 0;
        const spec = WEAPON_SPECS[activeWep.id];
        const needed = spec.magSize - activeWep.ammoInMag;
        const avail = actor.reserveAmmo[spec.ammoType];
        const loaded = Math.min(needed, avail);
        activeWep.ammoInMag += loaded;
        actor.reserveAmmo[spec.ammoType] -= loaded;
      }
    } else if (input.reloadJustPressed && activeWep) {
      const spec = WEAPON_SPECS[activeWep.id];
      if (activeWep.ammoInMag < spec.magSize && actor.reserveAmmo[spec.ammoType] > 0) {
        actor.reloadTimer = spec.reloadTime;
        this.pushSound('reload', activeWep.id, this.soundDistanceFactor(actor.x, actor.y));
      }
    }

    // Windup telegraph completion (for marksman/AWM shots)
    if (actor.windupTimer > 0) {
      actor.windupTimer -= dt;
      if (actor.windupTimer <= 0) {
        actor.windupTimer = 0;
        const wKind = actor.windupKind;
        actor.windupKind = 'none';
        if (wKind === 'sniper' && activeWep && activeWep.ammoInMag > 0 && actor.reloadTimer <= 0) {
          this.fireWeapon(actor, activeWep);
        }
      }
    }

    // Normal Firing
    if (activeWep && actor.windupTimer <= 0 && actor.reloadTimer <= 0 && actor.healingTimer <= 0) {
      const spec = WEAPON_SPECS[activeWep.id];
      const wantsFire = spec.auto ? input.fireHeld : input.fireJustPressed;
      if (wantsFire && actor.fireCooldown <= 0) {
        if (activeWep.ammoInMag > 0) {
          this.fireWeapon(actor, activeWep);
        } else if (actor.reserveAmmo[spec.ammoType] > 0) {
          actor.reloadTimer = spec.reloadTime;
          this.pushSound('reload', activeWep.id, this.soundDistanceFactor(actor.x, actor.y));
        } else if (input.fireJustPressed && actor.isPlayer) {
          this.pushSound('empty', undefined, 1);
          actor.fireCooldown = 0.25;
        }
      }
    }

    // Throw Frag Grenade
    if (input.grenadeJustPressed && actor.grenades > 0 && actor.healingTimer <= 0) {
      actor.grenades -= 1;
      const throwDist = clamp(
        dist(actor.x, actor.y, input.aimWorldX, input.aimWorldY),
        120,
        460
      );
      // With 0.955/frame drag (damping ~2.76/s), v0 = throwDist * 2.8 lands right at throwDist
      const speed = throwDist * 2.8;
      this.grenades.push({
        id: this.nextGrenadeId++,
        ownerId: actor.id,
        x: actor.x + Math.cos(actor.angle) * 20,
        y: actor.y + Math.sin(actor.angle) * 20,
        vx: Math.cos(actor.angle) * speed,
        vy: Math.sin(actor.angle) * speed,
        fuseTimer: 1.45,
        maxFuse: 1.45,
        radius: 155,
        maxDamage: 92,
      });
      this.pushSound('throw', undefined, this.soundDistanceFactor(actor.x, actor.y));
    }

    // Looting (Press F/E or auto-pickup ammo/medkits when overlapping)
    this.handleLooting(actor, input.interactJustPressed);
  }

  private fireWeapon(actor: Combatant, wep: { id: WeaponId; ammoInMag: number }): void {
    const spec = WEAPON_SPECS[wep.id];
    wep.ammoInMag -= 1;
    actor.fireCooldown = spec.fireInterval;
    actor.recoilKick = spec.recoilKick;

    const muzzleX = actor.x + Math.cos(actor.angle) * spec.barrelLength;
    const muzzleY = actor.y + Math.sin(actor.angle) * spec.barrelLength;

    this.particles.emitMuzzle(muzzleX, muzzleY, actor.angle, spec.tracerColor);
    this.pushSound('shoot', spec.id, this.soundDistanceFactor(actor.x, actor.y));
    if (actor.isPlayer) {
      this.cameraTrauma = Math.min(0.45, this.cameraTrauma + (spec.id === 'awm' || spec.id === 's12k' ? 0.22 : 0.08));
    }

    const movePenalty = Math.hypot(actor.vx, actor.vy) > 60 ? 1.35 : 1.0;

    for (let p = 0; p < spec.pellets; p++) {
      const spread = (Math.random() - 0.5) * spec.spreadRad * movePenalty;
      const a = actor.angle + spread;
      this.projectiles.push({
        id: this.nextProjId++,
        ownerId: actor.id,
        weaponId: spec.id,
        x: muzzleX,
        y: muzzleY,
        prevX: actor.x,
        prevY: actor.y,
        vx: Math.cos(a) * spec.bulletSpeed,
        vy: Math.sin(a) * spec.bulletSpeed,
        damage: spec.damage,
        traveled: 0,
        maxRange: spec.range,
        color: spec.tracerColor,
        thickness: spec.id === 'awm' ? 3.5 : spec.id === 'akm' ? 2.5 : 2,
      });
    }
  }

  private handleLooting(actor: Combatant, manualInteract: boolean): void {
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const item = this.loot[i];
      const d = dist(actor.x, actor.y, item.x, item.y);
      if (d > 44) continue;

      let consumed = false;

      if (item.kind === 'ammo' && item.ammoType) {
        actor.reserveAmmo[item.ammoType] += item.amount ?? AMMO_PACK_AMOUNTS[item.ammoType];
        consumed = true;
      } else if (item.kind === 'medkit') {
        if (actor.medkits < 5) {
          actor.medkits += item.amount ?? 1;
          consumed = true;
        }
      } else if (item.kind === 'grenade') {
        if (actor.grenades < 4) {
          actor.grenades += item.amount ?? 1;
          consumed = true;
        }
      } else if (item.kind === 'vest' && item.armorLevel) {
        if (item.armorLevel > actor.vestLevel || (item.armorLevel === actor.vestLevel && actor.armorHp < 85)) {
          actor.vestLevel = item.armorLevel;
          actor.armorHp = 100;
          consumed = true;
        }
      } else if (item.kind === 'helmet' && item.armorLevel) {
        if (item.armorLevel > actor.helmetLevel) {
          actor.helmetLevel = item.armorLevel;
          actor.armorHp = Math.max(actor.armorHp, 70 + item.armorLevel * 10);
          consumed = true;
        }
      } else if (item.kind === 'deathbox' && item.deathBundle) {
        // Auto-open death box: grant medkits, grenades, armor upgrade, and weapon if slot free
        const b = item.deathBundle;
        actor.medkits = Math.min(5, actor.medkits + b.medkits);
        actor.grenades = Math.min(4, actor.grenades + b.grenades);
        if (b.armorLevel > actor.vestLevel) {
          actor.vestLevel = b.armorLevel;
          actor.armorHp = 85;
        }
        if (b.weaponId) {
          const spec = WEAPON_SPECS[b.weaponId];
          actor.reserveAmmo[spec.ammoType] += spec.magSize;
          if (!actor.slots[1] && actor.slots[0]?.id !== b.weaponId) {
            actor.slots[1] = { id: b.weaponId, ammoInMag: spec.magSize };
            actor.activeSlot = 1;
          }
        }
        consumed = true;
      } else if (item.kind === 'weapon' && item.weaponId) {
        const spec = WEAPON_SPECS[item.weaponId];
        // Auto-fill empty slot 2, or swap active slot on manual [F] interact
        if (!actor.slots[1] && actor.slots[0]?.id !== item.weaponId) {
          actor.slots[1] = { id: item.weaponId, ammoInMag: spec.magSize };
          actor.reserveAmmo[spec.ammoType] += spec.magSize;
          actor.activeSlot = 1;
          consumed = true;
        } else if (manualInteract && actor.slots[actor.activeSlot]?.id !== item.weaponId) {
          const old = actor.slots[actor.activeSlot];
          actor.slots[actor.activeSlot] = { id: item.weaponId, ammoInMag: spec.magSize };
          actor.reserveAmmo[spec.ammoType] += spec.magSize;
          actor.reloadTimer = 0;
          consumed = true;
          if (old) {
            const oldSpec = WEAPON_SPECS[old.id];
            this.loot.push({
              id: `drop_${this.nextDropId++}`,
              x: actor.x + 22,
              y: actor.y + 18,
              kind: 'weapon',
              weaponId: old.id,
              label: `${oldSpec.name} (${oldSpec.shortRole})`,
            });
          }
        }
      }

      if (consumed) {
        this.loot.splice(i, 1);
        if (actor.isPlayer) {
          this.pushSound('pickup', undefined, 1);
          this.particles.spawnText(actor.x, actor.y - 24, `+ ${item.label}`, '#fde68a', 0.85);
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.prevX = p.x;
      p.prevY = p.y;
      const stepX = p.vx * dt;
      const stepY = p.vy * dt;
      p.x += stepX;
      p.y += stepY;
      p.traveled += Math.hypot(stepX, stepY);

      if (
        p.traveled >= p.maxRange ||
        p.x < 0 ||
        p.x > WORLD_SIZE ||
        p.y < 0 ||
        p.y > WORLD_SIZE
      ) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Check earliest hit along swept segment against obstacles and combatants
      let bestT = 2;
      let hitObs: Obstacle | null = null;
      let hitActor: Combatant | null = null;
      let hitX = p.x;
      let hitY = p.y;

      for (let j = 0; j < this.obstacles.length; j++) {
        const obs = this.obstacles[j];
        if (obs.hp <= 0) continue;
        // Bullets fly over low sandbags when close or only blocked 30%? Keep sandbags blocking bullets for real cover!
        const res = segmentRectHit(p.prevX, p.prevY, p.x, p.y, obs);
        if (res && res.t < bestT) {
          bestT = res.t;
          hitObs = obs;
          hitActor = null;
          hitX = res.hitX;
          hitY = res.hitY;
        }
      }

      for (let j = 0; j < this.combatants.length; j++) {
        const c = this.combatants[j];
        if (!c.alive || c.id === p.ownerId) continue;
        const t = segmentCircleHit(p.prevX, p.prevY, p.x, p.y, c.x, c.y, c.radius);
        if (t !== null && t < bestT) {
          bestT = t;
          hitActor = c;
          hitObs = null;
          hitX = p.prevX + (p.x - p.prevX) * t;
          hitY = p.prevY + (p.y - p.prevY) * t;
        }
      }

      if (hitActor) {
        const attacker = this.combatants.find((c) => c.id === p.ownerId) ?? null;
        this.applyDamage(
          hitActor,
          p.damage,
          attacker,
          WEAPON_SPECS[p.weaponId].name,
          Math.atan2(p.vy, p.vx),
          hitX,
          hitY
        );
        this.projectiles.splice(i, 1);
      } else if (hitObs) {
        const nx = p.prevX < hitObs.x ? -1 : p.prevX > hitObs.x + hitObs.w ? 1 : 0;
        const ny = p.prevY < hitObs.y ? -1 : p.prevY > hitObs.y + hitObs.h ? 1 : 0;
        this.particles.emitImpact(hitX, hitY, nx, ny, false, 5);
        if (hitObs.destructible) {
          hitObs.hp -= p.damage;
          if (hitObs.hp <= 0) {
            this.particles.emitExplosion(hitObs.x + hitObs.w / 2, hitObs.y + hitObs.h / 2, 55);
          }
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateGrenades(dt: number): void {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuseTimer -= dt;
      const nextX = g.x + g.vx * dt;
      const nextY = g.y + g.vy * dt;

      // Bounce off walls
      for (let j = 0; j < this.obstacles.length; j++) {
        const obs = this.obstacles[j];
        if (obs.hp <= 0) continue;
        const res = resolveCircleRect(nextX, nextY, 8, obs);
        if (res.collided) {
          if (Math.abs(res.nx) > 0.5) g.vx *= -0.55;
          if (Math.abs(res.ny) > 0.5) g.vy *= -0.55;
        }
      }

      g.x = clamp(g.x + g.vx * dt, 20, WORLD_SIZE - 20);
      g.y = clamp(g.y + g.vy * dt, 20, WORLD_SIZE - 20);
      const drag = Math.pow(0.955, dt * 60);
      g.vx *= drag;
      g.vy *= drag;

      if (g.fuseTimer <= 0) {
        this.detonateGrenade(g);
        this.grenades.splice(i, 1);
      }
    }
  }

  private detonateGrenade(g: Grenade): void {
    this.particles.emitExplosion(g.x, g.y, g.radius);
    this.pushSound('explosion', undefined, this.soundDistanceFactor(g.x, g.y));
    const player = this.getPlayer();
    const dPlayer = dist(g.x, g.y, player.x, player.y);
    if (dPlayer < 650) {
      this.cameraTrauma = Math.min(1, this.cameraTrauma + (1 - dPlayer / 650) * 0.65);
    }

    const attacker = this.combatants.find((c) => c.id === g.ownerId) ?? null;

    // Damage destructible crates in blast
    for (let i = 0; i < this.obstacles.length; i++) {
      const obs = this.obstacles[i];
      if (!obs.destructible || obs.hp <= 0) continue;
      const cx = obs.x + obs.w / 2;
      const cy = obs.y + obs.h / 2;
      if (dist(g.x, g.y, cx, cy) <= g.radius) {
        obs.hp = 0;
      }
    }

    // Damage combatants within blast radius
    for (let i = 0; i < this.combatants.length; i++) {
      const c = this.combatants[i];
      if (!c.alive) continue;
      const d = dist(g.x, g.y, c.x, c.y);
      if (d <= g.radius) {
        const falloff = 1 - (d / g.radius) * 0.72;
        const dmg = Math.round(g.maxDamage * falloff);
        const angle = Math.atan2(c.y - g.y, c.x - g.x);
        this.applyDamage(c, dmg, attacker, 'Frag Grenade', angle, c.x, c.y);
      }
    }
  }

  private applyDamage(
    target: Combatant,
    rawDamage: number,
    attacker: Combatant | null,
    weaponName: string,
    impactAngle: number,
    hitX: number,
    hitY: number
  ): void {
    const { hpDamage, armorDamage } = computeMitigatedDamage(rawDamage, target);
    target.hp = Math.max(0, target.hp - hpDamage);
    target.armorHp = Math.max(0, target.armorHp - armorDamage);
    if (target.armorHp <= 0) {
      target.vestLevel = 0;
      target.helmetLevel = 0;
    }

    target.hitFlashTimer = 0.055;
    // Slight knockback
    target.x = clamp(target.x + Math.cos(impactAngle) * 5, 25, WORLD_SIZE - 25);
    target.y = clamp(target.y + Math.sin(impactAngle) * 5, 25, WORLD_SIZE - 25);

    this.particles.emitImpact(
      hitX,
      hitY,
      -Math.cos(impactAngle),
      -Math.sin(impactAngle),
      true,
      hpDamage >= 45 ? 14 : 7
    );

    if (attacker) {
      attacker.damageDealt += hpDamage;
      if (attacker.isPlayer) {
        this.particles.spawnText(
          target.x,
          target.y - 22,
          `-${hpDamage}`,
          hpDamage >= 50 ? '#fbbf24' : '#f87171',
          0.65
        );
        this.pushSound(armorDamage > 0 ? 'armor_hit' : 'hit', undefined, 1);
      }
    }

    if (target.isPlayer) {
      this.damageFlash = Math.min(0.85, this.damageFlash + 0.38);
      this.cameraTrauma = Math.min(0.9, this.cameraTrauma + 0.28);
      this.pushSound('hurt', undefined, 1);
    }

    // Check KO
    if (target.hp <= 0 && target.alive) {
      target.alive = false;
      target.koTimer = 0.45;
      target.koAngle = impactAngle;
      target.windupTimer = 0;
      target.windupKind = 'none';
      this.hitstopTimer = attacker?.isPlayer || target.isPlayer ? 0.045 : 0.015;
      if (attacker && attacker.id !== target.id) {
        attacker.kills += 1;
      }

      if (target.isPlayer) {
        this.eliminatedByName = attacker ? attacker.name : 'Blue Zone';
      }

      this.killFeed.unshift({
        id: this.nextKillId++,
        killerName: attacker ? attacker.name : 'Blue Zone',
        victimName: target.name,
        weaponName,
        killerIsPlayer: Boolean(attacker?.isPlayer),
        victimIsPlayer: target.isPlayer,
        timestamp: this.matchElapsed,
      });
      if (this.killFeed.length > 5) this.killFeed.pop();

      this.pushSound('kill', undefined, this.soundDistanceFactor(target.x, target.y));

      // Drop PUBG-style wooden Death Box!
      const bestSlot =
        target.slots[1] && WEAPON_SPECS[target.slots[1].id].tier >= (target.slots[0] ? WEAPON_SPECS[target.slots[0].id].tier : 0)
          ? target.slots[1]
          : target.slots[0];
      this.loot.push({
        id: `deathbox_${this.nextDropId++}`,
        x: target.x,
        y: target.y,
        kind: 'deathbox',
        label: `${target.name}'s Crate`,
        deathBundle: {
          weaponId: bestSlot?.id,
          medkits: Math.max(1, target.medkits),
          grenades: target.grenades,
          armorLevel: target.vestLevel,
        },
      });
    }
  }

  private updateZone(dt: number): void {
    const z = this.zone;
    z.phaseTimer -= dt;

    if (!z.isShrinking) {
      if (z.phaseTimer <= 0) {
        z.isShrinking = true;
        z.startCenterX = z.centerX;
        z.startCenterY = z.centerY;
        z.startRadius = z.currentRadius;
        z.phaseTimer = z.shrinkDuration;
      }
    } else {
      const progress = clamp(1 - z.phaseTimer / z.shrinkDuration, 0, 1);
      z.centerX = z.startCenterX + (z.targetCenterX - z.startCenterX) * progress;
      z.centerY = z.startCenterY + (z.targetCenterY - z.startCenterY) * progress;
      z.currentRadius = z.startRadius + (z.targetRadius - z.startRadius) * progress;

      if (z.phaseTimer <= 0) {
        z.isShrinking = false;
        z.centerX = z.targetCenterX;
        z.centerY = z.targetCenterY;
        z.currentRadius = z.targetRadius;

        const nextPhaseIdx = Math.min(z.phase, ZONE_PHASES.length - 1);
        const cfg = ZONE_PHASES[nextPhaseIdx];
        z.phase += 1;
        z.waitDuration = cfg.wait;
        z.shrinkDuration = cfg.shrink;
        z.phaseTimer = cfg.wait;
        z.damagePerSec = cfg.dmg;

        // Pick next smaller center inside current circle
        const offsetAngle = (z.phase * 2.1) % (Math.PI * 2);
        const maxShift = Math.max(0, (z.currentRadius - cfg.radius) * 0.45);
        z.targetCenterX = clamp(
          z.centerX + Math.cos(offsetAngle) * maxShift,
          500,
          WORLD_SIZE - 500
        );
        z.targetCenterY = clamp(
          z.centerY + Math.sin(offsetAngle) * maxShift,
          500,
          WORLD_SIZE - 500
        );
        z.targetRadius = cfg.radius;
      }
    }

    // Apply blue zone damage every 1 second
    this.zoneTickAccum += dt;
    if (this.zoneTickAccum >= 1.0) {
      this.zoneTickAccum -= 1.0;
      for (let i = 0; i < this.combatants.length; i++) {
        const c = this.combatants[i];
        if (!c.alive) continue;
        if (dist(c.x, c.y, z.centerX, z.centerY) > z.currentRadius) {
          c.hp = Math.max(0, c.hp - z.damagePerSec);
          if (c.isPlayer) {
            this.damageFlash = Math.min(0.65, this.damageFlash + 0.25);
          }
          if (c.hp <= 0 && c.alive) {
            c.alive = false;
            c.koTimer = 0.45;
            if (c.isPlayer) this.eliminatedByName = 'Blue Zone';
            this.killFeed.unshift({
              id: this.nextKillId++,
              killerName: 'Blue Zone',
              victimName: c.name,
              weaponName: 'Playzone',
              killerIsPlayer: false,
              victimIsPlayer: c.isPlayer,
              timestamp: this.matchElapsed,
            });
            if (this.killFeed.length > 5) this.killFeed.pop();
          }
        }
      }
    }
  }

  private finalizeMatch(victory: boolean): void {
    const player = this.getPlayer();
    const aliveRemaining = this.combatants.filter((c) => c.alive).length;
    const placement = victory ? 1 : Math.max(2, aliveRemaining + 1);

    this.phase = 'gameover';
    this.summary = {
      victory,
      placement,
      totalCombatants: this.combatants.length,
      kills: player.kills,
      damageDealt: player.damageDealt,
      survivalSec: Math.round(this.matchElapsed),
      eliminatedBy: victory ? null : this.eliminatedByName,
      difficulty: this.difficulty,
    };
    this.pushSound(victory ? 'victory' : 'defeat', undefined, 1);
  }

  private soundDistanceFactor(x: number, y: number): number {
    const player = this.getPlayer();
    const d = dist(player.x, player.y, x, y);
    return clamp(1 - d / 1150, 0.08, 1);
  }

  private pushSound(
    type: SoundEvent['type'],
    weaponId?: WeaponId,
    distanceFactor = 1
  ): void {
    if (this.soundQueue.length < 24) {
      this.soundQueue.push({ type, weaponId, distanceFactor });
    }
  }

  consumeSoundQueue(): SoundEvent[] {
    if (this.soundQueue.length === 0) return [];
    const copy = this.soundQueue.slice();
    this.soundQueue.length = 0;
    return copy;
  }

  getHudSnapshot(): HudSnapshot {
    const player = this.getPlayer();
    const aliveCount = this.combatants.filter((c) => c.alive).length;

    const formatSlot = (slotIdx: 0 | 1) => {
      const w = player.slots[slotIdx];
      if (!w) return null;
      const spec = WEAPON_SPECS[w.id];
      return {
        id: w.id,
        name: spec.name,
        shortRole: spec.shortRole,
        ammoInMag: w.ammoInMag,
        magSize: spec.magSize,
        reserve: player.reserveAmmo[spec.ammoType],
        ammoType: spec.ammoType,
      };
    };

    let nearbyLootLabel: string | null = null;
    for (let i = 0; i < this.loot.length; i++) {
      const item = this.loot[i];
      if (item.kind === 'weapon' && dist(player.x, player.y, item.x, item.y) < 48) {
        if (player.slots[0]?.id !== item.weaponId && player.slots[1]?.id !== item.weaponId) {
          nearbyLootLabel = item.label;
          break;
        }
      }
    }

    const activeWep = player.slots[player.activeSlot];
    const reloadTotal = activeWep ? WEAPON_SPECS[activeWep.id].reloadTime : 1;

    return {
      phase: this.phase,
      aliveCount,
      totalCombatants: this.combatants.length,
      hp: Math.round(player.hp),
      maxHp: player.maxHp,
      armorHp: Math.round(player.armorHp),
      vestLevel: player.vestLevel,
      helmetLevel: player.helmetLevel,
      boost: Math.round(player.boost),
      kills: player.kills,
      damageDealt: Math.round(player.damageDealt),
      survivalSec: Math.round(this.matchElapsed),
      activeSlot: player.activeSlot,
      slots: [formatSlot(0), formatSlot(1)],
      medkits: player.medkits,
      grenades: player.grenades,
      isReloading: player.reloadTimer > 0,
      reloadProgress:
        player.reloadTimer > 0 ? clamp(1 - player.reloadTimer / reloadTotal, 0, 1) : 0,
      isHealing: player.healingTimer > 0,
      healProgress:
        player.healingTimer > 0 ? clamp(1 - player.healingTimer / 1.15, 0, 1) : 0,
      outsideZone:
        dist(player.x, player.y, this.zone.centerX, this.zone.centerY) >
        this.zone.currentRadius,
      zonePhase: this.zone.phase,
      zoneIsShrinking: this.zone.isShrinking,
      zoneTimer: Math.max(0, Math.ceil(this.zone.phaseTimer)),
      nearbyLootLabel,
      killFeed: this.killFeed.slice(0, 4),
      botsRoster: this.combatants
        .filter((c) => !c.isPlayer)
        .map((b) => ({
          id: b.id,
          name: b.name,
          alive: b.alive,
          accentColor: b.accentColor,
        })),
      damageFlash: this.damageFlash,
      summary: this.summary,
    };
  }
}
