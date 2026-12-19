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
