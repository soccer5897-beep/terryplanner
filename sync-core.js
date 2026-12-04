// TerryPlanner sync core — shared by the desktop app (Node) and the phone app (browser).
// Three-way merge of the schedule parts of data.json: base (last synced copy), local, remote.
// Every task / period / repeating rule / per-day state is one entity; an entity changed on only
// one side takes that side, changed on both takes the newer document, deleted on one side stays deleted.
(function (root) {
  const SYNC_KEYS = ['tasks', 'spans', 'recurring', 'recurState', 'leave', 'holidays', 'extDone', 'extImp', 'extNote'];
  const stable = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)) ? Object.keys(x).sort().reduce((o, kk) => (o[kk] = x[kk], o), {}) : x);
  function flatten(d) {
    const m = {}; d = d || {};
    Object.keys(d.tasks || {}).forEach(ds => (d.tasks[ds] || []).forEach((t, i) => { if (t && t.id) m['t:' + t.id] = stable({ ds, pos: i, t }); }));
    (d.spans || []).forEach(s => { if (s && s.id) m['s:' + s.id] = stable(s); });
    (d.recurring || []).forEach(r => { if (r && r.id) m['r:' + r.id] = stable(r); });
    [['recurState', 'rs'], ['leave', 'lv'], ['holidays', 'h'], ['extDone', 'xd'], ['extImp', 'xi'], ['extNote', 'xn']].forEach(([k, p]) => {
      const o = d[k] || {}; Object.keys(o).forEach(kk => { if (o[kk] != null) m[p + ':' + kk] = stable(o[kk]); });
    });
    return m;
  }
  function build(m, into) {
    const d = Object.assign({}, into || {}), tl = [];
    d.tasks = {}; d.spans = []; d.recurring = []; d.recurState = {}; d.leave = {}; d.holidays = {}; d.extDone = {}; d.extImp = {}; d.extNote = {};
    const P = { rs: 'recurState', lv: 'leave', h: 'holidays', xd: 'extDone', xi: 'extImp', xn: 'extNote' };
    Object.keys(m).forEach(k => {
      const i = k.indexOf(':'), p = k.slice(0, i), id = k.slice(i + 1), v = JSON.parse(m[k]);
      if (p === 't') tl.push(v); else if (p === 's') d.spans.push(v); else if (p === 'r') d.recurring.push(v); else if (P[p]) d[P[p]][id] = v;
    });
    tl.sort((a, b) => a.ds < b.ds ? -1 : a.ds > b.ds ? 1 : (a.pos - b.pos) || (a.t.id < b.t.id ? -1 : 1));
    tl.forEach(x => (d.tasks[x.ds] = d.tasks[x.ds] || []).push(x.t));
    d.spans.sort((a, b) => (a.start || '').localeCompare(b.start || '') || (a.id < b.id ? -1 : 1));
    return d;
  }
  // returns {data, changedLocal, changedRemote, conflicts}
  function merge(base, local, remote) {
    const B = flatten(base), L = flatten(local), R = flatten(remote), M = {};
    const lt = (local && local.updatedAt) || 0, rt = (remote && remote.updatedAt) || 0;
    let conflicts = 0;
    new Set([...Object.keys(B), ...Object.keys(L), ...Object.keys(R)]).forEach(k => {
      const b = B[k], l = L[k], r = R[k]; let v;
      if (l === r) v = l; else if (l === b) v = r; else if (r === b) v = l;
      else { conflicts++; v = (l === undefined) ? r : (r === undefined) ? l : (rt > lt ? r : l); }
      if (v !== undefined) M[k] = v;
    });
    const data = build(M, local);
    const sig = x => stable(Object.keys(x).sort().map(k => [k, x[k]]));
    const ms = sig(M);
    return { data, changedLocal: ms !== sig(L), changedRemote: ms !== sig(R), conflicts };
  }
  // schedule-only copy (what goes to the cloud and into the sync base)
  function pick(d) { const o = { app: 'TerryPlanner', v: 1 }; SYNC_KEYS.forEach(k => { if (d && d[k] != null) o[k] = d[k]; }); o.updatedAt = (d && d.updatedAt) || Date.now(); return o; }
  const api = { merge, pick, flatten, build, SYNC_KEYS };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.TPSync = api;
})(typeof self !== 'undefined' ? self : this);
