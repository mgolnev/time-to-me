import test from 'node:test';
import assert from 'node:assert/strict';
import {createSignals} from '../app/dist/audio.mjs';
function fake(initial='suspended') {
 const calls={constructed:0,resumed:0,notes:[],closed:0};
 const host={navigator:{audioSession:{type:'auto'}}};
 class Audio {
  constructor(){calls.constructed++;this.state=initial;this.sampleRate=48000;this.currentTime=5;this.destination={};}
  async resume(){calls.resumed++;this.state='running';}
  async close(){calls.closed++;this.state='closed';}
  createBuffer(){return {};}
  createBufferSource(){return {connect(){},disconnect(){},start(){}};}
  createOscillator(){const n={frequency:{},connect(){},disconnect(){},start(time){calls.notes.push({frequency:n.frequency.value,time});},stop(){}};return n;}
  createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
 }
 host.AudioContext=Audio;return {host,calls};
}
test('signals play in music mode instead of being silently suppressed',async()=>{
 const {host,calls}=fake();const signals=createSignals(host);
 assert.equal(await signals.play([650,850],{sounds:true,music:true}),true);
 assert.equal(host.navigator.audioSession.type,'ambient');assert.equal(calls.notes.length,2);assert.equal(calls.resumed,1);
 assert.ok(calls.notes[1].time>calls.notes[0].time);
});
test('interrupted iOS audio is resumed before a cue is scheduled',async()=>{
 const {host,calls}=fake('interrupted');const signals=createSignals(host);
 assert.equal(await signals.play([800],{sounds:true,music:true}),true);assert.equal(calls.resumed,1);assert.equal(calls.notes.length,1);
});
test('mute never creates or activates an audio context',async()=>{
 const {host,calls}=fake();const signals=createSignals(host);
 assert.equal(await signals.play([800],{sounds:false,music:false}),false);assert.equal(calls.constructed,0);assert.equal(calls.notes.length,0);assert.equal(host.navigator.audioSession.type,'auto');
});
test('signals-only explicitly uses playback; stopping closes its context',async()=>{
 const {host,calls}=fake();const signals=createSignals(host);
 await signals.play([800],{sounds:true,music:false});assert.equal(host.navigator.audioSession.type,'playback');
 signals.stop();assert.equal(calls.closed,1);
});
test('audio interrupted by mute while resuming does not emit a delayed cue',async()=>{
 const {host,calls}=fake();const signals=createSignals(host);
 const pending=signals.play([800],{sounds:true,music:true});signals.stop();
 assert.equal(await pending,false);assert.equal(calls.notes.length,0);
});
test('unsupported audio and rejected resume fail without crashing the timer',async()=>{
 const unsupported=createSignals({});assert.equal(await unsupported.play([800],{sounds:true,music:true}),false);
 const {host}=fake();host.AudioContext.prototype.resume=()=>Promise.reject(new Error('gesture required'));
 assert.equal(await createSignals(host).play([800],{sounds:true,music:true}),false);
});
