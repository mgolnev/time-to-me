import {normalizeBackup,sanitizeSettings} from './store.mjs';
import {DEFAULT_SETTINGS,BY_ID,PROGRAMS} from './program.mjs';
import {earliestVineActivation} from './vine-model.mjs';
export const BATCH_SIZE=250;
export const BATCH_BYTES=256*1024;
export const VINE_ACTIVATION_ID=JSON.stringify(['vineActivatedAt']);
export function changeBatch(changes) {
  const batch=[];let bytes=1024;
  for(const row of changes) {
    const size=new TextEncoder().encode(JSON.stringify(row)).length+1;
    if(batch.length&&(batch.length>=BATCH_SIZE||bytes+size>BATCH_BYTES))break;
    if(bytes+size>BATCH_BYTES)throw new Error('Запись слишком большая.');
    batch.push(row);bytes+=size;
  }
  return batch;
}
export const emptyJournal=()=>({version:1,settings:sanitizeSettings({}),events:[],history:[],session:null});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const recordKey=change=>change.kind+'\0'+change.id;
function settingRecords(settings) {
  const rows=[];
  for(const [name,value] of Object.entries(settings)) {
    if(name==='times') for(const [id,time] of Object.entries(value)) rows.push({kind:'settings',id:JSON.stringify([name,id]),value:time});
    else if(name==='overrides') for(const [id,fields] of Object.entries(value)) for(const [field,val] of Object.entries(fields)) rows.push({kind:'settings',id:JSON.stringify([name,id,field]),value:val});
    else rows.push({kind:'settings',id:JSON.stringify([name]),value});
  }
  return rows;
}
function records(data) {
  return new Map([...settingRecords(data.settings),...['events','history'].flatMap(kind=>[...data[kind]].reverse().map(value=>({kind,id:value.id,value})))].map(row=>[recordKey(row),row]));
}
export function makeChanges(base,draft) {
  const before=records(base),after=records(draft),changes=[];
  for(const [key,row] of after) {
    const previous=before.get(key)?.value;
    if(isVineActivation(row)&&earliestVineActivation(previous,row.value)!==row.value)continue;
    if(!same(previous,row.value))changes.push(row);
  }
  for(const [key,row] of before) if(!after.has(key)&&!isVineActivation(row)) changes.push({kind:row.kind,id:row.id,deleted:true});
  return changes;
}
export const isVineActivation=row=>row.kind==='settings'&&row.id===VINE_ACTIVATION_ID;
function settingPath(id) {
  const path=JSON.parse(id);
  if(!Array.isArray(path)||!path.every(x=>typeof x==='string')) throw new Error('Invalid setting.');
  if(path.length===1&&([...Object.keys(DEFAULT_SETTINGS),'audioConfirmed','audioSetupSeen','vineActivatedAt'].includes(path[0]))&&!['times','overrides'].includes(path[0])) return path;
  if(path.length===2&&path[0]==='times'&&PROGRAMS.some(p=>p.id===path[1])) return path;
  if(path.length===3&&path[0]==='overrides'&&Object.hasOwn(BY_ID,path[1])&&['amount','sets','disabled'].includes(path[2])) return path;
  throw new Error('Invalid setting.');
}
function setPreference(settings,path,value,deleted) {
  let target=settings;
  for(const part of path.slice(0,-1)) target=target[part]??=( {} );
  const field=path.at(-1);
  if(deleted) delete target[field];else target[field]=value;
}
export function normalizeChange(input) {
  if(!input||!['settings','events','history'].includes(input.kind)||typeof input.id!=='string'||!input.id.length||input.id.length>100) throw new Error('Invalid record.');
  const row={kind:input.kind,id:input.id};
  if(row.kind==='settings') {
    const path=settingPath(row.id);
    if(input.deleted===true) return {...row,deleted:true};
    const settings=sanitizeSettings({});setPreference(settings,path,input.value,false);
    const normalized=settingRecords(sanitizeSettings(settings)).find(item=>item.id===row.id);
    if(!normalized||!same(normalized.value,input.value)) throw new Error('Invalid preference.');
    return {...row,value:normalized.value};
  }
  if(input.deleted===true) return {...row,deleted:true};
  if(input.value?.id!==row.id) throw new Error('Record ID mismatch.');
  const data=emptyJournal();data[row.kind]=[input.value];
  return {...row,value:normalizeBackup(data)[row.kind][0]};
}
export function applyChanges(base,changes) {
  const next=structuredClone(base),maps={events:new Map(next.events.map(r=>[r.id,r])),history:new Map(next.history.map(r=>[r.id,r]))};
  for(const row of changes) {
    if(isVineActivation(row)) {
      const activation=earliestVineActivation(next.settings.vineActivatedAt,row.deleted?undefined:row.value);
      if(activation)next.settings.vineActivatedAt=activation;
    }
    else if(row.kind==='settings') setPreference(next.settings,settingPath(row.id),row.value,row.deleted);
    else if(row.deleted) maps[row.kind].delete(row.id);
    else maps[row.kind].set(row.id,row.value);
  }
  // Deterministic order across devices, including imported rows without a time.
  const newest=(a,b)=>b.date.localeCompare(a.date)||(b.time||'99').localeCompare(a.time||'99')||b.id.localeCompare(a.id);
  next.history=[...maps.history.values()].sort(newest);next.events=[...maps.events.values()].sort(newest);
  return normalizeBackup(next);
}
export function reconcile(assumed,current,remote,remoteDeletes=[]) {
  const removed=new Set(remoteDeletes.map(recordKey));
  const merged=applyChanges(remote,makeChanges(assumed,current).filter(row=>!removed.has(recordKey(row))));
  const activation=earliestVineActivation(current.settings.vineActivatedAt,merged.settings.vineActivatedAt);
  if(activation)merged.settings.vineActivatedAt=activation;
  return merged;
}
