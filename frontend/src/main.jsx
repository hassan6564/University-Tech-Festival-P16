import React,{createContext,useContext,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter,Routes,Route,Link,NavLink,Navigate,useNavigate,useParams,useSearchParams,useLocation} from 'react-router-dom';
import {ArrowRight,ArrowUpRight,CalendarDays,Clock3,Search,Filter,Users as UsersIcon,Menu,X,ChevronLeft,ChevronRight,LogOut,LayoutDashboard,UserRound,CalendarClock,Plus,Code2,Terminal,Layers3,ShieldCheck,Globe2,CheckCircle2,AlertCircle,Inbox,BookOpen,Edit3,Lock,MapPin,GraduationCap,Ticket,MonitorCog} from 'lucide-react';
import {api,tokenStorage,TOKEN_KEY,dateLabel,feeLabel,roleLabel} from './api';
import './styles.css';

const AuthContext=createContext(null);
const useAuth=()=>useContext(AuthContext);
const routesByRole={participant:[['/participant','Participant Dashboard'],['/profile','My Profile']],organizer:[['/organizer','Organizer Dashboard'],['/manage-events','Manage Events']],admin:[['/admin','Admin Dashboard'],['/users','Users']],judge:[]};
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
  const {user,signOut}=useAuth(),nav=useNavigate(),[menu,setMenu]=useState(false);
  const links=[['/','Home'],['/events','Events'],...(routesByRole[user?.role]||[])];
  return <header className="header"><div className="nav-wrap">
    <Link className="brand" to="/" onClick={()=>setMenu(false)}><div className="brand-icon"><Terminal size={23}/></div><span>TECH<span className="brand-accent">FEST</span><small>UNIVERSITY · P16</small></span></Link>
    <button className="menu-toggle icon-button" aria-label="Toggle navigation" onClick={()=>setMenu(v=>!v)}>{menu?<X/>:<Menu/>}</button>
    <nav className={'nav '+(menu?'nav-open':'')}>{links.map(([path,label])=><NavLink key={path} end={path==='/'} to={path} onClick={()=>setMenu(false)}>{label}</NavLink>)}
      {user?<div className="nav-account"><span className="account-chip"><UserRound size={16}/>{user.name.split(' ')[0]} · {roleLabel(user.role)}</span><button className="button small outline" onClick={async()=>{setMenu(false);try{await signOut();}catch{}nav('/');}}><LogOut size={15}/> Sign Out</button></div>:<div className="nav-account"><NavLink to="/signin" className="button small outline" onClick={()=>setMenu(false)}>Sign In</NavLink><NavLink to="/register" className="button small primary" onClick={()=>setMenu(false)}>Register <ArrowUpRight size={16}/></NavLink></div>}
    </nav>
  </div></header>;
}
function Footer(){return <footer><div className="footer-inner"><div><strong>TECHFEST</strong><p>University Technology Festival · Profile P16</p></div><span>All festival dates and times are Pakistan time (PKT).</span><Link to="/events">Explore events <ArrowRight size={14}/></Link></div></footer>}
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
function EventCard({event}){const Icon=event.format==='Workshop'?MonitorCog:Code2;return <article className="event-card"><div className="event-card-top"><div className={'event-icon '+(event.format==='Competition'?'competition':'')}><Icon size={25}/></div><Badge state={event.state}/></div><div className="event-meta"><span>{event.code}</span><i/>{event.format}</div><h3>{event.title}</h3><p className="event-desc">{event.description}</p><div className="event-card-info"><span><Ticket size={16}/>Entry fee: {feeLabel(event.fee)}</span><span><CalendarClock size={16}/>Closing time (PKT): {dateLabel(event.closesAt)}</span></div><Link className="event-link" to={'/events/'+event.code}>View event <ArrowRight size={17}/></Link></article>}
function Home(){
  const {data,error,loading}=useData('/home'),{user}=useAuth();
  if(loading)return <Loading/>;if(error)return <div className="container"><Alert message={error}/></div>;
  const {festival,deadlines}=data;
  return <>
    <section className="hero"><div className="hero-inner"><div className="hero-copy"><div className="hero-tag"><span className="live-dot"/> 3 DAYS OF INNOVATION <span className="tag-divider"/> PROFILE P16</div><h1 className="home-heading">Home</h1><h2 className="hero-title">{festival.title}<span className="hero-period">.</span></h2><p>Explore new ideas, build remarkable things, and connect with the next generation of technology innovators.</p><div className="hero-actions"><Link className="button lime" to="/events">Browse Events <ArrowRight size={18}/></Link><Link className="button hero-outline" to="/register">Register</Link><Link className="hero-login" to="/signin">Sign In <ArrowUpRight size={16}/></Link>{user&&user.role!=='judge'&&<Link className="button hero-outline" to={destination(user.role)}>My Dashboard</Link>}{user?.role==='judge'&&<a className="button hero-outline" href="#account-identity">Account identity</a>}</div></div><div className="hero-art" aria-hidden="true"><div className="orbit orbit-1"/><div className="orbit orbit-2"/><div className="orbit orbit-3"/><div className="art-card art-a"><Code2 size={42}/></div><div className="art-card art-b"><Layers3 size={33}/></div><div className="art-card art-c"><Globe2 size={35}/></div><div className="art-center"><Terminal size={76} strokeWidth={1.6}/></div><div className="art-dot d1"/><div className="art-dot d2"/><div className="art-dot d3"/></div></div>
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
function EventDetails(){
  const {code}=useParams(),{data:event,error,loading}=useData('/events/'+encodeURIComponent(code));
  if(loading)return <Loading/>;
  return <div className="container"><Link to="/events" className="back-link"><ChevronLeft size={17}/> Back to Events</Link><PageHeading title="Event Details"/>
    <Alert message={error}/>{event&&<><div className="details-hero"><div className="event-icon large"><Code2 size={34}/></div><div><div className="event-meta">{event.code} · {event.format}</div><h2>{event.title}</h2><p>Organized by {event.organizer}</p></div><Badge state={event.state}/></div>
      <div className="two-col details-grid"><section className="panel"><h2>About this event</h2><p className="long-copy">{event.description}</p><h3>Organizer</h3><p>{event.organizer}</p></section><section className="panel"><h2>Event information</h2><dl className="data-list">{[['Event code',event.code],['Format',event.format],['Capacity',event.capacity+' '+(event.format==='Workshop'?'attendees':'teams')],['Entry fee',feeLabel(event.fee)],['Opening time (PKT)',dateLabel(event.opensAt)],['Closing time (PKT)',dateLabel(event.closesAt)],['Registration state',event.state]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section></div></>}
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
  return <div className="container"><PageHeading title="Participant Dashboard" subtitle={data?'Welcome, '+data.user.name+'. Browse open events and manage your account.':''} action={<Link className="button outline" to="/profile"><UserRound size={17}/> My Profile</Link>}/><Alert message={error}/>{data&&<><FestivalClock festival={data.festival}/><div className="two-col"><section className="panel"><h2>Personal details</h2><Identity user={data.user}/></section><section className="panel highlight-panel"><Ticket size={34}/><strong>{data.events.length}</strong><h3>Open events</h3><p>Explore registration windows that are open at the stored festival clock.</p><Link className="button primary" to="/events?state=Open">Browse open events</Link></section></div><div className="section-top spaced"><h2>Open events</h2></div>{data.events.length?<div className="event-grid">{data.events.map(e=><EventCard key={e.id} event={e}/>)}</div>:<Empty text="No open events at the moment."/>}</>}</div>;
}
function Profile(){
  const {user,setUser}=useAuth(),[name,setName]=useState(user.name),[university,setUniversity]=useState(user.university),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function submit(e){e.preventDefault();setError('');setMessage('');setBusy(true);try{const updated=await api('/participant/profile',{method:'PATCH',body:{name,university}});setUser(updated);setMessage('Profile saved.');}catch(err){setError(err.message);}finally{setBusy(false);}}
  return <div className="container narrow"><PageHeading title="My Profile" subtitle="Update your personal information."/><section className="panel"><Alert message={error}/><Alert message={message} type="success"/><form onSubmit={submit} className="form-stack"><Field label="Name" value={name} onChange={e=>setName(e.target.value)} required/><Field label="Email" value={user.email} disabled/><Field label="University" value={university} onChange={e=>setUniversity(e.target.value)} required/><Field label="Academic Division" value={user.division} disabled/><p className="muted"><Lock size={15}/> Email and academic division are read-only.</p><button disabled={busy} className="button primary">{busy?'Saving…':'Save'}</button></form></section></div>;
}
function EventTable({events,actions=false,onEdit,onAction,busy=false}){
  return events.length?<div className="table-wrap"><table><thead><tr><th>Event code / title</th><th>Format</th><th>Fee</th><th>Closing time (PKT)</th><th>State</th>{actions&&<th>Actions</th>}</tr></thead><tbody>{events.map(e=><tr key={e.id}><td><Link to={'/events/'+e.code} className="table-code">{e.code}</Link><strong className="table-title">{e.title}</strong>{!actions&&<small>{e.organizer}</small>}</td><td>{e.format}</td><td className="nowrap">{feeLabel(e.fee)}</td><td>{dateLabel(e.closesAt)}</td><td><Badge state={e.state}/></td>{actions&&<td><div className="table-actions"><button className="button outline small" disabled={busy} onClick={()=>onEdit(e)}><Edit3 size={14}/> Edit</button><button className={'button small '+(e.published?'outline':'primary')} disabled={busy} onClick={()=>onAction(e,e.published?'unpublish':'publish')}>{e.published?'Unpublish':'Publish'}</button></div></td>}</tr>)}</tbody></table></div>:<Empty text="No events found."/>;
}
function Organizer(){
  const {data,error,loading}=useData('/organizer/dashboard');
  if(loading)return <Loading/>;
  return <div className="container"><PageHeading title="Organizer Dashboard" subtitle="Monitor your event program and registration states." action={<Link className="button primary" to="/manage-events"><CalendarDays size={18}/> Manage Events</Link>}/><Alert message={error}/>{data&&<><FestivalClock festival={data.festival}/><Stats values={data.counts}/><section className="panel"><div className="section-top"><h2>Your events</h2><Link to="/manage-events" className="text-button">Manage Events <ArrowRight size={16}/></Link></div><EventTable events={data.events}/></section></>}</div>;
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
  return <div className="container"><PageHeading title="Admin Dashboard" subtitle="Configure the festival, advance its clock and monitor all accounts and events." action={<Link className="button primary" to="/users"><UsersIcon size={18}/> Users</Link>}/><Alert message={error}/>{data&&<><FestivalClock festival={data.festival}/><div className="section-top spaced"><h2>Account totals</h2></div><Stats values={Object.fromEntries(Object.entries(data.roleCounts).map(([k,v])=>[roleLabel(k),v]))}/><div className="section-top spaced"><h2>Festival-wide event totals</h2></div><Stats values={data.counts}/><AdminSettings festival={data.festival} onChange={()=>setRefresh(x=>x+1)}/><section className="panel"><h2>All festival events</h2><EventTable events={data.events}/></section></>}</div>;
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
function App(){return <AuthProvider><Shell><Routes>
  <Route path="/" element={<Home/>}/><Route path="/events" element={<Events/>}/><Route path="/events/:code" element={<EventDetails/>}/><Route path="/signin" element={<AuthForm key="sign-in"/>}/><Route path="/register" element={<AuthForm key="register" register/>}/>
  <Route path="/participant" element={<Protected role="participant"><Participant/></Protected>}/><Route path="/profile" element={<Protected role="participant"><Profile/></Protected>}/>
  <Route path="/organizer" element={<Protected role="organizer"><Organizer/></Protected>}/><Route path="/manage-events" element={<Protected role="organizer"><ManageEvents/></Protected>}/>
  <Route path="/admin" element={<Protected role="admin"><Admin/></Protected>}/><Route path="/users" element={<Protected role="admin"><Users/></Protected>}/><Route path="/judge" element={<Navigate to="/" replace/>}/>
  <Route path="*" element={<div className="container"><PageHeading title="Page not found"/><Link to="/" className="button primary">Home</Link></div>}/>
</Routes></Shell></AuthProvider>}
createRoot(document.getElementById('root')).render(<BrowserRouter><App/></BrowserRouter>);
