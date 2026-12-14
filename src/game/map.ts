import { AMMO_LABELS, AMMO_PACK_AMOUNTS, WEAPON_SPECS } from './weapons';
import type {
  AmmoType,
  BuildingZone,
  LootItem,
  Obstacle,
  TreeProp,
  WeaponId,
} from './types';

export const WORLD_SIZE = 2400;

export interface MapLayout {
  width: number;
  height: number;
  buildings: BuildingZone[];
  obstacles: Obstacle[];
  trees: TreeProp[];
  loot: LootItem[];
  spawnPoints: Array<{ x: number; y: number; angle: number }>;
}

/**
 * Deterministic PRNG so map layout is structured and unit-testable.
 */
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export function createBattlegroundMap(seed = 2026): MapLayout {
  const rng = createRng(seed);
  const obstacles: Obstacle[] = [];
  const buildings: BuildingZone[] = [];
  const trees: TreeProp[] = [];
  const loot: LootItem[] = [];

  let obsIdx = 0;
  const addObs = (
    x: number,
    y: number,
    w: number,
    h: number,
    kind: Obstacle['kind'],
    color?: string,
    trimColor?: string
  ) => {
    const isDestructible = kind === 'crate';
    const blocksSight = kind !== 'sandbag';
    const maxHp = kind === 'crate' ? 90 : 9999;
    const defaultColors: Record<Obstacle['kind'], [string, string]> = {
      wall: ['#4b5248', '#2f342d'],
      container: ['#264653', '#1a313a'],
      crate: ['#8b633c', '#5b3f24'],
      sandbag: ['#a38c68', '#756143'],
      rock: ['#5c615d', '#3e423f'],
    };
    const [c, t] = defaultColors[kind];
    obstacles.push({
      id: `obs_${obsIdx++}`,
      x,
      y,
      w,
      h,
      kind,
      color: color ?? c,
      trimColor: trimColor ?? t,
      blocksSight,
      destructible: isDestructible,
      hp: maxHp,
      maxHp,
    });
  };

  // Helper: rectangular compound building with 4 doorways (N/S/E/W)
  const addCompound = (
    name: string,
    x: number,
    y: number,
    w: number,
    h: number,
    floorColor = '#32352f'
  ) => {
    buildings.push({ id: `bld_${buildings.length}`, name, x, y, w, h, floorColor });
    const wallT = 22;
    const door = 86;
    const topHalf = (w - door) / 2;
    const sideHalf = (h - door) / 2;

    // North wall with doorway
    addObs(x, y, topHalf, wallT, 'wall');
    addObs(x + topHalf + door, y, topHalf, wallT, 'wall');
    // South wall with doorway
    addObs(x, y + h - wallT, topHalf, wallT, 'wall');
    addObs(x + topHalf + door, y + h - wallT, topHalf, wallT, 'wall');
    // West wall with doorway
    addObs(x, y + wallT, wallT, sideHalf - wallT, 'wall');
    addObs(x, y + sideHalf + door, wallT, sideHalf - wallT, 'wall');
    // East wall with doorway
    addObs(x + w - wallT, y + wallT, wallT, sideHalf - wallT, 'wall');
    addObs(x + w - wallT, y + sideHalf + door, wallT, sideHalf - wallT, 'wall');
  };

  // 1. Central Military Warehouse ("Pochinki Yard" / "Sosnovka Depot")
  addCompound('Central Depot', 1010, 1010, 380, 380, '#2e312b');
  // Interior cover crates inside Central Depot (leaving wide 100px+ walkways)
  addObs(1110, 1110, 48, 48, 'crate');
  addObs(1242, 1110, 48, 48, 'crate');
  addObs(1110, 1242, 48, 48, 'crate');
  addObs(1242, 1242, 48, 48, 'crate');

  // 2. North-West Barracks
  addCompound('Barracks NW', 420, 420, 320, 280, '#363832');
  addObs(555, 535, 50, 50, 'crate');

  // 3. North-East Radio Outpost
  addCompound('Radio Outpost', 1660, 440, 320, 280, '#363832');
  addObs(1795, 555, 50, 50, 'crate');

  // 4. South-West Cargo Yard (Shipping containers)
  buildings.push({
    id: 'bld_cargo',
    name: 'Cargo Yard',
    x: 380,
    y: 1620,
    w: 440,
    h: 360,
    floorColor: '#3a3b37',
  });
  addObs(440, 1690, 140, 54, 'container', '#2d5a7b', '#1c3a50');
  addObs(640, 1690, 140, 54, 'container', '#7c3f2c', '#4e2519');
  addObs(440, 1855, 140, 54, 'container', '#466b43', '#294227');
  addObs(640, 1855, 140, 54, 'container', '#2d5a7b', '#1c3a50');
  addObs(585, 1775, 44, 44, 'crate');

  // 5. South-East Bunker Complex
  addCompound('South Bunker', 1640, 1650, 340, 300, '#32352f');
  addObs(1785, 1775, 50, 50, 'crate');

  // Tactical mid-field sandbags & container barricades along the roads
  addObs(1135, 760, 130, 26, 'sandbag');
  addObs(1135, 1615, 130, 26, 'sandbag');
  addObs(760, 1135, 26, 130, 'sandbag');
  addObs(1615, 1135, 26, 130, 'sandbag');

  // Road flank containers
  addObs(850, 520, 110, 48, 'container', '#7c3f2c', '#4e2519');
  addObs(1440, 1830, 110, 48, 'container', '#466b43', '#294227');
  addObs(520, 1080, 48, 120, 'container', '#2d5a7b', '#1c3a50');
  addObs(1830, 1200, 48, 120, 'container', '#7c3f2c', '#4e2519');

  // Scattered field rocks & crates for outdoor cover
  const rockPositions: Array<[number, number, number, number]> = [
    [940, 320, 64, 54],
    [1420, 330, 70, 56],
    [320, 960, 58, 66],
    [2030, 960, 62, 62],
    [940, 2020, 68, 54],
    [1440, 2010, 64, 58],
    [820, 840, 44, 44],
    [1540, 840, 44, 44],
    [840, 1540, 44, 44],
    [1540, 1540, 44, 44],
  ];
  for (let i = 0; i < rockPositions.length; i++) {
    const [rx, ry, rw, rh] = rockPositions[i];
    addObs(rx, ry, rw, rh, i >= 6 ? 'crate' : 'rock');
  }

  // Trees around the island perimeter and mid-grasslands (never blocking doorways or roads)
  const treeCoords: Array<[number, number]> = [
    [210, 220], [340, 200], [1100, 210], [1310, 215], [2140, 240],
    [2190, 440], [200, 680], [2180, 760], [220, 1340], [2160, 1460],
    [195, 1940], [320, 2160], [1080, 2180], [1320, 2190], [2120, 2140],
    [760, 670], [1620, 680], [720, 1420], [1670, 1420],
    [930, 1390], [1460, 990], [980, 630], [1420, 1720],
  ];
  for (let i = 0; i < treeCoords.length; i++) {
    const [tx, ty] = treeCoords[i];
    trees.push({
      id: `tree_${i}`,
      x: tx,
      y: ty,
      trunkRadius: 12,
      canopyRadius: 48 + Math.floor(rng() * 14),
      seed: rng() * Math.PI * 2,
    });
  }

  // Curated high-value loot placements inside buildings & key cover points
  let lootIdx = 0;
  const addWeaponLoot = (x: number, y: number, weaponId: WeaponId) => {
    const spec = WEAPON_SPECS[weaponId];
    loot.push({
      id: `loot_${lootIdx++}`,
      x,
      y,
      kind: 'weapon',
      weaponId,
      label: `${spec.name} (${spec.shortRole})`,
    });
  };
  const addAmmoLoot = (x: number, y: number, ammoType: AmmoType) => {
    loot.push({
      id: `loot_${lootIdx++}`,
      x,
      y,
      kind: 'ammo',
      ammoType,
      amount: AMMO_PACK_AMOUNTS[ammoType],
      label: `${AMMO_LABELS[ammoType]} x${AMMO_PACK_AMOUNTS[ammoType]}`,
    });
  };
  const addMedkit = (x: number, y: number) => {
    loot.push({
      id: `loot_${lootIdx++}`,
      x,
      y,
      kind: 'medkit',
      amount: 1,
      label: 'First Aid Kit',
    });
  };
  const addGrenade = (x: number, y: number) => {
    loot.push({
      id: `loot_${lootIdx++}`,
      x,
      y,
      kind: 'grenade',
      amount: 1,
      label: 'Frag Grenade',
    });
  };
  const addArmor = (x: number, y: number, kind: 'vest' | 'helmet', level: 1 | 2 | 3) => {
    loot.push({
      id: `loot_${lootIdx++}`,
      x,
      y,
      kind,
      armorLevel: level,
      label: `Lv.${level} ${kind === 'vest' ? 'Vest' : 'Helmet'}`,
    });
  };

  // Central Depot (High-tier center loot: AWM, M416, Lv.3 Gear)
  addWeaponLoot(1200, 1200, 'awm');
  addAmmoLoot(1200, 1140, '300m');
  addWeaponLoot(1165, 1265, 'm416');
  addArmor(1235, 1265, 'vest', 3);
  addArmor(1165, 1140, 'helmet', 3);
  addMedkit(1235, 1140);
  addGrenade(1200, 1295);

  // NW Barracks (near Player/Bot spawns)
  addWeaponLoot(510, 520, 'm416');
  addAmmoLoot(510, 580, '556');
  addWeaponLoot(650, 600, 's12k');
  addAmmoLoot(650, 520, '12g');
  addArmor(485, 625, 'vest', 2);
  addMedkit(620, 480);
  addGrenade(575, 635);

  // NE Radio Outpost
  addWeaponLoot(1745, 535, 'akm');
  addAmmoLoot(1745, 600, '762');
  addWeaponLoot(1890, 540, 'ump45');
  addArmor(1880, 625, 'helmet', 2);
  addMedkit(1745, 640);
  addGrenade(1830, 490);

  // SW Cargo Yard
  addWeaponLoot(580, 1720, 'akm');
  addAmmoLoot(625, 1720, '762');
  addWeaponLoot(505, 1795, 's12k');
  addAmmoLoot(545, 1795, '12g');
  addArmor(720, 1795, 'vest', 2);
  addMedkit(455, 1795);
  addGrenade(690, 1795);

  // SE Bunker
  addWeaponLoot(1740, 1750, 'm416');
  addAmmoLoot(1740, 1810, '556');
  addWeaponLoot(1880, 1760, 'ump45');
  addArmor(1880, 1865, 'vest', 2);
  addArmor(1740, 1880, 'helmet', 2);
  addMedkit(1820, 1715);
  addGrenade(1820, 1890);

  // Open-road & starter-adjacent quick loot so player & bots can gear up fast
  addWeaponLoot(450, 910, 'ump45');
  addAmmoLoot(490, 910, '9mm');
  addArmor(360, 820, 'vest', 1);
  addArmor(360, 770, 'helmet', 1);
  addMedkit(640, 880);

  addWeaponLoot(1940, 910, 'm416');
  addAmmoLoot(1980, 910, '556');
  addArmor(1940, 820, 'vest', 1);
  addMedkit(1770, 880);

  addWeaponLoot(1200, 690, 'akm');
  addAmmoLoot(1245, 690, '762');
  addMedkit(1200, 1690);
  addGrenade(1245, 1690);
  addWeaponLoot(1150, 1690, 'ump45');
  addAmmoLoot(1150, 1730, '9mm');

  addArmor(890, 1200, 'helmet', 2);
  addMedkit(890, 1245);
  addArmor(1510, 1200, 'vest', 2);
  addMedkit(1510, 1245);

  // 5 Open Spawn Points well spaced around the map (clear >= 2 tiles wide, facing inward)
  const spawnPoints = [
    // Player spawn: West courtyard road overlooking NW Barracks & Central approach
    { x: 480, y: 800, angle: 0.15 },
    // Bot 1 (Viper - Rusher): North-Central road
    { x: 1200, y: 310, angle: Math.PI * 0.5 },
    // Bot 2 (Ghost - Marksman): East road
    { x: 2070, y: 780, angle: Math.PI - 0.25 },
    // Bot 3 (Tank - Breacher): South-West Cargo approach
    { x: 340, y: 1510, angle: -0.3 },
    // Bot 4 (Kestrel - Tactician): South-East road
    { x: 2050, y: 1620, angle: -Math.PI * 0.75 },
  ];

  return {
    width: WORLD_SIZE,
    height: WORLD_SIZE,
    buildings,
    obstacles,
    trees,
    loot,
    spawnPoints,
  };
}
