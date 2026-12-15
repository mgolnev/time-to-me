const SHELL = [
  "./index.html",
  "./style.css",
  "./atmosphere.css",
  "./fonts/source-serif-4-cyrillic.woff2",
  "./fonts/source-serif-4-latin.woff2",
  "./img/landscape-hills.svg",
  "./img/paper-grain.svg",
  "./app.mjs",
  "./cloud-sync.mjs",
  "./sync-model.mjs",
  "./journal-cache.mjs",
  "./program.mjs",
  "./engine.mjs",
  "./session-view.mjs",
  "./audio.mjs",
  "./habits.mjs",
  "./vine-model.mjs",
  "./vine-art.mjs",
  "./vine-art.css",
  "./img/vine-garden-base.webp",
  "./img/vine-garden-plant.webp",
  "./planner.mjs",
  "./ui.mjs",
  "./store.mjs",
  "./progress.mjs",
  "./img/cover-lower.webp",
  "./img/cover-upper.webp",
  "./manifest.webmanifest",
  "./apple-touch-icon-v2.png",
  "./apple-touch-icon.png",
  "./img/app-icon-v2-192.png",
  "./img/app-icon-v2-512.png",
  "./img/wellness-v1.webp",
  "./img/home-dawn.webp",
  "./img/home-morning.webp",
  "./img/home-day.webp",
  "./img/home-sunset.webp",
  "./img/home-night.webp",
  "./img/home-dawn-portrait.webp",
  "./img/home-morning-portrait.webp",
  "./img/home-day-portrait.webp",
  "./img/home-sunset-portrait.webp",
  "./img/home-night-portrait.webp",
  "./img/hero.webp",
  "./img/icon-192.png",
  "./img/icon-512.png",
  "./img/breathing.webp",
  "./img/tilt-floor.webp",
  "./img/tilt-wall.webp",
  "./img/cat-cow.webp",
  "./img/book.webp",
  "./img/hip-flexor.webp",
  "./img/quad.webp",
  "./img/child.webp",
  "./img/plantar-fascia.webp",
  "./img/heel-sit.webp",
  "./img/calf-stretch.webp",
  "./img/soleus-stretch.webp",
  "./img/short-foot.webp",
  "./img/toe-yoga.webp",
  "./img/squat.webp",
  "./img/bridge.webp",
  "./img/hinge.webp",
  "./img/knee.webp",
  "./img/clam.webp",
  "./img/abduction.webp",
  "./img/extension.webp",
  "./img/calf.webp",
  "./img/balance.webp",
  "./img/push.webp",
  "./img/row.webp",
  "./img/curl.webp",
  "./img/dead-bug.webp",
  "./img/bird-dog.webp",
  "./img/side-plank.webp",
  "./img/plank.webp"
];
SHELL.push('./breathing.css','./breathing.mjs','./breathing-model.mjs','./breathing-audio.mjs',
  './img/breath-balance-v1.webp','./img/breath-relax-v1.webp','./img/breath-sleep-v1.webp','./img/breath-recover-v1.webp');
const CACHE = 'vremya-shell-20261215-flowering-garden-7';
const indexURL = new URL('./index.html', self.location).href;
const urls = new Set(SHELL.map(file=>new URL(file,self.location).href));
self.addEventListener('install', event=>{
  event.waitUntil((async ()=>{
    const cache=await caches.open(CACHE);
    await cache.addAll(SHELL.map(url=>new Request(url,{cache:'reload',redirect:'error'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event=>{
  event.waitUntil((async ()=>{
    const previous=(await caches.keys()).filter(key=>key.startsWith('vremya-shell-')&&key!==CACHE);
    for (const key of previous) await caches.delete(key);
    await self.clients.claim();
    // Let activation finish before the navigation needs to fetch through this worker.
    // A running practice imports its result on the next load.
    if(previous.length) for(const client of await self.clients.matchAll({type:'window'})) {
      const url=new URL(client.url);
      if(url.origin===self.location.origin&&!['#training','#breathing-session'].includes(url.hash))void client.navigate(client.url).catch(()=>{});
    }
  })());
});
self.addEventListener('fetch', event=>{
  const request=event.request;
  if (request.method!=='GET'||new URL(request.url).origin!==self.location.origin) return;
  if (request.mode==='navigate') {
    event.respondWith((async ()=> (await caches.match(indexURL))||fetch(request))());
    return;
  }
  if (urls.has(request.url)) {
    event.respondWith((async ()=> (await caches.match(request))||fetch(request))());
  }
});
