'use client';
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ComponentProps,type ReactNode} from 'react';
import {createClient} from '@supabase/supabase-js';
import type {Service,Ticket,Chair} from '../lib/eta';
export type {Service,Ticket,Chair};
export type Live={topic:string;token:string;url:string;key:string};
export type Snapshot={revision:string;generated:string;live?:Live|null;timezone:string};
export type SalonView=Snapshot&{id:string;slug:string;name:string;name_hi:string};
export const Language=createContext(false);
export const useText=()=> {
 const hi=useContext(Language);
 return (en:string,hindi:string)=>hi?hindi:en;
};
const translations:Record<string,[string,string]>={
 waiting:['Waiting','प्रतीक्षा में'],called:['Called','बुलाया गया'],in_service:['In service','सेवा जारी'],completed:['Completed','पूरा हुआ'],
 cancelled:['Cancelled','रद्द'],no_show:['No-show','अनुपस्थित'],voided:['Voided','अमान्य'],available:['Available','उपलब्ध'],break:['On break','ब्रेक पर'],
 off:['Off duty','ड्यूटी पर नहीं'],busy:['Busy','व्यस्त'],qr:['QR guest','क्यूआर अतिथि'],remote:['Remote','दूर से'], 'walk-in':['Walk-in','सीधे आए'],
 owner:['Owner','मालिक'],operator:['Operator','संचालक'],barber:['Barber','बार्बर'],
 paused:['Joining is paused.','कतार में जुड़ना रुका है।'],closed:['The salon is closed.','सैलून बंद है।'],
 unstaffed:['No barber is on duty.','कोई बार्बर ड्यूटी पर नहीं है।'],remote_disabled:['Remote joining is disabled.','दूर से जुड़ना बंद है।'],
 capacity:['The queue is full.','कतार भरी है।'],remote_capacity:['Remote queue capacity has been reached.','दूर से जुड़ने की सीमा पूरी है।'],
 sign_in_required:['Sign in to continue.','आगे बढ़ने के लिए साइन इन करें।'],sign_in_failed:['Check your email and password.','ईमेल और पासवर्ड जाँचें।'],
 access_denied:['Access denied. Reopen your saved link or contact the salon.','पहुँच नहीं मिली। सहेजा लिंक खोलें या सैलून से संपर्क करें।'],
 salon_not_found:['Salon link unavailable. Ask the salon for its current link.','सैलून लिंक उपलब्ध नहीं है। सैलून से नया लिंक माँगें।'],
 ticket_not_found:['Ticket unavailable.','टिकट उपलब्ध नहीं है।'], stale_version:['The ticket changed. Review the refreshed details.','टिकट बदल गया। नई जानकारी देखें।'],
 unknown_outcome:['Update unconfirmed. Retry the same action when connected.','बदलाव की पुष्टि नहीं हुई। कनेक्शन मिलने पर वही कार्रवाई दोहराएँ।'],
 offline:['Could not refresh.','अपडेट नहीं मिला।'],rate_limit:['Too many requests. Try again shortly.','बहुत ज़्यादा अनुरोध। थोड़ी देर बाद कोशिश करें।'],
 invalid_input:['Check the entered details.','भरी हुई जानकारी जाँचें।'],
 service_unavailable:['A selected service is unavailable.','चुनी हुई सेवा उपलब्ध नहीं है।'],
 ineligible_bundle:['No eligible barber can perform this bundle.','कोई योग्य बार्बर ये सारी सेवाएँ नहीं कर सकता।'],
 would_strand_ticket:['This change would leave a ticket without a qualified barber.','इस बदलाव से एक टिकट के लिए योग्य बार्बर नहीं रहेगा।'],
 not_next_eligible:['Another ticket is next for this chair.','इस कुर्सी के लिए दूसरा टिकट पहले है।'],
 chair_unavailable:['This chair is unavailable.','यह कुर्सी उपलब्ध नहीं है।'],
 call_unavailable:['The call state changed. Refresh and check the deadline.','बुलावे की स्थिति बदली। फिर से लोड करके समय देखें।'],
 resolve_call_first:['Resolve the current call first.','पहले मौजूदा बुलावे का निपटारा करें।']
};
export function label(value:string,t:ReturnType<typeof useText>) {
 const pair=translations[value];
 return pair?t(...pair):value.replaceAll('_',' ');
}
export class ApiError extends Error {
 constructor(public status:number,public code:string){super(code)}
}
export async function api<T>(url:string,method='GET',body?:unknown,key?:string):Promise<T>{
 let response:Response;
 try {
   response=await fetch(url,{method,cache:'no-store',headers:method==='GET'?{}:{'Content-Type':'application/json',
     ...(key?{'Idempotency-Key':key}:{})},body:method==='GET'?undefined:JSON.stringify(body??{}),signal:AbortSignal.timeout(12000)});
 } catch {throw new ApiError(0,method==='GET'?'offline':'unknown_outcome')}
 let data;
 try{data=await response.json()}catch{throw new ApiError(response.status,'unknown_outcome')}
 if(!response.ok) throw new ApiError(response.status,data.error??'server_error');
 return data as T;
}
let refreshing:Promise<unknown>|null=null;
async function read<T>(url:string,staff:boolean){
 try{return await api<T>(url)}catch(error){
   if(!(error instanceof ApiError)||error.status!==401||!staff) throw error;
   refreshing??=api('/api/auth/refresh','POST').finally(()=>{refreshing=null});
   await refreshing;
   return api<T>(url);
 }
}
export function useSnapshot<T extends Snapshot>(url:string|null,staff=false){
 const [data,setData]=useState<T|null>(null);
 const [error,setError]=useState('');
 const [last,setLast]=useState(0);
 const [clock,setClock]=useState(0);
 const current=useRef<T|null>(null);
 const generation=useRef(0);
 const inFlight=useRef(false);
 const queuedRefresh=useRef(false);
 const refresh=useCallback(async function fetchSnapshot(){
   if(!url) return;
   if(inFlight.current){queuedRefresh.current=true;return}
   inFlight.current=true;
   const id=generation.current;
   try {
     const value=await read<T>(url,staff);
     if(id!==generation.current) return;
     const previous=current.current;
     if(previous && (BigInt(value.revision)<BigInt(previous.revision) ||
       (value.revision===previous.revision && +new Date(value.generated)<+new Date(previous.generated)))) return;
     current.current=value;setData(value);setError('');setLast(Date.now());setClock(Date.now());
   } catch(e) {
     if(id!==generation.current) return;
     if(e instanceof ApiError&&[401,403,404].includes(e.status)){current.current=null;setData(null)}
     setError(e instanceof ApiError?e.code:'offline');
   } finally {
     if(id===generation.current){
       inFlight.current=false;
       if(queuedRefresh.current){queuedRefresh.current=false;void fetchSnapshot()}
     }
   }
 },[url,staff]);
 useEffect(()=>{
   const cycle=++generation.current;current.current=null;inFlight.current=false;queuedRefresh.current=false;
   const first=setTimeout(()=>{setData(null);setError('');setLast(0);void refresh()},0);
   const polling=setInterval(()=>void refresh(),15000);
   const ticking=setInterval(()=>setClock(Date.now()),1000);
   const visible=()=>{if(document.visibilityState==='visible') void refresh()};
   addEventListener('online',refresh);
   document.addEventListener('visibilitychange',visible);
   return ()=>{generation.current=cycle+1;clearTimeout(first);clearInterval(polling);clearInterval(ticking);removeEventListener('online',refresh);document.removeEventListener('visibilitychange',visible)};
 },[refresh]);
 const liveRef=useRef<Live|null>(null);
 useEffect(()=>{liveRef.current=data?.live??null},[data]);
 const liveTopic=data?.live?.topic;
 const liveUrl=data?.live?.url;
 const liveKey=data?.live?.key;
 useEffect(()=>{
   if(!liveTopic||!liveUrl||!liveKey) return;
   const client=createClient(liveUrl,liveKey,{accessToken:async()=>liveRef.current?.token??null});
   const channel=client.channel(liveTopic,{config:{private:true}});
   let delay:ReturnType<typeof setTimeout>|undefined;
   channel.on('broadcast',{event:'revision'},()=>{
     clearTimeout(delay);delay=setTimeout(()=>void refresh(),100);
   }).subscribe(status=>{if(status==='SUBSCRIBED')void refresh()});
   const renew=setInterval(()=>{void client.realtime.setAuth()},20000);
   return ()=>{clearInterval(renew);clearTimeout(delay);void client.removeChannel(channel)};
 },[liveTopic,liveUrl,liveKey,refresh]);
 return {data,error,last,clock,stale:!!last&&clock-last>=45000,refresh};
}
export function useCommand(after?:()=>void){
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [canRetry,setCanRetry]=useState(false);
 const pending=useRef(false);
 const unconfirmed=useRef<{fingerprint:string;retry:()=>Promise<unknown>}|null>(null);
 const run=async function send<T>(url:string,method:string,body:unknown,onConfirmed?:(result:T)=>void){
   if(pending.current) return;
   const fingerprint='ql:pending:'+method+':'+url+':'+JSON.stringify(body);
   if(unconfirmed.current && unconfirmed.current.fingerprint!==fingerprint){
     setError('unknown_outcome');return;
   }
   pending.current=true;setBusy(true);setError('');
   try {
     const key=sessionStorage.getItem(fingerprint)??crypto.randomUUID();
     sessionStorage.setItem(fingerprint,key);
     const result=await api<T>(url,method,body,key);
     sessionStorage.removeItem(fingerprint);
     unconfirmed.current=null;setCanRetry(false);
     after?.();
     onConfirmed?.(result);
     return result;
   } catch(e){
     if(e instanceof ApiError&&e.status>=400&&e.status<500&&e.code!=='unknown_outcome'){
       sessionStorage.removeItem(fingerprint);
       unconfirmed.current=null;setCanRetry(false);
       if(e.status===409) after?.();
       setError(e.code);
     } else {
       unconfirmed.current={fingerprint,retry:()=>send(url,method,body,onConfirmed)};
       setCanRetry(true);setError('unknown_outcome');
     }
   } finally{pending.current=false;setBusy(false)}
 };
 return {run,busy,error,canRetry,retry:()=>unconfirmed.current?.retry()};
}
export function PendingWrite({command}:{command:ReturnType<typeof useCommand>}){
 const t=useText();
 return command.canRetry?<button className="secondary" disabled={command.busy} onClick={command.retry}>{t('Retry submitted action','भेजी गई कार्रवाई फिर करें')}</button>:null;
}
export function Notice({code}:{code:string}) {
 const t=useText();
 return code?<p className="error" role="alert">{label(code,t)}</p>:null;
}
export function Fresh({last,stale,refresh,timezone}:{last:number;stale:boolean;refresh:()=>void;timezone?:string}){
 const t=useText(),hi=useContext(Language);
 if(!last) return null;
 const time=new Intl.DateTimeFormat(hi?'hi-IN':'en-IN',{timeStyle:'short',timeZone:timezone}).format(last);
 return <div className={'row freshness small '+(stale?'warning':'muted')}>
   <span><span aria-live="polite">{stale?t('Updates paused','अपडेट रुके हैं'):t('Updated','अपडेट हुआ')}</span>
     {stale?t(' · Last checked at ',' · पिछली बार देखा '):' · '}
     <time dateTime={new Date(last).toISOString()}>{time}</time>
   </span>
   {stale&&<button className="secondary" onClick={refresh}>{t('Check again','फिर से देखें')}</button>}
 </div>;
}
export function ActionButton({pending=false,pendingText,children,className='',onClick,...props}:ComponentProps<'button'>&{pending?:boolean;pendingText:string}){
 return <button {...props} className={'action-button '+className} aria-label={pending?pendingText:props['aria-label']} aria-disabled={pending||undefined}
   onClick={event=>{if(pending)event.preventDefault();else onClick?.(event)}}>
   <span aria-hidden={pending||undefined}>{children}</span>
   {pending&&<span role="status">{pendingText}</span>}
 </button>;
}
const inr=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2});
export function price(line:Service,t:ReturnType<typeof useText>){
 return line.price_paise==null?t('Ask at salon','सैलून में पूछें'):inr.format(line.price_paise/100);
}
export function PriceSummary({services,itemized=false,revised=false}:{services:Service[];itemized?:boolean;revised?:boolean}){
 const t=useText();
 if(!services.length)return null;
 const partial=services.some(s=>s.price_paise==null);
 const subtotal=services.reduce((sum,s)=>sum+(s.price_paise??0),0);
 return <div className="quote">
   {itemized&&<ul>{services.map(s=><li key={s.id}><span>{t(s.name,s.name_hi)}</span><span>{price(s,t)}</span></li>)}</ul>}
   {partial&&<p className="small">{t('Ask at salon','सैलून में पूछें')}</p>}
   <p className="quote-total"><span>{partial?t('Priced services subtotal','तय कीमत वाली सेवाओं का उप-योग'):revised?t('Revised total','नया कुल'):t('Total','कुल')}</span><strong>{inr.format(subtotal/100)}</strong></p>
   {itemized&&<p className="small muted">{t('Pay at salon','सैलून में भुगतान करें')}</p>}
 </div>;
}
export function editMenu(menu:Service[],quoted:Service[]){
 return [...quoted,...menu.filter(s=>s.active&&!quoted.some(line=>line.id===s.id))];
}
export function Picker({services,selected,setSelected,legend,disabled=false,searchable=true,illustration}:{illustration?:(service:Service)=>ReactNode;searchable?:boolean;services:Service[];selected:string[];setSelected:(value:string[])=>void;legend?:string;disabled?:boolean}){
 const t=useText();
 const [query,setQuery]=useState('');
 const visible=services.filter(s=>!searchable||(s.name+' '+s.name_hi).toLowerCase().includes(query.toLowerCase().trim()));
 return <fieldset disabled={disabled}>
   <legend className={legend===''?'sr-only':''}>{legend??t('Choose services','सेवाएँ चुनें')}</legend>
   {searchable&&services.length>5&&<label className="field">{t('Find a service','सेवा खोजें')}<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>}
   {visible.map(service=><label className="pick" key={service.id}>
     {illustration?.(service)}
     <span className="pick-name">{t(service.name,service.name_hi)}</span>
     <span className="pick-duration small">{service.minutes} {t('min','मिनट')} · {price(service,t)}</span>
     <input type="checkbox" checked={selected.includes(service.id)} onChange={event=>
       setSelected(event.target.checked?[...selected,service.id]:selected.filter(id=>id!==service.id))}/>
   </label>)}
 </fieldset>;
}
export function ServiceList({services}:{services:Service[]}){
 const t=useText();
 return <p>{services.map(s=>t(s.name,s.name_hi)).join(' · ')}</p>;
}
export function DayTime({date,timezone}:{date:string;timezone:string}){
 const hi=useContext(Language);
 return <>{new Intl.DateTimeFormat(hi?'hi-IN':'en-IN',{timeStyle:'short',timeZone:timezone}).format(new Date(date))}</>;
}
