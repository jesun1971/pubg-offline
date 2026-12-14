export type ParticleKind = 'spark' | 'blood' | 'smoke' | 'casing' | 'muzzle' | 'ring';

export interface PooledParticle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  rotation: number;
  vRot: number;
}

export interface PooledFloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const MAX_PARTICLES = 256;
const MAX_FLOATERS = 32;

/**
 * Zero-GC fixed-capacity ring buffer pool for particles & floating combat text.
 */
export class ParticlePool {
  readonly particles: PooledParticle[];
  readonly floaters: PooledFloatingText[];
  private pCursor = 0;
  private fCursor = 0;

  constructor() {
    this.particles = Array.from({ length: MAX_PARTICLES }, () => ({
      active: false,
      kind: 'spark',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 2,
      endSize: 0,
      alpha: 1,
      life: 0,
      maxLife: 0.3,
      color: '#ffffff',
      rotation: 0,
      vRot: 0,
    }));

    this.floaters = Array.from({ length: MAX_FLOATERS }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -38,
      text: '',
      color: '#ffffff',
      life: 0,
      maxLife: 0.75,
    }));
  }

  clear(): void {
    for (let i = 0; i < this.particles.length; i++) this.particles[i].active = false;
    for (let i = 0; i < this.floaters.length; i++) this.floaters[i].active = false;
  }

  spawn(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    endSize: number,
    maxLife: number,
    color: string,
    rotation = 0,
    vRot = 0
  ): void {
    const p = this.particles[this.pCursor];
    this.pCursor = (this.pCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.endSize = endSize;
    p.alpha = 1;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.color = color;
    p.rotation = rotation;
    p.vRot = vRot;
  }

  spawnText(x: number, y: number, text: string, color: string, maxLife = 0.75): void {
    const f = this.floaters[this.fCursor];
    this.fCursor = (this.fCursor + 1) % MAX_FLOATERS;
    f.active = true;
    f.x = x;
    f.y = y;
    f.vy = -42;
    f.text = text;
    f.color = color;
    f.life = maxLife;
    f.maxLife = maxLife;
  }

  emitMuzzle(x: number, y: number, angle: number, color: string): void {
    this.spawn(
      'muzzle',
      x,
      y,
      Math.cos(angle) * 40,
      Math.sin(angle) * 40,
      11,
      2,
      0.065,
      color,
      angle,
      0
    );
    // Eject brass shell casing perpendicular-right
    const ejectAngle = angle + Math.PI * 0.55 + (Math.random() - 0.5) * 0.35;
    const speed = 75 + Math.random() * 45;
    this.spawn(
      'casing',
      x - Math.cos(angle) * 14,
      y - Math.sin(angle) * 14,
      Math.cos(ejectAngle) * speed,
      Math.sin(ejectAngle) * speed,
      4,
      3.5,
      0.42,
      '#eab308',
      Math.random() * Math.PI,
      (Math.random() - 0.5) * 18
    );
  }

  emitImpact(x: number, y: number, nx: number, ny: number, isFlesh: boolean, count = 7): void {
    const baseAngle = Math.atan2(ny, nx);
    for (let i = 0; i < count; i++) {
      const a = baseAngle + (Math.random() - 0.5) * 1.4;
      const spd = (isFlesh ? 90 : 120) + Math.random() * 140;
      this.spawn(
        isFlesh ? 'blood' : 'spark',
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        isFlesh ? 4.5 : 3.2,
        0.8,
        0.24 + Math.random() * 0.14,
        isFlesh ? (i % 2 === 0 ? '#dc2626' : '#991b1b') : i % 2 === 0 ? '#fbbf24' : '#e5e7eb'
      );
    }
  }

  emitExplosion(x: number, y: number, radius: number): void {
    this.spawn('ring', x, y, 0, 0, 14, radius * 1.05, 0.34, '#f97316');
    for (let i = 0; i < 24; i++) {
      const a = (Math.PI * 2 * i) / 24 + (Math.random() - 0.5) * 0.25;
      const spd = 140 + Math.random() * 260;
      this.spawn(
        i % 3 === 0 ? 'smoke' : 'spark',
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        i % 3 === 0 ? 16 : 6,
        i % 3 === 0 ? 32 : 1,
        i % 3 === 0 ? 0.55 : 0.36,
        i % 3 === 0 ? '#57534e' : i % 2 === 0 ? '#fb923c' : '#fef08a'
      );
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = p.kind === 'casing' ? 0.88 : 0.91;
      const dragPow = Math.pow(drag, dt * 60);
      p.vx *= dragPow;
      p.vy *= dragPow;
      p.rotation += p.vRot * dt;
      p.alpha = p.life / p.maxLife;
    }

    for (let i = 0; i < this.floaters.length; i++) {
      const f = this.floaters[i];
      if (!f.active) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.active = false;
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= Math.pow(0.95, dt * 60);
    }
  }
}
