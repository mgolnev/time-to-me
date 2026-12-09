import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createAppServer} from '../app/server.mjs';
import {freshDB} from '../app/dist/store.mjs';
const key='c'.repeat(43),other='d'.repeat(43);
test('HTTP API requires a personal key, rejects cross-origin writes, and persists between server starts',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'time-to-me-api-'));let server;
 const start=async()=>{server=await createAppServer({dataDir:dir});await new Promise(r=>server.listen(0,'127.0.0.1',r));return 'http://127.0.0.1:'+server.address().port;};
 const stop=()=>new Promise(r=>server.close(r));
 try {
  let base=await start();
  const request=(method='GET',data=null,token=key,headers={})=>fetch(base+'/api/journal',{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...headers},...(data?{body:JSON.stringify(data)}:{})});
  assert.equal((await fetch(base+'/api/journal')).status,401);
  const initial={...freshDB(),events:[],history:[{id:'one',date:'2026-12-09',type:'morning',seconds:120}],session:null};
  assert.equal((await request('POST',{data:initial},key,{Origin:'https://wrong.example'})).status,403);
  assert.equal((await request('POST',{data:initial})).status,201);
  const read=await request();assert.equal(read.headers.get('cache-control'),'private, no-store');assert.equal(read.headers.get('etag'),'"1"');
  assert.equal((await request('GET',null,key,{'If-None-Match':'"1"'})).status,304);
  assert.equal((await request('GET',null,other)).status,404);
  assert.equal((await request('PUT',{base:{},draft:{}})).status,400);
  const changed=structuredClone(initial);changed.history.push({id:'two',date:'2026-12-09',type:'upper',seconds:180});
  const updated=await (await request('PUT',{base:initial,draft:changed})).json();assert.equal(updated.data.history.length,2);assert.equal(updated.revision,2);
  assert.equal((await fetch(base+'/api/journal',{method:'PUT',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:'{bad'})).status,400);
  assert.equal((await fetch(base+'/api/journal',{method:'POST',headers:{Authorization:'Bearer '+other,'Content-Type':'application/json'},body:JSON.stringify({data:'x'.repeat(4*1024*1024)})})).status,413);
  assert.equal((await fetch(base+'/journals.sqlite')).status,404);
  await stop();base=await start();
  assert.equal((await (await request()).json()).data.history.find(row=>row.id==='one').seconds,120);
 } finally {if(server?.listening) await stop();await rm(dir,{recursive:true,force:true});}
});

test('HTTP v2 exchanges bounded delta pages and acknowledges a single mutation',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'time-to-me-v2-api-'));const server=await createAppServer({dataDir:dir});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const headers={Authorization:'Bearer '+key,'Content-Type':'application/json'};
 const call=(method,body,query='')=>fetch(base+'/api/journal'+query,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
 try {
  const created=await (await call('POST',{protocol:2})).json();assert.equal(created.revision,0);assert.equal(created.data,undefined);
  const changes=Array.from({length:250},(_,i)=>({kind:'history',id:String(i),value:{id:String(i),date:'2026-12-09',type:'upper',seconds:120}}));
  const first=await (await call('PUT',{protocol:2,mutationId:'first-mutation-00001',since:0,changes})).json();assert.equal(first.ack,'first-mutation-00001');assert.equal(first.data,undefined);
  await call('PUT',{protocol:2,mutationId:'second-mutation-0001',since:first.revision,changes:[{kind:'history',id:'last',value:{id:'last',date:'2026-12-09',type:'morning',seconds:120}}]});
  const page=await (await call('GET',null,'?since=0')).json();assert.equal(page.changes.length,250);assert.ok(page.hasMore);
  const last=await (await call('GET',null,'?since='+page.cursor)).json();assert.equal(last.changes.length,1);assert.equal(last.changes[0].id,'last');assert.ok(!last.hasMore);
 } finally {await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
});
