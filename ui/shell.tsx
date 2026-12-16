'use client';
import {Languages,Ticket} from 'lucide-react';
import ShinyText from './react-bits/ShinyText';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {Language,api,Notice,useText} from './shared';
import {Board,GuestJoin,GuestTicket} from './guest';
import {Staff} from './staff';
import {Owner} from './owner';

type Location={id:string;slug:string;name:string;name_hi:string;role:string};
function Entry({staff}:{staff:boolean}){
 const t=useText();
 const [locations,setLocations]=useState<Location[]|null>(null);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [saved,setSaved]=useState('');
 useEffect(()=>{
   const stored=localStorage.getItem('ql:last-ticket');
   if(stored && /^\/ticket\/[0-9a-f-]{36}$/i.test(stored)) queueMicrotask(()=>setSaved(stored));
   if(staff) void api<Location[]>('/api/auth/locations').then(setLocations).catch(()=>{});
 },[staff]);
 if(!staff)return <main id="main-content" tabIndex={-1} className="guest stack screen-enter landing"><section className="card hero stack arrival"><h1>{t('Your time is yours.','आपका समय, आपके हाथ में।')}</h1><p>{t('Scan your salon’s sign to join or reopen a saved ticket.','कतार में जुड़ने के लिए सैलून का क्यूआर स्कैन करें या सहेजा टिकट खोलें।')}</p>{saved&&<a className="button" href={saved}>{t('Reopen my ticket','मेरा टिकट खोलें')}</a>}</section><Link href="/owner">{t('Owner sign-in','मालिक साइन इन')}</Link></main>;
 return <main id="main-content" tabIndex={-1} className="guest stack screen-enter owner-entry"><h1>{locations?t('Your salons','आपके सैलून'):t('Owner sign-in','मालिक साइन इन')}</h1><Notice code={error}/>
 {locations?<section className="card stack"><h2>{t('Choose a location','स्थान चुनें')}</h2>{locations.map(s=><Link className="button secondary" key={s.id} href={'/owner/'+s.id}>{t(s.name,s.name_hi)}</Link>)}
 {!locations.length&&<p>{t('No active salon membership.','सैलून की कोई सक्रिय सदस्यता नहीं है।')}</p>}
 <button className="secondary" onClick={async()=>{await api('/api/auth/logout','POST');setLocations(null)}}>{t('Sign out','साइन आउट')}</button></section>:
 <form className="card form" onSubmit={async e=>{
   e.preventDefault();setBusy(true);setError('');
   const fields=new FormData(e.currentTarget);
   try{await api('/api/auth/login','POST',Object.fromEntries(fields));setLocations(await api('/api/auth/locations'))}
   catch(error){setError(error instanceof Error?error.message:'sign_in_failed')}
   finally{setBusy(false)}
 }}>
 <label className="field">{t('Email','ईमेल')}<input name="email" type="email" autoComplete="username" required /></label>
 <label className="field">{t('Password','पासवर्ड')}<input name="password" type="password" autoComplete="current-password" required /></label>
 <button disabled={busy}>{busy?t('Signing in…','साइन इन हो रहा है…'):t('Sign in','साइन इन')}</button></form>}</main>;
}
export function Shell({segments}:{segments:string[]}){
 const [hi,setHi]=useState(false);
 useEffect(()=>{
   queueMicrotask(()=>setHi(localStorage.getItem('ql:language')==='hi'));
   if(process.env.NODE_ENV==='production' && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(()=>{});
 },[]);
 useEffect(()=>{document.documentElement.lang=hi?'hi':'en'},[hi]);
 const [page,id,tab]=segments;
 return <Language.Provider value={hi}>
 <a className="skip-link" href="#main-content" onClick={event=>{event.preventDefault();document.getElementById('main-content')?.focus()}}>{hi?'मुख्य सामग्री पर जाएँ':'Skip to main content'}</a>
 <header className="site-head"><div className="head-inner"><Link className="brand" href="/"><Ticket aria-hidden size={32}/><ShinyText text="QueueLess" trigger="hover" speed={0.65} color="#271e1a" shineColor="#aa583f"/></Link>
 <button className="secondary language-toggle" type="button" lang={hi?'en':'hi'} onClick={()=>{localStorage.setItem('ql:language',hi?'en':'hi');setHi(!hi)}}><Languages aria-hidden size={18}/>{hi?'English':'हिन्दी'}</button></div></header>
 {page==='join'&&id?<GuestJoin key={id+':'+(tab==='remote')} slug={id} remote={tab==='remote'} menu={segments.includes('menu')}/>:page==='ticket'&&id?<GuestTicket id={id}/>:page==='board'&&id?<Board id={id}/>:page==='owner'&&id?(tab?<Owner id={id} tab={tab}/>:<Staff id={id}/>):<Entry staff={page==='owner'||page==='staff'}/>}
 </Language.Provider>;
}
