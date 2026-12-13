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
  // Same schedule arriving twice under different ids (another PC or the phone had the same past schedule,
  // e.g. imported separately): one task the user sees twice on the same day. When such a pair is made of an
  // item that is new on one side only and an item from the other side, keep one (the older-synced one, else the
  // smaller id) and fold done / important / memo into it. Duplicates made on purpose on one device are left alone.
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
  function dedupe(M, B, L, R) {
    const side = k => (k in B) ? 'B' : (k in L && !(k in R)) ? 'L' : (k in R && !(k in L)) ? 'R' : 'X';
    const groups = {};
    Object.keys(M).forEach(k => {
      const p = k.slice(0, 2); if (p !== 't:' && p !== 's:') return;
      const v = JSON.parse(M[k]), g = p === 't:' ? 't|' + v.ds + '|' + norm(v.t.text) + '|' + (v.t.time || '') : 's|' + norm(v.text) + '|' + v.start + '|' + v.end;
      (groups[g] = groups[g] || []).push({ k, v, s: side(k) });
    });
    Object.values(groups).forEach(a => {
      if (a.length < 2) return;
      const newL = a.filter(x => x.s === 'L'), newR = a.filter(x => x.s === 'R');
      // only a cross pair counts: the same item new on this side AND new on the other side (first connection,
      // or typed on both before they synced). A copy made on one device after syncing is left alone.
      if (!newL.length || !newR.length) return;
      // pair them up: as many copies go as there are pairs, from the side whose ids sort later,
      // so every device makes the same choice whichever side is "local" there
      const minId = arr => arr.map(x => x.k).sort()[0];
      const keepSide = minId(newL) <= minId(newR) ? newL : newR, dropSide = keepSide === newL ? newR : newL;
      const pairs = Math.min(newL.length, newR.length);
      const keep = a.find(x => x.s === 'B') || keepSide.slice().sort((x, y) => x.k < y.k ? -1 : 1)[0], kt = keep.k.startsWith('t:') ? keep.v.t : keep.v;
      dropSide.slice().sort((x, y) => x.k < y.k ? -1 : 1).slice(0, pairs).forEach(x => {
        const ot = x.k.startsWith('t:') ? x.v.t : x.v;
        if (ot.done) kt.done = true; if (ot.imp) kt.imp = true;
        if (ot.note && ot.note !== kt.note) kt.note = kt.note ? kt.note + '\n' + ot.note : ot.note;
        delete M[x.k];
      });
      M[keep.k] = stable(keep.v);
    });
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
    dedupe(M, B, L, R);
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
