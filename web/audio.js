// AUTO FIRE — all sound is generated live in the browser (no audio files to download = less data).
// Music: an original Afrobeats / Amapiano-style groove (log drum, shakers, claps, plucks).
let ctx = null, master, musicBus, sfxBus, noiseBuf;
const vol = { music: +(localStorage.getItem('af_music') ?? 0.6), sfx: +(localStorage.getItem('af_sfx') ?? 0.8) };

let bgPaused = false;
// silence everything while the tab is hidden / the app is minimised
export function setBackground(hidden) { bgPaused = hidden; if (!ctx) return; if (hidden) ctx.suspend(); else ctx.resume(); }
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended' && !bgPaused) ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  musicBus = ctx.createGain(); musicBus.gain.value = vol.music * 0.5; musicBus.connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = vol.sfx; sfxBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function setVolume(kind, v) {
  vol[kind] = v; localStorage.setItem('af_' + kind, v);
  if (!ctx) return;
  if (kind === 'music') musicBus.gain.setTargetAtTime(v * 0.5 * musicDuck, ctx.currentTime, 0.1);
  else sfxBus.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
}
export const getVolume = (kind) => vol[kind];
let muted = false;
export function toggleMute() { muted = !muted; if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.05); return muted; }

// ---------------------------------------------------------------- building blocks
function noise(t, dur, { type = 'lowpass', freq = 2000, endFreq = null, q = 0.7, gain = 1, bus = sfxBus, attack = 0.002 } = {}) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (endFreq) f.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(bus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
function tone(t, dur, { type = 'sine', freq = 440, endFreq = null, gain = 0.3, bus = sfxBus, attack = 0.005, filter = null } = {}) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (filter) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filter; node.connect(f); node = f; }
  node.connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}

// ---------------------------------------------------------------- weapons + UI sounds
const GUN = { pistol: [2600, 0.16, 0.9], smg: [3400, 0.11, 0.75], rifle: [2000, 0.2, 1], shotgun: [1200, 0.42, 1.2], sniper: [900, 0.7, 1.3] };
Object.assign(GUN, { deagle: [1800, 0.22, 1.1], uzi: [3800, 0.09, 0.65], dbarrel: [1000, 0.5, 1.35], m4: [2300, 0.17, 0.95], lmg: [1700, 0.22, 1.05], dmr: [1200, 0.45, 1.2], rpg: [500, 0.9, 1.5] });
export function playShot(kind, v = 1) {
  if (!ctx || v < 0.02) return;
  const [freq, dur, punch] = GUN[kind] || GUN.pistol, t = ctx.currentTime;
  noise(t, dur, { freq, endFreq: 180, gain: v * 0.9 });
  noise(t, 0.03, { type: 'highpass', freq: 3000, gain: v * 0.5 }); // crack
  tone(t, 0.16, { freq: 150 * punch, endFreq: 40, gain: v * 0.8 }); // thump
  if (kind === 'sniper' || kind === 'shotgun') noise(t + 0.05, 0.9, { freq: 600, endFreq: 120, gain: v * 0.25, attack: 0.05 }); // echo off buildings
}
export function beep(freq, dur = 0.06, v = 0.2, type = 'square', delay = 0) {
  if (!ctx) return;
  tone(ctx.currentTime + delay, dur, { type, freq, gain: v });
}
export function sfx(name, v = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  switch (name) {
    case 'hit': tone(t, 0.05, { type: 'square', freq: 1100, gain: 0.12 * v }); break;
    case 'kill': tone(t, 0.08, { type: 'square', freq: 700, gain: 0.18 }); tone(t + 0.08, 0.16, { type: 'square', freq: 1250, gain: 0.18 }); break;
    case 'reload': noise(t, 0.05, { type: 'bandpass', freq: 2500, q: 4, gain: 0.4 }); noise(t + 0.35, 0.05, { type: 'bandpass', freq: 1800, q: 4, gain: 0.4 }); noise(t + 0.55, 0.08, { type: 'bandpass', freq: 3200, q: 6, gain: 0.5 }); break;
    case 'empty': noise(t, 0.03, { type: 'bandpass', freq: 3000, q: 8, gain: 0.3 }); break;
    case 'pickup': tone(t, 0.07, { freq: 660, gain: 0.15 }); tone(t + 0.06, 0.1, { freq: 990, gain: 0.15 }); break;
    case 'heal': tone(t, 0.12, { freq: 523, gain: 0.12 }); tone(t + 0.1, 0.12, { freq: 659, gain: 0.12 }); tone(t + 0.2, 0.2, { freq: 784, gain: 0.12 }); break;
    case 'armor': noise(t, 0.25, { type: 'bandpass', freq: 900, q: 1, gain: 0.3 }); tone(t, 0.12, { freq: 330, gain: 0.12 }); break;
    case 'step': noise(t, 0.06, { freq: 700 + Math.random() * 300, endFreq: 150, gain: 0.12 * v }); break;
    case 'land': noise(t, 0.25, { freq: 500, endFreq: 80, gain: 0.5 }); tone(t, 0.2, { freq: 90, endFreq: 40, gain: 0.4 }); break;
    case 'jump': noise(t, 0.08, { freq: 900, endFreq: 300, gain: 0.12 }); break;
    case 'zone': tone(t, 0.6, { type: 'sawtooth', freq: 220, endFreq: 440, gain: 0.08, filter: 1500 }); tone(t + 0.3, 0.6, { type: 'sawtooth', freq: 220, endFreq: 440, gain: 0.08, filter: 1500 }); break;
    case 'door': noise(t, 0.12, { type: 'bandpass', freq: 400, q: 2, gain: 0.5 }); tone(t + 0.08, 0.1, { freq: 120, endFreq: 70, gain: 0.3 }); break;
    case 'horn': // danfo "pam pam!"
      for (const dt of [0, 0.22]) { tone(t + dt, 0.18, { type: 'sawtooth', freq: 415, gain: 0.12, filter: 2200 }); tone(t + dt, 0.18, { type: 'sawtooth', freq: 523, gain: 0.1, filter: 2200 }); }
      break;
    case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.14, 0.35, { type: 'triangle', freq: f, gain: 0.2 })); break;
    case 'lose': [392, 330, 262].forEach((f, i) => tone(t + i * 0.2, 0.4, { type: 'triangle', freq: f, gain: 0.18 })); break;
    case 'crowd': for (let i = 0; i < 4; i++) noise(t + i * 0.12, 0.25, { type: 'bandpass', freq: 500 + Math.random() * 900, q: 3, gain: 0.05 * v, attack: 0.05 }); break;
    case 'shout': tone(t, 0.18, { type: 'sawtooth', freq: 260 + Math.random() * 80, endFreq: 200, gain: 0.05 * v, filter: 1200 }); tone(t + 0.2, 0.25, { type: 'sawtooth', freq: 300 + Math.random() * 60, endFreq: 230, gain: 0.05 * v, filter: 1200 }); break;
    case 'thunder': // crack + long rumble
      noise(t, 0.12, { type: 'highpass', freq: 2500, gain: 1.0 * v });
      noise(t + 0.02, 2.4, { freq: 400, endFreq: 40, gain: 1.2 * v, attack: 0.02 });
      tone(t, 1.2, { freq: 70, endFreq: 28, gain: 0.9 * v });
      break;
    case 'rumble': noise(t, 0.9, { freq: 200, endFreq: 60, gain: 0.35 * v, attack: 0.3 }); break;
    case 'clang': for (const f of [880, 1320, 1760]) tone(t, 0.6, { type: 'triangle', freq: f, gain: 0.08 * v }); break;
    case 'whoosh': noise(t, 0.5, { type: 'bandpass', freq: 600, endFreq: 3000, q: 1.5, gain: 0.4 * v, attack: 0.1 }); break;
    case 'eerie': tone(t, 1.2, { type: 'sine', freq: 330, endFreq: 220, gain: 0.12 * v }); tone(t + 0.05, 1.2, { type: 'sine', freq: 349, endFreq: 233, gain: 0.1 * v }); noise(t, 0.8, { type: 'bandpass', freq: 900, q: 6, gain: 0.15 * v, attack: 0.2 }); break;
    case 'dash': noise(t, 0.3, { type: 'bandpass', freq: 1200, endFreq: 300, q: 1, gain: 0.3 * v }); tone(t, 0.15, { type: 'sawtooth', freq: 330, endFreq: 520, gain: 0.08 * v, filter: 2000 }); break;
    case 'carhorn': tone(t, 0.25, { type: 'square', freq: 380 + Math.random() * 120, gain: 0.03 * v, filter: 1500 }); break;
  }
}

// ---------------------------------------------------------------- looping sounds (engines, rotors, wind)
const loops = new Map();
function makeLoop(kind) {
  const g = ctx.createGain(); g.gain.value = 0; g.connect(sfxBus);
  const parts = { g };
  if (kind === 'wind' || kind === 'rotor' || kind === 'boat') {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = kind === 'wind' ? 'bandpass' : 'lowpass'; f.frequency.value = kind === 'wind' ? 700 : 400; f.Q.value = 0.8;
    const am = ctx.createGain(); am.gain.value = 1;
    s.connect(f).connect(am).connect(g); s.start();
    if (kind === 'rotor') { // "whop whop" chop
      const lfo = ctx.createOscillator(); lfo.frequency.value = 9; const lg = ctx.createGain(); lg.gain.value = 0.8;
      lfo.connect(lg).connect(am.gain); lfo.start(); parts.lfo = lfo;
    }
    parts.f = f;
  }
  if (kind === 'engine' || kind === 'boat') {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 50;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
    const og = ctx.createGain(); og.gain.value = kind === 'boat' ? 0.5 : 0.9;
    o.connect(f).connect(og).connect(g); o.start(); parts.o = o; parts.of = f;
  }
  loops.set(kind, parts);
  return parts;
}
// level 0..1 sets volume; speed 0..1 changes the pitch
export function setLoop(kind, level, speed = 0) {
  if (!ctx) return;
  const p = loops.get(kind) || (level > 0 ? makeLoop(kind) : null);
  if (!p) return;
  const t = ctx.currentTime;
  p.g.gain.setTargetAtTime(level * (kind === 'wind' ? 0.25 : 0.22), t, 0.1);
  if (p.o) { p.o.frequency.setTargetAtTime(kind === 'boat' ? 70 + speed * 140 : 45 + speed * 90, t, 0.1); p.of.frequency.setTargetAtTime(400 + speed * 1200, t, 0.1); }
  if (p.lfo) p.lfo.frequency.setTargetAtTime(7 + speed * 6, t, 0.2);
  if (p.f && kind === 'wind') p.f.frequency.setTargetAtTime(500 + speed * 900, t, 0.2);
}
export function stopLoops() { for (const k of loops.keys()) setLoop(k, 0); }

// ---------------------------------------------------------------- music: original Afro groove
// A minor-ish progression: Am - F - C - G, 108 BPM, 16th-note grid.
const BPM = 108, STEP = 60 / BPM / 4;
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
const BASS = [45, 41, 36, 43];
const LOG = [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0];   // amapiano log drum rhythm
const KICK = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];  // four on the floor
const CLAP = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1];
const SHAKE = [1, 0.4, 0.7, 0.4, 1, 0.4, 0.7, 0.5, 1, 0.4, 0.7, 0.4, 1, 0.5, 0.8, 0.6];
const PLUCK = [0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1];
const MEL = [76, 74, 72, 74, 76, 79, 76, 74, 72, 69, 72, 74, 76, 74, 72, 69];
const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
let musicOn = false, nextT = 0, step = 0, timer = null, musicDuck = 1, intensity = 1, style = 'afro';
export function setMusicStyle(st) { style = st; }
// menu: Afrobeats (syncopated kick, agogo bell, highlife guitar). match: low tension bed.
const AKICK = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0], BELL = [1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 0];
const GTR = [0, 2, 1, 2, 0, 1, 2, 1, 0, 2, 1, 2, 1, 0, 2, 1];
function afroStep(s, t, M) {
  const bar = Math.floor(s / 16) % 4, i = s % 16, chord = [[62, 66, 69], [59, 62, 66], [55, 59, 62], [57, 61, 64]][bar];
  if (AKICK[i]) tone(t, 0.28, { freq: 110, endFreq: 45, gain: 0.85, ...M });
  if (i === 4 || i === 12) noise(t, 0.14, { type: 'bandpass', freq: 2200, q: 0.9, gain: 0.4, ...M });
  if (BELL[i]) tone(t, 0.09, { type: 'triangle', freq: i % 4 === 0 ? 1320 : 990, gain: 0.07, ...M });
  noise(t, 0.04, { type: 'highpass', freq: 8000, gain: 0.12 * SHAKE[i], ...M });
  if (i % 2 === 0 || i === 7 || i === 15) tone(t, 0.18, { type: 'square', freq: midi(chord[GTR[i]] + 12), gain: 0.035, filter: 2400, ...M });
  if (i === 0 || i === 6 || i === 10) tone(t, 0.4, { type: 'triangle', freq: midi(chord[0] - 24), gain: 0.5, filter: 700, ...M });
}
function tensionStep(s, t, M) {
  const i = s % 16, bar = Math.floor(s / 16) % 4;
  if (i === 0) tone(t, STEP * 16, { type: 'sawtooth', freq: midi([38, 38, 36, 41][bar]), gain: 0.07, filter: 260, attack: 0.6, ...M });
  if (i === 0 || i === 3) tone(t, 0.25, { freq: 70, endFreq: 40, gain: 0.5, ...M }); // heartbeat
  if (i % 4 === 2) noise(t, 0.03, { type: 'highpass', freq: 9000, gain: 0.06, ...M });
}
export function sting(win) { // victory / defeat sting
  if (!ctx) return;
  const t = ctx.currentTime + 0.05, M = { bus: sfxBus };
  const notes = win ? [67, 71, 74, 79, 83] : [62, 61, 58, 55];
  notes.forEach((n, k) => tone(t + k * 0.13, win && k === notes.length - 1 ? 0.9 : 0.3, { type: 'triangle', freq: midi(n), gain: 0.22, ...M }));
}
function scheduleStep(s, t) {
  if (style === 'afro') return afroStep(s, t, { bus: musicBus });
  if (style === 'tension') return tensionStep(s, t, { bus: musicBus });
  const bar = Math.floor(s / 16) % 4, i = s % 16, chord = CHORDS[bar], M = { bus: musicBus };
  if (KICK[i]) tone(t, 0.32, { freq: 120, endFreq: 42, gain: 0.9, ...M });
  if (CLAP[i] && intensity > 0.3) noise(t, 0.16, { type: 'bandpass', freq: 1600, q: 1.2, gain: 0.45, ...M });
  noise(t, 0.05, { type: 'highpass', freq: 7000, gain: 0.18 * SHAKE[i], ...M });
  if (LOG[i]) { const n = BASS[bar] + (i === 10 ? 7 : i === 12 ? 12 : 0); tone(t, 0.45, { type: 'triangle', freq: midi(n), endFreq: midi(n) * 0.75, gain: 0.55, filter: 900, ...M }); tone(t, 0.35, { freq: midi(n - 12), gain: 0.5, ...M }); }
  if (PLUCK[i] && intensity > 0.5) for (const n of chord) tone(t, 0.22, { type: 'square', freq: midi(n), gain: 0.05, filter: 1800, ...M });
  if (intensity > 0.8 && (s >> 4) % 8 >= 4 && i % 2 === 0) { const n = MEL[(i + bar * 3) % 16]; if ((i + bar) % 3 !== 2) tone(t, 0.25, { freq: midi(n), gain: 0.12, attack: 0.002, ...M }); } // marimba-ish lead
  if (i === 0 && bar === 0 && (s >> 4) % 8 === 0) noise(t, 1.6, { type: 'highpass', freq: 5000, gain: 0.08, attack: 0.02, ...M }); // cymbal swell
}
export function startMusic(level = 1) {
  if (!ctx) return;
  intensity = level;
  if (musicOn) return;
  musicOn = true; nextT = ctx.currentTime + 0.1; step = 0;
  timer = setInterval(() => { while (nextT < ctx.currentTime + 0.15) { scheduleStep(step++, nextT); nextT += STEP; } }, 30);
  musicBus.gain.setTargetAtTime(vol.music * 0.5, ctx.currentTime, 0.4);
}
export function stopMusic(fade = 1.5) {
  if (!ctx || !musicOn) return;
  musicBus.gain.setTargetAtTime(0, ctx.currentTime, fade / 3);
  setTimeout(() => { if (musicBus.gain.value < 0.02) { clearInterval(timer); musicOn = false; } }, fade * 1000 + 200);
}
export function duckMusic(on) { musicDuck = on ? 0.35 : 1; if (ctx && musicOn) musicBus.gain.setTargetAtTime(vol.music * 0.5 * musicDuck, ctx.currentTime, 0.3); }
