import {mkdtemp,stat,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {openCloudStore,cloudData} from '../app/cloud-store.mjs';
import {makeChanges} from '../app/dist/sync-model.mjs';
import {freshDB} from '../app/dist/store.mjs';
import {buildPlan} from '../app/dist/engine.mjs';
const dir=await mkdtemp(join(tmpdir(),'sqlite-size-'));
const result=[];
try {
 for(const count of [730,3650,10000]) {
  const path=join(dir,count+'.sqlite'),store=openCloudStore(path);
  const data={...freshDB(),events:[],history:[],session:null};
  const plan=buildPlan('upper',data.settings);
  for(let i=0;i<count;i++) data.history.push({id:'63b8b34f-1234-4bad-8400-'+String(i).padStart(12,'0'),date:'2026-12-09',type:'upper',time:'17:00',seconds:1200,items:plan.items.map(x=>({id:x.id,status:'timer',sets:x.sets,weight:x.weight||0,reps:x.amount,rightReps:x.bilateral?x.amount:undefined}))});
  const normalized=cloudData(data),bytes=Buffer.byteLength(JSON.stringify(normalized));
  store.create('a'.repeat(43),normalized);
  let base=normalized;
  for(let i=0;i<12;i++) {const next=structuredClone(base);next.settings.rest=i%2?60:90;store.merge('a'.repeat(43),base,next);base=next;}
  store.close();
  const next=structuredClone(base);next.history.unshift({...next.history[0],id:'one-new-workout'});
  const packet={protocol:2,mutationId:'sample-mutation-00001',since:count,changes:makeChanges(base,next)};
  result.push({workouts:count,journalBytes:bytes,sqliteBytes:(await stat(path)).size,deltaRequestBytes:Buffer.byteLength(JSON.stringify(packet)),oldRequestBytes:Buffer.byteLength(JSON.stringify({base,draft:base}))});
 }
 console.log(JSON.stringify(result,null,2));
} finally {await rm(dir,{recursive:true,force:true});}
