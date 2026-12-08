// Fixes from the December 2026 security review: PIN-protected kids on the family tablet, the math helper's AI
// allowance, caregivers and tablet pairing, and what the calendar link carries.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { family, fakeClaude, type Sent } from './test-helpers.ts';
import { calendarFor, calendarToken } from './calendar.ts';
import { addDays } from '../../shared/schedule.ts';

test("a family tablet with nobody picked can't open a kid who has a PIN", async () => {
  const { call, mom, base, ava, ben, tablet, asKid } = await family();
  await call(mom, 'PATCH', `${base}/kids/${ben.id}`, { pin: '4321' });
  await call(tablet, 'POST', '/api/kiosk/kid/logout', {});
  for (const page of ['board', 'goals', 'ledger', 'stats', 'timeouts', 'helpdesk', 'screen-time']) {
    assert.equal((await call(tablet, 'GET', `${base}/kids/${ben.id}/${page}`)).status, 403, `${page} stays behind Ben's PIN`);
  }
  // A kid without a PIN is open on the tablet as before, and Ben sees his own board after tapping in.
  assert.equal((await call(tablet, 'GET', `${base}/kids/${ava.id}/board`)).status, 200);
  await call(tablet, 'POST', '/api/kiosk/kid', { memberId: ben.id, pin: '4321' });
  assert.equal((await call(tablet, 'GET', `${base}/kids/${ben.id}/board`)).status, 200);
  await asKid(ava);
  assert.equal((await call(tablet, 'GET', `${base}/kids/${ben.id}/board`)).status, 403);
  assert.equal((await call(mom, 'GET', `${base}/kids/${ben.id}/board`)).status, 200, 'parents see every kid');
});

test("Rocky's math explanations have an allowance", async () => {
  const { call, mom, base, ben, tablet, asKid } = await family();
  const sent: Sent[] = [];
  fakeClaude(sent, () => ({ explanation: ['Three groups of four'], picture: '🍎', memoryHook: 'Twelve' }));
  await call(mom, 'PATCH', `${base}/kids/${ben.id}`, { pagesOff: [] });
  await call(mom, 'PATCH', `${base}/ai`, { apiKey: 'sk-ant-test-1234567890', enabled: true });
  await asKid(ben);
  const statuses: number[] = [];
  for (let i = 0; i < 15; i++) statuses.push((await call(tablet, 'POST', `${base}/kids/${ben.id}/math/explain`, { fact: '3x4' })).status);
  assert.equal(statuses.filter((s) => s === 200).length, 10);
  assert.equal(statuses.at(-1), 429);
  assert.equal(sent.length, 10, 'only the allowed taps reach Claude');
});

test("caregivers can't pair a family tablet", async () => {
  const { call, mom, base } = await family();
  const code = (await call(mom, 'POST', `${base}/caregiver-code`)).body.caregiverCode as string;
  const gran: Record<string, string> = {};
  await call(gran, 'POST', '/api/auth/local', { name: 'Gran' });
  await call(gran, 'POST', '/api/homes/join', { code });
  const homeId = base.split('/').pop();
  assert.equal((await call(gran, 'POST', '/api/auth/pair-code', { kind: 'device', homeId })).status, 403);
  assert.equal((await call(gran, 'POST', '/api/auth/pair-code', { kind: 'user' })).status, 200, 'pairing their own phone is fine');
  assert.equal((await call(mom, 'POST', '/api/auth/pair-code', { kind: 'device', homeId })).status, 200);
});

test("the calendar link leaves out appointment notes", async () => {
  const { db, call, mom, base, ava, today } = await family();
  await call(mom, 'PATCH', `${base}/kids/${ava.id}`, { pagesOff: [] });
  const r = await call(mom, 'POST', `${base}/kids/${ava.id}/therapy/appointments`, {
    kind: 'speech', title: 'Speech therapy', startsAt: `${addDays(today, 2)}T10:00`, location: 'Clinic room 4', notes: 'Discuss the new diagnosis',
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const homeId = base.split('/').pop()!;
  const ics = calendarFor(db, calendarToken(db, { homeId }))!;
  assert.match(ics, /Speech therapy/);
  assert.match(ics, /Clinic room 4/);
  assert.doesNotMatch(ics, /diagnosis/);
});
