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

import { sortStops, groupByDay, dayNumber } from '../js/lib.js';
test('sortStops: by date, then time, then order; undated last', () => {
  const s = [
    { id: 'a', date: '2026-07-02', time: '09:00', order: 1 },
    { id: 'b', order: 2 },
    { id: 'c', date: '2026-07-01', time: '15:00', order: 3 },
    { id: 'd', date: '2026-07-01', time: '09:30', order: 4 },
    { id: 'e', date: '2026-07-01', order: 5 },
  ];
  assert.deepEqual(sortStops(s).map((x) => x.id), ['d', 'c', 'e', 'a', 'b']);
});
test('groupByDay: groups consecutive dates, undated group has null date', () => {
  const g = groupByDay([{ id: 1, date: '2026-07-01' }, { id: 2, date: '2026-07-01' }, { id: 3 }]);
  assert.deepEqual(g.map((x) => [x.date, x.items.length]), [['2026-07-01', 2], [null, 1]]);
});
test('dayNumber: 1-based from trip start, null when unknown or before start', () => {
  assert.equal(dayNumber('2026-07-01', '2026-07-01'), 1);
  assert.equal(dayNumber('2026-07-01', '2026-07-04'), 4);
  assert.equal(dayNumber('2026-07-01', '2026-06-30'), null);
  assert.equal(dayNumber(null, '2026-07-04'), null);
});

import { safeUrl, matchesTitle, canViewDoc, docsFor, formatSize } from '../js/lib.js';
test('safeUrl: only http(s), adds https, rejects script schemes', () => {
  assert.equal(safeUrl('https://a.com/x?y=1'), 'https://a.com/x?y=1');
  assert.equal(safeUrl('a.com/menu'), 'https://a.com/menu');
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('data:text/html,hi'), null);
  assert.equal(safeUrl('  '), null);
  assert.equal(safeUrl('example.com:8080/p'), 'https://example.com:8080/p');
});
test('matchesTitle: needs a shared significant word', () => {
  assert.equal(matchesTitle('Colosseum Rome', 'Colosseum'), true);
  assert.equal(matchesTitle('Trattoria Mario', 'Colosseum'), false);
  assert.equal(matchesTitle('Hotel de Paris', 'Hôtel de Paris Monte-Carlo'), true);
});
test('canViewDoc: guide sees all, others only own', () => {
  const d = { ownerUid: 'u1' };
  assert.equal(canViewDoc(d, 'u1', 'traveler'), true);
  assert.equal(canViewDoc(d, 'u2', 'traveler'), false);
  assert.equal(canViewDoc(d, 'u2', 'guide'), true);
});
test('docsFor filters by attachment; formatSize', () => {
  const docs = [{ id: 1, attachedTo: 'places:p1' }, { id: 2, attachedTo: 'trip' }];
  assert.deepEqual(docsFor(docs, 'places:p1').map((d) => d.id), [1]);
  assert.equal(formatSize(2048), '2 KB');
  assert.equal(formatSize(500), '500 B');
});

import fs from 'node:fs';
import { APP_VERSION } from '../js/version.js';
test('service worker cache name matches app version', () => {
  assert.match(fs.readFileSync('sw.js', 'utf8'), new RegExp(`CACHE = 'trips-v${APP_VERSION.replace(/\./g, '\\.')}'`));
});

import { parsePhones, telHref } from '../js/lib.js';
test('parsePhones: lines/commas/semicolons, optional label, legacy single string', () => {
  assert.deepEqual(parsePhones('+39 06 123'), [{ label: '', number: '+39 06 123' }]);
  assert.deepEqual(parsePhones('Reception: 03-1234567\n050-111 2222; 052 333 4444'), [
    { label: 'Reception', number: '03-1234567' }, { label: '', number: '050-111 2222' }, { label: '', number: '052 333 4444' }]);
  assert.deepEqual(parsePhones('a, b'), []);
  assert.deepEqual(parsePhones(''), []);
  assert.deepEqual(parsePhones(null), []);
});
test('telHref keeps only dialable characters', () => {
  assert.equal(telHref('+39 (06) 123-456'), 'tel:+3906123456');
  assert.equal(telHref('javascript:alert(1)'), 'tel:1');
});

import { cleanForSpeech, coords, routeWaypoints, mapDays } from '../js/lib.js';
test('cleanForSpeech strips markdown/symbols/links/emoji', () => {
  const t = cleanForSpeech('## כותרת\n* **מסעדה** טובה\n- [אתר](https://x.com) 🍝\n1. שלב `code` _נטוי_');
  assert.ok(!/[*#_`\[\]]/.test(t) && !/http|🍝/.test(t), t);
  assert.match(t, /מסעדה טובה/);
  assert.match(t, /אתר/);
});
test('coords: empty string is not a coordinate', () => {
  assert.equal(coords({ lat: '', lon: '' }), null);
  assert.deepEqual(coords({ lat: '41.9', lon: 12.5 }), [41.9, 12.5]);
  assert.equal(coords({}), null);
});
test('routeWaypoints: airports bracket the trip, day mode filters', () => {
  const stops = [
    { id: 'a', date: '2027-01-02', time: '10:00', lat: 1, lon: 1 }, { id: 'b', date: '2027-01-01', time: '09:00', lat: 2, lon: 2 },
    { id: 'c', date: '2027-01-02', lat: '', lon: '' }];
  const fl = [{ direction: 'outbound', from: 'TLV', to: 'FCO', arriveAt: '2027-01-01T07:00' }, { direction: 'return', from: 'FCO', to: 'TLV', departAt: '2027-01-02T20:00' }];
  const all = routeWaypoints(stops, fl, 'all');
  assert.deepEqual(all.map((w) => w.type === 'airport' ? w.query : w.stop.id), ['FCO', 'b', 'a', 'FCO']);
  assert.deepEqual(routeWaypoints(stops, fl, '2027-01-01').map((w) => w.type === 'airport' ? 'air' : w.stop.id), ['air', 'b']);
  assert.deepEqual(routeWaypoints(stops, fl, '2027-01-02').map((w) => w.type === 'airport' ? 'air' : w.stop.id), ['a', 'air']);
  assert.deepEqual(mapDays(stops, fl), ['2027-01-01', '2027-01-02']);
  assert.deepEqual(routeWaypoints(stops, [], 'all').map((w) => w.stop.id), ['b', 'a']);
});

import { sortTrips } from '../js/lib.js';
test('sortTrips: by date (undated last) and by country A-Z', () => {
  const t = [
    { id: 1, name: 'B', countries: ['Italy'], startDate: '2027-05-01' },
    { id: 2, name: 'A', countries: ['France'] , createdAt: { seconds: 5 } },
    { id: 3, name: 'C', countries: ['Georgia'], startDate: '2027-01-10' },
    { id: 4, name: 'D', countries: [] }];
  assert.deepEqual(sortTrips(t, 'date').map((x) => x.id), [3, 1, 2, 4]);
  assert.deepEqual(sortTrips(t, 'alpha', 'en').map((x) => x.id), [2, 3, 1, 4]);
  assert.deepEqual(sortTrips([{ id: 1, countries: ['ישראל'] }, { id: 2, countries: ['גאורגיה'] }], 'alpha', 'he-IL').map((x) => x.id), [2, 1]);
});

test('routeWaypoints with hotels: stay dates decide where each day starts and ends', () => {
  const name = (w) => (w.type === 'airport' ? 'air' : w.type === 'hotel' ? w.place.id : w.stop.id);
  const stops = [{ id: 'a', date: '2027-01-02', lat: 1, lon: 1 }, { id: 'b', date: '2027-01-03', lat: 2, lon: 2 }, { id: 'c', date: '2027-01-04', lat: 3, lon: 3 }];
  const h1 = { id: 'H1', lat: 9, lon: 9, checkIn: '2027-01-01', checkOut: '2027-01-03' };
  const h2 = { id: 'H2', lat: 8, lon: 8, checkIn: '2027-01-03', checkOut: '2027-01-05' };
  assert.deepEqual(routeWaypoints(stops, [], 'all', [h1, h2]).map(name), ['H1', 'a', 'H1', 'b', 'H2', 'c', 'H2']);
  assert.deepEqual(routeWaypoints(stops, [], '2027-01-03', [h1, h2]).map(name), ['H1', 'b', 'H2']);
  const fl = [{ direction: 'outbound', to: 'FCO', arriveAt: '2027-01-01T07:00' }, { direction: 'return', from: 'FCO', departAt: '2027-01-05T20:00' }];
  assert.deepEqual(routeWaypoints(stops, fl, 'all', [h1, h2]).map(name), ['air', 'H1', 'a', 'H1', 'b', 'H2', 'c', 'H2', 'air']);
  assert.deepEqual(routeWaypoints(stops, fl, '2027-01-05', [h1, h2]).map(name), ['H2', 'air']);
  assert.deepEqual(routeWaypoints(stops, fl, '2027-01-01', [h1, h2]).map(name), ['air', 'H1']);
  // undated hotel = single base used every day
  const base = { id: 'B', lat: 9, lon: 9 };
  assert.deepEqual(routeWaypoints(stops.slice(0, 1), [], 'all', [base]).map(name), ['B', 'a', 'B']);
  assert.deepEqual(routeWaypoints(stops, [], 'all', []).map(name), ['a', 'b', 'c']);
});

import { attsFor, docsForMany, fmtDMY, fmtDMYHM } from '../js/lib.js';
test('dates are dd/MM/yyyy', () => {
  assert.equal(fmtDMY('2026-12-30'), '30/12/2026');
  assert.equal(fmtDMYHM('2027-01-04T07:05'), '04/01/2027 07:05');
  assert.equal(fmtDMY(''), '');
});
test('docs of the saved place also show on the stop created from it', () => {
  assert.deepEqual(attsFor('stops', 's1', 'p9'), ['stops:s1', 'places:p9']);
  assert.deepEqual(attsFor('places', 'p9'), ['places:p9']);
  const docs = [{ id: 1, attachedTo: 'places:p9' }, { id: 2, attachedTo: 'stops:s1' }, { id: 3, attachedTo: 'places:other' }];
  assert.deepEqual(docsForMany(docs, attsFor('stops', 's1', 'p9')).map((d) => d.id), [1, 2]);
});
test('a stop that is the hotel does not get a duplicate hotel pin', () => {
  const name = (w) => (w.type === 'hotel' ? 'H' : w.stop.id);
  const h = { id: 'P', lat: 5, lon: 5, checkIn: '2027-01-01', checkOut: '2027-01-05' };
  const stops = [{ id: 's', date: '2027-01-02', time: '08:00', lat: 5, lon: 5, placeId: 'P' }, { id: 't', date: '2027-01-02', time: '10:00', lat: 6, lon: 6 }];
  assert.deepEqual(routeWaypoints(stops, [], 'all', [h]).map(name), ['s', 't', 'H']);
});

import { extractJson, normalizePlan } from '../js/lib.js';
test('extractJson finds JSON inside chatter and survives garbage', () => {
  assert.deepEqual(extractJson('Sure! ```json\n{"a":1}\n``` done'), { a: 1 });
  assert.equal(extractJson('no json'), null);
  assert.equal(extractJson('{broken'), null);
});
test('normalizePlan keeps only applicable items, sorted by time', () => {
  const raw = { summary: 'x', plan: [
    { ref: 'stop:s1', name: 'A', time: '10:30', travelMinFromPrev: 20 },
    { ref: 'stop:ghost', name: 'G', time: '09:00' },            // unknown stop with a name -> treated as new
    { ref: 'place:p1', name: 'P', time: '9:00' },               // bad time -> dropped
    { ref: 'place:p1', name: 'P', time: '12:00', durationMin: 90 },
    { ref: 'place:p1', name: 'P again', time: '15:00' },         // duplicate ref -> dropped
    { ref: 'new', name: 'Cafe', time: '08:45', type: 'restaurant', why: 'breakfast' },
    { ref: 'new', time: '17:00' },                               // no name -> dropped
  ] };
  const p = normalizePlan(raw, { stopIds: ['s1'], placeIds: ['p1'] });
  assert.deepEqual(p.items.map((i) => `${i.time}:${i.kind}:${i.id || i.name}`), ['08:45:new:Cafe', '09:00:new:G', '10:30:stop:s1', '12:00:place:p1']);
  assert.equal(p.items[3].durationMin, 90);
  assert.equal(p.items[2].travelMin, 20);
  assert.equal(p.items[0].type, 'restaurant');
  assert.deepEqual(normalizePlan(null).items, []);
});

import { findAirport } from '../js/lib.js';
test('findAirport: code, city and name, international first', () => {
  const L = [['TBS', 'Tbilisi International Airport', 'Tbilisi', 'GE', 41.67, 44.95, 1], ['TLV', 'Ben Gurion International Airport', 'Tel Aviv', 'IL', 32, 34.9, 1], ['VZI', 'Vaziani Airfield', 'Tbilisi', 'GE', 41.6, 45.0, 0]];
  assert.equal(findAirport('Tbilisi', L)[0], 'TBS');
  assert.equal(findAirport('Tbilisi (TBS)', L)[0], 'TBS');
  assert.equal(findAirport('tbs', L)[0], 'TBS');
  assert.equal(findAirport('TBS · Tbilisi International Airport', L)[0], 'TBS');
  assert.equal(findAirport('Ben Gurion', L)[0], 'TLV');
  assert.equal(findAirport('Tel Aviv', L)[0], 'TLV');
  assert.equal(findAirport('Atlantis', L), null);
  assert.equal(findAirport('', L), null);
});

import { waHref, tgHref } from '../js/lib.js';
test('messenger links', () => {
  assert.equal(waHref('+972 50-123-4567'), 'https://wa.me/972501234567');
  assert.equal(waHref('050-1234567'), 'https://wa.me/972501234567');
  assert.equal(waHref('0049 170 123'), 'https://wa.me/49170123');
  assert.equal(tgHref('+34 600 111 222'), 'https://t.me/+34600111222');
});

import { memberWindow, lastDeparture, presence, whoList } from '../js/lib.js';
test('split group: each traveler leaves on their own flight; trip ends with the last', () => {
  const flights = [
    { direction: 'outbound', arriveAt: '2026-12-29T10:00' },
    { direction: 'return', departAt: '2027-01-04T09:00' },
    { direction: 'return', departAt: '2027-01-08T20:00', who: 'u2' },
  ];
  assert.deepEqual(whoList(flights[2]), ['u2']);
  assert.equal(memberWindow(flights, 'u1').to, '2027-01-04');
  assert.equal(memberWindow(flights, 'u2').to, '2027-01-08');
  assert.equal(lastDeparture(flights), '2027-01-08');
  const m = [{ uid: 'u1' }, { uid: 'u2' }];
  const p = presence(flights, m, '2027-01-04');
  assert.equal(p.split, true);
  assert.deepEqual(p.leaving.map((x) => x.uid), ['u1']);
  assert.deepEqual(p.staying.map((x) => x.uid), ['u2']);
  assert.deepEqual(presence(flights, m, '2027-01-06').present.map((x) => x.uid), ['u2']);
  assert.equal(presence([{ direction: 'return', departAt: '2027-01-04T09:00' }], m, '2027-01-04').split, false);
});

test('routeWaypoints: any flight day ends/starts at its airport (mid-trip flight between countries)', () => {
  const stops = [{ id: 'a', date: '2027-01-02', time: '09:00', lat: 1, lon: 1 }, { id: 'b', date: '2027-01-03', time: '10:00', lat: 2, lon: 2 }];
  const fl = [{ direction: 'other', from: 'FCO', to: 'CDG', departAt: '2027-01-02T20:00', arriveAt: '2027-01-02T22:30' }];
  assert.deepEqual(routeWaypoints(stops, fl, '2027-01-02').map((w) => (w.type === 'airport' ? 'air:' + w.query : w.stop.id)), ['a', 'air:FCO', 'air:CDG']);
  assert.deepEqual(routeWaypoints(stops, fl, '2027-01-03').map((w) => (w.type === 'airport' ? 'air:' + w.query : w.stop.id)), ['b']);
});

import { splitSpeech } from '../js/lib.js';
test('splitSpeech: short pieces at sentence ends, nothing lost', () => {
  const text = 'First sentence here. Second one follows! ' + 'word '.repeat(80) + '\nNew paragraph.';
  const parts = splitSpeech(text, 100);
  assert.ok(parts.length >= 4 && parts.every((p) => p.length <= 110));
  assert.equal(parts.join(' ').replace(/\s+/g, ' ').trim(), text.replace(/\s+/g, ' ').trim());
  assert.deepEqual(splitSpeech(''), []);
});
