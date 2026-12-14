import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSimulation } from './engine';
import { computeMitigatedDamage, resolveCircleRect } from './physics';
import type { PlayerInput } from './types';

function idleInput(aimX = 500, aimY = 780): PlayerInput {
  return {
    moveX: 0,
    moveY: 0,
    aimWorldX: aimX,
    aimWorldY: aimY,
    fireHeld: false,
    fireJustPressed: false,
    reloadJustPressed: false,
    interactJustPressed: false,
    healJustPressed: false,
    grenadeJustPressed: false,
    sprintHeld: false,
    switchSlot: null,
  };
}

test('spawns 1 player and 4 distinct bots in open unobstructed areas', () => {
  const sim = new GameSimulation();
  sim.startMatch('veteran');

  assert.equal(sim.combatants.length, 5);
  const player = sim.getPlayer();
  assert.equal(player.isPlayer, true);
  assert.equal(player.hp, 100);

  const bots = sim.combatants.filter((c) => !c.isPlayer);
  assert.equal(bots.length, 4);
  const personalities = new Set(bots.map((b) => b.personality));
  assert.equal(personalities.size, 4);

  // Verify no combatant spawns inside an obstacle
  for (const c of sim.combatants) {
    for (const obs of sim.obstacles) {
      const res = resolveCircleRect(c.x, c.y, c.radius + 10, obs);
      assert.equal(res.collided, false, `${c.name} spawned too close to obstacle ${obs.id}`);
    }
  }
});

test('survives opening 4 seconds with zero player input', () => {
  const sim = new GameSimulation();
  sim.startMatch('veteran');

  for (let i = 0; i < 240; i++) {
    sim.step(1 / 60, idleInput());
  }

  const player = sim.getPlayer();
  assert.equal(player.alive, true);
  assert.equal(player.hp, 100);
  assert.equal(sim.phase, 'playing');
});

test('shooting decrements ammo, spawns projectile, and reloads from reserve', () => {
  const sim = new GameSimulation();
  sim.startMatch('recruit');
  const player = sim.getPlayer();
  const initialAmmo = player.slots[0]!.ammoInMag;
  const initialReserve = player.reserveAmmo['9mm'];

  // Fire once
  sim.step(1 / 60, {
    ...idleInput(player.x + 200, player.y),
    fireJustPressed: true,
    fireHeld: true,
  });

  assert.equal(player.slots[0]!.ammoInMag, initialAmmo - 1);
  assert.equal(sim.projectiles.length, 1);

  // Trigger reload
  sim.step(1 / 60, {
    ...idleInput(player.x + 200, player.y),
    reloadJustPressed: true,
  });
  assert.ok(player.reloadTimer > 0);

  // Advance time past P92 reload (1.15s)
  for (let i = 0; i < 80; i++) {
    sim.step(1 / 60, idleInput(player.x + 200, player.y));
  }

  assert.equal(player.reloadTimer, 0);
  assert.equal(player.slots[0]!.ammoInMag, initialAmmo);
  assert.equal(player.reserveAmmo['9mm'], initialReserve - 1);
});

test('vest and helmet armor mitigate incoming bullet damage', () => {
  const unarmored = computeMitigatedDamage(40, {
    vestLevel: 0,
    helmetLevel: 0,
    armorHp: 0,
  });
  const armored = computeMitigatedDamage(40, {
    vestLevel: 3,
    helmetLevel: 2,
    armorHp: 100,
  });

  assert.equal(unarmored.hpDamage, 40);
  assert.equal(unarmored.armorDamage, 0);
  assert.ok(armored.hpDamage < unarmored.hpDamage);
  assert.ok(armored.armorDamage > 0);
});

test('eliminating all 4 bots triggers Victory (Chicken Dinner) summary', () => {
  const sim = new GameSimulation();
  sim.startMatch('recruit');
  const player = sim.getPlayer();

  // Equip AWM so each shot deals 88 dmg
  player.slots[0] = { id: 'awm', ammoInMag: 5 };
  const bots = sim.combatants.filter((c) => !c.isPlayer);

  // Eliminate all 4 bots with aimed point-blank AWM shots
  for (let i = 0; i < bots.length; i++) {
    const bot = bots[i];
    bot.hp = 50;
    bot.x = player.x + 75;
    bot.y = player.y;
    player.fireCooldown = 0;
    sim.hitstopTimer = 0;
    sim.step(1 / 60, {
      ...idleInput(bot.x, bot.y),
      fireJustPressed: true,
    });
    for (let f = 0; f < 10; f++) {
      sim.step(1 / 60, idleInput(bot.x, bot.y));
    }
  }

  // Step past 0.55s victory beat
  for (let f = 0; f < 45; f++) {
    sim.step(1 / 60, idleInput(player.x + 180, player.y));
  }

  assert.equal(sim.phase, 'gameover');
  assert.ok(sim.summary);
  assert.equal(sim.summary.victory, true);
  assert.equal(sim.summary.placement, 1);
  assert.equal(sim.summary.kills, 4);
});

test('frag grenade travels to target and detonates', () => {
  const sim = new GameSimulation();
  sim.startMatch('recruit');
  const player = sim.getPlayer();
  const targetX = player.x + 240;
  const targetY = player.y;

  sim.step(1 / 60, {
    ...idleInput(targetX, targetY),
    grenadeJustPressed: true,
  });
  assert.equal(sim.grenades.length, 1);

  for (let i = 0; i < 85; i++) {
    sim.step(1 / 60, idleInput(targetX, targetY));
  }
  // Just before fuse expires, grenade should have settled near targetX
  if (sim.grenades.length > 0) {
    assert.ok(Math.abs(sim.grenades[0].x - targetX) < 35);
  }
  for (let i = 0; i < 20; i++) {
    sim.step(1 / 60, idleInput(targetX, targetY));
  }
  assert.equal(sim.grenades.length, 0);
});

test('blue zone shrinks and damages combatants outside the ring', () => {
  const sim = new GameSimulation();
  sim.startMatch('veteran');
  const player = sim.getPlayer();

  // Move player outside initial zone radius
  player.x = 50;
  player.y = 50;
  sim.zone.currentRadius = 400;
  sim.zone.phaseTimer = 0.01;

  for (let i = 0; i < 90; i++) {
    sim.step(1 / 60, idleInput(50, 50));
  }

  assert.equal(sim.zone.isShrinking, true);
  assert.ok(player.hp < 100, 'Player outside blue zone should take zone damage');
});
