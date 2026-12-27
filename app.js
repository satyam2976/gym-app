// App logic. Everything saved is a document in S.docs, keyed by path:
//   profile, plan, custom, sessions/<date>_<day>, food/<date>, body/<date>
// Each write goes to this phone's storage first. Inside Claude it goes to the viewer's private database right after;
// on the app's own address (SOLO) the phone is the only place, so there is a backup file instead.
{
  // ---------- helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const num = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
  const kg = n => String(Math.round(n * 100) / 100);
  const int = n => Math.round(n).toLocaleString('en-IN');
  const copy = v => JSON.parse(JSON.stringify(v));
  const p2 = n => String(n).padStart(2, '0');
  const iso = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const day0 = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const plus = (s, n) => { const d = day0(s); d.setDate(d.getDate() + n); return iso(d); };
  const gap = (a, b) => Math.round((day0(b) - day0(a)) / 864e5);
  const WD = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const LONG = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
  const dow = s => WD[(day0(s).getDay() + 6) % 7];
  const monday = s => plus(s, -WD.indexOf(dow(s)));
  const nice = s => day0(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const ago = s => { const n = gap(s, iso()); return n <= 0 ? 'aaj' : n === 1 ? 'kal' : n < 14 ? `${n} din pehle` : nice(s); };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const TICK = '<svg viewBox="0 0 24 24" class="tick" aria-hidden="true"><path d="M5 13l5 5L20 7"/></svg>';
  const media = q => matchMedia(q).matches;
  const SOLO = !window.claude; // opened on its own address, not inside Claude: no login, no account
  const ICON = navigator.standalone === true || media('(display-mode: standalone)'); // started from the Home Screen
  const IOS = 'standalone' in navigator || /iPhone|iPad|iPod/.test(navigator.userAgent), PC = media('(hover: hover) and (pointer: fine)');

  const S = {
    tab: 'workout', day: null, open: {}, ed: null, edit: false, again: {}, draft: {}, form: {}, mus: null, strx: null, bday: null,
    sheet: null, rest: null, just: null, ai: {}, docs: {}, dirty: {}, uid: 'local', cached: false, sync: SOLO ? 'local' : 'wait', err: '', v: 0,
  };
  const view = $('#view'), dlg = $('#sheet');

  // ---------- saving ----------
  const box = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch { /* nothing was stored */ } },
  };
  function keep() {
    S.v++;
    const ok = box.set('gym6:' + S.uid, { docs: S.docs, dirty: S.dirty });
    if (SOLO) { S.err = ok ? '' : 'Phone mein save nahi ho raha. Body tab se abhi backup lo.'; paintSync(); } // inside Claude the database still has it
  }
  function useCache(uid) {
    const c = box.get('gym6:' + uid) || { docs: {}, dirty: {} };
    if (uid !== 'local' && S.uid === 'local') { // sets logged before the account answered move into the account
      for (const p in S.dirty) if (S.docs[p] && !(c.docs[p]?.at > S.docs[p].at)) { c.docs[p] = S.docs[p]; c.dirty[p] = S.dirty[p]; }
      box.del('gym6:local');
    }
    Object.assign(S, { uid, docs: c.docs, dirty: c.dirty, cached: Object.keys(c.docs).length > 0 });
    box.set('gym6:last', uid);
    keep();
  }

  let db = null, base = '';
  const ready = {}, busy = {}, timers = {}, tries = {};
  const group = p => p.includes('/') ? p.split('/')[0] : 'root';
  const ref = p => db.doc(p.includes('/') ? `${base}/lists/${p}` : `${base}/${p}`);

  function put(p, data) {
    if (S.sync === 'wait' && !S.cached) { toast('Ek second, aapka data aa raha hai.'); return false; }
    const t = Date.now();
    if (data) S.docs[p] = { ...copy(data), at: t }; else delete S.docs[p];
    S.dirty[p] = t;
    keep();
    clearTimeout(timers[p]);
    timers[p] = setTimeout(flush, 500, p);
    return true;
  }
  async function flush(p) {
    if (!db || !ready[group(p)] || busy[p] || !S.dirty[p]) return;
    busy[p] = true;
    const t = S.dirty[p];
    let wait = 0;
    try {
      if (S.docs[p]) await ref(p).set(copy(S.docs[p])); else await ref(p).delete();
      if (S.dirty[p] === t) delete S.dirty[p];
      tries[p] = 0; S.err = '';
    } catch (e) {
      tries[p] = (tries[p] || 0) + 1;
      if (e?.code === 'quota_exceeded') { S.err = 'Storage bhar gaya hai: History se purane workout hatao.'; wait = -1; }
      else if (['unavailable', 'resource_exhausted'].includes(e?.code)) { wait = Math.min(60, 4 * 2 ** tries[p]) * 1000 * (1 + Math.random() / 3); if (tries[p] > 1) S.err = 'Sync ruka hua hai. Data phone mein safe hai.'; }
      else { S.err = 'Account mein save nahi ho raha. Data sirf is phone par hai.'; wait = -1; }
    }
    busy[p] = false;
    keep(); paintSync();
    if (S.dirty[p] && wait >= 0) setTimeout(flush, wait || 50, p);
  }
  function receive(g, snap) {
    const live = !snap.metadata.fromCache, seen = new Set();
    let changed = false;
    for (const d of snap.docs) {
      const p = g === 'root' ? d.id : `${g}/${d.id}`, v = d.data(), mine = S.docs[p];
      seen.add(p);
      if (S.dirty[p] && S.dirty[p] >= (v.at || 0)) { // an unsaved edit on this phone is newer
        if (p === 'profile') { S.docs[p] = { ...copy(v), ...mine }; changed = true; }
        continue;
      }
      if (mine && (mine.at === v.at || (!live && mine.at > (v.at || 0)))) continue;
      S.docs[p] = copy(v); delete S.dirty[p]; changed = true;
    }
    if (live) {
      for (const p of Object.keys(S.docs)) if (group(p) === g && !seen.has(p) && !S.dirty[p]) { delete S.docs[p]; changed = true; }
      if (!ready[g]) { ready[g] = true; Object.keys(S.dirty).filter(p => group(p) === g).forEach(p => flush(p)); }
      if (['root', 'sessions', 'food', 'body'].every(k => ready[k]) && S.sync !== 'on') { S.sync = 'on'; changed = true; }
    }
    if (changed) { keep(); render(); }
    paintSync();
  }
  async function connect() {
    const slow = setTimeout(() => { if (S.sync === 'wait') { S.sync = 'slow'; paintSync(); render(); } }, 10000);
    let user = null, id = null;
    try {
      [db, user] = await Promise.all([window.claude?.use?.('db') ?? null, window.claude?.use?.('user') ?? null]);
      id = db && user ? await user.id() : null;
    } catch { id = null; }
    if (!id) { clearTimeout(slow); db = null; S.sync = 'local'; render(); paintSync(); return; }
    if (S.uid !== id) { useCache(id); render(); }
    base = 'data/users/' + id;
    const listen = (g, q) => q.onSnapshot(s => receive(g, s), () => { S.err = 'Account se connection toota. Data phone mein safe hai, app dobara kholo.'; paintSync(); });
    listen('root', db.collection(base));
    listen('sessions', db.collection(base + '/lists/sessions').orderBy('date', 'desc').limit(500));
    listen('food', db.collection(base + '/lists/food').orderBy('date', 'desc').limit(60));
    listen('body', db.collection(base + '/lists/body').orderBy('date', 'desc').limit(500));
  }
  const syncText = () => S.err || (SOLO ? `Sab kuch sirf isi device mein save hota hai${navigator.serviceWorker?.controller ? ', aur app bina internet ke bhi khulti hai' : ''}.`
    : S.sync === 'local' ? 'Data sirf is phone par save ho raha hai. Claude mein sign in karke khologe to account mein save hoga.'
    : S.sync !== 'on' ? 'Aapka data aa raha hai.' : Object.keys(S.dirty).length ? 'Save ho raha hai.' : 'Sab kuch aapke Claude account mein saved hai, sirf aapko dikhta hai.');
  function paintSync() {
    const s = $('#strip'), m = S.err || (S.sync === 'slow' ? 'Internet slow hai. Abhi phone mein save hoga.' : S.sync === 'wait' && !S.cached ? 'Aapka data aa raha hai' : '');
    s.hidden = !m; s.textContent = m;
    const t = $('#sync'); if (t) t.textContent = syncText();
  }

  // ---------- reading the data ----------
  const CUSTOM = () => S.docs.custom?.list || [];
  const lib = Object.fromEntries(LIB.map(x => [x.id, x]));
  const ex = id => lib[id] || { s: [], inc: 2.5, rest: 75, st: 10, cue: '', eq: 'mc', m: '', n: id, ...CUSTOM().find(c => c.id === id) };
  const allEx = () => [...LIB, ...CUSTOM().map(c => ex(c.id))];
  const prof = () => S.docs.profile || {};
  const setProf = o => put('profile', { ...prof(), ...o });
  const planOf = d => S.docs.plan?.days?.[d] || PLAN[d].ex;
  function savePlan(d, fn) { const list = copy(planOf(d)), out = fn(list) || list; return put('plan', { ...S.docs.plan, days: { ...S.docs.plan?.days, [d]: out } }); }

  // The backup file: every document as text. A file that does not fit the app is left out piece by piece.
  const DAY = /^\d{4}-\d\d-\d\d$/, isN = Number.isFinite, isT = v => typeof v === 'string', isL = Array.isArray;
  const isSet = e => isT(e.x) && [e.sets, e.lo, e.hi].every(isN), nums = (o, not = []) => Object.entries(o).every(([k, v]) => not.includes(k) || isN(v));
  function fits(p, d) {
    const [g, id] = p.split('/');
    try {
      if (g === 'sessions') return DAY.test(d.date) && id === `${d.date}_${d.day}` && !!PLAN[d.day] && isL(d.ex) && d.ex.every(e => isSet(e) && isL(e.done) && e.done.every(s => isN(s.w) && isN(s.r)));
      if (g === 'food') return DAY.test(id) && isN(d.water ?? 0) && Object.entries(d.meals || {}).every(([m, x]) => MEALS[m] && Object.entries(x.items).every(([f, q]) => FOODS[f] && isN(q))) && (d.extra || []).every(e => isT(e.n) && nums(e, ['n']));
      if (g === 'body') return DAY.test(id) && nums(d, ['date']);
      if (g === 'custom') return d.list.every(c => isT(c.id) && isT(c.n) && MUSCLES[c.m] && EQ[c.eq]);
      if (g === 'plan') return Object.entries(d.days || {}).every(([k, l]) => PLAN[k] && l.length > 0 && l.every(isSet));
      return g === 'profile' && (!d.goal || !!GOALS[d.goal]) && (!d.diet || !!TYPES[d.diet]) && (!d.start || DAY.test(d.start)) && [d.h ?? 0, d.w ?? 0, d.adj ?? 0].every(isN) && ['weak', 'strong', 'unsure'].every(k => (d[k] || []).every(m => MUSCLES[m]));
    } catch { return false; }
  }
  function takeBack(text) {
    const o = JSON.parse(text), old = { docs: S.docs, dirty: S.dirty }, bare = !all().ses.length, docs = { ...S.docs };
    if (o?.app !== 'gym6') throw new Error('not a backup');
    let n = 0;
    for (const [p, d] of Object.entries(o.docs)) if (fits(p, d) && (bare || !(docs[p]?.at > d.at))) { docs[p] = d; if (p.startsWith('sessions/')) n++; } // what was changed later on this phone stays
    Object.assign(S, { docs, open: {}, draft: {}, ed: null }); keep(); S.day = home();
    render(true); toast(n ? `Backup aa gaya, ${n} workout ke saath.` : 'Backup aa gaya.', () => { Object.assign(S, old); keep(); });
  }
  const backedUp = () => box.get('gym6:backup');

  let memo = { v: -1 };
  function all() { // sessions newest first, body log oldest first
    if (memo.v !== S.v) {
      const of = g => Object.keys(S.docs).filter(p => p.startsWith(g + '/')).map(p => ({ ...S.docs[p], id: p.slice(g.length + 1) }));
      memo = { v: S.v, ses: of('sessions').sort((a, b) => a.id < b.id ? 1 : -1), body: of('body').sort((a, b) => a.id < b.id ? -1 : 1) };
    }
    return memo;
  }
  const count = s => s.ex.reduce((n, e) => n + e.done.length, 0);
  const planned = s => s.ex.reduce((n, e) => n + e.sets, 0);
  const lastT = s => Math.max(s.start || 0, ...s.ex.flatMap(e => e.done.map(d => d.t || 0)));
  const finished = s => !!s.end || (s.date < iso() && count(s) > 0 && count(s) >= planned(s) * .6);
  const going = s => !s.end && count(s) > 0 && Date.now() - lastT(s) < 144e5; // past midnight it is still the same workout
  const home = () => all().ses.find(going)?.day || dow(iso());
  const thisWeek = () => all().ses.filter(s => monday(s.date) === monday(iso()));
  const doneDays = () => new Set(thisWeek().filter(finished).map(s => s.day));
  function block(date = iso()) {
    const st = prof().start || all().ses.at(-1)?.date;
    return !st || date < monday(st) ? 1 : Math.floor(gap(monday(st), date) / 7) % 8 + 1;
  }
  function sess(day) {
    const today = iso(), list = all().ses.filter(s => s.day === day);
    const s = list.find(s => s.date === today || going(s))
      || (!S.again[day] && list.find(s => monday(s.date) === monday(today) && finished(s)));
    if (s) return s;
    const light = block() === 8;
    return { id: `${today}_${day}`, date: today, day, fresh: true, light, ex: planOf(day).map(e => ({ ...e, sets: light ? Math.ceil(e.sets / 2) : e.sets, done: [] })) };
  }
  function edit(day, fn) { const { id, fresh, ...s } = copy(sess(day)); fn(s); return put('sessions/' + id, s); }
  const hist = (x, not) => all().ses.filter(s => s.id !== not).flatMap(s => s.ex.filter(e => e.x === x && e.done.length).map(e => ({ date: s.date, light: s.light, done: e.done })));
  const bodyW = () => all().body.filter(b => b.w).at(-1)?.w || prof().w || null;
  const score = (x, d) => ex(x).sec ? d.r : ((ex(x).eq === 'bw' ? bodyW() || 70 : 0) + d.w) * (1 + Math.min(d.r, 20) / 30);
  const best = (x, list) => list.reduce((a, d) => !a || score(x, d) > score(x, a) ? d : a, null);
  function flagPR(x, done, not) { // marks sets that beat everything before them
    const old = hist(x, not).flatMap(h => h.done);
    let top = Math.max(0, ...old.map(d => score(x, d)));
    for (const d of done) { d.pr = old.length > 0 && score(x, d) > top + .01; top = Math.max(top, score(x, d)); }
  }
  const status = m => prof().weak?.includes(m) ? 'weak' : prof().strong?.includes(m) ? 'strong' : prof().unsure?.includes(m) ? 'unsure' : 'normal';
  function range(m) { const [, lo, hi] = MUSCLES[m], s = status(m); return s === 'weak' ? [lo + 3, hi + 4] : s === 'strong' ? [Math.max(0, lo - 1), hi - 2] : [lo, hi]; }
  function weekSets(list) { const n = {}; for (const e of list) { const m = ex(e.x).m; n[m] = (n[m] || 0) + (e.done ? e.done.length : e.sets); } return n; }
  const planSets = light => weekSets(WD.slice(0, 6).flatMap(planOf).map(e => light ? { ...e, sets: Math.ceil(e.sets / 2) } : e));

  function target(e, s) { // what to lift today, from the last time
    const L = ex(e.x), H = hist(e.x, s.id), h = H.find(h => !h.light) || H[0], wk = block(s.date); // a deload says nothing about strength
    if (!h) return null;
    const w = Math.max(...h.done.map(d => d.w)), top = h.done.filter(d => d.w === w), low = Math.min(...top.map(d => d.r));
    const near = n => Math.round(n / 2.5) * 2.5;
    if (wk === 8) return { w: near(w * .9), r: e.lo, why: 'Deload hafta, 10% halka.' };
    if (gap(h.date, s.date) > 21) return { w: near(w * .9), r: e.lo, why: 'Lamba break tha, isliye 10% halka.' };
    if (wk < 3 && block(h.date) > 5) return { w, r: Math.max(e.lo, low - (L.sec ? 10 : 2)), why: L.sec ? 'Naya block: 10 second kam se shuru.' : 'Naya block: wahi weight, 2 reps kam, taaki 3 reps bache rahein.' };
    if (low >= e.hi && top.length >= Math.min(2, e.sets)) return { w: w + L.inc, r: e.lo, why: `Pichhli baar har set mein ${e.hi} aaye, isliye weight badha.` };
    if (low < e.lo - 2 && w > L.inc) return { w: w - L.inc, r: e.lo, why: 'Pichhli baar reps kam aaye, isliye weight thoda kam.' };
    return { w, r: Math.min(e.hi, low + (L.sec ? 5 : 1)), why: L.sec ? 'Har set mein kam se kam itne second.' : 'Wahi weight, har set mein kam se kam itne reps.' };
  }
  const load = (e, s) => { const t = target(e, s), a = t && wt(t.w, ex(e.x)); return a ? ', ' + a : ''; };
  function openIdx(s) {
    if (S.open[s.id] !== undefined && S.open[s.id] < s.ex.length) return S.open[s.id];
    return s.end || finished(s) ? -1 : s.ex.findIndex(e => e.done.length < e.sets);
  }
  function draft(s, i) {
    const e = s.ex[i], d = S.draft[`${s.id}:${i}`];
    if (d) return d;
    if (S.ed?.i === i && e.done[S.ed.k]) return e.done[S.ed.k];
    const last = e.done.at(-1), t = target(e, s);
    return last ? { w: last.w, r: last.r } : t ? { w: t.w, r: t.r } : { w: ex(e.x).eq === 'bw' ? 0 : '', r: Math.round((e.lo + e.hi) / 2) };
  }
  const wt = (w, L) => L.eq === 'bw' ? (w ? `+${kg(w)} kg` : '') : `${kg(w)} kg`;
  function setsText(done, L) {
    if (done.every(d => d.w === done[0].w)) { const a = wt(done[0].w, L); return `${a ? a + ' × ' : ''}${done.map(d => d.r).join(', ')}${a ? '' : L.sec ? ' second' : ' reps'}`; }
    return done.map(d => `${wt(d.w, L) || 'bodyweight'} × ${d.r}`).join(', ');
  }
  const reps = (e, L = ex(e.x)) => `${e.lo}-${e.hi} ${L.sec ? 'second' : 'reps'}`;
  const nSets = n => `${n} set${n === 1 ? '' : 's'}`;
  const restText = n => n < 120 ? `${n} sec` : `${kg(n / 60)} min`;
  const mmss = n => `${Math.floor(n / 60)}:${p2(n % 60)}`;

  // ---------- workout tab ----------
  function stage() {
    const done = doneDays(), today = dow(iso());
    const slot = d => {
      const p = PLAN[d], ok = done.has(d);
      return `<button class="slot" id="d-${d}" data-a="day" data-d="${d}" aria-pressed="${S.day === d}" aria-label="${LONG[d]}, ${p.a} + ${p.b}${ok ? ', ho gaya' : ''}">
        <span class="pl${ok ? ' on' : ''}${S.just === d ? ' lift' : ''}" data-c="${p.c}"><b>${p.a}</b><b>${p.b}</b></span><em>${d === today ? 'Aaj' : LONG[d].slice(0, 3)}</em></button>`;
    };
    return `<section class="band stage" aria-label="Is hafte ke 6 workout"><i class="rod"></i>
      ${WD.slice(0, 3).map(slot).join('')}<p class="mid"><b>${done.size}</b> / 6</p>${WD.slice(3, 6).map(slot).join('')}
      <button class="slot sun" id="d-sun" data-a="day" data-d="sun" aria-pressed="${S.day === 'sun'}" aria-label="Sunday, rest day"><span class="clip"></span><em>${today === 'sun' ? 'Aaj' : 'Sun'}</em></button></section>`;
  }
  const weakTag = m => status(m) === 'weak' ? '<i class="tag">Weak point</i>' : '';

  function platesFor(w) {
    let side = (w - 20) / 2; const out = [];
    for (const p of [25, 20, 15, 10, 5, 2.5, 1.25]) while (side >= p - .001) { out.push(p); side -= p; }
    return out;
  }
  function platesHTML(L, w) {
    if (L.eq !== 'bb' || !(w > 20)) return '';
    const p = platesFor(w);
    if (Math.abs(p.reduce((a, b) => a + b, 0) * 2 + 20 - w) > .01) return ''; // no such pair of plates
    return `Har side: ${p.map(kg).join(' + ')} <span class="mini" aria-hidden="true">${p.map(x => `<i data-p="${x}"></i>`).join('')}</span>`;
  }

  function logger(s, i) {
    const e = s.ex[i], L = ex(e.x), h = hist(e.x, s.id)[0], t = target(e, s), d = draft(s, i), ed = S.ed?.i === i ? S.ed.k : -1;
    const n = e.done.length, full = n >= e.sets && ed < 0, slots = Math.max(e.sets, n);
    const chips = Array.from({ length: slots }, (_, k) => {
      const x = e.done[k];
      return x ? `<button class="chip did" data-a="chip" data-k="${k}" aria-pressed="${ed === k}" aria-label="Set ${k + 1}: ${wt(x.w, L)} ${x.r}, badlo">${L.eq === 'bw' && !x.w ? '' : `${kg(x.w)} × `}${x.r}${x.pr ? '<sup>PR</sup>' : ''}</button>`
        : `<span class="chip${k === n && ed < 0 ? ' now' : ''}">Set ${k + 1}</span>`;
    }).join('');
    const stepper = (f, val, unit, by) => `<div class="st"><button data-a="step" data-f="${f}" data-by="-${by}" aria-label="${unit} kam karo">&minus;</button>
      <label><input id="in-${f}" data-f="${f}" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${esc(val === '' ? '' : kg(num(val) ?? 0))}" placeholder="0" aria-label="${unit}"><span>${unit}</span></label>
      <button data-a="step" data-f="${f}" data-by="${by}" aria-label="${unit} badhao">+</button></div>`;
    return `<div class="lh"><h2>${esc(L.n)}</h2>${weakTag(L.m)}</div>
      <p class="rx">${nSets(e.sets)}, ${reps(e, L)}, beech mein ${restText(L.rest)} rest</p>
      <p class="ctx">${h ? `Pichhli baar (${ago(h.date)}${h.light ? ', deload' : ''}): <b>${setsText(h.done, L)}</b>` : n ? '' : L.sec ? 'Pehli baar: form bigadne se 5 second pehle ruko.' : L.eq === 'bw' ? 'Pehli baar: itne reps karo ki 2-3 aur ho sakein.' : `Pehli baar: ${kg(L.st)} kg se shuru karke dekho. Sahi weight wo hai jisme set ke baad 2-3 reps aur ho sakein.`}</p>
      ${t ? `<p class="ctx">Aaj ka target: <b>${wt(t.w, L) ? wt(t.w, L) + ' × ' : ''}${t.r}${wt(t.w, L) ? '' : L.sec ? ' second' : ' reps'}</b>. ${t.why}</p>` : ''}
      <div class="chips">${chips}</div>
      ${full ? `<div class="two"><button class="go" data-a="next">Agla exercise</button><button class="ghost" data-a="more">+ 1 set</button></div>` : `
      ${stepper('w', d.w, EQ[L.eq][1], L.inc === 10 ? 5 : 2.5)}
      <p class="plates" id="plates">${platesHTML(L, num(d.w))}</p>
      ${stepper('r', d.r, L.sec ? 'second' : 'reps', L.sec ? 5 : 1)}
      ${ed >= 0 ? `<div class="two"><button class="go" data-a="log">Set ${ed + 1} save</button><button class="ghost" data-a="unset">Hatao</button></div>` : `<button class="go" data-a="log">Set ${n + 1} done</button>`}`}
      <div class="alt"><button data-a="form">Form dekho</button><button data-a="swapper">Badlo</button><button data-a="next">${full ? 'Band karo' : 'Baad mein'}</button></div>`;
  }

  function summary(s) {
    const c = PLAN[s.day].c, vol = s.ex.reduce((a, e) => a + e.done.reduce((b, d) => b + d.w * d.r * (ex(e.x).eq === 'db' ? 2 : 1), 0), 0);
    const mins = Math.max(1, Math.round(((s.end || lastT(s)) - (s.start || s.end || lastT(s))) / 6e4)), prs = s.ex.filter(e => e.done.some(d => d.pr));
    const nx = WD.slice(0, 6).filter(d => !doneDays().has(d));
    const next = nx.find(d => WD.indexOf(d) > WD.indexOf(s.day)) || nx[0];
    return `<section class="band sum" data-c="${c}"><h2>Workout ${count(s) >= planned(s) * .6 ? 'poora' : 'khatam'} hua</h2>
      <dl><div><dt>Time</dt><dd>${mins}<small> min</small></dd></div><div><dt>Sets</dt><dd>${count(s)}<small> / ${planned(s)}</small></dd></div><div><dt>Total uthaya</dt><dd>${int(vol)}<small> kg</small></dd></div></dl>
      ${prs.length ? `<p><b>Naye PR:</b> ${prs.map(e => { const d = best(e.x, e.done.filter(d => d.pr)), L = ex(e.x); return `${esc(L.n)} ${wt(d.w, L) ? wt(d.w, L) + ' × ' : ''}${d.r}`; }).join(', ')}</p>` : ''}
      <p>${next ? `Agla: ${LONG[next]}, ${PLAN[next].a} + ${PLAN[next].b}.` : 'Hafte ke 6 mein se 6 workout poore. Ab rest.'}</p>
      ${s.date !== iso() ? `<button class="ghost" data-a="again">Ye workout aaj phir karo</button>` : ''}</section>`;
  }

  function restDay() {
    const today = iso(), nextD = WD.slice(0, 6).find(d => WD.indexOf(d) > WD.indexOf(dow(today)) && !doneDays().has(d)) || 'mon', p = PLAN[nextD];
    const started = all().ses.some(s => monday(s.date) === monday(today)), miss = dow(today) === 'sun' && started ? WD.slice(0, 6).filter(d => !doneDays().has(d)) : [];
    const lastB = all().body.at(-1), fresh = lastB && gap(lastB.id, today) < 7 && lastB.waist, hab = foodDoc().hab || {};
    const todo = (ok, a, tab, to, txt, sub) => `<li><button class="row" data-a="${a}" data-t="${tab}" data-to="${to}" ${a === 'habit' ? `data-h="steps" aria-pressed="${!!ok}"` : ''}><span class="nm">${txt}</span><span class="mt">${sub}</span><span class="ct${ok ? ' full' : ''}">${ok ? TICK : ''}</span></button></li>`;
    return `<header class="band ttl"><h1>Rest day</h1><p>Muscle rest mein banti hai. ${dow(today) === 'sun' ? 'Kal' : 'Agla'}: ${LONG[nextD]}, ${p.a} + ${p.b}.</p></header>
      ${miss.length ? `<section class="band blk"><h2>Is hafte chhoot gaye</h2><p>Chaaho to inme se ek aaj ho sakta hai.</p><p class="btns">${miss.map(d => `<button class="btn sec" data-a="day" data-d="${d}">${LONG[d].slice(0, 3)}: ${PLAN[d].a} + ${PLAN[d].b}</button>`).join('')}</p></section>` : ''}
      <section class="band blk"><h2>Aaj ke ${SOLO ? 4 : 3} kaam</h2><ul class="rows">
        ${todo(fresh, 'go', 'body', 'checkin', 'Weight aur waist naapo', 'Hafte mein ek baar, subah khaali pet')}
        ${todo(false, 'go', 'diet', prof().diet ? 'shop' : 'dtype', prof().diet ? 'Hafte ka raashan lao' : 'Apna khana chuno', prof().diet ? 'Poori list Diet tab mein neeche hai' : 'Diet plan usi se banega')}
        ${todo(hab.steps, 'habit', '', '', '8,000 steps chalo', 'Ho jaye to tap karo')}
        ${SOLO ? todo(backedUp() && gap(backedUp(), today) < 7, 'backup', '', '', 'Backup lo', 'Phone kho jaye to bhi data bacha rahe') : ''}</ul></section>
      <section class="band blk"><h2>${LONG[nextD]} ko ye hoga</h2><ul class="plain">${planOf(nextD).map(e => `<li><span>${esc(ex(e.x).n)}</span> <b>${e.sets} × ${e.lo}-${e.hi}</b></li>`).join('')}</ul><button class="btn" data-a="day" data-d="${nextD}">${LONG[nextD]} kholo</button></section>`;
  }

  function editor(d) {
    const list = planOf(d), presets = ['4-6', '6-10', '8-10', '8-12', '10-12', '10-15', '12-15', '12-20', '15-20', '30-60'];
    return `<section class="band blk"><h2>Plan badlo</h2><p>Ye badlav har hafte ke ${LONG[d]} par lagega.${sess(d).fresh ? '' : ' Aaj ka chalu workout nahi badlega.'}</p></section>
      <ol class="exs">${list.map((e, i) => { const L = ex(e.x), r = `${e.lo}-${e.hi}`; return `<li class="band edt"><div class="top"><div class="lh"><span class="nm">${esc(L.n)}</span>${weakTag(L.m)}</div><button class="sq" data-a="edel" data-i="${i}" aria-label="${esc(L.n)} hatao">&times;</button></div>
        <div class="ctl"><span class="ss"><button data-a="esets" data-i="${i}" data-by="-1" aria-label="Ek set kam">&minus;</button><b>${nSets(e.sets)}</b><button data-a="esets" data-i="${i}" data-by="1" aria-label="Ek set zyada">+</button></span>
        <select id="rr-${i}" data-ch="ereps" data-i="${i}" aria-label="Reps">${[...new Set([...presets, r])].map(x => `<option${x === r ? ' selected' : ''}>${x}</option>`).join('')}</select>
        <button class="sq" data-a="emove" data-i="${i}" data-by="-1" aria-label="Upar" ${i ? '' : 'disabled'}>&uarr;</button><button class="sq" data-a="emove" data-i="${i}" data-by="1" aria-label="Neeche" ${i < list.length - 1 ? '' : 'disabled'}>&darr;</button></div></li>`; }).join('')}</ol>
      <section class="band blk btns"><button class="btn" data-a="adder">Exercise jodo</button>${S.docs.plan?.days?.[d] ? '<button class="btn sec" data-a="ereset">Shuru wala plan wapas</button>' : ''}<button class="btn sec" data-a="edone">Ho gaya</button></section>`;
  }

  const V = {};
  V.workout = () => {
    const d = S.day;
    if (d === 'sun') return stage() + restDay();
    const p = PLAN[d], s = sess(d), w = block(s.date), oi = openIdx(s), today = dow(iso());
    const mins = Math.round((s.ex.reduce((a, e) => a + e.sets * (ex(e.x).rest + 40), 0) / 60 + 8) / 5) * 5, over = finished(s);
    const head = `<header class="band ttl"><h1>${p.a} + ${p.b}</h1>
      <p>${LONG[d]}${s.date !== iso() ? `, ${nice(s.date)}` : ''}: ${s.ex.length} exercises, ${planned(s)} sets${over ? '' : `, lagbhag ${mins} min`}.${d !== today && s.fresh ? ` Aaj ${LONG[today]} hai, par ye workout aaj bhi ho sakta hai.` : ''}</p>
      ${over ? '' : `<p><b>Hafta ${w} / 8.</b> ${BLOCK[w][1]}</p>`}</header>`;
    if (S.edit) return stage() + head + editor(d);
    return stage() + head + (over ? summary(s) : `<p class="band wu"><b>Warm-up:</b> ${p.warm}</p>`) + `<ol class="exs">${s.ex.map((e, i) => {
      const L = ex(e.x), full = e.done.length >= e.sets;
      if (i === oi) return `<li class="ex band open" data-c="${p.c}" id="open">${logger(s, i)}</li>`;
      return `<li class="ex band"><button class="row" data-a="open" data-i="${i}" id="ex-${i}"><span class="nm">${esc(L.n)}</span><span class="mt">${e.done.length ? setsText(e.done, L) : `${nSets(e.sets)}, ${reps(e, L)}${over ? '' : load(e, s)}`}${weakTag(L.m)}</span><span class="ct${full ? ' full' : ''}">${full ? TICK : `${e.done.length}/${e.sets}`}</span></button></li>`;
    }).join('')}</ol>
      <section class="band blk">${over ? '' : `<p><b>${count(s) >= planned(s) ? 'Saare sets ho gaye. ' : ''}Aakhir mein:</b> ${p.end}</p>`}<p class="btns">${over ? '' : `<button class="btn" data-a="finish"${s.fresh || !count(s) ? ' disabled' : ''}>Workout khatam karo</button>`}<button class="btn sec" data-a="editplan">Plan badlo</button></p></section>`;
  };

  // ---------- diet tab ----------
  const goalId = () => prof().goal || 'recomp';
  function goals() {
    const w = bodyW() || 70, g = GOALS[goalId()], k = Math.round((w * 33 + g[1] + (prof().adj || 0)) / 50) * 50;
    const p = Math.round(w * 2 / 5) * 5, f = Math.round(w * g[2] / 5) * 5;
    return { k, p, f, c: Math.round((k - p * 4 - f * 9) / 20) * 5, water: Math.round((w * .035 + .75) * 4) };
  }
  const total = items => Object.entries(items).reduce((a, [id, q]) => { const f = FOODS[id]; for (const x of 'kpcf') a[x] += (f?.[x] || 0) * q; return a; }, { k: 0, p: 0, c: 0, f: 0 });
  function mealPlan(type = prof().diet, goal = goalId(), kcal = goals().k) {
    const gi = Object.keys(GOALS).indexOf(goal), out = {};
    for (const m in MEALS) { out[m] = {}; for (const [id, q] of Object.entries(DIET[type][m])) { const n = Array.isArray(q) ? q[gi] : q; if (n) out[m][id] = n; } }
    let d = Math.round((kcal - Object.values(out).reduce((a, m) => a + total(m).k, 0)) / 100); // one roti is 100 kcal
    for (const m of ['m2', 'm5', 'm2']) if (d) { const r = out[m].roti || 0, n = Math.max(m === 'm2' ? 1 : 0, Math.min(5, r + d)); d -= n - r; if (n) out[m].roti = n; else delete out[m].roti; }
    return out;
  }
  const foodDoc = () => S.docs['food/' + iso()] || {};
  function setFood(fn) { const f = copy(foodDoc()); fn(f); f.date = iso(); return put('food/' + iso(), f); }
  function eaten(f = foodDoc()) {
    const a = { k: 0, p: 0, c: 0, f: 0 };
    for (const m of Object.values(f.meals || {})) if (m.on) { const t = total(m.items); for (const x in a) a[x] += t[x]; }
    for (const e of f.extra || []) for (const x in a) a[x] += (e[x] || 0) * e.q;
    return a;
  }
  const amt = (f, q) => `${kg(f.amt * q)}${f.unit ? ' ' + f.unit : ''} ${f.n.toLowerCase()}`;
  const itemsText = items => Object.entries(items).map(([id, q]) => amt(FOODS[id], q)).join(', ');
  function disc(name, v, max, unit, col, show = int) {
    const c = 2 * Math.PI * 45, pc = Math.min(1, max ? v / max : 0);
    return `<figure class="disc" style="--k:var(--${col})"><svg viewBox="0 0 120 120" role="img" aria-label="${name}: ${show(v)} of ${show(max)} ${unit}"><circle class="tr" cx="60" cy="60" r="45"/><circle class="pg" cx="60" cy="60" r="45" stroke-dasharray="${(pc * c).toFixed(1)} ${c.toFixed(1)}"/><circle class="gr" cx="60" cy="60" r="55"/><circle class="gr" cx="60" cy="60" r="35"/></svg>
      <figcaption><b>${show(v)}</b><span>/ ${show(max)} ${unit}</span></figcaption><p>${name}</p></figure>`;
  }
  const ltr = n => kg(n / 4);
  V.diet = () => {
    const g = goals(), f = foodDoc(), t = eaten(f), type = prof().diet, left = g.p - Math.round(t.p);
    const seg = (cur, a, list) => `<div class="seg">${list.map(([id, n]) => `<button data-a="${a}" data-v="${id}" aria-pressed="${cur === id}">${n}</button>`).join('')}</div>`;
    const head = `<section class="band blk dhead"><h1>Aaj ka khana</h1><p>${left <= 0 ? 'Protein ka target poora hua.' : `Protein mein ${int(left)} g baaki.`} ${bodyW() ? GOALS[goalId()][4] : 'Weight nahi likha hai, isliye abhi 70 kg maana hai.'}</p>
      <div class="discs">${disc('Protein', t.p, g.p, 'g', 'red')}${disc('Calories', t.k, g.k, 'kcal', 'blue')}</div>
      <div class="discs sm">${disc('Carbs', t.c, g.c, 'g', 'yel')}${disc('Fat', t.f, g.f, 'g', 'steel')}${disc('Paani', f.water || 0, g.water, 'L', 'blue', ltr)}</div>
      <p class="btns tight"><button class="btn sec" data-a="water" data-by="-1" aria-label="Ek glass kam">&minus;</button><button class="btn grow" data-a="water" data-by="1">+ 1 glass paani (250 ml)</button></p></section>`;
    if (!type) return head + `<section class="band blk" id="dtype"><h2>Khana kaisa hai?</h2><p>Ek tap karo, poore din ka plan ban jayega.</p><ul class="rows">${Object.entries(TYPES).map(([id, [n, , d]]) => `<li><button class="row" data-a="diet" data-v="${id}"><span class="nm">${n}</span><span class="mt">${d}</span></button></li>`).join('')}</ul></section>`;
    const plan = mealPlan(), sum = Object.values(plan).reduce((a, m) => { const x = total(m); return { k: a.k + x.k, p: a.p + x.p }; }, { k: 0, p: 0 });
    const meals = Object.entries(MEALS).map(([m, [n, when]]) => {
      const cur = f.meals?.[m], items = cur?.items || plan[m], x = total(items);
      return `<li class="meal"><h3>${n}<small>${when}</small></h3><p>${esc(itemsText(items))}</p><p class="mut">${int(x.k)} kcal, ${int(x.p)} g protein</p>
        <p class="btns tight"><button class="btn eat" data-a="eat" data-m="${m}" aria-pressed="${!!cur?.on}">${cur?.on ? TICK + 'Kha liya' : 'Kha liya?'}</button><button class="lnk" data-a="mealer" data-m="${m}">Badlo</button></p></li>`;
    }).join('');
    const buy = {};
    for (const m of Object.values(plan)) for (const [id, q] of Object.entries(m)) { const b = FOODS[id].buy; if (b) { const k = b[0]; buy[k] = [(buy[k]?.[0] || 0) + b[1] * q * 7, b[2]]; } }
    const shop = Object.entries(buy).map(([n, [q, u]]) => [n, u === 'g' && q >= 1000 ? `${kg(Math.ceil(q / 100) / 10)} kg` : u === 'ml' && q >= 1000 ? `${kg(q / 1000)} L` : `${Math.ceil(q)} ${u}`]);
    S.shop = shop;
    const tags = TYPES[type][1];
    return head + `
      <section class="band blk"><h2>Aaj ke 5 meals</h2><p>Poora plan: ${int(sum.k)} kcal, ${int(sum.p)} g protein.</p>${seg(type, 'diet', Object.entries(TYPES).map(([id, x]) => [id, x[0]]))}<ul class="meals">${meals}</ul></section>
      <section class="band blk"><h2>Kuch aur khaya?</h2>${f.extra?.length ? `<ul class="rows">${f.extra.map((e, i) => `<li class="xt"><span class="nm">${esc(e.n)}</span><span class="mt">${int(e.k * e.q)} kcal, ${int(e.p * e.q)} g protein</span><span class="ss"><button data-a="xq" data-i="${i}" data-by="-1" aria-label="Kam">&minus;</button><b>${kg(e.q)}</b><button data-a="xq" data-i="${i}" data-by="1" aria-label="Zyada">+</button></span></li>`).join('')}</ul>` : '<p>Chai, samosa, biryani: jo plan ke bahar khaya, wo yahan jodo.</p>'}<button class="btn" data-a="fooder">Khana jodo</button></section>
      <section class="band blk"><h2>Roz ke 3 kaam</h2><ul class="rows">${HABITS.map(([id, n, s]) => `<li><button class="row" data-a="habit" data-h="${id}" aria-pressed="${!!f.hab?.[id]}"><span class="nm">${n}</span><span class="mt">${s}</span><span class="ct${f.hab?.[id] ? ' full' : ''}">${f.hab?.[id] ? TICK : ''}</span></button></li>`).join('')}</ul></section>
      <section class="band blk" id="shop"><h2>Hafte ka raashan</h2><p>Is plan ke 7 din, ek insaan ke liye. Tel aur masale alag.</p><ul class="plain two-col">${shop.map(([n, q]) => `<li><span>${n}</span> <b>${q}</b></li>`).join('')}</ul><button class="btn sec" data-a="copyshop">List copy karo</button></section>
      <section class="band blk"><h2>25 g protein, inme se koi ek</h2><p>Kuch na mile to barabar ka doosra le lo.</p><ul class="plain two-col">${SWAP25.filter(x => tags.includes(x[2])).map(([n, q]) => `<li><span>${n}</span> <b>${q}</b></li>`).join('')}</ul></section>
      <section class="band blk note"><p>Calories aur macros ghar ke khane ke andaze hain, 10-15% idhar-udhar ho sakte hain. ${type === 'vegan' ? 'Vegan khane mein B12 nahi hota: B12 supplement zaroori hai. ' : type === 'veg' ? 'Pure veg khane mein B12 aur vitamin D aksar kam rehte hain: saal mein ek baar blood test karwa lo. ' : ''}Kidney, diabetes ya koi aur bimari ho to high protein aur creatine se pehle doctor se poochho.</p></section>`;
  };

  // ---------- progress tab ----------
  const CH = {};
  const chart = (id, pts, unit, label) => { CH[id] = { pts, unit }; return `<svg class="chart" id="${id}" data-chart role="img" tabindex="0" aria-label="${esc(label)}"></svg>`; };
  function avg7(d) { const l = all().body.filter(b => b.w && b.id <= d && b.id > plus(d, -7)); return Math.round(l.reduce((a, b) => a + b.w, 0) / l.length * 10) / 10; }
  function trend() {
    const pts = all().body.filter(b => b.w && b.id >= plus(iso(), -28));
    if (pts.length < 3 || gap(pts[0].id, pts.at(-1).id) < 10) return null;
    const xs = pts.map(b => gap(pts[0].id, b.id) / 7), mean = a => a.reduce((x, y) => x + y, 0) / a.length, mx = mean(xs), my = mean(pts.map(b => b.w));
    return xs.reduce((a, x, i) => a + (x - mx) * (pts[i].w - my), 0) / xs.reduce((a, x) => a + (x - mx) * (x - mx), 0);
  }
  function advice() {
    const t = trend(), g = GOALS[goalId()];
    if (t === null) return '<p>Hafte mein 2-3 baar weight likho. 10 din ke baad app batayega ki calories badhani hain ya kam karni hain.</p>';
    const rate = Math.abs(t) < .05 ? 'Weight lagbhag wahi hai.' : `Weight har hafte ${Math.abs(t).toFixed(1)} kg ${t > 0 ? 'badh' : 'gir'} raha hai.`;
    if (prof().adjAt && gap(prof().adjAt, iso()) < 14) return `<p>${rate} Calorie target ${nice(prof().adjAt)} ko badla tha, 2 hafte wahi rakho.</p>`;
    const adj = t > g[3][1] ? -150 : t < g[3][0] ? 150 : 0;
    return adj ? `<p>${rate} ${g[0]} ke liye ye ${adj < 0 ? 'zyada tez badh raha' : goalId() === 'bulk' ? 'kam' : 'zyada tez gir raha'} hai.</p><button class="btn" data-a="adj" data-by="${adj}">Roz ${adj < 0 ? '150 kcal kam' : '150 kcal zyada'} karo</button>` : `<p>${rate} ${g[0]} ke liye speed sahi hai, calories mat badlo.</p>`;
  }
  V.progress = () => {
    const wk = thisWeek(), did = weekSets(wk.flatMap(s => s.ex)), plan = planSets(block() === 8), ses = all().ses.filter(s => count(s));
    const rank = { weak: 0, normal: 1, unsure: 1, strong: 2 }, show = Object.keys(MUSCLES).filter(m => plan[m] || did[m] || status(m) === 'weak').sort((a, b) => rank[status(a)] - rank[status(b)]);
    const weakM = show.filter(m => status(m) === 'weak');
    const max = Math.max(16, ...show.map(m => Math.max(plan[m] || 0, did[m] || 0))), nDone = wk.reduce((a, s) => a + count(s), 0), nPlan = Object.values(plan).reduce((a, b) => a + b, 0);
    const bars = list => list.map(m => `<li><span>${MUSCLES[m][0]}</span><div class="bar"><u style="width:${(plan[m] || 0) / max * 100}%"></u><i style="width:${(did[m] || 0) / max * 100}%"></i></div><b>${did[m] || 0} / ${plan[m] || 0}</b></li>`).join('');
    const log = all().body.filter(b => b.w), now = log.at(-1);
    const used = [...new Set(ses.flatMap(s => s.ex.filter(e => e.done.length).map(e => e.x)))];
    const sx = used.includes(S.strx) ? S.strx : used[0], hx = sx ? hist(sx) : [], Lx = sx && ex(sx);
    const weeks = Array.from({ length: 8 }, (_, i) => plus(monday(iso()), -7 * i)).filter((w, i) => !i || ses.some(s => s.date <= plus(w, 6)));
    const recs = used.map(x => { const h = hist(x), d = best(x, h.flatMap(y => y.done)); return { x, d, date: h.find(y => y.done.includes(d)).date }; }).sort((a, b) => a.date < b.date ? 1 : -1);
    return `<header class="band ttl"><h1>${nDone ? `Is hafte ${nSets(nDone)}` : 'Is hafte ke sets'}</h1><p>${nDone ? `Plan ${nPlan} sets ka hai. ${doneDays().size} / 6 workout poore.` : `Plan ${nPlan} sets ka hai. Pehla set log karte hi ye bars bharne lagenge.`}</p></header>
      <section class="band">${weakM.length ? `<h3>Weak points</h3><ul class="bars">${bars(weakM)}</ul><h3>Baaki muscles</h3>` : ''}<ul class="bars">${bars(show.filter(m => !weakM.includes(m)))}</ul><p class="mut">Halka hissa plan hai, gehra hissa ho chuka hai. Har set sirf apne main muscle mein gina hai.</p></section>
      <section class="band blk"><h2>Weight${now ? `: ${kg(now.w)} kg` : ''}</h2>${log.length > 1 ? chart('c-w', log.map(b => ({ d: b.id, y: b.w, a: avg7(b.id) })), 'kg', 'Body weight, kg') + '<p class="mut">Dots aapka weight hain, line pichhle 7 din ka average. Roz ke upar-neeche se mat ghabrao, line dekho.</p>' : ''}${advice()}<button class="btn sec" data-a="go" data-t="body" data-to="checkin">Aaj ka weight likho</button></section>
      <section class="band blk"><h2>Strength</h2>${sx ? `<select id="strx" data-ch="strx" aria-label="Exercise">${used.map(x => `<option value="${esc(x)}"${x === sx ? ' selected' : ''}>${esc(ex(x).n)}</option>`).join('')}</select>
        ${hx.length > 1 ? chart('c-s', hx.slice(0, 30).reverse().map(h => ({ d: h.date, y: Math.round(score(sx, best(sx, h.done)) * 10) / 10 })), Lx.sec ? 'sec' : 'kg', `${Lx.n}, best set`) : ''}
        <p class="mut">${Lx.sec ? 'Sabse lamba set, second mein.' : `Andazan 1 rep max, best set se${Lx.eq === 'bw' ? ' (body weight jod kar)' : ''}.`}${hx.length > 1 ? '' : ' Do baar karne ke baad line banegi.'}</p>
        <ul class="plain">${hx.slice(0, 6).map(h => `<li><span>${nice(h.date)}</span> <b>${setsText(h.done, Lx)}</b></li>`).join('')}</ul>` : '<p>Pehla workout log karo. Yahan har exercise ki strength line aur records banenge.</p>'}</section>
      <section class="band blk"><h2>Har hafte ki plates</h2><ul class="weeks">${weeks.map(w => { const dn = new Set(ses.filter(s => monday(s.date) === w && finished(s)).map(s => s.day)); return `<li><span>${nice(w)}</span><div aria-hidden="true">${WD.slice(0, 6).map(d => `<i data-c="${PLAN[d].c}"${dn.has(d) ? ' class="on"' : ''}></i>`).join('')}</div><b>${dn.size} / 6</b></li>`; }).join('')}</ul></section>
      ${recs.length ? `<section class="band blk"><h2>Personal records</h2><ul class="plain">${recs.slice(0, S.more ? 99 : 8).map(r => `<li><span>${esc(ex(r.x).n)} <small>${nice(r.date)}</small></span> <b>${setsText([r.d], ex(r.x))}</b></li>`).join('')}</ul>${recs.length > 8 && !S.more ? '<button class="btn sec" data-a="more-hist">Saare dikhao</button>' : ''}</section>` : ''}
      ${sample && ses.length ? `<section class="band blk"><h2>Claude se review</h2><p>Pichhle 2 hafte ke sets, weight aur khana dekh kar agle hafte ke 3 kaam batayega. Aapke Claude usage se chalta hai.</p>${S.ai.rev ? `<div class="ans" id="rev">${esc(S.ai.rev)}</div>` : ''}<button class="btn" data-a="review" ${S.ai.busy === 'rev' ? 'disabled' : ''}>${S.ai.busy === 'rev' ? 'Soch raha hai' : 'Review lo'}</button></section>` : ''}
      ${ses.length ? `<section class="band blk"><h2>History</h2><ul class="rows">${ses.slice(0, S.more ? 500 : 12).map(s => `<li><button class="row" data-a="past" data-id="${esc(s.id)}"><span class="nm">${PLAN[s.day].a} + ${PLAN[s.day].b}</span><span class="mt">${LONG[dow(s.date)].slice(0, 3)}, ${nice(s.date)}: ${nSets(count(s))}${s.ex.some(e => e.done.some(d => d.pr)) ? ', naya PR' : ''}</span></button></li>`).join('')}</ul>${ses.length > 12 && !S.more ? '<button class="btn sec" data-a="more-hist">Purane bhi dikhao</button>' : ''}</section>` : ''}`;
  };

  // ---------- body tab ----------
  function bodyMap() {
    const half = (set, side) => Object.entries(set).map(([m, d]) => [`role="button" tabindex="0" id="m-${side}-${m}" aria-label="${MUSCLES[m][0]}, ${({ weak: 'weak', strong: 'strong', unsure: 'photo mein nahi dikha' })[status(m)] || 'normal'}"`, 'transform="matrix(-1 0 0 1 200 0)" aria-hidden="true"'].map(t => `<path d="${d}" ${t} class="m ${status(m)}${S.mus === m ? ' sel' : ''}" data-a="mus" data-m="${m}"/>`).join('')).join('');
    const fig = (set, x, side) => `<g transform="translate(${x} 0)"><g class="skin"><ellipse cx="100" cy="28" rx="15" ry="20"/><path d="${BASE}"/><path d="${BASE}" transform="matrix(-1 0 0 1 200 0)"/></g>${half(set, side)}</g>`;
    const labels = (set, left) => {
      const L = Object.keys(set).filter(m => status(m) === 'weak' && (left || !FRONT[m])).map(m => ({ m, t: MUSCLES[m][0].split(' '), x: left ? 40 + 200 - PIN[m][0] : 206 + PIN[m][0], py: PIN[m][1] }));
      if (left && status('quads') === 'unsure') L.push({ m: 'quads', t: ['Legs', 'nahi dikhe'], x: 40 + 200 - 134, py: 282, q: 1 });
      L.sort((a, b) => a.py - b.py).forEach(l => { l.y = l.py; });
      for (let k = 0; k < 30; k++) for (let i = 1; i < L.length; i++) { const o = 44 - (L[i].y - L[i - 1].y); if (o > 0) { L[i - 1].y -= o / 2; L[i].y += o / 2; } }
      return L.map(l => { const tx = left ? 0 : 446, w = Math.max(...l.t.map(s => s.length)) * 9.6 + 3, lx = left ? w : 446 - w; return `<path class="pin" d="M${lx} ${l.y}L${l.x} ${l.py}"/><circle class="dot" cx="${l.x}" cy="${l.py}" r="4"/><text class="lbl${l.q ? ' q' : ''}" text-anchor="${left ? 'start' : 'end'}" data-a="mus" data-m="${l.m}" aria-hidden="true">${l.t.map((s, i) => `<tspan x="${tx}" y="${l.y + 6 + (i - (l.t.length - 1) / 2) * 18}">${s}</tspan>`).join('')}</text>`; }).join('');
    };
    return `<svg class="map" viewBox="0 0 446 420" role="group" aria-label="Aage aur peeche se body, weak muscles laal mein"><defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" class="h0"/><path d="M0 0V7" class="h1"/></pattern></defs>${fig(FRONT, 40, 'f')}${fig(BACK, 206, 'b')}${labels(FRONT, true)}${labels(BACK, false)}</svg>`;
  }
  const MEAS = [['w', 'Weight', 'kg'], ['waist', 'Waist', 'cm'], ['chest', 'Chest', 'cm'], ['sh', 'Shoulders', 'cm'], ['arm', 'Arm', 'cm'], ['thigh', 'Thigh', 'cm']];
  V.body = () => {
    const p = prof(), plan = planSets(), notes = p.notes || {}, m = S.mus, of = st => Object.keys(MUSCLES).filter(x => status(x) === st);
    const weak = of('weak'), strong = of('strong'), unsure = of('unsure');
    const why = x => notes[x]?.do || (S.docs.plan ? '' : FOCUS[status(x)]?.[x]); // the built-in text fits only the plan as it came
    const line = x => `<li><h3><i class="sw ${status(x)}"></i>${MUSCLES[x][0]} <small>${plan[x] || 0} sets / hafta</small></h3>${notes[x]?.see ? `<p>${esc(notes[x].see)}</p>` : ''}${why(x) ? `<p><b>Plan:</b> ${esc(why(x))}</p>` : ''}</li>`;
    const [lo, hi] = m ? range(m) : [0, 0], n = plan[m] || 0;
    const detail = m ? `<section class="band blk mus" id="mus"><h2>${MUSCLES[m][0]}</h2><p>Plan mein hafte ke <b>${n} sets</b>, is status ke liye <span class="nb">${lo}-${hi}</span> sahi hain.</p>
      <div class="seg">${[['weak', 'Weak'], ['normal', 'Normal'], ['strong', 'Strong']].map(([id, t]) => `<button data-a="mark" data-v="${id}" aria-pressed="${status(m) === id}">${t}</button>`).join('')}</div>
      ${n < lo ? `<button class="btn" data-a="bump" data-by="2">Plan mein 2 sets badhao</button>` : n > hi ? `<button class="btn" data-a="bump" data-by="-2">Plan mein 2 sets kam karo</button>` : ''}
      <p class="mut">${WD.slice(0, 6).flatMap(d => planOf(d).filter(e => ex(e.x).m === m).map(e => `${LONG[d].slice(0, 3)}: ${esc(ex(e.x).n)} ${e.sets}`)).join(', ') || 'Is muscle ka abhi koi seedha exercise plan mein nahi hai.'}</p></section>` : '';
    const log = all().body, bd = S.bday || iso(), that = S.docs['body/' + bd], lastOf = k => log.filter(b => b[k]).at(-1)?.[k], first = k => log.find(b => b[k]);
    const cm = p.h, ft = cm ? `${Math.floor(Math.round(cm / 2.54) / 12)}'${Math.round(cm / 2.54) % 12}"` : '';
    const seg = (cur, a, list) => `<div class="seg">${list.map(([id, t]) => `<button data-a="${a}" data-v="${id}" aria-pressed="${cur === id}">${t}</button>`).join('')}</div>`;
    return `<header class="band ttl"><h1>${weak.length ? `${weak.length} weak points par zor` : 'Weak points chuno'}</h1><p>${weak.length ? 'Muscle par tap karke uska status aur sets dekho.' : 'Jo muscle peeche lagta hai us par tap karo aur Weak chuno.'}</p></header>
      <section class="band">${bodyMap()}<p class="key"><span><i class="sw weak"></i>Weak</span><span><i class="sw strong"></i>Strong</span>${unsure.length ? '<span><i class="sw unsure"></i>Photo mein nahi dikha</span>' : ''}</p></section>${detail}
      ${weak.length ? `<section class="band blk"><h2>Weak points</h2><ul class="pts">${weak.map(line).join('')}</ul></section>` : ''}
      ${strong.length ? `<section class="band blk"><h2>Strong points</h2><ul class="pts">${strong.map(line).join('')}</ul></section>` : ''}
      ${p.about ? `<section class="band blk note"><p>${esc(p.about)}</p></section>` : ''}
      <section class="band blk" id="checkin"><h2>Check-in</h2><p>Hafte mein ek baar, subah khaali pet. Tape dheeli mat rakho, saans normal.</p>
        <label class="fld" for="b-day"><span>Tareekh</span><input type="date" id="b-day" data-ch="bday" value="${bd}" min="2020-01-01" max="${iso()}"></label>
        <div class="flds">${MEAS.map(([k, t, u]) => `<label class="fld" for="b-${k}"><span>${t} (${u})</span><input id="b-${k}" data-f="b-${k}" inputmode="decimal" autocomplete="off" value="${esc(S.form['b-' + k] ?? that?.[k] ?? '')}" placeholder="${lastOf(k) ? kg(lastOf(k)) : ''}"></label>`).join('')}</div>
        <p class="btns"><button class="btn" data-a="checkin">Check-in save karo</button>${that ? `<button class="btn sec" data-a="delbody">Delete karo</button>` : ''}</p>
        ${log.length ? `<table><thead><tr><th>Naap</th><th>Pehla</th><th>Abhi</th><th>Farq</th></tr></thead><tbody>${MEAS.filter(([k]) => lastOf(k)).map(([k, t, u]) => { const a = first(k)[k], b = lastOf(k), d = b - a; return `<tr><td>${t}</td><td>${kg(a)}</td><td>${kg(b)} ${u}</td><td>${d ? (d > 0 ? '+' : '−') + kg(Math.abs(d)) : '0'}</td></tr>`; }).join('')}</tbody></table>` : ''}</section>
      <section class="band blk"><h2>Settings</h2>
        <label class="fld" for="p-h"><span>Height, cm mein ya feet jaise 5.7${ft ? ` (abhi ${ft})` : ''}</span><input id="p-h" data-ch="height" inputmode="decimal" autocomplete="off" value="${esc(cm ?? '')}"></label>
        <div class="fld"><span>Goal</span>${seg(goalId(), 'goal', Object.entries(GOALS).map(([id, g]) => [id, g[0]]))}<p class="mut">${GOALS[goalId()][4]}</p></div>
        <div class="fld"><span>Khana</span>${seg(p.diet, 'diet', Object.entries(TYPES).map(([id, x]) => [id, x[0]]))}</div>
        <div class="fld"><span>8 hafte ka block: abhi hafta ${block()}</span><button class="btn sec" data-a="restart">Hafta 1 se dobara shuru</button></div>
        ${SOLO ? '' : `<claude-share hidden><button class="btn sec">App share karo</button></claude-share>
        <p class="mut" id="sync">${syncText()}</p>`}</section>
      ${SOLO ? `<section class="band blk"><h2>Backup</h2><p>Icon delete karne ya phone badalne par data chala jaata hai. Backup file ko Files app ya apne WhatsApp mein rakh lo.</p>
        <p class="btns"><button class="btn" data-a="backup">Backup lo</button><button class="btn sec" data-a="pick-backup">Backup wapas lao</button></p>${PICK}
        <p class="mut">${backedUp() ? `Aakhri backup: ${ago(backedUp())}.` : 'Abhi tak koi backup nahi liya.'} <span id="sync">${syncText()}</span></p></section>` : ''}`;
  };
  const PICK = '<input type="file" id="back" data-ch="back" accept=".txt,.json,text/plain,application/json" hidden>';

  // ---------- before the first use, on the app's own address ----------
  const SHARE = '<svg class="shr" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 6.8 12 3l4 3.8M8 10H5.5v11h13V10H16"/></svg>';
  const G = {
    install: () => `<section class="band blk gate"><img src="icon-180.png" alt="" width="80" height="80"><h1>Home Screen par lagao</h1><p>Phir ye baaki apps ki tarah icon se khulegi, bina login aur bina internet ke.</p>
      <ol class="steps"><li data-c="b"><h2>Share ${SHARE} dabao</h2><p>Neeche na dikhe to pehle ••• dabao, Share usi mein hai.</p></li>
        <li data-c="r"><h2>Add to Home Screen chuno</h2><p>List mein thoda neeche hota hai. Open as Web App likha aaye to use on rehne do.</p></li>
        <li data-c="y"><h2>Add dabao, phir Gym icon kholo</h2><p>Pehli baar icon se kholte waqt internet on rakho.</p></li></ol>
      <p>Apna data icon wali app mein hi bharna. Safari mein bhara hua data wahan nahi jaata.</p><button class="lnk" data-a="here">Safari mein hi chalao</button></section>`,
    scan: () => `<section class="band blk gate"><h1>iPhone par lagao</h1><p>iPhone ka camera is code par rakho aur jo link aaye use kholo. Aage ke steps phone par dikhenge.</p><div id="qr"></div><p class="mut adr">${esc(HERE)}</p><button class="lnk" data-a="here">Isi computer par kholo</button></section>`,
    setup: () => `<section class="band blk gate"><h1>Do cheezein batao</h1><p>Calories, protein aur diet plan inhi se banenge. Dono baad mein badal sakte hain.</p>
      <label class="fld" for="s-w"><span>Aapka weight (kg)</span><input id="s-w" data-f="s-w" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${esc(S.form['s-w'] || '')}"></label>
      <div class="fld"><span>Khana kaisa hai?</span><ul class="rows">${Object.entries(TYPES).map(([id, [n, , d]]) => `<li><button class="row" id="s-${id}" data-a="s-diet" data-v="${id}" aria-pressed="${S.form['s-d'] === id}"><span class="nm">${n}</span><span class="mt">${d}</span><span class="ct ${S.form['s-d'] === id ? 'full' : 'ring'}">${S.form['s-d'] === id ? TICK : ''}</span></button></li>`).join('')}</ul></div>
      <button class="btn" data-a="begin">App shuru karo</button><button class="lnk" data-a="pick-backup">Purana backup hai, wapas lao</button>${PICK}
      <p class="mut">Koi account nahi banta. ${syncText()}</p></section>`,
  };
  const HERE = location.origin + location.pathname;
  function gate() {
    if (!SOLO || S.docs.profile) return null;
    if (location.protocol.startsWith('http') && !ICON && !box.get('gym6:here')) { if (IOS) return 'install'; if (PC) return 'scan'; }
    return 'setup';
  }

  // ---------- sheets ----------
  const SH = {
    form() { const s = sess(S.day), L = ex(s.ex[S.sheet.i].x); return `<h2>${esc(L.n)}</h2><p><b>${MUSCLES[L.m]?.[0] || ''}</b>${L.s.length ? `, saath mein ${L.s.map(m => MUSCLES[m][0].toLowerCase()).join(', ')}` : ''}. ${EQ[L.eq][0]}.</p>${L.cue ? `<p>${esc(L.cue)}</p>` : ''}<p>Joint mein tez dard ho to usi waqt ruko aur exercise badal do.</p><a class="btn" href="https://www.youtube.com/results?search_query=${encodeURIComponent(L.n + ' proper form')}" target="_blank" rel="noopener">YouTube par form dekho</a>`; },
    swap() {
      const s = sess(S.day), e = s.ex[S.sheet.i], L = ex(e.x), alt = allEx().filter(x => x.m === L.m && !s.ex.some(y => y.x === x.id));
      return `<h2>${esc(L.n)} ki jagah</h2><div class="seg"><button data-a="scope" data-v="" aria-pressed="${!S.sheet.all}">Sirf aaj</button><button data-a="scope" data-v="1" aria-pressed="${!!S.sheet.all}">Hamesha</button></div>
        <ul class="rows">${alt.map(x => { const h = hist(x.id)[0]; return `<li><button class="row" data-a="swap" data-x="${esc(x.id)}"><span class="nm">${esc(x.n)}</span><span class="mt">${EQ[x.eq][0]}${h ? `, pichhli baar ${setsText(h.done, x)}` : ''}</span></button></li>`; }).join('')}</ul><button class="btn sec" data-a="drop">${S.sheet.all ? 'Plan se hatao' : 'Aaj ke liye hatao'}</button>`;
    },
    add() {
      const m = S.sheet.m, has = planOf(S.day).map(e => e.x);
      return `<h2>Exercise jodo</h2><label class="fld" for="add-m"><span>Muscle</span><select id="add-m" data-ch="addm">${Object.entries(MUSCLES).map(([id, x]) => `<option value="${id}"${id === m ? ' selected' : ''}>${x[0]}</option>`).join('')}</select></label>
        <ul class="rows">${allEx().filter(x => x.m === m && !has.includes(x.id)).map(x => `<li><button class="row" data-a="add" data-x="${esc(x.id)}"><span class="nm">${esc(x.n)}</span><span class="mt">${EQ[x.eq][0]}</span></button></li>`).join('')}</ul>
        <h3>Apni exercise</h3><label class="fld" for="c-n"><span>Naam</span><input id="c-n" data-f="c-n" autocomplete="off" maxlength="40" value="${esc(S.form['c-n'] || '')}"></label><label class="fld" for="c-eq"><span>Equipment</span><select id="c-eq" data-f="c-eq">${Object.entries(EQ).map(([id, x]) => `<option value="${id}"${id === S.form['c-eq'] ? ' selected' : ''}>${x[0]}</option>`).join('')}</select></label><button class="btn" data-a="own">Jodo</button>`;
    },
    finish() { const s = sess(S.day), n = planned(s) - count(s); return `<h2>${nSets(n)} baaki</h2><p>Jo ho gaya wo save hai. Phir bhi khatam karna hai?</p><p class="btns"><button class="btn" data-a="finish" data-sure="1">Khatam karo</button><button class="btn sec" data-a="close">Wapas</button></p>`; },
    past() {
      const s = all().ses.find(x => x.id === S.sheet.id); if (!s) return '';
      return `<h2>${PLAN[s.day].a} + ${PLAN[s.day].b}</h2><p>${LONG[dow(s.date)]}, ${nice(s.date)}</p><ul class="plain stackd">${s.ex.filter(e => e.done.length).map(e => `<li><span>${esc(ex(e.x).n)}${e.done.some(d => d.pr) ? ' <i class="tag">PR</i>' : ''}</span> <b>${setsText(e.done, ex(e.x))}</b></li>`).join('')}</ul><button class="btn sec" data-a="delses">Ye workout delete karo</button>`;
    },
    meal() {
      const m = S.sheet.m, items = foodDoc().meals?.[m]?.items || mealPlan()[m], t = total(items);
      return `<h2>${MEALS[m][0]}, sirf aaj</h2><p>${int(t.k)} kcal, ${int(t.p)} g protein</p><ul class="rows">${Object.entries(items).map(([id, q]) => { const f = FOODS[id]; return `<li class="xt"><span class="nm">${f.n}</span><span class="mt">${kg(f.amt * q)}${f.unit ? ' ' + f.unit : ''}, ${int(f.k * q)} kcal</span><span class="ss"><button data-a="mq" data-x="${id}" data-by="-1" aria-label="${f.n} kam">&minus;</button><button data-a="mq" data-x="${id}" data-by="1" aria-label="${f.n} zyada">+</button></span></li>`; }).join('')}</ul><button class="btn" data-a="fooder" data-m="${m}">Isme kuch jodo</button>`;
    },
    food() {
      const A = S.ai;
      return `<h2>${S.sheet.m ? MEALS[S.sheet.m][0] + ' mein jodo' : 'Khana jodo'}</h2>
        ${sample && !S.sheet.m ? `<label class="fld" for="ai-q"><span>Jo khaya, apne shabdon mein likho</span><textarea id="ai-q" data-f="ai-q" rows="2" maxlength="500" placeholder="2 roti, 1 katori rajma, thoda dahi">${esc(S.form['ai-q'] || '')}</textarea></label><button class="btn" data-a="aifood" ${A.busy === 'food' ? 'disabled' : ''}>${A.busy === 'food' ? 'Hisaab lag raha hai' : 'Claude se hisaab lagwao'}</button>${A.err ? `<p class="mut">${esc(A.err)}</p>` : ''}
        ${A.items ? (A.items.length ? `<ul class="plain">${A.items.map(x => `<li><span>${esc(x.n)}</span> <b>${int(x.k)} kcal, ${int(x.p)} g</b></li>`).join('')}</ul><button class="btn" data-a="aiadd">Ye sab jodo</button>` : '<p class="mut">Isme khana samajh nahi aaya. Naam aur matra likho.</p>') : ''}` : ''}
        <label class="fld" for="q"><span>List mein dhoondo</span><input id="q" data-f="q" autocomplete="off" value="${esc(S.form.q || '')}" placeholder="roti, paneer, samosa"></label><ul class="rows" id="hits">${hits()}</ul>
        ${S.sheet.m ? '' : `<h3>Khud likho</h3><div class="flds">${[['n', 'Naam'], ['k', 'Calories'], ['p', 'Protein (g)']].map(([k, t]) => `<label class="fld" for="x-${k}"><span>${t}</span><input id="x-${k}" data-f="x-${k}" autocomplete="off" ${k === 'n' ? 'maxlength="40"' : 'inputmode="decimal"'} value="${esc(S.form['x-' + k] || '')}"></label>`).join('')}</div><button class="btn sec" data-a="xown">Jodo</button>`}`;
    },
  };
  function hits() {
    const q = (S.form.q || '').trim().toLowerCase(), tags = TYPES[prof().diet || 'nonveg'][1];
    const list = Object.values(FOODS).filter(f => tags.includes(f.tag) && (!q || f.n.toLowerCase().includes(q)));
    return list.slice(0, q ? 20 : 8).map(f => `<li><button class="row" data-a="pick" data-x="${f.id}"><span class="nm">${f.n}</span><span class="mt">${kg(f.amt)}${f.unit ? ' ' + f.unit : ''}: ${f.k} kcal, ${f.p} g protein</span><span class="ct">+</span></button></li>`).join('') || '<li class="mut">List mein nahi hai. Neeche khud likh do.</li>';
  }
  function sheet(o) { S.sheet = o; paintSheet(); }
  function paintSheet() {
    if (!S.sheet) { if (dlg.open) dlg.close(); return; }
    const top = dlg.scrollTop;
    dlg.innerHTML = `<div class="in">${SH[S.sheet.t]()}<button class="btn sec x" data-a="close">Band karo</button></div>`;
    if (!dlg.open) { dlg.showModal(); dlg.scrollTop = 0; } else dlg.scrollTop = top;
  }

  // ---------- drawing ----------
  let stale = false;
  function render(force) {
    const a = document.activeElement, typing = a?.matches?.('input,textarea,select') && (view.contains(a) || dlg.contains(a));
    if (typing && !force) { stale = true; return; } // never rebuild a field while someone types in it
    stale = false;
    const id = a?.id, g = gate();
    view.innerHTML = g ? G[g]() : V[S.tab]();
    $('nav').hidden = !!g;
    if (g === 'scan') import('./qr.js').then(m => { const q = $('#qr'); if (q) q.innerHTML = m.qr(HERE); }, () => {});
    S.just = null;
    document.querySelectorAll('nav a').forEach(n => n.toggleAttribute('data-on', n.hash === '#' + S.tab));
    document.querySelectorAll('nav a').forEach(n => n.hash === '#' + S.tab ? n.setAttribute('aria-current', 'page') : n.removeAttribute('aria-current'));
    charts();
    if (S.sheet) paintSheet();
    if (id && !typing) document.getElementById(id)?.focus({ preventScroll: true });
  }
  const ro = new ResizeObserver(list => list.forEach(e => draw(e.target)));
  function charts() { ro.disconnect(); document.querySelectorAll('[data-chart]').forEach(s => { draw(s); ro.observe(s); }); }
  function draw(svg, hover = -1) {
    const { pts, unit } = CH[svg.id], W = svg.getBoundingClientRect().width, H = 190;
    if (!W) return;
    const l = 40, r = 16, t = 26, b = 26, ys = pts.map(p => p.y);
    let lo = Math.min(...ys), hi = Math.max(...ys);
    if (hi - lo < 1) { lo -= 1; hi += 1; }
    const step = [.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100].find(s => (hi - lo) / s <= 4) || 200;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const x0 = +day0(pts[0].d), x1 = +day0(pts.at(-1).d), X = p => l + (x1 === x0 ? .5 : (day0(p.d) - x0) / (x1 - x0)) * (W - l - r), Y = v => t + (hi - v) / (hi - lo) * (H - t - b);
    const ticks = []; for (let v = lo; v <= hi + .001; v += step) ticks.push(v);
    const at = hover < 0 ? pts.length - 1 : hover, p = pts[at], py = hover < 0 && p.a ? p.a : p.y, px = X(p), anchor = px > W - 70 ? 'end' : px < l + 50 ? 'start' : 'middle';
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = ticks.map(v => `<path class="grid" d="M${l} ${Y(v)}H${W - r}"/><text class="ax" x="${l - 8}" y="${Y(v) + 4}" text-anchor="end">${kg(v)}</text>`).join('')
      + `<text class="ax" x="${l}" y="${H - 6}">${nice(pts[0].d)}</text>${x1 > x0 ? `<text class="ax" x="${W - r}" y="${H - 6}" text-anchor="end">${nice(pts.at(-1).d)}</text>` : ''}`
      + (hover < 0 ? '' : `<path class="cross" d="M${px} ${t}V${H - b}"/>`)
      + (pts[0].a ? pts.map(q => `<circle class="raw" cx="${X(q).toFixed(1)}" cy="${Y(q.y).toFixed(1)}" r="3"/>`).join('') : '')
      + `<path class="line" d="M${pts.map(q => `${X(q).toFixed(1)} ${Y(q.a || q.y).toFixed(1)}`).join('L')}"/><circle class="end" cx="${px}" cy="${Y(py)}" r="5"/><text class="val" x="${px}" y="14" text-anchor="${anchor}">${kg(py)} ${unit}${hover < 0 ? (p.a ? ' average' : '') : `, ${nice(p.d)}`}</text>`;
    svg._x = pts.map(X); svg._i = at;
  }

  // ---------- rest timer ----------
  let tickT, ac, osc = [];
  function beep(sec) { // scheduled on the tap itself, since phones only allow sound from a tap
    try {
      osc.forEach(o => { try { o.stop(); } catch { /* already ended */ } });
      osc = [];
      if (sec === null) return;
      ac ??= new (window.AudioContext || window.webkitAudioContext)();
      ac.resume();
      osc = [0, .3, .6].map(d => {
        const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + sec + d;
        o.frequency.value = 880; g.gain.setValueAtTime(0, ac.currentTime); g.gain.setValueAtTime(.3, t); g.gain.exponentialRampToValueAtTime(.001, t + .2);
        o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .22);
        return o;
      });
    } catch { /* no sound here: the bar still counts down */ }
  }
  let lock = null; // keeps the screen on while resting, where the phone allows it
  async function awake(on) { try { if (on) lock ??= await navigator.wakeLock?.request('screen'); else { const l = lock; lock = null; await l?.release(); } } catch { lock = null; } }
  function rest(sec) { S.rest = { end: Date.now() + sec * 1000, total: sec, c: PLAN[S.day]?.c }; beep(sec); awake(true); tick(); }
  function tick() {
    clearTimeout(tickT);
    const el = $('#rest'), r = S.rest, left = r ? Math.ceil((r.end - Date.now()) / 1000) : 0;
    if (!r || left < -15) { S.rest = null; el.hidden = true; awake(false); return; }
    el.hidden = false; el.dataset.c = r.c || 'b';
    $('#rest-t').textContent = left > 0 ? mmss(left) : 'Agla set lagao';
    $('#rest-b').style.width = `${Math.max(0, Math.min(1, (r.end - Date.now()) / 1000 / r.total)) * 100}%`;
    tickT = setTimeout(tick, 250);
  }

  // ---------- messages ----------
  let toastT, undo = null;
  function toast(m, back) {
    const t = $('#toast'); undo = back || null;
    t.innerHTML = `<span>${esc(m)}</span>${back ? '<button data-a="undo">Wapas lao</button>' : ''}`;
    t.hidden = false;
    if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } // top layer, so it also shows above an open sheet
    clearTimeout(toastT); toastT = setTimeout(hush, back ? 6000 : 3200);
  }
  function hush() { const t = $('#toast'); undo = null; t.hidden = true; if (t.showPopover && t.matches(':popover-open')) t.hidePopover(); }
  const undoable = (p, m) => { const old = S.docs[p] ? copy(S.docs[p]) : null; return () => toast(m, () => put(p, old)); };

  // ---------- Claude ----------
  let sample = null;
  function aiErr(e) {
    if (['not_granted', 'sampling_disabled', 'not_declared', 'capability_disabled', 'capability_removed'].includes(e?.code)) { sample = null; return 'Claude ki permission nahi mili.'; }
    return e?.code === 'rate_limited' ? 'Abhi Claude ki limit aa gayi hai, thodi der baad try karo.' : 'Jawab nahi aaya. Ek baar phir try karo.';
  }

  // ---------- actions ----------
  let tapped = 0;
  const top = () => { view.scrollTop = 0; };
  const toOpen = () => requestAnimationFrame(() => $('#open')?.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' }));
  const cur = () => { const s = sess(S.day), i = openIdx(s); return { s, i, e: s.ex[i], L: s.ex[i] && ex(s.ex[i].x), k: `${s.id}:${i}` }; };
  function advance(s, i) { const nx = [...s.ex.keys()].map(k => (k + i + 1) % s.ex.length).find(k => k !== i && s.ex[k].done.length < s.ex[k].sets); S.open[s.id] = nx ?? -1; }
  const A = {
    day(d) { S.day = d.d; S.edit = false; S.ed = null; if (S.tab !== 'workout') go('workout'); render(true); top(); },
    open(d) { const s = sess(S.day); S.open[s.id] = +d.i; S.ed = null; render(true); toOpen(); },
    step(d) {
      const { s, i, L, k } = cur(), x = { ...draft(s, i) }, v = num(x[d.f]);
      x[d.f] = v === null ? (d.f === 'w' ? L.st : 1) : Math.max(d.f === 'r' ? 1 : 0, v + +d.by);
      S.draft[k] = x; const el = $('#in-' + d.f); el.value = kg(x[d.f]);
      if (d.f === 'w') $('#plates').innerHTML = platesHTML(L, x.w);
    },
    log() {
      if (Date.now() - tapped < 600) return; // a double tap is one set
      const { s, i, e, L, k } = cur(), x = draft(s, i), w = num(x.w), r = Math.round(num(x.r) || 0), ed = S.ed?.i === i ? S.ed.k : -1;
      if (w === null || w < 0 || w > 1000) { toast('Pehle weight daalo.'); $('#in-w')?.focus(); return; }
      if (r < 1 || r > 600) { toast(L.sec ? 'Second daalo.' : 'Reps daalo.'); $('#in-r')?.focus(); return; }
      let pr = false, full = false, last = false;
      const ok = edit(S.day, q => {
        const y = q.ex[i];
        q.start ??= Date.now();
        if (ed >= 0) Object.assign(y.done[ed], { w, r }); else y.done.push({ w, r, t: Date.now() });
        flagPR(y.x, y.done, s.id);
        pr = ed < 0 && y.done.at(-1).pr; full = y.done.length >= y.sets; last = q.ex.every(z => z.done.length >= z.sets);
        if (q.end) q.end = Date.now();
      });
      if (!ok) return;
      tapped = Date.now(); hush(); delete S.draft[k]; S.ed = null;
      if (ed < 0 && !last) rest(L.rest);
      if (ed < 0 && full) advance(sess(S.day), i); else S.open[s.id] = i;
      render(true);
      if (ed < 0 && full && !last) toOpen();
      if (pr) toast(`Naya PR: ${L.n} ${wt(w, L) ? wt(w, L) + ' × ' : ''}${r}`);
      if (last && ed < 0) requestAnimationFrame(() => $('[data-a=finish]')?.scrollIntoView({ block: 'center' }));
    },
    chip(d) { const { i, k } = cur(); S.ed = S.ed?.i === i && S.ed.k === +d.k ? null : { i, k: +d.k }; delete S.draft[k]; render(true); },
    unset() { const { s, i, k } = cur(), say = undoable('sessions/' + s.id, 'Set hata diya.'); if (edit(S.day, q => { q.ex[i].done.splice(S.ed.k, 1); flagPR(q.ex[i].x, q.ex[i].done, s.id); })) say(); S.ed = null; delete S.draft[k]; S.open[s.id] = i; render(true); },
    more() { const { s, i } = cur(); if (edit(S.day, q => { q.ex[i].sets = q.ex[i].done.length + 1; })) S.open[s.id] = i; render(true); },
    next() { const { s, i } = cur(); S.ed = null; advance(s, i); render(true); toOpen(); },
    form() { sheet({ t: 'form', i: cur().i }); },
    swapper() { sheet({ t: 'swap', i: cur().i }); },
    scope(d) { S.sheet.all = !!d.v; paintSheet(); },
    swap(d) {
      const s = sess(S.day), i = S.sheet.i, all = S.sheet.all, was = s.ex[i].o || s.ex[i].x, o = all ? d.x : was; // o: what the plan has in this place
      if (all) savePlan(S.day, l => { const e = l.find(e => e.x === was); if (e && !l.some(y => y.x === d.x)) e.x = d.x; });
      if (!s.fresh || !all) edit(S.day, q => { const e = q.ex[i]; if (e.done.length) { q.ex.splice(i + 1, 0, { ...e, x: d.x, o, sets: Math.max(1, e.sets - e.done.length), done: [] }); e.sets = e.done.length; } else Object.assign(e, { x: d.x, o }); });
      const n = sess(S.day); S.open[n.id] = n.ex.findIndex(e => e.x === d.x);
      delete S.draft[`${s.id}:${i}`]; S.sheet = null; paintSheet(); render(true);
    },
    drop() {
      const s = sess(S.day), i = S.sheet.i, x = s.ex[i].x, all = S.sheet.all, p = all ? 'plan' : 'sessions/' + s.id, say = undoable(p, `${ex(x).n} hata diya.`);
      if (s.ex.length < 2) { toast('Kam se kam ek exercise rehni chahiye.'); return; }
      if (all) savePlan(S.day, l => l.filter(e => e.x !== (s.ex[i].o || x)));
      if (!s.fresh || !all) edit(S.day, q => { if (!q.ex[i].done.length) q.ex.splice(i, 1); else q.ex[i].sets = q.ex[i].done.length; });
      delete S.open[s.id]; S.draft = {}; S.sheet = null; paintSheet(); render(true); say();
    },
    finish(d) {
      const s = sess(S.day);
      if (count(s) < planned(s) && !d.sure) { sheet({ t: 'finish' }); return; }
      S.sheet = null; paintSheet();
      if (!edit(S.day, q => { q.end = Date.now(); })) return;
      S.just = S.day; S.rest = null; beep(null); tick(); S.open[s.id] = -1; render(true); top();
    },
    again() { S.again[S.day] = true; render(true); top(); },
    editplan() { S.edit = true; render(true); },
    edone() { S.edit = false; render(true); top(); },
    esets(d) { savePlan(S.day, l => { const e = l[+d.i]; e.sets = Math.max(1, Math.min(8, e.sets + +d.by)); }); render(true); },
    emove(d) { savePlan(S.day, l => { const i = +d.i, j = i + +d.by; [l[i], l[j]] = [l[j], l[i]]; }); render(true); },
    edel(d) { if (planOf(S.day).length < 2) { toast('Kam se kam ek exercise rehni chahiye.'); return; } const say = undoable('plan', `${ex(planOf(S.day)[+d.i].x).n} hata diya.`); savePlan(S.day, l => { l.splice(+d.i, 1); }); render(true); say(); },
    ereset() { const say = undoable('plan', 'Shuru wala plan wapas aa gaya.'), days = { ...S.docs.plan.days }; delete days[S.day]; put('plan', { ...S.docs.plan, days }); render(true); say(); },
    adder() { sheet({ t: 'add', m: ex(planOf(S.day)[0].x).m }); },
    add(d) { const L = ex(d.x); savePlan(S.day, l => { l.push({ x: d.x, sets: 3, lo: L.sec ? 30 : 10, hi: L.sec ? 60 : 15 }); }); S.sheet = null; paintSheet(); render(true); toast(`${L.n} jod diya.`); },
    own() {
      const n = (S.form['c-n'] || '').trim(); if (!n) { toast('Naam likho.'); return; }
      const id = 'own-' + Date.now().toString(36);
      if (!put('custom', { list: [...CUSTOM(), { id, n: n.slice(0, 40), m: S.sheet.m, eq: S.form['c-eq'] || 'bb' }] })) return;
      S.form['c-n'] = ''; A.add({ x: id });
    },
    past(d) { sheet({ t: 'past', id: d.id }); },
    delses() { const p = 'sessions/' + S.sheet.id, say = undoable(p, 'Workout delete ho gaya.'); put(p, null); S.sheet = null; paintSheet(); render(true); say(); },
    'more-hist'() { S.more = true; render(true); },

    diet(d) { setProf({ diet: d.v }); render(true); },
    goal(d) { setProf({ goal: d.v, adj: 0, adjAt: null }); render(true); toast(`Naya target: ${int(goals().k)} kcal, ${goals().p} g protein.`); },
    adj(d) { setProf({ adj: (prof().adj || 0) + +d.by, adjAt: iso() }); render(true); toast(`Naya target: ${int(goals().k)} kcal.`); },
    eat(d) { const plan = mealPlan(); setFood(f => { f.meals ??= {}; const m = f.meals[d.m] ??= { items: plan[d.m] }; m.on = !m.on; }); render(true); },
    mealer(d) { sheet({ t: 'meal', m: d.m }); },
    mq(d) { const plan = mealPlan(), m = S.sheet.m; setFood(f => { f.meals ??= {}; const x = f.meals[m] ??= { items: plan[m] }, q = (x.items[d.x] || 0) + d.by * FOODS[d.x].step; if (q > 0) x.items[d.x] = q; else delete x.items[d.x]; }); render(true); },
    fooder(d) { S.form.q = ''; S.ai = { rev: S.ai.rev }; sheet({ t: 'food', m: d.m }); },
    pick(d) {
      const f = FOODS[d.x], m = S.sheet.m, plan = m && mealPlan();
      setFood(o => { if (m) { o.meals ??= {}; const x = o.meals[m] ??= { items: plan[m] }; x.items[d.x] = (x.items[d.x] || 0) + 1; } else (o.extra ??= []).push({ n: `${f.n} (${kg(f.amt)}${f.unit ? ' ' + f.unit : ''})`, q: 1, k: f.k, p: f.p, c: f.c, f: f.f }); });
      if (m) S.sheet = { t: 'meal', m };
      render(true); toast(`${f.n} jod diya.`);
    },
    xown() {
      const k = num(S.form['x-k']), p = num(S.form['x-p']) || 0, n = (S.form['x-n'] || '').trim();
      if (!n || k === null || k < 0 || k > 5000 || p < 0 || p > 500) { toast('Naam aur sahi calories daalo.'); return; }
      setFood(o => { (o.extra ??= []).push({ n: n.slice(0, 40), q: 1, k, p, c: 0, f: 0 }); });
      for (const x of 'nkp') S.form['x-' + x] = '';
      S.sheet = null; paintSheet(); render(true); toast(`${n} jod diya.`);
    },
    xq(d) { const say = undoable('food/' + iso(), 'Hata diya.'); let gone = false; setFood(f => { const e = f.extra[+d.i]; e.q += +d.by; if (e.q <= 0) { f.extra.splice(+d.i, 1); gone = true; } }); render(true); if (gone) say(); },
    water(d) { setFood(f => { f.water = Math.max(0, Math.min(40, (f.water || 0) + +d.by)); }); render(true); },
    habit(d) { setFood(f => { f.hab = { ...f.hab, [d.h]: !f.hab?.[d.h] }; }); render(true); },
    copyshop() { navigator.clipboard.writeText('Hafte ka raashan\n' + S.shop.map(([n, q]) => `${n}: ${q}`).join('\n')).then(() => toast('List copy ho gayi.'), () => toast('Copy nahi hua. List ko daba kar copy karo.')); },
    async aifood() {
      const q = (S.form['ai-q'] || '').trim(); if (!q) { toast('Pehle likho kya khaya.'); return; }
      S.ai = { rev: S.ai.rev, busy: 'food' }; paintSheet();
      try {
        const out = await sample.json(`Kisi ne Hinglish mein likha hai ki kya khaya. Aam Indian ghar ke portion maan kar har item ki calories aur macros ka andaza lagao.\n\nKhana: """${q.slice(0, 500)}"""\n\nSirf JSON array do. Har item: {"n":"2 roti","k":200,"p":7,"c":40,"f":1}. n = matra aur naam (chhota), k = kcal, p = protein g, c = carbs g, f = fat g, sab poore item ke numbers. Agar isme koi khana nahi hai to [] do.`);
        const ok = (Array.isArray(out) ? out : []).slice(0, 15).map(x => ({ n: String(x?.n ?? '').slice(0, 60), ...Object.fromEntries([...'kpcf'].map(z => [z, Math.max(0, Math.min(z === 'k' ? 5000 : 600, num(x?.[z]) || 0))])) })).filter(x => x.n && x.k);
        S.ai = { rev: S.ai.rev, items: ok };
      } catch (e) { const m = aiErr(e); S.ai = { rev: S.ai.rev, err: m }; if (!sample) toast(m + ' List se ya khud likh kar jodo.'); }
      if (S.sheet?.t === 'food') paintSheet();
    },
    aiadd() { const it = S.ai.items; setFood(o => { (o.extra ??= []).push(...it.map(x => ({ ...x, q: 1 }))); }); S.ai = { rev: S.ai.rev }; S.form['ai-q'] = ''; S.sheet = null; paintSheet(); render(true); toast('Jod diya.'); },
    async review() {
      const had = S.ai.rev, from = plus(iso(), -14), g = goals(), name = m => MUSCLES[m][0];
      const lines = all().ses.filter(s => s.date >= from && count(s)).map(s => `${s.date} ${PLAN[s.day].a}+${PLAN[s.day].b}: ` + s.ex.filter(e => e.done.length).map(e => `${ex(e.x).n} [${setsText(e.done, ex(e.x))}; plan ${e.sets}x${e.lo}-${e.hi}]`).join('; '));
      const food = Object.keys(S.docs).filter(p => p.startsWith('food/') && p.slice(5) >= from).map(p => { const t = eaten(S.docs[p]); return `${p.slice(5)}: ${int(t.k)} kcal, ${int(t.p)} g protein`; });
      S.ai = { busy: 'rev', rev: '' }; render(true);
      try {
        const { text } = await sample(`Tum ek seedhe aur dhyaan se dekhne wale strength coach ho. Neeche ek vyakti ke pichhle 14 din ka log hai. Hinglish (Roman script) mein likho, zyada se zyada 170 shabd, bina markdown, bina emoji. Pehle 2 line: kya achha gaya aur kya kam raha, asli numbers ke saath. Phir "Agle hafte:" aur 3 kaam, har ek alag line par, exercise ka naam aur weight/sets ke saath. Sirf data se bolo; jo data mein nahi hai wo mat banao. Medical salah mat do.\n\nGoal: ${GOALS[goalId()][0]}, target ${g.k} kcal aur ${g.p} g protein. Block ka hafta ${block()} / 8.\nWeak muscles: ${(prof().weak || []).map(name).join(', ') || 'nahi bataye'}. Strong: ${(prof().strong || []).map(name).join(', ') || 'nahi bataye'}.\nWorkouts:\n${lines.join('\n').slice(0, 9000)}\nWeight log: ${all().body.filter(b => b.w && b.id >= from).map(b => `${b.id} ${b.w} kg`).join(', ') || 'khaali'}\nKhana:\n${food.join('\n') || 'log nahi kiya'}`,
          { onText: ({ text }) => { S.ai.rev = text; const el = $('#rev'); if (el) el.textContent = text; else render(); } });
        S.ai = { rev: text };
      } catch (e) { const m = aiErr(e); S.ai = { rev: e?.text || had || '' }; toast(m); }
      render();
    },

    mus(d) { S.mus = S.mus === d.m ? null : d.m; render(true); if (S.mus) requestAnimationFrame(() => $('#mus')?.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' })); },
    mark(d) { const off = l => (l || []).filter(x => x !== S.mus), p = prof(), o = { weak: off(p.weak), strong: off(p.strong), unsure: off(p.unsure) }; if (d.v !== 'normal') o[d.v].push(S.mus); setProf(o); render(true); },
    bump(d) {
      const m = S.mus, by = Math.sign(+d.by), days = Object.fromEntries(WD.slice(0, 6).map(x => [x, copy(planOf(x))]));
      for (let k = 0; k < Math.abs(+d.by); k++) {
        const list = Object.values(days).flat().filter(e => ex(e.x).m === m && (by > 0 ? e.sets < 5 : e.sets > 1));
        if (by < 0) list.reverse(); // take sets off the later exercises first
        list.sort((a, b) => by * (a.sets - b.sets));
        if (list[0]) list[0].sets += by;
        else if (by > 0) { // nothing trains it yet: put its first exercise on the shortest day
          const x = LIB.find(L => L.m === m), day = Object.values(days).sort((a, b) => a.reduce((n, e) => n + e.sets, 0) - b.reduce((n, e) => n + e.sets, 0))[0];
          if (x && !day.some(e => e.x === x.id)) day.push({ x: x.id, sets: 2, lo: 10, hi: 15 });
          break;
        }
      }
      const say = undoable('plan', by > 0 ? 'Plan mein sets badh gaye.' : 'Plan mein sets kam ho gaye.');
      if (put('plan', { ...S.docs.plan, days })) say();
      render(true);
    },
    checkin() {
      const day = S.bday || iso(), o = { ...S.docs['body/' + day], date: day }, lim = { w: [30, 250] };
      for (const [k, t] of MEAS) { const v = S.form['b-' + k]; if (v === undefined) continue; if (!String(v).trim()) { delete o[k]; continue; } const n = num(v), [a, b] = lim[k] || [10, 250]; if (n === null || n < a || n > b) { toast(`${t} ka number check karo.`); return; } o[k] = n; }
      if (!MEAS.some(([k]) => o[k])) { toast('Kam se kam weight daalo.'); return; }
      if (!put('body/' + day, o)) return;
      noForm(); S.bday = null;
      render(true); toast(day === iso() ? 'Check-in save ho gaya.' : `${nice(day)} ka check-in save ho gaya.`);
    },
    delbody() { const p = 'body/' + (S.bday || iso()), say = undoable(p, 'Check-in delete ho gaya.'); if (!put(p, null)) return; noForm(); S.bday = null; render(true); say(); },
    restart() { const t = iso(); setProf({ start: dow(t) === 'mon' ? t : plus(monday(t), 7) }); render(true); toast(dow(t) === 'mon' ? 'Block aaj se hafta 1.' : 'Block agle Monday se hafta 1.'); },

    here() { box.set('gym6:here', 1); render(true); top(); },
    's-diet'(d) { S.form['s-d'] = d.v; render(true); },
    begin() {
      const w = num(S.form['s-w']), t = iso(), diet = S.form['s-d'];
      if (w === null || w < 30 || w > 250) { toast('Weight kg mein daalo, jaise 70.'); $('#s-w').focus(); return; }
      if (!diet) { toast('Khana chuno.'); return; }
      setProf({ start: dow(t) === 'mon' ? t : plus(monday(t), 7), goal: 'recomp', diet, weak: Object.keys(FOCUS.weak), strong: Object.keys(FOCUS.strong) });
      put('body/' + t, { date: t, w }); S.form = {}; hush();
      navigator.storage?.persist?.().catch(() => {});
      render(true); top();
    },
    async backup() {
      const name = `gym-backup-${iso()}.txt`, f = new File([JSON.stringify({ app: 'gym6', docs: S.docs })], name, { type: 'text/plain' });
      try {
        if (!PC && navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); // the iPhone's own sheet: Files, WhatsApp, Mail
        else { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(f), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); }
      } catch (e) { if (e?.name !== 'AbortError') toast('Backup nahi bana. Ek baar phir try karo.'); return; }
      box.set('gym6:backup', iso()); render(true); toast('Backup ban gaya.');
    },
    'pick-backup'() { $('#back').click(); },

    go(d) { go(d.t); if (d.to) requestAnimationFrame(() => document.getElementById(d.to)?.scrollIntoView({ block: 'start' })); },
    close() { S.sheet = null; paintSheet(); render(true); },
    undo() { const f = undo; hush(); if (f) { f(); S.draft = {}; S.ed = null; render(true); } },
    plus15() { if (S.rest) { const left = Math.max(0, S.rest.end - Date.now()) / 1000 + 15; S.rest.end = Date.now() + left * 1000; S.rest.total = Math.max(S.rest.total, left); beep(left); tick(); } },
    norest() { S.rest = null; beep(null); tick(); },
  };
  const noForm = () => { for (const [k] of MEAS) delete S.form['b-' + k]; };
  const CG = {
    bday(t) { S.bday = t.value >= '2020' && t.value < iso() ? t.value : null; noForm(); }, // an earlier day can be corrected or removed
    ereps(t) { const [lo, hi] = t.value.split('-').map(Number); savePlan(S.day, l => { Object.assign(l[+t.dataset.i], { lo, hi }); }); },
    strx(t) { S.strx = t.value; },
    addm(t) { S.sheet.m = t.value; },
    back(t) { t.files[0]?.text().then(takeBack).catch(() => toast('Ye is app ki backup file nahi hai.')); },
    height(t) { // 170, or feet and inches the way people write them: 5'7, 5.7
      const f = t.value.trim().match(/^([4-7])(?:\D+(\d{1,2}))?\D*$/), n = f && +(f[2] || 0) < 12 ? Math.round((f[1] * 12 + +(f[2] || 0)) * 2.54) : num(t.value);
      if (n && n >= 100 && n <= 250) setProf({ h: n }); else toast('Height aise likho: 170 ya 5.7');
    },
  };

  // ---------- events ----------
  function go(tab) { if (!V[tab]) return; S.tab = tab; S.edit = false; if (location.hash !== '#' + tab) location.hash = tab; render(true); top(); paintSync(); }
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-a]');
    if (!b || b.disabled || !A[b.dataset.a]) return;
    if (b.tagName === 'A') e.preventDefault();
    A[b.dataset.a](b.dataset);
  });
  dlg.addEventListener('click', e => { if (e.target === dlg) A.close(); });
  dlg.addEventListener('close', () => { if (S.sheet) { S.sheet = null; render(true); } });
  document.addEventListener('input', e => {
    const t = e.target, f = t.dataset.f; if (!f) return;
    if (f === 'w' || f === 'r') { const { s, i, L, k } = cur(); S.draft[k] = { ...draft(s, i), [f]: t.value }; if (f === 'w') $('#plates').innerHTML = platesHTML(L, num(t.value)); return; }
    S.form[f] = t.value;
    if (f === 'q') $('#hits').innerHTML = hits();
  });
  document.addEventListener('change', e => { const f = CG[e.target.dataset.ch]; if (f) { f(e.target); render(true); } });
  document.addEventListener('focusin', e => { if (e.target.matches('input[inputmode=decimal]')) setTimeout(() => e.target.select(), 0); });
  document.addEventListener('focusout', () => setTimeout(() => {
    if (stale) render();
    if (ICON && !document.activeElement?.matches('input,textarea,select')) scrollTo(0, 0); // iOS can leave a Home Screen app pushed up after the keyboard closes
  }, 0));
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('input')) e.target.blur();
    const m = e.target.closest?.('path[data-a]'), c = e.target.closest?.('[data-chart]'), by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (m && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); A.mus(m.dataset); }
    if (c && by) { e.preventDefault(); draw(c, Math.max(0, Math.min(c._x.length - 1, c._i + by))); }
  });
  for (const t of ['pointermove', 'pointerdown']) document.addEventListener(t, e => {
    const c = e.target.closest?.('[data-chart]'); if (!c) return;
    const x = e.clientX - c.getBoundingClientRect().left; let i = 0;
    c._x.forEach((v, k) => { if (Math.abs(v - x) < Math.abs(c._x[i] - x)) i = k; });
    draw(c, i);
  });
  document.addEventListener('pointerout', e => { const c = e.target.closest?.('[data-chart]'); if (c && !c.contains(e.relatedTarget)) draw(c); });
  addEventListener('hashchange', () => { const t = location.hash.slice(1); if (V[t] && t !== S.tab) go(t); });
  let seenDay = iso(), worker = null; // sw.js keeps the app itself on the phone
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    tick(); Object.keys(S.dirty).forEach(p => flush(p)); worker?.update().catch(() => {});
    if (seenDay !== iso()) { seenDay = iso(); S.day = home(); S.again = {}; render(); } // opened again on another day
  });

  // ---------- start ----------
  let started = false;
  function start(old) {
    if (started) return;
    started = true;
    old ||= {};
    const h = location.hash.slice(1);
    Object.assign(S, { tab: V[h] ? h : old.tab || 'workout', day: old.on === iso() && old.day || dow(iso()), open: old.open || {}, draft: old.draft || {}, form: old.form || {}, rest: old.rest || null, mus: old.mus || null, strx: old.strx || null, bday: old.bday || null, edit: !!old.edit });
    useCache(box.get('gym6:last') || 'local');
    if (old.on !== iso()) S.day = home();
    render(); paintSync(); tick();
    if (!SOLO) connect();
    else if (location.protocol.startsWith('http')) {
      navigator.serviceWorker?.addEventListener('controllerchange', paintSync);
      navigator.serviceWorker?.register('sw.js').then(r => { worker = r; }, () => {});
    }
    window.claude?.use?.('sample')?.then(f => { sample = f; if (f) render(); }, () => {});
  }
  const hot = window.claude?.hot;
  hot?.snapshot(() => ({ on: iso(), tab: S.tab, day: S.day, open: S.open, draft: S.draft, form: S.form, rest: S.rest, mus: S.mus, strx: S.strx, bday: S.bday, edit: S.edit }));
  if (hot?.ready) { hot.ready(start); setTimeout(start, 2000); } else start(hot?.data ?? {});

  // For checks from the console
  window.gym = { S, goals, mealPlan, total, planSets, range, target, sess, block, trend, all };
}
