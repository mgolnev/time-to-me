import {BY_ID,PROGRAM,FOOT_IDS,FOOT_BLOCK} from './program.mjs';
import {releaseSeconds} from './engine.mjs';
import {action,duration,plate,escapeHTML as e,hhmm} from './ui.mjs';

const sides={left:'Левая сторона',right:'Правая сторона'};
export const secondsLeft=(s,now=Date.now())=>Math.max(0,Math.ceil((s.paused??(s.deadline-now))/1000));
export function sessionView(s,now=Date.now()) {
  const phase=s.phases[s.cursor];
  const item=s.items[phase.index];
  const left=secondsLeft(s,now);
  const rest=phase.kind==='rest'||phase.kind==='between';
  const next=s.phases[s.cursor+1];
  const nextWork=s.phases.slice(s.cursor+1).find(p=>p.kind==='work');
  const upcoming=nextWork?s.items[nextWork.index]:null;
  const remaining=left+s.phases.slice(s.cursor+1).reduce((sum,p)=>sum+p.seconds,0);
  const finished=s.phases.slice(0,s.cursor).reduce((sum,p)=>sum+p.seconds,0)+Math.max(0,phase.seconds-left);
  const progress=remaining+finished?Math.round(finished/(remaining+finished)*100):100;
  const paused=s.paused!==null;
  const title=rest?'Отдых':phase.kind==='side'?'Смени сторону':phase.kind==='prep'?'Приготовься':item.name;
  const instruction=rest?'Восстанови дыхание':phase.kind==='side'?sides[phase.side]:phase.kind==='prep'?item.name:shownDose(item);
  const advanceLabel=!next?'Завершить':rest?'Начать упражнение':phase.kind==='prep'||phase.kind==='side'?'Начать сейчас':next.kind==='side'?'Сменить сторону':next.kind==='rest'||next.kind==='between'?'К отдыху':'Дальше';
  const nextLabel=!next?'Завершение тренировки':next.kind==='side'?'Далее · '+sides[next.side]:next.kind==='rest'||next.kind==='between'?'Далее · отдых '+hhmm(next.seconds):'Далее · выполнение';
  return {phase,item,left,rest,paused,nextWork,upcoming,remaining,progress,title,instruction,advanceLabel,nextLabel};
}
export function shownDose(item) {
  if (!item.editedAmount && item.sets===(BY_ID[item.id]?.sets??1)) return item.dose;
  const suffix=item.bilateral?(item.weight?' на руку':' на сторону'):'';
  if (item.mode==='timed') return (item.sets>1?item.sets+' × ':'')+duration(item.amount);
  const sets=item.sets>1?item.sets+' × ':'';
  if (item.mode==='hold') return sets+item.amount+' сек.'+suffix;
  if (item.mode==='breaths') return item.amount+' дыхательных циклов';
  if (item.mode==='isometric') return (sets?'Подходов: '+item.sets+' · ':'')+item.amount+' × '+item.holdEach+' сек.'+suffix;
  if (item.repUnit) return sets+item.amount+' '+item.repUnit+suffix;
  return (item.weight?item.weight+' кг × ':'')+item.amount+' повторений'+suffix+(item.holdEach?' · пауза '+item.holdEach+' сек.':'');
}
export function workDetail(s,phase,item,now=Date.now()) {
  if (item.mode==='timed') return 'Двигайся в комфортном темпе';
  const passed=Math.min(phase.seconds-1,Math.max(0,phase.seconds-secondsLeft(s,now)));
  if (item.mode==='isometric') {
    const span=item.holdEach+releaseSeconds(item);
    const elapsed=passed%span;
    const holding=elapsed<item.holdEach;
    const stage=holding?'Удерживай':'Расслабься';
    const cue=item.releaseSeconds?stage+' '+((holding?item.holdEach:span)-elapsed)+' с':holding?'Усилие':stage;
    return cue+' · '+(Math.floor(passed/span)+1)+' из '+item.amount;
  }
  if (item.repUnit) return 'Цикл '+(Math.floor(passed/(item.seconds/item.amount))+1)+' из '+item.amount;
  return '';
}
export function runner(s,settings) {
  const v=sessionView(s);
  const {phase,item,rest,paused}=v;
  const inFootBlock=FOOT_IDS.includes(item.id);
  const context=inFootBlock?FOOT_BLOCK+' · '+(phase.index+1)+'/'+s.items.length:'Упражнение '+(phase.index+1)+' из '+s.items.length;
  const setLabel='Подход '+phase.set+' из '+item.sets;
  const side=phase.side?sides[phase.side]:'';
  const audioOn=settings.sounds||(!settings.music&&settings.voice);
  const guide=rest&&v.upcoming?v.upcoming:item;
  const preview=rest&&v.upcoming?'<aside class="runner-next runner-plate" aria-labelledby="next-exercise-name"><p class="next-kicker">Далее · '+(phase.kind==='between'?'подход '+v.nextWork.set:'упражнение '+(v.nextWork.index+1))+'</p><div class="next-layout">'+plate(v.upcoming,'next-plate')+'<div class="next-copy"><h3 id="next-exercise-name">'+e(v.upcoming.name)+'</h3><p class="next-dose">'+e(shownDose(v.upcoming))+'</p>'+(v.nextWork.side?'<p class="next-side">'+sides[v.nextWork.side]+'</p>':'')+'</div></div></aside>':'';
  const detail=!paused&&phase.kind==='work'?workDetail(s,phase,item):'';
  const quickSkip=s.id==='morning'&&s.programVersion&&phase.kind!=='rest';
  return '<header class="session-top">'+action('leave-session','Выйти',{glyph:'close'})+'<h1>'+e(PROGRAM[s.id].name)+'</h1>'+action('session-audio',audioOn?'Сигналы':'Без звука',{glyph:audioOn?'sound':'mute',attrs:'aria-label="Настроить звук"'})+'</header>'+
    '<div class="session-overview"><span>'+context+'</span><span id="session-remaining">До конца ≈ '+hhmm(v.remaining)+'</span></div>'+
    '<div class="track" role="progressbar" aria-label="Прогресс тренировки" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+v.progress+'"><div style="width:'+v.progress+'%"></div></div>'+
    '<div class="runner phase-'+phase.kind+(rest?' is-rest':'')+(paused?' is-paused':'')+(quickSkip?' has-quick-skip':'')+'">'+
    (rest?preview:plate(item,'runner-plate'))+'<section class="runner-panel" aria-labelledby="phase-title">'+
    '<div class="runner-heading"><span class="pause-state" '+(paused?'':'aria-hidden="true"')+'>'+(paused?'На паузе':'')+'</span><h2 id="phase-title" aria-live="polite">'+e(v.title)+'</h2>'+
    (!rest?'<p class="runner-instruction">'+e(v.instruction)+'</p>':'')+
    (!rest&&(item.sets>1||side)?'<p class="runner-position">'+e([item.sets>1?setLabel:'',side].filter(Boolean).join(' · '))+'</p>':'')+
    '</div><div class="runner-time"><div class="runner-clock-row"><div id="clock" class="runner-clock" role="timer" aria-label="Время до конца этапа" aria-live="off">'+hhmm(v.left)+'</div>'+action('restart-phase','',{style:'text-button timer-restart',glyph:'refresh',attrs:'aria-label="'+(rest?'Начать отдых заново':phase.kind==='work'?'Начать текущий подход заново':'Начать текущий этап заново')+'" title="Таймер заново"'})+'</div><p class="timer-detail" id="timer-detail" '+(detail?'':'hidden')+'>'+e(detail)+'</p></div>'+
    '<div class="phase-track" aria-hidden="true"><div id="phase-fill" style="width:'+Math.min(100,v.left/phase.seconds*100)+'%"></div></div>'+
    '<div class="runner-controls">'+action('pause',paused?(rest?'Продолжить отдых':'Продолжить'):'Пауза',{style:'button',glyph:paused?'play':'pause'})+action('advance',v.advanceLabel,{style:'button outline'})+'</div>'+
    (quickSkip?'<div class="runner-skip">'+action('skip','Пропустить упражнение',{style:'text-button'})+'</div>':'')+
    (inFootBlock&&phase.kind==='prep'?'<p class="runner-quick-technique">'+e(item.technique)+'</p>':'')+
    (rest?'<div class="rest-extra">'+action('extra','+15 сек. отдыха',{value:15})+'</div>':'')+
    '<details class="runner-more"><summary>'+(rest?'Техника следующего упражнения':'Техника и настройки')+'</summary><div class="runner-technique"><p>'+e(guide.technique)+'</p>'+(guide.sideCue?'<p>'+e(guide.sideCue)+'</p>':'')+'<p>'+e(guide.avoid)+'</p></div>'+
    '<div class="runner-secondary">'+(quickSkip?'':action('skip','Пропустить',{attrs:rest?'disabled':''}))+(!rest?action('extra','+15 сек.',{value:15}):'')+action('previous','Назад',{attrs:phase.index===0&&!rest?'disabled':''})+action('session-rest','Время отдыха')+'</div></details></section></div>';
}
