const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateCode(rand = Math.random) {
  let s = '';
  for (let i = 0; i < 8; i++) s += CHARS[Math.floor(rand() * CHARS.length)];
  return s;
}

const toDate = (v) => (v && typeof v.toDate === 'function' ? v.toDate() : new Date(v));

export function isInviteUsable(invite, now = new Date()) {
  if (!invite) return { ok: false, reason: 'missing' };
  if (invite.usedBy) return { ok: false, reason: 'used' };
  if (toDate(invite.expiresAt) <= now) return { ok: false, reason: 'expired' };
  return { ok: true };
}

export function canDemote(members, uid) {
  const target = members.find((m) => m.uid === uid);
  if (!target || target.role !== 'guide') return true;
  return members.filter((m) => m.role === 'guide').length > 1;
}

export function parseJoinCode(input) {
  if (!input) return null;
  const m = String(input).match(/[?&]join=([A-Za-z0-9]+)/);
  const raw = (m ? m[1] : String(input)).trim().toUpperCase();
  return raw || null;
}

export const INVITE_TTL_MS = 7 * 24 * 3600 * 1000;

// Route ordering: by date, then time, then manual order. Undated stops go last.
export function sortStops(stops) {
  return [...stops].sort((a, b) =>
    (a.date || '9999-99-99').localeCompare(b.date || '9999-99-99') ||
    (a.time || '99:99').localeCompare(b.time || '99:99') ||
    (a.order || 0) - (b.order || 0));
}
export function groupByDay(stops) {
  const out = [];
  for (const s of sortStops(stops)) {
    const date = s.date || null;
    let g = out[out.length - 1];
    if (!g || g.date !== date) { g = { date, items: [] }; out.push(g); }
    g.items.push(s);
  }
  return out;
}
export function dayNumber(start, date) {
  if (!start || !date) return null;
  const n = Math.round((Date.parse(date) - Date.parse(start)) / 86400000) + 1;
  return n >= 1 ? n : null;
}

// Only plain web links are ever rendered as <a href>. Returns a normalised URL or null.
export function safeUrl(u) {
  const s = String(u || '').trim();
  if (!s) return null;
  let candidate;
  if (/^https?:\/\//i.test(s)) candidate = s;
  else if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s)) return null;
  else candidate = 'https://' + s;
  try { const x = new URL(candidate); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : null; } catch { return null; }
}
// Photo search guard: a found page/file title must share a significant word with the place name.
export function matchesTitle(name, title) {
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const tok = (s) => norm(s).match(/[\p{L}\p{N}]{4,}/gu) || [];
  const t = new Set(tok(title));
  return tok(name).some((w) => t.has(w));
}
export const canViewDoc = (doc, uid, role) => role === 'guide' || doc.ownerUid === uid;
export const docsFor = (docs, attachedTo) => docs.filter((d) => d.attachedTo === attachedTo);
export function formatSize(b) { return b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b >= 1024 ? Math.round(b / 1024) + ' KB' : b + ' B'; }
export const MAX_FILE_BYTES = 700 * 1024;

// A phone field may hold several numbers: one per line (or separated by , or ;), optional "Label: number".
export function parsePhones(value) {
  return String(value || '').split(/[\n;,]+/).map((x) => x.trim()).filter(Boolean).map((line) => {
    const i = line.indexOf(':');
    const label = i > 0 ? line.slice(0, i).trim() : '';
    const number = (i > 0 ? line.slice(i + 1) : line).trim();
    return { label, number };
  }).filter((p) => /\d/.test(p.number));
}
// Digits for messengers: +/00 prefix = international; a leading 0 is assumed Israeli (972).
export function intlDigits(n) {
  const raw = String(n).trim();
  let d = raw.replace(/\D/g, '');
  if (raw.startsWith('+')) return d;
  if (d.startsWith('00')) return d.slice(2);
  if (d.startsWith('0')) return '972' + d.slice(1);
  return d;
}
export const waHref = (n) => 'https://wa.me/' + intlDigits(n);
export const tgHref = (n) => 'https://t.me/+' + intlDigits(n);
export const telHref = (n) => 'tel:' + String(n).replace(/[^\d+*#]/g, '');

// Text for the voice briefing: drop markdown, links, emoji and symbols so the voice reads it like a guide.
export function cleanForSpeech(text) {
  const lines = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .split(/\n+/)
    .map((l) => l.replace(/^\s{0,3}#{1,6}\s*/, '').replace(/^\s*[-*•+]\s+/, '').replace(/^\s*>\s?/, '')
      .replace(/[*_~`#>|]+/g, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return lines.map((l) => (/[.!?:;,…]$/.test(l) ? l : l + '.')).join(' ');
}

// [lat, lon] of a stop, or null. (An empty string is NOT a coordinate.)
export function coords(s) {
  if (!s || s.lat === '' || s.lon === '' || s.lat == null || s.lon == null) return null;
  const la = Number(s.lat), lo = Number(s.lon);
  return Number.isFinite(la) && Number.isFinite(lo) ? [la, lo] : null;
}

export const DAY_COLORS = ['#0e7c86', '#e4572e', '#7b4bd1', '#2e9e4f', '#d6a100', '#c43d8b', '#3b6fd4', '#8a5a2b'];

// Days that appear on the map: stop dates plus the arrival / return-flight days.
export function mapDays(stops, flights) {
  const set = new Set(stops.map((s) => s.date).filter(Boolean));
  const a = arrivalFlight(flights), r = returnFlight(flights);
  if (a?.arriveAt) set.add(a.arriveAt.slice(0, 10));
  if (r?.departAt) set.add(r.departAt.slice(0, 10));
  (flights || []).forEach((f) => { const d = (f.direction === 'return' ? f.departAt : f.direction === 'outbound' ? f.arriveAt : '') || ''; if (d) set.add(d.slice(0, 10)); });
  return [...set].sort();
}
// Last outbound flight (its destination airport is where the trip starts); first return flight (its origin is where it ends).
export const arrivalFlight = (flights) => [...(flights || [])].filter((f) => f.direction === 'outbound' && f.to)
  .sort((x, y) => (x.arriveAt || '').localeCompare(y.arriveAt || '')).pop() || null;
export const returnFlight = (flights) => [...(flights || [])].filter((f) => f.direction === 'return' && f.from)
  .sort((x, y) => (x.departAt || '9').localeCompare(y.departAt || '9'))[0] || null;

// Flights can be limited to some travelers (`who` = comma-separated uids; empty = everyone).
export const whoList = (f) => String(f?.who || '').split(',').map((x) => x.trim()).filter(Boolean);
// A member's own flights: those naming them; otherwise the "everyone" flights.
function ownFlights(flights, uid, dir) {
  const all = (flights || []).filter((f) => f.direction === dir);
  const named = all.filter((f) => whoList(f).includes(uid));
  return named.length ? named : all.filter((f) => !whoList(f).length);
}
// [first arrival date, first departure date] for one traveler; '' when unknown.
export function memberWindow(flights, uid) {
  const inn = ownFlights(flights, uid, 'outbound').map((f) => (f.arriveAt || '').slice(0, 10)).filter(Boolean).sort();
  const out = ownFlights(flights, uid, 'return').map((f) => (f.departAt || '').slice(0, 10)).filter(Boolean).sort();
  return { from: inn[0] || '', to: out[0] || '' };
}
// The trip lasts until the last return flight leaves.
export const lastDeparture = (flights) => (flights || []).filter((f) => f.direction === 'return' && f.departAt).map((f) => f.departAt.slice(0, 10)).sort().pop() || '';
// Who is in the country on `date`, who leaves that day, and whether the group is split at all.
export function presence(flights, members, date) {
  const win = (members || []).map((m) => ({ m, ...memberWindow(flights, m.uid) }));
  const present = win.filter((w) => (!w.from || w.from <= date) && (!w.to || date <= w.to));
  const leaving = win.filter((w) => w.to === date);
  const staying = present.filter((w) => !w.to || w.to > date);
  const split = new Set(win.map((w) => w.to).filter(Boolean)).size > 1 || new Set(win.map((w) => w.from).filter(Boolean)).size > 1;
  return { present: present.map((w) => w.m), leaving: leaving.map((w) => w.m), staying: staying.map((w) => w.m), split, all: (members || []).length };
}

// Which hotel hosts a given day. Hotels carry checkIn/checkOut (YYYY-MM-DD); undated hotels are the fallback.
// 'morning' = where the day starts (slept there last night), 'evening' = where the night is spent.
export function hotelFor(hotels, date, part) {
  const list = hotels || [];
  const dated = list.find((h) => h.checkIn && h.checkOut && date &&
    (part === 'morning' ? h.checkIn < date && date <= h.checkOut : h.checkIn <= date && date < h.checkOut));
  return dated || list.find((h) => !h.checkIn || !h.checkOut) || (date ? null : list[0] || null);
}

// Ordered waypoints for a day ('all' = whole trip): arrival airport -> hotel -> stops -> hotel (per day, by stay dates) -> departure airport.
// `hotels` are hotel places that have coordinates.
export function routeWaypoints(stops, flights, day = 'all', hotels = []) {
  const fl = flights || [];
  const dayOf = (iso) => (iso ? iso.slice(0, 10) : null);
  // every flight counts: an arrival opens its day at the airport, a departure closes its day there (a drive to / from the airport)
  const arrivals = fl.filter((f) => f.direction !== 'return' && f.to && f.arriveAt).map((f) => ({ f, d: dayOf(f.arriveAt), q: f.to }));
  const departures = fl.filter((f) => f.direction !== 'outbound' && f.from && f.departAt).map((f) => ({ f, d: dayOf(f.departAt), q: f.from }));
  const uniq = (list, d) => list.filter((x) => x.d === d).filter((x, i, arr) => arr.findIndex((y) => y.q === x.q) === i);
  const hs = (Array.isArray(hotels) ? hotels : hotels ? [hotels] : []).filter((h) => coords(h));
  const numbered = sortStops(stops).map((s, i) => ({ type: 'stop', stop: s, n: i + 1, date: s.date || null })).filter((w) => coords(w.stop));
  let days;
  if (day === 'all') {
    const set = new Set(numbered.map((w) => w.date).filter(Boolean));
    arrivals.concat(departures).forEach((x) => x.d && set.add(x.d));
    days = [...set].sort();
    if (numbered.some((w) => !w.date)) days.push(null);
  } else days = [day];
  const out = [];
  // A stop that IS this hotel (added to the route from the hotel card) already marks it: don't add a duplicate pin next to it.
  const isIt = (w, h) => !!w && ((w.type === 'hotel' && w.place.id === h.id) || (w.type === 'stop' && w.stop.placeId === h.id));
  const pushHotel = (h, next) => { if (h && !isIt(out[out.length - 1], h) && !isIt(next, h)) out.push({ type: 'hotel', place: h, date: null }); };
  for (const d of days) {
    const ds = numbered.filter((w) => w.date === d);
    const arr = d ? uniq(arrivals, d) : [], dep = d ? uniq(departures, d) : [];
    const isArr = arr.length > 0, isDep = dep.length > 0;
    const sameDay = (x) => x.f.direction === 'other' && dayOf(x.f.departAt) === d; // lands later the same day: it comes after the departure
    arr.filter((x) => !sameDay(x)).forEach((x) => out.push({ type: 'airport', flight: x.f, query: x.q, date: d }));
    if (ds.length || isArr || isDep) pushHotel(hotelFor(hs, d, isArr && !isDep ? 'evening' : 'morning'), ds[0]);
    out.push(...ds);
    if (ds.length && !isDep) pushHotel(hotelFor(hs, d, 'evening'));
    dep.forEach((x) => out.push({ type: 'airport', flight: x.f, query: x.q, date: d, ending: true }));
    arr.filter(sameDay).forEach((x) => out.push({ type: 'airport', flight: x.f, query: x.q, date: d, ending: true }));
  }
  return out;
}

// Trip ordering on the home screen: 'date' = by start date (undated last, newest-created first), 'alpha' = by first country A-Z, then name.
export function sortTrips(trips, mode, locale = 'en') {
  const ts = (x) => x.createdAt?.seconds || 0;
  const cmp = (a, b) => String(a).localeCompare(String(b), locale, { sensitivity: 'base' });
  return [...trips].sort((a, b) => {
    if (mode === 'alpha') {
      const ca = a.countries?.[0], cb = b.countries?.[0];
      if (!ca !== !cb) return ca ? -1 : 1;
      return (ca && cmp(ca, cb)) || cmp(a.name || '', b.name || '');
    }
    const da = a.startDate, db = b.startDate;
    if (!da !== !db) return da ? -1 : 1;
    return (da && da.localeCompare(db)) || ts(b) - ts(a);
  });
}

// Document attachments that belong to one card: the item itself plus the saved place it was created from.
export const attsFor = (kind, id, placeId) => [`${kind}:${id}`, ...(kind === 'stops' && placeId ? [`places:${placeId}`] : [])];
export const docsForMany = (docs, atts) => (docs || []).filter((d) => atts.includes(d.attachedTo));
export const fmtDMY = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
export const fmtDMYHM = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(v || ''); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : fmtDMY(v); };

// ---- AI day planner helpers ----
export function extractJson(text) {
  const s = String(text || '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const clip = (v, n = 200) => String(v ?? '').trim().slice(0, n);
const num = (v, max) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= 0 ? Math.min(x, max) : 0; };
// Accept only what the app can apply: known stop/place ids, valid HH:MM times, sane numbers. Everything else is dropped.
export function normalizePlan(raw, { stopIds = [], placeIds = [] } = {}) {
  const items = [], seen = new Set();
  for (const it of Array.isArray(raw?.plan) ? raw.plan : []) {
    if (!it || !TIME_RE.test(String(it.time || ''))) continue;
    const ref = clip(it.ref, 80);
    let kind = 'new', id = null;
    if (ref.startsWith('stop:') && stopIds.includes(ref.slice(5))) { kind = 'stop'; id = ref.slice(5); }
    else if (ref.startsWith('place:') && placeIds.includes(ref.slice(6))) { kind = 'place'; id = ref.slice(6); }
    else if (!clip(it.name)) continue;
    if (id) { if (seen.has(kind + id)) continue; seen.add(kind + id); }
    items.push({
      kind, id, name: clip(it.name), time: it.time, durationMin: num(it.durationMin, 600), travelMin: num(it.travelMinFromPrev ?? it.travelMin, 600),
      address: clip(it.address), city: clip(it.city), type: ['restaurant', 'attraction'].includes(it.type) ? it.type : 'attraction', why: clip(it.why, 300),
    });
    if (items.length >= 12) break;
  }
  items.sort((a, b) => a.time.localeCompare(b.time));
  return { summary: clip(raw?.summary, 500), tips: clip(raw?.tips, 500), items };
}

// Look an airport up in the bundled list by IATA code ("TBS", "Tbilisi (TBS)") or by city / name ("Tbilisi", "Ben Gurion").
// Real international airports win over small ones. Entries: [iata, name, city, country, lat, lon, large].
const plain = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\b(international|intl|airport|airfield|aeroporto|aeropuerto|aeroport)\b/g, ' ').replace(/\s+/g, ' ').trim();
export function findAirport(text, list) {
  const raw = String(text || '').trim();
  if (!raw || !Array.isArray(list)) return null;
  const upper = (raw.match(/\b[A-Z]{3}\b/g) || []).concat(/^[A-Za-z]{3}$/.test(raw) ? [raw.toUpperCase()] : []);
  for (const c of upper) { const hit = list.find((a) => a[0] === c); if (hit) return hit; }
  const n = plain(raw.replace(/\([^)]*\)/g, ' '));
  if (n.length < 3) return null;
  const rank = (a) => (/international/i.test(a[1]) ? 0 : 2) + (a[6] ? 0 : 1);
  const hits = list.filter((a) => plain(a[2]) === n || plain(a[1]).includes(n) || (plain(a[2]).length > 3 && n.includes(plain(a[2]))));
  return hits.sort((x, y) => rank(x) - rank(y))[0] || null;
}

// Speech engines (Chrome on Android especially) go silent on long texts: speak in short pieces at sentence ends.
export function splitSpeech(text, max = 160) {
  const out = [];
  for (const para of String(text || '').split(/\n+/)) {
    let cur = '';
    for (const s of para.split(/(?<=[.!?…:;])\s+/)) {
      if (cur && (cur + ' ' + s).length > max) { out.push(cur); cur = ''; }
      let rest = s;
      while (rest.length > max) { const cut = rest.lastIndexOf(' ', max); const at = cut > 40 ? cut : max; out.push((cur ? cur + ' ' : '') + rest.slice(0, at)); cur = ''; rest = rest.slice(at).trim(); }
      cur = cur ? cur + ' ' + rest : rest;
    }
    if (cur.trim()) out.push(cur.trim());
  }
  return out.filter((x) => x.trim());
}
