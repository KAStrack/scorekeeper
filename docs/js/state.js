// Game state: pure functions only. The same reducer runs on the main phone
// for its own actions and for actions sent from connected phones.

// The first eight are clearly different from each other and are used first
// when colours are handed out at random; the rest are extra choices.
// Every colour gives white text a contrast ratio of at least 4.5:1 (WCAG AA).
export const COLORS = [
  { hex: '#d33838', name: 'Red' }, { hex: '#1a75c6', name: 'Blue' },
  { hex: '#278439', name: 'Green' }, { hex: '#c64c0a', name: 'Orange' },
  { hex: '#7048e8', name: 'Violet' }, { hex: '#0b7f92', name: 'Teal' },
  { hex: '#c2255c', name: 'Pink' }, { hex: '#8d5524', name: 'Brown' },
  { hex: '#4f7f0b', name: 'Lime' }, { hex: '#9c36b5', name: 'Purple' },
  { hex: '#1864ab', name: 'Navy' }, { hex: '#a61e4d', name: 'Wine' },
  { hex: '#495a75', name: 'Slate' }, { hex: '#3b5bdb', name: 'Indigo' },
  { hex: '#087f5b', name: 'Emerald' }, { hex: '#966b00', name: 'Gold' },
];
export const PALETTE = COLORS.map(c => c.hex);
export const colorName = hex => (COLORS.find(c => c.hex === hex) || { name: 'Custom' }).name;

// Colours used before version 0.3.0, mapped to their accessible replacements.
const LEGACY = [
  '#d64545', '#1c7ed6', '#2f9e44', '#e8590c', '#7048e8', '#0c8599', '#c2255c', '#8d5524',
  '#5c940d', '#9c36b5', '#1864ab', '#a61e4d', '#495a75', '#3b5bdb', '#087f5b', '#b07d00',
];
export function migrateColor(hex) {
  if (PALETTE.includes(hex)) return hex;
  const i = LEGACY.indexOf(hex);
  return i >= 0 ? PALETTE[i] : null;
}
const PRIMARY = PALETTE.slice(0, 8);

export function uid() {
  if (globalThis.crypto && crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// A random colour not already in `used` (falls back to any colour once the
// palette is exhausted).
export function randomColor(used = []) {
  const freePrimary = PRIMARY.filter(c => !used.includes(c));
  const free = PALETTE.filter(c => !used.includes(c));
  const pool = freePrimary.length ? freePrimary : free.length ? free : PALETTE;
  return shuffle(pool)[0];
}

// A target score has to be at least 1: everyone starts on 0, so a target of 0
// would be "reached" before anyone had played.
export const validTarget = t => (Number.isInteger(t) && t > 0 ? t : null);

export function newGame(players, settings) {
  return {
    v: 1,
    id: uid(),
    createdAt: Date.now(),
    players: players.map(p => ({ id: p.id || uid(), name: p.name, color: p.color })),
    settings: {
      lowestWins: !!settings.lowestWins,
      target: validTarget(settings.target),
      keepAwake: settings.keepAwake !== false,
      faceToFace: !!settings.faceToFace && players.length === 2,
    },
    entries: [],
    status: 'playing',
  };
}

export const sum = arr => arr.reduce((a, b) => a + b, 0);

// A number for display, with a real minus sign: "−5".
export const num = n => (n < 0 ? `−${-n}` : `${n}`);

export function totals(state, excludeEntryId = null) {
  const t = {};
  for (const p of state.players) t[p.id] = 0;
  for (const e of state.entries) {
    if (e.id === excludeEntryId) continue;
    if (e.playerId in t) t[e.playerId] += sum(e.parts);
  }
  return t;
}

export function lastChange(state, playerId) {
  for (let i = state.entries.length - 1; i >= 0; i--) {
    if (state.entries[i].playerId === playerId) return sum(state.entries[i].parts);
  }
  return null;
}

// Players sorted best-first, with shared ranks for ties.
export function standings(state) {
  const t = totals(state);
  const dir = state.settings.lowestWins ? 1 : -1;
  const rows = state.players.map((p, i) => ({ ...p, score: t[p.id], order: i }));
  rows.sort((a, b) => (a.score - b.score) * dir || a.order - b.order);
  let rank = 0;
  rows.forEach((r, i) => {
    if (i === 0 || r.score !== rows[i - 1].score) rank = i + 1;
    r.rank = rank;
  });
  return rows;
}

export function leaderIds(state) {
  if (state.players.length < 2 || state.entries.length === 0) return [];
  const rows = standings(state);
  const top = rows.filter(r => r.rank === 1);
  if (top.length === rows.length) return []; // everyone tied
  return top.map(r => r.id);
}

function joinNames(names) {
  if (names.length <= 1) return names.join('');
  if (names.length === 2) return names.join(' & ');
  return names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1];
}

const pts = n => `${n} ${Math.abs(n) === 1 ? 'point' : 'points'}`;

export function leaderText(state) {
  const rows = standings(state);
  if (rows.length === 1) return `${rows[0].name}: ${num(rows[0].score)}`;
  if (state.entries.length === 0) return 'No scores yet';
  const top = rows.filter(r => r.rank === 1);
  if (top.length === rows.length) return `All tied on ${num(top[0].score)}`;
  const next = rows[top.length];
  const gap = Math.abs(top[0].score - next.score);
  if (top.length > 1) {
    return `${joinNames(top.map(r => r.name))} tied, ${pts(gap)} ahead of ${next.name}`;
  }
  return `${top[0].name} leads by ${pts(gap)}`;
}

export function targetReached(state) {
  const target = validTarget(state.settings.target);
  if (target == null) return false;
  const t = totals(state);
  return state.players.some(p => t[p.id] >= target);
}

export function formatParts(parts) {
  return parts.map((n, i) => {
    if (i === 0) return n < 0 ? `−${-n}` : `${n}`;
    return n < 0 ? `− ${-n}` : `+ ${n}`;
  }).join(' ');
}

export const signed = n => (n < 0 ? `−${-n}` : `+${n}`);

const cleanParts = parts =>
  Array.isArray(parts) ? parts.map(Number).filter(n => Number.isFinite(n)) : [];

// Apply an action and return the new state (never mutates the input).
export function applyAction(state, action) {
  if (!state || !action) return state;
  switch (action.type) {
    case 'add': {
      const e = action.entry;
      if (!e || state.status !== 'playing') return state;
      if (state.entries.some(x => x.id === e.id)) return state;
      if (!state.players.some(p => p.id === e.playerId)) return state;
      const parts = cleanParts(e.parts);
      if (!parts.length) return state;
      return { ...state, entries: [...state.entries, { id: e.id, playerId: e.playerId, parts, at: e.at || Date.now() }] };
    }
    case 'update': {
      const parts = cleanParts(action.parts);
      if (!parts.length) return applyAction(state, { type: 'delete', id: action.id });
      return { ...state, entries: state.entries.map(e => (e.id === action.id ? { ...e, parts } : e)) };
    }
    case 'delete':
      return { ...state, entries: state.entries.filter(e => e.id !== action.id) };
    case 'end':
      return { ...state, status: 'ended', endedAt: Date.now() };
    case 'rematch': {
      const g = newGame(state.players, state.settings);
      g.players = state.players.map(p => ({ ...p }));
      return g;
    }
    default:
      return state;
  }
}

export function migrateState(s) {
  return {
    ...s,
    players: s.players.map(p => ({ ...p, color: migrateColor(p.color) || randomColor() })),
    settings: { ...s.settings, target: validTarget(s.settings.target) },
  };
}

export function isValidState(s) {
  return !!s && s.v === 1 && Array.isArray(s.players) && s.players.length > 0 &&
    Array.isArray(s.entries) && s.settings && typeof s.status === 'string';
}
