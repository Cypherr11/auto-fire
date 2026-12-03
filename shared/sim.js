// AUTO FIRE — the match simulation. The server runs this for online matches; the browser
// runs the very same code for offline Training. It owns: teams, who is alive, health, zone, loot,
// vehicles, bots and kills. Each human's game sends its own position + shots; the match checks them.
import {
  WEAPONS, WKEYS, LOOT_PLAN, ZONE_PHASES, BOT_NAMES, MAX_PLAYERS, HALF, clamp, groundHeight, pushOut, lineOfSight, freeSpot,
  VEHICLES, VKEYS, VEHICLE_SPAWNS, waterLevel, seatPos, CLASSES, CKEYS, ABOKI_SPOTS, SHOP, WORLD, LADDER, THROWABLES, OUTFITS, YARD, terrainH, ATTACH, throwPath, THROW_SPEED,
} from './world.js';

const rnd = (a, b) => a + (b - a) * Math.random();
const r2 = (v) => Math.round(v * 100) / 100;
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const dist2d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const ZONE = { id: 0, name: 'the Zone', isZone: true, kills: 0, team: -1 };
export const LOBBY_WAIT = 20; // seconds the online lobby waits for more players
export const MODES = { solo: 1, duo: 2, squad: 4, tdm: 6, ffa: 1, gungame: 1, snd: 5 };
// Multiplayer arena modes: compact circle around Freedom Square / Old Town, respawns, loadouts, no loot/zone
export const ARENAS = { tdm: { teams: 2, goal: 50, time: 480 }, ffa: { teams: 10, goal: 25, time: 480 }, gungame: { teams: 10, goal: LADDER.length, time: 480, ladder: true },
  snd: { teams: 2, goal: 4, time: 1200, rounds: true, roundT: 120 } }; // Search & Destroy: team 1 attacks, first to 4 rounds
const PLANT_T = 3.5, DEFUSE_T = 5, BOMB_T = 40;
export const ARENA_R = 84, RESPAWN_T = 4;
export const PRIMARIES = ['rifle', 'm4', 'lmg', 'smg', 'uzi', 'shotgun', 'dbarrel', 'sniper', 'dmr'];
const VBOUND = HALF + 140; // vehicles (boats, choppers) may leave the island a bit

function newEnt(id, name, human, party = '') {
  return {
    id, name, human, party, team: 0, hp: 100, armor: 0, alive: true, kills: 0, ended: false, cls: 'ogun', abCd: 0, ironT: 0, invisT: 0, confT: 0, speedT: 0, downed: false, bleed: 0, reviveP: 0, rvAt: -1, reviving: 0, downedBy: null, downedW: '',
    pos: { x: 0, y: 150, z: 0 }, yaw: 0, pitch: 0, landed: false, moving: false, ads: false,
    w: 'pistol', owned: new Set(['pistol']), lastFire: -9, vid: 0, seat: -1, ramT: {},
    // bot brain
    weapon: { key: 'pistol', mag: 12 }, fireCd: 0, reloadT: 0, target: null, think: rnd(0, 0.4), reaction: 0,
    wander: null, lootGoal: null, strafe: 1, strafeT: 0, stuckT: 0, last: { x: 0, z: 0 }, skill: rnd(0.7, 1.15), vy: 0, drop: null,
  };
}

export class Match {
  constructor(send, opts = {}) {
    this.send = send; // send(toId | null for everyone, message)
    this.teamSize = opts.teamSize || 1;
    this.mode = opts.mode || 'solo';
    this.arena = ARENAS[this.mode] || null; this.score = {}; this.scoreT = 0;
    this.ents = new Map(); this.loot = new Map(); this.newLoot = []; this.vehicles = new Map();
    this.nextId = 1; this.lootId = 1;
    this.state = 'lobby'; this.lobbyT = LOBBY_WAIT; this.lobbyPing = 0; this.time = 0; this.overT = 0;
    this.zone = { cx: 0, cz: 0, r: 250, sx: 0, sz: 0, sr: 250, nx: 0, nz: 0, nr: 140, phase: 0, t: 0, mode: 'wait', dps: 0 };
  }
  get humans() { return [...this.ents.values()].filter((e) => e.human); }
  get aliveCount() { let n = 0; for (const e of this.ents.values()) if (e.alive) n++; return n; }
  aliveTeams() { const s = new Set(); for (const e of this.ents.values()) if (e.alive && !e.downed) s.add(e.team); return s; } // teams with someone still standing
  mates(e) { return [...this.ents.values()].filter((x) => x.team === e.team && x !== e); }

  addHuman(name, party = '', cls = 'ogun', prim = 'rifle', outfit = 0) {
    const id = this.nextId++;
    const e = newEnt(id, name, true, String(party || '').toUpperCase().slice(0, 8));
    e.cls = CLASSES[cls] ? cls : 'ogun';
    e.prim = PRIMARIES.includes(prim) ? prim : 'rifle';
    e.outfit = OUTFITS[outfit] ? outfit : 0;
    this.ents.set(id, e);
    return id;
  }
  removeHuman(id) {
    const e = this.ents.get(id);
    if (!e) return;
    this.leaveVehicle(e);
    this.ents.delete(id);
    if (this.state === 'playing' && e.alive) {
      this.send(null, { t: 'left', id, name: e.name });
      this.checkEnd();
    }
  }

  // ------------------------------------------------------------ start: teams, bots, loot, vehicles
  start() {
    if (this.state !== 'lobby') return;
    const ts = this.teamSize, A = this.arena, total = A ? A.teams * ts : ts * Math.floor(MAX_PLAYERS / ts);
    const teams = [];
    const humans = this.humans.sort(() => Math.random() - 0.5);
    // 1) friends with the same party code play together
    const parties = new Map();
    for (const h of humans) if (h.party && ts > 1) { if (!parties.has(h.party)) parties.set(h.party, []); parties.get(h.party).push(h); }
    for (const group of parties.values()) for (let i = 0; i < group.length; i += ts) teams.push(group.slice(i, i + ts));
    // 2) everyone else gets random teammates
    for (const h of humans) {
      if (h.party && ts > 1) continue;
      const open = teams.find((t) => t.length < ts && !t.some((m) => m.party)); // don't push strangers into a friends' party
      if (open) open.push(h); else teams.push([h]);
    }
    // 3) bots fill the empty seats
    const used = new Set(humans.map((h) => h.name));
    const names = BOT_NAMES.filter((n) => !used.has(n)).sort(() => Math.random() - 0.5);
    const newBot = () => { const id = this.nextId++, b = newEnt(id, names.pop() || `Bot${id}`, false); b.cls = CKEYS[Math.floor(Math.random() * CKEYS.length)]; b.abCd = rnd(5, 20); b.outfit = Math.floor(Math.random() * OUTFITS.length); b.aggro = Math.random() < (this.arena ? 0.3 : 0.15) /* only ~3 in 10 bots hunt hard */; this.ents.set(id, b); return b; };
    let count = humans.length;
    for (const t of teams) while (t.length < ts && count < total) { t.push(newBot()); count++; }
    while (count < total) { const t = []; for (let i = 0; i < ts && count < total; i++) { t.push(newBot()); count++; } teams.push(t); }
    // 4) team drop points: teammates land close together
    if (A) { // arena: everyone starts on the ground with a loadout
      teams.forEach((t, i) => { for (const m of t) m.team = i + 1; });
      for (const m of this.ents.values()) {
        this.score[m.team] = 0; m.deaths = 0;
        if (!m.human) m.prim = PRIMARIES[Math.floor(Math.random() * PRIMARIES.length)];
        if (A.ladder) { m.prim = LADDER[0]; m.gg = 0; }
        if (!m.human) m.weapon = { key: m.prim, mag: WEAPONS[m.prim].mag };
        m.owned = new Set(A.ladder ? [m.prim] : ['pistol', m.prim]); if (m.human) m.w = m.prim;
        if (m.human) m.nades = { frag: 1, molotov: 1 };
        this.placeArena(m, true);
        if (m.human) m.spawn = { x: m.pos.x, y: m.pos.y, z: m.pos.z };
      }
      if (A.rounds) { // two bomb sites + round state
        this.sites = [{ n: 'A', ...freeSpot(3, 80, -32, 28, 10) }, { n: 'B', ...freeSpot(3, 80, 34, -26, 10) }];
        for (const st of this.sites) st.y = groundHeight(st.x, st.z, 80);
        this.round = 1; this.roundTime = 0; this.bomb = null; this.nextRound = 0; this.score = { 1: 0, 2: 0 };
      }
      Object.assign(this.zone, { cx: 0, cz: 0, r: ARENA_R, sx: 0, sz: 0, sr: ARENA_R, nx: 0, nz: 0, nr: ARENA_R, phase: 99, mode: 'wait', dps: 0 });
    } else teams.forEach((t, i) => {
      const s = freeSpot(2);
      for (const m of t) {
        m.team = i + 1;
        const o = freeSpot(1.5, 30, s.x, s.z, ts > 1 ? 14 : 2);
        if (m.human) m.spawn = o;
        else { m.pos = { x: clamp(o.x + rnd(-8, 8), -HALF + 3, HALF - 3), y: rnd(120, 160), z: clamp(o.z + rnd(-8, 8), -HALF + 3, HALF - 3) }; m.drop = o; }
      }
    });
    if (!A) { // about half the loot waits inside buildings (like CoD), the rest lies around outside
      const inside = WORLD.lootSpots.slice().sort(() => Math.random() - 0.5);
      for (const [type, n] of Object.entries(LOOT_PLAN)) for (let i = 0; i < n; i++) {
        const sp = Math.random() < 0.55 && inside.length ? inside.pop() : null;
        if (sp) this.spawnLoot(type, sp.x + rnd(-0.4, 0.4), sp.y, sp.z + rnd(-0.4, 0.4));
        else { const s = freeSpot(0.8); this.spawnLoot(type, s.x, groundHeight(s.x, s.z, 80), s.z); }
      }
    }
    this.newLoot = [];
    let vid = 1;
    for (const sp of A ? [] : VEHICLE_SPAWNS) {
      const y = sp.type === 'boat' ? waterLevel(sp.x, sp.z) : groundHeight(sp.x, sp.z, 50);
      this.vehicles.set(vid, { id: vid, type: sp.type, x: sp.x, y, z: sp.z, yaw: sp.yaw, pitch: 0, roll: 0, seats: new Array(VEHICLES[sp.type].seats.length).fill(0), lastT: 0 });
      vid++;
    }
    if (!A) this.pickNextZone();
    this.state = 'playing';
    for (const e of this.ents.values()) if (e.cls === 'ogun') e.armor = 25;
    this.strikes = [];
    const ents = [...this.ents.values()].map((e) => [e.id, e.name, e.human ? 1 : 0, e.team, CKEYS.indexOf(e.cls), e.outfit || 0]);
    const loot = [...this.loot.values()].map((l) => [l.id, l.type, r2(l.x), r2(l.y), r2(l.z)]);
    const vehicles = [...this.vehicles.values()].map((v) => [v.id, VKEYS.indexOf(v.type), r2(v.x), r2(v.y), r2(v.z), r2(v.yaw)]);
    for (const h of this.humans) {
      if (!A) h.pos = { x: h.spawn.x, y: 150, z: h.spawn.z };
      this.send(h.id, { t: 'start', you: h.id, team: h.team, mode: this.mode, spawn: h.spawn, ents, loot, vehicles, arena: A ? { goal: A.goal, time: A.time, r: ARENA_R, prim: h.prim, ladder: !!A.ladder, sites: this.sites || null } : null });
    }
  }

  // safest spot in the arena: far from living enemies (TDM teams start on opposite sides)
  placeArena(e, first = false) {
    let best = null, bestScore = -1;
    for (let i = 0; i < 10; i++) {
      const c = first && (this.mode === 'tdm' || this.mode === 'snd') ? freeSpot(1.5, 30, e.team === 1 ? -58 : 58, 0, 16) : freeSpot(1.5, 30, 0, 0, ARENA_R - 8);
      let dmin = 999;
      for (const o of this.ents.values()) if (o !== e && o.alive && o.team !== e.team && !first) dmin = Math.min(dmin, dist2d(o.pos, c));
      if (dmin > bestScore) { bestScore = dmin; best = c; }
      if (first) break;
    }
    e.pos = { x: best.x, y: groundHeight(best.x, best.z, 60), z: best.z };
    e.landed = true; e.vy = 0;
  }
  clampArena(p) { const d = Math.hypot(p.x, p.z); if (d > ARENA_R) { p.x *= ARENA_R / d; p.z *= ARENA_R / d; } }
  respawn(e, first = false) {
    Object.assign(e, { alive: true, hp: 100, armor: e.cls === 'ogun' ? 25 : 0, downed: false, bleed: 0, target: null, wander: null, ironT: 0, invisT: 0, confT: 0, speedT: 0, respawnT: 0 });
    if (!e.human) e.weapon = { key: e.prim, mag: WEAPONS[e.prim].mag };
    this.placeArena(e, first);
    this.send(null, { t: 'respawn', id: e.id, x: r2(e.pos.x), y: r2(e.pos.y), z: r2(e.pos.z) });
  }
  // ------------------------------------------------------------ Search & Destroy
  updateSnd(dt) {
    if (this.nextRound) { if (this.time >= this.nextRound) this.startRound(); return; }
    this.roundTime += dt;
    if (this.bomb) {
      this.bomb.t -= dt;
      if (this.bomb.t <= 0) { this.send(null, { t: 'fx', k: 'boom', id: 0, x: r2(this.bomb.x), y: r2(this.bomb.y), z: r2(this.bomb.z) }); for (const v of this.ents.values()) if (v.alive && Math.hypot(v.pos.x - this.bomb.x, v.pos.z - this.bomb.z) < 12) this.damage(v, 300, ZONE); return this.roundOver(1, 'Bomb exploded 💥'); }
    } else if (this.roundTime > this.arena.roundT) return this.roundOver(2, 'Time up — defenders hold');
    for (const e of this.ents.values()) {
      if (!e.alive || e.downed) { e.prog = 0; continue; }
      if (!e.human) e.act = !!e.wantAct;
      if (!e.act) { e.prog = 0; continue; }
      if (e.team === 1 && !this.bomb) {
        const st = this.sites.find((q) => Math.hypot(q.x - e.pos.x, q.z - e.pos.z) < 5);
        if (!st) { e.prog = 0; continue; }
        e.prog = (e.prog || 0) + dt / PLANT_T;
        if (e.prog >= 1) { e.prog = 0; e.act = false; this.bomb = { x: e.pos.x, y: e.pos.y, z: e.pos.z, t: BOMB_T, site: st.n }; this.send(null, { t: 'bomb', ev: 'plant', by: e.name, site: st.n, x: r2(e.pos.x), y: r2(e.pos.y), z: r2(e.pos.z) }); }
      } else if (e.team === 2 && this.bomb && Math.hypot(this.bomb.x - e.pos.x, this.bomb.z - e.pos.z) < 3) {
        e.prog = (e.prog || 0) + dt / DEFUSE_T;
        if (e.prog >= 1) { e.prog = 0; this.send(null, { t: 'bomb', ev: 'defuse', by: e.name }); return this.roundOver(2, `${e.name} defused the bomb ✂️`); }
      } else e.prog = 0;
    }
  }
  sndGoal(b) { // where Search & Destroy bots want to be
    b.wantAct = false;
    const near = (p, r) => Math.hypot(p.x - b.pos.x, p.z - b.pos.z) < r;
    if (b.team === 1) { if (this.bomb) return { x: this.bomb.x + (b.id % 3) * 3 - 3, z: this.bomb.z + 4 }; const st = this.sites[b.id % 2]; if (near(st, 3)) { b.wantAct = true; return null; } return st; }
    if (this.bomb) { if (near(this.bomb, 2)) { b.wantAct = true; return null; } return this.bomb; }
    const st = this.sites[b.id % 2]; return near(st, 10) ? null : st;
  }
  roundOver(w, why) {
    if (this.nextRound || this.state !== 'playing') return;
    this.score[w]++; this.bomb = null;
    this.send(null, { t: 'round', w, why, sc: this.score, n: this.round });
    if (this.score[w] >= this.arena.goal) return this.endArena();
    this.nextRound = this.time + 5;
  }
  startRound() {
    this.nextRound = 0; this.round++; this.roundTime = 0; this.bomb = null;
    for (const e of this.ents.values()) { e.act = false; e.prog = 0; this.respawn(e, true); }
    this.send(null, { t: 'round', start: true, n: this.round, sc: this.score });
  }
  scoreboard() {
    if (this.arena.rounds) return { t: 'score', sc: this.score, rounds: true, n: this.round, tl: Math.max(0, Math.ceil(this.bomb ? this.bomb.t : this.arena.roundT - this.roundTime)), bomb: this.bomb ? [r2(this.bomb.x), r2(this.bomb.y), r2(this.bomb.z)] : null, goal: this.arena.goal, rows: [...this.ents.values()].map((e) => [e.id, e.kills, e.deaths || 0]) };
    return { t: 'score', sc: this.score, tl: Math.max(0, Math.ceil(this.arena.time - this.time)), goal: this.arena.goal, rows: [...this.ents.values()].map((e) => [e.id, e.kills, e.deaths || 0]) };
  }
  endArena() {
    const teams = Object.keys(this.score).map(Number).sort((p, q) => this.score[q] - this.score[p]);
    const all = [...this.ents.values()], mvp = all.slice().sort((p, q) => q.kills - p.kills || (p.deaths || 0) - (q.deaths || 0))[0];
    const tie = teams.length > 1 && this.score[teams[0]] === this.score[teams[1]];
    for (const h of this.humans) if (!h.ended) {
      h.ended = true;
      const place = teams.indexOf(h.team) + 1;
      this.send(h.id, { t: 'end', won: place === 1 && !tie, place, kills: h.kills, deaths: h.deaths || 0, time: this.time, team: this.mode === 'tdm', arena: true, mvp: mvp ? mvp.name : '', sc: this.score, myTeam: h.team });
    }
    const wt = teams[0];
    this.send(null, { t: 'over', winner: tie ? '' : all.filter((e) => e.team === wt).map((e) => e.name).join(', ') });
    this.state = 'over';
  }

  // ------------------------------------------------------------ messages from a human's game
  handle(id, m) {
    const e = this.ents.get(id);
    if (!e || !m || typeof m !== 'object') return;
    if (m.t === 'go' && this.state === 'lobby') { this.start(); return; }
    if (this.state !== 'playing' || !e.alive) return;
    if (m.t === 'rv') { const t = this.ents.get(m.id); e.reviving = t && t.team === e.team && t !== e ? t.id : 0; return; }
    if (m.t === 'rvx') { e.reviving = 0; return; }
    if (m.t === 'plant') { e.act = true; return; }
    if (m.t === 'plantx') { e.act = false; e.prog = 0; return; }
    if (m.t === 'qc') { this.quickChat(e, m.i); return; }
    if (m.t === 'ping') { // 📍 mark a spot for your team
      if (this.time - (e.pingT || -9) < 0.8) return; e.pingT = this.time;
      const msg = { t: 'ping', id: e.id, n: e.name, x: r2(num(m.x)), y: r2(num(m.y)), z: r2(num(m.z)), k: m.k === 'enemy' ? 'enemy' : 'go' };
      for (const x of [e, ...this.mates(e)]) if (x.human) this.send(x.id, msg);
      return;
    }
    if (m.t === 'ab') { this.useAbility(e, m); return; }
    if (m.t === 's') { // my position
      e.yaw = num(m.yaw); e.pitch = num(m.pitch); e.ads = !!m.ads;
      if (e.owned.has(m.w)) e.w = m.w;
      if (e.vid) return; // in a vehicle: position comes from the seat
      e.pos.x = clamp(num(m.x, e.pos.x), -HALF, HALF); e.pos.z = clamp(num(m.z, e.pos.z), -HALF, HALF);
      e.pos.y = clamp(num(m.y, e.pos.y), -1, 200);
      e.landed = !!m.landed; e.moving = !!m.moving; e.st = m.st === 1 || m.st === 2 ? m.st : 0;
      if (this.arena) this.clampArena(e.pos);
    } else if (m.t === 'f') this.onFire(e, m);
    else if (m.t === 'p') this.onPickup(e, m);
    else if (m.t === 'buy') this.onBuy(e, m);
    else if (m.t === 'throw') this.onThrow(e, m);
    else if (m.t === 'heal') { // use a carried Agbo: +40 HP after 1.5 s
      if ((e.meds || 0) <= 0 || e.hp >= 100 || e.downed || e.healAt) return;
      e.meds--; e.healAt = this.time + 1.5;
    }
    else if (m.t === 'enter') this.enterVehicle(e, m.v);
    else if (m.t === 'exit') this.leaveVehicle(e, true);
    else if (m.t === 'vs') this.onVehicleState(e, m);
    else if (m.t === 'ram') this.onRam(e, m);
  }
  onFire(e, m) {
    const def = WEAPONS[m.w];
    if (!def || !e.owned.has(m.w) || !e.landed || e.downed) return;
    if (e.vid && e.seat === 0) return; // drivers can't shoot
    if (this.time - e.lastFire < def.rate * 0.6) return; // firing faster than the gun allows
    e.lastFire = this.time; e.w = m.w;
    const f = Array.isArray(m.f) ? m.f.slice(0, 3).map((v) => num(v)) : [e.pos.x, e.pos.y + 1.5, e.pos.z];
    const to = Array.isArray(m.to) ? m.to.slice(0, 3).map((v) => num(v)) : f;
    this.send(null, { t: 'shot', id: e.id, w: def.key, f, to });
    if (def.splash) { // launcher: explosion where the rocket lands
      const c = { x: to[0], y: to[1], z: to[2] };
      if (Math.hypot(c.x - e.pos.x, c.z - e.pos.z) > def.range + 6) return;
      this.send(null, { t: 'fx', k: 'boom', id: e.id, x: r2(c.x), y: r2(c.y), z: r2(c.z) });
      for (const v of this.ents.values()) {
        if (!v.alive || !v.landed) continue;
        const d = Math.hypot(v.pos.x - c.x, v.pos.y + 1 - c.y, v.pos.z - c.z);
        if (d < def.splash) this.damage(v, def.dmg * (1 - d / def.splash) * (v === e ? 0.4 : 1), v === e ? ZONE : e, false, def.name);
      }
      return;
    }
    const hits = Array.isArray(m.hits) ? m.hits.slice(0, def.pellets) : [];
    for (const h of hits) {
      const v = this.ents.get(h && h.id);
      if (!v || v === e || !v.alive || !v.landed) continue;
      const d = dist2d(e.pos, v.pos);
      if (d > def.range + (def.melee ? 1.2 : 6)) continue;
      if (d > 4 && !v.vid && !e.vid && !lineOfSight(e.pos, v.pos)) continue;
      let dmg = def.dmg * (h.head ? 2 : 1);
      if (def.pellets > 1) dmg *= clamp(1.15 - d / def.range, 0.15, 1);
      this.damage(v, dmg, e, false, def.name);
    }
  }
  onPickup(e, m) {
    const it = this.loot.get(m.id);
    if (!it || !it.active || !e.landed || e.vid || e.downed) return;
    if (Math.hypot(it.x - e.pos.x, it.z - e.pos.z) > 3.5) return;
    const t = it.type;
    if (WEAPONS[t]) {
      if (m.drop && m.drop !== 'pistol' && e.owned.has(m.drop) && m.drop !== t) { e.owned.delete(m.drop); this.spawnLoot(m.drop, e.pos.x + 1, e.pos.y, e.pos.z); }
      e.owned.add(t);
    } else if (THROWABLES[t]) { e.nades ||= { frag: 0, molotov: 0 }; if (e.nades[t] >= 3) return; e.nades[t]++; }
    else if (ATTACH[t]) { (e.att ||= {})[t] = true; }
    else if (t === 'box') { // open a death box: take the best gun, meds, grenades, cash, attachments
      const c = it.contents || {}; const got = { t: 'boxgot', guns: [], meds: 0, nades: { frag: 0, molotov: 0 }, cash: 0, att: [] };
      for (const g of c.guns || []) if (!e.owned.has(g) && WEAPONS[g]) { e.owned.add(g); got.guns.push(g); }
      e.meds = Math.min(5, (e.meds || 0) + (c.meds || 0)); got.meds = e.meds;
      e.nades ||= { frag: 0, molotov: 0 }; for (const k of ['frag', 'molotov']) e.nades[k] = Math.min(3, e.nades[k] + ((c.nades || {})[k] || 0)); got.nades = e.nades;
      e.cash = (e.cash || 0) + (c.cash || 0); got.cash = e.cash;
      for (const a of c.att || []) { (e.att ||= {})[a] = true; got.att.push(a); }
      if (e.human) this.send(e.id, got);
    }
    else if (t === 'cash') { const n = 50 * (1 + Math.floor(Math.random() * 4)); e.cash = (e.cash || 0) + n; if (e.human) this.send(e.id, { t: 'cash', n: e.cash, got: n }); }
    else if (t === 'medkit') { if ((e.meds || 0) >= 5) return; e.meds = (e.meds || 0) + 1; } // carried; press heal to use
    else if (t === 'armor') { if (e.armor >= 100) return; e.armor = Math.min(100, e.armor + 50); }
    this.removeLoot(it, e.id);
  }

  onThrow(e, m) { // frag grenade / molotov: lands where you aimed (max 35 m)
    const T = THROWABLES[m.k];
    if (!T || !e.landed || e.downed || e.vid || !e.nades || e.nades[m.k] <= 0 || this.time - (e.lastThrow || -9) < 0.8) return;
    e.nades[m.k]--; e.lastThrow = this.time;
    // direction from the thrower's aim; 'cook' = seconds the frag was held before throwing
    let dx = num(m.dx, -Math.sin(e.yaw)), dy = num(m.dy, 0.2), dz = num(m.dz, -Math.cos(e.yaw)); const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    const cook = T.impact ? 0 : clamp(num(m.cook, 0), 0, T.fuse), left = T.fuse - cook;
    const p0 = { x: e.pos.x - Math.sin(e.yaw) * 0.4, y: e.pos.y + 1.55, z: e.pos.z - Math.cos(e.yaw) * 0.4 };
    const v0 = { x: dx * THROW_SPEED, y: dy * THROW_SPEED + 3.5, z: dz * THROW_SPEED };
    const pts = left <= 0.05 ? [[e.pos.x, e.pos.y + 1, e.pos.z]] : throwPath(p0, v0, left, !!T.impact);
    const end = pts[pts.length - 1], tEnd = T.impact ? (pts.length - 1) / 30 : left;
    (this.throws ||= []).push({ at: this.time + tEnd, k: m.k, x: end[0], y: end[1], z: end[2], by: e });
    this.send(null, { t: 'fx', k: 'throw', id: e.id, n: m.k, p: [r2(p0.x), r2(p0.y), r2(p0.z)], v: [r2(v0.x), r2(v0.y), r2(v0.z)], dur: r2(tEnd), imp: T.impact ? 1 : 0 });
  }
  updateThrows(dt) {
    if (this.throws) for (let i = this.throws.length - 1; i >= 0; i--) {
      const t = this.throws[i]; if (this.time < t.at) continue;
      this.throws.splice(i, 1);
      if (t.k === 'frag') {
        this.send(null, { t: 'fx', k: 'boom', id: t.by.id, x: r2(t.x), y: r2(t.y), z: r2(t.z) });
        for (const v of this.ents.values()) {
          if (!v.alive || !v.landed) continue;
          const d = Math.hypot(v.pos.x - t.x, v.pos.y + 1 - t.y, v.pos.z - t.z);
          if (d < THROWABLES.frag.r && (d < 3 || lineOfSight({ x: t.x, y: t.y, z: t.z }, v.pos))) this.damage(v, THROWABLES.frag.dmg * (1 - d / THROWABLES.frag.r) * (v === t.by ? 0.5 : 1), v === t.by ? ZONE : t.by, false, 'Frag');
        }
      } else { (this.fires ||= []).push({ until: this.time + THROWABLES.molotov.burn, x: t.x, y: t.y, z: t.z, by: t.by }); this.send(null, { t: 'fx', k: 'fire', id: t.by.id, x: r2(t.x), y: r2(t.y), z: r2(t.z), d: THROWABLES.molotov.burn }); }
    }
    if (this.fires) for (let i = this.fires.length - 1; i >= 0; i--) {
      const fz = this.fires[i]; if (this.time > fz.until) { this.fires.splice(i, 1); continue; }
      for (const v of this.ents.values()) if (v.alive && v.landed && Math.hypot(v.pos.x - fz.x, v.pos.z - fz.z) < THROWABLES.molotov.r && Math.abs(v.pos.y - fz.y) < 2.5) this.damage(v, THROWABLES.molotov.dps * dt, v === fz.by ? ZONE : fz.by, false, 'Molotov');
    }
  }
  onBuy(e, m) { // Aboki shop: spend cash picked up from the floor
    const item = SHOP[m.item];
    if (!item || this.arena || !e.landed || e.downed || e.vid) return;
    if (!ABOKI_SPOTS.some((a) => Math.hypot(a.x - e.pos.x, a.z - e.pos.z) < 5)) return;
    if ((e.cash || 0) < item.price) return this.send(e.id, { t: 'bought', ok: false, cash: e.cash || 0 });
    e.cash -= item.price;
    if (m.item === 'medkit') e.meds = Math.min(5, (e.meds || 0) + 1);
    else if (m.item === 'armor') e.armor = Math.min(100, e.armor + 50);
    else if (WEAPONS[m.item]) e.owned.add(m.item);
    else if (THROWABLES[m.item]) { e.nades ||= { frag: 0, molotov: 0 }; e.nades[m.item] = Math.min(3, e.nades[m.item] + 1); }
    else if (ATTACH[m.item]) (e.att ||= {})[m.item] = true;
    this.send(e.id, { t: 'bought', ok: true, item: m.item, cash: e.cash });
  }

  // ------------------------------------------------------------ vehicles
  enterVehicle(e, vid) {
    const v = this.vehicles.get(vid);
    if (!v || e.vid || !e.landed || e.downed) return;
    const sp = seatPos(v, 0);
    if (Math.hypot(sp.x - e.pos.x, sp.z - e.pos.z) > (v.type === 'boat' ? 10 : 6) || Math.abs(v.y - e.pos.y) > 4) return;
    const seat = v.seats.indexOf(0);
    if (seat < 0) return;
    v.seats[seat] = e.id; e.vid = vid; e.seat = seat; e.landed = true;
    if (seat === 0) v.lastT = this.time;
  }
  leaveVehicle(e, place = false) {
    if (!e.vid) return;
    const v = this.vehicles.get(e.vid);
    if (v) {
      v.seats[e.seat] = 0;
      if (place) {
        const sp = seatPos(v, e.seat), side = e.seat % 2 ? -1 : 1, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
        e.pos = { x: clamp(sp.x + side * 2.4 * c, -HALF + 1, HALF - 1), y: sp.y, z: clamp(sp.z - side * 2.4 * s, -HALF + 1, HALF - 1) };
        const g = groundHeight(e.pos.x, e.pos.z, e.pos.y + 1);
        e.landed = e.pos.y - g < 6; // jumping out of a flying chopper = parachute
        if (e.landed) e.pos.y = g;
      }
    }
    e.vid = 0; e.seat = -1;
    if (e.human) this.send(e.id, { t: 'exited', x: r2(e.pos.x), y: r2(e.pos.y), z: r2(e.pos.z), landed: e.landed });
  }
  onVehicleState(e, m) {
    const v = this.vehicles.get(e.vid);
    if (!v || e.seat !== 0) return;
    const x = clamp(num(m.x, v.x), -VBOUND, VBOUND), z = clamp(num(m.z, v.z), -VBOUND, VBOUND), y = clamp(num(m.y, v.y), -1, 160);
    const dt = Math.max(0.05, this.time - v.lastT), maxMove = VEHICLES[v.type].maxSpeed * dt * 1.6 + 3;
    if (Math.hypot(x - v.x, z - v.z) > maxMove) return; // too fast: ignore (anti-teleport)
    v.x = x; v.y = y; v.z = z; v.yaw = num(m.yaw, v.yaw); v.pitch = clamp(num(m.pitch), -0.6, 0.6); v.roll = clamp(num(m.roll), -0.8, 0.8); v.lastT = this.time;
    v.speed = num(m.sp);
  }
  onRam(e, m) { // a danfo / boat driver ran someone over
    const v = this.vehicles.get(e.vid), t = this.ents.get(m.id);
    if (!v || e.seat !== 0 || v.type === 'chopper' || !t || !t.alive || t.vid || t.team === e.team) return;
    if (Math.hypot(t.pos.x - v.x, t.pos.z - v.z) > 5 || (v.speed || 0) < 7) return;
    if (this.time - (e.ramT[t.id] || -9) < 1) return;
    e.ramT[t.id] = this.time;
    this.damage(t, 25 + (v.speed || 0) * 2, e, false, VEHICLES[v.type].name);
  }

  // ------------------------------------------------------------ loot
  spawnLoot(type, x, y, z) {
    const it = { id: this.lootId++, type, x, y, z, active: true };
    this.loot.set(it.id, it); this.newLoot.push(it);
    return it;
  }
  removeLoot(it, by = 0) {
    it.active = false; this.loot.delete(it.id);
    this.send(null, { t: 'lootRm', id: it.id, by, type: it.type });
  }

  // ------------------------------------------------------------ damage
  damage(v, dmg, a, head = false, wname = '') {
    if (!v.alive || this.state !== 'playing') return;
    if (dmg > 0) v.hurtAt = this.time;
    if (!a.isZone && a !== v && a.team === v.team) return; // no friendly fire
    if (v.downed) { // knocked down: damage drains the bleed-out bar
      v.bleed -= dmg;
      if (v.human && !a.isZone) this.send(v.id, { t: 'hurt', from: a.id });
      if (v.bleed <= 0) this.kill(v, a.isZone ? v.downedBy || a : a, a.isZone ? v.downedW : wname);
      return;
    }
    if (v.ironT > 0 && !a.isZone) dmg *= 0.3; // Ogun iron body
    if (head) dmg *= 1.8;
    if (v.armor > 0 && !a.isZone) { const ab = Math.min(v.armor, dmg * 0.5); v.armor -= ab; dmg -= ab; }
    v.hp -= dmg;
    if (v.human) { if (!a.isZone) this.send(v.id, { t: 'hurt', from: a.id }); }
    else if (!a.isZone && (!v.target || !v.target.alive)) { v.target = a; v.reaction = 0.3; }
    if (v.hp <= 0) {
      if (this.teamSize > 1 && !this.arena && this.mates(v).some((m) => m.alive && !m.downed)) this.down(v, a, wname);
      else this.kill(v, a, wname);
    }
  }
  down(v, a, wname) { // team modes: knocked down instead of killed, a teammate can revive
    this.leaveVehicle(v, true);
    v.downed = true; v.hp = 0; v.bleed = 100; v.reviveP = 0; v.reviving = 0; v.downedBy = a.isZone ? null : a; v.downedW = a.isZone ? 'zone' : wname;
    this.send(null, { t: 'down', a: a.id, an: a.name, v: v.id, vn: v.name, w: a.isZone ? 'zone' : wname });
  }
  revive(t, by) {
    t.downed = false; t.hp = 30; t.bleed = 0; t.reviveP = 0; by.reviving = 0;
    this.send(null, { t: 'revived', v: t.id, vn: t.name, by: by.id, bn: by.name });
  }
  // ------------------------------------------------------------ power classes
  useAbility(e, m = {}) {
    if (!e.alive || e.downed || !e.landed || e.abCd > 0) return;
    const def = CLASSES[e.cls]; if (!def) return;
    // aimed powers: target point, max 70m away (default: 30m in front)
    let tx = num(m.x, e.pos.x - Math.sin(e.yaw) * 30), tz = num(m.z, e.pos.z - Math.cos(e.yaw) * 30);
    const d = Math.hypot(tx - e.pos.x, tz - e.pos.z), max = e.cls === 'otumokpo' ? 40 : 70;
    if (d > max) { tx = e.pos.x + ((tx - e.pos.x) / d) * max; tz = e.pos.z + ((tz - e.pos.z) / d) * max; }
    const ty = groundHeight(tx, tz, 60);
    const fx = { t: 'fx', k: e.cls, id: e.id, x: r2(tx), y: r2(ty), z: r2(tz) };
    if (e.cls === 'ogun') e.ironT = 6;
    else if (e.cls === 'thunder') this.strikes.push({ at: this.time + 0.8, x: tx, y: ty, z: tz, by: e });
    else if (e.cls === 'juju') e.invisT = 6;
    else if (e.cls === 'otumokpo') {
      for (const v of this.ents.values()) {
        if (!v.alive || v.downed || v.team === e.team || Math.hypot(v.pos.x - tx, v.pos.z - tz) > 9) continue;
        v.confT = 5; if (!v.human) v.target = null; else this.send(v.id, { t: 'cursed', s: 5, by: e.name });
      }
    } else if (e.cls === 'mamaput') {
      for (const v of [e, ...this.mates(e)]) if (v.alive && !v.downed && dist2d(v.pos, e.pos) < 12) { v.hp = Math.min(100, v.hp + 45); v.armor = Math.min(100, v.armor + 25); }
      fx.x = r2(e.pos.x); fx.y = r2(e.pos.y); fx.z = r2(e.pos.z);
    } else if (e.cls === 'agbero') { e.speedT = 5; e.hp = Math.min(100, e.hp + 20); }
    e.abCd = def.cd;
    this.send(null, fx);
  }
  updatePowers(dt) {
    for (const e of this.ents.values()) {
      if (e.abCd > 0) e.abCd -= dt;
      if (e.ironT > 0) e.ironT -= dt; if (e.invisT > 0) e.invisT -= dt; if (e.confT > 0) e.confT -= dt; if (e.speedT > 0) e.speedT -= dt;
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) { // Thunder: lightning lands after a short warning
      const st = this.strikes[i];
      if (st.at > this.time) continue;
      this.strikes.splice(i, 1);
      this.send(null, { t: 'fx', k: 'strike', x: r2(st.x), y: r2(st.y), z: r2(st.z), id: st.by.id });
      for (const v of this.ents.values()) {
        if (!v.alive || v === st.by || v.team === st.by.team) continue;
        const dd = Math.hypot(v.pos.x - st.x, v.pos.z - st.z);
        if (dd < 7 && Math.abs(v.pos.y - st.y) < 12) this.damage(v, 80 * (1 - dd / 9), st.by, false, 'Thunder ⚡');
      }
    }
  }
  quickChat(e, i) {
    i = Math.floor(num(i, -1)); if (i < 0 || i > 5) return;
    const now = this.time; if (now - (e.qcAt || -9) < 1.2) return; e.qcAt = now; // no spam
    for (const m of this.mates(e)) if (m.human) this.send(m.id, { t: 'qc', from: e.id, fn: e.name, i, x: r2(e.pos.x), z: r2(e.pos.z) });
    this.send(e.id, { t: 'qc', from: e.id, fn: e.name, i, x: r2(e.pos.x), z: r2(e.pos.z) });
    const bot = this.mates(e).find((m) => !m.human && m.alive && !m.downed);
    if (bot && e.human) this.send(e.id, { t: 'qc', from: bot.id, fn: bot.name, i: 6 + Math.floor(Math.random() * 3), x: r2(bot.pos.x), z: r2(bot.pos.z) });
  }
  kill(v, a, wname) {
    if (!this.arena && v.human && !v.pitUsed && !v.inPit && this.time < 600 && this.aliveCount > 5 && this.toPit(v, a, wname)) return;
    if (v.inPit) { v.inPit = false; if (a.inPit) this.pitWin(a); }
    v.alive = false; v.hp = 0; v.downed = false; v.reviving = 0; a.kills++;
    v.streak = 0; if (!a.isZone && a !== v) { a.streak = (a.streak || 0) + 1; this.onStreak(a); }
    const vp = { ...v.pos };
    this.leaveVehicle(v);
    this.send(null, { t: 'kill', a: a.id, an: a.name, v: v.id, vn: v.name, w: a.isZone ? 'zone' : wname });
    if (this.arena && this.arena.rounds) { // Search & Destroy: no respawn until the next round
      v.deaths = (v.deaths || 0) + 1; v.act = false; v.prog = 0;
      if (v.human) this.send(v.id, { t: 'dead', killer: a.isZone || a === v ? '' : a.name, w: wname, respawn: 0 });
      if (!this.nextRound) { const alive = (t) => [...this.ents.values()].some((x) => x.team === t && x.alive);
        if (!alive(2)) this.roundOver(1, 'Defenders eliminated'); else if (!alive(1) && !this.bomb) this.roundOver(2, 'Attackers eliminated'); }
      return;
    }
    if (this.arena) { // respawn, score, ammo refill for the killer
      v.deaths = (v.deaths || 0) + 1; v.respawnT = RESPAWN_T;
      if (!a.isZone && a !== v) {
        if (this.arena.ladder) { // Gun Game: every kill moves you to the next gun
          a.gg = (a.gg || 0) + 1; this.score[a.team] = a.gg;
          if (a.gg < LADDER.length) { a.prim = LADDER[a.gg]; a.owned = new Set([a.prim]); a.w = a.prim; if (a.human) this.send(a.id, { t: 'gg', w: a.prim, lvl: a.gg }); else a.weapon = { key: a.prim, mag: WEAPONS[a.prim].mag }; }
        } else { this.score[a.team] = (this.score[a.team] || 0) + 1; if (a.human) this.send(a.id, { t: 'refill' }); else a.weapon.mag = WEAPONS[a.weapon.key].mag; }
      }
      if (v.human) this.send(v.id, { t: 'dead', killer: a.isZone || a === v ? '' : a.name, w: wname, respawn: RESPAWN_T });
      if (Object.values(this.score).some((n) => n >= this.arena.goal)) this.endArena();
      return;
    }
    const gy = groundHeight(vp.x, vp.z, vp.y + 1);
    if (v.human) { // quick-loot box: everything the player carried in one crate
      const box = this.spawnLoot('box', vp.x, gy, vp.z);
      box.contents = { guns: [...v.owned].filter((k) => k !== 'pistol'), meds: v.meds || 0, nades: { ...(v.nades || {}) }, cash: v.cash || 0, att: Object.keys(v.att || {}) };
      v.cash = 0; v.meds = 0; v.nades = { frag: 0, molotov: 0 };
    }
    const best = v.human ? null : v.human ? [...v.owned].filter((k) => k !== 'pistol').sort((x, y) => WEAPONS[y].tier - WEAPONS[x].tier)[0] : v.weapon.key;
    if (best && best !== 'pistol') this.spawnLoot(best, vp.x + 0.8, gy, vp.z);
    this.spawnLoot('ammo', vp.x - 0.8, gy, vp.z);
    if (Math.random() < 0.5) this.spawnLoot('medkit', vp.x, gy, vp.z + 0.9);
    const teamAlive = this.mates(v).some((m) => m.alive && !m.downed);
    if (v.human && teamAlive) this.send(v.id, { t: 'dead', killer: a.isZone ? '' : a.name, w: wname });
    if (!teamAlive) { // whole team is out
      const place = this.aliveTeams().size + 1;
      for (const m of [v, ...this.mates(v)]) if (m.human && !m.ended) { m.ended = true; this.send(m.id, { t: 'end', won: false, place, killer: m === v ? (a.isZone ? '' : a.name) : '', w: wname, kills: m.kills, time: this.time, team: this.teamSize > 1 }); }
    }
    if (!teamAlive) for (const m of this.mates(v)) if (m.alive && m.downed) this.kill(m, m.downedBy || ZONE, m.downedW || 'zone'); // squad wiped
    this.checkEnd();
  }
  onStreak(a) { // killstreaks: 3 = UAV (enemies on your team's minimap), 5 = airstrike on the nearest enemy
    if (a.streak === 3) {
      const msg = { t: 'streak', k: 'uav', n: a.name, team: a.team, d: 12 };
      for (const x of [a, ...this.mates(a)]) if (x.human) this.send(x.id, msg);
    } else if (a.streak === 5) {
      let tgt = null, bd = 160;
      for (const o of this.ents.values()) if (o.alive && o.team !== a.team && !o.inPit) { const d = dist2d(o.pos, a.pos); if (d < bd && d > 8) { bd = d; tgt = o; } }
      if (!tgt) return;
      this.send(null, { t: 'streak', k: 'air', n: a.name, team: a.team, x: r2(tgt.pos.x), z: r2(tgt.pos.z) });
      for (let i = 0; i < 4; i++) { const x = tgt.pos.x + rnd(-6, 6), z = tgt.pos.z + rnd(-6, 6); (this.throws ||= []).push({ at: this.time + 2 + i * 0.35, k: 'frag', x, y: groundHeight(x, z, 200), z, by: a }); }
    }
  }
  toPit(v, a, wname) {
    const foe = [...this.ents.values()].find((b) => !b.human && !b.alive && !b.inPit);
    if (!foe) return false;
    const y = terrainH(YARD.x, YARD.z);
    this.leaveVehicle(v, true);
    this.send(null, { t: 'kill', a: a.id, an: a.name, v: v.id, vn: v.name, w: (a.isZone ? 'zone' : wname) + ' → Kirikiri' }); a.kills++;
    const put = (e, side) => { Object.assign(e, { alive: true, hp: 100, armor: 0, downed: false, bleed: 0, inPit: true, pitT: 0, landed: true, vid: 0, confT: 0, invisT: 0, vy: 0 }); e.pos = { x: YARD.x + side * 9, y, z: YARD.z }; e.owned.add('deagle'); };
    put(v, -1); v.pitUsed = true; v.w = 'deagle';
    put(foe, 1); foe.weapon = { key: 'deagle', mag: 7 }; foe.target = v; foe.reaction = 1; foe.aggro = true; foe.drop = null;
    for (const e of [v, foe]) this.send(null, { t: 'respawn', id: e.id, x: r2(e.pos.x), y: r2(e.pos.y), z: r2(e.pos.z) });
    this.send(v.id, { t: 'pit', foe: foe.name });
    return true;
  }
  pitWin(e) { // winner of the 1v1 drops back onto the island
    e.inPit = false; const s = freeSpot(2);
    e.pos = { x: s.x, y: 150, z: s.z }; e.landed = false; e.hp = 100;
    if (e.human) this.send(e.id, { t: 'redeploy', x: r2(s.x), z: r2(s.z) }); else e.drop = s;
  }
  checkEnd() {
    if (this.state !== 'playing') return;
    if (this.arena) { if (!this.humans.length) { this.send(null, { t: 'over', winner: '' }); this.state = 'over'; } return; }
    const teams = this.aliveTeams();
    if (teams.size <= 1) {
      const wt = [...teams][0];
      const winners = [...this.ents.values()].filter((e) => e.team === wt);
      for (const w of winners) if (w.human && !w.ended) { w.ended = true; this.send(w.id, { t: 'end', won: true, place: 1, kills: w.kills, time: this.time, team: this.teamSize > 1 }); }
      this.send(null, { t: 'over', winner: winners.map((w) => w.name).join(', ') });
      this.state = 'over';
    } else if (![...this.ents.values()].some((e) => e.human && e.alive)) {
      this.send(null, { t: 'over', winner: '' });
      this.state = 'over';
    }
  }

  // ------------------------------------------------------------ zone
  pickNextZone() {
    const z = this.zone, ph = ZONE_PHASES[z.phase];
    const a = Math.random() * Math.PI * 2, d = Math.random() * Math.max(0, z.r - ph.r) * 0.7;
    z.nx = clamp(z.cx + Math.cos(a) * d, -HALF + ph.r * 0.5, HALF - ph.r * 0.5);
    z.nz = clamp(z.cz + Math.sin(a) * d, -HALF + ph.r * 0.5, HALF - ph.r * 0.5);
    z.nr = ph.r;
  }
  updateZone(dt) {
    const z = this.zone;
    if (z.phase >= ZONE_PHASES.length) return;
    const ph = ZONE_PHASES[z.phase];
    z.t += dt;
    if (z.mode === 'wait' && z.t >= ph.wait) {
      z.mode = 'shrink'; z.t = 0; z.sx = z.cx; z.sz = z.cz; z.sr = z.r; z.dps = ph.dps;
      this.send(null, { t: 'zmsg', text: 'Zone dey close! Move body! 🏃🏾' });
    } else if (z.mode === 'shrink') {
      const k = Math.min(1, z.t / ph.shrink);
      z.cx = z.sx + (z.nx - z.sx) * k; z.cz = z.sz + (z.nz - z.sz) * k; z.r = z.sr + (z.nr - z.sr) * k;
      if (k >= 1) {
        z.phase++; z.mode = 'wait'; z.t = 0;
        if (z.phase < ZONE_PHASES.length) { this.pickNextZone(); this.send(null, { t: 'zmsg', text: 'New zone don show for map 🗺️' }); }
      }
    }
  }
  outside(p) { return Math.hypot(p.x - this.zone.cx, p.z - this.zone.cz) > this.zone.r; }

  // ------------------------------------------------------------ main tick
  tick(dt) {
    if (this.state === 'lobby') {
      const hs = this.humans;
      if (!hs.length) return;
      this.lobbyT -= dt; this.lobbyPing -= dt;
      if (this.lobbyPing <= 0) {
        this.lobbyPing = 1;
        for (const h of hs) {
          const friends = h.party ? hs.filter((x) => x.party === h.party).map((x) => x.name) : [];
          this.send(h.id, { t: 'lobby', n: hs.length, wait: Math.max(0, Math.ceil(this.lobbyT)), mode: this.mode, party: h.party, friends });
        }
      }
      if (this.lobbyT <= 0 || hs.length >= (this.arena ? this.arena.teams * this.teamSize : MAX_PLAYERS)) this.start();
      return;
    }
    if (this.state === 'over') { this.overT += dt; return; }
    this.time += dt;
    if (this.arena && this.arena.rounds) { this.updateSnd(dt); if ((this.scoreT -= dt) <= 0) { this.scoreT = 0.5; this.send(null, this.scoreboard()); } if (this.state !== 'playing') return; }
    else if (this.arena) {
      for (const e of this.ents.values()) if (!e.alive && e.respawnT > 0 && (e.respawnT -= dt) <= 0) this.respawn(e);
      if ((this.scoreT -= dt) <= 0) { this.scoreT = 1; this.send(null, this.scoreboard()); }
      if (this.time >= this.arena.time) { this.endArena(); return; }
    } else this.updateZone(dt);
    for (const e of this.ents.values()) if (!e.human) { this.botUpdate(e, dt); if (this.arena) this.clampArena(e.pos); }
    // people in vehicles sit in their seats
    for (const e of this.ents.values()) if (e.vid && e.alive) { const v = this.vehicles.get(e.vid); if (v) { const sp = seatPos(v, e.seat); e.pos = sp; e.landed = true; e.moving = (v.speed || 0) > 2; } }
    for (const e of this.ents.values()) {
      if (e.alive && e.downed) {
        e.bleed -= dt * (100 / 30);
        if (e.rvAt !== this.time) e.reviveP = Math.max(0, e.reviveP - dt * 0.5); // revive interrupted: progress slips back
        if (e.bleed <= 0) { this.kill(e, e.downedBy || ZONE, e.downedW || 'zone'); continue; }
      }
    }
    for (const e of this.ents.values()) {
      if (!e.reviving) continue;
      const t = this.ents.get(e.reviving);
      if (!t || !t.alive || !t.downed || t.team !== e.team || !e.alive || e.downed || e.vid || dist2d(e.pos, t.pos) > 3 || Math.abs(e.pos.y - t.pos.y) > 2) { e.reviving = 0; continue; }
      t.rvAt = this.time + dt; t.reviveP += dt / 5;
      if (t.reviveP >= 1) this.revive(t, e);
    }
    this.updatePowers(dt); this.updateThrows(dt);
    for (const e of this.ents.values()) { // healing: medkits in progress + health (not armour) regenerates 5 s after the last hit
      if (!e.alive || e.downed) { e.healAt = 0; continue; }
      if (e.healAt && this.time >= e.healAt) { e.healAt = 0; e.hp = Math.min(100, e.hp + 40); if (e.human) this.send(e.id, { t: 'healed', meds: e.meds || 0 }); }
      if (e.hp < 100 && this.time - (e.hurtAt ?? -99) > 5) e.hp = Math.min(100, e.hp + 12 * dt);
    }
    for (const e of this.ents.values()) if (e.inPit && (e.pitT += dt) > 50) { if (e.human) this.pitWin(e); else { e.inPit = false; e.alive = false; } } // pit time limit
    if (this.zone.dps > 0) for (const e of this.ents.values()) if (e.alive && e.landed && !e.inPit && this.outside(e.pos)) this.damage(e, this.zone.dps * dt, ZONE);
    if (this.newLoot.length) {
      this.send(null, { t: 'loot+', items: this.newLoot.map((l) => [l.id, l.type, r2(l.x), r2(l.y), r2(l.z)]) });
      this.newLoot = [];
    }
    if (this.state !== 'playing') return;
    const z = this.zone, e = [], vs = [];
    for (const x of this.ents.values()) {
      e.push([x.id, r2(x.pos.x), r2(x.pos.y), r2(x.pos.z), r2(x.yaw), r2(x.pitch), (x.alive ? 1 : 0) | (x.landed ? 2 : 0) | (x.vid ? 4 : 0) | (x.downed ? 8 : 0), WKEYS.indexOf(x.human ? x.w : x.weapon.key), x.downed ? -Math.max(1, Math.ceil(x.bleed)) : Math.ceil(x.hp), Math.ceil(x.armor), x.downed ? Math.round(x.reviveP * 100) : 0, Math.max(0, Math.ceil(x.abCd)), (x.invisT > 0 ? 1 : 0) | (x.ironT > 0 ? 2 : 0) | (x.confT > 0 ? 4 : 0) | (x.speedT > 0 ? 8 : 0) | (x.st === 1 ? 16 : x.st === 2 ? 32 : 0)]);
    }
    for (const v of this.vehicles.values()) vs.push([v.id, r2(v.x), r2(v.y), r2(v.z), r2(v.yaw), r2(v.pitch), r2(v.roll), v.seats.slice()]);
    this.send(null, { t: 'snap', e, v: vs, z: [r2(z.cx), r2(z.cz), r2(z.r), r2(z.nx), r2(z.nz), r2(z.nr), z.phase, z.mode === 'shrink' ? 1 : 0, r2(z.t)], n: this.aliveCount, nt: this.aliveTeams().size });
  }

  // ------------------------------------------------------------ bots
  wants(b, it) {
    if (WEAPONS[it.type]) return WEAPONS[it.type].tier > WEAPONS[b.weapon.key].tier;
    if (it.type === 'medkit') return b.hp < 75;
    if (it.type === 'armor') return b.armor < 50;
    return false;
  }
  chooseTarget(b) {
    let best = null, bestD = b.aggro ? 70 : 26;
    for (const c of this.ents.values()) {
      if (c === b || !c.alive || !c.landed || c.team === b.team || (c.invisT > 0 && dist2d(c.pos, b.pos) > 5)) continue;
      const d = dist2d(c.pos, b.pos) + (c.downed ? 35 : 0); // finish knocked players only if nobody else around
      if (d < bestD && (c.vid || lineOfSight(b.pos, c.pos))) { best = c; bestD = d; }
    }
    if (best !== b.target) { b.target = best; b.reaction = (b.aggro ? rnd(0.5, 0.9) : rnd(1.1, 2.0)) / b.skill; }
    if (!best && (!b.lootGoal || !b.lootGoal.active)) {
      b.lootGoal = null; let ld = 30;
      for (const it of this.loot.values()) {
        if (!this.wants(b, it)) continue;
        const d = Math.hypot(it.x - b.pos.x, it.z - b.pos.z);
        if (d < ld) { ld = d; b.lootGoal = it; }
      }
    }
  }
  botUpdate(b, dt) {
    if (!b.alive) return;
    if (!b.landed) {
      const dx = b.drop.x - b.pos.x, dz = b.drop.z - b.pos.z, d = Math.hypot(dx, dz);
      if (d > 1) { b.pos.x += (dx / d) * 8 * dt; b.pos.z += (dz / d) * 8 * dt; }
      b.pos.y -= 11 * dt;
      const g = groundHeight(b.pos.x, b.pos.z, b.pos.y);
      if (b.pos.y <= g) { b.pos.y = g; b.landed = true; }
      return;
    }
    if (b.downed) { b.moving = false; b.target = null; return; }
    if (b.confT > 0) { // Otumokpo charm: dizzy, walking in circles, can't shoot
      b.target = null; b.yaw += dt * 3;
      b.pos.x -= Math.sin(b.yaw) * 2.5 * dt; b.pos.z -= Math.cos(b.yaw) * 2.5 * dt; pushOut(b.pos, 0.4); b.moving = true;
      return;
    }
    if (b.abCd <= 0 && Math.random() < dt * 0.25) { // bots use their powers too
      const t = b.target && b.target.alive ? b.target : null, td = t ? dist2d(t.pos, b.pos) : 999;
      const use = { ogun: t && b.hp < 70, thunder: t && td < 60, juju: b.hp < 45, otumokpo: t && td < 35, mamaput: b.hp < 60, agbero: b.hp < 50 || (t && td > 35) }[b.cls];
      if (use) this.useAbility(b, t ? { x: t.pos.x, z: t.pos.z } : {});
    }
    b.think -= dt;
    if (b.think <= 0) { b.think = rnd(0.25, 0.45); this.chooseTarget(b); }
    if (b.reloadT > 0) { b.reloadT -= dt; if (b.reloadT <= 0) b.weapon.mag = WEAPONS[b.weapon.key].mag; }
    let mx = 0, mz = 0, speed = 5.2;
    const t = b.target, z = this.zone;
    // squad bots drop everything to revive a knocked teammate nearby
    const hurt = this.teamSize > 1 ? this.mates(b).filter((m) => m.alive && m.downed && dist2d(m.pos, b.pos) < 35).sort((p, q) => dist2d(p.pos, b.pos) - dist2d(q.pos, b.pos))[0] : null;
    if (hurt) {
      const d = dist2d(hurt.pos, b.pos);
      if (d < 1.8) b.reviving = hurt.id;
      else { b.reviving = 0; mx = (hurt.pos.x - b.pos.x) / d; mz = (hurt.pos.z - b.pos.z) / d; speed = 7; b.yaw = Math.atan2(-mx, -mz); }
    } else if (t && t.alive && this.ents.has(t.id)) {
      const dx = t.pos.x - b.pos.x, dz = t.pos.z - b.pos.z, dist = Math.hypot(dx, dz) || 0.01;
      const nx = dx / dist, nz = dz / dist;
      b.yaw = Math.atan2(-dx, -dz);
      b.strafeT -= dt;
      if (b.strafeT <= 0) { b.strafe = -b.strafe; b.strafeT = rnd(0.6, 1.8); }
      const fwd = dist > 30 ? 1 : dist < 9 ? -0.6 : 0;
      mx = nx * fwd - nz * b.strafe * 0.8; mz = nz * fwd + nx * b.strafe * 0.8; speed = 4.4;
      b.reaction -= dt; b.fireCd -= dt;
      const def = WEAPONS[b.weapon.key];
      if (b.reloadT <= 0 && b.reaction <= 0 && b.fireCd <= 0 && dist < def.range * 0.6) this.botShoot(b, t, dist, def);
    } else {
      b.target = null;
      let goal;
      // squad bots stick with their human teammates
      const lead = this.teamSize > 1 ? this.mates(b).find((m) => m.human && m.alive && m.landed && !m.vid) : null;
      if (Math.hypot(b.pos.x - z.cx, b.pos.z - z.cz) > z.r * 0.85 || (z.mode === 'shrink' && Math.hypot(b.pos.x - z.nx, b.pos.z - z.nz) > z.nr)) { goal = { x: z.nx, z: z.nz }; speed = 6.5; }
      else if (lead && dist2d(lead.pos, b.pos) > 10) { goal = { x: lead.pos.x + (b.id % 3) * 2 - 2, z: lead.pos.z + 3 }; speed = dist2d(lead.pos, b.pos) > 25 ? 7 : 5.5; }
      else if (b.lootGoal && b.lootGoal.active) goal = b.lootGoal;
      else {
        if (!b.wander || Math.hypot(b.wander.x - b.pos.x, b.wander.z - b.pos.z) < 2) {
          const foes = this.arena ? [...this.ents.values()].filter((o) => o.alive && o.team !== b.team) : [];
          const foe = foes.length && Math.random() < 0.6 ? foes[Math.floor(Math.random() * foes.length)] : null; // arena bots hunt
          b.wander = foe ? freeSpot(1, 20, foe.pos.x, foe.pos.z, 10) : freeSpot(1, 20, z.nx, z.nz, Math.max(6, z.nr * 0.8));
        }
        goal = b.wander;
      }
      if (this.arena && this.arena.rounds) { const sg = this.sndGoal(b); goal = sg || { x: b.pos.x, z: b.pos.z }; }
      const dx = goal.x - b.pos.x, dz = goal.z - b.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.5) { mx = dx / d; mz = dz / d; b.yaw = Math.atan2(-mx, -mz); }
    }
    const ml = Math.hypot(mx, mz);
    b.moving = ml > 0.1;
    if (b.speedT > 0) speed *= 1.7;
    if (ml > 0.01) { b.pos.x += (mx / ml) * speed * dt; b.pos.z += (mz / ml) * speed * dt; }
    pushOut(b.pos, 0.4);
    b.vy -= 22 * dt; b.pos.y += b.vy * dt;
    const g = groundHeight(b.pos.x, b.pos.z, b.pos.y);
    if (b.pos.y <= g) { b.pos.y = g; b.vy = 0; }
    b.stuckT += dt;
    if (b.stuckT > 1.5) {
      if (b.moving && Math.hypot(b.last.x - b.pos.x, b.last.z - b.pos.z) < 1) { b.wander = null; b.lootGoal = null; b.vy = 7; b.strafe = -b.strafe; }
      b.last = { x: b.pos.x, z: b.pos.z }; b.stuckT = 0;
    }
    for (const it of this.loot.values()) {
      if (Math.abs(it.x - b.pos.x) < 1.4 && Math.abs(it.z - b.pos.z) < 1.4 && this.wants(b, it)) {
        if (WEAPONS[it.type]) b.weapon = { key: it.type, mag: WEAPONS[it.type].mag };
        else if (it.type === 'medkit') b.hp = Math.min(100, b.hp + 40);
        else if (it.type === 'armor') b.armor = Math.min(100, b.armor + 50);
        this.removeLoot(it, b.id); b.lootGoal = null;
      }
    }
  }
  botShoot(b, t, dist, def) {
    b.fireCd = Math.max(def.rate, 0.14) * rnd(1.3, 2.2) * (b.aggro ? 1 : 1.6);
    if (--b.weapon.mag <= 0) b.reloadT = def.reload + 0.6;
    let acc = clamp(0.62 - dist / 110, 0.07, 0.62) * b.skill;
    if (def.cat === 'sniper') acc = clamp(0.75 - dist / 450, 0.25, 0.75) * b.skill;
    acc *= b.aggro ? 0.85 : 0.5; // bots miss more so fights feel fair
    if (t.st) acc *= t.st === 2 ? 0.65 : 0.85; // crouching / prone targets are harder to hit
    if (t.moving) acc *= t.vid ? 0.45 : 0.72;
    if (t.human && t.ads) acc *= 0.9;
    let dmg = def.dmg * (def.splash ? 0.3 : 0.42);
    if (def.pellets > 1) dmg = def.dmg * def.pellets * clamp(1 - dist / 32, 0.05, 1) * 0.5;
    if (!t.human) { dmg *= 0.45; acc *= 0.8; } // bot-vs-bot fights last longer
    const hit = Math.random() < acc;
    const fy = Math.sin(b.yaw), fz = Math.cos(b.yaw);
    const f = [r2(b.pos.x - fy * 0.8 + fz * 0.3), r2(b.pos.y + 1.2), r2(b.pos.z - fz * 0.8 - fy * 0.3)];
    const to = [t.pos.x, t.pos.y + 1.2, t.pos.z];
    if (!hit) { to[0] += rnd(-1.5, 1.5); to[1] += rnd(-0.6, 1.2); to[2] += rnd(-1.5, 1.5); }
    this.send(null, { t: 'shot', id: b.id, w: def.key, f, to: to.map(r2) });
    if (hit) this.damage(t, dmg, b, Math.random() < 0.12, def.name);
  }
}
