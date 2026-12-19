import { comparePassword, hashPassword } from './password.js';
import { validateEvent, validateOverlap } from './rules.js';
export const SEED_ACCOUNTS = [
  ['admin','Festival Administrator','admin@festival.test','ADMIN_PASSWORD','University of Technology',''],
  ['organizer','Ayesha Malik','organizer1@festival.test','ORGANIZER1_PASSWORD','University of Technology','A'],
  ['organizer','Hamza Ali','organizer2@festival.test','ORGANIZER2_PASSWORD','University of Technology','B'],
  ['judge','Dr. Sara Ahmed','judge@festival.test','JUDGE_PASSWORD','University of Technology','C'],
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
    ({ id:'e'+(i+1),code,title,format,description,capacity,fee,opensAt,closesAt,ownerId,published:true }));
  if (!empty) events.push({id:'e9',code:'CLOUD909',title:'Cloud Computing Lab',format:'Workshop',description:'Explore cloud services and learn deployment fundamentals.',capacity:20,fee:650,opensAt:'2027-01-17T09:00',closesAt:'2027-01-19T17:00',ownerId:'u2',published:false});
  events.forEach(e=>{validateEvent(e,festival);validateOverlap(events,e);});
  return {festival,users,events,sessions:[],teams:[],entries:[],invitations:[],notices:[],sequence:0};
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
