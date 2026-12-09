import {PROGRAM,PADEL,STRENGTH_SLOTS,dateKey,shift} from './program.mjs';
import {isPartial,isTraining,hasEffort as occurred} from './progress.mjs';
export {hasEffort as occurred} from './progress.mjs';
export const strength=type=>type==='home'||STRENGTH_SLOTS.some(slot=>slot.id===type);
const heavy=type=>strength(type)||PADEL.includes(type);
const gap=(a,b)=>Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);
export const completedOn=(db,type,date)=>db.history.some(row=>row.type===type&&row.date===date&&!isPartial(row));
const automatic=(type,date,db)=>({id:'auto:'+date+':'+type,type,date,time:db.settings.times[type],automatic:true});
// Forecasts are derived from facts. They never write to the journal or create a backlog.
export function schedule(db,from,to,today=dateKey()) {
  const facts=db.history.filter(occurred);
  const loads=facts.filter(row=>row.date<today&&heavy(row.type)).sort((a,b)=>b.date.localeCompare(a.date));
  let lastLoad=loads[0]?.date;
  let lastType=loads.find(row=>['lower','upper'].includes(row.type))?.type;
  const result=new Map();
  const join=(date,planned)=>{
    const logs=db.history.filter(row=>row.date===date);
    // One status per program: adding a plan later cannot turn a recorded fact into a pending task.
    const pending=planned.filter(row=>!logs.some(log=>log.type===row.type));
    return [...logs.map(row=>({...row,status:isPartial(row)?'partial':'done',fact:true})),...pending.map(row=>({...row,status:'planned'}))]
      .sort((a,b)=>(a.time||'99').localeCompare(b.time||'99'));
  };
  for(let date=from;date<today&&date<=to;date=shift(date,1)) result.set(date,join(date,db.events.filter(row=>row.date===date)));
  for(let date=today;date<=to;date=shift(date,1)) {
    const custom=db.events.filter(row=>row.date===date);
    const actual=facts.filter(row=>row.date===date);
    const fullRest=custom.some(row=>row.type==='rest');
    const quiet=custom.some(row=>['rest','recovery','massage'].includes(row.type));
    const booked=custom.filter(row=>heavy(row.type));
    const doneLoad=actual.filter(row=>heavy(row.type));
    const near=!!lastLoad&&gap(date,lastLoad)<2;
    const tomorrowBooked=db.events.some(row=>row.date===shift(date,1)&&heavy(row.type));
    const planned=custom.map(row=>({...row,conflict:strength(row.type)&&!completedOn(db,row.type,date)&&(near||doneLoad.length>0||custom.some(x=>PADEL.includes(x.type)))}));
    if(!fullRest&&!custom.some(row=>row.type==='morning')) planned.unshift(automatic('morning',date,db));
    const due=lastLoad?gap(date,lastLoad)>=2:gap(date,'2026-01-05')%2===0;
    if(!quiet&&!booked.length&&!doneLoad.length&&!near&&!tomorrowBooked&&due) {
      const type=lastType==='lower'?'upper':'lower';
      planned.push(automatic(type,date,db));lastLoad=date;lastType=type;
    } else if(!quiet&&!booked.length&&!doneLoad.length) {
      planned.push({id:'recovery:'+date,type:'recovery',date,automatic:true,guidance:true,
        note:near?'Перерыв после нагрузки. Зарядка — по самочувствию.':tomorrowBooked?'Сохраним силы для завтрашнего занятия.':'День без силовой нагрузки.'});
    }
    if(booked.length||doneLoad.length) {
      lastLoad=date;
      lastType=[...doneLoad,...booked].find(row=>['lower','upper'].includes(row.type))?.type||lastType;
    }
    if(date>=from) result.set(date,join(date,planned));
  }
  return result;
}
export const dayPlan=(db,date,today=dateKey())=>schedule(db,date,date,today).get(date)||[];
export function followingPractice(db,today) {
  const days=schedule(db,shift(today,1),shift(today,30),today);
  for(const rows of days.values()) {
    const next=rows.find(row=>Object.hasOwn(PROGRAM,row.type)&&row.status==='planned'&&!row.conflict);
    if(next) return {...next,routine:next.type==='morning'};
  }
  return {date:shift(today,31),type:'morning',time:db.settings.times.morning,routine:true};
}
export function recommendedPractice(db,today) {
  if(db.session) return {type:db.session.id,date:db.session.date,source:'resume'};
  const rows=dayPlan(db,today,today);
  const completed=db.history.some(row=>row.date===today&&isTraining(row)&&occurred(row));
  const candidates=rows.filter(row=>Object.hasOwn(PROGRAM,row.type)&&row.status==='planned'&&!row.conflict&&(!completed||strength(row.type)));
  const next=candidates.find(row=>!row.automatic)||candidates[0];
  if(next) return {...next,source:'planned'};
  if(rows.some(row=>row.type==='rest')&&!completed) return {type:'morning',date:today,source:'recovery'};
  return {...followingPractice(db,today),source:'tomorrow'};
}
