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
