import {breathAt} from './breathing-model.mjs';
export const BREATH_PHASE_FADE=.24;
export const BREATH_OUTPUT_GAIN=.3;
export function phaseEnvelope(time,duration) {
  const u=Math.max(0,Math.min(1,time/duration));
  const edge=Math.max(0,Math.min(1,time/BREATH_PHASE_FADE,(duration-time)/BREATH_PHASE_FADE));
  return Math.sin(Math.PI*u)*edge*edge*(3-2*edge);
}
// All envelopes are scheduled on the audio clock before playback. Rendering
// never drives gain, so dropped animation frames cannot change the rhythm.
export function scheduleBreathEnvelopes(ctx,channels,{inhale,exhale,total,elapsed=0,at=ctx.currentTime}) {
  const cycle=inhale+exhale;
  for(let base=Math.floor(elapsed/cycle)*cycle;base<total;base+=cycle) {
    for(const [index,start,length,level] of [[0,base,inhale,.8],[1,base+inhale,exhale,.66*Math.min(1,6/exhale)]]) {
      const end=start+length;
      if(end<=elapsed)continue;
      const offset=Math.max(elapsed,start),duration=end-offset;
      const values=new Float32Array(129);
      for(let i=0;i<values.length;i++) {
        const sinceStart=duration*i/(values.length-1);
        const fade=offset>start?Math.min(1,sinceStart/.04):1;
        values[i]=fade*level*phaseEnvelope(offset-start+sinceStart,length);
      }
      values[values.length-1]=0;
      channels[index].gain.setValueCurveAtTime(values,at+offset-elapsed,duration);
    }
  }
}
export function createBreathingAudio(host=globalThis) {
  let context=null,master=null,nodes=[],buffer=null,serial=0,anchor=0,fallbackAnchor=0,clockAudio=false,activeConfig=null,startElapsed=0;
  const perf=()=>host.performance.now()/1000;
  const releaseNodes=()=>{
    const old=nodes;nodes=[];
    if(!context||!old.length)return;
    const now=context.currentTime;
    for(const [index,{source,gain,filters}] of old.entries()) {
      // cancelAndHold is absent on some Safari versions. The analytic value
      // of the current phase supplies the fallback instead of gain.value.
      const param=gain.gain;
      if(param.cancelAndHoldAtTime)param.cancelAndHoldAtTime(now);
      else {
        const state=breathAt(Math.max(0,now-anchor),activeConfig.inhale,activeConfig.exhale);
        const level=index===0?.8:.66*Math.min(1,6/activeConfig.exhale);
        const resumeFade=Math.min(1,Math.max(0,now-anchor-startElapsed)/.04);
        const value=(state.phase===(index===0?'inhale':'exhale'))?level*phaseEnvelope(state.phaseElapsed,state.phaseDuration)*resumeFade:0;
        param.cancelScheduledValues(now);param.setValueAtTime(value,now);
      }
      param.linearRampToValueAtTime(0,now+.035);
      try {source.stop(now+.04);} catch {}
      source.onended=()=>{source.disconnect();gain.disconnect();filters.forEach(f=>f.disconnect());};
    }
  };
  function volume(settings) {
    if(!master||!context)return;
    master.gain.setTargetAtTime(settings.sound?settings.volume*BREATH_OUTPUT_GAIN:0,context.currentTime,.025);
  }
  const api={
    oninterrupt:null,
    async start(config,settings,elapsed,total) {
      const token=++serial;
      releaseNodes();
      fallbackAnchor=perf()-elapsed;clockAudio=false;startElapsed=elapsed;
      try {
        const Audio=host.AudioContext||host.webkitAudioContext;
        if(!Audio)return false;
        if(!context||context.state==='closed') {
          context=new Audio({latencyHint:'interactive'});
          context.onstatechange=()=>{
            if(clockAudio&&context.state!=='running')api.oninterrupt?.();
          };
          master=context.createGain();master.gain.value=0;master.connect(context.destination);
        }
        await context.resume();
        if(token!==serial||context.state!=='running')return false;
        if(!buffer) {
          // 29 seconds of gently coloured noise; periodic seam avoids a click.
          buffer=context.createBuffer(1,Math.ceil(context.sampleRate*29),context.sampleRate);
          const data=buffer.getChannelData(0);let brown=0;
          for(let i=0;i<data.length;i++){const white=Math.random()*2-1;brown=(brown+.025*white)/1.025;data[i]=white*.3+brown*1.6;}
          const seam=Math.floor(context.sampleRate*.08);
          for(let i=0;i<seam;i++){const t=i/seam;data[data.length-seam+i]=data[data.length-seam+i]*(1-t)+data[i]*t;}
        }
        const at=context.currentTime+.035;
        activeConfig=config;
        anchor=at-elapsed;clockAudio=true;
        nodes=[[350,2000],[200,1200]].map(([low,high])=>{
          const source=context.createBufferSource(),hp=context.createBiquadFilter(),lp=context.createBiquadFilter(),gain=context.createGain();
          source.buffer=buffer;source.loop=true;hp.type='highpass';hp.frequency.value=low;hp.Q.value=.5;
          lp.type='lowpass';lp.frequency.value=high;lp.Q.value=.5;gain.gain.value=0;
          source.connect(hp);hp.connect(lp);lp.connect(gain);gain.connect(master);
          return {source,gain,filters:[hp,lp]};
        });
        scheduleBreathEnvelopes(context,nodes.map(n=>n.gain),{...config,total,elapsed,at});
        volume(settings);
        nodes.forEach(({source})=>{source.start(at);source.stop(at+total-elapsed+.05);});
        return true;
      } catch {
        releaseNodes();clockAudio=false;fallbackAnchor=perf()-elapsed;
        return false;
      }
    },
    elapsed:()=>Math.max(startElapsed,clockAudio?context.currentTime-anchor:perf()-fallbackAnchor),
    volume,
    stop() {serial++;clockAudio=false;releaseNodes();},
    async dispose() {
      api.stop();const old=context;context=null;buffer=null;master=null;
      if(old){old.onstatechange=null;await new Promise(resolve=>setTimeout(resolve,50));await old.close().catch(()=>{});}
    }
  };
  return api;
}
