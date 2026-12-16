const cacheName='queueless-static-1';
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(['/offline.html','/icon-192.png','/icon-512.png']))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('queueless-static-')&&key!==cacheName).map(key=>caches.delete(key))))));
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==location.origin||url.pathname.startsWith('/api/')) return;
 if(event.request.mode==='navigate') {
   event.respondWith(fetch(event.request).catch(()=>caches.match('/offline.html')));
   return;
 }
 if(url.pathname.startsWith('/_next/static/')||url.pathname.startsWith('/icon-')){
   event.respondWith((async()=>{
     const cache=await caches.open(cacheName);
     const cached=await cache.match(event.request);
     if(cached) return cached;
     const response=await fetch(event.request);
     if(response.ok) await cache.put(event.request,response.clone());
     return response;
   })());
 }
});
