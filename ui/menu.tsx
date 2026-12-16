'use client';
import {ChevronRight,LayoutGrid,ArrowLeft,ArrowUpRight,Search} from 'lucide-react';
import Link from 'next/link';
import {useLayoutEffect,useRef,useState} from 'react';
import {normalize,type Catalog} from '../lib/catalog';
import AnimatedContent from './react-bits/AnimatedContent';
import {CategoryArt} from './category-art';
import {Picker,useText,type Service} from './shared';

type Props=Catalog&{services:Service[];configured:boolean;selected:string[];setSelected:(ids:string[])=>void;menu:boolean;path:string;disabled:boolean};
export function GuestMenu({services,categories,shortcuts,configured,selected,setSelected,menu,path,disabled}:Props){
 const t=useText(),[query,search]=useState('');
 const [open,setOpen]=useState(()=>typeof window==='undefined'?'':new URLSearchParams(window.location.search).get('category')??'');
 const tiles=useRef(new Map<string,HTMLButtonElement>());
 const detail=useRef<HTMLDivElement>(null);
 const heading=useRef<HTMLHeadingElement>(null);
 const gridHeading=useRef<HTMLHeadingElement>(null);
 const restore=useRef<{id:string;y:number}|null>(null);
 const navigation=useRef<'open'|'back'|null>(null);
 useLayoutEffect(()=>{
   if(navigation.current==='open'){
     heading.current?.focus({preventScroll:true});
     if(detail.current&&detail.current.getBoundingClientRect().top>window.innerHeight*0.43){
       detail.current.scrollIntoView({block:'start',behavior:'instant'});
     }
   }else if(navigation.current==='back'){
     const target=restore.current&&tiles.current.get(restore.current.id);
     (target||gridHeading.current)?.focus({preventScroll:true});
     if(restore.current)window.scrollTo({top:restore.current.y,behavior:'instant'});
     else target?.scrollIntoView({block:'nearest'});
   }
   navigation.current=null;
 },[open]);
 const picker=(rows:Service[],legend='')=><Picker services={rows} legend={legend} searchable={false} selected={selected} setSelected={setSelected} disabled={disabled}/>;
 if(!menu)return <section className="popular stack"><h2>{t('Here are some of our popular services','ये हैं हमारी कुछ लोकप्रिय सेवाएँ')}</h2>
 {configured?shortcuts.map(shortcut=>{
   const service=services.find(row=>row.id===shortcut.service_id);
   const category=categories.find(row=>row.id===(service?.category_id??shortcut.category_id));
   const artwork=shortcut.name==='Head massage'?shortcut.name:category?.name??shortcut.name;
   const illustration=()=> <CategoryArt name={artwork}/>;
   if(service)return <Picker key={shortcut.id} services={[{...service,name:shortcut.name,name_hi:shortcut.name_hi}]}
     legend="" searchable={false} selected={selected} setSelected={setSelected} disabled={disabled} illustration={illustration}/>;
   return <Link className="pick popular-options" key={shortcut.id} href={path+'/menu?category='+shortcut.category_id}>
     {illustration()}<strong className="pick-name">{t(shortcut.name,shortcut.name_hi)}</strong>
     <span className="popular-option-label">{t('See options','विकल्प देखें')}</span><ChevronRight aria-hidden size={18}/>
   </Link>;
 }):<Picker services={services.slice(0,5)} legend="" searchable={false} selected={selected} setSelected={setSelected} disabled={disabled}
   illustration={service=><CategoryArt name={categories.find(row=>row.id===service.category_id)?.name??service.name}/>}/>}
 <div className="browse-prompt"><p>{t('Looking for another service?','क्या आप कोई और सेवा ढूँढ रहे हैं?')}</p><Link className="button secondary" href={path+'/menu'}><LayoutGrid aria-hidden size={18}/>{t('Browse all services','सभी सेवाएँ देखें')}</Link></div></section>;
 const groups=[...categories,{id:'',name:t('Other services','अन्य सेवाएँ'),name_hi:'अन्य सेवाएँ'}];
 const term=normalize(query);
 const matches=services.filter(s=>{
   const c=categories.find(c=>c.id===s.category_id);
   const names=normalize(s.name+' '+s.name_hi);
   // For mixed categories, prefer the individual service name for a specific technique.
   return names.includes(term)||(!['waxing','threading','वैक्सिंग','थ्रेडिंग'].includes(term)&&normalize((c?.name??'')+' '+(c?.name_hi??'')).includes(term));
 });
 const active=groups.find(c=>(c.id||'other')===open);
 const rowsFor=(id:string)=>services.filter(s=>(s.category_id??'')===id);
 const back=()=>{
   if(!restore.current)restore.current={id:open,y:0};
   navigation.current='back';
   setOpen('');
   const url=new URL(window.location.href);
   if(url.searchParams.has('category')){
     url.searchParams.delete('category');
     window.history.replaceState(window.history.state,'',url);
   }
 };
 return <section className="catalog-page stack">
   <Link className="catalog-back" href={path}><ArrowLeft size={16} aria-hidden/>{t('Back to popular services','लोकप्रिय सेवाओं पर वापस')}</Link>
   <label className="field catalog-search">{t('Search services or categories','सेवा या श्रेणी खोजें')}
     <span><Search size={20} aria-hidden/><input type="search" value={query} onChange={e=>search(e.target.value)}/></span>
   </label>
   {term&&<div className="stack">
     <h2>{t('Search results','खोज के परिणाम')}</h2>
     {matches.length?picker(matches,t('Search results','खोज के परिणाम')):<p role="status">{t('No matching services. Try another name.','कोई सेवा नहीं मिली। दूसरा नाम खोजें।')}</p>}
   </div>}
   {active&&<div className="category-view" ref={detail} hidden={!!term}>
     <button type="button" className="catalog-back secondary" onClick={back}><ArrowLeft size={16} aria-hidden/>{t('All categories','सभी श्रेणियाँ')}</button>
     <AnimatedContent key={open} trigger="mount" distance={8} initialOpacity={0.25} duration={0.2} delay={0} stagger={0} className="category-detail">
       <header className="category-detail-head">
         <CategoryArt name={active.name}/>
         <h2 ref={heading} tabIndex={-1}>{t(active.name,active.name_hi)}</h2>
       </header>
       {rowsFor(active.id).length?picker(rowsFor(active.id),t(active.name,active.name_hi)):<p>{t('No services available in this category.','इस श्रेणी में अभी कोई सेवा उपलब्ध नहीं है।')}</p>}
     </AnimatedContent>
   </div>}
   {!active&&!term&&<div className="stack">
     <h2 ref={gridHeading} tabIndex={-1}>{t('Browse by category','श्रेणी के अनुसार देखें')}</h2>
     <ul className="category-grid">
       {groups.filter(c=>c.id||rowsFor(c.id).length>0).map(c=>{
         const id=c.id||'other';
         const count=rowsFor(c.id).filter(s=>selected.includes(s.id)).length;
         return <li key={id}><button type="button" className="category-tile"
           ref={node=>{if(node)tiles.current.set(id,node);else tiles.current.delete(id)}}
           onClick={()=>{restore.current={id,y:window.scrollY};navigation.current='open';setOpen(id)}}>
           <CategoryArt name={c.name}/>
           <span className="category-tile-label"><strong>{t(c.name,c.name_hi)}</strong><ArrowUpRight size={16} aria-hidden/></span>
           {!!count&&<span className="category-count">{t(count+' selected',count+' चुनी गईं')}</span>}
         </button></li>;
       })}
     </ul>
   </div>}
 </section>;
}
