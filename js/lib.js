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
export const telHref = (n) => 'tel:' + String(n).replace(/[^\d+*#]/g, '');
