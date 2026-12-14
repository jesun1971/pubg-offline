import type { GameSimulation } from './engine';
import { WORLD_SIZE } from './map';

export function renderMinimap(
  ctx: CanvasRenderingContext2D,
  sim: GameSimulation,
  size: number
): void {
  const scale = size / WORLD_SIZE;
  ctx.clearRect(0, 0, size, size);

  // Terrain background
  ctx.fillStyle = '#242d20';
  ctx.fillRect(0, 0, size, size);

  // Roads
  ctx.fillStyle = '#3b3f38';
  ctx.fillRect(1140 * scale, 0, 120 * scale, size);
  ctx.fillRect(0, 1140 * scale, size, 120 * scale);

  // Compounds
  ctx.fillStyle = '#575b52';
  for (let i = 0; i < sim.buildings.length; i++) {
    const b = sim.buildings[i];
    ctx.fillRect(b.x * scale, b.y * scale, b.w * scale, b.h * scale);
  }

  // Next white safe zone
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.arc(
    sim.zone.targetCenterX * scale,
    sim.zone.targetCenterY * scale,
    sim.zone.targetRadius * scale,
    0,
    Math.PI * 2
  );
  ctx.stroke();

  // Current Blue Zone
  ctx.strokeStyle = '#3b82f6';
  ctx.lineWidth = 1.75;
  ctx.beginPath();
  ctx.arc(
    sim.zone.centerX * scale,
    sim.zone.centerY * scale,
    sim.zone.currentRadius * scale,
    0,
    Math.PI * 2
  );
  ctx.stroke();

  // Player directional marker
  const p = sim.getPlayer();
  if (p.alive) {
    ctx.save();
    ctx.translate(p.x * scale, p.y * scale);
    ctx.rotate(p.angle);
    ctx.fillStyle = '#4ade80';
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4, -4);
    ctx.lineTo(-2, 0);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
