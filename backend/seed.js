import { comparePassword, hashPassword } from './password.js';
import { validateEvent, validateOverlap } from './rules.js';
import { randomBytes, randomUUID } from 'node:crypto';
export const SEED_ACCOUNTS = [
  ['admin','Festival Administrator','admin@festival.test','ADMIN_PASSWORD','University of Technology',''],
  ['organizer','Ayesha Malik','organizer1@festival.test','ORGANIZER1_PASSWORD','University of Technology','A'],
  ['organizer','Hamza Ali','organizer2@festival.test','ORGANIZER2_PASSWORD','University of Technology','B'],
  ['judge','Dr. Sara Ahmed','judge@festival.test','JUDGE_PASSWORD','University of Technology','C'],
  ['judge','Dr. Bilal Khan','judge2@festival.test','JUDGE2_PASSWORD','University of Technology','A'],
  ['judge','Dr. Maria Iqbal','judge3@festival.test','JUDGE3_PASSWORD','University of Technology','B'],
  ['participant','Demo Participant','participant@festival.test','PARTICIPANT_PASSWORD','University of Technology','A']
];
// Production seed-account passwords are controlled by deployment environment
// variables. Syncing them at startup lets the owner rotate/reset those test
// accounts by updating the variables and redeploying, without editing MongoDB.
export async function syncSeedPasswords(db, env = process.env) {
  const changedUserIds = [];
  await Promise.all(SEED_ACCOUNTS.map(async ([, , email, key]) => {
    const password = env[key];
    const user = db.users.find(candidate => candidate.email === email);
    if (!user || typeof password !== 'string' || !password) return;
    if (await comparePassword(password, user.passwordHash)) return;
    user.passwordHash = await hashPassword(password);
    changedUserIds.push(user.id);
  }));
  if (changedUserIds.length) {
    db.sessions = db.sessions.filter(session => !changedUserIds.includes(session.userId));
  }
  return changedUserIds.length;
}

// One-time correction for already-seeded production data: shorten the four
// original seed registration windows that exceeded three days. Only exact
// original windows are changed, so later organizer edits are preserved.
const SEED_WINDOW_CORRECTIONS = {
  SEC404: [['2027-01-11T09:00','2027-01-14T15:00'],['2027-01-11T15:00','2027-01-14T15:00']],
  DATA505: [['2027-01-12T09:00','2027-01-15T12:00'],['2027-01-12T09:00','2027-01-15T09:00']],
  CODE606: [['2027-01-09T08:00','2027-01-12T10:00'],['2027-01-09T10:00','2027-01-12T10:00']],
  UX808: [['2027-01-13T09:00','2027-01-17T17:00'],['2027-01-14T17:00','2027-01-17T17:00']]
};
export function syncSeedEventWindows(db) {
  let changed = 0;
  for (const event of db.events) {
    const correction = SEED_WINDOW_CORRECTIONS[event.code];
    if (!correction) continue;
    const [[oldOpens,oldCloses],[newOpens,newCloses]] = correction;
    if (event.opensAt === oldOpens && event.closesAt === oldCloses) {
      event.opensAt = newOpens;
      event.closesAt = newCloses;
      changed++;
    }
  }
  return changed;
}
export async function initialData({ demo = false, empty = false, now = process.env, demoPassword = '' } = {}) {
  const definitions = SEED_ACCOUNTS;
  const users = [];
  for (let i=0;i<definitions.length;i++) {
    const [role,name,email,key,university,division] = definitions[i];
    const password = demo ? demoPassword : now[key];
    if (typeof password !== 'string' || !password) throw new Error(demo ? 'A generated local demo password is required.' : 'Set '+key+' before initializing MongoDB.');
    users.push({ id:'u'+(i+1),role,name,email,passwordHash:await hashPassword(password),university,division });
  }
  const festival = {title:'University Technology Festival',firstDate:'2027-01-20',clock:'2027-01-12T10:00',datesLocked:!empty,clockInitialized:!empty};
  const raw = [
    ['AI101','AI for Everyone','Workshop','Build your first intelligent application through practical, beginner-friendly exercises.',18,500,'2027-01-13T09:00','2027-01-15T16:00','u2'],
    ['WEB202','Web Design Sprint','Competition','Prototype a responsive and accessible web experience in a fast-paced team challenge.',26,1000,'2027-01-11T09:00','2027-01-14T09:00','u3'],
    ['ROBO303','Robotics Challenge','Competition','Design a small robotic solution for an exciting engineering problem.',20,1800,'2027-01-10T09:00','2027-01-11T17:00','u2'],
    ['SEC404','Cybersecurity Essentials','Workshop','Learn the fundamentals of defending systems and identifying common security threats.',24,750,'2027-01-11T15:00','2027-01-14T15:00','u2'],
    ['DATA505','Data Science Lab','Workshop','Explore real datasets, visual storytelling and introductory predictive analytics.',20,0,'2027-01-12T09:00','2027-01-15T09:00','u3'],
    ['CODE606','Code Arena','Competition','Solve algorithmic problems collaboratively and put your coding skills to the test.',26,1200,'2027-01-09T10:00','2027-01-12T10:00','u3'],
    ['IOT707','Internet of Things Studio','Workshop','Connect sensors and learn how connected devices exchange useful information.',22,900,'2027-01-16T09:00','2027-01-18T17:00','u2'],
    ['UX808','Design Thinking Lab','Workshop','Practice research, rapid prototyping and creative problem-solving for real users.',16,0,'2027-01-14T17:00','2027-01-17T17:00','u3']
  ];
  const events = empty ? [] : raw.map(([code,title,format,description,capacity,fee,opensAt,closesAt,ownerId],i) =>
    ({ id:'e'+(i+1),code,title,format,description,capacity,fee,opensAt,closesAt,ownerId,published:true,
       allocation:null,judgeIds:[],canceled:false,cancellation:null,
       attendance:{status:'not-open',openedAt:null,finalizedAt:null,marks:{},rosterEntryIds:[]} }));
  if (!empty) events.push({id:'e9',code:'CLOUD909',title:'Cloud Computing Lab',format:'Workshop',description:'Explore cloud services and learn deployment fundamentals.',capacity:20,fee:650,opensAt:'2027-01-17T09:00',closesAt:'2027-01-19T17:00',ownerId:'u2',published:false,allocation:null,judgeIds:[],canceled:false,cancellation:null,attendance:{status:'not-open',openedAt:null,finalizedAt:null,marks:{},rosterEntryIds:[]}});
  events.forEach(e=>{validateEvent(e,festival);validateOverlap(events,e);});
  const venues = empty ? [] : structuredClone(SEED_VENUES);
  if (!empty) applySeedSchedule(events, users);
  return {festival,users,events,sessions:[],teams:[],entries:[],invitations:[],notices:[],sequence:0,
    venues,invoices:[],payments:[],refunds:[],evaluations:[],drafts:[],publications:[],appeals:[],audit:[],operations:[]};
}

// Task 2 migration for already-seeded production data: initialize the new
// collections without wiping users/events, and leave a competition open at
// the stored clock (WEB202 was Upcoming in Task 1) by moving only its exact
// original window, and only while it has no teams/entries yet.
export function syncTask2(db) {
  let changed = 0;
  for (const key of ['teams','entries','invitations','notices']) {
    if (!Array.isArray(db[key])) { db[key] = []; changed++; }
  }
  if (typeof db.sequence !== 'number') { db.sequence = 0; changed++; }
  const web = db.events.find(e => e.code === 'WEB202');
  if (web && web.opensAt === '2027-01-14T09:00' && web.closesAt === '2027-01-16T18:00'
      && !db.teams.some(t => t.eventId === web.id) && !db.entries.some(e => e.eventId === web.id)) {
    web.opensAt = '2027-01-11T09:00';
    web.closesAt = '2027-01-14T09:00';
    changed++;
  }
  return changed;
}

export const SEED_VENUES = [
  { id:'v1', code:'MAIN-HALL', name:'Main Hall', seats:150 },
  { id:'v2', code:'LAB-1', name:'Computer Lab 1', seats:30 },
  { id:'v3', code:'LAB-2', name:'Computer Lab 2', seats:30 },
  { id:'v4', code:'AUDITORIUM', name:'Auditorium', seats:200 }
];
// Demo program: some events scheduled with judges, others left unscheduled but
// registrable (AI101, IOT707, UX808). WEB202 competition + SEC404/DATA505
// workshops remain open for registration at the stored clock.
const SEED_SCHEDULE = {
  WEB202:['v1','2027-01-20','09:00','12:00'],
  SEC404:['v2','2027-01-20','13:00','15:00'],
  DATA505:['v3','2027-01-21','09:00','11:00'],
  ROBO303:['v1','2027-01-21','13:00','16:00'],
  CODE606:['v1','2027-01-22','09:00','12:00']
};
function applySeedSchedule(events, users, venues = SEED_VENUES) {
  const judgeIds = users.filter(u=>u.role==='judge').map(u=>u.id);
  for (const event of events) {
    if (!event.published || event.canceled) continue;
    const slot = SEED_SCHEDULE[event.code];
    if (slot && !event.allocation) {
      const venue = venues.find(v => v.id === slot[0]);
      const needed = event.format === 'Competition' ? event.capacity * 5 : event.capacity;
      const candidate = { venueId:slot[0], day:slot[1], start:slot[2], end:slot[3] };
      const clash = events.some(other => other.id !== event.id && other.published && !other.canceled && other.allocation
        && other.allocation.day === candidate.day && candidate.start < other.allocation.end && other.allocation.start < candidate.end
        && (other.allocation.venueId === candidate.venueId
          || (event.judgeIds || []).some(id => (other.judgeIds || []).includes(id))));
      if (venue && venue.seats >= needed && !clash) {
        event.allocation = { ...candidate, version:1 };
      }
    }
    if (event.format==='Competition' && (!event.judgeIds || !event.judgeIds.length) && judgeIds.length>=3) {
      event.judgeIds = judgeIds.slice(0,3);
    }
  }
}
// Task 3 migration for existing production data: idempotent, preserves
// users/events/entries, adds venues, judge accounts 2/3, seed schedule and
// invoices for already-confirmed entries.
export async function syncTask3(db, env = process.env) {
  let changed = 0;
  for (const key of ['venues','invoices','payments','refunds','evaluations','drafts','publications','appeals','audit','operations']) {
    if (!Array.isArray(db[key])) { db[key]=[]; changed++; }
  }
  if (!db.venues.length) { db.venues = structuredClone(SEED_VENUES); changed++; }
  for (const [role,name,email,key,university,division] of SEED_ACCOUNTS) {
    if (!db.users.some(u=>u.email===email)) {
      const password = env[key] || env.JUDGE_PASSWORD || randomBytes(18).toString('base64url');
      db.users.push({ id:randomUUID(), role, name, email, passwordHash:await hashPassword(password), university, division });
      changed++;
    }
  }
  for (const event of db.events) {
    if (event.allocation === undefined) { event.allocation=null; changed++; }
    if (!Array.isArray(event.judgeIds)) { event.judgeIds=[]; changed++; }
    if (event.canceled === undefined) { event.canceled=false; changed++; }
    if (event.cancellation === undefined) { event.cancellation=null; changed++; }
    if (!event.attendance) { event.attendance={status:'not-open',openedAt:null,finalizedAt:null,marks:{},rosterEntryIds:[]}; changed++; }
  }
  const beforeAlloc = JSON.stringify(db.events.map(e=>[e.allocation,e.judgeIds]));
  applySeedSchedule(db.events, db.users, db.venues);
  if (JSON.stringify(db.events.map(e=>[e.allocation,e.judgeIds])) !== beforeAlloc) changed++;
  // Invoices for entries confirmed before the program existed.
  const { createInvoice } = await import('./entries.js');
  for (const entry of db.entries || []) {
    if ((entry.status==='confirmed' || entry.confirmedAt) && !db.invoices.some(i=>i.entryId===entry.id)) {
      const event = db.events.find(e=>e.id===entry.eventId);
      if (event && entry.confirmedAt) { createInvoice(db, entry, event); changed++; }
    }
  }
  return changed;
}
