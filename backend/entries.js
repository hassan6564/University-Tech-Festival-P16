import { randomUUID } from 'node:crypto';
import { assert, clean, state, cmp } from './rules.js';

export const MAX_CONFIRMED = 3;
const DIVISION_RANK = { B: 0, C: 1, A: 2 };

export function ensureTask2(db) {
  db.teams ??= [];
  db.entries ??= [];
  db.invitations ??= [];
  db.notices ??= [];
  db.sequence ??= 0;
  // Task 3 collections
  db.venues ??= [];
  db.invoices ??= [];
  db.payments ??= [];
  db.refunds ??= [];
  db.evaluations ??= [];
  db.drafts ??= [];
  db.publications ??= [];
  db.appeals ??= [];
  db.audit ??= [];
  db.operations ??= [];
  for (const e of db.events || []) {
    e.allocation ??= null;
    e.judgeIds ??= [];
    e.canceled ??= false;
    e.cancellation ??= null;
    e.attendance ??= { status: 'not-open', openedAt: null, finalizedAt: null, marks: {}, rosterEntryIds: [] };
  }
  return db;
}
export const roundHalfUp = x => Math.floor(x + 0.5);
const toMinutes = t => { const d = new Date(t + ':00Z'); return d.getTime() / 60000; };
export function sessionsOverlap(a, b) {
  return a && b && a.day === b.day && a.start < b.end && b.start < a.end;
}
// A confirmed member booked into an overlapping scheduled session blocks confirmation.
export function scheduleConflict(db, memberIds, event, excludeEntryId = null) {
  if (!event.allocation || event.canceled) return null;
  for (const other of db.events) {
    if (other.id === event.id || !other.allocation || other.canceled) continue;
    if (!sessionsOverlap(event.allocation, other.allocation)) continue;
    const clash = db.entries.find(e => e.eventId === other.id && e.status === 'confirmed'
      && e.id !== excludeEntryId && e.memberIds.some(id => memberIds.includes(id)));
    if (clash) return { event: other, entry: clash };
  }
  return null;
}
export function createInvoice(db, entry, event) {
  ensureTask2(db);
  let invoice = db.invoices.find(i => i.entryId === entry.id);
  if (invoice) return invoice;
  const confirmedAt = entry.confirmedAt || db.festival.clock;
  const beforeMidpoint = 2 * toMinutes(confirmedAt) < toMinutes(event.opensAt) + toMinutes(event.closesAt);
  const charge = beforeMidpoint ? roundHalfUp(event.fee * 0.75) : event.fee;
  invoice = {
    id: randomUUID(), entryId: entry.id, eventId: event.id, eventCode: event.code,
    fee: event.fee, discount: event.fee - charge, charge,
    confirmedAt, discountApplied: beforeMidpoint && event.fee > 0,
    balanceVoided: false, refundEntitlement: 0, createdAt: db.festival.clock, seq: nextSeq(db)
  };
  db.invoices.push(invoice);
  return invoice;
}
export const verifiedAmount = (db, entryId) =>
  db.payments.filter(p => p.entryId === entryId && p.status === 'verified').reduce((a, p) => a + p.amount, 0);
export const refundPaid = (db, entryId) =>
  db.refunds.filter(r => r.entryId === entryId).reduce((a, r) => a + r.amount, 0);
export function statementFor(db, entry) {
  ensureTask2(db);
  const invoice = db.invoices.find(i => i.entryId === entry.id) || null;
  const verified = verifiedAmount(db, entry.id);
  const paid = refundPaid(db, entry.id);
  const charge = invoice ? invoice.charge : 0;
  const balance = !invoice || invoice.balanceVoided ? 0 : Math.max(0, charge - verified);
  return {
    entryId: entry.id, eventId: entry.eventId, eventCode: entry.eventCode, teamName: entry.teamName,
    status: entry.status, captainId: entry.captainId, memberIds: entry.memberIds, roster: entry.roster,
    fee: invoice ? invoice.fee : null, discount: invoice ? invoice.discount : null,
    charge: invoice ? charge : null, discountApplied: invoice ? invoice.discountApplied : false,
    confirmedAt: invoice ? invoice.confirmedAt : entry.confirmedAt,
    verifiedAmount: verified, balance, balanceVoided: invoice ? invoice.balanceVoided : false,
    refundEntitlement: invoice ? invoice.refundEntitlement : 0,
    refundPaid: paid, refundDue: Math.max(0, (invoice ? invoice.refundEntitlement : 0) - paid),
    settled: !!invoice && verified >= charge,
    payments: db.payments.filter(p => p.entryId === entry.id),
    refunds: db.refunds.filter(r => r.entryId === entry.id),
    canPay: entry.status === 'confirmed' && !!invoice && balance > 0
      && !db.payments.some(p => p.entryId === entry.id && p.status === 'pending')
  };
}
export const nextSeq = db => ++db.sequence;
export function auditSystem(db, event, action, before, after) {
  if (!Array.isArray(db.audit)) return;
  db.audit.push({ id: randomUUID(), eventId: event?.id || null, eventCode: event?.code || '',
    action, actorId: null, actor: 'System', at: db.festival.clock,
    before: before ?? null, after: after ?? null, seq: nextSeq(db) });
}
export const confirmedCount = (db, userId) =>
  db.entries.filter(e => e.status === 'confirmed' && e.memberIds.includes(userId)).length;
export const occupancy = (db, eventId) =>
  db.entries.filter(e => e.eventId === eventId && e.status === 'confirmed').length;
export const queueSize = (db, eventId) =>
  db.entries.filter(e => e.eventId === eventId && e.status === 'waiting').length;
export const vacancies = (db, event) => Math.max(0, event.capacity - occupancy(db, event.id));
export const allowance = (db, userId) => {
  const confirmed = confirmedCount(db, userId);
  return { confirmed, limit: MAX_CONFIRMED, remaining: Math.max(0, MAX_CONFIRMED - confirmed) };
};
export function blockingMembers(db, entry) {
  return entry.roster.filter(m => confirmedCount(db, m.id) >= MAX_CONFIRMED)
    .map(m => ({ id: m.id, name: m.name, email: m.email, division: m.division, confirmed: confirmedCount(db, m.id) }));
}
export const isEligible = (db, entry) => {
  const event = db.events.find(e => e.id === entry.eventId);
  return entry.memberIds.every(id => confirmedCount(db, id) < MAX_CONFIRMED)
    && !(event && scheduleConflict(db, entry.memberIds, event, entry.id));
};
export function waitingOrder(entries) {
  return entries.filter(e => e.status === 'waiting')
    .sort((a, b) => (DIVISION_RANK[a.division] - DIVISION_RANK[b.division]) || (a.seq - b.seq));
}
export function entryView(db, entry) {
  const event = db.events.find(e => e.id === entry.eventId);
  return {
    ...entry,
    eventTitle: event?.title || '',
    format: event?.format || entry.format,
    blockingMembers: entry.status === 'waiting' ? blockingMembers(db, entry) : [],
    queuePosition: entry.status === 'waiting'
      ? waitingOrder(db.entries.filter(e => e.eventId === entry.eventId)).findIndex(e => e.id === entry.id) + 1
      : null
  };
}
export function teamView(db, team) {
  const event = db.events.find(e => e.id === team.eventId);
  const user = id => db.users.find(u => u.id === id);
  const person = id => { const u = user(id); return u ? { id: u.id, name: u.name, email: u.email, division: u.division } : { id, name: 'Unknown', email: '', division: '' }; };
  const activeEntry = db.entries.find(e => e.teamId === team.id && ['confirmed', 'waiting'].includes(e.status));
  return {
    ...team,
    eventCode: event?.code || team.eventCode,
    eventTitle: event?.title || '',
    registrationStatus: event ? state(event, db.festival.clock) : 'Closed',
    captain: person(team.captainId),
    roster: team.memberIds.map(person),
    outstandingInvitations: db.invitations
      .filter(i => i.teamId === team.id && i.status === 'outstanding')
      .map(i => invitationView(db, i)),
    entryStatus: activeEntry ? activeEntry.status : null,
    entryId: activeEntry?.id || null
  };
}
export function invitationView(db, invitation) {
  const person = id => { const u = db.users.find(x => x.id === id); return u ? { id: u.id, name: u.name, email: u.email, division: u.division } : { id, name: 'Unknown', email: '' }; };
  return { ...invitation, sender: person(invitation.senderId), recipient: person(invitation.recipientId) };
}
export function notice(db, userId, { event, action, message, teamId = null, teamName = '', entryId = null, at = null }) {
  db.notices.push({
    id: randomUUID(), userId, eventId: event?.id || null, eventCode: event?.code || '',
    action, message, teamId, teamName, entryId,
    createdAt: at || db.festival.clock, seq: nextSeq(db), read: false
  });
}
function expireInvitations(db, predicate, at = null) {
  let count = 0;
  for (const invitation of db.invitations) {
    if (invitation.status === 'outstanding' && predicate(invitation)) {
      invitation.status = 'expired';
      invitation.outcomeAt = at || db.festival.clock;
      count++;
    }
  }
  return count;
}
// Promote eligible waiting claims. Open events with vacancies are served
// latest-closing first (ties: ascending event code as text); within an event,
// division B > C > A then submission sequence. Blocked claims keep position
// and are skipped while any member is at the confirmed limit.
export function settle(db) {
  const promoted = [];
  for (;;) {
    const candidates = db.events
      .filter(e => e.published && !e.canceled && state(e, db.festival.clock) === 'Open' && vacancies(db, e) > 0)
      .sort((a, b) => cmp(b.closesAt, a.closesAt) || cmp(a.code, b.code));
    let progressed = false;
    for (const event of candidates) {
      const claim = waitingOrder(db.entries.filter(e => e.eventId === event.id))
        .find(e => isEligible(db, e));
      if (!claim) continue;
      claim.status = 'confirmed';
      claim.confirmedAt = db.festival.clock;
      auditSystem(db, event, 'allocation-promotion', { status: 'waiting' }, { status: 'confirmed', entryId: claim.id });
      createInvoice(db, claim, event);
      promoted.push(claim.id);
      for (const memberId of claim.memberIds) {
        notice(db, memberId, {
          event, action: 'promotion', entryId: claim.id, teamId: claim.teamId, teamName: claim.teamName,
          message: `Promoted from the waiting list: your ${claim.teamName ? 'team ' + claim.teamName + ' entry' : 'entry'} for ${event.code} is now confirmed.`
        });
      }
      progressed = true;
      break; // re-rank events after every promotion (allowances changed)
    }
    if (!progressed) return promoted;
  }
}
function rosterOf(db, memberIds) {
  return memberIds.map(id => {
    const u = db.users.find(x => x.id === id);
    return { id: u.id, name: u.name, email: u.email, division: u.division };
  });
}
function submitEntry(db, event, { team = null, memberIds, captainId }) {
  const atLimit = () => memberIds.some(id => confirmedCount(db, id) >= MAX_CONFIRMED);
  const blocked = () => atLimit() || !!scheduleConflict(db, memberIds, event);
  // Repeated declined submission while conditions are unchanged (place still
  // available, a member still at the limit, same roster/team) returns the
  // existing declined entry: no new entry, notices or sequence. If the
  // allowance was freed or the event filled, a fresh decision is made below.
  if (vacancies(db, event) > 0 && blocked()) {
    const prior = db.entries.filter(e => e.eventId === event.id && e.status === 'declined'
      && (e.teamId || null) === (team?.id || null)
      && e.memberIds.length === memberIds.length
      && e.memberIds.every(id => memberIds.includes(id)))
      .sort((a, b) => b.seq - a.seq)[0];
    if (prior) return { entry: prior, duplicate: true };
  }
  // Eligible waiting claims precede any new applicant.
  settle(db);
  const captain = db.users.find(u => u.id === captainId);
  const entry = {
    id: randomUUID(), eventId: event.id, eventCode: event.code, format: event.format,
    teamId: team?.id || null, teamName: team?.name || '', captainId,
    memberIds: [...memberIds], roster: rosterOf(db, memberIds),
    division: captain.division, status: 'waiting',
    submittedAt: db.festival.clock, seq: nextSeq(db),
    confirmedAt: null, withdrawnAt: null, withdrawReason: '', withdrawnBy: null
  };
  if (vacancies(db, event) > 0) {
    if (blocked()) {
      entry.status = 'declined';
      db.entries.push(entry);
      for (const memberId of memberIds) {
        notice(db, memberId, {
          event, action: 'declined', entryId: entry.id, teamId: entry.teamId, teamName: entry.teamName,
          message: `Entry declined for ${event.code}: a place was available but a member has reached the limit of ${MAX_CONFIRMED} confirmed entries or has a schedule conflict.`
        });
      }
      return { entry, duplicate: false };
    }
    entry.status = 'confirmed';
    entry.confirmedAt = db.festival.clock;
    createInvoice(db, entry, event);
  }
  db.entries.push(entry);
  if (team) {
    team.locked = true;
    expireInvitations(db, i => i.teamId === team.id);
  }
  for (const memberId of memberIds) {
    notice(db, memberId, {
      event, action: entry.status, entryId: entry.id, teamId: entry.teamId, teamName: entry.teamName,
      message: entry.status === 'confirmed'
        ? `Entry confirmed for ${event.code}${entry.teamName ? ' (team ' + entry.teamName + ')' : ''}.`
        : `Placed on the waiting list for ${event.code}${entry.teamName ? ' (team ' + entry.teamName + ')' : ''}.`
    });
  }
  return { entry, duplicate: false };
}
function activeEntryFor(db, eventId, userId) {
  return db.entries.find(e => e.eventId === eventId && ['confirmed', 'waiting'].includes(e.status) && e.memberIds.includes(userId));
}
export function enterWorkshop(db, user, event) {
  assert(event.format === 'Workshop', 'Competitions are entered as a team.');
  assert(event.published && !event.canceled && state(event, db.festival.clock) === 'Open', 'Entries are accepted only while registration is open.');
  const existing = activeEntryFor(db, event.id, user.id);
  if (existing) return { entry: existing, duplicate: true };
  return submitEntry(db, event, { memberIds: [user.id], captainId: user.id });
}
export function formTeam(db, user, event, name) {
  assert(event.format === 'Competition', 'Teams are formed for competitions only.');
  assert(event.published && !event.canceled && state(event, db.festival.clock) === 'Open', 'A team may be formed only while registration for a published competition is open.');
  const teamName = clean(name);
  assert(teamName, 'Team name is required.');
  assert(!db.teams.some(t => t.eventId === event.id && !t.dissolved && t.memberIds.includes(user.id)),
    'You already belong to a team in this competition.', 409);
  const team = {
    id: randomUUID(), eventId: event.id, eventCode: event.code, name: teamName,
    captainId: user.id, memberIds: [user.id], locked: false, dissolved: false,
    createdAt: db.festival.clock, seq: nextSeq(db)
  };
  db.teams.push(team);
  expireInvitations(db, i => i.eventId === event.id && i.recipientId === user.id);
  return team;
}
function getTeam(db, teamId) {
  const team = db.teams.find(t => t.id === teamId && !t.dissolved);
  assert(team, 'Team not found.', 404);
  return team;
}
function teamEventOpen(db, team) {
  const event = db.events.find(e => e.id === team.eventId);
  assert(event && event.published && !event.canceled && state(event, db.festival.clock) === 'Open',
    'Membership changes are permitted only during open registration.');
  return event;
}
export function inviteToTeam(db, user, teamId, email) {
  const team = getTeam(db, teamId);
  assert(team.captainId === user.id, 'Only the captain may invite participants.', 403);
  const event = teamEventOpen(db, team);
  assert(!team.locked, 'The roster is locked by an active entry.');
  assert(team.memberIds.length < 5, 'A team may have at most 5 members.');
  const recipient = db.users.find(u => u.email === clean(email).toLowerCase());
  assert(recipient && recipient.role === 'participant', 'Invite a registered participant by email.', 404);
  assert(!team.memberIds.includes(recipient.id), 'That participant is already in the team.', 409);
  assert(!db.invitations.some(i => i.teamId === team.id && i.recipientId === recipient.id && i.status === 'outstanding'),
    'That participant already has an outstanding invitation from this team.', 409);
  const invitation = {
    id: randomUUID(), eventId: event.id, eventCode: event.code, teamId: team.id, teamName: team.name,
    senderId: user.id, recipientId: recipient.id, status: 'outstanding',
    createdAt: db.festival.clock, seq: nextSeq(db), outcomeAt: null
  };
  db.invitations.push(invitation);
  notice(db, recipient.id, {
    event, action: 'invitation', teamId: team.id, teamName: team.name,
    message: `You are invited to join team ${team.name} for ${event.code}.`
  });
  return invitation;
}
export function revokeInvitation(db, user, teamId, invitationId) {
  const team = getTeam(db, teamId);
  assert(team.captainId === user.id, 'Only the captain may revoke an invitation.', 403);
  const invitation = db.invitations.find(i => i.id === invitationId && i.teamId === team.id);
  assert(invitation, 'Invitation not found.', 404);
  if (invitation.status === 'revoked') return { invitation, repeated: true };
  assert(invitation.status === 'outstanding', 'Only an outstanding invitation may be revoked.', 409);
  invitation.status = 'revoked';
  invitation.outcomeAt = db.festival.clock;
  const event = db.events.find(e => e.id === team.eventId);
  notice(db, invitation.recipientId, {
    event, action: 'invitation-revoked', teamId: team.id, teamName: team.name,
    message: `Your invitation to join team ${team.name} for ${event.code} was revoked.`
  });
  return { invitation, repeated: false };
}
export function respondInvitation(db, user, invitationId, accept) {
  const invitation = db.invitations.find(i => i.id === invitationId);
  assert(invitation, 'Invitation not found.', 404);
  assert(invitation.recipientId === user.id, 'Only the recipient may accept or decline this invitation.', 403);
  if ((accept && invitation.status === 'accepted') || (!accept && invitation.status === 'declined')) {
    return { invitation, repeated: true };
  }
  assert(invitation.status === 'outstanding', 'This invitation is no longer outstanding.', 409);
  const team = getTeam(db, invitation.teamId);
  const event = teamEventOpen(db, team);
  if (accept) {
    assert(!team.locked, 'The roster is locked by an active entry.');
    assert(team.memberIds.length < 5, 'A team may have at most 5 members.');
    assert(!db.teams.some(t => t.eventId === event.id && !t.dissolved && t.memberIds.includes(user.id)),
      'You already belong to a team in this competition.', 409);
    team.memberIds.push(user.id);
    invitation.status = 'accepted';
    invitation.outcomeAt = db.festival.clock;
    expireInvitations(db, i => i.id !== invitation.id && i.eventId === event.id && i.recipientId === user.id);
    notice(db, team.captainId, {
      event, action: 'invitation-accepted', teamId: team.id, teamName: team.name,
      message: `${user.name} accepted the invitation to join team ${team.name} for ${event.code}.`
    });
  } else {
    invitation.status = 'declined';
    invitation.outcomeAt = db.festival.clock;
    notice(db, team.captainId, {
      event, action: 'invitation-declined', teamId: team.id, teamName: team.name,
      message: `${user.name} declined the invitation to join team ${team.name} for ${event.code}.`
    });
  }
  return { invitation, repeated: false };
}
export function leaveTeam(db, user, teamId) {
  const team = getTeam(db, teamId);
  assert(team.memberIds.includes(user.id), 'You are not a member of this team.', 403);
  teamEventOpen(db, team);
  assert(!team.locked, 'The roster is locked by an active entry.');
  if (team.captainId === user.id) {
    assert(false, team.memberIds.length > 1
      ? 'Transfer leadership to another accepted member before leaving.'
      : 'A captain must transfer leadership to another accepted member before leaving; invite and accept a member first, then transfer leadership.');
  }
  team.memberIds = team.memberIds.filter(id => id !== user.id);
  return team;
}
export function transferCaptaincy(db, user, teamId, memberId) {
  const team = getTeam(db, teamId);
  assert(team.captainId === user.id, 'Only the captain may transfer leadership.', 403);
  teamEventOpen(db, team);
  assert(!team.locked, 'Captaincy is locked by an active entry.');
  assert(memberId !== user.id && team.memberIds.includes(memberId),
    'Transfer leadership to another accepted member.');
  team.captainId = memberId;
  return team;
}
export function enterTeam(db, user, event, teamId) {
  assert(event.format === 'Competition', 'Workshops are entered individually.');
  assert(event.published && !event.canceled && state(event, db.festival.clock) === 'Open', 'Entries are accepted only while registration is open.');
  const team = getTeam(db, teamId);
  assert(team.eventId === event.id, 'That team belongs to a different competition.');
  assert(team.captainId === user.id, 'Only the captain may enter the team.', 403);
  const existing = db.entries.find(e => e.teamId === team.id && ['confirmed', 'waiting'].includes(e.status));
  if (existing) return { entry: existing, duplicate: true };
  assert(!team.locked, 'The roster is locked by an active entry.');
  assert(team.memberIds.length >= 3 && team.memberIds.length <= 5,
    'A team entry submits all 3 to 5 accepted members together.');
  for (const memberId of team.memberIds) {
    assert(!activeEntryFor(db, event.id, memberId),
      'A member already appears in an active entry for this event.', 409);
  }
  return submitEntry(db, event, { team, memberIds: team.memberIds, captainId: team.captainId });
}
export function withdrawEntry(db, user, entryId, reason = '') {
  const entry = db.entries.find(e => e.id === entryId);
  assert(entry, 'Entry not found.', 404);
  const event = db.events.find(e => e.id === entry.eventId);
  const isOwner = event && event.ownerId === user.id && user.role === 'organizer';
  const isEntrant = entry.format === 'Workshop' && entry.memberIds.includes(user.id);
  const isCaptain = entry.format === 'Competition' && entry.captainId === user.id;
  assert(isOwner || isEntrant || isCaptain, 'You do not have permission to withdraw this entry.', 403);
  if (entry.status === 'withdrawn') return { entry, repeated: true };
  assert(['confirmed', 'waiting'].includes(entry.status), 'Only an active entry may be withdrawn.', 409);
  assert(db.festival.clock < event.closesAt, 'Entries may be withdrawn only before registration closes.');
  const cleanReason = clean(reason);
  if (isOwner && !isEntrant && !isCaptain) assert(cleanReason, 'The event owner must give a reason for withdrawal.');
  const wasConfirmed = entry.status === 'confirmed';
  entry.status = 'withdrawn';
  entry.withdrawnAt = db.festival.clock;
  if (wasConfirmed) {
    ensureTask2(db);
    const invoice = db.invoices.find(i => i.entryId === entry.id);
    if (invoice) {
      const verified = verifiedAmount(db, entry.id);
      const organizerWithdrawal = isOwner && !isEntrant && !isCaptain;
      invoice.refundEntitlement = organizerWithdrawal ? verified : roundHalfUp(verified * 0.6);
      invoice.balanceVoided = true;
      for (const p of db.payments) if (p.entryId === entry.id && p.status === 'pending') p.status = 'voided';
    }
  }
  entry.withdrawReason = cleanReason;
  entry.withdrawnBy = user.id;
  if (entry.teamId) {
    const team = db.teams.find(t => t.id === entry.teamId);
    if (team) team.locked = false;
  }
  for (const memberId of entry.memberIds) {
    notice(db, memberId, {
      event, action: 'withdrawal', entryId: entry.id, teamId: entry.teamId, teamName: entry.teamName,
      message: `Entry withdrawn for ${event.code}${entry.teamName ? ' (team ' + entry.teamName + ')' : ''}.${cleanReason ? ' Reason: ' + cleanReason : ''}`
    });
  }
  settle(db);
  return { entry, repeated: false };
}
// Apply every closing time reached by the new clock: outstanding invitations
// and waiting entries expire, waiting teams unlock, confirmations stand.
export function applyClosings(db, newClock) {
  const closing = db.events
    .filter(e => e.published && e.closesAt <= newClock)
    .sort((a, b) => cmp(a.closesAt, b.closesAt) || cmp(a.code, b.code));
  for (const event of closing) {
    expireInvitations(db, i => i.eventId === event.id, event.closesAt);
    for (const entry of db.entries.filter(e => e.eventId === event.id && e.status === 'waiting')) {
      entry.status = 'expired';
      auditSystem(db, event, 'waiting-expired', { status: 'waiting' }, { status: 'expired', entryId: entry.id });
      if (entry.teamId) {
        const team = db.teams.find(t => t.id === entry.teamId);
        if (team) team.locked = false;
      }
      for (const memberId of entry.memberIds) {
        notice(db, memberId, {
          event, action: 'waiting-expired', entryId: entry.id, teamId: entry.teamId, teamName: entry.teamName,
          at: event.closesAt,
          message: `Waiting-list entry expired for ${event.code}${entry.teamName ? ' (team ' + entry.teamName + ')' : ''} when registration closed.`
        });
      }
    }
  }
}
export function organizerEntries(db, event) {
  const entries = db.entries.filter(e => e.eventId === event.id);
  // One explicit claim order: waiting claims first in priority order
  // (division B > C > A, then submission sequence), then confirmed entries
  // in submission order, then inactive history in submission order.
  const sections = [
    ['Waiting (priority order)', waitingOrder(entries)],
    ['Confirmed', entries.filter(e => e.status === 'confirmed').sort((a, b) => a.seq - b.seq)],
    ['History', entries.filter(e => !['confirmed', 'waiting'].includes(e.status)).sort((a, b) => a.seq - b.seq)]
  ];
  let order = 0;
  const ordered = sections.flatMap(([claimSection, list]) =>
    list.map(e => ({ ...entryView(db, e), claimOrder: ++order, claimSection })));
  return {
    event: { id: event.id, code: event.code, title: event.title, format: event.format, capacity: event.capacity },
    capacity: event.capacity,
    occupancy: occupancy(db, event.id),
    vacancies: vacancies(db, event),
    queueSize: queueSize(db, event.id),
    entries: ordered
  };
}
