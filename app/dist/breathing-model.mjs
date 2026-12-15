// A comfortable pacing guide, not a measurement of lung volume or airflow.
export const BREATH_PRACTICES = [
  {id:'balance',name:'Равновесие',inhale:5,exhale:5,minutes:5,hint:'Ровный спокойный ритм'},
  {id:'relax',name:'Расслабление',inhale:4,exhale:6,minutes:5,hint:'Чуть больше времени на выдох'},
  {id:'sleep',name:'Перед сном',inhale:4,exhale:8,minutes:3,hint:'Длинный выдох — если комфортно'},
  {id:'recover',name:'Восстановление',inhale:4,exhale:6,minutes:3,hint:'Мягкая пауза после активности'}
];
export const BREATH_BY_ID=Object.fromEntries(BREATH_PRACTICES.map(p=>[p.id,p]));
export const BREATH_DEFAULTS={practice:'balance',minutes:5,custom:{},sound:true,volume:.55,safetySeen:false};
export function sanitizeBreathing(input={}) {
  const x=input&&typeof input==='object'?input:{};
  const next=structuredClone(BREATH_DEFAULTS);
  if(Object.hasOwn(BREATH_BY_ID,x.practice))next.practice=x.practice;
  if([1,3,5,10].includes(x.minutes))next.minutes=x.minutes;
  for(const key of ['sound','safetySeen'])if(typeof x[key]==='boolean')next[key]=x[key];
  if(Number.isFinite(x.volume)&&x.volume>=0&&x.volume<=1)next.volume=x.volume;
  for(const p of BREATH_PRACTICES) {
    const rhythm=x.custom?.[p.id];
    if(Number.isInteger(rhythm?.inhale)&&rhythm.inhale>=2&&rhythm.inhale<=8&&
       Number.isInteger(rhythm?.exhale)&&rhythm.exhale>=2&&rhythm.exhale<=10)next.custom[p.id]={inhale:rhythm.inhale,exhale:rhythm.exhale};
  }
  return next;
}
export function breathConfig(settings) {
  const s=sanitizeBreathing(settings),preset=BREATH_BY_ID[s.practice];
  return {...preset,...s.custom[s.practice],minutes:s.minutes};
}
export const fullCycleDuration=(seconds,inhale,exhale)=>Math.ceil(seconds/(inhale+exhale))*(inhale+exhale);
export function breathAt(seconds,inhale,exhale) {
  const cycle=inhale+exhale,offset=((seconds%cycle)+cycle)%cycle;
  const inspiration=offset<inhale;
  const phaseDuration=inspiration?inhale:exhale;
  const phaseElapsed=inspiration?offset:offset-inhale;
  const u=phaseElapsed/phaseDuration;
  return {phase:inspiration?'inhale':'exhale',u,phaseDuration,phaseElapsed,
    volume:(1+(inspiration?-1:1)*Math.cos(Math.PI*u))/2,
    envelope:Math.sin(Math.PI*u),left:Math.max(1,Math.ceil(phaseDuration-phaseElapsed))};
}
// Every point is sampled by time, never by distance along the curve.
export function wavePoints(elapsed,inhale,exhale,{width=1000,height=260,span=30,anchor=.4}={}) {
  const start=elapsed-span*anchor,amplitude=height*.64,baseline=height*.82;
  const y=time=>baseline-amplitude*breathAt(time,inhale,exhale).volume;
  const points=Array.from({length:501},(_,i)=>[i*width/500,y(start+i*span/500)]);
  const path=points.map(([x,v],i)=>(i?'L':'M')+x.toFixed(2)+','+v.toFixed(2)).join(' ');
  return {path,x:width*anchor,y:y(elapsed)};
}
export function breathingProgress(history,today) {
  const rows=history.filter(r=>r.type==='breathing'&&r.status==='completed'&&!r.stopped&&r.date<=today);
  const seconds=rows.reduce((sum,r)=>sum+(r.actualSeconds??r.seconds??0),0);
  const weekday=(new Date(today+'T12:00:00Z').getUTCDay()+6)%7;
  const weekStart=new Date(Date.parse(today+'T12:00:00Z')-weekday*86400000).toISOString().slice(0,10);
  const week=rows.filter(r=>r.date>=weekStart);
  const awards=[];
  if(rows.length)awards.push({id:'breath-first',name:'Первый спокойный вдох'});
  if(seconds>=1800)awards.push({id:'breath-30',name:'Время для себя'});
  if(rows.filter(r=>r.time>='20:00').length>=5)awards.push({id:'breath-evening',name:'Вечерний ритуал'});
  const weeks=new Map();
  for(const row of rows) {
    const day=Date.parse(row.date+'T12:00:00Z');
    const key=day-((new Date(day).getUTCDay()+6)%7)*86400000;
    weeks.set(key,(weeks.get(key)||0)+1);
  }
  if([...weeks.values()].some(n=>n>=5))awards.push({id:'breath-week',name:'Спокойная неделя'});
  if(seconds>=3600)awards.push({id:'breath-60',name:'Час спокойствия'});
  return {count:rows.length,seconds,weekSeconds:week.reduce((sum,r)=>sum+(r.actualSeconds??r.seconds??0),0),awards};
}
