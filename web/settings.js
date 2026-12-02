// AUTO FIRE settings: saved in localStorage, edited in the ⚙ Settings screen (menu + in-game).
// Graphics changes apply after a reload; controls, touch and audio apply right away.
const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
export const PRESETS = {
  low: { res: 0.75, shadows: 'off', view: 0.7, bloom: false, ao: false },
  medium: { res: 0.9, shadows: 'low', view: 0.9, bloom: true, ao: false },
  high: { res: 1, shadows: 'high', view: 1, bloom: true, ao: false },
  ultra: { res: 1, shadows: 'high', view: 1.3, bloom: true, ao: true },
};
export const KEY_ACTIONS = { reload: 'Reload', swap: 'Switch weapon', grab: 'Grab loot', vehicle: 'Enter / exit vehicle', power: 'Use POWER', revive: 'Revive', talk: 'Push to talk', chat: 'Quick chat', horn: 'Horn', mute: 'Mute', crouch: 'Crouch / slide', prone: 'Lie down (prone)', shop: 'Aboki shop', frag: 'Throw grenade', molotov: 'Throw molotov', ping: 'Ping 📍', heal: 'Heal (use Agbo)', view: 'First / third person' };
const DEF_KEYS = { reload: 'KeyR', swap: 'KeyQ', grab: 'KeyE', vehicle: 'KeyF', power: 'KeyX', revive: 'KeyG', talk: 'KeyV', chat: 'KeyT', horn: 'KeyH', mute: 'KeyM', crouch: 'KeyC', prone: 'KeyZ', shop: 'KeyB', frag: 'Digit4', molotov: 'Digit5', ping: 'KeyP', heal: 'KeyH', view: 'KeyY' };
const oldQ = localStorage.getItem('af_quality'); // v0.6 setting
const startPreset = ['low', 'high', 'ultra'].includes(oldQ) ? oldQ : isTouch ? 'low' : 'high';
const DEF = {
  preset: startPreset, ...PRESETS[startPreset], fps: 0, fov: 75, mood: 'random', outfit: 0, skin: 0, title: 0, card: 0,
  sens: 1, adsSens: 1, invertY: false, keys: DEF_KEYS,
  tSens: 1, btnSize: 1, btnOpacity: 0.9, layout: {}, autoFire: false, aimAssist: true, haptics: true, tpp: false, gyro: 'off', gyroSens: 1, gyroInvert: false, autoTuned: false,
  music: +(localStorage.getItem('af_music') ?? 0.6), sfx: +(localStorage.getItem('af_sfx') ?? 0.8), voice: 0.9,
};
let saved = {};
try { saved = JSON.parse(localStorage.getItem('af_settings') || '{}'); } catch {}
export const S = { ...DEF, ...saved, keys: { ...DEF_KEYS, ...(saved.keys || {}) } };
export const saveSettings = () => localStorage.setItem('af_settings', JSON.stringify(S));
export const keyName = (code) => code.replace(/^Key|^Digit/, '').replace('Left', ' L').replace('Right', ' R');

// UI ---------------------------------------------------------------------------------------
const TABS = {
  Graphics: [
    ['preset', 'Preset', 'select', ['low', 'medium', 'high', 'ultra', 'custom']],
    ['res', 'Render resolution', 'range', [0.5, 1, 0.05], (v) => Math.round(v * 100) + '%'],
    ['shadows', 'Shadows', 'select', ['off', 'low', 'high']],
    ['view', 'View distance', 'range', [0.5, 1.5, 0.1], (v) => Math.round(v * 100) + '%'],
    ['bloom', 'Bloom (glow)', 'check'],
    ['ao', 'Ambient occlusion', 'check'],
    ['fps', 'FPS cap', 'select', [30, 60, 0], (v) => (+v ? v : 'Unlimited')],
    ['fov', 'Field of view', 'range', [60, 100, 1], (v) => v + '°'],
    ['tpp', 'Third-person view (TPP)', 'check'],
    ['mood', 'Time of day', 'select', ['random', 'day', 'dusk', 'harmattan', 'night']],
  ],
  Controls: [
    ['sens', 'Mouse sensitivity', 'range', [0.2, 3, 0.05], (v) => (+v).toFixed(2)],
    ['adsSens', 'Aim (ADS) sensitivity', 'range', [0.2, 2, 0.05], (v) => (+v).toFixed(2)],
    ['invertY', 'Invert Y', 'check'],
    ['keys', 'Keys (click, then press a key)', 'keys'],
  ],
  Touch: [
    ['tSens', 'Look sensitivity', 'range', [0.2, 3, 0.05], (v) => (+v).toFixed(2)],
    ['btnSize', 'Button size', 'range', [0.6, 1.5, 0.05], (v) => Math.round(v * 100) + '%'],
    ['btnOpacity', 'Button opacity', 'range', [0.2, 1, 0.05], (v) => Math.round(v * 100) + '%'],
    ['autoFire', 'AUTO FIRE mode (shoots when your crosshair is on an enemy)', 'check'],
    ['aimAssist', 'Aim assist (gently follows enemies while aiming / shooting)', 'check'],
    ['haptics', 'Vibrate on hits', 'check'],
    ['gyro', 'Gyro aiming (tilt your phone to aim)', 'select', ['off', 'ads', 'always'], (v) => ({ off: 'OFF', ads: 'WHEN AIMING', always: 'ALWAYS' })[v]],
    ['gyroSens', 'Gyro sensitivity', 'range', [0.2, 3, 0.1], (v) => (+v).toFixed(1)],
    ['gyroInvert', 'Invert gyro', 'check'],
    ['layout', 'HUD layout', 'layout'],
  ],
  Audio: [
    ['music', 'Music', 'range', [0, 1, 0.05], (v) => Math.round(v * 100) + '%'],
    ['sfx', 'Effects', 'range', [0, 1, 0.05], (v) => Math.round(v * 100) + '%'],
    ['voice', 'Voice (chat + power voice lines)', 'range', [0, 1, 0.05], (v) => Math.round(v * 100) + '%'],
  ],
};
let hooks = {}, tab = isTouch ? 'Touch' : 'Graphics', gfxDirty = false;
export function initSettings(h) { hooks = h; }
export function openSettings(inGame) {
  let el = document.getElementById('settings');
  if (!el) {
    el = document.createElement('div'); el.id = 'settings'; el.className = 'overlay';
    document.body.appendChild(el);
  }
  el.classList.remove('hidden');
  render(el, inGame);
}
function render(el, inGame) {
  const rows = TABS[tab].map(([k, label, type, opt, fmt]) => {
    const v = S[k];
    if (type === 'range') return `<label class="srow"><span>${label}</span><input type="range" data-k="${k}" min="${opt[0]}" max="${opt[1]}" step="${opt[2]}" value="${v}"><b>${fmt(v)}</b></label>`;
    if (type === 'check') return `<label class="srow"><span>${label}</span><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''}></label>`;
    if (type === 'select') return `<label class="srow"><span>${label}</span><select data-k="${k}">${opt.map((o) => `<option value="${o}" ${String(o) === String(v) ? 'selected' : ''}>${fmt ? fmt(o) : String(o).toUpperCase()}</option>`).join('')}</select></label>`;
    if (type === 'keys') return `<div class="keys">${Object.entries(KEY_ACTIONS).map(([a, n]) => `<button class="kbtn" data-key="${a}"><span>${n}</span><b>${keyName(S.keys[a])}</b></button>`).join('')}</div><button class="ghost" data-act="resetKeys">Reset keys</button>`;
    if (type === 'layout') return `<div class="row"><button class="ghost" data-act="editLayout" ${inGame ? 'disabled title="Edit from the main menu"' : ''}>✋ Drag buttons to rearrange</button><button class="ghost" data-act="resetLayout">Reset layout</button></div>`;
    return '';
  }).join('');
  el.innerHTML = `<div class="card settings"><h2>⚙ SETTINGS</h2>
    <div class="tabs">${Object.keys(TABS).map((t) => `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${t.toUpperCase()}</button>`).join('')}</div>
    <div class="sbody">${rows}</div>
    ${tab === 'Graphics' ? `<p class="note">${gfxDirty ? (inGame ? 'Graphics changes apply next match.' : 'Press APPLY to reload with the new graphics.') : 'Low = smooth on any phone. Ultra = best PCs.'}</p>` : ''}
    <div class="row">${tab === 'Graphics' && gfxDirty && !inGame ? '<button class="ghost" data-act="apply">APPLY (reload)</button>' : ''}<button class="big" data-act="close">DONE</button></div></div>`;
  el.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab) { tab = b.dataset.tab; render(el, inGame); }
    else if (b.dataset.key) {
      b.querySelector('b').textContent = 'press a key…';
      const on = (ev) => { ev.preventDefault(); ev.stopPropagation(); removeEventListener('keydown', on, true); if (ev.code !== 'Escape') { S.keys[b.dataset.key] = ev.code; saveSettings(); } render(el, inGame); };
      addEventListener('keydown', on, true);
    } else if (b.dataset.act === 'resetKeys') { S.keys = { ...DEF_KEYS }; saveSettings(); render(el, inGame); }
    else if (b.dataset.act === 'resetLayout') { S.layout = {}; saveSettings(); hooks.applyTouch?.(); }
    else if (b.dataset.act === 'editLayout') { el.classList.add('hidden'); hooks.editLayout?.(); }
    else if (b.dataset.act === 'apply') location.reload();
    else if (b.dataset.act === 'close') { el.classList.add('hidden'); hooks.closed?.(); }
  };
  el.oninput = el.onchange = (e) => {
    const k = e.target.dataset.k; if (!k) return;
    const t = e.target, v = t.type === 'checkbox' ? t.checked : t.type === 'range' ? +t.value : isNaN(+t.value) ? t.value : +t.value;
    S[k] = v;
    if (k === 'preset' && PRESETS[v]) Object.assign(S, PRESETS[v]);
    else if (TABS.Graphics.some((r) => r[0] === k) && k !== 'fov' && k !== 'fps' && k !== 'mood' && k !== 'tpp') S.preset = 'custom';
    if (TABS.Graphics.some((r) => r[0] === k) && k !== 'fov' && k !== 'fps' && k !== 'tpp' && k !== 'mood') gfxDirty = true;
    if (k === 'mood') S.preset = S.preset; // time of day is not part of the preset
    saveSettings(); hooks.changed?.(k);
    if (t.type === 'range') { const fmt = TABS[tab].find((r) => r[0] === k)[4]; t.nextElementSibling.textContent = fmt(v); }
    else if (e.type === 'change') render(el, inGame);
  };
}
