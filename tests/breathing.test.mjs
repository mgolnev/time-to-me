import test from 'node:test';
import assert from 'node:assert/strict';
import {BREATH_PRACTICES,breathAt,fullCycleDuration,wavePoints,sanitizeBreathing,breathingProgress} from '../app/dist/breathing-model.mjs';
import {scheduleBreathEnvelopes,createBreathingAudio,phaseEnvelope,BREATH_PHASE_FADE,BREATH_OUTPUT_GAIN} from '../app/dist/breathing-audio.mjs';
import {freshDB,normalizeBackup,parseLocal} from '../app/dist/store.mjs';
import {emptyJournal,makeChanges,applyChanges,normalizeChange} from '../app/dist/sync-model.mjs';
import {schedule} from '../app/dist/planner.mjs';
import {calendarView,todayView,navigation} from '../app/dist/ui.mjs';
const near=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,`${a} ≠ ${b}`);

test('all prescribed rhythms match cosine volume, zero endpoint velocity and continuous boundaries',()=>{
  for(const {inhale,exhale} of BREATH_PRACTICES) {
    for(const [u,value] of [[0,0],[.25,.1464466094],[.5,.5],[.75,.8535533906]]) {
      near(breathAt(inhale*u,inhale,exhale).volume,value);
      near(breathAt(inhale+exhale*u,inhale,exhale).volume,1-value);
    }
    for(const boundary of [0,inhale,inhale+exhale,100*(inhale+exhale)]) {
      const step=1e-5;
      const before=breathAt(boundary-step,inhale,exhale).volume;
      const at=breathAt(boundary,inhale,exhale).volume;
      const after=breathAt(boundary+step,inhale,exhale).volume;
      near(before,at);near(after,at);near((after-before)/(2*step),0,1e-5);
    }
  }
});
test('wave uses linear time on X, fixed amplitude and an exactly aligned marker',()=>{
  for(const [inhale,exhale] of [[5,5],[4,6],[4,8]]) {
    const time=inhale*.25,span=(inhale+exhale)*2.5;
    const wave=wavePoints(time,inhale,exhale,{span});
    near(wave.x,400);near(wave.y,260*.82-260*.64*breathAt(time,inhale,exhale).volume);
    const point=wave.path.split(' ')[200].slice(1).split(',').map(Number);
    near(point[0],wave.x);near(point[1],wave.y,.006);
    const toX=t=>400+(t-time)/span*1000;
    near((toX(inhale)-toX(0))/(toX(inhale+exhale)-toX(0)),inhale/(inhale+exhale));
  }
});
test('duration always finishes on a full exhale, including a custom 3–4 rhythm',()=>{
  for(const [inhale,exhale] of [[5,5],[4,6],[4,8],[3,4],[8,10]]) {
    for(const minutes of [1,3,5,10]) {
      const total=fullCycleDuration(minutes*60,inhale,exhale);
      assert.ok(total>=minutes*60&&total<minutes*60+inhale+exhale);
      assert.equal(total%(inhale+exhale),0);near(breathAt(total,inhale,exhale).volume,0);
    }
  }
  assert.equal(fullCycleDuration(60,4,8),60);assert.equal(fullCycleDuration(60,3,4),63);
});
const gainMock=()=>({gain:{value:0,events:[],setValueCurveAtTime(values,at,seconds){this.events.push({values,at,seconds});},setValueAtTime(value,at){this.events.push({value,at});},setTargetAtTime(value,at){this.events.push({target:value,at});},linearRampToValueAtTime(value,at){this.events.push({ramp:value,at});},cancelScheduledValues(){}}});
test('audio envelopes follow flow, share phase boundaries and finish at zero for 10 minutes',()=>{
  const channels=[gainMock(),gainMock()];
  scheduleBreathEnvelopes({currentTime:12},channels,{inhale:4,exhale:8,total:600});
  const inhale=channels[0].gain.events,exhale=channels[1].gain.events;
  assert.equal(inhale.length,50);assert.equal(exhale.length,50);
  for(let i=0;i<50;i++) {
    const a=inhale[i],b=exhale[i];near(a.at,12+i*12);near(b.at,a.at+4);
    near(a.values[0],0);near(a.values[64],.8);near(a.values[32],.8/Math.sqrt(2));
    near(b.values[0],0);near(b.values[64],.495);near(b.values.at(-1),0);
  }
  near(exhale.at(-1).at+exhale.at(-1).seconds,612);
});
test('resuming partway through exhale schedules its remaining time with a short fade-in',()=>{
  const channels=[gainMock(),gainMock()];
  scheduleBreathEnvelopes({currentTime:20},channels,{inhale:4,exhale:6,total:60,elapsed:7,at:20});
  const first=channels[1].gain.events[0];near(first.at,20);near(first.seconds,3);near(first.values[0],0);near(first.values.at(-1),0);
  near(channels[0].gain.events[0].at,23);
});
function audioHost() {
  const calls={sources:[],gains:[],contexts:[],filters:[]};let now=100;
  class Audio {
    constructor(){this.currentTime=20;this.state='running';this.sampleRate=100;this.destination={};calls.contexts.push(this);}
    async resume(){this.state='running';}async close(){this.state='closed';}
    createBuffer(channels,length){return {getChannelData:()=>new Float32Array(length)};}
    createGain(){const gain={...gainMock(),connect(){},disconnect(){}};calls.gains.push(gain);return gain;}
    createBiquadFilter(){const filter={frequency:{},Q:{},connect(){},disconnect(){}};calls.filters.push(filter);return filter;}
    createBufferSource(){const source={connect(){},disconnect(){},starts:[],stops:[],start(at){this.starts.push(at);},stop(at){this.stops.push(at);}};calls.sources.push(source);return source;}
  }
  return {host:{AudioContext:Audio,performance:{now:()=>now*1000}},calls,setTime:value=>{now=value;}};
}
test('audio owns the session clock; mute does not move it; pause fades before stopping both sources',async()=>{
  const {host,calls}=audioHost(),audio=createBreathingAudio(host);
  assert.ok(await audio.start({inhale:4,exhale:6},{sound:true,volume:.55},0,60));
  const ctx=calls.contexts[0];ctx.currentTime=22.035;near(audio.elapsed(),2);
  audio.volume({sound:false,volume:0});near(audio.elapsed(),2);
  audio.stop();assert.equal(calls.sources.length,2);
  for(const source of calls.sources)near(source.stops.at(-1),ctx.currentTime+.04);
  for(const gain of calls.gains.slice(1))assert.ok(gain.gain.events.some(e=>e.ramp===0));
  await audio.start({inhale:4,exhale:6},{sound:true,volume:.55},2,60);
  assert.equal(calls.contexts.length,1);near(audio.elapsed(),2);
  await audio.dispose();assert.equal(ctx.state,'closed');
});
test('cancelling while AudioContext resumes cannot emit delayed sources',async()=>{
  const {host,calls}=audioHost();let resolve;
  host.AudioContext.prototype.resume=()=>new Promise(done=>{resolve=done;});
  const audio=createBreathingAudio(host),pending=audio.start({inhale:4,exhale:6},{sound:true,volume:.55},0,60);
  audio.stop();resolve();assert.equal(await pending,false);assert.equal(calls.sources.length,0);
});
test('output is 70 percent quieter for existing preferences, slider changes and resumed audio',async()=>{
  const {host,calls}=audioHost(),audio=createBreathingAudio(host);
  try {
    assert.equal(BREATH_OUTPUT_GAIN,.3);
    await audio.start({inhale:4,exhale:6},{sound:true,volume:.55},0,300);
    const master=calls.gains[0].gain;
    near(master.events.at(-1).target,.165);
    audio.volume({sound:true,volume:1});near(master.events.at(-1).target,.3);
    audio.volume({sound:false,volume:1});near(master.events.at(-1).target,0);
    audio.stop();await audio.start({inhale:4,exhale:6},{sound:true,volume:.55},2,300);
    near(master.events.at(-1).target,.165);
  } finally {await audio.dispose();}
});
test('unsupported or rejected audio keeps a monotonic visual clock',async()=>{
  const {host,setTime}=audioHost();delete host.AudioContext;
  const audio=createBreathingAudio(host);assert.equal(await audio.start({inhale:5,exhale:5},{},7,60),false);
  setTime(110);near(audio.elapsed(),17);
});
test('breathing data survives old backups, JSON copies, normalized cloud deltas and SQLite-ready records',()=>{
  const before=emptyJournal(),draft=structuredClone(before);
  delete draft.settings.breathing;
  assert.equal(normalizeBackup(draft).settings.breathing.practice,'balance');
  draft.settings.breathing=sanitizeBreathing({practice:'relax',minutes:1,custom:{relax:{inhale:3,exhale:4}},sound:false,volume:.32,safetySeen:true});
  const row={id:'breath-1',date:'2026-12-15',type:'breathing',practice:'relax',time:'21:00',startedAt:'2026-12-15T18:00:00.000Z',
    plannedSeconds:60,seconds:63,actualSeconds:63,inhale:3,exhale:4,cycles:9,status:'completed',feeling:'calmer'};
  draft.history=[row];const changes=makeChanges(before,draft).map(normalizeChange);
  const after=applyChanges(before,changes);assert.deepEqual(after.history,[row]);assert.deepEqual(after.settings.breathing,draft.settings.breathing);
  assert.deepEqual(parseLocal(JSON.stringify(after)).history,[row]);
  assert.equal(sanitizeBreathing({volume:99,custom:{balance:{inhale:0,exhale:400}}}).volume,.55);
});
test('breathing awards reward completed practice time; partials do not earn awards or affect strength scheduling',()=>{
  const row={date:'2026-12-15',time:'21:00',type:'breathing',status:'completed',actualSeconds:600,seconds:600};
  const history=Array.from({length:6},(_,i)=>({...row,id:String(i)}));
  history.push({...row,id:'partial',status:'stopped',stopped:true});
  const score=breathingProgress(history,'2026-12-15');assert.equal(score.count,6);assert.equal(score.seconds,3600);assert.equal(score.awards.length,5);
  const db=freshDB();db.history=[];db.events=[];const planned=schedule(db,'2026-12-15','2026-12-18','2026-12-15');
  db.history=history;const after=schedule(db,'2026-12-15','2026-12-18','2026-12-15');
  const heavy=map=>[...map.values()].flat().filter(r=>['lower','upper'].includes(r.type));assert.deepEqual(heavy(after),heavy(planned));
});
test('breathing has its own persistent tab and optional planned breathing has a real start action',()=>{
  const db=emptyJournal();db.events=[{id:'b',type:'breathing',date:'2026-12-15'}];
  assert.doesNotMatch(todayView(db,'2026-12-15'),/class="breath-entry"/);
  for(const route of ['breathing','breathing-summary','breathing-session']) {
    assert.match(navigation(route),/href="#breathing" aria-current="page"/);
    assert.equal((navigation(route).match(/class="nav-link"/g)||[]).length,4);
  }
  const html=calendarView(db,'2026-12-15','2026-12','2026-12-15');assert.match(html,/data-action="breath-plan-start" data-value="b"/);
});
test('each phase has a 240ms fade at both edges without changing duration or its middle',()=>{
  assert.equal(BREATH_PHASE_FADE,.24);
  for(const length of [3,4,5,6,8]) {
    near(phaseEnvelope(0,length),0);near(phaseEnvelope(length,length),0);
    near(phaseEnvelope(length/2,length),1);
    near(phaseEnvelope(BREATH_PHASE_FADE,length),Math.sin(Math.PI*BREATH_PHASE_FADE/length));
    const time=.12;
    near(phaseEnvelope(time,length),Math.sin(Math.PI*time/length)*.5);
    near(phaseEnvelope(length-time,length),phaseEnvelope(time,length));
    assert.ok(phaseEnvelope(.001,length)<.00001);
  }
});
