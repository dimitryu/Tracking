// Trip extras: announcements bar, location sharing (one-off and live), shared expenses, currency converter,
// per-day weather and "save for offline". Kept apart from app.js; app.js passes in what it owns (state, firestore, dialogs).
export const CURRENCIES = ['ILS', 'USD', 'EUR', 'GBP', 'GEL', 'TRY', 'AMD', 'AZN', 'RUB', 'UAH', 'PLN', 'CZK', 'HUF', 'CHF', 'THB', 'JPY', 'AED', 'EGP', 'JOD', 'CAD', 'AUD', 'INR', 'CNY', 'MXN', 'BRL', 'RON', 'BGN', 'RSD', 'ALL', 'MDL', 'KZT', 'UZS'];
const COUNTRY_CUR = {
  GEL: ['georgia', 'גאורגיה', 'גרוזיה', 'грузия'], ILS: ['israel', 'ישראל', 'израиль'], USD: ['usa', 'united states', 'ארצות הברית', 'ארהב', 'сша'],
  EUR: ['italy', 'france', 'spain', 'germany', 'greece', 'portugal', 'netherlands', 'austria', 'cyprus', 'croatia', 'ireland', 'belgium', 'finland', 'slovenia', 'slovakia', 'malta', 'montenegro',
    'איטליה', 'צרפת', 'ספרד', 'גרמניה', 'יוון', 'פורטוגל', 'הולנד', 'אוסטריה', 'קפריסין', 'קרואטיה', 'אירלנד', 'בלגיה', 'מונטנגרו', 'италия', 'франция', 'испания', 'германия', 'греция', 'кипр', 'хорватия'],
  TRY: ['turkey', 'טורקיה', 'турция'], GBP: ['uk', 'united kingdom', 'england', 'בריטניה', 'אנגליה', 'великобритания'], THB: ['thailand', 'תאילנד', 'таиланд'], JPY: ['japan', 'יפן', 'япония'],
  CZK: ['czechia', 'czech republic', 'צכיה', 'צ׳כיה', 'чехия'], HUF: ['hungary', 'הונגריה', 'венгрия'], PLN: ['poland', 'פולין', 'польша'], AMD: ['armenia', 'ארמניה', 'армения'], AZN: ['azerbaijan', 'אזרבייג׳ן', 'азербайджан'],
  AED: ['uae', 'united arab emirates', 'האמירויות', 'дубай', 'оаэ'], EGP: ['egypt', 'מצרים', 'египет'], JOD: ['jordan', 'ירדן', 'иордания'], CHF: ['switzerland', 'שווייץ', 'швейцария'], RON: ['romania', 'רומניה', 'румыния'],
  BGN: ['bulgaria', 'בולגריה', 'болгария'], RSD: ['serbia', 'סרביה', 'сербия'], ALL: ['albania', 'אלבניה', 'албания'], RUB: ['russia', 'רוסיה', 'россия'], UAH: ['ukraine', 'אוקראינה', 'украина'],
};
export const currencyOfCountry = (name) => { const n = String(name || '').trim().toLowerCase(); return Object.keys(COUNTRY_CUR).find((k) => COUNTRY_CUR[k].includes(n)) || ''; };

// Debts: net balance per person -> a short list of "who pays whom" (greedy, at most n-1 transfers).
export function settle(net) {
  const cr = [], db = [];
  Object.entries(net).forEach(([u, v]) => { const r = Math.round(v * 100) / 100; if (r > 0.004) cr.push([u, r]); else if (r < -0.004) db.push([u, -r]); });
  cr.sort((a, b) => b[1] - a[1]); db.sort((a, b) => b[1] - a[1]);
  const out = [];
  let i = 0, j = 0;
  while (i < db.length && j < cr.length) {
    const amt = Math.min(db[i][1], cr[j][1]);
    out.push({ from: db[i][0], to: cr[j][0], amount: Math.round(amt * 100) / 100 });
    db[i][1] -= amt; cr[j][1] -= amt;
    if (db[i][1] < 0.005) i++;
    if (cr[j][1] < 0.005) j++;
  }
  return out;
}
export function balances(expenses) {
  const byCur = {};
  for (const e of expenses) {
    const split = Array.isArray(e.split) && e.split.length ? e.split : [e.paidBy];
    const amt = Number(e.amount) || 0;
    const net = (byCur[e.currency || '?'] ||= {});
    net[e.paidBy] = (net[e.paidBy] || 0) + amt;
    split.forEach((u) => { net[u] = (net[u] || 0) - amt / split.length; });
  }
  return byCur;
}
export const convert = (amount, from, to, rates) => (rates && rates[from] && rates[to] ? (amount / rates[from]) * rates[to] : null);

const WX = { 0: '☀️', 1: '🌤', 2: '⛅', 3: '☁️', 45: '🌫', 48: '🌫', 51: '🌦', 53: '🌦', 55: '🌧', 56: '🌧', 57: '🌧', 61: '🌧', 63: '🌧', 65: '🌧', 66: '🌧', 67: '🌧', 71: '🌨', 73: '🌨', 75: '❄️', 77: '🌨', 80: '🌦', 81: '🌧', 82: '⛈', 85: '🌨', 86: '❄️', 95: '⛈', 96: '⛈', 99: '⛈' };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full */ } };

// IndexedDB: tickets and documents kept on the device for offline use.
const idb = () => new Promise((ok, no) => { const r = indexedDB.open('trips-offline', 1); r.onupgradeneeded = () => r.result.createObjectStore('docs'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const idbPut = async (k, v) => { const d = await idb(); return new Promise((ok, no) => { const tx = d.transaction('docs', 'readwrite'); tx.objectStore('docs').put(v, k); tx.oncomplete = ok; tx.onerror = () => no(tx.error); }); };
const idbGet = async (k) => { const d = await idb(); return new Promise((ok, no) => { const rq = d.transaction('docs').objectStore('docs').get(k); rq.onsuccess = () => ok(rq.result); rq.onerror = () => no(rq.error); }); };

export function createExtras(c) {
  const { S, db, FV, tr, esc, toast } = c;
  const tripRef = () => db.collection('trips').doc(S.tripId);
  const nameOf = (u) => (S.members.find((m) => m.uid === u) || {}).name || '?';
  const today = () => ymd(new Date());
  const tripOver = () => !!(S.trip?.endDate && today() > S.trip.endDate);
  const ago = (ts) => {
    const ms = ts?.toMillis ? ts.toMillis() : 0; if (!ms) return '';
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    return m < 1 ? tr('now') : m < 60 ? `${m} ${tr('min_short')}` : m < 1440 ? `${Math.round(m / 60)} ${tr('hours_short')}` : `${Math.round(m / 1440)} ${tr('days_short')}`;
  };
  Object.assign(S, { messages: [], locs: [], expenses: [], wx: jget('wx.cache', {}) });

  /* ----- realtime lists ----- */
  function listen(ref) {
    const on = (q, key, after) => q.onSnapshot((s) => { S[key] = s.docs.map((d) => ({ id: d.id, ...d.data() })); if (after) after(); c.render(); }, () => {});
    return [
      on(ref.collection('messages').orderBy('ts', 'desc').limit(30), 'messages'),
      on(ref.collection('expenses'), 'expenses'),
      ref.collection('locations').onSnapshot((s) => { S.locs = s.docs.map((d) => ({ id: d.id, ...d.data() })); paintLocs(); }, () => {}),
    ];
  }
  function reset() { stopLive(); S.messages = []; S.locs = []; S.expenses = []; }

  /* ----- announcements ----- */
  const seenKey = () => 'msg.seen.' + S.tripId;
  function msgBar() {
    const m = S.messages[0];
    if (!m || localStorage.getItem(seenKey()) === m.id) return '';
    const ms = m.ts?.toMillis ? m.ts.toMillis() : Date.now();
    if (Date.now() - ms > 48 * 3600e3) return '';
    return `<div class="msgbar"><div class="mb-t" data-act="openMessages"><b>📣 ${esc(m.name || '')}</b> <span class="muted">${esc(ago(m.ts))}</span><br>${esc(m.text)}</div>${m.uid === c.uid() || c.isGuide() ? `<button class="ibtn" data-act="delMsg" data-id="${m.id}" aria-label="${tr('delete')}">🗑</button>` : ''}<button class="ibtn" data-act="dismissMsg" aria-label="${tr('close')}">✕</button></div>`;
  }
  function openMessages() {
    const list = S.messages.map((m) => `<div class="card" style="margin:6px 0"><b>${esc(m.name || '')}</b> <span class="muted">${esc(ago(m.ts))}</span><div style="white-space:pre-wrap">${esc(m.text)}</div>${m.uid === c.uid() || c.isGuide() ? `<button type="button" class="btn sm sec" data-act="delMsg" data-id="${m.id}">${tr('delete')}</button>` : ''}</div>`).join('');
    c.showHtml(`<h3>📣 ${tr('messages')}</h3><textarea id="msgtxt" maxlength="300" rows="2" placeholder="${esc(tr('msg_ph'))}"></textarea><div class="row" style="margin:8px 0"><button type="button" class="btn" id="msgsend">${tr('send')}</button></div>${list || `<p class="muted">${tr('no_messages')}</p>`}`);
    $('#msgsend').onclick = async () => {
      const text = $('#msgtxt').value.trim(); if (!text) return;
      try { await tripRef().collection('messages').add({ text, uid: c.uid(), name: S.user.displayName || S.user.email || '', ts: FV.serverTimestamp() }); toast(tr('sent')); openMessages(); } catch { toast(tr('error')); }
    };
    c.render();
  }
  async function delMsg(id) { if (!confirm(tr('confirm_del_item'))) return; try { await tripRef().collection('messages').doc(id).delete(); if ($('#msgtxt')) setTimeout(openMessages, 300); } catch { toast(tr('error')); } }
  const $ = (s) => document.querySelector(s);

  /* ----- my location ----- */
  function here() {
    return new Promise((ok, no) => (navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, no, { enableHighAccuracy: true, timeout: 15000, maximumAge: 20000 }) : no(new Error('geo'))));
  }
  async function shareLocation() {
    toast(tr('loading'));
    let p; try { p = await here(); } catch { toast(tr('loc_denied')); return; }
    const url = `https://www.google.com/maps/search/?api=1&query=${p.coords.latitude.toFixed(6)},${p.coords.longitude.toFixed(6)}`;
    const text = `📍 ${tr('my_location')}: ${url}`;
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  }

  /* ----- live location of participants ----- */
  let sendPos = () => {};
  // one-time: switch live location + show participants on for devices that already used the app
  try { if (!localStorage.getItem('liveDefault1')) { localStorage.setItem('liveLoc', '1'); localStorage.setItem('showPeople', '1'); localStorage.setItem('liveDefault1', '1'); } } catch {}
  const liveOn = () => localStorage.getItem('liveLoc') !== '0';
  function setLive(on) {
    if (on && !confirm(tr('live_confirm'))) return;
    localStorage.setItem('liveLoc', on ? '1' : '0');
    if (!on) { stopLive(); if (S.tripId && S.user) tripRef().collection('locations').doc(c.uid()).delete().catch(() => {}); }
    c.render();
  }
  const showPeople = () => localStorage.getItem('showPeople') !== '0';
  function togglePeople() { localStorage.setItem('showPeople', showPeople() ? '0' : '1'); paintLocs(); document.querySelectorAll('[data-act="togglePeople"]').forEach((b) => { b.classList.toggle('on', showPeople()); b.setAttribute('aria-checked', String(showPeople())); }); }
  const peopleBtn = () => (S.locs.length || liveOn() ? `<button type="button" class="ibtn ${showPeople() ? 'on' : ''}" data-act="togglePeople" title="${tr('show_people')}" aria-label="${tr('show_people')}">👥</button>` : '');
  function ensureLive() {
    const want = S.view === 'trip' && S.trip && liveOn() && !tripOver() && navigator.geolocation;
    if (!want) { if (S.watch != null) stopLive(); return; }
    if (S.watch != null && S.watchTrip === S.tripId) return;
    stopLive();
    S.watchTrip = S.tripId; S.lastSent = 0; let last = null;
    sendPos = (p) => {
      if (S.watch == null) return;
      const now = Date.now(), pt = [p.coords.latitude, p.coords.longitude];
      const moved = last ? Math.hypot(pt[0] - last[0], pt[1] - last[1]) * 111000 : 1e9;
      if (now - S.lastSent < 30000 || (moved < 25 && now - S.lastSent < 300000)) return;
      S.lastSent = now; last = pt;
      tripRef().collection('locations').doc(c.uid()).set({ uid: c.uid(), name: S.user.displayName || S.user.email || '', lat: pt[0], lon: pt[1], acc: Math.round(p.coords.accuracy || 0), ts: FV.serverTimestamp() }).catch(() => {});
    };
    S.watch = navigator.geolocation.watchPosition(sendPos, () => {}, { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 });
    applyWake();
  }
  let wake = null;
  const wakeOn = () => localStorage.getItem('keepAwake') === '1';
  async function applyWake() {
    try {
      if (wakeOn() && S.watch != null && 'wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
      else if ((!wakeOn() || S.watch == null) && wake) { await wake.release(); wake = null; }
    } catch { wake = null; }
  }
  function toggleAwake() { localStorage.setItem('keepAwake', wakeOn() ? '0' : '1'); applyWake(); c.render(); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.watch != null) { S.lastSent = 0; applyWake(); navigator.geolocation.getCurrentPosition(sendPos, () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }); } });
  function stopLive() { if (wake) { wake.release().catch(() => {}); wake = null; } if (S.watch != null && navigator.geolocation) navigator.geolocation.clearWatch(S.watch); S.watch = null; S.watchTrip = null; }
  // Google Maps cannot show our pins, so each sharing participant gets a link that opens Google Maps on their last position.
  function peopleLinks() {
    const el = document.getElementById('gpeople'); if (!el) return;
    const fresh = tripOver() || !showPeople() ? [] : S.locs.filter((l) => l.uid !== c.uid() && typeof l.lat === 'number' && l.ts?.toMillis && Date.now() - l.ts.toMillis() < 12 * 3600e3);
    el.innerHTML = fresh.map((l) => `<a class="btn sm sec" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${l.lat.toFixed(6)},${l.lon.toFixed(6)}">👤 ${esc((l.name || '?').split(' ')[0])} · ${esc(ago(l.ts))} ↗</a>`).join(' ');
    el.hidden = !fresh.length;
  }
  function paintLocs() {
    peopleLinks();
    try {
      if (S.locLayer) { S.locLayer.remove(); S.locLayer = null; }
      if (!S.map || S.view !== 'trip' || S.tab !== 'route' || tripOver() || !showPeople() || !window.L) return;
      const g = L.layerGroup().addTo(S.map); S.locLayer = g;
      S.locs.forEach((l) => {
        const ms = l.ts?.toMillis ? l.ts.toMillis() : 0;
        if (!ms || Date.now() - ms > 12 * 3600e3 || typeof l.lat !== 'number') return;
        const me = l.uid === c.uid(), fresh = Date.now() - ms < 15 * 60e3;
        const html = `<span class="pin person ${me ? 'me' : ''} ${fresh ? '' : 'stale'}">${esc((l.name || '?').trim().charAt(0).toUpperCase())}</span>`;
        L.marker([l.lat, l.lon], { icon: L.divIcon({ className: '', html, iconSize: [30, 30], iconAnchor: [15, 15] }), zIndexOffset: 800 }).addTo(g).bindTooltip(`${esc(l.name || '')} · ${esc(ago(l.ts))}`);
      });
    } catch { /* map not ready */ }
  }

  /* ----- shared expenses ----- */
  const money = (n, cur) => `${(Math.round(n * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${cur}`;
  function expensesView() {
    const bal = balances(S.expenses);
    const parts = Object.entries(bal).map(([cur, net]) => {
      const tx = settle(net);
      return `<div class="card"><b>${esc(cur)}</b>${tx.length ? tx.map((x) => `<div>${esc(nameOf(x.from))} → ${esc(nameOf(x.to))}: <b>${esc(money(x.amount, cur))}</b></div>`).join('') : `<div class="muted">${tr('all_settled')}</div>`}</div>`;
    }).join('');
    const list = [...S.expenses].sort((a, b) => (b.date || '').localeCompare(a.date || '')).map((e) => {
      const n = (e.split || []).length;
      const can = e.createdBy === c.uid() || c.isGuide();
      return `<div class="card"><div class="row" style="justify-content:space-between"><b>${esc(e.title)}</b><b>${esc(money(Number(e.amount) || 0, e.currency || ''))}</b></div>
        <div class="muted">${tr('paid_by')} ${esc(nameOf(e.paidBy))} · ${n} ${tr('people')}${e.date ? ' · ' + esc(c.fmtDate(e.date)) : ''}</div>${can ? `<button class="btn sm sec" data-act="delExpense" data-id="${e.id}" style="margin-top:8px">${tr('delete')}</button>` : ''}</div>`;
    }).join('');
    return `<h3 style="margin:10px 0 4px">💸 ${tr('expenses')}</h3><button class="btn" data-act="addExpense">+ ${tr('add_expense')}</button>
      ${S.expenses.length ? `<h4 style="margin:14px 0 2px">${tr('balances')}</h4>${parts}<h4 style="margin:14px 0 2px">${tr('expense_list')}</h4>${list}` : `<p class="muted">${tr('no_expenses')}</p>`}`;
  }
  async function addExpense() {
    const last = localStorage.getItem('exp.cur') || currencyOfCountry((S.trip?.countries || [])[0]) || 'EUR';
    const cur = [last, ...CURRENCIES.filter((x) => x !== last)];
    const uids = S.members.map((m) => m.uid);
    const v = await c.openForm(tr('add_expense'), [
      { k: 'title', label: tr('expense_title'), required: true },
      { k: 'amount', label: tr('amount'), type: 'number', step: 'any', mode: 'decimal', required: true },
      { k: 'currency', label: tr('currency'), type: 'select', options: cur.map((x) => [x, x]) },
      { k: 'paidBy', label: tr('paid_by'), type: 'select', options: S.members.map((m) => [m.uid, m.name || '?']) },
      { k: 'split', label: tr('split_between'), type: 'checks', options: S.members.map((m) => [m.uid, m.name || '?']) },
    ], { currency: last, paidBy: c.uid(), split: uids });
    if (!v) return;
    const amount = Number(String(v.amount).replace(',', '.'));
    if (!(amount > 0) || !v.split.length) { toast(tr('error')); return; }
    localStorage.setItem('exp.cur', v.currency);
    try { await tripRef().collection('expenses').add({ title: v.title.trim(), amount, currency: v.currency, paidBy: v.paidBy, split: v.split, date: today(), createdBy: c.uid(), createdAt: FV.serverTimestamp() }); } catch { toast(tr('error')); }
  }
  async function delExpense(id) { if (!confirm(tr('confirm_del_item'))) return; try { await tripRef().collection('expenses').doc(id).delete(); } catch { toast(tr('error')); } }

  /* ----- currency converter ----- */
  async function getRates() {
    const cached = jget('fx.rates', null);
    if (cached && Date.now() - cached.ts < 12 * 3600e3) return cached.rates;
    try {
      const r = await (await fetch('https://open.er-api.com/v6/latest/USD')).json();
      if (r.result === 'success') { jset('fx.rates', { ts: Date.now(), rates: r.rates }); return r.rates; }
    } catch { /* offline: use the saved rates */ }
    return cached ? cached.rates : null;
  }
  async function openConverter() {
    const to0 = currencyOfCountry((S.trip?.countries || [])[0]) || 'EUR';
    const from0 = localStorage.getItem('fx.from') || (to0 === 'ILS' ? 'USD' : 'ILS');
    const opt = (sel) => CURRENCIES.map((x) => `<option ${x === sel ? 'selected' : ''}>${x}</option>`).join('');
    c.showHtml(`<h3>💱 ${tr('converter')}</h3><label>${tr('amount')}</label><input id="fxa" type="number" inputmode="decimal" value="100" dir="ltr">
      <div class="row" style="margin-top:8px"><select id="fxf" style="flex:1">${opt(from0)}</select><button type="button" class="btn sec" id="fxs" style="flex:none">⇄</button><select id="fxt" style="flex:1">${opt(localStorage.getItem('fx.to') || to0)}</select></div>
      <p id="fxr" style="font-size:1.4rem;font-weight:700;margin:14px 0 2px" dir="ltr">…</p><p id="fxn" class="muted"></p>`);
    const rates = await getRates();
    const up = () => {
      const a = Number($('#fxa').value), f = $('#fxf').value, t = $('#fxt').value;
      localStorage.setItem('fx.from', f); localStorage.setItem('fx.to', t);
      const r = rates ? convert(a, f, t, rates) : null;
      $('#fxr').textContent = r == null ? tr('fx_none') : `${money(a, f)} = ${money(r, t)}`;
      const one = rates ? convert(1, f, t, rates) : null;
      $('#fxn').textContent = one == null ? '' : `1 ${f} = ${(Math.round(one * 10000) / 10000)} ${t}`;
    };
    ['input', 'change'].forEach((ev) => { $('#fxa').addEventListener(ev, up); $('#fxf').addEventListener(ev, up); $('#fxt').addEventListener(ev, up); });
    $('#fxs').onclick = () => { const f = $('#fxf'), t = $('#fxt'), x = f.value; f.value = t.value; t.value = x; up(); };
    up();
  }

  /* ----- weather per day (Open-Meteo: free, no key) ----- */
  function dayPoint(date) {
    const dayStops = S.stops.filter((s) => s.date === date && c.coords(s));
    const any = dayStops[0] || S.stops.find((s) => c.coords(s)) || S.places.find((p) => c.coords(p));
    return any ? c.coords(any) : null;
  }
  const wxKey = (date, p) => `${p[0].toFixed(1)},${p[1].toFixed(1)},${date}`;
  function wxHtml(date) {
    const p = date && dayPoint(date); if (!p) return '';
    const w = S.wx[wxKey(date, p)];
    return w ? `<span class="wx" title="${esc(w.est ? tr('wx_typical') : '')}">${WX[w.code] || '🌡'} ${w.max}°/${w.min}°${w.rain >= 40 ? ' 💧' + w.rain + '%' : ''}${w.est ? '~' : ''}</span>` : '';
  }
  let wxBusy = false;
  async function ensureWeather() {
    if (wxBusy || !navigator.onLine || S.view !== 'trip' || S.tab !== 'route') return;
    const dates = [...new Set(S.stops.map((s) => s.date).filter(Boolean))].slice(0, 16);
    const need = dates.map((d) => [d, dayPoint(d)]).filter(([d, p]) => p && !S.wx[wxKey(d, p)]);
    if (!need.length) return;
    wxBusy = true;
    try {
      for (const [date, p] of need.slice(0, 8)) {
        const diff = Math.round((new Date(date + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
        let useDate = date, est = false, base = 'https://api.open-meteo.com/v1/forecast';
        if (diff > 15) { const d = new Date(date + 'T12:00'); d.setFullYear(d.getFullYear() - 1); useDate = ymd(d); est = true; base = 'https://archive-api.open-meteo.com/v1/archive'; }
        else if (diff < -1) base = 'https://archive-api.open-meteo.com/v1/archive';
        const url = `${base}?latitude=${p[0].toFixed(3)}&longitude=${p[1].toFixed(3)}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&start_date=${useDate}&end_date=${useDate}`;
        try {
          const j = await (await fetch(url)).json();
          const d = j.daily; if (!d || d.temperature_2m_max?.[0] == null) continue;
          S.wx[wxKey(date, p)] = { code: d.weather_code?.[0], max: Math.round(d.temperature_2m_max[0]), min: Math.round(d.temperature_2m_min[0]), rain: d.precipitation_probability_max?.[0] || 0, est };
        } catch { /* skip this day */ }
      }
      jset('wx.cache', S.wx);
    } finally { wxBusy = false; }
    c.render();
  }

  /* ----- offline ----- */
  async function cacheDoc(tripId, id, meta, b64) { try { await idbPut(`${tripId}/${id}`, { name: meta?.name, mime: meta?.mime, data: b64 }); } catch { /* ignore */ } }
  async function cachedDoc(tripId, id) { try { return (await idbGet(`${tripId}/${id}`))?.data || null; } catch { return null; } }
  const savedKey = () => 'offline.saved.' + S.tripId;
  function openOffline() {
    const at = Number(localStorage.getItem(savedKey()) || 0);
    c.showHtml(`<h3>📥 ${tr('offline_title')}</h3><p class="muted">${tr('offline_hint')}</p><p>${at ? tr('offline_last') + ': ' + esc(new Date(at).toLocaleString('en-GB', { hour12: false, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })) : tr('offline_never')}</p>
      <div class="row"><button type="button" class="btn" id="offgo">${tr('offline_save')}</button></div><p id="offst" class="muted"></p>`);
    $('#offgo').onclick = saveOffline;
  }
  async function saveOffline() {
    const st = (m) => { const e = $('#offst'); if (e) e.textContent = m; };
    if (!navigator.onLine) { st(tr('offline_need_net')); return; }
    const ref = tripRef(), role = c.myRole();
    try {
      st(tr('loading') + ' (1/4)');
      const get = (q) => q.get({ source: 'server' });
      await Promise.all([get(ref), ...['members', 'stops', 'places', 'contacts', 'flights', 'messages', 'expenses', 'locations'].map((k) => get(ref.collection(k)))]);
      let dq = ref.collection('docs'); if (role !== 'guide') dq = dq.where('ownerUid', '==', c.uid());
      const dsn = await get(dq);
      st(tr('loading') + ' (2/4)');
      let n = 0;
      for (const d of dsn.docs) {
        const f = await db.doc(`trips/${S.tripId}/docfiles/${d.id}`).get({ source: 'server' });
        if (f.exists) { await cacheDoc(S.tripId, d.id, d.data(), f.data().data); n++; }
      }
      st(tr('loading') + ' (3/4)');
      const urls = [...new Set([...S.stops, ...S.places].map((x) => x.photo).concat(S.trip?.cover || []).filter((u) => /^https:/.test(u || '')))].slice(0, 60);
      await Promise.all(urls.map((u) => fetch(u, { mode: 'no-cors' }).catch(() => null)));
      st(tr('loading') + ' (4/4)');
      await getRates(); await ensureWeather();
      if (c.loadAirports) await c.loadAirports();
      localStorage.setItem(savedKey(), String(Date.now()));
      st(`✓ ${tr('offline_done')} · ${n} ${tr('documents').toLowerCase()}`);
    } catch { st(tr('error')); }
  }

  const acts = {
    dismissMsg: () => { if (S.messages[0]) localStorage.setItem(seenKey(), S.messages[0].id); c.render(); }, openMessages, delMsg: (d) => delMsg(d.id), shareLocation,
    toggleLive: () => setLive(!liveOn()), togglePeople, toggleAwake,
    addExpense, delExpense: (d) => delExpense(d.id), openConverter, openOffline,
  };
  return { listen, reset, msgBar, expensesView, wxHtml, ensureWeather, ensureLive, paintLocs, liveOn, showPeople, peopleBtn, wakeOn, cacheDoc, cachedDoc, acts, tripOver };
}
