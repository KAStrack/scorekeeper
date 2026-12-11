import * as S from './state.js';
import { Host, Guest, sharingSupported } from './sync.js';
import { drawQR, scanQR, cameraSupported } from './qr.js';
import { setKeepAwake, wakeLockSupported } from './wakelock.js';

export const VERSION = '0.3.2';
const STORE_KEY = 'scorekeeper.game';     // the game in progress (cleared when it ends)
const SETUP_KEY = 'scorekeeper.setup';    // players and options, kept between games
const DEVICE_KEY = 'scorekeeper.device';  // random id, so the main phone can tell when a phone reconnects
const APP_URL = 'https://kastrack.github.io/scorekeeper/';
const SOURCE_URL = 'https://github.com/KAStrack/scorekeeper';

const $app = document.getElementById('app');
const $layer = document.getElementById('layer');
const $announcer = document.getElementById('announcer');

const TITLES = {
  setup: 'Scorekeeper',
  game: 'Game in progress – Scorekeeper',
  final: 'Final scores – Scorekeeper',
  join: 'Join a game – Scorekeeper',
};

const app = {
  role: 'local',        // 'local' = this phone's own game; 'guest' = showing another phone's game
  state: null,
  host: null,           // Host (when this phone shares its game)
  guest: null,          // Guest (when joined to another phone)
  join: null,           // { status: 'working' | 'reply' | 'error', reply, error }
  targetDismissed: false,
  setupDraft: null,
  modals: [],
  rendered: null,
};

// ---------------------------------------------------------------- helpers

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') {
        for (const [sk, sv] of Object.entries(v)) {
          if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv;
        }
      }
      else if (k === 'style') el.setAttribute('style', v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const ICONS = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  log: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  back: '<path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z"/><path d="m16 9-6 6M10 9l6 6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  crown: '<path d="m3 7 4.5 4L12 4l4.5 7L21 7l-2 12H5Z"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2Z"/><circle cx="12" cy="13" r="4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4M12 2v13"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M6.5 6.5h.01M17.5 6.5h.01M6.5 17.5h.01M14 14h3M21 14v3M14 17.5V21M17.5 17.5h.01M17.5 21H21"/>',
  // GitHub mark, from Octicons (MIT, GitHub Inc.). Filled, so no stroke.
  github: '<path fill="currentColor" stroke="none" d="M10.226 17.284c-2.965-.36-5.054-2.493-5.054-5.256 0-1.123.404-2.336 1.078-3.144-.292-.741-.247-2.314.09-2.965.898-.112 2.111.36 2.83 1.01.853-.269 1.752-.404 2.853-.404 1.1 0 1.999.135 2.807.382.696-.629 1.932-1.1 2.83-.988.315.606.36 2.179.067 2.942.72.854 1.101 2 1.101 3.167 0 2.763-2.089 4.852-5.098 5.234.763.494 1.28 1.572 1.28 2.807v2.336c0 .674.561 1.056 1.235.786 4.066-1.55 7.255-5.615 7.255-10.646C23.5 6.188 18.334 1 11.978 1 5.62 1 .5 6.188.5 12.545c0 4.986 3.167 9.12 7.435 10.669.606.225 1.19-.18 1.19-.786V20.63a2.9 2.9 0 0 1-1.078.224c-1.483 0-2.359-.808-2.987-2.313-.247-.607-.517-.966-1.034-1.033-.27-.023-.359-.135-.359-.27 0-.27.45-.471.898-.471.652 0 1.213.404 1.797 1.235.45.651.921.943 1.483.943.561 0 .92-.202 1.437-.719.382-.381.674-.718.944-.943"/>',
};

function icon(name, cls = 'ic') {
  const fill = name === 'more' || name === 'crown' ? 'currentColor' : 'none';
  return h('span', { class: cls, 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>` });
}

const fmt = S.num;
const playerById = id => app.state?.players.find(p => p.id === id);
const buzz = () => { try { navigator.vibrate?.(8); } catch { /* ignore */ } };

function entryLabel(e) {
  const p = playerById(e.playerId);
  const total = S.sum(e.parts);
  return `${p ? p.name : '?'} ${S.signed(total)}${e.parts.length > 1 ? ` (${S.formatParts(e.parts)})` : ''}`;
}

// Replace an element's children, skipping null/false entries.
function fill(el, ...kids) {
  el.replaceChildren(...kids.flat().filter(k => k != null && k !== false));
}

// Screen-reader announcements through one persistent polite live region.
let announceTimer = null;
let pendingAnnouncements = [];
function announce(msg) {
  if (!msg || !$announcer) return;
  pendingAnnouncements.push(msg);
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    const text = pendingAnnouncements.join(' ');
    pendingAnnouncements = [];
    $announcer.textContent = '';
    setTimeout(() => { $announcer.textContent = text; }, 40);
  }, 80);
}

// Numbers as they should be spoken: "plus 7", "minus 3".
const spokenChange = n => (n < 0 ? `minus ${-n}` : `plus ${n}`);
const spokenNum = n => (n < 0 ? `minus ${-n}` : String(n));

function toast(msg, ms = 2600) {
  announce(msg);
  const el = h('div', { class: 'toast', 'aria-hidden': 'true' }, msg);
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, ms);
}

function shake(el) {
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

// ---------------------------------------------------------------- storage

function persist() {
  if (app.role !== 'local') return;
  try {
    if (app.state && app.state.status === 'playing') localStorage.setItem(STORE_KEY, JSON.stringify(app.state));
    else localStorage.removeItem(STORE_KEY);
  } catch { /* storage full or blocked */ }
}

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (S.isValidState(s) && s.status === 'playing') return S.migrateState(s);
  } catch { /* ignore */ }
  try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
  return null;
}

function loadSetup() {
  try {
    const s = JSON.parse(localStorage.getItem(SETUP_KEY) || 'null');
    if (s && Array.isArray(s.players)) return s;
  } catch { /* ignore */ }
  return null;
}

function saveSetup(setup) {
  try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch { /* ignore */ }
}

// A random id for this phone, sent to the main phone when joining. It is
// kept between visits so a reconnect is recognised even after a reload.
let memoryDeviceId = null;
function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = S.uid(); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  } catch {
    return memoryDeviceId || (memoryDeviceId = S.uid());
  }
}

// ---------------------------------------------------------------- actions

function dispatch(action) {
  if (app.role === 'guest') {
    if (!app.guest?.connected || !app.guest.send({ t: 'action', action })) {
      toast('Not connected to the main phone');
      return false;
    }
    return true;
  }
  commit(S.applyAction(app.state, action));
  return true;
}

function commit(next) {
  app.state = next;
  persist();
  app.host?.broadcast({ t: 'state', state: next });
  render();
}

// ---------------------------------------------------------------- modals
//
// Every modal is a dialog: focus moves into it, Tab is kept inside it, the
// page behind it is made inert, and focus goes back where it came from when
// it closes.

let modalSeq = 0;

const FOCUSABLE = 'button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])';
function focusables(root) {
  return [...root.querySelectorAll(FOCUSABLE)].filter(e => !e.disabled && e.getClientRects().length > 0);
}

function setInert(el, on) {
  el.inert = on;
  if (!('inert' in HTMLElement.prototype)) {
    if (on) el.setAttribute('aria-hidden', 'true'); else el.removeAttribute('aria-hidden');
  }
}

function updateInert() {
  const top = app.modals[app.modals.length - 1];
  setInert($app, !!top);
  for (const m of app.modals) setInert(m.el, m !== top);
}

function focusEl(el) {
  if (el) el.focus({ preventScroll: true });
}

function focusInitial(m) {
  if (!m.open || m.el.contains(document.activeElement)) return;
  focusEl(m.el.querySelector('[data-autofocus]') || m.el.querySelector('[data-title]') || focusables(m.el)[0]);
}

// If focus has fallen out of a modal (e.g. its content was redrawn), put it back.
function keepFocusIn(m) {
  if (m.open && !m.el.contains(document.activeElement)) {
    focusEl(m.el.querySelector('[data-title]') || focusables(m.el)[0]);
  }
}

// Replace a container's content without losing keyboard focus.
function refill(m, container, ...kids) {
  const active = document.activeElement;
  const key = active && container.contains(active) ? active.dataset.key : null;
  fill(container, ...kids);
  if (key) {
    const again = container.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (again) { focusEl(again); return; }
  }
  keepFocusIn(m);
}

function restoreFocus(m) {
  const top = app.modals[app.modals.length - 1];
  const within = el => el && el.isConnected && !el.disabled && (top ? top.el.contains(el) : !$layer.contains(el));
  let target = within(m.returnEl) ? m.returnEl : null;
  if (!target && m.returnKey) {
    const byKey = document.querySelector(`[data-key="${CSS.escape(m.returnKey)}"]`);
    if (within(byKey)) target = byKey;
  }
  if (target) focusEl(target);
  else if (top) keepFocusIn(top);
  else focusEl($app.querySelector('[data-screen-title]'));
}

function modal(cls, { flip = false, onKey = null, role = 'dialog' } = {}) {
  const id = `m${++modalSeq}`;
  const body = h('div', { class: 'modal-body' });
  const el = h('div', { class: `modal ${cls}${flip ? ' flip' : ''}`, role, 'aria-modal': 'true' }, body);
  const active = document.activeElement;
  const m = {
    el, body, onKey, id, refresh: null, onClose: null, open: true,
    returnEl: active && active !== document.body ? active : null,
    returnKey: active?.dataset?.key || null,
    // Give the dialog its name from a heading inside it.
    title(text, tag = 'h2', props = {}) {
      el.setAttribute('aria-labelledby', `${id}-title`);
      return h(tag, { id: `${id}-title`, tabindex: '-1', 'data-title': true, ...props }, text);
    },
    close() {
      if (!m.open) return;
      m.open = false;
      el.remove();
      app.modals = app.modals.filter(x => x !== m);
      updateInert();
      m.onClose?.();
      restoreFocus(m);
    },
  };
  $layer.append(el);
  app.modals.push(m);
  updateInert();
  requestAnimationFrame(() => focusInitial(m));
  return m;
}

function closeAllModals() {
  for (const m of [...app.modals]) m.close();
}

const isControl = el => !!el && /^(BUTTON|INPUT|TEXTAREA|SELECT|A)$/.test(el.tagName);

// Simple dialog. Resolves with the chosen button's value (or null).
function ask({ title, message, buttons, flip = false }) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (done) return; done = true; m.close(); resolve(v); };
    const m = modal('dialog', {
      flip,
      role: 'alertdialog',
      onKey: e => {
        if (e.key === 'Escape') finish(null);
        if (e.key === 'Enter' && !isControl(document.activeElement)) {
          const p = buttons.find(b => b.primary);
          if (p) { e.preventDefault(); finish(p.value); }
        }
      },
    });
    m.onClose = () => { if (!done) { done = true; resolve(null); } };
    if (message) m.el.setAttribute('aria-describedby', `${m.id}-msg`);
    m.body.append(h('div', { class: 'dialog-card' },
      m.title(title),
      message && h('p', { id: `${m.id}-msg` }, message),
      h('div', { class: 'dialog-buttons' }, buttons.map(b =>
        h('button', { class: `btn ${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''}`, onclick: () => finish(b.value) }, b.label))),
    ));
    m.el.addEventListener('click', e => { if (e.target === m.el || e.target === m.body) finish(null); });
  });
}

function sheet(title, { onKey } = {}) {
  const m = modal('sheet', { onKey: onKey || (e => { if (e.key === 'Escape') m.close(); }) });
  const content = h('div', { class: 'sheet-content' });
  m.body.append(h('div', { class: 'sheet-panel' },
    h('div', { class: 'sheet-head' },
      m.title(title),
      h('button', { class: 'icon-only', 'aria-label': 'Close', onclick: () => m.close() }, icon('close'))),
    content));
  m.content = content;
  m.el.addEventListener('click', e => { if (e.target === m.el || e.target === m.body) m.close(); });
  return m;
}

// ---------------------------------------------------------------- rendering

function currentScreen() {
  if (app.role === 'guest' && !app.state) return 'join';
  if (!app.state) return 'setup';
  if (app.state.status === 'ended') return 'final';
  return 'game';
}

function render() {
  const screen = currentScreen();
  const first = app.rendered === null;
  const changed = screen !== app.rendered;
  const active = document.activeElement;
  const focusKey = active && $app.contains(active) ? active.dataset.key : null;
  if (!(screen === 'setup' && app.rendered === 'setup')) {
    let el;
    if (screen === 'setup') el = buildSetup();
    else if (screen === 'join') el = buildJoin();
    else if (screen === 'final') el = buildFinal();
    else el = buildGame();
    fill($app, el);
    if (screen === 'game') layoutTiles();
    // Keep keyboard focus on the same control after a redraw.
    if (!changed && focusKey) {
      const again = $app.querySelector(`[data-key="${CSS.escape(focusKey)}"]`);
      focusEl(again && !again.disabled ? again : $app.querySelector('[data-screen-title]'));
    }
  }
  app.rendered = screen;
  if (changed) {
    document.title = TITLES[screen];
    if (!first && !app.modals.length) focusEl($app.querySelector('[data-screen-title]'));
  }
  announceChanges();

  for (const m of [...app.modals]) if (m.open && m.refresh) m.refresh();

  if (screen === 'game') {
    if (S.targetReached(app.state)) {
      if (!app.targetDismissed && !app.modals.some(m => m.isTarget)) openTarget();
    } else {
      app.targetDismissed = false;
    }
  }
  updateWake();
}

// Tell screen-reader users about score changes, from this phone or others.
function announceChanges() {
  const s = app.state;
  if (!s) { app.seen = null; return; }
  const cur = new Map(s.entries.map(e => [e.id, e]));
  const prev = app.seen;
  app.seen = { id: s.id, status: s.status, entries: cur };
  if (!prev) return;
  if (prev.id !== s.id) { announce('New game started.'); return; }
  if (prev.status !== s.status && s.status === 'ended') { announce(`Game over. ${finalHeadline(s)}.`); return; }
  const totals = S.totals(s);
  const name = id => playerById(id)?.name || 'Unknown player';
  const msgs = [];
  for (const [id, e] of cur) {
    const before = prev.entries.get(id);
    if (!before) {
      msgs.push(`${name(e.playerId)} ${spokenChange(S.sum(e.parts))}, total ${spokenNum(totals[e.playerId])}.`);
    } else if (JSON.stringify(before.parts) !== JSON.stringify(e.parts)) {
      msgs.push(`${name(e.playerId)}'s score changed to ${spokenChange(S.sum(e.parts))}, total ${spokenNum(totals[e.playerId])}.`);
    }
  }
  for (const [id, e] of prev.entries) {
    if (!cur.has(id)) msgs.push(`Removed ${name(e.playerId)} ${spokenChange(S.sum(e.parts))}, total ${spokenNum(totals[e.playerId])}.`);
  }
  if (msgs.length && s.status === 'playing') {
    msgs.push(`${S.leaderText(s)}.`);
    announce(msgs.join(' '));
  }
}

function updateWake() {
  const s = app.state;
  const playing = !!s && s.status === 'playing';
  const shared = (app.host && app.host.connectedCount > 0) || (app.role === 'guest' && app.guest?.connected);
  setKeepAwake(playing && (s.settings.keepAwake || !!shared));
}

// ---------------------------------------------------------------- setup

function blankPlayers() {
  const players = [];
  for (let i = 0; i < 2; i++) players.push({ name: '', color: S.randomColor(players.map(p => p.color)) });
  return players;
}

// The setup screen starts from the last saved setup, if there is one.
function defaultDraft() {
  const saved = loadSetup();
  const draft = { players: blankPlayers(), lowestWins: false, target: '', keepAwake: true, faceToFace: false };
  if (!saved) return draft;
  const players = saved.players
    .filter(p => p && typeof p.name === 'string' && p.name.trim())
    .map(p => ({ name: p.name, color: S.migrateColor(p.color) || S.randomColor() }));
  return {
    players: players.length ? players : draft.players,
    lowestWins: !!saved.lowestWins,
    target: S.validTarget(saved.target) == null ? '' : String(saved.target),
    keepAwake: saved.keepAwake !== false,
    faceToFace: !!saved.faceToFace,
  };
}

function buildSetup() {
  const d = app.setupDraft || (app.setupDraft = defaultDraft());
  const list = h('ul', { class: 'player-list', 'aria-label': 'Players' });
  let f2fRow, f2fInput;

  const namedCount = () => d.players.filter(p => p.name.trim()).length;
  const updateF2F = () => {
    const ok = namedCount() === 2;
    f2fInput.disabled = !ok;
    f2fRow.classList.toggle('disabled', !ok);
  };

  const drawList = (focusIndex = null) => {
    fill(list, ...d.players.map((p, i) => {
      const swatchLabel = () => `Colour for player ${i + 1}: ${S.colorName(p.color)}`;
      const swatch = h('button', {
        class: 'swatch', style: { background: p.color }, 'aria-label': swatchLabel(),
        onclick: () => pickColor(p.color, c => {
          p.color = c; swatch.style.background = c; swatch.setAttribute('aria-label', swatchLabel());
        }),
      });
      const input = h('input', {
        type: 'text', value: p.name, placeholder: `Player ${i + 1}`, maxlength: '24',
        'aria-label': `Player ${i + 1} name`,
        autocomplete: 'off', autocapitalize: 'words', enterkeyhint: 'next',
        oninput: e => { p.name = e.target.value; updateF2F(); },
        onkeydown: e => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (i < d.players.length - 1) list.querySelectorAll('input')[i + 1].focus();
          else if (p.name.trim()) addPlayer();
          else e.target.blur();
        },
      });
      const remove = h('button', {
        class: 'icon-only remove', 'aria-label': `Remove player ${i + 1}`,
        onclick: () => {
          if (d.players.length <= 1) { p.name = ''; input.value = ''; updateF2F(); return; }
          d.players.splice(i, 1); drawList(Math.min(i, d.players.length - 1)); updateF2F();
          announce(`Player ${i + 1} removed`);
        },
      }, icon('close'));
      return h('li', { class: 'player-row' }, swatch, input, remove);
    }));
    if (focusIndex != null) list.querySelectorAll('input')[focusIndex]?.focus();
  };

  const addPlayer = () => {
    d.players.push({ name: '', color: S.randomColor(d.players.map(p => p.color)) });
    drawList(d.players.length - 1);
    updateF2F();
  };

  const clearPlayers = async () => {
    const ok = await ask({
      title: 'Clear players?', message: 'All player names will be removed. Your options are kept.',
      buttons: [{ label: 'Clear players', value: true, danger: true }, { label: 'Cancel', value: false }],
    });
    if (!ok) return;
    d.players = blankPlayers();
    const saved = loadSetup();
    if (saved) saveSetup({ ...saved, players: [] });
    drawList(0);
    updateF2F();
  };

  const toggle = (label, key, note) => {
    const input = h('input', { type: 'checkbox', class: 'switch', checked: !!d[key], onchange: e => { d[key] = e.target.checked; } });
    const row = h('label', { class: 'option' }, h('span', { class: 'option-text' }, label, note && h('small', null, note)), input);
    return { row, input };
  };

  const lowest = toggle('Lowest score wins', 'lowestWins', 'For golf, Hearts and similar');
  const awake = toggle('Keep screen on', 'keepAwake', wakeLockSupported() ? 'While a game is in progress' : 'Not supported in this browser');
  const f2f = toggle('Face-to-face', 'faceToFace', 'Two players opposite each other: the top half is upside down');
  f2fRow = f2f.row; f2fInput = f2f.input;

  // A target has to be 1 or more (everyone starts on 0). Say so as soon as
  // a 0 is typed, rather than only when Start is pressed.
  const targetInvalid = () => d.target !== '' && S.validTarget(parseInt(d.target, 10)) == null;
  const targetError = h('p', { class: 'field-error', id: 'target-error', hidden: true },
    'The target score must be 1 or more. Leave it empty for no target.');
  const target = h('input', {
    type: 'text', inputmode: 'numeric', class: 'target-input', placeholder: 'None', value: d.target,
    oninput: e => { e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 7); d.target = e.target.value; updateTargetError(); },
  });
  const targetRow = h('label', { class: 'option' },
    h('span', { class: 'option-text' }, 'Target score', h('small', null, 'The game ends when someone reaches it')), target);
  const updateTargetError = () => {
    const bad = targetInvalid();
    targetError.hidden = !bad;
    targetRow.classList.toggle('invalid', bad);
    target.setAttribute('aria-invalid', bad ? 'true' : 'false');
    // Only describe the field by the message while it is showing: screen
    // readers would read a hidden description too.
    if (bad) target.setAttribute('aria-describedby', 'target-error'); else target.removeAttribute('aria-describedby');
  };

  const start = () => {
    const players = d.players.filter(p => p.name.trim()).map(p => ({ name: p.name.trim(), color: p.color }));
    if (!players.length) { toast('Enter at least one player name'); list.querySelector('input')?.focus(); return; }
    if (targetInvalid()) { updateTargetError(); toast('The target score must be 1 or more'); target.focus(); return; }
    const targetScore = S.validTarget(parseInt(d.target, 10));
    saveSetup({ players, lowestWins: d.lowestWins, target: targetScore, keepAwake: d.keepAwake, faceToFace: d.faceToFace });
    app.state = S.newGame(players, {
      lowestWins: d.lowestWins, target: targetScore,
      keepAwake: d.keepAwake, faceToFace: d.faceToFace && players.length === 2,
    });
    app.targetDismissed = false;
    persist();
    render();
  };

  const el = h('main', { class: 'setup' },
    h('div', { class: 'setup-inner' },
      h('header', { class: 'setup-head' }, h('img', { src: 'icons/icon-192.png', alt: '', class: 'logo' }),
        // The soft hyphen lets the title break as "Score-keeper" only if it
        // can't fit on one line (very large text on a narrow screen).
        h('h1', { tabindex: '-1', 'data-screen-title': true }, 'Score\u00ADkeeper'),
        h('div', { class: 'head-links' },
          h('a', {
            class: 'icon-only', href: SOURCE_URL, target: '_blank', rel: 'noopener',
            title: 'Scorekeeper on GitHub', 'aria-label': 'Scorekeeper on GitHub (opens in a new tab)',
          }, icon('github')),
          h('button', {
            class: 'icon-only', title: 'QR code for this app', 'aria-label': 'QR code for this app',
            'aria-haspopup': 'dialog', onclick: openAppQR,
          }, icon('qr')))),
      h('section', null,
        h('h2', null, 'Players'),
        list,
        h('div', { class: 'row' },
          h('button', { class: 'btn ghost add-player', onclick: addPlayer }, icon('plus'), 'Add player'),
          h('button', { class: 'btn ghost clear-players', onclick: clearPlayers }, 'Clear players'))),
      h('section', null,
        h('h2', null, 'Options'),
        lowest.row,
        targetRow,
        targetError,
        awake.row,
        f2f.row),
      h('button', { class: 'btn primary big', onclick: start }, 'Start game'),
      sharingSupported() && h('button', { class: 'btn ghost', onclick: () => openScanner({
        title: 'Join a game',
        hint: 'Scan the code shown on the main phone (Menu → Connect another phone).',
        pasteLabel: 'Paste the link or code',
        onCode: code => startJoin(code),
      }) }, icon('link'), 'Join a game on another phone'),
      h('p', { class: 'version' }, `v${VERSION}`),
    ));

  drawList();
  updateF2F();
  updateTargetError();
  return el;
}

// A QR code for the published app, so someone else can open it on their phone.
function openAppQR() {
  const m = sheet('Open Scorekeeper on another phone');
  const canvas = h('canvas', { class: 'qr', role: 'img', 'aria-label': `QR code for ${APP_URL}` });
  try { drawQR(canvas, APP_URL, Math.min(300, window.innerWidth - 64)); } catch { /* shown as text below */ }
  m.content.append(
    h('p', { class: 'step' }, 'Scan this with a phone’s camera to open Scorekeeper.'),
    h('div', { class: 'qr-wrap' }, canvas),
    h('p', { class: 'center app-url' }, APP_URL),
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: async () => toast(await copyText(APP_URL) ? 'Link copied' : 'Couldn’t copy') },
        icon('copy'), 'Copy link'),
      canShare() ? h('button', { class: 'btn', onclick: async () => {
        try { await navigator.share({ title: 'Scorekeeper', url: APP_URL }); } catch (e) { if (e && e.name !== 'AbortError') toast('Couldn’t share'); }
      } }, icon('share'), 'Share') : null));
}

function pickColor(current, onPick) {
  const m = sheet('Choose a colour');
  m.content.append(h('div', { class: 'palette', role: 'group', 'aria-label': 'Colours' }, S.COLORS.map(c =>
    h('button', {
      class: `swatch big${c.hex === current ? ' selected' : ''}`, style: { background: c.hex },
      'aria-label': c.name, 'aria-pressed': c.hex === current ? 'true' : 'false',
      'data-autofocus': c.hex === current ? true : null,
      onclick: () => { onPick(c.hex); m.close(); },
    }, c.hex === current ? icon('check') : null))));
}

// ---------------------------------------------------------------- game

function buildGame() {
  const s = app.state;
  const t = S.totals(s);
  const leaders = S.leaderIds(s);
  const tiles = s.players.map((p, i) => {
    const last = S.lastChange(s, p.id);
    const flip = s.settings.faceToFace && i === 0;
    const lead = leaders.includes(p.id);
    const sr = text => h('span', { class: 'sr-only' }, text);
    // The accessible name is the visible text plus a few hidden words, so
    // screen readers say e.g. "Ben, leading, 15 points, last +7" and voice
    // control can still use "tap Ben".
    return h('button', {
      class: `tile${lead ? ' lead' : ''}${flip ? ' flip' : ''}`,
      style: { '--c': p.color }, 'data-key': `tile-${p.id}`,
      onclick: () => openScorePanel(p.id),
    }, h('span', { class: 'tile-inner' },
      h('span', { class: 'tile-name' }, lead && icon('crown', 'crown'), h('span', null, p.name), lead && sr(', leading')),
      sr(', '),
      h('span', { class: 'tile-score' }, fmt(t[p.id]), sr(Math.abs(t[p.id]) === 1 ? ' point' : ' points')),
      last == null ? null : sr(', '),
      h('span', { class: 'tile-last' }, last == null ? '' : `last ${S.signed(last)}`)));
  });

  const sub = [];
  if (s.settings.target != null) sub.push(`First to ${s.settings.target}`);
  if (s.settings.lowestWins) sub.push('lowest wins');

  let badge = null;
  if (app.role === 'guest') {
    badge = h('button', { class: 'badge', onclick: openMenu, 'data-key': 'badge' }, icon('link'), 'Shared',
      h('span', { class: 'sr-only' }, app.guest?.connected ? ' game, connected' : ' game, disconnected'));
  } else if (app.host && app.host.connectedCount > 0) {
    const n = app.host.connectedCount;
    badge = h('button', { class: 'badge', onclick: openShare, 'data-key': 'badge' }, icon('link'), String(n),
      h('span', { class: 'sr-only' }, n === 1 ? ' phone connected' : ' phones connected'));
  }

  let banner = null;
  if (app.role === 'guest' && !app.guest?.connected) {
    banner = h('div', { class: 'banner', role: 'alert' },
      h('div', null, h('strong', null, 'Disconnected from the main phone.'), ' Scores can’t be entered until you reconnect.'),
      h('div', { class: 'banner-buttons' },
        h('button', { class: 'btn small', onclick: () => openScanner({
          title: 'Reconnect', hint: 'On the main phone choose Menu → Connect another phone, then scan its code.',
          pasteLabel: 'Paste the link or code', onCode: code => startJoin(code),
        }) }, 'Scan to reconnect'),
        h('button', { class: 'btn small ghost', onclick: () => leaveGuest() }, 'Leave')));
  } else if (app.role === 'guest' && app.guest?.peer?.status === 'unstable') {
    banner = h('div', { class: 'banner soft', role: 'status' }, 'Connection unstable…');
  }

  const tilesEl = h('div', { class: `tiles${s.settings.faceToFace ? ' f2f' : ''}`, role: 'group', 'aria-label': 'Players. Tap a player to add points.' });
  tilesEl._tiles = tiles;

  return h('main', { class: 'game' },
    h('h1', { class: 'sr-only', tabindex: '-1', 'data-screen-title': true }, 'Scores'),
    banner,
    tilesEl,
    h('section', { class: 'status', 'aria-label': 'Game status' },
      h('div', { class: 'status-text' },
        h('div', { class: 'lead-text' }, S.leaderText(s)),
        sub.length ? h('div', { class: 'status-sub' }, sub.join(' · ')) : null),
      h('div', { class: 'status-actions' },
        badge,
        h('button', { class: 'tool', onclick: undo, disabled: !s.entries.length, 'data-key': 'undo' }, icon('undo'), h('span', null, 'Undo')),
        h('button', { class: 'tool', onclick: openLog, 'data-key': 'log' }, icon('log'), h('span', null, 'Log')),
        h('button', { class: 'tool', onclick: openMenu, 'data-key': 'menu' }, icon('more'), h('span', null, 'Menu')))));
}

// Arrange tiles in rows so each tile is as large as possible for the screen.
function layoutTiles() {
  const el = $app.querySelector('.tiles');
  if (!el || !el._tiles) return;
  const tiles = el._tiles;
  const n = tiles.length;
  const W = el.clientWidth || window.innerWidth;
  const H = el.clientHeight || window.innerHeight;
  let rows = 1;
  if (el.classList.contains('f2f')) rows = 2;
  else {
    let best = -1;
    for (let r = 1; r <= n; r++) {
      const c = Math.ceil(n / r);
      const score = Math.min(W / c, (H / r) * 1.5);
      if (score > best + 0.5) { best = score; rows = r; }
    }
  }
  const key = `${n}:${rows}`;
  if (el._layout === key) return;
  el._layout = key;
  const base = Math.floor(n / rows);
  const extra = n % rows;
  const rowEls = [];
  let k = 0;
  for (let r = 0; r < rows; r++) {
    const count = base + (r < extra ? 1 : 0);
    rowEls.push(h('div', { class: 'tile-row' }, tiles.slice(k, k + count)));
    k += count;
  }
  const active = document.activeElement;
  const hadFocus = active && el.contains(active);
  fill(el, ...rowEls);
  if (hadFocus) focusEl(active);
}

// ---------------------------------------------------------------- score panel

function openScorePanel(playerId, entry = null) {
  const s = app.state;
  const player = playerById(playerId);
  if (!player || s.status !== 'playing') return;
  if (app.role === 'guest' && !app.guest?.connected) { toast('Not connected to the main phone'); return; }

  const flip = s.settings.faceToFace && s.players[0].id === playerId;
  const original = entry ? entry.parts.slice() : [];
  let parts = original.slice();
  let input = '';
  let neg = false;

  const typed = () => (input ? (neg ? -1 : 1) * parseInt(input, 10) : null);

  const m = modal('score-panel', { flip });
  m.body.style.setProperty('--c', player.color);

  const nameEl = m.title('', 'h2', { class: 'sp-name' });
  const totalEl = h('div', { class: 'sp-total', id: `${m.id}-total` });
  m.el.setAttribute('aria-describedby', `${m.id}-total`);
  const chipsEl = h('div', { class: 'sp-chips', role: 'group', 'aria-label': 'Points added this turn' });
  const entryEl = h('div', { class: 'sp-entry' });
  const previewEl = h('div', { class: 'sp-preview' });
  const isOff = btn => btn.getAttribute('aria-disabled') === 'true';
  // aria-disabled (not disabled) so a button keeps keyboard focus when it
  // becomes unavailable.
  const setOff = (btn, off) => { btn.setAttribute('aria-disabled', off ? 'true' : 'false'); btn.classList.toggle('is-off', off); };

  const key = (label, cls, fn, extra = {}) =>
    h('button', { class: `key ${cls}`, onclick: () => { buzz(); fn(); }, ...extra }, label);

  const digit = d => () => {
    if (input.length >= 7) return;
    input = input === '0' ? String(d) : input + d;
    update();
  };
  const backspace = () => {
    if (input) input = input.slice(0, -1);
    else neg = false;
    update();
  };
  const toggleSign = () => { neg = !neg; update(); };

  const add = () => {
    const v = typed();
    if (v === null) { shake(entryEl); announce('Type a number first.'); return; }
    parts.push(v); input = ''; neg = false;
    update();
    announce(`Added ${spokenChange(v)}. Turn total ${spokenNum(S.sum(parts))}.`);
  };

  const finish = async () => {
    if (entry) {
      if (!parts.length) {
        const ok = await ask({ title: 'Delete this score?', message: 'All points have been removed from this entry.', flip,
          buttons: [{ label: 'Go back', value: false }, { label: 'Delete', value: true, danger: true }] });
        if (!ok) return;
        if (dispatch({ type: 'delete', id: entry.id })) m.close();
        return;
      }
      if (dispatch({ type: 'update', id: entry.id, parts })) m.close();
      return;
    }
    if (!parts.length) { m.close(); return; }
    if (dispatch({ type: 'add', entry: { id: S.uid(), playerId, parts, at: Date.now() } })) m.close();
  };

  const addAndSave = () => {
    const v = typed();
    if (v !== null) { parts.push(v); input = ''; neg = false; update(); }
    else if (!parts.length && !entry) { shake(entryEl); announce('Type a number first.'); return; }
    finish();
  };

  const save = async () => {
    if (isOff(saveBtn)) { announce('Nothing to save yet.'); return; }
    const v = typed();
    if (v !== null) {
      const choice = await ask({
        title: 'Include the typed number?',
        message: `You typed ${fmt(v)} but didn’t press Add.`,
        flip,
        buttons: [
          { label: `Include ${fmt(v)}`, value: 'include', primary: true },
          { label: 'Leave it out', value: 'skip' },
          { label: 'Go back', value: 'back' },
        ],
      });
      if (!choice || choice === 'back') return;
      if (choice === 'include') parts.push(v);
      input = ''; neg = false;
      update();
    }
    finish();
  };

  const cancel = async () => {
    const changed = JSON.stringify(parts) !== JSON.stringify(original);
    if (changed) {
      const ok = await ask({
        title: entry ? 'Discard changes?' : 'Discard this turn?',
        message: entry ? 'Your changes to this entry won’t be saved.' : `${S.formatParts(parts)} won’t be saved.`,
        flip,
        buttons: [{ label: 'Keep entering', value: false }, { label: 'Discard', value: true, danger: true }],
      });
      if (!ok) return;
    }
    m.close();
  };

  const addBtn = key('Add', 'k-add', add);
  const addSaveBtn = key('Add & Save', 'k-addsave', addAndSave);
  const saveBtn = key('Save', 'k-save', save);
  const cancelBtn = key('Cancel', 'k-cancel', cancel);
  const signBtn = key(['±', h('span', { class: 'sr-only' }, ' negative')], 'k-d k-sign', toggleSign, { 'aria-pressed': 'false' });

  const keys = h('div', { class: 'sp-keys', role: 'group', 'aria-label': 'Keypad' },
    key('7', 'k-d', digit(7)), key('8', 'k-d', digit(8)), key('9', 'k-d', digit(9)), addBtn,
    key('4', 'k-d', digit(4)), key('5', 'k-d', digit(5)), key('6', 'k-d', digit(6)),
    key('1', 'k-d', digit(1)), key('2', 'k-d', digit(2)), key('3', 'k-d', digit(3)), addSaveBtn,
    signBtn, key('0', 'k-d', digit(0)),
    key(icon('back'), 'k-d k-back', backspace, { 'aria-label': 'Delete digit' }),
    cancelBtn, saveBtn);

  m.body.append(h('div', { class: 'sp' },
    h('div', { class: 'sp-head' }, nameEl, totalEl),
    h('div', { class: 'sp-turn' }, chipsEl),
    entryEl,
    previewEl,
    keys));

  function update() {
    const st = app.state;
    const base = S.totals(st, entry ? entry.id : null)[playerId] ?? 0;
    nameEl.textContent = entry ? `Edit · ${player.name}` : player.name;
    totalEl.textContent = `Total ${fmt(base)}`;

    const sr = text => h('span', { class: 'sr-only' }, text);
    if (parts.length) {
      refill(m, chipsEl,
        ...parts.map((n, i) => h('button', {
          class: 'chip', 'data-key': `chip-${i}`,
          onclick: () => {
            buzz(); parts.splice(i, 1); update();
            announce(`Removed ${spokenChange(n)}. Turn total ${spokenNum(S.sum(parts))}.`);
          },
        }, i === 0 ? fmt(n) : (n < 0 ? `− ${-n}` : `+ ${n}`), sr(' (remove)'), icon('close', 'chip-x'))),
        h('span', { class: 'chip-total' }, `= ${fmt(S.sum(parts))}`));
    } else {
      refill(m, chipsEl, h('span', { class: 'hint' }, 'Type a number, then Add. Add several to total them up.'));
    }

    fill(entryEl,
      sr('Typed number: '),
      h('span', { class: `sp-num${input ? '' : ' empty'}` }, (neg ? '−' : '') + (input || '0')),
      h('span', { class: 'caret', 'aria-hidden': 'true' }));

    const v = typed() ?? 0;
    const after = base + S.sum(parts) + v;
    fill(previewEl,
      h('span', null, fmt(base)), h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'), sr(' becomes '),
      h('strong', null, fmt(after)),
      after !== base ? h('span', { class: 'delta' }, `(${S.signed(after - base)})`) : null);

    signBtn.setAttribute('aria-pressed', neg ? 'true' : 'false');
    setOff(saveBtn, !entry && !parts.length && !input);
    setOff(addSaveBtn, !entry && !parts.length && !input);
    setOff(addBtn, !input);
  }

  m.refresh = () => {
    const st = app.state;
    if (!st || st.status !== 'playing' || !playerById(playerId) || (entry && !st.entries.some(e => e.id === entry.id))) {
      m.close();
      return;
    }
    update();
  };
  m.onKey = e => {
    if (app.modals[app.modals.length - 1] !== m) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^[0-9]$/.test(e.key)) digit(Number(e.key))();
    else if (e.key === 'Backspace') backspace();
    else if (e.key === '-' || e.key === '±') toggleSign();
    else if (e.key === 'Enter' && !isControl(document.activeElement)) { e.preventDefault(); if (input) add(); else save(); }
    else if (e.key === 'Escape') cancel();
  };
  update();
}

// ---------------------------------------------------------------- log, undo, menu

async function undo() {
  const s = app.state;
  const e = s.entries[s.entries.length - 1];
  if (!e) return;
  const ok = await ask({
    title: 'Undo last score?', message: entryLabel(e),
    buttons: [{ label: 'Undo', value: true, primary: true }, { label: 'Cancel', value: false }],
  });
  if (ok) dispatch({ type: 'delete', id: e.id });
}

function openLog() {
  const m = sheet('Log');
  m.el.classList.add('log');
  m.refresh = () => {
    const s = app.state;
    if (!s) { m.close(); return; }
    if (!s.entries.length) {
      refill(m, m.content, h('p', { class: 'empty' }, 'No scores yet.'));
      return;
    }
    const running = {};
    const after = new Map();
    for (const e of s.entries) {
      running[e.playerId] = (running[e.playerId] || 0) + S.sum(e.parts);
      after.set(e.id, running[e.playerId]);
    }
    const editable = s.status === 'playing';
    const time = ts => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const rows = [...s.entries].reverse().map(e => {
      const p = playerById(e.playerId) || { name: '?', color: '#666' };
      const total = S.sum(e.parts);
      return h('li', { class: 'log-row' },
        h('span', { class: 'dot', style: { background: p.color }, 'aria-hidden': 'true' }),
        h('div', { class: 'log-main' },
          h('div', { class: 'log-line' }, h('strong', null, p.name), ' ', h('span', { class: total < 0 ? 'neg' : 'pos' }, S.signed(total))),
          h('div', { class: 'log-sub' },
            e.parts.length > 1 ? `${S.formatParts(e.parts)} · ` : '',
            `total ${fmt(after.get(e.id))} · ${time(e.at)}`)),
        editable && h('button', { class: 'icon-only', 'aria-label': `Edit ${entryLabel(e)}, at ${time(e.at)}`, 'data-key': `edit-${e.id}`, onclick: () => openScorePanel(e.playerId, e) }, icon('edit')),
        editable && h('button', { class: 'icon-only danger', 'aria-label': `Delete ${entryLabel(e)}, at ${time(e.at)}`, 'data-key': `del-${e.id}`, onclick: async () => {
          const ok = await ask({ title: 'Delete this score?', message: entryLabel(e),
            buttons: [{ label: 'Delete', value: true, danger: true }, { label: 'Cancel', value: false }] });
          if (ok) dispatch({ type: 'delete', id: e.id });
        } }, icon('trash')));
    });
    refill(m, m.content,
      h('p', { class: 'log-count' }, `${s.entries.length} ${s.entries.length === 1 ? 'entry' : 'entries'}, newest first`),
      h('ul', { class: 'log-list', 'aria-label': 'Scores, newest first' }, rows));
  };
  m.refresh();
}

function openMenu() {
  const m = sheet('Menu');
  m.refresh = () => {
    const s = app.state;
    if (!s) { m.close(); return; }
    const items = [];
    if (app.role === 'guest') {
      items.push(h('p', { class: 'menu-note' }, app.guest?.connected
        ? 'You’re viewing a game shared from the main phone. Anyone can add scores.'
        : 'Disconnected from the main phone.'));
      items.push(h('button', { class: 'menu-item', 'data-key': 'leave', onclick: () => { m.close(); leaveGuest(); } }, 'Leave shared game'));
    } else {
      if (sharingSupported()) {
        const n = app.host ? app.host.connectedCount : 0;
        items.push(h('button', { class: 'menu-item', 'data-key': 'share', onclick: () => { m.close(); openShare(); } },
          icon('link'), h('span', null, 'Connect another phone', h('small', null, n ? `${n} connected` : 'Share this scoreboard on the same Wi-Fi'))));
      }
      const awake = h('input', {
        type: 'checkbox', class: 'switch', checked: s.settings.keepAwake, disabled: !wakeLockSupported(), 'data-key': 'awake',
        onchange: e => {
          const on = e.target.checked;
          const saved = loadSetup();
          if (saved) saveSetup({ ...saved, keepAwake: on });
          if (app.setupDraft) app.setupDraft.keepAwake = on;
          commit({ ...app.state, settings: { ...app.state.settings, keepAwake: on } });
        },
      });
      items.push(h('label', { class: 'menu-item option' },
        h('span', { class: 'option-text' }, 'Keep screen on', !wakeLockSupported() && h('small', null, 'Not supported in this browser')), awake));
      if (s.status === 'playing') {
        items.push(h('button', { class: 'menu-item danger', 'data-key': 'end', onclick: async () => {
          const ok = await ask({ title: 'End this game?', message: 'Final scores will be shown and the saved game will be cleared.',
            buttons: [{ label: 'End game', value: true, danger: true }, { label: 'Cancel', value: false }] });
          if (ok) { m.close(); dispatch({ type: 'end' }); }
        } }, 'End game'));
      }
    }
    items.push(h('p', { class: 'version' }, `Scorekeeper v${VERSION}`));
    refill(m, m.content, ...items);
  };
  m.refresh();
}

function openTarget() {
  const s = app.state;
  const t = S.totals(s);
  const reached = s.players.filter(p => t[p.id] >= s.settings.target).map(p => p.name);
  const top = S.standings(s).filter(r => r.rank === 1).map(r => r.name);
  const m = modal('dialog', { role: 'alertdialog', onKey: e => { if (e.key === 'Escape') dismiss(); } });
  m.isTarget = true;
  const dismiss = () => { app.targetDismissed = true; m.close(); };
  const buttons = [];
  if (app.role === 'local') {
    buttons.push(h('button', { class: 'btn primary', onclick: () => { m.close(); dispatch({ type: 'end' }); } }, 'End game'));
  }
  buttons.push(h('button', { class: 'btn', onclick: dismiss }, 'Keep playing'));
  m.body.append(h('div', { class: 'dialog-card' },
    m.title(`${reached.join(' & ')} reached ${s.settings.target}`),
    h('p', { class: 'winner', id: `${m.id}-msg` }, top.length > 1 ? `Tied for the win: ${top.join(' & ')}` : `${top[0]} wins!`),
    app.role === 'guest' ? h('p', null, 'The main phone can end the game.') : null,
    h('div', { class: 'dialog-buttons' }, buttons)));
  m.el.setAttribute('aria-describedby', `${m.id}-msg`);
  m.refresh = () => { if (!app.state || app.state.status !== 'playing' || !S.targetReached(app.state)) m.close(); };
}

// ---------------------------------------------------------------- final

function finalHeadline(s) {
  const rows = S.standings(s);
  const top = rows.filter(r => r.rank === 1);
  if (!s.entries.length) return 'No scores were entered';
  if (rows.length === 1) return `Final score: ${fmt(rows[0].score)}`;
  if (top.length === rows.length) return 'It’s a tie!';
  if (top.length > 1) return `Tie: ${top.map(r => r.name).join(' & ')}`;
  return `${top[0].name} wins!`;
}

function buildFinal() {
  const s = app.state;
  const rows = S.standings(s);
  const headline = finalHeadline(s);

  const buttons = app.role === 'local'
    ? [
      h('button', { class: 'btn primary big', onclick: () => { app.targetDismissed = false; dispatch({ type: 'rematch' }); } }, 'Rematch'),
      h('button', { class: 'btn', onclick: newGameFromFinal }, 'New game'),
    ]
    : [h('button', { class: 'btn', onclick: () => leaveGuest() }, 'Leave')];

  const sr = text => h('span', { class: 'sr-only' }, text);
  return h('main', { class: 'final' },
    h('div', { class: 'final-inner' },
      h('h1', { tabindex: '-1', 'data-screen-title': true }, 'Final scores'),
      h('p', { class: 'winner' }, headline),
      h('ol', { class: 'standings', 'aria-label': 'Standings' }, rows.map(r =>
        h('li', { style: { '--c': r.color } },
          h('span', { class: 'rank' }, sr('Place '), String(r.rank)),
          sr(', '),
          h('span', { class: 'name' }, r.name),
          sr(', '),
          h('span', { class: 'score' }, fmt(r.score), sr(Math.abs(r.score) === 1 ? ' point' : ' points'))))),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => copyResults(headline) }, icon('copy'), 'Copy'),
        canShare() ? h('button', { class: 'btn', onclick: () => shareResults(headline) }, icon('share'), 'Share') : null),
      s.entries.length ? h('button', { class: 'btn ghost', onclick: openLog }, icon('log'), 'View log') : null,
      ...buttons,
      app.role === 'guest' ? h('p', { class: 'menu-note' }, 'The main phone can start a rematch.') : null));
}

// Plain-text final standings, for pasting into a message or notes.
function resultsText(headline) {
  const s = app.state;
  const when = new Date(s.endedAt || Date.now()).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const lines = [`Scorekeeper – ${when}`, headline || finalHeadline(s)];
  if (s.settings.lowestWins) lines.push('(lowest score wins)');
  for (const r of S.standings(s)) lines.push(`${r.rank}. ${r.name} ${fmt(r.score)}`);
  return lines.join('\n');
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  const back = document.activeElement;
  const ta = h('textarea', { style: 'position:fixed;top:0;left:0;opacity:0', readonly: true, 'aria-hidden': 'true' });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  focusEl(back);
  return ok;
}

async function copyResults(headline) {
  toast(await copyText(resultsText(headline)) ? 'Final scores copied' : 'Couldn’t copy');
}

const canShare = () => typeof navigator.share === 'function';

async function shareResults(headline) {
  try {
    await navigator.share({ title: 'Final scores', text: resultsText(headline) });
  } catch (e) {
    if (e && e.name !== 'AbortError') toast('Couldn’t share');
  }
}

function newGameFromFinal() {
  app.host?.closeAll({ t: 'bye' });
  app.host = null;
  app.setupDraft = null; // reload from the saved setup
  app.state = null;
  persist();
  closeAllModals();
  render();
}

// ---------------------------------------------------------------- sharing: main phone

function ensureHost() {
  if (app.host) return app.host;
  const host = new Host({
    onMessage(msg, peer) {
      if (app.host !== host) return;
      if (msg.t === 'hello') {
        if (typeof msg.device !== 'string' || !msg.device) return;
        peer.device = msg.device;
        // The same phone connecting again: its old connection is dead, even
        // if the browser hasn't noticed yet, so stop counting it.
        for (const p of [...host.peers]) {
          if (p !== peer && p.device === msg.device) { p.replaced = true; host.drop(p); }
        }
        render();
        return;
      }
      if (app.role !== 'local' || !app.state || app.state.status !== 'playing') return;
      if (msg.t === 'action' && msg.action && ['add', 'update', 'delete'].includes(msg.action.type)) {
        commit(S.applyAction(app.state, msg.action));
      }
    },
    onStatus(peer) {
      if (app.host !== host) return;
      if (peer.status === 'open' && app.state) host.send(peer, { t: 'state', state: app.state });
      if (peer.status !== peer.announced) {
        if (peer.status === 'open' && !peer.announced) announce('A phone connected.');
        const wasConnected = peer.announced === 'open' || peer.announced === 'unstable';
        if (peer.status === 'closed' && wasConnected && !peer.replaced) announce('A phone disconnected.');
        peer.announced = peer.status;
      }
      if (peer.status === 'closed' && !peer.pendingInvite) host.drop(peer);
      render();
    },
  });
  app.host = host;
  return host;
}

const joinUrl = code => `${location.origin}${location.pathname}#join=${code}`;

async function shareText(text) {
  try {
    if (navigator.share) { await navigator.share({ title: 'Join my scoreboard', url: text }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Couldn’t copy'); }
}

function openShare() {
  if (app.role !== 'local' || !app.state) return;
  const host = ensureHost();
  const m = sheet('Connect another phone');
  let step = 'creating';
  let invite = null;
  let error = '';
  let scanner = null;
  let timer = null;

  const stopScan = () => { scanner?.stop(); scanner = null; };
  const clearInvite = () => {
    if (invite) { invite.peer.pendingInvite = false; if (invite.peer.status !== 'open') host.drop(invite.peer); }
    invite = null;
  };
  m.onClose = () => { stopScan(); clearTimeout(timer); clearInvite(); render(); };

  const newInvite = async () => {
    stopScan(); clearTimeout(timer); clearInvite();
    step = 'creating'; draw();
    try {
      invite = await host.invite();
      invite.peer.pendingInvite = true;
      if (!m.open) { clearInvite(); return; }
      step = 'invite';
    } catch (e) {
      error = `Couldn’t start sharing: ${e.message || e}`;
      step = 'error';
    }
    draw();
  };

  const useReply = async code => {
    stopScan();
    step = 'connecting'; draw();
    try {
      await host.acceptReply(invite.peer, code);
    } catch {
      error = 'That doesn’t look like a reply code from this invitation. Try again.';
      step = 'error'; draw();
      return;
    }
    timer = setTimeout(() => {
      if (step === 'connecting') {
        error = 'Couldn’t connect. Check that both phones are on the same Wi-Fi network, then try again.';
        step = 'error'; draw();
      }
    }, 20000);
  };

  const note = () => h('p', { class: 'fine' },
    'Both phones must be on the same Wi-Fi. Nothing goes through the internet or a server. If either phone locks or leaves this page, it will need to connect again.');

  function draw() {
    if (!m.open) return;
    if (step === 'connecting' && invite?.peer.status === 'closed') {
      clearTimeout(timer);
      error = 'The connection failed. Check that both phones are on the same Wi-Fi network, then try again.';
      step = 'error';
    }
    if (step === 'connecting' && invite?.peer.status === 'open') {
      clearTimeout(timer);
      invite.peer.pendingInvite = false;
      invite = null;
      step = 'connected';
      announce('Connected.');
    }
    const c = m.content;
    if (step === 'creating') {
      refill(m, c, h('div', { class: 'spinner', 'aria-hidden': 'true' }), h('p', { class: 'center', role: 'status' }, 'Preparing…'));
    } else if (step === 'invite') {
      const canvas = h('canvas', { class: 'qr', role: 'img', 'aria-label': 'QR code invitation for the other phone. If it can’t be scanned, use Send the link instead.' });
      const url = joinUrl(invite.code);
      try { drawQR(canvas, url, Math.min(340, window.innerWidth - 64)); } catch { /* too large */ }
      refill(m, c, 
        h('p', { class: 'step' }, h('b', null, '1.'), ' On the other phone, scan this with the camera app.'),
        h('div', { class: 'qr-wrap' }, canvas),
        h('button', { class: 'btn', onclick: () => shareText(url) }, 'Send the link instead'),
        h('p', { class: 'step' }, h('b', null, '2.'), ' It will show a reply code. Scan that here:'),
        cameraSupported() ? h('button', { class: 'btn primary', onclick: () => { step = 'scan'; draw(); } }, icon('camera'), 'Scan their reply') : null,
        h('button', { class: 'btn', onclick: () => { step = 'paste'; draw(); } }, 'Paste reply code'),
        note());
    } else if (step === 'scan') {
      const video = h('video', { class: 'scan-video', playsinline: true, muted: true, autoplay: true, 'aria-label': 'Camera view for scanning a QR code' });
      refill(m, c, 
        h('p', { class: 'step' }, 'Point the camera at the reply code on the other phone.'),
        h('div', { class: 'scan-box' }, video),
        h('div', { class: 'row' },
          h('button', { class: 'btn ghost', onclick: () => { stopScan(); step = 'invite'; draw(); } }, 'Back'),
          h('button', { class: 'btn ghost', onclick: () => { stopScan(); step = 'paste'; draw(); } }, 'Paste instead')));
      scanner = scanQR(video);
      scanner.result.then(useReply).catch(e => {
        if (e.cancelled || !m.open) return;
        error = e.message; step = 'error'; draw();
      });
    } else if (step === 'paste') {
      const ta = h('textarea', { class: 'code-input', placeholder: 'Paste the reply code', rows: 4, 'aria-label': 'Reply code' });
      refill(m, c, 
        h('p', { class: 'step' }, 'Paste the reply code from the other phone (it can copy it with “Copy code”).'),
        ta,
        h('div', { class: 'row' },
          h('button', { class: 'btn ghost', onclick: () => { step = 'invite'; draw(); } }, 'Back'),
          h('button', { class: 'btn primary', onclick: () => { if (ta.value.trim()) useReply(ta.value.trim()); } }, 'Connect')));
      ta.focus();
    } else if (step === 'connecting') {
      refill(m, c, h('div', { class: 'spinner', 'aria-hidden': 'true' }), h('p', { class: 'center', role: 'status' }, 'Connecting…'));
    } else if (step === 'connected') {
      const n = host.connectedCount;
      refill(m, c, 
        h('div', { class: 'success' }, icon('check'), 'Connected'),
        h('p', { class: 'center' }, `${n} ${n === 1 ? 'phone' : 'phones'} connected. Scores entered on any phone appear on all of them.`),
        h('button', { class: 'btn primary', onclick: newInvite }, 'Connect another phone'),
        h('button', { class: 'btn', onclick: () => m.close() }, 'Done'));
    } else if (step === 'error') {
      refill(m, c, 
        h('p', { class: 'error', role: 'alert' }, error),
        h('button', { class: 'btn primary', onclick: newInvite }, 'Try again'),
        h('button', { class: 'btn', onclick: () => m.close() }, 'Close'),
        note());
    }
  }

  m.refresh = () => { if (step === 'connecting' || step === 'connected') draw(); };
  newInvite();
}

// ---------------------------------------------------------------- sharing: joining phone

function openScanner({ title, hint, pasteLabel, onCode }) {
  const m = sheet(title);
  let scanner = null;
  const stop = () => { scanner?.stop(); scanner = null; };
  m.onClose = stop;

  const showPaste = () => {
    stop();
    const ta = h('textarea', { class: 'code-input', placeholder: pasteLabel, rows: 4, 'aria-label': pasteLabel });
    refill(m, m.content, 
      h('p', { class: 'step' }, pasteLabel),
      ta,
      h('div', { class: 'row' },
        cameraSupported() ? h('button', { class: 'btn ghost', onclick: showCamera }, 'Use camera') : null,
        h('button', { class: 'btn primary', onclick: () => { const v = ta.value.trim(); if (v) { m.close(); onCode(v); } } }, 'Connect')));
    ta.focus();
  };

  const showCamera = () => {
    const video = h('video', { class: 'scan-video', playsinline: true, muted: true, autoplay: true, 'aria-label': 'Camera view for scanning a QR code' });
    refill(m, m.content, 
      h('p', { class: 'step' }, hint),
      h('div', { class: 'scan-box' }, video),
      h('button', { class: 'btn ghost small', onclick: showPaste }, 'Paste instead'));
    scanner = scanQR(video);
    scanner.result.then(code => { m.close(); onCode(code); }).catch(e => {
      if (e.cancelled || !m.open) return;
      refill(m, m.content, h('p', { class: 'error', role: 'alert' }, e.message),
        h('button', { class: 'btn', onclick: showPaste }, 'Paste the code instead'));
    });
  };

  if (cameraSupported()) showCamera(); else showPaste();
}

function ensureGuest() {
  if (app.guest) return app.guest;
  app.guest = new Guest({
    onMessage(msg, peer) {
      if (!app.guest || peer !== app.guest.peer) return;
      if (msg.t === 'state' && S.isValidState(msg.state)) {
        const wasEnded = app.state?.status === 'ended';
        if (app.state && app.state.id !== msg.state.id) app.targetDismissed = false;
        app.state = msg.state;
        if (wasEnded && msg.state.status === 'playing') closeAllModals();
        render();
      } else if (msg.t === 'bye') {
        leaveGuest('The main phone stopped sharing this game.');
      }
    },
    onStatus(peer) {
      if (!app.guest || peer !== app.guest.peer) return;
      if (peer.status === 'open' && peer.announced !== 'open') {
        app.guest.send({ t: 'hello', device: deviceId() });
        announce('Connected to the main phone.');
      }
      if (peer.status === 'unstable') announce('Connection unstable.');
      peer.announced = peer.status;
      render();
    },
  });
  return app.guest;
}

async function startJoin(code) {
  closeAllModals();
  if (app.host) { app.host.closeAll({ t: 'bye' }); app.host = null; }
  app.role = 'guest';
  app.state = null;
  app.targetDismissed = false;
  app.join = { status: 'working' };
  render();
  const guest = ensureGuest();
  try {
    const reply = await guest.accept(code);
    if (app.role !== 'guest') return;
    app.join = { status: 'reply', reply };
  } catch (e) {
    if (app.role !== 'guest') return;
    app.join = { status: 'error', error: 'That code couldn’t be read. Ask the main phone for a new one.' };
  }
  render();
}

function buildJoin() {
  const j = app.join || { status: 'working' };
  let body;
  if (j.status === 'working') {
    body = [h('div', { class: 'spinner', 'aria-hidden': 'true' }), h('p', { class: 'center', role: 'status' }, 'Preparing…')];
  } else if (j.status === 'error') {
    body = [h('p', { class: 'error', role: 'alert' }, j.error), h('button', { class: 'btn', onclick: () => leaveGuest() }, 'Back')];
  } else {
    const canvas = h('canvas', { class: 'qr', role: 'img', 'aria-label': 'Reply code for the main phone to scan. If it can’t be scanned, use Copy code.' });
    try { drawQR(canvas, j.reply, Math.min(360, window.innerWidth - 48)); } catch { /* ignore */ }
    body = [
      h('p', { class: 'step big' }, 'Show this to the main phone'),
      h('p', { class: 'center muted' }, 'On the main phone, tap “Scan their reply” and point it at this code.'),
      h('div', { class: 'qr-wrap' }, canvas),
      h('p', { class: 'center waiting', role: 'status' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }), 'Waiting for the main phone…'),
      h('button', { class: 'btn', onclick: async () => {
        toast(await copyText(j.reply) ? 'Code copied' : 'Couldn’t copy');
      } }, 'Copy code'),
      h('button', { class: 'btn', onclick: () => leaveGuest() }, 'Cancel'),
      h('p', { class: 'fine' }, 'Both phones must be on the same Wi-Fi.'),
    ];
  }
  return h('main', { class: 'join' }, h('div', { class: 'join-inner' }, h('h1', { tabindex: '-1', 'data-screen-title': true }, 'Join a game'), ...body));
}

function leaveGuest(message) {
  const wasInGame = app.role === 'guest' && !!app.state;
  app.guest?.close();
  app.guest = null;
  app.role = 'local';
  app.join = null;
  app.state = loadSaved();
  // This phone's own game coming back isn't a new game: don't announce it as one.
  app.seen = null;
  app.targetDismissed = false;
  closeAllModals();
  render();
  if (message) toast(message, 4000);
  else if (wasInGame) announce('Left the shared game.');
  if (wasInGame && app.state) announce('Your own game is back.');
}

// ---------------------------------------------------------------- start

document.addEventListener('keydown', e => {
  const top = app.modals[app.modals.length - 1];
  if (!top) return;
  if (e.key === 'Tab') {
    // Keep Tab inside the open dialog.
    const items = focusables(top.el);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (!top.el.contains(active)) { e.preventDefault(); focusEl(e.shiftKey ? last : first); }
    else if (e.shiftKey && (active === first || !items.includes(active))) { e.preventDefault(); focusEl(last); }
    else if (!e.shiftKey && active === last) { e.preventDefault(); focusEl(first); }
    return;
  }
  if (top.onKey) top.onKey(e);
});

window.addEventListener('resize', () => { if (app.rendered === 'game') layoutTiles(); });
if ('ResizeObserver' in window) new ResizeObserver(() => { if (app.rendered === 'game') layoutTiles(); }).observe($app);

window.addEventListener('beforeunload', e => {
  if (app.host && app.host.connectedCount > 0) { e.preventDefault(); e.returnValue = ''; }
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// A join link: "#join=<code>". Returns the code and takes it out of the
// address bar, so a reload doesn't try to join again.
function takeJoinCode() {
  const m = location.hash.match(/join=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return m[1];
}

const cantJoinMessage = 'This browser can’t join shared games. Try another browser on this phone.';

// A join link opened while the app is already showing in this tab only
// changes the hash, so the page doesn't reload: handle it here too.
window.addEventListener('hashchange', async () => {
  const code = takeJoinCode();
  if (!code) return;
  if (!sharingSupported()) { toast(cantJoinMessage, 5000); return; }
  const n = app.host ? app.host.connectedCount : 0;
  if (n > 0) {
    const ok = await ask({
      title: 'Join another game?',
      message: `This phone is sharing its game with ${n === 1 ? 'another phone' : `${n} other phones`}. Joining will stop sharing. Your game is kept.`,
      buttons: [{ label: 'Join', value: true, primary: true }, { label: 'Cancel', value: false }],
    });
    if (!ok) return;
  }
  startJoin(code);
});

(function init() {
  const code = takeJoinCode();
  app.state = loadSaved();
  if (code && sharingSupported()) { startJoin(code); return; }
  render();
  if (code) toast(cantJoinMessage, 5000);
})();

// Exposed for automated testing only.
window.__scorekeeper = { app, dispatch, render };
