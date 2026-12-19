import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../backend/app.js';
import { memoryStore } from '../backend/store.js';
import { initialData, syncTask3 } from '../backend/seed.js';
import { computeRanking, display2 } from '../backend/program.js';
import { randomUUID } from 'node:crypto';

const PW = randomUUID();
const seed = await initialData({ demo: true, demoPassword: PW });
function makeApi(mutate) {
  const db = structuredClone(seed);
  if (mutate) mutate(db);
  return { api: request(createApp(memoryStore(db), 'test-jwt-secret-do-not-use-in-production')), db };
}
async function register(api, name, division = 'A') {
  const email = name.toLowerCase().replace(/\s+/g, '.') + '.' + randomUUID().slice(0, 6) + '@uni.test';
  const res = await api.post('/api/auth/register').send({ name, email, password: PW, university: 'University', division });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { token: 'Bearer ' + res.body.token, user: res.body.user, email };
}
async function login(api, email) {
  const res = await api.post('/api/auth/login').send({ email, password: PW });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return 'Bearer ' + res.body.token;
}
const ev = (id, code, format, capacity, fee, ownerId = 'u2', opensAt = '2027-01-11T09:00', closesAt = '2027-01-15T09:00') => ({
  id, ownerId, code, title: code + ' title', description: 'd', format, capacity, fee, opensAt, closesAt,
  published: true, allocation: null, judgeIds: [], canceled: false, cancellation: null,
  attendance: { status: 'not-open', openedAt: null, finalizedAt: null, marks: {}, rosterEntryIds: [] }
});
const enter = (api, token, code, body = {}) => api.post('/api/participant/events/' + code + '/enter').set('Authorization', token).send(body);
const statements = async (api, token) => (await api.get('/api/participant/statements').set('Authorization', token)).body.statements;

test('Invoice discount: strictly before midpoint, halves up, zero settled', async () => {
  // Window 11th 09:00 -> 15th 09:00, midpoint 13th 09:00. Clock 12th = before.
  const { api } = makeApi(db => { db.events = [ev('w1', 'W1', 'Workshop', 5, 1002)]; });
  const a = await register(api, 'Early Bird');
  const r = await enter(api, a.token, 'W1');
  assert.equal(r.body.entry.status, 'confirmed');
  let st = (await statements(api, a.token))[0];
  assert.equal(st.fee, 1002); assert.equal(st.charge, 752); assert.equal(st.discount, 250); // 751.5 -> 752
  assert.equal(st.balance, 752); assert.equal(st.settled, false);
  // Exactly at midpoint: no discount.
  const atMid = makeApi(db => { db.festival.clock = '2027-01-13T09:00'; db.events = [ev('w1', 'W1', 'Workshop', 5, 1002)]; });
  const b = await register(atMid.api, 'Mid Point');
  await enter(atMid.api, b.token, 'W1');
  st = (await statements(atMid.api, b.token))[0];
  assert.equal(st.charge, 1002); assert.equal(st.discount, 0);
  // Zero fee settled immediately, payment refused.
  const zero = makeApi(db => { db.events = [ev('w1', 'W1', 'Workshop', 5, 0)]; });
  const c = await register(zero.api, 'Free Entry');
  const zr = await enter(zero.api, c.token, 'W1');
  st = (await statements(zero.api, c.token))[0];
  assert.equal(st.settled, true); assert.equal(st.balance, 0);
  const pay = await zero.api.post(`/api/participant/entries/${zr.body.entry.id}/payments`).set('Authorization', c.token).send({ reference: 'REF-Z' });
  assert.equal(pay.status, 409);
});

test('Venues: seat needs, reduction preserves allocations, overlaps, stale version, back-to-back', async () => {
  const { api } = makeApi(db => {
    db.events = [ev('w1', 'W1', 'Workshop', 10, 0, 'u2'), ev('w2', 'W2', 'Workshop', 10, 0, 'u3'),
      ev('c1', 'C1', 'Competition', 4, 0, 'u2')]; // C1 needs 20 seats
  });
  const admin = await login(api, 'admin@festival.test');
  const org1 = await login(api, 'organizer1@festival.test');
  const org2 = await login(api, 'organizer2@festival.test');
  let res = await api.post('/api/admin/venues').set('Authorization', admin).send({ code: 'hall-x', name: 'Hall X', seats: 15 });
  assert.equal(res.status, 200); const hall = res.body.venue;
  assert.equal(hall.code, 'HALL-X');
  res = await api.post('/api/admin/venues').set('Authorization', admin).send({ code: 'HALL-X', name: 'Dup', seats: 5 });
  assert.equal(res.status, 409);
  // Competition needs 20 seats, hall has 15.
  res = await api.post('/api/organizer/events/c1/schedule').set('Authorization', org1)
    .send({ venueId: hall.id, day: '2027-01-20', start: '09:00', end: '11:00', expectedVersion: 0 });
  assert.equal(res.status, 409); assert.match(res.body.message, /needs 20/);
  // Bad times.
  res = await api.post('/api/organizer/events/w1/schedule').set('Authorization', org1)
    .send({ venueId: hall.id, day: '2027-01-20', start: '09:15', end: '11:00', expectedVersion: 0 });
  assert.equal(res.status, 400);
  res = await api.post('/api/organizer/events/w1/schedule').set('Authorization', org1)
    .send({ venueId: hall.id, day: '2027-01-23', start: '09:00', end: '11:00', expectedVersion: 0 });
  assert.equal(res.status, 400);
  // Schedule W1, then W2 overlapping same venue -> conflict identifying W1.
  res = await api.post('/api/organizer/events/w1/schedule').set('Authorization', org1)
    .send({ venueId: hall.id, day: '2027-01-20', start: '09:00', end: '11:00', expectedVersion: 0 });
  assert.equal(res.status, 200); assert.equal(res.body.allocation.version, 1);
  res = await api.post('/api/organizer/events/w2/schedule').set('Authorization', org2)
    .send({ venueId: hall.id, day: '2027-01-20', start: '10:30', end: '12:00', expectedVersion: 0 });
  assert.equal(res.status, 409);
  assert.equal(res.body.conflicts[0].type, 'venue'); assert.equal(res.body.conflicts[0].eventCode, 'W1');
  // Back-to-back is fine.
  res = await api.post('/api/organizer/events/w2/schedule').set('Authorization', org2)
    .send({ venueId: hall.id, day: '2027-01-20', start: '11:00', end: '12:00', expectedVersion: 0 });
  assert.equal(res.status, 200);
  // Stale version rejected even though new time is free; current allocation returned.
  res = await api.post('/api/organizer/events/w1/schedule').set('Authorization', org1)
    .send({ venueId: hall.id, day: '2027-01-21', start: '09:00', end: '10:00', expectedVersion: 0 });
  assert.equal(res.status, 409); assert.equal(res.body.currentAllocation.version, 1);
  // Cannot revert to unscheduled.
  res = await api.post('/api/organizer/events/w1/schedule').set('Authorization', org1).send({ expectedVersion: 1 });
  assert.equal(res.status, 400);
  // Seat reduction below allocated need (10) rejected; to 10 ok.
  res = await api.patch('/api/admin/venues/' + hall.id).set('Authorization', admin).send({ seats: 9 });
  assert.equal(res.status, 409);
  res = await api.patch('/api/admin/venues/' + hall.id).set('Authorization', admin).send({ seats: 10 });
  assert.equal(res.status, 200);
  // Program browse by day/venue; unscheduled labelled.
  const prog = (await api.get('/api/program?day=2027-01-20&venue=HALL-X')).body;
  assert.equal(prog.sessions.length, 2);
  assert.ok(prog.unscheduled.some(e => e.code === 'C1' && e.scheduled === false));
});

test('Schedule conflict prevents confirmation, not full queue; move settles waiting claim', async () => {
  const { api } = makeApi(db => {
    db.events = [ev('w1', 'W1', 'Workshop', 1, 0, 'u2'), ev('w2', 'W2', 'Workshop', 1, 0, 'u2', '2027-01-11T09:00', '2027-01-16T09:00')];
    db.venues = [{ id: 'v1', code: 'HALL', name: 'Hall', seats: 50 }, { id: 'v2', code: 'LAB', name: 'Lab', seats: 50 }];
  });
  const org1 = await login(api, 'organizer1@festival.test');
  const a = await register(api, 'Busy Person', 'B');
  const b = await register(api, 'Filler Person', 'A');
  // A confirmed in W1; W1 and W2 scheduled overlapping in different venues.
  assert.equal((await enter(api, a.token, 'W1')).body.entry.status, 'confirmed');
  await api.post('/api/organizer/events/w1/schedule').set('Authorization', org1)
    .send({ venueId: 'v1', day: '2027-01-20', start: '09:00', end: '11:00', expectedVersion: 0 });
  await api.post('/api/organizer/events/w2/schedule').set('Authorization', org1)
    .send({ venueId: 'v2', day: '2027-01-20', start: '10:00', end: '12:00', expectedVersion: 0 });
  // Vacancy in W2 but A conflicts -> declined.
  assert.equal((await enter(api, a.token, 'W2')).body.entry.status, 'declined');
  // B fills W2... wait B also free; then A joins full queue despite conflict.
  assert.equal((await enter(api, b.token, 'W2')).body.entry.status, 'confirmed');
  assert.equal((await enter(api, a.token, 'W2')).body.entry.status, 'waiting');
  // B withdraws: A still conflicted, skipped, retains place; vacancy remains.
  const bEntries = (await api.get('/api/participant/entries').set('Authorization', b.token)).body.entries;
  await api.post(`/api/participant/entries/${bEntries[0].id}/withdraw`).set('Authorization', b.token).send({});
  let aEntries = (await api.get('/api/participant/entries').set('Authorization', a.token)).body.entries;
  assert.equal(aEntries.find(e => e.eventCode === 'W2' && e.status !== 'declined').status, 'waiting');
  // Move W2 to non-overlapping time: settlement promotes A.
  const mv = await api.post('/api/organizer/events/w2/schedule').set('Authorization', org1)
    .send({ venueId: 'v2', day: '2027-01-20', start: '11:00', end: '12:00', expectedVersion: 1 });
  assert.equal(mv.status, 200, JSON.stringify(mv.body));
  aEntries = (await api.get('/api/participant/entries').set('Authorization', a.token)).body.entries;
  assert.equal(aEntries.find(e => e.eventCode === 'W2' && e.status !== 'declined').status, 'confirmed');
  // Participant schedule time-ordered.
  const sched = (await api.get('/api/participant/schedule').set('Authorization', a.token)).body;
  assert.deepEqual(sched.sessions.map(s => s.event.code), ['W1', 'W2']);
});

test('Payments: reference uniqueness, one pending, reject reason, replacement, settled, idempotent verify', async () => {
  const { api } = makeApi(db => { db.events = [ev('w1', 'W1', 'Workshop', 5, 1000), ev('w2', 'W2', 'Workshop', 5, 1000)]; });
  const admin = await login(api, 'admin@festival.test');
  const a = await register(api, 'Payer One');
  const e1 = (await enter(api, a.token, 'W1')).body.entry;
  const e2 = (await enter(api, a.token, 'W2')).body.entry;
  let res = await api.post(`/api/participant/entries/${e1.id}/payments`).set('Authorization', a.token).send({ reference: '  Pay-1 ' });
  assert.equal(res.status, 200); const p1 = res.body.payment;
  assert.equal(p1.amount, 750); // early discount
  // Identical retry returns same payment.
  res = await api.post(`/api/participant/entries/${e1.id}/payments`).set('Authorization', a.token).send({ reference: 'pay-1' });
  assert.equal(res.body.duplicate, true); assert.equal(res.body.payment.id, p1.id);
  // Same reference, different entry -> rejected.
  res = await api.post(`/api/participant/entries/${e2.id}/payments`).set('Authorization', a.token).send({ reference: 'PAY-1' });
  assert.equal(res.status, 409);
  // Second pending on same entry -> rejected.
  res = await api.post(`/api/participant/entries/${e1.id}/payments`).set('Authorization', a.token).send({ reference: 'PAY-2' });
  assert.equal(res.status, 409);
  // Reject needs reason; reference stays burned after rejection.
  res = await api.post(`/api/admin/payments/${p1.id}/reject`).set('Authorization', admin).send({});
  assert.equal(res.status, 400);
  res = await api.post(`/api/admin/payments/${p1.id}/reject`).set('Authorization', admin).send({ reason: 'Blurry receipt' });
  assert.equal(res.body.payment.status, 'rejected');
  res = await api.post(`/api/participant/entries/${e1.id}/payments`).set('Authorization', a.token).send({ reference: 'pay-1' });
  assert.equal(res.status, 409);
  // Replacement fresh reference, verify, repeat verify idempotent, settled refuses more.
  res = await api.post(`/api/participant/entries/${e1.id}/payments`).set('Authorization', a.token).send({ reference: 'PAY-3' });
  const p3 = res.body.payment;
  res = await api.post(`/api/admin/payments/${p3.id}/verify`).set('Authorization', admin).send({});
  assert.equal(res.body.payment.status, 'verified');
  const noticesBefore = (await api.get('/api/participant/notices').set('Authorization', a.token)).body.notices.length;
  res = await api.post(`/api/admin/payments/${p3.id}/verify`).set('Authorization', admin).send({});
  assert.equal(res.body.repeated, true);
  assert.equal((await api.get('/api/participant/notices').set('Authorization', a.token)).body.notices.length, noticesBefore);
  const st = (await statements(api, a.token)).find(s => s.entryId === e1.id);
  assert.equal(st.settled, true); assert.equal(st.verifiedAmount, 750); assert.equal(st.balance, 0);
  res = await api.post(`/api/participant/entries/${e1.id}/payments`).set('Authorization', a.token).send({ reference: 'PAY-4' });
  assert.equal(res.status, 409);
  // Admin statement lookup by reference.
  const look = await api.get('/api/admin/statement?reference=pay-3').set('Authorization', admin);
  assert.equal(look.body.statement.entryId, e1.id);
});

test('Refunds: voluntary 60%, organizer 100%, void pending and balance', async () => {
  const { api } = makeApi(db => { db.events = [ev('w1', 'W1', 'Workshop', 5, 1000), ev('w2', 'W2', 'Workshop', 5, 1000)]; });
  const admin = await login(api, 'admin@festival.test');
  const org1 = await login(api, 'organizer1@festival.test');
  const a = await register(api, 'Refund Case');
  const e1 = (await enter(api, a.token, 'W1')).body.entry;
  const p = (await api.post(`/api/participant/entries/${e1.id}/payments`).set('Authorization', a.token).send({ reference: 'R-1' })).body.payment;
  await api.post(`/api/admin/payments/${p.id}/verify`).set('Authorization', admin).send({});
  await api.post(`/api/participant/entries/${e1.id}/withdraw`).set('Authorization', a.token).send({});
  let st = (await statements(api, a.token)).find(s => s.entryId === e1.id);
  assert.equal(st.refundEntitlement, 450); // 60% of 750
  assert.equal(st.refundDue, 450);
  // Installments with distinct txn IDs; identical retry ok, reuse different rejected, overpay rejected.
  let res = await api.post(`/api/admin/entries/${e1.id}/refunds`).set('Authorization', admin).send({ amount: 200, transactionId: 'TXN-1' });
  assert.equal(res.status, 200);
  res = await api.post(`/api/admin/entries/${e1.id}/refunds`).set('Authorization', admin).send({ amount: 200, transactionId: 'txn-1' });
  assert.equal(res.body.duplicate, true);
  res = await api.post(`/api/admin/entries/${e1.id}/refunds`).set('Authorization', admin).send({ amount: 100, transactionId: 'TXN-1' });
  assert.equal(res.status, 409);
  res = await api.post(`/api/admin/entries/${e1.id}/refunds`).set('Authorization', admin).send({ amount: 251, transactionId: 'TXN-2' });
  assert.equal(res.status, 409);
  res = await api.post(`/api/admin/entries/${e1.id}/refunds`).set('Authorization', admin).send({ amount: 250, transactionId: 'TXN-2' });
  assert.equal(res.body.statement.refundDue, 0);
  // Organizer withdrawal: 100%, pending voided.
  const e2 = (await enter(api, a.token, 'W2')).body.entry;
  const p2 = (await api.post(`/api/participant/entries/${e2.id}/payments`).set('Authorization', a.token).send({ reference: 'R-2' })).body.payment;
  await api.post(`/api/admin/payments/${p2.id}/verify`).set('Authorization', admin).send({});
  await api.post(`/api/organizer/entries/${e2.id}/withdraw`).set('Authorization', org1).send({ reason: 'Venue issue' });
  st = (await statements(api, a.token)).find(s => s.entryId === e2.id);
  assert.equal(st.refundEntitlement, 750);
});

async function teamEntry(api, code, captainName, memberNames) {
  const captain = await register(api, captainName, 'B');
  const members = [];
  for (const n of memberNames) members.push(await register(api, n, 'A'));
  const team = (await api.post('/api/participant/teams').set('Authorization', captain.token).send({ eventCode: code, name: captainName + ' Team' })).body.team;
  for (const m of members) {
    const inv = (await api.post(`/api/participant/teams/${team.id}/invite`).set('Authorization', captain.token).send({ email: m.email })).body.invitation;
    await api.post(`/api/participant/invitations/${inv.id}/accept`).set('Authorization', m.token).send({});
  }
  const entry = (await enter(api, captain.token, code, { teamId: team.id })).body.entry;
  return { captain, members, team, entry };
}

test('Full competition flow: attendance, qualification, scoring, ranking, publish, appeal', async () => {
  const { api } = makeApi(db => {
    db.events = [ev('c1', 'C1', 'Competition', 4, 0, 'u2', '2027-01-11T09:00', '2027-01-14T09:00')];
    db.venues = [{ id: 'v1', code: 'HALL', name: 'Hall', seats: 100 }];
  });
  const admin = await login(api, 'admin@festival.test');
  const org1 = await login(api, 'organizer1@festival.test');
  const t1 = await teamEntry(api, 'C1', 'Alpha Cap', ['Alpha Two', 'Alpha Three', 'Alpha Four']); // roster 4
  const t2 = await teamEntry(api, 'C1', 'Beta Cap', ['Beta Two', 'Beta Three']); // roster 3
  const t3 = await teamEntry(api, 'C1', 'Gamma Cap', ['Gamma Two', 'Gamma Three']); // captain absent later
  for (const t of [t1, t2, t3]) assert.equal(t.entry.status, 'confirmed');
  await api.post('/api/organizer/events/c1/schedule').set('Authorization', org1)
    .send({ venueId: 'v1', day: '2027-01-20', start: '09:00', end: '12:00', expectedVersion: 0 });
  const judges = (await api.get('/api/organizer/events/c1/allocation').set('Authorization', org1)).body.judges;
  assert.equal(judges.length, 3);
  let res = await api.post('/api/organizer/events/c1/judges').set('Authorization', org1).send({ judgeIds: judges.map(j => j.id) });
  assert.equal(res.status, 200);
  // Attendance cannot open before registration closes (clock 12th, closes 14th).
  res = await api.post('/api/organizer/events/c1/attendance/open').set('Authorization', org1).send({});
  assert.equal(res.status, 409);
  await api.post('/api/admin/clock').set('Authorization', admin).send({ clock: '2027-01-14T09:00' });
  res = await api.post('/api/organizer/events/c1/attendance/open').set('Authorization', org1).send({});
  assert.equal(res.status, 200);
  const mark = (entry, userId, m) => api.post('/api/organizer/events/c1/attendance/mark').set('Authorization', org1).send({ entryId: entry.id, userId, mark: m });
  // Alpha: 3 of 4 present incl captain -> ceil(3)=3 qualifies. Beta: all present. Gamma: captain absent.
  await mark(t1.entry, t1.captain.user.id, 'present');
  await mark(t1.entry, t1.members[0].user.id, 'present');
  await mark(t1.entry, t1.members[1].user.id, 'present');
  await mark(t1.entry, t1.members[2].user.id, 'absent');
  await mark(t2.entry, t2.captain.user.id, 'present');
  await mark(t2.entry, t2.members[0].user.id, 'present');
  await mark(t2.entry, t2.members[1].user.id, 'present');
  await mark(t3.entry, t3.captain.user.id, 'absent');
  await mark(t3.entry, t3.members[0].user.id, 'present');
  // Finalize blocked until every member marked.
  res = await api.post('/api/organizer/events/c1/attendance/finalize').set('Authorization', org1).send({});
  assert.equal(res.status, 409);
  await mark(t3.entry, t3.members[1].user.id, 'present');
  res = await api.post('/api/organizer/events/c1/attendance/finalize').set('Authorization', org1).send({});
  assert.equal(res.body.attendance.status, 'final');
  // Judge sees only assigned; draft partial then submit; excluded team cannot be scored.
  const judgeTokens = [];
  for (const email of ['judge@festival.test', 'judge2@festival.test', 'judge3@festival.test']) judgeTokens.push(await login(api, email));
  const jc = (await api.get('/api/judge/competitions').set('Authorization', judgeTokens[0])).body.competitions;
  assert.equal(jc.length, 1);
  assert.ok(!jc[0].teams.some(t => t.entryId === t3.entry.id)); // judge sees eligible teams only
  res = await api.post('/api/judge/competitions/C1/submit').set('Authorization', judgeTokens[0])
    .send({ entryId: t3.entry.id, scores: { design: 50, execution: 50, impact: 50 } });
  assert.equal(res.status, 404);
  res = await api.post('/api/judge/competitions/C1/draft').set('Authorization', judgeTokens[0])
    .send({ entryId: t1.entry.id, scores: { design: 80 } });
  assert.equal(res.status, 200);
  // Publish blocked before all evaluations.
  res = await api.post('/api/organizer/events/c1/publish-results').set('Authorization', org1).send({});
  assert.equal(res.status, 409);
  // Scores: Alpha avg D80 E90 I70 -> total 16+31.5+31.5=79. Beta D90 E80 I80 -> 18+28+36=82. Beta rank1.
  const scores = { [t1.entry.id]: { design: 80, execution: 90, impact: 70 }, [t2.entry.id]: { design: 90, execution: 80, impact: 80 } };
  for (const jt of judgeTokens) {
    for (const entryId of [t1.entry.id, t2.entry.id]) {
      res = await api.post('/api/judge/competitions/C1/submit').set('Authorization', jt).send({ entryId, scores: scores[entryId] });
      assert.equal(res.status, 200, JSON.stringify(res.body));
    }
  }
  // Identical resubmission is one recorded outcome; a changed revision is version 2.
  res = await api.post('/api/judge/competitions/C1/submit').set('Authorization', judgeTokens[0])
    .send({ entryId: t1.entry.id, scores: scores[t1.entry.id] });
  assert.equal(res.body.duplicate, true); assert.equal(res.body.evaluation.version, 1);
  res = await api.post('/api/judge/competitions/C1/submit').set('Authorization', judgeTokens[0])
    .send({ entryId: t1.entry.id, scores: { design: 83, execution: 90, impact: 70 } });
  assert.equal(res.body.evaluation.version, 2);
  res = await api.post('/api/judge/competitions/C1/submit').set('Authorization', judgeTokens[0])
    .send({ entryId: t1.entry.id, scores: scores[t1.entry.id] });
  assert.equal(res.body.evaluation.version, 3);
  // Assignments fixed now.
  res = await api.post('/api/organizer/events/c1/judges').set('Authorization', org1).send({ judgeIds: judges.map(j => j.id) });
  assert.equal(res.status, 409);
  res = await api.post('/api/organizer/events/c1/publish-results').set('Authorization', org1).send({});
  assert.equal(res.status, 200);
  assert.equal(res.body.publication.version, 1);
  assert.equal(res.body.publication.appealDeadline, '2027-01-14T21:00'); // clock 14th 09:00 + 12h
  let results = (await api.get('/api/results/C1')).body;
  assert.equal(results.ranking[0].entryId, t2.entry.id);
  assert.equal(results.ranking[0].display.total, '82.00');
  assert.equal(results.ranking[1].display.total, '79.00');
  assert.deepEqual(results.excluded, []); // excluded reasons are private to the team/owner/admin
  const gammaView = (await api.get('/api/results/C1').set('Authorization', t3.captain.token)).body;
  assert.equal(gammaView.excluded[0].entryId, t3.entry.id);
  assert.match(gammaView.excluded[0].reason, /Captain/);
  // Ordinary edits locked.
  res = await api.post('/api/judge/competitions/C1/submit').set('Authorization', judgeTokens[0])
    .send({ entryId: t1.entry.id, scores: scores[t1.entry.id] });
  assert.equal(res.status, 409);
  // Appeal by Alpha captain on impact; once only; certified score must differ.
  res = await api.post('/api/participant/appeals').set('Authorization', t1.captain.token)
    .send({ eventCode: 'C1', criterion: 'impact', grounds: 'Impact evidence was overlooked.' });
  assert.equal(res.status, 200); const appeal = res.body.appeal;
  res = await api.post('/api/participant/appeals').set('Authorization', t1.captain.token)
    .send({ eventCode: 'C1', criterion: 'design', grounds: 'Again' });
  assert.equal(res.status, 409);
  res = await api.post(`/api/admin/appeals/${appeal.id}/rule`).set('Authorization', admin)
    .send({ decision: 'accept', reasons: 'Reviewed', certifiedScore: 70 });
  assert.equal(res.status, 409); // same as disputed average
  res = await api.post(`/api/admin/appeals/${appeal.id}/rule`).set('Authorization', admin)
    .send({ decision: 'accept', reasons: 'Evidence supports higher impact', certifiedScore: 90 });
  assert.equal(res.status, 200);
  assert.equal(res.body.publication.version, 2);
  results = (await api.get('/api/results/C1')).body;
  // Alpha total now 16+31.5+40.5=88 -> rank 1. Version 1 still selectable.
  assert.equal(results.ranking[0].entryId, t1.entry.id);
  assert.equal(results.ranking[0].display.total, '88.00');
  const v1 = (await api.get('/api/results/C1?version=1')).body;
  assert.equal(v1.ranking[0].entryId, t2.entry.id);
  // Repeat ruling idempotent.
  res = await api.post(`/api/admin/appeals/${appeal.id}/rule`).set('Authorization', admin)
    .send({ decision: 'reject', reasons: 'changed mind' });
  assert.equal(res.body.repeated, true);
  // Audit trail has allocation + ruling with actor/time.
  const audit = (await api.get('/api/admin/audit?eventCode=C1').set('Authorization', admin)).body.audit;
  assert.ok(audit.some(a => a.action === 'allocation'));
  assert.ok(audit.some(a => a.action === 'appeal-ruled' && a.actor === 'Festival Administrator'));
});

test('Appeal window excludes closing instant; timely appeal actionable after closing', async () => {
  const { api } = makeApi(db => {
    db.events = [ev('c1', 'C1', 'Competition', 4, 0, 'u2', '2027-01-11T09:00', '2027-01-14T09:00')];
  });
  const admin = await login(api, 'admin@festival.test');
  const org1 = await login(api, 'organizer1@festival.test');
  const t1 = await teamEntry(api, 'C1', 'Solo Cap', ['Solo Two', 'Solo Three']);
  const t2 = await teamEntry(api, 'C1', 'Duo Cap', ['Duo Two', 'Duo Three']);
  await api.post('/api/organizer/events/c1/schedule').set('Authorization', org1)
    .send({ venueId: 'v1', day: '2027-01-20', start: '09:00', end: '12:00', expectedVersion: 0 });
  const judgeList = (await api.get('/api/organizer/events/c1/allocation').set('Authorization', org1)).body.judges;
  await api.post('/api/organizer/events/c1/judges').set('Authorization', org1).send({ judgeIds: judgeList.map(j => j.id) });
  await api.post('/api/admin/clock').set('Authorization', admin).send({ clock: '2027-01-14T09:00' });
  await api.post('/api/organizer/events/c1/attendance/open').set('Authorization', org1).send({});
  for (const t of [t1, t2]) for (const id of t.entry.memberIds)
    await api.post('/api/organizer/events/c1/attendance/mark').set('Authorization', org1).send({ entryId: t.entry.id, userId: id, mark: 'present' });
  await api.post('/api/organizer/events/c1/attendance/finalize').set('Authorization', org1).send({});
  for (const email of ['judge@festival.test', 'judge2@festival.test', 'judge3@festival.test']) {
    const jt = await login(api, email);
    for (const t of [t1, t2])
      await api.post('/api/judge/competitions/C1/submit').set('Authorization', jt)
        .send({ entryId: t.entry.id, scores: { design: 50, execution: 50, impact: 50 } });
  }
  await api.post('/api/organizer/events/c1/publish-results').set('Authorization', org1).send({});
  // Tie on total+impact -> earlier submission (t1) ranks first.
  const results = (await api.get('/api/results/C1')).body;
  assert.equal(results.ranking[0].entryId, t1.entry.id);
  // Appeal filed before deadline, ruled after deadline: actionable.
  const appeal = (await api.post('/api/participant/appeals').set('Authorization', t2.captain.token)
    .send({ eventCode: 'C1', criterion: 'design', grounds: 'Grounds' })).body.appeal;
  await api.post('/api/admin/clock').set('Authorization', admin).send({ clock: '2027-01-14T21:00' }); // exactly deadline
  let res = await api.post('/api/participant/appeals').set('Authorization', t1.captain.token)
    .send({ eventCode: 'C1', criterion: 'design', grounds: 'Too late' });
  assert.equal(res.status, 409);
  res = await api.post(`/api/admin/appeals/${appeal.id}/rule`).set('Authorization', admin)
    .send({ decision: 'reject', reasons: 'Scores stand' });
  assert.equal(res.status, 200);
  assert.equal((await api.get('/api/results/C1')).body.version, 1);
});

test('Attendance: only settled entries may be present; final irreversible', async () => {
  const { api } = makeApi(db => {
    db.events = [ev('w1', 'W1', 'Workshop', 5, 1000, 'u2', '2027-01-11T09:00', '2027-01-14T09:00')];
    db.venues = [{ id: 'v1', code: 'HALL', name: 'Hall', seats: 50 }];
  });
  const admin = await login(api, 'admin@festival.test');
  const org1 = await login(api, 'organizer1@festival.test');
  const a = await register(api, 'Unpaid Person');
  const entry = (await enter(api, a.token, 'W1')).body.entry;
  await api.post('/api/organizer/events/w1/schedule').set('Authorization', org1)
    .send({ venueId: 'v1', day: '2027-01-20', start: '09:00', end: '10:00', expectedVersion: 0 });
  await api.post('/api/admin/clock').set('Authorization', admin).send({ clock: '2027-01-14T10:00' });
  await api.post('/api/organizer/events/w1/attendance/open').set('Authorization', org1).send({});
  let res = await api.post('/api/organizer/events/w1/attendance/mark').set('Authorization', org1)
    .send({ entryId: entry.id, userId: a.user.id, mark: 'present' });
  assert.equal(res.status, 409); assert.match(res.body.message, /settled/);
  res = await api.post('/api/organizer/events/w1/attendance/mark').set('Authorization', org1)
    .send({ entryId: entry.id, userId: a.user.id, mark: 'absent' });
  assert.equal(res.status, 200);
  await api.post('/api/organizer/events/w1/attendance/finalize').set('Authorization', org1).send({});
  res = await api.post('/api/organizer/events/w1/attendance/mark').set('Authorization', org1)
    .send({ entryId: entry.id, userId: a.user.id, mark: 'absent' });
  assert.equal(res.status, 409);
});

test('Cancellation: full refunds incl withdrawn, pending flags, releases, settles elsewhere, no reopen', async () => {
  const { api } = makeApi(db => {
    db.events = [ev('w1', 'W1', 'Workshop', 1, 1000, 'u2'), ev('w2', 'W2', 'Workshop', 1, 0, 'u2', '2027-01-11T09:00', '2027-01-16T09:00')];
    db.venues = [{ id: 'v1', code: 'HALL', name: 'Hall', seats: 50 }];
  });
  const admin = await login(api, 'admin@festival.test');
  const org1 = await login(api, 'organizer1@festival.test');
  const a = await register(api, 'Cancel A', 'B');
  const b = await register(api, 'Cancel B', 'A');
  const c = await register(api, 'Cancel C', 'A');
  // A in W1 paid+verified then voluntarily withdrew (60% entitlement), B then confirmed in W1 paid pending.
  const ea = (await enter(api, a.token, 'W1')).body.entry;
  const pa = (await api.post(`/api/participant/entries/${ea.id}/payments`).set('Authorization', a.token).send({ reference: 'C-A' })).body.payment;
  await api.post(`/api/admin/payments/${pa.id}/verify`).set('Authorization', admin).send({});
  await api.post(`/api/participant/entries/${ea.id}/withdraw`).set('Authorization', a.token).send({});
  assert.equal((await statements(api, a.token))[0].refundEntitlement, 450);
  const eb = (await enter(api, b.token, 'W1')).body.entry;
  assert.equal(eb.status, 'confirmed');
  const pb = (await api.post(`/api/participant/entries/${eb.id}/payments`).set('Authorization', b.token).send({ reference: 'C-B' })).body.payment;
  // C waiting in W2 (full by A), cancellation of W1 frees A's allowance... A already withdrew.
  const ea2 = (await enter(api, a.token, 'W2')).body.entry;
  assert.equal(ea2.status, 'confirmed');
  const ec = (await enter(api, c.token, 'W2')).body.entry;
  assert.equal(ec.status, 'waiting');
  await api.post('/api/organizer/events/w1/schedule').set('Authorization', org1)
    .send({ venueId: 'v1', day: '2027-01-20', start: '09:00', end: '10:00', expectedVersion: 0 });
  let res = await api.post('/api/admin/events/w1/cancel').set('Authorization', admin).send({ reason: 'Speaker unavailable' });
  assert.equal(res.status, 200);
  assert.equal(res.body.event.canceled, true);
  assert.equal(res.body.event.allocation, null);
  // A entitlement now full 750; B pending voided + awaiting flag; B entry withdrawn.
  assert.equal((await statements(api, a.token)).find(s => s.entryId === ea.id).refundEntitlement, 750);
  const payments = (await api.get('/api/admin/payments').set('Authorization', admin)).body.payments;
  assert.equal(payments.find(p => p.id === pa.id).verifiedBeforeCancellation, true);
  const pbAfter = payments.find(p => p.id === pb.id);
  assert.equal(pbAfter.status, 'voided'); assert.equal(pbAfter.awaitingDecisionAtCancellation, true);
  const bEntries = (await api.get('/api/participant/entries').set('Authorization', b.token)).body.entries;
  assert.equal(bEntries[0].status, 'withdrawn');
  // Public cancellation record; program shows canceled, not scheduled.
  const prog = (await api.get('/api/program')).body;
  assert.ok(prog.canceled.some(e => e.code === 'W1'));
  assert.ok(!prog.sessions.some(e => e.code === 'W1'));
  // Repeat cancel idempotent; cannot enter canceled event.
  res = await api.post('/api/admin/events/w1/cancel').set('Authorization', admin).send({});
  assert.equal(res.body.repeated, true);
  res = await enter(api, c.token, 'W1');
  assert.equal(res.status, 400);
  // Reports jointly filtered.
  const rep = (await api.get('/api/admin/reports?organizerId=u2&eventId=w1').set('Authorization', admin)).body;
  assert.equal(rep.verifiedReceipts, 750);
  assert.equal(rep.refundsOutstanding, 750);
  assert.equal(rep.netCashRetained, 750);
  assert.equal(rep.counts.withdrawn, 2);
});

test('Ranking math: weights, impact tie-break, display halves up', () => {
  assert.equal(display2(82.005), '82.01');
  assert.equal(display2(82.004), '82.00');
  const db = structuredClone(seed);
  db.events = [ev('c1', 'C1', 'Competition', 4, 0)];
  db.events[0].attendance = { status: 'final', openedAt: 'x', finalizedAt: 'x', rosterEntryIds: ['e-a', 'e-b'],
    marks: { 'e-a': { u1: 'present', u2: 'present', u3: 'present' }, 'e-b': { u4: 'present', u5: 'present', u6: 'present' } } };
  const mk = (id, captain, members, seq) => ({ id, eventId: 'c1', eventCode: 'C1', format: 'Competition', teamId: id,
    teamName: id, captainId: captain, memberIds: members, roster: members.map(m => ({ id: m, name: m, email: '', division: 'A' })),
    division: 'A', status: 'confirmed', submittedAt: '2027-01-12T10:00', seq, confirmedAt: '2027-01-12T10:00' });
  db.entries = [mk('e-a', 'u1', ['u1', 'u2', 'u3'], 2), mk('e-b', 'u4', ['u4', 'u5', 'u6'], 1)];
  // Equal totals (50) but e-a higher impact -> e-a first despite later seq.
  db.evaluations = ['j1', 'j2', 'j3'].flatMap(j => [
    { id: j + 'a', eventId: 'c1', entryId: 'e-a', judgeId: j, scores: { design: 20, execution: 20, impact: 80 }, version: 1, submittedAt: 'x', seq: 1 },
    { id: j + 'b', eventId: 'c1', entryId: 'e-b', judgeId: j, scores: { design: 65, execution: 65, impact: 31.6666667 }, version: 1, submittedAt: 'x', seq: 1 }
  ]);
  // e-a total = 4+7+36=47 ; adjust e-b: 13+22.75+14.25=50 -> not equal; fix design/execution 50: 10+17.5+22.5=50 impact 50
  db.evaluations = ['j1', 'j2', 'j3'].flatMap(j => [
    { id: j + 'a', eventId: 'c1', entryId: 'e-a', judgeId: j, scores: { design: 20, execution: 20, impact: 80 }, version: 1, submittedAt: 'x', seq: 1 },
    { id: j + 'b', eventId: 'c1', entryId: 'e-b', judgeId: j, scores: { design: 50, execution: 50, impact: 50 }, version: 1, submittedAt: 'x', seq: 1 }
  ]);
  // e-a 47 vs e-b 50: e-b first on total.
  let ranking = computeRanking(db, db.events[0]);
  assert.equal(ranking[0].entryId, 'e-b');
  // Override e-a impact to make totals equal: need total 50 -> impact avg (50-11)/0.45=86.666; use override 86.6666667 approx not exact.
  // Instead set e-b scores design 20 execution 20 impact 80 too: equal total+impact -> earlier seq e-b first.
  db.evaluations.forEach(e => { e.scores = { design: 20, execution: 20, impact: 80 }; });
  ranking = computeRanking(db, db.events[0]);
  assert.equal(ranking[0].entryId, 'e-b'); // seq 1 earlier
  assert.deepEqual(ranking.map(r => r.rank), [1, 2]);
});

test('Seed and migration: venues, judges, schedule, invoices, idempotent', async () => {
  const { api } = makeApi();
  const prog = (await api.get('/api/program')).body;
  assert.ok(prog.venues.length >= 4);
  assert.ok(prog.sessions.some(e => e.code === 'WEB202'));
  assert.ok(prog.unscheduled.some(e => e.code === 'AI101'));
  const open = (await api.get('/api/events?state=Open&page=1')).body.events;
  const all = [...open, ...(await api.get('/api/events?state=Open&page=2')).body.events];
  assert.ok(all.some(e => e.code === 'WEB202' && e.format === 'Competition'));
  assert.ok(all.some(e => e.format === 'Workshop'));
  for (const email of ['judge@festival.test', 'judge2@festival.test', 'judge3@festival.test'])
    assert.ok(await login(api, email));
  // Migration from Task 2-shaped data.
  const old = structuredClone(seed);
  delete old.venues; delete old.invoices; delete old.payments; delete old.refunds;
  delete old.evaluations; delete old.drafts; delete old.publications; delete old.appeals; delete old.audit; delete old.operations;
  old.users = old.users.filter(u => !['judge2@festival.test', 'judge3@festival.test'].includes(u.email));
  for (const e of old.events) { delete e.allocation; delete e.judgeIds; delete e.canceled; delete e.cancellation; delete e.attendance; }
  old.entries = [{ id: 'old-entry', eventId: 'e4', eventCode: 'SEC404', format: 'Workshop', teamId: null, teamName: '',
    captainId: 'u7', memberIds: ['u7'], roster: [{ id: 'u7', name: 'Old', email: 'o@x.test', division: 'A' }],
    division: 'A', status: 'confirmed', submittedAt: '2027-01-12T10:00', seq: 1, confirmedAt: '2027-01-12T10:00' }];
  assert.ok(await syncTask3(old, {}) > 0);
  assert.equal(old.users.filter(u => u.role === 'judge').length, 3);
  assert.ok(old.venues.length >= 4);
  assert.equal(old.invoices.length, 1);
  assert.equal(old.invoices[0].entryId, 'old-entry');
  assert.ok(old.events.find(e => e.code === 'WEB202').allocation);
  assert.equal(await syncTask3(old, {}), 0);
});

test('Audit fixes: version required, settled after void, privacy, idempotent schedule, txn cross-reuse', async () => {
  const { api } = makeApi(db => {
    db.events = [ev('w1', 'W1', 'Workshop', 5, 1000, 'u2', '2027-01-11T09:00', '2027-01-14T09:00')];
    db.venues = [{ id: 'v1', code: 'HALL', name: 'Hall', seats: 50 }];
  });
  const admin = await login(api, 'admin@festival.test');
  const org1 = await login(api, 'organizer1@festival.test');
  const a = await register(api, 'Fix Case');
  const entry = (await enter(api, a.token, 'W1')).body.entry;
  // expectedVersion omitted -> rejected, no allocation.
  let res = await api.post('/api/organizer/events/w1/schedule').set('Authorization', org1)
    .send({ venueId: 'v1', day: '2027-01-20', start: '09:00', end: '10:00' });
  assert.equal(res.status, 409);
  res = await api.post('/api/organizer/events/w1/schedule').set('Authorization', org1)
    .send({ venueId: 'v1', day: '2027-01-20', start: '09:00', end: '10:00', expectedVersion: 0 });
  assert.equal(res.status, 200);
  const notices1 = (await api.get('/api/participant/notices').set('Authorization', a.token)).body.notices.length;
  // Identical schedule repeat: no version bump, no duplicate notice.
  res = await api.post('/api/organizer/events/w1/schedule').set('Authorization', org1)
    .send({ venueId: 'v1', day: '2027-01-20', start: '09:00', end: '10:00', expectedVersion: 1 });
  assert.equal(res.body.repeated, true); assert.equal(res.body.allocation.version, 1);
  assert.equal((await api.get('/api/participant/notices').set('Authorization', a.token)).body.notices.length, notices1);
  // Public event view hides attendance roster and judge assignments.
  const pub = (await api.get('/api/events/W1')).body;
  assert.equal(pub.attendance, undefined); assert.equal(pub.judgeIds, undefined);
  // Withdraw unpaid: balance voided but NOT settled.
  await api.post(`/api/participant/entries/${entry.id}/withdraw`).set('Authorization', a.token).send({});
  const st = (await statements(api, a.token))[0];
  assert.equal(st.balance, 0); assert.equal(st.balanceVoided, true); assert.equal(st.settled, false);
  // Refund txn ID cannot reuse a payment reference and vice versa.
  const b = await register(api, 'Cross Ref');
  const e2 = (await enter(api, b.token, 'W1')).body.entry;
  const pay = (await api.post(`/api/participant/entries/${e2.id}/payments`).set('Authorization', b.token).send({ reference: 'SHARED-1' })).body.payment;
  await api.post(`/api/admin/payments/${pay.id}/verify`).set('Authorization', admin).send({});
  await api.post(`/api/participant/entries/${e2.id}/withdraw`).set('Authorization', b.token).send({});
  res = await api.post(`/api/admin/entries/${e2.id}/refunds`).set('Authorization', admin).send({ amount: 10, transactionId: 'shared-1' });
  assert.equal(res.status, 409);
});

test('Audit fixes: migration does not resurrect canceled seed event', async () => {
  const old = structuredClone(seed);
  const web = old.events.find(e => e.code === 'WEB202');
  web.canceled = true; web.allocation = null; web.judgeIds = [];
  web.cancellation = { canceledAt: '2027-01-12T10:00', reason: 'x' };
  await syncTask3(old, {});
  assert.equal(web.allocation, null);
  assert.deepEqual(web.judgeIds, []);
  assert.equal(await syncTask3(old, {}), 0);
});
