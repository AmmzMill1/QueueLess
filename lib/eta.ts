export type Scenarios = [number, number, number];
export type Service = {id:string; name:string; name_hi:string; minutes:number; category_id?:string|null;display_order?:number;listed?:boolean;price_paise?:number|null; active:boolean};
export type Ticket = {
 id:string; code:string; version:number; stage:string; channel:string; sequence:string;
 barber_id:string|null; joined_at:Date; started_at:Date|null; deadline:Date|null; services:Service[];
};
export type Chair = {id:string; name:string; availability:string; pending:string|null; skills:string[]};
export type Sample = {barber_id:string; bundle:string[]; minutes:number};
const indexes = [0,1,2] as const;
const percentiles = [0.2,0.5,0.8];
const multipliers = [0.75,1,1.35];
function scenarios(fn:(index:0|1|2)=>number):Scenarios {
 return [fn(0),fn(1),fn(2)];
}
function quantile(samples:number[], p:number) {
 const ordered = samples.toSorted((a,b)=>a-b);
 const index = (ordered.length-1)*p;
 return ordered[Math.floor(index)] + (index % 1)*(ordered[Math.ceil(index)]-ordered[Math.floor(index)]);
}
function blend(base:Scenarios, samples:number[], threshold:number):Scenarios {
 if(samples.length < threshold) return base;
 const weight = samples.length/(samples.length+threshold);
 return scenarios(i=>base[i]*(1-weight)+quantile(samples,percentiles[i])*weight);
}
export const eligible = (chair:Chair, services:Service[]) => services.every(service=>chair.skills.includes(service.id));
export const bundleKey = (services:Service[])=>services.map(service=>service.id).sort().join(',');
export function forecast(queue:Ticket[], chairs:Chair[], history:Sample[], now:Date) {
 const groups = new Map<string,number[]>();
 for(const row of history) {
   if(row.minutes < 1 || row.minutes > 480) continue;
   for(const key of [row.bundle.join(','),row.barber_id+':'+row.bundle.join(',')]) {
     const group = groups.get(key) ?? [];
     if(group.length < 100) group.push(row.minutes);
     groups.set(key,group);
   }
 }
 const cache = new Map<string,Scenarios>();
 const exact = (key:string) => groups.get(key) ?? [];
 function duration(services:Service[], chair:Chair):Scenarios {
   const key = bundleKey(services);
   const cacheKey = chair.id+':'+key+':'+services.map(s=>s.minutes).join(',');
   const cached = cache.get(cacheKey);
   if(cached) return cached;
   const configured = scenarios(i=>services.reduce((sum,s)=>sum+s.minutes,0)*multipliers[i]);
   const salon = exact(key).length >= 10 || services.length === 1
     ? blend(configured,exact(key),10)
     : services.reduce<Scenarios>((sum,s)=>{
       const single = blend(scenarios(i=>s.minutes*multipliers[i]),exact(s.id),10);
       return scenarios(i=>sum[i]+single[i]);
     },[0,0,0]);
   const result = blend(salon,exact(chair.id+':'+key),15);
   cache.set(cacheKey,result);
   return result;
 }
 const starts = new Map<string,number[]>();
 const assignments = new Map(queue.filter(t=>['called','in_service'].includes(t.stage)).map(t=>[t.barber_id,t]));
 const initial = chairs.filter(c=>c.availability==='available' && (!c.pending || c.pending==='available')).flatMap(chair=>{
   const ticket = assignments.get(chair.id);
   if(!ticket) return [{chair,offset:[0,0,0]}];
   const estimate = duration(ticket.services,chair);
   if(ticket.stage === 'called') {
     const remaining = (Number(ticket.deadline)-Number(now))/60000;
     return remaining>0 ? [{chair,offset:estimate.map(value=>value+remaining)}] : [];
   }
   const elapsed = Math.max(0,(Number(now)-Number(ticket.started_at))/60000);
   const key = bundleKey(ticket.services);
   const barberSamples = exact(chair.id+':'+key);
   const residuals = (barberSamples.length>=15 ? barberSamples : exact(key)).filter(value=>value>elapsed).map(value=>value-elapsed);
   return [{chair,offset:residuals.length>=5
     ? percentiles.map(p=>quantile(residuals,p))
     : estimate.map((value,i)=>Math.max([5,10,15][i],value-elapsed))}];
 });
 for(const i of indexes) {
   const available = initial.map(({chair,offset})=>({chair,at:offset[i]}));
   for(const ticket of queue) {
     if(ticket.stage!=='waiting') continue;
     let best:typeof available[number]|undefined;
     for(const candidate of available) {
       if(eligible(candidate.chair,ticket.services) && (!best || candidate.at<best.at ||
         (candidate.at===best.at && candidate.chair.id<best.chair.id))) best=candidate;
     }
     if(!best) continue;
     const waits = starts.get(ticket.id) ?? [];
     waits.push(best.at);
     starts.set(ticket.id,waits);
     best.at+=duration(ticket.services,best.chair)[i];
   }
 }
 return new Map([...starts].map(([id,waits])=>{
   const low=Math.floor(Math.min(...waits)/5)*5;
   return [id,[low,Math.max(low+5,Math.ceil(Math.max(...waits)/5)*5)]];
 }));
}
