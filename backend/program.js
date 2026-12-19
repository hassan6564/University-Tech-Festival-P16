import { randomUUID } from 'node:crypto';
import { assert, clean, state, cmp, addDays, integerValue } from './rules.js';
import { ensureTask2, notice, nextSeq, settle, sessionsOverlap, statementFor,
  verifiedAmount, refundPaid, roundHalfUp, createInvoice } from './entries.js';

export const CRITERIA = ['design', 'execution', 'impact'];
export const WEIGHTS = { design: 0.20, execution: 0.35, impact: 0.45 };
export const seatsNeeded = event => event.format === 'Competition' ? event.capacity * 5 : event.capacity;
export const festivalDays = db => [db.festival.firstDate, addDays(db.festival.firstDate, 1), addDays(db.festival.firstDate, 2)];

export function audit(db, event, action, actor, before, after) {
  ensureTask2(db);
  db.audit.push({
    id: randomUUID(), eventId: event?.id || null, eventCode: event?.code || '',
    action, actorId: actor?.id || null, actor: actor ? actor.name : 'System',
    at: db.festival.clock, before: before ?? null, after: after ?? null, seq: nextSeq(db)
  });
}
const venueView = v => ({ ...v });
export function listVenues(db) { ensureTask2(db); return db.venues.map(venueView); }

export function createVenue(db, admin, body) {
  ensureTask2(db);
  const code = clean(body.code).toUpperCase(), name = clean(body.name), seats = integerValue(body.seats);
  assert(code && /^[A-Z0-9-]+$/.test(code), 'Venue code must contain uppercase letters, digits or hyphens.');
  assert(name, 'Venue name is required.');
  assert(Number.isInteger(seats) && seats > 0, 'Venue seats must be a positive whole number.');
  assert(!db.venues.some(v => v.code === code), 'Venue code already exists.', 409);
  const venue = { id: randomUUID(), code, name, seats };
  db.venues.push(venue);
  audit(db, null, 'venue-create', admin, null, venue);
  return venueView(venue);
}
export function updateVenue(db, admin, venueId, body) {
  ensureTask2(db);
  const venue = db.venues.find(v => v.id === venueId);
  assert(venue, 'Venue not found.', 404);
  const before = { ...venue };
  const code = body.code !== undefined ? clean(body.code).toUpperCase() : venue.code;
  const name = body.name !== undefined ? clean(body.name) : venue.name;
  const seats = body.seats !== undefined ? integerValue(body.seats) : venue.seats;
  assert(code && /^[A-Z0-9-]+$/.test(code), 'Venue code must contain uppercase letters, digits or hyphens.');
  assert(name, 'Venue name is required.');
  assert(Number.isInteger(seats) && seats > 0, 'Venue seats must be a positive whole number.');
  assert(!db.venues.some(v => v.id !== venue.id && v.code === code), 'Venue code already exists.', 409);
  // A capacity reduction must preserve every existing allocation.
  for (const event of db.events) {
    if (event.allocation?.venueId === venue.id && !event.canceled) {
      assert(seats >= seatsNeeded(event),
        `Seats cannot be reduced below ${seatsNeeded(event)}: ${event.code} is allocated to this venue.`, 409);
    }
  }
  Object.assign(venue, { code, name, seats });
  audit(db, null, 'venue-update', admin, before, { ...venue });
  return venueView(venue);
}

const validSessionTime = t => typeof t === 'string' && /^\d{2}:(00|30)$/.test(t) && t >= '09:00' && t <= '18:00';
export function allocationView(db, event) {
  if (!event.allocation) return null;
  const venue = db.venues.find(v => v.id === event.allocation.venueId);
  return { ...event.allocation, venueCode: venue?.code || '', venueName: venue?.name || '' };
}
function ownedEvent(db, eventId, user) {
  const event = db.events.find(e => e.id === eventId);
  assert(event, 'Event not found.', 404);
  assert(event.ownerId === user.id, 'Only the owner may manage this event.', 403);
  return event;
}
export function scheduleEvent(db, organizer, eventId, body) {
  ensureTask2(db);
  const event = ownedEvent(db, eventId, organizer);
  assert(event.published && !event.canceled, 'Only a published, non-canceled event can be scheduled.');
  assert(event.attendance.status === 'not-open', 'Venue and session are fixed once attendance opens.', 409);
  assert(body && body.venueId && body.day && body.start && body.end,
    'An event may move but cannot revert to unscheduled status.');
  const venue = db.venues.find(v => v.id === body.venueId);
  assert(venue, 'Venue not found.', 404);
  assert(festivalDays(db).includes(body.day), 'Session day must be one of the three festival days.');
  assert(validSessionTime(body.start) && validSessionTime(body.end) && body.start < body.end,
    'Sessions begin and end on the hour or half hour between 09:00 and 18:00 with positive duration.');
  assert(venue.seats >= seatsNeeded(event),
    `Venue ${venue.code} has ${venue.seats} seats but ${event.code} needs ${seatsNeeded(event)}.`, 409);
  const currentVersion = event.allocation ? event.allocation.version : 0;
  assert(Number.isInteger(body.expectedVersion), 'expectedVersion is required: retrieve the current allocation before scheduling.', 409);
  if (body.expectedVersion !== currentVersion) {
    const err = new Error('This session has changed since you loaded it. Retrieve the current allocation and retry.');
    err.status = 409; err.currentAllocation = allocationView(db, event); throw err;
  }
  const candidate = { venueId: venue.id, day: body.day, start: body.start, end: body.end };
  if (event.allocation && event.allocation.venueId === candidate.venueId && event.allocation.day === candidate.day
      && event.allocation.start === candidate.start && event.allocation.end === candidate.end) {
    return { event, allocation: allocationView(db, event), repeated: true };
  }
  const conflicts = [];
  for (const other of db.events) {
    if (other.id === event.id || !other.allocation || other.canceled || !other.published) continue;
    if (!sessionsOverlap(candidate, other.allocation)) continue;
    if (other.allocation.venueId === venue.id)
      conflicts.push({ type: 'venue', eventCode: other.code, message: `Venue ${venue.code} is booked by ${other.code} at that time.` });
    const mine = db.entries.filter(e => e.eventId === event.id && e.status === 'confirmed');
    for (const entry of mine) {
      const clash = db.entries.find(e => e.eventId === other.id && e.status === 'confirmed'
        && e.memberIds.some(id => entry.memberIds.includes(id)));
      if (clash) conflicts.push({ type: 'participant', eventCode: other.code, entryId: entry.id,
        message: `A confirmed participant of ${event.code} is booked into ${other.code} at that time.` });
    }
    for (const judgeId of event.judgeIds || []) {
      if ((other.judgeIds || []).includes(judgeId)) {
        const judge = db.users.find(u => u.id === judgeId);
        conflicts.push({ type: 'judge', eventCode: other.code, judgeName: judge?.name || judgeId,
          message: `Judge ${judge?.name || ''} is assigned to ${other.code} at that time.` });
      }
    }
  }
  if (conflicts.length) {
    const err = new Error('The requested session conflicts with existing commitments.');
    err.status = 409; err.conflicts = conflicts; err.currentAllocation = allocationView(db, event); throw err;
  }
  const before = event.allocation ? { ...event.allocation } : null;
  const first = !event.allocation;
  event.allocation = { ...candidate, version: currentVersion + 1 };
  audit(db, event, first ? 'allocation' : 'allocation-move', organizer, before, { ...event.allocation });
  for (const entry of db.entries.filter(e => e.eventId === event.id && e.status === 'confirmed')) {
    for (const memberId of entry.memberIds) {
      notice(db, memberId, { event, action: first ? 'scheduled' : 'rescheduled', entryId: entry.id,
        teamId: entry.teamId, teamName: entry.teamName,
        message: `${event.code} is ${first ? 'scheduled' : 'moved'} to ${venue.name} (${venue.code}) on ${body.day} ${body.start}-${body.end} PKT.` });
    }
  }
  settle(db); // a move may unblock waiting claims elsewhere
  return { event, allocation: allocationView(db, event) };
}

export function assignJudges(db, organizer, eventId, judgeIds) {
  ensureTask2(db);
  const event = ownedEvent(db, eventId, organizer);
  assert(event.format === 'Competition', 'Judges are assigned to competitions only.');
  assert(event.published && !event.canceled, 'Judges are assigned to a published, non-canceled competition.');
  assert(Array.isArray(judgeIds) && judgeIds.length === 3 && new Set(judgeIds).size === 3,
    'Select three distinct judges.');
  for (const id of judgeIds) {
    const judge = db.users.find(u => u.id === id);
    assert(judge && judge.role === 'judge', 'Every selected judge must be a judge account.', 404);
  }
  assert(!db.evaluations.some(e => e.eventId === event.id),
    'Judge assignments are fixed once the first evaluation is submitted.', 409);
  // Judge overlap with already-scheduled sessions.
  if (event.allocation) {
    for (const other of db.events) {
      if (other.id === event.id || !other.allocation || other.canceled || !other.published) continue;
      if (!sessionsOverlap(event.allocation, other.allocation)) continue;
      const clash = judgeIds.find(id => (other.judgeIds || []).includes(id));
      assert(!clash, `A selected judge is already assigned to ${other.code} at that time.`, 409);
    }
  }
  const before = [...(event.judgeIds || [])];
  if (before.length === 3 && before.every(id => judgeIds.includes(id))) return event;
  event.judgeIds = [...judgeIds];
  audit(db, event, 'judges-assigned', organizer, before, [...judgeIds]);
  return event;
}

// ---- Payments and refunds ----
export function submitPayment(db, user, entryId, body) {
  ensureTask2(db);
  const entry = db.entries.find(e => e.id === entryId);
  assert(entry, 'Entry not found.', 404);
  const isPayer = entry.format === 'Workshop' ? entry.memberIds.includes(user.id) : entry.captainId === user.id;
  assert(isPayer, 'Only the workshop entrant or the captain recorded at confirmation may pay.', 403);
  const reference = clean(body?.reference);
  assert(reference, 'A payment reference is required.');
  const key = reference.toLowerCase();
  assert(!db.refunds.some(r => r.transactionKey === key),
    'That transaction ID has already been used for a different operation.', 409);
  const statement = statementFor(db, entry);
  const existing = db.payments.find(p => p.referenceKey === key);
  if (existing) {
    if (existing.entryId === entry.id && existing.submittedBy === user.id
        && ['pending', 'verified'].includes(existing.status)) {
      return { payment: existing, statement, duplicate: true }; // identical retry, one outcome
    }
    assert(false, 'That payment reference has already been used.', 409);
  }
  assert(entry.status === 'confirmed', 'Payments are accepted only for a confirmed entry.', 409);
  assert(statement.charge !== null && statement.balance > 0, 'This invoice is settled; no further payments are accepted.', 409);
  assert(!db.payments.some(p => p.entryId === entry.id && p.status === 'pending'),
    'Only one payment submission may be pending per entry.', 409);
  const event = db.events.find(e => e.id === entry.eventId);
  const payment = {
    id: randomUUID(), entryId: entry.id, eventId: entry.eventId, eventCode: entry.eventCode,
    reference, referenceKey: key, amount: statement.balance, status: 'pending',
    submittedBy: user.id, submittedAt: db.festival.clock, seq: nextSeq(db),
    decidedBy: null, decidedAt: null, reason: '',
    verifiedBeforeCancellation: false, awaitingDecisionAtCancellation: false
  };
  db.payments.push(payment);
  audit(db, event, 'payment-submitted', user, null, { reference, amount: payment.amount, entryId: entry.id });
  return { payment, statement: statementFor(db, entry), duplicate: false };
}
export function decidePayment(db, admin, paymentId, decision, reason) {
  ensureTask2(db);
  const payment = db.payments.find(p => p.id === paymentId);
  assert(payment, 'Payment not found.', 404);
  const entry = db.entries.find(e => e.id === payment.entryId);
  const event = db.events.find(e => e.id === payment.eventId);
  if (payment.status === 'verified' && decision === 'verify') return { payment, repeated: true };
  if (payment.status === 'rejected' && decision === 'reject') return { payment, repeated: true };
  assert(payment.status === 'pending', 'Only a pending payment can be decided.', 409);
  if (decision === 'reject') assert(clean(reason), 'A reason is required to reject a payment.');
  const before = { status: payment.status };
  payment.status = decision === 'verify' ? 'verified' : 'rejected';
  payment.decidedBy = admin.id;
  payment.decidedAt = db.festival.clock;
  payment.reason = decision === 'reject' ? clean(reason) : '';
  audit(db, event, decision === 'verify' ? 'payment-verified' : 'payment-rejected', admin, before,
    { status: payment.status, reference: payment.reference, amount: payment.amount, entryId: entry.id, reason: payment.reason });
  if (entry) {
    for (const memberId of entry.memberIds) {
      notice(db, memberId, { event, action: 'payment-' + payment.status, entryId: entry.id,
        teamId: entry.teamId, teamName: entry.teamName,
        message: `Payment ${payment.reference} for ${entry.eventCode} was ${payment.status}.${payment.reason ? ' Reason: ' + payment.reason : ''}` });
    }
  }
  return { payment, repeated: false };
}
export function payRefund(db, admin, entryId, body) {
  ensureTask2(db);
  const entry = db.entries.find(e => e.id === entryId);
  assert(entry, 'Entry not found.', 404);
  const amount = integerValue(body?.amount);
  const transactionId = clean(body?.transactionId);
  assert(transactionId, 'A transaction ID is required.');
  const key = transactionId.toLowerCase();
  assert(!db.payments.some(p => p.referenceKey === key),
    'That transaction ID has already been used for a different operation.', 409);
  const existing = db.refunds.find(r => r.transactionKey === key);
  if (existing) {
    if (existing.entryId === entry.id && existing.amount === amount)
      return { refund: existing, statement: statementFor(db, entry), duplicate: true };
    assert(false, 'That transaction ID has already been used for a different operation.', 409);
  }
  assert(Number.isInteger(amount) && amount > 0, 'Refund amount must be a positive whole number of rupees.');
  const statement = statementFor(db, entry);
  assert(amount <= statement.refundDue,
    `Installment exceeds the unpaid refund entitlement of PKR ${statement.refundDue}.`, 409);
  const event = db.events.find(e => e.id === entry.eventId);
  const refund = { id: randomUUID(), entryId: entry.id, eventId: entry.eventId, eventCode: entry.eventCode,
    amount, transactionId, transactionKey: key, at: db.festival.clock, by: admin.id, seq: nextSeq(db) };
  db.refunds.push(refund);
  audit(db, event, 'refund-paid', admin, { refundDue: statement.refundDue },
    { amount, transactionId, entryId: entry.id, refundDue: statementFor(db, entry).refundDue });
  return { refund, statement: statementFor(db, entry), duplicate: false };
}

// ---- Attendance and qualification ----
export function openAttendance(db, organizer, eventId) {
  ensureTask2(db);
  const event = ownedEvent(db, eventId, organizer);
  assert(event.published && !event.canceled, 'Attendance opens for a published, non-canceled event.');
  assert(event.allocation, 'Attendance opens only for a scheduled event.', 409);
  assert(db.festival.clock >= event.closesAt, 'Attendance opens after registration closes.', 409);
  if (event.attendance.status !== 'not-open') return { event, attendance: event.attendance, repeated: true };
  event.attendance = {
    status: 'open', openedAt: db.festival.clock, finalizedAt: null, marks: {},
    rosterEntryIds: db.entries.filter(e => e.eventId === event.id && e.status === 'confirmed').map(e => e.id)
  };
  audit(db, event, 'attendance-opened', organizer, null, { rosterEntryIds: event.attendance.rosterEntryIds });
  return { event, attendance: event.attendance, repeated: false };
}
export function attendanceView(db, event) {
  ensureTask2(db);
  const roster = (event.attendance.rosterEntryIds || []).map(entryId => {
    const entry = db.entries.find(e => e.id === entryId);
    if (!entry) return null;
    const statement = statementFor(db, entry);
    return {
      entryId, teamName: entry.teamName, captainId: entry.captainId, settled: statement.settled,
      members: entry.roster.map(m => ({ ...m, mark: event.attendance.marks[entryId]?.[m.id] || null }))
    };
  }).filter(Boolean);
  return { status: event.attendance.status, openedAt: event.attendance.openedAt,
    finalizedAt: event.attendance.finalizedAt, roster };
}
export function markAttendance(db, organizer, eventId, body) {
  ensureTask2(db);
  const event = ownedEvent(db, eventId, organizer);
  assert(event.attendance.status === 'open', 'Attendance is not open for marking.', 409);
  const entry = db.entries.find(e => e.id === body?.entryId && e.eventId === event.id);
  assert(entry && event.attendance.rosterEntryIds.includes(entry.id), 'Entry is not on the fixed roster.', 404);
  assert(entry.memberIds.includes(body?.userId), 'That member is not on the submitted roster.', 404);
  assert(['present', 'absent'].includes(body?.mark), 'Mark must be present or absent.');
  if (body.mark === 'present') {
    assert(statementFor(db, entry).settled,
      'Only members of fully settled entries may be marked present.', 409);
  }
  event.attendance.marks[entry.id] ??= {};
  event.attendance.marks[entry.id][body.userId] = body.mark;
  return { attendance: attendanceView(db, event) };
}
export function finalizeAttendance(db, organizer, eventId) {
  ensureTask2(db);
  const event = ownedEvent(db, eventId, organizer);
  if (event.attendance.status === 'final') return { attendance: attendanceView(db, event), repeated: true };
  assert(event.attendance.status === 'open', 'Attendance must be open before it becomes final.', 409);
  for (const entryId of event.attendance.rosterEntryIds) {
    const entry = db.entries.find(e => e.id === entryId);
    for (const memberId of entry.memberIds) {
      assert(event.attendance.marks[entryId]?.[memberId],
        'Every confirmed member must receive a present or absent decision before attendance becomes final.', 409);
    }
  }
  event.attendance.status = 'final';
  event.attendance.finalizedAt = db.festival.clock;
  audit(db, event, 'attendance-final', organizer, { status: 'open' }, { status: 'final' });
  return { attendance: attendanceView(db, event), repeated: false };
}
export function qualification(db, event, entry) {
  const marks = event.attendance.marks[entry.id] || {};
  const present = entry.memberIds.filter(id => marks[id] === 'present');
  const required = Math.ceil(entry.memberIds.length * 0.75);
  const captainPresent = marks[entry.captainId] === 'present';
  const qualified = event.attendance.status === 'final' && captainPresent && present.length >= required;
  let reason = '';
  if (event.attendance.status !== 'final') reason = 'Attendance is not final.';
  else if (!captainPresent) reason = 'Captain was not present.';
  else if (present.length < required) reason = `Only ${present.length} of ${entry.memberIds.length} roster members present; ${required} required (75%).`;
  return { qualified, reason, presentCount: present.length, required, rosterSize: entry.memberIds.length };
}
export const eligibleEntries = (db, event) =>
  db.entries.filter(e => e.eventId === event.id && e.status === 'confirmed'
    && qualification(db, event, e).qualified);

// ---- Evaluations, ranking, publication ----
const validScore = v => Number.isInteger(v) && v >= 0 && v <= 100;
function judgeEvent(db, judge, code) {
  const event = db.events.find(e => e.code === code);
  assert(event && event.format === 'Competition', 'Competition not found.', 404);
  assert((event.judgeIds || []).includes(judge.id), 'Judges see only assigned competitions.', 403);
  return event;
}
export function saveDraft(db, judge, code, body) {
  ensureTask2(db);
  const event = judgeEvent(db, judge, code);
  assert(event.attendance.status === 'final', 'Scores are submitted only after attendance is final.', 409);
  assert(!db.publications.some(p => p.eventId === event.id), 'Publication locks ordinary edits.', 409);
  const entry = eligibleEntries(db, event).find(e => e.id === body?.entryId);
  assert(entry, 'Drafts are saved only for eligible teams.', 404);
  const scores = {};
  for (const c of CRITERIA) {
    if (body.scores?.[c] !== undefined && body.scores?.[c] !== null && body.scores?.[c] !== '') {
      const v = integerValue(body.scores[c]);
      assert(validScore(v), 'Scores are whole numbers from 0 through 100.');
      scores[c] = v;
    }
  }
  let draft = db.drafts.find(d => d.eventId === event.id && d.entryId === entry.id && d.judgeId === judge.id);
  if (!draft) { draft = { id: randomUUID(), eventId: event.id, entryId: entry.id, judgeId: judge.id }; db.drafts.push(draft); }
  draft.scores = scores;
  draft.updatedAt = db.festival.clock;
  return { draft };
}
export function submitEvaluation(db, judge, code, body) {
  ensureTask2(db);
  const event = judgeEvent(db, judge, code);
  assert(event.attendance.status === 'final', 'Scores are submitted only after attendance is final.', 409);
  assert(!db.publications.some(p => p.eventId === event.id), 'Publication locks ordinary edits.', 409);
  const entry = eligibleEntries(db, event).find(e => e.id === body?.entryId);
  assert(entry, 'Scores are submitted only for eligible teams.', 404);
  const scores = {};
  for (const c of CRITERIA) {
    const v = integerValue(body.scores?.[c]);
    assert(validScore(v), 'A submission requires whole Design, Execution and Impact scores from 0 through 100.');
    scores[c] = v;
  }
  const mine = db.evaluations.filter(e => e.eventId === event.id && e.entryId === entry.id && e.judgeId === judge.id)
    .sort((a, b) => a.seq - b.seq);
  const latest = mine[mine.length - 1];
  if (latest && CRITERIA.every(c => latest.scores[c] === scores[c]))
    return { evaluation: latest, duplicate: true };
  const version = mine.length + 1;
  const evaluation = { id: randomUUID(), eventId: event.id, eventCode: event.code, entryId: entry.id,
    judgeId: judge.id, scores, version, submittedAt: db.festival.clock, seq: nextSeq(db) };
  db.evaluations.push(evaluation);
  db.drafts = db.drafts.filter(d => !(d.eventId === event.id && d.entryId === entry.id && d.judgeId === judge.id));
  return { evaluation };
}
export const currentEvaluations = (db, eventId, entryId) => {
  const byJudge = new Map();
  for (const e of db.evaluations.filter(x => x.eventId === eventId && x.entryId === entryId).sort((a, b) => a.seq - b.seq))
    byJudge.set(e.judgeId, e);
  return [...byJudge.values()];
};
export const display2 = x => (roundHalfUp(x * 100) / 100).toFixed(2);
export function computeRanking(db, event, overrides = {}) {
  const rows = eligibleEntries(db, event).map(entry => {
    const evals = currentEvaluations(db, event.id, entry.id);
    const averages = {};
    for (const c of CRITERIA) {
      averages[c] = overrides[entry.id]?.[c] !== undefined
        ? overrides[entry.id][c]
        : evals.reduce((a, e) => a + e.scores[c], 0) / evals.length;
    }
    const total = CRITERIA.reduce((a, c) => a + averages[c] * WEIGHTS[c], 0);
    return { entryId: entry.id, teamName: entry.teamName, captainId: entry.captainId,
      memberIds: entry.memberIds, seq: entry.seq, averages, total,
      display: { design: display2(averages.design), execution: display2(averages.execution),
        impact: display2(averages.impact), total: display2(total) } };
  });
  rows.sort((a, b) => (b.total - a.total) || (b.averages.impact - a.averages.impact) || (a.seq - b.seq));
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}
const addHours = (t, h) => {
  const d = new Date(t + ':00Z'); d.setUTCHours(d.getUTCHours() + h);
  return d.toISOString().slice(0, 16);
};
export function publishResults(db, organizer, eventId) {
  ensureTask2(db);
  const event = ownedEvent(db, eventId, organizer);
  assert(event.format === 'Competition', 'Results are published for competitions.');
  const existing = db.publications.filter(p => p.eventId === event.id);
  if (existing.length) return { publication: existing[existing.length - 1], repeated: true };
  const eligible = eligibleEntries(db, event);
  assert(eligible.length >= 1, 'At least one team must qualify before publication.', 409);
  for (const entry of eligible) {
    assert(currentEvaluations(db, event.id, entry.id).length === 3,
      'Every eligible team needs three submitted evaluations before publication.', 409);
  }
  const ranking = computeRanking(db, event);
  const publication = {
    id: randomUUID(), eventId: event.id, eventCode: event.code, version: 1,
    publishedAt: db.festival.clock, appealDeadline: addHours(db.festival.clock, 12),
    ranking, overrides: {}, seq: nextSeq(db)
  };
  db.publications.push(publication);
  audit(db, event, 'results-published', organizer, null, { version: 1, ranking: ranking.map(r => [r.rank, r.entryId, r.display.total]) });
  for (const row of ranking) {
    for (const memberId of row.memberIds) {
      notice(db, memberId, { event, action: 'results-published', entryId: row.entryId, teamName: row.teamName,
        message: `Results published for ${event.code}: team ${row.teamName} ranked ${row.rank} with ${row.display.total}.` });
    }
  }
  return { publication, repeated: false };
}

// ---- Appeals ----
export function fileAppeal(db, user, body) {
  ensureTask2(db);
  const event = db.events.find(e => e.code === clean(body?.eventCode));
  assert(event, 'Competition not found.', 404);
  const publications = db.publications.filter(p => p.eventId === event.id).sort((a, b) => a.version - b.version);
  assert(publications.length, 'Appeals open at first publication.', 409);
  const first = publications[0];
  assert(db.festival.clock >= first.publishedAt && db.festival.clock < first.appealDeadline,
    'The appeal window has closed (12 festival hours from first publication).', 409);
  assert(CRITERIA.includes(body?.criterion), 'Challenge one criterion: design, execution or impact.');
  assert(clean(body?.grounds), 'Written grounds are required.');
  const latest = publications[publications.length - 1];
  const row = latest.ranking.find(r => r.captainId === user.id);
  assert(row, 'Only the recorded captain of a ranked team may appeal.', 403);
  assert(!db.appeals.some(a => a.eventId === event.id && a.entryId === row.entryId),
    'A team may challenge one criterion once per competition.', 409);
  const appeal = { id: randomUUID(), eventId: event.id, eventCode: event.code, entryId: row.entryId,
    teamName: row.teamName, captainId: user.id, criterion: body.criterion, grounds: clean(body.grounds),
    status: 'pending', createdAt: db.festival.clock, publicationVersion: latest.version,
    ruling: null, seq: nextSeq(db) };
  db.appeals.push(appeal);
  audit(db, event, 'appeal-filed', user, null, { appealId: appeal.id, criterion: appeal.criterion, entryId: row.entryId });
  return { appeal };
}
export function ruleAppeal(db, admin, appealId, body) {
  ensureTask2(db);
  const appeal = db.appeals.find(a => a.id === appealId);
  assert(appeal, 'Appeal not found.', 404);
  if (appeal.status !== 'pending') return { appeal, repeated: true };
  assert(['accept', 'reject'].includes(body?.decision), 'Decision must be accept or reject.');
  assert(clean(body?.reasons), 'Reasons are required for a ruling.');
  const event = db.events.find(e => e.id === appeal.eventId);
  const publications = db.publications.filter(p => p.eventId === event.id).sort((a, b) => a.version - b.version);
  const latest = publications[publications.length - 1];
  if (appeal.publicationVersion < latest.version) {
    assert(body.reviewedVersion === latest.version,
      'This appeal was based on a superseded ranking; review the current version before ruling.', 409);
  }
  const before = { status: appeal.status, version: latest.version };
  let publication = null;
  if (body.decision === 'accept') {
    const certified = integerValue(body.certifiedScore);
    assert(validScore(certified), 'Certified score must be a whole number from 0 through 100.');
    const currentRow = latest.ranking.find(r => r.entryId === appeal.entryId);
    assert(certified !== currentRow.averages[appeal.criterion],
      'The certified score must differ from the disputed average.', 409);
    const overrides = structuredClone(latest.overrides || {});
    overrides[appeal.entryId] = { ...(overrides[appeal.entryId] || {}), [appeal.criterion]: certified };
    const ranking = computeRanking(db, event, overrides);
    publication = { id: randomUUID(), eventId: event.id, eventCode: event.code,
      version: latest.version + 1, publishedAt: db.festival.clock,
      appealDeadline: publications[0].appealDeadline, ranking, overrides, seq: nextSeq(db) };
    db.publications.push(publication);
    // Notify appellant and every member whose rank or displayed score changed.
    const notified = new Set([appeal.captainId]);
    for (const row of ranking) {
      const old = latest.ranking.find(r => r.entryId === row.entryId);
      if (!old || old.rank !== row.rank || CRITERIA.some(c => old.display[c] !== row.display[c]) || old.display.total !== row.display.total) {
        for (const m of row.memberIds) notified.add(m);
      }
    }
    for (const memberId of notified) {
      notice(db, memberId, { event, action: 'appeal-ruling', entryId: appeal.entryId, teamName: appeal.teamName,
        message: `Appeal accepted for ${event.code} (${appeal.criterion}); ranking version ${publication.version} is published.` });
    }
  } else {
    notice(db, appeal.captainId, { event, action: 'appeal-ruling', entryId: appeal.entryId, teamName: appeal.teamName,
      message: `Appeal rejected for ${event.code} (${appeal.criterion}). Reasons: ${clean(body.reasons)}` });
  }
  appeal.status = body.decision === 'accept' ? 'accepted' : 'rejected';
  appeal.ruling = { decision: body.decision, reasons: clean(body.reasons),
    certifiedScore: body.decision === 'accept' ? integerValue(body.certifiedScore) : null,
    ruledBy: admin.id, ruledAt: db.festival.clock, reviewedVersion: body.reviewedVersion ?? latest.version,
    newVersion: publication ? publication.version : null };
  audit(db, event, 'appeal-ruled', admin, before,
    { appealId: appeal.id, decision: body.decision, reasons: clean(body.reasons),
      certifiedScore: appeal.ruling.certifiedScore, newVersion: appeal.ruling.newVersion });
  return { appeal, publication, repeated: false };
}

// ---- Cancellation ----
export function cancelEvent(db, admin, eventId, reason) {
  ensureTask2(db);
  const event = db.events.find(e => e.id === eventId);
  assert(event, 'Event not found.', 404);
  assert(event.published, 'Only a published event can be canceled.');
  if (event.canceled) return { event, repeated: true };
  assert(event.attendance.status === 'not-open', 'An event cannot be canceled once attendance opens.', 409);
  const before = { allocation: event.allocation, judgeIds: [...(event.judgeIds || [])] };
  event.canceled = true;
  event.cancellation = { canceledAt: db.festival.clock, canceledBy: admin.id, reason: clean(reason),
    allocation: event.allocation, judgeIds: [...(event.judgeIds || [])] };
  event.allocation = null;
  event.judgeIds = [];
  const affected = new Map(); // entryId -> entry
  for (const entry of db.entries.filter(e => e.eventId === event.id)) {
    const invoice = db.invoices.find(i => i.entryId === entry.id);
    const verified = verifiedAmount(db, entry.id);
    let refundChanged = false;
    if (invoice) {
      if (invoice.refundEntitlement !== verified) refundChanged = true;
      invoice.refundEntitlement = verified; // full refund replaces earlier entitlement
      invoice.balanceVoided = true;
    }
    for (const p of db.payments.filter(p => p.entryId === entry.id)) {
      if (p.status === 'verified') p.verifiedBeforeCancellation = true;
      if (p.status === 'pending') { p.awaitingDecisionAtCancellation = true; p.status = 'voided'; }
    }
    if (['confirmed', 'waiting'].includes(entry.status)) {
      entry.status = 'withdrawn';
      entry.withdrawnAt = db.festival.clock;
      entry.withdrawReason = clean(reason) || 'Event canceled by administrator.';
      entry.withdrawnBy = admin.id;
      if (entry.teamId) {
        const team = db.teams.find(t => t.id === entry.teamId);
        if (team) team.locked = false;
      }
      affected.set(entry.id, entry);
    } else if (refundChanged || entry.confirmedAt) {
      affected.set(entry.id, entry);
    }
  }
  for (const invitation of db.invitations.filter(i => i.eventId === event.id && i.status === 'outstanding')) {
    invitation.status = 'expired';
    invitation.outcomeAt = db.festival.clock;
  }
  for (const entry of affected.values()) {
    const st = statementFor(db, entry);
    for (const memberId of entry.memberIds) {
      notice(db, memberId, { event, action: 'event-canceled', entryId: entry.id,
        teamId: entry.teamId, teamName: entry.teamName,
        message: `${event.code} has been canceled.${st.refundDue > 0 ? ` A full refund of PKR ${st.refundDue} is due.` : ''}` });
    }
  }
  audit(db, event, 'event-canceled', admin, before,
    { canceledAt: event.cancellation.canceledAt, reason: event.cancellation.reason, affectedEntries: [...affected.keys()] });
  settle(db); // settle eligible claims elsewhere, never into the canceled event
  return { event, repeated: false };
}

// ---- Reports ----
export function report(db, { organizerId, eventId }) {
  ensureTask2(db);
  const events = db.events.filter(e => (!organizerId || e.ownerId === organizerId) && (!eventId || e.id === eventId));
  const eventIds = new Set(events.map(e => e.id));
  const entries = db.entries.filter(e => eventIds.has(e.eventId));
  const counts = {};
  for (const e of entries) counts[e.status] = (counts[e.status] || 0) + 1;
  const verifiedReceipts = db.payments
    .filter(p => eventIds.has(p.eventId) && p.status === 'verified').reduce((a, p) => a + p.amount, 0);
  const refundsPaid = db.refunds.filter(r => eventIds.has(r.eventId)).reduce((a, r) => a + r.amount, 0);
  const refundsOutstanding = entries.reduce((a, e) => a + statementFor(db, e).refundDue, 0);
  return { counts, verifiedReceipts, refundsPaid, refundsOutstanding,
    netCashRetained: verifiedReceipts - refundsPaid,
    organizers: db.users.filter(u => u.role === 'organizer').map(u => ({ id: u.id, name: u.name })),
    events: db.events.map(e => ({ id: e.id, code: e.code, title: e.title, ownerId: e.ownerId })) };
}
export { statementFor, createInvoice };
