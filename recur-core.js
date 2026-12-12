// TerryPlanner repeat rules — shared by the desktop screen, the desktop server (Google Calendar copy) and the phone app.
// A weekly rule is { days:[0..6] }. A monthly rule keeps days:[] (older versions then show nothing instead of wrong dates)
// and adds rule: { t, n, adj, wd, months }.
//   t:'md'  day n of the month (n:-1 = last day); adj:'prev'|'next' moves a weekend/holiday to the working day before/after
//   t:'bd'  n-th working day of the month (n:-1 = last working day, -2 = second to last ...)
//   t:'nw'  n-th weekday wd of the month (n:-1 = last)
//   months: [1..12] the months it applies to (empty = every month), e.g. [3,6,9,12] for quarter ends
// off(ds) tells whether 'YYYY-MM-DD' is a weekend or holiday.
(function (root) {
  const p2 = n => String(n).padStart(2, '0');
  const step = (ds, k) => { const t = new Date(ds + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function monthDate(R, y, m, off) {
    if (R.months && R.months.length && !R.months.includes(m)) return null;
    const dim = new Date(Date.UTC(y, m, 0)).getUTCDate(), f = d => y + '-' + p2(m) + '-' + p2(d), n = +R.n || 1;
    if (R.t === 'md') {
      let ds = f(n < 0 ? dim : Math.min(n, dim)), g = 0;
      if (R.adj === 'prev') while (off(ds) && g++ < 20) ds = step(ds, -1);
      else if (R.adj === 'next') while (off(ds) && g++ < 20) ds = step(ds, 1);
      return ds;
    }
    if (R.t === 'bd') { const w = []; for (let d = 1; d <= dim; d++) if (!off(f(d))) w.push(f(d)); return (n > 0 ? w[n - 1] : w[w.length + n]) || null; }
    if (R.t === 'nw') {
      const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); let d = 1 + ((((+R.wd || 0) - first) % 7) + 7) % 7;
      if (n > 0) d += 7 * (n - 1); else while (d + 7 <= dim) d += 7;
      return d <= dim ? f(d) : null;
    }
    return null;
  }
  const isMonthly = r => !!(r && r.rule && r.rule.t);
  // does rule r fall on ds?
  function on(r, ds, off) {
    if (!r || ds < r.start || (r.end && ds > r.end)) return false;
    if (!isMonthly(r)) return (r.days || []).includes(new Date(ds + 'T00:00:00Z').getUTCDay());
    const y = +ds.slice(0, 4), m = +ds.slice(5, 7);
    for (const k of [0, -1, 1]) { let yy = y, mm = m + k; if (mm < 1) { mm = 12; yy--; } if (mm > 12) { mm = 1; yy++; } if (monthDate(r.rule, yy, mm, off) === ds) return true; }
    return false;
  }
  // every date of rule r between from and to (inclusive), sorted
  function dates(r, from, to, off, max) {
    const a = r.start > from ? r.start : from, z = r.end && r.end < to ? r.end : to, out = []; max = max || 5000;
    if (a > z) return out;
    if (!isMonthly(r)) { for (let d = a; d <= z && out.length < max; d = step(d, 1)) if ((r.days || []).includes(new Date(d + 'T00:00:00Z').getUTCDay())) out.push(d); return out; }
    let y = +a.slice(0, 4), m = +a.slice(5, 7) - 1; if (m < 1) { m = 12; y--; }
    const seen = new Set();
    for (let i = 0; i < 1300 && out.length < max; i++) {
      const ds = monthDate(r.rule, y, m, off);
      if (ds && ds >= a && ds <= z && !seen.has(ds)) { seen.add(ds); out.push(ds); }
      if (y + '-' + p2(m) > z.slice(0, 7)) break;
      if (++m > 12) { m = 1; y++; }
    }
    return out.sort();
  }
  const NTH = n => n === -1 ? '마지막' : n < 0 ? '끝에서 ' + (-n) + '번째' : n + '번째';
  function monthsLabel(ms) {
    const s = (ms || []).slice().sort((a, b) => a - b).join(',');
    if (!s || s === '1,2,3,4,5,6,7,8,9,10,11,12') return '매월';
    return ({ '3,6,9,12': '분기말월', '1,4,7,10': '분기초월', '6,12': '반기말월', '1,7': '반기초월' })[s] || ms.slice().sort((a, b) => a - b).join('·') + '월';
  }
  // short words for the rule, e.g. "매주 월·수", "분기말월 마지막 영업일", "매월 말일 (휴일이면 앞 영업일)"
  function label(r) {
    if (!isMonthly(r)) return '매주 ' + (r.days || []).map(x => DOW[x]).join('·');
    const R = r.rule, n = +R.n || 1, M = monthsLabel(R.months);
    if (R.t === 'md') return M + ' ' + (n < 0 ? '말일' : n + '일') + (R.adj === 'prev' ? ' (휴일이면 앞 영업일)' : R.adj === 'next' ? ' (휴일이면 다음 영업일)' : '');
    if (R.t === 'bd') return M + ' ' + (n === -1 ? '마지막 영업일' : n < 0 ? '끝에서 ' + (-n) + '번째 영업일' : n + '영업일');
    if (R.t === 'nw') return M + ' ' + NTH(n) + ' ' + DOW[+R.wd || 0] + '요일';
    return '';
  }
  const api = { on, dates, label, monthDate, isMonthly };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TPRecur = api;
})(typeof self !== 'undefined' ? self : this);
