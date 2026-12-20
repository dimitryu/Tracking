import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import fs from 'node:fs';

// Boots the real js/app.js against a stubbed Firebase and checks the rendered screens.
const html = fs.readFileSync('index.html', 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const dom = new JSDOM(html, { url: 'https://dimitryu.github.io/Tracking/', pretendToBeVisual: true });
const { window } = dom;
for (const k of ['window', 'document', 'localStorage', 'sessionStorage', 'location', 'history', 'FormData', 'requestAnimationFrame', 'cancelAnimationFrame', 'addEventListener']) {
  Object.defineProperty(globalThis, k, { value: k === 'window' ? window : (typeof window[k] === 'function' ? window[k].bind(window) : window[k]), configurable: true, writable: true });
}
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };

const trip = { name: 'Italy & France', countries: ['Italy', 'France'], startDate: '2026-07-01', endDate: '2026-07-10', status: 'planned' };
const snapOf = (docs) => ({ docs });
const colData = {
  members: [{ id: 'u1', data: () => ({ uid: 'u1', role: 'guide', name: 'Dima' }) }],
  stops: [{ id: 's1', data: () => ({ name: 'Colosseum', address: 'Rome', country: 'Italy', lat: 41.89, lon: 12.49, order: 1, date: '2026-07-02', time: '09:00' }) }, { id: 's0', data: () => ({ name: 'Airport', order: 2 }) }],
  places: [
    { id: 'p1', data: () => ({ name: 'Trattoria <b>X</b>', type: 'restaurant', city: 'Rome', address: 'Via Roma 1', country: 'Italy', phone: 'Reception: +39 06 123\n050-111 2222', url: 'javascript:alert(1)', photo: 'https://upload.wikimedia.org/x.jpg' }) },
    { id: 'p2', data: () => ({ name: 'Osteria', type: 'restaurant', url: 'example.com/menu', photo: 'http://insecure.example/x.jpg' }) },
  ],
  docs: [{ id: 'd1', data: () => ({ ownerUid: 'u1', ownerName: 'Dima', name: 'ticket.pdf', mime: 'application/pdf', size: 20480, attachedTo: 'flights:f1' }) }],
  contacts: [],
  flights: [{ id: 'f1', data: () => ({ from: 'TLV', to: 'FCO', direction: 'outbound', number: 'LY381', departAt: '2026-07-01T06:00' }) }],
};
const ref = (name) => ({
  get: async () => ({ exists: true, data: () => trip }),
  onSnapshot(cb) { if (name === 'trip') cb({ exists: true, data: () => trip }); else cb(snapOf(colData[name] || [])); return () => {}; },
  orderBy() { return this; },
  where() { return this; },
  collection(n) { return ref(n); },
  doc() { return ref('trip'); },
});
const memberDoc = { data: () => ({ role: 'guide' }), ref: { parent: { parent: { id: 't1', get: async () => ({ exists: true, data: () => trip }) } } } };
const user = { uid: 'u1', email: 'a@b.c', displayName: 'Dima' };
globalThis.L = undefined;
globalThis.firebase = { firestore: { FieldValue: { serverTimestamp: () => 'ts', delete: () => 'del' }, Timestamp: { fromMillis: (m) => m } }, auth: { GoogleAuthProvider: function () {} } };
let authCb;
globalThis.auth = { onAuthStateChanged: (cb) => { authCb = cb; }, getRedirectResult: async () => {}, signOut() {} };
globalThis.db = {
  collection: (n) => ref(n === 'trips' ? 'trip' : n), doc: () => ref('trip'),
  collectionGroup: () => ({ where: () => ({ onSnapshot: (cb) => { cb(snapOf([memberDoc])); return () => {}; } }) }),
  batch: () => ({ set() {}, update() {}, commit: async () => {} }),
};
const tick = () => new Promise((r) => setTimeout(r, 40));
await import('../js/app.js');
const app = () => document.querySelector('#app');

test('login screen renders when signed out', async () => {
  authCb(null); await tick();
  assert.match(app().textContent, /Google|גוגל/);
});
test('home lists trip with countries, RTL for Hebrew', async () => {
  authCb(user); await tick();
  assert.equal(document.documentElement.dir, 'rtl');
  assert.match(app().textContent, /Italy · France/);
  assert.doesNotMatch(app().textContent, /Italy & France/);
  assert.match(app().textContent, /France/);
});
async function goTab(t) {
  let b = app().querySelector(`[data-act="tab"][data-v="${t}"]`);
  if (!b) { app().querySelector('[data-act="moreMenu"]').click(); await tick(); b = document.querySelector(`#dlg [data-v="${t}"]`); }
  b.click(); await tick();
}
test('trip view: guide sees add button, html is escaped', async () => {
  app().querySelector('[data-act="open"]').click(); await tick();
  assert.match(app().textContent, /Colosseum/);
  assert.ok(app().querySelector('[data-act="add"][data-kind="stops"]'));
  await goTab('restaurants');
  assert.ok(!app().querySelector('b'), 'user text must not become markup: ' + (app().querySelector('b')?.parentElement?.outerHTML || '').slice(0, 300));
  assert.match(app().textContent, /Trattoria <b>X<\/b>/);
});
test('route is grouped by day with day numbers and unscheduled group', async () => {
  await goTab('route');
  assert.match(app().textContent, /יום 2/);
  assert.match(app().textContent, /ללא תאריך/);
  assert.match(app().textContent, /09:00/);
});
test('route tab: map day selector, visited toggle for guide', async () => {
  await goTab('route');
  assert.ok(app().querySelector('#daybtn'), 'map day selector');
  assert.ok(app().querySelector('[data-act="visit"]'), 'visited button');
  assert.ok(app().querySelector('[data-act="buildDay"]'), 'AI day planner button');
});
test('place cards have details/listen icons and add-to-route (guide)', async () => {
  await goTab('restaurants');
  assert.ok(app().querySelector('[data-act="explain"][data-kind="places"]'));
  assert.ok(app().querySelector('[data-act="listen"][data-kind="places"]'));
  assert.ok(app().querySelector('[data-act="toRoute"]'));
});
test('multiple phones: each is a tel link and Call opens a chooser', async () => {
  await goTab('restaurants');
  const links = [...app().querySelectorAll('a[href^="tel:"]')].map((a) => a.getAttribute('href'));
  assert.ok(links.includes('tel:+3906123') && links.includes('tel:0501112222'), links.join());
  assert.equal(app().querySelectorAll('details.callmenu').length, 0);
  app().querySelector('[data-act="contactMenu"]').click();
  const dlg = document.querySelector('#dlg');
  assert.ok(dlg.querySelector('a[href="tel:0501112222"]') && dlg.querySelector('a[href^="https://wa.me/"]') && dlg.querySelector('a[href^="https://t.me/"]'));
  assert.match(app().textContent, /טלפונים/);
});
test('place card: labeled fields, safe links, https-only photo, version badge', async () => {
  await goTab('restaurants');
  const txt = app().textContent;
  assert.match(txt, /עיר/); assert.match(txt, /Rome/); assert.match(txt, /טלפונ/); assert.match(txt, /כתובת/); assert.match(txt, /מדינה/);
  assert.equal(app().querySelectorAll('a[href^="javascript"]').length, 0);
  assert.ok(app().querySelector('a[href="https://example.com/menu"]'));
  assert.equal(app().querySelectorAll('img.photo').length, 1, 'only the https photo renders');
  assert.match(document.querySelector('#ver').textContent, /^v\d+\.\d+\.\d+$/);
});
test('documents: tab lists visible docs; cards show attachment button with count', async () => {
  await goTab('flights');
  assert.match(app().querySelector('[data-act="docs"][data-kind="flights"]').textContent, /1/);
  await goTab('docs');
  assert.match(app().textContent, /ticket\.pdf/);
});
test('flights tab shows flight card; guide sees cover button but no start-trip button', async () => {
  assert.ok(!app().querySelector('[data-act="startTrip"]'));
  assert.ok(app().querySelector('[data-act="cover"]'));
  await goTab('flights');
  assert.match(app().textContent, /TLV → FCO/);
  assert.match(app().textContent, /LY381/);
});
test('date fields: dd/mm/yyyy text input writes ISO to the hidden value and validates', async () => {
  await goTab('route');
  app().querySelector('[data-act="add"][data-kind="stops"]').click();
  await tick();
  const w = document.querySelector('#dlg .dfield[data-type="date"]');
  assert.ok(w, 'date field rendered');
  const txt = w.querySelector('.dtxt'), hid = w.querySelector('input[type=hidden]');
  txt.value = '05012027'; txt.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(txt.value, '05/01/2027');
  assert.equal(hid.value, '2027-01-05');
  txt.value = '31/02/2027'; txt.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(hid.value, '');
  assert.notEqual(txt.validationMessage, '');
});
test('switching language changes UI and direction', async () => {
  document.querySelector('[data-act="settings"]').click(); await tick();
  app().querySelector('[data-act="lang"][data-v="ru"]').click(); await tick();
  assert.equal(document.documentElement.dir, 'ltr');
  assert.match(app().textContent, /Настройки|Язык/);
  app().querySelector('[data-act="lang"][data-v="en"]').click(); await tick();
  assert.match(app().textContent, /Settings|Language/);
});
