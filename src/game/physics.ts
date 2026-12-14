import type { Combatant, Obstacle } from './types';

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(from: number, to: number, t: number): number {
  const diff = normalizeAngle(to - from);
  return from + diff * clamp(t, 0, 1);
}

/**
 * Resolves circle vs AABB collision, returning adjusted (x, y) and whether a collision occurred.
 */
export function resolveCircleRect(
  cx: number,
  cy: number,
  radius: number,
  rect: { x: number; y: number; w: number; h: number }
): { x: number; y: number; collided: boolean; nx: number; ny: number } {
  const closestX = clamp(cx, rect.x, rect.x + rect.w);
  const closestY = clamp(cy, rect.y, rect.y + rect.h);
  const dx = cx - closestX;
  const dy = cy - closestY;
  const d2 = dx * dx + dy * dy;

  if (d2 >= radius * radius) {
    return { x: cx, y: cy, collided: false, nx: 0, ny: 0 };
  }

  // Circle center is inside the rect
  if (d2 < 1e-6) {
    const leftDist = cx - rect.x;
    const rightDist = rect.x + rect.w - cx;
    const topDist = cy - rect.y;
    const bottomDist = rect.y + rect.h - cy;
    const minDist = Math.min(leftDist, rightDist, topDist, bottomDist);
    if (minDist === leftDist) {
      return { x: rect.x - radius, y: cy, collided: true, nx: -1, ny: 0 };
    }
    if (minDist === rightDist) {
      return { x: rect.x + rect.w + radius, y: cy, collided: true, nx: 1, ny: 0 };
    }
    if (minDist === topDist) {
      return { x: cx, y: rect.y - radius, collided: true, nx: 0, ny: -1 };
    }
    return { x: cx, y: rect.y + rect.h + radius, collided: true, nx: 0, ny: 1 };
  }

  const d = Math.sqrt(d2);
  const nx = dx / d;
  const ny = dy / d;
  const push = radius - d;
  return {
    x: cx + nx * push,
    y: cy + ny * push,
    collided: true,
    nx,
    ny,
  };
}

/**
 * Slab raycast / line segment intersection against an axis-aligned rectangle.
 * Returns normalized t in [0, 1] of first hit, or null if no hit.
 */
export function segmentRectHit(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rect: { x: number; y: number; w: number; h: number }
): { t: number; hitX: number; hitY: number } | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let tmin = 0;
  let tmax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (x1 < rect.x || x1 > rect.x + rect.w) return null;
  } else {
    const invD = 1 / dx;
    let t1 = (rect.x - x1) * invD;
    let t2 = (rect.x + rect.w - x1) * invD;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (y1 < rect.y || y1 > rect.y + rect.h) return null;
  } else {
    const invD = 1 / dy;
    let t1 = (rect.y - y1) * invD;
    let t2 = (rect.y + rect.h - y1) * invD;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return {
    t: tmin,
    hitX: x1 + dx * tmin,
    hitY: y1 + dy * tmin,
  };
}

/**
 * Segment vs circle intersection for swept bullet hit detection.
 */
export function segmentCircleHit(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  cx: number,
  cy: number,
  r: number
): number | null {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const fx = x1 - cx;
  const fy = y1 - cy;
  const a = dx * dx + dy * dy;
  if (a < 1e-8) {
    return fx * fx + fy * fy <= r * r ? 0 : null;
  }
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  let disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) / (2 * a);
  const t2 = (-b + disc) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  if (t2 >= 0 && t2 <= 1) return t2;
  return null;
}

export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  obstacles: Obstacle[],
  ignoreSandbags = true
): boolean {
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.hp <= 0) continue;
    if (ignoreSandbags && !o.blocksSight) continue;
    if (segmentRectHit(x1, y1, x2, y2, o) !== null) {
      return false;
    }
  }
  return true;
}

/**
 * Applies PUBG-style vest & helmet damage mitigation.
 * Returns actual HP damage and armor damage dealt.
 */
export function computeMitigatedDamage(
  rawDamage: number,
  target: Pick<Combatant, 'vestLevel' | 'helmetLevel' | 'armorHp'>
): { hpDamage: number; armorDamage: number } {
  const effectiveLevel = Math.max(target.vestLevel, target.helmetLevel * 0.5);
  if (target.armorHp <= 0 || effectiveLevel <= 0) {
    return { hpDamage: Math.round(rawDamage), armorDamage: 0 };
  }

  // Lv1 = 25%, Lv2 = 38%, Lv3 = 50% mitigation
  const mitigationByLevel = [0, 0.25, 0.38, 0.5];
  const vestPct = mitigationByLevel[target.vestLevel];
  const helmBonus = target.helmetLevel * 0.03;
  const reduction = clamp(vestPct + helmBonus, 0, 0.56);

  const absorbed = rawDamage * reduction;
  const armorDamage = Math.min(target.armorHp, Math.ceil(absorbed * 0.85));
  const hpDamage = Math.max(1, Math.round(rawDamage - absorbed));
  return { hpDamage, armorDamage };
}
