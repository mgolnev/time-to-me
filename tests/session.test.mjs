import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPlan,startSession,advance,togglePause,addTime,catchUp,restartPhase,skipExercise} from '../app/dist/engine.mjs';
import {sessionView,runner,workDetail} from '../app/dist/session-view.mjs';
import {DEFAULT_SETTINGS,FOOT_IDS,PROGRAM} from '../app/dist/program.mjs';
import {freshDB,parseLocal} from '../app/dist/store.mjs';
import {applyChanges,makeChanges,normalizeChange} from '../app/dist/sync-model.mjs';
import {isPartial,progressSummary} from '../app/dist/progress.mjs';
const settings=structuredClone(DEFAULT_SETTINGS);
const make=()=>startSession('upper',buildPlan('upper',settings),'test','2026-12-08',1000);
function at(kind){const s=make();s.cursor=s.phases.findIndex(p=>p.kind===kind);assert.ok(s.cursor>=0);s.deadline=16000;return s;}
test('rest previews the next exercise without changing the current index',()=>{
 const s=at('rest'),v=sessionView(s,1000);
 assert.equal(v.title,'Отдых');assert.equal(v.item,s.items[v.phase.index]);
 assert.equal(v.upcoming,s.items[v.phase.index+1]);assert.equal(v.left,15);
 const html=runner(s,settings);
 assert.ok(html.indexOf('runner-next runner-plate')<html.indexOf('runner-panel'));assert.ok(!html.includes('rest-scene'));assert.equal(html.split('id="next-exercise-name"').length,2);assert.ok(!html.includes('Восстанови дыхание'));assert.ok(!html.includes('До конца отдыха'));assert.ok(html.includes('runner-next'));
 assert.ok(html.includes('Начать упражнение'));assert.ok(html.includes('+15 сек. отдыха'));
});
test('between sets keeps the same exercise and previews the correct set',()=>{
 const custom=structuredClone(settings);custom.overrides.push={sets:2};
 const s=startSession('upper',buildPlan('upper',custom),'test','2026-12-08',1000);
 s.cursor=s.phases.findIndex(p=>p.kind==='between');s.deadline=16000;
 const v=sessionView(s,1000);assert.ok(v.rest);assert.equal(v.upcoming,v.item);assert.equal(v.nextWork.set,2);
 const html=runner(s,custom);assert.ok(html.includes('Далее · подход 2'));assert.ok(html.indexOf('next-exercise-name')<html.indexOf('runner-panel'));
});
test('pause freezes both clocks, added time survives resume',()=>{
 const s=make();togglePause(s,2000);
 const before=sessionView(s,2000),later=sessionView(s,50000);
 assert.equal(before.left,later.left);assert.equal(before.remaining,later.remaining);assert.equal(later.title,before.title);assert.ok(later.paused);
 addTime(s,15);assert.equal(sessionView(s,50000).remaining,before.remaining+15);
 togglePause(s,50000);assert.equal(sessionView(s,50000).left,before.left+15);
});
test('bilateral side transition names the correct side',()=>{
 const s=at('side'),v=sessionView(s,1000);
 assert.equal(v.title,'Смени сторону');assert.equal(v.instruction,'Правая сторона');assert.equal(v.nextWork.side,'right');
});
test('background catch-up and completion preserve engine semantics',()=>{
 const s=make();const total=s.phases.reduce((n,p)=>n+p.seconds,0);
 assert.ok(catchUp(s,1000+total*1000));assert.equal(s.ended,1000+total*1000);
 assert.equal(s.cursor,s.phases.length);
});
test('existing data migrates to music mode without losing history or session',()=>{
 const db=freshDB();delete db.settings.music;db.settings.voice=true;db.session=make();
 const updated=parseLocal(JSON.stringify(db));assert.equal(updated.settings.music,true);
 assert.equal(updated.settings.voice,true);assert.deepEqual(updated.history,db.history);assert.deepEqual(updated.session,db.session);
});
test('all planned states render and transition without undefined data',()=>{
 const s=make();let count=0;
 while(s.ended===null){const v=sessionView(s,1000);const html=runner(s,settings);assert.ok(!html.includes('undefined'));assert.ok(v.remaining>=v.left);advance(s,1000);count++;}
 assert.equal(count,s.phases.length);
});

test('hip session tracks the timed warm-up and both stretch stages in the journal',()=>{
 const plan=buildPlan('hip',settings);
 const work=plan.phases.filter(phase=>phase.kind==='work');
 assert.deepEqual(work.slice(0,3).map(phase=>[plan.items[phase.index].id,phase.side,phase.seconds]),[
  ['warmup-walk',null,300],['hip-flexor-dynamic','left',24],['hip-flexor-dynamic','right',24]
 ]);
 assert.deepEqual(work.slice(-4).map(phase=>[plan.items[phase.index].id,phase.side,phase.seconds]),[
  ['hip-flexor','left',20],['hip-flexor','right',20],['hip-flexor','left',20],['hip-flexor','right',20]
 ]);
 const db=freshDB();
 db.session=startSession('hip',plan,'hip-fact','2026-12-08',1000);
 const {session}=parseLocal(JSON.stringify(db));
 const html=runner(session,settings);
 assert.match(html,/Начни с лёгкого темпа/);
 assert.doesNotMatch(html,/warmup-walk\.webp/);
 assert.ok(catchUp(session,1000+plan.seconds*1000));
 db.history.unshift({id:session.stamp,date:session.date,type:'hip',seconds:plan.seconds,items:Object.entries(session.results).map(([id,status])=>({id,status}))});
 db.session=null;
 const [row]=parseLocal(JSON.stringify(db)).history;
 assert.deepEqual(row.items,plan.items.map(({id})=>({id,status:'timer'})));
});

test('rest pause retains the phase identity and describes the resume action',()=>{
 const s=at('rest');togglePause(s,1000);const v=sessionView(s,1000);
 assert.equal(v.title,'Отдых');assert.ok(v.paused);
 const html=runner(s,settings);assert.ok(html.includes('Продолжить отдых'));assert.ok(html.includes('На паузе'));
});

test('restarting a phase restores its timer without losing completed work or leaving pause',()=>{
 for(const kind of ['work','rest','side']) {
  for(const paused of [false,true]) {
   const s=at(kind),cursor=s.cursor;
   s.results={push:'timer'};
   if(paused) togglePause(s,2000);
   const pauseAt=s.pauseAt;
   addTime(s,15);
   restartPhase(s,5000);
   assert.equal(s.cursor,cursor);
   assert.equal(sessionView(s,5000).left,s.phases[cursor].seconds);
   assert.equal(s.paused!==null,paused);
   assert.equal(s.pauseAt,pauseAt);
   assert.deepEqual(s.results,{push:'timer'});
   if(paused) {togglePause(s,9000);assert.equal(sessionView(s,9000).left,s.phases[cursor].seconds);}
  }
 }
});

test('morning 1.4 appends the enabled foot stretches in order with the prescribed doses',()=>{
 const plan=buildPlan('morning',settings);
 assert.equal(PROGRAM.morning.time,'08:00');
 assert.deepEqual(plan.items.map(item=>item.id),[
  'breathing','tilt-floor','tilt-wall','cat-cow','book','hip-flexor','quad','child',...FOOT_IDS.slice(0,4)
 ]);
 const footWork=plan.phases.filter(phase=>phase.kind==='work'&&FOOT_IDS.includes(plan.items[phase.index].id));
 const dose=id=>footWork.filter(phase=>plan.items[phase.index].id===id).map(phase=>[phase.side,phase.seconds]);
 assert.deepEqual(dose('plantar-fascia'),[['left',20],['right',20],['left',20],['right',20],['left',20],['right',20]]);
 assert.deepEqual(dose('heel-sit'),[[null,20],[null,20]]);
 for (const id of ['calf-stretch','soleus-stretch']) assert.deepEqual(dose(id),[['left',30],['right',30]]);
 assert.equal(plan.seconds,1047);
 for (const id of ['lower','upper','hip']) assert.ok(buildPlan(id,settings).items.every(item=>!FOOT_IDS.includes(item.id)));
});

test('enabled strengthening, dosage edits and dynamic counters survive journal sync',()=>{
 const base=freshDB();
 const draft=structuredClone(base);
 draft.settings.overrides={
  'heel-sit':{disabled:true},'calf-stretch':{amount:25,sets:2},
  'short-foot':{disabled:false},'toe-yoga':{disabled:false}
 };
 const synced=applyChanges(base,makeChanges(base,draft).map(normalizeChange));
 const plan=buildPlan('morning',synced.settings);
 assert.ok(!plan.items.some(item=>item.id==='heel-sit'));
 assert.deepEqual(plan.phases.filter(phase=>phase.kind==='work'&&plan.items[phase.index].id==='calf-stretch')
  .map(({seconds})=>seconds),[25,25,25,25]);
 const session=startSession('morning',plan,'foot-timer','2026-12-11',1000);
 function checkCounter(id,seconds,cues) {
  const index=plan.items.findIndex(item=>item.id===id);
  const sides=plan.phases.filter(phase=>phase.index===index&&phase.kind==='work');
  assert.deepEqual(sides.map(p=>[p.side,p.seconds]),[['left',seconds],['right',seconds]]);
  session.cursor=plan.phases.indexOf(sides[0]);
  session.deadline=1000+seconds*1000;
  for (const [elapsed,cue] of cues) assert.equal(workDetail(session,sides[0],plan.items[index],1000+elapsed*1000),cue);
 }
 checkCounter('short-foot',59,[[0,'Удерживай 5 с · 1 из 10'],[5,'Расслабься 1 с · 1 из 10'],[6,'Удерживай 5 с · 2 из 10'],[58,'Удерживай 1 с · 10 из 10']]);
 checkCounter('toe-yoga',40,[[0,'Цикл 1 из 10'],[4,'Цикл 2 из 10'],[39,'Цикл 10 из 10']]);
 assert.deepEqual(parseLocal(JSON.stringify({...synced,session})).session,session);
});

test('morning skips persist per exercise and earn progress after completed work',()=>{
 const db=freshDB();
 const plan=buildPlan('morning',db.settings);
 const session=startSession('morning',plan,'morning-fact','2026-12-11',1000);
 assert.equal(session.programVersion,'1.4');
 while (session.ended===null) {
  const current=session.phases[session.cursor];
  if(current.kind==='prep'&&session.items[current.index].id==='heel-sit') skipExercise(session,session.deadline);
  else advance(session,session.deadline);
 }
 assert.equal(session.results['heel-sit'],'skipped');
 assert.equal(session.results['soleus-stretch'],'timer');
 const row={id:session.stamp,type:session.id,date:session.date,programVersion:session.programVersion,
  items:plan.items.map(({id})=>({id,status:session.results[id]}))};
 const saved=normalizeChange({kind:'history',id:row.id,value:row}).value;
 assert.deepEqual(saved,row);
 assert.ok(!isPartial(saved));
 assert.ok(progressSummary([saved],row.date).unlocked.has('first'));
 assert.ok(isPartial({...saved,programVersion:undefined}));
 assert.ok(isPartial({...saved,stopped:true}));
 assert.ok(isPartial({...saved,items:[{id:'heel-sit',status:'skipped'}]}));
});
