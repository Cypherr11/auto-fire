// AUTO FIRE accounts: register / login / profile stats + friends.
// Storage: Postgres when DATABASE_URL is set (Render), else a JSON file (data/db.json) for local dev.
// All users are kept in memory (small game); every change is written through to storage.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const users = new Map(); // lower-case name -> user record
let pool = null, jsonFile = null, saveTimer = null;
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET) console.warn('[accounts] SESSION_SECRET not set: using a random one (logins reset on restart)');

export async function initAccounts(dir) {
  if (process.env.DATABASE_URL) {
    try {
      const pg = (await import('pg')).default;
      // Render's internal database URL has no TLS; external URLs (Neon, Supabase, Render external) need it
      const url = process.env.DATABASE_URL, internal = /@[^.:/]+(:\d+)?\//.test(url) || url.includes('localhost');
      pool = new pg.Pool({ connectionString: url, ssl: internal ? false : { rejectUnauthorized: false }, max: 3 });
      pool.on('error', (e) => console.error('[accounts] pg', e.message));
      await pool.query('CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, data JSONB NOT NULL)');
      const r = await pool.query('SELECT data FROM users');
      for (const row of r.rows) users.set(row.data.name.toLowerCase(), row.data);
      console.log(`[accounts] Postgres: ${users.size} users`);
      return;
    } catch (e) { console.error('[accounts] Postgres failed, falling back to a JSON file:', e.message); pool = null; }
  }
  {
    jsonFile = path.join(dir, 'data', 'db.json');
    try { for (const u of JSON.parse(fs.readFileSync(jsonFile, 'utf8')).users || []) users.set(u.name.toLowerCase(), u); } catch {}
    console.log(`[accounts] JSON file ${jsonFile}: ${users.size} users`);
  }
}

function save(u) {
  if (pool) { pool.query('INSERT INTO users (id, data) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET data = $2', [u.name.toLowerCase(), u]).catch((e) => console.error('[accounts] save failed', e.message)); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(path.dirname(jsonFile), { recursive: true });
    fs.writeFileSync(jsonFile, JSON.stringify({ users: [...users.values()] }));
  }, 300);
}

// ---------------------------------------------------------------- passwords + tokens
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const checkPw = (u, pw) => crypto.timingSafeEqual(Buffer.from(hashPw(pw, u.salt), 'hex'), Buffer.from(u.hash, 'hex'));
function newRecovery(u) { // one-time recovery code (only its hash is stored); shown to the player once
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = crypto.randomBytes(12);
  const code = Array.from(b, (x) => A[x % A.length]).join('');
  u.rec = hashPw(code, u.salt + 'rec'); save(u);
  return code.replace(/(.{4})(?=.)/g, '$1-');
}
const sign = (s) => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
function makeToken(u) {
  const p = Buffer.from(JSON.stringify({ u: u.name.toLowerCase(), e: Date.now() + 30 * 864e5 })).toString('base64url');
  return p + '.' + sign(p);
}
export function userFromToken(tok) {
  const [p, s] = String(tok || '').split('.');
  if (!p || !s) return null;
  const want = sign(p);
  if (want.length !== s.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
  try { const d = JSON.parse(Buffer.from(p, 'base64url').toString()); return d.e > Date.now() ? users.get(d.u) || null : null; } catch { return null; }
}
export const findUser = (name) => users.get(String(name || '').toLowerCase()) || null;

// ---------------------------------------------------------------- levels + stats
export const levelOf = (xp) => 1 + Math.floor(Math.sqrt(xp / 250));
export const xpForLevel = (l) => 250 * (l - 1) * (l - 1);
export function profile(u) {
  const level = levelOf(u.xp);
  const sr = u.sr ?? 1000;
  return { name: u.name, level, xp: u.xp, xpLo: xpForLevel(level), xpHi: xpForLevel(level + 1), kills: u.kills, wins: u.wins, matches: u.matches, cls: u.cls, sr, rank: rankOf(sr) };
}
// called by the server when a match tells an account holder their result. Returns XP gained.
export const RANKS = [[0, 'Bronze', '🥉'], [1100, 'Silver', '🥈'], [1300, 'Gold', '🥇'], [1500, 'Platinum', '💠'], [1800, 'Diamond', '💎'], [2100, 'Legend', '👑']];
export const rankOf = (sr) => { let r = RANKS[0]; for (const x of RANKS) if (sr >= x[0]) r = x; return { name: r[1], icon: r[2] }; };
export function recordMatch(u, { won, kills = 0, place = 0, arena = false }) {
  u.sr ??= 1000; // ranked skill rating: placement + kills
  const d = arena ? (won ? 25 : -12) + kills * 2 : Math.round((12 - Math.min(place || 25, 25)) * 3 + kills * 6 + (won ? 30 : 0));
  u.sr = Math.max(0, u.sr + Math.max(-40, Math.min(80, d)));
  const gain = 50 + kills * 100 + (won ? 500 : 0) + (place && place <= 5 ? (6 - place) * 30 : 0);
  const before = levelOf(u.xp);
  u.matches++; u.kills += kills; if (won) u.wins++; u.xp += gain;
  save(u);
  return { gain, levelUp: levelOf(u.xp) > before };
}
export function setClass(u, cls) { if (typeof cls === 'string' && cls.length < 16 && u.cls !== cls) { u.cls = cls; save(u); } }

// ---------------------------------------------------------------- friends
// u.friends: [names], u.reqIn: [names who asked u]
const disp = (lc) => (users.get(lc) || {}).name || lc;
export function friendAction(u, act, other) {
  const o = findUser(other);
  if (!o || o === u) return 'No player with that name';
  const me = u.name.toLowerCase(), them = o.name.toLowerCase();
  u.friends ||= []; u.reqIn ||= []; o.friends ||= []; o.reqIn ||= [];
  if (act === 'request') {
    if (u.friends.includes(them)) return 'Already friends';
    if (u.reqIn.includes(them)) return friendAction(u, 'accept', other); // they already asked me
    if (o.reqIn.includes(me)) return 'Request already sent';
    if (o.reqIn.length > 50) return 'Their inbox is full';
    o.reqIn.push(me);
  } else if (act === 'accept') {
    if (!u.reqIn.includes(them)) return 'No request from that player';
    u.reqIn = u.reqIn.filter((n) => n !== them);
    if (!u.friends.includes(them)) u.friends.push(them);
    if (!o.friends.includes(me)) o.friends.push(me);
  } else if (act === 'decline') {
    u.reqIn = u.reqIn.filter((n) => n !== them);
  } else if (act === 'remove') {
    u.friends = u.friends.filter((n) => n !== them); o.friends = o.friends.filter((n) => n !== me);
  } else return 'Unknown action';
  save(u); save(o);
  return '';
}
export const friendNames = (u) => (u.friends || []).map(disp);
export const requestNames = (u) => (u.reqIn || []).map(disp);

// ---------------------------------------------------------------- HTTP API
const hits = new Map(); // ip -> { n, reset }
function limited(ip, max = 20) {
  const now = Date.now();
  let h = hits.get(ip);
  if (!h || h.reset < now) { h = { n: 0, reset: now + 10 * 60e3 }; hits.set(ip, h); }
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  return ++h.n > max;
}
const clientIp = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress;

function readBody(req) {
  return new Promise((resolve) => {
    let s = '';
    req.on('data', (c) => { s += c; if (s.length > 4096) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch { resolve({}); } });
  });
}

// returns true when it handled the request
export async function handleApi(req, res) {
  const url = req.url.split('?')[0];
  if (!url.startsWith('/api/')) return false;
  const out = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
  if (req.method === 'GET' && url === '/api/leaderboard') {
    const top = [...users.values()].filter((u) => u.matches > 0).sort((a, b) => (b.sr ?? 1000) - (a.sr ?? 1000)).slice(0, 25)
      .map((u) => ({ name: u.name, sr: u.sr ?? 1000, rank: rankOf(u.sr ?? 1000), level: levelOf(u.xp), wins: u.wins, kills: u.kills }));
    return out(200, { top }), true;
  }
  if (req.method === 'GET' && url === '/api/me') {
    const u = userFromToken(String(req.headers.authorization || '').replace(/^Bearer /, ''));
    return u ? out(200, { profile: profile(u) }) : out(401, { error: 'Please log in again' }), true;
  }
  const authed = () => userFromToken(String(req.headers.authorization || '').replace(/^Bearer /, ''));
  if (req.method === 'POST' && (url === '/api/password' || url === '/api/recovery')) {
    const u = authed(); if (!u) return out(401, { error: 'Please log in again' }), true;
    if (limited(clientIp(req), 20)) return out(429, { error: 'Too many tries. Wait a few minutes.' }), true;
    const b = await readBody(req);
    if (!checkPw(u, String(b.old || ''))) return out(401, { error: 'Current password is wrong' }), true;
    if (url === '/api/password') {
      const pw = String(b.password || ''); if (pw.length < 6 || pw.length > 100) return out(400, { error: 'New password must be at least 6 characters' }), true;
      u.salt = crypto.randomBytes(16).toString('hex'); u.hash = hashPw(pw, u.salt); save(u);
      return out(200, { ok: true, token: makeToken(u) }), true;
    }
    return out(200, { code: newRecovery(u) }), true;
  }
  if (req.method === 'POST' && url === '/api/reset') { // forgot password: username + recovery code
    if (limited(clientIp(req), 8)) return out(429, { error: 'Too many tries. Wait a few minutes.' }), true;
    const b = await readBody(req), u = findUser(b.username), code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!u || !u.rec || hashPw(code, u.salt + 'rec') !== u.rec) return out(401, { error: 'Username or recovery code is wrong' }), true;
    const pw = String(b.password || ''); if (pw.length < 6 || pw.length > 100) return out(400, { error: 'New password must be at least 6 characters' }), true;
    u.salt = crypto.randomBytes(16).toString('hex'); u.hash = hashPw(pw, u.salt); const fresh = newRecovery(u);
    return out(200, { token: makeToken(u), profile: profile(u), code: fresh }), true;
  }
  if (req.method !== 'POST' || (url !== '/api/register' && url !== '/api/login')) return out(404, { error: 'Not found' }), true;
  if (limited(clientIp(req), url === '/api/register' ? 10 : 30)) return out(429, { error: 'Too many tries. Wait a few minutes.' }), true;
  const b = await readBody(req);
  const name = String(b.username || '').trim(), pw = String(b.password || '');
  if (url === '/api/register') {
    if (!/^[A-Za-z0-9_]{3,14}$/.test(name)) return out(400, { error: 'Username: 3-14 letters, numbers or _' }), true;
    if (pw.length < 6 || pw.length > 100) return out(400, { error: 'Password must be at least 6 characters' }), true;
    if (findUser(name)) return out(409, { error: 'That username is taken' }), true;
    const salt = crypto.randomBytes(16).toString('hex');
    const u = { name, salt, hash: hashPw(pw, salt), created: Date.now(), xp: 0, kills: 0, wins: 0, matches: 0, cls: 'ogun', friends: [], reqIn: [] };
    users.set(name.toLowerCase(), u); const code = newRecovery(u);
    console.log(`[accounts] registered ${name}`);
    return out(200, { token: makeToken(u), profile: profile(u), code }), true;
  }
  const u = findUser(name);
  const ok = u && checkPw(u, pw);
  if (!ok) return out(401, { error: 'Wrong username or password' }), true;
  return out(200, { token: makeToken(u), profile: profile(u) }), true;
}
