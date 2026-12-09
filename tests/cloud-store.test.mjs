import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openCloudStore} from '../app/cloud-store.mjs';
import {freshDB} from '../app/dist/store.mjs';
const key='a'.repeat(43),other='b'.repeat(43);
const empty=()=>({...freshDB(),events:[],history:[],session:null});
test('journals are isolated, keys are hashed, and saved results survive a restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'time-to-me-'));
 try {
  const path=join(dir,'journal.sqlite');let store=openCloudStore(path);
  const data=empty();data.history=[{id:'one',date:'2026-12-09',type:'morning',seconds:120}];
  store.create(key,data);store.create(other,empty());
  assert.equal(store.read(other).data.history.length,0);store.close();
  store=openCloudStore(path);assert.equal(store.read(key).data.history[0].seconds,120);store.close();
  assert.equal((await readFile(path)).includes(Buffer.from(key)),false);
 } finally {await rm(dir,{recursive:true,force:true});}
});
test('two browsers merge additions, edits and deliberate removals without resurrecting old data',()=>{
 const store=openCloudStore(':memory:');
 try {
  const base=empty();store.create(key,base);
  const first=structuredClone(base);first.history=[{id:'morning',date:'2026-12-09',type:'morning',seconds:120}];
  store.merge(key,base,first);
  const second=structuredClone(base);second.history=[{id:'upper',date:'2026-12-09',type:'upper',seconds:180}];
  const joined=store.merge(key,base,second).data;assert.equal(joined.history.length,2);
  const deleted=structuredClone(joined);deleted.history=deleted.history.filter(x=>x.id!=='morning');
  store.merge(key,joined,deleted);
  const stale=structuredClone(joined);stale.events.push({id:'later',date:'2026-12-10',type:'lower'});
  assert.deepEqual(store.merge(key,joined,stale).data.history.map(x=>x.id),['upper']);
 } finally {store.close();}
});
test('profile creation is idempotent and preference changes from separate browsers combine',()=>{
 const store=openCloudStore(':memory:');
 try {
  const base=empty();store.create(key,base);
  const first=structuredClone(base);first.settings.times.morning='09:00';store.merge(key,base,first);
  const second=structuredClone(base);second.settings.rest=90;
  const combined=store.merge(key,base,second);
  assert.equal(combined.data.settings.times.morning,'09:00');assert.equal(combined.data.settings.rest,90);
  assert.deepEqual(store.create(key,base),combined);
  assert.throws(()=>store.read('bad'));
 } finally {store.close();}
});
