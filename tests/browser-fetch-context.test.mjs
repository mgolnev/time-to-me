import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAppServer} from '../app/server.mjs';
import {CloudJournal} from '../app/dist/cloud-sync.mjs';
import {emptyJournal} from '../app/dist/sync-model.mjs';

test('native browser fetch retains its global receiver during automatic two-browser sync',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'browser-fetch-context-'));
 const server=await createAppServer({dataDir:dir});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port;
 const realFetch=globalThis.fetch;
 const methods=new Set();
 // Browser fetch checks its Window/Worker receiver. Node fetch and arrow-function
 // test doubles accept a wrong receiver and previously hid the production bug.
 t.mock.method(globalThis,'fetch',function(path,options){
  if(this!==globalThis)throw new TypeError('Illegal invocation');
  methods.add(options.method);
  return realFetch(base+path,options);
 });
 function browser(){
  let data=emptyJournal();const local=new Map();
  const storage={getItem:key=>local.get(key)||null,setItem:(key,value)=>local.set(key,value)};
  const sync=new CloudJournal({shared:true,importLocal:false,storage,read:()=>data,apply:next=>{data=next;}});
  return {sync,get data(){return data;}};
 }
 const first=browser(),second=browser();
 try {
  await first.sync.start();assert.equal(first.sync.status,'Синхронизировано');
  first.data.history.push({id:'real-workout',date:'2026-12-11',type:'morning',seconds:120});
  await first.sync.sync();assert.equal(first.sync.status,'Синхронизировано');
  await second.sync.start();assert.equal(second.sync.status,'Синхронизировано');
  assert.deepEqual(second.data.history,first.data.history);assert.equal(second.data.history.length,1);
  second.data.events.push({id:'planned',date:'2026-12-12',type:'upper'});await second.sync.sync();await first.sync.poll();
  assert.deepEqual(first.data.events,second.data.events);
  assert.deepEqual(methods,new Set(['POST','GET','PUT']));
 } finally {
  first.sync.close();second.sync.close();
  await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true});
 }
});
