'use client';
import {UserPlus,SlidersHorizontal,ChartNoAxesColumn} from 'lucide-react';
import Link from 'next/link';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ActionButton,ApiError,api,DayTime,Fresh,label,Notice,PendingWrite,Picker,PriceSummary,editMenu,ServiceList,useCommand,useSnapshot,useText,type SalonView,type Ticket,type Chair,type Service} from './shared';

type Floor=SalonView&{paused:boolean;blocked:string|null;queue:Ticket[];chairs:Chair[];services:Service[];actor:{role:string;barber_id:string|null};estimates:Record<string,number[]>};
type DrawerAction='add'|'edit'|'release'|'requeue'|'no-show'|'void'|'cancel';
type Panel={kind:'walk'}|{kind:DrawerAction;ticket:Ticket};
type DeskAction=DrawerAction|'start'|'call'|'complete'|'availability'|'walk';
type Receipt={kind:DeskAction;code?:string;id?:string;version?:number;services?:Service[]};
type Result={id:string;stage:string;version:number};
type Text=ReturnType<typeof useText>;

const actionNames:Record<DeskAction,[string,string]>={
 walk:['Add walk-in','बिना बुकिंग आए ग्राहक को जोड़ें'],
 add:['Add service','सेवा जोड़ें'],edit:['Change services','सेवाएँ बदलें'],
 release:['Release call','बुलावा वापस लें'],requeue:['Requeue at end','कतार के आखिर में भेजें'],
 'no-show':['Mark no-show','नहीं आए के तौर पर दर्ज करें'],void:['Void visit','सेवा रिकॉर्ड रद्द करें'],
 cancel:['Cancel ticket','टिकट रद्द करें'],start:['Start service','सेवा शुरू करें'],
 call:['Call next','अगले ग्राहक को बुलाएँ'],complete:['Complete service','सेवा पूरी करें'],
 availability:['Chair availability','कुर्सी की उपलब्धता']
};

function confirmation(receipt:Receipt,t:Text){
 const code=receipt.code;
 switch(receipt.kind){
   case 'start':return t(`Service started for ${code}.`,`टोकन ${code} की सेवा शुरू हो गई।`);
   case 'call':return t(`Called ${code}. Start when the guest is here.`,`टोकन ${code} को बुला लिया। ग्राहक के आने पर सेवा शुरू करें।`);
   case 'complete':return t(`Service complete for ${code}.`,`टोकन ${code} की सेवा पूरी हो गई।`);
   case 'add':return t(`Services added to ${code}.`,`टोकन ${code} में सेवाएँ जोड़ दी गईं।`);
   case 'requeue':return t(`${code} moved to the end of the line.`,`टोकन ${code} अब कतार के आखिर में है।`);
   case 'no-show':return t(`${code} marked as not arrived.`,`टोकन ${code} के ग्राहक नहीं आए।`);
   case 'release':return t(`Call released for ${code}.`,`टोकन ${code} का बुलावा वापस ले लिया।`);
   case 'cancel':case 'void':return t(`${code} removed from the queue.`,`टोकन ${code} को कतार से हटा दिया।`);
   case 'edit':return t(`Services updated for ${code}.`,`टोकन ${code} की सेवाएँ बदल दी गईं।`);
   case 'availability':return t('Chair availability saved.','कुर्सी की उपलब्धता बदल दी गई।');
   default:return '';
 }
}

function Today({floor,waiting,refresh}:{floor:Floor;waiting:number;refresh:()=>void}){
 const t=useText(),command=useCommand(refresh);
 const active=floor.queue.filter(ticket=>ticket.stage==='in_service');
 const called=floor.queue.filter(ticket=>ticket.stage==='called');
 return <section className="closing stack">
   <h2 className="sr-only">{t('Closing overview','दिन समेटने से पहले')}</h2>
   <div className="shift-strip">
     <div><p className="eyebrow">{t('Still waiting','इंतज़ार में')}</p><strong className="shift-count">{waiting}</strong></div>
     {[{title:t('In service','सेवा जारी'),tickets:active},{title:t('Unresolved calls','बुलाए गए ग्राहक'),tickets:called}].map(group=><div key={group.title}>
       <p className="eyebrow">{group.title}</p><strong className="shift-count">{group.tickets.length}</strong>{group.tickets.map(ticket=><a key={ticket.id} href={'#ticket-'+ticket.id}>{ticket.code} · {floor.chairs.find(c=>c.id===ticket.barber_id)?.name}</a>)}
     </div>)}
   </div>
   <div className="closing-intake"><div><strong>{floor.blocked?label(floor.blocked,t):t('Accepting guests','ग्राहक जुड़ सकते हैं')}</strong>
     <p className="small muted">{t('Pause new guest joins while staff finish the current queue.','नए ग्राहकों का जुड़ना रोकें। स्टाफ मौजूदा कतार की सेवा पूरी कर सकता है।')}</p></div>
     <ActionButton className="secondary" pending={command.busy} disabled={command.canRetry} pendingText={t('Saving…','सेव हो रहा है…')} onClick={()=>command.run('/api/owner/salons/'+floor.id+'/settings','PATCH',{kind:'intake',paused:!floor.paused})}>{floor.paused?t('Resume joining','फिर से जुड़ने दें'):t('Pause joining','जुड़ना रोकें')}</ActionButton>
   </div><Notice code={command.error}/><PendingWrite command={command}/>
 </section>;
}

function DeskDrawer({panel,options,selected,select,reason,setReason,onSave,onClose,pending,locked,blocked,feedback}:{
 panel:Panel;options:Service[];selected:string[];select:(ids:string[])=>void;reason:string;setReason:(reason:string)=>void;
 onSave:(extra:{services?:string[];reason?:string})=>void;onClose:()=>void;pending:boolean;locked:boolean;blocked:boolean;feedback:ReactNode;
}){
 const t=useText(),heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus()},[panel]);
 const hasPicker=panel.kind==='walk'||panel.kind==='add'||panel.kind==='edit';
 const needsReason=!hasPicker&&panel.kind!=='cancel';
 const name=t(...actionNames[panel.kind]);
 const submitText=panel.kind==='walk'?t('Create walk-in ticket','ग्राहक का टोकन बनाएँ'):
   panel.kind==='add'?t('Save added services','जोड़ी गई सेवाएँ सेव करें'):
   panel.kind==='edit'?t('Save services','सेवाएँ सेव करें'):name;
 const invalid=(hasPicker&&!selected.length)||(needsReason&&!reason.trim());
 return <section className="work-drawer stack" aria-labelledby="desk-drawer-title">
   <div className="row between">
     <h3 ref={heading} tabIndex={-1} id="desk-drawer-title">{name}</h3>
     {'ticket' in panel&&<span className="token queue-stub">{panel.ticket.code}</span>}
   </div>
   {panel.kind==='add'&&<div className="current-services small"><strong>{t('Already in this visit','इस बार की मौजूदा सेवाएँ')}</strong><ServiceList services={panel.ticket.services}/></div>}
   {panel.kind==='requeue'&&<p>{t('Keep the same token and move the guest behind everyone waiting.','टोकन वही रहेगा, ग्राहक कतार के आखिर में चले जाएँगे।')}</p>}
   {panel.kind==='no-show'&&<p>{t('Remove the guest from the queue as not arrived.','ग्राहक नहीं आए। उनका टोकन कतार से हटा दिया जाएगा।')}</p>}
   {panel.kind==='cancel'&&<p>{t('This ticket will leave the queue.','यह टोकन कतार से हट जाएगा।')}</p>}
   <form className="form" onSubmit={e=>{
     e.preventDefault();
     if(!blocked&&!invalid)onSave(hasPicker?{services:selected.toSorted()}:needsReason?{reason:reason.trim()}:{});
   }}>
     {hasPicker&&(options.length?
       <Picker services={options} selected={selected} setSelected={select} disabled={locked} legend={panel.kind==='add'?t('Services to add','जोड़ने वाली सेवाएँ'):undefined}/>:
       <p>{t('There are no services to add.','जोड़ने के लिए कोई सेवा नहीं है।')}</p>)}
     {hasPicker&&<PriceSummary revised={panel.kind==='add'} services={[...(panel.kind==='add'?panel.ticket.services:[]),...options.filter(s=>selected.includes(s.id))]}/>}
     {needsReason&&<label className="field">{t('Reason for the staff record','स्टाफ रिकॉर्ड के लिए वजह')}
       <textarea required maxLength={500} rows={2} readOnly={locked} value={reason} onChange={e=>setReason(e.target.value)}/>
     </label>}
     <div className="row">
       <ActionButton className={panel.kind==='no-show'||panel.kind==='cancel'||panel.kind==='void'?'danger':''} pending={pending} pendingText={t('Saving…','सेव हो रहा है…')}
         disabled={(blocked&&!pending)||invalid}>{submitText}</ActionButton>
       <button type="button" className="secondary" disabled={pending} onClick={onClose}>{t('Close','बंद करें')}</button>
     </div>
     {feedback}
   </form>
 </section>;
}

export function Staff({id}:{id:string}){
 const t=useText();
 const snapshot=useSnapshot<Floor>('/api/staff/salons/'+id+'/queue',true);
 const command=useCommand(snapshot.refresh);
 const [chosen,choose]=useState('');
 const [panel,setPanel]=useState<Panel|null>(null);
 const [services,select]=useState<string[]>([]);
 const [reason,setReason]=useState('');
 const [walkCode,setCode]=useState('');
 const [receipt,setReceipt]=useState<Receipt|null>(null);
 const [operation,setOperation]=useState<DeskAction|null>(null);
 const [availabilityTarget,setAvailabilityTarget]=useState('');
 const [authError,setAuthError]=useState('');
 const walkHeading=useRef<HTMLHeadingElement>(null);
 const beforeDrawer=useRef<HTMLElement|null>(null);
 const chairHeading=useRef<HTMLHeadingElement>(null);
 const primaryReplay=useRef(false);
 const actionName=(kind:DeskAction)=>t(...actionNames[kind]);
 useEffect(()=>{if(walkCode)walkHeading.current?.focus()},[walkCode]);
 const data=snapshot.data;
 const settled=!!receipt&&!!data&&!data.queue.some(ticket=>ticket.id===receipt.id&&ticket.version<(receipt.version??0));
 useEffect(()=>{
   if(settled&&primaryReplay.current){
     primaryReplay.current=false;
     if(document.activeElement===document.body)chairHeading.current?.focus({preventScroll:true});
   }
 },[settled,receipt]);
 if(!data)return <main id="main-content" tabIndex={-1} className="guest stack"><h1>{t('Live queue','लाइव कतार')}</h1><Notice code={snapshot.error}/>{snapshot.error?<><Link href="/owner">{t('Owner sign-in','मालिक साइन इन')}</Link><button className="secondary" onClick={snapshot.refresh}>{t('Retry','फिर कोशिश करें')}</button></>:<p role="status">{t('Loading queue…','कतार खुल रही है…')}</p>}</main>;

 const chairs=data.chairs;
 const chair=chairs.find(c=>c.id===chosen)??chairs[0];
 const jobs=new Map(data.queue.filter(ticket=>ticket.stage==='called'||ticket.stage==='in_service').map(ticket=>[ticket.barber_id,ticket]));
 const assigned=chair?jobs.get(chair.id):undefined;
 const next=chair?.availability==='available'&&!assigned?data.queue.find(q=>q.stage==='waiting'&&q.services.every(s=>chair.skills.includes(s.id))):undefined;
 const now=+new Date(data.generated)+Math.max(0,snapshot.clock-snapshot.last);
 const isLate=(ticket:Ticket)=>ticket.stage==='called'&&!!ticket.deadline&&now>=+new Date(ticket.deadline);
 const waiting=data.queue.filter(ticket=>ticket.stage==='waiting').length;
 const expired=!!assigned&&isLate(assigned);
 const customer=assigned??next;
 const chairStatus=assigned?.stage==='in_service'?'busy':assigned?.stage==='called'?'called':chair?.availability;
 const primary=assigned?.stage==='in_service'?'complete':customer&&!expired?'start':null;
 const pending=(kind:DeskAction)=>command.busy&&operation===kind;
 const blockAction=command.busy||command.canRetry||!!receipt&&!settled;
 const saving=t('Saving…','सेव हो रहा है…');

 const open=(value:Panel)=>{
   beforeDrawer.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
   setPanel(value);setReason('');select(value.kind==='edit'?value.ticket.services.map(s=>s.id):[]);
   setCode('');setOperation(null);
 };
 const close=(restore=true)=>{
   setPanel(null);
   if(restore)requestAnimationFrame(()=>{
     const opener=beforeDrawer.current;
     if(opener?.isConnected)opener.focus({preventScroll:true});
     else chairHeading.current?.focus({preventScroll:true});
   });
 };
 const action=(ticket:Ticket,kind:Exclude<DeskAction,'walk'|'availability'>,extra:object={},inDrawer=false)=>{
   if(blockAction)return;
   setOperation(kind);
   return command.run<Result>('/api/staff/tickets/'+ticket.id+'/actions','POST',{version:ticket.version,action:kind,...extra},result=>{
     setReceipt({kind,code:ticket.code,id:ticket.id,version:result.version,services:kind==='complete'?ticket.services:undefined});
     if(inDrawer)close();
   });
 };
 const receiptText=receipt?confirmation(receipt,t):'';
 const panelKind=panel?.kind;
 const chairDrawer=panelKind==='add'||panelKind==='void';
 const queueDrawer=panel&&'ticket' in panel&&!chairDrawer?panel.ticket.id:null;
 const addTicket=panel?.kind==='add'?panel.ticket:null;
 const pickerServices=addTicket?data.services.filter(service=>
   service.active&&data.chairs.find(c=>c.id===addTicket.barber_id)?.skills.includes(service.id)&&!addTicket.services.some(current=>current.id===service.id)
 ):panel?.kind==='edit'?editMenu(data.services,panel.ticket.services):data.services.filter(service=>service.active);
 const safeCommands=<><Notice code={command.error}/><PendingWrite command={command}/></>;
 const drawer=panel&&<DeskDrawer panel={panel} options={pickerServices} selected={services} select={select} reason={reason} setReason={setReason}
   pending={pending(panel.kind)} locked={command.busy||command.canRetry} blocked={blockAction}
   onClose={()=>close()} feedback={operation===panel.kind&&safeCommands}
   onSave={extra=>{
     if(panel.kind==='walk'){
       setOperation('walk');
       void command.run<{code:string}>('/api/staff/salons/'+id+'/walk-ins','POST',extra,result=>{setPanel(null);setCode(result.code)});
     }else void action(panel.ticket,panel.kind,extra,true);
   }}/>;
 return <main id="main-content" tabIndex={-1} className="stack staff-screen screen-enter">
   <header className="workspace-title">
     <div><p className="eyebrow">{t(data.name,data.name_hi)}</p><h1>{t('Live queue','लाइव कतार')}</h1></div>
     <div className="workspace-tools">
       {<button disabled={blockAction} aria-expanded={panelKind==='walk'} onClick={()=>panelKind==='walk'?close():open({kind:'walk'})}><UserPlus size={18} aria-hidden/>{actionName('walk')}</button>}
       {<>
         <Link className="button secondary" href={'/owner/'+id+'/services'}><SlidersHorizontal size={16} aria-hidden/>{t('Settings','सेटिंग्स')}</Link>
         <Link className="button secondary" href={'/owner/'+id+'/metrics'}><ChartNoAxesColumn size={17} aria-hidden/>{t('Metrics','आँकड़े')}</Link>
       </>}
       <Link href="/owner">{t('Locations','स्थान')}</Link>
       <button className="text-action" onClick={async()=>{
         try{await api('/api/auth/logout','POST');location.assign(location.origin+'/owner')}
         catch(e){setAuthError(e instanceof ApiError?e.code:'offline')}
       }}>{t('Sign out','साइन आउट')}</button>
     </div>
   </header>
   <Notice code={(snapshot.error!=='offline'?snapshot.error:'')||authError}/>

   {!panel&&operation==='walk'&&safeCommands}
   {panelKind==='walk'&&drawer}
   {walkCode&&<section className="card walk-receipt stack">
     <div role="status"><h2 ref={walkHeading} tabIndex={-1}>{t('Walk-in token','ग्राहक का टोकन')}</h2><p className="token">{walkCode}</p>
       <p>{t('Tell the guest this token number.','ग्राहक को यह टोकन नंबर बताएँ।')}</p></div>
     <button className="secondary" onClick={()=>{setCode('');close()}}>{t('Back to queue','कतार पर वापस')}</button>
   </section>}
   <div className="grid staff-grid">
     <div className="stack">
       <section className="card stack chair-console">
         <div className="row between chair-heading">
           <div className="stack chair-status">
             <p className="eyebrow">{t('Manage chair','कुर्सी सँभालें')}</p>
             <h2 ref={chairHeading} tabIndex={-1}>{chair?.name??t('Choose a chair','कुर्सी चुनें')}</h2>
             {chairStatus&&<span className="small muted">{label(chairStatus,t)}</span>}
           </div>
           {chair&&<label className="field">{t('Barber','बार्बर')}<select value={chair.id} onChange={e=>{if(chairDrawer)close(false);choose(e.target.value)}} disabled={command.busy}>
             {chairs.map(c=>{
               const visit=jobs.get(c.id);
               const status=visit?(isLate(visit)?t('Late','देर हुई'):label(visit.stage,t)):label(c.availability,t);
               return <option key={c.id} value={c.id}>{c.name} · {status}</option>;
             })}
           </select></label>}
         </div>
         <div className="chair-stage">
           {customer?<><div>
             <p className="eyebrow">{assigned?(expired?t('Guest is late','ग्राहक को देर हो गई'):label(assigned.stage,t)):t('Next at this chair','इस कुर्सी पर अगला टोकन')}</p>
             <h3 className="token">{customer.code}</h3>
           </div>
           <ServiceList services={customer.services}/>
           {assigned?.stage==='called'&&assigned.deadline&&<p className="small">
             {expired?t('Check-in time passed at','आने का समय बीत गया') :t('Check-in by','इस समय तक आएँ')}
             {' '}<DayTime date={String(assigned.deadline)} timezone={data.timezone}/>
           </p>}
           {assigned?.stage==='in_service'&&<p className="small">{Math.max(0,Math.floor((now-Number(new Date(assigned.started_at!)))/60000))} {t('min elapsed','मिनट हुए')}</p>}
           <div className="action-row">
             {primary&&<ActionButton pending={pending(primary)||receipt?.kind===primary&&!settled} pendingText={primary==='start'?t('Starting…','शुरू हो रहा है…'):t('Completing…','पूरा हो रहा है…')}
               disabled={blockAction&&!pending(primary)&&!(receipt?.kind===primary&&!settled)} onClick={e=>{
                 primaryReplay.current=document.activeElement===e.currentTarget;
                 void action(customer,primary,primary==='start'?{barber:chair?.id}:{});
               }}>{actionName(primary)}</ActionButton>}
             {next&&<ActionButton className="secondary" pending={pending('call')} pendingText={t('Calling…','बुला रहे हैं…')} disabled={blockAction&&!pending('call')} onClick={()=>action(next,'call',{barber:chair?.id})}>{actionName('call')}</ActionButton>}
             {assigned?.stage==='called'&&!expired&&<button className="secondary" disabled={blockAction} onClick={()=>open({kind:'release',ticket:assigned})}>{actionName('release')}</button>}
             {expired&&<a className="button secondary" href={'#ticket-'+customer.id}>{t('Review late ticket','देर वाला टोकन देखें')}</a>}
             {assigned?.stage==='in_service'&&<button className="secondary" aria-expanded={panelKind==='add'} aria-disabled={blockAction||undefined} onClick={()=>{if(!blockAction)open({kind:'add',ticket:assigned})}}>{actionName('add')}</button>}
           </div>
           </>:<p className="empty-label">{chair?t('No eligible ticket for this chair.','इस कुर्सी के लिए कोई टिकट नहीं है।'):t('No chairs assigned.','कोई कुर्सी नहीं सौंपी गई है।')}</p>}
           <p className="desk-receipt small" role="status">{receiptText}</p>
         </div>
         {receipt?.kind==='complete'&&receipt.services&&<section className="counter-slip"><h3>{t('Completed visit','पूरी हुई सेवा')} · {receipt.code}</h3><PriceSummary services={receipt.services} itemized/></section>}
         {!panel&&operation!=='walk'&&safeCommands}
         {chairDrawer&&drawer}
         {chair&&<details className="availability">
           <summary>{actionName('availability')}</summary>
           <div className="stack">
             {chair.pending&&<p>{t('After this visit','इस सेवा के बाद')} · {label(chair.pending,t)}</p>}
             <div className="row">{['available','break','off'].map(availability=><ActionButton key={availability} className="secondary"
               pending={pending('availability')&&availabilityTarget===availability} pendingText={saving}
               disabled={(blockAction&&!(pending('availability')&&availabilityTarget===availability))||assigned?.stage==='called'} onClick={()=>{
                 setAvailabilityTarget(availability);
                 setOperation('availability');
                 void command.run('/api/staff/barbers/'+chair.id+'/availability?salon='+id,'PATCH',{availability},()=>setReceipt({kind:'availability'}));
               }}>{label(availability,t)}</ActionButton>)}
               {assigned?.stage==='in_service'&&<button className="danger" disabled={blockAction} onClick={()=>open({kind:'void',ticket:assigned})}>{actionName('void')}</button>}
             </div>
           </div>
         </details>}
       </section>

     </div>
     <aside className="stack floor-queue">
     <Today floor={data} waiting={waiting} refresh={snapshot.refresh}/>
     <section className="card stack queue-panel">
       <div className="row between"><h2>{t('Queue tickets','कतार के टोकन')}</h2><Fresh {...snapshot} timezone={data.timezone}/></div>
       {!data.queue.length&&<p className="muted">{t('Nobody is waiting.','कोई इंतज़ार नहीं कर रहा।')}</p>}
       {data.queue.map(ticket=><article className={'queue-item'+(isLate(ticket)?' queue-item-late':ticket.stage==='called'?' queue-item-called':'')} key={ticket.id} id={'ticket-'+ticket.id}>
         <div className="queue-line">
           <h3 className="token queue-stub">{ticket.code}</h3>
           <div><ServiceList services={ticket.services}/>
             <p className="queue-caption">{label(ticket.channel,t)} · {isLate(ticket)?t('Guest is late','ग्राहक को देर हो गई'):label(ticket.stage,t)}
               {ticket.stage==='waiting'&&data.estimates[ticket.id]?' · '+data.estimates[ticket.id].join('–')+' '+t('min','मिनट'):''}</p>
           </div>
         </div>
         {isLate(ticket)&&<div className="row late-actions">
           <button className="secondary" disabled={blockAction} onClick={()=>open({kind:'requeue',ticket})}>{actionName('requeue')}</button>
           <button className="danger" disabled={blockAction} onClick={()=>open({kind:'no-show',ticket})}>{actionName('no-show')}</button>
         </div>}
         {['waiting','called'].includes(ticket.stage)&&!isLate(ticket)&&<div className="row queue-tools">
           <button className="text-action" disabled={blockAction} onClick={()=>open({kind:'edit',ticket})}>{t('Edit','बदलें')}</button>
           <button className="text-action" disabled={blockAction} onClick={()=>open({kind:'cancel',ticket})}>{t('Cancel','रद्द करें')}</button>
         </div>}
         {queueDrawer===ticket.id&&drawer}
       </article>)}
     </section>
     </aside>
   </div>
 </main>;
}
