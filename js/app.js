import { t, dirFor, ttsLang, LANGS } from './i18n.js';
import { findAirport, generateCode, isInviteUsable, canDemote, parseJoinCode, INVITE_TTL_MS, sortStops, groupByDay, dayNumber, safeUrl, extractJson, normalizePlan, arrivalFlight, returnFlight, hotelFor, attsFor, docsForMany, fmtDMY, fmtDMYHM, sortTrips, parsePhones, memberWindow, lastDeparture, presence, whoList, waHref, tgHref, coords, routeWaypoints, mapDays, DAY_COLORS, telHref, docsFor, formatSize, MAX_FILE_BYTES } from './lib.js';
import { APP_VERSION } from './version.js';
import { findPhoto, countryPhoto } from './photo.js';
import { searchPlaces, placePhoto, toCard, mapsShowUrl } from './gplaces.js';
import { geocode, geocodeAirport } from './geo.js';
import { createExtras, CURRENCIES } from './extras.js';
import { askAI, speak, stopSpeaking, unlockSpeech, voicesFor, PROVIDERS } from './ai.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FV = firebase.firestore.FieldValue;
const TS = firebase.firestore.Timestamp;

const S = {
  openStops: new Set(), closedItems: new Set(), closedDays: new Set(),
  user: null, lang: localStorage.getItem('lang') || 'he', view: 'loading', prev: 'home',
  trips: [], tripId: null, trip: null, members: [], stops: [], places: [], contacts: [], flights: [], docs: [], docsUnsub: null, docsRole: null,
  tab: 'route', sort: localStorage.getItem('tripSort') || 'date', speaking: null, mapDay: 'all', mapTok: 0, unsubs: [], homeUnsub: null, map: null,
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
// Date/time fields: text inputs in dd/mm/yyyy and 24h hh:mm (native pickers follow the browser locale), 📅 opens the native picker.
function wireDateFields(root) {
  root.querySelectorAll('.dfield').forEach((w) => {
    const hid = w.querySelector('input[type=hidden]'), dt = w.querySelector('.dtxt'), tt = w.querySelector('.ttxt'), nat = w.querySelector('.dnat');
    const parseD = () => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dt?.value || ''); if (!m) return ''; const iso = `${m[3]}-${m[2]}-${m[1]}`; const t = new Date(iso + 'T00:00:00'); return t.getFullYear() == m[3] && t.getMonth() + 1 == +m[2] && t.getDate() == +m[1] ? iso : null; };
    const parseT = () => { const m = /^(\d{2}):(\d{2})$/.exec(tt?.value || ''); return m && +m[1] < 24 && +m[2] < 60 ? tt.value : (tt?.value ? null : ''); };
    function sync() {
      const d = dt ? parseD() : '', t = tt ? parseT() : '';
      let bad = '';
      if (dt && dt.value && d === null) bad = 'dd/mm/yyyy';
      else if (d && w.dataset.min && d < w.dataset.min) bad = fmtDMY(w.dataset.min) + ' →';
      else if (d && w.dataset.max && d > w.dataset.max) bad = '← ' + fmtDMY(w.dataset.max);
      if (tt && tt.value && t === null) bad = 'hh:mm';
      (dt || tt).setCustomValidity(bad);
      const ty = w.dataset.type;
      hid.value = ty === 'date' ? (d || '') : ty === 'time' ? (t || '') : (d ? d + (t ? 'T' + t : 'T00:00') : '');
    }
    if (dt) { dt.addEventListener('input', () => { dt.value = dt.value.replace(/[^\d/]/g, ''); const dg = dt.value.replace(/\D/g, '').slice(0, 8); dt.value = dg.length > 4 ? `${dg.slice(0, 2)}/${dg.slice(2, 4)}/${dg.slice(4)}` : dg.length > 2 ? `${dg.slice(0, 2)}/${dg.slice(2)}` : dg; sync(); }); }
    if (tt) { tt.addEventListener('input', () => { const dg = tt.value.replace(/\D/g, '').slice(0, 4); tt.value = dg.length > 2 ? `${dg.slice(0, 2)}:${dg.slice(2)}` : dg; sync(); }); }
    w.querySelector('.dpick')?.addEventListener('click', () => {
      const cur = parseD(); if (cur) nat.value = cur;
      try { nat.showPicker(); } catch { nat.focus(); nat.click(); }
    });
    nat?.addEventListener('change', () => { if (nat.value) { dt.value = fmtDMY(nat.value); sync(); } });
    sync();
  });
}
function openForm(title, fields, values = {}, okLabel, danger) {
  return new Promise((resolve) => {
    const d = $('#dlg');
    if (d.open) { d.onclose = null; d.close(); }
    const inputs = fields.map((f) => {
      const v = esc(values[f.k]);
      let el;
      if (f.type === 'textarea') el = `<textarea name="${f.k}" ${f.ph ? `placeholder="${esc(f.ph)}"` : ''}>${v}</textarea>`;
      else if (f.type === 'select') el = `<select name="${f.k}">${f.options.map(([val, lab]) => `<option value="${esc(val)}" ${values[f.k] === val ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
      else if (f.type === 'checks') el = `<div class="checks">${f.options.map(([val, lab]) => `<label class="chk"><input type="checkbox" name="${f.k}__${esc(val)}" ${(values[f.k] || []).includes(val) ? 'checked' : ''}> ${esc(lab)}</label>`).join('')}</div>`;
      else if (f.list) el = `<input name="${f.k}" list="dl_${f.k}" value="${v}" autocomplete="off" ${f.ph ? `placeholder="${esc(f.ph)}"` : ''}><datalist id="dl_${f.k}">${f.list.map((o) => `<option value="${esc(o)}"></option>`).join('')}</datalist>`;
      else if (f.type === 'date' || f.type === 'datetime-local' || f.type === 'time') {
        const raw = String(values[f.k] || ''), dm = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw), tm = /(\d{2}):(\d{2})/.exec(f.type === 'time' ? raw : raw.slice(10));
        const hasD = f.type !== 'time', hasT = f.type !== 'date';
        el = `<div class="dfield" data-type="${f.type}" ${f.min ? `data-min="${f.min}"` : ''} ${f.max ? `data-max="${f.max}"` : ''}><input type="hidden" name="${f.k}" value="${esc(raw)}">
          ${hasD ? `<input type="text" class="dtxt" inputmode="numeric" maxlength="10" placeholder="dd/mm/yyyy" dir="ltr" autocomplete="off" value="${dm ? `${dm[3]}/${dm[2]}/${dm[1]}` : ''}" ${f.required ? 'required' : ''}><button type="button" class="btn sm sec dpick" aria-label="${tr('date')}">📅</button><input type="date" class="dnat" tabindex="-1" aria-hidden="true" ${f.min ? `min="${f.min}"` : ''} ${f.max ? `max="${f.max}"` : ''}>` : ''}
          ${hasT ? `<input type="text" class="ttxt" inputmode="numeric" maxlength="5" placeholder="hh:mm" dir="ltr" autocomplete="off" value="${tm ? tm[1] + ':' + tm[2] : ''}" ${f.required && !hasD ? 'required' : ''}>` : ''}</div>`;
      }
      else el = `<input name="${f.k}" type="${f.type || 'text'}" value="${v}" ${f.required ? 'required' : ''} ${f.mode ? `inputmode="${f.mode}"` : ''} ${f.step ? `step="${f.step}"` : ''} ${f.min ? `min="${f.min}"` : ''} ${f.max ? `max="${f.max}"` : ''} autocomplete="off">`;
      return `<label>${esc(f.label)}</label>${el}`;
    }).join('');
    d.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3>${inputs}<div class="row" style="margin-top:14px"><button class="btn" value="ok">${okLabel || tr('save')}</button><button class="btn sec" value="cancel" formnovalidate>${tr('cancel')}</button></div>${danger ? `<div class="row" style="margin-top:18px"><button class="btn sm danger" value="delete" formnovalidate>🗑 ${danger}</button></div>` : ''}</form>`;
    wireDateFields(d);
    d.querySelectorAll('textarea').forEach((ta) => { const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 4, window.innerHeight * 0.6) + 'px'; }; ta.addEventListener('input', fit); setTimeout(fit, 30); });
    d.returnValue = '';
    d.onclose = () => {
      if (d.returnValue === 'delete') { resolve({ __delete: true }); return; }
      if (d.returnValue !== 'ok') { resolve(null); return; }
      const fd = new FormData(d.querySelector('form')), o = Object.fromEntries(fd);
      fields.filter((f) => f.type === 'checks').forEach((f) => { o[f.k] = f.options.map((x) => x[0]).filter((val) => fd.has(`${f.k}__${val}`)); });
      resolve(o);
    };
    d.showModal(); trackDlg();
  });
}
function showHtml(html) {
  const d = $('#dlg');
  if (d.open) { d.onclose = null; d.close(); }
  d.innerHTML = `<form method="dialog">${html}<div class="row" style="margin-top:14px"><button class="btn sec" value="close">${tr('close')}</button></div></form>`;
  d.onclose = null; d.returnValue = ''; d.showModal(); trackDlg();
}
// Progress dialog for long AI jobs: steps advance by time (the model gives no real progress), with an elapsed timer.
function progressDlg(keys) {
  const t0 = Date.now();
  const at = [0, 2, 9, 30]; // seconds at which each step starts
  showHtml(`<h3>✨ ${tr('build_day')}</h3><div id="pgbox">${keys.map((k) => `<div class="pgrow"><span></span>${tr(k)}</div>`).join('')}<div class="pgbar"><i id="pgfill"></i></div><p class="muted" style="text-align:center" id="pgtime"></p></div><p class="muted">${tr('pg_wait_hint')}</p>`);
  const rows = [...document.querySelectorAll('#pgbox .pgrow')];
  const paint = () => {
    const sec = (Date.now() - t0) / 1000;
    const cur = Math.min(keys.length - 1, at.reduce((a, v, i) => (sec >= v ? i : a), 0));
    rows.forEach((r, i) => { r.className = 'pgrow' + (i < cur ? ' done' : i === cur ? ' now' : ''); r.firstChild.textContent = i < cur ? '✓' : i === cur ? '⏳' : '○'; });
    const f = document.getElementById('pgfill'); if (f) f.style.width = Math.round(95 * (1 - Math.exp(-sec / 25))) + '%'; // smooth, never reaches 100% until done
    const tm = document.getElementById('pgtime'); if (tm) tm.textContent = `${tr('pg_elapsed')}: ${Math.floor(sec)} ${tr('sec_short')}`;
  };
  paint();
  const id = setInterval(paint, 250);
  return { stop: () => { clearInterval(id); const f = document.getElementById('pgfill'); if (f) f.style.width = '100%'; } };
}
function showText(title, text, speakIt = true) {
  showHtml(`<h3>${esc(title)}</h3><p style="white-space:pre-wrap">${esc(text)}</p>${speakIt ? `<button type="button" class="btn sm" id="dlg-speak">🔊 ${tr('briefing')}</button>` : ''}`);
  const b = $('#dlg-speak');
  if (b) b.onclick = async () => { unlockSpeech(); if (!(await speakSmart(text, null))) toast(tr('no_voice')); };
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
function startHome(viaRole = false) {
  if (S.homeUnsub) S.homeUnsub();
  // Fallback query uses the (uid, role) composite index, in case the single-field exemption is missing.
  let q = db.collectionGroup('members').where('uid', '==', uid());
  if (viaRole) q = q.where('role', 'in', ['guide', 'traveler']);
  S.homeUnsub = q.onSnapshot(async (snap) => {
    const list = await Promise.all(snap.docs.map(async (d) => {
      const ref = d.ref.parent.parent;
      const ts = await ref.get().catch(() => null);
      return ts && ts.exists ? { id: ref.id, role: d.data().role, ...ts.data() } : null;
    }));
    const byId = new Map();
    list.filter(Boolean).forEach((x) => byId.set(x.id, x));
    S.trips = [...byId.values()].sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    render();
  }, (e) => {
    console.error(e);
    if (e.code === 'failed-precondition' && !viaRole) { startHome(true); return; }
    toast(tr('error') + ': ' + (e.code || e.message));
  });
}
function openTrip(id) {
  leaveTrip();
  S.tripId = id; S.view = 'trip'; S.tab = 'route'; S.trip = null;
  const tripRef = db.collection('trips').doc(id);
  const listen = (q, key) => q.onSnapshot((s) => { S[key] = s.docs.map((d) => ({ id: d.id, ...d.data() })); render(); }, () => {});
  S.unsubs = [
    tripRef.onSnapshot((s) => { if (!s.exists) { goHome(); return; } S.trip = { id, ...s.data() }; startDocs(); render(); }, () => goHome()),
    tripRef.collection('members').onSnapshot((sn) => { S.members = sn.docs.map((d) => ({ id: d.id, ...d.data() })); startDocs(); render(); }, () => {}),
    listen(tripRef.collection('stops').orderBy('order'), 'stops'),
    listen(tripRef.collection('places'), 'places'),
    listen(tripRef.collection('contacts'), 'contacts'),
    listen(tripRef.collection('flights'), 'flights'),
    ...X.listen(tripRef),
  ];
  render();
}
function leaveTrip() {
  S.unsubs.forEach((u) => u()); S.unsubs = []; X.reset();
  if (S.docsUnsub) S.docsUnsub(); S.docsUnsub = null; S.docsRole = null; S.docs = [];
  S.tripId = null; S.trip = null; S.members = []; S.stops = []; S.places = []; S.contacts = []; S.flights = [];
}
// Guides read every document; everyone else may only query their own (enforced by the rules too).
function startDocs() {
  const role = myRole();
  const mode = role + (S.trip?.docsOpen ? '+' : '');
  if (!role || S.docsRole === mode) return;
  if (S.docsUnsub) S.docsUnsub();
  S.docsRole = mode;
  let q = db.collection('trips').doc(S.tripId).collection('docs');
  if (role !== 'guide' && !S.trip?.docsOpen) q = q.where('ownerUid', '==', uid());
  S.docsUnsub = q.onSnapshot((sn) => { S.docs = sn.docs.map((d) => ({ id: d.id, ...d.data() })); render(); }, () => {});
}
function goHome() { leaveTrip(); S.view = 'home'; render(); }

async function createTrip() {
  const v = await openForm(tr('new_trip'), [
    { k: 'countries', label: tr('countries') + ' - ' + tr('add_country'), required: true },
    { k: 'startDate', label: tr('start_date'), type: 'date' },
    { k: 'endDate', label: tr('end_date'), type: 'date' },
  ]);
  if (!v) return;
  if (v.startDate && v.endDate && v.endDate < v.startDate) { toast(tr('end_date') + ' < ' + tr('start_date')); return; }
  const ref = db.collection('trips').doc();
  const b = db.batch();
  b.set(ref, { name: parseCountries(v.countries).join(' · '), countries: parseCountries(v.countries), startDate: v.startDate || '', endDate: v.endDate || '', status: 'planned', createdBy: uid(), createdAt: FV.serverTimestamp() });
  b.set(ref.collection('members').doc(uid()), { uid: uid(), role: 'guide', name: S.user.displayName || S.user.email || '', joinedAt: FV.serverTimestamp() });
  try { await b.commit(); toast(tr('trip_created')); openTrip(ref.id); } catch { toast(tr('error')); }
}
async function editTrip() {
  const v = await openForm(tr('edit'), [
    { k: 'countries', label: tr('countries') + ' - ' + tr('add_country'), required: true },
    { k: 'startDate', label: tr('start_date'), type: 'date' },
    { k: 'endDate', label: tr('end_date'), type: 'date' },
    { k: 'docsOpen', label: tr('docs'), type: 'checks', options: [['1', tr('docs_open_all')]] },
  ], { countries: (S.trip.countries || []).join(', '), startDate: S.trip.startDate, endDate: S.trip.endDate, docsOpen: S.trip.docsOpen ? ['1'] : [] }, undefined, tr('delete_trip'));
  if (!v) return;
  if (v.__delete) { deleteTrip(); return; }
  if (v.startDate && v.endDate && v.endDate < v.startDate) { toast(tr('end_date') + ' < ' + tr('start_date')); return; }
  try { await db.collection('trips').doc(S.tripId).update({ name: parseCountries(v.countries).join(' · '), countries: parseCountries(v.countries), startDate: v.startDate || '', endDate: v.endDate || '', docsOpen: (v.docsOpen || []).includes('1') }); } catch { toast(tr('error')); }
}

/* ---------- trip cover photo (guide) ---------- */
const validCover = (u) => typeof u === 'string' && (u.startsWith('https://') || u.startsWith('data:image/jpeg;base64,'));
async function coverDataUrl(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return null;
  for (const [max, q] of [[720, 0.72], [560, 0.6], [420, 0.5]]) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const u = c.toDataURL('image/jpeg', q);
    if (u.length < 160000) return u;
  }
  return null;
}
async function setCover(tripId, cover) {
  try { await db.collection('trips').doc(tripId).update({ cover }); } catch { toast(tr('error')); return; }
  const t = S.trips.find((x) => x.id === tripId); if (t) t.cover = cover;
  const d = $('#dlg'); if (d.open) { d.onclose = null; d.close(); }
  render();
}
function coverDialog(tripId) {
  const t = S.trips.find((x) => x.id === tripId) || (S.trip?.id === tripId ? S.trip : null);
  showHtml(`<h3>🖼 ${tr('cover_photo')}</h3>${validCover(t?.cover) ? `<img alt="" src="${esc(t.cover)}" style="width:100%;border-radius:12px;margin-bottom:8px">` : ''}
    <label class="btn" style="display:inline-block">${tr('upload')}<input type="file" id="coverfile" accept="image/*" hidden></label>
    <label>${tr('cover_url')}</label><input id="coverurl" type="url" inputmode="url" dir="ltr" placeholder="https://…">
    <div class="row" style="margin-top:8px"><button type="button" class="btn sm" id="coversave">${tr('save')}</button><button type="button" class="btn sm sec" id="coverauto">${tr('cover_auto')}</button></div>`);
  $('#coverfile').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const u = await coverDataUrl(f);
    if (!u) { toast(tr('file_too_big')); return; }
    setCover(tripId, u);
  };
  $('#coversave').onclick = () => { const u = safeUrl($('#coverurl').value.trim()); if (u && u.startsWith('https://')) setCover(tripId, u); else toast(tr('error')); };
  $('#coverauto').onclick = () => setCover(tripId, '');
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
  const m = S.members.find((x) => x.uid === memberUid || x.id === memberUid);
  if (!confirm(`${tr('delete')}: ${m?.name || ''}?`)) return;
  try { await db.doc(`trips/${S.tripId}/members/${memberUid}`).delete(); } catch { toast(tr('error')); }
}

/* ---------- items (stops / places / contacts) ---------- */
const TYPE_OF_TAB = { restaurants: 'restaurant', attractions: 'attraction', hotels: 'hotel' };
const fieldsFor = (kind, type) => {
  const f = (k, label, extra = {}) => ({ k, label: tr(label), ...extra });
  if (kind === 'flights') return [
    f('direction', 'direction', { type: 'select', options: [['outbound', tr('outbound')], ['return', tr('return')], ['other', tr('other')]] }),
    f('airline', 'airline'), f('number', 'flight_no'), f('from', 'from', { list: airportOptions(), ph: tr('airport_ph') }), f('to', 'to', { list: airportOptions(), ph: tr('airport_ph') }),
    f('departAt', 'departs', { type: 'datetime-local' }), f('arriveAt', 'arrives', { type: 'datetime-local' }),
    ...(S.members.length > 1 ? [{ k: 'who', label: tr('who_flies'), type: 'checks', options: S.members.map((m) => [m.uid, m.name || m.uid]) }] : []),
    f('code', 'booking_code'), f('notes', 'notes', { type: 'textarea' })];
  if (kind === 'stops') return [f('name', 'stop_name', { required: true }), f('date', 'date', { type: 'date', min: S.trip?.startDate, max: S.trip?.endDate }), f('time', 'time', { type: 'time' }), f('city', 'city'), f('address', 'address'), f('country', 'country', { list: S.trip?.countries || [] }), f('phone', 'phones', { type: 'textarea', ph: tr('phones_hint') }), f('url', 'url', { mode: 'url' }), f('lat', 'lat', { mode: 'decimal' }), f('lon', 'lon', { mode: 'decimal' }), f('photo', 'photo_url', { mode: 'url' }), f('notes', 'notes', { type: 'textarea' })];
  if (kind === 'places') return [f('name', 'stop_name', { required: true }),
    ...(type !== 'hotel' ? [f('date', 'date', { type: 'date', min: S.trip?.startDate, max: S.trip?.endDate }), f('time', 'time', { type: 'time' })] : []),
    ...(type === 'hotel' ? [f('checkIn', 'check_in', { type: 'date', min: S.trip?.startDate, max: S.trip?.endDate }), f('checkOut', 'check_out', { type: 'date', min: S.trip?.startDate, max: S.trip?.endDate })] : []),
    f('city', 'city'), f('address', 'address'), f('country', 'country', { list: S.trip?.countries || [] }), f('phone', 'phones', { type: 'textarea', ph: tr('phones_hint') }), f('url', 'url', { mode: 'url' }), f('lat', 'lat', { mode: 'decimal' }), f('lon', 'lon', { mode: 'decimal' }), f('photo', 'photo_url', { mode: 'url' }), f('notes', 'notes', { type: 'textarea' })];
  return [f('name', 'name', { required: true }), f('phone', 'phones', { type: 'textarea', ph: tr('phones_hint') }), f('url', 'url', { mode: 'url' }), f('notes', 'notes', { type: 'textarea' })];
};
// Tries the exact address, then the place name, then just the city: a rough position beats no position.
async function geocodeItem(it, lang = 'en') {
  // Google finds the exact hotel / restaurant by name (Nominatim often only knows the town).
  if (gKey() && it.name) {
    try {
      const r = await searchPlaces(gKey(), [it.name, it.city, it.country].filter(Boolean).join(', '), lang);
      const l = r[0]?.location;
      if (l && isFinite(l.latitude) && isFinite(l.longitude)) return { lat: l.latitude, lon: l.longitude, rough: false };
    } catch { /* fall back to the free geocoder */ }
  }
  const tries = [[it.address || it.name, it.city, it.country], [it.name, it.city, it.country], [it.city, it.country]]
    .map((a) => a.filter(Boolean).join(', ')).filter((q, i, arr) => q && arr.indexOf(q) === i && (i < 2 || (it.city && q !== (it.country || ''))));
  for (let i = 0; i < tries.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1100));
    const g = await geocode(tries[i], lang);
    if (g) return { lat: g.lat, lon: g.lon, rough: i === 2 };
  }
  return null;
}
// Fields of a saved place that its route stops mirror: editing the place updates the stops at once.
const CARD_KEYS = ['name', 'address', 'city', 'country', 'phone', 'url', 'photo', 'checkIn', 'checkOut'];
// A stop and its saved place are one card (the stop only means "shown in the route"): all of these go both ways.
const MIRROR = [...CARD_KEYS, 'date', 'time', 'notes', 'visited'];
const peerRefs = (kind, id, placeId) => {
  const pid = kind === 'places' ? id : kind === 'stops' ? placeId : null;
  const out = [];
  if (!pid) return out;
  if (kind === 'stops' && S.places.some((p) => p.id === pid)) out.push(db.doc(`trips/${S.tripId}/places/${pid}`));
  S.stops.filter((x) => x.placeId === pid && x.id !== id).forEach((x) => out.push(db.doc(`trips/${S.tripId}/stops/${x.id}`)));
  return out;
};
// Change fields of one card and carry the shared ones to its twin (place / route stops).
async function patchLinked(kind, id, patch) {
  const it = listFor(kind).find((x) => x.id === id);
  if (!it) return;
  const b = db.batch();
  b.update(db.doc(`trips/${S.tripId}/${kind}/${id}`), patch);
  const shared = Object.fromEntries(Object.entries(patch).filter(([k]) => MIRROR.includes(k)));
  if (Object.keys(shared).length) peerRefs(kind, id, it.placeId).forEach((r) => b.update(r, shared));
  await b.commit();
}
const GEO_KEYS = ['name', 'address', 'city', 'country'];
// One-time catch-up per opened trip: route stops created from a place before mirroring existed take the place's current details.
function syncLinkedOnce() {
  if (S.syncedTrip === S.tripId || !isGuide() || !S.stops.length || !S.places.length) return;
  S.syncedTrip = S.tripId;
  const b = db.batch(); let n = 0;
  for (const st of S.stops) {
    const pl = st.placeId && S.places.find((p) => p.id === st.placeId);
    if (!pl) continue;
    const diff = {};
    for (const k of CARD_KEYS) if (pl[k] !== undefined && pl[k] !== (st[k] ?? undefined) && !(k === 'photo' && st.photo)) diff[k] = pl[k];
    const c = coords(pl);
    if (c && (Number(st.lat) !== c[0] || Number(st.lon) !== c[1])) { diff.lat = c[0]; diff.lon = c[1]; }
    if (Object.keys(diff).length) { b.update(db.doc(`trips/${S.tripId}/stops/${st.id}`), diff); n++; }
    if (st.visited && !pl.visited) { b.update(db.doc(`trips/${S.tripId}/places/${pl.id}`), { visited: true }); n++; }
  }
  if (n) b.commit().catch(() => {});
}
async function saveItem(kind, id, v) {
  const col = db.collection('trips').doc(S.tripId).collection(kind);
  const data = {};
  for (const [k, val] of Object.entries(v)) data[k] = String(val).trim();
  const old = id ? listFor(kind).find((x) => x.id === id) : null;
  let manual = false;
  let relocate = false;
  if (kind === 'stops' || kind === 'places') {
    const lat = parseFloat(data.lat), lon = parseFloat(data.lon);
    if (kind === 'places' && old && coords(old) && data.lat === '' && data.lon === '') relocate = true; // emptied by hand: find it again
    delete data.lat; delete data.lon;
    // coordinates typed by hand (different from the saved ones) win over the address
    if (isFinite(lat) && isFinite(lon) && (!old || lat !== Number(old.lat) || lon !== Number(old.lon))) { data.lat = lat; data.lon = lon; manual = true; }
    if (kind === 'stops' && !id) data.order = (S.stops.reduce((m, s) => Math.max(m, s.order || 0), 0)) + 1;
  }
  if (kind === 'places' && !id) data.type = data.type || TYPE_OF_TAB[S.tab];
  const ref = col.doc(id || undefined);
  const peers = peerRefs(kind, id, kind === 'stops' ? (old?.placeId || data.placeId) : null);
  const batch = db.batch();
  batch.set(ref, data, { merge: true });
  const mirror = Object.fromEntries(MIRROR.filter((k) => k in data).map((k) => [k, data[k]]));
  if (manual) { mirror.lat = data.lat; mirror.lon = data.lon; }
  if (Object.keys(mirror).length) peers.forEach((r) => batch.update(r, mirror));
  try { await batch.commit(); } catch { toast(tr('error')); return null; } // text changes show everywhere at once (local snapshot)
  if (kind === 'flights') syncEndSoon();
  if (!data.photo && !(old && old.photo)) autoPhoto(ref, { ...old, ...data });
  // The position follows the address in the background (also when the address was edited).
  const moved = relocate || !old || GEO_KEYS.some((k) => (old[k] || '') !== (data[k] || ''));
  if ((kind === 'stops' || kind === 'places') && !manual && (moved || !coords(old)) && !(kind === 'places' && coords(data))) {
    geocodeItem({ ...old, ...data }, S.lang).then(async (g) => {
      if (!g) { if (kind === 'stops') toast(tr('geocode_fail')); return; }
      const b2 = db.batch();
      b2.update(ref, { lat: g.lat, lon: g.lon });
      peers.forEach((r) => b2.update(r, { lat: g.lat, lon: g.lon }));
      await b2.commit();
    }).catch(() => {});
  }
  return ref.id;
}
// Best-effort photo (own website, then Wikipedia/Commons). Runs in the background, never blocks saving.
function autoPhoto(ref, d) {
  findPhoto({ name: d.name, city: d.city, country: d.country, url: d.url, lang: S.lang }).then((u) => u && ref.update({ photo: u })).catch(() => {});
}
async function refreshPhoto(kind, id) {
  const it = listFor(kind).find((x) => x.id === id);
  if (!it) return;
  toast(tr('loading'));
  const u = await findPhoto({ name: it.name, city: it.city, country: it.country, url: it.url, lang: S.lang });
  if (!u) { toast(tr('no_photo')); return; }
  try { await db.doc(`trips/${S.tripId}/${kind}/${id}`).update({ photo: u }); } catch { toast(tr('error')); }
}
const memName = (u) => (S.members.find((m) => m.uid === u) || {}).name || '';
const namesOf = (arr) => arr.map((m) => esc(m.name || memName(m.uid) || '?')).join(', ');
// The trip ends when the last traveler leaves: keep trip.endDate equal to the last return flight (guides only).
function syncEndSoon() {
  if (!isGuide()) return;
  setTimeout(async () => {
    const last = lastDeparture(S.flights);
    if (last && S.trip && last !== S.trip.endDate) { try { await db.collection('trips').doc(S.tripId).update({ endDate: last }); toast(tr('end_date') + ': ' + fmtDMY(last)); } catch { /* ignore */ } }
  }, 900);
}
const listFor = (kind) => (kind === 'stops' ? S.stops : kind === 'contacts' ? S.contacts : kind === 'flights' ? S.flights : S.places);
// ---- camera: what am I looking at? (every member may ask; only a guide may save the place)
let snapRes = null;
function snapPlace() {
  if (!aiKey()) { toast(tr('ai_need_key')); return; }
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    showHtml(`<h3>📷 ${tr('snap')}</h3><p class="muted">${tr('snap_wait')}</p>`);
    try {
      const bmp = await createImageBitmap(f), k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
      const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      const b64 = cv.toDataURL('image/jpeg', 0.8).split(',')[1];
      const lang = { he: 'Hebrew', ru: 'Russian', en: 'English' }[S.lang] || 'English';
      const prompt = `The user is travelling (${(S.trip?.countries || []).join(', ')}) and photographed what they see. Identify the place, landmark, building, shop or dish. Reply ONLY with JSON: {"name":"","kind":"restaurant|attraction|hotel","city":"","country":"","about":"3-6 sentences like a friendly tour guide: what it is, history, why it is worth it, practical tip"}. Write all text values in ${lang}. If unsure, say so in "about".`;
      const out = await askAI(prompt, S.lang, aiKey(), aiProvider(), { image: { mime: 'image/jpeg', b64 }, maxTokens: 700 });
      const j = extractJson(out);
      if (!j || !j.name) throw new Error('no');
      snapRes = { type: ['restaurant', 'attraction', 'hotel'].includes(j.kind) ? j.kind : 'attraction', name: j.name, city: j.city || '', country: j.country || '', notes: j.about || '' };
      showHtml(`<h3>📷 ${esc(snapRes.name)}</h3><p class="muted">${esc([snapRes.city, snapRes.country].filter(Boolean).join(', '))}</p><p style="white-space:pre-wrap">${esc(snapRes.notes)}</p>
        <div class="row"><button type="button" class="btn sm" data-act="snapListen">🔊 ${tr('snap_listen')}</button>${isGuide() ? `<button type="button" class="btn sm sec" data-act="snapAdd">＋ ${tr('snap_add')}</button>` : ''}</div>`);
    } catch { showHtml(`<h3>📷 ${tr('snap')}</h3><p class="muted">${tr('snap_fail')}</p>`); }
  };
  inp.click();
}
async function snapAdd(btn) {
  if (!snapRes || !isGuide()) return;
  if (btn) btn.disabled = true;
  if (await saveItem('places', null, { ...snapRes })) { toast('✓ ' + tr('g_added') + ': ' + snapRes.name); if (btn) btn.textContent = '✓ ' + tr('g_added'); }
  else if (btn) btn.disabled = false;
}

// ---- Google place search -> new card in the matching category
let gRes = [];
const G_ICON = { restaurant: '🍽', attraction: '🎯', hotel: '🏨' };
function googleSearch() {
  if (!gKey()) { toast(tr('g_nokey')); return; }
  showHtml(`<h3>🔎 ${tr('g_search')}</h3><div class="row"><input id="gq" placeholder="${esc(tr('g_ph'))}" style="flex:1"><button type="button" class="btn sm" data-act="gsearch">${tr('g_go')}</button></div>
    <label style="margin-top:8px">${tr('g_cat')}</label><select id="gcat"><option value="">${tr('g_auto')}</option><option value="restaurant">🍽 ${tr('restaurants')}</option><option value="attraction">🎯 ${tr('attractions')}</option><option value="hotel">🏨 ${tr('hotels')}</option></select><div id="gres" style="margin-top:10px"></div>`);
  const q = $('#gq'); q.focus();
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); gSearch(); } });
}
async function gSearch() {
  const q = $('#gq')?.value.trim(), box = $('#gres');
  if (!q || !box) return;
  box.innerHTML = `<p class="muted">${tr('loading')}</p>`;
  try { gRes = await searchPlaces(gKey(), q, S.lang); }
  catch (e) { box.innerHTML = `<p class="muted">${tr(e.status === 400 || e.status === 403 ? 'g_off' : 'g_fail')}</p>`; return; }
  if (!gRes.length) { box.innerHTML = `<p class="muted">${tr('g_none')}</p>`; return; }
  box.innerHTML = gRes.map((p, i) => { const c = toCard(p); return `<div class="card"><h3>${G_ICON[c.type]} ${esc(c.name)}${p.rating ? ` <span class="muted">★ ${p.rating}</span>` : ''}</h3><div class="muted">${esc(c.address)}</div><div class="row" style="margin-top:8px"><button type="button" class="btn sm" data-act="gadd" data-i="${i}">＋ ${tr('g_add')}</button></div></div>`; }).join('');
}
async function gAdd(i, btn) {
  const p = gRes[i]; if (!p) return;
  const c = toCard(p), pick = $('#gcat')?.value;
  if (pick) c.type = pick;
  if (btn) btn.disabled = true;
  c.photo = await placePhoto(gKey(), p);
  c.notes = [c.hours ? tr('hours') + ':\n' + c.hours : '', p.rating ? `★ ${p.rating}${p.userRatingCount ? ' (' + p.userRatingCount + ')' : ''}` : ''].filter(Boolean).join('\n\n');
  delete c.hours;
  const tab = { restaurant: 'restaurants', attraction: 'attractions', hotel: 'hotels' }[c.type];
  if (S.tab !== tab && S.tab !== 'route') S.tab = tab;
  if (await saveItem('places', null, c)) { toast('✓ ' + tr('g_added') + ': ' + c.name); if (btn) { btn.textContent = '✓ ' + tr('g_added'); } }
  else if (btn) btn.disabled = false;
}
async function addItem(kind) {
  if (kind === 'flights') await loadAirports();
  const v = await openForm(tr('add'), fieldsFor(kind, TYPE_OF_TAB[S.tab]), { country: (S.trip?.countries || [])[0] || '' });
  if (v && v.checkIn && v.checkOut && v.checkOut < v.checkIn) { toast(tr('check_out') + ' < ' + tr('check_in')); return; }
  if (v) saveItem(kind, null, v);
}
async function editItem(kind, id) {
  if (kind === 'flights') await loadAirports();
  const it = listFor(kind).find((x) => x.id === id);
  const v = await openForm(tr('edit'), fieldsFor(kind, it?.type), kind === 'flights' ? { ...it, who: whoList(it) } : it);
  if (v && v.checkIn && v.checkOut && v.checkOut < v.checkIn) { toast(tr('check_out') + ' < ' + tr('check_in')); return; }
  if (v) saveItem(kind, id, v);
}
async function delItem(kind, id) {
  const it = listFor(kind).find((x) => x.id === id);
  if (!confirm(`${tr('delete')}: ${it?.name || it?.number || ''}?`)) return;
  try { await db.doc(`trips/${S.tripId}/${kind}/${id}`).delete(); if (kind === 'flights') syncEndSoon(); } catch { toast(tr('error')); }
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
const gKey = () => localStorage.getItem('gmaps.key') || '';
// Bundled airport list (loaded on demand): exact, offline and always "International first".
let AIRPORTS = null, airportsLoading = null;
const loadAirports = () => AIRPORTS ? Promise.resolve(AIRPORTS) : (airportsLoading ||= import('./airports.js').then((m) => { AIRPORTS = m.default; return AIRPORTS; }).catch(() => { airportsLoading = null; return null; }));
const airportInfo = (text) => findAirport(text, AIRPORTS);
const airportLabel = (text) => { const a = airportInfo(text); return a ? `${a[1]} (${a[0]})` : String(text || ''); };
const airportOptions = () => (AIRPORTS || []).filter((a) => a[6] || /international/i.test(a[1])).map((a) => `${a[0]} · ${a[1]}`);
function saveGKey(v) {
  const k = String(v || '').trim();
  if (k === gKey()) return;
  localStorage.setItem('gmaps.key', k); googleBad = false; googleReady = null;
  toast(tr('gmaps_key_saved'));
}
// Google Maps as the base map (official JS API + the GoogleMutant Leaflet plugin, so our route, pins and cards stay as they are).
let googleReady = null, googleBad = false;
function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.async = true; s.onload = ok; s.onerror = () => no(new Error(src)); document.head.appendChild(s); }); }
function loadGoogle(key) {
  if (googleReady) return googleReady;
  window.gm_authFailure = () => { googleBad = true; toast(tr('gmaps_key_bad')); initMap(); };
  googleReady = loadScript(`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&language=en&v=quarterly`)
    .then(() => loadScript('https://cdn.jsdelivr.net/npm/leaflet.gridlayer.googlemutant@0.14.1/dist/Leaflet.GoogleMutant.js'))
    .catch(() => { googleReady = null; throw new Error('google'); });
  return googleReady;
}
// Settings -> Test: loads Google Maps with the typed key in a hidden map and waits for tiles (ok) or an auth failure (bad key / API or billing off).
async function testGKey() {
  const key = gKey();
  if (!key) { toast(tr('gmaps_none')); return; }
  toast(tr('loading'));
  try {
    if (!window.google?.maps?.Map) { await loadScript(`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&language=en&v=quarterly`); }
  } catch { toast(tr('gmaps_load_fail')); return; }
  const prevFail = window.gm_authFailure;
  const res = await new Promise((done) => {
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:256px;height:256px;opacity:0;pointer-events:none;z-index:-1'; document.body.appendChild(box);
    const finish = (r) => { clearTimeout(t); box.remove(); window.gm_authFailure = prevFail; done(r); };
    const t = setTimeout(() => finish(null), 12000);
    window.gm_authFailure = () => finish(false);
    try { const m = new google.maps.Map(box, { center: { lat: 41.7, lng: 44.8 }, zoom: 8 }); google.maps.event.addListenerOnce(m, 'tilesloaded', () => setTimeout(() => finish(true), 600)); } catch { finish(false); }
  });
  toast(res ? '✓ ' + tr('gmaps_key_ok') : res === null ? tr('gmaps_load_fail') : tr('gmaps_key_bad'));
}
// Google Maps directions links take at most 11 points (origin + 9 waypoints + destination): longer routes are split into parts that share the joint point.
function gmapsLinks(ll) {
  const out = [];
  for (let i = 0; i < ll.length - 1; i += 10) {
    const part = ll.slice(i, i + 11);
    if (part.length < 2) break;
    const f = (p) => p.map((n) => Number(n).toFixed(6)).join(',');
    const wp = part.slice(1, -1).map(f).join('|');
    out.push(`https://www.google.com/maps/dir/?api=1&origin=${f(part[0])}&destination=${f(part[part.length - 1])}${wp ? '&waypoints=' + encodeURIComponent(wp) : ''}&travelmode=driving`);
  }
  if (!out.length && ll.length === 1) out.push(`https://www.google.com/maps/search/?api=1&query=${ll[0][0]},${ll[0][1]}`);
  return out;
}
// Same button when the day's points have no coordinates yet: build the link from names / addresses.
function gmapsTextLinks(list) {
  const q = (x) => [x.name, x.address, x.city, x.country].filter(Boolean).join(', ');
  const t = sortStops(list).map(q).filter(Boolean).slice(0, 11);
  if (!t.length) return [];
  if (t.length === 1) return [`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t[0])}`];
  const wp = t.slice(1, -1).join('|');
  return [`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(t[0])}&destination=${encodeURIComponent(t[t.length - 1])}${wp ? '&waypoints=' + encodeURIComponent(wp) : ''}&travelmode=driving`];
}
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
    const where = [it.address, it.city, it.country].filter(Boolean).join(', ');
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
// One voice at a time; tapping the same button again stops it.
function paintSpeaking() {
  document.querySelectorAll('[data-act="briefing"],[data-act="listen"]').forEach((b) => {
    const key = b.dataset.act === 'briefing' ? 'briefing' : `listen:${b.dataset.kind}:${b.dataset.id}`;
    if (b.dataset.orig === undefined) b.dataset.orig = b.innerHTML;
    b.innerHTML = key === S.speaking ? (b.dataset.act === 'briefing' ? `⏹ ${tr('stop')}` : '⏹') : b.dataset.orig;
  });
}
const stopTalking = () => { stopSpeaking(); S.speaking = null; paintSpeaking(); };
// Speaks in the app language; if the device has no voice for it, translates (online, with the AI key) into a language the device can speak.
function altVoiceLang() {
  const all = ('speechSynthesis' in window ? speechSynthesis.getVoices() : []).map((v) => ({ ...v, l: String(v.lang || '').replace('_', '-') })).filter((v) => v.l);
  const pick = all.find((v) => v.default) || all.find((v) => v.l.toLowerCase().startsWith('en')) || all[0];
  return pick ? pick.l : null;
}
async function speakSmart(text, onEnd, alive = () => true) {
  const want = ttsLang(S.lang), base = want.split('-')[0];
  const fail = (c) => toast(tr('no_voice') + (c ? ' [' + c + ']' : '') + (/synthesis|unavailable/.test(c || '') ? '. ' + tr('voice_fix') : ''));
  // Translate (online, AI key) into a language this device can speak.
  const viaAlt = async (code) => {
    const alt = altVoiceLang();
    if (!alt || !aiKey() || alt.toLowerCase().startsWith(base)) { fail(code); return; }
    let name = alt; try { name = new Intl.DisplayNames(['en'], { type: 'language' }).of(alt) || alt; } catch { /* ignore */ }
    toast(tr('voice_translating') + ' ' + name);
    let t;
    try { t = await askAI(`Translate into ${name}. Output only the translation:\n\n${text}`, 'en', aiKey(), aiProvider(), { system: `You are a translator. Output only the translation in ${name}, nothing else.`, maxTokens: 1500 }); } catch { fail(code); return; }
    if (alive()) speak(t, alt, onEnd, fail);
  };
  const have = voicesFor(base).length || !('speechSynthesis' in window) || !speechSynthesis.getVoices().length;
  if (have) return speak(text, want, onEnd, viaAlt);
  if (!altVoiceLang() || !aiKey()) return false;
  await viaAlt('no-voice');
  return true;
}
async function talk(key, text, title) {
  S.speaking = key; paintSpeaking();
  const ok = await speakSmart(text, () => { if (S.speaking === key) { S.speaking = null; paintSpeaking(); } }, () => S.speaking === key);
  if (!ok) { S.speaking = null; toast(tr('no_voice')); showText(title, text, false); }
  paintSpeaking();
}
async function listen(kind, id) {
  const key = `listen:${kind}:${id}`;
  if (S.speaking === key) { stopTalking(); return; }
  const it = listFor(kind).find((x) => x.id === id);
  if (!it) return;
  if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance('')); // unlock audio inside the tap (iOS)
  S.speaking = key; paintSpeaking();
  const a = await placeDetails(it);
  if (S.speaking !== key) return; // stopped while loading
  if (!a) { S.speaking = null; paintSpeaking(); return; }
  talk(key, a, it.name);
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
  await saveItem('stops', null, { name: p.name, address: p.address || '', city: p.city || '', country: p.country || '', phone: p.phone || '', url: p.url || '', photo: p.photo || '', date: v.date, time: v.time, notes: v.notes, lat: coords(p) ? coords(p)[0] : '', lon: coords(p) ? coords(p)[1] : '', placeId: p.id, gplace: p.gplace || '' });
}
async function askTripAI() {
  const v = await openForm(tr('ask_ai'), [{ k: 'q', label: tr('ai_prompt'), type: 'textarea', required: true }]);
  if (!v) return;
  const ctx = `Trip "${S.trip.name}"${(S.trip.countries || []).length ? ', countries: ' + S.trip.countries.join(', ') : ''}. Stops: ${S.stops.map((s) => s.name).join('; ') || 'none yet'}.`;
  runAI(ctx + '\nQuestion: ' + v.q, tr('ask_ai'));
}
function briefing() {
  if (S.speaking === 'briefing') { stopTalking(); return; }
  const parts = [`${tr('day_brief')}: ${S.trip.name}.`];
  if ((S.trip.countries || []).length) parts.push(`${tr('countries')}: ${S.trip.countries.join(', ')}.`);
  let n = 0;
  groupByDay(S.stops).forEach((g) => {
    if (g.date) parts.push(`${dayNumber(S.trip?.startDate, g.date) ? tr('day_n') + ' ' + dayNumber(S.trip?.startDate, g.date) + ', ' : ''}${fmtDateLong(g.date)}.`);
    g.items.forEach((s) => parts.push(`${tr('stop_n')} ${++n}: ${s.name}. ${[s.time, s.address, s.notes].filter(Boolean).join('. ')}`));
  });
  const text = parts.join('\n');
  talk('briefing', text, tr('briefing'));
}

/* ---------- documents (stored in Firestore as base64, max 700 KB each) ---------- */
const SAFE_MIME = /^(image\/(jpeg|png|webp|gif)|application\/pdf)$/;
function attLabel(att) {
  if (att === 'trip') return tr('whole_trip');
  const [kind, id] = att.split(':');
  const it = listFor(kind).find((x) => x.id === id);
  return it ? (it.name || [it.from, it.to].filter(Boolean).join(' → ')) : att;
}
async function compressImage(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return null;
  for (const [max, q] of [[1600, 0.8], [1400, 0.7], [1100, 0.6], [900, 0.5], [700, 0.45]]) {
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= MAX_FILE_BYTES) return blob;
  }
  return null;
}
const toBase64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
async function uploadFile(att, file) {
  if (!file) return;
  let blob = file, mime = file.type, name = file.name;
  if (mime.startsWith('image/')) { blob = await compressImage(file); mime = 'image/jpeg'; name = name.replace(/\.[^.]+$/, '') + '.jpg'; }
  else if (mime !== 'application/pdf') { toast(tr('error')); return; }
  if (!blob || blob.size > MAX_FILE_BYTES) { toast(tr('file_too_big')); return; }
  const tripRef = db.collection('trips').doc(S.tripId);
  const ref = tripRef.collection('docs').doc();
  const b = db.batch();
  b.set(ref, { ownerUid: uid(), ownerName: S.user.displayName || S.user.email || '', name, mime, size: blob.size, attachedTo: att, createdAt: FV.serverTimestamp() });
  b.set(tripRef.collection('docfiles').doc(ref.id), { ownerUid: uid(), data: await toBase64(blob) });
  try { await b.commit(); } catch { toast(tr('error')); return; }
  try { $('#dlg').close(); } catch { $('#dlg').removeAttribute('open'); }
  toast('✓ ' + tr('uploaded') + ': ' + name);
}
async function docBlob(id) {
  const meta = S.docs.find((d) => d.id === id);
  if (!meta) throw new Error('no doc');
  let b64;
  try { b64 = (await db.doc(`trips/${S.tripId}/docfiles/${id}`).get()).data().data; X.cacheDoc(S.tripId, id, meta, b64); } catch (err) { b64 = await X.cachedDoc(S.tripId, id); if (!b64) throw err; }
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const safe = SAFE_MIME.test(meta.mime || '');
  return { meta, safe, blob: new Blob([bytes], { type: safe ? meta.mime : 'application/octet-stream' }) };
}
const clickLink = (url, o = {}) => { const a = document.createElement('a'); a.href = url; if (o.download) a.download = o.download; else { a.target = '_blank'; a.rel = 'noopener'; } document.body.appendChild(a); a.click(); a.remove(); };
async function docAction(kind, id) {
  try {
    const { meta, safe, blob } = await docBlob(id);
    const url = URL.createObjectURL(blob);
    if (kind === 'open') { if (safe) clickLink(url); else clickLink(url, { download: meta.name }); }
    else if (kind === 'download') clickLink(url, { download: meta.name });
    else if (kind === 'share') {
      const file = new File([blob], meta.name, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: meta.name }); } catch (e) { if (e.name !== 'AbortError') throw e; } }
      else { clickLink(url, { download: meta.name }); window.open('https://wa.me/?text=' + encodeURIComponent(meta.name), '_blank', 'noopener'); toast(tr('share_fallback')); }
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch { toast(tr('error')); }
}
async function viewDoc(id) {
  const meta = S.docs.find((d) => d.id === id);
  if (!meta) return;
  try {
    let b64;
    try { b64 = (await db.doc(`trips/${S.tripId}/docfiles/${id}`).get()).data().data; X.cacheDoc(S.tripId, id, meta, b64); } catch (err) { b64 = await X.cachedDoc(S.tripId, id); if (!b64) throw err; }
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const safe = SAFE_MIME.test(meta.mime || ''); // never render anything but images/PDF inline
    const url = URL.createObjectURL(new Blob([bytes], { type: safe ? meta.mime : 'application/octet-stream' }));
    showHtml(`<h3>${esc(meta.name)}</h3>${safe && meta.mime.startsWith('image/') ? `<img src="${url}" alt="" style="max-width:100%;border-radius:12px">` : ''}
      <p class="row">${safe ? `<a class="btn" href="${url}" target="_blank" rel="noopener">${tr('view')}</a>` : ''}<a class="btn sec" href="${url}" download="${esc(meta.name)}">${tr('download')}</a></p>`);
  } catch { toast(tr('error')); }
}
async function removeDoc(id) {
  const dd = S.docs.find((x) => x.id === id);
  if (!confirm(`${tr('delete')}: ${dd?.name || ''}?`)) return;
  const tripRef = db.collection('trips').doc(S.tripId);
  const b = db.batch();
  b.delete(tripRef.collection('docs').doc(id)); b.delete(tripRef.collection('docfiles').doc(id));
  try { await b.commit(); } catch { toast(tr('error')); }
}
function docRow(d, withLabel) {
  const can = isGuide() || d.ownerUid === uid();
  return `<div class="card"><b>${esc(d.name)}</b><div class="muted">${formatSize(d.size || 0)} · ${tr('uploaded_by')} ${esc(d.ownerName || '')}${withLabel ? ` · ${tr('attached_to')} ${esc(attLabel(d.attachedTo))}` : ''}</div>
    <div class="row" style="margin-top:8px"><button type="button" class="btn sm" data-dact="open" data-id="${d.id}" data-act="docOpen">${tr('view')}</button><button type="button" class="btn sm sec" data-dact="download" data-id="${d.id}" data-act="docDownload" title="${tr('download')}" aria-label="${tr('download')}">⬇</button><button type="button" class="btn sm sec" data-dact="share" data-id="${d.id}" data-act="docShare" title="WhatsApp" aria-label="WhatsApp">💬 WhatsApp</button>${can ? `<button type="button" class="btn sm danger" data-dact="del" data-id="${d.id}" data-act="delDoc">${tr('delete')}</button>` : ''}</div></div>`;
}
function openDocs(attStr) {
  const atts = String(attStr).split(',');
  const att = atts[0]; // new uploads attach to the card itself
  const list = docsForMany(S.docs, atts);
  showHtml(`<h3>📎 ${tr('docs_for')} ${esc(attLabel(att))}</h3><p class="muted">${tr('docs_private')}</p>${list.map((d) => docRow(d, false)).join('') || `<p class="muted">${tr('empty')}</p>`}
    <label class="btn" style="display:inline-block;margin-top:8px">${tr('upload')}<input type="file" id="docfile" accept="image/*,application/pdf" hidden></label>`);
  $('#docfile').onchange = (e) => uploadFile(att, e.target.files[0]);
  $('#dlg').querySelectorAll('[data-dact]').forEach((b) => {
    b.removeAttribute('data-act');
    b.onclick = () => (['open', 'download', 'share'].includes(b.dataset.dact) ? docAction(b.dataset.dact, b.dataset.id) : removeDoc(b.dataset.id).then(() => setTimeout(() => { if ($('#dlg').open) openDocs(att); }, 400)));
  });
}

/* ---------- trip management ---------- */
async function deleteTrip(id = S.tripId) {
  const nm = (S.trips.find((x) => x.id === id) || S.trip || {}).name || '';
  if (!confirm(`${tr('confirm_delete_trip')}${nm ? '\n«' + nm + '»' : ''}`)) return;
  const tripRef = db.collection('trips').doc(id);
  try {
    for (const c of ['stops', 'places', 'contacts', 'flights', 'docs', 'docfiles', 'messages', 'expenses', 'locations']) {
      const snap = await tripRef.collection(c).get();
      for (let i = 0; i < snap.docs.length; i += 400) { const b = db.batch(); snap.docs.slice(i, i + 400).forEach((d) => b.delete(d.ref)); await b.commit(); }
    }
    const ms = await tripRef.collection('members').get();
    const b = db.batch(); ms.docs.filter((d) => d.id !== uid()).forEach((d) => b.delete(d.ref)); await b.commit();
    await tripRef.delete();
    await tripRef.collection('members').doc(uid()).delete();
    toast(tr('trip_deleted')); if (S.view === 'trip' || S.tripId === id) goHome(); else render();
  } catch { toast(tr('error')); }
}
async function leaveThisTrip() {
  if (!canDemote(S.members, uid())) { toast(tr('last_guide')); return; }
  if (!confirm(tr('confirm_leave'))) return;
  try { await db.doc(`trips/${S.tripId}/members/${uid()}`).delete(); goHome(); } catch { toast(tr('error')); }
}

/* ---------- views ---------- */
const fmtDateLong = (d) => (d ? new Intl.DateTimeFormat(ttsLang(S.lang), { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00:00')) : ''); // for the voice only
const fmtDate = (d) => fmtDMY(d);
const fmtDateTime = (v) => fmtDMYHM(v);
function dayLabel(date) {
  const n = dayNumber(S.trip?.startDate, date);
  return (n ? `${tr('day_n')} ${n} · ` : '') + fmtDate(date);
}
const header = (title, back) => `<header class="top">${back ? `<button class="icon-btn" data-act="${back}" aria-label="${tr('back')}">${S.lang === 'he' ? '→' : '←'}</button>` : ''}<h1>${esc(title)}</h1><button class="icon-btn" data-act="settings" aria-label="${tr('settings')}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button></header>`;
const banner = () => (navigator.onLine ? '' : `<div class="banner">${tr('offline')}</div>`);
const tripTitle = (t) => ((t.countries || []).join(' · ') || t.name || '');
const chips = (arr) => (arr || []).map((c) => `<span class="chip">${esc(c)}</span>`).join('');

function viewLogin() {
  return `<div class="hero"><div style="font-size:3rem">🧭</div><h1>${tr('app_name')}</h1><p class="muted">${LANGS.map(([c, n]) => `<a href="#" data-act="lang" data-v="${c}">${n}</a>`).join(' · ')}</p><p><button class="btn" data-act="login">${tr('sign_in_google')}</button></p></div>`;
}
const HUES = [188, 12, 262, 142, 42, 322, 222, 28];
const hueOf = (str) => HUES[[...String(str)].reduce((h, c) => h + c.charCodeAt(0), 0) % HUES.length];
function viewHome() {
  const fd = fmtDMY;
  const sorted = sortTrips(S.trips, S.sort, ttsLang(S.lang));
  const tile = (x) => {
    const c = (x.countries || [])[0] || '';
    const dates = x.startDate ? fd(x.startDate) + (x.endDate && x.endDate !== x.startDate ? ' – ' + fd(x.endDate) : '') : '';
    const own = validCover(x.cover);
    return `<div class="tile ${own ? 'has' : ''}" data-act="open" data-id="${x.id}" data-country="${own ? '' : esc(c)}" style="--h:${hueOf(c || x.name)}" tabindex="0" role="button">
      <img class="cover" alt="" ${own ? `src="${esc(x.cover)}"` : 'hidden'} referrerpolicy="no-referrer">
      <div class="shade"></div>
      <div class="meta"><h3>${esc(tripTitle(x))}</h3><div class="sub">${esc(dates)}</div></div></div>`;
  };
  const sortBar = S.trips.length > 1 ? `<div class="row" style="align-items:center;margin:10px 0"><label for="sort" class="muted" style="margin:0">${tr('sort_by')}</label><select id="sort" data-set="sort"><option value="date" ${S.sort === 'date' ? 'selected' : ''}>${tr('sort_date')}</option><option value="alpha" ${S.sort === 'alpha' ? 'selected' : ''}>${tr('sort_alpha')}</option></select></div>` : '';
  const grid = S.trips.length ? `${sortBar}<div class="tiles">${sorted.map(tile).join('')}</div>` : `<p class="muted">${tr('no_trips')}</p>`;
  return header(tr('my_trips')) + banner() + `<div class="muted">${tr('signed_in_as')}: <b>${esc(S.user?.email)}</b></div>` + grid + `<div class="row grow" style="margin-top:14px"><button class="btn" data-act="newTrip">+ ${tr('new_trip')}</button><button class="btn sec" data-act="joinForm">${tr('join_with_code')}</button></div>`;
}
// Fill the tiles with a photo of the trip's first country (cached; tiles keep a colour gradient if none is found).
async function loadCovers() {
  const tiles = [...document.querySelectorAll('.tile[data-country]')].filter((t) => t.dataset.country);
  const lang = S.lang;
  const queue = [...tiles];
  const worker = async () => {
    while (queue.length) {
      const t = queue.shift();
      const url = await countryPhoto(t.dataset.country, lang).catch(() => null);
      const img = t.querySelector('img.cover');
      if (url && img && t.isConnected) { img.onload = () => { img.hidden = false; t.classList.add('has'); }; img.src = url; }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}
const TAB_ICON = { expenses: '💸', route: '🧭', flights: '✈️', restaurants: '🍽', attractions: '🎯', hotels: '🏨', contacts: '📞', docs: '📄', members: '👥' };
const NAV_MAIN = ['route', 'restaurants', 'attractions', 'hotels'];
const TABS = ['route', 'flights', 'restaurants', 'attractions', 'hotels', 'contacts', 'docs', 'members', 'expenses'];
const kv = (k, v) => (v ? `<div class="kv"><span class="k">${tr(k)}</span><span class="v">${v}</span></div>` : '');
const linkTo = (u) => { const x = safeUrl(u); return x ? `<a href="${esc(x)}" target="_blank" rel="noopener noreferrer" dir="ltr">${esc(new URL(x).hostname)}</a>` : esc(u); };
const telTo = (p) => parsePhones(p).map((x) => `<div>${x.label ? `<span class="muted">${esc(x.label)}: </span>` : ''}<a href="${telHref(x.number)}" dir="ltr">${esc(x.number)}</a></div>`).join('');
const callBtn = (p) => {
  const l = parsePhones(p);
  if (!l.length) return '';
  if (l.length === 1) return `<a class="btn sm sec" href="${telHref(l[0].number)}">${tr('call')}</a>`;
  return `<details class="callmenu"><summary class="btn sm sec">${tr('call')} ▾</summary><div class="menu">${l.map((x) => `<a href="${telHref(x.number)}" dir="ltr">${x.label ? esc(x.label) + ': ' : ''}${esc(x.number)}</a>`).join('')}</div></details>`;
};
const msgBtn = (p, kind, id) => (parsePhones(p).length ? `<button class="btn sm sec" data-act="contactMenu" data-kind="${kind}" data-id="${id}">${tr('write_to')}</button>` : '');
function contactMenu(kind, id) {
  const it = (S[kind] || []).find((x) => x.id === id);
  if (!it) return;
  const rows = parsePhones(it.phone).map((x) => `<div class="cm"><div class="muted" dir="ltr">${x.label ? esc(x.label) + ': ' : ''}${esc(x.number)}</div><div class="row"><a class="btn sm" href="${telHref(x.number)}">📞 ${tr('call')}</a><a class="btn sm" target="_blank" rel="noopener" href="${waHref(x.number)}">💬 WhatsApp</a><a class="btn sm" target="_blank" rel="noopener" href="${tgHref(x.number)}">✈️ Telegram</a></div></div>`).join('');
  showHtml(`<h3>${esc(it.name)}</h3>${rows}`);
}
const attKey = (kind, id) => `${kind}:${id}`;
const docBtn = (kind, id, placeId) => { const atts = attsFor(kind, id, placeId); const n = docsForMany(S.docs, atts).length; return `<button class="btn sm sec" data-act="docs" data-kind="${kind}" data-id="${id}" data-att="${atts.join(',')}" title="${tr('docs')}" aria-label="${tr('docs')}">📎${n ? ' ' + n : ''}</button>`; };
function itemCard(kind, it, idx) {
  const g = isGuide();
  const cc = coords(it);
  const href = cc
    ? `https://www.google.com/maps/dir/?api=1&destination=${cc[0]},${cc[1]}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([it.name, it.address, it.city, it.country].filter(Boolean).join(' '))}`;
  const btn = (act, label, cls = '', title = '') => `<button class="btn sm ${cls}" data-act="${act}" data-kind="${kind}" data-id="${it.id}" ${title ? `title="${title}" aria-label="${title}"` : ''}>${label}</button>`;
  const photo = typeof it.photo === 'string' && it.photo.startsWith('https://') ? `<img class="photo" loading="lazy" referrerpolicy="no-referrer" alt="" src="${esc(it.photo)}">` : '';
  const rich = kind === 'stops' || kind === 'places';
  const pl = kind === 'stops' && it.placeId ? S.places.find((p) => p.id === it.placeId) : null;
  const ci = it.checkIn || pl?.checkIn, co = it.checkOut || pl?.checkOut;
  const head = `<h3>${kind === 'stops' ? `<span class="num">${idx + 1}</span>` : ''}${esc(it.name)}${(kind === 'stops' || kind === 'places') && (it.time || it.date) ? ` <span class="muted">· ${esc([it.date ? fmtDate(it.date) : '', it.time].filter(Boolean).join(' '))}</span>` : ''}${(kind === 'stops' || kind === 'places') && it.visited ? ` <span class="chip done">✓ ${tr('visited')}</span>` : ''}</h3>`;
  const rest = `
    ${kv('check_in', esc(fmtDate(ci)))}${kv('check_out', esc(fmtDate(co)))}${kv('address', esc(it.address))}${kv('city', esc(it.city))}${kv('country', esc(it.country))}${kv(parsePhones(it.phone).length > 1 ? 'phones' : 'phone', telTo(it.phone))}${kv('website', it.url ? linkTo(it.url) : '')}${kv('hours', it.hours ? `<span style="white-space:pre-wrap">${esc(it.hours)}</span>` : '')}${kv('notes', it.notes ? `<span style="white-space:pre-wrap">${esc(it.notes)}</span>` : '')}
    <div class="row" style="margin-top:10px">
      ${kind !== 'contacts' ? `<a class="btn sm sec" target="_blank" rel="noopener" href="${mapsShowUrl(it)}">🗺 ${tr('on_map')}</a><a class="btn sm sec" target="_blank" rel="noopener" href="${href}">${tr('navigate')}</a>` : ''}
      ${msgBtn(it.phone, kind, it.id)}
      ${rich ? btn('explain', '✨', 'sec', tr('details')) + btn('listen', '🔊', 'sec', tr('listen')) : ''}
      ${docBtn(kind, it.id, it.placeId)}
      ${g && rich ? btn('photo', '🖼', 'sec', tr('refresh_photo')) : ''}
      ${g && kind === 'places' ? (S.stops.some((x) => x.placeId === it.id) ? `<span class="chip">✓ ${tr('in_route')}</span>` : `<button class="btn sm" data-act="toRoute" data-id="${it.id}">＋ ${tr('add_to_route')}</button>`) : ''}
      ${g ? btn('edit', tr('edit'), 'sec') + btn('del', tr('delete'), 'danger') : ''}
      ${g && (kind === 'stops' || kind === 'places') ? btn('visit', it.visited ? '↩ ' + tr('unmark_visited') : '✓ ' + tr('mark_visited'), it.visited ? 'sec' : '') : ''}
      ${g && kind === 'stops' ? btn('up', '↑', 'sec') + btn('down', '↓', 'sec') : ''}
    </div>`;
  if (kind === 'stops') return `<details class="card sc" data-key="${it.id}" ${S.openStops.has(it.id) ? 'open' : ''}><summary>${head}</summary>${photo}${rest}</details>`;
  return `<details class="card sc" data-key="${it.id}" data-closable="1" ${S.closedItems.has(it.id) ? '' : 'open'}><summary>${head}</summary>${photo}${rest}</details>`;
}
function flightCard(f) {
  const g = isGuide();
  const btn = (act, label, cls = '') => `<button class="btn sm ${cls}" data-act="${act}" data-kind="flights" data-id="${f.id}">${label}</button>`;
  return `<div class="card"><h3>✈️ ${esc(f.from)} → ${esc(f.to)} <span class="chip">${tr(f.direction || 'other')}</span></h3>
    ${kv('airline', esc(f.airline))}${kv('flight_no', esc(f.number))}${kv('departs', esc(fmtDateTime(f.departAt)))}${kv('arrives', esc(fmtDateTime(f.arriveAt)))}${kv('who_flies_short', whoList(f).length ? esc(whoList(f).map(memName).filter(Boolean).join(', ')) : '')}${kv('booking_code', f.code ? `<b dir="ltr">${esc(f.code)}</b>` : '')}${kv('notes', f.notes ? `<span style="white-space:pre-wrap">${esc(f.notes)}</span>` : '')}
    <div class="row" style="margin-top:10px">${docBtn('flights', f.id)}${g ? btn('edit', tr('edit'), 'sec') + btn('del', tr('delete'), 'danger') : ''}</div></div>`;
}
function tabContent() {
  const g = isGuide();
  const addBtn = (kind, label) => `<button class="btn sm" data-act="add" data-kind="${kind}">+ ${label || tr(kind === 'stops' ? 'add_stop' : 'add')}</button>`;
  const collapseBtn = (items) => (items.length > 1 ? `<button class="btn sm sec" data-act="toggleList">${items.some((x) => !S.closedItems.has(x.id)) ? '▴ ' + tr('collapse_all') : '▾ ' + tr('expand_all')}</button>` : '');
  const add = (kind, label, items = []) => (g ? `<div class="row addtop">${addBtn(kind, label)}${kind === 'places' ? `<button class="btn sm sec" data-act="gopen">🔎 ${tr('g_search')}</button>` : ''}${collapseBtn(items)}</div>` : `<div class="row addtop">${collapseBtn(items)}<span class="muted">${tr('readonly')}</span></div>`);
  if (S.tab === 'expenses') return X.expensesView();
  if (S.tab === 'route') {
    let n = -1;
    const airDay = (f) => ((f.direction === 'outbound' ? f.arriveAt : f.departAt) || '').slice(0, 10);
    const airFl = S.flights.filter((f) => (f.direction === 'outbound' && f.to && f.arriveAt) || (f.direction === 'return' && f.from && f.departAt));
    const groups = groupByDay(S.stops);
    airFl.map(airDay).forEach((d) => { if (d && !groups.some((x) => x.date === d)) groups.push({ date: d, items: [] }); });
    groups.sort((x, y) => (x.date || '9').localeCompare(y.date || '9'));
    const airRow = (f) => { const arriving = f.direction === 'outbound'; const w = whoList(f).map(memName).filter(Boolean); return `<div class="card air"><b>✈ ${esc(airportLabel(arriving ? f.to : f.from))}</b><div class="muted">${tr(arriving ? 'arrives' : 'departs')} ${esc(fmtDateTime(arriving ? f.arriveAt : f.departAt))}${f.number ? ' · ' + esc(f.number) : ''}</div>${w.length ? `<div class="who">👥 ${esc(w.join(', '))}</div>` : ''}</div>`; };
    const dayWho = (date) => {
      if (!date || S.members.length < 2) return '';
      const p = presence(S.flights, S.members, date);
      if (!p.split) return '';
      const parts = [];
      if (p.leaving.length) parts.push(`✈ ${tr('departing')}: ${namesOf(p.leaving)}`);
      if (p.staying.length && p.staying.length < p.all) parts.push(`👥 ${tr('staying')}: ${namesOf(p.staying)}`);
      else if (!p.leaving.length && p.present.length && p.present.length < p.all) parts.push(`👥 ${tr('staying')}: ${namesOf(p.present)}`);
      return parts.length ? `<div class="who">${parts.join(' · ')}</div>` : '';
    };
    const idxOf = new Map(); let k = 0; groups.forEach((x) => x.items.forEach((it) => idxOf.set(it.id, ++k)));
    const shown = S.mapDay === 'all' ? groups : groups.filter((x) => x.date === S.mapDay);
    const body = shown.length ? shown.map((grp) =>
      `<details class="dg" data-day="${grp.date || ''}" ${S.closedDays.has(grp.date || '') ? '' : 'open'}><summary><h4>${grp.date ? esc(dayLabel(grp.date)) : tr('unscheduled')} <span class="muted">· ${grp.items.length}</span> ${X.wxHtml(grp.date)}</h4></summary>${dayWho(grp.date)}`
        + airFl.filter((f) => f.direction === 'outbound' && airDay(f) === grp.date).map(airRow).join('') + grp.items.map((s) => itemCard('stops', s, idxOf.get(s.id) - 1)).join('') + airFl.filter((f) => f.direction === 'return' && airDay(f) === grp.date).map(airRow).join('') + '</details>').join('') : `<p class="muted">${tr('empty')}</p>`;
    const planBtn = g ? `<button class="ibtn brand" data-act="buildDay" title="${tr('build_day')}" aria-label="${tr('build_day')}">🧭</button>` : '';
    return `${mapBlock(planBtn) || (g ? `<div class="row" style="margin:6px 0"><button class="btn sm" data-act="buildDay">🧭 ${tr('build_day')}</button></div>` : '')}<div class="sheet"><div class="grab"></div><div class="row addtop">${g ? addBtn('stops') : ''}<button class="btn sm sec" data-act="snap">📷 ${tr('snap')}</button>${S.stops.length ? `<button class="btn sm sec" data-act="toggleAll">${S.openStops.size ? '▴ ' + tr('collapse_all') : '▾ ' + tr('expand_all')}</button>` : ''}</div>${body}</div>`;
  }
  if (S.tab === 'flights') {
    const fl = [...S.flights].sort((a, b) => (a.departAt || '').localeCompare(b.departAt || ''));
    return add('flights', tr('add_flight')) + (fl.length ? fl.map(flightCard).join('') : `<p class="muted">${tr('empty')}</p>`);
  }
  if (TYPE_OF_TAB[S.tab]) {
    const items = S.places.filter((p) => p.type === TYPE_OF_TAB[S.tab]);
    return add('places', undefined, items) + (items.length ? items.map((p) => itemCard('places', p)).join('') : `<p class="muted">${tr('empty')}</p>`);
  }
  if (S.tab === 'contacts') {
    return add('contacts', undefined, S.contacts) + (S.contacts.length ? S.contacts.map((c) => itemCard('contacts', c)).join('') : `<p class="muted">${tr('empty')}</p>`);
  }
  if (S.tab === 'docs') {
    return `<div class="row addtop"><button class="btn sm" data-act="docs" data-kind="trip" data-id="trip">📎 ${tr('upload')}</button></div><p class="muted">${tr('docs_private')}</p>` + (S.docs.length ? S.docs.map((d) => docRow(d, true)).join('') : `<p class="muted">${tr('empty')}</p>`);
  }
  const rows = S.members.map((m) => `<div class="card"><div class="row"><div style="flex:1"><h3>${esc(m.name || m.uid)}</h3><span class="chip">${tr(m.role)}</span></div>
    ${g && m.uid !== uid() ? `<button class="btn sm sec" data-act="role" data-uid="${m.uid}" data-role="${m.role === 'guide' ? 'traveler' : 'guide'}">${tr(m.role === 'guide' ? 'make_traveler' : 'make_guide')}</button><button class="btn sm danger" data-act="rmMember" data-uid="${m.uid}">${tr('remove')}</button>` : ''}</div></div>`).join('');
  return rows + (g ? `<button class="btn" data-act="invite">+ ${tr('create_invite')}</button>` : '') +
    `<div class="row" style="margin-top:18px"><button class="btn sm sec" data-act="leaveTrip">${tr('leave_trip')}</button>${g ? `<button class="btn sm danger" data-act="delTrip">${tr('delete_trip')}</button>` : ''}</div>`;
}
function viewTrip() {
  if (!S.trip) return header(tr('loading'), 'home');
  if (!AIRPORTS) loadAirports().then((l) => { if (l && S.view === 'trip') render(); });
  return header(tripTitle(S.trip), 'home') + banner() + X.msgBar() +
    `<div class="tripmeta"><div class="tm-info">${S.trip.startDate ? `<div class="muted">${esc(fmtDate(S.trip.startDate))}${S.trip.endDate ? ' → ' + esc(fmtDate(S.trip.endDate)) : ''}</div>` : ''}</div>
      <div class="tm-act"><button class="ibtn" data-act="openMessages" title="${tr('messages')}" aria-label="${tr('messages')}">📣</button><button class="ibtn" data-act="shareLocation" title="${tr('my_location')}" aria-label="${tr('my_location')}">📍</button><button class="ibtn" data-act="askAI" title="${tr('ask_ai')}" aria-label="${tr('ask_ai')}">✨</button>${isGuide() ? `<button class="ibtn" data-act="editTrip" title="${tr('edit')}" aria-label="${tr('edit')}">✏️</button><button class="ibtn" data-act="cover" data-id="${S.tripId}" title="${tr('cover_photo')}" aria-label="${tr('cover_photo')}">🖼</button>` : ''}</div></div>
    ` + tabContent() + `<nav class="bnav">${NAV_MAIN.map((x) => `<button data-act="tab" data-v="${x}" class="${S.tab === x ? 'on' : ''}"><i>${TAB_ICON[x]}</i><span>${tr(x)}</span></button>`).join('')}<button data-act="moreMenu" class="${NAV_MAIN.includes(S.tab) ? '' : 'on'}"><i>⋯</i><span>${tr('more')}</span></button></nav>`;
}
const FONT_SCALE = { s: 0.9, m: 1, l: 1.15 };
const fontSize = () => localStorage.getItem('fontSize') || 'm';
const applyFont = () => { document.documentElement.style.fontSize = 16 * (FONT_SCALE[fontSize()] || 1) + 'px'; };
function voiceSelect() {
  if (!('speechSynthesis' in window)) return `<p class="muted">${tr('no_voice')}</p>`;
  const base = ttsLang(S.lang).split('-')[0];
  const vs = voicesFor(base);
  if (!vs.length) {
    const all = speechSynthesis.getVoices();
    const langs = [...new Set(all.map((v) => String(v.lang).replace('_', '-')))].join(', ');
    return `<p class="muted">${tr('no_voice')}</p><p class="muted" dir="ltr">${tr('voice_diag')}: ${all.length}${langs ? ' · ' + esc(langs) : ''}</p>${all.length ? `<button type="button" class="btn sec" data-act="testAlt">▶ ${tr('voice_test_alt')}</button>` : `<p class="muted">${tr('voice_install')}</p>`}`;
  }
  const cur = localStorage.getItem('tts.voice.' + base) || '';
  const gen = (v) => (/female|woman|zira|hazel|susan|samantha|karen|carmit|yelda|milena|tatyana|katya|irina|victoria|ava |allison|moira|tessa|fiona|joana|ioana|google.*(he|ru)/i.test(v.name) ? '♀ ' : /\bmale\b|david|mark|james|asaf|pavel|yuri|dmitri|maxim|ivan|daniel|george|alex|oliver/i.test(v.name) ? '♂ ' : '');
  const tone = localStorage.getItem('tts.pitch') || '1';
  return `<div class="row"><select data-set="voice"><option value="">${tr('voice_auto')}</option>${vs.map((v) => `<option value="${esc(v.voiceURI)}" ${cur === v.voiceURI ? 'selected' : ''}>${gen(v)}${esc(v.name)}</option>`).join('')}</select><button type="button" class="btn sec" data-act="testVoice" style="flex:none">▶</button></div>
    <label>${tr('voice_tone')}</label><div class="seg">${[['0.75', tr('tone_deep')], ['1', tr('tone_normal')], ['1.3', tr('tone_high')]].map(([c, n]) => `<button type="button" data-act="voiceTone" data-v="${c}" class="${tone === c ? 'on' : ''}">${n}</button>`).join('')}</div><p class="muted">${tr('voice_hint')}</p>`;
}
function viewSettings() {
  return header(tr('settings'), 'back') + `<div class="card">
    <label>${tr('language')}</label><div class="seg">${LANGS.map(([c, n]) => `<button type="button" data-act="lang" data-v="${c}" class="${S.lang === c ? 'on' : ''}">${n}</button>`).join('')}</div>
    <label>${tr('font_size')}</label><div class="seg">${[['s', tr('size_s')], ['m', tr('size_m')], ['l', tr('size_l')]].map(([c, n]) => `<button type="button" data-act="fontSize" data-v="${c}" class="${fontSize() === c ? 'on' : ''}">${n}</button>`).join('')}</div>
    <label>${tr('voice')}</label>${voiceSelect()}
    <label>${tr('ai_provider')}</label><select data-set="provider">${Object.entries(PROVIDERS).map(([k, p]) => `<option value="${k}" ${aiProvider() === k ? 'selected' : ''}>${p.label}</option>`).join('')}</select>
    <label>${tr('ai_key')}</label><input data-set="key" type="password" autocomplete="off" value="${esc(aiKey())}" dir="ltr">
    <div class="row" style="margin-top:12px"><button class="btn sec" data-act="testKey">${tr('test_key')}</button></div></div>
    <div class="card"><label>${tr('gmaps_key')}</label><input data-set="gkey" type="password" autocomplete="off" value="${esc(gKey())}" dir="ltr"><div class="row" style="margin-top:12px"><button class="btn sec" data-act="testGKey">${tr('test_key')}</button></div><p class="muted">${tr('gmaps_key_hint')}</p></div>
    <div class="card"><div class="swrow"><span>📡 ${tr('live_loc')}</span><button type="button" role="switch" aria-checked="${X.liveOn()}" class="sw ${X.liveOn() ? 'on' : ''}" data-act="toggleLive"></button></div><p class="muted">${tr('live_loc_hint')}</p>
      <div class="swrow"><span>🔆 ${tr('keep_awake')}</span><button type="button" role="switch" aria-checked="${X.wakeOn()}" class="sw ${X.wakeOn() ? 'on' : ''}" data-act="toggleAwake"></button></div>
      <div class="swrow"><span>👥 ${tr('show_people')}</span><button type="button" role="switch" aria-checked="${X.showPeople()}" class="sw ${X.showPeople() ? 'on' : ''}" data-act="togglePeople"></button></div></div>
    <div class="card"><div class="muted">${tr('signed_in_as')}: ${esc(S.user?.email)}</div><div class="muted">${tr('version')}: ${APP_VERSION}</div><p><button class="btn sec" data-act="forceUpdate">⟳ ${tr('update_app')}</button></p><p><button class="btn danger" data-act="logout">${tr('sign_out')}</button></p></div>`;
}
async function toggleVisited(kind, id) {
  const it = listFor(kind).find((x) => x.id === id);
  if (!it) return;
  try { await patchLinked(kind, id, { visited: !it.visited }); } catch { toast(tr('error')); return; }
  const d = $('#dlg'); if (d.open) { d.onclose = null; d.close(); }
}
/* ---------- AI day planner ---------- */
const hhmm = (v) => (/^\d{2}:\d{2}/.test(v || '') ? v.slice(0, 5) : '');
async function buildDay() {
  if (!aiKey()) { toast(tr('ai_need_key')); return; }
  const days = mapDays(S.stops, S.flights);
  const v = await openForm(tr('build_day'), [
    { k: 'date', label: tr('date'), type: 'date', required: true, min: S.trip.startDate, max: S.trip.endDate },
    { k: 'prefs', label: tr('plan_prefs'), type: 'textarea' },
  ], { date: S.mapDay !== 'all' ? S.mapDay : days[0] || S.trip.startDate || '' }, tr('calc_route'));
  if (!v) return;
  const date = v.date;
  const dayAll = sortStops(S.stops.filter((x) => x.date === date || !x.date));
  const dayStops = dayAll.filter((x) => !x.visited);
  const doneNames = dayAll.filter((x) => x.visited).map((x) => x.name);
  const inRoute = new Set(S.stops.map((x) => x.placeId).filter(Boolean));
  const seen = (p) => p.visited || S.stops.some((x) => x.placeId === p.id && x.visited);
  const free = S.places.filter((p) => !inRoute.has(p.id) && p.type !== 'hotel' && !seen(p));
  const hotels = S.places.filter((p) => p.type === 'hotel').sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
  const hm = hotelFor(hotels, date, 'morning'), he = hotelFor(hotels, date, 'evening');
  const pos = (x) => { const c = coords(x); return c ? ` @${c[0].toFixed(4)},${c[1].toFixed(4)}` : ''; };
  const line = (x, extra = '') => `${x.name}${[x.address, x.city, x.country].filter(Boolean).length ? ' — ' + [x.address, x.city, x.country].filter(Boolean).join(', ') : ''}${pos(x)}${extra}`;
  const fl = [arrivalFlight(S.flights), returnFlight(S.flights)].filter(Boolean)
    .map((f) => (f.arriveAt?.startsWith(date) && f.direction === 'outbound' ? `ARRIVAL ${f.from}→${f.to} lands ${hhmm(f.arriveAt.slice(11))}` : f.departAt?.startsWith(date) && f.direction === 'return' ? `DEPARTURE ${f.from}→${f.to} takes off ${hhmm(f.departAt.slice(11))}` : null)).filter(Boolean);
  const hotelNote = (() => {
    const out = hotels.filter((h) => h.checkOut === date), inn = hotels.filter((h) => h.checkIn === date);
    const parts = [];
    if (out.length) parts.push(`CHECK-OUT today from ${out.map((h) => h.name).join(', ')} (leave luggage handling and checkout time, usually before 11:00-12:00, in the plan)`);
    if (inn.length) parts.push(`CHECK-IN today at ${inn.map((h) => h.name).join(', ')} (rooms usually ready from 14:00-15:00; plan a luggage drop or a relaxed start)`);
    if (hm && he && hm.id !== he.id) parts.push('the group changes hotels today: include the transfer and the time to settle in');
    return parts.length ? 'Hotel events today: ' + parts.join('; ') + '.' : 'Hotel events today: none.';
  })();
  const groupNote = (() => {
    if (S.members.length < 2) return '';
    const p = presence(S.flights, S.members, date);
    if (!p.split) return '';
    const nm = (a) => a.map((m) => m.name || memName(m.uid)).join(', ');
    return `Group on this day (the group is split by flights): present: ${nm(p.present) || 'nobody'}${p.leaving.length ? `; LEAVING today by plane: ${nm(p.leaving)}` : ''}. Plan for the people who are present; fewer people may mean a smaller car/table.`;
  })();
  const known = [...S.stops, ...S.places].map((x) => x.name).filter(Boolean);
  const n = dayNumber(S.trip.startDate, date);
  const prompt = `You are an expert local trip planner. Build the best itinerary for ONE day of a group/family trip.
Trip: "${S.trip.name}"${(S.trip.countries || []).length ? ', countries: ' + S.trip.countries.join(', ') : ''}. Date: ${fmtDMY(date)}${n ? ' (day ' + n + ')' : ''}.
Write every text value in ${{ he: 'Hebrew', ru: 'Russian', en: 'English' }[S.lang] || 'English'}.
Hotel where the day starts: ${hm ? line(hm) : 'unknown'}. Hotel where the night is spent: ${he ? line(he) : 'unknown'}.
${hotelNote}
${groupNote}
Flights that day: ${fl.join('; ') || 'none'}.
Existing stops for this day (MUST all appear in the plan; keep a stop's time if it has one):
${dayStops.map((x) => `- ref stop:${x.id} | ${line(x, ` | time ${hhmm(x.time) || 'not set'}`)}`).join('\n') || '- none'}
Saved places not yet in the route (use them when they fit this day):
${free.map((x) => `- ref place:${x.id} | ${x.type} | ${line(x)}`).join('\n') || '- none'}
Already visited (done: never include or suggest again): ${[...doneNames, ...S.places.filter(seen).map((p) => p.name)].filter((v, i, a) => a.indexOf(v) === i).join('; ') || 'nothing'}.
Already known to the group (do NOT suggest again): ${known.join('; ') || 'nothing'}.
Traveler preferences: ${v.prefs || 'none given'}.
Rules:
1. Plan a RELAXED, enjoyable day, never rushed. At most 5-6 main items plus meals; leave 15-30 min buffers, a rest or play break for children, and finish by about 20:00-21:00. Total driving ideally under 2.5 hours. If the existing stops already fill the day, add nothing new.
2. Order the day sensibly, minimizing driving. Estimate realistic road travel time between consecutive items from coordinates/addresses (that country's roads, winter conditions if relevant), starting from the hotel/airport, and put it in travelMinFromPrev. Group nearby items together.
3. Hotels: start from the morning hotel and end at the night hotel. On check-out day plan the checkout and luggage; on check-in day leave time to arrive, drop luggage and rest. Respect flights (airport transfer plus 2-3 hours before departure, rest after arrival).
4. Meals are mandatory: include a lunch slot (about 12:30-14:00, 60-75 min) and a dinner slot (about 18:30-20:00, 75-90 min) as items of type restaurant, placed near where the group will be at that time. Prefer saved restaurants (ref place:ID) that fit. If no saved restaurant is suitable or near enough, use web search to find a real, well-reviewed one and mark it ref "new".
5. Verify with web search that every suggested NEW place exists and is open at the planned time and weekday (winter hours, closed days, last entry). Move or replace anything that would be closed. Mention hours in "why".
6. If the day has free time, add 2-4 well-reviewed places really near the base, only things that can be enjoyed calmly; skip the rest. Mark them ref "new".
7. Never invent places; if unsure a place exists, leave it out.
Reply with ONLY this JSON, no other text:
{"summary":"1-2 sentences","plan":[{"ref":"stop:ID | place:ID | new","name":"","time":"HH:MM","durationMin":60,"travelMinFromPrev":15,"address":"","city":"","type":"restaurant|attraction","why":"short reason"}],"tips":"short practical tips for the day"}`;
  const prog = progressDlg(['pg_collect', 'pg_ask', 'pg_web', 'pg_order']);
  let text;
  try { text = await askAI(prompt, S.lang, aiKey(), aiProvider(), { maxTokens: 3500, json: true, web: true }); }
  catch (e) { prog.stop(); toast(tr('error') + ': ' + e.message); return; }
  prog.stop();
  const plan = normalizePlan(extractJson(text), { stopIds: S.stops.map((x) => x.id), placeIds: S.places.map((x) => x.id) });
  if (!plan.items.length) { showText(tr('build_day'), text || tr('plan_failed'), false); return; }
  const nm = (i) => i.name || (i.kind === 'stop' ? S.stops.find((x) => x.id === i.id)?.name : S.places.find((x) => x.id === i.id)?.name) || '';
  const rows = plan.items.map((i, n) => `<label class="prow"><input type="checkbox" class="planpick" data-i="${n}" checked>
    <div class="ptime" dir="ltr">${i.time}</div>
    <div class="pbody"><div class="ptitle">${esc(nm(i))}${i.kind === 'new' ? ` <span class="chip">✨ ${tr('plan_new')}</span>` : i.kind === 'place' ? ` <span class="chip">＋ ${tr('plan_from_saved')}</span>` : ''}</div>
      ${i.travelMin || i.durationMin ? `<div class="pmeta">${i.travelMin ? `🚗 ${i.travelMin} ${tr('min_short')}` : ''}${i.durationMin ? ` &nbsp; ⏱ ${i.durationMin} ${tr('min_short')}` : ''}</div>` : ''}
      ${i.why ? `<div class="pwhy">${esc(i.why)}</div>` : ''}${i.kind === 'new' && (i.address || i.city) ? `<div class="pmeta">📍 ${esc([i.address, i.city].filter(Boolean).join(', '))}</div>` : ''}</div></label>`).join('');
  showHtml(`<div class="plan"><h3>🧭 ${esc(fmtDMY(date))}</h3>${plan.summary ? `<p>${esc(plan.summary)}</p>` : ''}
    <div class="ptools"><span class="muted">${tr('plan_pick_hint')}</span><span><button type="button" class="btn sm sec" id="planall">${tr('plan_all')}</button> <button type="button" class="btn sm sec" id="plannone">${tr('plan_clear')}</button></span></div>
    ${rows}${plan.tips ? `<p class="muted">💡 ${esc(plan.tips)}</p>` : ''}
    <div class="pbar"><button type="button" class="btn" id="planapply"></button></div></div>`);
  const picks = () => [...document.querySelectorAll('.planpick')];
  const upd = () => { const n = picks().filter((c) => c.checked).length; $('#planapply').textContent = `${tr('plan_apply')} (${n}/${plan.items.length})`; $('#planapply').disabled = !n; };
  picks().forEach((c) => c.addEventListener('change', upd));
  $('#planall').onclick = () => { picks().forEach((c) => { c.checked = true; }); upd(); };
  $('#plannone').onclick = () => { picks().forEach((c) => { c.checked = false; }); upd(); };
  upd();
  $('#planapply').onclick = () => {
    const keep = new Set([...document.querySelectorAll('.planpick:checked')].map((c) => Number(c.dataset.i)));
    if (!keep.size) { toast(tr('plan_none')); return; }
    applyPlan(date, { ...plan, items: plan.items.filter((_, n) => keep.has(n)) });
  };
}
async function applyPlan(date, plan) {
  const d = $('#dlg'); if (d.open) { d.onclose = null; d.close(); }
  toast(tr('loading'));
  let order = S.stops.reduce((m, x) => Math.max(m, x.order || 0), 0);
  try {
    for (const i of plan.items) {
      if (i.kind === 'stop') {
        const st = S.stops.find((x) => x.id === i.id);
        if (st && (st.time !== i.time || st.date !== date)) await patchLinked('stops', st.id, { time: i.time, date, order: ++order });
      } else if (i.kind === 'place') {
        const p = S.places.find((x) => x.id === i.id);
        if (p) await saveItem('stops', null, { name: p.name, address: p.address || '', city: p.city || '', country: p.country || '', phone: p.phone || '', url: p.url || '', photo: p.photo || '', date, time: i.time, notes: p.notes || '', lat: coords(p) ? coords(p)[0] : '', lon: coords(p) ? coords(p)[1] : '', placeId: p.id, gplace: p.gplace || '' });
      } else {
        const country = (S.trip.countries || [])[0] || '';
        const pid = await saveItem('places', null, { name: i.name, address: i.address, city: i.city, country, type: i.type });
        await saveItem('stops', null, { name: i.name, address: i.address, city: i.city, country, date, time: i.time, notes: i.why, lat: '', lon: '', ...(pid ? { placeId: pid } : {}) });
      }
    }
    toast(tr('plan_applied'));
  } catch { toast(tr('error')); }
}
/* ---------- route map ---------- */
const AIR_RE = /airport|аэропорт|נמל|שדה/i;
function mapBlock(extra = '') {
  const days = mapDays(S.stops, S.flights);
  if (!S.stops.some(coords) && !S.flights.length) return '';
  if (S.mapDay !== 'all' && !days.includes(S.mapDay)) S.mapDay = 'all';
  const cur = S.mapDay === 'all' ? tr('whole_trip') : dayLabel(S.mapDay);
  const items = [['all', tr('whole_trip')]].concat(days.map((d) => [d, dayLabel(d)]));
  const menu = items.map(([d, l]) => `<button type="button" data-act="pickDay" data-v="${d}" class="${S.mapDay === d ? 'on' : ''}">${esc(l)}</button>`).join('');
  return `<div class="mapwrap"><div class="mapbar"><button type="button" id="daybtn" class="daybtn" data-act="dayMenu" aria-label="${tr('route')}"><span>${esc(cur)}</span><em>▾</em></button>${X.peopleBtn()}${extra}<span id="gmaps" class="gmlinks" hidden></span></div><div id="gpeople" class="gmlinks gpeople"></div><div id="daymenu" class="daymenu" hidden>${menu}</div><div id="mapsum" class="muted"></div><div id="map"></div><div id="legend"></div></div>`;
}
async function airportPos(q) {
  await loadAirports();
  const known = airportInfo(q);
  if (known) return [known[4], known[5]];
  let c; try { c = JSON.parse(localStorage.getItem('geo.air4') || '{}'); } catch { c = {}; }
  const key = String(q).trim().toLowerCase();
  if (c[key]) return c[key];
  const g = await geocodeAirport(q);
  if (!g) return null;
  c[key] = [g.lat, g.lon];
  try { localStorage.setItem('geo.air4', JSON.stringify(c)); } catch { /* ignore */ }
  return c[key];
}
// Items saved before they were geocoded get a position on demand (cached on this device; Nominatim allows ~1 request/second).
async function lazyPos(it) {
  const c0 = coords(it);
  if (c0) return c0;
  const key = [it.address || it.name, it.city, it.country].filter(Boolean).join(', ').toLowerCase();
  if (!key) return null;
  let c; try { c = JSON.parse(localStorage.getItem('geo.items2') || '{}'); } catch { c = {}; }
  if (c[key]) return c[key];
  const g = await geocodeItem(it, 'en');
  if (!g) return null; // failures are not cached, so fixing the address works at once
  c[key] = [g.lat, g.lon];
  try { localStorage.setItem('geo.items2', JSON.stringify(c)); } catch { /* ignore */ }
  return c[key];
}
const routeCache = new Map();
async function roadRoute(pts) {
  if (pts.length < 2 || pts.length > 60) return null;
  const key = pts.map((p) => p.join(',')).join(';');
  if (routeCache.has(key)) return routeCache.get(key);
  let r = null;
  try {
    const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${pts.map((p) => p[1] + ',' + p[0]).join(';')}?overview=false&steps=true&geometries=geojson`);
    const j = await res.json();
    if (j.code === 'Ok') r = j.routes[0].legs.map((l) => ({ dist: l.distance, dur: l.duration, line: l.steps.flatMap((st) => st.geometry.coordinates).map(([x, y]) => [y, x]) }));
  } catch { /* offline or service down: straight lines are used */ }
  routeCache.set(key, r);
  return r;
}
const fmtDur = (sec) => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} ${tr('hours_short')}` : `${m} ${tr('min_short')}`; };
function openPoint(w) {
  if (w.type === 'hotel') showHtml(itemCard('places', w.place));
  else if (w.type === 'stop') showHtml(itemCard('stops', w.stop, w.n - 1));
  else showHtml(flightCard(w.flight));
}
const TYPE_ICON = { restaurant: '🍽', attraction: '🎯', hotel: '🏨' };
// Saved places that are not (yet) route stops: small markers; tapping one opens its card, where a guide can add it to the route.
async function addPlaceMarkers(tok, wps) {
  const inRoute = new Set(wps.filter((w) => w.type === 'hotel').map((w) => w.place.id));
  S.stops.forEach((x) => { if (x.placeId) inRoute.add(x.placeId); });
  for (const p of S.places.filter((x) => !inRoute.has(x.id))) {
    const c = await lazyPos(p);
    if (tok !== S.mapTok || !S.map) return;
    if (!c) continue;
    L.marker(c, { icon: L.divIcon({ className: '', html: `<span class="pin place">${TYPE_ICON[p.type] || '📍'}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] }), title: p.name, zIndexOffset: -500 })
      .addTo(S.map).on('click', () => openPoint({ type: 'hotel', place: p })).bindTooltip(esc(p.name));
  }
}
async function initMap() {
  const tok = ++S.mapTok;
  const el = $('#map');
  if (S.ro) { S.ro.disconnect(); S.ro = null; }
  if (S.map) { S.map.remove(); S.map = null; }
  if (!el || typeof L === 'undefined') return;
  const sum = $('#mapsum'), legend = $('#legend'), gm = $('#gmaps');
  if (sum) sum.textContent = '…';
  const stops = [];
  for (const s of S.stops) {
    const c = await lazyPos(s);
    if (tok !== S.mapTok) return;
    stops.push(c ? { ...s, lat: c[0], lon: c[1] } : s);
  }
  const hotels = S.places.filter((p) => p.type === 'hotel').sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
  const hotelsPos = [];
  for (const h of hotels) {
    const c = await lazyPos(h);
    if (tok !== S.mapTok) return;
    if (c) hotelsPos.push({ ...h, lat: c[0], lon: c[1] });
  }
  const place = async (list) => {
    for (const w of list) {
      if (w.type === 'airport') w.pos = await airportPos(w.query);
      else if (w.type === 'hotel') w.pos = coords(w.place);
      else w.pos = coords(w.stop);
      if (tok !== S.mapTok) return false;
    }
    return true;
  };
  const wps = routeWaypoints(stops, S.flights, S.mapDay, hotelsPos);
  if (!(await place(wps))) return;
  let pts = wps.filter((w) => w.pos), fallback = false;
  // A day with nothing located yet still shows the map (whole trip) instead of hiding it.
  if (!pts.length && S.mapDay !== 'all') {
    const allW = routeWaypoints(stops, S.flights, 'all', hotelsPos);
    if (!(await place(allW))) return;
    pts = allW.filter((w) => w.pos); fallback = pts.length > 0;
  }
  const missing = wps.filter((w) => !w.pos && w.type === 'airport').map((w) => '✈ ' + w.query)
    .concat(S.stops.filter((x) => (S.mapDay === 'all' || x.date === S.mapDay) && !stops.some((y) => y.id === x.id && coords(y))).map((x) => x.name));
  const dayStops = S.stops.filter((x) => S.mapDay === 'all' || x.date === S.mapDay);
  const paintGm = (links) => { if (gm) { gm.innerHTML = links.map((u, i) => `<a class="btn sm sec" target="_blank" rel="noopener" href="${u}">GMAP${links.length > 1 ? ` ${i + 1}/${links.length}` : ''} ↗</a>`).join(' '); gm.hidden = !links.length; } };
  if (!pts.length) { el.style.display = 'none'; if (sum) sum.textContent = tr('map_empty'); paintGm(gmapsTextLinks(dayStops)); return; }
  el.style.display = '';
  const dates = mapDays(S.stops, S.flights);
  const colorOf = (w) => (S.mapDay !== 'all' ? DAY_COLORS[0] : w.date ? DAY_COLORS[Math.max(0, dates.indexOf(w.date)) % DAY_COLORS.length] : '#6b7280');
  S.map = L.map(el, { scrollWheelZoom: false });
  // Several base maps (no API keys). Esri streets label places in English; OSM shows the most objects (local-language names).
  const esri = (svc) => `https://server.arcgisonline.com/ArcGIS/rest/services/${svc}/MapServer/tile/{z}/{y}/{x}`;
  let gOk = false;
  if (gKey() && !googleBad) {
    try { await loadGoogle(gKey()); gOk = !!(L.gridLayer?.googleMutant && window.google?.maps?.Map) && !googleBad; if (!gOk && !googleBad) toast(tr('gmaps_load_fail')); }
    catch { gOk = false; toast(tr('gmaps_load_fail')); }
  }
  if (tok !== S.mapTok) return;
  // Google Maps when a key works; otherwise the free Esri street map (English labels). Nothing else to choose.
  let gLayer = null;
  if (gOk) gLayer = L.gridLayer.googleMutant({ type: 'roadmap', maxZoom: 21 }).addTo(S.map);
  else L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles &copy; Esri' }).addTo(S.map);
  const ll = pts.map((w) => w.pos);
  const legs = await roadRoute(ll);
  if (tok !== S.mapTok) return;
  pts.forEach((w, i) => {
    if (i === 0) return;
    const prev = pts[i - 1];
    const color = w.type !== 'stop' ? colorOf(prev) : colorOf(w);
    const line = legs?.[i - 1]?.line || [prev.pos, w.pos];
    L.polyline(line, { color, weight: 5, opacity: 0.85, dashArray: legs ? null : '6 8' }).addTo(S.map);
  });
  pts.forEach((w) => {
    const c = colorOf(w);
    const html = w.type === 'airport' ? `<span class="pin air">✈</span>` : w.type === 'hotel' ? `<span class="pin hotel">🏨</span>` : w.stop.visited ? `<span class="pin done">✓</span>` : `<span class="pin" style="background:${c}">${w.n}</span>`;
    const name = w.type === 'airport' ? `✈ ${esc(airportLabel(w.query))}` : w.type === 'hotel' ? `🏨 ${esc(w.place.name)}` : esc(w.stop.name);
    L.marker(w.pos, { icon: L.divIcon({ className: '', html, iconSize: [30, 30], iconAnchor: [15, 15] }), title: w.type === 'airport' ? w.query : w.type === 'hotel' ? w.place.name : w.stop.name })
      .addTo(S.map).on('click', () => openPoint(w)).bindTooltip(name);
  });
  S.map.invalidateSize(); X.paintLocs();
  const spread = Math.max(...ll.map((p) => Math.abs(p[0] - ll[0][0]) + Math.abs(p[1] - ll[0][1])));
  if (spread < 0.0005) S.map.setView(ll[0], 15); else S.map.fitBounds(ll, { padding: [34, 34], maxZoom: 15 });
  // Google draws in its own hidden map: whenever our container changes size it must be told, or its tiles slide away from our pins.
  const sync = () => {
    if (!S.map) return;
    S.map.invalidateSize();
    try { if (gLayer?._mutant && window.google?.maps) { google.maps.event.trigger(gLayer._mutant, 'resize'); gLayer._update(); } } catch { /* ignore */ }
  };
  if (gLayer) {
    sync(); [150, 600, 1500].forEach((t) => setTimeout(sync, t));
    gLayer.once('spawned', () => setTimeout(sync, 80));
    if (window.ResizeObserver) { S.ro = new ResizeObserver(sync); S.ro.observe(el); }
  }
  addPlaceMarkers(tok, wps);
  if (legs) {
    const km = legs.reduce((a, l) => a + l.dist, 0) / 1000, dur = legs.reduce((a, l) => a + l.dur, 0);
    if (sum) sum.textContent = `🚗 ${km.toFixed(km < 10 ? 1 : 0)} ${tr('km')} · ${fmtDur(dur)} · ${pts.length} ${tr('points')}`;
  } else if (sum) sum.textContent = pts.length < 2 ? tr('map_need_two') : `${pts.length} ${tr('points')}`;
  if (sum && fallback) sum.textContent = '⚠ ' + tr('day_no_points');
  if (sum && missing.length) sum.textContent += ` · ⚠ ${tr('airport_unknown')}: ${missing.join(', ')}`;
  const gHint = !gKey() ? `<div class="muted" style="width:100%">${tr('gmaps_none')}</div>` : '';
  if (legend) legend.innerHTML = gHint;
  if (gm) {
    const links = fallback ? gmapsTextLinks(dayStops) : gmapsLinks(ll);
    gm.innerHTML = links.map((u, i) => `<a class="btn sm sec" target="_blank" rel="noopener" href="${u}">GMAP${links.length > 1 ? ` ${i + 1}/${links.length}` : ''} ↗</a>`).join(' ');
    gm.hidden = !links.length;
  }
}
function draw() {
  applyLang();
  syncHistory(); trackDlg();
  const app = $('#app');
  const v = S.view;
  app.innerHTML = v === 'login' ? viewLogin() : v === 'home' ? viewHome() : v === 'trip' ? viewTrip() : v === 'settings' ? viewSettings() : `<p class="muted" style="text-align:center;margin-top:40vh">${tr('loading')}</p>`;
  if (v === 'trip') syncLinkedOnce();
  if (v === 'trip' && S.tab === 'route') initMap();
  paintSpeaking();
  X.ensureLive(); X.ensureWeather();
  if (v === 'home') loadCovers();
  $('#ver').textContent = 'v' + APP_VERSION;
}

/* ---------- own list for every <select>: native pickers ignore the text-size setting ---------- */
const modals = []; let skipPop = 0;
function pushModal(closer) { modals.push(closer); try { history.pushState({ modal: 1 }, ''); } catch { /* ignore */ } }
function modalDone(closer) { const i = modals.indexOf(closer); if (i < 0) return; modals.splice(i, 1); skipPop++; try { history.back(); } catch { skipPop--; } }
function openPicker(sel) {
  if (document.querySelector('.pickdlg')) return;
  const dlg = document.createElement('dialog'); dlg.className = 'pickdlg';
  const opts = [...sel.options];
  dlg.innerHTML = `<div class="plist">${opts.map((o, i) => `<button type="button" data-i="${i}" class="${o.selected ? 'on' : ''}" ${o.disabled ? 'disabled' : ''}>${esc(o.textContent)}</button>`).join('')}</div>`;
  document.body.appendChild(dlg);
  const closer = () => { try { dlg.close(); } catch { dlg.removeAttribute('open'); } dlg.remove(); };
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b) { sel.selectedIndex = Number(b.dataset.i); sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); }
    if (b || e.target === dlg) { closer(); modalDone(closer); }
  });
  try { dlg.showModal(); } catch { dlg.setAttribute('open', ''); }
  pushModal(closer);
  dlg.querySelector('.on')?.scrollIntoView({ block: 'center' });
}
let tMoved = false;
document.addEventListener('mousedown', (e) => { const el = e.target.closest?.('select'); if (el && !el.disabled && !el.multiple) { e.preventDefault(); openPicker(el); } }, true);
document.addEventListener('touchstart', () => { tMoved = false; }, { passive: true, capture: true });
document.addEventListener('touchmove', () => { tMoved = true; }, { passive: true, capture: true });
document.addEventListener('touchend', (e) => { const el = e.target.closest?.('select'); if (el && !el.disabled && !el.multiple && !tMoved) { e.preventDefault(); openPicker(el); } }, { passive: false, capture: true });

/* ---------- phone Back button: go to the previous screen instead of leaving the app ---------- */
let lastNav = null, dlgOpen = false;
const navKey = () => `${S.view}|${S.tripId || ''}|${S.view === 'trip' ? S.tab : ''}`;
function syncHistory() {
  if (S.view === 'loading' || S.view === 'login') { lastNav = null; return; }
  const k = navKey(), st = { v: S.view, id: S.tripId, tab: S.tab, k };
  try { if (lastNav === null) history.replaceState(st, ''); else if (k !== lastNav) history.pushState(st, ''); } catch { /* ignore */ }
  lastNav = k;
}
function trackDlg() {
  const d = $('#dlg');
  if (dlgOpen || !d.open) return;
  dlgOpen = true;
  const closer = () => { dlgOpen = false; try { d.close(); } catch { d.removeAttribute('open'); } };
  d._closer = closer; pushModal(closer);
}
$('#dlg').addEventListener('close', () => setTimeout(() => { const d = $('#dlg'); if (!d.open && dlgOpen) { dlgOpen = false; modalDone(d._closer); } }, 0));
addEventListener('popstate', (e) => {
  if (skipPop > 0) { skipPop--; return; }
  if (modals.length) { modals.pop()(); return; }
  const st = e.state; if (!st || !st.v) return;
  lastNav = st.k;
  if (st.v === 'trip') { if (S.tripId !== st.id) openTrip(st.id); S.view = 'trip'; S.tab = st.tab; render(); }
  else if (st.v === 'home') { if (S.view !== 'home') goHome(); }
  else if (st.v === 'settings') { S.view = 'settings'; render(); }
});

const X = createExtras({ S, db, FV, tr, esc, toast, showHtml, openForm, render, uid, isGuide, myRole, coords, fmtDate, loadAirports });

/* ---------- events ---------- */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, id, kind, v, uid: u, role } = el.dataset;
  if (['listen', 'explain', 'briefing', 'snapListen'].includes(act)) unlockSpeech();
  if (el.tagName === 'A' && act === 'lang') e.preventDefault();
  const run = {
    ...X.acts,
    login: signIn,
    logout: () => { leaveTrip(); auth.signOut(); },
    lang: () => { S.lang = v; localStorage.setItem('lang', v); render(); },
    open: () => openTrip(id),
    home: goHome,
    newTrip: createTrip, joinForm, editTrip, briefing, askAI: askTripAI, invite: createInvite,
    settings: () => { S.prev = S.view; S.view = 'settings'; render(); },
    back: () => { S.view = S.prev === 'trip' && S.tripId ? 'trip' : 'home'; render(); },
    tab: () => { const d = $('#dlg'); if (d.open) { d.onclose = null; try { d.close(); } catch { d.removeAttribute('open'); } } S.tab = v; render(); },
    moreMenu: () => showHtml(`<h3>${tr('more')}</h3><div class="moregrid">${TABS.filter((x) => !NAV_MAIN.includes(x)).map((x) => `<button type="button" class="btn sec" data-act="tab" data-v="${x}"><i>${TAB_ICON[x]}</i> ${tr(x)}</button>`).join('')}<button type="button" class="btn sec" data-act="openConverter"><i>💱</i> ${tr('converter')}</button><button type="button" class="btn sec" data-act="openOffline"><i>📥</i> ${tr('offline_title')}</button></div>`),
    pickDay: () => { S.mapDay = v; render(); },
    dayMenu: () => { const m = $('#daymenu'); if (m) m.toggleAttribute('hidden'); },
    testAlt: () => { unlockSpeech(); const l = altVoiceLang(); if (!l || !speak('Hello. This is a voice test.', l, null, () => toast(tr('no_voice')))) toast(tr('no_voice')); },
    snap: snapPlace, snapListen: async () => { if (snapRes && !(await speakSmart(snapRes.name + '. ' + snapRes.notes, null))) toast(tr('no_voice')); }, snapAdd: () => snapAdd(el),
    gsearch: gSearch, gadd: () => gAdd(Number(el.dataset.i), el), gopen: googleSearch,
    add: () => addItem(kind), edit: () => editItem(kind, id), del: () => delItem(kind, id),
    forceUpdate: async () => {
      toast(tr('loading'));
      try {
        // 1) drop the app's own cache and worker, 2) re-download every app file past the browser's HTTP cache, 3) reload
        (await navigator.serviceWorker?.getRegistrations?.() || []).forEach((r) => r.unregister());
        (await caches.keys()).forEach((k) => caches.delete(k));
        const sw = await (await fetch('sw.js', { cache: 'reload' })).text();
        const files = [...new Set([...sw.matchAll(/'((?:js\/[^']+|index\.html|manifest\.json))'/g)].map((m) => m[1]).concat(['index.html', 'sw.js']))];
        await Promise.all(files.map((f) => fetch(f, { cache: 'reload' }).catch(() => null)));
      } catch { /* reload anyway */ }
      location.reload();
    },
    toggleList: () => { const ids = (TYPE_OF_TAB[S.tab] ? S.places.filter((p) => p.type === TYPE_OF_TAB[S.tab]) : S.contacts).map((x) => x.id); if (ids.some((i) => !S.closedItems.has(i))) ids.forEach((i) => S.closedItems.add(i)); else ids.forEach((i) => S.closedItems.delete(i)); render(); },
    toggleAll: () => { if (S.openStops.size) S.openStops.clear(); else S.stops.forEach((x) => S.openStops.add(x.id)); render(); },
    visit: () => toggleVisited(kind, id), buildDay, up: () => moveStop(id, -1), down: () => moveStop(id, 1),
    photo: () => refreshPhoto(kind, id), docs: () => openDocs(el.dataset.att || (kind === 'trip' ? 'trip' : attKey(kind, id))), viewDoc: () => viewDoc(id), docOpen: () => docAction('open', id), docDownload: () => docAction('download', id), docShare: () => docAction('share', id), delDoc: () => removeDoc(id),
    leaveTrip: leaveThisTrip, delTrip: () => deleteTrip(), 
    contactMenu: () => contactMenu(kind, id),
    explain: () => explain(kind, id), listen: () => listen(kind, id), toRoute: () => addToRoute(id),
    cover: () => coverDialog(id), coverFor: () => coverDialog(id),
    role: () => setRole(u, role), rmMember: () => removeMember(u),
    testGKey,
    voiceTone: () => { localStorage.setItem('tts.pitch', v); render(); setTimeout(() => { stopSpeaking(); speak(tr('voice_sample'), ttsLang(S.lang)); }, 80); },
    fontSize: () => { localStorage.setItem('fontSize', v); applyFont(); render(); },
    testVoice: () => { unlockSpeech(); stopSpeaking(); if (!speak(tr('voice_sample'), ttsLang(S.lang), null, (c) => toast(tr('no_voice') + ' [' + c + ']' + (/synthesis|unavailable/.test(c || '') ? '. ' + tr('voice_fix') : '')), (n) => toast('🔊 ' + n + ' — ' + tr('voice_playing')))) toast(tr('no_voice')); },
    testKey: () => runAI('Say hello in one short sentence.', tr('test_key'), false),
  }[act];
  if (run) run(el.dataset);
});
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (d.classList?.contains('sc') && d.dataset.closable) { if (d.open) S.closedItems.delete(d.dataset.key); else S.closedItems.add(d.dataset.key); }
  else if (d.classList?.contains('sc')) { if (d.open) S.openStops.add(d.dataset.key); else S.openStops.delete(d.dataset.key); }
  else if (d.classList?.contains('dg')) { if (d.open) S.closedDays.delete(d.dataset.day); else S.closedDays.add(d.dataset.day); }
}, true);
document.addEventListener('input', (e) => { if (e.target.dataset?.set === 'gkey') saveGKey(e.target.value); });
document.addEventListener('change', (e) => {
  if (e.target.dataset?.map === 'day') { S.mapDay = e.target.value; initMap(); return; }
  const k = e.target.dataset?.set;
  if (!k) return;
  if (k === 'lang') { S.lang = e.target.value; localStorage.setItem('lang', S.lang); render(); }
  if (k === 'sort') { S.sort = e.target.value; localStorage.setItem('tripSort', S.sort); render(); }
  if (k === 'voice') { const b = ttsLang(S.lang).split('-')[0]; if (e.target.value) localStorage.setItem('tts.voice.' + b, e.target.value); else localStorage.removeItem('tts.voice.' + b); stopSpeaking(); speak(tr('voice_sample'), ttsLang(S.lang)); }
  if (k === 'provider') localStorage.setItem('ai.provider', e.target.value);
  if (k === 'key') localStorage.setItem('ai.key', e.target.value.trim());
  if (k === 'gkey') saveGKey(e.target.value);
});
document.addEventListener('error', (e) => { if (e.target.classList?.contains('photo') || e.target.classList?.contains('cover')) e.target.style.display = 'none'; }, true);
addEventListener('online', render); addEventListener('offline', render);
if ('speechSynthesis' in window) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => { if (S.view === 'settings') render(); }; }
applyFont();
applyLang(); render();
