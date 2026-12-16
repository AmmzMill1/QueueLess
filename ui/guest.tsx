'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {ActionButton,api,DayTime,Fresh,label,Notice,PendingWrite,Picker,PriceSummary,editMenu,useCommand,useSnapshot,useText,type SalonView,type Snapshot,type Service} from './shared';
import type {Catalog} from '../lib/catalog';
import {GuestMenu} from './menu';
type Join=SalonView&Catalog&{configured:boolean}&{blocked:string|null;services:Service[]};
type Private=SalonView&{ticket:{id:string;code:string;stage:string;version:number;deadline:string|null;services:Service[]};busyChairsAhead:number;ahead:number;eta:number[]|null;services:Service[]};
export function GuestJoin({slug,remote,menu}:{slug:string;remote:boolean;menu:boolean}){
 const t=useText();
 const base='/api/salons/'+encodeURIComponent(slug);
 const snapshot=useSnapshot<Join>(base+'/join?entry='+(remote?'remote':'qr'));
 const path='/join/'+encodeURIComponent(slug)+(remote?'/remote':'');
 const draftKey='ql:draft:'+path;
 const [draft,setDraft]=useState<Service[]>([]);
 const selected=draft.map(s=>s.id);
 useEffect(()=>{try{const saved=JSON.parse(sessionStorage.getItem(draftKey)??'[]');if(Array.isArray(saved))queueMicrotask(()=>setDraft(saved))}catch{}},[draftKey]);
 const setSelected=(ids:string[])=>{
   const next=ids.map(id=>snapshot.data?.services.find(s=>s.id===id)??draft.find(s=>s.id===id)).filter((s):s is Service=>!!s);
   sessionStorage.setItem(draftKey,JSON.stringify(next));setDraft(next);
 };
 const [recover,setRecover]=useState('');
 const command=useCommand(snapshot.refresh);
 const data=snapshot.data;
 useEffect(()=>{
   const saved=localStorage.getItem('ql:salon:'+slug);
   if(saved&&/^\/ticket\/[0-9a-f-]{36}$/i.test(saved))queueMicrotask(()=>setRecover(saved));
 },[slug]);
 const chosen=data?.services.filter(service=>selected.includes(service.id))??[];
 const missing=draft.filter(s=>data&&!data.services.some(v=>v.id===s.id));
 return <main id="main-content" tabIndex={-1} className={'guest stack join-screen screen-enter'+(menu?' full-menu':' popular-join')}>
 <section className="card hero join-intro" data-open={!!data&&!data.blocked}>
   <h1>{data?(menu?t(data.name,data.name_hi):t(
     `Welcome to ${slug==='demo'&&data.name==='Demo salon'?'Demo Salon':data.name}`,
     `${data.name_hi} में आपका स्वागत है`
   )):t('Join the queue','कतार में जुड़ें')}</h1>
   <p className="intake">{data?(data.blocked?label(data.blocked,t):t('Accepting customers','ग्राहक जुड़ सकते हैं')):t('Checking availability…','उपलब्धता देख रहे हैं…')}</p>
   {remote&&<p>{t('Allow time to get here before your turn.','अपनी बारी से पहले यहाँ पहुँचने का समय रखें।')}</p>}
 </section>
 <Notice code={(snapshot.error!=='offline'||!data?snapshot.error:'')||command.error}/><PendingWrite command={command}/>
 {data?(data.blocked?
   <div className="card page-state stack"><button className="secondary" onClick={snapshot.refresh}>{t('Check availability','उपलब्धता जाँचें')}</button></div>:
   <form className="form join-form" onSubmit={async e=>{
     e.preventDefault();
     if(menu||command.busy||!chosen.length||missing.length)return;
     await command.run<{id:string;tracking:string}>(base+'/tickets','POST',{channel:remote?'remote':'qr',services:chosen.map(service=>service.id).toSorted()},result=>{
       sessionStorage.removeItem(draftKey);
       const path='/ticket/'+result.id;
       localStorage.setItem('ql:salon:'+slug,path);
       localStorage.setItem('ql:last-ticket',path);
       localStorage.setItem('ql:link:'+result.id,result.tracking);
       location.assign(location.origin+path+'#'+result.tracking);
     });
   }}>
     <GuestMenu {...data} key={menu?'menu':'popular'} menu={menu} path={path} selected={selected} setSelected={setSelected} disabled={command.busy||command.canRetry}/>
     {missing.map(s=><p role="alert" key={s.id}>{t(s.name,s.name_hi)} · {t('Unavailable','अनुपलब्ध')} <button type="button" onClick={()=>setSelected(selected.filter(id=>id!==s.id))}>{t('Remove','हटाएँ')}</button></p>)}
     <div className="join-dock">
       <div aria-live="polite">
         {chosen.length?<details className="review-list"><summary>{t('Your selection','आपकी चुनी हुई सेवाएँ')+' ('+chosen.length+')'}</summary>
         {!!chosen.length&&<ul className="selection-list">{chosen.map(service=>
           <li key={service.id}>{t(service.name,service.name_hi)} <button type="button" className="remove-service" aria-label={t('Remove ','हटाएँ ')+t(service.name,service.name_hi)} disabled={command.busy||command.canRetry} onClick={()=>setSelected(selected.filter(id=>id!==service.id))}>×</button></li>
         )}</ul>}</details>:<strong>{t('Choose a service to join','जुड़ने के लिए कोई सेवा चुनें')}</strong>}
         <PriceSummary services={chosen}/>
       </div>
       {menu?<Link className="button" href={path}>{t('Review selection','चुनी सेवाएँ देखें')}</Link>:<ActionButton disabled={!chosen.length||!!missing.length||command.canRetry} pending={command.busy} pendingText={t('Joining…','जुड़ रहे हैं…')}>{t('Join queue','कतार में जुड़ें')}</ActionButton>}
     </div>
   </form>):
   <div className="card page-state stack">{snapshot.error?
     <button className="secondary" onClick={snapshot.refresh}>{t('Retry','फिर कोशिश करें')}</button>:
     <><p role="status" className="muted">{t('Loading services…','सेवाएँ लोड हो रही हैं…')}</p><LoadingLines/></>}</div>}
 <footer className="join-aux">
   {recover&&<a href={recover}>{t('Reopen my ticket','मेरा टिकट खोलें')}</a>}
   {data&&snapshot.stale&&<Fresh {...snapshot} timezone={data.timezone}/>}
 </footer>
 </main>;
}
function LoadingLines(){return <div className="loading-lines" aria-hidden="true"><i/><i/><i/></div>}
function useCredential(url:string,body:(secret:string)=>unknown,onAccepted?:(secret:string)=>void){
 const params=useRef({url,body,onAccepted});
 const [ready,setReady]=useState(false),[error,setError]=useState('');
 const attempt=async()=>{
   const config=params.current;
   const ticketId=location.pathname.startsWith('/ticket/')?location.pathname.split('/').at(-1):null;
   const token=location.hash.slice(1)||(ticketId?localStorage.getItem('ql:link:'+ticketId):null);
   if(!token){setReady(true);return}
   try{
     await api(config.url,'POST',config.body(token));
     config.onAccepted?.(token);
     history.replaceState(null,'',location.pathname+location.search);
     setReady(true);setError('');
   }catch(error){setError(error instanceof Error?error.message:'access_denied')}
 };
 useEffect(()=>{const start=setTimeout(()=>void attempt(),0);return ()=>clearTimeout(start)},[]);
 return {ready,error,attempt};
}
export function GuestTicket({id}:{id:string}){
 const t=useText();
 const url='/api/tickets/'+encodeURIComponent(id);
 const credential=useCredential('/api/ticket-access',secret=>({id,secret}),secret=>{localStorage.setItem('ql:link:'+id,secret);localStorage.setItem('ql:last-ticket','/ticket/'+id)});
 const snapshot=useSnapshot<Private>(credential.ready?url:null);
 const data=snapshot.data;
 const command=useCommand(snapshot.refresh);
 const [editing,setEditing]=useState(false),[selected,setSelected]=useState<string[]>([]),[copied,setCopied]=useState(false),[cancel,setCancel]=useState(false);
 const [guestAction,setGuestAction]=useState<'services'|'cancel'|null>(null);
 const [servicesSaved,setServicesSaved]=useState(false);
 const editButton=useRef<HTMLButtonElement>(null),cancelButton=useRef<HTMLButtonElement>(null);
 const ticket=data?.ticket;
 const now=data?(+new Date(data.generated)+Math.max(0,snapshot.clock-snapshot.last)):0;
 const expired=ticket?.deadline && now>=+new Date(ticket.deadline);
 const privateError=credential.error||snapshot.error;
 return <main id="main-content" tabIndex={-1} className="guest stack ticket-screen screen-enter">
 {!data||!ticket?<section className="card page-state stack">
   <Notice code={privateError}/>
   {privateError?<button className="secondary" onClick={()=>credential.ready?snapshot.refresh():void credential.attempt()}>{t('Retry','फिर कोशिश करें')}</button>:
     <><p role="status">{t('Opening ticket…','टिकट खुल रहा है…')}</p><LoadingLines/></>}
   <Link href="/">{t('Home','मुखपृष्ठ')}</Link>
 </section>:<>
 <section className="ticket-paper">
   <header className="ticket-head">
     <div className="row between"><p className="ticket-salon">{t(data.name,data.name_hi)}</p><span className="stub-lines" aria-hidden="true"/></div>
     <div className="ticket-heading">
       <div><p className="eyebrow">{t("Your token","आपका टोकन")}</p><h1 className="token">{ticket.code}</h1></div>
       {ticket.stage==='waiting'&&<p className="ticket-status">{t('Keep this token handy','यह टोकन अपने पास रखें')}</p>}
     </div>
   </header>
   <div className="ticket-seam" aria-hidden="true"/>
   <div className={'ticket-readout'+(ticket.stage==='called'?(expired?' is-expired':' is-called'):'')}>
     {ticket.stage==='waiting'?<>
       <h2>{t('Estimated wait','अनुमानित प्रतीक्षा')}</h2>
       <div className="wait-metrics">
         {data.eta?<p className="wait-value">{data.eta.join('–')}<span className="wait-unit"> {t('min','मिनट')}</span></p>:
           <p className="muted">{t('Wait estimate unavailable','प्रतीक्षा का अनुमान उपलब्ध नहीं')}</p>}
         <p className="wait-ahead">{data.busyChairsAhead===1?t('You’re next. Your barber is finishing another visit.','आपकी बारी अगली है। आपके बार्बर अभी दूसरे ग्राहक की सेवा पूरी कर रहे हैं।'):data.busyChairsAhead>1?t('You’re next. The barbers who can serve you are busy.','आपकी बारी अगली है। आपकी सेवाएँ देने वाले बार्बर अभी व्यस्त हैं।'):data.ahead===0?t('No one ahead of you','आपसे आगे कोई नहीं है'):t(`${data.ahead} ahead of you`,`आपसे आगे ${data.ahead}`)}</p>
       </div>
     </>:ticket.stage==='called'?<div className="stack" role="alert">
       <h2>{expired?t('Missed your call?','क्या आपका बुलावा छूट गया?'):t('You’re up.','आपकी बारी है।')}</h2>
       <p>{expired?t(`Ask at the counter about token ${ticket.code}.`,`काउंटर पर टोकन ${ticket.code} के बारे में पूछें।`):
         t(`Show ${ticket.code} at the counter.`,`काउंटर पर जाएँ और टोकन ${ticket.code} दिखाएँ।`)}</p>
       {ticket.deadline&&!expired&&<p>{t('Please check in by','इस समय तक काउंटर पर पहुँचें')} <DayTime date={ticket.deadline} timezone={data.timezone}/></p>}
     </div>:<div>
       <h2>{label(ticket.stage,t)}</h2>
       {ticket.stage==='in_service'&&<p>{t('Staff have checked you in for service.','स्टाफ ने आपकी सेवा शुरू कर दी है।')}</p>}
       {ticket.stage==='completed'&&<p>{t('Thanks for visiting!','आने के लिए धन्यवाद!')}</p>}
     </div>}
   </div>
 </section>
 <Fresh {...snapshot} timezone={data.timezone}/>
 <Notice code={(privateError!=='offline'?privateError:'')||command.error}/><PendingWrite command={command}/>
 <section className="card stack ticket-services">
 <div className="row between"><h2>{t('Your services','आपकी सेवाएँ')}</h2>
 {ticket.stage==='waiting'&&!editing&&<button ref={editButton} className="text-action" onClick={()=>{setServicesSaved(false);setSelected(ticket.services.map(s=>s.id));setEditing(true)}}>{t('Change services','सेवाएँ बदलें')}</button>}</div>
 <PriceSummary services={ticket.services} itemized/>
 {servicesSaved&&ticket.stage==='waiting'&&<p className="small muted" role="status">{t('Services updated. You kept your place in line.','सेवाएँ बदल गईं। कतार में आपकी जगह वही है।')}</p>}
 {ticket.stage==='waiting'&&editing&&<form className="form" onSubmit={e=>{
   e.preventDefault();
   if(command.busy||!selected.length)return;
   setGuestAction('services');
   void command.run(url+'/services','PATCH',{services:selected,version:ticket.version},()=>{
     setEditing(false);setServicesSaved(true);requestAnimationFrame(()=>editButton.current?.focus({preventScroll:true}));
   });
 }}>
 <p>{t('Your queue position is kept.','कतार में आपकी जगह बनी रहेगी।')}</p>
 <Picker services={editMenu(data.services,ticket.services)} selected={selected} setSelected={setSelected} disabled={command.busy||command.canRetry}/>
 <PriceSummary services={editMenu(data.services,ticket.services).filter(s=>selected.includes(s.id))} revised/>
 <div className="row">
   <ActionButton disabled={!selected.length||command.canRetry} pending={command.busy&&guestAction==='services'} pendingText={t('Saving…','सेव हो रहा है…')}>{t('Save services','सेवाएँ सहेजें')}</ActionButton>
   <button className="secondary" disabled={command.busy} type="button" onClick={()=>{setEditing(false);requestAnimationFrame(()=>editButton.current?.focus({preventScroll:true}))}}>{t('Back','वापस')}</button>
 </div></form>}
 </section>
 <div className="row ticket-actions">
 {['waiting','called','in_service'].includes(ticket.stage)&&<button className="text-action" onClick={async()=>{
   const key=localStorage.getItem('ql:link:'+id);
   if(key){try{await navigator.clipboard.writeText(location.origin+'/ticket/'+id+'#'+key);setCopied(true)}catch{setCopied(false)}}
 }}>{copied?t('Ticket link copied','टिकट लिंक कॉपी हुआ'):t('Save ticket link','टिकट लिंक सहेजें')}</button>}
 {['waiting','called'].includes(ticket.stage)&&(cancel?<section className="card stack">
   <h2>{t('Cancel your ticket?','टिकट रद्द करें?')}</h2>
   <p>{t('This removes your place in the queue.','कतार में आपकी जगह हट जाएगी।')}</p>
   <div className="row">
     <ActionButton className="danger" disabled={command.canRetry} pending={command.busy&&guestAction==='cancel'} pendingText={t('Cancelling…','रद्द हो रहा है…')} onClick={()=>{
       setGuestAction('cancel');void command.run(url+'/cancel','POST',{version:ticket.version},()=>setCancel(false));
     }}>{t('Confirm cancellation','रद्द करने की पुष्टि करें')}</ActionButton>
     <button className="secondary" disabled={command.busy} onClick={()=>{setCancel(false);requestAnimationFrame(()=>cancelButton.current?.focus({preventScroll:true}))}}>{t('Keep ticket','टिकट रखें')}</button>
   </div>
 </section>:<button ref={cancelButton} className="danger" onClick={()=>setCancel(true)}>{t('Cancel ticket','टिकट रद्द करें')}</button>)}
 <a href={'/join/'+data.slug}>{['waiting','called','in_service'].includes(ticket.stage)?t('Back to salon','सैलून पर वापस'):t('Join again','फिर से कतार में जुड़ें')}</a></div></>}
 </main>;
}
type BoardView=Snapshot&{name:string;name_hi:string;called:string[];active:string[]};
export function Board({id}:{id:string}){
 const t=useText(),url='/api/board/'+encodeURIComponent(id);
 const credential=useCredential(url,key=>({key}));
 const snapshot=useSnapshot<BoardView>(credential.ready?url:null);
 const data=snapshot.data;
 return <main id="main-content" tabIndex={-1} className="board stack screen-enter">
 <Notice code={(snapshot.error!=='offline'||!data?snapshot.error:'')||credential.error}/>
 {data?<><header className="workspace-title"><h1>{t(data.name,data.name_hi)}</h1><Fresh {...snapshot} timezone={data.timezone}/></header>
 <div className="grid">{[
   {title:t('Called tokens','बुलाए गए टोकन'),tokens:data.called,called:true},
   {title:t('In service','सेवा जारी'),tokens:data.active,called:false}
 ].map(({title,tokens,called})=><section key={title} className={'card stack board-card'+(called?' is-called':'')}>
   <h2>{title}<span className="stub-lines" aria-hidden="true"/></h2>
   <div aria-live={called?'polite':'off'}>{tokens.length?<div className="board-tokens">{tokens.map(code=><p key={code} className="token board-stub">{code}</p>)}</div>:
     <p className="muted">{t('No tokens','कोई टोकन नहीं')}</p>}</div>
 </section>)}</div></>:
 <section className="card page-state stack">
   {credential.error||snapshot.error?<button className="secondary" onClick={()=>credential.ready?snapshot.refresh():void credential.attempt()}>{t('Reload display','डिस्प्ले फिर खोलें')}</button>:
     <><p role="status">{t('Opening display…','डिस्प्ले खुल रहा है…')}</p><LoadingLines/></>}
 </section>}
 </main>;
}
