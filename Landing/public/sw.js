const CACHE='delicrunch-public-v7';
const CORE=['/','/index.html','/styles.css?v=deli-v7','/app.js?v=deli-v7','/privacy-policy.html','/terms.html','/offline.html','/manifest.webmanifest','/assets/logo.webp','/assets/mascot.webp','/assets/icon-192.png','/assets/icon-512.png','/assets/deli/taco.webp','/assets/deli/burger.webp','/assets/deli/soda.webp','/assets/deli/chef.webp','/assets/deli/eco.webp','/assets/deli/space.webp'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('delicrunch-public-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',event=>{const req=event.request,url=new URL(req.url);if(req.method!=='GET'||url.origin!==self.location.origin||req.headers.has('range')||url.pathname.endsWith('.mp4'))return;
 if(req.mode==='navigate'){event.respondWith(fetch(req).then(response=>{if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(req,copy)));}return response;}).catch(async()=>await caches.match(req)||await caches.match('/offline.html')));return;}
 event.respondWith(caches.match(req).then(cached=>cached||fetch(req)));});
