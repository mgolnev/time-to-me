import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,stat,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openCloudStore} from '../app/cloud-store.mjs';
import {emptyJournal,BATCH_SIZE,BATCH_BYTES,changeBatch,makeChanges,applyChanges} from '../app/dist/sync-model.mjs';
const key='v'.repeat(43);
const row=(id,seconds=120)=>({id,date:'2026-12-09',type:'upper',seconds,items:['push','row','curl','dead-bug','bird-dog','side-plank'].map(id=>({id,status:'timer',sets:1,reps:15,weight:4}))});
const change=(id,seconds=120)=>({kind:'history',id,value:row(id,seconds)});
test('10,000 detailed workouts use individual rows and one small change, with paginated downloads',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cloud-v2-size-'));let store;
 try {
  const path=join(dir,'journal.sqlite');store=openCloudStore(path);store.createProfile(key);
  for(let offset=0;offset<10000;offset+=BATCH_SIZE) {
   const changes=Array.from({length:BATCH_SIZE},(_,i)=>change(String(offset+i).padStart(6,'0')));
   store.write(key,{mutationId:randomUUID(),since:0,changes});
  }
  let cursor=0,count=0,pages=0;
  do {
   const result=store.changes(key,cursor);assert.ok(result.changes.length<=BATCH_SIZE);
   count+=result.changes.length;pages++;cursor=result.cursor;if(!result.hasMore)break;
  } while(pages<100);
  assert.equal(count,10000);assert.equal(pages,40);
  const patch={mutationId:randomUUID(),since:cursor,changes:[change('009999',180)]};
  assert.ok(Buffer.byteLength(JSON.stringify(patch))<2048);
  store.write(key,patch);
  const delta=store.changes(key,cursor);assert.equal(delta.changes.length,1);assert.equal(delta.changes[0].value.seconds,180);
  store.close();store=null;
  assert.ok((await stat(path)).size<12*1024*1024);
 } finally {store?.close();await rm(dir,{recursive:true,force:true});}
});
test('replaying a lost acknowledgement cannot overwrite a later edit',()=>{
 const store=openCloudStore(':memory:');
 try {
  store.createProfile(key);const first={mutationId:randomUUID(),since:0,changes:[change('one',120)]};
  const a=store.write(key,first);
  store.write(key,{mutationId:randomUUID(),since:a.revision,changes:[change('one',300)]});
  assert.equal(store.write(key,first).revision,a.revision);
  assert.equal(store.read(key).data.history[0].seconds,300);
 } finally {store.close();}
});
test('a stale edit does not resurrect a record deleted by another browser',()=>{
 const store=openCloudStore(':memory:');
 try {
  store.createProfile(key);const first=store.write(key,{mutationId:randomUUID(),since:0,changes:[change('one')]});
  store.write(key,{mutationId:randomUUID(),since:first.revision,changes:[{kind:'history',id:'one',deleted:true}]});
  store.write(key,{mutationId:randomUUID(),since:first.revision,changes:[change('one',300)]});
  assert.equal(store.read(key).data.history.length,0);assert.ok(store.changes(key,first.revision).changes[0].deleted);
 } finally {store.close();}
});
test('old snapshot databases migrate transactionally and retain a separate recovery file',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cloud-v2-migration-'));
 try {
  const path=join(dir,'journal.sqlite');const old=new DatabaseSync(path);
  old.exec('CREATE TABLE profiles(key_hash TEXT PRIMARY KEY,revision INTEGER,data TEXT);CREATE TABLE snapshots(key_hash TEXT,revision INTEGER,data TEXT)');
  const data=emptyJournal();data.settings.rest=90;data.history=[row('old')];
  const hash=createHash('sha256').update(key).digest('hex');
  old.prepare('INSERT INTO profiles VALUES (?,7,?)').run(hash,JSON.stringify(data));
  old.prepare('INSERT INTO snapshots VALUES (?,6,?)').run(hash,JSON.stringify(emptyJournal()));old.close();
  let store=openCloudStore(path);assert.equal(store.read(key).data.history[0].id,'old');assert.equal(store.read(key).data.settings.rest,90);store.close();
  const backup=new DatabaseSync(path+'.before-v2.sqlite');assert.equal(backup.prepare('SELECT revision FROM profiles').get().revision,7);backup.close();
  const inspect=new DatabaseSync(path);assert.equal(inspect.prepare('PRAGMA user_version').get().user_version,2);assert.equal(inspect.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='snapshots'").get().n,0);inspect.close();
  const size=(await stat(path+'.before-v2.sqlite')).size;
  store=openCloudStore(path);assert.equal(store.read(key).data.history.length,1);store.close();assert.equal((await stat(path+'.before-v2.sqlite')).size,size);
 } finally {await rm(dir,{recursive:true,force:true});}
});
test('backup retention is bounded, quotas are atomic, and malformed batches cannot partially apply',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'cloud-v2-limits-'));let store;
 try {
  const path=join(dir,'journal.sqlite');store=openCloudStore(path,{maxProfiles:1,maxJournalBytes:2048});store.createProfile(key);
  assert.throws(()=>store.createProfile('w'.repeat(43)),error=>error.status===429);
  assert.throws(()=>store.write(key,{mutationId:randomUUID(),since:0,changes:[change('valid'),{kind:'history',id:'bad',value:{id:'bad',date:'invalid'}}]}));
  assert.equal(store.read(key).data.history.length,0);
  const large=row('too-big');large.note='я'.repeat(1600);
  assert.throws(()=>store.write(key,{mutationId:randomUUID(),since:0,changes:[change('valid'),{kind:'history',id:large.id,value:large}]}),error=>error.status===507);
  assert.equal(store.read(key).data.history.length,0);
  for(let i=0;i<230;i++)store.write(key,{mutationId:randomUUID(),since:0,changes:[change('one',i+1)]});
  store.close();store=null;
  const inspect=new DatabaseSync(path);assert.equal(inspect.prepare('SELECT count(*) AS n FROM record_backups').get().n,200);assert.ok(inspect.prepare('SELECT sum(bytes) AS n FROM record_backups').get().n<=2*1024*1024);inspect.close();
 } finally {store?.close();await rm(dir,{recursive:true,force:true});}
});
test('delta round trips combine separate preference edits and preserve an explicit reset',()=>{
 const base=emptyJournal(),first=structuredClone(base),second=structuredClone(base);
 first.settings.times.morning='09:00';second.settings.rest=90;
 const combined=applyChanges(applyChanges(base,makeChanges(base,first)),makeChanges(base,second));
 assert.equal(combined.settings.times.morning,'09:00');assert.equal(combined.settings.rest,90);
 const reset=structuredClone(combined);delete reset.settings.overrides.push;reset.settings.rest=60;
 assert.equal(applyChanges(combined,makeChanges(combined,reset)).settings.rest,60);
});

test('large notes are split by bytes as well as record count',()=>{
 const store=openCloudStore(':memory:');
 try {
  store.createProfile(key);const changes=Array.from({length:250},(_,i)=>({kind:'history',id:String(i),value:{...row(String(i)),note:'я'.repeat(1600)}}));
  const batch=changeBatch(changes);assert.ok(batch.length<250);assert.ok(Buffer.byteLength(JSON.stringify(batch))<BATCH_BYTES);
  store.write(key,{mutationId:randomUUID(),since:0,changes});
  const page=store.changes(key,0);assert.ok(page.hasMore);assert.ok(Buffer.byteLength(JSON.stringify(page))<BATCH_BYTES);
 } finally {store.close();}
});
