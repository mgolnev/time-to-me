import {MORNING_VERSION,PADEL,PROGRAM,STRENGTH_SLOTS,shift,weekStart} from './program.mjs';

export const LEVELS = [
  {days:0,name:'Начало'},
  {days:1,name:'Первый шаг'},
  {days:5,name:'В ритме'},
  {days:12,name:'Есть привычка'},
  {days:25,name:'Уверенный ритм'}
];

export const ACHIEVEMENTS = [
  {id:'first',name:'Первый шаг',goal:'Заверши первое занятие',icon:'sun',theme:'gold'},
  {id:'week',name:'Неделя в движении',goal:'Позанимайся в три разных дня за неделю',icon:'activity',theme:'mint'},
  {id:'variety',name:'Разносторонний',goal:'За одну неделю сделай зарядку, силовую и сыграй в падел',icon:'grid',theme:'violet'},
  {id:'return',name:'Снова в деле',goal:'Вернись к занятиям после перерыва в неделю',icon:'leaf',theme:'rose'},
  {id:'days25',name:'25 дней для себя',goal:'Набери 25 активных дней',icon:'star',theme:'gold'}
];

export function isTraining(row) {
  return Object.hasOwn(PROGRAM,row.type)||PADEL.includes(row.type)||row.type==='home';
}

export function isPartial(row) {
  if (row.type==='breathing'&&row.completedAt&&!row.vineEligible) return true;
  if (row.type==='morning'&&row.programVersion===MORNING_VERSION&&row.items?.length) {
    return Boolean(row.stopped||!row.items.some(item=>item.status==='timer')||
      row.items.some(item=>item.status!=='timer'&&item.status!=='skipped'));
  }
  return Boolean(row.stopped||row.items?.some(item=>item.status!=='timer'));
}

export const hasEffort=row=>!isPartial(row)||(row.items?.length?row.items.some(x=>['timer','partial'].includes(x.status)):(row.seconds??(row.minutes||0)*60)>0);
export function lifetimeTotals(history,today) {
  const rows=history.filter(row=>row.date<=today&&isTraining(row)&&hasEffort(row));
  return {count:rows.length,seconds:rows.reduce((n,row)=>n+(row.seconds??(row.minutes||0)*60),0)};
}

export function progressSummary(history,today) {
  const completed=history.filter(row=>row.date<=today&&isTraining(row)&&!isPartial(row));
  const days=[...new Set(completed.map(row=>row.date))].sort();
  const weeks=new Map();
  for (const row of completed) {
    const start=weekStart(row.date);
    const week=weeks.get(start)||{days:new Set(),types:new Set()};
    week.days.add(row.date);
    week.types.add(row.type);
    weeks.set(start,week);
  }

  const unlocked=new Set();
  if (days.length) unlocked.add('first');
  if (days.length>=25) unlocked.add('days25');
  if (days.some((day,index)=>index>0&&day>=shift(days[index-1],7))) unlocked.add('return');
  for (const {days:weekDays,types} of weeks.values()) {
    if (weekDays.size>=3) unlocked.add('week');
    if (types.has('morning')&&(types.has('home')||STRENGTH_SLOTS.some(slot=>types.has(slot.id)))&&
        PADEL.some(type=>types.has(type))) unlocked.add('variety');
  }

  const start=weekStart(today);
  const currentWeek=weeks.get(start);
  const weekly=completed.filter(row=>row.date>=start);
  const level=LEVELS.findLastIndex(item=>days.length>=item.days);
  return {
    activeDays:days.length,weekDays:currentWeek?.days||new Set(),weekly,
    weekSeconds:weekly.reduce((total,row)=>total+(row.seconds??(row.minutes||0)*60),0),
    level,current:LEVELS[level],next:LEVELS[level+1],unlocked
  };
}
