'use client';
import {useEffect,useState,type FormEvent, type ReactNode} from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import {price,Fresh,label,Notice,PendingWrite,Picker,useCommand,useSnapshot,useText,type Chair,type SalonView,type Service} from './shared';
import type {Catalog as CatalogData} from '../lib/catalog';
type Settings=CatalogData&SalonView&{chairs:Chair[];services:Service[];paused:boolean;remote:boolean;capacity:number;remote_limit:number;grace_minutes:number;hours:{weekday:number;opens:string;closes:string}[];overrides:{local_date:string;opens:string|null;closes:string|null}[]};
type Metrics=SalonView&Record<string,unknown>&{from:string;to:string;demo:boolean;recent:{id:string;version:number;code:string;excluded:boolean}[]};
type Save=(body:object,onConfirmed?:(value:{key?:string;ok?:boolean})=>void)=>Promise<unknown>;
const tabs=['services','chairs','salon','links','metrics'];
function Field({title,children}:{title:string;children:ReactNode}){
 return <label className="field">{title}{children}</label>;
}
function Submit({children,busy}:{children:ReactNode;busy:boolean}){
 const t=useText();
 return <button disabled={busy}>{busy?t('Saving…','सहेज रहे हैं…'):children}</button>;
}
function fields(event:FormEvent<HTMLFormElement>){
 event.preventDefault();return Object.fromEntries(new FormData(event.currentTarget));
}
export function Owner({id,tab}:{id:string;tab:string}){
 const t=useText(),url='/api/owner/salons/'+id+'/settings';
 const snapshot=useSnapshot<Settings>(url,true);
 const data=snapshot.data;
 const loaded=!!data;
 useEffect(()=>{
   if(loaded&&tab==='salon'&&location.hash==='#guest-intake'){
     document.getElementById('guest-intake')?.focus();
   }
 },[loaded,tab]);
 const command=useCommand(snapshot.refresh);
 const [saved,setSaved]=useState(false);
 const save:Save=async (body,onConfirmed)=>{
   setSaved(false);
   return command.run<{key?:string;ok?:boolean}>(url,'PATCH',body,result=>{
     setSaved(true);
     onConfirmed?.(result);
   });
 };
 if(!data)return <main id="main-content" tabIndex={-1} className="guest stack"><h1>{t('Owner settings','मालिक सेटिंग्स')}</h1><Notice code={snapshot.error}/><Link href={'/owner/'+id}>{t('Back to queue','कतार पर वापस')}</Link></main>;
 const names=[t('Services','सेवाएँ'),t('Barbers','बार्बर'),t('Salon settings','सैलून सेटिंग्स'),t('QR and display','क्यूआर और डिस्प्ले'),t('Metrics','आँकड़े')];
 return <main id="main-content" tabIndex={-1} className="stack owner-screen screen-enter"><header className="workspace-title"><div><p className="muted">{t(data.name,data.name_hi)}</p><h1>{tab==='metrics'?t('Past activity','पिछले दिनों की जानकारी'):t('Salon setup','सैलून की सेटिंग')}</h1></div><Link className="button secondary" href={'/owner/'+id}>{t('Back to queue','कतार पर वापस')}</Link></header>
 <nav className="row owner-nav" aria-label={t('Owner settings','मालिक सेटिंग्स')}>{tabs.map((path,i)=><a aria-current={path===tab?'page':undefined} key={path} className={'button '+(path===tab?'':'secondary')} href={'/owner/'+id+'/'+path}>{names[i]}</a>)}</nav>
 <Fresh {...snapshot} timezone={data.timezone}/><Notice code={snapshot.error||command.error}/><PendingWrite command={command}/>{saved&&<p role="status">{t('Saved','सहेजा गया')}</p>}
 {tab==='links'?<Links data={data} save={save} busy={command.busy}/>:tab==='metrics'?<Reports id={id}/>:tab==='salon'?<SalonSettings data={data} save={save} busy={command.busy}/>:tab==='chairs'?<Roster data={data} save={save} busy={command.busy}/>:<Catalog data={data} save={save} busy={command.busy}/>}
 </main>;
}
function MenuControls({data,save,busy}:{data:Settings;save:Save;busy:boolean}){
 const t=useText();
 return <>{(['category','shortcut'] as const).map(kind=>{
   const shortcut=kind==='shortcut',rows=shortcut?data.shortcuts:data.categories;
   return <details className="card stack" key={kind}><summary>{shortcut?t('Popular shortcuts','लोकप्रिय शॉर्टकट'):t('Categories','श्रेणियाँ')}</summary>
   {[...rows,null].map(row=><details key={row?.id??'new'}><summary>{row?t(row.name,row.name_hi)+' · '+row.display_order+(!row.active?' · '+t('Hidden','छिपा हुआ'):''):t('Add new','नया जोड़ें')}</summary>
   <form className="form" onSubmit={async e=>{
     const form=e.currentTarget,f=fields(e),target=String(f.target??'').split(':');
     if(await save({kind,id:row?.id,name:f.name,name_hi:f.name_hi,active:f.active==='on',display_order:Number(f.order),...(shortcut?{service_id:target[0]==='s'?target[1]:null,category_id:target[0]==='c'?target[1]:null}:{})})&&!row)form.reset();
   }}>
   <Field title={t('English name','अंग्रेज़ी नाम')}><input name="name" required defaultValue={row?.name}/></Field>
   <Field title={t('Hindi name','हिन्दी नाम')}><input name="name_hi" required defaultValue={row?.name_hi}/></Field>
   <Field title={t('Display order','दिखाने का क्रम')}><input name="order" type="number" min="0" max="100000" required defaultValue={row?.display_order??(rows.length+1)*10}/></Field>
   {shortcut&&<Field title={t('Opens or selects','श्रेणी खोलें या सेवा चुनें')}><select name="target" required defaultValue={row&&'service_id' in row&&'category_id' in row?(row.service_id?'s:'+row.service_id:'c:'+row.category_id):''}><option value="">—</option>
   {data.categories.map(c=><option value={'c:'+c.id} key={c.id}>{t('Category','श्रेणी')} · {t(c.name,c.name_hi)}</option>)}
   {data.services.map(s=><option value={'s:'+s.id} key={s.id}>{t('Service','सेवा')} · {t(s.name,s.name_hi)}</option>)}</select></Field>}
   <label><input type="checkbox" name="active" defaultChecked={row?.active??true}/> {t('Visible','दिखाएँ')}</label><Submit busy={busy}>{t('Save','सहेजें')}</Submit>
   </form></details>)}</details>})}
   <Link href={'/join/'+data.slug}>{t('Preview customer menu','ग्राहक मेन्यू देखें')}</Link></>;
}
function Catalog({data,save,busy}:{data:Settings;save:Save;busy:boolean}){
 const t=useText();
 const [query,search]=useState('');
 const [category,setCategory]=useState('');
 const matches=(s:Service)=>(!category||s.category_id===category)&&[s.name,s.name_hi].some(name=>name?.toLowerCase().includes(query.trim().toLowerCase()));
 return <section className="stack"><h2>{t('Services','सेवाएँ')}</h2><p className="muted">{t('Retiring a service preserves existing tickets and history.','सेवा बंद करने पर पुराने टिकट और रिकॉर्ड बने रहते हैं।')}</p>
 <MenuControls data={data} save={save} busy={busy}/>
 <div className="catalog-filters"><Field title={t('Find a service','सेवा खोजें')}><input type="search" value={query} onChange={e=>search(e.target.value)}/></Field>
 <Field title={t('Filter by category','श्रेणी से छाँटें')}><select value={category} onChange={e=>setCategory(e.target.value)}><option value="">{t('All categories','सभी श्रेणियाँ')}</option>{data.categories.map(c=><option key={c.id} value={c.id}>{t(c.name,c.name_hi)}</option>)}</select></Field></div>
 {!data.services.some(matches)&&<p role="status">{t('No matching services','कोई सेवा नहीं मिली')}</p>}
 <div className="settings-list">{[null,...data.services].map(s=><details key={s?.id??'new'} hidden={!!s&&!matches(s)}>
 <summary><strong>{s?t(s.name,s.name_hi):t('+ New service','+ नई सेवा')}</strong>{s&&<span>{!(s.listed??s.active)&&t('Hidden · ','छिपी हुई · ')}{s.minutes} {t('min','मिनट')} · {price(s,t)}</span>}</summary>
 <form className="form card service-fields" onSubmit={async e=>{
   const form=e.currentTarget,f=fields(e);
   if(await save({kind:'service',id:s?.id,name:f.name,name_hi:f.name_hi,category_id:f.category||null,display_order:Number(f.order),minutes:Number(f.minutes),price_paise:f.price===''?null:Math.round(Number(f.price)*100),active:f.active==='on'})&&!s)form.reset();
 }}>

 <Field title={t('English name','अंग्रेज़ी नाम')}><input name="name" required maxLength={100} defaultValue={s?.name}/></Field>
 <Field title={t('Hindi name','हिन्दी नाम')}><input name="name_hi" required maxLength={100} defaultValue={s?.name_hi}/></Field>
 <Field title={t('Category','श्रेणी')}><select name="category" defaultValue={s?.category_id??''}><option value="">{t('Other services','अन्य सेवाएँ')}</option>{data.categories.map(c=><option key={c.id} value={c.id}>{t(c.name,c.name_hi)}</option>)}</select></Field>
 <Field title={t('Display order','दिखाने का क्रम')}><input name="order" type="number" min="0" max="100000" defaultValue={s?.display_order??0}/></Field>
 <Field title={t('Configured duration (min)','निर्धारित अवधि (मिनट)')}><input name="minutes" type="number" required min={1} max={480} defaultValue={s?.minutes}/></Field>
 <Field title={t('Price in ₹ (optional)','कीमत ₹ में (वैकल्पिक)')}><input name="price" type="number" inputMode="decimal" min="0" max="21474836.47" step="0.01" placeholder={t('Ask at salon','सैलून में पूछें')} defaultValue={s?.price_paise==null?'':s.price_paise/100}/></Field>
 <label className="row"><input name="active" type="checkbox" defaultChecked={s?.listed??s?.active??true}/>{t('Available for new requests','नई माँग के लिए उपलब्ध')}</label>
 <Submit busy={busy}>{t('Save service','सेवा सहेजें')}</Submit></form></details>)}</div></section>;
}
function ChairForm({all,chair,save,busy}:{all:Service[];chair?:Chair;save:Save;busy:boolean}){
 const t=useText();
 const [skills,setSkills]=useState(chair?.skills??[]);
 return <form className="card form" onSubmit={async e=>{
   const form=e.currentTarget,f=fields(e);
   if(await save({kind:'chair',id:chair?.id,name:f.name,skills})&&!chair){form.reset();setSkills([])}
 }}><h3>{chair?.name??t('Add barber','बार्बर जोड़ें')}</h3>
 <Field title={t('Barber name','बार्बर का नाम')}><input name="name" required maxLength={100} defaultValue={chair?.name}/></Field>
 <Picker services={all} selected={skills} setSelected={setSkills} legend={t('Eligible services','योग्य सेवाएँ')}/>
 <Submit busy={busy}>{t('Save barber','बार्बर सहेजें')}</Submit></form>;
}
function Roster({data,save,busy}:{data:Settings;save:Save;busy:boolean}){
 const t=useText();
 return <section className="stack"><h2>{t('Barbers and skills','बार्बर और कौशल')}</h2><p>{t('Each ticket needs a single barber qualified for all its services.','हर टिकट की सभी सेवाओं के लिए एक योग्य बार्बर चाहिए।')}</p>
 <div className="settings-list">{[undefined,...data.chairs].map(c=><details key={c?.id??'new'}><summary><strong>{c?.name??t('+ Add barber','+ बार्बर जोड़ें')}</strong>{c&&<span>{c.skills.length} {t('services','सेवाएँ')}</span>}</summary><ChairForm chair={c} all={data.services} save={save} busy={busy}/></details>)}</div>
 </section>;
}
function SalonSettings({data,save,busy}:{data:Settings;save:Save;busy:boolean}){
 const t=useText();
 const weekdays=[t('Sunday','रविवार'),t('Monday','सोमवार'),t('Tuesday','मंगलवार'),t('Wednesday','बुधवार'),t('Thursday','गुरुवार'),t('Friday','शुक्रवार'),t('Saturday','शनिवार')];
 const [hours,setHours]=useState(data.hours.map(h=>({...h,opens:h.opens.slice(0,5),closes:h.closes.slice(0,5)})));
 const [overrideMode,setMode]=useState('closed');
 const hourField=(name:string,value:string,onChange:(v:string)=>void)=><Field title={name}><input required pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]|24:00" placeholder="09:00" value={value} onChange={e=>onChange(e.target.value)}/></Field>;
 return <div className="grid"><form className="card form" onSubmit={e=>{
   const f=fields(e);
   void save({kind:'salon',name:f.name,name_hi:f.name_hi,timezone:f.timezone,paused:f.paused==='on',remote:f.remote==='on',
     capacity:Number(f.capacity),remote_limit:Number(f.remote_limit),grace_minutes:Number(f.grace_minutes)});
 }}>
 <h2>{t('Salon settings','सैलून सेटिंग्स')}</h2>
 <Field title={t('English name','अंग्रेज़ी नाम')}><input name="name" required maxLength={100} defaultValue={data.name}/></Field>
 <Field title={t('Hindi name','हिन्दी नाम')}><input name="name_hi" required maxLength={100} defaultValue={data.name_hi}/></Field>
 <Field title={t('Time zone','समय क्षेत्र')}><input name="timezone" required defaultValue={data.timezone}/></Field>
 {[[t('Queue capacity','कतार क्षमता'),'capacity',data.capacity,100],[t('Remote capacity','दूर से जुड़ने की सीमा'),'remote_limit',data.remote_limit,100],[t('Call grace (min)','बुलावे की समय सीमा (मिनट)'),'grace_minutes',data.grace_minutes,60]].map(([title,name,value,max])=><Field key={name} title={String(title)}><input name={String(name)} type="number" min={1} max={max} required defaultValue={value}/></Field>)}
 <label className="row"><input id="guest-intake" name="paused" type="checkbox" defaultChecked={data.paused}/>{t('Pause guest joins','कुछ समय के लिए ग्राहकों का जुड़ना रोकें')}</label>
 <label className="row"><input name="remote" type="checkbox" defaultChecked={data.remote}/>{t('Enable remote joining','दूर से जुड़ने दें')}</label>
 <Submit busy={busy}>{t('Save settings','सेटिंग्स सहेजें')}</Submit></form>
 <div className="stack"><form className="card form" onSubmit={e=>{e.preventDefault();void save({kind:'hours',windows:hours.map(({weekday,...window})=>({weekday,window}))})}}>
 <h2>{t('Weekly opening hours','साप्ताहिक खुलने का समय')}</h2><p>{t('Use 24-hour local time. Days without a window are closed.','स्थानीय समय 24 घंटे के प्रारूप में भरें। बिना समय वाले दिन बंद हैं।')}</p>
 {hours.map((h,i)=><fieldset className="list-item" key={i}>
 <Field title={t('Day','दिन')}><select value={h.weekday} onChange={e=>setHours(hours.map((row,j)=>i===j?{...row,weekday:Number(e.target.value)}:row))}>{weekdays.map((day,n)=><option key={day} value={n}>{day}</option>)}</select></Field>
 {hourField(t('Opens','खुलने का समय'),h.opens,v=>setHours(hours.map((row,j)=>i===j?{...row,opens:v}:row)))}
 {hourField(t('Closes','बंद होने का समय'),h.closes,v=>setHours(hours.map((row,j)=>i===j?{...row,closes:v}:row)))}
 <button type="button" className="secondary" onClick={()=>setHours(hours.filter((_,j)=>i!==j))}>{t('Remove hours','समय हटाएँ')}</button></fieldset>)}
 <button type="button" className="secondary" onClick={()=>setHours([...hours,{weekday:1,opens:'09:00',closes:'19:00'}])}>{t('Add opening hours','खुलने का समय जोड़ें')}</button>
 <Submit busy={busy}>{t('Save hours','समय सहेजें')}</Submit></form>
 <form className="card form" onSubmit={e=>{
   const f=fields(e);
   void save({kind:'date-hours',date:f.date,windows:overrideMode==='regular'?null:overrideMode==='closed'?[]:[{opens:f.opens,closes:f.closes}]});
 }}><h2>{t('Special hours','विशेष समय')}</h2>
 {data.overrides.map((row,i)=><p key={i}>{row.local_date} · {row.opens?row.opens.slice(0,5)+'–'+row.closes?.slice(0,5):label('closed',t)}</p>)}
 <Field title={t('Date','तारीख')}><input name="date" required type="date"/></Field>
 <Field title={t('Schedule','समय-सारणी')}><select value={overrideMode} onChange={e=>setMode(e.target.value)}><option value="closed">{t('Closed','बंद')}</option><option value="open">{t('Custom hours','विशेष समय')}</option><option value="regular">{t('Restore regular hours','नियमित समय लागू करें')}</option></select></Field>
 {overrideMode==='open'&&<><Field title={t('Opens','खुलने का समय')}><input required name="opens" placeholder="09:00"/></Field><Field title={t('Closes','बंद होने का समय')}><input required name="closes" placeholder="19:00"/></Field></>}
 <Submit busy={busy}>{t('Save special hours','विशेष समय सहेजें')}</Submit></form></div></div>;
}
function Links({data,save,busy}:{data:Settings;save:Save;busy:boolean}){
 const t=useText();
 const [join,setJoin]=useState(''),[qr,setQr]=useState(''),[board,setBoard]=useState('');
 useEffect(()=>{
   const path=location.origin+'/join/'+data.slug;
   queueMicrotask(()=>setJoin(path));
   void QRCode.toDataURL(path,{width:240,margin:4}).then(setQr);
   queueMicrotask(()=>setBoard(sessionStorage.getItem('ql:board:'+data.id)??''));
 },[data.slug,data.id]);
 return <div className="grid"><div className="stack"><section className="card stack" id="print-sign"><h2>{t(data.name,data.name_hi)}</h2>
 <p>{t('Scan to join the queue','कतार में जुड़ने के लिए स्कैन करें')}</p>
 {qr&&<picture><img width={240} height={240} src={qr} alt={t('Salon join QR code','सैलून की कतार का क्यूआर कोड')}/></picture>}<p>{join}</p>
 <p>{t('No smartphone? Ask staff for a token.','स्मार्टफ़ोन नहीं है? स्टाफ से टोकन माँगें।')}</p></section><button onClick={()=>window.print()}>{t('Print QR sign','क्यूआर साइन प्रिंट करें')}</button></div>
 <div className="stack"><section className="card stack"><h2>{t('Remote entry','दूर से जुड़ें')}</h2>{data.remote&&join?<a href={join+'/remote'}>{join}/remote</a>:<p>{label('remote_disabled',t)}</p>}</section>
 <section className="card stack"><h2>{t('Public display','सार्वजनिक डिस्प्ले')}</h2>{board&&<a href={board}>{t('Open display link','डिस्प्ले लिंक खोलें')}</a>}
 <button disabled={busy} onClick={async()=>{
   if(!window.confirm(t('Issue a display link? Any previous link will stop working.','डिस्प्ले लिंक जारी करें? पुराना लिंक बंद हो जाएगा।')))return;
   await save({kind:'board'},result=>{
     if(!result.key)return;
     const link=location.origin+'/board/'+data.id+'#'+result.key;
     setBoard(link);sessionStorage.setItem('ql:board:'+data.id,link);
   });
 }}>{t('Issue new display link','नया डिस्प्ले लिंक जारी करें')}</button></section></div></div>;
}
function Reports({id}:{id:string}){
 const t=useText();
 const [range,setRange]=useState('');
 const url='/api/owner/salons/'+id+'/metrics'+range;
 const snapshot=useSnapshot<Metrics>(url,true);
 const command=useCommand(snapshot.refresh);
 const data=snapshot.data;
 if(!data)return <><Notice code={snapshot.error}/><p>{t('Loading metrics…','आँकड़े लोड हो रहे हैं…')}</p></>;
 const values=[
   [t('Completed visits','पूरी हुई सेवाएँ'),'completed'],[t('Admissions','कतार में जुड़े'),'admissions'],
   [t('QR admissions','क्यूआर से जुड़े'),'qr'],[t('Walk-ins','सीधे आए'),'walk_in'],[t('Remote admissions','दूर से जुड़े'),'remote'],
   [t('No-shows','अनुपस्थित'),'no_show'],[t('Cancellations','रद्द'),'cancelled'],
   [t('Average wait (min)','औसत प्रतीक्षा (मिनट)'),'average_wait'],
   [t('Usable visit timings','उपयोगी सेवा अवधियाँ'),'usable_timings'],[t('Visits started','शुरू हुई सेवाएँ'),'started'],
   [t('Forecast samples','अनुमान नमूने'),'n'],[t('Excluded outcomes','हटाए गए नतीजे'),'excluded'],
   [t('Median forecast error (min)','मध्यिका अनुमान त्रुटि (मिनट)'),'median_error'],[t('Range coverage','सीमा में आए नतीजे'),'coverage'],
   [t('Baseline samples','आधार नमूने'),'baseline_n'],[t('Baseline error (min)','आधार त्रुटि (मिनट)'),'baseline_error'],[t('Baseline coverage','आधार सीमा में नतीजे'),'baseline_coverage']
 ];
 return <section className="card stack"><h2>{t('Metrics','आँकड़े')}</h2>{data.demo&&<p className="badge">{t('Demo data','डेमो डेटा')}</p>}
 <form className="row" onSubmit={e=>{const f=fields(e);setRange('?'+new URLSearchParams({from:String(f.from),to:String(f.to)}))}}>
 <Field title={t('From','से')}><input name="from" type="date" required defaultValue={data.from}/></Field>
 <Field title={t('Through','तक')}><input name="to" type="date" required defaultValue={data.to}/></Field>
 <button>{t('Apply dates','तारीखें लागू करें')}</button></form>
 <Notice code={snapshot.error||command.error}/><PendingWrite command={command}/>
 <dl className="grid report-values">{values.map(([title,key])=>{
   const n=data[key];
   return <div className="list-item" key={key}><dt>{title}</dt><dd>{typeof n==='number'?key.includes('coverage')?Math.round(n*100)+'%':Math.round(n*10)/10:t('Collecting data','डेटा इकट्ठा हो रहा है')}</dd></div>;
 })}</dl>
 <h3>{t('Recent completions','हाल की पूरी सेवाएँ')}</h3>{data.recent.map(row=><form className="row" key={row.id} onSubmit={e=>{
   const f=fields(e);
   void command.run('/api/staff/tickets/'+row.id+'/actions','POST',{action:'exclude',reason:f.reason,version:row.version});
 }}><strong>{row.code}</strong>{row.excluded?<p>{t('Timing excluded','अवधि हटाई गई')}</p>:<><Field title={t('Reason','कारण')}><input name="reason" required maxLength={500}/></Field><button className="secondary" disabled={command.busy}>{t('Exclude timing','अवधि हटाएँ')}</button></>}</form>)}</section>;
}
