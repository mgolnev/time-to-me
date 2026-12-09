// Short cues; music mixing and muting are independent choices.
export function createSignals(host=globalThis) {
  let context=null;
  let generation=0;
  async function unlock(settings) {
    if (!settings.sounds) return false;
    try {
      if (host.navigator?.audioSession) host.navigator.audioSession.type=settings.music?'ambient':'playback';
      const Audio=host.AudioContext||host.webkitAudioContext;
      if (!Audio) return false;
      if (!context||context.state==='closed') context=new Audio();
      const current=context;
      // Called from start/resume/test gestures, including Safari's interrupted state.
      if (current.state!=='running') await current.resume();
      if (current.state!=='running') return false;
      const source=current.createBufferSource();
      source.buffer=current.createBuffer(1,1,current.sampleRate);
      source.connect(current.destination);
      source.onended=()=>source.disconnect();
      source.start();
      return true;
    } catch { return false; }
  }
  async function play(frequencies=[660],settings) {
    const token=generation;
    if (!await unlock(settings)||token!==generation||!settings.sounds) return false;
    const current=context;
    const start=current.currentTime+.015;
    frequencies.forEach((frequency,i)=>{
      const oscillator=current.createOscillator();
      const gain=current.createGain();
      const time=start+i*.23;
      oscillator.type='sine';
      oscillator.frequency.value=frequency;
      gain.gain.setValueAtTime(.0001,time);
      gain.gain.exponentialRampToValueAtTime(.24,time+.015);
      gain.gain.exponentialRampToValueAtTime(.0001,time+.19);
      oscillator.connect(gain);gain.connect(current.destination);
      oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
      oscillator.start(time);oscillator.stop(time+.2);
    });
    return true;
  }
  function stop() {
    generation++;
    const current=context;context=null;
    if (current) current.close().catch(()=>{});
  }
  return {unlock,play,stop};
}
