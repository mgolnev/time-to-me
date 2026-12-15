import test from 'node:test';
import assert from 'node:assert/strict';
import {createBreathing} from '../app/dist/breathing.mjs';
import {emptyJournal} from '../app/dist/sync-model.mjs';

function fixture(saved=new Map(),initial=emptyJournal()) {
  let time=0,id=0,module;const frames=new Map(),nodes=new Map(),previous=new Map(),db=initial;
  const state={renders:0,saves:0,workoutPauses:0,notices:[],modal:null};
  const location={hash:'#breathing'},document={visibilityState:'visible',querySelector:()=>null,getElementById:name=>{
    if(!nodes.has(name))nodes.set(name,{textContent:''});return nodes.get(name);
  }};
  const globals={window:{performance:{now:()=>time},matchMedia:()=>({matches:false})},document,location,
    history:{pushState:(a,b,hash)=>{location.hash=hash;}},
    sessionStorage:{getItem:key=>saved.get(key)||null,setItem:(key,value)=>saved.set(key,value),removeItem:key=>saved.delete(key)},
    requestAnimationFrame:callback=>{frames.set(++id,callback);return id;},cancelAnimationFrame:key=>frames.delete(key)};
  for(const [key,value] of Object.entries(globals)){previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});}
  module=createBreathing({read:()=>db,save:()=>state.saves++,go:next=>{location.hash='#'+next;module.routeChanged();state.renders++;module.mounted();},
    render:()=>{state.renders++;module.mounted();},notice:message=>state.notices.push(message),modal:(title,body)=>{state.modal={title,body};},closeModal:()=>{state.modal=null;},pauseWorkout:()=>state.workoutPauses++});
  return {module,db,state,document,location,nodes,saved,
    async flush(){await new Promise(resolve=>setImmediate(resolve));},
    tick(milliseconds){time+=milliseconds;const current=[...frames.values()];frames.clear();current.forEach(callback=>callback());},
    cleanup(){module.dispose();for(const [key,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}}
  };
}
test('pause, mute, rerender, background, reload and manual resume preserve one phase and one history row',async()=>{
  const f=fixture();
  try {
    f.module.handlers['breath-start']();await f.flush();
    assert.equal(f.location.hash,'#breathing-session');assert.equal(f.module.running,true);assert.equal(f.state.workoutPauses,1);
    f.tick(2250);assert.equal(f.nodes.get('breath-phase').textContent,'Вдох');assert.equal(f.nodes.get('breath-phase-time').textContent,'3 сек');
    f.module.handlers['breath-sound']();f.module.mounted();assert.equal(f.nodes.get('breath-phase-time').textContent,'3 сек');
    f.module.handlers['breath-pause']();f.tick(12000);assert.equal(f.module.running,false);
    const snapshot=JSON.parse(f.saved.get('vremya-breath-session'));assert.equal(snapshot.elapsed,2.25);
    f.module.handlers['breath-pause']();await f.flush();f.tick(3000);assert.equal(f.nodes.get('breath-phase').textContent,'Выдох');
    f.document.visibilityState='hidden';f.module.pause();const paused=JSON.parse(f.saved.get('vremya-breath-session')).elapsed;assert.equal(paused,5.25);
    f.tick(30000);f.document.visibilityState='visible';f.module.mounted();assert.equal(f.module.running,false);
    f.module.handlers['breath-pause']();await f.flush();f.tick(294750);assert.equal(f.location.hash,'#breathing-summary');
    assert.equal(f.db.history.length,1);const row=f.db.history[0];assert.equal(row.cycles,30);assert.equal(row.actualSeconds,300);assert.equal(row.status,'completed');
    f.module.handlers['breath-finish']();assert.equal(f.db.history.length,1);
    f.module.handlers['breath-feedback']('calmer');assert.equal(f.db.history[0].feeling,'calmer');
    assert.match(f.module.view('breathing-summary'),/Первый спокойный вдох/);
    assert.equal(f.saved.has('vremya-breath-session'),false);
  } finally {f.cleanup();}
});
test('a reload restores a paused practice and early completion records only actual active time',async()=>{
  const first=fixture();let saved,db;
  try {
    first.module.handlers['breath-start']();await first.flush();first.tick(7500);first.module.pagehide();
    saved=first.saved;db=first.db;
  } finally {first.cleanup();}
  const f=fixture(saved,db);
  try {
    assert.equal(f.module.active,true);assert.equal(f.module.running,false);
    f.module.handlers['breath-return']();await f.flush();assert.equal(f.module.running,true);f.tick(500);
    f.module.handlers['breath-stop']();assert.equal(f.state.modal,null);
    assert.equal(f.db.history.length,1);assert.equal(f.db.history[0].actualSeconds,8);assert.equal(f.db.history[0].cycles,0);assert.equal(f.db.history[0].status,'completed');
    assert.match(f.module.view('breathing-summary'),/Первый спокойный вдох/);
  } finally {f.cleanup();}
});
test('backgrounding during startup cancels the pending resume; a second start cannot create another session',async()=>{
  const f=fixture();
  try {
    f.module.handlers['breath-start']();f.document.visibilityState='hidden';f.module.pause();await f.flush();
    assert.equal(f.module.running,false);f.document.visibilityState='visible';f.module.handlers['breath-start']();
    assert.equal(f.module.running,false);assert.equal(f.state.workoutPauses,1);assert.equal(f.db.history.length,0);
    f.module.handlers['breath-pause']();await f.flush();f.tick(1000);assert.equal(f.module.running,true);
  } finally {f.cleanup();}
});
test('custom rhythm uses its default timer and a two-minute finish records only two minutes with its plan',async()=>{
  const f=fixture();
  try {
    f.module.handlers['breath-plan']();const plan=f.db.events[0];plan.minutes=1;
    f.module.fromPlan(plan.id);f.module.handlers['breath-comfort']();
    assert.doesNotMatch(f.module.view('breathing'),/breath-minutes|01:03/);
    f.module.handlers['breath-start']();await f.flush();assert.equal(f.nodes.get('breath-remaining').textContent,'05:01');
    f.tick(120000);f.module.handlers['breath-stop']();
    assert.equal(f.db.history.length,1);const row=f.db.history[0];
    assert.equal(row.actualSeconds,120);assert.equal(row.seconds,120);assert.equal(row.cycles,17);assert.equal(row.plannedSeconds,300);assert.equal(row.planId,plan.id);
    assert.equal(row.status,'completed');assert.equal(row.stopped,undefined);assert.match(f.module.view('breathing-summary'),/2 мин для себя/);
    f.module.handlers['breath-stop']();assert.equal(f.db.history.length,1);
  } finally {f.cleanup();}
});
test('all four tiles start directly; switching tiles saves the previous practice and resume is one click',async()=>{
  const f=fixture();
  try {
    f.module.handlers['breath-start']('relax');await f.flush();f.tick(2000);
    assert.match(f.module.view('breathing-session'),/Расслабление/);
    f.module.handlers['breath-leave']();assert.equal(f.module.running,false);
    const html=f.module.view('breathing');assert.match(html,/Продолжить: Расслабление/);assert.match(html,/Начать: Равновесие/);
    f.module.handlers['breath-start']('relax');await f.flush();assert.equal(f.module.running,true);
    f.module.handlers['breath-start']('sleep');await f.flush();
    assert.equal(f.db.history.length,1);assert.equal(f.db.history[0].practice,'relax');assert.equal(f.db.history[0].actualSeconds,2);
    assert.equal(f.nodes.get('breath-remaining').textContent,'03:00');assert.match(f.module.view('breathing-session'),/Перед сном/);
  } finally {f.cleanup();}
});
