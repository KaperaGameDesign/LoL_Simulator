// Page state (docs/UI_PLAN.md §1): two setups (A, B), the shared target and fight mode.
// Kept in localStorage: reloads keep both columns.
// "Copy link" puts the whole state in the URL (#s=...), and opening such a link loads it instead of the saved state.

const KEY = 'loltool.state.v1';
export const ROLES = ['top', 'jungle', 'mid', 'bot', 'support'];
export const ITEM_SLOTS = 7; // 6 + the Bot quest boots slot (index 6)

export function emptyColumn() {
  return {
    champion: null, level: 11, ranks: { Q: 0, W: 0, E: 0, R: 0 }, autoRanks: true, role: null, quest: false,
    items: Array(ITEM_SLOTS).fill(0),
    primary: 8000, perks: [null, null, null, null], secondary: 8100, secondaryPerks: [], shards: [null, null, null],
    summoners: [0, 0], spellbook: [],
    inputs: {},
    misc: { minute: 20, red: false, blue: false, elder: false, baron: false, elixir: 0, force: false },
    combatStats: false, expandStats: false,
    prestack: false, prestackValues: {},
    /** Combat conditions the simulation cannot know (Unflinching under CC), by source and control id: on for the whole fight. */
    assume: {},
    priority: null, burst: null, rotation: [], combatStart: null,
  };
}

export function emptyState() {
  return {
    v: 4, autoDistance: true, movement: 'approach', reactionMs: 0, assumeNearby: true,
    cols: [emptyColumn(), emptyColumn()],
    target: { hp: 3000, bonusHp: 0, armor: 80, mr: 60, shield: 0, distance: 600 },
    mode: 'burst',
    seconds: 30,
    crit: 'expected',
    /** Fight results: damage, or survivability, healing and shields. */
    view: 'damage',
    survType: 'physical',
    grievous: { self: false, ally: false },
    /** Survivability: the target's attacks (0 attacks per second: a steady stream) and an ally's Knight's Vow on you. */
    enemy: { attackSpeed: 1, critChance: 0, worthy: false },
  };
}

/** First visit: an example to start from (Xerath and Jinx with their burst combos). */
export function demoState(runesFromIds) {
  const s = emptyState();
  s.cols[0] = {
    ...s.cols[0], champion: 'Xerath', level: 11, role: 'mid', items: [3020, 6655, 3089, 0, 0, 0, 0], summoners: [4, 14],
    ...runesFromIds([8229, 8226, 8210, 8237, 8345, 8347, 5008, 5008, 5001]),
    rotation: [{ do: 'E' }, { do: 'W', center: true }, { do: 'Q' }, { do: 'R' }, { do: 'active', summoner: 14, concurrent: true }],
  };
  s.cols[1] = {
    ...s.cols[1], champion: 'Jinx', level: 13, role: 'bot', items: [3006, 3031, 3094, 3036, 0, 0, 0], summoners: [4, 7],
    ...runesFromIds([8008, 9111, 9104, 8017, 8139, 8135, 5005, 5008, 5001]),
    rotation: [{ do: 'W' }, { do: 'E' }, { do: 'Q' }, { do: 'AA' }, { do: 'AA' }, { do: 'AA' }, { do: 'R' }],
  };
  return s;
}

/** Fills missing fields after loading an older or partial state. */
export function upgrade(s, linked = false) {
  const base = emptyState();
  const out = { ...base, ...s, target: { ...base.target, ...s.target } };
  out.enemy = { ...base.enemy, ...s.enemy };
  out.v = base.v;
  // Old saves always contained a zero even when the user never opened survival.
  if (!linked && (s.v ?? 1) < 3 && out.enemy.attackSpeed === 0) out.enemy.attackSpeed = 1;
  if ((s.v ?? 1) < 2) {
    // v1 always saved 600, even for an untouched input. Preserve explicit distances in links.
    out.autoDistance = s.target?.distance == null || (!linked && s.target.distance === 600);
    out.movement = linked ? 'legacy' : 'approach';
  }
  delete out.primaryOnly; // The UI always shows primary and multi-target damage side by side.
  if (!['approach', 'kite', 'stand', 'legacy'].includes(out.movement)) out.movement = base.movement;
  if (!Number.isFinite(out.reactionMs)) out.reactionMs = 0;
  out.reactionMs = Math.max(0, Math.min(2000, out.reactionMs));
  out.cols = [0, 1].map((i) => {
    const c = { ...emptyColumn(), ...(s.cols?.[i] ?? {}) };
    if ((s.v ?? 1) < 4 && c.champion === 'Katarina' && c.burst === 'E W AA Q R E AA') {
      c.burst = 'E W AA Q R E AA (dagger only)';
    }
    c.misc = { ...emptyColumn().misc, ...c.misc };
    if (!Array.isArray(c.items)) c.items = [];
    if (!Array.isArray(c.rotation)) c.rotation = [];
    if (!Array.isArray(c.priority)) c.priority = null;
    c.items = [...c.items, ...Array(ITEM_SLOTS).fill(0)].slice(0, ITEM_SLOTS);
    return c;
  });
  return out;
}

// ------------------------------------------------------------------ load / save

function fromHash() {
  const m = location.hash.match(/^#s=(.+)$/);
  if (!m) return null;
  try {
    const json = new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export function loadState(runesFromIds) {
  const linked = fromHash();
  if (linked) {
    history.replaceState(null, '', location.pathname); // the link is read once; from now on localStorage
    return upgrade(linked, true);
  }
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return upgrade(JSON.parse(saved));
  } catch { /* broken storage: start over */ }
  return demoState(runesFromIds);
}

export function saveState(S) {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch { /* storage full or blocked: the page still works */ }
}

export function linkFor(S) {
  const bytes = new TextEncoder().encode(JSON.stringify(S));
  const b64 = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${location.origin}${location.pathname}#s=${b64}`;
}
