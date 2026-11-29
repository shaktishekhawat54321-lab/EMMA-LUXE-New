/* ══════════════════════════════════════════════════════════════════════════
   Hash router
   ══════════════════════════════════════════════════════════════════════════ */

const routes = [];
let notFound = null;
let current = { path: '', params: {}, query: {} };
let beforeEach = null;

export function route(pattern, handler, meta = {}) {
  const keys = [];
  const rx = new RegExp('^' + pattern.replace(/:([A-Za-z0-9_]+)/g, (_, k) => {
    keys.push(k);
    return '([^/]+)';
  }).replace(/\*/g, '.*') + '$');
  routes.push({ pattern, rx, keys, handler, meta });
}

export function setNotFound(fn) { notFound = fn; }
export function setGuard(fn) { beforeEach = fn; }

export function navigate(path, { replace = false } = {}) {
  const target = path.startsWith('#') ? path : '#' + path;
  if (location.hash === target) return resolve();
  if (replace) {
    // replaceState does not fire hashchange, so resolve explicitly.
    history.replaceState(null, '', target);
    return resolve();
  }
  location.hash = target;
}

export function back(fallback = '/') {
  if (history.length > 1) history.back();
  else navigate(fallback);
}

export function currentRoute() { return { ...current }; }

export function resolve() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart] = hash.split('?');
  const path = pathPart || '/';

  const query = {};
  if (queryPart) {
    new URLSearchParams(queryPart).forEach((v, k) => { query[k] = v; });
  }

  for (const r of routes) {
    const m = r.rx.exec(path);
    if (!m) continue;
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    current = { path, params, query, meta: r.meta, pattern: r.pattern };

    if (beforeEach) {
      const verdict = beforeEach(current);
      if (verdict === false) return;
      if (typeof verdict === 'string') return navigate(verdict, { replace: true });
    }
    return r.handler(params, query, current);
  }

  if (notFound) notFound(path);
}

let started = false;

/** Idempotent: safe to call again after a sign-in. */
export function start() {
  if (!started) {
    started = true;
    window.addEventListener('hashchange', resolve);
  }
  resolve();
}
