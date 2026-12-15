import {DEFAULT_SETTINGS,INITIAL_EVENTS,INITIAL_HISTORY,REST_OPTIONS,PROGRAMS,EVENT_TYPES,BY_ID,LABELS,maxExerciseAmount} from './program.mjs';
import {sanitizeBreathing,BREATH_BY_ID} from './breathing-model.mjs';
import {earliestVineActivation,normalizeVineTimestamp,validCalendarDate} from './vine-model.mjs';

export const STORAGE_KEY = 'vremya-db-v1';
export const freshDB = () => ({version:1,settings:structuredClone(DEFAULT_SETTINGS),events:structuredClone(INITIAL_EVENTS),history:structuredClone(INITIAL_HISTORY),session:null});
export const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2);
export const validDate = validCalendarDate;
const validTime = value => typeof value==='string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const count = (value,min,max) => Number.isInteger(value) && value>=min && value<=max;
const exists = (object,key) => Object.hasOwn(object,key);
const object = value => value && typeof value==='object' && !Array.isArray(value);
const text = (value,max) => typeof value==='string' ? value.slice(0,max) : '';

export function sanitizeSettings(input) {
  const x = object(input)?input:{};
  const settings = structuredClone(DEFAULT_SETTINGS);
  const activation=normalizeVineTimestamp(x.vineActivatedAt);
  if(activation)settings.vineActivatedAt=activation;
  settings.breathing=sanitizeBreathing(x.breathing);
  for (const key of ['rest','morningRest']) if (REST_OPTIONS.includes(x[key])) settings[key]=x[key];
  for (const key of ['down','up']) if (count(x[key],1,10)) settings[key]=x[key];
  for (const key of ['sounds','voice','wake','abduction','music','audioConfirmed','audioSetupSeen']) if (typeof x[key]==='boolean') settings[key]=x[key];
  for (const program of PROGRAMS) if (validTime(x.times?.[program.id])) settings.times[program.id]=x.times[program.id];
  for (const [key,val] of Object.entries(x.overrides||{})) {
    if (!exists(BY_ID,key) || !object(val)) continue;
    const row={};
    if (count(val.amount,1,maxExerciseAmount(BY_ID[key]))) row.amount=val.amount;
    if (count(val.sets,1,10)) row.sets=val.sets;
    if (val.disabled===true) row.disabled=true;
    if (val.disabled===false&&BY_ID[key].defaultDisabled) row.disabled=false;
    if (Object.keys(row).length) settings.overrides[key]=row;
  }
  return settings;
}
function bounded(x,min,max) {
  return typeof x==='number' && Number.isFinite(x) && x>=min && x<=max;
}
function sanitizeRow(x, log=false) {
  if (!object(x)||!validDate(x.date)||!exists(EVENT_TYPES,x.type)) throw new Error('В копии есть запись с неизвестной датой или типом.');
  const row={id:text(x.id,100)||uid(),date:x.date,type:x.type};
  if (validTime(x.time)) row.time=x.time;
  for (const [key,max] of Object.entries({coach:100,note:1600})) if (text(x[key],max)) row[key]=text(x[key],max);
  for (const [key,min,max] of [['minutes',0,1440],['intensity',1,10],['cost',0,10000000]]) if (bounded(x[key],min,max)) row[key]=x[key];
  if (!log) return row;
  const completedAt=normalizeVineTimestamp(x.completedAt);
  if(completedAt)row.completedAt=completedAt;
  if(validDate(x.completedDate))row.completedDate=x.completedDate;
  if(x.vineEligible===true)row.vineEligible=true;
  if (text(x.planId,100)) row.planId=text(x.planId,100);
  for (const [key,min,max] of [['seconds',0,86400],['difficulty',1,10],['standing',0,600]]) if (bounded(x[key],min,max)) row[key]=x[key];
  if (x.stopped===true) row.stopped=true;
  if(x.type==='breathing') {
    if(Object.hasOwn(BREATH_BY_ID,x.practice))row.practice=x.practice;
    for(const [key,min,max] of [['plannedSeconds',1,600],['actualSeconds',0,624],['inhale',2,8],['exhale',2,10],['cycles',0,156]]) {
      if(bounded(x[key],min,max))row[key]=x[key];
    }
    if(['completed','stopped'].includes(x.status))row.status=x.status;
    if(['calmer','same','disliked'].includes(x.feeling))row.feeling=x.feeling;
    if(typeof x.startedAt==='string'&&Number.isFinite(Date.parse(x.startedAt)))row.startedAt=new Date(x.startedAt).toISOString();
  }
  if (x.type==='morning'&&typeof x.programVersion==='string'&&/^\d{1,2}\.\d{1,2}$/.test(x.programVersion)) row.programVersion=x.programVersion;
  for (const key of Object.keys(LABELS)) if (['good','mild','strong'].includes(x[key])) row[key]=x[key];
  if (Array.isArray(x.items)) row.items=x.items.filter(item=>object(item)&&exists(BY_ID,item.id)).slice(0,24).map(item=>{
    const entry={id:item.id};
    if (['timer','skipped','partial','notStarted'].includes(item.status)) entry.status=item.status;
    for (const [key,max] of [['reps',999],['rightReps',999],['sets',99],['weight',1000]]) if (bounded(item[key],0,max)) entry[key]=item[key];
    return entry;
  });
  return row;
}
const oldStrengthSlots = new Map([
  ['sample-wed-l',['2026-12-09','lower','12:00']],
  ['sample-wed-u',['2026-12-09','upper','17:00']],
  ['sample-sun-l',['2026-12-13','lower','12:00']],
  ['sample-sun-u',['2026-12-13','upper','17:00']]
]);
function isUnchangedStrengthSlot(row) {
  const slot=oldStrengthSlots.get(row.id);
  return slot && Object.keys(row).length===4 &&
    row.date===slot[0] && row.type===slot[1] && row.time===slot[2];
}
export function normalizeBackup(data) {
  if (!object(data)||data.version!==1||!object(data.settings)||!Array.isArray(data.events)||!Array.isArray(data.history)) {
    throw new Error('Файл не похож на резервную копию «Время для себя».');
  }
  const dedup = rows => [...new Map(rows.map(row=>[row.id,row])).values()];
  return {version:1,settings:sanitizeSettings(data.settings),events:dedup(data.events.map(row=>sanitizeRow(row))).filter(row=>!isUnchangedStrengthSlot(row)),
    history:dedup(data.history.map(row=>sanitizeRow(row,true))),session:null};
}
export function parseLocal(raw) {
  const original=JSON.parse(raw);
  const db=normalizeBackup(original);
  const s=original.session;
  if (s && PROGRAMS.some(item=>item.id===s.id) && s.cursor>=0 && Array.isArray(s.items) && Array.isArray(s.phases) &&
      s.items.every(item=>exists(BY_ID,item.id)) && s.phases[s.cursor] && typeof s.deadline==='number') db.session=s;
  return db;
}

// Apply only the local delta to the latest snapshot. A plan edit cannot overwrite newer facts from another tab.
function mergeRows(base,draft,stored) {
  const before=new Map(base.map(row=>[row.id,row]));
  const wanted=new Map(draft.map(row=>[row.id,row]));
  const result=new Map(stored.map(row=>[row.id,row]));
  for(const id of before.keys()) if(!wanted.has(id)) result.delete(id);
  for(const [id,row] of wanted) if(JSON.stringify(before.get(id))!==JSON.stringify(row)) result.set(id,row);
  const order=[...draft.filter(row=>!before.has(row.id)).map(row=>row.id),...stored.map(row=>row.id),...draft.map(row=>row.id)];
  return [...new Set(order)].filter(id=>result.has(id)).map(id=>result.get(id));
}
export function mergeState(base,draft,stored) {
  const next=structuredClone(stored);
  for(const key of ['settings','events','history','session']) {
    if(JSON.stringify(base[key])===JSON.stringify(draft[key])) continue;
    next[key]=['events','history'].includes(key)?mergeRows(base[key],draft[key],stored[key]):structuredClone(draft[key]);
  }
  const activation=earliestVineActivation(base.settings.vineActivatedAt,draft.settings.vineActivatedAt,stored.settings.vineActivatedAt);
  if(activation)next.settings.vineActivatedAt=activation;
  else delete next.settings.vineActivatedAt;
  if(next.session&&next.history.some(row=>row.id===next.session.stamp)) next.session=null;
  return next;
}
export function appendActivity(db,row,planId) {
  if(!db.history.some(item=>item.id===row.id)) db.history.unshift({...row,...(planId?{planId}:{})});
  return db;
}
