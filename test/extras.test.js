import test from 'node:test';
import assert from 'node:assert/strict';
import { settle, balances, convert, currencyOfCountry } from '../js/extras.js';

test('expenses: balances and settlement', () => {
  const ex = [
    { amount: 90, currency: 'GEL', paidBy: 'a', split: ['a', 'b', 'c'] },
    { amount: 30, currency: 'GEL', paidBy: 'b', split: ['a', 'b'] },
    { amount: 10, currency: 'EUR', paidBy: 'c', split: ['c'] },
  ];
  const bal = balances(ex);
  assert.equal(Math.round(bal.GEL.a), 45); // paid 90, owes 30+15
  assert.equal(Math.round(bal.GEL.b), -15);
  const tx = settle(bal.GEL);
  const sum = tx.reduce((s, x) => s + x.amount, 0);
  assert.equal(Math.round(sum), 45);
  assert.ok(tx.every((x) => x.to === 'a'));
  assert.deepEqual(settle(bal.EUR), []);
});
test('converter and currency by country', () => {
  const rates = { USD: 1, ILS: 3.6, GEL: 2.7 };
  assert.equal(Math.round(convert(36, 'ILS', 'GEL', rates)), 27);
  assert.equal(convert(1, 'ILS', 'XXX', rates), null);
  assert.equal(currencyOfCountry('גאורגיה'), 'GEL');
  assert.equal(currencyOfCountry('Italy'), 'EUR');
  assert.equal(currencyOfCountry('Narnia'), '');
});

import { kindFromTypes, toCard, mapsShowUrl } from '../js/gplaces.js';
test('google place -> card: category, phone, hours, coords', () => {
  assert.equal(kindFromTypes(['restaurant', 'food'], 'italian_restaurant'), 'restaurant');
  assert.equal(kindFromTypes(['lodging', 'point_of_interest']), 'hotel');
  assert.equal(kindFromTypes(['tourist_attraction'], 'museum'), 'attraction');
  const c = toCard({ id: 'P1', displayName: { text: 'Roscioli' }, formattedAddress: 'Via dei Giubbonari 21, Roma', location: { latitude: 41.8, longitude: 12.47 }, types: ['restaurant'], internationalPhoneNumber: '+39 06 687 5287', websiteUri: 'https://x.it', regularOpeningHours: { weekdayDescriptions: ['Mon: 12-23', 'Tue: 12-23'] }, addressComponents: [{ types: ['locality'], longText: 'Roma' }, { types: ['country'], longText: 'Italy' }] });
  assert.deepEqual([c.type, c.name, c.city, c.country, c.phone, c.hours, c.lat, c.gplace], ['restaurant', 'Roscioli', 'Roma', 'Italy', '+39 06 687 5287', 'Mon: 12-23\nTue: 12-23', 41.8, 'P1']);
  assert.match(mapsShowUrl(c), /query_place_id=P1/);
});
