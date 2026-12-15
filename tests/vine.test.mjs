import test from 'node:test';
import assert from 'node:assert/strict';
import {vineDateKey,vineProgress,vineTransition} from '../app/dist/vine-model.mjs';
import {freshDB,normalizeBackup,mergeState} from '../app/dist/store.mjs';
import {emptyJournal,makeChanges,applyChanges,reconcile} from '../app/dist/sync-model.mjs';
import {openCloudStore} from '../app/cloud-store.mjs';

const activation='2026-12-01T10:00:00.000Z';
const row=(id,completedDate,extra={})=>({id,date:completedDate,type:'morning',seconds:120,completedAt:`${completedDate}T12:00:00.000Z`,completedDate,vineEligible:true,...extra});

test('vine date key follows the selected local timezone, including date rollover',()=>{
 assert.equal(vineDateKey(new Date('2026-12-15T23:30:00.000Z'),'Europe/Moscow'),'2026-12-16');
 assert.equal(vineDateKey(new Date('2026-12-15T23:30:00.000Z'),'America/Los_Angeles'),'2026-12-15');
});

test('growth counts unique eligible completion dates after activation, not activity rows',()=>{
 const history=[
  row('old','2026-11-30'),
  row('before-activation','2026-12-01',{completedAt:'2026-12-01T09:59:59.000Z'}),
  row('first','2026-12-01'),row('duplicate-date','2026-12-01'),
  row('partial','2026-12-02',{vineEligible:false}),
  row('second','2026-12-03'),row('third','2026-12-05')
 ];
 const p=vineProgress(history,activation);
 assert.equal(p.totalDays,3);
 assert.deepEqual(p.days.map(d=>d.date),['2026-12-01','2026-12-03','2026-12-05']);
 assert.equal(p.days[0].activityIds.length,2);
});

test('breathing partials and explicit ineligible rows do not grow the vine',()=>{
 const history=[
  row('partial','2026-12-02',{type:'breathing',status:'stopped',vineEligible:false}),
  row('breath-complete','2026-12-03',{type:'breathing',status:'completed',plannedSeconds:180,actualSeconds:180,vineEligible:true})
 ];
 assert.deepEqual(vineProgress(history,activation).days.map(d=>d.date),['2026-12-03']);
});

test('extra same-date completions add leaves and later completions sway the last leaf',()=>{
 let before=vineProgress([],activation),after=vineProgress([row('a','2026-12-01')],activation);
 assert.deepEqual(vineTransition(before,after,row('a','2026-12-01')),{mode:'growth',branch:1,stage:1,extraLeaf:0,milestone:null});
 before=after;
 after=vineProgress([row('a','2026-12-01'),row('b','2026-12-01')],activation);
 assert.equal(vineTransition(before,after,row('b','2026-12-01')).mode,'leaf');
 before=after;
 after=vineProgress([row('a','2026-12-01'),row('b','2026-12-01'),row('c','2026-12-01'),row('d','2026-12-01')],activation);
 assert.equal(vineTransition(before,after,row('d','2026-12-01')).mode,'sway');
});

test('stages 14, 21, 22, 42, and 63 produce stable branches and bloom dates',()=>{
 const history=Array.from({length:63},(_,i)=>row(`day-${i+1}`,new Date(Date.UTC(2026,11,1+i)).toISOString().slice(0,10)));
 const p=vineProgress(history,activation);
 for(const [days,branch,stage] of [[14,1,14],[21,1,21],[22,2,1],[42,2,21],[63,3,21]]) {
  const got=vineProgress(history.slice(0,days),activation);
  assert.equal(got.totalDays,days);assert.equal(got.branch,branch);assert.equal(got.stage,stage);
 }
 assert.deepEqual(p.blooms.map(x=>[x.branch,x.date]),[[1,'2026-12-21'],[2,'2027-01-11'],[3,'2027-02-01']]);
 assert.equal(vineTransition(vineProgress(history.slice(0,20),activation),vineProgress(history.slice(0,21),activation),history[20]).milestone,'full-bloom');
 assert.equal(vineTransition(vineProgress(history.slice(0,21),activation),vineProgress(history.slice(0,22),activation),history[21]).stage,1);
});

test('vine activation and completion metadata survive backup, local merge, and sync diff/apply',()=>{
 const base=freshDB();
 base.settings.vineActivatedAt=activation;
 base.history=[row('practice','2026-12-01')];
 const normalized=normalizeBackup(JSON.parse(JSON.stringify(base)));
 assert.equal(normalized.settings.vineActivatedAt,activation);
 assert.equal(normalized.history[0].completedAt,base.history[0].completedAt);
 assert.equal(normalized.history[0].completedDate,'2026-12-01');
 assert.equal(normalized.history[0].vineEligible,true);
 const draft=structuredClone(normalized);draft.history.push(row('second','2026-12-03'));
 const merged=mergeState(normalized,draft,normalized);
 assert.equal(merged.history.length,2);
 const changes=makeChanges(emptyJournal(),merged);
 const remote=applyChanges(emptyJournal(),changes);
 assert.equal(remote.settings.vineActivatedAt,activation);
 assert.equal(remote.history.length,2);
 const concurrent=structuredClone(merged);concurrent.history.push(row('remote','2026-12-04'));
 const roundTrip=reconcile(merged,concurrent,remote);
 assert.deepEqual(new Set(roundTrip.history.map(x=>x.id)),new Set(['practice','second','remote']));
});

test('a later or deleted activation from an offline browser cannot replace the original',()=>{
 const store=openCloudStore(':memory:');
 const key='v'.repeat(43), id=JSON.stringify(['vineActivatedAt']);
 const original={kind:'settings',id,value:activation};
 try {
  store.createProfile(key);
  store.write(key,{mutationId:'later-activation',since:0,changes:[{...original,value:'2026-12-03T10:00:00.000Z'}]});
  store.write(key,{mutationId:'earliest-activation',since:0,changes:[original]});
  store.write(key,{mutationId:'offline-activation',since:0,changes:[{...original,value:'2026-12-04T10:00:00.000Z'}]});
  store.write(key,{mutationId:'remove-activation',since:0,changes:[{kind:'settings',id,deleted:true}]});
  assert.equal(store.read(key).data.settings.vineActivatedAt,activation);
 } finally {store.close();}
});
