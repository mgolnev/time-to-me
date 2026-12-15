import test from 'node:test';
import assert from 'node:assert/strict';
import {CloudJournal,CLOUD_KEY} from '../app/dist/cloud-sync.mjs';
import {openCloudStore} from '../app/cloud-store.mjs';
import {freshDB} from '../app/dist/store.mjs';
const empty=()=>({...freshDB(),events:[],history:[],session:null});
test('an explicitly supplied browser fetch keeps its global receiver',async()=>{
 const receivers=[];
 const fetcher=function(){receivers.push(this);return Promise.resolve({ok:true,status:200,json:async()=>({protocol:2,revision:0})});};
 const sync=new CloudJournal({storage:{getItem:()=>null,setItem(){}},fetcher,read:empty,apply(){},cache:{get:async()=>null,set:async()=>{}}});
 try {
  await sync.request('GET','a'.repeat(43));
  assert.equal(receivers.length,1);assert.equal(receivers[0],globalThis);
 } finally {sync.close();}
});
function browser(store,initial=empty()) {
 let data=initial,offline=false,intercept=null;
 const values=new Map(),storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)};
 const fetcher=async(path,options)=>{
  if(offline) throw new Error('offline');
  const key=options.headers.Authorization.slice(7),body=options.body?JSON.parse(options.body):null;
  const result=options.method==='POST'?store.createProfile(key):options.method==='PUT'?store.write(key,body):store.changes(key,Number(new URL(path,'http://localhost').searchParams.get('since')));
  if(intercept) {const action=intercept;intercept=null;action();}
  return {ok:!!result,status:result?200:404,json:async()=>result};
 };
 const sync=new CloudJournal({storage,fetcher,read:()=>data,apply:next=>{data=next;}});
 return {sync,storage,get data(){return data;},set data(v){data=v;},offline(value){offline=value;},intercept(fn){intercept=fn;}};
}
test('another browser connects once and sees the existing journal without mixing in sample data',async()=>{
 const store=openCloudStore(':memory:');const first=browser(store),second=browser(store);
 try {
  first.data.history=[{id:'one',date:'2026-12-09',type:'morning',seconds:120}];await first.sync.start();
  const link=first.sync.personalLink('https://example.test/#today'),key=new URL(link).hash.slice(9);
  assert.ok(link.includes('#connect='));assert.equal(new URL(link).search,'');
  await second.sync.connect(key);assert.equal(second.data.history[0].seconds,120);
  assert.equal(second.storage.getItem(CLOUD_KEY).includes(key),true);
 } finally {first.sync.close();second.sync.close();store.close();}
});
test('offline workouts survive reconnect and concurrent additions from two browsers',async()=>{
 const store=openCloudStore(':memory:');const first=browser(store),second=browser(store);
 try {
  await first.sync.start();await second.sync.connect(first.sync.meta.key);
  first.offline(true);first.data.history.unshift({id:'a',date:'2026-12-09',type:'morning',seconds:120});
  await first.sync.sync();assert.equal(first.data.history.length,1);
  second.data.history.unshift({id:'b',date:'2026-12-09',type:'upper',seconds:180});await second.sync.sync();
  first.offline(false);await first.sync.sync();await second.sync.sync();
  assert.deepEqual(new Set(first.data.history.map(x=>x.id)),new Set(['a','b']));assert.deepEqual(first.data.history,second.data.history);
 } finally {first.sync.close();second.sync.close();store.close();}
});
test('edits made during a request remain queued rather than being replaced by its reply',async()=>{
 const store=openCloudStore(':memory:');const client=browser(store);
 try {
  await client.sync.start();client.data.history.push({id:'a',date:'2026-12-09',type:'morning',seconds:120});
  client.intercept(()=>client.data.history.push({id:'b',date:'2026-12-09',type:'upper',seconds:180}));
  await client.sync.sync();assert.equal(client.data.history.length,2);
  await client.sync.sync();assert.equal(store.read(client.sync.meta.key).data.history.length,2);
 } finally {client.sync.close();store.close();}
});
test('joining a journal imports old records only when explicitly selected and does not overwrite existing rows',async()=>{
 const store=openCloudStore(':memory:');const first=browser(store),second=browser(store);
 try {
  first.data.history=[{id:'same',date:'2026-12-09',type:'morning',seconds:120}];await first.sync.start();
  second.data.history=[{id:'same',date:'2026-12-09',type:'morning',seconds:60},{id:'extra',date:'2026-12-08',type:'upper'}];
  await second.sync.connect(first.sync.meta.key,true);
  assert.equal(second.data.history.length,2);assert.equal(second.data.history.find(x=>x.id==='same').seconds,120);
 } finally {first.sync.close();second.sync.close();store.close();}
});

test('lost creation replies and a browser restart do not lose later offline records',async()=>{
 const store=openCloudStore(':memory:');const client=browser(store);let reloaded;
 try {
  client.data.history.push({id:'a',date:'2026-12-09',type:'morning',seconds:120});
  client.intercept(()=>{throw new Error('reply lost');});await client.sync.start();
  const key=client.sync.meta.key;client.data.history.push({id:'b',date:'2026-12-09',type:'upper',seconds:180});
  client.sync.close();
  reloaded=new CloudJournal({storage:client.storage,fetcher:client.sync.fetcher,read:()=>client.data,apply:data=>{client.data=data;}});
  await reloaded.start();await reloaded.sync();
  assert.equal(reloaded.meta.key,key);assert.equal(client.data.history.length,2);assert.equal(store.read(key).data.history.length,2);
 } finally {client.sync.close();reloaded?.close();store.close();}
});
test('a reply from a disconnected journal cannot replace the local journal',async()=>{
 const store=openCloudStore(':memory:');const client=browser(store);
 try {
  await client.sync.start();const base=structuredClone(client.data);
  const remote=structuredClone(base);remote.history=[{id:'remote',date:'2026-12-09',type:'upper',seconds:180}];
  store.merge(client.sync.meta.key,base,remote);
  client.intercept(()=>client.sync.close());await client.sync.sync();
  assert.equal(client.data.history.length,0);
 } finally {client.sync.close();store.close();}
});

test('a lost write response followed by another browser edit stays idempotent after reload',async()=>{
 const store=openCloudStore(':memory:');const first=browser(store),second=browser(store);let restored;
 try {
  await first.sync.start();await second.sync.connect(first.sync.meta.key);
  first.data.history=[{id:'one',date:'2026-12-09',type:'upper',seconds:120}];
  // Lose the response after the write was committed, not after profile creation.
  first.intercept(()=>{throw new Error('reply lost');});await first.sync.sync();
  await second.sync.sync();second.data.history[0].seconds=300;await second.sync.sync();
  first.sync.close();restored=new CloudJournal({storage:first.storage,fetcher:first.sync.fetcher,read:()=>first.data,apply:data=>{first.data=data;}});
  await restored.start();assert.equal(first.data.history[0].seconds,300);assert.equal(store.read(restored.meta.key).data.history[0].seconds,300);
 } finally {first.sync.close();second.sync.close();restored?.close();store.close();}
});

test('a previous-version browser checkpoint migrates without dropping unsent local workouts',async()=>{
 const store=openCloudStore(':memory:');const client=browser(store);let restored;
 try {
  const key='legacy'.padEnd(43,'x');const baseline=empty();baseline.history=[{id:'one',date:'2026-12-09',type:'morning',seconds:120}];store.create(key,baseline);
  client.data=structuredClone(baseline);client.data.history.push({id:'offline',date:'2026-12-09',type:'upper',seconds:180});
  client.storage.setItem(CLOUD_KEY,JSON.stringify({key,base:baseline,revision:1}));client.sync.close();
  restored=new CloudJournal({storage:client.storage,fetcher:client.sync.fetcher,read:()=>client.data,apply:data=>{client.data=data;}});
  await restored.start();assert.equal(store.read(key).data.history.length,2);
  assert.ok(client.storage.getItem(CLOUD_KEY).length<150);assert.equal(JSON.parse(client.storage.getItem(CLOUD_KEY)).base,undefined);
 } finally {client.sync.close();restored?.close();store.close();}
});
test('failed checkpoint storage rolls back the incoming view so it can be safely retried',async()=>{
 const store=openCloudStore(':memory:');const client=browser(store);
 try {
  await client.sync.start();const base=structuredClone(client.data);const next=structuredClone(base);next.history=[{id:'remote',date:'2026-12-09',type:'morning',seconds:120}];store.merge(client.sync.meta.key,base,next);
  const persist=client.sync.cache.set;client.sync.cache.set=async()=>{throw new Error('disk full');};
  await client.sync.sync();assert.equal(client.data.history.length,0);assert.equal(client.sync.meta.cursor,0);
  client.sync.cache.set=persist;await client.sync.sync();assert.equal(client.data.history.length,1);
 } finally {client.sync.close();store.close();}
});

test('idle polling neither reads the full local journal nor writes its checkpoint',async()=>{
 const store=openCloudStore(':memory:');const client=browser(store);
 try {
  await client.sync.start();client.sync.read=()=>{throw new Error('full journal read');};client.sync.cache.set=async()=>{throw new Error('unnecessary checkpoint write');};
  await client.sync.poll();assert.equal(client.sync.status,'Синхронизировано');
 } finally {client.sync.close();store.close();}
});
test('initial history uploads in batches and another browser downloads every page',async()=>{
 const store=openCloudStore(':memory:');const first=browser(store),second=browser(store);
 try {
  first.data.history=Array.from({length:1000},(_,i)=>({id:String(i),date:'2026-12-09',type:'upper',seconds:120}));
  const requests=[];const fetcher=first.sync.fetcher;
  first.sync.fetcher=async(path,options)=>{if(options.body)requests.push(Buffer.byteLength(options.body));return fetcher(path,options);};
  await first.sync.start();for(let i=0;i<5&&first.sync.status!=='Синхронизировано';i++)await first.sync.sync();
  assert.equal(first.sync.status,'Синхронизировано');assert.ok(Math.max(...requests)<256*1024);
  await second.sync.connect(first.sync.meta.key);assert.equal(second.data.history.length,1000);
  assert.equal(new Set(second.data.history.map(row=>row.id)).size,1000);
 } finally {first.sync.close();second.sync.close();store.close();}
});
