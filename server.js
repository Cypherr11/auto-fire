// AUTO FIRE game server: serves the website AND runs the online battle royale matches.
// Run:  npm install   then   node server.js   and open http://localhost:8080
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Match, MODES } from './shared/sim.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const WEB = path.join(DIR, 'web'), SHARED = path.join(DIR, 'shared');
const PORT = process.env.PORT || 8080;
const TICK_HZ = 15;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary', '.ico': 'image/x-icon' };

// ---------------------------------------------------------------- website
const started = Date.now();
const server = http.createServer((req, res) => {
  if (req.url === '/healthz') { // for the host's uptime checks + a quick look at load
    res.writeHead(200, { 'Content-Type': 'application/json' });
    let players = 0; for (const m of matches) players += m.sockets.size;
    return res.end(JSON.stringify({ ok: true, matches: matches.size, players, uptime: Math.round((Date.now() - started) / 1000) }));
  }
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  const [root, rel] = url.startsWith('/shared/') ? [SHARED, url.slice(8)] : [WEB, url === '/' ? 'index.html' : url];
  const file = path.normalize(path.join(root, rel));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(file);
    // 3D models rarely change: let phones keep them (saves data). Code + pages always revalidate.
    const cache = ext === '.glb' ? 'public, max-age=604800' : 'no-cache';
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': cache });
    res.end(data);
  });
});

// ---------------------------------------------------------------- matchmaking
const matches = new Set();
const lobbies = {}; // one open lobby per mode: solo / duo / squad
function newLobby(mode) {
  const m = new Match((to, msg) => {
    const data = JSON.stringify(msg);
    if (to == null) { for (const ws of m.sockets.values()) if (ws.readyState === 1) ws.send(data); }
    else { const ws = m.sockets.get(to); if (ws && ws.readyState === 1) ws.send(data); }
  }, { mode, teamSize: MODES[mode] });
  m.sockets = new Map();
  matches.add(m);
  return m;
}
const cleanName = (n) => String(n || '').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 14) || 'Player';

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 24 * 1024 });
wss.on('connection', (ws) => {
  let match = null, id = null;
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (msg.t === 'join') {
      if (match) return;
      const mode = MODES[msg.mode] ? msg.mode : 'solo';
      if (!lobbies[mode] || lobbies[mode].state !== 'lobby') lobbies[mode] = newLobby(mode);
      match = lobbies[mode];
      const party = String(msg.party || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      id = match.addHuman(cleanName(msg.name), party, String(msg.cls || ''));
      match.sockets.set(id, ws);
      ws.send(JSON.stringify({ t: 'joined', id }));
      console.log(`[join] ${cleanName(msg.name)} -> ${mode} lobby${party ? ' party ' + party : ''} (${match.humans.length} waiting)`);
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
  });
  ws.on('close', () => {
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

server.listen(PORT, () => console.log(`AUTO FIRE running at http://localhost:${PORT}`));
