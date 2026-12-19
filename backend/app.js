import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { assert, AppError, clean, state, counts, byClose, catalog, makeEvent, validateEvent, validateOverlap, editEvent, validDate, validTime, addDays, ROLES } from './rules.js';
import { hashPassword, comparePassword } from './password.js';
import { ensureTask2, occupancy, queueSize, vacancies, allowance, entryView, teamView, invitationView,
  enterWorkshop, enterTeam, formTeam, inviteToTeam, revokeInvitation, respondInvitation,
  leaveTeam, transferCaptaincy, withdrawEntry, applyClosings, organizerEntries, statementFor } from './entries.js';
import { listVenues, createVenue, updateVenue, scheduleEvent, assignJudges, allocationView,
  submitPayment, decidePayment, payRefund, openAttendance, attendanceView, markAttendance,
  finalizeAttendance, qualification, eligibleEntries, saveDraft, submitEvaluation,
  currentEvaluations, publishResults, fileAppeal, ruleAppeal, cancelEvent, report,
  festivalDays } from './program.js';

const publicUser = ({passwordHash,...user}) => user;
const eventView = (event, db, user=null) => { ensureTask2(db);
  const mine=user?.role==='participant'
    ? db.entries.filter(e=>e.eventId===event.id&&e.memberIds.includes(user.id)).sort((a,b)=>b.seq-a.seq)[0] : null;
  const active=mine&&['confirmed','waiting'].includes(mine.status)?mine:null;
  const {attendance:_att,judgeIds:_judges,...safeEvent}=event;
  const privileged=user&&(user.role==='admin'||user.id===event.ownerId||(event.judgeIds||[]).includes(user.id));
  return { ...safeEvent,...(privileged?{judgeIds:event.judgeIds||[]}:{}),state:event.canceled?'Canceled':state(event,db.festival.clock),organizer:db.users.find(u=>u.id===event.ownerId)?.name || 'Organizer',
    occupancy:occupancy(db,event.id),vacancies:vacancies(db,event),queueSize:queueSize(db,event.id),
    scheduled:!!event.allocation&&!event.canceled,allocation:allocationView(db,event),
    attendanceStatus:event.attendance?.status||'not-open',
    ownStatus:mine?mine.status:null,ownEntryId:active?.id||null,ownLatestEntryId:mine?.id||null }; };
const festivalView = db => ({...db.festival,middleDate:addDays(db.festival.firstDate,1),lastDate:addDays(db.festival.firstDate,2),dates:[db.festival.firstDate,addDays(db.festival.firstDate,1),addDays(db.festival.firstDate,2)],publishedCount:db.events.filter(e=>e.published).length});
function emailValue(value) {
  const email=clean(value).toLowerCase();
  assert(/^[^\s@]+@[^\s@]+$/.test(email),'Enter a valid email address.');
  return email;
}
function userFields(body, role) {
  const name=clean(body.name), email=emailValue(body.email), password=body.password;
  assert(name,'Name is required.');
  assert(typeof password==='string' && password.length>0,'Password is required.');
  const university=clean(body.university),division=typeof body.division==='string'?body.division:'';
  if(role==='participant'){assert(university,'University is required.');assert(['A','B','C'].includes(division),'Select Academic Division A, B or C.');}
  else assert(!division || ['A','B','C'].includes(division),'Select Academic Division A, B or C.');
  return {id:randomUUID(),name,email,password,role,university,division};
}
function requireUnique(db,email){assert(!db.users.some(u=>u.email===email),'This email address is already registered.',409);}
function getOwned(db,id,userId){
  const event=db.events.find(e=>e.id===id);
  assert(event,'Event not found.',404);
  assert(event.ownerId===userId,'Only the owner may modify this event.',403);
  return event;
}
export function createApp(store, secret, { staticDir }={}) {
  const app=express();
  app.disable('x-powered-by');
  app.use(express.json({limit:'100kb'}));
  app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff');res.set('Referrer-Policy','strict-origin-when-cross-origin');if(req.path.startsWith('/api'))res.set('Cache-Control','no-store');next();});
  // Session IDs are persisted. Logout revokes the JWT even if somebody retained it.
  function auth(roles=[], optional=false){
    return async(req,res,next)=>{
      const authorization=req.headers.authorization || '';
      if(optional && !authorization)return next();
      try {
        const token=authorization.startsWith('Bearer ')?authorization.slice(7):'';
        const decoded=jwt.verify(token,secret,{algorithms:['HS256']});
        const db=await store.read();
        const session=db.sessions.find(s=>s.id===decoded.jti && s.userId===decoded.sub && s.expiresAt>Date.now());
        const user=db.users.find(u=>u.id===decoded.sub);
        assert(session&&user,'Please sign in again.',401);
        assert(!roles.length||roles.includes(user.role),'You do not have permission for this action.',403);
        req.user=user;req.sessionId=session.id;next();
      } catch(err){if(optional)return next();next(err instanceof AppError?err:new AppError('Please sign in again.',401));}
    };
  }
  // Repeat authorization inside each atomic write, not just at request entry.
  function actor(db,req,roles){
    const u=db.users.find(u=>u.id===req.user.id);
    const s=db.sessions.find(s=>s.id===req.sessionId && s.userId===u?.id && s.expiresAt>Date.now());
    assert(u&&s,'Please sign in again.',401);
    assert(roles.includes(u.role),'You do not have permission for this action.',403);
    return u;
  }
  async function createSession(user){
    const id=randomUUID(),expiresAt=Date.now()+12*60*60*1000;
    await store.change(db=>{db.sessions=db.sessions.filter(s=>s.expiresAt>Date.now());db.sessions.push({id,userId:user.id,expiresAt});});
    return {user:publicUser(user),token:jwt.sign({},secret,{subject:user.id,jwtid:id,algorithm:'HS256',expiresIn:'12h'})};
  }
  app.get('/api/health',(_req,res)=>res.json({status:'ok'}));
  app.get('/api/home',auth([],true),async(req,res)=>{
    const db=await store.read();
    res.json({festival:festivalView(db),deadlines:db.events.filter(e=>e.published&&!e.canceled&&e.closesAt>db.festival.clock).sort(byClose).slice(0,3).map(e=>eventView(e,db,req.user))});
  });
  app.get('/api/events',auth([],true),async(req,res)=>{
    const db=ensureTask2(await store.read()),result=catalog(db.events.filter(e=>!e.canceled),db.festival.clock,req.query);
    res.json({...result,events:result.events.map(e=>eventView(e,db,req.user)),festival:festivalView(db)});
  });
  app.get('/api/events/:code',auth([],true),async(req,res)=>{
    const db=await store.read(),event=db.events.find(e=>e.code===req.params.code);
    assert(event&&(event.published||req.user?.role==='admin'||req.user?.id===event.ownerId),'Event not found.',404);
    ensureTask2(db);
    const view=eventView(event,db,req.user);
    if(req.user?.role==='participant'){
      view.allowance=allowance(db,req.user.id);
      const team=db.teams.find(t=>t.eventId===event.id&&!t.dissolved&&t.memberIds.includes(req.user.id));
      view.myTeam=team?teamView(db,team):null;
    }
    res.json(view);
  });
  app.post('/api/auth/register',async(req,res)=>{
    const user=userFields(req.body,'participant');
    const {password,...rest}=user;
    const passwordHash=await hashPassword(password);
    const created={...rest,passwordHash};
    await store.change(db=>{requireUnique(db,user.email);db.users.push(created);});
    res.status(201).json(await createSession(created));
  });
  app.post('/api/auth/login',async(req,res)=>{
    const email=clean(req.body.email).toLowerCase();
    const db=await store.read(),user=db.users.find(u=>u.email===email);
    assert(user && typeof req.body.password==='string' && await comparePassword(req.body.password,user.passwordHash),'Incorrect email or password.',401);
    res.json(await createSession(user));
  });
  app.get('/api/auth/me',auth(),(req,res)=>res.json(publicUser(req.user)));
  app.post('/api/auth/logout',auth(),async(req,res)=>{
    await store.change(db=>{db.sessions=db.sessions.filter(s=>s.id!==req.sessionId);});res.json({message:'Signed out.'});
  });
  app.get('/api/participant/dashboard',auth(['participant']),async(req,res)=>{
    const db=ensureTask2(await store.read());res.json({user:publicUser(req.user),festival:festivalView(db),
      allowance:allowance(db,req.user.id),
      confirmations:db.entries.filter(e=>e.status==='confirmed'&&e.memberIds.includes(req.user.id)).map(e=>entryView(db,e)),
      unreadNotices:db.notices.filter(n=>n.userId===req.user.id&&!n.read).length,
      events:db.events.filter(e=>state(e,db.festival.clock)==='Open').sort(byClose).map(e=>eventView(e,db,req.user))});
  });
  app.patch('/api/participant/profile',auth(['participant']),async(req,res)=>{
    const updated=await store.change(db=>{
      const user=actor(db,req,['participant']);
      assert(Object.keys(req.body).every(k=>['name','university'].includes(k)),'Only name and university may be changed.');
      const name=Object.hasOwn(req.body,'name')?clean(req.body.name):user.name;
      const university=Object.hasOwn(req.body,'university')?clean(req.body.university):user.university;
      assert(name&&university,'Name and university are required.');
      Object.assign(user,{name,university});return publicUser(user);
    });res.json(updated);
  });
  app.get('/api/organizer/dashboard',auth(['organizer']),async(req,res)=>{
    const db=await store.read(),events=db.events.filter(e=>e.ownerId===req.user.id);
    res.json({festival:festivalView(db),counts:counts(events,db.festival.clock),events:events.map(e=>eventView(e,db,req.user))});
  });
  app.get('/api/organizer/events',auth(['organizer']),async(req,res)=>{
    const db=await store.read(),q=clean(req.query.search).toLowerCase();
    res.json({festival:festivalView(db),events:db.events.filter(e=>e.ownerId===req.user.id && (e.title.toLowerCase().includes(q)||e.code.toLowerCase().includes(q))).map(e=>eventView(e,db,req.user))});
  });
  app.post('/api/organizer/events',auth(['organizer']),async(req,res)=>{
    const result=await store.change(db=>{
      const user=actor(db,req,['organizer']), event=makeEvent(req.body,user.id,randomUUID());
      assert(db.festival.clockInitialized!==false,'Administrator must configure the initial festival clock first.');validateEvent(event,db.festival);assert(!db.events.some(e=>e.code===event.code),'Event code already exists.',409);
      db.events.push(event);return eventView(event,db,user);
    });res.status(201).json(result);
  });
  app.patch('/api/organizer/events/:id',auth(['organizer']),async(req,res)=>{
    const result=await store.change(db=>{
      const user=actor(db,req,['organizer']),old=getOwned(db,req.params.id,user.id);
      const next=editEvent(old,req.body,db.festival,db.events);
      if(next.allocation&&!next.canceled){const venue=db.venues.find(v=>v.id===next.allocation.venueId);
        const needed=next.format==='Competition'?next.capacity*5:next.capacity;
        assert(venue&&venue.seats>=needed,'Allocated venue does not have enough seats for the edited capacity/format.',409);}
      db.events[db.events.findIndex(e=>e.id===old.id)]=next;return eventView(next,db,user);
    });res.json(result);
  });
  for(const action of ['publish','unpublish']){
    app.post('/api/organizer/events/:id/'+action,auth(['organizer']),async(req,res)=>{
      const result=await store.change(db=>{
        const user=actor(db,req,['organizer']),old=getOwned(db,req.params.id,user.id);
        assert(old.published===(action==='unpublish'),action==='publish'?'Event is already published.':'Event is already a draft.');
        assert(db.festival.clock<old.opensAt,'Publication and unpublication are only allowed before opening.');
        const next={...old,published:action==='publish'};validateEvent(next,db.festival);validateOverlap(db.events,next);
        db.events[db.events.findIndex(e=>e.id===old.id)]=next;
        if(next.published)db.festival.datesLocked=true;return eventView(next,db,user);
      });res.json(result);
    });
  }
  app.get('/api/admin/dashboard',auth(['admin']),async(req,res)=>{
    const db=await store.read();
    res.json({festival:festivalView(db),counts:counts(db.events,db.festival.clock),roleCounts:Object.fromEntries(ROLES.map(role=>[role,db.users.filter(u=>u.role===role).length])),events:db.events.map(e=>eventView(e,db,req.user))});
  });
  app.patch('/api/admin/festival',auth(['admin']),async(req,res)=>{
    const result=await store.change(db=>{
      actor(db,req,['admin']);
      const title=Object.hasOwn(req.body,'title')?clean(req.body.title):db.festival.title;
      const firstDate=Object.hasOwn(req.body,'firstDate')?req.body.firstDate:db.festival.firstDate;
      assert(title,'Festival title is required.');assert(validDate(firstDate),'Enter a valid first festival date.');
      assert(!db.festival.datesLocked||firstDate===db.festival.firstDate,'Festival dates are permanently locked after the first publication.');
      const festival={...db.festival,title,firstDate};
      if(Object.hasOwn(req.body,'initialClock')){
        assert(db.festival.clockInitialized===false && !db.festival.datesLocked && db.events.length===0,'Initial clock can only be configured once, before events exist.');
        assert(validTime(req.body.initialClock),'Enter a valid initial festival clock.');
        festival.clock=req.body.initialClock;festival.clockInitialized=true;
      }
      db.events.forEach(e=>validateEvent(e,festival));
      db.festival=festival;return festivalView(db);
    });res.json(result);
  });
  app.post('/api/admin/clock',auth(['admin']),async(req,res)=>{
    const result=await store.change(db=>{
      actor(db,req,['admin']);assert(db.festival.clockInitialized!==false,'Configure the initial festival clock before advancing it.');assert(validTime(req.body.clock),'Enter a valid Pakistan date and time.');
      assert(req.body.clock>db.festival.clock,'Clock must advance to a strictly later minute.');
      ensureTask2(db);applyClosings(db,req.body.clock);db.festival.clock=req.body.clock;db.festival.clockInitialized=true;return festivalView(db);
    });res.json(result);
  });
  app.get('/api/admin/users',auth(['admin']),async(req,res)=>{
    const db=await store.read(),q=clean(req.query.search).toLowerCase();
    res.json(db.users.filter(u=>(!req.query.role||u.role===req.query.role)&&(u.name.toLowerCase().includes(q)||u.email.includes(q))).map(publicUser));
  });
  app.post('/api/admin/users',auth(['admin']),async(req,res)=>{
    assert(['organizer','judge'].includes(req.body.role),'Administrator may create organizer and judge accounts only.');
    const user=userFields(req.body,req.body.role),{password,...rest}=user;
    const passwordHash=await hashPassword(password);
    const result=await store.change(db=>{
      actor(db,req,['admin']);requireUnique(db,user.email);const created={...rest,passwordHash};db.users.push(created);return publicUser(created);
    });res.status(201).json(result);
  });

  // ---- Task 2: entries, teams, invitations, notices ----
  const participantChange = fn => async (req,res) => {
    const result = await store.change(db => { ensureTask2(db); const user = actor(db,req,['participant']); return fn(db,user,req); });
    res.json(result);
  };
  app.get('/api/participant/entries',auth(['participant']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    res.json({allowance:allowance(db,req.user.id),
      entries:db.entries.filter(e=>e.memberIds.includes(req.user.id)).sort((a,b)=>a.seq-b.seq).map(e=>entryView(db,e))});
  });
  app.post('/api/participant/events/:code/enter',auth(['participant']),participantChange((db,user,req)=>{
    const event=db.events.find(e=>e.code===req.params.code);
    assert(event&&event.published,'Event not found.',404);
    const result = event.format==='Workshop' ? enterWorkshop(db,user,event) : enterTeam(db,user,event,req.body?.teamId);
    return {entry:entryView(db,result.entry),duplicate:result.duplicate,allowance:allowance(db,user.id)};
  }));
  app.post('/api/participant/entries/:id/withdraw',auth(['participant']),participantChange((db,user,req)=>{
    const result=withdrawEntry(db,user,req.params.id,req.body?.reason);
    return {entry:entryView(db,result.entry),repeated:result.repeated,allowance:allowance(db,user.id)};
  }));
  app.get('/api/participant/teams',auth(['participant']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    res.json({teams:db.teams.filter(t=>!t.dissolved&&t.memberIds.includes(req.user.id)).map(t=>teamView(db,t))});
  });
  app.post('/api/participant/teams',auth(['participant']),participantChange((db,user,req)=>{
    const event=db.events.find(e=>e.code===clean(req.body?.eventCode));
    assert(event&&event.published,'Event not found.',404);
    return {team:teamView(db,formTeam(db,user,event,req.body?.name))};
  }));
  app.post('/api/participant/teams/:id/invite',auth(['participant']),participantChange((db,user,req)=>{
    return {invitation:invitationView(db,inviteToTeam(db,user,req.params.id,req.body?.email))};
  }));
  app.post('/api/participant/teams/:id/invitations/:invitationId/revoke',auth(['participant']),participantChange((db,user,req)=>{
    const result=revokeInvitation(db,user,req.params.id,req.params.invitationId);
    return {invitation:invitationView(db,result.invitation),repeated:result.repeated};
  }));
  app.post('/api/participant/teams/:id/leave',auth(['participant']),participantChange((db,user,req)=>{
    const team=leaveTeam(db,user,req.params.id);
    return {team:team.dissolved?null:teamView(db,team),dissolved:!!team.dissolved};
  }));
  app.post('/api/participant/teams/:id/transfer',auth(['participant']),participantChange((db,user,req)=>{
    return {team:teamView(db,transferCaptaincy(db,user,req.params.id,req.body?.memberId))};
  }));
  app.get('/api/participant/invitations',auth(['participant']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    const bySeq=(a,b)=>a.seq-b.seq;
    res.json({
      received:db.invitations.filter(i=>i.recipientId===req.user.id).sort(bySeq).map(i=>invitationView(db,i)),
      sent:db.invitations.filter(i=>i.senderId===req.user.id).sort(bySeq).map(i=>invitationView(db,i))
    });
  });
  for(const action of ['accept','decline']){
    app.post('/api/participant/invitations/:id/'+action,auth(['participant']),participantChange((db,user,req)=>{
      const result=respondInvitation(db,user,req.params.id,action==='accept');
      const team=db.teams.find(t=>t.id===result.invitation.teamId);
      return {invitation:invitationView(db,result.invitation),repeated:result.repeated,team:team&&!team.dissolved?teamView(db,team):null};
    }));
  }
  app.get('/api/participant/notices',auth(['participant']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    const notices=db.notices.filter(n=>n.userId===req.user.id).sort((a,b)=>b.seq-a.seq);
    res.json({notices,unread:notices.filter(n=>!n.read).length});
  });
  app.post('/api/participant/notices/read-all',auth(['participant']),participantChange((db,user)=>{
    let marked=0;for(const n of db.notices)if(n.userId===user.id&&!n.read){n.read=true;marked++;}
    return {marked,unread:0};
  }));
  app.post('/api/participant/notices/:id/read',auth(['participant']),participantChange((db,user,req)=>{
    const found=db.notices.find(n=>n.id===req.params.id&&n.userId===user.id);
    assert(found,'Notice not found.',404);found.read=true;
    return {notice:found,unread:db.notices.filter(n=>n.userId===user.id&&!n.read).length};
  }));
  app.get('/api/organizer/events/:id/entries',auth(['organizer']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    const event=db.events.find(e=>e.id===req.params.id);
    assert(event,'Event not found.',404);
    assert(event.ownerId===req.user.id,'Organizers may inspect only their own events.',403);
    res.json(organizerEntries(db,event));
  });
  app.post('/api/organizer/entries/:id/withdraw',auth(['organizer']),async(req,res)=>{
    const result=await store.change(db=>{
      ensureTask2(db);const user=actor(db,req,['organizer']);
      const withdrawn=withdrawEntry(db,user,req.params.id,req.body?.reason);
      return {entry:entryView(db,withdrawn.entry),repeated:withdrawn.repeated};
    });res.json(result);
  });

  // ---- Task 3: program, payments, attendance, judges, results, appeals ----
  const change = (roles, fn) => async (req,res) => {
    const result = await store.change(db => { ensureTask2(db); const user = actor(db,req,roles); return fn(db,user,req); });
    res.json(result);
  };
  app.get('/api/program',auth([],true),async(req,res)=>{
    const db=ensureTask2(await store.read());
    const published=db.events.filter(e=>e.published);
    let sessions=published.filter(e=>e.allocation&&!e.canceled);
    if(req.query.day)sessions=sessions.filter(e=>e.allocation.day===req.query.day);
    if(req.query.venue){const v=db.venues.find(x=>x.code===clean(req.query.venue).toUpperCase()||x.id===req.query.venue);sessions=v?sessions.filter(e=>e.allocation.venueId===v.id):[];}
    sessions.sort((a,b)=>(a.allocation.day+a.allocation.start).localeCompare(b.allocation.day+b.allocation.start)||a.code.localeCompare(b.code));
    res.json({festival:festivalView(db),venues:listVenues(db),days:festivalDays(db),
      sessions:sessions.map(e=>eventView(e,db,req.user)),
      unscheduled:published.filter(e=>!e.allocation&&!e.canceled).map(e=>eventView(e,db,req.user)),
      canceled:published.filter(e=>e.canceled).map(e=>eventView(e,db,req.user))});
  });
  app.get('/api/results',async(req,res)=>{
    const db=ensureTask2(await store.read());
    res.json({competitions:db.events.filter(e=>e.format==='Competition'&&e.published&&db.publications.some(p=>p.eventId===e.id))
      .map(e=>({code:e.code,title:e.title,publications:db.publications.filter(p=>p.eventId===e.id).sort((a,b)=>a.version-b.version).map(p=>({version:p.version,publishedAt:p.publishedAt}))}))});
  });
  app.get('/api/results/:code',auth([],true),async(req,res)=>{
    const db=ensureTask2(await store.read());
    const event=db.events.find(e=>e.code===req.params.code&&e.format==='Competition');
    const pubs=event?db.publications.filter(p=>p.eventId===event.id).sort((a,b)=>a.version-b.version):[];
    assert(pubs.length,'Results are not published for this competition.',404);
    const wanted=Number.parseInt(req.query.version,10);
    const pub=wanted?pubs.find(p=>p.version===wanted):pubs[pubs.length-1];
    assert(pub,'Publication version not found.',404);
    const excluded=db.entries.filter(e=>e.eventId===event.id&&e.status==='confirmed'&&!qualification(db,event,e).qualified
      &&req.user&&(req.user.role==='admin'||req.user.id===event.ownerId||e.memberIds.includes(req.user.id)))
      .map(e=>({entryId:e.id,teamName:e.teamName,reason:qualification(db,event,e).reason}));
    res.json({event:{code:event.code,title:event.title},version:pub.version,publishedAt:pub.publishedAt,
      appealDeadline:pubs[0].appealDeadline,ranking:pub.ranking.map(r=>{
        const mine=req.user&&(req.user.role==='admin'||req.user.id===event.ownerId||r.memberIds.includes(req.user.id));
        return mine?r:{...r,memberIds:undefined,captainId:undefined};}),excluded,
      versions:pubs.map(p=>p.version)});
  });
  app.get('/api/participant/schedule',auth(['participant']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    const mine=db.entries.filter(e=>e.memberIds.includes(req.user.id));
    const confirmed=mine.filter(e=>e.status==='confirmed');
    const sessions=confirmed.filter(e=>{const ev=db.events.find(x=>x.id===e.eventId);return ev?.allocation&&!ev.canceled;})
      .map(e=>{const ev=db.events.find(x=>x.id===e.eventId);return {entry:entryView(db,e),event:eventView(ev,db,req.user),allocation:allocationView(db,ev)};})
      .sort((a,b)=>(a.allocation.day+a.allocation.start).localeCompare(b.allocation.day+b.allocation.start));
    res.json({sessions,
      waiting:mine.filter(e=>e.status==='waiting').map(e=>entryView(db,e)),
      unscheduled:confirmed.filter(e=>{const ev=db.events.find(x=>x.id===e.eventId);return !ev?.allocation||ev.canceled;})
        .map(e=>{const ev=db.events.find(x=>x.id===e.eventId);return {entry:entryView(db,e),event:ev?eventView(ev,db,req.user):null};})});
  });
  app.get('/api/participant/statements',auth(['participant']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    res.json({statements:db.entries.filter(e=>e.memberIds.includes(req.user.id)&&e.confirmedAt)
      .sort((a,b)=>a.seq-b.seq).map(e=>statementFor(db,e))});
  });
  app.post('/api/participant/entries/:id/payments',auth(['participant']),change(['participant'],(db,user,req)=>submitPayment(db,user,req.params.id,req.body)));
  app.post('/api/participant/appeals',auth(['participant']),change(['participant'],(db,user,req)=>fileAppeal(db,user,req.body)));
  app.get('/api/participant/appeals',auth(['participant']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    res.json({appeals:db.appeals.filter(a=>a.captainId===req.user.id)});
  });
  app.get('/api/organizer/venues',auth(['organizer']),async(req,res)=>{
    const db=ensureTask2(await store.read());res.json({venues:listVenues(db),days:festivalDays(db)});
  });
  app.get('/api/organizer/events/:id/allocation',auth(['organizer']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    const event=db.events.find(e=>e.id===req.params.id);
    assert(event,'Event not found.',404);
    assert(event.ownerId===req.user.id,'Only the owner may manage this event.',403);
    res.json({event:eventView(event,db,req.user),allocation:allocationView(db,event),venues:listVenues(db),days:festivalDays(db),
      judges:db.users.filter(u=>u.role==='judge').map(publicUser),attendance:attendanceView(db,event)});
  });
  app.post('/api/organizer/events/:id/schedule',auth(['organizer']),change(['organizer'],(db,user,req)=>{
    const r=scheduleEvent(db,user,req.params.id,req.body);
    return {event:eventView(r.event,db,user),allocation:r.allocation,repeated:!!r.repeated};
  }));
  app.post('/api/organizer/events/:id/judges',auth(['organizer']),change(['organizer'],(db,user,req)=>{
    return {event:eventView(assignJudges(db,user,req.params.id,req.body?.judgeIds),db,user)};
  }));
  app.post('/api/organizer/events/:id/attendance/open',auth(['organizer']),change(['organizer'],(db,user,req)=>{
    const r=openAttendance(db,user,req.params.id);return {attendance:attendanceView(db,r.event),repeated:r.repeated};
  }));
  app.get('/api/organizer/events/:id/attendance',auth(['organizer']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    const event=db.events.find(e=>e.id===req.params.id);
    assert(event,'Event not found.',404);
    assert(event.ownerId===req.user.id,'Only the owner may manage this event.',403);
    res.json({event:eventView(event,db,req.user),attendance:attendanceView(db,event)});
  });
  app.post('/api/organizer/events/:id/attendance/mark',auth(['organizer']),change(['organizer'],(db,user,req)=>markAttendance(db,user,req.params.id,req.body)));
  app.post('/api/organizer/events/:id/attendance/finalize',auth(['organizer']),change(['organizer'],(db,user,req)=>finalizeAttendance(db,user,req.params.id)));
  app.get('/api/organizer/events/:id/results',auth(['organizer']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    const event=db.events.find(e=>e.id===req.params.id);
    assert(event,'Event not found.',404);
    assert(event.ownerId===req.user.id,'Only the owner may manage this event.',403);
    const eligible=eligibleEntries(db,event).map(e=>({entryId:e.id,teamName:e.teamName,qualified:true,reason:'',
      evaluationsSubmitted:currentEvaluations(db,event.id,e.id).length}));
    const excluded=db.entries.filter(e=>e.eventId===event.id&&e.status==='confirmed'&&!qualification(db,event,e).qualified)
      .map(e=>({entryId:e.id,teamName:e.teamName,qualified:false,reason:qualification(db,event,e).reason,evaluationsSubmitted:0}));
    const publications=db.publications.filter(p=>p.eventId===event.id).sort((a,b)=>a.version-b.version);
    res.json({event:eventView(event,db,req.user),eligible:[...eligible,...excluded],publications,
      canPublish:!publications.length&&eligible.length>=1&&eligible.every(e=>e.evaluationsSubmitted===3)});
  });
  app.post('/api/organizer/events/:id/publish-results',auth(['organizer']),change(['organizer'],(db,user,req)=>publishResults(db,user,req.params.id)));
  app.get('/api/admin/venues',auth(['admin']),async(req,res)=>{
    const db=ensureTask2(await store.read());res.json({venues:listVenues(db)});
  });
  app.post('/api/admin/venues',auth(['admin']),change(['admin'],(db,user,req)=>({venue:createVenue(db,user,req.body)})));
  app.patch('/api/admin/venues/:id',auth(['admin']),change(['admin'],(db,user,req)=>({venue:updateVenue(db,user,req.params.id,req.body)})));
  app.get('/api/admin/payments',auth(['admin']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    res.json({payments:db.payments.filter(p=>!req.query.status||p.status===req.query.status)
      .sort((a,b)=>a.seq-b.seq).map(p=>({...p,submittedByName:db.users.find(u=>u.id===p.submittedBy)?.name||''}))});
  });
  app.post('/api/admin/payments/:id/verify',auth(['admin']),change(['admin'],(db,user,req)=>decidePayment(db,user,req.params.id,'verify')));
  app.post('/api/admin/payments/:id/reject',auth(['admin']),change(['admin'],(db,user,req)=>decidePayment(db,user,req.params.id,'reject',req.body?.reason)));
  app.post('/api/admin/entries/:id/refunds',auth(['admin']),change(['admin'],(db,user,req)=>payRefund(db,user,req.params.id,req.body)));
  app.get('/api/admin/statement',auth(['admin']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    let entry=null;
    if(req.query.entryId)entry=db.entries.find(e=>e.id===req.query.entryId);
    else if(req.query.reference){const p=db.payments.find(x=>x.referenceKey===clean(req.query.reference).toLowerCase());entry=p?db.entries.find(e=>e.id===p.entryId):null;}
    assert(entry,'Statement not found.',404);
    res.json({statement:statementFor(db,entry)});
  });
  app.get('/api/admin/reports',auth(['admin']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    res.json(report(db,{organizerId:req.query.organizerId||'',eventId:req.query.eventId||''}));
  });
  app.post('/api/admin/events/:id/cancel',auth(['admin']),change(['admin'],(db,user,req)=>{
    const r=cancelEvent(db,user,req.params.id,req.body?.reason);
    return {event:eventView(r.event,db,user),repeated:r.repeated};
  }));
  app.get('/api/admin/appeals',auth(['admin']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    res.json({appeals:db.appeals.map(a=>({...a,currentVersion:Math.max(0,...db.publications.filter(p=>p.eventId===a.eventId).map(p=>p.version))}))});
  });
  app.post('/api/admin/appeals/:id/rule',auth(['admin']),change(['admin'],(db,user,req)=>ruleAppeal(db,user,req.params.id,req.body)));
  app.get('/api/admin/audit',auth(['admin']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    res.json({audit:db.audit.filter(a=>(!req.query.eventCode||a.eventCode===req.query.eventCode)&&(!req.query.action||a.action===req.query.action)).sort((a,b)=>a.seq-b.seq)});
  });
  app.get('/api/judge/competitions',auth(['judge']),async(req,res)=>{
    const db=ensureTask2(await store.read());
    const competitions=db.events.filter(e=>e.format==='Competition'&&(e.judgeIds||[]).includes(req.user.id)&&!e.canceled)
      .map(event=>({event:eventView(event,db,req.user),allocation:allocationView(db,event),
        teams:(event.attendance.status==='final'?eligibleEntries(db,event):[]).map(entry=>{
          const q=qualification(db,event,entry);
          const mine=db.evaluations.filter(x=>x.eventId===event.id&&x.entryId===entry.id&&x.judgeId===req.user.id).sort((a,b)=>a.seq-b.seq);
          return {entryId:entry.id,teamName:entry.teamName,qualified:q.qualified,reason:q.reason,
            draft:db.drafts.find(d=>d.eventId===event.id&&d.entryId===entry.id&&d.judgeId===req.user.id)||null,
            submitted:mine[mine.length-1]||null,versions:mine};
        })}));
    res.json({competitions});
  });
  app.post('/api/judge/competitions/:code/draft',auth(['judge']),change(['judge'],(db,user,req)=>saveDraft(db,user,req.params.code,req.body)));
  app.post('/api/judge/competitions/:code/submit',auth(['judge']),change(['judge'],(db,user,req)=>submitEvaluation(db,user,req.params.code,req.body)));
  app.use('/api',(_req,_res,next)=>next(new AppError('API route not found.',404)));
  if(staticDir){
    app.use(express.static(staticDir));
    app.get(/.*/,(_req,res)=>res.sendFile('index.html',{root:staticDir}));
  }
  app.use((err,_req,res,_next)=>{
    if(err.status>=400&&err.status<500)return res.status(err.status).json({message:err.message,conflicts:err.conflicts,currentAllocation:err.currentAllocation});
    console.error(err);res.status(500).json({message:'Server error. Please try again.'});
  });
  return app;
}
