/* ══════════════════════════════════════════════════════════════════════════
   Theme — mode, accent, density, font scale, contrast, motion
   Per-user, saved on the device, with the Admin's defaults as the baseline.
   ══════════════════════════════════════════════════════════════════════════ */

const KEY = 'bt.theme';

export const ACCENTS = [
  { id: 'indigo',  name: 'Indigo',  hex: '#6366f1' },
  { id: 'sky',     name: 'Sky',     hex: '#0ea5e9' },
  { id: 'teal',    name: 'Teal',    hex: '#14b8a6' },
  { id: 'emerald', name: 'Emerald', hex: '#10b981' },
  { id: 'amber',   name: 'Amber',   hex: '#f59e0b' },
  { id: 'rose',    name: 'Rose',    hex: '#f43f5e' },
  { id: 'violet',  name: 'Violet',  hex: '#8b5cf6' },
  { id: 'slate',   name: 'Slate',   hex: '#475569' }
];

const DEFAULTS = {
  mode: 'auto',        // auto | light | dark
  accent: 'indigo',
  density: 'comfortable',
  fontScale: 100,
  contrast: 'normal',  // normal | high
  motion: 'on'         // on | off
};

let current = { ...DEFAULTS };

function read() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...DEFAULTS }; }
}

function write(t) {
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch {}
}

const mq = window.matchMedia('(prefers-color-scheme: dark)');

export function apply(theme = current) {
  current = { ...DEFAULTS, ...theme };
  const root = document.documentElement;
  const dark = current.mode === 'dark' || (current.mode === 'auto' && mq.matches);

  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.accent = current.accent;
  root.dataset.density = current.density;
  root.dataset.contrast = current.contrast;
  root.dataset.motion = current.motion;
  root.style.setProperty('--fs', (Number(current.fontScale) || 100) / 100);

  const accent = ACCENTS.find(a => a.id === current.accent) || ACCENTS[0];
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.content = dark ? '#0b1020' : accent.hex;

  return current;
}

export function get() { return { ...current }; }

export function set(patch) {
  const next = { ...current, ...patch };
  write(next);
  return apply(next);
}

export function reset() {
  try { localStorage.removeItem(KEY); } catch {}
  return apply(DEFAULTS);
}

/** Seed from the Admin's org-wide defaults the first time this device runs. */
export function init(serverDefaults = {}) {
  let stored = null;
  try { stored = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}

  if (!stored) {
    const seeded = {
      mode: serverDefaults['theme.mode'] || DEFAULTS.mode,
      accent: serverDefaults['theme.accent'] || DEFAULTS.accent,
      density: serverDefaults['theme.density'] || DEFAULTS.density,
      fontScale: Number(serverDefaults['theme.font_scale']) || DEFAULTS.fontScale,
      contrast: DEFAULTS.contrast,
      motion: DEFAULTS.motion
    };
    write(seeded);
    return apply(seeded);
  }
  return apply(read());
}

mq.addEventListener('change', () => { if (current.mode === 'auto') apply(current); });

/* Paint immediately, before the app boots, so there is no flash. */
apply(read());
