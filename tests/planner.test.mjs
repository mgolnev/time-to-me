import test from 'node:test';
import assert from 'node:assert/strict';
import {freshDB,appendActivity,mergeState,parseLocal} from '../app/dist/store.mjs';
import {dayPlan,schedule,completedOn} from '../app/dist/planner.mjs';
import {habitDays} from '../app/dist/habits.mjs';
import {progressSummary,lifetimeTotals,hasEffort} from '../app/dist/progress.mjs';
const empty=()=>({...freshDB(),events:[],history:[]});
const date='2026-12-08';
test('recording without a plan survives adding, moving and deleting a plan',()=>{
 const db=empty();appendActivity(db,{id:'fact',date,type:'upper',seconds:600});
 const before=JSON.stringify(db.history),stats=progressSummary(db.history,date).weekSeconds;
 db.events.push({id:'plan',date,type:'upper',time:'17:00'});
 assert.equal(dayPlan(db,date,date).filter(row=>row.type==='upper').length,1);
 assert.equal(dayPlan(db,date,date).find(row=>row.type==='upper').status,'done');
 db.events[0].date='2026-12-10';db.events=[];
 assert.equal(JSON.stringify(db.history),before);assert.equal(progressSummary(db.history,date).weekSeconds,stats);assert.ok(completedOn(db,'upper',date));
});
test('completion preserves the appointment; its status is derived from the journal',()=>{
 const db=empty();db.events=[{id:'p',date,type:'upper'}];appendActivity(db,{id:'f',date,type:'upper'},'p');
 assert.equal(db.events.length,1);assert.equal(db.history[0].planId,'p');
 assert.equal(parseLocal(JSON.stringify(db)).history[0].planId,'p');
});
test('the default forecast needs no manual entries and leaves full calendar days between loads',()=>{
 const db=empty();const days=schedule(db,date,'2026-12-24',date);
 const work=[...days].filter(([,rows])=>rows.some(row=>['lower','upper'].includes(row.type)&&row.automatic));
 assert.ok(work.length>=5);assert.equal(db.events.length,0);assert.equal(db.history.length,0);
 for(let i=1;i<work.length;i++) {
  assert.ok((Date.parse(work[i][0])-Date.parse(work[i-1][0]))/86400000>=2);
  assert.notEqual(work[i][1].find(x=>['lower','upper'].includes(x.type)).type,work[i-1][1].find(x=>['lower','upper'].includes(x.type)).type);
 }
 assert.ok([...days.values()].every(rows=>rows.some(row=>row.type==='morning')));
});
test('actual unplanned work and padel move future strength rather than adding a backlog',()=>{
 const db=empty();db.history=[{id:'f',date,type:'upper',seconds:600}];db.events=[{id:'p',date:'2026-12-10',type:'lesson'},{id:'r',date:'2026-12-12',type:'rest'}];
 const days=schedule(db,date,'2026-12-15',date);
 for(const d of [date,'2026-12-09','2026-12-10','2026-12-11','2026-12-12']) assert.ok(!days.get(d).some(row=>['lower','upper'].includes(row.type)&&row.automatic));
 assert.equal(days.get('2026-12-13').find(row=>row.type==='lower').automatic,true);
 assert.ok(!days.get('2026-12-12').some(row=>row.type==='morning'));
});
test('the optional hip program stays out of automatic rotation and reserves recovery when planned or recorded',()=>{
 const db=empty();
 const tomorrow='2026-12-09';
 const hasAutomaticStrength=rows=>rows.some(row=>row.automatic&&['hip','lower','upper'].includes(row.type));
 assert.ok([...schedule(db,date,'2026-12-20',date).values()].every(rows=>rows.every(row=>row.type!=='hip')));
 db.events.push({id:'hip-plan',date,type:'hip'});
 assert.equal(dayPlan(db,date,date).find(row=>row.type==='hip').status,'planned');
 assert.ok(!hasAutomaticStrength(dayPlan(db,date,date)));
 assert.ok(!hasAutomaticStrength(dayPlan(db,tomorrow,date)));
 db.events=[];
 db.history.push({id:'hip-fact',date,type:'hip',seconds:900});
 assert.ok(!hasAutomaticStrength(dayPlan(db,tomorrow,tomorrow)));
 assert.equal(lifetimeTotals(db.history,tomorrow).seconds,900);
});
test('partial effort is tracked without pretending a full session was completed',()=>{
 const db=empty();db.history=[{id:'p',date,type:'upper',seconds:120,stopped:true,items:[{id:'push',status:'partial'}]}];
 const day=habitDays(db.history,date).at(-1);assert.equal(day.count,0);assert.equal(day.partial,1);
 assert.equal(dayPlan(db,date,date).find(row=>row.type==='upper').status,'partial');
 assert.ok(!dayPlan(db,'2026-12-09',date).some(row=>['lower','upper'].includes(row.type)&&row.automatic));
});
test('a stale tab editing its plan cannot erase a newly recorded workout',()=>{
 const base=empty(),stored=structuredClone(base),draft=structuredClone(base);
 appendActivity(stored,{id:'new',date,type:'upper',seconds:600});draft.events.push({id:'p',date,type:'lower'});
 const merged=mergeState(base,draft,stored);assert.equal(merged.history[0].id,'new');assert.equal(merged.events[0].id,'p');
});
test('concurrent journal additions merge, while deliberate removal stays deliberate',()=>{
 const base=empty();base.history=[{id:'old',date,type:'morning'}];
 const stored=structuredClone(base),draft=structuredClone(base);
 stored.history.unshift({id:'remote',date,type:'upper'});draft.history.unshift({id:'local',date,type:'lower'});
 const merged=mergeState(base,draft,stored);assert.deepEqual(new Set(merged.history.map(x=>x.id)),new Set(['old','local','remote']));
 const edited=structuredClone(merged);edited.history=edited.history.filter(x=>x.id!=='old');
 assert.ok(!mergeState(merged,edited,merged).history.some(x=>x.id==='old'));
});
test('an old timer tab cannot resurrect a session already recorded as finished',()=>{
 const base=empty();base.session={stamp:'s',cursor:0};const draft=structuredClone(base);draft.session.cursor=1;
 const stored=structuredClone(base);stored.session=null;stored.history=[{id:'s',date,type:'upper'}];
 assert.equal(mergeState(base,draft,stored).session,null);
});

test('cumulative progress does not disappear when an activity leaves the seven-day graph',()=>{
 const history=[{id:'a',date:'2026-12-02',type:'upper',seconds:600}];
 assert.equal(lifetimeTotals(history,'2026-12-08').seconds,600);
 assert.equal(lifetimeTotals(history,'2026-12-09').seconds,600);
 assert.ok(habitDays(history,'2026-12-09').every(day=>day.count===0));
});

test('known partial time survives old metadata with no remaining exercise items',()=>{
 assert.ok(hasEffort({stopped:true,seconds:120,items:[]}));
 assert.ok(!hasEffort({stopped:true,seconds:5,items:[{id:'push',status:'notStarted'}]}));
});
