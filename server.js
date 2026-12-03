// AUTO FIRE game server: serves the website AND runs the online battle royale matches.
// Run:  npm install   then   node server.js   and open http://localhost:8080
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Match, MODES } from './shared/sim.js';
import { OUTFITS } from './shared/world.js';
import { initAccounts, handleApi, userFromToken, findUser, profile, recordMatch, setClass, friendAction, friendNames, requestNames } from './accounts.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(DIR, 'web'), SHARED = path.join(DIR, 'shared');
const PORT = process.env.PORT || 8080;
const TICK_HZ = 15;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' };

// ---------------------------------------------------------------- website
const started = Date.now();
const server = http.createServer((req, res) => {
  if (req.url === '/healthz') { // for the host's uptime checks + a quick look at load
    res.writeHead(200, { 'Content-Type': 'application/json' });
    let players = 0; for (const m of matches) players += m.sockets.size;
    return res.end(JSON.stringify({ ok: true, matches: matches.size, players, uptime: Math.round((Date.now() - started) / 1000) }));
  }
  if (req.url.startsWith('/api/')) { handleApi(req, res).catch((e) => { console.error('[api]', e.message); res.writeHead(500); res.end('{}'); }); return; }
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  const [root, rel] = url.startsWith('/shared/') ? [SHARED, url.slice(8)] : [WEB, url === '/' ? 'index.html' : url];
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(file);
    // 3D models rarely change: let phones keep them (saves data). Code + pages always revalidate.
    const cache = ext === '.glb' || ext === '.jpg' ? 'public, max-age=604800' : 'no-cache';
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': cache });
    res.end(data);
  });
});

// ---------------------------------------------------------------- matchmaking
const matches = new Set();
const lobbies = {}; // one open lobby per mode: solo / duo / squad
function newLobby(mode) {
  const m = new Match((to, msg) => {
    if (to != null && msg.t === 'end' && m.users.has(to)) { // account stats + XP
      const u = m.users.get(to), r = recordMatch(u, { ...msg, arena: !!msg.arena });
      m.users.delete(to); // count each match once
      Object.assign(msg, { xp: r.gain, levelUp: r.levelUp, profile: profile(u) });
    }
    const data = JSON.stringify(msg);
    if (to == null) { for (const ws of m.sockets.values()) if (ws.readyState === 1) ws.send(data); }
    else { const ws = m.sockets.get(to); if (ws && ws.readyState === 1) ws.send(data); }
  }, { mode, teamSize: MODES[mode] });
  m.sockets = new Map(); m.users = new Map();
  matches.add(m);
  return m;
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 24 * 1024 });
// ---------------------------------------------------------------- friends, presence, parties (menu socket)
const menuSocks = new Map(); // lower-case name -> Set of menu sockets
const playing = new Map();   // lower-case name -> match
const parties = new Map();   // lower-case name -> party { leader, members: [lc] }
const leaveTimers = new Map();
const lc = (u) => u.name.toLowerCase();
const tell = (ws, obj) => ws.readyState === 1 && ws.send(JSON.stringify(obj));
function pushTo(name, obj) { const set = menuSocks.get(name); if (set) for (const ws of set) tell(ws, obj); }
function presence(name) { const m = playing.get(name); return m ? (m.state === 'lobby' ? 'lobby' : 'match') : menuSocks.has(name) ? 'online' : 'offline'; }
function partyInfo(name) { const p = parties.get(name); return p ? { leader: findUser(p.leader)?.name || p.leader, members: p.members.map((n) => ({ name: findUser(n)?.name || n, st: presence(n) })) } : null; }
function sendSocial(name) {
  const u = findUser(name); if (!u) return;
  pushTo(name, { t: 'social', friends: friendNames(u).map((n) => ({ name: n, st: presence(n.toLowerCase()) })), reqs: requestNames(u), party: partyInfo(name) });
}
function notifyFriends(name) { const u = findUser(name); if (u) for (const f of u.friends || []) if (menuSocks.has(f)) sendSocial(f); }
function leaveParty(name) {
  const p = parties.get(name); if (!p) return;
  parties.delete(name); p.members = p.members.filter((n) => n !== name);
  if (p.leader === name && p.members.length) p.leader = p.members[0];
  if (p.members.length === 1) parties.delete(p.members[0]);
  for (const n of p.members) sendSocial(n);
  sendSocial(name);
}
function menuMsg(ws, msg) {
  if (msg.t === 'hello') {
    const u = userFromToken(msg.token);
    if (!u) return tell(ws, { t: 'auth' });
    ws.user = lc(u);
    if (!menuSocks.has(ws.user)) menuSocks.set(ws.user, new Set());
    menuSocks.get(ws.user).add(ws);
    clearTimeout(leaveTimers.get(ws.user)); leaveTimers.delete(ws.user);
    tell(ws, { t: 'profile', profile: profile(u) });
    sendSocial(ws.user); notifyFriends(ws.user);
    return;
  }
  const me = ws.user; if (!me) return;
  const u = findUser(me);
  if (msg.t === 'social') return sendSocial(me);
  if (msg.t === 'friend') {
    const err = friendAction(u, String(msg.act), String(msg.name || ''));
    tell(ws, { t: 'note', msg: err || 'Done ✔' });
    const o = findUser(msg.name); sendSocial(me);
    if (o && o !== u) { sendSocial(lc(o)); if (msg.act === 'request' && !err) pushTo(lc(o), { t: 'note', msg: `${u.name} sent you a friend request` }); }
    return;
  }
  if (msg.t === 'pinvite') {
    const o = findUser(msg.name);
    if (!o || !(u.friends || []).includes(lc(o))) return tell(ws, { t: 'note', msg: 'You can only invite friends' });
    if (!menuSocks.has(lc(o))) return tell(ws, { t: 'note', msg: `${o.name} is offline` });
    const p = parties.get(me);
    if (p && p.members.length >= 4) return tell(ws, { t: 'note', msg: 'Party is full (4 max)' });
    pushTo(lc(o), { t: 'pinvite', from: u.name });
    return tell(ws, { t: 'note', msg: `Invite sent to ${o.name}` });
  }
  if (msg.t === 'paccept') {
    const host = findUser(msg.from); if (!host || host === u || !menuSocks.has(lc(host))) return;
    let p = parties.get(lc(host));
    if (p && p.members.length >= 4) return tell(ws, { t: 'note', msg: 'Party is full' });
    leaveParty(me);
    p = parties.get(lc(host));
    if (!p) { p = { leader: lc(host), members: [lc(host)] }; parties.set(lc(host), p); }
    p.members.push(me); parties.set(me, p);
    for (const n of p.members) sendSocial(n);
    return;
  }
  if (msg.t === 'pleave') return leaveParty(me);
  if (msg.t === 'pstart') { // leader starts matchmaking for everyone: all join with the same party code
    const p = parties.get(me);
    if (!p || p.leader !== me) return;
    const code = 'P' + Math.random().toString(36).slice(2, 7).toUpperCase();
    const mode = MODES[msg.mode] ? msg.mode : 'squad';
    for (const n of p.members) pushTo(n, { t: 'pgo', mode, code });
  }
}

wss.on('connection', (ws) => {
  let match = null, id = null, acct = null;
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.t === 'join') {
      if (match) return;
      const u = userFromToken(msg.token);
      if (!u) { tell(ws, { t: 'auth' }); return ws.close(); }
      acct = lc(u); setClass(u, String(msg.cls || ''));
      const mode = MODES[msg.mode] ? msg.mode : 'solo';
      const cap = { tdm: 12, ffa: 10, gungame: 10, snd: 10 }[mode] || 25;
      if (!lobbies[mode] || lobbies[mode].state !== 'lobby' || lobbies[mode].humans.length >= cap) lobbies[mode] = newLobby(mode);
      match = lobbies[mode];
      const party = String(msg.party || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      const lvl = profile(u).level, oi = Number(msg.outfit) | 0;
      id = match.addHuman(u.name, party, String(msg.cls || ''), String(msg.prim || ''), OUTFITS[oi] && OUTFITS[oi].lvl <= lvl ? oi : 0);
      match.sockets.set(id, ws); match.users.set(id, u);
      playing.set(acct, match); notifyFriends(acct);
      ws.send(JSON.stringify({ t: 'joined', id }));
      console.log(`[join] ${u.name} -> ${mode} lobby${party ? ' party ' + party : ''} (${match.humans.length} waiting)`);
      return;
    }
    if (msg.t === 'rtc') { // voice chat: pass connection info ONLY between teammates in the same match
      if (!match || match.state !== 'playing') return;
      const me = match.ents.get(id), to = match.ents.get(msg.to);
      if (!me || !to || to === me || !to.human || to.team !== me.team) return;
      const peer = match.sockets.get(msg.to);
      if (peer && peer.readyState === 1) peer.send(JSON.stringify({ t: 'rtc', from: id, data: msg.data }));
      return;
    }
    if (match) match.handle(id, msg);
    else menuMsg(ws, msg);
  });
  ws.on('close', () => {
    if (ws.user) {
      const set = menuSocks.get(ws.user); set?.delete(ws);
      if (set && !set.size) {
        menuSocks.delete(ws.user); notifyFriends(ws.user);
        const name = ws.user; // keep the party for a minute (the page reloads between matches)
        leaveTimers.set(name, setTimeout(() => { leaveTimers.delete(name); if (!menuSocks.has(name)) leaveParty(name); }, 60e3));
      }
    }
    if (acct && playing.get(acct) === match) { playing.delete(acct); notifyFriends(acct); }
    if (!match) return;
    match.sockets.delete(id);
    match.removeHuman(id);
  });
});

// ---------------------------------------------------------------- game loop
let last = performance.now();
setInterval(() => {
  const now = performance.now(), dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  for (const m of matches) {
    m.tick(dt);
    for (const k in lobbies) if (lobbies[k] === m && m.state !== 'lobby') lobbies[k] = null;
    if ((m.state === 'over' && m.overT > 10) || (m.state !== 'lobby' && m.sockets.size === 0)) matches.delete(m);
    if (m.state === 'lobby' && m.sockets.size === 0 && !Object.values(lobbies).includes(m)) matches.delete(m);
  }
}, 1000 / TICK_HZ);

await initAccounts(DIR);
server.listen(PORT, () => console.log(`AUTO FIRE running at http://localhost:${PORT}`));
