// AUTO FIRE — shared by the browser AND the game server.
// Map layout (same seed => same island everywhere), physics, weapon + zone rules.

export const HALF = 168; // playable island is 336 x 336
export const CELL = 42;
export const MAX_PLAYERS = 25;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- rules
export const WEAPONS = {
  pistol:  { key: 'pistol',  name: 'Eko 9',       cat: 'pistol', dmg: 24,  rate: 0.24,  mag: 12, reserve: 48, spread: 0.014, pellets: 1, range: 130, zoom: 60, recoil: 0.012, reload: 1.3, tier: 0, color: 0x3a3a3a, len: 0.32 },
  smg:     { key: 'smg',     name: 'Okada SMG',   cat: 'smg', dmg: 17,  rate: 0.075, mag: 30, reserve: 90, spread: 0.03,  pellets: 1, range: 110, zoom: 60, recoil: 0.006, reload: 1.6, tier: 1, color: 0x2c6fd1, len: 0.55 },
  shotgun: { key: 'shotgun', name: 'Naija Pump',  cat: 'shotgun', dmg: 13,  rate: 0.85,  mag: 6,  reserve: 24, spread: 0.085, pellets: 9, range: 45,  zoom: 62, recoil: 0.05,  reload: 2.0, tier: 2, color: 0xe67e22, len: 0.75 },
  rifle:   { key: 'rifle',   name: 'Lagos-47',    cat: 'assault', dmg: 29,  rate: 0.11,  mag: 30, reserve: 90, spread: 0.018, pellets: 1, range: 220, zoom: 48, recoil: 0.009, reload: 1.9, tier: 3, color: 0x8e44ad, len: 0.82 },
  sniper:  { key: 'sniper',  name: 'Long Bridge', cat: 'sniper', dmg: 110, rate: 1.3,   mag: 5,  reserve: 15, spread: 0.002, pellets: 1, range: 420, zoom: 16, recoil: 0.06,  reload: 2.4, tier: 3, color: 0xd4af37, len: 1.1 },
  // more guns (they reuse the 5 gun models; 'model' picks which one)
  deagle:  { key: 'deagle',  name: 'Oga Deagle',  cat: 'pistol',  model: 'pistol',  dmg: 48, rate: 0.42, mag: 7,  reserve: 28,  spread: 0.012, pellets: 1,  range: 140, zoom: 55, recoil: 0.035, reload: 1.6, tier: 1, color: 0xc0c0c0, len: 0.38 },
  uzi:     { key: 'uzi',     name: 'Area Boy Uzi', cat: 'smg',    model: 'smg',     dmg: 14, rate: 0.06, mag: 32, reserve: 96,  spread: 0.038, pellets: 1,  range: 80,  zoom: 62, recoil: 0.005, reload: 1.4, tier: 1, color: 0x444444, len: 0.45 },
  dbarrel: { key: 'dbarrel', name: 'Double Wahala', cat: 'shotgun', model: 'shotgun', dmg: 15, rate: 0.3, mag: 2, reserve: 20,  spread: 0.1,   pellets: 10, range: 35,  zoom: 64, recoil: 0.07,  reload: 2.2, tier: 2, color: 0x8b4513, len: 0.7 },
  m4:      { key: 'm4',      name: 'Eko M4',      cat: 'assault', model: 'rifle',   dmg: 25, rate: 0.09, mag: 30, reserve: 90,  spread: 0.014, pellets: 1,  range: 240, zoom: 46, recoil: 0.007, reload: 1.8, tier: 3, color: 0x556b2f, len: 0.8 },
  lmg:     { key: 'lmg',     name: 'Agbada LMG',  cat: 'assault', model: 'rifle',   dmg: 24, rate: 0.085, mag: 75, reserve: 150, spread: 0.032, pellets: 1, range: 200, zoom: 50, recoil: 0.008, reload: 3.6, tier: 3, color: 0x2f4f4f, len: 0.95 },
  dmr:     { key: 'dmr',     name: 'Third Mainland DMR', cat: 'sniper', model: 'sniper', dmg: 58, rate: 0.38, mag: 10, reserve: 30, spread: 0.006, pellets: 1, range: 320, zoom: 30, recoil: 0.03, reload: 2.2, tier: 3, color: 0x6b4f2a, len: 1.0 },
  rpg:     { key: 'rpg',     name: 'Oyinbo RPG',  cat: 'launcher', dmg: 130, splash: 7, rate: 1.6, mag: 1, reserve: 4, spread: 0.004, pellets: 1, range: 220, zoom: 50, recoil: 0.09, reload: 2.8, tier: 2, color: 0x4b5320, len: 1.0 },
  // melee: no ammo, very short range
  bottle:  { key: 'bottle',  name: 'Broken Bottle', cat: 'melee', melee: true, dmg: 45, rate: 0.5,  mag: 1, reserve: 0, spread: 0, pellets: 1, range: 2.6, zoom: 70, recoil: 0, reload: 0, tier: -1, color: 0x2e8b57, len: 0.3 },
  knife:   { key: 'knife',   name: 'Kitchen Knife', cat: 'melee', melee: true, dmg: 40, rate: 0.35, mag: 1, reserve: 0, spread: 0, pellets: 1, range: 2.4, zoom: 70, recoil: 0, reload: 0, tier: -1, color: 0xd0d0d0, len: 0.3 },
  dagger:  { key: 'dagger',  name: 'Juju Dagger',  cat: 'melee', melee: true, dmg: 50, rate: 0.45, mag: 1, reserve: 0, spread: 0, pellets: 1, range: 2.5, zoom: 70, recoil: 0, reload: 0, tier: -1, color: 0x8338ec, len: 0.35 },
  plank:   { key: 'plank',   name: '2by2 Wood',    cat: 'melee', melee: true, dmg: 35, rate: 0.6,  mag: 1, reserve: 0, spread: 0, pellets: 1, range: 2.9, zoom: 70, recoil: 0, reload: 0, tier: -1, color: 0xa0522d, len: 0.7 },
  cutlass: { key: 'cutlass', name: 'Cutlass',      cat: 'melee', melee: true, dmg: 55, rate: 0.6,  mag: 1, reserve: 0, spread: 0, pellets: 1, range: 2.7, zoom: 70, recoil: 0, reload: 0, tier: -1, color: 0x9a9a9a, len: 0.6 },
};
for (const k in WEAPONS) if (!WEAPONS[k].melee && WEAPONS[k].cat !== 'launcher') WEAPONS[k].model ||= k;
export const WEAPON_CATS = { pistol: 'Pistols', smg: 'SMGs', shotgun: 'Shotguns', assault: 'Assault rifles', sniper: 'Snipers', launcher: 'Launchers', melee: 'Melee' };
export const WKEYS = Object.keys(WEAPONS);
// Power classes — pick one before the match. Power key: X (phone: ⚡)
export const CLASSES = {
  ogun:     { name: 'Ogun', icon: '⚒️', power: 'My Body Na Iron', cd: 35, desc: 'Bullets do 70% less damage for 6s. You start with +25 armour.' },
  thunder:  { name: 'Thunder', icon: '⚡', power: 'Thunder Fire You', cd: 30, desc: 'Call lightning where you aim — it blasts everybody near am.' },
  juju:     { name: 'Juju', icon: '👻', power: 'Vanish', cd: 35, desc: 'Disappear for 6s and move faster. Enemies no go see you.' },
  otumokpo: { name: 'Otumokpo', icon: '🌀', power: 'Charm', cd: 30, desc: 'Throw charm: enemies near am go dizzy and confused for 5s.' },
  mamaput:  { name: 'Mama Put', icon: '🍛', power: 'Jollof Pack', cd: 40, desc: 'Feed yourself + teammates near you: +45 HP, +25 armour.' },
  agbero:   { name: 'Agbero', icon: '🏃🏾', power: 'Owo Da!', cd: 25, desc: 'Double speed for 5s and heal 20. Nobody fit catch you.' },
};
export const CKEYS = Object.keys(CLASSES);
export const LOOT_PLAN = { rifle: 12, m4: 10, lmg: 4, smg: 12, uzi: 10, deagle: 6, shotgun: 10, dbarrel: 6, sniper: 4, dmr: 5, rpg: 3, bottle: 8, knife: 6, dagger: 4, plank: 8, cutlass: 5, ammo: 45, medkit: 28, armor: 16, cash: 60 };
export const ZONE_PHASES = [
  { wait: 50, shrink: 35, r: 140, dps: 1.5 },
  { wait: 35, shrink: 30, r: 85, dps: 3 },
  { wait: 30, shrink: 25, r: 48, dps: 6 },
  { wait: 25, shrink: 20, r: 22, dps: 10 },
  { wait: 20, shrink: 22, r: 0, dps: 16 },
];
export const BOT_NAMES = ['Tunde', 'Chiamaka', 'Musa', 'Emeka', 'Aisha', 'Bayo', 'Ngozi', 'Ifeanyi', 'Zainab', 'Segun', 'Kemi', 'Obinna',
  'Halima', 'Dayo', 'Uche', 'Fola', 'Sani', 'Amaka', 'Tobi', 'Yusuf', 'Adaeze', 'Chidi', 'Funke', 'Ibrahim', 'Kunle', 'Nkechi', 'Garba', 'Bisi'];

export const WALLS = [0xe8d9b5, 0x7fb8a4, 0xd9776a, 0xf2c14e, 0x9db4c0, 0xeeeeee, 0xc9a0dc, 0xf4a259, 0x8ecae6, 0xb5838d];
export const CANOPY = [0xe63946, 0xffb703, 0x2a9d8f, 0x3a86ff, 0xff006e, 0x8338ec, 0xfb5607];
const GREEN = 0x008751, WHITE = 0xf5f5f5;

// ---------------------------------------------------------------- districts
// 8 x 8 grid of city blocks (i = west->east, j = north->south). Each block is 32 x 32m, roads are 10m.
export function districtOf(i, j) {
  if ((i === -1 || i === 0) && (j === -1 || j === 0)) return 'square';
  if ((i === 2 || i === 3) && (j === -1 || j === 0)) return 'stadium';
  if (i <= -2 && j <= -3) return 'cbd';
  if (i >= -1 && i <= 1 && j <= -3) return 'barracks';
  if (i >= 2 && j <= -2) return 'market';
  if (i === 3 && j >= 1) return 'beach';
  if (i >= 1 && j >= 1) return 'estate';
  if (i <= -2 && j >= 2) return 'creek';
  if (i === -4 && (j === -2 || j === -1)) return 'motorpark';
  if (i === -3 && j === -2) return 'fuel';
  return 'town';
}
const MERGED = { square: 'sq', stadium: 'st' }; // districts that span several blocks (no roads inside)
const bc = (i) => (i + 0.5) * CELL; // block centre
export const LOCATIONS = [
  { name: 'Eko Central', x: -105, z: -126, r: 50 },
  { name: 'Fort Lion Barracks', x: 0, z: -126, r: 45 },
  { name: 'Oja Market', x: 126, z: -105, r: 50 },
  { name: 'Freedom Square', x: 0, z: 0, r: 40 },
  { name: 'Eko Stadium', x: 126, z: 0, r: 40 },
  { name: 'Palm Gardens Estate', x: 84, z: 105, r: 55 },
  { name: 'Bar Beach', x: 150, z: 105, r: 40 },
  { name: 'Lagoon Creek', x: -105, z: 126, r: 50 },
  { name: 'Danfo Motor Park', x: -147, z: -63, r: 30 },
  { name: 'Naija Fuel', x: -105, z: -84, r: 20 },
  { name: 'Old Town', x: -63, z: 42, r: 60 },
];
const SIGNS = [
  ['JOLLOF KING', 'Party jollof every day 🍛', '#c1121f', '#fff'],
  ['OYA DATA 4G', 'Browse sharp sharp 📶', '#ffb703', '#111'],
  ['NAIJA COLA', 'Chill like Eko breeze', '#008751', '#fff'],
  ['MAMA PUT', 'Best amala for Eko', '#6a040f', '#ffd166'],
  ['SUYA SPOT', 'Hot suya • cold drink', '#2b2d42', '#ffb703'],
  ['GOLDEN PALM', 'Pure palm oil since 1975', '#f77f00', '#fff'],
  ['AUTO FIRE', 'Season 1 • Eko Island 🔥', '#111', '#ffcc33'],
  ['OWAMBE SATURDAY!', 'Mama Tolu @ 60 • Palm Gardens 🎉', '#7b2cbf', '#ffd60a'],
  ['EKO ONI BAJE O!', 'Welcome to Eko Island', '#008751', '#ffffff'],
  ['FAJI FRIDAY', 'Live band @ Bar Beach 🎶', '#ff006e', '#ffffff'],
  ['NO PARKING', 'Towing van dey work o! 🚫', '#ffd60a', '#111111'],
  ['BUS STOP', 'Danfo • Keke • Okada', '#ffb703', '#111111'],
];

// ---------------------------------------------------------------- map generation
// Returns plain data: `parts` (what to draw) + `colliders` (what blocks movement/bullets).
function buildWorld() {
  const rng = mulberry32(2026);
  const mr = (a, b) => a + (b - a) * rng();
  const pk = (arr) => arr[Math.floor(rng() * arr.length)];
  const colliders = [], parts = [], npcs = [], water = [], spawns = [];
  const col = (minX, maxX, minZ, maxZ, bottom, top) => colliders.push({ minX, maxX, minZ, maxZ, bottom, top });
  const box = (list, x, y, z, w, h, d, color, collide = true, windows = false, ry = 0) => {
    parts.push({ k: 'box', list, x, y, z, w, h, d, color, windows, ry });
    if (!collide) return;
    if (ry) { const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)), hw = (w * c + d * s) / 2, hd = (w * s + d * c) / 2; col(x - hw, x + hw, z - hd, z + hd, y, y + h); }
    else col(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + h);
  };
  const cyl = (x, y, z, rt, rb, h, color, collide = true, seg = 12) => {
    parts.push({ k: 'cyl', x, y, z, rt, rb, h, color, seg });
    if (collide) { const r = Math.max(rt, rb); col(x - r, x + r, z - r, z + r, y, y + h); }
  };
  const cone = (x, y, z, r, h, color, seg = 8) => parts.push({ k: 'cone', x, y, z, r, h, color, seg });
  const roof = (x, y, z, w, d, h, color, alongX = true) => parts.push({ k: 'roof', x, y, z, w, d, h, color, alongX });
  const beam = (a, b, t, color) => parts.push({ k: 'beam', a, b, t, color });
  const sign = (x, y, z, w, h, ry, idx) => parts.push({ k: 'sign', x, y, z, w, h, ry, s: SIGNS[idx % SIGNS.length] });
  const palm = (x, z) => {
    const h = mr(5, 9), rots = [];
    for (let i = 0; i < 7; i++) rots.push((i / 7) * Math.PI * 2 + rng() * 0.6);
    parts.push({ k: 'palm', x, z, h, rots });
    col(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 0, h);
  };
  const cover = (x, z) => {
    const r = rng();
    if (r < 0.4) box('plain', x, 0, z, 1.3, 1.3, 1.3, 0x8a5a2b);
    else if (r < 0.7) cyl(x, 0, z, 0.45, 0.45, 1.2, pk([0x1f5fa8, 0xc0392b, 0x2e7d32]));
    else box('plain', x, 0, z, 3, 1.1, 0.9, 0xb8a98e, true, false, pk([0, Math.PI / 2])); // sandbag / low wall
  };
  const lamp = (x, z) => {
    cyl(x, 0, z, 0.08, 0.12, 6.5, 0x3a3a3a, true, 6);
    box('plain', x, 6.3, z, 0.25, 0.2, 1.4, 0x3a3a3a, false);
    box('lamp', x, 6.15, z + 0.55, 0.35, 0.12, 0.5, 0xfff3c4, false);
  };
  const tank = (x, y, z) => cyl(x, y, z, 0.85, 0.85, 1.7, pk([0x1f4fa0, 0x151515, 0x2a6fd6]), true, 14);
  const building = (x, z, w, d, floors, color, opt = {}) => {
    const h = floors * 4;
    box('build', x, 0, z, w, h, d, color, true, true);
    box('plain', x, h, z, w + 0.4, 0.5, d + 0.4, 0x7a736b); // roof slab / parapet
    if (opt.tank !== false && rng() < 0.75) tank(x + mr(-w / 2 + 1.5, w / 2 - 1.5), h + 0.5, z + mr(-d / 2 + 1.5, d / 2 - 1.5));
    if (rng() < 0.4) box('plain', x + mr(-w / 3, w / 3), h + 0.5, z + mr(-d / 3, d / 3), 1.6, 1, 1, 0xb0b0b0); // rooftop AC / generator house
    if (opt.shop) box('plain', x, 3.1, z + d / 2 + 0.9, w * 0.85, 0.15, 1.8, pk(CANOPY), false); // shop awning
    if (rng() < 0.45) box('plain', x + w / 2 + 0.6, 0, z + mr(-d / 4, d / 4), 1, 0.95, 1.5, 0x8d8b80); // generator ("I better pass my neighbour")
  };
  const floor = (cx, cz, w, d, color) => box('plain', cx, 0, cz, w, 0.06, d, color, false);

  // island ground
  box('ground', 0, -2, 0, HALF * 2 + 8, 2, HALF * 2 + 8, 0xffffff, false);

  // ---- roads (skipped inside merged districts like the stadium and the square)
  const key = (i, j) => (i < -4 || i > 3 || j < -4 || j > 3 ? null : MERGED[districtOf(i, j)] || null);
  for (let k = -4; k <= 4; k++) for (let j = -4; j <= 3; j++) {
    const a = key(k - 1, j), b = key(k, j);
    if (!(a && a === b)) box('road', k * CELL, 0, bc(j), 10, 0.04, CELL, 0xffffff, false);
  }
  for (let k = -4; k <= 4; k++) for (let i = -4; i <= 3; i++) {
    const a = key(i, k - 1), b = key(i, k);
    if (!(a && a === b)) box('road', bc(i), 0.005, k * CELL, CELL, 0.04, 10, 0xffffff, false);
  }

  // ---- blocks
  const done = new Set();
  for (let i = -4; i < 4; i++) for (let j = -4; j < 4; j++) {
    const D = districtOf(i, j), cx = bc(i), cz = bc(j);
    if (D === 'square' && !done.has('sq')) { done.add('sq'); freedomSquare(); continue; }
    if (D === 'stadium' && !done.has('st')) { done.add('st'); stadium(126, 0); continue; }
    if (D === 'square' || D === 'stadium') continue;

    if (D === 'cbd') {
      floor(cx, cz, 32, 32, 0xb9b4aa);
      const towers = rng() < 0.5 ? [[-7, -7, 13], [8, 8, 11]] : [[0, 0, 18]];
      for (const [ox, oz, s] of towers) {
        const f = Math.floor(mr(8, 15));
        box('build', cx + ox, 0, cz + oz, s, f * 4, s, pk([0x9db4c0, 0x8ecae6, 0xc9d6df, 0xd9d9d9]), true, true);
        box('plain', cx + ox, f * 4, cz + oz, s * 0.6, 3, s * 0.6, 0x5f6b73); // crown
        if (rng() < 0.6) cyl(cx + ox, f * 4 + 3, cz + oz, 0.12, 0.2, 10, 0x777777, false, 6); // antenna
      }
      for (let n = 0; n < 4; n++) cover(cx + mr(-14, 14), cz + mr(-14, 14));
      lamp(cx - 15, cz - 15); lamp(cx + 15, cz + 15);
    } else if (D === 'barracks') {
      floor(cx, cz, 32, 32, 0xa89f80);
      const wallC = 0xc7bfa4, h = 2.6;
      box('plain', cx, 0, cz - 15.5, 32, h, 0.6, wallC); // north wall
      box('plain', cx - 10, 0, cz + 15.5, 12, h, 0.6, wallC); box('plain', cx + 10, 0, cz + 15.5, 12, h, 0.6, wallC); // gate gap
      box('plain', cx - 15.5, 0, cz, 0.6, h, 32, wallC); box('plain', cx + 15.5, 0, cz - 9, 0.6, h, 14, wallC); box('plain', cx + 15.5, 0, cz + 11, 0.6, h, 10, wallC);
      box('build', cx - 5, 0, cz - 7, 18, 4, 7, 0x6b7b4b, true, true);
      box('plain', cx - 5, 4, cz - 7, 18.6, 0.4, 7.6, 0x4a4a3a);
      if (i === 0 && j === -4) radioTower(cx + 8, cz + 4);
      else {
        // watchtower
        const tx = cx + 11, tz = cz - 11;
        for (const [a, b] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) cyl(tx + a, 0, tz + b, 0.12, 0.12, 6, 0x5a4632, false, 6);
        box('plain', tx, 5.5, tz, 3.4, 0.3, 3.4, 0x5a4632); box('plain', tx, 8, tz, 3.8, 0.2, 3.8, 0x3f5a2e, false);
        box('build', cx + 6, 0, cz + 6, 9, 4, 8, 0x7a8a5a, true, true); box('plain', cx + 6, 4, cz + 6, 9.4, 0.4, 8.4, 0x4a4a3a);
      }
      for (let n = 0; n < 6; n++) box('plain', cx + mr(-12, 12), 0, cz + mr(2, 12), 1.4, 1.1, 1.4, 0x3d5a2a); // ammo crates
      for (let n = 0; n < 3; n++) box('plain', cx + mr(-10, 10), 0, cz + mr(-2, 4), 3.2, 1.0, 0.9, 0xb8a98e, true, false, pk([0, Math.PI / 2]));
      cyl(cx - 12, 0, cz + 12, 0.07, 0.07, 9, 0xdddddd, false, 6); // flag pole
      box('plain', cx - 11.4, 7.6, cz + 12, 0.35, 1.2, 0.05, GREEN, false); box('plain', cx - 10.7, 7.6, cz + 12, 0.35, 1.2, 0.05, WHITE, false); box('plain', cx - 10.0, 7.6, cz + 12, 0.35, 1.2, 0.05, GREEN, false);
    } else if (D === 'market') {
      floor(cx, cz, 32, 32, 0x9c7a55);
      const hall = i === 2 && j === -3;
      if (hall) { // big covered market hall on pillars
        for (const px of [-14, -5, 5, 14]) for (const pz of [-14, 0, 14]) cyl(cx + px, 0, cz + pz, 0.3, 0.3, 7, 0x8a8a8a, true, 8);
        box('plain', cx, 7, cz, 31, 0.5, 31, 0x9aa3a8);
        roof(cx, 7.5, cz, 31, 31, 3, 0x7d8a90);
        sign(cx, 4.5, cz + 15.4, 10, 2.2, 0, 3);
      }
      for (let sx = -12; sx <= 12; sx += 6) for (let sz = -12; sz <= 12; sz += 6) {
        if (rng() < 0.18) continue;
        const x = cx + sx, z = cz + sz;
        box('plain', x, 0, z, 3.2, 1.0, 2.4, 0x6d4c2f);
        if (rng() < 0.3) npcs.push({ kind: 'trader', x, z: z - 1.9, yaw: Math.PI });
        box('plain', x + mr(-1, 1), 1.0, z, 0.8, 0.35, 0.8, pk([0xe63946, 0xffb703, 0x2a9d8f, 0xf77f00, 0x6a994e]), false); // goods
        if (!hall) {
          box('plain', x, 2.5, z, 3.8, 0.15, 3.2, pk(CANOPY), false);
          box('plain', x - 1.7, 0, z - 1.4, 0.1, 2.5, 0.1, 0x555555, false);
          box('plain', x + 1.7, 0, z - 1.4, 0.1, 2.5, 0.1, 0x555555, false);
        }
      }
    } else if (D === 'beach') {
      box('plain', cx, 0, cz, 32, 0.07, 42, 0xe8d4a0, false);
      box('plain', HALF + 1, -0.6, cz, 12, 0.66, 42, 0xe2cb92, false); // sand to the water
      for (let n = 0; n < 6; n++) { // umbrellas + loungers
        const x = cx + mr(-10, 14), z = cz + mr(-16, 16), c = pk(CANOPY);
        cyl(x, 0, z, 0.05, 0.05, 2.6, 0xeeeeee, false, 5); cone(x, 2.2, z, 1.7, 0.8, c, 10);
        box('plain', x + 1.2, 0, z, 0.8, 0.35, 2, 0xffffff, false);
      }
      for (let n = 0; n < 7; n++) palm(cx + mr(-14, 14), cz + mr(-18, 18));
      // beach bar with thatch roof
      const bx = cx - 9, bz = cz + mr(-8, 8);
      box('plain', bx, 0, bz, 5, 1.2, 3, 0x7a5230); cone(bx, 2.6, bz, 4, 1.8, 0xc9a35a, 8);
      for (const [a, b] of [[-2.2, -1.4], [2.2, -1.4], [-2.2, 1.4], [2.2, 1.4]]) cyl(bx + a, 0, bz + b, 0.08, 0.08, 2.7, 0x5a3e22, false, 5);
      if (j === 2) sign(bx, 4.6, bz, 5, 1.5, -Math.PI / 2, 4);
      for (let n = 0; n < 3; n++) box('plain', cx + mr(6, 14), 0, cz + mr(-15, 15), 1.2, 0.6, 6, pk([0x8b4513, 0x1d6f8f, 0xc0392b])); // canoes
      if (j === 1) { // lifeguard tower
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(cx + 12 + a, 0, cz + b, 0.08, 0.08, 3, 0xffffff, false, 5);
        box('plain', cx + 12, 3, cz, 2.6, 0.2, 2.6, 0xc1121f); box('plain', cx + 12, 3.2, cz, 2.6, 1.6, 2.6, 0xc1121f, false); roof(cx + 12, 4.8, cz, 3, 3, 1, 0xffffff);
      }
    } else if (D === 'estate') {
      floor(cx, cz, 32, 32, 0x7fa65a);
      for (const [lx, lz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) {
        const x = cx + lx, z = cz + lz, wc = pk([0xe9e2d0, 0xd8c8a8, 0xf0e6d2]);
        box('plain', x, 0, z - 7.2, 14.4, 2.1, 0.3, wc); box('plain', x - 7.2, 0, z, 0.3, 2.1, 14.4, wc); box('plain', x + 7.2, 0, z, 0.3, 2.1, 14.4, wc);
        box('plain', x - 4.6, 0, z + 7.2, 5.2, 2.1, 0.3, wc); box('plain', x + 4.6, 0, z + 7.2, 5.2, 2.1, 0.3, wc); // gate gap
        box('plain', x, 0, z + 7.2, 4, 2.0, 0.15, 0x2b2b2b, false); // black gate (decor; open)
        box('build', x, 0, z - 1.5, 9, 8, 7, pk([0xf2e8cf, 0xe9d8a6, 0xdfe7ea, 0xf6d6c2]), true, true);
        roof(x, 8, z - 1.5, 9.6, 7.6, 2.6, pk([0x8c2f39, 0x5a4fcf, 0x3d405b, 0x2a9d8f]));
        box('plain', x + 3, 0, z + 4.3, 1.9, 1.0, 4, pk([0x111111, 0xbcbcbc, 0x8a0f0f, 0x0d3b66])); // car
        box('plain', x + 3, 1.0, z + 4.2, 1.7, 0.6, 2.2, 0x1c2b36, false);
        palm(x - 5, z + 5);
      }
    } else if (D === 'creek') {
      box('water', cx, 0, cz, 34, 0.05, 34, 0x2a7d8f, false);
      water.push({ minX: cx - 17, maxX: cx + 17, minZ: cz - 17, maxZ: cz + 17 });
      if (i === -3 && j === 2) spawns.push({ type: 'boat', x: cx + 13, z: cz + 3, yaw: 0 });
      for (const [lx, lz] of [[-9, -9], [9, -9], [-9, 9], [9, 9], [0, 0]]) {
        if (rng() < 0.15) continue;
        const x = cx + lx + mr(-1.5, 1.5), z = cz + lz + mr(-1.5, 1.5);
        for (const [a, b] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) cyl(x + a, 0, z + b, 0.12, 0.12, 0.9, 0x3d2b1f, false, 5);
        box('plain', x, 0.7, z, 6, 0.2, 6, 0x7a5a3a);
        box('plain', x - 0.3, 0.9, z - 0.6, 4.6, 2.5, 3.8, pk([0x8b6b4a, 0x6f5640, 0x9c7c5a, 0x4f7a8a]));
        roof(x - 0.3, 3.4, z - 0.6, 5.2, 4.4, 1, 0x9aa3a8);
      }
      for (const [a, b, w, d] of [[-4.5, -9, 6, 1.4], [4.5, -9, 6, 1.4], [0, -4.5, 1.4, 6], [0, 4.5, 1.4, 6], [-4.5, 9, 6, 1.4], [4.5, 9, 6, 1.4]]) box('plain', cx + a, 0.6, cz + b, w, 0.15, d, 0x8b6b4a); // boardwalks
      for (let n = 0; n < 3; n++) box('plain', cx + mr(-14, 14), 0.05, cz + mr(-14, 14), 1, 0.45, 5, pk([0x8b4513, 0x1d6f8f]), true, false, mr(0, 3));
    } else if (D === 'motorpark') {
      floor(cx, cz, 32, 32, 0x8f8a83);
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) if (rng() < 0.85) danfo(cx - 10 + c * 6.5, cz - 9 + r * 9, true);
      for (const px of [-12, 12]) for (const pz of [12, 15]) cyl(cx + px, 0, cz + pz, 0.15, 0.15, 4, 0x555555, false, 6);
      box('plain', cx, 4, cz + 13.5, 26, 0.25, 4.5, 0x2a9d8f, false);
      if (j === -2) sign(cx, 6.2, cz + 15.8, 12, 2.2, 0, 0);
      box('plain', cx + 13, 0, cz - 13, 3, 2.6, 3, 0xffb703); // ticket booth
    } else if (D === 'fuel') {
      floor(cx, cz, 32, 32, 0xa8a49c);
      for (const [a, b] of [[-7, -4], [7, -4], [-7, 4], [7, 4]]) cyl(cx + a, 0, cz + b, 0.35, 0.35, 5.5, 0xeeeeee, true, 8);
      box('plain', cx, 5.5, cz, 20, 0.7, 12, GREEN, false); box('lamp', cx, 5.45, cz, 18, 0.06, 10, 0xffffff, false);
      for (const a of [-4, 0, 4]) { box('plain', a + cx, 0, cz, 0.9, 1.7, 0.6, 0xc1121f); box('plain', a + cx, 1.7, cz, 0.9, 0.3, 0.6, WHITE, false); }
      building(cx, cz + 11, 14, 7, 1, 0xf5f5f5, { shop: true, tank: false });
      sign(cx + 12, 3, cz - 12, 4, 6, Math.PI / 4, 6);
    } else {
      // ---- town: 4 lots of Lagos-style buildings, shops, generators, water tanks
      floor(cx, cz, 32, 32, 0xa06a48);
      for (const [lx, lz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) {
        const x = cx + lx, z = cz + lz;
        if (rng() < 0.15) { for (let n = 0; n < 3; n++) cover(x + mr(-5, 5), z + mr(-5, 5)); continue; }
        const floors = rng() < 0.1 ? Math.floor(mr(6, 10)) : Math.floor(mr(1, 5));
        building(x, z, Math.round(mr(8, 13)), Math.round(mr(8, 13)), floors, pk(WALLS), { shop: rng() < 0.5 });
      }
      if (rng() < 0.4) cover(cx + mr(-3, 3), cz + mr(-3, 3));
    }
  }

  // ---- danfos + kekes on the streets
  function danfo(x, z, alongZ, keke = false) {
    const [w, d, h] = keke ? [1.4, 2.4, 1.7] : [2.6, 6.4, 2.6];
    const W = alongZ ? w : d, D = alongZ ? d : w;
    const color = keke ? pk([0x2e7d32, 0xffc107]) : 0xf5c400;
    box('plain', x, 0.35, z, W, h, D, color);
    box('glass', x, 0.35 + h * 0.55, z, W + 0.04, h * 0.25, D + 0.04, 0x26323a, false);
    if (!keke) box('plain', x, 0.35 + h * 0.3, z, W + 0.06, 0.22, D + 0.06, 0x111111, false);
    box('plain', x, 0, z, W * 0.8, 0.35, D * 0.8, 0x111111, false);
  }
  for (let n = 0; n < 30; n++) {
    const k = Math.floor(mr(-3, 4)), along = mr(-HALF + 10, HALF - 10), alongZ = rng() < 0.5;
    const x = alongZ ? k * CELL + mr(-2.5, 2.5) : along, z = alongZ ? along : k * CELL + mr(-2.5, 2.5);
    if (Math.abs(x - 126) < 40 && Math.abs(z) < 40) continue; // not inside the stadium
    if (Math.abs(x) < 40 && Math.abs(z) < 40) continue; // not inside the square
    danfo(x, z, alongZ, rng() < 0.3);
  }

  // ---- street lamps, power lines and billboards along the main roads
  for (let t = -HALF + 12; t < HALF - 8; t += 28) {
    if (Math.abs(t) > 42) lamp(-5.8, t);
    if (Math.abs(t) > 42 && Math.abs(t - 126) > 42) lamp(t, 5.8);
  }
  for (const zLine of [-84, 84]) {
    let prev = null;
    for (let x = -HALF + 6; x < HALF - 4; x += 24) {
      cyl(x, 0, zLine - 5.6, 0.12, 0.16, 8.5, 0x5a4632, true, 6);
      box('plain', x, 8, zLine - 5.6, 0.15, 0.15, 2.4, 0x5a4632, false);
      if (prev !== null) for (const o of [-1, 0, 1]) beam([prev, 8.15, zLine - 5.6 + o], [x, 8.15, zLine - 5.6 + o], 0.03, 0x111111);
      prev = x;
    }
  }
  const BB = [[-34, -50, 0], [50, -34, 1], [-76, 50, 2], [92, 50, 5], [-118, -34, 6], [50, 134, 2], [-34, 92, 3]];
  BB.forEach(([x, z], n) => {
    cyl(x - 2.5, 0, z, 0.15, 0.15, 6, 0x444444, true, 6); cyl(x + 2.5, 0, z, 0.15, 0.15, 6, 0x444444, true, 6);
    sign(x, 7.5, z, 8, 3.2, z > 0 ? Math.PI : 0, BB[n][2]);
  });

  // ---- scenery outside the island: the Long Bridge + mainland skyline
  box('plain', HALF + 240, 3, 40, 480, 1.2, 14, 0x9a9a9a, false);
  for (let x = HALF + 20; x < HALF + 480; x += 36) box('plain', x, -1, 40, 2, 4, 6, 0x7d7d7d, false);
  for (let x = HALF + 10; x < HALF + 480; x += 12) box('lamp', x, 4.2, 33.5, 0.3, 0.3, 0.3, 0xfff3c4, false);
  for (let n = 0; n < 80; n++) {
    const a = mr(0, Math.PI * 2), dist = mr(380, 540);
    box('build', Math.cos(a) * dist, -1, Math.sin(a) * dist, mr(14, 30), Math.round(mr(4, 18)) * 4, mr(14, 30), pk(WALLS), false, true);
  }

  // ------------------------------------------------ landmark builders
  function freedomSquare() {
    floor(0, 0, 76, 76, 0xd4ccbb);
    for (let r = 10; r <= 34; r += 12) for (let a = 0; a < 4; a++) box('plain', 0, 0.01, 0, a % 2 ? 0.3 : 2 * r, 0.06, a % 2 ? 2 * r : 0.3, 0xb5ab96, false, false, a < 2 ? 0 : Math.PI / 4);
    // monument
    box('plain', 0, 0, 0, 8, 1.2, 8, 0xe9e4da); box('plain', 0, 1.2, 0, 5, 1.2, 5, 0xe0dacb);
    box('plain', 0, 2.4, 0, 1.8, 24, 1.8, 0xf2efe8, true, false); cone(0, 26.4, 0, 1.3, 3, 0xd4af37, 4);
    for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) box('plain', a * 3.2, 1.2, b * 3.2, 1.2, 1.6, 1.2, 0x8a6d3b); // statues' plinths
    // flags ring
    for (let n = 0; n < 8; n++) {
      const a = (n / 8) * Math.PI * 2, x = Math.cos(a) * 15, z = Math.sin(a) * 15;
      cyl(x, 0, z, 0.07, 0.09, 10, 0xdddddd, false, 6);
      box('plain', x + 0.45, 8.6, z, 0.4, 1.2, 0.05, GREEN, false); box('plain', x + 0.85, 8.6, z, 0.4, 1.2, 0.05, WHITE, false); box('plain', x + 1.25, 8.6, z, 0.4, 1.2, 0.05, GREEN, false);
    }
    // stage
    box('plain', 0, 0, 27, 16, 1.4, 7, 0x3d3d3d); box('plain', 0, 1.4, 30.2, 16, 6, 0.6, 0x0b5d3b);
    sign(0, 5, 29.8, 12, 2.4, Math.PI, 6);
    // planters + low walls as cover
    for (const [x, z] of [[-24, -24], [24, -24], [-24, 24], [24, 24], [-24, 0], [24, 0], [0, -24]]) { box('plain', x, 0, z, 4, 0.9, 4, 0x9c9483); cone(x, 0.9, z, 1.6, 2, 0x3b7d3b, 7); }
    for (let n = 0; n < 8; n++) cover(mr(-32, 32), mr(-32, 32));
    for (const [x, z] of [[-34, -34], [34, -34], [-34, 34], [34, 34], [-34, 12], [34, -12]]) palm(x, z);
  }
  function stadium(cx, cz) {
    box('plain', cx, 0, cz, 72, 0.05, 72, 0x9a9488, false);
    box('plain', cx, 0.02, cz, 50, 0.06, 32, 0x3f8f3a, false);
    for (let s = -20; s <= 20; s += 10) box('plain', cx + s, 0.05, cz, 5, 0.05, 32, 0x479a40, false); // mowing stripes
    box('plain', cx, 0.09, cz, 0.25, 0.02, 32, WHITE, false);
    for (const z of [-16, 16]) box('plain', cx, 0.09, cz + z, 50, 0.02, 0.25, WHITE, false);
    for (const x of [-25, 25]) {
      box('plain', cx + x, 0.09, cz, 0.25, 0.02, 32, WHITE, false);
      box('plain', cx + x, 0, cz - 3.6, 0.15, 2.4, 0.15, WHITE, false); box('plain', cx + x, 0, cz + 3.6, 0.15, 2.4, 0.15, WHITE, false); box('plain', cx + x, 2.4, cz, 0.15, 0.15, 7.4, WHITE, false);
    }
    const N = 36, gates = new Set([0, 1, 9, 10, 18, 19, 27, 28]);
    for (let t = 0; t < 4; t++) {
      const a = 28 + t * 2.1, b = 20 + t * 2.1, h = (t + 1) * 1.0;
      for (let n = 0; n < N; n++) {
        if (gates.has(n) && t < 4) continue;
        const th = ((n + 0.5) / N) * Math.PI * 2, x = cx + Math.cos(th) * a, z = cz + Math.sin(th) * b;
        const seg = (2 * Math.PI * ((a + b) / 2)) / N + 0.25;
        box('plain', x, 0, z, seg, h, 2.2, (n + t) % 2 ? GREEN : WHITE, true, false, -th - Math.PI / 2);
      }
    }
    for (let n = 0; n < N; n++) {
      if (gates.has(n)) continue;
      const th = ((n + 0.5) / N) * Math.PI * 2, a = 37, b = 29;
      box('plain', cx + Math.cos(th) * a, 0, cz + Math.sin(th) * b, (2 * Math.PI * 33) / N + 0.4, 8, 1, 0xd9d2c3, true, false, -th - Math.PI / 2);
    }
    for (const th of [0.6, 2.55, 3.75, 5.7]) { // floodlights
      const x = cx + Math.cos(th) * 36, z = cz + Math.sin(th) * 28;
      cyl(x, 0, z, 0.3, 0.45, 22, 0x8a8a8a, true, 8);
      box('plain', x, 22, z, 4, 2.5, 0.6, 0x555555, false); box('lamp', x, 22.2, z + (z < cz ? 0.32 : -0.32), 3.6, 2.1, 0.05, 0xffffff, false);
    }
    sign(cx - 38.5, 9.5, cz, 14, 2.6, -Math.PI / 2, 6);
  }
  function radioTower(x, z) {
    const H = 70, top = 0.7, base = 3.2;
    const at = (h) => base + (top - base) * (h / H);
    const corners = (h) => { const r = at(h); return [[-r, -r], [r, -r], [r, r], [-r, r]]; };
    for (let k = 0; k < 4; k++) {
      const [a0, b0] = corners(0)[k], [a1, b1] = corners(H)[k];
      beam([x + a0, 0, z + b0], [x + a1, H, z + b1], 0.22, 0xc1121f);
    }
    for (let h = 7, n = 0; h < H; h += 7, n++) {
      const c = corners(h), cl = corners(h - 7), color = n % 2 ? 0xc1121f : WHITE;
      for (let k = 0; k < 4; k++) {
        const p = c[k], q = c[(k + 1) % 4], pl = cl[k];
        beam([x + p[0], h, z + p[1]], [x + q[0], h, z + q[1]], 0.1, color);
        beam([x + pl[0], h - 7, z + pl[1]], [x + q[0], h, z + q[1]], 0.07, color);
      }
    }
    box('lamp', x, H, z, 0.8, 0.8, 0.8, 0xff3030, false);
    col(x - base, x + base, z - base, z + base, 0, 3);
    box('build', x - 7, 0, z + 2, 6, 4, 5, 0xe0ddd5, true, true); box('plain', x - 7, 4, z + 2, 6.4, 0.4, 5.4, 0x555555);
  }

  // ------------------------------------------------ Lagos street life: banners, bus stops, okadas, agberos, helipads, vehicles
  function lagosStreets() {
    // banners hung across the roads
    for (const [x, z, idx] of [[0, -63, 7], [0, 63, 8], [-84, -21, 9], [42, 105, 7], [-126, 21, 10]]) {
      cyl(x - 5.6, 0, z, 0.1, 0.12, 7.4, 0x666666, true, 6); cyl(x + 5.6, 0, z, 0.1, 0.12, 7.4, 0x666666, true, 6);
      sign(x, 6.4, z, 10.6, 1.7, 0, idx);
    }
    for (const [x, z, idx] of [[-63, -42, 8], [63, -42, 9], [105, -84, 7], [-105, 42, 10]]) {
      cyl(x, 0, z - 5.6, 0.1, 0.12, 7.4, 0x666666, true, 6); cyl(x, 0, z + 5.6, 0.1, 0.12, 7.4, 0x666666, true, 6);
      sign(x, 6.4, z, 10.6, 1.7, Math.PI / 2, idx);
    }
    // bunting over the market rows
    const flagC = [0x008751, 0xffffff, 0xffb703, 0xe63946, 0x3a86ff];
    for (const z of [-117, -99, -75]) for (let x = 92; x < 160; x += 1.4) box('plain', x, 4.2 - Math.abs(Math.sin((x - 92) / 11)) * 0.6, z, 0.5, 0.5, 0.03, flagC[Math.round(x * 3) % flagC.length], false);
    // bus stops with agberos calling passengers
    for (const [x, z] of [[4.2, -100], [-37.8, 70], [88.2, 70], [-121.8, -20], [46.2, -126]]) {
      for (const dz of [-2.2, 2.2]) cyl(x + 0.8, 0, z + dz, 0.06, 0.06, 2.6, 0x444444, false, 5);
      box('plain', x + 0.5, 2.6, z, 2.4, 0.15, 5.4, 0xffb703); box('plain', x + 1.2, 0, z, 0.5, 0.5, 4, 0x6b6b6b);
      sign(x - 0.2, 3.3, z, 3.6, 0.9, Math.PI / 2, 11);
      npcs.push({ kind: 'agbero', x: x - 1.6, z: z - 1.2, yaw: -Math.PI / 2 }); npcs.push({ kind: 'agbero', x: x - 1.2, z: z + 2.4, yaw: -Math.PI / 2.4 });
    }
    // motor park agberos
    for (const cz of [-84, -42]) for (const [ox, oz] of [[-14, -14], [13, 9], [-2, 12], [8, -13]]) npcs.push({ kind: 'agbero', x: -147 + ox, z: cz + oz, yaw: rng() * 6 });
    // parked okadas + riders at junctions
    for (const [x, z] of [[-48, 48], [48, -48], [-90, -48], [90, 132], [-6, 132], [132, -48], [-132, 132]]) {
      box('plain', x, 0, z, 0.08, 0.62, 0.62, 0x111111, false); box('plain', x, 0, z + 1.3, 0.08, 0.62, 0.62, 0x111111, false);
      box('plain', x, 0.45, z + 0.65, 0.3, 0.4, 1.4, pk([0xc1121f, 0x1d3557, 0x111111])); box('plain', x, 0.85, z + 0.45, 0.32, 0.12, 0.7, 0x1b1b1b, false);
      box('plain', x, 1.05, z + 1.25, 0.7, 0.06, 0.06, 0x888888, false);
      npcs.push({ kind: 'okada', x: x + 1.1, z: z + 0.6, yaw: Math.PI / 2 });
    }
    // helipads + chopper spawns
    for (const [x, z] of [[120, 0], [150, 150], [12, -31]]) {
      box('plain', x, 0.02, z, 11, 0.07, 11, 0x4a4a4a, false);
      box('plain', x - 1.6, 0.1, z, 0.6, 0.02, 4, 0xffffff, false); box('plain', x + 1.6, 0.1, z, 0.6, 0.02, 4, 0xffffff, false); box('plain', x, 0.1, z, 2.6, 0.02, 0.6, 0xffffff, false);
      spawns.push({ type: 'chopper', x, z, yaw: 0 });
    }
    // drivable danfos + boats
    for (const [x, z, yaw] of [[-140, -55, 0], [-154, -92, 0], [-42, 20, 0], [60, -42, Math.PI / 2], [0, -75, 0], [-110, 84, Math.PI / 2], [126, 63, 0], [42, 150, 0]]) spawns.push({ type: 'danfo', x, z, yaw });
    for (const [x, z, yaw] of [[HALF + 6.5, 70, 0], [-HALF - 6.5, -30, 0], [20, HALF + 6.5, Math.PI / 2], [-60, -HALF - 6.5, Math.PI / 2], [HALF + 6.5, -120, 0]]) spawns.push({ type: 'boat', x, z, yaw }); // at the shoreline so players can reach them
  }
  lagosStreets();
  return { colliders, parts, npcs, water, spawns };
}
export const WORLD = buildWorld();
export const NPC_SPOTS = WORLD.npcs;
export const VEHICLE_SPAWNS = WORLD.spawns;
// vehicles: seat 0 is the driver; seat offsets are local (x right, y up, z back; forward is -z)
export const VEHICLES = {
  danfo:   { name: 'Danfo', seats: [[0.65, 1.25, -1.9], [-0.65, 1.25, -0.7], [0.65, 1.25, -0.7], [-0.65, 1.25, 0.6], [0.65, 1.25, 0.6], [0, 1.25, 1.9]], r: 2.0, maxSpeed: 21, accel: 11 },
  boat:    { name: 'Speedboat', seats: [[0, 0.55, 1.5], [0, 0.55, 0.3], [-0.55, 0.55, -0.9], [0.55, 0.55, -0.9]], r: 1.6, maxSpeed: 24, accel: 13 },
  chopper: { name: 'Chopper', seats: [[-0.45, 0.95, -1.0], [0.45, 0.95, -1.0], [-1.15, 0.95, 0.6], [1.15, 0.95, 0.6]], r: 3.2, maxSpeed: 34, accel: 12 },
};
export const VKEYS = Object.keys(VEHICLES);
export function isWater(x, z) {
  if (Math.abs(x) > HALF + 3 || Math.abs(z) > HALF + 3) return Math.abs(x) < 330 && Math.abs(z) < 330;
  for (const w of WORLD.water) if (x > w.minX && x < w.maxX && z > w.minZ && z < w.maxZ) return true;
  return false;
}
export function waterLevel(x, z) { return Math.abs(x) > HALF + 3 || Math.abs(z) > HALF + 3 ? -0.8 : 0.05; }
export function seatPos(v, seat) { // world position of a seat
  const o = VEHICLES[v.type].seats[seat] || [0, 1, 0], c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return { x: v.x + o[0] * c + o[2] * s, y: v.y + o[1], z: v.z - o[0] * s + o[2] * c };
}

// ---------------------------------------------------------------- spatial grid (fast collision lookups)
const GC = 14, OFF = HALF + 40;
const grid = new Map();
const cellKey = (i, j) => i * 4096 + j;
const cellIdx = (v) => Math.floor((v + OFF) / GC);
for (const c of WORLD.colliders) {
  if (c.maxX < -OFF || c.minX > OFF || c.maxZ < -OFF || c.minZ > OFF) continue;
  for (let i = cellIdx(c.minX - 1); i <= cellIdx(c.maxX + 1); i++) for (let j = cellIdx(c.minZ - 1); j <= cellIdx(c.maxZ + 1); j++) {
    const k = cellKey(i, j);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(c);
  }
}
const EMPTY = [];
const near = (x, z) => grid.get(cellKey(cellIdx(x), cellIdx(z))) || EMPTY;
let stamp = 0;

// ---------------------------------------------------------------- physics
export function groundHeight(x, z, y, r = 0.3) {
  let g = 0;
  for (const c of near(x, z)) {
    if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r && c.top <= y + 0.6 && c.top > g) g = c.top;
  }
  return g;
}
export function pushOut(p, r, bound = HALF - 1) {
  for (const c of near(p.x, p.z)) {
    if (c.top <= p.y + 0.6 || c.bottom > p.y + 1.8) continue;
    const cx = clamp(p.x, c.minX, c.maxX), cz = clamp(p.z, c.minZ, c.maxZ);
    const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x += (dx / d) * (r - d); p.z += (dz / d) * (r - d); }
    else {
      const l = p.x - c.minX, rr = c.maxX - p.x, b = p.z - c.minZ, f = c.maxZ - p.z, m = Math.min(l, rr, b, f);
      if (m === l) p.x = c.minX - r; else if (m === rr) p.x = c.maxX + r; else if (m === b) p.z = c.minZ - r; else p.z = c.maxZ + r;
    }
  }
  p.x = clamp(p.x, -bound, bound); p.z = clamp(p.z, -bound, bound);
}
function segHitsBox(ax, az, bx, bz, c) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  if (Math.abs(dx) < 1e-9) { if (ax < c.minX || ax > c.maxX) return false; }
  else { let ta = (c.minX - ax) / dx, tb = (c.maxX - ax) / dx; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return false; }
  if (Math.abs(dz) < 1e-9) { if (az < c.minZ || az > c.maxZ) return false; }
  else { let ta = (c.minZ - az) / dz, tb = (c.maxZ - az) / dz; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return false; }
  return true;
}
export function lineOfSight(a, b) {
  const h = Math.min(a.y, b.y) + 1.4;
  stamp++;
  const i0 = cellIdx(Math.min(a.x, b.x)), i1 = cellIdx(Math.max(a.x, b.x)), j0 = cellIdx(Math.min(a.z, b.z)), j1 = cellIdx(Math.max(a.z, b.z));
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const cs = grid.get(cellKey(i, j)); if (!cs) continue;
    for (const c of cs) {
      if (c._s === stamp) continue;
      c._s = stamp;
      if (c.top < h || c.bottom > h) continue;
      if (segHitsBox(a.x, a.z, b.x, b.z, c)) return false;
    }
  }
  return true;
}
export function freeSpot(r = 1, tries = 60, cx = 0, cz = 0, rad = HALF - 4) {
  for (let t = 0; t < tries; t++) {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * rad;
    const x = clamp(cx + Math.cos(a) * d, -HALF + 3, HALF - 3), z = clamp(cz + Math.sin(a) * d, -HALF + 3, HALF - 3);
    if (!near(x, z).some((c) => x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r)) return { x, z };
  }
  return { x: clamp(cx, -HALF + 3, HALF - 3), z: clamp(cz, -HALF + 3, HALF - 3) };
}
export function locationAt(x, z) {
  let best = null, bd = Infinity;
  for (const l of LOCATIONS) { const d = Math.hypot(x - l.x, z - l.z); if (d < l.r && d < bd) { bd = d; best = l; } }
  return best;
}

// Aboki kiosks: one near every named place, on open ground (same spots on server + every phone)
export const ABOKI_SPOTS = LOCATIONS.map((L) => {
  for (let k = 0; k < 40; k++) {
    const a = k * 2.4, rr = 6 + k * 1.2, x = L.x + Math.cos(a) * rr, z = L.z + Math.sin(a) * rr;
    if (Math.abs(x) < HALF - 6 && Math.abs(z) < HALF - 6 && !isWater(x, z) && groundHeight(x, z, 40) < 0.6 && groundHeight(x + 1.5, z, 40) < 0.6 && groundHeight(x, z + 1.5, 40) < 0.6) return { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, name: L.name };
  }
  return null;
}).filter(Boolean);
export const SHOP = {
  medkit: { name: 'Agbo (+40 HP)', price: 150 }, armor: { name: 'Ankara vest (+50 armour)', price: 250 }, ammo: { name: 'Ammo box', price: 100 },
  cutlass: { name: 'Cutlass', price: 150 }, deagle: { name: 'Oga Deagle', price: 350 }, uzi: { name: 'Area Boy Uzi', price: 400 },
  m4: { name: 'Eko M4', price: 600 }, dmr: { name: 'Third Mainland DMR', price: 700 }, rpg: { name: 'Oyinbo RPG', price: 1200 },
};
