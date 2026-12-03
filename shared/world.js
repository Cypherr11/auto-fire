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
// Battle pass: 30 tiers, one every 400 account XP. Rewards are cosmetic.
export const PASS = Array.from({ length: 30 }, (_, i) => {
  const t = i + 1, R = [
    ['title', 'Fresh Boy'], ['skin', 'Naija Green', 0x2fbf71], ['title', 'Area Commander'], ['skin', 'Ankara', 0xff8a00], ['card', 'Eko Sunset'], ['title', 'Agbero Chairman'],
    ['skin', 'Desert Camo', 0xc2a46b], ['title', 'Lagos Big Boy'], ['skin', 'Midnight', 0x3a3f58], ['card', 'Third Mainland'], ['title', 'Jollof General'], ['skin', 'Chrome', 0xd8dde3],
    ['title', 'Odogwu'], ['skin', 'Royal Purple', 0x8f5bd6], ['card', 'Owambe Night'], ['title', 'Eko Legend'], ['skin', 'Blood Red', 0xc1121f], ['title', 'No Gree For Anybody'],
    ['skin', 'Ocean', 0x1f8fbf], ['card', 'Bar Beach'], ['title', 'Oga Patapata'], ['skin', 'Gold', 0xffc93c], ['title', 'Sharp Shooter'], ['skin', 'Ivory', 0xf1e9d2],
    ['card', 'Harmattan'], ['title', 'Kabiyesi'], ['skin', 'Neon', 0x39ff14], ['title', 'Baba Nla'], ['skin', 'Diamond', 0x9ef0ff], ['title', 'AUTO FIRE KING 👑'],
  ][i];
  return { tier: t, xp: t * 400, type: R[0], name: R[1], value: R[2] };
});
export const LADDER = ['uzi', 'smg', 'dbarrel', 'shotgun', 'm4', 'rifle', 'lmg', 'dmr', 'sniper', 'deagle', 'pistol', 'knife']; // Gun Game order
export const THROWABLES = { frag: { name: 'Frag grenade', icon: '💣', fuse: 3.2, dmg: 100, r: 6.5 }, molotov: { name: 'Molotov (Ogogoro bottle)', icon: '🔥', fuse: 4, dps: 20, r: 3.8, burn: 5, impact: true } };
export const THROW_SPEED = 17;
// Grenade flight: gravity, bounces off the ground and walls, rolls to a stop. Same on server and phones.
// Returns points every 1/30 s until 'time' runs out (or the first hit, for impact grenades).
export function throwPath(p, v, time, impact = false) {
  const dt = 1 / 30, pts = [[p.x, p.y, p.z]]; let x = p.x, y = p.y, z = p.z, vx = v.x, vy = v.y, vz = v.z;
  for (let t = 0; t < time; t += dt) {
    vy -= 20 * dt;
    let nx = x + vx * dt, ny = y + vy * dt, nz = z + vz * dt;
    const q = { x: nx, y: ny, z: nz }; pushOut(q, 0.12);
    if (Math.abs(q.x - nx) + Math.abs(q.z - nz) > 1e-4) { if (impact) { pts.push([q.x, ny, q.z]); return pts; } vx *= -0.4; vz *= -0.4; nx = q.x; nz = q.z; } // wall bounce
    const g = groundHeight(nx, nz, y + 0.3, 0.1);
    if (ny <= g + 0.08) { // ground: bounce + roll
      ny = g + 0.08;
      if (impact) { pts.push([nx, ny, nz]); return pts; }
      vy = Math.abs(vy) > 2 ? -vy * 0.35 : 0; vx *= 0.72; vz *= 0.72;
    }
    x = nx; y = ny; z = nz; pts.push([x, y, z]);
  }
  return pts;
}
// outfits unlocked by account level (uniform colour)
export const OUTFITS = [
  { name: 'Standard', lvl: 1, tint: 0xffffff }, { name: 'Ankara Green', lvl: 2, tint: 0x9fe0a0 }, { name: 'Lagos Night', lvl: 3, tint: 0x4a4a4a },
  { name: 'Agbada Gold', lvl: 5, tint: 0xffd27a }, { name: 'Eko Camo', lvl: 7, tint: 0x8a9a6a }, { name: 'Owambe Purple', lvl: 10, tint: 0xc9a0ff }, { name: 'Oga at the Top', lvl: 15, tint: 0xff8a8a },
];
export const LOOT_PLAN = { rifle: 12, m4: 10, lmg: 4, smg: 12, uzi: 10, deagle: 6, shotgun: 10, dbarrel: 6, sniper: 4, dmr: 5, rpg: 3, bottle: 8, knife: 6, dagger: 4, plank: 8, cutlass: 5, ammo: 45, medkit: 28, armor: 16, cash: 60, frag: 16, molotov: 12, scope: 8, extmag: 8, grip: 8 };
export const ATTACH = { scope: { name: 'Red-dot scope', icon: '🔭', desc: 'ADS: zoom + 35% tighter aim' }, extmag: { name: 'Extended mag', icon: '📦', desc: '+50% magazine' }, grip: { name: 'Grip', icon: '✊', desc: '-35% recoil and spread' } };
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

// ---------------------------------------------------------------- terrain: hills + valleys everywhere
// Same numbers on the server and every phone. Landmarks sit on flat "pads"; the coast slopes into the sea.
const PADS = []; // { x, z, r, h }
function rawH(x, z) {
  const n = 5.5 * Math.sin(x / 31 + 0.7) * Math.cos(z / 27 - 1.1) + 3.5 * Math.sin((x * 0.8 + z) / 19 + 2) * Math.cos((x - z * 0.6) / 23) + 1.6 * Math.sin(x / 11 + z / 13);
  const hills = 18 * Math.exp(-((x - 95) ** 2 + (z + 15) ** 2) / 1400) + 13 * Math.exp(-((x + 100) ** 2 + (z - 25) ** 2) / 1200)
    + 11 * Math.exp(-((x - 15) ** 2 + (z - 125) ** 2) / 1000) + 9 * Math.exp(-((x + 40) ** 2 + (z + 60) ** 2) / 900);
  const e = Math.max(Math.abs(x), Math.abs(z));
  if (e > HALF - 2) return 0.15 - (e - HALF + 2) * 0.12; // beach slopes into the sea
  const t = clamp((HALF - 2 - e) / 34, 0, 1), edge = t * t * (3 - 2 * t);
  return Math.max(0.15, (5 + n + hills) * edge + 0.15 * (1 - edge));
}
export function terrainH(x, z) {
  let h = rawH(x, z);
  for (const p of PADS) {
    const dx = x - p.x, dz = z - p.z, R = p.r + 16;
    if (dx > R || dx < -R || dz > R || dz < -R) continue;
    const d = Math.hypot(dx, dz);
    if (d < R) { const t = d < p.r ? 1 : 1 - (d - p.r) / 16, s = t * t * (3 - 2 * t); h += (p.h - h) * s; }
  }
  return h;
}
// roads (axis-aligned so the minimap stays simple); painted onto the terrain by the game
export const YARD = { x: -150, z: -150 }; // Kirikiri comeback pit
export const ROADS = [
  [-150, -78, 150, -78], [-150, 0, -30, 0], [30, 0, 150, 0], [-150, 85, 150, 85],
  [0, -150, 0, -30], [0, 30, 0, 150], [-75, -150, -75, 150], [75, -150, 75, 150],
];
export function onRoad(x, z, extra = 0) {
  for (const [x1, z1, x2, z2] of ROADS) {
    const cx = clamp(x, Math.min(x1, x2), Math.max(x1, x2)), cz = clamp(z, Math.min(z1, z2), Math.max(z1, z2));
    if (Math.hypot(x - cx, z - cz) < 4.5 + extra) return true;
  }
  return false;
}

export const LOCATIONS = [
  { name: 'Freedom Square', x: 0, z: 0, r: 34 },
  { name: 'Eko Central', x: -108, z: -112, r: 40 },
  { name: 'Fort Lion Barracks', x: 10, z: -118, r: 38 },
  { name: 'Oja Market', x: 112, z: -112, r: 34 },
  { name: 'Radio Hill', x: 95, z: -15, r: 22 },
  { name: 'National Stadium', x: 45, z: 55, r: 34 },
  { name: 'Lekki Estate', x: 112, z: 112, r: 38 },
  { name: 'Bar Beach', x: 150, z: 40, r: 22 },
  { name: 'Makoko Creek', x: -112, z: 108, r: 34 },
  { name: 'Ojota Motor Park', x: -140, z: -40, r: 24 },
  { name: 'Ofada Farm', x: -35, z: 135, r: 30 },
  { name: 'Mobil Junction', x: -60, z: -45, r: 16 },
  { name: 'Ikoyi Villa', x: -100, z: 25, r: 16 },
  { name: 'Old Town', x: -40, z: 45, r: 28 },
  { name: 'Agege Village', x: 45, z: -50, r: 22 },
];

// ---------------------------------------------------------------- map generation
// Returns plain data: `parts` (what to draw) + `colliders` (what blocks movement/bullets) + lootSpots inside buildings.
function buildIsland() {
  const rng = mulberry32(2026);
  const mr = (a, b) => a + (b - a) * rng();
  const pk = (arr) => arr[Math.floor(rng() * arr.length)];
  const colliders = [], parts = [], npcs = [], water = [], spawns = [], lootSpots = [];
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
  const pad = (x, z, r, h) => { PADS.push({ x, z, r, h: h ?? clamp(rawH(x, z), 0.8, 40) }); return PADS[PADS.length - 1].h; };
  const G = (x, z) => terrainH(x, z);
  const clear = (x, z, w, d) => !onRoad(x, z, Math.max(w, d) / 2 + 1);
  const palm = (x, z) => {
    const h = mr(5, 9), rots = [], y = G(x, z);
    for (let i = 0; i < 7; i++) rots.push((i / 7) * Math.PI * 2 + rng() * 0.6);
    parts.push({ k: 'palm', x, y, z, h, rots });
    col(x - 0.3, x + 0.3, z - 0.3, z + 0.3, y, y + h);
  };
  const tree = (x, z) => { // bush trees on the hills (cover + forests)
    const y = G(x, z), h = mr(4, 7), r = mr(1.6, 2.6);
    cyl(x, y, z, 0.2, 0.3, h * 0.45, 0x5b3a1e, true, 6);
    cone(x, y + h * 0.3, z, r, h * 0.75, pk([0x2f6b2a, 0x3b7d32, 0x2a5e2a]), 7);
  };
  const cover = (x, z) => {
    const y = G(x, z), r = rng();
    if (r < 0.45) box('plain', x, y, z, 1.3, 1.3, 1.3, 0x8a5a2b);
    else if (r < 0.75) box('plain', x, y, z, 3, 1.1, 0.9, 0xb8a98e, true, false, pk([0, Math.PI / 2])); // sandbags
    else { cyl(x, y, z, 0.45, 0.45, 1.2, pk([0x1d3557, 0xc1121f, 0x2a9d8f]), true, 10); } // drum
  };
  const lamp = (x, z) => { const y = G(x, z); cyl(x, y, z, 0.08, 0.1, 6.3, 0x555555, true, 6); box('plain', x, y + 6.3, z, 0.25, 0.2, 1.4, 0x3a3a3a, false); box('lamp', x, y + 6.15, z + 0.55, 0.35, 0.12, 0.5, 0xfff3c4, false); };

  // Enterable building: walls with a door gap, floors joined by stairs, loot inside.
  // side: which wall has the door ('n' -z, 's' +z, 'w' -x, 'e' +x)
  const house = (x, z, w, d, floors, color, side = 's', pitched = floors === 1) => {
    const y0 = G(x, z), H = 3.2, T = 0.3, DW = 1.7, DH = 2.4;
    const wallX = (zc, yb, door) => { // wall running along x at z = zc
      if (!door) return box('build', x, yb, zc, w, H, T, color, true, true);
      const a = (w - DW) / 2;
      box('build', x - w / 2 + a / 2, yb, zc, a, H, T, color, true, true); box('build', x + w / 2 - a / 2, yb, zc, a, H, T, color, true, true);
      box('build', x, yb + DH, zc, DW, H - DH, T, color, true, false);
    };
    const wallZ = (xc, yb, door) => { // wall running along z at x = xc
      if (!door) return box('build', xc, yb, z, T, H, d, color, true, true);
      const a = (d - DW) / 2;
      box('build', xc, yb, z - d / 2 + a / 2, T, H, a, color, true, true); box('build', xc, yb, z + d / 2 - a / 2, T, H, a, color, true, true);
      box('build', xc, yb + DH, z, T, H - DH, DW, color, true, false);
    };
    const sx0 = x + w / 2 - T - 1.3, zs = z - d / 2 + T + 0.3; // stairwell (east side, climbing towards +z)
    for (let f = 0; f < floors; f++) {
      const yb = y0 + f * H, g = f === 0;
      wallX(z - d / 2 + T / 2, yb, g && side === 'n'); wallX(z + d / 2 - T / 2, yb, g && side === 's');
      wallZ(x - w / 2 + T / 2, yb, g && side === 'w'); wallZ(x + w / 2 - T / 2, yb, g && side === 'e');
      if (g && w >= 9) { // inner wall with a doorway: two rooms
        const a = (d - DW) / 2 - T;
        box('plain', x - 1, yb, z - d / 2 + T + a / 2, 0.2, H, a, 0xe8e0d0); box('plain', x - 1, yb, z + d / 2 - T - a / 2, 0.2, H, a, 0xe8e0d0);
      }
      if (f > 0) { // floor slab with a hole over the stairs
        const top = yb, y = top - 0.2;
        box('plain', (x - w / 2 + sx0) / 2, y, z, sx0 - (x - w / 2), 0.2, d, 0xb5a48a);
        const zz0 = zs + 3.2, zz1 = z + d / 2; box('plain', (sx0 + x + w / 2) / 2, y, (zz0 + zz1) / 2, x + w / 2 - sx0, 0.2, zz1 - zz0, 0xb5a48a);
        for (let i = 0; i < 8; i++) box('plain', sx0 + 0.65, yb - H, zs + i * 0.4 + 0.2, 1.3, (i + 1) * 0.4, 0.4, 0x9c8a70); // stairs from the floor below
      }
      lootSpots.push({ x: x - w / 4, y: yb, z: z + d / 5 }, { x: x - w / 2 + 1.2, y: yb, z: z - d / 2 + 1.2 });
      if (d >= 6) { box('plain', x - w / 4, yb, z - d / 2 + 0.9, Math.min(2, w / 3), 0.85, 0.8, pk([0x6b4226, 0x8b5a2b, 0x5a3a22])); } // table / counter
      if (w >= 8 && d >= 7) box('plain', x - w / 2 + 0.65, yb, z + d / 2 - 1.4, 0.9, 0.55, 2, pk([0xc1121f, 0x1d3557, 0x2a9d8f])); // bed / couch
      if (w >= 9) lootSpots.push({ x: x + w / 5 - 1.2, y: yb, z: z + d / 2 - 1.3 });
    }
    const topY = y0 + floors * H;
    if (pitched) { box('plain', x, topY - 0.15, z, w, 0.15, d, 0x8a7a66, true); roof(x, topY, z, w + 0.8, d + 0.8, 1.8, pk([0x8d2b1f, 0x5a5a5a, 0x3f6e8c, 0x7a4b2a]), w >= d); }
    else { box('plain', x, topY - 0.2, z, w, 0.2, d, 0x8a7a66, true); for (const s of [-1, 1]) { box('plain', x, topY, z + s * (d / 2 - 0.1), w, 0.7, 0.2, color); box('plain', x + s * (w / 2 - 0.1), topY, z, 0.2, 0.7, d, color); } }
    return topY;
  };
  const tower = (x, z, w, d, h, color) => { const y = G(x, z); box('build', x, y, z, w, h, d, color, true, true); box('plain', x, y + h, z, w * 0.5, 2.5, d * 0.5, 0x777777); };

  // ---------- pads first (so every height below is final)
  const sq = pad(0, 0, 30), cbd = pad(-108, -112, 34), brk = pad(10, -118, 34), mkt = pad(112, -112, 30);
  pad(95, -15, 10); pad(45, 55, 31); pad(112, 112, 34); pad(-100, 95, 22, 1.4); pad(-132, 130, 13, -0.7);
  pad(-140, -40, 20); pad(-150, -150, 15); pad(-35, 135, 28); pad(-60, -45, 11); pad(-100, 25, 13); pad(-40, 45, 26); pad(45, -50, 18);

  // ---------- Freedom Square: plaza, statue, shops around the edge
  box('plain', 0, sq - 0.05, 0, 44, 0.1, 44, 0xcfc4ae, false);
  cyl(0, sq, 0, 3.2, 3.6, 1.2, 0x9e9e9e); cyl(0, sq + 1.2, 0, 0.9, 1.1, 4, 0xb08d57); cone(0, sq + 5.2, 0, 1.4, 2.4, 0x008751);
  for (const [fx, fz] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) { cyl(fx, sq, fz, 0.08, 0.08, 9, 0xdddddd, true, 6); box('plain', fx + 0.9, sq + 7.6, fz, 1.8, 1.1, 0.05, 0x008751, false); }
  for (const [hx, hz, sd] of [[-22, -8, 'e'], [-22, 10, 'e'], [22, -9, 'w'], [22, 9, 'w'], [-8, -23, 's'], [9, 23, 'n']]) house(hx, hz, 8, 7, 1, pk(WALLS), sd);
  for (let i = 0; i < 6; i++) cover(mr(-15, 15), mr(-15, 15));

  // ---------- Eko Central: a few towers + enterable offices
  tower(-122, -126, 14, 14, 42, 0x9db4c0); tower(-95, -130, 12, 12, 30, 0xeeeeee); tower(-128, -98, 12, 16, 24, 0x8ecae6);
  house(-100, -104, 12, 10, 3, 0xe8d9b5, 'e', false); house(-86, -122, 10, 9, 2, 0xf2c14e, 'n', false);
  for (let i = 0; i < 6; i++) cover(mr(-125, -85), mr(-95, -88));
  sign(-108, cbd + 9, -86, 8, 2, 0, 0);

  // ---------- Fort Lion Barracks: walls, gate, barracks, hangar, watchtowers, helipad
  for (const [x1, z1, x2, z2] of [[-20, -146, 40, -146], [-20, -90, -6, -90], [26, -90, 40, -90]]) box('plain', (x1 + x2) / 2, brk, (z1 + z2) / 2, x2 - x1, 2.6, 0.5, 0xb5b09a);
  for (const xx of [-20, 40]) box('plain', xx, brk, -118, 0.5, 2.6, 56, 0xb5b09a);
  house(-6, -132, 14, 7, 1, 0x6b7d4e, 's'); house(-6, -112, 14, 7, 1, 0x6b7d4e, 'n'); house(26, -105, 9, 7, 2, 0x7d8a5c, 'w', false);
  { const hx = 22, hz = -132, y = G(hx, hz); // hangar: open front
    box('build', hx - 8, y, hz, 0.4, 8, 16, 0x777777, true, false); box('build', hx + 8, y, hz, 0.4, 8, 16, 0x777777, true, false); box('build', hx, y, hz - 8, 16, 8, 0.4, 0x777777, true, false);
    roof(hx, y + 8, hz, 17, 17, 2.5, 0x5a5a5a, false); box('plain', hx, y + 7.8, hz, 16, 0.2, 16, 0x666666);
    lootSpots.push({ x: hx - 4, y, z: hz - 4 }, { x: hx + 4, y, z: hz - 3 }, { x: hx, y, z: hz + 2 }); }
  for (const [tx, tz] of [[-18, -144], [38, -144], [-18, -92], [38, -92]]) { const y = G(tx, tz); for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) cyl(tx + ox, y, tz + oz, 0.12, 0.12, 6, 0x5b3a1e, true, 5); box('plain', tx, y + 6, tz, 3, 0.2, 3, 0x6b4f2a); box('plain', tx, y + 7, tz, 3.2, 0.2, 3.2, 0x4a3a28, false); }
  for (let i = 0; i < 10; i++) cover(mr(-16, 36), mr(-142, -96));
  { const x = 10, z = -100, y = G(x, z); box('plain', x, y + 0.02, z, 11, 0.07, 11, 0x4a4a4a, false); spawns.push({ type: 'chopper', x, z, yaw: 0 }); }

  // ---------- Oja Market: stall rows + warehouses + traders
  const flagC = [0x008751, 0xffffff, 0xffb703, 0xe63946, 0x3a86ff];
  for (const rz of [-124, -112, -100]) for (let sx = 96; sx <= 128; sx += 6.5) {
    const y = G(sx, rz), c = pk([0xe63946, 0xffb703, 0x2a9d8f, 0x3a86ff, 0xff006e]);
    for (const [ox, oz] of [[-2.4, -1.4], [2.4, -1.4], [-2.4, 1.4], [2.4, 1.4]]) cyl(sx + ox, y, rz + oz, 0.06, 0.06, 2.6, 0x444444, false, 5);
    box('plain', sx, y + 2.6, rz, 5.4, 0.12, 3.4, c, false); box('plain', sx, y, rz + 0.8, 4.4, 0.95, 1.2, 0x8b5a2b);
    if (rng() < 0.6) npcs.push({ kind: 'trader', x: sx, z: rz - 0.6, yaw: Math.PI });
  }
  for (const z of [-118, -106]) for (let x = 95; x < 130; x += 1.4) box('plain', x, mkt + 4.2 - Math.abs(Math.sin((x - 95) / 11)) * 0.6, z, 0.5, 0.5, 0.03, flagC[Math.round(x * 3) % flagC.length], false);
  house(132, -128, 12, 9, 1, 0xd9776a, 'w'); house(132, -98, 10, 8, 2, 0xf4a259, 'w', false);
  sign(112, mkt + 6, -88, 9, 2, 0, 3);

  // ---------- Radio Hill: lattice tower + bunker on the highest hill
  { const x = 95, z = -15, y = G(x, z);
    for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) beam([x + ox, y, z + oz], [x + ox * 0.2, y + 34, z + oz * 0.2], 0.25, 0xc1121f);
    for (let k = 1; k < 7; k++) { const s = 1 - k / 8.5, yy = y + k * 5; beam([x - 2 * s, yy, z - 2 * s], [x + 2 * s, yy, z - 2 * s], 0.15, 0xdddddd); beam([x - 2 * s, yy, z + 2 * s], [x + 2 * s, yy, z + 2 * s], 0.15, 0xdddddd); }
    col(x - 2.2, x + 2.2, z - 2.2, z + 2.2, y, y + 30); box('lamp', x, y + 34, z, 0.6, 0.6, 0.6, 0xff3030, false);
    house(x - 9, z + 6, 7, 6, 1, 0x9e9e9e, 'w', false); }

  // ---------- National Stadium: ring of stands with entrances, pitch
  { const x = 45, z = 55, y = G(x, z);
    box('plain', x, y - 0.05, z, 34, 0.1, 22, 0x3f9b3a, false); box('plain', x, y, z, 0.2, 0.02, 22, 0xffffff, false);
    for (let k = 0; k < 20; k++) { if (k % 5 === 0) continue; const a = (k / 20) * Math.PI * 2, rx = x + Math.cos(a) * 27, rz = z + Math.sin(a) * 21;
      box('build', rx, y, rz, 9, 6 + (k % 2), 3, k % 2 ? 0x008751 : 0xf5f5f5, true, false, -a + Math.PI / 2); }
    for (let i = 0; i < 6; i++) cover(x + mr(-14, 14), z + mr(-8, 8)); }

  // ---------- Lekki Estate: spread-out houses with fences
  for (const [hx, hz] of [[96, 94], [118, 92], [140, 96], [96, 116], [120, 118], [140, 122], [104, 136]]) {
    if (!clear(hx, hz, 10, 9)) continue;
    const fl = rng() < 0.4 ? 2 : 1;
    house(hx, hz, 10, 8, fl, pk(WALLS), pk(['s', 'n', 'w']), fl === 1);
    box('plain', hx, G(hx, hz), hz + 6.5, 13, 1.1, 0.2, 0xdddddd); palm(hx + 6, hz + 5);
  }
  { const x = 135, z = 140, y = G(x, z); box('plain', x, y + 0.02, z, 11, 0.07, 11, 0x4a4a4a, false); spawns.push({ type: 'chopper', x, z, yaw: 0 }); }

  // ---------- Bar Beach: shacks + palms by the sea
  for (let z = 10; z <= 70; z += 15) { house(146, z, 6, 5, 1, pk([0xffb703, 0x2a9d8f, 0xe63946]), 'w'); palm(155, z + 6); palm(140, z - 6); }
  sign(138, G(138, 40) + 4, 40, 8, 2, Math.PI / 2, 9);

  // ---------- Makoko Creek: pond + stilt-ish village
  { water.push({ minX: -145, maxX: -119, minZ: 117, maxZ: 143 }); box('water', -132, -0.3, 130, 26, 0.35, 26, 0x1f6e7e, false);
    for (const [hx, hz] of [[-110, 86], [-96, 100], [-112, 106], [-90, 86]]) house(hx, hz, 7, 6, 1, pk([0x7a5a3a, 0x8b6b4a, 0x6b4a2a]), pk(['s', 'e', 'n']));
    spawns.push({ type: 'boat', x: -128, z: 126, yaw: 0 }); }

  // ---------- Motor park: danfos, sheds, agberos
  for (const z of [-52, -28]) { const y = G(-140, z); for (const xx of [-150, -130]) cyl(xx, y, z, 0.1, 0.1, 4, 0x555555, true, 6); box('plain', -140, y + 4, z, 22, 0.2, 6, 0xffb703, false); }
  house(-152, -40, 6, 8, 1, 0xf2c14e, 'e');
  for (const [ox, oz] of [[-10, -10], [8, 6], [-2, 10], [6, -8]]) npcs.push({ kind: 'agbero', x: -140 + ox, z: -40 + oz, yaw: rng() * 6 });

  // ---------- Ofada Farm: fields, barns, silo
  for (const [fx, fz, c] of [[-50, 125, 0x8a7a3a], [-20, 125, 0x6b8f3a], [-50, 147, 0x6b8f3a], [-20, 147, 0x9a7a4a]]) box('plain', fx, G(fx, fz) - 0.03, fz, 24, 0.08, 18, c, false);
  house(-35, 118, 12, 9, 1, 0x9b2226, 's'); house(-8, 140, 9, 7, 1, 0x9b2226, 'w');
  { const y = G(-60, 136); cyl(-60, y, 136, 3, 3, 12, 0xbbbbbb, true, 14); cone(-60, y + 12, 136, 3.2, 2.5, 0x888888, 14); }

  // ---------- Mobil Junction (fuel station)
  { const x = -60, z = -45, y = G(x, z); for (const [ox, oz] of [[-5, -3], [5, -3], [-5, 3], [5, 3]]) cyl(x + ox, y, z + oz, 0.2, 0.2, 5, 0xdddddd, true, 8);
    box('plain', x, y + 5, z, 13, 0.5, 9, 0xc1121f, false); for (const ox of [-2.5, 2.5]) box('plain', x + ox, y, z, 1, 1.6, 0.7, 0xeeeeee);
    house(x, z - 11, 8, 6, 1, 0xeeeeee, 's', false); }

  // ---------- Ikoyi Villa on the west hill
  house(-100, 25, 14, 11, 2, 0xf5f5f5, 'e', false); palm(-90, 34); palm(-110, 15);

  // ---------- Old Town + Agege Village: houses spread out with room between them
  for (const [hx, hz] of [[-55, 30], [-30, 32], [-52, 58], [-26, 60], [-40, 45]]) if (clear(hx, hz, 9, 8)) house(hx, hz, 9, 8, rng() < 0.35 ? 2 : 1, pk(WALLS), pk(['s', 'n', 'e', 'w']));
  for (const [hx, hz] of [[35, -42], [56, -40], [40, -62], [58, -60]]) if (clear(hx, hz, 8, 7)) house(hx, hz, 8, 7, 1, pk(WALLS), pk(['s', 'n', 'e', 'w']));

  // ---------- lone farmhouses + shacks out in the hills (CoD-style points of interest)
  for (const [hx, hz] of [[-130, -140], [140, -60], [-20, -50], [100, 40], [-150, 60], [20, 100], [-90, -70], [130, 150], [-60, 160], [60, 150]]) if (clear(hx, hz, 8, 7)) house(hx, hz, 7, 6, 1, pk(WALLS), pk(['s', 'n', 'e', 'w']));

  // ---------- Kirikiri Yard: walled 1v1 comeback pit (no doors, roofed by an invisible net so nobody drops in)
  { const x = YARD.x, z = YARD.z, y = G(x, z), W = 26, Hh = 9;
    for (const s of [-1, 1]) { box('build', x, y, z + s * W / 2, W + 0.6, Hh, 0.6, 0x8a8478, true, false); box('build', x + s * W / 2, y, z, 0.6, Hh, W, 0x8a8478, true, false); }
    for (const [ox, oz] of [[-4, -5], [4, 5], [0, 0], [-6, 6], [6, -6]]) box('plain', x + ox, y, z + oz, 1.6, 1.3, 1.6, 0x8a5a2b);
    col(x - W / 2, x + W / 2, z - W / 2, z + W / 2, y + Hh, y + Hh + 0.3);
    sign(x, y + Hh + 1.6, z + W / 2 + 0.5, 9, 1.8, 0, 6); }

  // ---------- roads: lamps, okadas, bus stops, billboards
  for (const [x1, z1, x2, z2] of ROADS) {
    const len = Math.hypot(x2 - x1, z2 - z1), dx = (x2 - x1) / len, dz = (z2 - z1) / len;
    parts.push({ k: 'box', list: 'road', x: (x1 + x2) / 2, y: 0, z: (z1 + z2) / 2, w: Math.abs(x2 - x1) || 9, h: 0.05, d: Math.abs(z2 - z1) || 9, color: 0x333333 }); // minimap only
    for (let t = 20; t < len; t += 34) { const x = x1 + dx * t + dz * 6, z = z1 + dz * t - dx * 6; if (!onRoad(x, z, 0.5)) lamp(x, z); }
  }
  for (const [x, z, i] of [[-75, -20, 1], [75, 30, 2], [-30, 85, 4], [30, -78, 6], [0, -60, 7], [0, 110, 8]]) sign(x + 7, G(x + 7, z) + 4.5, z, 7, 1.8, Math.PI / 2, i);
  for (const [x, z] of [[-75, 0], [75, 85], [0, 85], [-75, -78], [75, -78]]) { const y = G(x + 6, z + 6); box('plain', x + 6, y + 0.45, z + 6, 0.3, 0.4, 1.4, 0xc1121f); npcs.push({ kind: 'okada', x: x + 7, z: z + 6, yaw: Math.PI / 2 }); }

  // ---------- nature: palms near the coast, forests on the hills, rocks + cover everywhere
  for (let i = 0; i < 70; i++) { const x = mr(-HALF + 8, HALF - 8), z = mr(-HALF + 8, HALF - 8); if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 30 && !onRoad(x, z, 2)) palm(x, z); }
  let trees = 0;
  for (let i = 0; i < 900 && trees < 170; i++) {
    const x = mr(-HALF + 10, HALF - 10), z = mr(-HALF + 10, HALF - 10);
    if (onRoad(x, z, 3) || PADS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + 4)) continue;
    if (rawH(x, z) < 6 && rng() < 0.7) continue; // forests grow mostly on the hills
    tree(x, z); trees++;
  }
  for (let i = 0; i < 60; i++) { const x = mr(-150, 150), z = mr(-150, 150); if (!onRoad(x, z, 2) && !PADS.some((p) => Math.hypot(x - p.x, z - p.z) < p.r)) { const y = G(x, z); box('plain', x, y - 0.3, z, mr(1.5, 3.5), mr(1, 2.2), mr(1.5, 3), 0x8a8478, true, false, mr(0, 3)); } }
  for (let i = 0; i < 50; i++) { const x = mr(-150, 150), z = mr(-150, 150); if (!onRoad(x, z, 1)) cover(x, z); }

  // ---------- vehicles
  for (const [x, z, yaw] of [[-140, -40, 0], [-136, -30, 0], [-75, 40, 0], [75, -30, 0], [0, -100, 0], [-30, 85, Math.PI / 2], [110, 85, Math.PI / 2], [40, 0, Math.PI / 2]]) spawns.push({ type: 'danfo', x, z, yaw });
  for (const [x, z, yaw] of [[-70, -10, 0], [80, 20, 0], [6, 60, Math.PI / 2], [-80, 100, 0], [70, -90, 0], [-20, -78, Math.PI / 2], [120, 85, Math.PI / 2], [-130, -70, 0]]) spawns.push({ type: 'okada', x, z, yaw });
  for (const [x, z, yaw] of [[-140, -25, 0], [110, -80, Math.PI / 2], [-40, 90, Math.PI / 2], [30, 0, Math.PI / 2], [80, 120, 0]]) spawns.push({ type: 'keke', x, z, yaw });
  for (const [x, z, yaw] of [[HALF + 6.5, 70, 0], [-HALF - 6.5, -30, 0], [20, HALF + 6.5, Math.PI / 2], [-60, -HALF - 6.5, Math.PI / 2], [HALF + 6.5, -120, 0]]) spawns.push({ type: 'boat', x, z, yaw });
  return { colliders, parts, npcs, water, spawns, lootSpots };
}
export const WORLD = buildIsland();
export const NPC_SPOTS = WORLD.npcs;
export const VEHICLE_SPAWNS = WORLD.spawns;
// vehicles: seat 0 is the driver; seat offsets are local (x right, y up, z back; forward is -z)
export const VEHICLES = {
  danfo:   { name: 'Danfo', seats: [[0.65, 1.25, -1.9], [-0.65, 1.25, -0.7], [0.65, 1.25, -0.7], [-0.65, 1.25, 0.6], [0.65, 1.25, 0.6], [0, 1.25, 1.9]], r: 2.0, maxSpeed: 21, accel: 11 },
  boat:    { name: 'Speedboat', seats: [[0, 0.55, 1.5], [0, 0.55, 0.3], [-0.55, 0.55, -0.9], [0.55, 0.55, -0.9]], r: 1.6, maxSpeed: 24, accel: 13 },
  okada:   { name: 'Okada', seats: [[0, 1.0, 0.1], [0, 1.05, 0.75]], r: 0.9, maxSpeed: 27, accel: 15 },
  keke:    { name: 'Keke Napep', seats: [[0, 1.0, -0.5], [-0.45, 1.0, 0.7], [0.45, 1.0, 0.7]], r: 1.3, maxSpeed: 17, accel: 9 },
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
  let g = terrainH(x, z);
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
  { const dist = Math.hypot(b.x - a.x, b.z - a.z), n = Math.min(14, Math.floor(dist / 10)); // hills block sight too
    for (let k = 1; k < n; k++) { const t = k / n; if (terrainH(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > a.y + (b.y - a.y) * t + 1.3) return false; } }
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
    if (Math.abs(x) < HALF - 6 && Math.abs(z) < HALF - 6 && !isWater(x, z) && !onRoad(x, z, 1) && [[0, 0], [1.5, 0], [0, 1.5], [-1.5, 0], [0, -1.5]].every(([ox, oz]) => groundHeight(x + ox, z + oz, 80) - terrainH(x + ox, z + oz) < 0.05)) return { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, name: L.name };
  }
  return null;
}).filter(Boolean);
export const SHOP = {
  medkit: { name: 'Agbo (+40 HP)', price: 150 }, armor: { name: 'Ankara vest (+50 armour)', price: 250 }, ammo: { name: 'Ammo box', price: 100 },
  cutlass: { name: 'Cutlass', price: 150 }, deagle: { name: 'Oga Deagle', price: 350 }, uzi: { name: 'Area Boy Uzi', price: 400 },
  scope: { name: 'Red-dot scope', price: 300 }, extmag: { name: 'Extended mag', price: 250 }, grip: { name: 'Grip', price: 250 },
  frag: { name: 'Frag grenade', price: 200 }, molotov: { name: 'Molotov', price: 150 },
  m4: { name: 'Eko M4', price: 600 }, dmr: { name: 'Third Mainland DMR', price: 700 }, rpg: { name: 'Oyinbo RPG', price: 1200 },
};
