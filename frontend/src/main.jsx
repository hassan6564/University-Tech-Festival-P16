import React,{createContext,useContext,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,Link,NavLink,Navigate,useNavigate,useParams,useSearchParams,useLocation} from 'react-router-dom';
import {ArrowRight,ArrowUpRight,CalendarDays,Clock3,Search,Filter,Users as UsersIcon,Menu,X,ChevronLeft,ChevronRight,LogOut,LayoutDashboard,UserRound,CalendarClock,Plus,Code2,Terminal,Layers3,ShieldCheck,Globe2,CheckCircle2,AlertCircle,Inbox,BookOpen,Edit3,Lock,MapPin,GraduationCap,Ticket,MonitorCog} from 'lucide-react';
import {api,tokenStorage,TOKEN_KEY,dateLabel,feeLabel,roleLabel} from './api';
import './styles.css';

const AuthContext=createContext(null);
const useAuth=()=>useContext(AuthContext);
const routesByRole={participant:[['/participant','Participant Dashboard'],['/my-entries','My Entries'],['/my-teams','My Teams'],['/my-schedule','My Schedule'],['/statements','Statements'],['/invitations','Invitations'],['/notices','Notices'],['/appeals','Appeals'],['/profile','My Profile']],organizer:[['/organizer','Organizer Dashboard'],['/manage-events','Manage Events'],['/schedule','Schedule']],admin:[['/admin','Admin Dashboard'],['/admin-operations','Admin Operations'],['/users','Users']],judge:[['/evaluations','Evaluations']]};
const destination=role=>routesByRole[role]?.[0]?.[0]||'/';
function AuthProvider({children}){
  const [user,setUser]=useState(null),[loading,setLoading]=useState(true);
  useEffect(()=>{let live=true;if(!tokenStorage.get()){setLoading(false);return;}api('/auth/me').then(u=>live&&setUser(u)).catch(()=>tokenStorage.clear()).finally(()=>live&&setLoading(false));return()=>{live=false};},[]);
  useEffect(()=>{const sync=e=>{if(e.key===TOKEN_KEY&&!e.newValue)setUser(null);};window.addEventListener('storage',sync);return()=>window.removeEventListener('storage',sync);},[]);
  const accept=data=>{tokenStorage.set(data.token);setUser(data.user);};
  const signOut=async()=>{try{await api('/auth/logout',{method:'POST'});}finally{tokenStorage.clear();setUser(null);}};
  return <AuthContext.Provider value={{user,setUser,loading,accept,signOut}}>{children}</AuthContext.Provider>;
}
function Header(){
  const {user,signOut}=useAuth(),nav=useNavigate(),location=useLocation(),[menu,setMenu]=useState(false),[unread,setUnread]=useState(0),[noticeTick,setNoticeTick]=useState(0);
  useEffect(()=>{const bump=()=>setNoticeTick(x=>x+1);window.addEventListener('notices-changed',bump);return()=>window.removeEventListener('notices-changed',bump);},[]);
  useEffect(()=>{if(user?.role==='participant')api('/participant/notices').then(d=>setUnread(d.unread)).catch(()=>{});else setUnread(0);},[user,location.pathname,noticeTick]);
  const links=[['/','Home'],['/events','Events'],['/program','Program'],['/results','Results'],...(routesByRole[user?.role]||[])];
  return <header className="header"><div className="nav-wrap">
    <Link className="brand" to="/" onClick={()=>setMenu(false)}><div className="brand-icon"><Terminal size={23}/></div><span>TECH<span className="brand-accent">FEST</span><small>UNIVERSITY · P16</small></span></Link>
    <button className="menu-toggle icon-button" aria-label="Toggle navigation" onClick={()=>setMenu(v=>!v)}>{menu?<X/>:<Menu/>}</button>
    <nav className={'nav '+(menu?'nav-open':'')}>{links.map(([path,label])=><NavLink key={path} end={path==='/'} to={path} onClick={()=>setMenu(false)}>{label}{path==='/notices'&&unread>0?' ('+unread+')':''}</NavLink>)}
      {user?<div className="nav-account"><span className="account-chip"><UserRound size={16}/>{user.name.split(' ')[0]} · {roleLabel(user.role)}</span><button className="button small outline" onClick={async()=>{setMenu(false);try{await signOut();}catch{}nav('/');}}><LogOut size={15}/> Sign Out</button></div>:<div className="nav-account"><NavLink to="/signin" className="button small outline" onClick={()=>setMenu(false)}>Sign In</NavLink><NavLink to="/register" className="button small primary" onClick={()=>setMenu(false)}>Register <ArrowUpRight size={16}/></NavLink></div>}
    </nav>
  </div></header>;
}
function Footer(){return <footer><div className="footer-inner"><div><strong>TECHFEST</strong><p>University Technology Festival · Profile P16</p></div><span>All festival dates and times are Pakistan time (PKT).</span><span><Link to="/events">Explore events</Link> · <Link to="/program">Program</Link> · <Link to="/results">Results</Link></span></div></footer>}
function Shell({children}){return <><Header/><main>{children}</main><Footer/></>}
function Protected({role,children}){
  const {user,loading}=useAuth(),location=useLocation();
  if(loading)return <Loading/>;
  if(!user)return <Navigate to="/signin" replace state={{from:location.pathname+location.search,reason:'Please sign in to access this view.'}}/>;
  if(user.role!==role)return <div className="container"><PageHeading title="Access denied" subtitle="Your account does not have permission to view this page."/><Link className="button primary" to={destination(user.role)}>Return to your dashboard</Link></div>;
  return children;
}
function useData(path,refresh=0){
  const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
  useEffect(()=>{let active=true;setLoading(true);setError('');api(path).then(d=>{if(active)setData(d)}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setLoading(false)});return()=>{active=false};},[path,refresh]);
  return {data,error,loading};
}
function Loading(){return <div className="container loading"><span className="spinner"/> Loading…</div>}
function Alert({message,type='error'}){return message?<div role={type==='error'?'alert':'status'} className={'alert '+type}>{type==='error'?<AlertCircle size={18}/>:<CheckCircle2 size={18}/>}<span>{message}</span></div>:null}
function Empty({text='No matching events.'}){return <div className="empty"><Inbox size={38}/><h3>{text}</h3><p>Try adjusting your search or filters.</p></div>}
function Badge({state}){return <span className={'badge '+state?.toLowerCase()}><i/>{state}</span>}
function PageHeading({title,subtitle,action}){return <div className="page-heading"><div><h1>{title}</h1>{subtitle&&<p>{subtitle}</p>}</div>{action}</div>}
function FestivalClock({festival}){return festival?<div className="clock-strip"><div className="clock-icon"><Clock3 size={22}/></div><div><small>Stored festival clock · PKT</small><strong>{dateLabel(festival.clock)}</strong></div><span className="clock-frozen"><i/> Admin-controlled</span></div>:null}
function Field({label,children,...props}){
  const id=React.useId();
  const control=children ? (children.type==='div' ? React.cloneElement(children,{},React.Children.map(children.props.children,c=>React.isValidElement(c)&&c.type==='input'?React.cloneElement(c,{id,'aria-label':label}):c)) : React.cloneElement(children,{id,'aria-label':label})) : <input id={id} aria-label={label} {...props}/>;
  return <label className="field" htmlFor={id}><span>{label}</span>{control}</label>;
}
function Select({label,children,...props}){return <Field label={label}><select {...props}>{children}</select></Field>}
function EventCard({event}){const Icon=event.format==='Workshop'?MonitorCog:Code2;return <article className="event-card"><div className="event-card-top"><div className={'event-icon '+(event.format==='Competition'?'competition':'')}><Icon size={25}/></div><Badge state={event.state}/></div><div className="event-meta"><span>{event.code}</span><i/>{event.format}</div><h3>{event.title}</h3><p className="event-desc">{event.description}</p><div className="event-card-info"><span><Ticket size={16}/>Entry fee: {feeLabel(event.fee)}</span><span><CalendarClock size={16}/>Closing time (PKT): {dateLabel(event.closesAt)}</span><span><UsersIcon size={16}/>Vacancies: {event.vacancies} · Queue: {event.queueSize}</span>{event.allocation&&<span><MapPin size={16}/>{allocLabel(event.allocation)}</span>}{event.canceled&&<span>Canceled{cancelReason(event)?': '+cancelReason(event):''}</span>}{event.ownStatus&&<span>Your status: {event.ownStatus}</span>}</div><Link className="event-link" to={'/events/'+event.code}>View event <ArrowRight size={17}/></Link></article>}
function Home(){
  const {data,error,loading}=useData('/home'),{user}=useAuth();
  if(loading)return <Loading/>;if(error)return <div className="container"><Alert message={error}/></div>;
  const {festival,deadlines}=data;
  return <>
    <section className="hero"><div className="hero-inner"><div className="hero-copy"><div className="hero-tag"><span className="live-dot"/> 3 DAYS OF INNOVATION <span className="tag-divider"/> PROFILE P16</div><h1 className="home-heading">Home</h1><h2 className="hero-title">{festival.title}<span className="hero-period">.</span></h2><p>Explore new ideas, build remarkable things, and connect with the next generation of technology innovators.</p><div className="hero-actions"><Link className="button lime" to="/events">Browse Events <ArrowRight size={18}/></Link><Link className="button hero-outline" to="/program">Program</Link><Link className="button hero-outline" to="/results">Results</Link><Link className="button hero-outline" to="/register">Register</Link><Link className="hero-login" to="/signin">Sign In <ArrowUpRight size={16}/></Link>{user&&<Link className="button hero-outline" to={destination(user.role)}>{user.role==='judge'?'Evaluations':'My Dashboard'}</Link>}</div></div><div className="hero-art" aria-hidden="true"><div className="orbit orbit-1"/><div className="orbit orbit-2"/><div className="orbit orbit-3"/><div className="art-card art-a"><Code2 size={42}/></div><div className="art-card art-b"><Layers3 size={33}/></div><div className="art-card art-c"><Globe2 size={35}/></div><div className="art-center"><Terminal size={76} strokeWidth={1.6}/></div><div className="art-dot d1"/><div className="art-dot d2"/><div className="art-dot d3"/></div></div>
    <div className="hero-stats"><div><CalendarDays/><span><small>Festival dates</small><strong>{(festival.dates||[festival.firstDate,festival.lastDate]).map(dateLabel).join(', ')}</strong></span></div><div><Layers3/><span><small>Published events</small><strong>{festival.publishedCount} events</strong></span></div><div><Clock3/><span><small>Festival clock · PKT</small><strong>{dateLabel(festival.clock)}</strong></span></div></div></section>
    <section className="container home-section">{user?.role==='judge'&&<section className="panel" id="account-identity"><h2>Account identity</h2><Identity user={user}/><p className="notice"><ShieldCheck size={20}/> Judge accounts have no organizer or administrator privileges.</p></section>}<div className="section-top"><div><span className="eyebrow">PLAN YOUR FESTIVAL</span><h2>Next registration deadlines</h2><p>Discover events before registration closes.</p></div><Link className="button outline" to="/events">All events <ArrowRight size={17}/></Link></div>{deadlines.length?<div className="event-grid">{deadlines.map(e=><EventCard key={e.id} event={e}/>)}</div>:<Empty text="No upcoming registration deadlines."/>}
      <div className="info-banner"><div className="info-icon"><GraduationCap size={30}/></div><div><h3>Made for student innovators.</h3><p>Participate in practical workshops and team-based competitions during our three-day festival.</p></div><Link to="/register" className="button primary">Register <ArrowRight size={16}/></Link></div>
    </section>
  </>;
}
function Events(){
  const [params,setParams]=useSearchParams();
  const search=params.get('search')||'',format=params.get('format')||'',currentState=params.get('state')||'',sort=params.get('sort')||'default',page=params.get('page')||'1';
  const change=(k,v)=>{const p=new URLSearchParams(params);v?p.set(k,v):p.delete(k);p.set('page','1');setParams(p,{replace:true});};
  const goto=p=>{const n=new URLSearchParams(params);n.set('page',p);setParams(n);};
  const {data,error,loading}=useData('/events?'+new URLSearchParams({search,format,state:currentState,sort,page}).toString());
  return <div className="container"><PageHeading title="Events" subtitle="Discover workshops and competitions across the festival."/>
    {data&&<FestivalClock festival={data.festival}/>}
    <div className="filter-panel"><div className="filter-title"><Filter size={18}/><strong>Find an event</strong><button className="text-button" onClick={()=>setParams({})}>Clear Filters</button></div>
      <div className="filter-grid"><Field label="Search by title"><div className="search-box"><Search size={18}/><input value={search} placeholder="Search events..." onChange={e=>change('search',e.target.value)}/></div></Field>
      <Select label="Format" value={format} onChange={e=>change('format',e.target.value)}><option value="">All formats</option><option>Workshop</option><option>Competition</option></Select>
      <Select label="State" value={currentState} onChange={e=>change('state',e.target.value)}><option value="">All states</option>{['Upcoming','Closed','Open'].map(s=><option key={s}>{s}</option>)}</Select>
      <Select label="Sort by" value={sort} onChange={e=>change('sort',e.target.value)}><option value="default">Default (P16)</option><option value="fee-asc">Fee: low to high</option><option value="fee-desc">Fee: high to low</option><option value="close-asc">Closing: earliest</option><option value="close-desc">Closing: latest</option></Select></div>
    </div>
    <Alert message={error}/>{loading?<div className="loading"><span className="spinner"/> Loading events…</div>:data&&<><div className="result-bar"><strong>{data.total} matching {data.total===1?'event':'events'}</strong><span>6 results per page</span></div>{data.events.length?<div className="event-grid">{data.events.map(e=><EventCard key={e.id} event={e}/>)}</div>:<Empty/>}
    <div className="pagination"><button className="button outline small" disabled={data.page<=1} onClick={()=>goto(data.page-1)}><ChevronLeft size={17}/> Previous</button><span>Page {data.page} of {data.pages}</span><button className="button outline small" disabled={data.page>=data.pages} onClick={()=>goto(data.page+1)}>Next <ChevronRight size={17}/></button></div></>}
  </div>;
}
function EntryPanel({event,onChange}){
  const {user}=useAuth(),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[teamName,setTeamName]=useState(''),[inviteEmail,setInviteEmail]=useState('');
  if(!user)return <section className="panel"><h2>Entries</h2><p>Vacancies: {event.vacancies} · Queue size: {event.queueSize}</p><p><Link to="/signin">Sign In</Link> as a participant to request a place.</p></section>;
  if(user.role!=='participant')return <section className="panel"><h2>Entries</h2><p>Vacancies: {event.vacancies} · Queue size: {event.queueSize} · Occupancy: {event.occupancy}/{event.capacity}</p></section>;
  async function act(fn,msg){setBusy(true);setError('');setMessage('');try{await fn();window.dispatchEvent(new Event('notices-changed'));setMessage(msg);onChange();}catch(err){setError(err.message);}finally{setBusy(false);}}
  const team=event.myTeam,isCaptain=team&&team.captainId===user.id;
  return <section className="panel"><h2>Entries</h2><Alert message={error}/><Alert message={message} type="success"/>
    <dl className="data-list">{[['Vacancies',event.vacancies],['Queue size',event.queueSize],['Occupancy',event.occupancy+' / '+event.capacity],['Your status',event.ownStatus||'Not entered'],['Confirmed entries',event.allowance?event.allowance.confirmed+' / '+event.allowance.limit+' (remaining '+event.allowance.remaining+')':'—']].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {event.format==='Workshop'&&event.state==='Open'&&!['confirmed','waiting'].includes(event.ownStatus)&&<button className="button primary" disabled={busy} onClick={()=>act(()=>api('/participant/events/'+event.code+'/enter',{method:'POST',body:{}}),'Request submitted.')}>{event.vacancies>0?'Request a place':'Join waiting list'}</button>}
    {['confirmed','waiting'].includes(event.ownStatus)&&event.state==='Open'&&(event.format==='Workshop'||isCaptain)&&<button className="button outline" disabled={busy} onClick={()=>act(()=>api('/participant/entries/'+event.ownEntryId+'/withdraw',{method:'POST',body:{}}),'Entry withdrawn.')}>Withdraw entry</button>}
    {event.format==='Competition'&&event.state==='Open'&&!team&&<form className="form-stack" onSubmit={e=>{e.preventDefault();act(()=>api('/participant/teams',{method:'POST',body:{eventCode:event.code,name:teamName}}),'Team formed. You are the captain.');}}><Field label="Team name" value={teamName} onChange={e=>setTeamName(e.target.value)} required/><button className="button primary" disabled={busy}>Form team</button></form>}
    {team&&<div><h3>Team {team.name} ({team.eventCode})</h3><p>Captain: {team.captain.name} · Registration: {team.registrationStatus} · Entry: {team.entryStatus||'Not entered'}{team.locked?' · Roster locked':''}</p>
      <p>Roster: {team.roster.map(m=>m.name+' ('+m.division+')').join(', ')}</p>
      {team.outstandingInvitations.length>0&&<p>Outstanding invitations: {team.outstandingInvitations.map(i=>i.recipient.email).join(', ')}</p>}
      {isCaptain&&!team.locked&&event.state==='Open'&&<form className="form-stack" onSubmit={e=>{e.preventDefault();act(()=>api('/participant/teams/'+team.id+'/invite',{method:'POST',body:{email:inviteEmail}}),'Invitation sent.');setInviteEmail('');}}><Field label="Invite participant by email" type="email" value={inviteEmail} onChange={e=>setInviteEmail(e.target.value)} required/><button className="button outline" disabled={busy}>Invite</button></form>}
      {isCaptain&&!['confirmed','waiting'].includes(event.ownStatus)&&event.state==='Open'&&<button className="button primary" disabled={busy} onClick={()=>act(()=>api('/participant/events/'+event.code+'/enter',{method:'POST',body:{teamId:team.id}}),'Team entry submitted.')}>Enter team ({team.roster.length}/5 members, need 3–5)</button>}
      <p><Link to="/my-teams">Manage my teams</Link> · <Link to="/invitations">Invitations</Link></p></div>}
  </section>;
}
function EventDetails(){
  const {code}=useParams(),[refresh,setRefresh]=useState(0),{data:event,error,loading}=useData('/events/'+encodeURIComponent(code),refresh);
  if(loading)return <Loading/>;
  return <div className="container"><Link to="/events" className="back-link"><ChevronLeft size={17}/> Back to Events</Link><PageHeading title="Event Details"/>
    <Alert message={error}/>{event&&<><div className="details-hero"><div className="event-icon large"><Code2 size={34}/></div><div><div className="event-meta">{event.code} · {event.format}</div><h2>{event.title}</h2><p>Organized by {event.organizer}</p></div><Badge state={event.state}/></div>
      <div className="two-col details-grid"><section className="panel"><h2>About this event</h2><p className="long-copy">{event.description}</p><h3>Organizer</h3><p>{event.organizer}</p></section><section className="panel"><h2>Event information</h2><dl className="data-list">{[['Event code',event.code],['Format',event.format],['Capacity',event.capacity+' entries'],['Occupancy',event.occupancy],['Vacancies',event.vacancies],['Queue size',event.queueSize],['Entry fee',feeLabel(event.fee)],['Opening time (PKT)',dateLabel(event.opensAt)],['Closing time (PKT)',dateLabel(event.closesAt)],['Registration state',event.state],['Scheduled',event.scheduled?'Yes':'No — unscheduled'],['Allocation',allocLabel(event.allocation)],['Canceled',event.canceled?'Yes'+(cancelReason(event)?': '+cancelReason(event):''):'No'],['Attendance status',event.attendanceStatus||'—']].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section></div>
      <p className="table-actions"><Link className="button outline" to="/program">View Program</Link>{event.format==='Competition'&&<Link className="button outline" to={'/results?code='+event.code}>View Results</Link>}</p><EntryPanel event={event} onChange={()=>setRefresh(x=>x+1)}/></>}
  </div>;
}
function AuthForm({register=false}){
  const {accept,user}=useAuth(),nav=useNavigate(),location=useLocation(),[form,setForm]=useState({name:'',email:'',password:'',university:'',division:'A'}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const update=k=>e=>setForm(f=>({...f,[k]:e.target.value}));
  async function submit(e){e.preventDefault();setError('');setBusy(true);try{const data=await api(register?'/auth/register':'/auth/login',{method:'POST',body:register?form:{email:form.email,password:form.password}});accept(data);nav(location.state?.from||destination(data.user.role),{replace:true});}catch(err){setError(err.message);}finally{setBusy(false);}}
  return <div className="auth-layout"><aside className="auth-visual"><div className="brand-icon large"><Terminal size={36}/></div><h2>Build the future.<br/>Together.</h2><p>Join the university's community of creators, problem-solvers and innovators.</p><div className="auth-perks"><span><CheckCircle2/> Practical workshops</span><span><CheckCircle2/> Team competitions</span><span><CheckCircle2/> Three days of technology</span></div></aside><section className="auth-form"><h1>{register?'Register':'Sign In'}</h1><p>{register?'Create your participant account.':'Welcome back. Sign in to continue.'}</p>{location.state?.reason&&<p className="notice">{location.state.reason}</p>}{user&&<p className="notice">You are currently signed in as {user.name} ({roleLabel(user.role)}). Continuing will switch accounts.</p>}<Alert message={error}/><form onSubmit={submit} className="form-stack">
    {register&&<Field label="Name" value={form.name} onChange={update('name')} autoComplete="name" required/>}
    <Field label="Email" type="email" value={form.email} onChange={update('email')} autoComplete="email" required/>
    <Field label="Password" type="password" value={form.password} onChange={update('password')} autoComplete={register?'new-password':'current-password'} required/>
    {register&&<><Field label="University" value={form.university} onChange={update('university')} required/><Select label="Academic Division" value={form.division} onChange={update('division')}><option>A</option><option>B</option><option>C</option></Select></>}
    <button className="button primary full" disabled={busy}>{busy?'Please wait…':register?'Register':'Sign In'} <ArrowRight size={18}/></button></form>
    <p className="auth-switch">{register?'Already have an account?':'New to TechFest?'} <Link to={register?'/signin':'/register'}>{register?'Sign In':'Register'}</Link></p></section></div>;
}
function Stats({values}){return <div className="stats-grid">{Object.entries(values).map(([k,v])=><div className="stat-card" key={k}><div className="stat-label">{['Upcoming','Open','Closed','Draft'].includes(k)?<Badge state={k}/>:<span>{k}</span>}</div><strong>{v}</strong></div>)}</div>}
function Identity({user}){return <dl className="data-list">{[['Name',user.name],['Email',user.email],['Role',roleLabel(user.role)],...(user.university?[['University',user.university]]:[]),...(user.division?[['Academic Division',user.division]]:[])].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
function Participant(){
  const {data,error,loading}=useData('/participant/dashboard');
  if(loading)return <Loading/>;
  return <div className="container"><PageHeading title="Participant Dashboard" subtitle={data?'Welcome, '+data.user.name+'. Browse open events and manage your account.':''} action={<Link className="button outline" to="/profile"><UserRound size={17}/> My Profile</Link>}/><Alert message={error}/>{data&&<><FestivalClock festival={data.festival}/><div className="two-col"><section className="panel"><h2>Personal details</h2><Identity user={data.user}/></section><section className="panel highlight-panel"><Ticket size={34}/><strong>{data.allowance.remaining}</strong><h3>Remaining allowance</h3><p>{data.allowance.confirmed} of {data.allowance.limit} confirmed entries used. {data.unreadNotices} unread notices.</p><p className="table-actions"><Link className="button outline" to="/my-entries">My Entries</Link><Link className="button outline" to="/my-schedule">My Schedule</Link><Link className="button outline" to="/statements">Statements</Link><Link className="button outline" to="/notices">Notices</Link></p><strong>{data.events.length}</strong><h3>Open events</h3><p>Explore registration windows that are open at the stored festival clock.</p><Link className="button primary" to="/events?state=Open">Browse open events</Link></section></div><div className="section-top spaced"><h2>Open events</h2></div>{data.events.length?<div className="event-grid">{data.events.map(e=><EventCard key={e.id} event={e}/>)}</div>:<Empty text="No open events at the moment."/>}</>}</div>;
}
function Profile(){
  const {user,setUser}=useAuth(),[name,setName]=useState(user.name),[university,setUniversity]=useState(user.university),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function submit(e){e.preventDefault();setError('');setMessage('');setBusy(true);try{const updated=await api('/participant/profile',{method:'PATCH',body:{name,university}});setUser(updated);setMessage('Profile saved.');}catch(err){setError(err.message);}finally{setBusy(false);}}
  return <div className="container narrow"><PageHeading title="My Profile" subtitle="Update your personal information."/><section className="panel"><Alert message={error}/><Alert message={message} type="success"/><form onSubmit={submit} className="form-stack"><Field label="Name" value={name} onChange={e=>setName(e.target.value)} required/><Field label="Email" value={user.email} disabled/><Field label="University" value={university} onChange={e=>setUniversity(e.target.value)} required/><Field label="Academic Division" value={user.division} disabled/><p className="muted"><Lock size={15}/> Email and academic division are read-only.</p><button disabled={busy} className="button primary">{busy?'Saving…':'Save'}</button></form></section></div>;
}
function EventTable({events,actions=false,onEdit,onAction,busy=false}){
  return events.length?<div className="table-wrap"><table><thead><tr><th>Event code / title</th><th>Format</th><th>Fee</th><th>Closing time (PKT)</th><th>State</th>{actions&&<th>Actions</th>}</tr></thead><tbody>{events.map(e=><tr key={e.id}><td><Link to={'/events/'+e.code} className="table-code">{e.code}</Link><strong className="table-title">{e.title}</strong>{!actions&&<small>{e.organizer}</small>}</td><td>{e.format}</td><td className="nowrap">{feeLabel(e.fee)}</td><td>{dateLabel(e.closesAt)}</td><td><Badge state={e.state}/></td>{actions&&<td><div className="table-actions"><button className="button outline small" disabled={busy} onClick={()=>onEdit(e)}><Edit3 size={14}/> Edit</button><Link className="button outline small" to={'/manage-events/'+e.id+'/entries'}>Entries</Link><Link className="button outline small" to={'/schedule/'+e.id}>Schedule</Link><button className={'button small '+(e.published?'outline':'primary')} disabled={busy} onClick={()=>onAction(e,e.published?'unpublish':'publish')}>{e.published?'Unpublish':'Publish'}</button></div></td>}</tr>)}</tbody></table></div>:<Empty text="No events found."/>;
}
function Organizer(){
  const {data,error,loading}=useData('/organizer/dashboard');
  if(loading)return <Loading/>;
  return <div className="container"><PageHeading title="Organizer Dashboard" subtitle="Monitor your event program and registration states." action={<span className="table-actions"><Link className="button outline" to="/schedule">Schedule</Link><Link className="button primary" to="/manage-events"><CalendarDays size={18}/> Manage Events</Link></span>}/><Alert message={error}/>{data&&<><FestivalClock festival={data.festival}/><Stats values={data.counts}/><section className="panel"><div className="section-top"><h2>Your events</h2><Link to="/manage-events" className="text-button">Manage Events <ArrowRight size={16}/></Link></div><EventTable events={data.events}/></section></>}</div>;
}
const blankEvent={code:'',title:'',description:'',format:'Workshop',capacity:1,fee:0,opensAt:'',closesAt:''};
function EventForm({event,festival,onClose,onSaved}){
  const [form,setForm]=useState(event?Object.fromEntries(Object.keys(blankEvent).map(k=>[k,event[k]])):{...blankEvent}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const locked=event?.published&&festival.clock>=event.opensAt;
  function update(k){return e=>setForm(f=>({...f,[k]:['capacity','fee'].includes(k)?e.target.value===''?'':Number(e.target.value):e.target.value}));}
  async function submit(e){e.preventDefault();setBusy(true);setError('');try{const body=form;await api('/organizer/events'+(event?'/'+event.id:''),{method:event?'PATCH':'POST',body});onSaved(event?'Changes saved.':'Draft created.');}catch(err){setError(err.message);}finally{setBusy(false);}}
  return <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-label={event?'Edit Event':'Create Event'}><div className="modal-heading"><h2>{event?'Edit Event: '+event.code:'Create Event'}</h2><button className="icon-button" aria-label="Close" onClick={onClose}><X/></button></div>
    <Alert message={error}/>{locked&&<p className="notice"><Lock size={16}/> Event has opened. Only title and description may be edited; other changes will be rejected with a reason.</p>}
    <form className="form-stack" onSubmit={submit}><div className="form-grid"><Field label="Event code" value={form.code} onChange={update('code')} disabled={!!event} required pattern="[A-Z0-9]+" placeholder="e.g. TECH101"/><Select label="Format" value={form.format} onChange={update('format')}><option>Workshop</option><option>Competition</option></Select></div>
    <Field label="Title" value={form.title} onChange={update('title')} required/><Field label="Description"><textarea value={form.description} onChange={update('description')} required rows={4}/></Field>
    <div className="form-grid"><Field label="Capacity (entries)" type="number" min="1" max="26" step="1" value={form.capacity} onChange={update('capacity')} required/><Field label="Entry fee (PKR)" type="number" min="0" max="5000" step="1" value={form.fee} onChange={update('fee')} required/></div>
    <div className="form-grid"><Field label="Opening time (PKT)" type="datetime-local" step="60" value={form.opensAt} onChange={update('opensAt')} required/><Field label="Closing time (PKT)" type="datetime-local" step="60" value={form.closesAt} onChange={update('closesAt')} required/></div>
    <p className="muted">Closing must be before {festival.firstDate} 00:00 PKT. New events are drafts.</p><div className="modal-actions"><button type="button" className="button outline" onClick={onClose}>Cancel</button><button disabled={busy} className="button primary">{busy?'Saving…':event?'Save':'Create Event'}</button></div></form>
  </section></div>;
}
function ManageEvents(){
  const [q,setQ]=useState(''),[refresh,setRefresh]=useState(0),[modal,setModal]=useState(null),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const {data,error:loadError,loading}=useData('/organizer/events?search='+encodeURIComponent(q),refresh);
  function saved(msg){setModal(null);setMessage(msg);setError('');setRefresh(x=>x+1);}
  async function action(e,kind){setBusy(true);setError('');setMessage('');try{await api('/organizer/events/'+e.id+'/'+kind,{method:'POST'});saved(e.code+' '+(kind==='publish'?'published.':'unpublished.'));}catch(err){setError(err.message);}finally{setBusy(false);}}
  return <div className="container"><PageHeading title="Manage Events" subtitle="Create drafts, edit details and publish your festival program." action={<button className="button primary" disabled={!data} onClick={()=>setModal({})}><Plus size={18}/> Create Event</button>}/><Alert message={loadError||error}/><Alert message={message} type="success"/>{data&&<FestivalClock festival={data.festival}/>}<section className="panel"><Field label="Search owned events by title or code"><div className="search-box"><Search size={18}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search by title or code…"/></div></Field>{loading?<div className="loading">Loading…</div>:data&&<EventTable events={data.events} actions onEdit={event=>setModal({event})} onAction={action} busy={busy}/>}</section>{modal&&data&&<EventForm event={modal.event} festival={data.festival} onClose={()=>setModal(null)} onSaved={saved}/>}</div>;
}
function Admin(){
  const [refresh,setRefresh]=useState(0),{data,error,loading}=useData('/admin/dashboard',refresh);
  if(loading&&!data)return <Loading/>;
  return <div className="container"><PageHeading title="Admin Dashboard" subtitle="Configure the festival, advance its clock and monitor all accounts and events." action={<span className="table-actions"><Link className="button outline" to="/admin-operations">Admin Operations</Link><Link className="button primary" to="/users"><UsersIcon size={18}/> Users</Link></span>}/><Alert message={error}/>{data&&<><FestivalClock festival={data.festival}/><div className="section-top spaced"><h2>Account totals</h2></div><Stats values={Object.fromEntries(Object.entries(data.roleCounts).map(([k,v])=>[roleLabel(k),v]))}/><div className="section-top spaced"><h2>Festival-wide event totals</h2></div><Stats values={data.counts}/><AdminSettings festival={data.festival} onChange={()=>setRefresh(x=>x+1)}/><section className="panel"><h2>All festival events</h2><EventTable events={data.events}/></section></>}</div>;
}
function AdminSettings({festival,onChange}){
  const [title,setTitle]=useState(festival.title),[firstDate,setFirstDate]=useState(festival.firstDate),[clock,setClock]=useState(festival.clock),[initialClock,setInitialClock]=useState(festival.clock),[error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  async function send(e,kind){e.preventDefault();setBusy(true);setError('');setMessage('');try{await api(kind==='clock'?'/admin/clock':'/admin/festival',{method:kind==='clock'?'POST':'PATCH',body:kind==='clock'?{clock}:{title,firstDate,...(festival.clockInitialized===false?{initialClock}:{})}});setMessage(kind==='clock'?'Festival clock advanced.':'Festival settings saved.');onChange();}catch(err){setError(err.message);}finally{setBusy(false);}}
  useEffect(()=>{setTitle(festival.title);setFirstDate(festival.firstDate);setClock(festival.clock)},[festival.title,festival.firstDate,festival.clock]);
  return <><Alert message={error}/><Alert message={message} type="success"/><div className="two-col"><section className="panel"><h2>Festival configuration</h2><form className="form-stack" onSubmit={e=>send(e,'settings')}><Field label="Festival title" value={title} onChange={e=>setTitle(e.target.value)} required/><Field label="First festival date" type="date" value={firstDate} onChange={e=>setFirstDate(e.target.value)} disabled={festival.datesLocked} required/><Field label="Last festival date" value={dateLabel(festival.lastDate)} disabled/>{festival.clockInitialized===false&&<Field label="Initial festival clock (PKT)" type="datetime-local" step="60" value={initialClock} onChange={e=>setInitialClock(e.target.value)} required/>}{festival.datesLocked&&<p className="muted"><Lock size={16}/> Festival dates permanently locked after first publication.</p>}<button className="button primary" disabled={busy}>Save</button></form></section><section className="panel"><h2>Festival clock</h2><p>This clock does not follow real time. It changes only when an administrator advances it.</p>{festival.clockInitialized===false&&<p className="notice">Configure the initial festival clock in Festival configuration before advancing it.</p>}<form className="form-stack" onSubmit={e=>send(e,'clock')}><Field label="New festival clock (PKT)" type="datetime-local" step="60" value={clock} disabled={festival.clockInitialized===false} onChange={e=>setClock(e.target.value)} required/><p className="muted">Select a strictly later minute. Changes immediately affect every event state.</p><button className="button primary" disabled={busy||festival.clockInitialized===false}><Clock3 size={17}/> Advance Clock</button></form></section></div></>;
}
function Users(){
  const [q,setQ]=useState(''),[role,setRole]=useState(''),[refresh,setRefresh]=useState(0),[show,setShow]=useState(false),[message,setMessage]=useState('');
  const {data,error,loading}=useData('/admin/users?'+new URLSearchParams({search:q,role}),refresh);
  return <div className="container"><PageHeading title="Users" subtitle="Search accounts and create organizers or judges." action={<button className="button primary" onClick={()=>setShow(true)}><Plus size={18}/> Create User</button>}/><Alert message={error}/><Alert type="success" message={message}/><section className="panel"><div className="form-grid"><Field label="Search by name or email"><div className="search-box"><Search size={18}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search users…"/></div></Field><Select label="Role" value={role} onChange={e=>setRole(e.target.value)}><option value="">All roles</option>{['admin','organizer','participant','judge'].map(r=><option key={r} value={r}>{roleLabel(r)}</option>)}</Select></div>
    {loading?<div className="loading">Loading users…</div>:data?.length?<div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>University</th><th>Academic Division</th></tr></thead><tbody>{data.map(u=><tr key={u.id}><td><strong>{u.name}</strong></td><td>{u.email}</td><td><span className="role-badge">{roleLabel(u.role)}</span></td><td>{u.university||'—'}</td><td>{u.division||'—'}</td></tr>)}</tbody></table></div>:<Empty text="No matching users."/>}</section>
    {show&&<CreateUser onClose={()=>setShow(false)} onSaved={()=>{setMessage('User created.');setShow(false);setRefresh(x=>x+1);}}/>}</div>;
}
function CreateUser({onClose,onSaved}){
  const [form,setForm]=useState({name:'',email:'',password:'',role:'organizer',university:'',division:''}),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const update=k=>e=>setForm(f=>({...f,[k]:e.target.value}));
  async function submit(e){e.preventDefault();setBusy(true);setError('');try{await api('/admin/users',{method:'POST',body:form});onSaved();}catch(err){setError(err.message);}finally{setBusy(false);}}
  return <div className="modal-backdrop"><section className="modal compact" role="dialog" aria-modal="true" aria-label="Create User"><div className="modal-heading"><h2>Create User</h2><button className="icon-button" onClick={onClose} aria-label="Close"><X/></button></div><Alert message={error}/><form className="form-stack" onSubmit={submit}><Field label="Name" value={form.name} onChange={update('name')} required/><Field label="Email" type="email" value={form.email} onChange={update('email')} required/><Field label="Password" type="password" value={form.password} onChange={update('password')} required/><Select label="Role" value={form.role} onChange={update('role')}><option value="organizer">Organizer</option><option value="judge">Judge</option></Select><Field label="University" value={form.university} onChange={update('university')}/><Select label="Academic Division" value={form.division} onChange={update('division')}><option value="">Not specified</option><option>A</option><option>B</option><option>C</option></Select><div className="modal-actions"><button className="button outline" type="button" onClick={onClose}>Cancel</button><button className="button primary" disabled={busy}>{busy?'Creating…':'Create User'}</button></div></form></section></div>;
}

function useAction(refresh){
  const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const act=async(fn,msg)=>{setBusy(true);setError('');setMessage('');try{await fn();window.dispatchEvent(new Event('notices-changed'));setMessage(msg);refresh();}catch(err){setError(err.message);}finally{setBusy(false);}};
  return {error,message,busy,act};
}
function EntryRows({entries,showWithdraw=false,onWithdraw,busy}){
  if(!entries.length)return <Empty text="No entries yet."/>;
  return <div className="table-wrap"><table><thead><tr><th>Entry ID</th><th>Event</th><th>Team / roster</th><th>Captain</th><th>Submitted (PKT)</th><th>Confirmed (PKT)</th><th>Status</th>{showWithdraw&&<th>Action</th>}</tr></thead>
  <tbody>{entries.map(e=><tr key={e.id}><td><small style={{wordBreak:'break-all'}}>{e.id}</small></td><td><Link to={'/events/'+e.eventCode} className="table-code">{e.eventCode}</Link><strong className="table-title">{e.eventTitle}</strong></td>
    <td>{e.teamName?e.teamName+': ':''}{e.roster.map(m=>m.name).join(', ')}</td><td>{e.roster.find(m=>m.id===e.captainId)?.name||'—'}</td>
    <td>{dateLabel(e.submittedAt)}</td><td>{e.confirmedAt?dateLabel(e.confirmedAt):'—'}</td>
    <td><span className="badge">{e.status}</span>{e.queuePosition?' · queue #'+e.queuePosition:''}{e.withdrawReason?' · '+e.withdrawReason:''}</td>
    {showWithdraw&&<td>{['confirmed','waiting'].includes(e.status)&&<button className="button outline small" disabled={busy} onClick={()=>onWithdraw(e)}>Withdraw</button>}</td>}</tr>)}</tbody></table></div>;
}
function MyEntries(){
  const [refresh,setRefresh]=useState(0),{data,error,loading}=useData('/participant/entries',refresh),a=useAction(()=>setRefresh(x=>x+1));
  if(loading)return <Loading/>;
  return <div className="container"><PageHeading title="My Entries" subtitle="Your confirmations, waiting claims and entry history."/>
    <Alert message={error||a.error}/><Alert message={a.message} type="success"/>
    {data&&<><section className="panel"><h2>Allowance</h2><p>{data.allowance.confirmed} of {data.allowance.limit} confirmed entries used · <strong>{data.allowance.remaining} remaining</strong>. Waiting entries consume no allowance.</p></section>
    <section className="panel"><h2>Entry history</h2><EntryRows entries={data.entries} showWithdraw busy={a.busy} onWithdraw={e=>a.act(()=>api('/participant/entries/'+e.id+'/withdraw',{method:'POST',body:{}}),'Entry withdrawn.')}/></section></>}</div>;
}
function MyTeams(){
  const {user}=useAuth(),[refresh,setRefresh]=useState(0),{data,error,loading}=useData('/participant/teams',refresh),a=useAction(()=>setRefresh(x=>x+1)),[emails,setEmails]=useState({});
  if(loading)return <Loading/>;
  return <div className="container"><PageHeading title="My Teams" subtitle="Teams identified by competition code."/>
    <Alert message={error||a.error}/><Alert message={a.message} type="success"/>
    {data&&!data.teams.length&&<Empty text="No teams yet. Form one from an open competition."/>}
    {data&&data.teams.map(team=>{const isCaptain=team.captainId===user.id;return <section className="panel" key={team.id}>
      <h2>{team.name} · {team.eventCode}</h2><p>{team.eventTitle} · Registration: {team.registrationStatus} · Entry: {team.entryStatus||'Not entered'}{team.locked?' · Roster locked':''}</p>
      <p>Captain: <strong>{team.captain.name}</strong> ({team.captain.email})</p>
      <h3>Accepted roster ({team.roster.length}/5)</h3><ul>{team.roster.map(m=><li key={m.id}>{m.name} · {m.email} · Division {m.division}{m.id===team.captainId?' · Captain':''}
        {isCaptain&&!team.locked&&m.id!==user.id&&<button className="button outline small" disabled={a.busy} onClick={()=>a.act(()=>api('/participant/teams/'+team.id+'/transfer',{method:'POST',body:{memberId:m.id}}),'Leadership transferred.')}>Make captain</button>}</li>)}</ul>
      <h3>Outstanding invitations</h3>{team.outstandingInvitations.length?<ul>{team.outstandingInvitations.map(i=><li key={i.id}>{i.recipient.name} · {i.recipient.email} · {dateLabel(i.createdAt)}
        {isCaptain&&<button className="button outline small" disabled={a.busy} onClick={()=>a.act(()=>api('/participant/teams/'+team.id+'/invitations/'+i.id+'/revoke',{method:'POST',body:{}}),'Invitation revoked.')}>Revoke</button>}</li>)}</ul>:<p>None.</p>}
      {isCaptain&&!team.locked&&team.registrationStatus==='Open'&&<form className="form-stack" onSubmit={e=>{e.preventDefault();a.act(()=>api('/participant/teams/'+team.id+'/invite',{method:'POST',body:{email:emails[team.id]||''}}),'Invitation sent.');}}><Field label="Invite participant by email" type="email" value={emails[team.id]||''} onChange={e=>setEmails(x=>({...x,[team.id]:e.target.value}))} required/><button className="button outline" disabled={a.busy}>Invite</button></form>}
      <div className="table-actions">
        {isCaptain&&!team.entryStatus&&team.registrationStatus==='Open'&&<button className="button primary" disabled={a.busy} onClick={()=>a.act(()=>api('/participant/events/'+team.eventCode+'/enter',{method:'POST',body:{teamId:team.id}}),'Team entry submitted.')}>Enter team</button>}
        {!team.locked&&team.registrationStatus==='Open'&&<button className="button outline" disabled={a.busy} onClick={()=>a.act(()=>api('/participant/teams/'+team.id+'/leave',{method:'POST',body:{}}),'You left the team.')}>Leave team</button>}
        <Link className="button outline" to={'/events/'+team.eventCode}>View competition</Link>
      </div></section>;})}</div>;
}
function Invitations(){
  const [refresh,setRefresh]=useState(0),{data,error,loading}=useData('/participant/invitations',refresh),a=useAction(()=>setRefresh(x=>x+1));
  if(loading)return <Loading/>;
  const rows=(list,received)=>list.length?<div className="table-wrap"><table><thead><tr><th>Competition</th><th>Team</th><th>{received?'From':'To'}</th><th>Invited (PKT)</th><th>Outcome</th><th>Outcome time (PKT)</th>{received&&<th>Action</th>}</tr></thead>
    <tbody>{list.map(i=><tr key={i.id}><td>{i.eventCode}</td><td>{i.teamName}</td><td>{received?i.sender.name+' · '+i.sender.email:i.recipient.name+' · '+i.recipient.email}</td><td>{dateLabel(i.createdAt)}</td><td><span className="badge">{i.status}</span></td><td>{i.outcomeAt?dateLabel(i.outcomeAt):'—'}</td>
    {received&&<td>{i.status==='outstanding'&&<div className="table-actions"><button className="button primary small" disabled={a.busy} onClick={()=>a.act(()=>api('/participant/invitations/'+i.id+'/accept',{method:'POST',body:{}}),'Invitation accepted.')}>Accept</button><button className="button outline small" disabled={a.busy} onClick={()=>a.act(()=>api('/participant/invitations/'+i.id+'/decline',{method:'POST',body:{}}),'Invitation declined.')}>Decline</button></div>}</td>}</tr>)}</tbody></table></div>:<Empty text="No invitations."/>;
  return <div className="container"><PageHeading title="Invitations" subtitle="Invitations received and sent, with outcomes."/>
    <Alert message={error||a.error}/><Alert message={a.message} type="success"/>
    {data&&<><section className="panel"><h2>Received</h2>{rows(data.received,true)}</section><section className="panel"><h2>Sent</h2>{rows(data.sent,false)}</section></>}</div>;
}
function Notices(){
  const [refresh,setRefresh]=useState(0),{data,error,loading}=useData('/participant/notices',refresh),a=useAction(()=>setRefresh(x=>x+1));
  if(loading)return <Loading/>;
  return <div className="container"><PageHeading title="Notices" subtitle={data?data.unread+' unread':''} action={data&&data.unread>0&&<button className="button outline" disabled={a.busy} onClick={()=>a.act(()=>api('/participant/notices/read-all',{method:'POST',body:{}}),'All notices marked read.')}>Mark all read</button>}/>
    <Alert message={error||a.error}/><Alert message={a.message} type="success"/>
    {data&&<section className="panel">{data.notices.length?<ul className="notice-list">{data.notices.map(n=><li key={n.id} className={n.read?'notice-read':'notice-unread'}>
      <div><strong>{n.eventCode}</strong> · {n.action} · {dateLabel(n.createdAt)}<p>{n.message}</p></div>
      {!n.read&&<button className="button outline small" disabled={a.busy} onClick={()=>a.act(()=>api('/participant/notices/'+n.id+'/read',{method:'POST',body:{}}),'Marked read.')}>Mark read</button>}
    </li>)}</ul>:<Empty text="No notices yet."/>}</section>}</div>;
}
function OrganizerEntries(){
  const {id}=useParams(),[refresh,setRefresh]=useState(0),{data,error,loading}=useData('/organizer/events/'+id+'/entries',refresh),a=useAction(()=>setRefresh(x=>x+1)),[reasons,setReasons]=useState({});
  if(loading)return <Loading/>;
  return <div className="container"><Link to="/manage-events" className="back-link"><ChevronLeft size={17}/> Back to Manage Events</Link>
    <PageHeading title="Event Entries" subtitle={data?data.event.code+' · '+data.event.title:''}/>
    <Alert message={error||a.error}/><Alert message={a.message} type="success"/>
    {data&&<><section className="panel"><dl className="data-list">{[['Capacity',data.capacity],['Occupancy',data.occupancy],['Vacancies',data.vacancies],['Queue size',data.queueSize]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
    <section className="panel"><h2>Ordered claims</h2><p>Waiting claims in priority order (Division B, then C, then A; earlier submission first), then confirmed entries, then history.</p>{data.entries.length?<div className="table-wrap"><table><thead><tr><th>Claim order</th><th>Entry ID</th><th>Team / roster</th><th>Division</th><th>Submitted (PKT)</th><th>Status</th><th>Blocking members</th><th>Withdraw (reason required)</th></tr></thead>
      <tbody>{data.entries.map(e=><tr key={e.id}><td>{e.claimOrder}</td><td><small style={{wordBreak:'break-all'}}>{e.id}</small></td><td>{e.teamName?e.teamName+': ':''}{e.roster.map(m=>m.name+' ('+m.email+')').join(', ')}</td><td>{e.division}</td><td>{dateLabel(e.submittedAt)}</td>
      <td><span className="badge">{e.status}</span>{e.claimSection?' · '+e.claimSection:''}{e.queuePosition?' · queue #'+e.queuePosition:''}</td>
      <td>{e.blockingMembers.length?e.blockingMembers.map(m=>m.name+' ('+m.email+')').join(', '):'—'}</td>
      <td>{['confirmed','waiting'].includes(e.status)&&<div className="table-actions"><input aria-label="Withdrawal reason" placeholder="Reason" value={reasons[e.id]||''} onChange={ev=>setReasons(x=>({...x,[e.id]:ev.target.value}))}/><button className="button outline small" disabled={a.busy} onClick={()=>a.act(()=>api('/organizer/entries/'+e.id+'/withdraw',{method:'POST',body:{reason:reasons[e.id]||''}}),'Entry withdrawn.')}>Withdraw</button></div>}</td></tr>)}</tbody></table></div>:<Empty text="No entries yet."/>}</section></>}</div>;
}

/* ---- Task 3: program, results, payments, scheduling, attendance, judging ---- */
async function apiFull(path,options={}){
  const token=tokenStorage.get();
  const res=await fetch('/api'+path,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:options.body===undefined?undefined:JSON.stringify(options.body)});
  let data;try{data=await res.json();}catch{throw new Error('Cannot reach the server. Check that the backend is running.');}
  if(!res.ok){const err=new Error(data.message||'Request failed.');err.status=res.status;err.data=data;err.conflicts=data.conflicts;err.currentAllocation=data.currentAllocation;throw err;}
  return data;
}
const money=v=>feeLabel(v??0);
const timeLabel=v=>!v?'—':String(v).includes('T')?String(v).slice(11,16):String(v);
const allocLabel=a=>a?[(a.venueCode?a.venueCode+' ':'')+(a.venueName||''),a.day?dateLabel(a.day):'',timeLabel(a.start)+'–'+timeLabel(a.end)].filter(Boolean).join(' · '):'Not scheduled';
const cancelReason=e=>typeof e?.cancellation==='string'?e.cancellation:e?.cancellation?.reason||e?.cancelReason||'';
function useAct(refresh){
  const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const act=async(fn,msg)=>{setBusy(true);setError('');setMessage('');try{const d=await fn();window.dispatchEvent(new Event('notices-changed'));setMessage(typeof msg==='function'?msg(d):msg);if(refresh)refresh();return d;}catch(err){setError(err.message);return null;}finally{setBusy(false);}};
  return {error,message,busy,act,setError,setMessage,setBusy};
}
function Program(){
  const [params,setParams]=useSearchParams();
  const day=params.get('day')||'',venue=params.get('venue')||'';
  const change=(k,v)=>{const p=new URLSearchParams(params);v?p.set(k,v):p.delete(k);setParams(p,{replace:true});};
  const qs=new URLSearchParams();if(day)qs.set('day',day);if(venue)qs.set('venue',venue);
  const {data,error,loading}=useData('/program'+(qs.toString()?'?'+qs.toString():''));
  const sessions=data?.sessions||[],unscheduled=data?.unscheduled||[],canceled=data?.canceled||[];
  return <div className="container"><PageHeading title="Program" subtitle="Scheduled festival sessions by day and venue (PKT)."/>
    {data?.festival&&<FestivalClock festival={data.festival}/>}
    <div className="filter-panel"><div className="filter-title"><Filter size={18}/><strong>Filter program</strong><button className="text-button" onClick={()=>setParams({})}>Clear Filters</button></div>
      <div className="form-grid"><Select label="Day" value={day} onChange={e=>change('day',e.target.value)}><option value="">All days</option>{(data?.days||[]).map(d=><option key={d} value={d}>{dateLabel(d)}</option>)}</Select>
      <Select label="Venue" value={venue} onChange={e=>change('venue',e.target.value)}><option value="">All venues</option>{(data?.venues||[]).map(v=><option key={v.id||v.code} value={v.code}>{v.code} · {v.name} ({v.seats} seats)</option>)}</Select></div></div>
    <Alert message={error}/>{loading?<div className="loading"><span className="spinner"/> Loading program…</div>:data&&<>
    <section className="panel"><h2>Scheduled sessions</h2>{sessions.length?<div className="table-wrap"><table><thead><tr><th>Event</th><th>Format</th><th>Venue</th><th>Day</th><th>Time (PKT)</th><th>Vacancies</th><th>Status</th></tr></thead>
      <tbody>{sessions.map(e=><tr key={e.id||e.code}><td><Link to={'/events/'+e.code} className="table-code">{e.code}</Link><strong className="table-title">{e.title}</strong></td><td>{e.format}</td>
      <td>{e.allocation?e.allocation.venueCode+' · '+e.allocation.venueName:'—'}</td><td>{e.allocation?dateLabel(e.allocation.day):'—'}</td><td>{e.allocation?timeLabel(e.allocation.start)+'–'+timeLabel(e.allocation.end):'—'}</td>
      <td>{e.vacancies??'—'}</td><td>{e.canceled?<span className="badge">Canceled</span>:e.scheduled===false?<span className="badge">Unscheduled</span>:<span className="badge open">Scheduled</span>}</td></tr>)}</tbody></table></div>:<Empty text="No scheduled sessions match these filters."/>}</section>
    <section className="panel"><h2>Unscheduled events</h2><p>These published events are <strong>unscheduled</strong> — no venue or time has been allocated yet.</p>
      {unscheduled.length?<div className="table-wrap"><table><thead><tr><th>Event</th><th>Format</th><th>Vacancies</th><th>Status</th></tr></thead><tbody>{unscheduled.map(e=><tr key={e.id||e.code}><td><Link to={'/events/'+e.code} className="table-code">{e.code}</Link><strong className="table-title">{e.title}</strong></td><td>{e.format}</td><td>{e.vacancies??'—'}</td><td><span className="badge">Unscheduled</span></td></tr>)}</tbody></table></div>:<Empty text="No unscheduled events."/>}</section>
    <section className="panel"><h2>Canceled events</h2>{canceled.length?<div className="table-wrap"><table><thead><tr><th>Event</th><th>Format</th><th>Cancellation reason</th></tr></thead><tbody>{canceled.map(e=><tr key={e.id||e.code}><td><Link to={'/events/'+e.code} className="table-code">{e.code}</Link><strong className="table-title">{e.title}</strong></td><td>{e.format}</td><td>{cancelReason(e)||'Canceled'}</td></tr>)}</tbody></table></div>:<Empty text="No canceled events."/>}</section></>}
  </div>;
}
function AppealForm({fixedCode=''}){
  const [code,setCode]=useState(fixedCode),[criterion,setCriterion]=useState('design'),[grounds,setGrounds]=useState(''),a=useAct(null);
  useEffect(()=>{if(fixedCode)setCode(fixedCode);},[fixedCode]);
  return <form className="form-stack" onSubmit={e=>{e.preventDefault();a.act(()=>apiFull('/participant/appeals',{method:'POST',body:{eventCode:code,criterion,grounds}}),'Appeal submitted.').then(d=>{if(d)setGrounds('');});}}>
    <Alert message={a.error}/><Alert message={a.message} type="success"/>
    <p className="muted">Team captains may appeal one criterion of their competition result.</p>
    <div className="form-grid"><Field label="Competition code" value={code} onChange={e=>setCode(e.target.value)} disabled={!!fixedCode} required/>
    <Select label="Criterion" value={criterion} onChange={e=>setCriterion(e.target.value)}><option value="design">Design</option><option value="execution">Execution</option><option value="impact">Impact</option></Select></div>
    <Field label="Grounds for appeal"><textarea value={grounds} onChange={e=>setGrounds(e.target.value)} required rows={3}/></Field>
    <button className="button primary" disabled={a.busy}>Submit appeal</button></form>;
}
function Results(){
  const {user}=useAuth(),[params,setParams]=useSearchParams();
  const list=useData('/results'),comps=list.data?.competitions||[];
  const code=params.get('code')||comps.find(c=>c.publications?.length)?.code||comps[0]?.code||'';
  const comp=comps.find(c=>c.code===code),version=params.get('version')||'';
  const [detail,setDetail]=useState(null),[derr,setDerr]=useState(''),[dload,setDload]=useState(false);
  useEffect(()=>{if(!code)return;let live=true;setDload(true);setDerr('');apiFull('/results/'+encodeURIComponent(code)+(version?'?version='+encodeURIComponent(version):'')).then(d=>live&&setDetail(d)).catch(e=>{if(live){setDetail(null);setDerr(e.status===404?'Results for '+code+' have not been published yet.':e.message);}}).finally(()=>live&&setDload(false));return()=>{live=false};},[code,version]);
  const change=(k,v)=>{const p=new URLSearchParams(params);v?p.set(k,v):p.delete(k);if(k==='code')p.delete('version');setParams(p,{replace:true});};
  return <div className="container"><PageHeading title="Results" subtitle="Published competition rankings."/>
    <Alert message={list.error}/>
    <section className="panel"><div className="form-grid">
      <Select label="Competition" value={code} onChange={e=>change('code',e.target.value)}><option value="">Select a competition</option>{comps.map(c=><option key={c.code} value={c.code}>{c.code} · {c.title}{c.publications?.length?'':' (unpublished)'}</option>)}</Select>
      <Select label="Version" value={version} onChange={e=>change('version',e.target.value)}><option value="">Latest version</option>{(comp?.publications||[]).map(pub=><option key={pub.version} value={pub.version}>Version {pub.version} · {dateLabel(pub.publishedAt)}</option>)}</Select></div>
      {list.loading?<div className="loading">Loading competitions…</div>:!comps.length&&<Empty text="No competitions yet."/>}
      <Alert message={derr}/>{dload&&<div className="loading"><span className="spinner"/> Loading results…</div>}
      {detail&&<><h2>{detail.event.code} · {detail.event.title}</h2>
        <p>Version {detail.version} · Published {dateLabel(detail.publishedAt)}{detail.appealDeadline?' · Appeal deadline (PKT): '+dateLabel(detail.appealDeadline):''}</p>
        {detail.ranking?.length?<div className="table-wrap"><table><thead><tr><th>Rank</th><th>Team</th><th>Design</th><th>Execution</th><th>Impact</th><th>Total</th></tr></thead>
        <tbody>{detail.ranking.map(r=><tr key={r.entryId||r.rank}><td>{r.rank}</td><td><strong>{r.teamName}</strong><small>{r.entryId}</small></td>
        <td>{r.display?.design??r.averages?.design}</td><td>{r.display?.execution??r.averages?.execution}</td><td>{r.display?.impact??r.averages?.impact}</td><td><strong>{r.display?.total??r.total}</strong></td></tr>)}</tbody></table></div>:<Empty text="No ranked teams in this publication."/>}
        {!!detail.excluded?.length&&<><h3>Excluded teams</h3><ul>{detail.excluded.map(x=><li key={x.entryId}>{x.teamName} — {x.reason}</li>)}</ul></>}</>}
    </section>
    {user?.role==='participant'&&code&&<section className="panel"><h2>Appeal a result</h2><AppealForm fixedCode={code}/><p><Link to="/appeals">My appeals</Link></p></section>}
    {!user&&<p><Link to="/signin">Sign In</Link> as a team captain to appeal a result.</p>}
  </div>;
}
function MySchedule(){
  const {data,error,loading}=useData('/participant/schedule');
  if(loading)return <Loading/>;
  const row=(s,i)=><tr key={s.entry?.id||s.event?.code||i}><td><Link to={'/events/'+(s.event?.code||s.entry?.eventCode)} className="table-code">{s.event?.code||s.entry?.eventCode}</Link><strong className="table-title">{s.event?.title||s.entry?.eventTitle||''}</strong></td>
    <td>{s.entry?.teamName||'Individual'} · {s.entry?.status||''}</td><td>{s.allocation?allocLabel(s.allocation):'Unscheduled'}</td></tr>;
  const table=(title,rows,empty)=><section className="panel"><h2>{title}</h2>{rows.length?<div className="table-wrap"><table><thead><tr><th>Event</th><th>Entry</th><th>Allocation</th></tr></thead><tbody>{rows}</tbody></table></div>:<Empty text={empty}/>}</section>;
  return <div className="container"><PageHeading title="My Schedule" subtitle="Your scheduled sessions, waiting entries and unscheduled events."/><Alert message={error}/>
    {data&&<>{table('Scheduled sessions',(data.sessions||[]).map(row),'No scheduled sessions yet.')}
    <section className="panel"><h2>Waiting entries</h2>{data.waiting?.length?<EntryRows entries={data.waiting}/>:<Empty text="No waiting entries."/>}</section>
    {table('Unscheduled events',(data.unscheduled||[]).map(row),'No unscheduled events.')}
    <p><Link className="button outline" to="/program">View full Program</Link></p></>}</div>;
}
function StatementView({st,showPay=false,onPaid}){
  const [reference,setReference]=useState(''),a=useAct(null);
  if(!st)return null;
  return <div><dl className="data-list">{[['Entry ID',st.entryId],['Event',st.eventCode],['Team',st.teamName||'—'],['Status',st.status],['Fee',money(st.fee)],['Discount',money(st.discount)],['Charge',money(st.charge)],['Verified amount',money(st.verifiedAmount)],['Balance due',money(st.balance)],['Refund entitlement',money(st.refundEntitlement)],['Refund paid',money(st.refundPaid)],['Refund due',money(st.refundDue)],['Settled',st.settled?'Yes':'No']].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {!!st.payments?.length&&<><h3>Payments</h3><div className="table-wrap"><table><thead><tr><th>Reference</th><th>Amount</th><th>Status</th><th>Submitted (PKT)</th><th>Reason</th></tr></thead><tbody>{st.payments.map(pay=><tr key={pay.id}><td>{pay.reference}</td><td>{money(pay.amount)}</td><td><span className="badge">{pay.status}</span></td><td>{dateLabel(pay.submittedAt)}</td><td>{pay.reason||'—'}</td></tr>)}</tbody></table></div></>}
    {!!st.refunds?.length&&<><h3>Refunds</h3><div className="table-wrap"><table><thead><tr><th>Amount</th><th>Transaction ID</th><th>At (PKT)</th></tr></thead><tbody>{st.refunds.map(r=><tr key={r.id}><td>{money(r.amount)}</td><td>{r.transactionId}</td><td>{dateLabel(r.at)}</td></tr>)}</tbody></table></div></>}
    {showPay&&st.canPay&&<form className="form-stack" onSubmit={e=>{e.preventDefault();a.act(()=>apiFull('/participant/entries/'+st.entryId+'/payments',{method:'POST',body:{reference}}),d=>d.duplicate?'This payment reference was already submitted (duplicate ignored).':'Payment submitted for verification.').then(d=>{if(d&&onPaid)onPaid();});}}>
      <Alert message={a.error}/><Alert message={a.message} type="success"/>
      <Field label="Payment reference" value={reference} onChange={e=>setReference(e.target.value)} required placeholder="e.g. bank / wallet transaction reference"/>
      <button className="button primary" disabled={a.busy}>Submit payment</button></form>}
    {showPay&&!st.canPay&&<p className="muted">No payment can be submitted for this statement right now.</p>}
  </div>;
}
function Statements(){
  const [refresh,setRefresh]=useState(0),{data,error,loading}=useData('/participant/statements',refresh);
  if(loading)return <Loading/>;
  return <div className="container"><PageHeading title="Statements" subtitle="Charges, payments and refunds for your entries."/><Alert message={error}/>
    {data&&(!data.statements?.length?<Empty text="No statements yet."/>:data.statements.map(st=><section className="panel" key={st.entryId}><h2>{st.eventCode}{st.teamName?' · '+st.teamName:''}</h2><StatementView st={st} showPay onPaid={()=>setRefresh(x=>x+1)}/></section>))}</div>;
}
function MyAppeals(){
  const [refresh,setRefresh]=useState(0),{data,error,loading}=useData('/participant/appeals',refresh);
  return <div className="container"><PageHeading title="Appeals" subtitle="Appeal a published competition result and track its outcome."/>
    <section className="panel"><h2>Submit an appeal</h2><AppealForm/></section>
    <Alert message={error}/><section className="panel"><h2>My appeals</h2>
    {loading?<div className="loading">Loading…</div>:data?.appeals?.length?<div className="table-wrap"><table><thead><tr><th>Competition</th><th>Criterion</th><th>Grounds</th><th>Status</th><th>Submitted (PKT)</th></tr></thead>
      <tbody>{data.appeals.map(ap=><tr key={ap.id}><td>{ap.eventCode}</td><td>{ap.criterion}</td><td>{ap.grounds}</td><td><span className="badge">{ap.status}</span></td><td>{dateLabel(ap.createdAt)}</td></tr>)}</tbody></table></div>:<Empty text="No appeals yet."/>}
    <button className="button outline small" onClick={()=>setRefresh(x=>x+1)}>Refresh appeals</button></section></div>;
}
function OrganizerScheduleList(){
  const {data,error,loading}=useData('/organizer/events?search='),venues=useData('/organizer/venues');
  if(loading)return <Loading/>;
  return <div className="container"><PageHeading title="Schedule" subtitle="Allocate venues and times, assign judges, take attendance and publish results for your events."/><Alert message={error}/>
    {data&&<section className="panel">{data.events.length?<div className="table-wrap"><table><thead><tr><th>Event</th><th>Format</th><th>Allocation</th><th>Attendance</th><th>Action</th></tr></thead>
      <tbody>{data.events.map(e=><tr key={e.id}><td><Link to={'/events/'+e.code} className="table-code">{e.code}</Link><strong className="table-title">{e.title}</strong>{e.canceled&&<small>Canceled{cancelReason(e)?': '+cancelReason(e):''}</small>}</td><td>{e.format}</td>
      <td>{e.allocation?allocLabel(e.allocation):'Unscheduled'}</td><td>{e.attendanceStatus||'—'}</td>
      <td><Link className="button primary small" to={'/schedule/'+e.id}>Schedule {e.code}</Link></td></tr>)}</tbody></table></div>:<Empty text="No owned events."/>}</section>}
    <section className="panel"><h2>Venues</h2><Alert message={venues.error}/>{venues.data?.venues?.length?<ul>{venues.data.venues.map(v=><li key={v.id}>{v.code} · {v.name} ({v.seats} seats)</li>)}</ul>:<Empty text="No venues available yet."/>}</section></div>;
}
function OrganizerResults({id}){
  const [refresh,setRefresh]=useState(0),{data,error,loading}=useData('/organizer/events/'+id+'/results',refresh),a=useAct(()=>setRefresh(x=>x+1));
  return <section className="panel"><h2>Results publication</h2><Alert message={error||a.error}/><Alert message={a.message} type="success"/>
    {loading?<div className="loading">Loading results…</div>:data&&<>{data.eligible?.length?<div className="table-wrap"><table><thead><tr><th>Team</th><th>Qualified</th><th>Reason</th><th>Evaluations submitted</th></tr></thead>
      <tbody>{data.eligible.map(t=><tr key={t.entryId}><td><strong>{t.teamName}</strong><small>{t.entryId}</small></td><td>{t.qualified?'Yes':'No'}</td><td>{t.reason||'—'}</td><td>{t.evaluationsSubmitted}</td></tr>)}</tbody></table></div>:<Empty text="No eligible teams yet."/>}
      {!!data.publications?.length&&<p>Publications: {data.publications.map(pub=>'Version '+pub.version+' ('+dateLabel(pub.publishedAt)+')').join(', ')}</p>}
      <button className="button primary" disabled={a.busy||!data.canPublish} onClick={()=>a.act(()=>apiFull('/organizer/events/'+id+'/publish-results',{method:'POST',body:{}}),d=>'Results published'+(d.publication?.version?' (version '+d.publication.version+')':'')+'.')}>Publish results</button>
      {!data.canPublish&&<p className="muted">Results cannot be published yet.</p>}</>}</section>;
}
function OrganizerSchedule(){
  const {id}=useParams(),[refresh,setRefresh]=useState(0),{data,error,loading}=useData('/organizer/events/'+id+'/allocation',refresh),a=useAct(()=>setRefresh(x=>x+1));
  const [form,setForm]=useState({venueId:'',day:'',start:'',end:'',expectedVersion:0}),[conflicts,setConflicts]=useState([]),[selectedJudges,setSelectedJudges]=useState([]);
  const ev=data?.event,alloc=data?.allocation;
  useEffect(()=>{if(data)setForm({venueId:alloc?.venueId||data.venues?.[0]?.id||'',day:alloc?.day||'',start:alloc?timeLabel(alloc.start):'',end:alloc?timeLabel(alloc.end):'',expectedVersion:alloc?.version??0});},[data?.event?.id,alloc?.version]);
  useEffect(()=>{if(ev)setSelectedJudges(ev.judgeIds||[]);},[ev?.id,(ev?.judgeIds||[]).join(',')]);
  if(loading&&!data)return <Loading/>;
  const att=data?.attendance||{};
  async function schedule(e){e.preventDefault();a.setBusy(true);a.setError('');a.setMessage('');setConflicts([]);
    try{await apiFull('/organizer/events/'+id+'/schedule',{method:'POST',body:{venueId:form.venueId,day:form.day,start:form.start,end:form.end,expectedVersion:Number(form.expectedVersion)}});
      a.setMessage('Event scheduled.');setRefresh(x=>x+1);}
    catch(err){a.setError(err.message);setConflicts(err.conflicts||[]);
      if(err.currentAllocation){setForm(f=>({...f,venueId:err.currentAllocation.venueId||f.venueId,day:err.currentAllocation.day||f.day,start:timeLabel(err.currentAllocation.start),end:timeLabel(err.currentAllocation.end),expectedVersion:err.currentAllocation.version??f.expectedVersion}));}}
    finally{a.setBusy(false);}}
  const toggleJudge=jid=>setSelectedJudges(x=>x.includes(jid)?x.filter(y=>y!==jid):[...x,jid]);
  return <div className="container"><Link to="/schedule" className="back-link"><ChevronLeft size={17}/> Back to Schedule</Link>
    <PageHeading title="Schedule Event" subtitle={ev?ev.code+' · '+ev.title:''}/>
    <Alert message={error||a.error}/><Alert message={a.message} type="success"/>
    {conflicts.length>0&&<section className="panel"><h2>Scheduling conflicts</h2><ul>{conflicts.map((c,i)=><li key={i}><strong>{c.type}</strong>{c.eventCode?' · '+c.eventCode:''}{c.judgeName?' · Judge: '+c.judgeName:''}{c.entryId?' · Entry: '+c.entryId:''} — {c.message}</li>)}</ul>
      <p className="muted">The form now shows the current allocation and version. Adjust and retry.</p></section>}
    {data&&ev&&<><section className="panel"><h2>Venue and time</h2>
      <p>Current allocation: <strong>{allocLabel(alloc)}</strong>{alloc?' · Version '+alloc.version:' · Unscheduled'}{ev.canceled?' · Canceled':''}</p>
      <form className="form-stack" onSubmit={schedule}><div className="form-grid">
        <Select label="Venue" value={form.venueId} onChange={e=>setForm({...form,venueId:e.target.value})} required><option value="">Select a venue</option>{(data.venues||[]).map(v=><option key={v.id} value={v.id}>{v.code} · {v.name} ({v.seats} seats)</option>)}</Select>
        <Field label="Day" type="date" value={form.day} onChange={e=>setForm({...form,day:e.target.value})} required/></div>
        <div className="form-grid"><Field label="Start time (PKT)" type="time" value={form.start} onChange={e=>setForm({...form,start:e.target.value})} required/>
        <Field label="End time (PKT)" type="time" value={form.end} onChange={e=>setForm({...form,end:e.target.value})} required/></div>
        <Field label="Expected version" type="number" value={form.expectedVersion} onChange={e=>setForm({...form,expectedVersion:e.target.value})} required/>
        <button className="button primary" disabled={a.busy}>Save schedule</button></form></section>
    {ev.format==='Competition'&&<section className="panel"><h2>Judges</h2><p>Select exactly 3 judges ({selectedJudges.length} selected).</p>
      {(data.judges||[]).length?(data.judges||[]).map(j=><label className="check-row" key={j.id}><input type="checkbox" checked={selectedJudges.includes(j.id)} onChange={()=>toggleJudge(j.id)}/> {j.name} · {j.email}</label>):<Empty text="No judge accounts available."/>}
      <button className="button primary" disabled={a.busy||selectedJudges.length!==3} onClick={()=>a.act(()=>apiFull('/organizer/events/'+id+'/judges',{method:'POST',body:{judgeIds:selectedJudges}}),'Judges assigned.')}>Assign judges</button></section>}
    <section className="panel"><h2>Attendance</h2><p>Status: <span className="badge">{att.status||ev.attendanceStatus||'not opened'}</span></p>
      <div className="table-actions"><button className="button outline" disabled={a.busy} onClick={()=>a.act(()=>apiFull('/organizer/events/'+id+'/attendance/open',{method:'POST',body:{}}),'Attendance opened.')}>Open attendance</button>
      <button className="button primary" disabled={a.busy} onClick={()=>a.act(()=>apiFull('/organizer/events/'+id+'/attendance/finalize',{method:'POST',body:{}}),'Attendance finalized.')}>Finalize attendance</button></div>
      {att.roster?.length?<div className="table-wrap"><table><thead><tr><th>Team / entry</th><th>Member</th><th>Mark</th><th>Settled</th><th>Action</th></tr></thead><tbody>
        {att.roster.flatMap(r=>(r.members?.length?r.members:[{id:'',name:'—'}]).map(m=><tr key={r.entryId+'-'+m.id}><td>{r.teamName||r.entryId}</td><td>{m.name}</td><td>{m.mark||'unmarked'}</td><td>{r.settled?'Yes':'No'}</td>
        <td><div className="table-actions"><button className="button outline small" disabled={a.busy||!m.id} onClick={()=>a.act(()=>apiFull('/organizer/events/'+id+'/attendance/mark',{method:'POST',body:{entryId:r.entryId,userId:m.id,mark:'present'}}),'Marked present.')}>Present</button>
        <button className="button outline small" disabled={a.busy||!m.id} onClick={()=>a.act(()=>apiFull('/organizer/events/'+id+'/attendance/mark',{method:'POST',body:{entryId:r.entryId,userId:m.id,mark:'absent'}}),'Marked absent.')}>Absent</button></div></td></tr>))}
      </tbody></table></div>:<Empty text="No attendance roster yet. Open attendance to load confirmed entries."/>}</section>
    {ev.format==='Competition'&&<OrganizerResults id={id}/>}</>}
  </div>;
}
function AdminVenues(){
  const [refresh,setRefresh]=useState(0),{data,error,loading}=useData('/admin/venues',refresh),a=useAct(()=>setRefresh(x=>x+1));
  const [form,setForm]=useState({code:'',name:'',seats:''}),[edits,setEdits]=useState({});
  const val=(v,k)=>edits[v.id]?.[k]??v[k];
  return <section className="panel" id="venues"><h2>Venues</h2><Alert message={error||a.error}/><Alert message={a.message} type="success"/>
    <form className="form-stack" onSubmit={e=>{e.preventDefault();a.act(()=>apiFull('/admin/venues',{method:'POST',body:{code:form.code,name:form.name,seats:Number(form.seats)}}),'Venue created.').then(d=>d&&setForm({code:'',name:'',seats:''}));}}>
      <div className="form-grid"><Field label="Venue code" value={form.code} onChange={e=>setForm({...form,code:e.target.value})} required/><Field label="Venue name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} required/></div>
      <Field label="Seats" type="number" min="1" value={form.seats} onChange={e=>setForm({...form,seats:e.target.value})} required/>
      <button className="button primary" disabled={a.busy}>Create venue</button></form>
    {loading?<div className="loading">Loading venues…</div>:data?.venues?.length?<div className="table-wrap"><table><thead><tr><th>Code</th><th>Name</th><th>Seats</th><th>Action</th></tr></thead><tbody>
      {data.venues.map(v=><tr key={v.id}><td><input aria-label={'Code for '+v.code} value={val(v,'code')} onChange={e=>setEdits(x=>({...x,[v.id]:{...x[v.id],code:e.target.value}}))}/></td>
      <td><input aria-label={'Name for '+v.code} value={val(v,'name')} onChange={e=>setEdits(x=>({...x,[v.id]:{...x[v.id],name:e.target.value}}))}/></td>
      <td><input aria-label={'Seats for '+v.code} type="number" min="1" value={val(v,'seats')} onChange={e=>setEdits(x=>({...x,[v.id]:{...x[v.id],seats:e.target.value}}))}/></td>
      <td><button className="button outline small" disabled={a.busy} onClick={()=>a.act(()=>apiFull('/admin/venues/'+v.id,{method:'PATCH',body:{code:val(v,'code'),name:val(v,'name'),seats:Number(val(v,'seats'))}}),'Venue updated.')}>Save</button></td></tr>)}
    </tbody></table></div>:<Empty text="No venues yet."/>}</section>;
}
function AdminPayments(){
  const [status,setStatus]=useState('pending'),[refresh,setRefresh]=useState(0),[reasons,setReasons]=useState({});
  const {data,error,loading}=useData('/admin/payments'+(status?'?status='+status:''),refresh),a=useAct(()=>setRefresh(x=>x+1));
  return <section className="panel" id="payments"><h2>Payments</h2><Alert message={error||a.error}/><Alert message={a.message} type="success"/>
    <Select label="Payment status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option><option value="pending">Pending</option><option value="verified">Verified</option><option value="rejected">Rejected</option></Select>
    {loading?<div className="loading">Loading payments…</div>:data?.payments?.length?<div className="table-wrap"><table><thead><tr><th>Reference</th><th>Amount</th><th>Event / entry</th><th>Submitted by</th><th>Submitted (PKT)</th><th>Status</th><th>Flags</th><th>Action</th></tr></thead><tbody>
      {data.payments.map(pay=><tr key={pay.id}><td>{pay.reference}</td><td>{money(pay.amount)}</td><td>{pay.eventCode}<small>{pay.entryId}</small></td><td>{pay.submittedByName||'—'}</td><td>{dateLabel(pay.submittedAt)}</td>
      <td><span className="badge">{pay.status}</span>{pay.reason&&<small>{pay.reason}</small>}</td>
      <td>{[pay.verifiedBeforeCancellation?'Verified before cancellation':'',pay.awaitingDecisionAtCancellation?'Awaiting decision at cancellation':''].filter(Boolean).join('; ')||'—'}</td>
      <td>{pay.status==='pending'&&<div className="table-actions"><button className="button primary small" disabled={a.busy} onClick={()=>a.act(()=>apiFull('/admin/payments/'+pay.id+'/verify',{method:'POST',body:{}}),'Payment verified.')}>Verify</button>
        <input aria-label={'Rejection reason for '+pay.reference} placeholder="Rejection reason" value={reasons[pay.id]||''} onChange={e=>setReasons(x=>({...x,[pay.id]:e.target.value}))}/>
        <button className="button outline small" disabled={a.busy} onClick={()=>a.act(()=>apiFull('/admin/payments/'+pay.id+'/reject',{method:'POST',body:{reason:reasons[pay.id]||''}}),'Payment rejected.')}>Reject</button></div>}</td></tr>)}
    </tbody></table></div>:<Empty text="No payments with this status."/>}</section>;
}
function AdminRefunds(){
  const [entryId,setEntryId]=useState(''),[reference,setReference]=useState(''),[statement,setStatement]=useState(null);
  const [amount,setAmount]=useState(''),[transactionId,setTransactionId]=useState(''),a=useAct(null);
  async function lookup(e){e.preventDefault();const q=entryId?'entryId='+encodeURIComponent(entryId):'reference='+encodeURIComponent(reference);
    const d=await a.act(()=>apiFull('/admin/statement?'+q),'Statement loaded.');if(d){setStatement(d.statement);if(d.statement?.entryId)setEntryId(d.statement.entryId);}}
  return <section className="panel" id="refunds"><h2>Refunds and statement lookup</h2><Alert message={a.error}/><Alert message={a.message} type="success"/>
    <form className="form-stack" onSubmit={lookup}><div className="form-grid">
      <Field label="Entry ID" value={entryId} onChange={e=>setEntryId(e.target.value)}/>
      <Field label="Payment reference" value={reference} onChange={e=>setReference(e.target.value)}/></div>
      <button className="button outline" disabled={a.busy||(!entryId&&!reference)}>Look up statement</button></form>
    {statement&&<StatementView st={statement}/>}
    <h3>Record a refund</h3><form className="form-stack" onSubmit={e=>{e.preventDefault();a.act(()=>apiFull('/admin/entries/'+encodeURIComponent(entryId)+'/refunds',{method:'POST',body:{amount:Number(amount),transactionId}}),d=>d.duplicate?'This refund was already recorded (duplicate ignored).':'Refund recorded.').then(d=>{if(d?.statement)setStatement(d.statement);});}}>
      <div className="form-grid"><Field label="Refund amount (PKR)" type="number" min="0" step="any" value={amount} onChange={e=>setAmount(e.target.value)} required/>
      <Field label="Transaction ID" value={transactionId} onChange={e=>setTransactionId(e.target.value)} required/></div>
      <button className="button primary" disabled={a.busy||!entryId}>Record refund</button>
      {!entryId&&<p className="muted">Enter or look up an entry ID first.</p>}</form></section>;
}
function AdminReports(){
  const [organizerId,setOrganizerId]=useState(''),[eventId,setEventId]=useState('');
  const qs=new URLSearchParams();if(organizerId)qs.set('organizerId',organizerId);if(eventId)qs.set('eventId',eventId);
  const {data,error,loading}=useData('/admin/reports'+(qs.toString()?'?'+qs.toString():''));
  return <section className="panel" id="reports"><h2>Reports</h2><Alert message={error}/>
    <div className="form-grid"><Select label="Organizer" value={organizerId} onChange={e=>setOrganizerId(e.target.value)}><option value="">All organizers</option>{(data?.organizers||[]).map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</Select>
    <Select label="Event" value={eventId} onChange={e=>setEventId(e.target.value)}><option value="">All events</option>{(data?.events||[]).filter(e=>!organizerId||e.ownerId===organizerId).map(e=><option key={e.id} value={e.id}>{e.code} · {e.title}</option>)}</Select></div>
    {loading?<div className="loading">Loading report…</div>:data&&<><h3>Entry counts by status</h3>
      {Object.keys(data.counts||{}).length?<Stats values={data.counts}/>:<Empty text="No entries in this scope."/>}
      <dl className="data-list">{[['Verified receipts',money(data.verifiedReceipts)],['Refunds paid',money(data.refundsPaid)],['Refunds outstanding',money(data.refundsOutstanding)],['Net cash retained',money(data.netCashRetained)]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>}</section>;
}
function AdminCancel(){
  const [refresh,setRefresh]=useState(0),{data,error}=useData('/admin/dashboard',refresh),a=useAct(()=>setRefresh(x=>x+1));
  const [eventId,setEventId]=useState(''),[reason,setReason]=useState('');
  return <section className="panel" id="cancel-event"><h2>Cancel event</h2><Alert message={error||a.error}/><Alert message={a.message} type="success"/>
    <form className="form-stack" onSubmit={e=>{e.preventDefault();a.act(()=>apiFull('/admin/events/'+eventId+'/cancel',{method:'POST',body:{reason}}),'Event canceled.');}}>
      <Select label="Event to cancel" value={eventId} onChange={e=>setEventId(e.target.value)} required><option value="">Select an event</option>{(data?.events||[]).map(e=><option key={e.id} value={e.id}>{e.code} · {e.title}{e.canceled?' (canceled)':''}</option>)}</Select>
      <Field label="Cancellation reason"><textarea value={reason} onChange={e=>setReason(e.target.value)} required rows={2}/></Field>
      <button className="button primary" disabled={a.busy||!eventId}>Cancel event</button></form></section>;
}
function AppealRuling({appeal,onDone}){
  const [decision,setDecision]=useState('accept'),[reasons,setReasons]=useState(''),[certifiedScore,setCertifiedScore]=useState(''),
    [reviewedVersion,setReviewedVersion]=useState(appeal.currentVersion??appeal.publicationVersion??''),a=useAct(onDone);
  return <form className="form-stack" onSubmit={e=>{e.preventDefault();a.act(()=>apiFull('/admin/appeals/'+appeal.id+'/rule',{method:'POST',body:{decision,reasons,...(decision==='accept'&&certifiedScore!==''?{certifiedScore:Number(certifiedScore)}:{}),reviewedVersion:Number(reviewedVersion)}}),d=>'Appeal '+(decision==='accept'?'accepted':'rejected')+(d.publication?.version?'; results republished as version '+d.publication.version:'')+'.');}}>
    <Alert message={a.error}/><Alert message={a.message} type="success"/>
    <div className="form-grid"><Select label="Decision" value={decision} onChange={e=>setDecision(e.target.value)}><option value="accept">Accept</option><option value="reject">Reject</option></Select>
    <Field label="Reviewed version" type="number" value={reviewedVersion} onChange={e=>setReviewedVersion(e.target.value)} required/></div>
    {decision==='accept'&&<Field label="Certified score" type="number" step="any" value={certifiedScore} onChange={e=>setCertifiedScore(e.target.value)} required/>}
    <Field label="Reasons"><textarea value={reasons} onChange={e=>setReasons(e.target.value)} required rows={2}/></Field>
    <button className="button primary small" disabled={a.busy}>Rule on appeal</button></form>;
}
function AdminAppeals(){
  const [refresh,setRefresh]=useState(0),{data,error,loading}=useData('/admin/appeals',refresh);
  return <section className="panel" id="appeals"><h2>Appeals</h2><Alert message={error}/>
    {loading?<div className="loading">Loading appeals…</div>:data?.appeals?.length?data.appeals.map(ap=><div key={ap.id} className="appeal-block">
      <h3>{ap.eventCode} · {ap.teamName} · {ap.criterion}</h3>
      <p>{ap.grounds}</p><p>Status: <span className="badge">{ap.status}</span> · Submitted {dateLabel(ap.createdAt)} · Publication version {ap.publicationVersion??'—'} · Current version {ap.currentVersion??'—'}</p>
      <AppealRuling appeal={ap} onDone={()=>setRefresh(x=>x+1)}/></div>):<Empty text="No appeals."/>}</section>;
}
function AdminAudit(){
  const [eventCode,setEventCode]=useState(''),[action,setAction]=useState(''),[applied,setApplied]=useState({eventCode:'',action:''});
  const qs=new URLSearchParams();if(applied.eventCode)qs.set('eventCode',applied.eventCode);if(applied.action)qs.set('action',applied.action);
  const {data,error,loading}=useData('/admin/audit'+(qs.toString()?'?'+qs.toString():''));
  const fmt=v=>v===null||v===undefined?'—':typeof v==='object'?JSON.stringify(v):String(v);
  return <section className="panel" id="audit"><h2>Audit log</h2><Alert message={error}/>
    <form className="form-stack" onSubmit={e=>{e.preventDefault();setApplied({eventCode,action});}}><div className="form-grid">
      <Field label="Event code" value={eventCode} onChange={e=>setEventCode(e.target.value)}/>
      <Field label="Action" value={action} onChange={e=>setAction(e.target.value)}/></div>
      <button className="button outline">Filter audit log</button></form>
    {loading?<div className="loading">Loading audit log…</div>:data?.audit?.length?<div className="table-wrap"><table><thead><tr><th>Event</th><th>Action</th><th>Actor</th><th>At (PKT)</th><th>Before</th><th>After</th></tr></thead>
      <tbody>{data.audit.map(x=><tr key={x.id}><td>{x.eventCode||'—'}</td><td>{x.action}</td><td>{typeof x.actor==='object'?(x.actor?.name||x.actor?.email||fmt(x.actor)):x.actor||'—'}</td><td>{dateLabel(x.at)}</td>
      <td className="json-cell">{fmt(x.before)}</td><td className="json-cell">{fmt(x.after)}</td></tr>)}</tbody></table></div>:<Empty text="No audit entries match."/>}</section>;
}
function AdminOperations(){
  return <div className="container"><PageHeading title="Admin Operations" subtitle="Venues, payments, refunds, reports, cancellations, appeals and audit."/>
    <p className="table-actions">{[['#venues','Venues'],['#payments','Payments'],['#refunds','Refunds'],['#reports','Reports'],['#cancel-event','Cancel event'],['#appeals','Appeals'],['#audit','Audit']].map(([h,l])=><a key={h} className="button outline small" href={h}>{l}</a>)}</p>
    <AdminVenues/><AdminPayments/><AdminRefunds/><AdminReports/><AdminCancel/><AdminAppeals/><AdminAudit/></div>;
}
const scoreOf=t=>t?.scores||t||{};
function JudgeTeam({code,team,onDone}){
  const init=scoreOf(team.draft),sub=scoreOf(team.submitted);
  const [scores,setScores]=useState({design:init.design??sub.design??'',execution:init.execution??sub.execution??'',impact:init.impact??sub.impact??''}),a=useAct(onDone);
  const filled=Object.fromEntries(Object.entries(scores).filter(([,v])=>v!=='').map(([k,v])=>[k,Number(v)]));
  const complete=Object.keys(filled).length===3;
  return <div className="appeal-block"><h3>{team.teamName}</h3>
    <p>{team.qualified?'Qualified':'Not qualified'}{team.reason?' — '+team.reason:''}{team.submitted?' · Submitted':team.draft?' · Draft saved':''}
    {team.versions?.length?' · Versions: '+(Array.isArray(team.versions)?team.versions.map(v=>typeof v==='object'?(v.version??JSON.stringify(v)):v).join(', '):team.versions):''}</p>
    <Alert message={a.error}/><Alert message={a.message} type="success"/>
    <div className="form-grid score-grid">{['design','execution','impact'].map(k=><Field key={k} label={k[0].toUpperCase()+k.slice(1)+' score'} type="number" step="any" min="0" value={scores[k]} onChange={e=>setScores({...scores,[k]:e.target.value})}/>)}</div>
    <div className="table-actions"><button className="button outline" disabled={a.busy||!Object.keys(filled).length} onClick={()=>a.act(()=>apiFull('/judge/competitions/'+encodeURIComponent(code)+'/draft',{method:'POST',body:{entryId:team.entryId,scores:filled}}),'Draft saved.')}>Save draft</button>
    <button className="button primary" disabled={a.busy||!complete} onClick={()=>a.act(()=>apiFull('/judge/competitions/'+encodeURIComponent(code)+'/submit',{method:'POST',body:{entryId:team.entryId,scores:filled}}),'Evaluation submitted.')}>Submit evaluation</button></div>
    {!complete&&<p className="muted">All three criterion scores are required to submit; partial scores can be saved as a draft.</p>}</div>;
}
function JudgeEvaluations(){
  const {user}=useAuth(),[refresh,setRefresh]=useState(0),{data,error,loading}=useData('/judge/competitions',refresh);
  if(loading)return <Loading/>;
  return <div className="container"><PageHeading title="Evaluations" subtitle="Score the teams in your assigned competitions."/><Alert message={error}/>
    <section className="panel"><h2>Account identity</h2><Identity user={user}/></section>
    {data&&(!data.competitions?.length?<Empty text="No competitions assigned to you yet."/>:data.competitions.map(c=><section className="panel" key={c.event?.code||c.event?.id}>
      <h2>{c.event?.code} · {c.event?.title}</h2><p>Allocation: {allocLabel(c.allocation||c.event?.allocation)}</p>
      {c.teams?.length?c.teams.map(t=><JudgeTeam key={t.entryId+'-'+(Array.isArray(t.versions)?t.versions.length:0)+'-'+(t.submitted?'submitted':'open')} code={c.event.code} team={t} onDone={()=>setRefresh(x=>x+1)}/>):<Empty text="No teams in this competition yet."/>}
    </section>))}</div>;
}

function App(){return <AuthProvider><Shell><Routes>
  <Route path="/" element={<Home/>}/><Route path="/events" element={<Events/>}/><Route path="/events/:code" element={<EventDetails/>}/><Route path="/signin" element={<AuthForm key="sign-in"/>}/><Route path="/register" element={<AuthForm key="register" register/>}/>
  <Route path="/participant" element={<Protected role="participant"><Participant/></Protected>}/><Route path="/profile" element={<Protected role="participant"><Profile/></Protected>}/>
  <Route path="/my-entries" element={<Protected role="participant"><MyEntries/></Protected>}/><Route path="/my-teams" element={<Protected role="participant"><MyTeams/></Protected>}/>
  <Route path="/invitations" element={<Protected role="participant"><Invitations/></Protected>}/><Route path="/notices" element={<Protected role="participant"><Notices/></Protected>}/>
  <Route path="/organizer" element={<Protected role="organizer"><Organizer/></Protected>}/><Route path="/manage-events" element={<Protected role="organizer"><ManageEvents/></Protected>}/><Route path="/manage-events/:id/entries" element={<Protected role="organizer"><OrganizerEntries/></Protected>}/>
  <Route path="/admin" element={<Protected role="admin"><Admin/></Protected>}/><Route path="/users" element={<Protected role="admin"><Users/></Protected>}/>
  <Route path="/program" element={<Program/>}/><Route path="/results" element={<Results/>}/>
  <Route path="/my-schedule" element={<Protected role="participant"><MySchedule/></Protected>}/><Route path="/statements" element={<Protected role="participant"><Statements/></Protected>}/><Route path="/appeals" element={<Protected role="participant"><MyAppeals/></Protected>}/>
  <Route path="/schedule" element={<Protected role="organizer"><OrganizerScheduleList/></Protected>}/><Route path="/schedule/:id" element={<Protected role="organizer"><OrganizerSchedule/></Protected>}/>
  <Route path="/admin-operations" element={<Protected role="admin"><AdminOperations/></Protected>}/>
  <Route path="/evaluations" element={<Protected role="judge"><JudgeEvaluations/></Protected>}/><Route path="/judge" element={<Navigate to="/evaluations" replace/>}/>
  <Route path="*" element={<div className="container"><PageHeading title="Page not found"/><Link to="/" className="button primary">Home</Link></div>}/>
</Routes></Shell></AuthProvider>}
createRoot(document.getElementById('root')).render(<BrowserRouter><App/></BrowserRouter>);
