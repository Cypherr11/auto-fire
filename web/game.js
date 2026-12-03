// AUTO FIRE — browser client. Draws the world, runs YOUR player, talks to the match
// (online: the game server over WebSocket; Training: the same match code running in this tab).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { CLASSES, CKEYS, WEAPON_CATS, ABOKI_SPOTS, SHOP, THROWABLES, OUTFITS, PASS, ATTACH } from '/shared/world.js';
import { terrainH, onRoad } from '/shared/world.js';
import { lineOfSight, throwPath, THROW_SPEED } from '/shared/world.js';
import { HALF, WORLD, WEAPONS, WKEYS, ZONE_PHASES, CANOPY, LOCATIONS, NPC_SPOTS, VEHICLES, VKEYS, clamp, groundHeight, pushOut, locationAt, isWater, waterLevel, seatPos } from '/shared/world.js';
import { Match, MODES } from '/shared/sim.js';
import { Voice } from './voice.js';
import { S, saveSettings, initSettings, openSettings } from './settings.js';
import { initAudio, playShot, beep, sfx, setLoop, stopLoops, startMusic, stopMusic, duckMusic, setVolume, getVolume, toggleMute, setMusicStyle, sting, setBackground } from './audio.js';

// ================================================================ helpers / settings
const $ = (id) => document.getElementById(id);
const rnd = (a, b) => a + (b - a) * Math.random();
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
if (isTouch) document.body.classList.add('touch');
// graphics come from Settings (preset low / medium / high / ultra, or custom)
const HQ = S.preset === 'custom' ? S.shadows !== 'off' || S.bloom : S.preset !== 'low', ULTRA = S.preset === 'ultra' || (S.preset === 'custom' && S.ao);
const K = S.keys;
$('qualityBtn').addEventListener('click', () => openSettings(false));
$('nameInput').value = localStorage.getItem('af_name') || '';

const TIPS = [
  'Tip: Land for rooftop make you see everybody first.',
  'Tip: Green bottle na Agbo — e go heal you.',
  'Tip: Pink vest na Ankara armour — e dey block bullet.',
  'Tip: Blue wall na the zone. No dey outside am!',
  'Tip: Red dots for map na gunshot wey you hear.',
  'Tip: Push forward while you dey fall to drop faster.',
];
$('tip').textContent = pick(TIPS);

// ================================================================ renderer / sky / light
const renderer = new THREE.WebGLRenderer({ antialias: HQ, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, HQ ? 2 : 1.25) * S.res);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.8;
renderer.shadowMap.enabled = HQ && S.shadows !== 'off';
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(S.fov, innerWidth / innerHeight, 0.04, 2000);
camera.rotation.order = 'YXZ';
scene.add(camera);

// time of day: day / dusk / harmattan haze / night (Settings → Graphics; 'random' picks one per visit)
const MOOD = S.mood !== 'random' ? S.mood : Math.random() < 0.5 ? 'day' : pick(['dusk', 'harmattan', 'night']);
const MD = { day: { el: 16, sun: 0xffc896, si: 2.6, hemi: 0.55, fog: 0xd8b08a, fn: 1, ff: 1, exp: 0.8 }, dusk: { el: 4, sun: 0xff8a50, si: 2.0, hemi: 0.42, fog: 0xc98a6a, fn: 0.9, ff: 0.85, exp: 0.72 },
  harmattan: { el: 22, sun: 0xffd9a0, si: 1.7, hemi: 0.7, fog: 0xc9a77c, fn: 0.35, ff: 0.42, exp: 0.85 }, night: { el: -6, sun: 0x8fa8ff, si: 0.9, hemi: 0.35, fog: 0x1c2538, fn: 0.6, ff: 0.65, exp: 0.72 } }[MOOD];
const SUN_DIR = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - MD.el), THREE.MathUtils.degToRad(-125));
function makeSky() {
  const s = new Sky(); s.scale.setScalar(5000);
  const u = s.material.uniforms;
  u.turbidity.value = 9; u.rayleigh.value = 2.4; u.mieCoefficient.value = 0.007; u.mieDirectionalG.value = 0.86;
  u.sunPosition.value.copy(SUN_DIR);
  return s;
}
scene.add(makeSky());
{
  const pmrem = new THREE.PMREMGenerator(renderer), env = new THREE.Scene();
  env.add(makeSky());
  scene.environment = pmrem.fromScene(env, 0, 0.1, 10000).texture;
  scene.environmentIntensity = 0.55;
}
scene.fog = new THREE.Fog(MD.fog, (HQ ? 90 : 60) * S.view * MD.fn, (HQ ? 520 : 300) * S.view * MD.ff);
if (MOOD === 'night') { const moon = SUN_DIR.clone(); moon.y = Math.abs(moon.y) + 0.5; SUN_DIR.copy(moon.normalize()); }
scene.add(new THREE.HemisphereLight(MOOD === 'night' ? 0x9fb0ff : 0xffe8cc, 0x5a3a24, MD.hemi));
const sun = new THREE.DirectionalLight(MD.sun, MD.si);
renderer.toneMappingExposure = MD.exp;
sun.position.copy(SUN_DIR).multiplyScalar(200);
scene.add(sun, sun.target);
if (HQ) {
  sun.castShadow = S.shadows !== 'off';
  const sm = S.shadows === 'low' ? 1024 : ULTRA ? 4096 : 2048; sun.shadow.mapSize.set(sm, sm);
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 450 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
}

let composer = null;
if (HQ && (S.bloom || S.ao)) {
  const pr = renderer.getPixelRatio();
  const rt = new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { samples: ULTRA ? 4 : 2, type: THREE.HalfFloatType });
  composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  if (S.ao) {
    const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
    ao.updateGtaoMaterial({ radius: 0.8, distanceExponent: 1.6, thickness: 2, scale: 1.1 });
    ao.blendIntensity = 0.75;
    composer.addPass(ao);
  }
  if (S.bloom) composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.2, 0.4, 2.2));
  composer.addPass(new OutputPass());
}
function renderFrame() { if (composer) composer.render(); else renderer.render(scene, camera); }
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (composer) composer.setSize(innerWidth, innerHeight);
});

// ================================================================ procedural textures
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = HQ ? 8 : 2;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function noise(x, w, h, alpha, n = 1800, size = 2) {
  for (let i = 0; i < n; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * alpha})`; x.fillRect(Math.random() * w, Math.random() * h, size, size); }
}
// Each facade tile = 4m wide x 4m tall (one floor, two window bays). White base => tinted by building colour.
function facade(style) {
  return canvasTex(128, 128, (x) => {
    x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, 128, 128);
    noise(x, 128, 128, 0.06, 900);
    const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(60,40,20,0.10)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const glass = (X, Y, W, H) => {
      const lit = Math.random() < 0.25;
      const gg = x.createLinearGradient(X, Y, X + W, Y + H);
      gg.addColorStop(0, lit ? '#ffd9a0' : '#3c5468'); gg.addColorStop(1, lit ? '#e8a860' : '#1d2b38');
      x.fillStyle = gg; x.fillRect(X, Y, W, H);
      x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(X + 2, Y + 2, W * 0.35, H - 4);
    };
    if (style === 0) { // framed windows with sills
      for (const X of [16, 74]) { x.fillStyle = '#d9d2c3'; x.fillRect(X - 4, 26, 46, 58); glass(X, 30, 38, 50); x.fillStyle = '#bdb4a2'; x.fillRect(X - 6, 84, 50, 6); x.fillStyle = '#6b6258'; x.fillRect(X + 18, 30, 2, 50); }
    } else if (style === 1) { // balcony + door
      glass(14, 22, 40, 70); x.fillStyle = '#6b6258'; x.fillRect(33, 22, 2, 70);
      glass(76, 30, 36, 44);
      x.fillStyle = '#cfc7b6'; x.fillRect(4, 92, 120, 8);
      x.strokeStyle = '#3d3a36'; x.lineWidth = 2; x.beginPath(); x.moveTo(4, 70); x.lineTo(124, 70); x.stroke();
      for (let i = 6; i < 124; i += 8) { x.beginPath(); x.moveTo(i, 70); x.lineTo(i, 92); x.stroke(); }
    } else if (style === 2) { // louvre windows + AC units (very Lagos)
      for (const X of [14, 76]) {
        x.fillStyle = '#2f3f4c'; x.fillRect(X, 28, 38, 48);
        x.fillStyle = '#8fa3b0'; for (let y = 30; y < 76; y += 6) x.fillRect(X + 1, y, 36, 3);
      }
      x.fillStyle = '#d8d8d8'; x.fillRect(78, 82, 30, 18); x.fillStyle = '#9a9a9a';
      for (let i = 81; i < 106; i += 4) x.fillRect(i, 85, 2, 12);
      x.fillStyle = 'rgba(80,60,40,0.25)'; x.fillRect(90, 100, 3, 28); // AC drip stain
    } else { // glass tower curtain wall
      x.fillStyle = '#20303c'; x.fillRect(0, 0, 128, 128);
      for (let X = 0; X < 128; X += 32) for (let Y = 0; Y < 128; Y += 32) glass(X + 2, Y + 2, 28, 28);
    }
    x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, 122, 128, 6);
  });
}
const FACADES = [0, 1, 2, 3].map(facade);
const texLoader = new THREE.TextureLoader();
const PHOTO = (name, rep = 1) => { const t = texLoader.load(`/textures/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = HQ ? 8 : 2; t.repeat.set(rep, rep); return t; };
const TX = { plaster: PHOTO('grey_plaster_02'), brick: PHOTO('red_brick'), concrete: PHOTO('brushed_concrete'), roof: PHOTO('clay_roof_tiles'), iron: PHOTO('corrugated_iron'), asphalt: PHOTO('asphalt_02'), grass: PHOTO('forrest_ground_01'), sand: PHOTO('coast_sand_01') };
const groundTex = canvasTex(256, 256, (x) => {
  x.fillStyle = '#b5693d'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) { const v = Math.random(); x.fillStyle = v < 0.5 ? `rgba(120,60,30,${Math.random() * 0.35})` : `rgba(220,150,100,${Math.random() * 0.25})`; x.fillRect(Math.random() * 256, Math.random() * 256, 3, 3); }
  for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(90,110,40,${Math.random() * 0.35})`; x.beginPath(); x.arc(Math.random() * 256, Math.random() * 256, rnd(3, 12), 0, 7); x.fill(); }
});
const roadTex = canvasTex(256, 256, (x) => {
  x.fillStyle = '#3b3a39'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.25)' : 'rgba(255,255,255,0.06)'; x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  x.fillStyle = '#9b958c'; x.fillRect(0, 0, 18, 256); x.fillRect(238, 0, 18, 256); // kerbs / walkway
  x.fillStyle = '#d6b03a'; x.fillRect(22, 0, 4, 256); x.fillRect(230, 0, 4, 256);
  x.fillStyle = '#eeeeee'; x.fillRect(125, 20, 6, 90); x.fillRect(125, 148, 6, 90);
  x.fillStyle = 'rgba(0,0,0,0.25)'; x.beginPath(); x.ellipse(80, 180, 20, 9, 0.3, 0, 7); x.fill(); // pothole patch
});
const waterBump = canvasTex(256, 256, (x) => {
  x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.25})`; x.beginPath(); x.ellipse(Math.random() * 256, Math.random() * 256, rnd(4, 18), rnd(1, 3), 0, 0, 7); x.fill(); }
});
waterBump.colorSpace = THREE.NoColorSpace; waterBump.repeat.set(80, 80);
function makeWaterNormal(rep) {
  const N = 256, data = new Uint8Array(N * N * 4), hgt = new Float32Array(N * N), T = Math.PI * 2 / N;
  const waves = Array.from({ length: 9 }, () => [Math.ceil(Math.random() * 7), Math.ceil(Math.random() * 7) * (Math.random() < 0.5 ? -1 : 1), Math.random() * 6, Math.random() * 0.6 + 0.2]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let h = 0; for (const [a, b, p, amp] of waves) h += Math.sin((a * x + b * y) * T + p) * amp / Math.hypot(a, b); hgt[y * N + x] = h; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = hgt[y * N + ((x + 1) % N)] - hgt[y * N + ((x + N - 1) % N)], dy = hgt[((y + 1) % N) * N + x] - hgt[((y + N - 1) % N) * N + x];
    const l = Math.hypot(dx * 3, dy * 3, 1), i = (y * N + x) * 4;
    data[i] = (-dx * 3 / l * 0.5 + 0.5) * 255; data[i + 1] = (-dy * 3 / l * 0.5 + 0.5) * 255; data[i + 2] = (1 / l * 0.5 + 0.5) * 255; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.needsUpdate = true; t.anisotropy = HQ ? 8 : 2;
  return t;
}
const waterNormal = makeWaterNormal(420), creekNormal = makeWaterNormal(0.35);
const ANKARA_COLS = [['#e63946', '#ffb703', '#1d3557'], ['#2a9d8f', '#e9c46a', '#264653'], ['#ff006e', '#fb5607', '#3a0ca3'], ['#06d6a0', '#ffd166', '#073b4c'],
  ['#8338ec', '#ffbe0b', '#ff006e'], ['#f77f00', '#003049', '#fcbf49'], ['#008751', '#ffffff', '#1b1b1b'], ['#c1121f', '#fdf0d5', '#003049']];
const ANKARA = ANKARA_COLS.map(([bg, a, b]) => canvasTex(64, 64, (x) => {
  x.fillStyle = bg; x.fillRect(0, 0, 64, 64);
  x.fillStyle = a; for (const [cx, cy] of [[16, 16], [48, 48], [48, 16], [16, 48]]) { x.beginPath(); x.arc(cx, cy, 9, 0, 7); x.fill(); }
  x.fillStyle = b; for (const [cx, cy] of [[16, 16], [48, 48], [48, 16], [16, 48]]) { x.beginPath(); x.arc(cx, cy, 4, 0, 7); x.fill(); }
  x.strokeStyle = b; x.lineWidth = 3; x.beginPath(); x.moveTo(32, 0); x.lineTo(64, 32); x.lineTo(32, 64); x.lineTo(0, 32); x.closePath(); x.stroke();
}));

// ================================================================ world mesh (from the shared map data)
const tmpCol = new THREE.Color();
function colorize(g, color) {
  tmpCol.set(color);
  const n = g.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = tmpCol.r; c[i * 3 + 1] = tmpCol.g; c[i * 3 + 2] = tmpCol.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const lists = { build: [[], [], [], []], plain: [], road: [], ground: [], glass: [], lamp: [], water: [] };
const _q = new THREE.Quaternion(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _zAxis = new THREE.Vector3(0, 0, 1);
const signMeshes = [];
function signTexture([title, sub, bg, fg]) {
  return canvasTex(512, 200, (x) => {
    x.fillStyle = bg; x.fillRect(0, 0, 512, 200);
    x.fillStyle = 'rgba(255,255,255,0.08)'; for (let i = -200; i < 512; i += 40) { x.beginPath(); x.moveTo(i, 200); x.lineTo(i + 200, 0); x.lineTo(i + 220, 0); x.lineTo(i + 20, 200); x.fill(); }
    x.strokeStyle = fg; x.lineWidth = 8; x.strokeRect(10, 10, 492, 180);
    x.fillStyle = fg; x.textAlign = 'center';
    x.font = '900 78px system-ui, Segoe UI, sans-serif'; x.fillText(title, 256, 105);
    x.font = '600 32px system-ui, Segoe UI, sans-serif'; x.fillText(sub, 256, 158);
  }, false);
}
for (const p of WORLD.parts) {
  if (p.k === 'box' && p.list === 'road') continue; // roads are painted onto the terrain
  if (p.k === 'box') {
    const g = new THREE.BoxGeometry(p.w, p.h, p.d);
    if (p.windows) {
      const uv = g.attributes.uv;
      for (let f = 0; f < 6; f++) {
        const [su, sv] = f < 2 ? [p.d / 4, p.h / 4] : f < 4 ? [0.02, 0.02] : [p.w / 4, p.h / 4];
        for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); }
      }
    }
    if (p.ry) g.rotateY(p.ry);
    g.translate(p.x, p.y + p.h / 2, p.z);
    if (p.list === 'road' || p.list === 'ground' || p.list === 'water') { // world-planar UVs
      const pos = g.attributes.position, uv = g.attributes.uv, alongZ = p.d > p.w;
      for (let i = 0; i < pos.count; i++) {
        const X = pos.getX(i), Z = pos.getZ(i);
        if (p.list !== 'road') uv.setXY(i, X / 10, Z / 10);
        else if (alongZ) uv.setXY(i, (X - (p.x - p.w / 2)) / p.w, Z / 10);
        else uv.setXY(i, (Z - (p.z - p.d / 2)) / p.d, X / 10);
      }
    }
    colorize(g, p.color);
    if (p.list === 'build') lists.build[p.h > 28 ? 3 : Math.abs(Math.floor(p.x * 7 + p.z * 13)) % 3].push(g);
    else lists[p.list].push(g);
  } else if (p.k === 'cyl') {
    const g = new THREE.CylinderGeometry(p.rt, p.rb, p.h, p.seg); g.translate(p.x, p.y + p.h / 2, p.z);
    lists.plain.push(colorize(g, p.color));
  } else if (p.k === 'cone') {
    const g = new THREE.ConeGeometry(p.r, p.h, p.seg); g.translate(p.x, p.y + p.h / 2, p.z);
    lists.plain.push(colorize(g, p.color));
  } else if (p.k === 'roof') { // pitched roof: a box whose top face is squashed into a ridge
    const g = new THREE.BoxGeometry(p.w, p.h, p.d), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) { if (p.alongX) pos.setZ(i, 0); else pos.setX(i, 0); }
    g.computeVertexNormals(); g.translate(p.x, p.y + p.h / 2, p.z);
    lists.plain.push(colorize(g, p.color));
  } else if (p.k === 'beam') {
    _v1.fromArray(p.a); _v2.fromArray(p.b);
    const len = _v1.distanceTo(_v2), g = new THREE.BoxGeometry(p.t, p.t, len);
    _q.setFromUnitVectors(_zAxis, _v2.clone().sub(_v1).normalize()); g.applyQuaternion(_q);
    g.translate((_v1.x + _v2.x) / 2, (_v1.y + _v2.y) / 2, (_v1.z + _v2.z) / 2);
    lists.plain.push(colorize(g, p.color));
  } else if (p.k === 'palm') {
    const py = p.y || 0;
    const trunk = new THREE.CylinderGeometry(0.16, 0.28, p.h, 7); trunk.translate(p.x, py + p.h / 2, p.z);
    lists.plain.push(colorize(trunk, 0x7a5230));
    for (const r of p.rots) {
      const leaf = new THREE.ConeGeometry(0.55, 3.6, 4);
      leaf.scale(1, 1, 0.35); leaf.rotateZ(Math.PI / 2.2); leaf.translate(1.6, -0.3, 0); leaf.rotateY(r); leaf.translate(p.x, py + p.h, p.z);
      lists.plain.push(colorize(leaf, 0x2f8f3a));
    }
  } else if (p.k === 'sign') {
    const tex = signTexture(p.s);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 }));
    const back = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.2, p.h + 0.2, 0.15), new THREE.MeshStandardMaterial({ color: 0x333333 }));
    const grp = new THREE.Group(); front.position.z = 0.09; grp.add(back, front);
    const front2 = front.clone(); front2.rotation.y = Math.PI; front2.position.z = -0.09; grp.add(front2);
    grp.position.set(p.x, p.y, p.z); grp.rotation.y = p.ry;
    back.castShadow = HQ; scene.add(grp); signMeshes.push(back);
  }
}
const worldMeshes = [];
{ // terrain: hills + valleys, grass / sand / asphalt painted with vertex colours
  const size = HALF * 2 + 90, seg = HQ ? 200 : 140;
  const tg = new THREE.PlaneGeometry(size, size, seg, seg); tg.rotateX(-Math.PI / 2);
  const pos = tg.attributes.position, cols = new Float32Array(pos.count * 3), c = new THREE.Color(), tw = new Float32Array(pos.count * 3);
  const grass = [new THREE.Color(0x5d8f3a), new THREE.Color(0x77984a), new THREE.Color(0x4e7a33)], sand = new THREE.Color(0xd9c08c), road = new THREE.Color(0x3b3b3e), dirt = new THREE.Color(0x9a7b54);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = terrainH(x, z);
    pos.setY(i, y);
    const e = Math.max(Math.abs(x), Math.abs(z)), n = Math.sin(x * 0.31) * Math.cos(z * 0.27) * 0.5 + 0.5;
    const isRoad = onRoad(x, z), beach = e > HALF - 14 || y < 0.5;
    tw[i * 3] = isRoad || beach ? 0 : 1; tw[i * 3 + 1] = beach && !isRoad ? 1 : 0; tw[i * 3 + 2] = isRoad ? 1 : 0;
    if (!isRoad && !beach && onRoad(x, z, 1.5)) { tw[i * 3] = 0.4; tw[i * 3 + 1] = 0.6; } // dusty road edge
    const v = 0.88 + n * 0.2; c.setRGB(v, v * (beach || isRoad ? 1 : 1.02), v * (beach || isRoad ? 1 : 0.95));
    if (!isRoad && !beach) c.multiplyScalar(1 - clamp((y - 10) / 30, 0, 0.18)); // hilltops a little darker
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  tg.setAttribute('color', new THREE.BufferAttribute(cols, 3)); tg.setAttribute('tw', new THREE.BufferAttribute(tw, 3)); tg.computeVertexNormals();
  const tmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  tmat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tGrass: { value: TX.grass }, tSand: { value: TX.sand }, tRoad: { value: TX.asphalt } });
    sh.vertexShader = 'attribute vec3 tw;\nvarying vec3 vTw;\nvarying vec2 vTUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvTw = tw; vTUv = position.xz / 6.0;');
    sh.fragmentShader = 'uniform sampler2D tGrass;\nuniform sampler2D tSand;\nuniform sampler2D tRoad;\nvarying vec3 vTw;\nvarying vec2 vTUv;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      'vec3 tg_ = texture2D(tGrass, vTUv).rgb, ts_ = texture2D(tSand, vTUv * 0.8).rgb, tr_ = texture2D(tRoad, vTUv * 0.7).rgb;\nvec3 far_ = texture2D(tGrass, vTUv * 0.11).rgb; tg_ = mix(tg_, far_, 0.35);\ndiffuseColor.rgb *= (tg_ * vTw.x + ts_ * vTw.y + tr_ * vTw.z) * 1.35;');
  };
  const tm = new THREE.Mesh(tg, tmat);
  tm.receiveShadow = HQ; scene.add(tm); worldMeshes.push(tm);
}
function addWorldMesh(geos, mat, shadows = true) {
  if (!geos.length) return;
  const m = new THREE.Mesh(mergeGeometries(geos), mat);
  m.castShadow = shadows && HQ; m.receiveShadow = HQ;
  scene.add(m); worldMeshes.push(m);
}
lists.build.forEach((geos, i) => addWorldMesh(geos, new THREE.MeshStandardMaterial(i === 3
  ? { vertexColors: true, map: FACADES[i], roughness: 0.35, metalness: 0.3 }
  : { vertexColors: i !== 1, map: [TX.plaster, TX.brick, TX.concrete][i], roughness: 0.9 })));
addWorldMesh(lists.plain, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
addWorldMesh(lists.glass, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.6 }));
addWorldMesh(lists.lamp, new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xfff0c0, emissiveIntensity: 1.2 }), false);
addWorldMesh(lists.road, new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.92 }), false);
addWorldMesh(lists.ground, new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1 }), false);
addWorldMesh(lists.water, new THREE.MeshStandardMaterial({ color: 0x1f6e7e, roughness: 0.06, metalness: 0.35, normalMap: creekNormal, normalScale: new THREE.Vector2(0.45, 0.45), transparent: true, opacity: 0.9, envMapIntensity: 1.3 }), false);
worldMeshes.push(...signMeshes);
const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: 0x135d73, roughness: 0.05, metalness: 0.35, normalMap: waterNormal, normalScale: new THREE.Vector2(0.4, 0.4), envMapIntensity: 1.4 }));
water.rotation.x = -Math.PI / 2; water.position.y = -0.8; water.receiveShadow = HQ;
scene.add(water);

// ================================================================ sky clouds (soft painted sprites)
const cloudTex = canvasTex(256, 128, (x) => {
  for (let i = 0; i < 14; i++) {
    const cx = 40 + Math.random() * 176, cy = 50 + Math.random() * 40, r = 22 + Math.random() * 34;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(255,248,240,0.75)'); g.addColorStop(1, 'rgba(255,240,225,0)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 128);
  }
}, false);
const clouds = [];
for (let i = 0; i < (HQ ? 22 : 10); i++) {
  const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, fog: false, depthWrite: false, transparent: true, opacity: 0.7 + Math.random() * 0.3, color: 0xffe6cc }));
  const a = Math.random() * Math.PI * 2, d = 300 + Math.random() * 800;
  c.position.set(Math.cos(a) * d, 180 + Math.random() * 140, Math.sin(a) * d); c.scale.set(260 + Math.random() * 200, 90 + Math.random() * 60, 1);
  c.userData.v = 2 + Math.random() * 3; scene.add(c); clouds.push(c);
}
const muzzleLight = HQ ? new THREE.PointLight(0xffb060, 0, 14, 2) : null;
if (muzzleLight) { camera.add(muzzleLight); muzzleLight.position.set(0.15, -0.05, -0.9); }

// ================================================================ power effects (lightning, charm smoke, iron glow…)
const bolts = [];
function lightning(x, y, z) {
  const pts = []; let px = x + rnd(-6, 6), pz = z + rnd(-6, 6);
  for (let h = 170; h >= y; h -= 10) { pts.push(new THREE.Vector3(px, Math.max(h, y), pz)); px += (x - px) * 0.25 + rnd(-3, 3); pz += (z - pz) * 0.25 + rnd(-3, 3); }
  pts.push(new THREE.Vector3(x, y, z));
  for (const [w, c, o] of [[1, 0xffffff, 1], [1, 0x9fd3ff, 0.6]]) {
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p) => p.clone().add(new THREE.Vector3(rnd(-0.3, 0.3) * w, 0, rnd(-0.3, 0.3) * w)))), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: o, fog: false }));
    l.frustumCulled = false; scene.add(l); bolts.push({ l, t: 0.35 });
  }
  if (strikeLight) { strikeLight.position.set(x, y + 20, z); strikeLight.intensity = 6000; }
  for (let i = 0; i < 8; i++) puff(new THREE.Vector3(x + rnd(-3, 3), y + 0.3, z + rnd(-3, 3)), 0x9a8a7a, 2.2);
}
const strikeLight = HQ ? new THREE.PointLight(0xbfe4ff, 0, 120, 1.6) : null;
if (strikeLight) scene.add(strikeLight);
const ringGeo = new THREE.RingGeometry(6.2, 7, 48); ringGeo.rotateX(-Math.PI / 2);
const warnRings = [];
function warnRing(x, y, z, color = 0x7cc4ff, dur = 0.8) {
  const r = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  r.position.set(x, y + 0.15, z); scene.add(r); warnRings.push({ r, t: dur, d: dur });
}
function updatePowerFx(dt) {
  for (let i = bolts.length - 1; i >= 0; i--) { const b = bolts[i]; b.t -= dt; b.l.material.opacity = Math.max(0, b.t / 0.35) * (Math.random() < 0.3 ? 0.3 : 1); if (b.t <= 0) { scene.remove(b.l); b.l.geometry.dispose(); bolts.splice(i, 1); } }
  for (let i = warnRings.length - 1; i >= 0; i--) { const w = warnRings[i]; w.t -= dt; w.r.material.opacity = 0.85 * (w.t / w.d); w.r.scale.setScalar(1 + (1 - w.t / w.d) * 0.3); if (w.t <= 0) { scene.remove(w.r); warnRings.splice(i, 1); } }
  if (strikeLight) strikeLight.intensity *= Math.pow(0.002, dt);
}
const IRON_M = new THREE.MeshBasicMaterial({ color: 0xffc94d, transparent: true, opacity: 0.22, depthWrite: false });
const IRON_G = new THREE.SphereGeometry(0.75, 16, 12);
function dizzySprite() {
  const t = canvasTex(128, 64, (x) => { x.font = '44px system-ui'; x.textAlign = 'center'; x.fillText('💫🌀', 64, 48); }, false);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); sp.scale.set(1.1, 0.55, 1); sp.position.y = 2.15; return sp;
}

// ================================================================ effects
const tracers = [];
for (let i = 0; i < 64; i++) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0 }));
  l.frustumCulled = false; scene.add(l); tracers.push({ l, t: 0 });
}
let tracerIdx = 0;
function tracer(a, b, color = 0xffe08a) {
  const tr = tracers[tracerIdx++ % tracers.length], p = tr.l.geometry.attributes.position;
  p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true;
  tr.l.material.color.setHex(color); tr.t = 0.08;
}
const puffs = [];
const puffGeo = new THREE.SphereGeometry(0.12, 6, 5);
for (let i = 0; i < 40; i++) {
  const m = new THREE.Mesh(puffGeo, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true })); m.visible = false; scene.add(m); puffs.push({ m, t: 0, size: 1 });
}
let puffIdx = 0;
function puff(p, color = 0xc9a27a, size = 1) {
  const s = puffs[puffIdx++ % puffs.length];
  s.m.position.copy(p); s.m.material.color.setHex(color); s.m.visible = true; s.t = 0.3; s.size = size;
}
function updateEffects(dt) {
  for (const tr of tracers) if (tr.t > 0) { tr.t -= dt; tr.l.material.opacity = Math.max(0, tr.t / 0.08); }
  for (const s of puffs) if (s.t > 0) {
    s.t -= dt; const k = 1 - s.t / 0.3;
    s.m.scale.setScalar(s.size * (1 + k * 2.5)); s.m.material.opacity = 1 - k; s.m.position.y += dt * 0.6;
    if (s.t <= 0) s.m.visible = false;
  }
}

// ================================================================ characters (other players + bots)
const SKIN = [0x5a3825, 0x4a2c1a, 0x6e4529, 0x3d2414, 0x7b4b2a];
const TROUSER = [0x2d3436, 0x1e3a5f, 0x4b3621, 0x556b2f, 0x222222];
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
const SKIN_M = SKIN.map((c) => std(c, { roughness: 0.6 }));
const TROUSER_M = TROUSER.map((c) => std(c, { roughness: 0.9 }));
const TOP_M = ANKARA.map((t) => new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }));
const GUN_M = std(0x1c1c1c, { metalness: 0.6, roughness: 0.4 });
const SHOE_M = std(0x111111);
const G = {
  torso: new THREE.BoxGeometry(0.46, 0.62, 0.26), head: new THREE.SphereGeometry(0.16, 14, 12), neck: new THREE.CylinderGeometry(0.07, 0.08, 0.12, 8),
  arm: new THREE.BoxGeometry(0.13, 0.6, 0.14), leg: new THREE.BoxGeometry(0.17, 0.86, 0.19), shoe: new THREE.BoxGeometry(0.18, 0.1, 0.3),
  fila: new THREE.CylinderGeometry(0.15, 0.17, 0.16, 12), gun: new THREE.BoxGeometry(0.07, 0.1, 0.72),
  chute: new THREE.SphereGeometry(2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.2),
};
const avatars = new Map();

// ---------------- real 3D models: Quaternius "Toon Shooter Game Kit" (CC0 / public domain)
const MODELS = { ready: false, chars: [], guns: {} };
const CHAR_FILES = ['soldier', 'enemy', 'hazmat'];
const HAND_GUN = { pistol: 'Pistol', smg: 'SMG', shotgun: 'Shotgun', rifle: 'AK', sniper: 'Sniper' };
const OUTFIT = [0x008751, 0xc1121f, 0xffb703, 0x3a86ff, 0x8338ec, 0xff006e, 0x2a9d8f, 0xf77f00, 0x264653, 0x6a994e, 0xe9c46a];
// guns hang off the right index-finger bone; some are a group of meshes, so check every ancestor
const gunRoot = (o) => { for (let p = o; p; p = p.parent) if (p.parent && /Index1/.test(p.parent.name) && !p.isBone) return p; return null; };
const isHandGun = (o) => !!gunRoot(o);
const KEEP_GUNS = new Set(Object.values(HAND_GUN));
async function loadModels(onProgress) {
  const loader = new GLTFLoader();
  const files = [...CHAR_FILES, ...Object.keys(HAND_GUN)];
  let done = 0;
  const all = await Promise.all(files.map((f) => loader.loadAsync(`/models/${f}.glb`).then((g) => { onProgress(++done / files.length); return g; })));
  all.slice(0, CHAR_FILES.length).forEach((g) => {
    const clips = {};
    for (const c of g.animations) { const n = c.name.split('|').pop(); if (!clips[n]) clips[n] = c; }
    g.scene.updateMatrixWorld(true);
    const box = new THREE.Box3();
    g.scene.traverse((o) => { if (o.isMesh && !isHandGun(o)) box.expandByObject(o, true); });
    MODELS.chars.push({ scene: g.scene, clips, scale: 1.8 / (box.max.y - box.min.y) });
  });
  Object.keys(HAND_GUN).forEach((k, i) => {
    const g = all[CHAR_FILES.length + i].scene;
    const box = new THREE.Box3().setFromObject(g);
    MODELS.guns[k] = { scene: g, size: box.getSize(new THREE.Vector3()), min: box.min.clone(), max: box.max.clone() };
  });
  const REAL = { rifle: 'rifle', m4: 'm4', lmg: 'lmg', smg: 'smg', uzi: 'uzi', shotgun: 'shotgun', dbarrel: 'dbarrel', sniper: 'sniper', dmr: 'dmr', pistol: 'pistol', deagle: 'deagle', rpg: 'rpg', knife: 'knife', dagger: 'knife', cutlass: 'cutlass', bottle: 'bottle', plank: 'plank' };
  await Promise.all(Object.keys(REAL).filter((k) => WEAPONS[k]).map(async (k) => { // real guns (Sketchfab, see web/models/CREDITS.txt)
    try {
      const g = (await loader.loadAsync(`/models/w_${REAL[k]}.glb?v=3`)).scene;
      g.traverse((o) => { if (o.isMesh) { o.castShadow = HQ; if (o.material) o.material.envMapIntensity = 0.8; } });
      const box = new THREE.Box3().setFromObject(g);
      MODELS.guns['w_' + k] = { scene: g, size: box.getSize(new THREE.Vector3()), min: box.min.clone(), max: box.max.clone(), real: true };
      WEAPONS[k].model = 'w_' + k;
    } catch (err) { console.warn('gun model', k, err); }
  }));
  MODELS.ready = true;
  { // full human characters on every device (phones too); shadows/effects still follow the graphics preset
    try {
      try { // realistic Mixamo operators (converted with tools/convert_characters.py) + one shared animation library
        const [an, ...ops] = await Promise.all(['anims', 'op_swat', 'op_swat_guy', 'op_steve', 'op_gas_mask'].map((f) => loader.loadAsync(`/models/${f}.glb`)));
        MODELS.clips = {}; for (const c of an.animations) MODELS.clips[c.name] = c;
        MODELS.ops = ops.map((g) => g.scene);
      } catch (err) { console.warn('operators failed to load; using the older soldier', err); }
      if (MODELS.ops) return; // the older three.js soldiers are only a fallback (saves 5 MB)
      const g = await loader.loadAsync('/models/human.glb');
      const clips = {}; for (const c of g.animations) clips[c.name] = c;
      MODELS.human = { scene: g.scene, clips };
      try { // second operator: no helmet (same Mixamo skeleton, so the soldier's animations drive her too)
        const g2 = await loader.loadAsync('/models/human2.glb'); g2.scene.updateMatrixWorld(true);
        const box = new THREE.Box3(); g2.scene.traverse((o) => { if (o.isMesh) box.expandByObject(o, true); });
        const hgt = box.max.y - box.min.y;
        const c2 = {}; for (const [n, c] of Object.entries(clips)) { const k = c.clone(); k.tracks = k.tracks.filter((t) => !t.name.startsWith('mixamorigHips.')); c2[n] = k; } // her hip bone is oriented differently: keep it in its rest pose
        MODELS.human2 = { scene: g2.scene, scale: hgt > 0.5 ? 1.72 / Math.max(hgt, 1.8) : 1, clips: c2 };
      } catch (err) { console.warn('second character failed', err); }
    } catch (err) { console.warn('realistic character failed to load; using toon models', err); }
  }
}

const HITBOX_M = new THREE.MeshBasicMaterial({ visible: false });
const HUMAN_TINT = [0xffffff, 0xe8d3b0, 0xc9d6c0, 0xd8c4c4, 0xbfc9d9, 0xd9d0b8]; // subtle uniform variations
const _tintC = new THREE.Color();
const _hv = new THREE.Vector3(), _ad = new THREE.Vector3(), _ba = new THREE.Vector3(), _bb = new THREE.Vector3(), _bq = new THREE.Quaternion(), _bq2 = new THREE.Quaternion(), _bq3 = new THREE.Quaternion();
function aimBone(bone, child, dir) { // rotate a bone so its child sits in world direction 'dir'
  bone.getWorldPosition(_ba); child.getWorldPosition(_bb); _bb.sub(_ba).normalize();
  _bq.setFromUnitVectors(_bb, dir); bone.getWorldQuaternion(_bq2); _bq.multiply(_bq2);
  bone.parent.getWorldQuaternion(_bq3); bone.quaternion.copy(_bq3.invert().multiply(_bq)); bone.updateMatrixWorld(true);
}
const HB_BODY = new THREE.BoxGeometry(0.72, 1.45, 0.55), HB_HEAD = new THREE.SphereGeometry(0.25, 8, 6); // a little generous, like mobile shooters
class Avatar {
  constructor(id, name, human) {
    this.id = id; this.name = name; this.human = human; this.alive = true; this.landed = false; this.deadT = 0; this.seen = false;
    this.target = new THREE.Vector3(); this.tyaw = 0; this.phase = Math.random() * 6; this.speed = 0; this.hits = []; this.shootT = 0;
    const v = id * 7919;
    this.root = new THREE.Group();
    this.body = new THREE.Group(); this.root.add(this.body);
    if (MODELS.ops || MODELS.human) this.buildHuman(v); else if (MODELS.ready) this.buildModel(v); else this.buildBlocks(v);
    this.chute = new THREE.Mesh(G.chute, std(CANOPY[v % CANOPY.length], { side: THREE.DoubleSide })); this.chute.position.y = 5; this.root.add(this.chute);
    scene.add(this.root);
  }
  buildModel(v) {
    const base = MODELS.chars[v % MODELS.chars.length];
    const model = cloneSkinned(base.scene);
    model.scale.setScalar(base.scale); model.rotation.y = Math.PI; // these models are authored facing +Z; the game faces -Z
    const skin = SKIN[(v >> 2) % SKIN.length], outfit = OUTFIT[(v >> 3) % OUTFIT.length], pants = TROUSER[(v >> 5) % TROUSER.length];
    const cache = new Map();
    const remap = (m) => {
      if (cache.has(m)) return cache.get(m);
      const c = m.clone();
      if (m.name === 'Skin') c.color.setHex(skin);
      else if (/Main|Enemy_Red/.test(m.name)) c.color.setHex(outfit);
      else if (m.name === 'Pants') c.color.setHex(pants);
      cache.set(m, c); return c;
    };
    this.guns = {};
    const drop = [];
    model.traverse((o) => {
      const g = gunRoot(o);
      if (g && g === o) { if (KEEP_GUNS.has(o.name)) { this.guns[o.name] = o; o.visible = false; } else drop.push(o); }
      if (!o.isMesh) return;
      o.castShadow = HQ && !g; o.frustumCulled = false;
      o.material = Array.isArray(o.material) ? o.material.map(remap) : remap(o.material);
    });
    for (const o of drop) o.parent.remove(o); // unused guns: remove to save memory + draw calls
    this.model = model; this.body.add(model);
    this.mixer = new THREE.AnimationMixer(model); this.actions = {};
    for (const [n, c] of Object.entries(base.clips)) this.actions[n] = this.mixer.clipAction(c);
    if (this.actions.Death) { this.actions.Death.setLoop(THREE.LoopOnce, 1); this.actions.Death.clampWhenFinished = true; }
    this.play('Idle', 0);
    this.setWeapon('pistol');
    // invisible hitboxes (fast + reliable bullet hits)
    const hb = new THREE.Mesh(HB_BODY, HITBOX_M); hb.position.y = 0.78; hb.userData = { av: this, head: false };
    const hh = new THREE.Mesh(HB_HEAD, HITBOX_M); hh.position.y = 1.58; hh.userData = { av: this, head: true };
    this.body.add(hb, hh); this.hits.push(hb, hh); this.hb = hb; this.hh = hh;
    this.animAcc = 0;
  }
  buildHuman(v) { // realistic rigged soldier, uniform tinted per avatar
    const alt = !MODELS.ops && !!MODELS.human2 && this.id % 2 === 1;
    if (MODELS.ops) { this.op = true; this.opIndex = this.id % MODELS.ops.length; }
    const model = cloneSkinned(MODELS.ops ? MODELS.ops[this.opIndex] : alt ? MODELS.human2.scene : MODELS.human.scene);
    if (MODELS.ops) model.rotation.y = Math.PI; // Mixamo faces +Z
    if (alt) { model.scale.multiplyScalar(MODELS.human2.scale); model.rotation.y = Math.PI; this.alt = true; } // she faces +Z
    const tint = HUMAN_TINT[v % HUMAN_TINT.length];
    const cache = new Map();
    model.traverse((o) => {
      if (o.isBone) { if (o.name === 'mixamorigRightHand') this.hand = o; else if (/^mixamorig(Right|Left)(Arm|ForeArm|Hand|UpLeg|Leg|Foot)$/.test(o.name)) (this.bones ||= {})[o.name.slice(9)] = o; }
      if (!o.isMesh) return;
      o.castShadow = HQ; o.frustumCulled = false;
      if (!cache.has(o.material)) { const c = o.material.clone(); if (!/visor/i.test(c.name) && !this.alt && !this.op) c.color.setHex(tint); cache.set(o.material, c); }
      o.material = cache.get(o.material);
    });
    this.tintMats = [...cache.values()].filter((m) => !/visor/i.test(m.name));
    this.realistic = true; this.model = model; this.body.add(model);
    this.mixer = new THREE.AnimationMixer(model); this.actions = {};
    for (const [n, c] of Object.entries(this.op ? MODELS.clips : this.alt ? MODELS.human2.clips : MODELS.human.clips)) if (n !== 'TPose') this.actions[n] = this.mixer.clipAction(c);
    for (const n of ['death', 'death_back', 'jump_up', 'jump_down', 'throw', 'hit']) if (this.actions[n]) { this.actions[n].setLoop(THREE.LoopOnce, 1); this.actions[n].clampWhenFinished = true; }
    this.play(this.op ? 'idle' : 'Idle', 0);
    this.guns = {}; this.setWeapon('pistol');
    const hb = new THREE.Mesh(HB_BODY, HITBOX_M); hb.position.y = 0.78; hb.userData = { av: this, head: false };
    const hh = new THREE.Mesh(HB_HEAD, HITBOX_M); hh.position.y = 1.58; hh.userData = { av: this, head: true };
    this.body.add(hb, hh); this.hits.push(hb, hh); this.hb = hb; this.hh = hh;
    this.animAcc = 0;
  }
  aimPose() { // point the arms forward like holding a rifle (works for any Mixamo skeleton)
    const b = this.bones; if (!b.RightArm || !b.RightForeArm || !b.LeftArm || !b.LeftForeArm || !b.RightHand || !b.LeftHand) return;
    this.model.updateMatrixWorld(true);
    const yaw = this.root.rotation.y, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const dir = (f, r, u) => _ad.set(fx * f + rx * r, u, fz * f + rz * r).normalize();
    aimBone(b.RightArm, b.RightForeArm, dir(0.55, 0.12, -0.75));
    aimBone(b.RightForeArm, b.RightHand, dir(1, -0.35, 0.15));
    aimBone(b.LeftArm, b.LeftForeArm, dir(0.65, -0.05, -0.65));
    aimBone(b.LeftForeArm, b.LeftHand, dir(1, 0.45, 0.2));
  }
  crouchPose() { // knees bent, thighs forward: a real crouch / slide pose
    const b = this.bones; if (!b.LeftUpLeg || !b.LeftLeg || !b.LeftFoot || !b.RightUpLeg || !b.RightLeg || !b.RightFoot) return;
    this.model.updateMatrixWorld(true);
    const yaw = this.root.rotation.y, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const dir = (f, r, u) => _ad.set(fx * f + rx * r, u, fz * f + rz * r).normalize();
    aimBone(b.LeftUpLeg, b.LeftLeg, dir(0.9, -0.12, -0.45)); aimBone(b.LeftLeg, b.LeftFoot, dir(-0.25, -0.05, -1));
    aimBone(b.RightUpLeg, b.RightLeg, dir(0.55, 0.15, -0.8)); aimBone(b.RightLeg, b.RightFoot, dir(-0.7, 0.05, -0.7));
  }
  setTeamTint(hex) { if (this.tintMats) for (const m of this.tintMats) { if (this.op) m.color.set(0xffffff).lerp(_tintC.setHex(hex), 0.45); else m.color.setHex(hex); } }
  opClip() { // which Mixamo clip fits what this player is doing right now
    if (!this.alive) return this.deathClip ||= Math.random() < 0.5 ? 'death' : 'death_back';
    if (this.downed) return 'prone';
    if (!this.landed) return 'jump_loop';
    const sp = this.speed, st = this.stance || 0, pistol = this.wkey === 'pistol' || this.wkey === 'deagle';
    if (st === 2) return sp > 0.5 ? 'crawl' : 'prone';
    if (st === 1) return sp > 5 ? 'slide' : sp > 0.5 ? 'crouch_walk' : this.shootT > 0 ? 'crouch_aim' : 'crouch';
    if (sp > 6.6) return 'sprint';
    if (sp > 0.6) {
      const yaw = this.root.rotation.y, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const [vx, vz] = this.vel || [this.mvx || 0, this.mvz || 0], vl = Math.hypot(vx, vz) || 1;
      let f = (vx * fx + vz * fz) / vl, r = (vx * rx + vz * rz) / vl; if (Math.abs(f) + Math.abs(r) < 0.1) { f = 1; r = 0; }
      if (pistol && f > 0.8) return sp > 3.2 ? 'pistol_run' : 'pistol_walk';
      this.locoDir = [f, r]; return 'loco'; // CoD-style: blend forward/back/left/right walk + run clips by the real move direction
    }
    if (pistol) return 'pistol_idle';
    return this.shootT > 0 ? 'fire' : this.shootT > -3 ? 'aim' : 'idle';
  }
  updateHuman(dt) {
    const p = this.root.position;
    if (this.op) { // Mixamo operator: real animations for every state
      if (this.alive) this.deathClip = null;
      const clip = this.opClip();
      if (clip === 'loco') this.locomote(dt); else { if (this.lw) this.endLoco(); this.play(clip, clip === 'fire' ? 0.08 : 0.2); }
      if (this.cur && clip !== 'loco') this.cur.timeScale = /run|walk|sprint|crawl/.test(clip) ? clamp(this.speed / (clip.startsWith('sprint') ? 8 : clip.startsWith('run') || clip === 'pistol_run' ? 5.5 : clip === 'crawl' ? 1.6 : 2.2), 0.6, 1.6) : 1;
      const low = !this.alive || this.downed || this.stance === 2, crouch = this.stance === 1;
      this.hb.position.y = low ? 0.3 : crouch ? 0.6 : 0.78; this.hh.position.y = low ? 0.35 : crouch ? 1.15 : 1.58;
      if (!this.alive) { this.deadT += dt; if (this.deadT > 12) this.root.visible = false; } else this.deadT = 0;
      const far = Math.hypot(p.x - player.pos.x, p.z - player.pos.z) > 90;
      this.animAcc += dt;
      if (!far || this.animAcc > 0.1) { this.mixer.update(this.animAcc); this.animAcc = 0; }
      const g = this.guns[this.wkey];
      if (g && this.hand) { g.visible = this.alive && !this.downed; this.hand.getWorldPosition(_hv); this.root.worldToLocal(_hv); const L = (WEAPONS[this.wkey]?.len || 0.6) * 0.8; g.position.set(_hv.x, _hv.y + L * 0.06, _hv.z - L * 0.18); }
      return;
    }
    if (!this.alive || this.downed) { // procedural fall (death / knocked down)
      if (!this.alive) this.deadT += dt; else this.deadT = Math.min(this.deadT + dt, 0.4);
      this.body.rotation.x = Math.max(-Math.PI / 2, -this.deadT * 5);
      this.body.position.y = Math.min(0.15, this.deadT * 0.6);
      this.hb.position.y = 0.3; this.hh.position.y = 0.35;
      if (this.deadT > 12 && !this.alive) this.root.visible = false;
      return;
    }
    if (this.deadT) { this.deadT = 0; this.body.rotation.x = 0; this.body.position.y = 0; this.hb.position.y = 0.78; this.hh.position.y = 1.58; } // respawned / revived
    this.play(!this.landed ? 'Idle' : this.speed > 3 ? 'Run' : this.speed > 0.6 ? 'Walk' : 'Idle', 0.2);
    if (this.cur) this.cur.timeScale = this.speed > 3 ? clamp(this.speed / 6, 0.7, 1.4) : 1;
    const far = Math.hypot(p.x - player.pos.x, p.z - player.pos.z) > 90;
    this.animAcc += dt;
    if (!far || this.animAcc > 0.1) {
      this.mixer.update(this.animAcc); this.animAcc = 0;
      // aim pose: lean the chest forward a little, more while shooting (on top of the animation)
      this.spine ||= this.model.getObjectByName('mixamorigSpine2');
      if (this.spine) this.spine.rotation.x += this.shootT > 0 ? 0.18 : 0.08;
      if (this.bones && this.speed < 3.5) this.aimPose(); // hold the gun up (running keeps the run animation's arms)
      if (this.bones && this.stance === 1) this.crouchPose();
    }
    // the gun follows the right hand and points where the character faces
    const g = this.guns[this.wkey];
    if (g && this.hand) {
      this.hand.getWorldPosition(_hv); this.root.worldToLocal(_hv);
      if (this.bones && this.speed < 3.5) g.position.copy(_hv); else g.position.set(_hv.x * 0.6, _hv.y + 0.12, _hv.z - 0.18);
    }
  }
  locomote(dt) { // 8-way blend space: direction weights x walk/run weights, all clips kept in step so the feet never skate
    if (this.cur) { this.cur.fadeOut(0.2); this.cur = null; }
    const lw = this.lw ||= {}, [f, r] = this.locoDir, sp = this.speed;
    const run = clamp((sp - 2.4) / 1.6, 0, 1), dir = { '': Math.max(0, f) ** 2, _back: Math.max(0, -f) ** 2, _right: Math.max(0, r) ** 2, _left: Math.max(0, -r) ** 2 };
    const k = Math.min(1, dt * 10); let durW = 0, wSum = 0;
    for (const base of ['walk', 'run']) for (const d in dir) {
      const n = base + d, a = this.actions[n]; if (!a) continue;
      const tw = dir[d] * (base === 'run' ? run : 1 - run); lw[n] = (lw[n] || 0) + (tw - (lw[n] || 0)) * k;
      if (lw[n] > 0.01) { if (!a.isScheduled()) a.reset().play(); a.stopFading(); a.setEffectiveWeight(lw[n]); a.timeScale = 0; durW += a.getClip().duration * lw[n]; wSum += lw[n]; }
      else if (a.isScheduled()) a.stop();
    }
    // one shared phase: speed decides the cadence (run clip ~5.5 m/s, walk ~2.2 m/s)
    const rate = clamp(sp / (2.2 + run * 3.3), 0.6, 1.6) / Math.max(0.3, durW / Math.max(wSum, 1e-3));
    this.locoPhase = ((this.locoPhase || 0) + dt * rate) % 1;
    for (const n in lw) { const a = this.actions[n]; if (a && a.isScheduled()) a.time = this.locoPhase * a.getClip().duration; }
  }
  endLoco() { for (const n in this.lw) { const a = this.actions[n]; if (a && a.isScheduled()) { a.stopFading(); a.timeScale = 1; a.fadeOut(0.2); } } this.lw = null; }
  play(name, fade = 0.2) {
    const a = this.actions[name] || this.actions.Idle;
    if (!a || this.cur === a) return;
    a.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (this.cur) this.cur.fadeOut(fade);
    this.cur = a;
  }
  setWeapon(key) {
    if (!this.guns || this.wkey === key) return;
    this.wkey = key;
    if (this.realistic) {
      const gm = MODELS.guns[WEAPONS[key]?.model];
      if (gm && !this.guns[key]) {
        const g = gm.scene.clone(true); g.scale.setScalar((WEAPONS[key].len * 0.8) / gm.size.x);
        g.rotation.y = -Math.PI / 2; // barrel (-X) faces forward (-Z)
        g.traverse((o) => { if (o.isMesh) o.castShadow = HQ; });
        this.root.add(g); this.guns[key] = g;
      }
      for (const [k, o] of Object.entries(this.guns)) o.visible = k === key;
      return;
    }
    for (const [n, o] of Object.entries(this.guns)) o.visible = n === HAND_GUN[WEAPONS[key]?.model];
  }
  buildBlocks(v) { // fallback if the 3D models could not load
    const sel = (arr, k) => arr[(v >> k) % arr.length], body = this.body;
    const top = sel(TOP_M, 1), skin = sel(SKIN_M, 2), trs = sel(TROUSER_M, 3);
    const add = (geo, mat, x, y, z, parent = body, head = false) => {
      const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = HQ;
      m.userData = { av: this, head }; parent.add(m); this.hits.push(m); return m;
    };
    add(G.torso, top, 0, 1.27, 0); add(G.neck, skin, 0, 1.62, 0); add(G.head, skin, 0, 1.78, 0, body, true);
    if ((v >> 4) % 3 !== 0) add(G.fila, sel(TOP_M, 5), 0, 1.93, 0, body, true);
    const limb = (x, y, geo, mat, len) => { const p = new THREE.Group(); p.position.set(x, y, 0); body.add(p); add(geo, mat, 0, -len / 2, 0, p); return p; };
    this.legL = limb(-0.12, 0.9, G.leg, trs, 0.86); this.legR = limb(0.12, 0.9, G.leg, trs, 0.86);
    add(G.shoe, SHOE_M, 0, -0.88, -0.05, this.legL); add(G.shoe, SHOE_M, 0, -0.88, -0.05, this.legR);
    this.armR = limb(0.31, 1.52, G.arm, top, 0.6); this.armL = limb(-0.31, 1.52, G.arm, top, 0.6);
    this.armR.rotation.set(-1.25, 0, 0); this.armL.rotation.set(-1.3, 0, 0.45);
    const gun = new THREE.Mesh(G.gun, GUN_M); gun.position.set(0.12, 1.36, -0.55); gun.castShadow = HQ; body.add(gun);
  }
  setPowers(bits) {
    this.invis = !!(bits & 1); this.iron = !!(bits & 2); this.conf = !!(bits & 4); this.speedy = !!(bits & 8);
    if (this.iron && !this.ironMesh) { this.ironMesh = new THREE.Mesh(IRON_G, IRON_M); this.ironMesh.scale.set(1, 1.35, 1); this.ironMesh.position.y = 1; this.root.add(this.ironMesh); }
    if (this.ironMesh) this.ironMesh.visible = this.iron;
    if (this.conf && !this.dizzy) { this.dizzy = dizzySprite(); this.root.add(this.dizzy); }
    if (this.dizzy) this.dizzy.visible = this.conf;
  }
  snap(x, y, z, yaw, alive, landed, wkey) {
    if (!this.seen) { this.root.position.set(x, y, z); this.root.rotation.y = yaw; this.seen = true; }
    this.target.set(x, y, z); this.tyaw = yaw; this.landed = landed;
    if (!alive) this.alive = false;
    if (wkey) this.setWeapon(wkey);
  }
  update(dt) {
    const p = this.root.position, k = 1 - Math.exp(-dt * 14);
    const ox = p.x, oz = p.z;
    p.lerp(this.target, k);
    let dy = this.tyaw - this.root.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.root.rotation.y += dy * k;
    this.speed = this.speed * 0.8 + (Math.hypot(p.x - ox, p.z - oz) / Math.max(dt, 1e-3)) * 0.2;
    this.mvx = (this.mvx || 0) * 0.8 + ((p.x - ox) / Math.max(dt, 1e-3)) * 0.2; this.mvz = (this.mvz || 0) * 0.8 + ((p.z - oz) / Math.max(dt, 1e-3)) * 0.2;
    this.chute.visible = !this.landed && this.alive;
    this.shootT -= dt;
    if (this.alive && !this.downed && !this.op) { // crouch / prone pose (hitboxes are children of body, so they follow)
      const st = this.stance || 0;
      this.body.scale.y = st === 1 && !this.realistic ? 0.68 : 1;
      if (this.realistic && st !== 2) this.body.position.y = st === 1 ? -0.32 : 0;
      if (st === 2) { this.body.rotation.x = -1.45; this.body.position.y = 0.25; } else if (this.wasProne) { this.body.rotation.x = 0; this.body.position.y = 0; }
      this.wasProne = st === 2;
    }
    if (this.realistic) { this.updateHuman(dt); this.chute.visible = !this.landed && this.alive; return; }
    if (this.mixer) {
      if (this.hb) { this.hb.position.y = this.downed ? 0.3 : 0.78; this.hh.position.y = this.downed ? 0.35 : 1.58; }
      if (!this.alive) { this.play('Death', 0.1); this.deadT += dt; }
      else if (this.downed) this.play('Death', 0.15); // knocked down, waiting for revive
      else if (!this.landed) this.play('Jump_Idle');
      else if (this.shootT > 0) this.play(this.speed > 1.2 ? (this.actions.Run_Shoot ? 'Run_Shoot' : 'Run_Gun') : 'Idle_Shoot', 0.1);
      else this.play(this.speed > 1.2 ? 'Run_Gun' : 'Idle');
      if (this.cur && this.landed && this.alive) this.cur.timeScale = this.speed > 1.2 ? clamp(this.speed / 6, 0.6, 1.5) : 1;
      // far-away characters animate less often (saves phone battery)
      const far = Math.hypot(p.x - player.pos.x, p.z - player.pos.z) > 90;
      this.animAcc += dt;
      if (!far || this.animAcc > 0.1) { this.mixer.update(this.animAcc); this.animAcc = 0; }
      if (this.deadT > 12) this.root.visible = false;
      return;
    }
    if (!this.alive || this.downed) {
      if (this.downed && this.alive) { this.body.rotation.x = -Math.PI / 2; this.body.position.y = 0.15; return; }
      this.deadT += dt;
      this.body.rotation.x = Math.max(-Math.PI / 2, -this.deadT * 5);
      this.body.position.y = Math.min(0.15, this.deadT * 0.6);
      if (this.deadT > 12) this.root.visible = false;
      return;
    }
    const mv = clamp(this.speed / 5, 0, 1.4);
    this.phase += dt * (4 + this.speed * 1.4);
    const s = Math.sin(this.phase) * 0.7 * mv;
    this.legL.rotation.x = this.landed ? s : 0.3; this.legR.rotation.x = this.landed ? -s : -0.2;
    this.body.position.y = this.landed ? Math.abs(Math.cos(this.phase)) * 0.04 * mv : 0;
  }
  dispose() { scene.remove(this.root); }
}
const _frustum = new THREE.Frustum(), _pv = new THREE.Matrix4(), _sph = new THREE.Sphere(new THREE.Vector3(), 2.2);
let hitTargets = [];
function rebuildTargets() { hitTargets = [...worldMeshes]; for (const a of avatars.values()) if (a.alive && !a.mate) hitTargets.push(...a.hits); }

// ================================================================ viewmodel (your gun)
const vm = new THREE.Group(); vm.scale.setScalar(0.8); camera.add(vm);
let vmFlash = null, vmKick = 0;
function vmify(obj) { // draw the gun on top of the world so it never clips into walls
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const fix = (m) => { const c = m.clone(); c.depthTest = false; c.depthWrite = false; return c; };
    o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
    o.renderOrder = 999;
  });
  return obj;
}
function skinVM() { // battle pass weapon skin tints the gun you hold
  const p = S.skin && PASS[S.skin - 1]; if (!p || passTier() < p.tier) return;
  vm.traverse((o) => { if (o.isMesh && o.material && o.material.color && o.renderOrder !== 1000) { o.material = o.material.clone(); o.material.color.lerp(new THREE.Color(p.value), 0.65); } });
}
const SIGHTS = { // [rear sight, front sight] = [[fraction from muzzle, height], ...] measured from each model's geometry
  w_rifle: [[0.46, 0.170], [0.04, 0.169]], w_m4: [[0.66, 0.134], [0.18, 0.128]], w_lmg: [[0.56, 0.145], [0.03, 0.142]],
  w_smg: [[0.57, 0.194], [0.07, 0.197]], w_uzi: [[0.48, 0.200], [0.24, 0.234]], w_shotgun: [[0.63, 0.111], [0.02, 0.115]],
  w_dbarrel: [[0.54, 0.122], [0.01, 0.120]], w_dmr: [[0.65, 0.048], [0.09, -0.012]], w_pistol: [[0.57, 0.305], [0.08, 0.322]],
  w_deagle: [[0.58, 0.262], [0.03, 0.277]], w_rpg: [[0.52, 0.101], [0.13, 0.090]], w_sniper: [[0.56, 0.066], [0.06, 0.061]],
};
function buildVM(def) { buildVMInner(def); skinVM(); }
function buildVMInner(def) {
  while (vm.children.length) vm.remove(vm.children[0]);
  vm.userData.gripR = vm.userData.gripL = null; vm.userData.adsDist = 0.2; vm.userData.adsDot = false;
  const mat = (color, metal = 0.55) => new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: 0.4, depthTest: false, depthWrite: false });
  const add = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.renderOrder = 999; vm.add(o); return o; };
  const L = def.len * 0.7;
  let muzzleZ = -L - 0.22;
  const gm = MODELS.guns[def.model];
  if (gm) {
    const g = gm.real ? gm.scene.clone(true) : vmify(gm.scene.clone(true));
    if (gm.real) g.traverse((o) => { if (o.isMesh) { o.renderOrder = 999; o.castShadow = false; } });
    const s = (def.len * 0.8) / gm.size.x;
    g.scale.setScalar(s);
    g.rotation.y = -Math.PI / 2; // model barrel points along -X -> turn it to face forward (-Z)
    g.position.set(0, -0.02, 0.05);
    vm.add(g);
    muzzleZ = gm.min.x * s + 0.02;
    const SG = gm.real && SIGHTS[def.model];
    if (SG) { // level the sight line and remember where the rear sight is, so ADS puts your eye right behind it
      vm.remove(g); const pivot = new THREE.Group(); pivot.add(g); vm.add(pivot);
      const [[rf, ry], [ff, fy]] = SG, L = gm.size.x;
      const rx = (rf - 0.5) * L, fx = (ff - 0.5) * L; // gun-local x (muzzle = -L/2)
      const tilt = -Math.atan2((fy - ry) * L, (rx - fx)); pivot.rotation.x = tilt;
      // rear sight in vm space: gun-local (rx, ry) -> rotation.y(-90deg) gives z = x*s, y = y*s, plus the gun offset, then the tilt
      const yv = ry * L * s + g.position.y + 0.004, zv = rx * s + g.position.z;
      vm.userData.sightY = yv * Math.cos(tilt) - zv * Math.sin(tilt); vm.userData.sightZ = yv * Math.sin(tilt) + zv * Math.cos(tilt);
      vm.userData.adsDist = 0.19; vm.userData.adsDot = !player.att?.scope;
      { // find the true top of the sights: the highest point of the gun straight down its centre line, in front of the rear sight
        vm.updateMatrixWorld(true); const inv = vm.matrixWorld.clone().invert(), M = new THREE.Matrix4(), v = new THREE.Vector3(); let top = -1;
        g.traverse((o) => { if (!o.isMesh) return; M.multiplyMatrices(inv, o.matrixWorld); const p = o.geometry.attributes.position;
          for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M); if (Math.abs(v.x) < 0.008 && v.z < vm.userData.sightZ + 0.01 && v.y > top) top = v.y; } });
        if (top > -1 && Math.abs(top - vm.userData.sightY) < 0.05) vm.userData.sightY = top;
      }
      if (player.att?.scope) { const dk = mat(0x111111, 0.6); add(0.04, 0.04, 0.09, 0, vm.userData.sightY + 0.012, vm.userData.sightZ - 0.08, dk); const dot = add(0.006, 0.006, 0.004, 0, vm.userData.sightY + 0.016, vm.userData.sightZ - 0.125, new THREE.MeshBasicMaterial({ color: 0xff2020, depthTest: false })); dot.renderOrder = 1001; vm.userData.sightY += 0.016; }
    } else if (gm.real) { vm.userData.sightY = gm.max.y * s * 1.1; vm.userData.sightZ = gm.max.x * s * 0.6; // real gun: look along its own sights
      if (player.att?.scope) { const dk = mat(0x111111, 0.6); add(0.04, 0.04, 0.09, 0, gm.max.y * s + 0.02, gm.max.x * s * 0.2, dk); const dot = add(0.006, 0.006, 0.004, 0, gm.max.y * s + 0.025, gm.max.x * s * 0.2 - 0.05, new THREE.MeshBasicMaterial({ color: 0xff2020, depthTest: false })); dot.renderOrder = 1001; vm.userData.sightY = gm.max.y * s + 0.025; }
    } else {
    // iron sights: rear notch + front post on top of the gun, so ADS looks down the sights
    const top = gm.max.y * s - 0.02, rearZ = gm.max.x * s - 0.06, dk = mat(0x111111, 0.6);
    if (player.att?.scope) { add(0.05, 0.045, 0.09, 0, top + 0.03, rearZ - 0.12, dk); const dot = add(0.006, 0.006, 0.004, 0, top + 0.035, rearZ - 0.165, new THREE.MeshBasicMaterial({ color: 0xff2020, depthTest: false })); dot.renderOrder = 1001; vm.userData.sightY = top + 0.035; vm.userData.sightZ = rearZ - 0.12; }
    else { add(0.012, 0.022, 0.012, -0.011, top + 0.011, rearZ, dk); add(0.012, 0.022, 0.012, 0.011, top + 0.011, rearZ, dk); add(0.006, 0.026, 0.008, 0, top + 0.013, muzzleZ + 0.07, dk); const tip = add(0.006, 0.006, 0.006, 0, top + 0.026, muzzleZ + 0.07, new THREE.MeshBasicMaterial({ color: 0x9dff6a, depthTest: false })); tip.renderOrder = 1001; vm.userData.sightY = top + 0.02; vm.userData.sightZ = rearZ; }
    }
    // where the hands hold this gun (gun-local units: length 1, muzzle at -0.5, stock at +0.5)
    const HOLD = { pistol: [[0.22, -0.32], [0.18, -0.36]], melee: [[0.38, 0], [0.38, 0]], launcher: [[0.05, -0.12], [-0.2, -0.1]], smg: [[0.12, -0.2], [-0.15, -0.12]] }[def.cat] || [[0.12, -0.14], [-0.2, -0.07]];
    for (const [i, [hx, hy]] of HOLD.entries()) { const m = new THREE.Object3D(); m.position.set(hx * gm.size.x, hy * gm.size.x, 0); g.add(m); vm.userData[i ? 'gripL' : 'gripR'] = m; }
    if (def.melee && gm.real) { // CoD-style melee: right hand holds the grip, weapon raised up + in, left hand down out of the way
      vm.remove(g); const piv = new THREE.Group(); piv.add(g); vm.add(piv);
      g.position.set(0, 0, -0.38 * gm.size.x * s); // grip sits on the pivot
      piv.position.set(-0.01, -0.02, 0.04); piv.rotation.set(0.7, 0.32, -0.38);
      const lh = new THREE.Object3D(); lh.position.set(-0.32, -0.42, 0.12); vm.add(lh); vm.userData.gripL = lh;
    }
    const skin = mat(0x5a3825, 0), sleeve = mat(0x4b5a2e, 0);
    if (gm.real) { vm.userData.noBoxHands = true; }
    if (!gm.real) { add(0.06, 0.07, 0.1, 0, -0.1, 0.06, skin);
    const fore = add(0.07, 0.07, 0.3, 0.02, -0.14, 0.24, sleeve); fore.rotation.x = 0.35; }
  } else {
    const body = mat(def.color, 0.35), dark = mat(0x1a1a1a);
    add(0.055, 0.08, L, 0, 0, -L / 2, body);
    add(0.025, 0.025, 0.18, 0, 0.015, -L - 0.08, dark);
    add(0.045, 0.1, 0.05, 0, -0.08, -0.06, dark);
    vm.userData.sightY = 0.045; vm.userData.sightZ = 0;
  }
  vmFlash = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd36b, depthTest: false }));
  vmFlash.renderOrder = 1000; vmFlash.position.set(0, 0.03, muzzleZ); vmFlash.visible = false; vm.add(vmFlash);
}

// ================================================================ loot
const LOOT_COLOR = { smg: 0x2c6fd1, shotgun: 0xe67e22, rifle: 0x9b59b6, sniper: 0xffd700, ammo: 0xc9b458, medkit: 0x2ecc71, armor: 0xff4fa3, cash: 0x85bb65, box: 0x3ddc84, scope: 0x7cc4ff, extmag: 0x7cc4ff, grip: 0x7cc4ff, frag: 0x6b8e23, molotov: 0xff7b00 };
for (const k in WEAPONS) LOOT_COLOR[k] ??= WEAPONS[k].melee ? 0xcfcfcf : WEAPONS[k].color;
const lootGeos = {
  weapon: new THREE.BoxGeometry(0.95, 0.22, 0.22), ammo: new THREE.BoxGeometry(0.45, 0.32, 0.32),
  medkit: new THREE.CylinderGeometry(0.14, 0.2, 0.5, 10), armor: new THREE.BoxGeometry(0.6, 0.7, 0.18), cash: new THREE.BoxGeometry(0.5, 0.12, 0.28), box: new THREE.BoxGeometry(1.1, 0.6, 0.7), scope: new THREE.CylinderGeometry(0.09, 0.09, 0.4, 8), extmag: new THREE.BoxGeometry(0.15, 0.45, 0.1), grip: new THREE.BoxGeometry(0.12, 0.3, 0.12), frag: new THREE.SphereGeometry(0.16, 8, 6), molotov: new THREE.CylinderGeometry(0.08, 0.12, 0.38, 8),
};
const beamGeo = new THREE.CylinderGeometry(0.05, 0.05, 5, 6, 1, true);
const loot = new Map();
function addLoot(id, type, x, y, z) {
  const color = LOOT_COLOR[type]; if (color == null) return;
  const grp = new THREE.Group();
  let m;
  const gm = WEAPONS[type] && MODELS.guns[WEAPONS[type].model];
  if (gm) { m = gm.scene.clone(true); m.scale.setScalar(1.0 / gm.size.x); m.traverse((o) => { if (o.isMesh) o.castShadow = HQ; }); }
  else { m = new THREE.Mesh(WEAPONS[type] ? lootGeos.weapon : lootGeos[type], new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35, roughness: 0.4 })); m.castShadow = HQ; }
  grp.add(m);
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false }));
  beam.position.y = 2.5; grp.add(beam);
  grp.position.set(x, y, z); scene.add(grp);
  loot.set(id, { id, type, grp, m, pos: grp.position, pending: 0 });
}
function dropLoot(id) { const it = loot.get(id); if (it) { scene.remove(it.grp); loot.delete(id); } }

// ================================================================ zone visual
const zone = { cx: 0, cz: 0, r: 250, nx: 0, nz: 0, nr: 140, phase: 0, mode: 'wait', t: 0 };
const zoneMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 300, 96, 1, true),
  new THREE.MeshBasicMaterial({ color: 0x3d9bff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
scene.add(zoneMesh);
function zoneText() {
  if (zone.phase >= ZONE_PHASES.length) return 'Final zone!';
  if (zone.mode === 'wait') { const s = Math.max(0, Math.ceil(ZONE_PHASES[zone.phase].wait - zone.t)); return `Zone closes ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
  return 'Zone closing!';
}
const outsideZone = (p) => Math.hypot(p.x - zone.cx, p.z - zone.cz) > zone.r;

// ================================================================ vehicles: danfo, speedboat, chopper
const VEH = new Map();
const VBOUND = HALF + 140;
const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 14); wheelGeo.rotateZ(Math.PI / 2);
function sloganTex(text, bg = '#111', fg = '#ffcc33') {
  return canvasTex(256, 64, (x) => { x.fillStyle = bg; x.fillRect(0, 0, 256, 64); x.fillStyle = fg; x.font = '900 26px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText(text, 128, 42); }, false);
}
const DANFO_SLOGANS = ['NO FOOD FOR LAZY MAN', 'GOD DEY', 'NO TELL ANYBODY', 'EKO FOR SHOW', 'SHINE YOUR EYE', 'OLUWA IS INVOLVED'];
function vehMesh(type, id) {
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = HQ; parent.add(m); return m; };
  const glass = new THREE.MeshStandardMaterial({ color: 0x1c2b36, roughness: 0.08, metalness: 0.7 });
  const lampM = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xfff0b0, emissiveIntensity: 1.5 });
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  if (type === 'danfo') {
    const yellow = std(0xf5c400, { roughness: 0.45, metalness: 0.2 });
    add(B(2.3, 1.85, 5.6), yellow, 0, 1.45, 0);
    add(B(2.32, 0.55, 4.5), glass, 0, 1.98, 0.35);
    add(B(2.1, 0.8, 0.06), glass, 0, 1.85, -2.81);
    for (const y of [0.95, 1.35]) add(B(2.34, 0.12, 5.62), std(0x111111), 0, y, 0);
    add(B(2.1, 0.08, 4.8), std(0x333333, { metalness: 0.6 }), 0, 2.42, 0.2);
    add(B(1.3, 0.45, 1.1), std(0x8b5a2b), 0.25, 2.7, 1.2); add(B(0.8, 0.35, 0.8), std(0x2a9d8f), -0.5, 2.62, -0.6);
    for (const [x, z] of [[-1.12, -1.8], [1.12, -1.8], [-1.12, 1.8], [1.12, 1.8]]) add(wheelGeo, std(0x111111, { roughness: 0.9 }), x, 0.42, z);
    for (const x of [-0.8, 0.8]) add(B(0.4, 0.2, 0.06), lampM, x, 1.0, -2.82);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.5), new THREE.MeshBasicMaterial({ map: sloganTex(DANFO_SLOGANS[id % DANFO_SLOGANS.length]) }));
    back.position.set(0, 1.65, 2.81); g.add(back);
  } else if (type === 'boat') {
    const white = std(0xf4f4f4, { roughness: 0.4 });
    const hull = add(B(1.9, 0.8, 4.4), white, 0, 0.3, 0.4);
    const bow = add(new THREE.ConeGeometry(1.0, 1.8, 4), white, 0, 0.3, -2.7); bow.rotation.set(-Math.PI / 2, Math.PI / 4, 0); bow.scale.set(1, 1, 0.55);
    add(B(1.94, 0.16, 4.42), std(0x008751), 0, 0.5, 0.4);
    add(B(1.7, 0.1, 3.8), std(0x9c6b3f), 0, 0.72, 0.5); // deck
    for (const z of [0.3, 1.5]) add(B(1.4, 0.35, 0.5), std(0x264653), 0, 0.85, z);
    add(B(1.2, 0.5, 0.08), glass, 0, 1.15, -0.6).rotation.x = -0.4;
    add(B(0.45, 0.9, 0.5), std(0x111111), 0, 0.75, 2.75); // outboard motor
    void hull;
  } else if (type === 'okada') { // motorbike
    const red = std(pick([0xc1121f, 0x1d3557, 0x111111, 0x2a9d8f]), { roughness: 0.4, metalness: 0.3 }), blk = std(0x111111, { roughness: 0.9 });
    const wg = new THREE.CylinderGeometry(0.33, 0.33, 0.12, 14); wg.rotateZ(Math.PI / 2);
    add(wg, blk, 0, 0.33, -0.75); add(wg, blk, 0, 0.33, 0.75);
    add(B(0.3, 0.35, 1.0), red, 0, 0.65, 0); add(B(0.32, 0.12, 0.8), blk, 0, 0.88, 0.25);
    add(B(0.06, 0.6, 0.06), std(0x888888, { metalness: 0.7 }), 0, 0.85, -0.7).rotation.x = -0.3; add(B(0.75, 0.05, 0.05), std(0x888888), 0, 1.15, -0.8);
    add(B(0.2, 0.15, 0.06), lampM, 0, 0.95, -0.92);
  } else if (type === 'keke') { // tricycle taxi
    const yel = std(0xf5c400, { roughness: 0.45 }), blk = std(0x111111, { roughness: 0.9 });
    const wg = new THREE.CylinderGeometry(0.3, 0.3, 0.18, 14); wg.rotateZ(Math.PI / 2);
    add(wg, blk, 0, 0.3, -1.1); add(wg, blk, -0.65, 0.3, 0.75); add(wg, blk, 0.65, 0.3, 0.75);
    add(B(1.4, 0.45, 2.4), yel, 0, 0.7, 0); add(B(1.45, 0.08, 2.5), std(0x008751), 0, 1.95, 0.05);
    for (const [x, z] of [[-0.68, -0.9], [0.68, -0.9], [-0.68, 1.15], [0.68, 1.15]]) add(B(0.06, 1.1, 0.06), blk, x, 1.4, z);
    add(B(1.2, 0.6, 0.05), glass, 0, 1.45, -1.12); add(B(1.1, 0.3, 0.5), std(0x264653), 0, 1.0, 0.7);
    add(B(0.25, 0.12, 0.05), lampM, 0, 0.75, -1.22);
  } else {
    const green = std(0x008751, { roughness: 0.35, metalness: 0.3 }), white = std(0xf2f2f2, { roughness: 0.4 });
    const body = add(new THREE.SphereGeometry(1.35, 18, 14), green, 0, 1.75, 0); body.scale.set(1, 0.95, 1.75);
    const belly = add(new THREE.SphereGeometry(1.36, 18, 14, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), white, 0, 1.75, 0); belly.scale.set(1, 0.95, 1.75);
    const canopy = add(new THREE.SphereGeometry(1.0, 16, 12), glass, 0, 2.0, -1.25); canopy.scale.set(1.05, 0.85, 1.1);
    const boom = add(new THREE.CylinderGeometry(0.3, 0.14, 4.6, 10), green, 0, 2.05, 3.6); boom.rotation.x = Math.PI / 2;
    add(B(0.1, 1.3, 0.8), white, 0, 2.6, 5.6);
    add(B(1.6, 0.08, 0.5), white, 0, 2.2, 5.3);
    for (const x of [-1.0, 1.0]) { add(B(0.12, 0.1, 3.6), std(0x333333, { metalness: 0.6 }), x, 0.12, 0); for (const z of [-0.9, 0.9]) add(B(0.08, 0.7, 0.08), std(0x333333), x * 0.85, 0.45, z); }
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.6, 8), std(0x333333), 0, 3.15, 0);
    const rotor = new THREE.Group(); rotor.position.set(0, 3.45, 0); g.add(rotor);
    for (const r of [0, Math.PI / 2]) { const b = add(B(9.6, 0.05, 0.32), std(0x222222), 0, 0, 0, rotor); b.rotation.y = r; }
    const tail = new THREE.Group(); tail.position.set(0.18, 2.6, 5.7); g.add(tail);
    for (const r of [0, Math.PI / 2]) { const b = add(B(0.04, 1.5, 0.16), std(0x222222), 0, 0, 0, tail); b.rotation.x = r; }
    g.userData.rotor = rotor; g.userData.tail = tail;
    add(B(0.3, 0.15, 0.05), lampM, 0, 1.2, -2.35);
  }
  scene.add(g);
  return g;
}
function addVehicle(id, typeIdx, x, y, z, yaw) {
  const type = VKEYS[typeIdx];
  const g = vehMesh(type, id); g.position.set(x, y, z); g.rotation.y = yaw;
  VEH.set(id, { id, type, def: VEHICLES[type], group: g, pos: g.position, target: new THREE.Vector3(x, y, z), yaw, tyaw: yaw, pitch: 0, roll: 0, tpitch: 0, troll: 0, seats: [], speed: 0, vx: 0, vz: 0, vy: 0, rotorSpin: 0 });
}
let myVeh = null, mySeat = -1;
const occupantVeh = new Map(); // player id -> vehicle
function nearestVehicle() {
  let best = null, bd = 99;
  for (const v of VEH.values()) {
    const d = Math.hypot(v.pos.x - player.pos.x, v.pos.z - player.pos.z);
    if (d < (v.type === 'boat' ? 8.8 : 5.5) && d < bd && Math.abs(v.pos.y - player.pos.y) < 4 && v.seats.some((s) => s === 0)) { bd = d; best = v; }
  }
  return best;
}
function enterOrExit() {
  if (!player.alive || state !== 'playing') return;
  if (myVeh) { net.send({ t: 'exit' }); return; }
  const v = nearestVehicle();
  if (v && player.landed) net.send({ t: 'enter', v: v.id });
}
const _tmp = { x: 0, y: 0, z: 0 };
function driveVehicle(v, dt, ix, iz) {
  const def = v.def, p = v.pos;
  if (v.type === 'chopper') {
    const up = keys.Space || input.up ? 1 : keys.KeyC || keys.ControlLeft || input.down ? -1 : 0;
    const g = groundHeight(p.x, p.z, p.y + 1, 2.5);
    const grounded = p.y - g < 0.15;
    v.vy += ((up * 9) - v.vy) * Math.min(1, dt * 2.5);
    if (!grounded || up > 0) {
      v.vx += -Math.sin(v.yaw) * iz * def.accel * dt; v.vz += -Math.cos(v.yaw) * iz * def.accel * dt;
      v.yaw -= ix * 1.3 * dt;
    }
    const drag = 1 - Math.min(1, dt * (grounded ? 4 : 0.7)); v.vx *= drag; v.vz *= drag;
    const sp = Math.hypot(v.vx, v.vz); if (sp > def.maxSpeed) { v.vx *= def.maxSpeed / sp; v.vz *= def.maxSpeed / sp; }
    _tmp.x = p.x + v.vx * dt; _tmp.y = p.y; _tmp.z = p.z + v.vz * dt;
    pushOut(_tmp, def.r, VBOUND);
    p.x = _tmp.x; p.z = _tmp.z;
    p.y = clamp(p.y + v.vy * dt, groundHeight(p.x, p.z, p.y + 1, 2.5), 150);
    if (p.y <= groundHeight(p.x, p.z, p.y + 1, 2.5) && v.vy < 0) v.vy = 0;
    const fwd = -(v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw));
    v.tpitch = -fwd * 0.012; v.troll = ix * 0.25 * clamp(sp / 10, 0, 1);
    v.speed = sp;
    return;
  }
  // danfo + boat
  v.speed += iz * def.accel * dt;
  if (Math.abs(iz) < 0.1) v.speed *= 1 - Math.min(1, dt * 0.9);
  if (keys.Space) v.speed *= 1 - Math.min(1, dt * 4);
  v.speed = clamp(v.speed, -7, def.maxSpeed);
  v.yaw -= ix * dt * 1.7 * clamp(Math.abs(v.speed) / 7, 0, 1) * Math.sign(v.speed || 1);
  const nx = p.x - Math.sin(v.yaw) * v.speed * dt, nz = p.z - Math.cos(v.yaw) * v.speed * dt;
  if (v.type === 'boat') {
    if (isWater(nx, nz) && Math.abs(nx) < VBOUND && Math.abs(nz) < VBOUND) { _tmp.x = nx; _tmp.y = p.y; _tmp.z = nz; pushOut(_tmp, def.r, VBOUND); p.x = _tmp.x; p.z = _tmp.z; }
    else v.speed *= -0.3;
    p.y = waterLevel(p.x, p.z) + 0.05 + Math.sin(performance.now() / 400) * 0.05;
    v.tpitch = v.speed * 0.006; v.troll = -ix * 0.12 * clamp(v.speed / def.maxSpeed, 0, 1);
  } else {
    if (isWater(nx, nz)) { v.speed = 0; return; }
    _tmp.x = nx; _tmp.y = p.y; _tmp.z = nz;
    pushOut(_tmp, def.r);
    if (Math.hypot(_tmp.x - nx, _tmp.z - nz) > 0.05) { v.speed *= 0.55; if (Math.abs(v.speed) > 8) sfx('land'); }
    p.x = _tmp.x; p.z = _tmp.z;
    p.y = groundHeight(p.x, p.z, p.y + 0.5, 1.0);
    v.troll = ix * 0.05 * clamp(v.speed / def.maxSpeed, 0, 1);
    // knocking people down with the danfo
    if (Math.abs(v.speed) > 7) for (const a of avatars.values()) {
      if (!a.alive || a.inVeh || teamOf.get(a.id) === myTeam) continue;
      if (Math.hypot(a.root.position.x - p.x, a.root.position.z - p.z) < 2.6 && performance.now() - (a.ramT || 0) > 1000) { a.ramT = performance.now(); net.send({ t: 'ram', id: a.id }); }
    }
  }
}
function updateVehicles(dt, t) {
  for (const v of VEH.values()) {
    const mine = myVeh === v && mySeat === 0;
    if (!mine) {
      const k = 1 - Math.exp(-dt * 10);
      const ox = v.pos.x, oz = v.pos.z;
      v.pos.lerp(v.target, k);
      let dy = v.tyaw - v.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); v.yaw += dy * k;
      v.speed = v.speed * 0.8 + (Math.hypot(v.pos.x - ox, v.pos.z - oz) / Math.max(dt, 1e-3)) * 0.2;
    }
    v.pitch += (v.tpitch - v.pitch) * Math.min(1, dt * 5); v.roll += (v.troll - v.roll) * Math.min(1, dt * 5);
    v.group.rotation.set(v.pitch, v.yaw, v.roll, 'YXZ');
    if (v.type === 'chopper') {
      const on = v.seats[0] ? 1 : 0;
      v.rotorSpin += ((on ? 28 : 0) - v.rotorSpin) * Math.min(1, dt * 0.8);
      v.group.userData.rotor.rotation.y += v.rotorSpin * dt; v.group.userData.tail.rotation.x += v.rotorSpin * 1.6 * dt;
    }
    if (v.type === 'boat' && !mine) v.pos.y = v.target.y + Math.sin(t * 2 + v.id) * 0.05;
  }
  // engine sounds: your own vehicle loud, others by distance
  const lv = { engine: [0, 0], boat: [0, 0], rotor: [0, 0] };
  for (const v of VEH.values()) {
    if (!v.seats[0]) continue;
    const kind = v.type === 'boat' ? 'boat' : v.type === 'chopper' ? 'rotor' : 'engine';
    const d = v.pos.distanceTo(camera.position), level = myVeh === v ? 1 : clamp(1 - d / (kind === 'rotor' ? 260 : 120), 0, 1) * 0.8;
    if (level > lv[kind][0]) lv[kind] = [level, clamp(Math.abs(v.speed) / v.def.maxSpeed, 0, 1)];
  }
  for (const k in lv) setLoop(k, lv[k][0], lv[k][1]);
}

// ================================================================ Lagos street life (agberos, traders, okada riders)
const NPC_LINES = {
  agbero: ['Oshodi! Oshodi! 🚐', 'Enter with your change o!', 'Ojuelegba! Two-two!', 'CMS! CMS! Last stop!', 'Owo da? Where my money? 💸', 'Oya enter, e remain one person!'],
  trader: ['Fine pepper! Fresh tomato! 🍅', 'Buy your pure water! 💧', 'Customer, come check am!', 'I go do you discount o!', 'Agbada, ankara, everything dey!'],
  okada: ['Oga, where you dey go? 🏍️', 'Okada! I go carry you reach!', 'No traffic for my side o!'],
};
const SCARED = ['Wahala dey o! 😱', 'Jesu! Who dey shoot?!', 'Make una no kill me o!', 'Everybody run! 🏃🏾'];
const npcs = [];
function bubbleSprite() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  sp.scale.set(3.6, 0.68, 1); sp.position.y = 2.55; sp.visible = false;
  sp.userData.set = (text) => {
    const x = c.getContext('2d'); x.clearRect(0, 0, 512, 96);
    x.font = '800 34px system-ui, sans-serif'; const w = Math.min(500, x.measureText(text).width + 40);
    x.fillStyle = 'rgba(255,255,255,0.95)'; x.beginPath(); x.roundRect((512 - w) / 2, 6, w, 70, 20); x.fill();
    x.beginPath(); x.moveTo(246, 74); x.lineTo(266, 74); x.lineTo(256, 92); x.fill();
    x.fillStyle = '#111'; x.textAlign = 'center'; x.fillText(text, 256, 53); tex.needsUpdate = true;
  };
  return sp;
}
function makeCivilian(spot, i) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const v = i * 7919 + 13, sel = (arr, k) => arr[(v >> k) % arr.length];
  const top = sel(TOP_M, 1), skin = sel(SKIN_M, 2), trs = sel(TROUSER_M, 3);
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  add(G.torso, top, 0, 1.27, 0); add(G.neck, skin, 0, 1.62, 0); add(G.head, skin, 0, 1.78, 0);
  if (spot.kind === 'trader' && i % 2) { const gele = add(new THREE.CylinderGeometry(0.24, 0.17, 0.22, 10), sel(TOP_M, 5), 0, 1.95, 0); gele.scale.set(1.3, 1, 1); } // gele head-tie
  else if (spot.kind !== 'okada') add(G.fila, sel(TOP_M, 5), 0, 1.93, 0);
  else add(new THREE.SphereGeometry(0.19, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0xc1121f), 0, 1.82, 0); // okada helmet
  const limb = (x, y, geo, mat, len) => { const p = new THREE.Group(); p.position.set(x, y, 0); body.add(p); add(geo, mat, 0, -len / 2, 0, p); return p; };
  const legL = limb(-0.12, 0.9, G.leg, trs, 0.86), legR = limb(0.12, 0.9, G.leg, trs, 0.86);
  const armR = limb(0.31, 1.52, G.arm, top, 0.6), armL = limb(-0.31, 1.52, G.arm, top, 0.6);
  if (spot.kind === 'agbero') { const paper = add(new THREE.BoxGeometry(0.08, 0.18, 0.12), std(0xf1faee), 0, -0.62, 0, armL); void paper; } // ticket papers
  const bubble = bubbleSprite(); root.add(bubble);
  root.position.set(spot.x, groundHeight(spot.x, spot.z, 2), spot.z); root.rotation.y = spot.yaw;
  root.visible = false; scene.add(root);
  void legL; void legR;
  return { spot, root, body, armR, armL, bubble, lineT: rnd(0, 4), scaredT: 0, phase: Math.random() * 6 };
}
function initNPCs() { NPC_SPOTS.forEach((s, i) => npcs.push(makeCivilian(s, i))); }
let crowdT = 0, hornT = 3;
function updateNPCs(dt, t) {
  let nearCrowd = 0;
  for (const n of npcs) {
    const d = Math.hypot(n.root.position.x - camera.position.x, n.root.position.z - camera.position.z);
    n.root.visible = d < (HQ ? 90 : 60);
    if (!n.root.visible) continue;
    if (d < 35) nearCrowd++;
    n.phase += dt;
    n.scaredT -= dt;
    if (n.scaredT > 0) { // duck and cover
      n.body.scale.y = 0.62; n.armR.rotation.set(-2.6, 0, 0.3); n.armL.rotation.set(-2.6, 0, -0.3);
    } else {
      n.body.scale.y = 1;
      if (n.spot.kind === 'agbero') { n.armR.rotation.set(-2.4 + Math.sin(n.phase * 6) * 0.5, 0, Math.sin(n.phase * 6) * 0.3); n.armL.rotation.set(-0.3, 0, 0); n.root.rotation.y = n.spot.yaw + Math.sin(n.phase * 0.7) * 0.6; }
      else if (n.spot.kind === 'trader') { n.armR.rotation.set(-0.9 + Math.sin(n.phase * 2) * 0.3, 0, 0); n.armL.rotation.set(-0.4, 0, 0); n.body.rotation.z = Math.sin(n.phase * 1.3) * 0.04; }
      else { n.armR.rotation.set(-0.2, 0, -0.2); n.armL.rotation.set(-0.2, 0, 0.2); }
    }
    n.lineT -= dt;
    if (d < 28 && n.lineT <= 0) {
      n.lineT = rnd(3, 6);
      const lines = n.scaredT > 0 ? SCARED : NPC_LINES[n.spot.kind];
      n.bubble.userData.set(pick(lines)); n.bubble.visible = true;
      setTimeout(() => (n.bubble.visible = false), 2600);
      if (d < 18) sfx('shout', clamp(1 - d / 18, 0.2, 1));
    }
  }
  crowdT -= dt;
  if (nearCrowd > 2 && crowdT <= 0) { crowdT = 0.9; sfx('crowd', Math.min(1, nearCrowd / 6)); }
  hornT -= dt;
  if (hornT <= 0) { hornT = rnd(4, 11); if (state === 'playing') sfx('carhorn', 0.6); }
}
function scareNPCs(x, z) { for (const n of npcs) if (Math.hypot(n.root.position.x - x, n.root.position.z - z) < 32) { if (n.scaredT <= 0) n.lineT = 0; n.scaredT = 3.5; } }

// ================================================================ you + teams
const magOf = (w) => Math.round(w.def.mag * (player.att?.extmag && !w.def.melee && w.def.mag > 2 ? 1.5 : 1));
const mkWeapon = (key) => ({ key, def: WEAPONS[key], mag: WEAPONS[key].mag, reserve: WEAPONS[key].reserve });
const player = {
  hp: 100, armor: 0, alive: true, kills: 0, pos: new THREE.Vector3(), vy: 0, onGround: false, landed: false,
  yaw: 0, pitch: 0, slots: [mkWeapon('pistol'), null, null], cur: 0, reloadT: 0, fireCd: 0, moving: false, ads: false, lowWarned: false,
};
let arena = null, arenaScore = null; // multiplayer arena modes (tdm / ffa)
let state = 'menu', mode = null, myId = 0, aliveCount = 0, teamsAlive = 0, myTeam = 0, gameMode = 'solo';
let net = null; // { send(msg) }
let localMatch = null, localAcc = 0;
const teamOf = new Map(), hpOf = new Map();
let spectating = null; // avatar we watch after we die (team modes)
let voice = null, reviveTarget = 0, qcOpen = false;
const teamPings = [];
const QC = ['Enemy dey here! 🎯', 'Follow me! 🏃🏾', 'I need Agbo! 🌿', 'Abeg revive me! 🙏🏾', 'Vehicle dey here! 🚐', 'Oya, make we move! ⚡', 'Roger that! 👍🏾', 'I dey come! 🏃🏾', 'No wahala! 😎'];
function teamChat(name, text, me = false) {
  const el = document.createElement('div'); el.className = me ? 'me' : '';
  const n = document.createElement('b'); n.textContent = name + ': '; const t = document.createElement('span'); t.textContent = text;
  el.append(n, t); const box = $('teamChat'); box.appendChild(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => el.remove(), 7000);
}
function usePower() {
  if (!net || !player.alive || player.downed || !player.landed || (player.abCd || 0) > 0) { if ((player.abCd || 0) > 0) sfx('empty'); return; }
  // aim point for Thunder / Otumokpo: where your crosshair meets the world
  camera.getWorldDirection(_dir); raycaster.set(camera.position, _dir); raycaster.far = 70;
  const hit = raycaster.intersectObjects(worldMeshes, false)[0];
  const p = hit ? hit.point : camera.position.clone().addScaledVector(_dir.setY(0).normalize(), 30);
  net.send({ t: 'ab', x: r2(p.x), z: r2(p.z) });
  player.abCd = CLASSES[player.cls || 'ogun'].cd; // shown right away; the server keeps the real timer
}
function sendQC(i) { if (gameMode === 'solo' || !net) return; net.send({ t: 'qc', i }); toggleQC(false); }
function toggleQC(on = !qcOpen) { qcOpen = on && gameMode !== 'solo' && state === 'playing'; $('qcMenu').classList.toggle('hidden', !qcOpen); }
function downedMateNear() {
  let best = null, bd = 2.6;
  for (const a of avatars.values()) if (a.mate && a.alive && a.downed) { const d = a.root.position.distanceTo(player.pos); if (d < bd) { bd = d; best = a; } }
  return best;
}
function startRevive() { const a = downedMateNear(); if (!a || player.downed || !player.alive) return; reviveTarget = a.id; net.send({ t: 'rv', id: a.id }); }
function stopRevive() { if (reviveTarget) { reviveTarget = 0; net.send({ t: 'rvx' }); } }
async function talk(on) {
  if (!voice) return;
  if (on && !voice.track) { const ok = await voice.enableMic(); if (!ok) { toast('Mic no work — allow microphone for this site 🎙', 'red', 3); return; } }
  voice.setPTT(on);
}
function nameTag(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 48;
  const x = c.getContext('2d'); x.font = '800 30px system-ui, sans-serif'; x.textAlign = 'center';
  x.lineWidth = 6; x.strokeStyle = 'rgba(0,0,0,0.7)'; x.strokeText(text, 128, 34); x.fillStyle = '#7cc4ff'; x.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(2.2, 0.42, 1); sp.position.y = 2.35; sp.renderOrder = 998;
  return sp;
}

// ================================================================ HUD
let toastTimer = 0;
function toast(text, cls = '', dur = 1.8) { const el = $('toast'); el.textContent = text; el.className = 'show ' + cls; toastTimer = dur; }
function addKillFeed(an, vn, w, meA, meV) {
  const el = document.createElement('div');
  const a = document.createElement('span'); a.textContent = an; if (meA) a.className = 'me';
  const ws = document.createElement('span'); ws.className = 'w'; ws.textContent = `[${w === 'zone' ? '💨 zone' : w}]`;
  const v = document.createElement('span'); v.textContent = vn; if (meV) v.className = 'me';
  el.append(a, ws, v);
  const kf = $('killfeed'); kf.prepend(el);
  while (kf.children.length > 5) kf.lastChild.remove();
  setTimeout(() => el.remove(), 6000);
}
let vignetteT = 0, hitT = 0;
function showDamageDir(from) {
  const a = avatars.get(from); if (!a) return;
  const ang = Math.atan2(a.root.position.x - player.pos.x, a.root.position.z - player.pos.z);
  const rel = -(ang - Math.atan2(-Math.sin(player.yaw), -Math.cos(player.yaw)));
  const el = document.createElement('div'); el.style.transform = `rotate(${rel}rad) translateY(-120px)`;
  $('dmgind').appendChild(el);
  setTimeout(() => (el.style.opacity = 0), 400); setTimeout(() => el.remove(), 1300);
}
function hitMarker(kill) { $('hitmarker').className = kill ? 'kill' : ''; hitT = 0.15; }
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function buildTeamPanel() {
  const p = $('teamPanel'); p.innerHTML = '';
  if (gameMode === 'solo') { p.classList.add('hidden'); return; }
  p.classList.remove('hidden');
  for (const [id, team] of teamOf) {
    if (team !== myTeam || id === myId) continue;
    const row = document.createElement('div'); row.className = 'tm'; row.dataset.id = id;
    const n = document.createElement('span'); n.className = 'tn'; n.textContent = avatars.get(id)?.name || '?';
    const bar = document.createElement('div'); bar.className = 'tb2'; const f = document.createElement('i'); bar.appendChild(f);
    row.append(n, bar); p.appendChild(row);
  }
}
function updateTeamPanel() {
  for (const row of $('teamPanel').children) {
    const id = +row.dataset.id, hp = hpOf.get(id) ?? 100, a = avatars.get(id);
    row.querySelector('i').style.width = Math.abs(hp) + '%';
    row.classList.toggle('dead', !a || !a.alive);
    row.classList.toggle('down', hp < 0 && !!a && a.alive);
    row.classList.toggle('speak', !!(voice && voice.speaking(id)));
  }
}
function updateHUD(dt) {
  const w = player.slots[player.cur];
  if (arena) {
    const sc = arenaScore ? arenaScore.sc : {}, tl = arenaScore ? arenaScore.tl : arena.time;
    if (arenaScore && arenaScore.rounds) setText('alive', `R${arenaScore.n} • ${myTeam === 1 ? 'ATK' : 'DEF'} ${sc[myTeam] || 0} — ${sc[3 - myTeam] || 0}`);
    else if (gameMode === 'tdm') setText('alive', `YOU ${sc[myTeam] || 0} — ${sc[3 - myTeam] || 0} THEM`);
    else setText('alive', `${player.kills} / ${arena.goal}`);
    setText('kills', String(player.kills)); setText('zoneTxt', `⏱ ${Math.floor(tl / 60)}:${String(tl % 60).padStart(2, '0')}`);
  } else { setText('alive', String(aliveCount)); setText('kills', String(player.kills)); setText('zoneTxt', zoneText()); }
  if (gameMode !== 'solo') setText('teamsTxt', `${teamsAlive} ${gameMode === 'duo' ? 'DUOS' : 'SQUADS'}`);
  $('zoneTxt').classList.toggle('warn', zone.mode === 'shrink' || outsideZone(player.pos));
  setText('wName', w.def.name + (player.reloadT > 0 ? ' — reloading…' : ''));
  setText('cashTxt', '₦' + (player.cash || 0));
  setText('nadeTxt', `💣${player.nades?.frag || 0} 🔥${player.nades?.molotov || 0} ➕${player.meds || 0}`);
  $('bHeal').classList.toggle('dim', !(player.meds > 0) || player.hp >= 100);
  if (isTouch) {
    const nn = (player.nades?.frag || 0) + (player.nades?.molotov || 0);
    badge('bHeal', player.meds || 0); badge('bNade', nn);
    $('bHeal').classList.toggle('gone', !(player.meds > 0) || player.hp >= 100); $('bNade').classList.toggle('gone', !nn); // only when you can use them
    const cd = Math.ceil(player.abCd || 0); $('bPower').classList.toggle('ready', cd <= 0); badge('bPower', ''); $('bPower').classList.toggle('gone', cd > 0);
    const sprinting = Math.hypot(touchMove.x, touchMove.y) > 0.92 && player.moving && !player.stance;
    setStanceIcon(player.stance === 2 ? 'prone' : sprinting || player.slideT > 0 ? 'slide' : 'crouch');
    $('bCrouch').classList.toggle('on', !!player.stance || player.slideT > 0);
    badge('bReload', ''); $('bReload').classList.toggle('need', !!(w && !w.def.melee && w.mag < w.def.mag * 0.3 && w.reserve > 0));
  }
  if (healT > 0) { healT -= dt; $('reviveBar').classList.remove('hidden'); $('reviveTxt').textContent = 'Drinking Agbo… 🌿'; $('reviveFill').style.width = Math.min(100, (1 - healT / 1.5) * 100) + '%'; if (healT <= 0) $('reviveBar').classList.add('hidden'); }
  nearAboki = !arena && player.alive && !myVeh ? ABOKI_SPOTS.find((a) => Math.hypot(a.x - player.pos.x, a.z - player.pos.z) < 4) : null;
  $('bShop').classList.toggle('hidden', !nearAboki);
  if (nearAboki && !isTouch) setText('grabHint', `Press ${K.shop.replace('Key', '')} — buy from Aboki 🛒`), $('grabHint').classList.remove('hidden');
  setText('mag', w.def.melee ? '🔪' : String(w.mag)); setText('res', w.def.melee ? '∞' : String(w.reserve));
  $('hpFill').style.width = Math.max(0, player.hp) + '%'; $('hpFill').classList.toggle('low', player.hp < 35);
  setText('hpTxt', String(Math.max(0, Math.ceil(player.hp))));
  $('armorFill').style.width = player.armor + '%';
  $('slot1').classList.toggle('on', player.cur === 0); $('slot2').classList.toggle('on', player.cur === 1); $('slot3').classList.toggle('on', player.cur === 2); $('slot3').classList.toggle('dim', !player.slots[2]);
  $('alt').classList.toggle('hidden', player.landed && !(myVeh && myVeh.type === 'chopper'));
  if (!player.landed || myVeh) setText('altv', String(Math.round(myVeh ? myVeh.pos.y : player.pos.y)));
  $('zonetint').style.opacity = outsideZone(player.pos) && player.landed && player.alive ? 1 : 0;
  if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').className = ''; }
  if (vignetteT > 0) vignetteT -= dt;
  $('vignette').style.opacity = vignetteT > 0 ? 1 : player.hp < 30 && player.alive ? 0.5 : 0;
  if (hitT > 0) { hitT -= dt; $('hitmarker').style.opacity = hitT > 0 ? 1 : 0; }
  const driving = myVeh && mySeat === 0;
  const sniping = player.ads && w.def.cat === 'sniper' && !driving;
  $('scope').classList.toggle('hidden', !sniping);
  $('crosshair').style.opacity = driving || spectating || player.ads ? 0 : 1; // aiming uses the gun's own sights
  vm.visible = !(S.tpp && !player.ads) && !sniping && player.landed && !driving && !spectating && player.alive && !player.downed && !reviveTarget;
  // knocked down / revive
  $('downedUI').classList.toggle('hidden', !player.downed || !player.alive);
  if (player.cls) {
    const c = CLASSES[player.cls], cd = Math.ceil(player.abCd || 0);
    setText('powIcon', c.icon); setText('powName', cd > 0 ? `${c.power} • ${cd}s` : `${c.power} • ${isTouch ? 'tap ⚡' : 'press X'}`);
    $('power').classList.toggle('ready', cd <= 0); $('bPower').classList.toggle('ready', cd <= 0); setText('bPower', cd > 0 ? String(cd) : c.icon);
  }
  $('fxTint').className = player.pw & 1 ? 'juju' : player.pw & 2 ? 'ogun' : player.pw & 4 ? 'dizzy' : '';
  if (player.downed) { const bleed = Math.max(0, -player.hp); setText('bleedTxt', `YOU DON GO DOWN! ${Math.ceil(bleed * 0.3)}s • teammate fit revive you`); $('bleedFill').style.width = bleed + '%'; }
  let rp = 0, rtxt = '';
  if (reviveTarget) { const a = avatars.get(reviveTarget); rp = a ? a.reviveP : 0; rtxt = `Reviving ${a ? a.name : ''}… don't move`; }
  else if (player.downed && player.reviveP > 0) { rp = player.reviveP; rtxt = 'Your guy dey revive you… 🙏🏾'; }
  $('reviveBar').classList.toggle('hidden', !reviveTarget && !rp);
  $('reviveFill').style.width = rp + '%'; setText('reviveTxt', rtxt);
  $('micBtn').classList.toggle('hidden', !voice); $('micBtn').classList.toggle('talking', !!(voice && voice.talking));
  $('bMic').classList.toggle('hidden', !voice); $('bChat').classList.toggle('hidden', gameMode === 'solo');
  // vehicle hint + touch buttons
  const nv = !myVeh && player.alive && player.landed && !player.downed ? nearestVehicle() : null;
  const dm = !myVeh && player.alive && !player.downed ? downedMateNear() : null;
  $('bRevive').classList.toggle('hidden', !dm && !reviveTarget);
  const hint = $('vehHint');
  if (dm && !reviveTarget) { hint.textContent = `Hold ${isTouch ? '🙏' : 'G'} to revive ${dm.name}`; hint.classList.remove('hidden'); }
  else if (nv) { hint.textContent = `${isTouch ? 'Tap 🚐' : 'Press F'} to enter ${nv.def.name} (${nv.seats.filter((s) => s === 0).length} seats free)`; hint.classList.remove('hidden'); }
  else if (myVeh) { hint.textContent = mySeat === 0 ? (myVeh.type === 'chopper' ? `${isTouch ? '⬆/⬇' : 'Space / C'} up-down • W/S fly • A/D turn • ${isTouch ? '🚪' : 'F'} exit` : `W/S drive • A/D steer • ${isTouch ? '📣' : 'H'} horn • ${isTouch ? '🚪' : 'F'} exit`) : `Passenger — you fit shoot! • ${isTouch ? '🚪' : 'F'} exit`; hint.classList.remove('hidden'); }
  else hint.classList.add('hidden');
  $('bEnter').classList.toggle('hidden', !nv && !myVeh); $('bEnter').textContent = myVeh ? '🚪' : '🚐';
  $('bHorn').classList.toggle('hidden', !(driving && myVeh.type !== 'chopper'));
  $('bUp').classList.toggle('hidden', !(driving && myVeh.type === 'chopper')); $('bDown').classList.toggle('hidden', !(driving && myVeh.type === 'chopper'));
  for (const id of ['bFire', 'bFire2', 'bAim', 'bReload']) $(id).classList.toggle('hidden', !!driving);
  $('bJump').classList.toggle('hidden', !!myVeh);
  updateTeamPanel();
}
const pings = [];
const mmStatic = document.createElement('canvas'); mmStatic.width = mmStatic.height = 300;
{
  const c = mmStatic.getContext('2d'), s = 300 / (HALF * 2), X = (v) => (v + HALF) * s;
  c.fillStyle = '#1e6b85'; c.fillRect(0, 0, 300, 300);
  c.fillStyle = '#b5693d'; c.fillRect(X(-HALF), X(-HALF), HALF * 2 * s, HALF * 2 * s);
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  const draw = (p) => {
    c.save(); c.translate(X(p.x), X(p.z)); if (p.ry) c.rotate(-p.ry);
    c.fillRect((-p.w / 2) * s, (-p.d / 2) * s, p.w * s, p.d * s); c.restore();
  };
  const onIsland = (p) => Math.abs(p.x) < HALF + 6 && Math.abs(p.z) < HALF + 6;
  for (const p of WORLD.parts) if (p.k === 'box' && onIsland(p) && p.h < 0.2 && (p.list === 'plain' || p.list === 'water')) { c.fillStyle = hex(p.color); draw(p); }
  c.fillStyle = '#3d3a38';
  for (const p of WORLD.parts) if (p.k === 'box' && p.list === 'road' && onIsland(p)) draw(p);
  for (const p of WORLD.parts) if (p.k === 'box' && onIsland(p) && p.h >= 0.9 && p.list !== 'lamp') { c.fillStyle = p.list === 'build' ? (p.h > 25 ? '#f4f0e6' : '#ddd3c2') : 'rgba(60,50,40,0.55)'; draw(p); }
  c.font = 'bold 11px system-ui, sans-serif'; c.textAlign = 'center';
  for (const l of LOCATIONS) { c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,0.75)'; c.strokeText(l.name.toUpperCase(), X(l.x), X(l.z)); c.fillStyle = '#fff'; c.fillText(l.name.toUpperCase(), X(l.x), X(l.z)); }
}
const mm = $('minimap').getContext('2d');
const VICON = { danfo: '🚐', boat: '🚤', chopper: '🚁', okada: '🏍️', keke: '🛺' };
function drawMinimap(dt) {
  const s = 300 / (HALF * 2), X = (x) => (x + HALF) * s;
  mm.drawImage(mmStatic, 0, 0);
  mm.lineWidth = 3; mm.strokeStyle = '#fff';
  mm.beginPath(); mm.arc(X(zone.cx), X(zone.cz), Math.max(0.5, zone.r * s), 0, Math.PI * 2); mm.stroke();
  if (zone.phase < ZONE_PHASES.length) {
    mm.setLineDash([6, 5]); mm.strokeStyle = '#7cc4ff';
    mm.beginPath(); mm.arc(X(zone.nx), X(zone.nz), Math.max(1, zone.nr * s), 0, Math.PI * 2); mm.stroke(); mm.setLineDash([]);
  }
  mm.font = '13px system-ui'; mm.textAlign = 'center'; mm.textBaseline = 'middle';
  for (const v of VEH.values()) if (Math.abs(v.pos.x) < HALF + 8 && Math.abs(v.pos.z) < HALF + 8) mm.fillText(VICON[v.type], X(v.pos.x), X(v.pos.z));
  if (!arena) { mm.font = '11px system-ui'; for (const a of ABOKI_SPOTS) mm.fillText('🛒', X(a.x), X(a.z)); mm.font = '13px system-ui'; }
  for (let i = pings.length - 1; i >= 0; i--) {
    const p = pings[i]; p.t -= dt;
    if (p.t <= 0) { pings.splice(i, 1); continue; }
    mm.fillStyle = `rgba(255,60,60,${p.t / 2})`; mm.beginPath(); mm.arc(X(p.x), X(p.z), 5, 0, Math.PI * 2); mm.fill();
  }
  for (let i = teamPings.length - 1; i >= 0; i--) {
    const p = teamPings[i]; p.t -= dt; if (p.t <= 0) { teamPings.splice(i, 1); continue; }
    mm.strokeStyle = `rgba(61,155,255,${Math.min(1, p.t)})`; mm.lineWidth = 3;
    mm.beginPath(); mm.arc(X(p.x), X(p.z), 6 + (5 - p.t) * 3 % 12, 0, Math.PI * 2); mm.stroke();
  }
  if (uavT > 0) { uavT -= dt; for (const a of avatars.values()) if (a.alive && !a.mate) { mm.fillStyle = '#ff3b3b'; mm.beginPath(); mm.arc(X(a.root.position.x), X(a.root.position.z), 4.5, 0, Math.PI * 2); mm.fill(); } }
  for (const [id, team] of teamOf) { // teammates
    if (team !== myTeam || id === myId) continue;
    const a = avatars.get(id); if (!a || !a.alive) continue;
    mm.fillStyle = '#3d9bff'; mm.strokeStyle = '#fff'; mm.lineWidth = 2;
    mm.beginPath(); mm.arc(X(a.root.position.x), X(a.root.position.z), 6, 0, Math.PI * 2); mm.fill(); mm.stroke();
  }
  mm.save(); mm.translate(X(player.pos.x), X(player.pos.z)); mm.rotate(-player.yaw);
  mm.fillStyle = '#ffcc33'; mm.beginPath(); mm.moveTo(0, -10); mm.lineTo(7, 8); mm.lineTo(0, 4); mm.lineTo(-7, 8); mm.closePath(); mm.fill();
  mm.restore();
}

// ================================================================ messages from the match
const KILL_LINES = ['You don waste am! 🔥', 'Oya na! E don finish!', 'Correct shot! 🎯', 'Na you be the main guy!', 'Gbam! 💥', 'Who send am message? 😂'];
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
function onMsg(m) {
  switch (m.t) {
    case 'lobby': {
      $('lobbyStatus').textContent = `Finding players… (${m.mode.toUpperCase()})`;
      $('lobbyCount').textContent = m.n; $('lobbyWait').textContent = m.wait;
      $('lobbyParty').textContent = m.party ? `Party ${m.party}: ${m.friends.join(', ')}` : m.mode === 'solo' ? 'Solo: every man for himself!' : 'You go get random teammates 🤝';
      break;
    }
    case 'start': {
      myId = m.you; myTeam = m.team; gameMode = m.mode || 'solo';
      for (const [id, name, human, team, ci, oi] of m.ents) {
        teamOf.set(id, team);
        const cls = CKEYS[ci] || 'ogun';
        if (id === myId) { player.cls = cls; continue; }
        const a = new Avatar(id, name, !!human); a.cls = cls;
        if (oi && gameMode !== 'tdm') a.setTeamTint?.(OUTFITS[oi].tint);
        if (team === myTeam) { a.mate = true; a.root.add(nameTag(`${CLASSES[cls].icon} ${name}`)); a.setTeamTint?.(0xd2f2d8); }
        else if (m.mode === 'tdm') a.setTeamTint?.(0xf5c4c4);
        avatars.set(id, a);
      }
      for (const [id, type, x, y, z] of m.loot) addLoot(id, type, x, y, z);
      for (const [id, ti, x, y, z, yaw] of m.vehicles || []) addVehicle(id, ti, x, y, z, yaw);
      rebuildTargets(); buildTeamPanel();
      $('teamsPill').classList.toggle('hidden', gameMode === 'solo');
      player.pos.set(m.spawn.x, 150, m.spawn.z);
      player.yaw = Math.atan2(m.spawn.x, m.spawn.z);
      arena = m.arena || null;
      if (arena && arena.sites) buildSites(arena.sites);
      if (arena) {
        player.pos.y = m.spawn.y; player.landed = true;
        player.slots = arena.ladder ? [mkWeapon(arena.prim), null, null] : [mkWeapon('pistol'), mkWeapon(arena.prim), null]; player.cur = arena.ladder ? 0 : 1;
        $('aliveLbl').textContent = gameMode === 'tdm' ? '' : 'KILLS TO WIN'; $('scoreBtn').classList.remove('hidden'); $('teamsPill').classList.add('hidden');
      }
      aliveCount = m.ents.length;
      beginPlay(m.ents.filter((e) => e[2]).length);
      player.nades = { frag: arena ? 1 : 0, molotov: arena ? 1 : 0 }; player.meds = 0;
      if (arena) { buildVM(player.slots[player.cur].def); stopMusic(3); toast(gameMode === 'tdm' ? `TEAM DEATHMATCH — first team to ${arena.goal} kills! 🔫` : arena.ladder ? `GUN GAME — every kill = new gun. Finish with the knife! 🔪` : `FREE-FOR-ALL — first to ${arena.goal} kills! 🔥`, 'gold', 3); }
      if (mode === 'online' && gameMode !== 'solo') { // squad voice chat with the human teammates
        const ids = m.ents.filter((e) => e[3] === myTeam && e[2] && e[0] !== myId).map((e) => e[0]);
        voice = new Voice(net.send, myId);
        if (voice.supported) voice.join(ids); else voice = null;
      }
      break;
    }
    case 'rtc': if (voice) voice.onSignal(m.from, m.data); break;
    case 'fx': {
      const near = (x, z, r) => Math.hypot(x - camera.position.x, z - camera.position.z) < r;
      const vol = (x, z, r) => clamp(1 - Math.hypot(x - camera.position.x, z - camera.position.z) / r, 0.15, 1);
      const who = m.id === myId ? 'You' : avatars.get(m.id)?.name || '';
      if (m.k === 'throw') { throwArc(m); break; }
      if (m.k === 'fire') { burnFx(m.x, m.y, m.z, m.d); if (near(m.x, m.z, 60)) sfx('whoosh'); break; }
      if (m.k === 'boom') { warnRing(m.x, m.y, m.z, 0xff6a00, 1.2); for (let i = 0; i < 14; i++) puff(new THREE.Vector3(m.x + rnd(-3, 3), m.y + rnd(0, 3), m.z + rnd(-3, 3)), i % 2 ? 0xff7b00 : 0x444444, 2.2); if (near(m.x, m.z, 300)) sfx('thunder', vol(m.x, m.z, 300)); if (near(m.x, m.z, 25)) { const fl = $('flash'); fl.style.opacity = 0.5; setTimeout(() => (fl.style.opacity = 0), 80); } break; }
      if (VOICE_LINES[m.k]) { const a = avatars.get(m.id), p = a ? a.root.position : player.pos; if (m.id === myId || near(p.x, p.z, 35) || near(m.x, m.z, 20)) powerCall(m.k); }
      if (m.k === 'thunder') { warnRing(m.x, m.y, m.z, 0x7cc4ff, 0.8); if (near(m.x, m.z, 150)) sfx('rumble', vol(m.x, m.z, 150)); }
      else if (m.k === 'strike') {
        lightning(m.x, m.y, m.z); scareNPCs(m.x, m.z);
        if (near(m.x, m.z, 400)) { sfx('thunder', vol(m.x, m.z, 400)); const f = $('flash'); f.style.opacity = near(m.x, m.z, 120) ? 0.8 : 0.35; setTimeout(() => (f.style.opacity = 0), 90); }
      } else if (m.k === 'ogun') { if (near(m.x, m.z, 60)) sfx('clang', vol(m.x, m.z, 60)); if (m.id === myId) toast('⚒️ Ogun iron body! Bullet no fit do you anything', 'gold', 2); }
      else if (m.k === 'juju') { const a = avatars.get(m.id); const p = a ? a.root.position : player.pos; for (let i = 0; i < 6; i++) puff(p.clone().add(new THREE.Vector3(rnd(-0.6, 0.6), rnd(0.3, 1.8), rnd(-0.6, 0.6))), 0x7b2cbf, 1.2); if (near(p.x, p.z, 50)) sfx('whoosh'); if (m.id === myId) toast('👻 You don vanish! Enemies no fit see you', 'gold', 2); }
      else if (m.k === 'otumokpo') { warnRing(m.x, m.y, m.z, 0xb14cff, 1.4); for (let i = 0; i < 12; i++) puff(new THREE.Vector3(m.x + rnd(-7, 7), m.y + rnd(0.2, 1.5), m.z + rnd(-7, 7)), 0x8338ec, 2); if (near(m.x, m.z, 80)) sfx('eerie', vol(m.x, m.z, 80)); }
      else if (m.k === 'mamaput') { warnRing(m.x, m.y, m.z, 0xffb703, 1); for (let i = 0; i < 10; i++) puff(new THREE.Vector3(m.x + rnd(-4, 4), m.y + rnd(0.5, 2), m.z + rnd(-4, 4)), 0xf77f00, 1); if (near(m.x, m.z, 40)) sfx('heal'); if (teamOf.get(m.id) === myTeam) toast(`🍛 ${who} serve jollof! +45 HP`, 'gold', 2); }
      else if (m.k === 'agbero') { if (near(m.x, m.z, 50)) sfx('dash'); if (m.id === myId) toast('🏃🏾 OWO DA! Run am!', 'gold', 1.6); }
      break;
    }
    case 'cursed': powerCall('otumokpo'); toast(`🌀 ${m.by} don use Otumokpo on you! You dey dizzy`, 'red', 2.5); break;
    case 'down': {
      addKillFeed(m.an, m.vn, (m.w === 'zone' ? 'zone' : m.w) + ' ⬇', m.a === myId, m.v === myId);
      if (m.a === myId) { hitMarker(true); toast('You knock am down! Finish am! 💥', 'gold', 1.4); sfx('hit'); }
      const a = avatars.get(m.v); if (a) a.downed = true;
      if (m.v === myId) { player.downed = true; myVeh = null; mySeat = -1; stopRevive(); toast('You don go down! Crawl go cover 🩸', 'red', 3); sfx('lose'); }
      else if (a && a.mate) toast(`${a.name} don go down! Go revive am 🙏🏾`, 'red', 2.5);
      break;
    }
    case 'revived': {
      const a = avatars.get(m.v); if (a) a.downed = false;
      if (m.v === myId) { player.downed = false; toast(`You don stand up! Thank ${m.bn} 💪`, 'gold', 2); sfx('heal'); }
      if (m.by === myId) { reviveTarget = 0; toast(`You revive ${m.vn}! 🙏🏾`, 'gold', 1.6); sfx('heal'); }
      if (teamOf.get(m.v) === myTeam) teamChat('🙏🏾', `${m.bn} revive ${m.vn}`);
      break;
    }
    case 'qc': {
      teamChat(m.fn, QC[m.i] || '', m.from === myId); beep(880, 0.05, 0.08, 'sine');
      if (m.i === 0 || m.i === 4) teamPings.push({ x: m.x, z: m.z, t: 5 });
      break;
    }
    case 'snap': {
      occupantVeh.clear();
      let foundMe = null, seatMe = -1;
      for (const [id, x, y, z, yaw, pitch, roll, seats] of m.v || []) {
        const v = VEH.get(id); if (!v) continue;
        v.seats = seats;
        seats.forEach((pid, si) => { if (pid) occupantVeh.set(pid, v); if (pid === myId) { foundMe = v; seatMe = si; } });
        if (!(v === myVeh && mySeat === 0 && foundMe === v)) { v.target.set(x, y, z); v.tyaw = yaw; v.tpitch = pitch; v.troll = roll; }
      }
      if (foundMe && !myVeh) { // just got in
        myVeh = foundMe; mySeat = seatMe; sfx('door');
        if (mySeat === 0) { myVeh.speed = 0; myVeh.vx = myVeh.vz = myVeh.vy = 0; myVeh.yaw = myVeh.tyaw; player.yaw = myVeh.yaw; player.pitch = -0.25; }
        toast(mySeat === 0 ? `You dey drive ${myVeh.def.name}! 🔥` : `You enter ${myVeh.def.name} as passenger`, 'gold', 1.6);
        duckMusic(true);
      } else if (!foundMe && myVeh) { myVeh = null; mySeat = -1; }
      for (const [id, x, y, z, yaw, , flags, wi, hp, armor, rp, cd, pw] of m.e) {
        hpOf.set(id, hp);
        if (id === myId) {
          player.hp = hp; player.armor = armor; player.downed = !!(flags & 8); player.reviveP = rp || 0; player.abCd = cd || 0;
          const was = player.pw || 0; player.pw = pw || 0;
          if ((pw & 4) && !(was & 4)) { sfx('eerie'); }
          continue;
        }
        const a = avatars.get(id);
        if (!a) continue;
        const wasAlive = a.alive;
        a.snap(x, y, z, yaw, !!(flags & 1), !!(flags & 2), WKEYS[wi]);
        a.downed = !!(flags & 8); a.reviveP = rp || 0; a.setPowers(pw || 0); a.stance = pw & 32 ? 2 : pw & 16 ? 1 : 0;
        const ov = occupantVeh.get(id);
        a.inVeh = !!ov; a.hideInVeh = !!ov && ov.type !== 'boat';
        if (wasAlive && !a.alive) rebuildTargets();
      }
      const z = m.z;
      Object.assign(zone, { cx: z[0], cz: z[1], r: z[2], nx: z[3], nz: z[4], nr: z[5], phase: z[6], mode: z[7] ? 'shrink' : 'wait', t: z[8] });
      aliveCount = m.n; teamsAlive = m.nt;
      if (player.hp < 35 && !player.lowWarned && player.hp > 0) { player.lowWarned = true; toast('Abeg find Agbo sharp sharp! 🌿', 'red', 2); }
      if (player.hp >= 35) player.lowWarned = false;
      break;
    }
    case 'exited': {
      player.pos.set(m.x, m.y, m.z); player.landed = m.landed; player.vy = 0;
      myVeh = null; mySeat = -1; sfx('door');
      if (!m.landed) toast('Parachute open! 🪂', 'gold', 1.5);
      break;
    }
    case 'shot': {
      _a.fromArray(m.f); _b.fromArray(m.to);
      scareNPCs(_a.x, _a.z);
      if (m.id === myId) break;
      { const sa = avatars.get(m.id); if (sa) sa.shootT = 0.35; }
      if (WEAPONS[m.w]?.melee) { if (_a.distanceTo(camera.position) < 20) sfx('whoosh', 0.5); break; }
      tracer(_a, _b, 0xffb35a);
      const d = _a.distanceTo(camera.position);
      playShot(m.w, 0.55 * clamp(1 - d / 160, 0, 1));
      pings.push({ x: _a.x, z: _a.z, t: 2 });
      break;
    }
    case 'hurt': buzz(35); vignetteT = 0.35; showDamageDir(m.from); sfx('hit', 0.6); break;
    case 'kill': {
      addKillFeed(m.an, m.vn, m.w, m.a === myId, m.v === myId);
      if (m.a === myId) { player.kills++; hitMarker(true); toast(pick(KILL_LINES), 'gold', 1.6); sfx('kill'); }
      if (m.a === myId && m.v !== myId) streakCall(++streak); if (m.v === myId) streak = 0;
      if (m.v === myId && m.a !== myId && avatars.get(m.a)) { killcam = { a: avatars.get(m.a), t: 3, name: m.an, w: m.w, at: player.pos.clone() }; $('killcam').textContent = `🎥 KILLCAM — ${m.an} • ${m.w}`; $('killcam').classList.remove('hidden'); }
      const a = avatars.get(m.v); if (a && a.alive) { a.alive = false; rebuildTargets(); }
      if (a && a.mate) toast(`${a.name} don fall! 😢`, 'red', 2);
      if (spectating && spectating.id === m.v) pickSpectate();
      break;
    }
    case 'dead': if (arena && m.respawn === 0) { player.alive = false; document.exitPointerLock?.(); sfx('lose'); const el = $('respawnTxt'); el.classList.remove('hidden'); el.textContent = `${m.killer ? m.killer + ' take you out 💀' : 'You don fall 💀'}\nWait for the next round…`; break; }
    if (arena) { // arena: respawn in a few seconds
      player.alive = false; player.downed = false; document.exitPointerLock?.(); sfx('lose');
      const el = $('respawnTxt'); el.classList.remove('hidden');
      let n = m.respawn || 4; const tickR = () => { if (player.alive || state !== 'playing') return el.classList.add('hidden'); el.textContent = `${m.killer ? m.killer + ' take you out 💀' : 'You don fall 💀'}\nRespawning in ${n}…`; n--; if (n >= 0) setTimeout(tickR, 1000); };
      tickR(); break;
    } // falls through for battle royale
    case 'dead_br': { // I'm down but my team still dey fight
      player.alive = false; player.downed = false; myVeh = null; mySeat = -1; stopRevive();
      document.exitPointerLock?.();
      sfx('lose');
      pickSpectate();
      toast('You don fall! Your team still dey fight 💪', 'red', 3);
      break;
    }
    case 'respawn': {
      if (m.id === myId) {
        Object.assign(player, { alive: true, hp: 100, downed: false, landed: true, vy: 0 }); player.pos.set(m.x, m.y, m.z);
        for (const w of player.slots) if (w) { w.mag = w.def.mag; w.reserve = w.def.reserve; }
        $('respawnTxt').classList.add('hidden'); toast('Back in the fight! 💪', 'gold', 1.2);
      } else { const a = avatars.get(m.id); if (a) { a.alive = true; a.downed = false; a.root.position.set(m.x, m.y, m.z); rebuildTargets(); } }
      break;
    }
    case 'nade': break;
    case 'cash': player.cash = m.n; toast(`+₦${m.got} 💵`, 'gold', 1); sfx('pickup'); break;
    case 'bought': {
      player.cash = m.cash;
      if (!m.ok) { toast('Your money no reach 😅', 'red', 1.4); sfx('empty'); break; }
      sfx('pickup');
      if (WEAPONS[m.item]) { pendingSwap = -1; gotLoot(m.item, -1); } else if (m.item === 'ammo' || THROWABLES[m.item] || ATTACH[m.item]) gotLoot(m.item, -1);
      else toast(`Aboki: ${SHOP[m.item].name} ✔`, 'gold', 1.4);
      if ($('shop') && !$('shop').classList.contains('hidden')) openShop();
      break;
    }
    case 'ping': showPing(m); break;
    case 'boxgot': {
      for (const g of m.guns) { const own = player.slots.find((x) => x && x.key === g); if (own) own.reserve += own.def.mag; else if (!player.slots[1] || !player.slots[2]) { const i = bagSlot(); player.slots[i] = mkWeapon(g); } }
      player.meds = m.meds; player.nades = m.nades; player.cash = m.cash; for (const a of m.att) (player.att ||= {})[a] = true;
      toast(`📦 Box looted: ${[m.guns.length ? m.guns.map((g) => WEAPONS[g].name).join(', ') : '', m.att.length ? m.att.map((a) => ATTACH[a].icon).join('') : ''].filter(Boolean).join(' • ') || 'supplies'}`, 'gold', 2.2);
      break;
    }
    case 'streak':
      if (m.k === 'uav') { uavT = m.d; toast(`📡 UAV ONLINE — ${m.n === (me?.name || '') ? 'your 3-kill streak' : m.n + ' called it'}! Enemies on your map`, 'gold', 2.5); sfx('zone'); }
      else if (m.k === 'air') { const mine = m.team === myTeam; toast(mine ? `✈️ AIRSTRIKE inbound from ${m.n}!` : `⚠️ ENEMY AIRSTRIKE! Move!`, mine ? 'gold' : 'red', 2.5); warnRing(m.x, groundHeight(m.x, m.z, 200), m.z, 0xff3b3b, 2.5); sfx('rumble'); }
      break;
    case 'healed': player.meds = m.meds; toast('Agbo don work! +40 🌿', 'gold', 1); break;
    case 'bomb': if (m.ev === 'plant') { toast(`💣 ${m.by} planted the bomb at ${m.site}!`, 'red', 2.5); sfx('zone'); } else { toast(`✂️ ${m.by} defused the bomb!`, 'gold', 2.5); } break;
    case 'round': if (m.start) { toast(`ROUND ${m.n} — ${myTeam === 1 ? 'ATTACK: plant the bomb at A or B 💣' : 'DEFEND sites A and B 🛡️'}`, 'gold', 3); sfx('zone'); } else { const won = m.w === myTeam; toast(`${won ? 'ROUND WON ✅' : 'ROUND LOST ❌'} — ${m.why}`, won ? 'gold' : 'red', 3.5); sfx(won ? 'win' : 'lose'); } break;
    case 'pit': toast(`⛓️ KIRIKIRI SHOWDOWN! Beat ${m.foe} 1v1 to drop back in`, 'gold', 4); sfx('zone'); $('respawnTxt').classList.add('hidden'); break;
    case 'redeploy': player.pos.set(m.x, 150, m.z); player.landed = false; player.vy = 0; player.hp = 100; toast('You win the showdown! Drop back in 🪂', 'gold', 3); sfx('win'); break;
    case 'gg': player.slots = [mkWeapon(m.w), null, null]; player.cur = -1; switchTo(0); toast(`🔫 ${WEAPONS[m.w].name} (${m.lvl + 1}/${arena ? arena.goal : 12})`, 'gold', 1.4); break;
    case 'refill': for (const w of player.slots) if (w) w.reserve = Math.max(w.reserve, w.def.reserve); break;
    case 'score': arenaScore = m; if (m.rounds) updateBomb(m.bomb); if (!$('scoreboard').classList.contains('hidden')) renderScoreboard(); break;
    case 'loot+': for (const [id, type, x, y, z] of m.items) addLoot(id, type, x, y, z); break;
    case 'lootRm': dropLoot(m.id); if (m.by === myId) gotLoot(m.type, m.id); break;
    case 'zmsg': toast(m.text, 'blue', 2.5); sfx('zone'); break;
    case 'left': {
      addKillFeed(m.name, 'left the match', '🚪', false, false);
      const a = avatars.get(m.id); if (a) { a.dispose(); avatars.delete(m.id); rebuildTargets(); }
      teamOf.delete(m.id); buildTeamPanel();
      break;
    }
    case 'end': endGame(m); break;
  }
}
function renderScoreboard() {
  const sb = $('scoreboard'); if (!arenaScore) { sb.innerHTML = '<h3>SCOREBOARD</h3>'; return; }
  const name = (id) => (id === myId ? (me ? me.name : 'You') : avatars.get(id)?.name || '?');
  const rows = arenaScore.rows.slice().sort((p, q) => q[1] - p[1] || p[2] - q[2]);
  const sc = arenaScore.sc;
  const head = gameMode === 'tdm' ? `YOUR TEAM ${sc[myTeam] || 0} — ${sc[3 - myTeam] || 0} ENEMY` : `FREE-FOR-ALL • first to ${arenaScore.goal}`;
  sb.innerHTML = `<h3>${head}</h3><table><tr><th>#</th><th>PLAYER</th><th>K</th><th>D</th></tr>${rows.map((r, i) => `<tr class="${r[0] === myId ? 'me' : ''} ${gameMode === 'tdm' ? (teamOf.get(r[0]) === myTeam ? 't1' : 't2') : ''}"><td>${i + 1}</td><td>${esc(name(r[0]))}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</table>`;
}
function showScoreboard(on) { if (!arena) return; $('scoreboard').classList.toggle('hidden', !on); if (on) renderScoreboard(); }
$('scoreBtn').addEventListener('click', () => showScoreboard($('scoreboard').classList.contains('hidden')));
addEventListener('keydown', (e) => { if (e.code === 'Tab' && state === 'playing') { e.preventDefault(); showScoreboard(true); } });
addEventListener('keyup', (e) => { if (e.code === 'Tab') showScoreboard(false); });
let streak = 0;
const STREAKS = { 2: 'DOUBLE KILL! 🔥', 3: 'TRIPLE KILL! 💥', 5: 'RAMPAGE — WAHALA DEY! ⚡', 7: 'UNSTOPPABLE! 👑', 10: 'OGA AT THE TOP! 🏆' };
function streakCall(n) { const t = STREAKS[n]; if (!t) return; const el = $('callout'); el.textContent = t; el.className = 'show thunder'; clearTimeout(el._t); el._t = setTimeout(() => (el.className = ''), 1600); sfx('win', 0.5); }
let killcam = null, uavT = 0;
function killCamera(dt) {
  killcam.t -= dt;
  const a = killcam.a, p = a.root.position;
  camera.position.lerp(_b.set(p.x + (p.x - killcam.at.x) * 0.08, p.y + 2.2, p.z + (p.z - killcam.at.z) * 0.08), Math.min(1, dt * 6));
  camera.lookAt(killcam.at.x, killcam.at.y + 0.8, killcam.at.z);
  if (killcam.t <= 0) { $('killcam').classList.add('hidden'); killcam = null; }
}
function pickSpectate() {
  spectating = [...avatars.values()].find((a) => a.mate && a.alive) || null;
  const el = $('spectate');
  if (spectating) { el.textContent = `👀 Spectating ${spectating.name}`; el.classList.remove('hidden'); } else el.classList.add('hidden');
}

// ================================================================ input
const keys = {};
const input = { fire: false, jump: false, up: false, down: false };
let usingMouse = !isTouch, locked = false;
const touchMove = { x: 0, y: 0 };
// Mouse-lock lets you look around freely. Some browsers / embedded views block it: then you aim by holding a mouse button and dragging.
let lockFailed = false;
const lockPointer = () => { try { const p = renderer.domElement.requestPointerLock(); if (p && p.catch) p.catch(() => { lockFailed = true; }); } catch { lockFailed = true; } };
document.addEventListener('pointerlockerror', () => { lockFailed = true; toast('Hold mouse button + drag to aim, click to shoot 🔫', 'gold', 3); });

addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  keys[e.code] = true;
  if (state !== 'playing') return;
  if (qcOpen && /^Digit[1-6]$/.test(e.code)) { sendQC(+e.code.slice(5) - 1); return; }
  if (e.code === K.chat) toggleQC();
  if (e.code === K.crouch && !e.repeat) crouch();
  if (e.code === K.prone && !e.repeat) prone();
  if (e.code === K.shop && !e.repeat) openShop();
  if (e.code === K.frag && !e.repeat) nadeStart('frag');
  if (e.code === K.molotov && !e.repeat) nadeStart('molotov');
  if (e.code === K.power && !e.repeat) usePower();
  if (e.code === K.revive && !e.repeat) startRevive();
  if (e.code === K.talk && !e.repeat) talk(true);
  if (e.code === 'Escape') toggleQC(false);
  if (e.code === K.reload) startReload();
  if (e.code === 'Digit1') switchTo(0);
  if (e.code === 'Digit2') switchTo(1);
  if (e.code === K.swap) cycleSlot();
  if (e.code === 'Digit3' && K.frag !== 'Digit3') switchTo(2);
  if (e.code === K.ping && !e.repeat) sendPing();
  if (e.code === K.view && !e.repeat) toggleView();
  if (e.code === K.grab && !e.repeat) plantHold(true);
  if (e.code === K.grab) grabNearby();
  if (e.code === K.vehicle && !e.repeat) enterOrExit();
  if (e.code === K.horn && myVeh && mySeat === 0) sfx('horn');
  else if (e.code === K.heal && !e.repeat) useMed();
  if (e.code === K.mute) { $('muteBtn').textContent = toggleMute() ? '🔇' : '🔊'; }
  if (e.code === 'Space') input.jump = true;
});
addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if ((e.code === K.frag || e.code === K.molotov) && nadeHold) nadeRelease();
  if (e.code === K.grab) plantHold(false);
  if (e.code === K.revive) stopRevive();
  if (e.code === K.talk) talk(false);
});
renderer.domElement.addEventListener('mousedown', (e) => {
  if (state !== 'playing') return;
  usingMouse = true;
  if (!locked && !lockFailed) lockPointer();
  if (e.button === 0) input.fire = true;
  if (e.button === 2) player.ads = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) input.fire = false; if (e.button === 2) player.ads = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === renderer.domElement;
  if (!locked) { input.fire = false; player.ads = false; }
});
addEventListener('mousemove', (e) => {
  if (state !== 'playing') return;
  if (locked) look(e.movementX, e.movementY, 0.0022 * S.sens);
  else if (e.buttons && e.target === renderer.domElement) look(e.movementX, e.movementY, 0.004 * S.sens); // drag-to-aim fallback
});
addEventListener('wheel', () => { if (state === 'playing') cycleSlot(); });
addEventListener('mousedown', (e) => { if (e.button === 1 && state === 'playing') { e.preventDefault(); sendPing(); } });
$('pause').addEventListener('click', () => lockPointer());
$('power').addEventListener('click', () => usePower());
QC.slice(0, 6).forEach((q, i) => {
  const b = document.createElement('button'); b.textContent = `${i + 1}. ${q}`;
  b.addEventListener('click', () => sendQC(i)); b.addEventListener('touchstart', (e) => { e.preventDefault(); sendQC(i); }, { passive: false });
  $('qcMenu').appendChild(b);
});
$('micBtn').addEventListener('click', async () => {
  if (!voice) return;
  if (!voice.track && !(await voice.enableMic())) { toast('Mic no work — allow microphone for this site 🎙', 'red', 3); return; }
  voice.setOpenMic(!voice.open); toast(voice.open ? 'Open mic ON 🎙 (everybody for your team dey hear you)' : 'Open mic OFF — hold V to talk', '', 2);
});
$('muteBtn').addEventListener('click', () => { initAudio(); $('muteBtn').textContent = toggleMute() ? '🔇' : '🔊'; });
function look(dx, dy, sens) {
  const w = player.slots[player.cur], k = player.ads ? (w.def.cat === 'sniper' ? 0.25 : 0.55) * S.adsSens : 1;
  player.yaw -= dx * sens * k;
  player.pitch = clamp(player.pitch - dy * sens * k * (S.invertY ? -1 : 1), -1.45, 1.45);
}
const tState = { moveId: null, ox: 0, oy: 0, lookIds: new Map(), fireIds: new Set(), holds: new Map(), adsIds: new Set(), adsToggle: false };
function syncAds() { player.ads = tState.adsToggle || tState.adsIds.size > 0; $('bAim').classList.toggle('on', tState.adsToggle); }
const stick = $('stick'), knob = $('knob'), touchEl = $('touch');
touchEl.addEventListener('touchstart', (e) => {
  if (touchEl.classList.contains('editing')) return;
  e.preventDefault(); initAudio(); tState.touched = true;
  for (const t of e.changedTouches) {
    const btn = t.target.closest && t.target.closest('[data-act]');
    if (btn) {
      const act = btn.dataset.act; btn.classList.add('active'); setTimeout(() => btn.classList.remove('active'), 120);
      if (act === 'fire') { tState.fireIds.add(t.identifier); tState.lookIds.set(t.identifier, { x: t.clientX, y: t.clientY }); input.fire = true; }
      else if (act === 'aim') { tState.adsToggle = !tState.adsToggle; syncAds(); }
      else if (act === 'adsfire') { tState.adsIds.add(t.identifier); tState.fireIds.add(t.identifier); tState.lookIds.set(t.identifier, { x: t.clientX, y: t.clientY }); syncAds(); input.fire = true; }
      else if (act === 'jump') input.jump = true;
      else if (act === 'reload') startReload();
      else if (act === 'swap') cycleSlot();
      else if (act === 'ping') sendPing();
      else if (act === 'plant') { plantHold(true); tState.holds.set(t.identifier, act); }
      else if (act === 'grab') grabNearby();
      else if (act === 'enter') enterOrExit();
      else if (act === 'horn') sfx('horn');
      else if (act === 'heal') useMed();
      else if (act === 'up' || act === 'down') { input[act] = true; tState.holds.set(t.identifier, act); }
      else if (act === 'revive') { startRevive(); tState.holds.set(t.identifier, act); }
      else if (act === 'mic') { talk(true); tState.holds.set(t.identifier, act); }
      else if (act === 'chat') toggleQC();
      else if (act === 'power') usePower();
      else if (act === 'crouch') { tState.holds.set(t.identifier, act); tState.crouchHold = setTimeout(() => { tState.crouchHold = null; prone(); }, 420); }
      else if (act === 'prone') prone();
      else if (act === 'shop') openShop();
      else if (act === 'nade') { nadeStart(player.nades?.frag ? 'frag' : 'molotov'); tState.holds.set(t.identifier, act); tState.lookIds.set(t.identifier, { x: t.clientX, y: t.clientY }); } // drag to aim, lift to throw
      continue;
    }
    if (t.clientX < innerWidth * 0.42 && tState.moveId === null) {
      tState.moveId = t.identifier; tState.ox = t.clientX; tState.oy = t.clientY;
      const sw = stick.offsetWidth / 2; stick.style.left = t.clientX - sw + 'px'; stick.style.top = t.clientY - sw + 'px'; stick.style.bottom = 'auto';
    } else tState.lookIds.set(t.identifier, { x: t.clientX, y: t.clientY });
  }
}, { passive: false });
touchEl.addEventListener('touchmove', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === tState.moveId) {
      let dx = t.clientX - tState.ox, dy = t.clientY - tState.oy; const d = Math.hypot(dx, dy), max = 58;
      if (d > max) { dx = (dx / d) * max; dy = (dy / d) * max; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const m = Math.min(1, d / max), k = m < 0.12 ? 0 : Math.min(1, (m - 0.12) / 0.8); // dead zone, then full speed a bit before the edge
      touchMove.x = d ? (dx / Math.max(d, 1e-6)) * k : 0; touchMove.y = d ? (dy / Math.max(d, 1e-6)) * k : 0;
      stick.classList.toggle('sprint', m > 0.95);
    } else if (tState.lookIds.has(t.identifier)) {
      const l = tState.lookIds.get(t.identifier);
      const ddx = t.clientX - l.x, ddy = t.clientY - l.y, sp = Math.hypot(ddx, ddy); // faster swipes turn further; slow down on an enemy (aim friction)
      look(ddx, ddy, 0.0052 * S.tSens * (1 + Math.min(1.2, sp / 22) * 0.55) * (S.aimAssist && assistTarget ? 0.62 : 1)); l.x = t.clientX; l.y = t.clientY;
    }
  }
}, { passive: false });
function touchEnd(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === tState.moveId) { tState.moveId = null; touchMove.x = touchMove.y = 0; knob.style.transform = ''; stick.classList.remove('sprint'); placeStick(); }
    tState.lookIds.delete(t.identifier);
    if (tState.fireIds.delete(t.identifier) && tState.fireIds.size === 0) input.fire = false;
    if (tState.adsIds.delete(t.identifier)) syncAds();
    if (tState.holds.has(t.identifier)) {
      const act = tState.holds.get(t.identifier); tState.holds.delete(t.identifier);
      if (act === 'revive') stopRevive(); else if (act === 'mic') talk(false); else if (act === 'plant') plantHold(false); else if (act === 'nade') nadeRelease(); else if (act === 'crouch') { if (tState.crouchHold) { clearTimeout(tState.crouchHold); tState.crouchHold = null; crouch(); } } else input[act] = false;
    }
  }
}
touchEl.addEventListener('touchend', touchEnd); touchEl.addEventListener('touchcancel', touchEnd);

// ================================================================ your actions
function cycleSlot() { for (let k = 1; k <= 3; k++) { const i = (player.cur + k) % 3; if (player.slots[i]) return switchTo(i); } }
function switchTo(i) {
  if (i === player.cur || !player.slots[i]) return;
  player.cur = i; player.reloadT = 0; player.fireCd = 0.25; player.ads = false; tState.adsToggle = false; tState.adsIds.clear(); $('bAim').classList.remove('on');
  buildVM(player.slots[i].def); beep(400, 0.04, 0.1);
}
function startReload() {
  const w = player.slots[player.cur];
  if (player.reloadT > 0 || w.mag >= magOf(w) || w.reserve <= 0) return;
  player.reloadT = w.def.reload; sfx('reload');
}
const raycaster = new THREE.Raycaster();
const _dir = new THREE.Vector3(), _muzzle = new THREE.Vector3(), _end = new THREE.Vector3(), _first = new THREE.Vector3();
const r2 = (v) => Math.round(v * 100) / 100;
let bloom = 0, assistT = 0, assistTarget = null;
function aimAssist(dt) { // gently pull the crosshair onto a nearby visible enemy while aiming / shooting
  bloom = Math.max(0, bloom - dt * 2.2);
  const ch = $('crosshair'); if (ch) { const g = 6 + bloom * 10 + (player.moving ? 4 : 0) - (player.ads ? 3 : 0); for (const [i, el] of [...ch.children].entries()) el.style.transform = i === 0 ? `translateY(${-g + 6}px)` : i === 1 ? `translateY(${g - 6}px)` : i === 2 ? `translateX(${-g + 6}px)` : `translateX(${g - 6}px)`; }
  if (!S.aimAssist || state !== 'playing' || !player.alive || myVeh || !(player.ads || input.fire)) { assistTarget = null; return; }
  if ((assistT -= dt) <= 0) {
    assistT = 0.15; assistTarget = null;
    const w = player.slots[player.cur]; if (!w || w.def.melee) return;
    camera.getWorldDirection(_dir); let best = player.ads ? 0.16 : 0.1; // cone (radians)
    for (const a of avatars.values()) {
      if (!a.alive || a.mate || a.invis || !a.root.visible) continue;
      const p = a.root.position; _b.set(p.x, p.y + 1.2, p.z).sub(camera.position); const d = _b.length(); if (d > w.def.range || d < 1) continue;
      const ang = _b.normalize().angleTo(_dir); if (ang > best) continue;
      if (!lineOfSight({ x: camera.position.x, y: camera.position.y - 1.4, z: camera.position.z }, p)) continue;
      best = ang; assistTarget = a;
    }
  }
  if (!assistTarget || !assistTarget.alive) return;
  const p = assistTarget.root.position, dx = p.x - camera.position.x, dz = p.z - camera.position.z, dy = p.y + 1.2 - camera.position.y;
  const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
  let dyw = yaw - player.yaw; dyw = Math.atan2(Math.sin(dyw), Math.cos(dyw));
  const k = Math.min(1, dt * (player.ads ? 5 : 2.5) * (isTouch ? 1 : 0.5));
  player.yaw += dyw * k; player.pitch += (pitch - player.pitch) * k * 0.6;
}
// floating damage numbers + vibration
function dmgNumber(point, amount, head) {
  _b.copy(point).project(camera); if (_b.z > 1) return;
  const el = document.createElement('div'); el.className = 'dmgnum' + (head ? ' head' : ''); el.textContent = Math.round(amount);
  el.style.left = (_b.x * 0.5 + 0.5) * innerWidth + 'px'; el.style.top = (-_b.y * 0.5 + 0.5) * innerHeight + 'px';
  document.body.appendChild(el); setTimeout(() => el.remove(), 650);
}
const buzz = (ms) => { if (S.haptics && isTouch && navigator.vibrate && tState.touched) navigator.vibrate(ms); };
function fire(w) {
  const def = w.def;
  if (def.melee) { // swing: short ray straight ahead
    player.fireCd = def.rate; vmKick = 1.8; sfx('whoosh');
    camera.getWorldDirection(_dir); raycaster.set(camera.position, _dir); raycaster.far = def.range + 0.6;
    const h = raycaster.intersectObjects(hitTargets, false)[0], hits = [];
    if (h && h.object.userData.av && h.object.userData.av.alive) { hits.push({ id: h.object.userData.av.id, head: h.object.userData.head }); puff(h.point, 0x9b1b1b, 1); hitMarker(false); sfx('hit'); }
    _end.copy(camera.position).addScaledVector(_dir, def.range);
    net.send({ t: 'f', w: w.key, f: [r2(camera.position.x), r2(camera.position.y), r2(camera.position.z)], to: [r2(_end.x), r2(_end.y), r2(_end.z)], hits });
    return;
  }
  player.fireCd = def.rate; w.mag--;
  playShot(def.key, 0.85);
  player.pitch = clamp(player.pitch + def.recoil * (player.ads ? 0.55 : 1) * (isTouch ? 0.6 : 1) * (player.att?.grip ? 0.65 : 1), -1.45, 1.45);
  player.yaw += rnd(-1, 1) * def.recoil * 0.3;
  vmKick = 1; vmFlash.visible = true; setTimeout(() => vmFlash && (vmFlash.visible = false), 45);
  if (muzzleLight) muzzleLight.intensity = 25;
  camera.updateMatrixWorld(true); vmFlash.getWorldPosition(_muzzle);
  let spread = def.spread * (player.att?.grip ? 0.65 : 1) * (player.ads && player.att?.scope ? 0.65 : 1) * (player.ads ? 0.22 : isTouch ? 0.75 : 0.9) * (player.moving ? 1.25 : 1) * (player.onGround || myVeh ? 1 : 1.8) * (myVeh ? 1.5 : 1) * (player.stance ? 0.8 : 1);
  bloom = Math.min(1, bloom + 0.25);
  if (def.cat === 'sniper' && !player.ads) spread = 0.05;
  const hits = [];
  for (let p = 0; p < def.pellets; p++) {
    camera.getWorldDirection(_dir);
    _dir.x += rnd(-spread, spread); _dir.y += rnd(-spread, spread); _dir.z += rnd(-spread, spread); _dir.normalize();
    raycaster.set(camera.position, _dir); raycaster.far = def.range;
    const res = raycaster.intersectObjects(hitTargets, false);
    if (res.length) {
      const h = res[0]; _end.copy(h.point);
      const ud = h.object.userData;
      if (ud.av && ud.av.alive) { hits.push({ id: ud.av.id, head: ud.head }); puff(h.point, 0x9b1b1b, 0.8); if (p < 3) dmgNumber(h.point, def.dmg * (ud.head ? 2 : 1), ud.head); }
      else puff(h.point);
    } else _end.copy(camera.position).addScaledVector(_dir, def.range);
    if (p === 0) _first.copy(_end);
    if (p < 3) tracer(_muzzle, _end);
  }
  if (hits.length) { hitMarker(false); sfx('hit'); buzz(12); }
  puff(_muzzle, 0xb0b0b0, 0.5); // gun smoke
  net.send({ t: 'f', w: w.key, f: [r2(_muzzle.x), r2(_muzzle.y), r2(_muzzle.z)], to: [r2(_first.x), r2(_first.y), r2(_first.z)], hits });
  if (w.mag <= 0) startReload();
}
let nearWeapon = null, pendingSwap = 0;
function grabNearby() {
  if (!nearWeapon || !loot.has(nearWeapon.id)) return;
  pendingSwap = nearWeapon.id;
  const repl = bagSlot(); net.send({ t: 'p', id: nearWeapon.id, drop: player.slots[repl] ? player.slots[repl].key : null });
}
const bagSlot = () => (!player.slots[1] ? 1 : !player.slots[2] ? 2 : player.cur > 0 ? player.cur : 1); // where a new gun goes
function gotLoot(type, id) {
  if (WEAPONS[type]) {
    const own = player.slots.find((s) => s && s.key === type);
    if (own) { own.reserve += own.def.mag; toast(`+${own.def.mag} ammo`, '', 0.9); sfx('pickup'); return; }
    if (!player.slots[1] || !player.slots[2] || pendingSwap === id) {
      const i = bagSlot(); player.slots[i] = mkWeapon(type); player.cur = -1; switchTo(i);
      toast(`Picked ${WEAPONS[type].name} 🔫`, 'gold', 1.2); sfx('pickup');
    }
    pendingSwap = 0;
  } else if (type === 'ammo') { for (const s of player.slots) if (s) s.reserve += s.def.mag * 2; toast('Ammo +', '', 0.9); sfx('pickup'); }
  else if (ATTACH[type]) { (player.att ||= {})[type] = true; if (type === 'scope' && player.slots[player.cur]) buildVM(player.slots[player.cur].def); toast(`${ATTACH[type].icon} ${ATTACH[type].name} — ${ATTACH[type].desc}`, 'gold', 2); sfx('armor'); }
  else if (type === 'box') { sfx('pickup'); }
  else if (THROWABLES[type]) { player.nades ||= { frag: 0, molotov: 0 }; player.nades[type] = Math.min(3, player.nades[type] + 1); toast(`${THROWABLES[type].icon} ${THROWABLES[type].name} +1`, '', 1); sfx('pickup'); }
  else if (type === 'medkit') { player.meds = Math.min(5, (player.meds || 0) + 1); toast(`Agbo +1 🌿 (${isTouch ? 'tap ➕' : 'press ' + K.heal.replace('Key', '')} to heal)`, '', 1.4); sfx('pickup'); }
  else if (type === 'armor') { toast('Ankara vest on! 🛡️', '', 1); sfx('armor'); }
}
function playerPickups() {
  nearWeapon = null;
  const now = performance.now();
  for (const it of loot.values()) {
    const d = Math.hypot(it.pos.x - player.pos.x, it.pos.z - player.pos.z);
    if (d > 2.3 || Math.abs(it.pos.y - player.pos.y) > 2 || now - it.pending < 800) continue;
    const t = it.type;
    let want = false;
    if (WEAPONS[t]) {
      if (player.slots.some((s) => s && s.key === t) || !player.slots[1] || !player.slots[2]) want = true;
      else nearWeapon = it;
    } else if (t === 'ammo' || t === 'cash') want = true;
    else if (THROWABLES[t]) want = (player.nades?.[t] || 0) < 3;
    else if (ATTACH[t]) want = !player.att?.[t];
    else if (t === 'box') want = true;
    else if (t === 'medkit') want = (player.meds || 0) < 5;
    else if (t === 'armor') want = player.armor < 100;
    if (want) { it.pending = now; net.send({ t: 'p', id: it.id }); }
  }
  const hint = $('grabHint');
  if (nearWeapon) { hint.textContent = `${isTouch ? 'Tap GRAB' : 'Press E'} to swap for ${WEAPONS[nearWeapon.type].name}`; hint.classList.remove('hidden'); }
  else hint.classList.add('hidden');
  $('bGrab').classList.toggle('hidden', !nearWeapon);
}

let camH = 1.6, myAv = null, vmAds = 0, camY = 0;
const _tp = new THREE.Vector3(), _tp2 = new THREE.Vector3(), _tp3 = new THREE.Vector3();
let fpRig = null, fpEye = null;
const FP_OFF = [0.06, -0.12, 0.08];
function ikArm(up, low, hand, target, pole) { // two-bone IK: shoulder->elbow->hand reaches 'target', elbow bends towards 'pole'
  up.getWorldPosition(_ikS); low.getWorldPosition(_ikE); hand.getWorldPosition(_ikH);
  const a = _ikS.distanceTo(_ikE), b = _ikE.distanceTo(_ikH);
  _ikD.copy(target).sub(_ikS); const d = clamp(_ikD.length(), 0.05, a + b - 0.002); _ikD.normalize();
  const along = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - along * along));
  _ikP.copy(pole).sub(_ikS); _ikP.addScaledVector(_ikD, -_ikP.dot(_ikD)).normalize();
  _ikE.copy(_ikS).addScaledVector(_ikD, along).addScaledVector(_ikP, h);
  aimBone(up, low, _ikT.copy(_ikE).sub(_ikS).normalize());
  aimBone(low, hand, _ikT.copy(target).sub(_ikE).normalize());
}
const _ikS = new THREE.Vector3(), _ikE = new THREE.Vector3(), _ikH = new THREE.Vector3(), _ikD = new THREE.Vector3(), _ikP = new THREE.Vector3(), _ikT = new THREE.Vector3(), _ikT2 = new THREE.Vector3(), _ikT3 = new THREE.Vector3();
function updateFpArms(dt) { // CoD-style hands: your soldier's arms (attached to the camera) holding the real gun
  const use = MODELS.ops && (!S.tpp || player.ads) && player.alive && !player.downed && !myVeh && player.landed && state === 'playing' && !spectating && vm.userData.gripR && vm.visible;
  if (!use) { if (fpRig) fpRig.root.visible = false; return false; }
  if (!fpRig) {
    const root = new THREE.Group(), model = cloneSkinned(MODELS.ops[(myId || 1) % MODELS.ops.length]); model.rotation.y = Math.PI; root.add(model); camera.add(root);
    model.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; o.renderOrder = 998; } });
    const mixer = new THREE.AnimationMixer(model); mixer.clipAction(MODELS.clips.aim).play(); // fingers + shoulders from the real aiming animation
    const B = (n) => model.getObjectByName('mixamorig' + n);
    fpRig = window.__fpRig = { B, root, model, mixer, head: B('Head'), neck: B('Neck'), R: [B('RightArm'), B('RightForeArm'), B('RightHand')], L: [B('LeftArm'), B('LeftForeArm'), B('LeftHand')], legs: [B('LeftUpLeg'), B('RightUpLeg')] };
  }
  const R = fpRig; R.root.visible = true;
  R.mixer.update(dt);
  for (const b of [R.head, R.neck, ...R.legs]) if (b) b.scale.setScalar(0.001); // you never see your own head or legs
  // put the soldier so his eyes are at the camera
  R.root.position.set(0, 0, 0); R.root.updateMatrixWorld(true);
  R.head.getWorldPosition(_ikT2); camera.worldToLocal(_ikT2);
  const off = window.__fpOff || FP_OFF; // body sits behind/below the eye so only the arms reach into view
  R.root.position.set(-_ikT2.x + off[0], -_ikT2.y + off[1], -_ikT2.z + off[2]); R.root.updateMatrixWorld(true);
  // reach for the gun
  vm.updateMatrixWorld(true);
  vm.userData.gripR.getWorldPosition(_ikT3);
  _ikT2.set(0.35, -0.6, 0.1); camera.localToWorld(_ikT2); ikArm(R.R[0], R.R[1], R.R[2], _ikT3, _ikT2); // right elbow down + out
  vm.userData.gripL.getWorldPosition(_ikT3);
  _ikT2.set(-0.45, -0.6, -0.1); camera.localToWorld(_ikT2); ikArm(R.L[0], R.L[1], R.L[2], _ikT3, _ikT2); // left elbow down + out
  R.model.traverse((o) => { if (o.isBone && /LeftHand(Index|Middle|Ring|Pinky)[123]$/.test(o.name)) o.rotation.x += 0.9; }); // close the left hand around the handguard
  R.L[2].rotateZ(1.2);
  if (window.__fpHook) window.__fpHook(R);
  return true;
}
function updateMyAvatar(dt, show) { // your own character, only drawn in third person
  if (!show) { if (myAv) myAv.root.visible = false; return; }
  if (!myAv) {
    myAv = new Avatar(myId || 9999, me ? me.name : 'You', true); myAv.cls = player.cls; myAv.mate = true;
    if (S.outfit && OUTFITS[S.outfit] && gameMode !== 'tdm') myAv.setTeamTint?.(OUTFITS[S.outfit].tint);
  }
  const w = player.slots[player.cur];
  myAv.root.visible = true; myAv.alive = true; myAv.downed = !!player.downed; myAv.stance = player.slideT > 0 ? 1 : player.stance || 0;
  myAv.snap(player.pos.x, player.pos.y, player.pos.z, player.yaw, true, player.landed, w ? w.key : 'pistol');
  myAv.root.position.set(player.pos.x, player.pos.y, player.pos.z); myAv.root.rotation.y = player.yaw; // no lag for yourself
  myAv.speed = Math.hypot(player.mvx || 0, player.mvz || 0); myAv.vel = [player.mvx || 0, player.mvz || 0];
  if (input.fire) myAv.shootT = 0.3;
  myAv.update(dt);
  myAv.root.position.set(player.pos.x, player.pos.y, player.pos.z); myAv.root.rotation.y = player.yaw;
}
function toggleView() { S.tpp = !S.tpp; saveSettings(); $('viewBtn').textContent = S.tpp ? 'TPP' : 'FPP'; toast(S.tpp ? 'Third-person view 👁 (aiming switches to first person)' : 'First-person view', '', 1.4); }
function crouch() { // C: crouch; while sprinting: slide
  if (!player.landed || myVeh || player.downed || !player.alive) return;
  const sprint = keys.ShiftLeft || keys.ShiftRight || Math.hypot(touchMove.x, touchMove.y) > 0.92;
  if (sprint && player.moving && player.stance !== 2 && !(player.slideT > 0)) {
    player.slideT = 0.7; player.stance = 1; sfx('dash');
    player.slideDx = -Math.sin(player.yaw); player.slideDz = -Math.cos(player.yaw);
    return;
  }
  player.stance = player.stance === 1 ? 0 : 1;
}
function prone() { if (!player.landed || myVeh || player.downed || !player.alive) return; player.stance = player.stance === 2 ? 0 : 2; player.slideT = 0; }
let bobT = 0, sendT = 0, locT = 0, curLoc = null, stepT = 0;
function updatePlayer(dt) {
  let ix = 0, iz = 0;
  if (keys.KeyW || keys.ArrowUp) iz += 1; if (keys.KeyS || keys.ArrowDown) iz -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1; if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  ix += touchMove.x; iz -= touchMove.y;
  const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
  const sprint = keys.ShiftLeft || keys.ShiftRight || (Math.hypot(touchMove.x, touchMove.y) > 0.92 && -touchMove.y > 0.55); // phones: sprint = push the stick forward to the edge
  const sy = Math.sin(player.yaw), cy = Math.cos(player.yaw);
  const dx = -sy * iz + cy * ix, dz = -cy * iz - sy * ix;
  const w = player.slots[player.cur];
  const driving = myVeh && mySeat === 0;

  if (myVeh) { // ---- in a vehicle
    if (driving) driveVehicle(myVeh, dt, ix, iz);
    const sp = seatPos({ type: myVeh.type, x: myVeh.pos.x, y: myVeh.pos.y, z: myVeh.pos.z, yaw: myVeh.yaw }, mySeat);
    player.pos.set(sp.x, sp.y, sp.z); player.landed = true; player.moving = Math.abs(myVeh.speed) > 2;
  } else if (!player.landed) { // ---- parachute
    player.moving = il > 0.1;
    player.pos.x += dx * 15 * dt; player.pos.z += dz * 15 * dt;
    player.pos.y -= (iz > 0.3 ? 18 : 9) * dt;
    player.pos.x = clamp(player.pos.x, -HALF + 1, HALF - 1); player.pos.z = clamp(player.pos.z, -HALF + 1, HALF - 1);
    setLoop('wind', 1, iz > 0.3 ? 1 : 0.4);
    const g = groundHeight(player.pos.x, player.pos.z, player.pos.y);
    if (player.pos.y <= g) {
      player.pos.y = g; player.landed = true; setLoop('wind', 0);
      toast('You don land! Find weapon sharp sharp 🔫', 'gold', 2.2); sfx('land'); stopMusic(3);
    }
  } else { // ---- on foot
    player.moving = il > 0.1;
    let speed = sprint && !player.ads ? 9.5 : 6.2;
    if (player.ads) speed *= 0.55;
    if (player.pw & 8) speed *= 1.75; // Agbero dash
    if (player.pw & 1) speed *= 1.25; // Juju vanish
    if (player.pw & 4) speed *= 0.6; // dizzy from Otumokpo
    if (player.slideT > 0) { player.slideT -= dt; speed = 6 + 9 * (player.slideT / 0.7); } // slide
    else if (player.stance === 1) speed *= 0.55; else if (player.stance === 2) speed = 1.6;
    if (player.downed) speed = 1.4; // crawling
    if (reviveTarget && player.moving) stopRevive();
    if (player.slideT > 0) { player.pos.x += player.slideDx * speed * dt; player.pos.z += player.slideDz * speed * dt; }
    else {
      const a = Math.min(1, dt * (!player.onGround ? 3 : il > 0.05 ? 11 : 15)); // ease in / out; little steering in mid-air
      player.mvx = (player.mvx || 0) + (dx * speed - (player.mvx || 0)) * a; player.mvz = (player.mvz || 0) + (dz * speed - (player.mvz || 0)) * a;
      player.pos.x += player.mvx * dt; player.pos.z += player.mvz * dt;
    }
    pushOut(player.pos, 0.45);
    if (input.jump && player.onGround && !player.downed) { if (player.stance) player.stance = 0; else { player.vy = 7.6; sfx('jump'); } }
    player.vy -= 22 * dt; player.pos.y += player.vy * dt;
    const g = groundHeight(player.pos.x, player.pos.z, player.pos.y);
    const wasAir = !player.onGround;
    if (player.pos.y <= g) { player.pos.y = g; player.vy = 0; player.onGround = true; if (wasAir) sfx('step', 1.5); } else player.onGround = false;
    if (player.moving && player.onGround) { stepT -= dt; if (stepT <= 0) { stepT = sprint ? 0.29 : 0.42; sfx('step'); } }
    if (!player.downed) playerPickups();
  }
  input.jump = false;
  locT -= dt;
  if (locT <= 0) {
    locT = 0.5;
    const l = locationAt(player.pos.x, player.pos.z);
    if (l && l !== curLoc && player.landed) { const pb = $('placeBanner'); pb.textContent = '📍 ' + l.name.toUpperCase(); pb.classList.add('show'); setTimeout(() => pb.classList.remove('show'), 2500); }
    curLoc = l;
  }

  player.fireCd -= dt;
  if (player.reloadT > 0) {
    player.reloadT -= dt;
    if (player.reloadT <= 0) { const take = Math.min(magOf(w) - w.mag, w.reserve); w.mag += take; w.reserve -= take; }
  }
  if (input.fire && player.landed && !driving && !player.downed && !reviveTarget && player.fireCd <= 0 && player.reloadT <= 0) {
    if (w.mag > 0 || w.def.melee) { fire(w); if (!w.def.melee) scareNPCs(player.pos.x, player.pos.z); }
    else if (w.reserve > 0) startReload();
    else { player.fireCd = 0.4; sfx('empty'); toast('No ammo! Find ammo box 📦', 'red', 1); }
  }

  // tell the match where I am (15x per second)
  sendT -= dt;
  if (sendT <= 0) {
    sendT = 1 / 15;
    net.send({ t: 's', x: r2(player.pos.x), y: r2(player.pos.y), z: r2(player.pos.z), yaw: r2(player.yaw), pitch: r2(player.pitch), landed: player.landed, moving: player.moving, ads: player.ads, w: w.key, st: player.slideT > 0 ? 1 : player.stance || 0 });
    if (driving) { const v = myVeh; net.send({ t: 'vs', x: r2(v.pos.x), y: r2(v.pos.y), z: r2(v.pos.z), yaw: r2(v.yaw), pitch: r2(v.tpitch), roll: r2(v.troll), sp: r2(Math.abs(v.speed)) }); }
  }

  if (driving) { // third-person chase camera, mouse / right thumb orbits around the vehicle
    const v = myVeh, dist = v.type === 'chopper' ? 15 : v.type === 'boat' ? 9 : 10, h = v.type === 'chopper' ? 4.5 : 3.2;
    const cp = Math.cos(clamp(player.pitch, -1.1, 0.5));
    camera.position.set(v.pos.x + Math.sin(player.yaw) * dist * cp, v.pos.y + h - Math.sin(clamp(player.pitch, -1.1, 0.5)) * dist, v.pos.z + Math.cos(player.yaw) * dist * cp);
    if (camera.position.y < groundHeight(camera.position.x, camera.position.z, camera.position.y + 2) + 0.8) camera.position.y += 1.5;
    camera.lookAt(v.pos.x, v.pos.y + 1.6, v.pos.z);
    if (Math.abs(camera.fov - S.fov) > 0.1) { camera.fov = S.fov; camera.updateProjectionMatrix(); }
    // camera slowly swings back behind the vehicle while moving
    if (Math.abs(v.speed) > 3) { let d = v.yaw - player.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); player.yaw += d * Math.min(1, dt * 1.5); }
    return;
  }
  camH += ((player.slideT > 0 || player.stance === 1 ? 1.0 : player.stance === 2 ? 0.4 : 1.6) - camH) * Math.min(1, dt * 12);
  const camT = player.pos.y + (myVeh ? 0.7 : player.downed ? 0.45 : camH);
  camY = Math.abs(camT - camY) > 2.5 || myVeh ? camT : camY + (camT - camY) * Math.min(1, dt * 18); // smooth over steps and slopes
  camera.position.set(player.pos.x, camY, player.pos.z);
  camera.rotation.set(player.pitch + (player.pw & 4 ? Math.sin(performance.now() / 180) * 0.08 : 0), player.yaw + (player.pw & 4 ? Math.sin(performance.now() / 260) * 0.12 : 0), player.pw & 4 ? Math.sin(performance.now() / 300) * 0.25 : 0);
  const tpp = S.tpp && !player.ads && !myVeh && player.alive;
  if (tpp) vm.visible = false;
  if (tpp) {
    const cp = Math.cos(player.pitch), fx = -Math.sin(player.yaw) * cp, fy = Math.sin(player.pitch), fz = -Math.cos(player.yaw) * cp;
    const rx = Math.cos(player.yaw), rz = -Math.sin(player.yaw);
    _tp.set(player.pos.x, player.pos.y + (player.downed ? 0.6 : camH + 0.15), player.pos.z); // head
    _tp2.set(_tp.x - fx * 3.3 + rx * 0.45, _tp.y - fy * 3.3 + 0.4, _tp.z - fz * 3.3 + rz * 0.45);
    _tp3.copy(_tp2).sub(_tp); const len = _tp3.length(); _tp3.normalize();
    raycaster.set(_tp, _tp3); raycaster.far = len;
    const hit = raycaster.intersectObjects(worldMeshes, false)[0]; // keep the camera out of walls
    if (hit) _tp2.copy(_tp).addScaledVector(_tp3, Math.max(0.4, hit.distance - 0.25));
    camera.position.copy(_tp2);
  }
  updateMyAvatar(dt, tpp);
  if (!tpp) updateFpArms(dt); else if (fpRig) fpRig.root.visible = false;
  const targetFov = player.ads ? w.def.zoom * S.fov / 75 * (player.att?.scope && w.def.cat !== 'sniper' ? 0.8 : 1) : S.fov;
  if (Math.abs(camera.fov - targetFov) > 0.1) { camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix(); }
  if (player.moving && player.onGround && !myVeh) bobT += dt * (sprint ? 13 : 9);
  vmKick = Math.max(0, vmKick - dt * 9);
  const ads = player.ads ? 1 : 0;
  vmAds += (ads - vmAds) * Math.min(1, dt * 12); { const d = $('adsDot'); if (d) d.style.opacity = vm.visible && vm.userData.adsDot && vmAds > 0.9 ? 0.9 : 0; }
  const A = vmAds, sgY = (vm.userData.sightY ?? 0.04) * 0.8, sgZ = (vm.userData.sightZ ?? 0) * 0.8; // slide the sights to the screen centre
  vm.position.set((0.17 + Math.sin(bobT) * 0.01) * (1 - A), (-0.16 + Math.abs(Math.cos(bobT)) * 0.008) * (1 - A) - sgY * A, -0.3 * (1 - A) + (-(vm.userData.adsDist ?? 0.2) - sgZ) * A + vmKick * 0.05 * (1 - A * 0.6));
  vm.rotation.x = vmKick * 0.12;
}
function spectateCamera(dt) {
  if (!spectating) return;
  const a = spectating, p = a.root.position, yaw = a.root.rotation.y;
  camera.position.lerp(_b.set(p.x + Math.sin(yaw) * 5, p.y + 2.6, p.z + Math.cos(yaw) * 5), Math.min(1, dt * 4));
  camera.lookAt(p.x, p.y + 1.5, p.z);
  player.pos.copy(p);
}

// ================================================================ game flow
function beginPlay(humans) { setTimeout(() => { autoLayout(); applyTouch(); }, 50);
  state = 'playing'; document.body.classList.add('ingame'); setMusicStyle('tension');
  for (const id of ['menu', 'lobby']) $(id).classList.add('hidden');
  $('hud').classList.remove('hidden');
  if (isTouch) $('touch').classList.remove('hidden');
  buildVM(player.slots[0].def);
  startMusic(0.6); duckMusic(true);
  if (!isTouch) { const h = $('pcHint'); h.classList.remove('hidden'); setTimeout(() => h.classList.add('hidden'), 25000); }
  const teamTxt = gameMode === 'solo' ? '' : gameMode === 'duo' ? ' • Duo' : ' • Squad';
  toast(mode === 'online' && humans > 1 ? `${humans} real players dey this match! 🌍🪂` : `Welcome to Eko Island${teamTxt}! Steer your landing 🪂`, 'gold', 3);
}
function endGame(m) {
  if (state !== 'playing') return;
  state = 'over'; player.alive = false; spectating = null; if (myAv) myAv.root.visible = false; document.body.classList.remove('ingame'); sting(!!m.won); setMusicStyle('afro'); $('spectate').classList.add('hidden');
  if (voice) { voice.close(); voice = null; } toggleQC(false); $('downedUI').classList.add('hidden'); $('reviveBar').classList.add('hidden');
  document.exitPointerLock?.(); stopLoops();
  $('touch').classList.add('hidden');
  $('end').classList.remove('hidden');
  $('place').textContent = '#' + m.place;
  $('scoreboard').classList.add('hidden'); $('respawnTxt').classList.add('hidden');
  if (m.arena) {
    const sc = m.sc || {};
    $('endTitle').textContent = m.won ? (m.team ? 'YOUR TEAM WIN AM! 🏆' : 'NA YOU BE OGA! 🏆') : m.place === 1 ? 'DRAW! 🤝' : m.team ? 'YOUR TEAM LOSE 💀' : 'YOU NO WIN THIS ONE 💀';
    $('endSub').textContent = (m.team ? `Score ${sc[m.myTeam] || 0} — ${sc[3 - m.myTeam] || 0}. ` : '') + `K/D ${m.kills}/${m.deaths}. MVP: ${m.mvp} ⭐`;
    sfx(m.won ? 'win' : 'lose');
  } else if (m.won) {
    $('endTitle').textContent = m.team ? 'NA UNA WIN AM! 🏆' : 'NA YOU WIN AM! 🏆';
    $('endSub').textContent = m.team ? 'Your squad run Eko Island! Jollof dey wait una for house! 🍛' : 'Last one standing for Eko Island. Jollof dey wait you for house! 🍛';
    sfx('win');
  } else {
    $('endTitle').textContent = m.team ? 'WAHALA! YOUR TEAM DON FALL 💀' : 'WAHALA! YOU DON FALL 💀';
    $('endSub').textContent = m.killer ? `${m.killer} take you out with ${m.w}.` : m.team ? 'Una try well. Next time, una go win am!' : 'The zone catch you. Next time, move body!';
    sfx('lose');
  }
  duckMusic(false); startMusic(1);
  $('eKills').textContent = m.kills;
  if (m.xp) { $('endSub').textContent += `  +${m.xp} XP${m.levelUp ? ` — LEVEL UP! You are now level ${m.profile.level} 🎉` : ''}`; if (m.profile) showProfile(m.profile); }
  const s = Math.floor(m.time); $('eTime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function playerName() {
  const n = $('nameInput').value.trim().slice(0, 14) || 'Player';
  localStorage.setItem('af_name', n);
  return n;
}
let selMode = localStorage.getItem('af_mode') || 'squad';
function setMode(m) {
  selMode = m; localStorage.setItem('af_mode', m);
  for (const b of document.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === m);
  $('partyRow').classList.toggle('hidden', m === 'solo' || m === 'ffa' || m === 'gungame');
  $('modeNote').textContent += m === 'solo' || m === 'duo' || m === 'squad' ? ' • first death = Kirikiri 1v1 comeback ⛓️' : '';
  $('modeNote').textContent = { solo: '25 players, last one standing', duo: 'Teams of 2, last team standing', squad: 'Teams of 4, last squad standing', tdm: '6v6 • respawn • first team to 50 kills or 8 min', ffa: '10 players • respawn • first to 25 kills', gungame: '10 players • every kill = next gun • 12 guns, finish with the knife', snd: '5v5 • attackers plant the bomb at A or B • no respawn • first to 4 rounds' }[m] || '';
}
let selPrim = localStorage.getItem('af_prim') || 'rifle';
function setPrim(p) { selPrim = p; localStorage.setItem('af_prim', p); for (const b of document.querySelectorAll('[data-prim]')) b.classList.toggle('on', b.dataset.prim === p); }
for (const b of document.querySelectorAll('[data-prim]')) b.addEventListener('click', () => setPrim(b.dataset.prim));
setPrim(selPrim);
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => setMode(b.dataset.mode));
setMode(selMode);
$('partyBtn').addEventListener('click', () => {
  const code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
  $('partyInput').value = code; $('partyNote').textContent = `Send "${code}" to your friends. Una all pick ${selMode.toUpperCase()} and enter the same code.`;
});
for (const [id, kind] of [['musicVol', 'music'], ['sfxVol', 'sfx']]) {
  $(id).value = getVolume(kind);
  $(id).addEventListener('input', (e) => { initAudio(); setVolume(kind, +e.target.value); });
}
addEventListener('pointerdown', () => { if (state === 'menu') { initAudio(); startMusic(1); } }, { once: true });
function prepInput(e) {
  initAudio(); startMusic(1);
  usingMouse = e.pointerType === 'mouse' || (!isTouch && e.pointerType !== 'touch');
  if (usingMouse) lockPointer(); else { landscape(); askGyro(); }
}
let selCls = CLASSES[localStorage.getItem('af_cls')] ? localStorage.getItem('af_cls') : 'thunder';
for (const k of CKEYS) {
  const c = CLASSES[k], b = document.createElement('button'); b.dataset.cls = k;
  const i = document.createElement('span'); i.className = 'ci'; i.textContent = c.icon;
  const n = document.createElement('b'); n.textContent = c.name;
  const p = document.createElement('small'); p.textContent = c.power;
  b.append(i, n, p); b.title = c.desc;
  b.addEventListener('click', () => setCls(k)); $('classPick').appendChild(b);
}
function setCls(k) { selCls = k; localStorage.setItem('af_cls', k); for (const b of $('classPick').children) b.classList.toggle('on', b.dataset.cls === k); $('classDesc').textContent = `${CLASSES[k].icon} ${CLASSES[k].power}: ${CLASSES[k].desc}`; }
setCls(selCls);
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('installBtn').classList.remove('hidden'); });
$('installBtn').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('installBtn').classList.add('hidden'); });
function startTraining() {
  mode = 'local';
  localMatch = new Match((to, msg) => { if (to == null || to === myId) onMsg(msg); }, { mode: selMode, teamSize: MODES[selMode] });
  myId = localMatch.addHuman(me ? me.name : playerName(), '', selCls, selPrim, outfitOk(S.outfit) ? S.outfit : 0);
  net = { send: (msg) => localMatch.handle(myId, msg) };
  localMatch.start();
}
// ================================================================ account, friends, party
let token = localStorage.getItem('af_token') || '', me = null, social = { friends: [], reqs: [], party: null }, menuWs = null, regMode = false;
const api = async (path, body) => {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { headers: { Authorization: 'Bearer ' + token } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Server error (' + r.status + ')');
  return j;
};
function showProfile(p) {
  me = p;
  $('profileCard').classList.toggle('hidden', !p); $('loginOpen').classList.toggle('hidden', !!p); $('nameInput').classList.toggle('hidden', !!p); $('logoutBtn').classList.toggle('hidden', !p); $('acctBtn').classList.toggle('hidden', !p);
  if (!p) return;
  $('pName').textContent = p.name; $('pLvl').textContent = p.level;
  if (p.rank) $('pRank').textContent = `${p.rank.icon} ${p.rank.name.toUpperCase()} • ${p.sr} SR`;
  $('pKills').textContent = p.kills; $('pWins').textContent = p.wins; $('pMatches').textContent = p.matches;
  $('pXp').style.width = Math.round(100 * (p.xp - p.xpLo) / Math.max(1, p.xpHi - p.xpLo)) + '%';
  $('pXpTxt').textContent = `${p.xp - p.xpLo} / ${p.xpHi - p.xpLo} XP to level ${p.level + 1}`;
  $('pAvatar').textContent = CLASSES[selCls]?.icon || '⚡';
  if ($('outfitRow')) renderOutfits();
  if ($('passTrack')) renderPass();
  const tt = S.title && PASS[S.title - 1]; $('pTitle').textContent = tt && passTier() >= tt.tier ? tt.name : '';
  const cc = S.card && PASS[S.card - 1]; $('profileCard').dataset.card = cc && passTier() >= cc.tier ? cc.tier : '';
}
function showAuth(on) { $('auth').classList.toggle('hidden', !on); if (on) setTimeout(() => $('authUser').focus(), 50); }
function setRegMode(r) {
  regMode = r; $('tabLogin').classList.toggle('on', !r); $('tabReg').classList.toggle('on', r);
  $('authGo').textContent = r ? 'CREATE ACCOUNT' : 'LOG IN'; $('authErr').textContent = r ? 'Username: 3-14 letters, numbers or _' : '';
  $('authPass').autocomplete = r ? 'new-password' : 'current-password';
}
$('tabLogin').addEventListener('click', () => setRegMode(false));
$('tabReg').addEventListener('click', () => setRegMode(true));
$('authForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('authGo').disabled = true; $('authErr').textContent = '';
  try {
    const j = await api(regMode ? '/api/register' : '/api/login', { username: $('authUser').value.trim(), password: $('authPass').value });
    token = j.token; localStorage.setItem('af_token', token); $('authPass').value = '';
    showProfile(j.profile); showAuth(false); connectMenu();
    if (j.code) showCode(j.code);
  } catch (err) { $('authErr').textContent = err.message; }
  $('authGo').disabled = false;
});
$('authGuest').addEventListener('click', () => showAuth(false));
function showCode(code) { openAcct(`<h3>🔑 Your recovery code</h3><p class="note">Write it down or screenshot it. It is the ONLY way to reset your password if you forget it. Each code works once.</p><div class="code">${esc(code)}</div><button class="big" data-x="1">I SAVED IT</button>`); }
function openAcct(html) {
  let el = $('acct'); if (!el) { el = document.createElement('div'); el.id = 'acct'; el.className = 'overlay'; document.body.appendChild(el); el.addEventListener('click', (e) => { if (e.target === el || e.target.dataset.x) el.classList.add('hidden'); }); }
  el.innerHTML = `<div class="card acctcard">${html}</div>`; el.classList.remove('hidden'); return el;
}
async function acctCall(path, body, auth = true) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Server error'); return j;
}
$('acctBtn').addEventListener('click', () => {
  const el = openAcct(`<h2>🔐 ACCOUNT</h2><input id="aOld" type="password" placeholder="Current password" autocomplete="current-password"><input id="aNew" type="password" placeholder="New password (6+)" autocomplete="new-password">
    <div class="row"><button class="ghost" id="aChange">Change password</button><button class="ghost" id="aCode">New recovery code</button></div><p id="aMsg" class="note"></p><button class="ghost" data-x="1">Close</button>`);
  el.querySelector('#aChange').onclick = async () => { try { const j = await acctCall('/api/password', { old: $('aOld').value, password: $('aNew').value }); token = j.token; localStorage.setItem('af_token', token); $('aMsg').textContent = 'Password changed ✔'; } catch (err) { $('aMsg').textContent = err.message; } };
  el.querySelector('#aCode').onclick = async () => { try { const j = await acctCall('/api/recovery', { old: $('aOld').value }); showCode(j.code); } catch (err) { $('aMsg').textContent = err.message; } };
});
$('forgotBtn').addEventListener('click', () => {
  const el = openAcct(`<h2>FORGOT PASSWORD</h2><input id="fUser" placeholder="Username" autocapitalize="off"><input id="fCode" placeholder="Recovery code (XXXX-XXXX-XXXX)" autocapitalize="characters"><input id="fPass" type="password" placeholder="New password (6+)" autocomplete="new-password">
    <button class="big" id="fGo">RESET PASSWORD</button><p id="fMsg" class="note"></p><button class="ghost" data-x="1">Cancel</button>`);
  el.querySelector('#fGo').onclick = async () => { try { const j = await acctCall('/api/reset', { username: $('fUser').value.trim(), code: $('fCode').value, password: $('fPass').value }, false); token = j.token; localStorage.setItem('af_token', token); showProfile(j.profile); showAuth(false); connectMenu(); showCode(j.code); } catch (err) { $('fMsg').textContent = err.message; } };
});
$('loginOpen').addEventListener('click', () => showAuth(true));
$('logoutBtn').addEventListener('click', () => { localStorage.removeItem('af_token'); token = ''; if (menuWs) { menuWs.onclose = null; menuWs.close(); menuWs = null; } showProfile(null); showAuth(true); });
function connectMenu() {
  if (!token || menuWs) return;
  const ws = menuWs = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token }));
  ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } onMenuMsg(m); };
  ws.onclose = () => { menuWs = null; if (token) setTimeout(connectMenu, 4000); };
}
const menuSend = (m) => menuWs && menuWs.readyState === 1 && menuWs.send(JSON.stringify(m));
function onMenuMsg(m) {
  if (m.t === 'auth') { localStorage.removeItem('af_token'); token = ''; showProfile(null); if (state === 'menu') showAuth(true); }
  else if (m.t === 'profile') showProfile(m.profile);
  else if (m.t === 'social') { social = m; renderSocial(); }
  else if (m.t === 'note') { $('socialNote').textContent = m.msg; if (state === 'menu' && $('social').classList.contains('hidden')) $('tip').textContent = m.msg; }
  else if (m.t === 'pinvite') { $('inviteTxt').textContent = `🎮 ${m.from} invited you to their party`; $('inviteBox').dataset.from = m.from; $('inviteBox').classList.remove('hidden'); sfx?.('pickup'); }
  else if (m.t === 'pgo' && state === 'menu') { setMode(m.mode); $('partyInput').value = m.code; startOnline(); }
}
const ST = { online: 'Online', lobby: 'In lobby', match: 'In a match', offline: 'Offline' };
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
function renderSocial() {
  const p = social.party, lead = p && me && p.leader === me.name;
  $('partyBox').innerHTML = p ? p.members.map((x) => `<div class="it"><i class="dot ${x.st}"></i><b>${esc(x.name)}${x.name === p.leader ? ' 👑' : ''}</b><span class="st">${ST[x.st]}</span></div>`).join('') + '<div class="row"><button class="ghost" data-pl="1">Leave party</button></div>'
    : '<div class="note">No party yet. Invite an online friend below — the leader picks the mode and presses PLAY for everyone.</div>';
  $('reqList').innerHTML = social.reqs.map((n) => `<div class="it">📨 <b>${esc(n)}</b><button data-fa="accept" data-n="${esc(n)}">Accept</button><button data-fa="decline" data-n="${esc(n)}">✕</button></div>`).join('');
  const order = { online: 0, lobby: 1, match: 2, offline: 3 };
  $('friendList').innerHTML = social.friends.length ? [...social.friends].sort((a, b) => order[a.st] - order[b.st]).map((x) => `<div class="it"><i class="dot ${x.st}"></i><b>${esc(x.name)}</b><span class="st">${ST[x.st]}</span>${x.st === 'online' ? `<button data-inv="${esc(x.name)}">Invite</button>` : ''}<button data-fa="remove" data-n="${esc(x.name)}" title="Remove friend">🗑</button></div>`).join('')
    : '<div class="note">No friends yet. Add your guys by username!</div>';
  const n = social.reqs.length; $('socialBadge').textContent = n; $('socialBadge').classList.toggle('hidden', !n);
  $('partyMini').textContent = p ? (lead ? `👑 Party of ${p.members.length} — pick a mode and press PLAY ONLINE for everyone` : `In ${p.leader}'s party (${p.members.length}) — waiting for the leader to start`) : '';
  $('playBtn').textContent = p && !lead ? 'WAITING FOR LEADER…' : p ? 'PLAY WITH PARTY 🌍' : 'PLAY ONLINE 🌍';
}
$('social').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.fa) { if (b.dataset.fa !== 'remove' || confirm(`Remove ${b.dataset.n} from friends?`)) menuSend({ t: 'friend', act: b.dataset.fa, name: b.dataset.n }); }
  else if (b.dataset.inv) menuSend({ t: 'pinvite', name: b.dataset.inv });
  else if (b.dataset.pl) menuSend({ t: 'pleave' });
});
$('friendAdd').addEventListener('click', () => { const n = $('friendName').value.trim(); if (n) { menuSend({ t: 'friend', act: 'request', name: n }); $('friendName').value = ''; } });
$('friendName').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('friendAdd').click(); });
$('socialBtn').addEventListener('click', () => {
  if (!token) return showAuth(true); $('social').classList.remove('hidden'); $('socialNote').textContent = ''; menuSend({ t: 'social' }); });
$('socialClose').addEventListener('click', () => $('social').classList.add('hidden'));
$('inviteYes').addEventListener('click', () => { menuSend({ t: 'paccept', from: $('inviteBox').dataset.from }); $('inviteBox').classList.add('hidden'); });
$('inviteNo').addEventListener('click', () => $('inviteBox').classList.add('hidden'));
if (token) api('/api/me').then((j) => { showProfile(j.profile); connectMenu(); }).catch(() => { localStorage.removeItem('af_token'); token = ''; showProfile(null); showAuth(true); });
else { showProfile(null); showAuth(true); }

function startOnline() {
  if (!token) return showAuth(true);
  mode = 'online'; setMusicStyle('amapiano');
  $('menu').classList.add('hidden'); $('lobby').classList.remove('hidden');
  $('lobbyStatus').textContent = 'Connecting to server…';
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  net = { send: (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); } };
  const party = selMode === 'solo' || selMode === 'ffa' || selMode === 'gungame' ? '' : $('partyInput').value.trim().toUpperCase();
  ws.onopen = () => { $('lobbyStatus').textContent = 'Finding players…'; ws.send(JSON.stringify({ t: 'join', token, mode: selMode, party, cls: selCls, prim: selPrim, outfit: outfitOk(S.outfit) ? S.outfit : 0 })); };
  ws.onmessage = (ev) => { try { const m = JSON.parse(ev.data); if (m.t === 'auth') { localStorage.removeItem('af_token'); location.reload(); return; } onMsg(m); } catch (err) { console.error(err); } };
  ws.onclose = () => {
    if (state === 'playing') {
      state = 'over'; $('end').classList.remove('hidden'); $('touch').classList.add('hidden'); stopLoops();
      $('endTitle').textContent = 'CONNECTION LOST 📶'; $('endSub').textContent = 'Check your data / Wi-Fi and try again.'; $('place').textContent = '';
    } else if (state === 'menu') $('lobbyStatus').textContent = 'Could not reach the server. Try Training mode or check your connection.';
  };
}
$('playBtn').addEventListener('click', (e) => {
  if (!token) return showAuth(true);
  const p = social.party;
  if (p && me && p.leader !== me.name) { $('tip').textContent = 'Only the party leader can start. Hold tight!'; return; }
  prepInput(e);
  if (p) return menuSend({ t: 'pstart', mode: selMode }); // server sends everyone (including me) a 'pgo'
  startOnline();
});
for (const id of ['playBtn', 'trainBtn']) $(id).disabled = true;
$('tip').textContent = 'Loading 3D models… 0%';
loadModels((p) => ($('tip').textContent = `Loading 3D models… ${Math.round(p * 100)}%`))
  .catch((err) => console.warn('3D models failed to load; using simple characters', err))
  .finally(() => { for (const id of ['playBtn', 'trainBtn']) $(id).disabled = false; $('tip').textContent = pick(TIPS); initNPCs(); });
$('trainBtn').addEventListener('click', (e) => { prepInput(e); startTraining(); });
$('goBtn').addEventListener('click', () => net && net.send({ t: 'go' }));
$('cancelBtn').addEventListener('click', () => location.reload());
$('againBtn').addEventListener('click', () => location.reload());

// ================================================================ touch buttons: icons + labels, placed from the real screen size
const IC = {
  fire: '<path d="M9 3h6v3l1.5 2.5V21h-9V8.5L9 6z"/><path d="M9 6h6"/>', adsfire: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1.6" class="f"/>',
  aim: '<circle cx="12" cy="12" r="6"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>', jump: '<path d="M5 14l7-7 7 7"/><path d="M5 20l7-7 7 7"/>', crouch: '<circle cx="14.5" cy="4.5" r="2.4" class="f"/><path d="M13.5 8L10 13.5l5.5 1.5-1 5.5M10 13.5l-2.5 4 2.5 2.5M12.5 9.5l4 2.5h3"/>',
  slide: '<circle cx="6" cy="8.5" r="2.4" class="f"/><path d="M8 11l7 4.5 6 1.5M11.5 13l1 5M7.5 12l-2 3M3 21h18"/>',
  prone: '<circle cx="4.5" cy="14" r="2.3" class="f"/><path d="M7 15.5l9.5 1 5 1M9 15.5l1.5-3h4M3 20.5h18"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>', swap: '<path d="M4 8h14l-3-3"/><path d="M20 16H6l3 3"/>', power: '<path d="M13 2L4 14h6l-1 8 9-12h-6z" class="f"/>',
  heal: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>', nade: '<circle cx="11" cy="14" r="6"/><path d="M13 8V5h4M15 5l2-2"/>', ping: '<path d="M12 22s7-7 7-12a7 7 0 1 0-14 0c0 5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', grab: '<path d="M7 11V6a1.5 1.5 0 0 1 3 0v5M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7c-3 0-5-2-6.5-4L3 14.5a1.5 1.5 0 0 1 2.4-1.8L7 14"/>',
  enter: '<path d="M3 15l2-6h14l2 6v4H3z"/><circle cx="7" cy="19" r="1.6"/><circle cx="17" cy="19" r="1.6"/>', revive: '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z"/><path d="M12 9v6M9 12h6"/>',
  shop: '<path d="M3 4h3l2.5 11h10L21 7H7"/><circle cx="10" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>', plant: '<circle cx="11" cy="14" r="6.5"/><path d="M15 8l3-3M18 3v2h2"/>', horn: '<path d="M3 10v4h4l7 5V5L7 10z"/><path d="M17 9a4 4 0 0 1 0 6"/>',
  up: '<path d="M5 15l7-7 7 7"/>', down: '<path d="M5 9l7 7 7-7"/>',
};
const LBL = { fire: 'FIRE', adsfire: 'ADS', aim: 'AIM', jump: 'JUMP', crouch: 'CROUCH', slide: 'SLIDE', prone: 'PRONE', reload: 'RELOAD', swap: 'SWAP', power: 'POWER', heal: 'HEAL', nade: 'NADE', ping: 'PING', chat: 'CHAT', mic: 'TALK', grab: 'PICK UP', enter: 'ENTER', revive: 'REVIVE', shop: 'SHOP', plant: 'PLANT', horn: 'HORN', up: 'UP', down: 'DOWN' };
for (const b of document.querySelectorAll('#touch [data-act]')) {
  const a = b.dataset.act; if (!IC[a]) continue;
  b.innerHTML = `<svg viewBox="0 0 24 24">${IC[a]}</svg><span>${LBL[a]}</span><b class="bdg"></b>`;
  b.classList.add('ic', 'ic-' + a);
}
let stanceIcon = 'crouch';
function setStanceIcon(k) { // crouch button shows what it will do: crouch / slide / prone
  if (k === stanceIcon) return; stanceIcon = k;
  const b = $('bCrouch'); b.querySelector('svg').innerHTML = IC[k]; b.querySelector('span').textContent = LBL[k];
}
function badge(id, v) { const el = $(id)?.querySelector('.bdg'); if (el) { el.textContent = v === 0 || v === '' ? '' : v; el.style.display = v === 0 || v === '' ? 'none' : 'block'; } }
function placeStick() { if (!isTouch) return; const H = innerHeight, sz = clamp(H * 0.36, 110, 150); Object.assign(stick.style, { width: sz + 'px', height: sz + 'px', left: 18 + 'px', top: H - sz - 16 + 'px', bottom: 'auto' }); }
function autoLayout() { // keeps every button on screen and apart on any phone shape
  if (!isTouch) return;
  const W = innerWidth, H = innerHeight, pad = 10, u = clamp(H * 0.14, 42, 64), F = u * 1.6, mm = clamp(H * 0.25, 80, 118);
  const put = (id, cx, cy, size) => { const el = $(id); if (!el) return; Object.assign(el.style, { left: cx - size / 2 + 'px', top: cy - size / 2 + 'px', width: size + 'px', height: size + 'px', right: 'auto', bottom: 'auto' }); };
  const fx = W - F / 2 - pad - 6, fy = H - F / 2 - pad - 4, R = F / 2 + u * 0.8, R2 = R + u * 1.2;
  const at = (deg, r) => [fx + Math.cos(deg * Math.PI / 180) * r, fy - Math.sin(deg * Math.PI / 180) * r];
  put('bFire', fx, fy, F);
  put('bAim', ...at(188, R), u); put('bCrouch', ...at(139, R), u); put('bJump', ...at(92, R), u);
  put('bReload', ...at(165, R2), u * 0.9); put('bPower', ...at(118, R2), u * 0.9); $('bSwap').classList.add('gone');
  put('bUp', ...at(92, R), u * 1.1); put('bDown', ...at(180, R), u * 1.1); put('bHorn', ...at(137, R), u);
  // left: ADS fire above the stick, small utility row along the bottom
  const sz = clamp(H * 0.36, 110, 150);
  const f2 = F * 0.82; put('bFire2', 18 + sz / 2, H - sz - 16 - f2 / 2 - 8, f2);
  const s = u * 0.82, rowY = H - s / 2 - 30; let x = 18 + sz + 14 + s / 2;
  for (const id of ['bHeal', 'bNade']) { put(id, x, rowY, s); x += s + 8; }
  { const hb = $('hudBtns').getBoundingClientRect(), ts = hb.height > 0 ? hb.height : 30; let tx = (hb.width > 0 ? hb.right : 150) + 6 + ts / 2; const ty = hb.height > 0 ? hb.top + hb.height / 2 : 22;
    for (const id of ['bPing', 'bChat', 'bMic']) { const el = $(id); if (el && !el.classList.contains('hidden')) { put(id, tx, ty, ts); el.classList.add('mini'); tx += ts + 6; } } }
  const bw = Math.min(240, W * 0.24), bl = Math.max(W / 2 - bw / 2, x - s / 2 + 6); Object.assign($('bars').style, { width: bw + 'px', left: bl + 'px', transform: 'none' });
  // context buttons near the centre-right, out of the thumbs' way
  put('bGrab', W * 0.64, H * 0.56, u * 1.05); put('bEnter', W * 0.64, H * 0.56 - u * 1.25, u * 1.05); put('bRevive', W * 0.64, H * 0.56 - u * 1.25, u * 1.05);
  put('bShop', W * 0.5, H * 0.7, u); put('bPlant', W * 0.5, H * 0.66, u * 1.25);
  const mmEl = $('minimap'); Object.assign(mmEl.style, { width: mm + 'px', height: mm + 'px' });
  const wp = $('weapon'); Object.assign(wp.style, { right: mm + 22 + 'px', top: '42px', bottom: 'auto', left: 'auto', transform: 'scale(.85)', transformOrigin: 'top right' });
  const tp = $('teamPanel'); Object.assign(tp.style, { left: 18 + sz / 2 + f2 / 2 + 12 + 'px', top: '48px', width: Math.min(110, W * 0.14) + 'px' });
  placeStick();
}
addEventListener('resize', () => { autoLayout(); applyTouch(); });
addEventListener('orientationchange', () => setTimeout(() => { autoLayout(); applyTouch(); }, 300));
$('weapon').addEventListener('click', () => (isTouch ? cycleSlot() : startReload())); // phones: tap the weapon card to switch guns

// ================================================================ settings hooks, touch layout, AUTO FIRE, landscape
const settingsOpen = () => { const el = $('settings'); return !!el && !el.classList.contains('hidden'); };
const TOUCH_IDS = ['stick', 'bFire', 'bFire2', 'bAim', 'bJump', 'bReload', 'bSwap', 'bGrab', 'bEnter', 'bRevive', 'bMic', 'bChat', 'bPower', 'bHorn', 'bUp', 'bDown', 'bCrouch', 'bProne', 'bShop', 'bNade', 'bPing', 'bPlant', 'bHeal'];
function applyTouch() {
  autoLayout();
  touchEl.style.setProperty('--bs', S.btnSize); touchEl.style.setProperty('--bo', S.btnOpacity);
  for (const id of TOUCH_IDS) {
    const el = $(id), p = S.layout[id]; if (!el) continue;
    if (p) Object.assign(el.style, { left: p[0] * 100 + 'vw', top: p[1] * 100 + 'vh', right: 'auto', bottom: 'auto' });
  }
}
function editLayout() { // drag the touch buttons around, then SAVE
  touchEl.classList.remove('hidden'); touchEl.classList.add('editing');
  const bar = document.createElement('div'); bar.id = 'layoutBar';
  bar.innerHTML = '<span>✋ Drag the buttons where you like them</span><button id="lySave">SAVE</button><button id="lyReset" class="ghost">Reset</button>';
  document.body.appendChild(bar);
  let drag = null;
  const down = (e) => { const el = e.target.closest('.tb, #stick'); if (!el) return; e.preventDefault(); const r = el.getBoundingClientRect(); drag = { el, dx: e.clientX - r.left, dy: e.clientY - r.top }; el.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (!drag) return; const x = clamp(e.clientX - drag.dx, 0, innerWidth - 40), y = clamp(e.clientY - drag.dy, 0, innerHeight - 40); Object.assign(drag.el.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto' }); };
  const up = () => { if (drag) { const r = drag.el.getBoundingClientRect(); S.layout[drag.el.id] = [r.left / innerWidth, r.top / innerHeight]; } drag = null; };
  touchEl.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up);
  const finish = () => { touchEl.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); bar.remove(); touchEl.classList.remove('editing'); touchEl.classList.add('hidden'); applyTouch(); openSettings(false); };
  $('lySave').onclick = () => { saveSettings(); finish(); };
  $('lyReset').onclick = () => { S.layout = {}; saveSettings(); finish(); };
}
initSettings({
  applyTouch, editLayout,
  changed: (k) => { if (k === 'music' || k === 'sfx') { initAudio(); setVolume(k, S[k]); $(k === 'music' ? 'musicVol' : 'sfxVol').value = S[k]; } if (k === 'btnSize' || k === 'btnOpacity') applyTouch(); },
  closed: () => { if (state === 'playing' && usingMouse) lockPointer(); },
});
applyTouch();
$('viewBtn').textContent = S.tpp ? 'TPP' : 'FPP';
$('viewBtn').addEventListener('click', () => toggleView());
$('setBtn').addEventListener('click', () => { document.exitPointerLock?.(); openSettings(state === 'playing'); });
$('pauseSet').addEventListener('click', (e) => { e.stopPropagation(); openSettings(true); });
let autoT = 0, autoFiring = false;
function autoFire(dt) { // phones: AUTO FIRE shoots while the crosshair is on an enemy
  if (!S.autoFire || state !== 'playing' || !player.alive || player.downed || myVeh) { if (autoFiring) { autoFiring = false; input.fire = tState.fireIds.size > 0; } return; }
  if ((autoT -= dt) > 0) return;
  autoT = 0.1;
  camera.getWorldDirection(_dir); raycaster.set(camera.position, _dir); raycaster.far = player.slots[player.cur].def.range * 0.8;
  const h = raycaster.intersectObjects(hitTargets, false)[0];
  const on = !!(h && h.object.userData.av && h.object.userData.av.alive);
  if (on !== autoFiring) { autoFiring = on; input.fire = on || tState.fireIds.size > 0; }
}
function landscape() { // phones: fullscreen + lock to landscape like CoD Mobile
  if (!isTouch) return;
  const de = document.documentElement;
  (de.requestFullscreen ? de.requestFullscreen({ navigationUI: 'hide' }) : Promise.reject()).catch(() => {}).finally(() => screen.orientation?.lock?.('landscape').catch(() => {}));
}
// power voice lines: speech + big callout
const VOICE_LINES = {
  thunder: ['Thunder fire you!', 0.8, 0.95, 'THUNDER FIRE YOU...'], ogun: ['My body na iron!', 0.6, 0.9], juju: ['Juju don blind your eye!', 1.2, 1],
  otumokpo: ['Otumokpo don scatter your head!', 0.7, 0.85], mamaput: ['Mama Put say chop and recover!', 1.4, 1.05], agbero: ['Owo da! Clear road!', 1, 1.2],
};
let ttsVoice = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices(); if (!vs.length) return;
  for (const lang of ['en-NG', 'en-GB', 'en-ZA', 'en-US']) { ttsVoice = vs.find((v) => v.lang.replace('_', '-') === lang); if (ttsVoice) break; }
  ttsVoice ||= vs.find((v) => v.lang.startsWith('en')) || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.addEventListener?.('voiceschanged', pickVoice); }
let lastCall = 0;
function powerCall(cls) {
  const L = VOICE_LINES[cls]; if (!L) return;
  const el = $('callout'); el.textContent = L[3] || L[0].toUpperCase(); el.className = 'show ' + cls; clearTimeout(el._t); el._t = setTimeout(() => (el.className = ''), 1800);
  if (!('speechSynthesis' in window) || S.voice <= 0 || performance.now() - lastCall < 1200) return;
  lastCall = performance.now();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(L[0]); if (ttsVoice) u.voice = ttsVoice;
  u.pitch = L[1]; u.rate = L[2]; u.volume = S.voice; speechSynthesis.speak(u);
}

// ================================================================ Search & Destroy: sites, bomb, plant / defuse (hold E or 💣 button)
let siteMarks = [], bombMesh = null, planting = false, plantT = 0;
function buildSites(sites) {
  for (const st of sites) {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(5, 0.12, 6, 40), new THREE.MeshBasicMaterial({ color: 0xff3b3b })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.15; g.add(ring);
    const tag = nameTag(`💣 SITE ${st.n}`); tag.position.y = 4; tag.material.depthTest = false; tag.renderOrder = 997; g.add(tag);
    g.position.set(st.x, st.y, st.z); scene.add(g); siteMarks.push(g);
  }
}
function updateBomb(b) {
  if (b && !bombMesh) { bombMesh = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.3, 0.4), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xff0000, emissiveIntensity: 1 })); scene.add(bombMesh); }
  if (bombMesh) { bombMesh.visible = !!b; if (b) { bombMesh.position.set(b[0], b[1] + 0.15, b[2]); bombMesh.material.emissiveIntensity = Math.sin(performance.now() / 120) > 0 ? 1.5 : 0.2; } }
}
function canPlant() {
  if (!arena || !arena.sites || !player.alive) return false;
  const b = arenaScore && arenaScore.bomb;
  if (myTeam === 1) return !b && arena.sites.some((st) => Math.hypot(st.x - player.pos.x, st.z - player.pos.z) < 5);
  return !!b && Math.hypot(b[0] - player.pos.x, b[2] - player.pos.z) < 3;
}
function plantHold(on) { if (!arena || !arena.sites || !net) return; if (on && canPlant()) { planting = true; plantT = 0; net.send({ t: 'plant' }); } else if (!on && planting) { planting = false; net.send({ t: 'plantx' }); } }
function updatePlant(dt) {
  if (!arena || !arena.sites) return;
  const ok = canPlant(); $('bPlant').classList.toggle('hidden', !ok);
  if (planting && (!ok || player.moving)) plantHold(false);
  const bar = $('reviveBar');
  if (planting) { plantT += dt; bar.classList.remove('hidden'); $('reviveTxt').textContent = myTeam === 1 ? 'Planting bomb…' : 'Defusing…'; $('reviveFill').style.width = Math.min(100, plantT / (myTeam === 1 ? 3.5 : 5) * 100) + '%'; }
  else if (arena.sites) bar.classList.add('hidden');
  if (ok && !planting && !isTouch) { $('grabHint').textContent = `Hold ${K.grab.replace('Key', '')} to ${myTeam === 1 ? 'plant the bomb 💣' : 'defuse ✂️'}`; $('grabHint').classList.remove('hidden'); }
}

// ================================================================ gyro aiming (tilt the phone)
let gyroLast = 0, gyroAsked = false;
function askGyro() { // iPhone needs permission from a tap
  if (gyroAsked || S.gyro === 'off' || typeof DeviceMotionEvent === 'undefined' || !DeviceMotionEvent.requestPermission) return;
  gyroAsked = true; DeviceMotionEvent.requestPermission().catch(() => {});
}
addEventListener('devicemotion', (e) => {
  if (S.gyro === 'off' || state !== 'playing' || !player.alive || !isTouch) return;
  if (S.gyro === 'ads' && !player.ads) return;
  const r = e.rotationRate; if (!r || r.beta == null) return;
  const now = performance.now(), dt = Math.min(0.05, (now - (gyroLast || now)) / 1000); gyroLast = now; if (!dt) return;
  const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 90, sgn = ang === 270 || ang === -90 ? -1 : 1;
  const k = (Math.PI / 180) * S.gyroSens * (S.gyroInvert ? -1 : 1);
  player.yaw += sgn * r.beta * dt * k; player.pitch = clamp(player.pitch + sgn * r.gamma * dt * k * -1, -1.45, 1.45);
});

// ================================================================ graphics auto-tune (first visit): measure, then pick the smoothest preset
if (!S.autoTuned) {
  let frames = 0, t0 = 0;
  const probe = (t) => { if (!t0) t0 = t; frames++; if (t - t0 < 4000) return requestAnimationFrame(probe);
    const fps = frames / ((t - t0) / 1000); S.autoTuned = true;
    const want = fps < 28 ? 'low' : fps < 45 ? (isTouch ? 'low' : 'medium') : S.preset;
    if (want !== S.preset && !document.hidden) { S.preset = want; Object.assign(S, { low: { res: 0.75, shadows: 'off', view: 0.7, bloom: false, ao: false }, medium: { res: 0.9, shadows: 'low', view: 0.9, bloom: true, ao: false } }[want] || {}); $('tip').textContent = `⚙ Graphics set to ${want.toUpperCase()} for smooth play on this device (${Math.round(fps)} FPS). Change it in Settings.`; }
    saveSettings(); };
  setTimeout(() => requestAnimationFrame(probe), 2500);
}

// ================================================================ heal with a carried Agbo (H / ➕)
let healT = 0;
function useMed() {
  if (!net || state !== 'playing' || !player.alive || player.downed || healT > 0) return;
  if (!(player.meds > 0)) { toast('No Agbo — find 🌿 or buy from Aboki', 'red', 1.2); sfx('empty'); return; }
  if (player.hp >= 100) { toast('Your health full already 💪', '', 1); return; }
  player.meds--; healT = 1.5; net.send({ t: 'heal' }); sfx('heal');
}

// ================================================================ team pings 📍
function sendPing() {
  if (!net || state !== 'playing' || !player.alive) return;
  camera.getWorldDirection(_dir); raycaster.set(camera.position, _dir); raycaster.far = 250;
  const hit = raycaster.intersectObjects(hitTargets, false)[0];
  const enemy = !!(hit && hit.object.userData.av), p = hit ? hit.point : camera.position.clone().addScaledVector(_dir, 60);
  net.send({ t: 'ping', x: r2(p.x), y: r2(p.y), z: r2(p.z), k: enemy ? 'enemy' : 'go' });
}
const pingGeo = new THREE.ConeGeometry(0.5, 1.4, 4);
function showPing(m) {
  teamPings.push({ x: m.x, z: m.z, t: 6 });
  const mk = new THREE.Group(), col = m.k === 'enemy' ? 0xff4040 : 0x3d9bff;
  const c = new THREE.Mesh(pingGeo, new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.9 })); c.rotation.x = Math.PI; c.renderOrder = 998; mk.add(c);
  const tag = nameTag(`${m.k === 'enemy' ? '🎯' : '📍'} ${m.n}`); tag.position.y = 1.2; tag.material.depthTest = false; mk.add(tag);
  mk.position.set(m.x, m.y + 2.2, m.z); scene.add(mk);
  const t0 = performance.now(); const bob = () => { const k = (performance.now() - t0) / 1000; c.position.y = Math.sin(k * 4) * 0.2; if (k < 6) requestAnimationFrame(bob); else scene.remove(mk); }; bob();
  beep(m.k === 'enemy' ? 1100 : 760, 0.07, 0.1, 'sine');
  if (m.id !== myId) toast(`${m.k === 'enemy' ? '🎯' : '📍'} ${m.n} ${m.k === 'enemy' ? 'spotted enemy!' : 'pinged a spot'}`, 'blue', 1.4);
}

// ================================================================ grenades + molotovs
// Hold = aim (arc preview) and cook the frag; release = throw. Frags explode 3.2 s after the pin is pulled.
let nadeHold = null; // { k, t0 }
const arcLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.4, gapSize: 0.25, transparent: true, opacity: 0.85, depthTest: false }));
arcLine.renderOrder = 997; arcLine.frustumCulled = false; arcLine.visible = false; scene.add(arcLine);
const landRing = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.75, 24), new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: 0.8, depthTest: false, side: THREE.DoubleSide }));
landRing.rotation.x = -Math.PI / 2; landRing.renderOrder = 998; landRing.visible = false; scene.add(landRing);
function nadeStart(k) {
  if (!net || state !== 'playing' || !player.alive || player.downed || myVeh || !player.landed || nadeHold) return;
  if (!(player.nades?.[k] > 0)) { toast(`No ${THROWABLES[k].name} — find or buy one`, 'red', 1); sfx('empty'); return; }
  nadeHold = { k, t0: performance.now() }; if (k === 'frag') beep(1400, 0.05, 0.12, 'square'); // pin pulled
}
function nadeAim() { // direction + start point like the server uses
  camera.getWorldDirection(_dir);
  const p0 = { x: player.pos.x - Math.sin(player.yaw) * 0.4, y: player.pos.y + 1.55, z: player.pos.z - Math.cos(player.yaw) * 0.4 };
  return { p0, d: { x: _dir.x, y: _dir.y, z: _dir.z }, v: { x: _dir.x * THROW_SPEED, y: _dir.y * THROW_SPEED + 3.5, z: _dir.z * THROW_SPEED } };
}
function updateNadePreview() {
  if (!nadeHold) { arcLine.visible = landRing.visible = false; return; }
  const T = THROWABLES[nadeHold.k], cook = (performance.now() - nadeHold.t0) / 1000;
  if (nadeHold.k === 'frag' && cook >= T.fuse) { toast('💥 You held it too long!', 'red', 1.5); return nadeRelease(); } // cooked in hand
  const a = nadeAim(), pts = throwPath(a.p0, a.v, nadeHold.k === 'frag' ? Math.max(0.3, T.fuse - cook) : 3, !!T.impact);
  arcLine.geometry.dispose(); arcLine.geometry = new THREE.BufferGeometry().setFromPoints(pts.filter((_, i) => i % 2 === 0).map((p) => new THREE.Vector3(p[0], p[1], p[2]))); arcLine.computeLineDistances(); arcLine.visible = true;
  const e = pts[pts.length - 1]; landRing.position.set(e[0], e[1] + 0.05, e[2]); landRing.visible = true;
  if (nadeHold.k === 'frag') { const left = T.fuse - cook; landRing.material.color.setHex(left < 1 ? 0xff2020 : 0xffb040); }
}
function nadeRelease() {
  if (!nadeHold) return;
  const k = nadeHold.k, cook = (performance.now() - nadeHold.t0) / 1000; nadeHold = null; arcLine.visible = landRing.visible = false;
  if (!(player.nades?.[k] > 0) || !player.alive) return;
  const a = nadeAim(); player.nades[k]--;
  net.send({ t: 'throw', k, dx: r2(a.d.x), dy: r2(a.d.y), dz: r2(a.d.z), cook: r2(cook) }); sfx('whoosh'); vmKick = 1.4;
}
function throwNade(k) { nadeStart(k); nadeRelease(); } // instant throw (old behaviour, used by quick taps elsewhere)
const nadeGeo = new THREE.SphereGeometry(0.14, 8, 6);
function throwArc(m) { // the grenade follows the exact same physics path as on the server (bounces + rolls)
  const mesh = new THREE.Mesh(nadeGeo, std(m.n === 'frag' ? 0x3b4a2a : 0x6b8f3a)); mesh.castShadow = HQ; scene.add(mesh);
  if (!m.p) { scene.remove(mesh); return; }
  const pts = throwPath({ x: m.p[0], y: m.p[1], z: m.p[2] }, { x: m.v[0], y: m.v[1], z: m.v[2] }, m.dur, !!m.imp), t0 = performance.now();
  let lastBounce = -1;
  const step = () => {
    const i = Math.min(pts.length - 1, Math.floor((performance.now() - t0) / 1000 * 30)), p = pts[i];
    mesh.position.set(p[0], p[1], p[2]); mesh.rotation.x += 0.3; mesh.rotation.z += 0.2;
    if (i > 0 && pts[i - 1][1] > p[1] && i + 1 < pts.length && pts[i + 1][1] > p[1] && i !== lastBounce) { lastBounce = i; if (Math.hypot(p[0] - camera.position.x, p[2] - camera.position.z) < 30) beep(220, 0.03, 0.08, 'triangle'); } // clink
    if (i < pts.length - 1) requestAnimationFrame(step); else setTimeout(() => scene.remove(mesh), 80);
  };
  step();
}
function burnFx(x, y, z, d) { let n = 0; const iv = setInterval(() => { for (let i = 0; i < 3; i++) puff(new THREE.Vector3(x + rnd(-3, 3), y + rnd(0.1, 1.2), z + rnd(-3, 3)), pick([0xff7b00, 0xffb703, 0xe63946]), 1.4); if (++n > d * 7) clearInterval(iv); }, 140); }

// ================================================================ Aboki kiosks + shop
let nearAboki = null;
function buildKiosks() {
  const table = new THREE.BoxGeometry(1.8, 0.9, 0.9), pole = new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), umb = new THREE.ConeGeometry(1.6, 0.6, 8, 1, true);
  const wood = std(0x8b5a2b), cols = [0xffb703, 0x008751, 0xe63946, 0x3a86ff];
  ABOKI_SPOTS.forEach((a, i) => {
    const g = new THREE.Group(), y = groundHeight(a.x, a.z, 80);
    const t = new THREE.Mesh(table, wood); t.position.y = 0.45; t.castShadow = HQ;
    const p = new THREE.Mesh(pole, std(0x333333)); p.position.y = 1.2;
    const u = new THREE.Mesh(umb, std(cols[i % cols.length], { side: THREE.DoubleSide })); u.position.y = 2.5;
    g.add(t, p, u, nameTag('🛒 ABOKI'));
    g.children[3].position.y = 3.1;
    g.position.set(a.x, y, a.z); scene.add(g);
  });
}
try { buildKiosks(); } catch (err) { console.warn('kiosks', err); }
function openShop() {
  if (!nearAboki || state !== 'playing') return;
  document.exitPointerLock?.();
  let el = $('shop');
  if (!el) { el = document.createElement('div'); el.id = 'shop'; el.className = 'overlay'; document.body.appendChild(el);
    el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (e.target === el || (b && b.dataset.close)) { el.classList.add('hidden'); if (usingMouse) lockPointer(); } else if (b && b.dataset.buy) net.send({ t: 'buy', item: b.dataset.buy }); }); }
  el.innerHTML = `<div class="card shopcard"><h2>🛒 ABOKI</h2><p class="note">"Oga, wetin you wan buy?" • You get <b>₦${player.cash || 0}</b></p><div class="shopgrid">${Object.entries(SHOP).map(([k, it]) => `<button data-buy="${k}" ${(player.cash || 0) < it.price ? 'class="poor"' : ''}><b>${it.name}</b><span>₦${it.price}</span></button>`).join('')}</div><button class="ghost" data-close="1">Close</button></div>`;
  el.classList.remove('hidden');
}

// battle pass: 30 tiers from account XP (cosmetic rewards: titles, weapon skins, calling cards)
function passTier() { return me ? PASS.filter((p) => me.xp >= p.xp).length : 0; }
function renderPass() {
  const tier = passTier(), nxt = PASS[tier];
  $('passHead').innerHTML = me ? `<b>TIER ${tier} / ${PASS.length}</b> • ${me.xp} XP${nxt ? ` • next tier at ${nxt.xp} XP` : ' • MAXED 👑'}` : 'Log in and play online to earn XP and unlock tiers.';
  $('passTrack').innerHTML = PASS.map((p) => { const got = p.tier <= tier, eq = (p.type === 'skin' && S.skin === p.tier) || (p.type === 'title' && S.title === p.tier) || (p.type === 'card' && S.card === p.tier);
    return `<button class="tierc ${got ? 'got' : ''} ${eq ? 'eq' : ''}" data-tier="${p.tier}"><small>${p.tier}</small><span>${p.type === 'skin' ? `<i style="background:#${p.value.toString(16).padStart(6, '0')}"></i>` : p.type === 'title' ? '🏷️' : '🖼️'}</span><b>${p.name}</b><em>${got ? (eq ? 'EQUIPPED' : 'tap to equip') : '🔒 ' + p.xp + ' XP'}</em></button>`; }).join('');
}
$('passTrack').addEventListener('click', (e) => { const b = e.target.closest('[data-tier]'); if (!b) return; const p = PASS[+b.dataset.tier - 1]; if (p.tier > passTier()) { $('tip').textContent = `Earn ${p.xp} XP to unlock ${p.name}`; return; } const k = p.type; S[k] = S[k] === p.tier ? 0 : p.tier; saveSettings(); renderPass(); showProfile(me); });
renderPass();
// outfits unlocked by level
const outfitOk = (i) => !!OUTFITS[i] && OUTFITS[i].lvl <= (me ? me.level : 1);
function renderOutfits() {
  $('outfitRow').innerHTML = OUTFITS.map((o, i) => `<button data-outfit="${i}" class="${S.outfit === i ? 'on' : ''} ${outfitOk(i) ? '' : 'locked'}" title="${outfitOk(i) ? o.name : 'Unlocks at level ' + o.lvl}"><i style="background:#${o.tint.toString(16).padStart(6, '0')}"></i>${o.name}${outfitOk(i) ? '' : ` 🔒${o.lvl}`}</button>`).join('');
}
$('outfitRow').addEventListener('click', (e) => { const b = e.target.closest('[data-outfit]'); if (!b) return; const i = +b.dataset.outfit; if (!outfitOk(i)) { $('tip').textContent = `Reach level ${OUTFITS[i].lvl} to unlock ${OUTFITS[i].name}`; return; } S.outfit = i; saveSettings(); renderOutfits(); });
renderOutfits();
async function loadBoard() {
  $('rankHead').innerHTML = me && me.rank ? `Your rank: <b>${me.rank.icon} ${me.rank.name}</b> — ${me.sr} SR. Win and place high in online matches to climb.` : 'Log in and play online to get a rank.';
  try { const j = await (await fetch('/api/leaderboard')).json();
    $('board').innerHTML = j.top.length ? j.top.map((u, i) => `<div class="it${me && u.name === me.name ? ' meRow' : ''}"><small>#${i + 1}</small><b>${esc(u.name)}</b><span>${u.rank.icon} ${u.sr}</span><span class="st">Lv${u.level} • ${u.wins}W</span></div>`).join('') : '<p class="note">No ranked players yet — be the first!</p>';
  } catch { $('board').innerHTML = '<p class="note">Leaderboard needs the online server.</p>'; }
}
// menu tabs (PLAY / LOADOUT)
for (const b of document.querySelectorAll('[data-nav]')) b.addEventListener('click', () => {
  for (const x of document.querySelectorAll('[data-nav]')) x.classList.toggle('on', x === b);
  for (const t of document.querySelectorAll('.mtab')) t.classList.toggle('hidden', t.dataset.tab !== b.dataset.nav);
  if (b.dataset.nav === 'rank') loadBoard();
});

// ================================================================ armory: the gun collection
function openArmory() {
  let el = $('armory');
  if (!el) { el = document.createElement('div'); el.id = 'armory'; el.className = 'overlay'; document.body.appendChild(el); el.addEventListener('click', (e) => { if (e.target === el || e.target.dataset.close) el.classList.add('hidden'); }); }
  const bar = (v, max) => `<i><b style="width:${Math.round(clamp(v / max, 0.04, 1) * 100)}%"></b></i>`;
  const groups = Object.entries(WEAPON_CATS).map(([cat, title]) => {
    const list = Object.values(WEAPONS).filter((w) => w.cat === cat);
    return `<h3>${title}</h3><div class="guns">${list.map((w) => `<div class="gun"><div class="gtop"><span class="gdot" style="background:#${(w.color || 0x888888).toString(16).padStart(6, '0')}"></span><b>${w.name}</b></div>
      <div class="gst"><span>Damage</span>${bar(w.dmg * w.pellets, 130)}<span>Fire rate</span>${bar(1 / w.rate, 16)}<span>Range</span>${bar(w.range, 420)}</div>
      <small>${w.melee ? 'Melee • no ammo' : w.splash ? `Explosive • ${w.mag} rocket` : `Mag ${w.mag} • ${w.pellets > 1 ? w.pellets + ' pellets' : 'reload ' + w.reload + 's'}`}</small></div>`).join('')}</div>`;
  }).join('');
  el.innerHTML = `<div class="card armory"><h2>🔫 ARMORY</h2><p class="note">Every weapon you fit find on Eko Island. Look for the coloured light beams, or buy from an Aboki.</p>${groups}<button class="big" data-close="1">CLOSE</button></div>`;
  el.classList.remove('hidden');
}
$('armoryBtn').addEventListener('click', openArmory);

// ================================================================ no sound when the tab is hidden or the app is minimised
function onVisibility() {
  const hidden = document.hidden;
  setBackground(hidden);
  if (voice) voice.setMuted(hidden);
  if (hidden && 'speechSynthesis' in window) speechSynthesis.cancel();
}
document.addEventListener('visibilitychange', onVisibility);
addEventListener('pagehide', () => setBackground(true));
addEventListener('pageshow', () => { if (!document.hidden) setBackground(false); });

// ================================================================ main loop
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (S.fps && now - last < 1000 / S.fps - 2) return;
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  const unlocked = state === 'playing' && usingMouse && !locked && !lockFailed && !isTouch && player.alive;
  $('pause').classList.toggle('hidden', !unlocked);
  tick(dt, now, (unlocked || settingsOpen()) && mode === 'local');
  renderFrame();
}
function tick(dt, now, paused = false) {
  const t = now / 1000;
  autoFire(dt); aimAssist(dt); updateNadePreview(); if (state === 'playing') updatePlant(dt);
  if (state === 'playing' || state === 'over') {
    if (mode === 'local' && !paused && localMatch.state === 'playing') {
      localAcc += dt;
      while (localAcc >= 1 / 15) { localAcc -= 1 / 15; localMatch.tick(1 / 15); }
    }
    if (state === 'playing' && !paused) {
      if (player.alive) { updatePlayer(dt); if (arena) { const d = Math.hypot(player.pos.x, player.pos.z); if (d > arena.r) { player.pos.x *= arena.r / d; player.pos.z *= arena.r / d; } } }
      else if (killcam && killcam.t > 0) killCamera(dt);
      else spectateCamera(dt);
    }
    updateVehicles(dt, t);
    camera.updateMatrixWorld(); _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _frustum.setFromProjectionMatrix(_pv);
    for (const a of avatars.values()) {
      a.update(dt);
      if (a.model && a.deadT <= 12) { // draw only characters that are on screen and not too far
        _sph.center.copy(a.root.position); _sph.center.y += 1;
        const d = a.root.position.distanceTo(camera.position);
        a.root.visible = !a.hideInVeh && !(a.invis && !a.mate && d > 4) && d < (HQ ? 230 : 120) * S.view && _frustum.intersectsSphere(_sph);
        if (a.speedy && a.root.visible && Math.random() < dt * 12) puff(a.root.position.clone().setY(a.root.position.y + 0.2), 0xc9a27a, 0.6);
        const sh = HQ && d < 45; if (a.castsShadow !== sh) { a.castsShadow = sh; a.model.traverse((o) => { if (o.isMesh) o.castShadow = sh; }); }
      } else if (a.hideInVeh) a.root.visible = false;
    }
    zoneMesh.position.set(zone.cx, 0, zone.cz); zoneMesh.scale.set(Math.max(zone.r, 0.1), 1, Math.max(zone.r, 0.1));
    for (const it of loot.values()) { it.m.rotation.y = t * 1.5; it.m.position.y = 0.55 + Math.sin(t * 2 + it.pos.x) * 0.12; }
    if (HQ) { sun.target.position.copy(player.pos); sun.position.copy(player.pos).addScaledVector(SUN_DIR, 200); }
    updateHUD(dt); drawMinimap(dt);
  } else { // slow cinematic flyover behind the menu
    camera.position.set(Math.sin(t * 0.04) * 110, 45 + Math.sin(t * 0.1) * 10, Math.cos(t * 0.04) * 110);
    camera.lookAt(0, 8, 0);
  }
  updateNPCs(dt, t);
  waterNormal.offset.set(t * 0.02, t * 0.012); creekNormal.offset.set(t * 0.015, -t * 0.01);
  for (const c of clouds) { c.position.x += dt * c.userData.v; if (c.position.x > 1100) c.position.x = -1100; }
  if (muzzleLight) muzzleLight.intensity *= Math.pow(0.0001, dt);
  updatePowerFx(dt);
  updateEffects(dt);
}
requestAnimationFrame(frame);

// test hook: open with ?debug
if (location.search.includes('debug')) {
  window.__af = {
    player, vm, camera, mkWeapon, buildVM, switchTo, avatars, zone, input, loot, onMsg, VEH, npcs, keys, enterOrExit,
    get match() { return localMatch; }, get myVeh() { return myVeh; }, get mySeat() { return mySeat; },
    step(seconds) { let t = performance.now(); for (let s = 0; s < seconds; s += 1 / 30) { t += 33; tick(1 / 30, t); } renderFrame(); },
    renderMs() { const s = performance.now(); for (let i = 0; i < 10; i++) renderFrame(); return (performance.now() - s) / 10; },
    state: () => ({ state, mode, gameMode, myId, myTeam, alive: aliveCount, teams: teamsAlive, kills: player.kills, hp: player.hp, landed: player.landed, inVeh: myVeh ? myVeh.type + '#' + mySeat : null, zone: zoneText(), calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
  };
}
