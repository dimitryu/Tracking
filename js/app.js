import { t, dirFor, ttsLang, LANGS } from './i18n.js';
import { generateCode, isInviteUsable, canDemote, parseJoinCode, INVITE_TTL_MS, sortStops, groupByDay, dayNumber } from './lib.js';
import { geocode } from './geo.js';
import { askAI, speak, PROVIDERS } from './ai.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FV = firebase.firestore.FieldValue;
const TS = firebase.firestore.Timestamp;

const S = {
  user: null, lang: localStorage.getItem('lang') || 'he', view: 'loading', prev: 'home',
  trips: [], tripId: null, trip: null, members: [], stops: [], places: [], contacts: [], flights: [],
  tab: 'route', unsubs: [], homeUnsub: null, map: null,
};
const tr = (k) => t(S.lang, k);
const uid = () => S.user.uid;
const myRole = () => (S.members.find((m) => m.uid === uid()) || {}).role;
const isGuide = () => myRole() === 'guide';
const sortedStops = () => sortStops(S.stops);
const parseCountries = (s) => String(s || '').split(/[,،;]/).map((x) => x.trim()).filter(Boolean);

function applyLang() {
  document.documentElement.lang = S.lang;
  document.documentElement.dir = dirFor(S.lang);
  document.title = tr('app_name');
}
let toastTimer;
function toast(msg) {
  const el = $('#toast'); el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}
let rafId;
function render() { cancelAnimationFrame(rafId); rafId = requestAnimationFrame(draw); }

/* ---------- dialogs ---------- */
function openForm(title, fields, values = {}) {
  return new Promise((resolve) => {
    const d = $('#dlg');
    const inputs = fields.map((f) => {
      const v = esc(values[f.k]);
      let el;
      if (f.type === 'textarea') el = `<textarea name="${f.k}">${v}</textarea>`;
      else if (f.type === 'select') el = `<select name="${f.k}">${f.options.map(([val, lab]) => `<option value="${esc(val)}" ${values[f.k] === val ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
      else el = `<input name="${f.k}" type="${f.type || 'text'}" value="${v}" ${f.required ? 'required' : ''} ${f.mode ? `inputmode="${f.mode}"` : ''} ${f.min ? `min="${f.min}"` : ''} ${f.max ? `max="${f.max}"` : ''} autocomplete="off">`;
      return `<label>${esc(f.label)}</label>${el}`;
    }).join('');
    d.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>${inputs}<div class="row" style="margin-top:14px"><button class="btn" value="ok">${tr('save')}</button><button class="btn sec" value="cancel" formnovalidate>${tr('cancel')}</button></div></form>`;
    d.returnValue = '';
    d.onclose = () => resolve(d.returnValue === 'ok' ? Object.fromEntries(new FormData(d.querySelector('form'))) : null);
    d.showModal();
  });
}
function showHtml(html) {
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog">${html}<div class="row" style="margin-top:14px"><button class="btn sec" value="close">${tr('close')}</button></div></form>`;
  d.onclose = null; d.returnValue = ''; d.showModal();
}
function showText(title, text, speakIt = true) {
  showHtml(`<h3>${esc(title)}</h3><p style="white-space:pre-wrap">${esc(text)}</p>${speakIt ? `<button type="button" class="btn sm" id="dlg-speak">🔊 ${tr('briefing')}</button>` : ''}`);
  const b = $('#dlg-speak');
  if (b) b.onclick = () => { if (!speak(text, ttsLang(S.lang))) toast(tr('no_voice')); };
}

/* ---------- auth ---------- */
async function signIn() {
  const provider = new firebase.auth.GoogleAuthProvider();
  try { await auth.signInWithPopup(provider); }
  catch (e) {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'].includes(e.code)) await auth.signInWithRedirect(provider);
    else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') toast(tr('error') + ': ' + e.code);
  }
}
auth.getRedirectResult().catch(() => {});
auth.onAuthStateChanged((u) => {
  S.user = u;
  if (!u) { leaveTrip(); if (S.homeUnsub) S.homeUnsub(); S.view = 'login'; render(); return; }
  S.view = 'home'; startHome(); render();
  const pending = sessionStorage.getItem('pendingJoin');
  if (pending) { sessionStorage.removeItem('pendingJoin'); history.replaceState(null, '', location.pathname); joinWithCode(pending); }
});
{
  const j = new URLSearchParams(location.search).get('join');
  if (j) sessionStorage.setItem('pendingJoin', j.toUpperCase());
}

/* ---------- data ---------- */
function startHome() {
  if (S.homeUnsub) S.homeUnsub();
  S.homeUnsub = db.collectionGroup('members').where('uid', '==', uid()).onSnapshot(async (snap) => {
    const list = await Promise.all(snap.docs.map(async (d) => {
      const ref = d.ref.parent.parent;
      const ts = await ref.get().catch(() => null);
      return ts && ts.exists ? { id: ref.id, role: d.data().role, ...ts.data() } : null;
    }));
    S.trips = list.filter(Boolean);
    render();
  }, (e) => { console.error(e); toast(tr('error')); });
}
function openTrip(id) {
  leaveTrip();
  S.tripId = id; S.view = 'trip'; S.tab = 'route'; S.trip = null;
  const tripRef = db.collection('trips').doc(id);
  const listen = (q, key) => q.onSnapshot((s) => { S[key] = s.docs.map((d) => ({ id: d.id, ...d.data() })); render(); }, () => {});
  S.unsubs = [
    tripRef.onSnapshot((s) => { if (!s.exists) { goHome(); return; } S.trip = { id, ...s.data() }; render(); }, () => goHome()),
    listen(tripRef.collection('members'), 'members'),
    listen(tripRef.collection('stops').orderBy('order'), 'stops'),
    listen(tripRef.collection('places'), 'places'),
    listen(tripRef.collection('contacts'), 'contacts'),
    listen(tripRef.collection('flights'), 'flights'),
  ];
  render();
}
function leaveTrip() {
  S.unsubs.forEach((u) => u()); S.unsubs = [];
  S.tripId = null; S.trip = null; S.members = []; S.stops = []; S.places = []; S.contacts = []; S.flights = [];
}
function goHome() { leaveTrip(); S.view = 'home'; render(); }

async function createTrip() {
  const v = await openForm(tr('new_trip'), [
    { k: 'name', label: tr('trip_name'), required: true },
    { k: 'countries', label: tr('countries') + ' - ' + tr('add_country') },
    { k: 'startDate', label: tr('start_date'), type: 'date' },
    { k: 'endDate', label: tr('end_date'), type: 'date' },
  ]);
  if (!v) return;
  if (v.startDate && v.endDate && v.endDate < v.startDate) { toast(tr('end_date') + ' < ' + tr('start_date')); return; }
  const ref = db.collection('trips').doc();
  const b = db.batch();
  b.set(ref, { name: v.name.trim(), countries: parseCountries(v.countries), startDate: v.startDate || '', endDate: v.endDate || '', status: 'planned', createdBy: uid(), createdAt: FV.serverTimestamp() });
  b.set(ref.collection('members').doc(uid()), { uid: uid(), role: 'guide', name: S.user.displayName || S.user.email || '', joinedAt: FV.serverTimestamp() });
  try { await b.commit(); toast(tr('trip_created')); openTrip(ref.id); } catch { toast(tr('error')); }
}
async function editTrip() {
  const v = await openForm(tr('edit'), [
    { k: 'name', label: tr('trip_name'), required: true },
    { k: 'countries', label: tr('countries') + ' - ' + tr('add_country') },
    { k: 'startDate', label: tr('start_date'), type: 'date' },
    { k: 'endDate', label: tr('end_date'), type: 'date' },
  ], { name: S.trip.name, countries: (S.trip.countries || []).join(', '), startDate: S.trip.startDate, endDate: S.trip.endDate });
  if (!v) return;
  if (v.startDate && v.endDate && v.endDate < v.startDate) { toast(tr('end_date') + ' < ' + tr('start_date')); return; }
  try { await db.collection('trips').doc(S.tripId).update({ name: v.name.trim(), countries: parseCountries(v.countries), startDate: v.startDate || '', endDate: v.endDate || '' }); } catch { toast(tr('error')); }
}

async function setStatus(status, msgKey) {
  if (msgKey && !confirm(tr(msgKey))) return;
  try { await db.collection('trips').doc(S.tripId).update({ status }); toast(tr(status === 'active' ? 'trip_started' : status === 'finished' ? 'trip_finished' : 'status_planned')); }
  catch { toast(tr('error')); }
}

/* ---------- invites ---------- */
async function createInvite() {
  const code = generateCode();
  try {
    await db.collection('invites').doc(code).set({
      tripId: S.tripId, createdBy: uid(), usedBy: null, createdAt: FV.serverTimestamp(),
      expiresAt: TS.fromMillis(Date.now() + INVITE_TTL_MS),
    });
  } catch { toast(tr('error')); return; }
  const link = location.origin + location.pathname + '?join=' + code;
  const text = tr('invite_text').replace('%s', S.trip.name).replace('%s', link);
  showHtml(`<h3>${tr('create_invite')}</h3><p class="muted">${tr('code')}:</p><p style="font-size:1.6rem;letter-spacing:.15em;font-weight:700;direction:ltr;text-align:center">${code}</p>
    <div class="row grow"><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">${tr('share_whatsapp')}</a>
    <button type="button" class="btn sec" id="copy-inv">${tr('copy_link')}</button></div>`);
  $('#copy-inv').onclick = () => navigator.clipboard.writeText(link).then(() => toast(tr('copy_link') + ' ✓'));
}
async function joinWithCode(raw) {
  const code = parseJoinCode(raw);
  if (!code) return;
  try {
    const invRef = db.collection('invites').doc(code);
    const snap = await invRef.get();
    const inv = snap.exists ? snap.data() : null;
    const chk = isInviteUsable(inv, new Date());
    if (!chk.ok) { toast(tr('invite_' + chk.reason)); return; }
    const memRef = db.doc(`trips/${inv.tripId}/members/${uid()}`);
    const already = await memRef.get().then((s) => s.exists).catch(() => false);
    if (already) { openTrip(inv.tripId); return; }
    const b = db.batch();
    b.update(invRef, { usedBy: uid() });
    b.set(memRef, { uid: uid(), role: 'traveler', name: S.user.displayName || S.user.email || '', inviteCode: code, joinedAt: FV.serverTimestamp() });
    await b.commit();
    toast(tr('joined')); openTrip(inv.tripId);
  } catch { toast(tr('invite_used')); }
}
async function joinForm() {
  const v = await openForm(tr('join_with_code'), [{ k: 'code', label: tr('code'), required: true }]);
  if (v) joinWithCode(v.code);
}
async function setRole(memberUid, role) {
  if (role === 'traveler' && !canDemote(S.members, memberUid)) { toast(tr('last_guide')); return; }
  try { await db.doc(`trips/${S.tripId}/members/${memberUid}`).update({ role }); } catch { toast(tr('error')); }
}
async function removeMember(memberUid) {
  if (!canDemote(S.members, memberUid)) { toast(tr('last_guide')); return; }
  try { await db.doc(`trips/${S.tripId}/members/${memberUid}`).delete(); } catch { toast(tr('error')); }
}

/* ---------- items (stops / places / contacts) ---------- */
const TYPE_OF_TAB = { restaurants: 'restaurant', attractions: 'attraction', hotels: 'hotel' };
const fieldsFor = (kind) => {
  const f = (k, label, extra = {}) => ({ k, label: tr(label), ...extra });
  if (kind === 'flights') return [
    f('direction', 'direction', { type: 'select', options: [['outbound', tr('outbound')], ['return', tr('return')], ['other', tr('other')]] }),
    f('airline', 'airline'), f('number', 'flight_no'), f('from', 'from'), f('to', 'to'),
    f('departAt', 'departs', { type: 'datetime-local' }), f('arriveAt', 'arrives', { type: 'datetime-local' }),
    f('code', 'booking_code'), f('notes', 'notes', { type: 'textarea' })];
  if (kind === 'stops') return [f('name', 'stop_name', { required: true }), f('date', 'date', { type: 'date', min: S.trip?.startDate, max: S.trip?.endDate }), f('time', 'time', { type: 'time' }), f('address', 'address'), f('country', 'country'), f('lat', 'lat', { mode: 'decimal' }), f('lon', 'lon', { mode: 'decimal' }), f('notes', 'notes', { type: 'textarea' })];
  if (kind === 'places') return [f('name', 'stop_name', { required: true }), f('address', 'address'), f('country', 'country'), f('phone', 'phone', { type: 'tel' }), f('notes', 'notes', { type: 'textarea' })];
  return [f('name', 'name', { required: true }), f('phone', 'phone', { type: 'tel' }), f('notes', 'notes', { type: 'textarea' })];
};
async function saveItem(kind, id, v) {
  const col = db.collection('trips').doc(S.tripId).collection(kind);
  const data = {};
  for (const [k, val] of Object.entries(v)) data[k] = String(val).trim();
  if (kind === 'stops') {
    let lat = parseFloat(data.lat), lon = parseFloat(data.lon);
    delete data.lat; delete data.lon;
    if (!isFinite(lat) || !isFinite(lon)) {
      const g = await geocode([data.address || data.name, data.country].filter(Boolean).join(', '), S.lang);
      if (g) { lat = g.lat; lon = g.lon; } else { lat = lon = null; toast(tr('geocode_fail')); }
    }
    data.lat = lat == null ? FV.delete() : lat;
    data.lon = lon == null ? FV.delete() : lon;
    if (!id) data.order = (S.stops.reduce((m, s) => Math.max(m, s.order || 0), 0)) + 1;
  }
  if (kind === 'places' && !id) data.type = TYPE_OF_TAB[S.tab];
  try { await col.doc(id || undefined).set(data, { merge: true }); } catch { toast(tr('error')); }
}
const listFor = (kind) => (kind === 'stops' ? S.stops : kind === 'contacts' ? S.contacts : kind === 'flights' ? S.flights : S.places);
async function addItem(kind) {
  const v = await openForm(tr('add'), fieldsFor(kind));
  if (v) saveItem(kind, null, v);
}
async function editItem(kind, id) {
  const it = listFor(kind).find((x) => x.id === id);
  const v = await openForm(tr('edit'), fieldsFor(kind), it);
  if (v) saveItem(kind, id, v);
}
async function delItem(kind, id) {
  if (!confirm(tr('delete') + '?')) return;
  try { await db.doc(`trips/${S.tripId}/${kind}/${id}`).delete(); } catch { toast(tr('error')); }
}
async function moveStop(id, dir) {
  const list = sortedStops();
  const i = list.findIndex((s) => s.id === id), j = i + dir;
  if (j < 0 || j >= list.length) return;
  const a = list[i], b = list[j];
  if ((a.date || '') !== (b.date || '') || (a.time || '') !== (b.time || '')) { toast(tr('date') + ' / ' + tr('time')); return; }
  const batch = db.batch();
  const ref = (x) => db.doc(`trips/${S.tripId}/stops/${x.id}`);
  batch.update(ref(a), { order: b.order }); batch.update(ref(b), { order: a.order });
  try { await batch.commit(); } catch { toast(tr('error')); }
}

/* ---------- AI + voice ---------- */
const aiKey = () => localStorage.getItem('ai.key') || '';
const aiProvider = () => localStorage.getItem('ai.provider') || 'claude';
async function runAI(prompt, title, speakable = true) {
  if (!aiKey()) { toast(tr('ai_need_key')); return; }
  toast(tr('loading'));
  try { const a = await askAI(prompt, S.lang, aiKey(), aiProvider()); showText(title, a, speakable); }
  catch (e) { toast(tr('error') + ': ' + e.message); }
}
// Place details written by the AI, cached per language on this device (saves cost and works offline).
async function placeDetails(it) {
  const cacheKey = `ai.cache.${S.lang}.${it.name}|${it.address || ''}`;
  const hit = localStorage.getItem(cacheKey);
  if (hit) return hit;
  if (!aiKey()) { toast(tr('ai_need_key')); return null; }
  toast(tr('loading'));
  try {
    const where = [it.address, it.country].filter(Boolean).join(', ');
    const a = await askAI(`Explain for travelers: "${it.name}"${where ? ' (' + where + ')' : ''}. Trip: ${S.trip.name}${(S.trip.countries || []).length ? ' in ' + S.trip.countries.join(', ') : ''}. Give what it is, why it is worth visiting, and one practical tip.`, S.lang, aiKey(), aiProvider());
    try { localStorage.setItem(cacheKey, a); } catch {}
    return a;
  } catch (e) { toast(tr('error') + ': ' + e.message); return null; }
}
async function explain(kind, id) {
  const it = listFor(kind).find((x) => x.id === id);
  if (!it) return;
  const a = await placeDetails(it);
  if (a) showText(it.name, a, true);
}
async function listen(kind, id) {
  const it = listFor(kind).find((x) => x.id === id);
  if (!it) return;
  if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance('')); // unlock audio inside the tap (iOS)
  const a = await placeDetails(it);
  if (!a) return;
  if (!speak(a, ttsLang(S.lang))) { toast(tr('no_voice')); showText(it.name, a, false); }
}
async function addToRoute(id) {
  const p = S.places.find((x) => x.id === id);
  if (!p) return;
  const v = await openForm(tr('add_to_route') + ': ' + p.name, [
    { k: 'date', label: tr('date'), type: 'date', min: S.trip.startDate, max: S.trip.endDate },
    { k: 'time', label: tr('time'), type: 'time' },
    { k: 'notes', label: tr('notes'), type: 'textarea' },
  ], { notes: p.notes });
  if (!v) return;
  await saveItem('stops', null, { name: p.name, address: p.address || '', country: p.country || '', date: v.date, time: v.time, notes: v.notes, lat: '', lon: '', placeId: p.id });
}
async function askTripAI() {
  const v = await openForm(tr('ask_ai'), [{ k: 'q', label: tr('ai_prompt'), type: 'textarea', required: true }]);
  if (!v) return;
  const ctx = `Trip "${S.trip.name}"${(S.trip.countries || []).length ? ', countries: ' + S.trip.countries.join(', ') : ''}. Stops: ${S.stops.map((s) => s.name).join('; ') || 'none yet'}.`;
  runAI(ctx + '\nQuestion: ' + v.q, tr('ask_ai'));
}
function briefing() {
  const parts = [`${tr('day_brief')}: ${S.trip.name}.`];
  if ((S.trip.countries || []).length) parts.push(`${tr('countries')}: ${S.trip.countries.join(', ')}.`);
  let n = 0;
  groupByDay(S.stops).forEach((g) => {
    if (g.date) parts.push(`${dayLabel(g.date)}.`);
    g.items.forEach((s) => parts.push(`${tr('stop_n')} ${++n}: ${s.name}. ${[s.time, s.address, s.notes].filter(Boolean).join('. ')}`));
  });
  const text = parts.join('\n');
  if (!speak(text, ttsLang(S.lang))) { toast(tr('no_voice')); showText(tr('briefing'), text, false); }
}

/* ---------- views ---------- */
const fmtDate = (d, opts) => (d ? new Intl.DateTimeFormat(ttsLang(S.lang), opts || { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00:00')) : '');
const fmtDateTime = (v) => (v ? new Intl.DateTimeFormat(ttsLang(S.lang), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(v)) : '');
function dayLabel(date) {
  const n = dayNumber(S.trip?.startDate, date);
  return (n ? `${tr('day_n')} ${n} · ` : '') + fmtDate(date);
}
const header = (title, back) => `<header class="top">${back ? `<button class="icon-btn" data-act="${back}" aria-label="${tr('back')}">${S.lang === 'he' ? '→' : '←'}</button>` : ''}<h1>${esc(title)}</h1><button class="icon-btn" data-act="settings" aria-label="${tr('settings')}">⚙</button></header>`;
const banner = () => (navigator.onLine ? '' : `<div class="banner">${tr('offline')}</div>`);
const chips = (arr) => (arr || []).map((c) => `<span class="chip">${esc(c)}</span>`).join('');

function viewLogin() {
  return `<div class="hero"><div style="font-size:3rem">🧭</div><h1>${tr('app_name')}</h1><p class="muted">${LANGS.map(([c, n]) => `<a href="#" data-act="lang" data-v="${c}">${n}</a>`).join(' · ')}</p><p><button class="btn" data-act="login">${tr('sign_in_google')}</button></p></div>`;
}
function viewHome() {
  const trips = S.trips.length ? S.trips.map((x) => `<div class="card" data-act="open" data-id="${x.id}" style="cursor:pointer"><h3>${esc(x.name)}</h3><div>${chips(x.countries)}<span class="chip">${tr(x.role)}</span></div></div>`).join('') : `<p class="muted">${tr('no_trips')}</p>`;
  return header(tr('my_trips')) + banner() + trips + `<div class="row grow" style="margin-top:14px"><button class="btn" data-act="newTrip">+ ${tr('new_trip')}</button><button class="btn sec" data-act="joinForm">${tr('join_with_code')}</button></div>`;
}
const TABS = ['route', 'flights', 'restaurants', 'attractions', 'hotels', 'contacts', 'members'];
function itemCard(kind, it, idx) {
  const g = isGuide();
  const href = (isFinite(it.lat) && isFinite(it.lon))
    ? `https://www.google.com/maps/dir/?api=1&destination=${it.lat},${it.lon}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([it.name, it.address, it.country].filter(Boolean).join(' '))}`;
  const btn = (act, label, cls = '') => `<button class="btn sm ${cls}" data-act="${act}" data-kind="${kind}" data-id="${it.id}">${label}</button>`;
  return `<div class="card"><h3>${kind === 'stops' ? `<span class="num">${idx + 1}</span>` : ''}${esc(it.name)}${kind === 'stops' && it.time ? ` <span class="muted">· ${esc(it.time)}</span>` : ''}</h3>
    ${it.address ? `<div class="muted">${esc(it.address)}${it.country ? ', ' + esc(it.country) : ''}</div>` : ''}
    ${it.phone ? `<div class="muted" dir="ltr">${esc(it.phone)}</div>` : ''}
    ${it.notes ? `<div style="margin-top:6px;white-space:pre-wrap">${esc(it.notes)}</div>` : ''}
    <div class="row" style="margin-top:10px">
      ${kind !== 'contacts' ? `<a class="btn sm sec" target="_blank" rel="noopener" href="${href}">${tr('navigate')}</a>` : ''}
      ${it.phone ? `<a class="btn sm sec" href="tel:${esc(it.phone)}">${tr('call')}</a>` : ''}
      ${kind === 'stops' || kind === 'places' ? btn('explain', '✨', 'sec').replace('<button', `<button title="${tr('details')}" aria-label="${tr('details')}"`) + btn('listen', '🔊', 'sec').replace('<button', `<button title="${tr('listen')}" aria-label="${tr('listen')}"`) : ''}
      ${g && kind === 'places' ? (S.stops.some((s) => s.placeId === it.id) ? `<span class="chip">✓ ${tr('in_route')}</span>` : `<button class="btn sm" data-act="toRoute" data-id="${it.id}">＋ ${tr('add_to_route')}</button>`) : ''}
      ${g ? btn('edit', tr('edit'), 'sec') + btn('del', tr('delete'), 'danger') : ''}
      ${g && kind === 'stops' ? btn('up', '↑', 'sec') + btn('down', '↓', 'sec') : ''}
    </div></div>`;
}
function flightCard(f) {
  const g = isGuide();
  const btn = (act, label, cls = '') => `<button class="btn sm ${cls}" data-act="${act}" data-kind="flights" data-id="${f.id}">${label}</button>`;
  return `<div class="card"><h3>✈️ ${esc(f.from)} → ${esc(f.to)} <span class="chip">${tr(f.direction || 'other')}</span></h3>
    <div class="muted">${esc([f.airline, f.number].filter(Boolean).join(' '))}</div>
    <div dir="ltr" style="text-align:start">${esc(fmtDateTime(f.departAt))}${f.arriveAt ? ' → ' + esc(fmtDateTime(f.arriveAt)) : ''}</div>
    ${f.code ? `<div class="muted">${tr('booking_code')}: <b dir="ltr">${esc(f.code)}</b></div>` : ''}
    ${f.notes ? `<div style="white-space:pre-wrap">${esc(f.notes)}</div>` : ''}
    ${g ? `<div class="row" style="margin-top:10px">${btn('edit', tr('edit'), 'sec')}${btn('del', tr('delete'), 'danger')}</div>` : ''}</div>`;
}
function tabContent() {
  const g = isGuide();
  const add = (kind) => (g ? `<button class="btn" data-act="add" data-kind="${kind}">+ ${tr(kind === 'stops' ? 'add_stop' : 'add')}</button>` : `<p class="muted">${tr('readonly')}</p>`);
  if (S.tab === 'route') {
    let n = -1;
    const body = S.stops.length ? groupByDay(S.stops).map((grp) =>
      `<h4 style="margin:16px 0 0;color:var(--brand)">${grp.date ? esc(dayLabel(grp.date)) : tr('unscheduled')}</h4>` + grp.items.map((s) => itemCard('stops', s, ++n)).join('')).join('') : `<p class="muted">${tr('empty')}</p>`;
    return `<div id="map"></div>${body}${add('stops')}`;
  }
  if (S.tab === 'flights') {
    const fl = [...S.flights].sort((a, b) => (a.departAt || '').localeCompare(b.departAt || ''));
    return (fl.length ? fl.map(flightCard).join('') : `<p class="muted">${tr('empty')}</p>`) + (g ? `<button class="btn" data-act="add" data-kind="flights">+ ${tr('add_flight')}</button>` : `<p class="muted">${tr('readonly')}</p>`);
  }
  if (TYPE_OF_TAB[S.tab]) {
    const items = S.places.filter((p) => p.type === TYPE_OF_TAB[S.tab]);
    return (items.length ? items.map((p) => itemCard('places', p)).join('') : `<p class="muted">${tr('empty')}</p>`) + add('places');
  }
  if (S.tab === 'contacts') {
    return (S.contacts.length ? S.contacts.map((c) => itemCard('contacts', c)).join('') : `<p class="muted">${tr('empty')}</p>`) + add('contacts');
  }
  const rows = S.members.map((m) => `<div class="card"><div class="row"><div style="flex:1"><h3>${esc(m.name || m.uid)}</h3><span class="chip">${tr(m.role)}</span></div>
    ${g && m.uid !== uid() ? `<button class="btn sm sec" data-act="role" data-uid="${m.uid}" data-role="${m.role === 'guide' ? 'traveler' : 'guide'}">${tr(m.role === 'guide' ? 'make_traveler' : 'make_guide')}</button><button class="btn sm danger" data-act="rmMember" data-uid="${m.uid}">${tr('remove')}</button>` : ''}</div></div>`).join('');
  return rows + (g ? `<button class="btn" data-act="invite">+ ${tr('create_invite')}</button>` : '');
}
function viewTrip() {
  if (!S.trip) return header(tr('loading'), 'home');
  return header(S.trip.name, 'home') + banner() +
    `<div>${chips(S.trip.countries)}<span class="chip">${tr(myRole() || 'traveler')}</span><span class="chip">${tr('status_' + (S.trip.status || 'planned'))}</span></div>
    ${S.trip.startDate ? `<div class="muted">${esc(fmtDate(S.trip.startDate, { day: 'numeric', month: 'long', year: 'numeric' }))}${S.trip.endDate ? ' → ' + esc(fmtDate(S.trip.endDate, { day: 'numeric', month: 'long', year: 'numeric' })) : ''}</div>` : ''}
    <div class="row" style="margin:8px 0"><button class="btn sm" data-act="briefing">🔊 ${tr('briefing')}</button><button class="btn sm sec" data-act="askAI">✨ ${tr('ask_ai')}</button>${isGuide() ? `<button class="btn sm sec" data-act="editTrip">${tr('edit')}</button>${(S.trip.status || 'planned') === 'planned' ? `<button class="btn sm" data-act="startTrip">▶ ${tr('start_trip')}</button>` : S.trip.status === 'active' ? `<button class="btn sm danger" data-act="finishTrip">⏹ ${tr('finish_trip')}</button>` : `<button class="btn sm sec" data-act="reopenTrip">${tr('reopen_trip')}</button>`}` : ''}</div>
    <div class="tabs">${TABS.map((x) => `<button data-act="tab" data-v="${x}" class="${S.tab === x ? 'on' : ''}">${tr(x)}</button>`).join('')}</div>` + tabContent();
}
function viewSettings() {
  return header(tr('settings'), 'back') + `<div class="card">
    <label>${tr('language')}</label><select data-set="lang">${LANGS.map(([c, n]) => `<option value="${c}" ${S.lang === c ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label>${tr('ai_provider')}</label><select data-set="provider">${Object.entries(PROVIDERS).map(([k, p]) => `<option value="${k}" ${aiProvider() === k ? 'selected' : ''}>${p.label}</option>`).join('')}</select>
    <label>${tr('ai_key')}</label><input data-set="key" type="password" autocomplete="off" value="${esc(aiKey())}" dir="ltr">
    <div class="row" style="margin-top:12px"><button class="btn sec" data-act="testKey">${tr('test_key')}</button></div></div>
    <div class="card"><div class="muted">${tr('signed_in_as')}: ${esc(S.user?.email)}</div><p><button class="btn danger" data-act="logout">${tr('sign_out')}</button></p></div>`;
}
function initMap() {
  const el = $('#map');
  if (S.map) { S.map.remove(); S.map = null; }
  if (!el || typeof L === 'undefined') return;
  const all = sortedStops();
  const pts = all.filter((s) => isFinite(s.lat) && isFinite(s.lon));
  if (!pts.length) { el.style.display = 'none'; return; }
  S.map = L.map(el, { scrollWheelZoom: false });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(S.map);
  const ll = pts.map((s) => [s.lat, s.lon]);
  pts.forEach((s) => L.marker([s.lat, s.lon], { icon: L.divIcon({ className: '', html: `<span class="num">${all.indexOf(s) + 1}</span>`, iconSize: [26, 26] }) }).addTo(S.map).bindPopup(esc(s.name)));
  if (ll.length > 1) L.polyline(ll, { color: '#0e7c86', weight: 3, dashArray: '6 6' }).addTo(S.map);
  S.map.fitBounds(ll, { padding: [30, 30], maxZoom: 14 });
}
function draw() {
  applyLang();
  const app = $('#app');
  const v = S.view;
  app.innerHTML = v === 'login' ? viewLogin() : v === 'home' ? viewHome() : v === 'trip' ? viewTrip() : v === 'settings' ? viewSettings() : `<p class="muted" style="text-align:center;margin-top:40vh">${tr('loading')}</p>`;
  if (v === 'trip' && S.tab === 'route') initMap();
}

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, id, kind, v, uid: u, role } = el.dataset;
  if (el.tagName === 'A' && act === 'lang') e.preventDefault();
  const run = {
    login: signIn,
    logout: () => { leaveTrip(); auth.signOut(); },
    lang: () => { S.lang = v; localStorage.setItem('lang', v); render(); },
    open: () => openTrip(id),
    home: goHome,
    newTrip: createTrip, joinForm, editTrip, briefing, askAI: askTripAI, invite: createInvite,
    settings: () => { S.prev = S.view; S.view = 'settings'; render(); },
    back: () => { S.view = S.prev === 'trip' && S.tripId ? 'trip' : 'home'; render(); },
    tab: () => { S.tab = v; render(); },
    add: () => addItem(kind), edit: () => editItem(kind, id), del: () => delItem(kind, id),
    up: () => moveStop(id, -1), down: () => moveStop(id, 1),
    explain: () => explain(kind, id), listen: () => listen(kind, id), toRoute: () => addToRoute(id),
    startTrip: () => setStatus('active', 'confirm_start'), finishTrip: () => setStatus('finished', 'confirm_finish'), reopenTrip: () => setStatus('planned'),
    role: () => setRole(u, role), rmMember: () => removeMember(u),
    testKey: () => runAI('Say hello in one short sentence.', tr('test_key'), false),
  }[act];
  if (run) run();
});
document.addEventListener('change', (e) => {
  const k = e.target.dataset?.set;
  if (!k) return;
  if (k === 'lang') { S.lang = e.target.value; localStorage.setItem('lang', S.lang); render(); }
  if (k === 'provider') localStorage.setItem('ai.provider', e.target.value);
  if (k === 'key') localStorage.setItem('ai.key', e.target.value.trim());
});
addEventListener('online', render); addEventListener('offline', render);
if ('speechSynthesis' in window) speechSynthesis.getVoices();
applyLang(); render();
