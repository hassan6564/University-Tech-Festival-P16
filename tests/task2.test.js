import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../backend/app.js';
import { memoryStore } from '../backend/store.js';
import { initialData, syncTask2 } from '../backend/seed.js';
import { randomUUID } from 'node:crypto';

const PW = randomUUID();
const seed = await initialData({ demo: true, demoPassword: PW });
function makeApi(mutate) {
  const db = structuredClone(seed);
  if (mutate) mutate(db);
  return request(createApp(memoryStore(db), 'test-jwt-secret-do-not-use-in-production'));
}
async function register(api, name, division = 'A') {
  const email = name.toLowerCase().replace(/\s+/g, '.') + '@uni.test';
  const res = await api.post('/api/auth/register').send({ name, email, password: PW, university: 'University', division });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return { token: 'Bearer ' + res.body.token, user: res.body.user, email };
}
async function login(api, email) {
  const res = await api.post('/api/auth/login').send({ email, password: PW });
  assert.equal(res.status, 200);
  return 'Bearer ' + res.body.token;
}
const enter = (api, token, code, body = {}) => api.post('/api/participant/events/' + code + '/enter').set('Authorization', token).send(body);
const notices = async (api, token) => (await api.get('/api/participant/notices').set('Authorization', token)).body;
// Small open workshops W1..W5 (capacity 1) plus open competition C1.
function smallFestival(db) {
  db.events = [
    ...[1, 2, 3, 4, 5].map(i => ({ id: 'w' + i, ownerId: 'u2', code: 'W' + i, title: 'Workshop ' + i, description: 'd', format: 'Workshop', capacity: 1, fee: 0, opensAt: '2027-01-11T09:00', closesAt: '2027-01-1' + (3 + i) + 'T09:00', published: true })),
    { id: 'c1', ownerId: 'u3', code: 'C1', title: 'Competition 1', description: 'd', format: 'Competition', capacity: 1, fee: 0, opensAt: '2027-01-11T09:00', closesAt: '2027-01-16T09:00', published: true },
    { id: 'c2', ownerId: 'u3', code: 'C2', title: 'Competition 2', description: 'd', format: 'Competition', capacity: 2, fee: 0, opensAt: '2027-01-14T09:00', closesAt: '2027-01-17T09:00', published: true }
  ];
}

test('Seed leaves a workshop and a competition open; migration initializes Task 2 data', async () => {
  const api = makeApi();
  const events = (await api.get('/api/events?state=Open&page=1')).body.events;
  assert.ok(events.some(e => e.format === 'Workshop'), 'open workshop');
  const all = [...events, ...(await api.get('/api/events?state=Open&page=2')).body.events];
  assert.ok(all.some(e => e.format === 'Competition' && e.code === 'WEB202'), 'open competition WEB202');
  const old = structuredClone(seed);
  delete old.teams; delete old.entries; delete old.invitations; delete old.notices; delete old.sequence;
  const web = old.events.find(e => e.code === 'WEB202');
  web.opensAt = '2027-01-14T09:00'; web.closesAt = '2027-01-16T18:00';
  assert.ok(syncTask2(old) > 0);
  assert.equal(web.opensAt, '2027-01-11T09:00');
  assert.deepEqual(old.entries, []);
  assert.equal(syncTask2(old), 0);
});

test('Allowance: 3 confirmed max, decline when place available, waiting allowed when full', async () => {
  const api = makeApi(smallFestival);
  const a = await register(api, 'Ann A', 'A');
  const b = await register(api, 'Bob B', 'B');
  for (const code of ['W1', 'W2', 'W3']) {
    const res = await enter(api, a.token, code);
    assert.equal(res.body.entry.status, 'confirmed');
  }
  let mine = (await api.get('/api/participant/entries').set('Authorization', a.token)).body;
  assert.deepEqual(mine.allowance, { confirmed: 3, limit: 3, remaining: 0 });
  // Vacancy available + at limit => declined, no allowance consumed, notice sent.
  const declined = await enter(api, a.token, 'W4');
  assert.equal(declined.body.entry.status, 'declined');
  // Full event + at limit => waiting allowed.
  assert.equal((await enter(api, b.token, 'W5')).body.entry.status, 'confirmed');
  const waiting = await enter(api, a.token, 'W5');
  assert.equal(waiting.body.entry.status, 'waiting');
  mine = (await api.get('/api/participant/entries').set('Authorization', a.token)).body;
  assert.equal(mine.allowance.confirmed, 3);
  // Duplicate submission never creates a second active entry, no extra notice.
  const before = (await notices(api, a.token)).notices.length;
  const dup = await enter(api, a.token, 'W5');
  assert.equal(dup.body.duplicate, true);
  assert.equal(dup.body.entry.id, waiting.body.entry.id);
  assert.equal((await notices(api, a.token)).notices.length, before);
  // Event detail shows vacancies, queue size, own status.
  const detail = (await api.get('/api/events/W5').set('Authorization', a.token)).body;
  assert.equal(detail.vacancies, 0); assert.equal(detail.queueSize, 1); assert.equal(detail.ownStatus, 'waiting');
});

test('Waiting priority B > C > A, same-minute sequence, blocked retains position, promotion skips blocked', async () => {
  const api = makeApi(smallFestival);
  const holder = await register(api, 'Holder H', 'A');
  const divA = await register(api, 'Div A', 'A');
  const divC = await register(api, 'Div C', 'C');
  const divB1 = await register(api, 'Div B One', 'B');
  const divB2 = await register(api, 'Div B Two', 'B');
  await enter(api, holder.token, 'W1');
  // Fill divB1 allowance so its waiting claim is blocked.
  for (const code of ['W2', 'W3', 'W4']) await enter(api, divB1.token, code);
  const eA = (await enter(api, divA.token, 'W1')).body.entry;
  const eC = (await enter(api, divC.token, 'W1')).body.entry;
  const eB1 = (await enter(api, divB1.token, 'W1')).body.entry;
  const eB2 = (await enter(api, divB2.token, 'W1')).body.entry;
  for (const e of [eA, eC, eB1, eB2]) assert.equal(e.status, 'waiting');
  const org = await login(api, 'organizer1@festival.test');
  let view = (await api.get('/api/organizer/events/w1/entries').set('Authorization', org)).body;
  const waitingIds = view.entries.filter(e => e.status === 'waiting').map(e => e.id);
  assert.deepEqual(waitingIds, [eB1.id, eB2.id, eC.id, eA.id]);
  const blocked = view.entries.find(e => e.id === eB1.id);
  assert.equal(blocked.blockingMembers.length, 1);
  assert.equal(blocked.blockingMembers[0].email, divB1.email);
  // Holder withdraws: blocked B1 skipped (keeps position), B2 promoted, ID/time preserved.
  const holderEntry = (await api.get('/api/participant/entries').set('Authorization', holder.token)).body.entries[0];
  await api.post('/api/participant/entries/' + holderEntry.id + '/withdraw').set('Authorization', holder.token).send({});
  view = (await api.get('/api/organizer/events/w1/entries').set('Authorization', org)).body;
  const byId = Object.fromEntries(view.entries.map(e => [e.id, e]));
  assert.equal(byId[eB2.id].status, 'confirmed');
  assert.equal(byId[eB2.id].submittedAt, eB2.submittedAt);
  assert.ok(byId[eB2.id].confirmedAt);
  assert.equal(byId[eB1.id].status, 'waiting');
  assert.equal(byId[eB1.id].queuePosition, 1);
  // B1 frees allowance by withdrawing W2; W1 still full so no promotion yet.
  const b1Entries = (await api.get('/api/participant/entries').set('Authorization', divB1.token)).body.entries;
  await api.post('/api/participant/entries/' + b1Entries.find(e => e.eventCode === 'W2').id + '/withdraw').set('Authorization', divB1.token).send({});
  // B2 withdraws from W1: B1 (now eligible, head of queue) promoted before C and A.
  const b2Entry = (await api.get('/api/participant/entries').set('Authorization', divB2.token)).body.entries[0];
  await api.post('/api/participant/entries/' + b2Entry.id + '/withdraw').set('Authorization', divB2.token).send({});
  view = (await api.get('/api/organizer/events/w1/entries').set('Authorization', org)).body;
  assert.equal(view.entries.find(e => e.id === eB1.id).status, 'confirmed');
  assert.equal(view.entries.find(e => e.id === eC.id).status, 'waiting');
  // Promotion notice received exactly once.
  const b1Notices = (await notices(api, divB1.token)).notices.filter(n => n.action === 'promotion');
  assert.equal(b1Notices.length, 1);
});

test('Cross-event settlement: latest closing event takes precedence after withdrawal', async () => {
  const api = makeApi(db => {
    smallFestival(db);
    // W4 closes 2027-01-17 (latest), W5 closes 2027-01-18... adjust: make W4 latest.
    db.events.find(e => e.code === 'W4').closesAt = '2027-01-19T09:00';
    db.events.find(e => e.code === 'W5').closesAt = '2027-01-15T09:00';
  });
  const w = await register(api, 'Wanda W', 'B');
  const f1 = await register(api, 'Filler One', 'A');
  const f2 = await register(api, 'Filler Two', 'A');
  await enter(api, f1.token, 'W4');
  await enter(api, f2.token, 'W5');
  for (const code of ['W1', 'W2', 'W3']) await enter(api, w.token, code); // at limit
  const waitLate = (await enter(api, w.token, 'W4')).body.entry;
  const waitEarly = (await enter(api, w.token, 'W5')).body.entry;
  assert.equal(waitLate.status, 'waiting'); assert.equal(waitEarly.status, 'waiting');
  // Both fillers withdraw: W blocked everywhere, vacancies remain.
  for (const f of [f1, f2]) {
    const e = (await api.get('/api/participant/entries').set('Authorization', f.token)).body.entries[0];
    await api.post('/api/participant/entries/' + e.id + '/withdraw').set('Authorization', f.token).send({});
  }
  // Wanda withdraws W1, freeing one allowance: latest-closing W4 wins it.
  const w1 = (await api.get('/api/participant/entries').set('Authorization', w.token)).body.entries.find(e => e.eventCode === 'W1');
  await api.post('/api/participant/entries/' + w1.id + '/withdraw').set('Authorization', w.token).send({});
  const mine = (await api.get('/api/participant/entries').set('Authorization', w.token)).body.entries;
  assert.equal(mine.find(e => e.id === waitLate.id).status, 'confirmed');
  assert.equal(mine.find(e => e.id === waitEarly.id).status, 'waiting');
});

test('Team lifecycle: form, invite, accept/decline/revoke, expiry on join, lock, enter, withdraw unlocks', async () => {
  const api = makeApi(smallFestival);
  const cap = await register(api, 'Cap C', 'B');
  const m1 = await register(api, 'Mem One', 'A');
  const m2 = await register(api, 'Mem Two', 'C');
  const m3 = await register(api, 'Mem Three', 'A');
  const other = await register(api, 'Other O', 'A');
  // Upcoming competition: team formation rejected, nothing changes.
  assert.equal((await api.post('/api/participant/teams').set('Authorization', cap.token).send({ eventCode: 'C2', name: 'Early' })).status, 400);
  const team = (await api.post('/api/participant/teams').set('Authorization', cap.token).send({ eventCode: 'C1', name: 'Alpha' })).body.team;
  assert.equal(team.captainId, cap.user.id);
  assert.equal(team.eventCode, 'C1');
  // Second team in same competition rejected.
  assert.equal((await api.post('/api/participant/teams').set('Authorization', cap.token).send({ eventCode: 'C1', name: 'Beta' })).status, 409);
  // Non-captain cannot invite.
  assert.equal((await api.post('/api/participant/teams/' + team.id + '/invite').set('Authorization', m1.token).send({ email: m2.email })).status, 403);
  const inv1 = (await api.post('/api/participant/teams/' + team.id + '/invite').set('Authorization', cap.token).send({ email: m1.email })).body.invitation;
  // Duplicate outstanding invitation rejected.
  assert.equal((await api.post('/api/participant/teams/' + team.id + '/invite').set('Authorization', cap.token).send({ email: m1.email })).status, 409);
  // Rival team invites m1 too; accepting Alpha expires the rival invitation.
  const rival = (await api.post('/api/participant/teams').set('Authorization', other.token).send({ eventCode: 'C1', name: 'Rival' })).body.team;
  const rivalInv = (await api.post('/api/participant/teams/' + rival.id + '/invite').set('Authorization', other.token).send({ email: m1.email })).body.invitation;
  // Only recipient may accept.
  assert.equal((await api.post('/api/participant/invitations/' + inv1.id + '/accept').set('Authorization', m2.token).send({})).status, 403);
  assert.equal((await api.post('/api/participant/invitations/' + inv1.id + '/accept').set('Authorization', m1.token).send({})).status, 200);
  const m1Inv = (await api.get('/api/participant/invitations').set('Authorization', m1.token)).body;
  assert.equal(m1Inv.received.find(i => i.id === rivalInv.id).status, 'expired');
  assert.equal(m1Inv.received.find(i => i.id === inv1.id).status, 'accepted');
  // Captain got acceptance notice; invitee got invitation notice.
  assert.ok((await notices(api, cap.token)).notices.some(n => n.action === 'invitation-accepted'));
  assert.ok((await notices(api, m1.token)).notices.some(n => n.action === 'invitation'));
  // Decline + revoke paths with notices.
  const inv2 = (await api.post('/api/participant/teams/' + team.id + '/invite').set('Authorization', cap.token).send({ email: m2.email })).body.invitation;
  await api.post('/api/participant/invitations/' + inv2.id + '/decline').set('Authorization', m2.token).send({});
  assert.ok((await notices(api, cap.token)).notices.some(n => n.action === 'invitation-declined'));
  const inv3 = (await api.post('/api/participant/teams/' + team.id + '/invite').set('Authorization', cap.token).send({ email: m3.email })).body.invitation;
  await api.post('/api/participant/teams/' + team.id + '/invitations/' + inv3.id + '/revoke').set('Authorization', cap.token).send({});
  assert.ok((await notices(api, m3.token)).notices.some(n => n.action === 'invitation-revoked'));
  // Re-invite m2 and m3, both accept => roster of 4.
  for (const m of [m2, m3]) {
    const inv = (await api.post('/api/participant/teams/' + team.id + '/invite').set('Authorization', cap.token).send({ email: m.email })).body.invitation;
    await api.post('/api/participant/invitations/' + inv.id + '/accept').set('Authorization', m.token).send({});
  }
  // Captain cannot leave without transfer; transfer then leave works (before entry).
  assert.equal((await api.post('/api/participant/teams/' + team.id + '/leave').set('Authorization', cap.token).send({})).status, 400);
  // Non-captain cannot enter team.
  assert.equal((await enter(api, m1.token, 'C1', { teamId: team.id })).status, 403);
  const entered = await enter(api, cap.token, 'C1', { teamId: team.id });
  assert.equal(entered.body.entry.status, 'confirmed');
  assert.equal(entered.body.entry.roster.length, 4);
  assert.equal(entered.body.entry.division, 'B');
  // Locked: invite/leave/transfer rejected.
  const extra = await register(api, 'Extra E', 'A');
  assert.equal((await api.post('/api/participant/teams/' + team.id + '/invite').set('Authorization', cap.token).send({ email: extra.email })).status, 400);
  assert.equal((await api.post('/api/participant/teams/' + team.id + '/leave').set('Authorization', m1.token).send({})).status, 400);
  // Team confirmation counts toward every member.
  assert.equal((await api.get('/api/participant/entries').set('Authorization', m2.token)).body.allowance.confirmed, 1);
  // Duplicate team entry returns same entry.
  const dup = await enter(api, cap.token, 'C1', { teamId: team.id });
  assert.equal(dup.body.duplicate, true);
  // Captain withdraws: unlocks, allowance released, repeat withdrawal no notice.
  const entryId = entered.body.entry.id;
  await api.post('/api/participant/entries/' + entryId + '/withdraw').set('Authorization', cap.token).send({});
  assert.equal((await api.get('/api/participant/entries').set('Authorization', m2.token)).body.allowance.confirmed, 0);
  const capNotices = (await notices(api, cap.token)).notices.length;
  const repeat = await api.post('/api/participant/entries/' + entryId + '/withdraw').set('Authorization', cap.token).send({});
  assert.equal(repeat.body.repeated, true);
  assert.equal((await notices(api, cap.token)).notices.length, capNotices);
  // Fresh entry gets a new ID.
  const freshEntry = await enter(api, cap.token, 'C1', { teamId: team.id });
  assert.notEqual(freshEntry.body.entry.id, entryId);
  assert.equal(freshEntry.body.entry.status, 'confirmed');
});

test('Clock advance expires waiting entries and invitations, confirmations stand, notices persist read state', async () => {
  const api = makeApi(smallFestival);
  const a = await register(api, 'First F', 'A');
  const b = await register(api, 'Second S', 'B');
  const cap = await register(api, 'Cap K', 'C');
  const invitee = await register(api, 'Invitee I', 'A');
  await enter(api, a.token, 'W1'); // confirmed, W1 closes 2027-01-14
  const waiting = (await enter(api, b.token, 'W1')).body.entry;
  assert.equal(waiting.status, 'waiting');
  const team = (await api.post('/api/participant/teams').set('Authorization', cap.token).send({ eventCode: 'C1', name: 'Gamma' })).body.team;
  const inv = (await api.post('/api/participant/teams/' + team.id + '/invite').set('Authorization', cap.token).send({ email: invitee.email })).body.invitation;
  const admin = await login(api, 'admin@festival.test');
  // Advance past W1 closing (Jan 14) but before C1 closing (Jan 16): only W1 expires.
  assert.equal((await api.post('/api/admin/clock').set('Authorization', admin).send({ clock: '2027-01-14T09:00' })).status, 200);
  let bEntries = (await api.get('/api/participant/entries').set('Authorization', b.token)).body.entries;
  assert.equal(bEntries.find(e => e.id === waiting.id).status, 'expired');
  assert.ok((await notices(api, b.token)).notices.some(n => n.action === 'waiting-expired'));
  let aEntries = (await api.get('/api/participant/entries').set('Authorization', a.token)).body.entries;
  assert.equal(aEntries[0].status, 'confirmed');
  let invs = (await api.get('/api/participant/invitations').set('Authorization', invitee.token)).body;
  assert.equal(invs.received.find(i => i.id === inv.id).status, 'outstanding');
  // Advance past C1 closing: invitation expires.
  await api.post('/api/admin/clock').set('Authorization', admin).send({ clock: '2027-01-16T09:00' });
  invs = (await api.get('/api/participant/invitations').set('Authorization', invitee.token)).body;
  assert.equal(invs.received.find(i => i.id === inv.id).status, 'expired');
  // Mark read persists across sessions.
  const bNotices = await notices(api, b.token);
  assert.ok(bNotices.unread > 0);
  await api.post('/api/participant/notices/read-all').set('Authorization', b.token).send({});
  await api.post('/api/auth/logout').set('Authorization', b.token).send({});
  const relogin = await api.post('/api/auth/login').send({ email: b.email, password: PW });
  const after = await notices(api, 'Bearer ' + relogin.body.token);
  assert.equal(after.unread, 0);
  assert.ok(after.notices.every(n => n.read));
});

test('Organizer inspects only own events; owner withdrawal needs reason and promotes waiting', async () => {
  const api = makeApi(smallFestival);
  const a = await register(api, 'Owner Case A', 'A');
  const b = await register(api, 'Owner Case B', 'B');
  const entry = (await enter(api, a.token, 'W1')).body.entry;
  await enter(api, b.token, 'W1');
  const org1 = await login(api, 'organizer1@festival.test'); // owns W1
  const org2 = await login(api, 'organizer2@festival.test'); // owns C1
  assert.equal((await api.get('/api/organizer/events/w1/entries').set('Authorization', org2)).status, 403);
  const view = (await api.get('/api/organizer/events/w1/entries').set('Authorization', org1)).body;
  assert.equal(view.capacity, 1); assert.equal(view.occupancy, 1); assert.equal(view.vacancies, 0); assert.equal(view.queueSize, 1);
  // Owner withdrawal without reason rejected, records unchanged.
  assert.equal((await api.post('/api/organizer/entries/' + entry.id + '/withdraw').set('Authorization', org1).send({})).status, 400);
  assert.equal((await api.get('/api/organizer/events/w1/entries').set('Authorization', org1)).body.occupancy, 1);
  const done = await api.post('/api/organizer/entries/' + entry.id + '/withdraw').set('Authorization', org1).send({ reason: 'Rule breach' });
  assert.equal(done.status, 200);
  const bEntries = (await api.get('/api/participant/entries').set('Authorization', b.token)).body.entries;
  assert.equal(bEntries[0].status, 'confirmed');
  const aNotices = (await notices(api, a.token)).notices;
  assert.ok(aNotices.some(n => n.action === 'withdrawal' && n.message.includes('Rule breach')));
  // Participant cannot use organizer endpoints; judge cannot enter.
  assert.equal((await api.get('/api/organizer/events/w1/entries').set('Authorization', a.token)).status, 403);
  const judge = await login(api, 'judge@festival.test');
  assert.equal((await enter(api, judge, 'W2')).status, 403);
});

test('Own status per event on catalogue/home/detail incl latest inactive; anonymous and invalid token', async () => {
  const api = makeApi(smallFestival);
  const a = await register(api, 'Status Sue', 'B');
  const entered = (await enter(api, a.token, 'W1')).body.entry;
  let catalogue = (await api.get('/api/events?search=Workshop%201').set('Authorization', a.token)).body.events;
  assert.equal(catalogue.find(e => e.code === 'W1').ownStatus, 'confirmed');
  let home = (await api.get('/api/home').set('Authorization', a.token)).body;
  assert.equal(home.deadlines.find(e => e.code === 'W1').ownStatus, 'confirmed');
  // Anonymous and invalid-token public views still work with no own status.
  catalogue = (await api.get('/api/events?search=Workshop%201')).body.events;
  assert.equal(catalogue.find(e => e.code === 'W1').ownStatus, null);
  const invalid = await api.get('/api/events?search=Workshop%201').set('Authorization', 'Bearer not-a-token');
  assert.equal(invalid.status, 200);
  assert.equal(invalid.body.events.find(e => e.code === 'W1').ownStatus, null);
  // Latest status wins after withdrawal (not "Not entered").
  await api.post('/api/participant/entries/' + entered.id + '/withdraw').set('Authorization', a.token).send({});
  catalogue = (await api.get('/api/events?search=Workshop%201').set('Authorization', a.token)).body.events;
  assert.equal(catalogue.find(e => e.code === 'W1').ownStatus, 'withdrawn');
  const detail = (await api.get('/api/events/W1').set('Authorization', a.token)).body;
  assert.equal(detail.ownStatus, 'withdrawn');
  assert.equal(detail.ownEntryId, null);
  assert.equal(detail.ownLatestEntryId, entered.id);
});

test('Repeated declined submission deduplicated until conditions change', async () => {
  const api = makeApi(db => { smallFestival(db); db.events.forEach(e => { e.capacity = 5; }); });
  const a = await register(api, 'Declined Dan', 'A');
  for (const code of ['W1', 'W2', 'W3']) await enter(api, a.token, code);
  const first = await enter(api, a.token, 'W4');
  assert.equal(first.body.entry.status, 'declined');
  assert.equal(first.body.duplicate, false);
  const entriesBefore = (await api.get('/api/participant/entries').set('Authorization', a.token)).body.entries.length;
  const noticesBefore = (await notices(api, a.token)).notices.length;
  for (let i = 0; i < 2; i++) {
    const repeat = await enter(api, a.token, 'W4');
    assert.equal(repeat.body.duplicate, true);
    assert.equal(repeat.body.entry.id, first.body.entry.id);
  }
  assert.equal((await api.get('/api/participant/entries').set('Authorization', a.token)).body.entries.length, entriesBefore);
  assert.equal((await notices(api, a.token)).notices.length, noticesBefore);
  // Catalogue shows latest status declined.
  const catalogue = (await api.get('/api/events?search=Workshop%204').set('Authorization', a.token)).body.events;
  assert.equal(catalogue.find(e => e.code === 'W4').ownStatus, 'declined');
  // Conditions change (allowance freed): fresh decision, new entry ID.
  const mine = (await api.get('/api/participant/entries').set('Authorization', a.token)).body.entries;
  await api.post('/api/participant/entries/' + mine.find(e => e.eventCode === 'W1').id + '/withdraw').set('Authorization', a.token).send({});
  const fresh = await enter(api, a.token, 'W4');
  assert.equal(fresh.body.duplicate, false);
  assert.equal(fresh.body.entry.status, 'confirmed');
  assert.notEqual(fresh.body.entry.id, first.body.entry.id);
});

test('Organizer ordered claims: waiting priority first with explicit order and sections', async () => {
  const api = makeApi(smallFestival);
  const holder = await register(api, 'Order Holder', 'A');
  const divA = await register(api, 'Order A', 'A');
  const divB = await register(api, 'Order B', 'B');
  const gone = await register(api, 'Order Gone', 'C');
  await enter(api, holder.token, 'W1');
  const eA = (await enter(api, divA.token, 'W1')).body.entry;
  const eB = (await enter(api, divB.token, 'W1')).body.entry;
  const eGone = (await enter(api, gone.token, 'W1')).body.entry;
  await api.post('/api/participant/entries/' + eGone.id + '/withdraw').set('Authorization', gone.token).send({});
  const org = await login(api, 'organizer1@festival.test');
  const view = (await api.get('/api/organizer/events/w1/entries').set('Authorization', org)).body;
  assert.deepEqual(view.entries.map(e => e.claimOrder), view.entries.map((_, i) => i + 1));
  assert.deepEqual(view.entries.slice(0, 2).map(e => e.id), [eB.id, eA.id]);
  assert.ok(view.entries.slice(0, 2).every(e => e.claimSection === 'Waiting (priority order)'));
  assert.equal(view.entries[2].status, 'confirmed');
  assert.equal(view.entries[2].claimSection, 'Confirmed');
  assert.equal(view.entries[3].id, eGone.id);
  assert.equal(view.entries[3].claimSection, 'History');
});

test('Simultaneous requests: parallel race for last place and parallel duplicates are atomic', async () => {
  const api = makeApi(smallFestival);
  const racers = [];
  for (let i = 0; i < 6; i++) racers.push(await register(api, 'Racer ' + i, ['A', 'B', 'C'][i % 3]));
  const results = await Promise.all(racers.map(r => enter(api, r.token, 'W1')));
  assert.ok(results.every(r => r.status === 200));
  assert.equal(results.filter(r => r.body.entry.status === 'confirmed').length, 1);
  assert.equal(results.filter(r => r.body.entry.status === 'waiting').length, 5);
  assert.equal(new Set(results.map(r => r.body.entry.id)).size, 6);
  const org = await login(api, 'organizer1@festival.test');
  const view = (await api.get('/api/organizer/events/w1/entries').set('Authorization', org)).body;
  assert.equal(view.occupancy, 1);
  assert.equal(view.queueSize, 5);
  // Parallel duplicate submissions by one participant: one active entry, one notice.
  const solo = await register(api, 'Solo Dup', 'B');
  const dups = await Promise.all(Array.from({ length: 5 }, () => enter(api, solo.token, 'W2')));
  assert.equal(new Set(dups.map(r => r.body.entry.id)).size, 1);
  const mine = (await api.get('/api/participant/entries').set('Authorization', solo.token)).body.entries;
  assert.equal(mine.filter(e => e.eventCode === 'W2').length, 1);
  assert.equal((await notices(api, solo.token)).notices.filter(n => n.eventCode === 'W2').length, 1);
});

test('Sole captain cannot leave; transfer required; invitation outcome time retained', async () => {
  const api = makeApi(smallFestival);
  const cap = await register(api, 'Sole Cap', 'B');
  const member = await register(api, 'Sole Member', 'A');
  const team = (await api.post('/api/participant/teams').set('Authorization', cap.token).send({ eventCode: 'C1', name: 'Solo' })).body.team;
  const blocked = await api.post('/api/participant/teams/' + team.id + '/leave').set('Authorization', cap.token).send({});
  assert.equal(blocked.status, 400);
  assert.match(blocked.body.message, /transfer leadership/i);
  // Team still exists and captain is still a member.
  let teams = (await api.get('/api/participant/teams').set('Authorization', cap.token)).body.teams;
  assert.equal(teams.length, 1);
  assert.equal(teams[0].captainId, cap.user.id);
  const inv = (await api.post('/api/participant/teams/' + team.id + '/invite').set('Authorization', cap.token).send({ email: member.email })).body.invitation;
  await api.post('/api/participant/invitations/' + inv.id + '/accept').set('Authorization', member.token).send({});
  const received = (await api.get('/api/participant/invitations').set('Authorization', member.token)).body.received;
  assert.equal(received.find(i => i.id === inv.id).outcomeAt, '2027-01-12T10:00');
  // Captain with a member still cannot leave before transfer; after transfer, ex-captain may leave.
  assert.equal((await api.post('/api/participant/teams/' + team.id + '/leave').set('Authorization', cap.token).send({})).status, 400);
  await api.post('/api/participant/teams/' + team.id + '/transfer').set('Authorization', cap.token).send({ memberId: member.user.id });
  assert.equal((await api.post('/api/participant/teams/' + team.id + '/leave').set('Authorization', cap.token).send({})).status, 200);
  // New sole captain also cannot leave.
  assert.equal((await api.post('/api/participant/teams/' + team.id + '/leave').set('Authorization', member.token).send({})).status, 400);
  teams = (await api.get('/api/participant/teams').set('Authorization', member.token)).body.teams;
  assert.equal(teams.length, 1);
  assert.equal(teams[0].captainId, member.user.id);
});

test('Frontend renders full entry ID, outcome time, claim order and live unread refresh', async () => {
  const { readFileSync } = await import('node:fs');
  const ui = readFileSync(new URL('../frontend/src/main.jsx', import.meta.url), 'utf8');
  assert.ok(!ui.includes('e.id.slice(0,8)'), 'entry ID not truncated');
  assert.ok(ui.includes('Outcome time (PKT)') && ui.includes('i.outcomeAt'), 'invitation outcome time shown');
  assert.ok(ui.includes('e.claimOrder') && ui.includes('e.claimSection'), 'organizer claim order shown');
  assert.ok(ui.includes('location.pathname') && ui.includes('notices-changed'), 'unread refetches on route/action');
});
