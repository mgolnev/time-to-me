import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAppServer} from '../app/server.mjs';
import {openCloudStore,SHARED_JOURNAL_KEY} from '../app/cloud-store.mjs';
import {CloudJournal,CLOUD_KEY} from '../app/dist/cloud-sync.mjs';
import {emptyJournal} from '../app/dist/sync-model.mjs';
import {freshDB} from '../app/dist/store.mjs';
const row=(id,type='morning',seconds=120)=>({id,type,seconds,date:'2026-12-09'});
async function fixture() {
 const dir=await mkdtemp(join(tmpdir(),'shared-journal-'));let server,base;const clients=[];
 const start=async()=>{server=await createAppServer({dataDir:dir});await new Promise(r=>server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+server.address().port;};
 const stop=()=>new Promise(r=>server.close(r));await start();
 const request=(path,options={})=>fetch(base+path,options);
 function browser(initial=emptyJournal(),options={}) {
  let data=initial,offline=false,dropReply=false;const values=new Map();
  const storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)};
  if(options.legacyKey)storage.setItem(CLOUD_KEY,JSON.stringify({key:options.legacyKey,protocol:2}));
  const sync=new CloudJournal({shared:true,importLocal:false,...options,storage,read:()=>data,apply:next=>{data=next;},fetcher:async(path,init)=>{
   if(offline)throw new Error('offline');
   if(path.startsWith('/api/shared-journal')&&!path.endsWith('/import'))assert.equal(init.headers.Authorization,undefined);
   const response=await request(path,init);
   if(dropReply&&init.method==='PUT'){dropReply=false;throw new Error('lost reply');}
   return response;
  }});
  clients.push(sync);return {sync,get data(){return data;},set data(v){data=v;},offline:v=>{offline=v;},loseWriteReply:()=>{dropReply=true;}};
 }
 return {browser,request,restart:async()=>{await stop();await start();},close:async()=>{clients.forEach(c=>c.close());await stop();await rm(dir,{recursive:true,force:true});}};
}
test('unrelated browsers automatically share real results and never upload their sample journal',async()=>{
 const f=await fixture();
 try {
  const initial=emptyJournal();initial.history=[row('real')];
  const first=f.browser(initial,{importLocal:true});await first.sync.start();
  const second=f.browser(freshDB());await second.sync.start();
  assert.deepEqual(second.data.history,[row('real')]);assert.equal(second.data.events.length,0);
  first.offline(true);first.data.history.push(row('offline','upper'));await first.sync.sync();
  second.data.history.push(row('concurrent','hip',300));await second.sync.sync();
  first.offline(false);await first.sync.sync();await second.sync.poll();
  assert.deepEqual(first.data.history,second.data.history);assert.equal(second.data.history.length,3);
  await f.restart();const third=f.browser();await third.sync.start();assert.deepEqual(third.data.history,second.data.history);
 } finally {await f.close();}
});
test('an old browser automatically imports only its own private journal and preserves offline additions',async()=>{
 const f=await fixture();
 try {
  const key='legacy-browser'.padEnd(43,'x'),other='unrelated-private'.padEnd(43,'x');
  const legacy=emptyJournal();legacy.history=[row('old')];legacy.events=[{id:'my-plan',date:'2026-12-10',type:'upper'}];legacy.settings.rest=90;
  const create=(token,data)=>f.request('/api/journal',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({data})});
  assert.equal((await create(key,legacy)).status,201);
  assert.equal((await create(other,{...emptyJournal(),history:[row('private-probe')]})).status,201);
  const local=structuredClone(legacy);local.history.push(row('unsent','hip',300));
  const upgraded=f.browser(local,{legacyKey:key,importLocal:true});await upgraded.sync.start();
  const second=f.browser();await second.sync.start();assert.deepEqual(second.data.history.map(r=>r.id).sort(),['old','unsent']);
  assert.equal(second.data.events[0].id,'my-plan');assert.equal(second.data.settings.rest,90);
  second.data.history=[];await second.sync.sync();
  // Reopening an older, stale browser cannot resurrect shared deletions.
  const stale=f.browser(local,{legacyKey:key,importLocal:true});await stale.sync.start();assert.equal(stale.data.history.length,0);
  const original=await (await f.request('/api/journal',{headers:{Authorization:'Bearer '+key}})).json();assert.deepEqual(original.data,legacy);
  assert.equal((await f.request('/api/journal')).status,401);
  assert.equal((await f.request('/api/shared-journal/import',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,401);
 } finally {await f.close();}
});
test('shared writes retry safely after a lost response and reject foreign origins',async()=>{
 const f=await fixture();
 try {
  const first=f.browser(),second=f.browser();await first.sync.start();await second.sync.start();
  first.data.history=[row('one')];first.loseWriteReply();await first.sync.sync();assert.ok(first.sync.meta.pending);
  await second.sync.poll();second.data.history[0].seconds=600;await second.sync.sync();
  await first.sync.sync();assert.equal(first.data.history[0].seconds,600);assert.equal(first.sync.meta.pending,null);
  const foreign=await f.request('/api/shared-journal',{method:'PUT',headers:{Origin:'https://wrong.test','Content-Type':'application/json'},body:'{}'});assert.equal(foreign.status,403);
  assert.equal((await f.request('/api/shared-journal',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({base:{},draft:{}})})).status,400);
 } finally {await f.close();}
});
test('a browser first opened offline uploads only later user changes',async()=>{
 const f=await fixture();
 try {
  const fresh=f.browser(freshDB());fresh.offline(true);await fresh.sync.start();fresh.data.history.push(row('offline-real'));
  fresh.offline(false);await fresh.sync.sync();const second=f.browser();await second.sync.start();assert.deepEqual(second.data.history,[row('offline-real')]);assert.equal(second.data.events.length,0);
 } finally {await f.close();}
});
test('source imports are atomic, once only, and retain shared edits and tombstones',()=>{
 const store=openCloudStore(':memory:');const key='import-source'.padEnd(43,'x');
 try {
  const data=emptyJournal();data.history=[row('keep'),row('deleted')];store.create(key,data);store.importShared(key);
  let revision=store.read(SHARED_JOURNAL_KEY).revision;
  store.write(SHARED_JOURNAL_KEY,{mutationId:'common-edit-00000001',since:revision,changes:[{kind:'history',id:'keep',value:row('keep','morning',600)},{kind:'history',id:'deleted',deleted:true}]});
  store.merge(key,data,{...data,history:[...data.history,row('later-private')]});store.importShared(key);
  assert.deepEqual(store.read(SHARED_JOURNAL_KEY).data.history,[row('keep','morning',600)]);
 } finally {store.close();}
});

test('private deletions migrate as tombstones and cannot be revived by stale local data',async()=>{
 const f=await fixture();
 try {
  const key='deleted-private'.padEnd(43,'x');const old={...emptyJournal(),history:[row('gone')]};
  const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
  await f.request('/api/journal',{method:'POST',headers,body:JSON.stringify({data:old})});
  await f.request('/api/journal',{method:'PUT',headers,body:JSON.stringify({protocol:2,mutationId:'delete-private-00001',since:1,changes:[{kind:'history',id:'gone',deleted:true}]})});
  const stale=f.browser(old,{legacyKey:key,importLocal:true});await stale.sync.start();
  assert.equal(stale.data.history.length,0);
 } finally {await f.close();}
});
test('an import exceeding the common quota rolls back all rows and can be retried',()=>{
 const limit=Buffer.byteLength(JSON.stringify(row('one')))+Buffer.byteLength(JSON.stringify(row('two')));
 const store=openCloudStore(':memory:',{maxJournalBytes:limit});const key='quota-source'.padEnd(43,'x');
 try {
  const source={...emptyJournal(),history:[row('one'),row('two')]};store.create(key,source);
  store.create(SHARED_JOURNAL_KEY,{...emptyJournal(),history:[row('existing')]});
  const before=store.read(SHARED_JOURNAL_KEY);assert.throws(()=>store.importShared(key),error=>error.status===507);
  assert.deepEqual(store.read(SHARED_JOURNAL_KEY),before);
  store.write(SHARED_JOURNAL_KEY,{mutationId:'free-space-00000001',since:before.revision,changes:[{kind:'history',id:'existing',deleted:true}]});
  store.importShared(key);assert.equal(store.read(SHARED_JOURNAL_KEY).data.history.length,2);
 } finally {store.close();}
});
