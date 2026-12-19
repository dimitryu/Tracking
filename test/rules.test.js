import test, { before, after, beforeEach } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, writeBatch, Timestamp, collectionGroup, query, where, getDocs } from 'firebase/firestore';

let env;
const future = () => Timestamp.fromMillis(Date.now() + 3600_000);
const past = () => Timestamp.fromMillis(Date.now() - 3600_000);

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'rules-test',
    firestore: { rules: fs.readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
after(async () => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'trips/t1'), { name: 'T', createdBy: 'g1', countries: ['IT', 'FR'] });
    await setDoc(doc(d, 'trips/t1/members/g1'), { uid: 'g1', role: 'guide' });
    await setDoc(doc(d, 'trips/t1/members/tr1'), { uid: 'tr1', role: 'traveler' });
    await setDoc(doc(d, 'trips/t1/stops/s1'), { name: 'Rome' });
    await setDoc(doc(d, 'invites/GOOD2345'), { tripId: 't1', createdBy: 'g1', usedBy: null, expiresAt: future() });
    await setDoc(doc(d, 'invites/USED2345'), { tripId: 't1', createdBy: 'g1', usedBy: 'x', expiresAt: future() });
    await setDoc(doc(d, 'invites/OLD22345'), { tripId: 't1', createdBy: 'g1', usedBy: null, expiresAt: past() });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();

test('non-member cannot read trip or stops', async () => {
  await assertFails(getDoc(doc(as('stranger'), 'trips/t1')));
  await assertFails(getDoc(doc(as('stranger'), 'trips/t1/stops/s1')));
});
test('traveler reads but cannot write stops or change roles', async () => {
  await assertSucceeds(getDoc(doc(as('tr1'), 'trips/t1/stops/s1')));
  await assertFails(setDoc(doc(as('tr1'), 'trips/t1/stops/s2'), { name: 'x' }));
  await assertFails(updateDoc(doc(as('tr1'), 'trips/t1/members/tr1'), { role: 'guide' }));
});
test('guide writes stops, edits countries, promotes traveler', async () => {
  await assertSucceeds(setDoc(doc(as('g1'), 'trips/t1/stops/s2'), { name: 'Paris' }));
  await assertSucceeds(updateDoc(doc(as('g1'), 'trips/t1'), { countries: ['IT', 'FR', 'CH'] }));
  await assertSucceeds(updateDoc(doc(as('g1'), 'trips/t1/members/tr1'), { role: 'guide' }));
});
test('any signed-in user creates a trip and becomes its guide', async () => {
  const d = as('new1');
  const b = writeBatch(d);
  b.set(doc(d, 'trips/t9'), { name: 'Mine', createdBy: 'new1', countries: ['ES'] });
  b.set(doc(d, 'trips/t9/members/new1'), { uid: 'new1', role: 'guide' });
  await assertSucceeds(b.commit());
});
test('cannot self-promote to guide on someone else trip', async () => {
  await assertFails(setDoc(doc(as('stranger'), 'trips/t1/members/stranger'), { uid: 'stranger', role: 'guide' }));
});
test('join with valid invite succeeds once', async () => {
  const d = as('u2');
  const b = writeBatch(d);
  b.update(doc(d, 'invites/GOOD2345'), { usedBy: 'u2' });
  b.set(doc(d, 'trips/t1/members/u2'), { uid: 'u2', role: 'traveler', inviteCode: 'GOOD2345' });
  await assertSucceeds(b.commit());
});
test('join with used invite fails', async () => {
  const d = as('u3');
  const b = writeBatch(d);
  b.update(doc(d, 'invites/USED2345'), { usedBy: 'u3' });
  b.set(doc(d, 'trips/t1/members/u3'), { uid: 'u3', role: 'traveler', inviteCode: 'USED2345' });
  await assertFails(b.commit());
});
test('join with expired invite fails', async () => {
  const d = as('u4');
  const b = writeBatch(d);
  b.update(doc(d, 'invites/OLD22345'), { usedBy: 'u4' });
  b.set(doc(d, 'trips/t1/members/u4'), { uid: 'u4', role: 'traveler', inviteCode: 'OLD22345' });
  await assertFails(b.commit());
});
test('join without consuming invite fails', async () => {
  await assertFails(setDoc(doc(as('u5'), 'trips/t1/members/u5'), { uid: 'u5', role: 'traveler', inviteCode: 'GOOD2345' }));
});
test('invite: get allowed for signed-in, traveler cannot create invite', async () => {
  await assertSucceeds(getDoc(doc(as('u6'), 'invites/GOOD2345')));
  await assertFails(setDoc(doc(as('tr1'), 'invites/NEW12345'), { tripId: 't1', createdBy: 'tr1', usedBy: null, expiresAt: future() }));
  await assertSucceeds(setDoc(doc(as('g1'), 'invites/NEW12345'), { tripId: 't1', createdBy: 'g1', usedBy: null, expiresAt: future() }));
});

test('user lists own memberships via collection group, not others', async () => {
  const d = as('tr1');
  await assertSucceeds(getDocs(query(collectionGroup(d, 'members'), where('uid', '==', 'tr1'))));
  await assertFails(getDocs(query(collectionGroup(d, 'members'), where('uid', '==', 'g1'))));
});

test('flights: members read, only guide writes', async () => {
  await assertSucceeds(setDoc(doc(as('g1'), 'trips/t1/flights/f1'), { number: 'LY1', direction: 'outbound' }));
  await assertSucceeds(getDoc(doc(as('tr1'), 'trips/t1/flights/f1')));
  await assertFails(setDoc(doc(as('tr1'), 'trips/t1/flights/f2'), { number: 'X' }));
  await assertFails(getDoc(doc(as('stranger'), 'trips/t1/flights/f1')));
});
test('guide can start/finish trip (status) and set dates; traveler cannot', async () => {
  await assertSucceeds(updateDoc(doc(as('g1'), 'trips/t1'), { status: 'active', startDate: '2026-07-01', endDate: '2026-07-10' }));
  await assertFails(updateDoc(doc(as('tr1'), 'trips/t1'), { status: 'finished' }));
});

test('docs: owner and guide read; other traveler cannot; upload only as self', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'trips/t1/members/tr2'), { uid: 'tr2', role: 'traveler' });
    await setDoc(doc(ctx.firestore(), 'trips/t1/docs/d1'), { ownerUid: 'tr1', name: 'ticket.pdf', attachedTo: 'trip' });
    await setDoc(doc(ctx.firestore(), 'trips/t1/docfiles/d1'), { ownerUid: 'tr1', data: 'QUJD' });
  });
  await assertSucceeds(getDoc(doc(as('tr1'), 'trips/t1/docs/d1')));
  await assertSucceeds(getDoc(doc(as('g1'), 'trips/t1/docs/d1')));
  await assertFails(getDoc(doc(as('tr2'), 'trips/t1/docs/d1')));
  await assertFails(getDoc(doc(as('tr2'), 'trips/t1/docfiles/d1')));
  await assertSucceeds(getDoc(doc(as('g1'), 'trips/t1/docfiles/d1')));
  await assertSucceeds(setDoc(doc(as('tr2'), 'trips/t1/docs/d2'), { ownerUid: 'tr2', name: 'x', attachedTo: 'trip' }));
  await assertFails(setDoc(doc(as('tr2'), 'trips/t1/docs/d3'), { ownerUid: 'tr1', name: 'x', attachedTo: 'trip' }));
  await assertFails(setDoc(doc(as('stranger'), 'trips/t1/docs/d4'), { ownerUid: 'stranger', name: 'x', attachedTo: 'trip' }));
});
test('docs: only owner or guide deletes; oversized file rejected', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'trips/t1/members/tr2'), { uid: 'tr2', role: 'traveler' });
    await setDoc(doc(ctx.firestore(), 'trips/t1/docs/d1'), { ownerUid: 'tr1', name: 'a', attachedTo: 'trip' });
  });
  await assertFails(deleteDoc(doc(as('tr2'), 'trips/t1/docs/d1')));
  await assertSucceeds(deleteDoc(doc(as('tr1'), 'trips/t1/docs/d1')));
  await assertFails(setDoc(doc(as('tr1'), 'trips/t1/docfiles/big'), { ownerUid: 'tr1', data: 'A'.repeat(1_000_001) }));
  await assertSucceeds(setDoc(doc(as('tr1'), 'trips/t1/docfiles/ok'), { ownerUid: 'tr1', data: 'A'.repeat(900_000) }));
});
