import {test,expect,type Page,type APIRequestContext} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {chairs,services,sid} from '../fixture';
const origin=process.env.QUEUELESS_E2E_ORIGIN??'http://localhost:3310';
const password=process.env.DEMO_PASSWORD??'local-fixture-password';
const write=(req:APIRequestContext,path:string,data:unknown,key=randomUUID(),method='POST')=>
 req.fetch(path,{method,data,headers:{Origin:origin,'Idempotency-Key':key}});
async function login(page:Page,role:string){
 await page.goto('/owner');
 await page.getByLabel('Email').fill(role+'@queueless.test');
 await page.getByLabel('Password').fill(password);
 await page.getByRole('button',{name:'Sign in'}).click();
 await expect(page.getByRole('heading',{name:'Choose a location'})).toBeVisible();
 await page.locator('a[href="/'+(role==='owner'?'owner':'staff')+'/'+sid+'"]').click();
 await expect(page.getByRole('heading',{name:'Live queue'})).toBeVisible();
}
test('shared queue, role UI, private access, language, board and offline recovery',async({browser})=>{
 const guest=await browser.newContext({viewport:{width:360,height:780},baseURL:origin,serviceWorkers:'block'});
 const staff=await browser.newContext({viewport:{width:1200,height:800},baseURL:origin});
 const remote=await browser.newContext({baseURL:origin,serviceWorkers:'block'});
 const display=await browser.newContext({baseURL:origin});
 const barber=await browser.newContext({baseURL:origin});
 try{
   const phone=await guest.newPage(),desktop=await staff.newPage(),board=await display.newPage(),chair=await barber.newPage();
   await phone.goto('/join/demo');
   const haircut=phone.getByRole('checkbox',{name:/Regular haircut/});
   await expect(haircut).toBeVisible();
   await haircut.focus();
   await phone.keyboard.press('Space');
   await expect(haircut).toBeChecked();
   await phone.route('**/api/salons/demo/tickets',async route=>{
     const response=await route.fetch();
     expect(response.ok()).toBeTruthy();
     await route.abort();
   },{times:1});
   await phone.getByRole('button',{name:'Join queue'}).click();
   await expect(phone.getByText(/Update unconfirmed/)).toBeVisible();
   await phone.getByRole('button',{name:'Retry submitted action'}).click();
   await expect(phone.getByRole('heading',{name:'Q001'})).toBeVisible();
   await expect(phone.getByRole('heading',{name:'Estimated wait'})).toBeVisible();
   expect(await phone.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
   const ticketPath=new URL(phone.url()).pathname,ticket=ticketPath.split('/').at(-1)!;
   expect((await remote.request.get('/api/tickets/'+ticket)).status()).toBe(403);
   expect((await write(remote.request,'/api/ticket-access',{id:ticket,secret:'Q001'})).status()).toBe(403);
   await login(desktop,'owner');await login(chair,'owner');
   const walk=desktop.getByRole('button',{name:'Add walk-in'});
   await walk.click();
   await desktop.getByRole('checkbox',{name:/Beard trim/}).check();
   await desktop.getByRole('button',{name:'Create walk-in ticket',exact:true}).click();
   await expect(desktop.getByRole('heading',{name:'Walk-in token'})).toBeVisible();
   await expect(desktop.getByText('Q002',{exact:true}).first()).toBeVisible();
   await remote.request.get('/api/salons/demo/join?entry=remote');
   const body={channel:'remote',services:[services[0],services[1]]},key=randomUUID();
   const first=await write(remote.request,'/api/salons/demo/tickets',body,key);
   expect(first.ok()).toBeTruthy();
   const remoteTicket=await first.json();
   expect(remoteTicket.code).toBe('Q003');
   expect(await (await write(remote.request,'/api/salons/demo/tickets',body,key)).json()).toEqual(remoteTicket);
   expect((await remote.request.get('/api/owner/salons/'+sid+'/settings')).status()).toBe(401);
   expect((await staff.request.get('/api/staff/salons/00000000-0000-4000-8000-000000000002/queue')).status()).toBe(403);
   expect((await write(remote.request,'/api/staff/salons/'+sid+'/walk-ins',{services:[services[0]]})).status()).toBe(401);
   await phone.getByRole('button',{name:'हिन्दी'}).click();
   await expect(phone.locator('html')).toHaveAttribute('lang','hi');
   await expect(phone.getByRole('heading',{name:'अनुमानित प्रतीक्षा'})).toBeVisible();
   await phone.getByRole('button',{name:'English'}).click();
   await phone.clock.install();
   await guest.setOffline(true);
   await phone.clock.fastForward(47000);
   await expect(phone.getByText(/Updates paused/)).toBeVisible();
   await expect(phone.getByRole('heading',{name:'Q001'})).toBeVisible();
   const called=await write(barber.request,'/api/staff/tickets/'+ticket+'/actions',{version:1,action:'call',barber:chairs[0]});
   expect(called.ok()).toBeTruthy();
   await guest.setOffline(false);
   await expect(phone.getByText(/You’re up/)).toBeVisible();
   const owner=await browser.newContext({baseURL:origin,serviceWorkers:'block'});
   try{
     const ownerPage=await owner.newPage();await login(ownerPage,'owner');
     await ownerPage.getByRole('link',{name:'Settings'}).click();
     await ownerPage.getByRole('link',{name:'QR and display'}).click();
     await expect(ownerPage.getByRole('img',{name:'Salon join QR code'})).toBeVisible();
     ownerPage.once('dialog',dialog=>void dialog.accept());
     await ownerPage.route('**/api/owner/salons/*/settings',async route=>{
       if(route.request().method()!=='PATCH'){await route.continue();return}
       const response=await route.fetch();
       expect(response.ok()).toBeTruthy();
       await route.abort();
       await ownerPage.unroute('**/api/owner/salons/*/settings');
     });
     await ownerPage.getByRole('button',{name:'Issue new display link'}).click();
     await ownerPage.getByRole('button',{name:'Retry submitted action'}).click();
     const link=ownerPage.getByRole('link',{name:'Open display link'});
     await expect(link).toBeVisible();
     expect((await display.request.get('/api/board/'+sid)).status()).toBe(403);
     await board.goto((await link.getAttribute('href'))!);
     await expect(board.getByText('Q001',{exact:true})).toBeVisible();
     const boardData=await (await display.request.get('/api/board/'+sid)).json();
     expect(boardData.called).toEqual(['Q001']);expect(boardData.active).toEqual([]);
     expect(JSON.stringify(boardData)).not.toContain('Regular haircut');
     expect(JSON.stringify(boardData)).not.toContain(ticket);
     await chair.reload();
     await chair.getByRole('button',{name:'Start service',exact:true}).click();
     await expect(chair.getByRole('button',{name:'Complete service'})).toBeVisible();
     await chair.getByRole('button',{name:'Add service',exact:true}).click();
     await chair.getByRole('checkbox',{name:/Head massage/}).check();
     await chair.getByRole('button',{name:'Save added services'}).click();
     await expect(chair.locator('.chair-stage')).toContainText('Head massage');
     await chair.locator('.chair-heading select').selectOption(chairs[1]);
     await expect(chair.locator('.chair-stage h3')).toHaveText('Q002');
     await chair.getByRole('button',{name:'Start service',exact:true}).click();
     await expect(chair.getByRole('button',{name:'Complete service'})).toBeVisible();
     await chair.locator('.chair-heading select').selectOption(chairs[0]);
     await chair.getByRole('button',{name:'Complete service'}).click();
     await expect(chair.locator('.counter-slip')).toContainText('Q001');
     await phone.evaluate(()=>dispatchEvent(new Event('online')));
     await expect(phone.getByRole('heading',{name:'Completed'})).toBeVisible();
     await expect(phone.locator('.ticket-services')).toContainText('Head massage');
     await ownerPage.getByRole('link',{name:'Metrics'}).click();
     await expect(ownerPage.getByText('Demo data',{exact:true})).toBeVisible();
     if(process.env.QUEUELESS_E2E_PRODUCTION==='1'){
       const manifest=await (await owner.request.get('/manifest.webmanifest')).json();
       expect(manifest.display).toBe('standalone');
       expect(await board.evaluate(async()=>!!(await navigator.serviceWorker.ready).active)).toBeTruthy();
     }
   } finally {await owner.close()}
 } finally {await Promise.all([guest,staff,remote,display,barber].map(context=>context.close()))}
});
