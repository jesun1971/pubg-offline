import { WORLD_SIZE } from './map';
import { clamp, dist, hasLineOfSight, normalizeAngle, segmentRectHit } from './physics';
import { WEAPON_SPECS } from './weapons';
import type {
  BotPersonality,
  Combatant,
  Difficulty,
  LootItem,
  Obstacle,
  PlayerInput,
  ZoneState,
} from './types';

export interface BotDifficultyProfile {
  aimJitterRad: number;
  reactionDelay: number;
  fireCadenceMultiplier: number;
  sightRange: number;
  openingGraceSec: number;
}

export const BOT_DIFFICULTY: Record<Difficulty, BotDifficultyProfile> = {
  recruit: {
    aimJitterRad: 0.16,
    reactionDelay: 0.42,
    fireCadenceMultiplier: 1.35,
    sightRange: 640,
    openingGraceSec: 7.0,
  },
  veteran: {
    aimJitterRad: 0.085,
    reactionDelay: 0.24,
    fireCadenceMultiplier: 1.12,
    sightRange: 760,
    openingGraceSec: 5.0,
  },
  ace: {
    aimJitterRad: 0.04,
    reactionDelay: 0.14,
    fireCadenceMultiplier: 0.98,
    sightRange: 860,
    openingGraceSec: 3.5,
  },
};

export interface BotArchetypeConfig {
  id: string;
  name: string;
  personality: BotPersonality;
  accentColor: string;
  preferredRangeMin: number;
  preferredRangeMax: number;
  desiresLootTier: number;
}

export const BOT_ROSTER: BotArchetypeConfig[] = [
  {
    id: 'bot_viper',
    name: 'Viper',
    personality: 'rusher',
    accentColor: '#ef4444', // Crimson Rusher
    preferredRangeMin: 110,
    preferredRangeMax: 240,
    desiresLootTier: 1,
  },
  {
    id: 'bot_ghost',
    name: 'Ghost',
    personality: 'marksman',
    accentColor: '#38bdf8', // Glacier Marksman
    preferredRangeMin: 360,
    preferredRangeMax: 640,
    desiresLootTier: 3,
  },
  {
    id: 'bot_tank',
    name: 'Tank',
    personality: 'breacher',
    accentColor: '#f59e0b', // Amber Breacher
    preferredRangeMin: 120,
    preferredRangeMax: 280,
    desiresLootTier: 2,
  },
  {
    id: 'bot_kestrel',
    name: 'Kestrel',
    personality: 'tactician',
    accentColor: '#a855f7', // Violet Tactician
    preferredRangeMin: 240,
    preferredRangeMax: 430,
    desiresLootTier: 2,
  },
];

function getBotConfig(personality: BotPersonality | 'player'): BotArchetypeConfig {
  return (
    BOT_ROSTER.find((b) => b.personality === personality) ?? BOT_ROSTER[0]
  );
}

/**
 * Evaluates a steering direction toward (tx, ty) while avoiding solid obstacles ahead.
 */
function steerToward(
  bot: Combatant,
  tx: number,
  ty: number,
  obstacles: Obstacle[]
): { mx: number; my: number } {
  const dx = tx - bot.x;
  const dy = ty - bot.y;
  const d = Math.hypot(dx, dy);
  if (d < 6) return { mx: 0, my: 0 };

  const baseAngle = Math.atan2(dy, dx);
  const feelerDist = 56;
  const candidateOffsets = [0, 0.48 * bot.aiStrafeDir, -0.48 * bot.aiStrafeDir, 0.95 * bot.aiStrafeDir, -0.95 * bot.aiStrafeDir, 1.45 * bot.aiStrafeDir, -1.45 * bot.aiStrafeDir];

  for (let i = 0; i < candidateOffsets.length; i++) {
    const testAngle = baseAngle + candidateOffsets[i];
    const px = bot.x + Math.cos(testAngle) * feelerDist;
    const py = bot.y + Math.sin(testAngle) * feelerDist;

    if (px < 40 || px > WORLD_SIZE - 40 || py < 40 || py > WORLD_SIZE - 40) {
      continue;
    }

    let blocked = false;
    for (let j = 0; j < obstacles.length; j++) {
      const o = obstacles[j];
      if (o.hp <= 0) continue;
      // Inflate obstacle slightly by bot radius
      const inflated = {
        x: o.x - bot.radius,
        y: o.y - bot.radius,
        w: o.w + bot.radius * 2,
        h: o.h + bot.radius * 2,
      };
      if (segmentRectHit(bot.x, bot.y, px, py, inflated) !== null) {
        blocked = true;
        break;
      }
    }

    if (!blocked) {
      return {
        mx: Math.cos(testAngle),
        my: Math.sin(testAngle),
      };
    }
  }

  // Fallback perpendicular nudge if cornered
  const perp = baseAngle + Math.PI * 0.5 * bot.aiStrafeDir;
  return { mx: Math.cos(perp), my: Math.sin(perp) };
}

/**
 * Computes synthetic PlayerInput for an AI bot based on its distinct personality,
 * safe zone state, nearby loot, cover, and line-of-sight enemies.
 */
export function computeBotInput(
  bot: Combatant,
  dt: number,
  matchElapsed: number,
  combatants: Combatant[],
  obstacles: Obstacle[],
  loot: LootItem[],
  zone: ZoneState,
  difficulty: Difficulty
): PlayerInput {
  const profile = BOT_DIFFICULTY[difficulty];
  const cfg = getBotConfig(bot.personality);

  bot.aiDecisionTimer -= dt;
  bot.aiGrenadeCooldown = Math.max(0, bot.aiGrenadeCooldown - dt);

  // Detect if stuck against geometry
  const movedDist = dist(bot.x, bot.y, bot.aiLastX, bot.aiLastY);
  if (movedDist < 6 * dt && (Math.abs(bot.vx) > 10 || Math.abs(bot.vy) > 10)) {
    bot.aiStuckTimer += dt;
    if (bot.aiStuckTimer > 0.6) {
      bot.aiStrafeDir = bot.aiStrafeDir === 1 ? -1 : 1;
      bot.aiWaypointX = clamp(
        bot.x + (Math.random() - 0.5) * 320,
        120,
        WORLD_SIZE - 120
      );
      bot.aiWaypointY = clamp(
        bot.y + (Math.random() - 0.5) * 320,
        120,
        WORLD_SIZE - 120
      );
      bot.aiStuckTimer = 0;
    }
  } else {
    bot.aiStuckTimer = Math.max(0, bot.aiStuckTimer - dt);
  }
  bot.aiLastX = bot.x;
  bot.aiLastY = bot.y;

  const activeWeapon = bot.slots[bot.activeSlot] ?? bot.slots[0] ?? bot.slots[1];
  const activeSpec = activeWeapon ? WEAPON_SPECS[activeWeapon.id] : WEAPON_SPECS.p92;

  // Check if outside safe zone or close to edge
  const distToZoneCenter = dist(bot.x, bot.y, zone.centerX, zone.centerY);
  const outsideSafe = distToZoneCenter > zone.currentRadius - 75;

  // Find visible enemies (bots fight player AND each other!)
  let nearestEnemy: Combatant | null = null;
  let nearestEnemyDist = Infinity;
  for (let i = 0; i < combatants.length; i++) {
    const other = combatants[i];
    if (!other.alive || other.id === bot.id) continue;
    const d = dist(bot.x, bot.y, other.x, other.y);
    if (d > profile.sightRange) continue;
    // During opening grace period, bots avoid sniping the player across wide sightlines
    if (other.isPlayer && matchElapsed < profile.openingGraceSec && d > 280) {
      continue;
    }
    if (d < nearestEnemyDist && hasLineOfSight(bot.x, bot.y, other.x, other.y, obstacles)) {
      nearestEnemy = other;
      nearestEnemyDist = d;
    }
  }

  // Decide high-level AI state periodically or immediately when spotted
  if (bot.aiDecisionTimer <= 0 || (nearestEnemy && bot.aiState === 'ROAM')) {
    bot.aiDecisionTimer = 0.35 + Math.random() * 0.35;

    // 1. Heal priority if low HP and carrying medkit and not actively pressed close
    if (
      bot.hp < (bot.personality === 'tactician' ? 55 : 40) &&
      bot.medkits > 0 &&
      (!nearestEnemy || nearestEnemyDist > 260)
    ) {
      bot.aiState = 'HEAL';
    } else if (outsideSafe) {
      bot.aiState = 'MOVE_TO_ZONE';
      bot.aiWaypointX = zone.targetCenterX + (Math.random() - 0.5) * 180;
      bot.aiWaypointY = zone.targetCenterY + (Math.random() - 0.5) * 180;
    } else if (nearestEnemy) {
      bot.aiTargetId = nearestEnemy.id;
      if (bot.hp < 32 && bot.personality !== 'rusher') {
        bot.aiState = 'TAKE_COVER';
      } else if (bot.personality === 'tactician' && nearestEnemyDist < 220) {
        bot.aiState = 'FLANK';
      } else {
        bot.aiState = 'ENGAGE';
      }
      if (Math.random() < 0.28) {
        bot.aiStrafeDir = bot.aiStrafeDir === 1 ? -1 : 1;
      }
    } else {
      // Look for nearby desirable loot (weapons better than P92, armor, medkits)
      let bestLoot: LootItem | null = null;
      let bestScore = -1;
      for (let i = 0; i < loot.length; i++) {
        const item = loot[i];
        const d = dist(bot.x, bot.y, item.x, item.y);
        if (d > 520) continue;
        // Skip loot outside the safe zone
        if (dist(item.x, item.y, zone.centerX, zone.centerY) > zone.currentRadius - 30) {
          continue;
        }
        let score = 0;
        if (item.kind === 'weapon' && item.weaponId) {
          const itemTier = WEAPON_SPECS[item.weaponId].tier;
          if (itemTier > activeSpec.tier || !bot.slots[1]) {
            score = 80 + itemTier * 20;
          }
        } else if (item.kind === 'vest' && (item.armorLevel ?? 0) > bot.vestLevel) {
          score = 75;
        } else if (item.kind === 'helmet' && (item.armorLevel ?? 0) > bot.helmetLevel) {
          score = 65;
        } else if (item.kind === 'medkit' && bot.medkits < 2) {
          score = 55;
        } else if (item.kind === 'deathbox') {
          score = 85;
        }
        if (score > 0) {
          const weighted = score - d * 0.1;
          if (weighted > bestScore) {
            bestScore = weighted;
            bestLoot = item;
          }
        }
      }

      if (bestLoot) {
        bot.aiState = 'LOOT';
        bot.aiWaypointX = bestLoot.x;
        bot.aiWaypointY = bestLoot.y;
      } else {
        bot.aiState = 'ROAM';
        if (dist(bot.x, bot.y, bot.aiWaypointX, bot.aiWaypointY) < 70 || bot.aiWaypointX === 0) {
          const roamRadius = Math.min(zone.currentRadius * 0.72, 650);
          const a = Math.random() * Math.PI * 2;
          const r = 120 + Math.random() * roamRadius;
          bot.aiWaypointX = clamp(zone.centerX + Math.cos(a) * r, 140, WORLD_SIZE - 140);
          bot.aiWaypointY = clamp(zone.centerY + Math.sin(a) * r, 140, WORLD_SIZE - 140);
        }
      }
    }
  }

  // Output controls
  let moveX = 0;
  let moveY = 0;
  let aimWorldX = bot.x + Math.cos(bot.angle) * 200;
  let aimWorldY = bot.y + Math.sin(bot.angle) * 200;
  let fireHeld = false;
  let fireJustPressed = false;
  let reloadJustPressed = false;
  let interactJustPressed = false;
  let healJustPressed = false;
  let grenadeJustPressed = false;
  let sprintHeld = false;
  let switchSlot: 0 | 1 | null = null;

  // Switch to better slot if primary is loaded and active slot is P92 or empty
  if (bot.slots[0] && bot.slots[1]) {
    const s0 = WEAPON_SPECS[bot.slots[0].id];
    const s1 = WEAPON_SPECS[bot.slots[1].id];
    const targetSlot: 0 | 1 =
      s1.tier > s0.tier && bot.slots[1].ammoInMag > 0
        ? 1
        : bot.slots[0].ammoInMag > 0
          ? 0
          : 1;
    if (targetSlot !== bot.activeSlot && bot.reloadTimer <= 0) {
      switchSlot = targetSlot;
    }
  }

  // Reload if current mag is empty and reserve ammo exists
  if (
    activeWeapon &&
    activeWeapon.ammoInMag === 0 &&
    bot.reserveAmmo[activeSpec.ammoType] > 0 &&
    bot.reloadTimer <= 0
  ) {
    reloadJustPressed = true;
  }

  // Pick up loot automatically when close
  for (let i = 0; i < loot.length; i++) {
    if (dist(bot.x, bot.y, loot[i].x, loot[i].y) < 42) {
      interactJustPressed = true;
      break;
    }
  }

  if (bot.aiState === 'HEAL') {
    if (bot.healingTimer <= 0 && bot.medkits > 0 && bot.hp < bot.maxHp) {
      healJustPressed = true;
    }
    // Stand still or slow step while healing
    const s = steerToward(bot, zone.centerX, zone.centerY, obstacles);
    moveX = s.mx * 0.25;
    moveY = s.my * 0.25;
  } else if (bot.aiState === 'MOVE_TO_ZONE') {
    const s = steerToward(bot, bot.aiWaypointX, bot.aiWaypointY, obstacles);
    moveX = s.mx;
    moveY = s.my;
    sprintHeld = bot.boost > 20;
    aimWorldX = bot.x + moveX * 220;
    aimWorldY = bot.y + moveY * 220;
  } else if (bot.aiState === 'LOOT' || bot.aiState === 'ROAM') {
    const s = steerToward(bot, bot.aiWaypointX, bot.aiWaypointY, obstacles);
    moveX = s.mx;
    moveY = s.my;
    sprintHeld = bot.aiState === 'LOOT' && bot.boost > 35;
    if (Math.hypot(moveX, moveY) > 0.1) {
      aimWorldX = bot.x + moveX * 240;
      aimWorldY = bot.y + moveY * 240;
    }
  } else if (nearestEnemy) {
    // Combat behavior differentiated by personality!
    const dx = nearestEnemy.x - bot.x;
    const dy = nearestEnemy.y - bot.y;
    const d = Math.hypot(dx, dy);
    const toEnemyAngle = Math.atan2(dy, dx);

    // Lead target slightly based on distance and bullet speed
    const leadTime = clamp(d / activeSpec.bulletSpeed, 0, 0.35);
    const predictedX = nearestEnemy.x + nearestEnemy.vx * leadTime * 0.65;
    const predictedY = nearestEnemy.y + nearestEnemy.vy * leadTime * 0.65;

    // Apply difficulty-scaled aim jitter
    const jitter =
      Math.sin(matchElapsed * 3.7 + bot.x * 0.01) * profile.aimJitterRad;
    const aimedAngle = normalizeAngle(
      Math.atan2(predictedY - bot.y, predictedX - bot.x) + jitter
    );
    aimWorldX = bot.x + Math.cos(aimedAngle) * Math.max(d, 150);
    aimWorldY = bot.y + Math.sin(aimedAngle) * Math.max(d, 150);

    // Movement policy per personality
    if (bot.aiState === 'TAKE_COVER') {
      // Back away from enemy toward zone center
      const awayX = bot.x - Math.cos(toEnemyAngle) * 260;
      const awayY = bot.y - Math.sin(toEnemyAngle) * 260;
      const s = steerToward(
        bot,
        clamp(awayX, 120, WORLD_SIZE - 120),
        clamp(awayY, 120, WORLD_SIZE - 120),
        obstacles
      );
      moveX = s.mx;
      moveY = s.my;
      sprintHeld = true;
    } else if (bot.personality === 'rusher') {
      // Viper: charges inside preferred range, aggressive zig-zag strafe
      const desiredAngle =
        d > cfg.preferredRangeMax
          ? toEnemyAngle + 0.35 * bot.aiStrafeDir
          : toEnemyAngle + 1.32 * bot.aiStrafeDir;
      const tx = bot.x + Math.cos(desiredAngle) * 140;
      const ty = bot.y + Math.sin(desiredAngle) * 140;
      const s = steerToward(bot, tx, ty, obstacles);
      moveX = s.mx;
      moveY = s.my;
      sprintHeld = d > 280;
    } else if (bot.personality === 'marksman') {
      // Ghost: holds long range, steps back if enemy closes in
      let desiredAngle = toEnemyAngle + Math.PI * 0.5 * bot.aiStrafeDir;
      if (d < cfg.preferredRangeMin) {
        desiredAngle = toEnemyAngle + Math.PI + 0.25 * bot.aiStrafeDir;
      } else if (d > cfg.preferredRangeMax) {
        desiredAngle = toEnemyAngle;
      }
      const tx = bot.x + Math.cos(desiredAngle) * 150;
      const ty = bot.y + Math.sin(desiredAngle) * 150;
      const s = steerToward(bot, tx, ty, obstacles);
      moveX = s.mx * 0.85;
      moveY = s.my * 0.85;
    } else if (bot.personality === 'breacher') {
      // Tank: steady forward advance + strafe, throws frag grenade if cooldown ready
      const desiredAngle =
        d > cfg.preferredRangeMax
          ? toEnemyAngle + 0.2 * bot.aiStrafeDir
          : toEnemyAngle + 1.15 * bot.aiStrafeDir;
      const tx = bot.x + Math.cos(desiredAngle) * 140;
      const ty = bot.y + Math.sin(desiredAngle) * 140;
      const s = steerToward(bot, tx, ty, obstacles);
      moveX = s.mx;
      moveY = s.my;

      if (
        bot.grenades > 0 &&
        bot.aiGrenadeCooldown <= 0 &&
        d > 190 &&
        d < 420 &&
        matchElapsed > profile.openingGraceSec + 4
      ) {
        grenadeJustPressed = true;
        bot.aiGrenadeCooldown = 9.5;
      }
    } else {
      // Kestrel (tactician): orbits at mid range
      let desiredAngle = toEnemyAngle + 1.38 * bot.aiStrafeDir;
      if (d < cfg.preferredRangeMin) {
        desiredAngle = toEnemyAngle + 2.2 * bot.aiStrafeDir;
      } else if (d > cfg.preferredRangeMax) {
        desiredAngle = toEnemyAngle + 0.65 * bot.aiStrafeDir;
      }
      const tx = bot.x + Math.cos(desiredAngle) * 150;
      const ty = bot.y + Math.sin(desiredAngle) * 150;
      const s = steerToward(bot, tx, ty, obstacles);
      moveX = s.mx;
      moveY = s.my;
    }

    // Firing & Sniper/Heavy Windup Telegraph
    const angleDiff = Math.abs(normalizeAngle(aimedAngle - bot.angle));
    const inWeaponRange = d <= activeSpec.range * 0.92;
    const canFireNow =
      inWeaponRange &&
      angleDiff < 0.36 &&
      bot.reloadTimer <= 0 &&
      bot.healingTimer <= 0 &&
      activeWeapon &&
      activeWeapon.ammoInMag > 0;

    if (canFireNow) {
      // High-damage sniper or marksman shots display a 0.45s visible laser telegraph first!
      const needsTelegraph =
        activeSpec.id === 'awm' ||
        (bot.personality === 'marksman' && bot.fireCooldown <= 0 && activeSpec.damage >= 25);

      if (needsTelegraph && bot.windupTimer <= 0) {
        bot.windupTimer = activeSpec.id === 'awm' ? 0.52 : 0.34;
        bot.windupMax = bot.windupTimer;
        bot.windupTargetX = nearestEnemy.x;
        bot.windupTargetY = nearestEnemy.y;
        bot.windupKind = 'sniper';
      } else if (bot.windupTimer > 0) {
        // Track target slightly during windup, fire when windup completes
        bot.windupTargetX = nearestEnemy.x;
        bot.windupTargetY = nearestEnemy.y;
      } else if (bot.fireCooldown <= 0) {
        fireHeld = true;
        fireJustPressed = true;
        // Apply difficulty cadence slack on bots
        if (profile.fireCadenceMultiplier > 1) {
          bot.fireCooldown = Math.max(
            bot.fireCooldown,
            activeSpec.fireInterval * (profile.fireCadenceMultiplier - 1)
          );
        }
      }
    }
  } else {
    // No visible enemy; clear windup if target vanished
    if (bot.windupKind === 'sniper' && bot.windupTimer > 0) {
      bot.windupTimer = 0;
      bot.windupKind = 'none';
    }
    const s = steerToward(bot, zone.centerX, zone.centerY, obstacles);
    moveX = s.mx * 0.65;
    moveY = s.my * 0.65;
  }

  return {
    moveX,
    moveY,
    aimWorldX,
    aimWorldY,
    fireHeld,
    fireJustPressed,
    reloadJustPressed,
    interactJustPressed,
    healJustPressed,
    grenadeJustPressed,
    sprintHeld,
    switchSlot,
  };
}
