import test from 'node:test';
import assert from 'node:assert/strict';
import { t, dirFor, ttsLang } from '../js/i18n.js';
import { generateCode, isInviteUsable, canDemote, parseJoinCode } from '../js/lib.js';

test('i18n: hebrew save is non-empty and not the key', () => {
  assert.ok(t('he', 'save').length > 0);
  assert.notEqual(t('he', 'save'), 'save');
});
test('i18n: unknown key returns key', () => assert.equal(t('he', 'no_such_key'), 'no_such_key'));
test('i18n: dir and tts', () => {
  assert.equal(dirFor('he'), 'rtl');
  assert.equal(dirFor('ru'), 'ltr');
  assert.equal(ttsLang('ru'), 'ru-RU');
  assert.equal(ttsLang('he'), 'he-IL');
  assert.equal(ttsLang('en'), 'en-US');
});
test('i18n: every language has every key', () => {
  for (const k of Object.keys(t.dict.en)) {
    assert.ok(t.dict.he[k], 'he missing ' + k);
    assert.ok(t.dict.ru[k], 'ru missing ' + k);
  }
});

test('generateCode: 8 chars from allowed charset', () => {
  const c = generateCode();
  assert.match(c, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
});
test('isInviteUsable', () => {
  const now = new Date('2026-12-19T12:00:00Z');
  const ok = { usedBy: null, expiresAt: new Date('2026-12-25T00:00:00Z') };
  assert.deepEqual(isInviteUsable(ok, now), { ok: true });
  assert.deepEqual(isInviteUsable({ ...ok, usedBy: 'u1' }, now), { ok: false, reason: 'used' });
  assert.deepEqual(isInviteUsable({ ...ok, expiresAt: new Date('2026-12-01T00:00:00Z') }, now), { ok: false, reason: 'expired' });
  assert.deepEqual(isInviteUsable(null, now), { ok: false, reason: 'missing' });
});
test('canDemote: last guide cannot be demoted', () => {
  const members = [{ uid: 'a', role: 'guide' }, { uid: 'b', role: 'traveler' }];
  assert.equal(canDemote(members, 'a'), false);
  assert.equal(canDemote([...members, { uid: 'c', role: 'guide' }], 'a'), true);
  assert.equal(canDemote(members, 'b'), true);
});
test('parseJoinCode: from link or raw, normalised', () => {
  assert.equal(parseJoinCode('abcd2345'), 'ABCD2345');
  assert.equal(parseJoinCode('https://dimitryu.github.io/Tracking/?join=abcd2345'), 'ABCD2345');
  assert.equal(parseJoinCode('  '), null);
});
