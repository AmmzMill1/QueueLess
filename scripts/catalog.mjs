// Demo durations in minutes and example prices in INR. Existing prices and timings take precedence.
const groups=[
 ['Haircuts and styling','हेयरकट और स्टाइलिंग',[
 ['Men’s haircut','पुरुषों का हेयरकट',20,250,'Regular haircut'],['Women’s haircut','महिलाओं का हेयरकट',40,400],['Kids’ haircut','बच्चों का हेयरकट',20,150],['Hair wash','हेयर वॉश',15,100],['Blow-dry','ब्लो ड्राई',20,180],['Hair styling','हेयर स्टाइलिंग',30,300]]],
 ['Beard and shaving','दाढ़ी और शेविंग',[['Beard trim','दाढ़ी ट्रिम',10,100],['Beard shaping','दाढ़ी की शेपिंग',20,150],['Clean shave','क्लीन शेव',15,100]]],
 ['Hair treatments','बालों की देखभाल',[['Head massage','सिर की मालिश',15,150],['Hair spa','हेयर स्पा',45,500],['Deep conditioning','डीप कंडीशनिंग',30,350],['Keratin treatment','केराटिन ट्रीटमेंट',120,1800],['Smoothening','स्मूदनिंग',120,2000],['Straightening','स्ट्रेटनिंग',120,2200]]],
 ['Hair colour','हेयर कलर',[['Root touch-up','रूट टच-अप',35,450],['Full hair colour','पूरे बालों का कलर',75,1000],['Highlights','हाइलाइट्स',90,1400],['Henna application','मेहंदी लगाना',45,300]]],
 ['Face and skin','चेहरा और त्वचा',[['Cleanup','क्लीनअप',30,250,'Facial/Cleanup'],['Facial','फेशियल',45,500],['Face bleach','फेस ब्लीच',25,200],['De-tan treatment','डी-टैन ट्रीटमेंट',30,300]]],
 ['Threading and waxing','थ्रेडिंग और वैक्सिंग',[['Eyebrow threading','आइब्रो थ्रेडिंग',10,50],['Upper-lip threading','अपर लिप थ्रेडिंग',5,30],['Underarm waxing','अंडरआर्म वैक्सिंग',15,120],['Arm waxing','बाँहों की वैक्सिंग',25,200],['Leg waxing','पैरों की वैक्सिंग',35,300]]],
 ['Hands and feet','हाथ और पैर',[['Manicure','मैनीक्योर',30,250],['Pedicure','पेडीक्योर',40,350],['Nail polish application','नेल पॉलिश लगाना',10,80]]]
];
export async function seedCatalog(db,salon){
 const {rows:[location]}=await db.query("select catalog_seeded from salons where id=$1 and slug='demo' for update",[salon]);
 if(!location||location.catalog_seeded)return;
 const targets=new Map();
 for(const [i,[name,hi,entries]] of groups.entries()){
   const {rows:[category]}=await db.query('insert into categories(salon_id,name,name_hi,display_order) values($1,$2,$3,$4) returning id',[salon,name,hi,(i+1)*10]);
   targets.set(name,category.id);
   for(const [j,[en,hindi,minutes,rupees,alias]] of entries.entries()){
     const {rows:[existing]}=await db.query('select id,name from services where salon_id=$1 and lower(name)=any($2::text[]) order by active desc,id limit 1',[salon,[en,alias??en].map(v=>v.toLowerCase())]);
     let id=existing?.id;
     if(id)await db.query('update services set category_id=$3,display_order=$4,name=$5,name_hi=case when name=$6 then $7 else name_hi end where salon_id=$1 and id=$2',[salon,id,category.id,(j+1)*10,en,alias??null,hindi]);
     else{
       const {rows:[added]}=await db.query('insert into services(salon_id,category_id,display_order,name,name_hi,minutes,price_paise) values($1,$2,$3,$4,$5,$6,$7) returning id',[salon,category.id,(j+1)*10,en,hindi,minutes,rupees*100]);
       id=added.id;
       await db.query("insert into barber_skills select salon_id,id,$2 from barbers where salon_id=$1 and name='Asha' on conflict do nothing",[salon,id]);
     }
     targets.set(en,id);
   }
 }
 await db.query("update services set active=false where salon_id=$1 and lower(name) in ('hair colour','hair colouring')",[salon]);
 const popular=[['Regular haircut','साधारण हेयरकट','Men’s haircut'],['Beard trim','दाढ़ी ट्रिम','Beard trim'],['Facial/Cleanup','फेशियल/क्लीनअप','Cleanup'],['Hair Colour','हेयर कलर','Hair colour'],['Head massage','सिर की मालिश','Head massage']];
 for(const [i,[en,hi,target]] of popular.entries()){
   await db.query('insert into shortcuts(salon_id,name,name_hi,display_order,service_id,category_id) values($1,$2,$3,$4,$5,$6)',[salon,en,hi,(i+1)*10,i===3?null:targets.get(target),i===3?targets.get(target):null]);
 }
 await db.query('update salons set catalog_seeded=true,revision=revision+1 where id=$1',[salon]);
}
