/* ══════════════════════════════════════════════════════════════════════════
   Tiny observable store
   ══════════════════════════════════════════════════════════════════════════ */

const state = {
  user: null,
  settings: {},
  catalogue: { offices: [], workTypes: [], landClasses: [], pattaTypes: [], partyRoles: [], priorities: [] },
  alerts: { list: [], unread: 0 },
  online: navigator.onLine,
  pushState: 'unknown',   // unknown | unsupported | denied | granted | subscribed
  booted: false
};

const subs = new Map();

export const store = {
  get(key) { return key ? state[key] : state; },

  set(patch) {
    const changed = [];
    Object.keys(patch).forEach(k => {
      if (state[k] !== patch[k]) { state[k] = patch[k]; changed.push(k); }
    });
    changed.forEach(k => (subs.get(k) || []).forEach(fn => { try { fn(state[k], state); } catch (e) { console.error(e); } }));
    (subs.get('*') || []).forEach(fn => { try { fn(state); } catch (e) { console.error(e); } });
    return state;
  },

  on(key, fn) {
    if (!subs.has(key)) subs.set(key, []);
    subs.get(key).push(fn);
    return () => {
      const arr = subs.get(key) || [];
      const i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    };
  },

  /* Derived helpers */
  isAdmin()   { return state.user && state.user.role === 'admin'; },
  isManager() { return state.user && ['admin', 'manager'].includes(state.user.role); },
  setting(key, dflt) {
    const v = state.settings[key];
    return (v === undefined || v === '' || v === null) ? dflt : v;
  },
  flag(key, dflt = true) {
    const v = state.settings[key];
    if (v === undefined || v === '' || v === null) return dflt;
    return v === true || String(v).toLowerCase() === 'true' || String(v) === '1';
  },
  numSetting(key, dflt) {
    const n = parseFloat(state.settings[key]);
    return isNaN(n) ? dflt : n;
  },
  office(id) { return state.catalogue.offices.find(o => o.id === id) || null; },
  workType(id) { return state.catalogue.workTypes.find(t => t.id === id) || null; }
};

window.addEventListener('online',  () => store.set({ online: true }));
window.addEventListener('offline', () => store.set({ online: false }));
