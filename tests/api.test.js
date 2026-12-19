import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {createApp} from '../backend/app.js';
import {memoryStore} from '../backend/store.js';
import {randomUUID} from 'node:crypto';
import {initialData,syncSeedEventWindows,syncSeedPasswords} from '../backend/seed.js';
import {comparePassword} from '../backend/password.js';
const TEST_PASSWORD=randomUUID();
const seed=await initialData({demo:true,demoPassword:TEST_PASSWORD});
const fresh=()=>request(createApp(memoryStore(seed),'test-jwt-secret-do-not-use-in-production'));
const login=async(api,email)=>{const response=await api.post('/api/auth/login').send({email,password:TEST_PASSWORD});assert.equal(response.status,200);return 'Bearer '+response.body.token;};
const draft={code:'NEW1',title:'Test Event',description:'A valid draft.',format:'Workshop',capacity:10,fee:0,opensAt:'2027-01-13T10:00',closesAt:'2027-01-14T13:00'};
test('Home, pagination and catalog states; drafts are private',async()=>{
  const api=fresh(),home=await api.get('/api/home'),events=await api.get('/api/events');
  assert.equal(home.body.festival.publishedCount,8);assert.equal(home.body.deadlines.length,3);assert.equal(events.body.total,8);assert.equal(events.body.events.length,6);assert.equal((await api.get('/api/events?page=2')).body.events.length,2);
  assert.equal((await api.get('/api/events/CLOUD909')).status,404);
  assert.equal((await api.get('/api/events/AI101').set('Authorization','Bearer invalid-token')).status,200);
  assert.equal((await api.get('/api/events/CLOUD909').set('Authorization','Bearer invalid-token')).status,404);
  const admin=await login(api,'admin@festival.test');assert.equal((await api.get('/api/events/CLOUD909').set('Authorization',admin)).status,200);
});
test('Participant registration, unique email, profile allowlist, role restrictions and logout',async()=>{
  const api=fresh();const body={name:'New Student',email:'  Student@uni.test ',password:randomUUID(),university:'University',division:'B',role:'admin'};
  const res=await api.post('/api/auth/register').send(body);assert.equal(res.status,201);assert.equal(res.body.user.role,'participant');assert.equal(res.body.user.email,'student@uni.test');assert.equal(res.body.user.passwordHash,undefined);
  assert.equal((await api.post('/api/auth/register').send({...body,email:'STUDENT@UNI.TEST'})).status,409);
  const token='Bearer '+res.body.token;
  assert.equal((await api.get('/api/admin/dashboard').set('Authorization',token)).status,403);
  assert.equal((await api.patch('/api/participant/profile').set('Authorization',token).send({email:'changed@test.com'})).status,400);
  assert.equal((await api.patch('/api/participant/profile').set('Authorization',token).send({name:'Updated'})).body.name,'Updated');
  assert.equal((await api.post('/api/auth/logout').set('Authorization',token)).status,200);assert.equal((await api.get('/api/auth/me').set('Authorization',token)).status,401);
  const short=await api.post('/api/auth/register').send({name:'Short Password',email:'short@uni.test',password:'x',university:'University',division:'C'});
  assert.equal(short.status,201);
  const longPassword='x'.repeat(100);
  assert.equal((await api.post('/api/auth/register').send({name:'Long Password',email:'long@uni.test',password:longPassword,university:'University',division:'A'})).status,201);
  assert.equal((await api.post('/api/auth/login').send({email:'long@uni.test',password:longPassword})).status,200);
});
test('Organizer ownership, rollback of invalid publication, unpublish releases slot',async()=>{
  const api=fresh(),one=await login(api,'organizer1@festival.test'),two=await login(api,'organizer2@festival.test');
  const created=await api.post('/api/organizer/events').set('Authorization',one).send(draft);assert.equal(created.status,201);assert.equal(created.body.state,'Draft');const id=created.body.id;
  assert.equal((await api.patch('/api/organizer/events/'+id).set('Authorization',two).send({title:'Steal'})).status,403);
  assert.equal((await api.post('/api/organizer/events/'+id+'/publish').set('Authorization',one)).status,400);
  assert.equal((await api.get('/api/events/NEW1')).status,404);
  assert.equal((await api.get('/api/home')).body.festival.publishedCount,8);
  // AI101 is upcoming, and unpublishing it releases its overlap.
  assert.equal((await api.post('/api/organizer/events/e1/unpublish').set('Authorization',one)).status,200);
  assert.equal((await api.post('/api/organizer/events/'+id+'/publish').set('Authorization',one)).status,200);
  assert.equal((await api.get('/api/events/NEW1')).status,200);
  assert.equal((await api.get('/api/home')).body.festival.publishedCount,8);
  assert.equal((await api.patch('/api/organizer/events/'+id).set('Authorization',one).send({code:'NEW2'})).status,400);
  assert.equal((await api.post('/api/organizer/events').set('Authorization',one).send({...draft,capacity:27})).status,400);
  assert.equal((await api.post('/api/organizer/events').set('Authorization',one).send({...draft,code:' SPACE1 '})).status,400);
});
test('Clock forward only; dates locked; equal boundary and cross-state consistency',async()=>{
  const api=fresh(),admin=await login(api,'admin@festival.test'),organizer=await login(api,'organizer1@festival.test');
  assert.equal((await api.post('/api/admin/clock').set('Authorization',admin).send({clock:'2027-01-12T10:00'})).status,400);
  assert.equal((await api.patch('/api/admin/festival').set('Authorization',admin).send({firstDate:'2027-02-20'})).status,400);
  assert.equal((await api.post('/api/admin/clock').set('Authorization',admin).send({clock:'2027-01-15T16:00'})).status,200);
  assert.equal((await api.get('/api/events/AI101')).body.state,'Closed');assert.equal((await api.get('/api/events/WEB202')).body.state,'Closed');assert.equal((await api.get('/api/events/UX808')).body.state,'Open');
  const dashboard=await api.get('/api/admin/dashboard').set('Authorization',admin);
  assert.equal(dashboard.body.counts.Closed,6);assert.equal(dashboard.body.counts.Open,1);assert.equal(dashboard.body.counts.Upcoming,1);
  assert.equal((await api.patch('/api/organizer/events/e1').set('Authorization',organizer).send({fee:1})).status,400);
  assert.equal((await api.patch('/api/organizer/events/e1').set('Authorization',organizer).send({title:'Updated'})).status,200);
  assert.equal((await api.post('/api/organizer/events/e1/unpublish').set('Authorization',organizer)).status,400);
});
test('Admin creates organizer and judge only; judge sees identity and cannot administer',async()=>{
  const api=fresh(),admin=await login(api,'admin@festival.test');
  const body={name:'New Judge',email:'NewJudge@festival.test',password:randomUUID(),role:'judge',university:'University',division:'B'};
  assert.equal((await api.post('/api/admin/users').set('Authorization',admin).send({...body,role:'admin'})).status,400);
  assert.equal((await api.post('/api/admin/users').set('Authorization',admin).send(body)).status,201);
  assert.equal((await api.post('/api/admin/users').set('Authorization',admin).send({...body,email:' ADMIN@FESTIVAL.TEST '})).status,409);
  const users=await api.get('/api/admin/users?role=judge&search=newjudge').set('Authorization',admin);assert.equal(users.body.length,1);assert.equal(users.body[0].passwordHash,undefined);
  const judge=await login(api,'judge@festival.test');
  const identity=await api.get('/api/auth/me').set('Authorization',judge);
  assert.equal(identity.status,200);assert.equal(identity.body.role,'judge');assert.equal(identity.body.university,'University of Technology');
  assert.equal((await api.get('/api/judge').set('Authorization',judge)).status,404);
  assert.equal((await api.get('/api/admin/users').set('Authorization',judge)).status,403);assert.equal((await api.post('/api/organizer/events').set('Authorization',judge).send(draft)).status,403);
});
test('Initial setup permits one initial clock configuration and first publication locks dates',async()=>{
  const empty=structuredClone(seed);empty.events=[];empty.festival.datesLocked=false;empty.festival.clockInitialized=false;
  const api=request(createApp(memoryStore(empty),'test-jwt-secret-do-not-use-in-production'));
  const admin=await login(api,'admin@festival.test'),organizer=await login(api,'organizer1@festival.test');
  assert.equal((await api.post('/api/organizer/events').set('Authorization',organizer).send(draft)).status,400);
  assert.equal((await api.post('/api/admin/clock').set('Authorization',admin).send({clock:'2027-01-13T10:00'})).status,400);
  const setup=await api.patch('/api/admin/festival').set('Authorization',admin).send({title:'New Festival',firstDate:'2027-01-20',initialClock:'2027-01-10T10:00'});
  assert.equal(setup.status,200);assert.equal(setup.body.clock,'2027-01-10T10:00');
  assert.equal((await api.patch('/api/admin/festival').set('Authorization',admin).send({initialClock:'2027-01-09T10:00'})).status,400);
  const created=await api.post('/api/organizer/events').set('Authorization',organizer).send(draft);assert.equal(created.status,201);
  assert.equal((await api.patch('/api/admin/festival').set('Authorization',admin).send({firstDate:'2027-01-14'})).status,400);
  assert.equal((await api.post('/api/organizer/events/'+created.body.id+'/publish').set('Authorization',organizer)).status,200);
  assert.equal((await api.patch('/api/admin/festival').set('Authorization',admin).send({firstDate:'2027-01-21'})).status,400);
});

test('Seed passwords sync from deployment environment variables',async()=>{
  const db=structuredClone(seed);db.sessions=[{id:'old-admin-session',userId:'u1',expiresAt:Date.now()+1000}];
  const changed=await syncSeedPasswords(db,{ADMIN_PASSWORD:'short-admin',ORGANIZER1_PASSWORD:'short-org1',ORGANIZER2_PASSWORD:'short-org2'});
  assert.equal(changed,3);
  assert.equal(await comparePassword('short-admin',db.users[0].passwordHash),true);
  assert.equal(await comparePassword('short-org1',db.users[1].passwordHash),true);
  assert.equal(await comparePassword('short-org2',db.users[2].passwordHash),true);
  assert.equal(db.sessions.length,0);
});


test('Seed registration windows are at most three days and old live windows migrate',()=>{
  const threeDays=3*24*60*60*1000;
  for(const event of seed.events){
    assert.ok(Date.parse(event.closesAt)-Date.parse(event.opensAt)<=threeDays,event.code);
  }
  const db=structuredClone(seed);
  const old={SEC404:['2027-01-11T09:00','2027-01-14T15:00'],DATA505:['2027-01-12T09:00','2027-01-15T12:00'],CODE606:['2027-01-09T08:00','2027-01-12T10:00'],UX808:['2027-01-13T09:00','2027-01-17T17:00']};
  for(const event of db.events) if(old[event.code]) [event.opensAt,event.closesAt]=old[event.code];
  assert.equal(syncSeedEventWindows(db),4);
  for(const event of db.events){
    assert.ok(Date.parse(event.closesAt)-Date.parse(event.opensAt)<=threeDays,event.code);
  }
  assert.equal(syncSeedEventWindows(db),0);
});
