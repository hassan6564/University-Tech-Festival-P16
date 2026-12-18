export const TOKEN_KEY='p16_session';
export const session={get:()=>localStorage.getItem(TOKEN_KEY),set:t=>localStorage.setItem(TOKEN_KEY,t),clear:()=>localStorage.removeItem(TOKEN_KEY)};
export async function api(path, options={}){
  const token=session.get();
  const res=await fetch('/api'+path,{...options,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...options.headers},body:options.body===undefined?undefined:JSON.stringify(options.body)});
  let data;try{data=await res.json();}catch{throw new Error('Cannot reach the server. Check that the backend is running.');}
  if(!res.ok){const err=new Error(data.message||'Request failed.');err.status=res.status;throw err;}
  return data;
}
export const dateLabel=value=>value?new Intl.DateTimeFormat('en-PK',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Karachi',...(value.includes('T')?{hour:'numeric',minute:'2-digit',hour12:true}:{})}).format(new Date(value.includes('T')?value+'+05:00':value+'T00:00+05:00')):'—';
export const feeLabel=fee=>'PKR '+Number(fee).toLocaleString('en-PK');
export const roleLabel=role=>role==='admin'?'Administrator':role?role[0].toUpperCase()+role.slice(1):'';
