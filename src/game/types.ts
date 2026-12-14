export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type Difficulty = 'recruit' | 'veteran' | 'ace';

export type WeaponId = 'p92' | 'ump45' | 'm416' | 'akm' | 's12k' | 'awm';

export type AmmoType = '9mm' | '556' | '762' | '12g' | '300m';

export type BotPersonality = 'rusher' | 'marksman' | 'breacher' | 'tactician';

export type BotAiState =
  | 'LOOT'
  | 'ROAM'
  | 'ENGAGE'
  | 'FLANK'
  | 'TAKE_COVER'
  | 'HEAL'
  | 'MOVE_TO_ZONE';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortRole: string;
  ammoType: AmmoType;
  magSize: number;
  damage: number;
  fireInterval: number; // seconds between shots
  reloadTime: number; // seconds
  bulletSpeed: number; // px/sec
  pellets: number;
  spreadRad: number; // base angular spread in radians
  range: number; // max travel distance in px
  auto: boolean;
  recoilKick: number;
  barrelLength: number;
  accentColor: string;
  tracerColor: string;
  tier: 1 | 2 | 3;
}

export interface WeaponInstance {
  id: WeaponId;
  ammoInMag: number;
}

export type ObstacleKind = 'wall' | 'container' | 'crate' | 'sandbag' | 'rock';

export interface Obstacle {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: ObstacleKind;
  color: string;
  trimColor: string;
  blocksSight: boolean;
  destructible: boolean;
  hp: number;
  maxHp: number;
}

export interface TreeProp {
  id: string;
  x: number;
  y: number;
  trunkRadius: number;
  canopyRadius: number;
  seed: number;
}

export interface BuildingZone {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  floorColor: string;
}

export type LootKind =
  | 'weapon'
  | 'ammo'
  | 'medkit'
  | 'grenade'
  | 'vest'
  | 'helmet'
  | 'deathbox';

export interface LootItem {
  id: string;
  x: number;
  y: number;
  kind: LootKind;
  weaponId?: WeaponId;
  ammoType?: AmmoType;
  amount?: number;
  armorLevel?: 1 | 2 | 3;
  label: string;
  /** Death boxes may carry multiple goodies */
  deathBundle?: {
    weaponId?: WeaponId;
    medkits: number;
    grenades: number;
    armorLevel: 0 | 1 | 2 | 3;
  };
}

export interface Combatant {
  id: string;
  name: string;
  isPlayer: boolean;
  personality: BotPersonality | 'player';
  accentColor: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  helmetLevel: 0 | 1 | 2 | 3;
  vestLevel: 0 | 1 | 2 | 3;
  armorHp: number;
  maxArmorHp: number;
  boost: number; // 0..100 sprint/energy
  slots: [WeaponInstance | null, WeaponInstance | null];
  activeSlot: 0 | 1;
  reserveAmmo: Record<AmmoType, number>;
  medkits: number;
  grenades: number;
  healingTimer: number;
  reloadTimer: number;
  fireCooldown: number;
  hitFlashTimer: number;
  koTimer: number;
  koAngle: number;
  alive: boolean;
  kills: number;
  damageDealt: number;
  walkCycle: number;
  recoilKick: number;
  /** Visible telegraph for high-damage sniper or grenade windups */
  windupTimer: number;
  windupMax: number;
  windupTargetX: number;
  windupTargetY: number;
  windupKind: 'none' | 'sniper' | 'grenade';
  // AI state
  aiState: BotAiState;
  aiTargetId: string | null;
  aiWaypointX: number;
  aiWaypointY: number;
  aiDecisionTimer: number;
  aiStrafeDir: 1 | -1;
  aiStuckTimer: number;
  aiLastX: number;
  aiLastY: number;
  aiGrenadeCooldown: number;
}

export interface Projectile {
  id: number;
  ownerId: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  damage: number;
  traveled: number;
  maxRange: number;
  color: string;
  thickness: number;
}

export interface Grenade {
  id: number;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fuseTimer: number;
  maxFuse: number;
  radius: number;
  maxDamage: number;
}

export interface ZoneState {
  phase: number;
  centerX: number;
  centerY: number;
  currentRadius: number;
  startCenterX: number;
  startCenterY: number;
  startRadius: number;
  targetCenterX: number;
  targetCenterY: number;
  targetRadius: number;
  phaseTimer: number;
  waitDuration: number;
  shrinkDuration: number;
  isShrinking: boolean;
  damagePerSec: number;
}

export interface KillFeedEntry {
  id: number;
  killerName: string;
  victimName: string;
  weaponName: string;
  killerIsPlayer: boolean;
  victimIsPlayer: boolean;
  timestamp: number;
}

export interface SoundEvent {
  type:
    | 'shoot'
    | 'reload'
    | 'empty'
    | 'hit'
    | 'armor_hit'
    | 'kill'
    | 'hurt'
    | 'pickup'
    | 'heal'
    | 'explosion'
    | 'victory'
    | 'defeat'
    | 'throw';
  weaponId?: WeaponId;
  distanceFactor?: number; // 0..1 (1 = right next to listener)
}

export interface PlayerInput {
  moveX: number;
  moveY: number;
  aimWorldX: number;
  aimWorldY: number;
  fireHeld: boolean;
  fireJustPressed: boolean;
  reloadJustPressed: boolean;
  interactJustPressed: boolean;
  healJustPressed: boolean;
  grenadeJustPressed: boolean;
  sprintHeld: boolean;
  switchSlot: 0 | 1 | null;
}

export interface CareerStats {
  matches: number;
  wins: number;
  kills: number;
  bestSurvivalSec: number;
  lastDifficulty: Difficulty;
}

export interface MatchSummary {
  victory: boolean;
  placement: number;
  totalCombatants: number;
  kills: number;
  damageDealt: number;
  survivalSec: number;
  eliminatedBy: string | null;
  difficulty: Difficulty;
}

export interface HudSnapshot {
  phase: GamePhase;
  aliveCount: number;
  totalCombatants: number;
  hp: number;
  maxHp: number;
  armorHp: number;
  vestLevel: 0 | 1 | 2 | 3;
  helmetLevel: 0 | 1 | 2 | 3;
  boost: number;
  kills: number;
  damageDealt: number;
  survivalSec: number;
  activeSlot: 0 | 1;
  slots: [
    {
      id: WeaponId;
      name: string;
      shortRole: string;
      ammoInMag: number;
      magSize: number;
      reserve: number;
      ammoType: AmmoType;
    } | null,
    {
      id: WeaponId;
      name: string;
      shortRole: string;
      ammoInMag: number;
      magSize: number;
      reserve: number;
      ammoType: AmmoType;
    } | null,
  ];
  medkits: number;
  grenades: number;
  isReloading: boolean;
  reloadProgress: number;
  isHealing: boolean;
  healProgress: number;
  outsideZone: boolean;
  zonePhase: number;
  zoneIsShrinking: boolean;
  zoneTimer: number;
  nearbyLootLabel: string | null;
  killFeed: KillFeedEntry[];
  botsRoster: Array<{
    id: string;
    name: string;
    alive: boolean;
    accentColor: string;
  }>;
  damageFlash: number;
  summary: MatchSummary | null;
}
