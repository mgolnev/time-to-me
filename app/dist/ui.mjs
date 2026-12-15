import {BY_ID,PROGRAM,PROGRAMS,STRENGTH_SLOTS,EVENT_TYPES,PADEL,LABELS,dateKey,dateOf,shift,weekStart,EXERCISES,REST_OPTIONS,FOOT_IDS,FOOT_BLOCK,maxExerciseAmount} from './program.mjs';
import {dayPlan,schedule,occurred,strength} from './planner.mjs';
import {buildPlan,configuredExercise} from './engine.mjs';
import {habitDays,todayPractice,dayStory} from './habits.mjs';
import {ACHIEVEMENTS,isPartial,isTraining,progressSummary,lifetimeTotals} from './progress.mjs';
import {BREATH_BY_ID} from './breathing-model.mjs';
import {vineProgress} from './vine-model.mjs';
import {vineArt} from './vine-art.mjs';

export {dateOf};

const paths = {
 star:'<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.3L5.8 21 7 14.2 2 9.3l6.9-1z"/>',
 leaf:'<path d="M20 4c-9 0-15 4-15 10a5 5 0 0 0 5 5c6 0 10-6 10-15Z"/><path d="M4 20c4-5 7-7 12-10"/>',
 house:'<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-7h6v7"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
 note:'<path d="M5 5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1-2-2zM5 17h14M9 8h6M9 12h6"/>',
 stats:'<path d="M5 19v-5M10 19v-9M15 19v-6M20 19V5"/>',
 sliders:'<path d="M4 7h6m4 0h6M4 17h10m4 0h2"/><circle cx="12" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
 edit:'<path d="m15 5 4 4M4 20l4-.8L20 7l-4-4L4 15z"/>',
 dots:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
 moon:'<path d="M20.9 13A9 9 0 0 1 11 3.1a9 9 0 1 0 9.9 9.9Z"/>',
 activity:'<path d="M3 12h4l3-7 4 14 3-7h4"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 check:'<path d="m5 12 4 4 10-10"/>',
 play:'<path d="m9 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
 pause:'<path d="M9 5v14m6-14v14" stroke-width="2.6"/>',
 close:'<path d="m6 6 12 12M18 6 6 18"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 racket:'<ellipse cx="14.5" cy="9" rx="5.6" ry="7" transform="rotate(39 14.5 9)"/><path d="m10 14-6 7m9-14h.01m3 1h.01m-4 3h.01m3 1h.01"/>',
 dumbbell:'<path d="M3 9v6m3-8v10m3-6h6m0 2H9m6-6v10m3-8v6m3-5v4M6 9h3m6 0h3m-12 6h3m6 0h3"/>',
 stretch:'<circle cx="12" cy="4" r="1.6"/><path d="M12 7v5m0 0-5 4-4 1m9-5 5 4 4 1M9 10 5 8M15 10l4-2M9 18l-3 3m9-3 3 3"/>',
 relax:'<circle cx="12" cy="5" r="2"/><path d="M9 10c0-2 6-2 6 0l1 4 4 1M9 10l-1 4-4 1m5 0-5 3c-2 2 2 3 8 1 6 2 10 1 8-1l-5-3m-6 0 3 3 3-3"/>',
 refresh:'<path d="M20 7v5h-5M20 12a8 8 0 1 0-2.3 5.7M20 12l-3-4"/>',
 heart:'<path d="M20.8 8.6c0 3.3-4.9 7.8-8.8 10.4C8.1 16.4 3.2 11.9 3.2 8.6a4.6 4.6 0 0 1 8.8-1.9 4.6 4.6 0 0 1 8.8 1.9Z"/>',
 sound:'<path d="M4 10h4l5-4v12l-5-4H4zM16 9a5 5 0 0 1 0 6m2-8a8 8 0 0 1 0 10"/>',
 mute:'<path d="M4 10h4l5-4v12l-5-4H4zm13 0 4 4m0-4-4 4"/>'
};
export const icon = name => '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[name] || paths.leaf)+'</svg>';
export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g,char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const e = escapeHTML;
export const dateText = (date, options={day:'numeric',month:'long'}) => new Intl.DateTimeFormat('ru-RU',{...options,timeZone:'Europe/Moscow'}).format(dateOf(date));

const homeSceneClock = new Intl.DateTimeFormat('ru-RU',{hour:'numeric',hourCycle:'h23',timeZone:'Europe/Moscow'});
export function homeSceneAt(date = new Date()) {
  const hour=Number(homeSceneClock.format(date));
  if (hour<5||hour>=21) return 'night';
  if (hour<8) return 'dawn';
  if (hour<11) return 'morning';
  if (hour<17) return 'day';
  return 'sunset';
}
export const duration = seconds => seconds >= 60 ? Math.floor(seconds/60)+' мин'+(seconds%60?' '+seconds%60+' сек':'') : seconds+' сек';
export const hhmm = seconds => String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
export const choose = (value, label, current) => '<option value="'+e(value)+'"'+(String(value)===String(current)?' selected':'')+'>'+e(label)+'</option>';
export const action = (act,label,{style='quiet',glyph='',value='',attrs=''}={}) => '<button type="button" class="'+style+'" data-action="'+act+'" data-value="'+e(value)+'" '+attrs+'>'+ (glyph?icon(glyph):'')+e(label)+'</button>';
export const submit = name => '<button class="button" type="submit">'+e(name)+'</button>';
export const heading = (name, text='', controls='') => '<div class="page-heading"><div><h1>'+e(name)+'</h1>'+(text?'<p class="muted">'+e(text)+'</p>':'')+'</div>'+controls+'</div>';
export const section = (name, control='') => '<div class="section-title"><h2>'+e(name)+'</h2>'+control+'</div>';
export const link = (slug, text, style='text-button') => '<a href="#'+slug+'" class="'+style+'">'+e(text)+'</a>';
export const plate = (item, css='', lazy=false) => '<div class="plate '+css+(item.illustration===false?' plate-symbol':'')+'">'+
  (item.illustration===false?icon('activity'):'<img src="./img/'+(item.illustration||item.id)+'.webp" alt="'+e('Положение тела: '+item.name)+'" '+(lazy?'loading="lazy"':'')+'>')+'</div>';
export const category = (glyph,theme='',small=false) => '<div class="category '+theme+(small?' small':'')+'">'+icon(glyph)+'</div>';
export const typeIcon = type => PROGRAM[type]?.icon || (PADEL.includes(type)?'racket':type==='home'?'activity':'heart');
const planTypeIcon = type => PADEL.includes(type)?'racket':strength(type)?'dumbbell':type==='morning'?'sun':type==='recovery'?'stretch':type==='rest'?'moon':'heart';
export const dateInput = (name,label,value) => field(label,'<input required type="date" name="'+name+'" value="'+e(value)+'">');
export const field = (label,control,wide=false) => '<label class="field'+(wide?' wide':'')+'"><span>'+e(label)+'</span>'+control+'</label>';
export const numberInput = (name,value,min,max,step=1,required=false) => '<input type="number" inputmode="'+(step===1?'numeric':'decimal')+'" name="'+e(name)+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+e(value)+'"'+(required?' required':'')+'>';
export const noteField = value => field('Комментарий','<textarea name="note" maxlength="1600">'+e(value)+'</textarea>',true);
export const restChoices = current => REST_OPTIONS.map(value=>choose(value,value+' сек.',current)).join('');
export const eventDuration = row => row.seconds!=null ? duration(row.seconds) : row.minutes!=null ? duration(row.minutes*60) : '';
export const eventMeta = (row) => [row.time,row.type==='breathing'?BREATH_BY_ID[row.practice]?.name:'',eventDuration(row),row.coach,row.intensity?'Нагрузка '+row.intensity+'/10':'',row.cost!=null?row.cost+' ₽':'',row.type==='breathing'&&row.status==='stopped'?'Завершено раньше':''].filter(Boolean).join(' · ');
export const statusLabel = {timer:'Таймер пройден',skipped:'Пропущено',partial:'Остановлено в процессе',notStarted:'Не начато'};
const primaryNav = [
  ['today','Сегодня','house'],['breathing','Дыхание','relax'],['calendar','План','calendar'],['progress','Прогресс','stats']
];
export function navigation(current) {
  return primaryNav.map(([slug,name,glyph])=> {
    const active = slug===current || (slug==='progress' && current==='journal') || (slug==='breathing'&&current.startsWith('breathing-'));
    return '<a class="nav-link" href="#'+slug+'" '+(active?'aria-current="page"':'')+'>'+icon(glyph)+'<span>'+name+'</span></a>';
  }).join('');
}
function eventLine(row, log=false, controls='',plan=false) {
  const theme=PADEL.includes(row.type)?'sport':strength(row.type)?'strength':row.type==='morning'?'morning':'restore';
  return '<div class="event-line '+(row.fact?'is-fact':'is-planned')+'">'+category(plan?planTypeIcon(row.type):typeIcon(row.type),plan?theme:PADEL.includes(row.type)?'sand':'',true)+'<div class="event-main"><strong>'+e(EVENT_TYPES[row.type])+'</strong>'+(eventMeta(row)?'<p class="meta">'+e(eventMeta(row))+'</p>':'')+(row.note?'<p class="meta event-note">'+e(row.note)+'</p>':'')+'</div>'+(log?'<span class="tag">'+icon('check')+'Записано</span>':controls)+'</div>';
}
const sessionDone = (db,id,date) => db.history.some(row => row.date===date && row.type===id && !isPartial(row));
function dayActivities(db,date,today) {
  const rows=dayPlan(db,date,today);
  if(!rows.length) return '<p class="meta">Занятий не записано.</p>';
  return rows.map(row=>{
    if(row.fact) return eventLine(row,false,'<span class="tag">'+icon(isPartial(row)?'clock':'check')+(isPartial(row)?'Часть занятия':'Выполнено')+'</span>',true);
    if(row.guidance) return eventLine(row,false,'',true);
    const own=Object.hasOwn(PROGRAM,row.type)||row.type==='breathing';
    const start=own&&date===today?action(row.type==='breathing'?'breath-plan-start':'start',row.conflict?'Начать всё равно':'Начать',{glyph:row.conflict?'':'play',value:row.type==='breathing'?row.id:row.type,style:row.conflict?'text-button plan-mark plan-override':'button plan-start',attrs:'aria-label="'+e((row.conflict?'Начать вопреки рекомендации: ':'Начать: ')+EVENT_TYPES[row.type])+'"'}):'';
    const done=row.type==='breathing'&&date===today?'':date<=today?(own&&date===today?action('manual-complete','Без таймера',{value:row.type,style:'text-button plan-mark',attrs:'aria-label="'+e('Отметить без таймера: '+EVENT_TYPES[row.type])+'"'}):!own?action('event-complete','Отметить',{value:row.id,style:'text-button plan-mark',attrs:'aria-label="'+e('Отметить выполненным: '+EVENT_TYPES[row.type])+'"'}):''):'';
    const edit=!row.automatic?action('edit-event','',{glyph:'edit',value:row.id,attrs:'aria-label="'+e('Изменить: '+EVENT_TYPES[row.type])+'"'}):'';
    return eventLine({...row,note:row.conflict?'Силовую сегодня лучше отложить: нужен день восстановления.':row.note},false,(start||done||edit?'<div class="activity-controls">'+start+done+edit+'</div>':''),true);
  }).join('');
}
const cardTitles={morning:'Зарядка',lower:'Ноги и таз',upper:'Верх тела и пресс'};
const programName=type=>cardTitles[type]||EVENT_TYPES[type];
const pluralRules=new Intl.PluralRules('ru');
const activeDaysText=n=>n+' '+({one:'активный день',few:'активных дня',many:'активных дней',other:'активных дня'})[pluralRules.select(n)];
const workoutsText=n=>n+' '+({one:'занятие',few:'занятия',many:'занятий',other:'занятия'})[pluralRules.select(n)];
const levelName=score=>score.level?'Уровень '+score.level+' · '+score.current.name:score.current.name;
function levelMeter(score,compact=false) {
  const end=score.next?.days||score.current.days;
  const remaining=score.next?activeDaysText(end-score.activeDays)+' до '+(score.level+1)+'-го уровня':'Достигнут 4-й уровень';
  return '<section class="level-meter '+(compact?'compact':'')+'">'+
    (compact?'<a href="#progress">'+e(levelName(score))+'</a>':'<h2>'+e(levelName(score))+'</h2>')+
    '<progress aria-label="Активные дни до следующего уровня" value="'+Math.min(score.activeDays,end)+'" max="'+end+'"></progress>'+
    '<p class="meta">'+e(remaining)+'</p></section>';
}
export function habitView(history,today,{home=false}={}) {
  const days=habitDays(history,today);
  const {count,seconds}=lifetimeTotals(history,today);
  const chart=days.map(day=>{
    const active=day.count||day.partial;
    const minutes=day.seconds>=60?String(Math.floor(day.seconds/60)):'<1';
    const label=dateText(day.date,{day:'numeric',month:'long'})+': '+(day.count?workoutsText(day.count):day.partial?'Часть занятия':'Без занятий')+(home&&day.seconds>0?' · '+duration(day.seconds):'');
    const content=home?(day.seconds>0?'<span class="habit-minutes"><strong>'+e(minutes)+'</strong><small>мин</small></span>':active?icon(day.count?'check':'activity'):icon('relax')):(day.count?icon('check'):day.partial?icon('activity'):'');
    return '<div class="habit-day'+(active?' has-practice':' is-rest')+(!day.count&&day.partial?' is-partial':'')+(day.date===today?' is-today':'')+'" aria-label="'+e(label)+'"'+(day.date===today?' aria-current="date"':'')+'><span class="habit-orb" aria-hidden="true">'+content+'</span><span>'+dateText(day.date,{weekday:'short'})+'</span><span class="habit-date">'+dateText(day.date,{day:'numeric'})+'</span></div>';
  }).join('');
  return '<section class="habit-section" aria-label="Накопленный прогресс"><div class="habit-heading"><div><h2>'+e(seconds>=60?duration(Math.floor(seconds/60)*60)+' для себя':count?workoutsText(count):'Начни с малого')+'</h2></div>'+(home?'':link('journal','История','text-button'))+'</div><div class="habit-chart" role="group" aria-label="Завершённые занятия за последние семь дней">'+chart+'</div></section>';
}

function personalTime(story) {
  const minutes=story.seconds>=60;
  const amount=minutes?Math.floor(story.seconds/60):story.seconds;
  const units=minutes?{one:'минута',few:'минуты',many:'минут'}:{one:'секунда',few:'секунды',many:'секунд'};
  return (story.unknownTime?'Не меньше ':'')+amount+' '+units[pluralRules.select(amount)]+' для себя';
}
function isDayReflection(db,today,story) {
  return !db.session&&(story.reflection||todayPractice(db,today).source==='recovery');
}
function vineCaption(progress) {
  const count=progress.stage+' из 21 дня с практикой';
  return progress.branch>1?'Новая ветвь · '+count:count;
}
function completionMessage(result) {
  if(!result)return '';
  const {row,motion}=result;
  const confirmed=row.type==='morning'?'Зарядка завершена':row.type==='breathing'?'Дыхание завершено':programName(row.type)+' · занятие завершено';
  const milestone=motion.milestone==='first-flower'?'Первый цветок':motion.milestone==='full-bloom'?'Лиана расцвела':'';
  return confirmed+(milestone?' · '+milestone:'');
}
function dayOverview(story,{recovery=false,progress,result}={}) {
  const checklist=recovery?'<li class="day-recovery">'+icon('leaf')+'<span>Отдых и восстановление</span></li>':story.activities.map(item=>
    '<li'+(item.partial?' class="day-partial"':'')+'>'+icon(item.partial?'clock':'check')+'<span>'+e(programName(item.type))+(item.count>1?' <small>× '+item.count+'</small>':'')+(item.partial?'<small>Часть занятия</small>':'')+'</span></li>').join('');
  const headline=recovery?'Сегодня — восстановление.':story.seconds>0?personalTime(story):story.rows.length?'Сегодня ты выбрал время для себя.':'Время для себя';
  const message=completionMessage(result);
  return '<div class="day-overview"><h2>'+e(headline)+'</h2>'+
    (checklist?'<ul class="day-checklist" aria-label="'+(recovery?'Восстановление по плану':'Твои занятия сегодня')+'">'+checklist+'</ul>':'')+
    (progress.stage?'<p class="garden-stage">'+e(vineCaption(progress))+'</p>':'')+(message?'<p class="garden-result">'+e(message)+'</p>':'')+
    '<span class="sr-only garden-live" role="status" aria-atomic="true"></span></div>';
}
export function practiceContent(db,today,selectedProgram=null,saved=true,{practiceDay=today,progress=vineProgress(db.history,db.settings.vineActivatedAt),result=null}={}) {
  const story=dayStory(db,practiceDay);
  const reflection=isDayReflection(db,today,story);
  const next=todayPractice(db,today);
  const focus=!reflection?practiceFocus(db,today,selectedProgram||next.type,'h3'):
    selectedProgram&&!sessionDone(db,selectedProgram,today)?practiceFocus(db,today,selectedProgram,'h3'):'';
  const extra=!saved?'<p class="day-save-error" role="alert">Не удалось сохранить данные.</p>'+action('retry-save','Повторить сохранение',{style:'text-button'})+link('settings','Скачать копию','text-button'):
    reflection&&!selectedProgram&&next.source==='planned'?'<div class="hero-actions">'+action('select-program','По плану · '+programName(next.type),{style:'button practice-secondary',value:next.type})+'</div>':'';
  return '<div class="hero-inner reflection-copy">'+dayOverview(story,{recovery:reflection&&!story.rows.length,progress,result})+
    (focus||extra?'<div class="reflection-bottom"><div class="day-focus">'+focus+extra+'</div></div>':'')+'</div>';
}
function practiceFocus(db,today,id,tag='h2') {
  const recommendation=todayPractice(db,today);
  const plan=buildPlan(id,db.settings);
  const done=sessionDone(db,id,today);
  const running=db.session?.id===id;
  const context=running?'Занятие ждёт тебя':done?'Сегодня выполнено':strength(id)&&dayPlan(db,today,today).some(row=>row.guidance||['rest','recovery'].includes(row.type))?'Сегодня — день восстановления':id===recommendation.type&&['planned','routine'].includes(recommendation.source)?'Сегодня по плану':'';
  return '<div class="practice-focus">'+(context?'<p class="hero-context">'+e(context)+'</p>':'')+'<'+tag+' class="focus-title">'+e(programName(id))+'</'+tag+'><p class="practice-duration">'+e(done?'Можно восстанавливаться.':duration(plan.seconds))+'</p>'+
    '<div class="practice-actions">'+(done&&!running?'<span class="practice-complete">'+icon('check')+'Хорошая работа</span>':action(running?'resume':'start',running?'Продолжить':'Начать',{
      style:'button '+(running?'practice-secondary':'practice-primary'),glyph:'play',value:id,attrs:plan.items.length||running?'':'disabled'
    }))+'</div>'+
    (id==='morning'&&!running?action('edit-morning','Состав зарядки',{style:'text-button practice-edit'}):'')+'</div>';
}
export function todayView(db,today,selectedProgram=null,saved=true,{practiceDay=today,progress=vineProgress(db.history,db.settings.vineActivatedAt),motion=null,result=null}={}) {
  const story=dayStory(db,practiceDay);
  const reflection=isDayReflection(db,today,story);
  const effective=selectedProgram||todayPractice(db,today).type;
  const plantState=JSON.stringify(progress.branches.slice(-2));
  return '<div class="day-page panorama-page unified-day vine-day'+(reflection?' is-reflection':'')+'"><section class="day-stage">'+
    '<div class="garden-scene" aria-hidden="true"><div class="garden-backdrop"></div><div class="garden-plant" data-vine-state="'+e(plantState)+'">'+vineArt(progress,{motion})+'</div></div>'+
    heading(dateText(practiceDay,{weekday:'long'}).replace(/^./,letter=>letter.toLocaleUpperCase('ru')),dateText(practiceDay,{day:'numeric',month:'long'}))+
    '<article class="hero program-card practice-scene" id="program-current">'+practiceContent(db,today,selectedProgram,saved,{practiceDay,progress,result})+'</article>'+
    '<div class="program-picker" role="group" aria-label="Выбрать занятие">'+PROGRAMS.map(program=>
      action('select-program',program.id==='morning'?programName(program.id):program.short,{value:program.id,attrs:'aria-controls="program-current" aria-pressed="'+(program.id===effective&&(selectedProgram!==null||!reflection))+'"'})).join('')+'</div></section>'+
    habitView(db.history,today,{home:true})+
    '<footer class="day-footer">'+link('settings','Настройки','text-button')+'</footer></div>';
}
export function libraryCards(query='',group='all') {
  const q = query.trim().toLocaleLowerCase('ru');
  const program = PROGRAM[group];
  let items = EXERCISES;
  if (program) items=items.filter(item=>program.ids.includes(item.id)||(group==='lower'&&item.alternate));
  items=items.filter(item=>[item.name,item.muscles].some(text=>text.toLocaleLowerCase('ru').includes(q)));
  if (!items.length) return '<p class="notice">По этому запросу упражнений нет.</p>';
  return items.map(item => '<button class="library-card" type="button" data-action="exercise" data-value="'+item.id+'">'+plate(item,'',true)+
    '<div class="library-card-info"><strong>'+e(item.name)+'</strong><span class="meta">'+e(item.dose)+'</span>'+
    (item.archive?'<span class="meta">Из программы 1.2</span>':item.alternate?'<span class="meta">Замена ракушке</span>':'')+'</div></button>').join('');
}
export function libraryView() {
  return heading('Упражнения')+
    '<div class="filter-bar">'+field('Поиск','<input type="search" id="exercise-search" placeholder="Например, ягодицы">')+
    field('Комплекс','<select id="exercise-filter">'+choose('all','Все упражнения','all')+PROGRAMS.map(p=>choose(p.id,p.name,'')).join('')+'</select>')+
    '</div><div id="library-list" class="library-grid">'+libraryCards()+'</div>';
}
export function exerciseView(item) {
  const pairs=[['Цель',item.purpose],['Мышцы',item.muscles],['Дозировка',item.dose],['Техника',item.technique],['Что чувствовать',item.feel],
    ['Типичные ошибки',item.avoid],['Упрощение',item.easier],['Усложнение',item.harder],['Ограничения','Выбери комфортную амплитуду. При острой или нарастающей боли либо онемении прекрати упражнение.']];
  return plate(item)+'<dl>'+pairs.map(([label,value])=>'<dt>'+e(label)+'</dt><dd>'+e(value)+'</dd>').join('')+'</dl>'+
    (item.archive?'<p class="notice" style="margin-top:12px">Архивная карточка из версии 1.2.</p>':'');
}
export function calendarView(db,selected,month,today,showMonth) {
  const first=month+'-01';
  const forecast=schedule(db,weekStart(first),shift(weekStart(first),41),today);
  const dateButton=(day,weekly=false)=>{
    const marked=db.history.some(row=>row.date===day)||(forecast.get(day)||[]).some(row=>!row.guidance&&(row.type!=='morning'||!row.automatic));
    return action('cal-day','',{value:day,style:'',attrs:'aria-pressed="'+(day===selected)+'" aria-label="'+
      e(dateText(day,{day:'numeric',month:'long',weekday:'long'}))+'"'})
      .replace('</button>',(weekly?'<span class="weekday">'+dateText(day,{weekday:'short'})+'</span>':'')+
        '<span class="weekday-date">'+Number(day.slice(-2))+'</span><span class="week-indicator '+(marked?'event':'')+'"></span></button>');
  };
  const planner=Array.from({length:7},(_,i)=>dateButton(shift(weekStart(selected),i),true)).join('');
  const weekdays=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(day=>'<span class="weekday">'+day+'</span>').join('');
  const days=Array.from({length:42},(_,i)=>{
    const day=shift(weekStart(first),i);
    return day.startsWith(month)?dateButton(day):'<span></span>';
  }).join('');
  return '<div class="page-narrow plan-page">'+heading('План')+'<div class="stack"><section class="panel day-plan">'+
    section(selected===today?'Сегодня':dateText(selected),action('new-event','Другое занятие',{glyph:'plus',style:'text-button',value:selected}))+
    '<div class="week" role="group" aria-label="Дни недели">'+planner+'</div>'+
    dayActivities(db,selected,today)+'</section>'+
    '<details class="panel" id="month-calendar"'+(showMonth?' open':'')+'><summary>Календарь</summary><div class="calendar-toolbar">'+
    action('month-prev','Пред.',{attrs:'aria-label="Предыдущий месяц"'})+'<h2>'+dateText(first,{month:'long',year:'numeric'})+'</h2>'+
    action('month-next','След.',{attrs:'aria-label="Следующий месяц"'})+'</div><div class="calendar-grid">'+weekdays+days+
    '</div>'+(selected===today?'':action('cal-today','К сегодня',{style:'text-button'}))+'</details></div></div>';
}
export function planForm(row,date) {
  const x=row||{};
  const types=Object.entries(EVENT_TYPES).filter(([key])=>key!=='morning'||key===x.type);
  return '<form id="event-form" data-id="'+e(x.id)+'" class="stack">'+
    field('Занятие','<select name="type" required>'+choose('','Выбрать',x.type||'')+types.map(([key,title])=>choose(key,title,x.type)).join('')+'</select>')+
    '<div class="form-grid">'+dateInput('date','Дата',x.date||date)+
    field('Время','<input type="time" name="time" value="'+e(x.time)+'">')+'</div>'+
    '<details><summary>Детали</summary><div class="form-grid">'+activityDetails(x)+noteField(x.note)+'</div></details>'+
    '<div class="actions">'+(row?action('delete-event','Удалить',{value:x.id,style:'text-button danger'}):'')+submit('Сохранить')+'</div>'+
    (row&&x.date<=dateKey()?action('event-complete','Отметить выполненным',{value:x.id,style:'text-button'}):'')+'</form>';
}
function activityDetails(x) {
  return field('Длительность, мин',numberInput('minutes',x.minutes ?? (x.seconds==null?'':Math.round(x.seconds/60)),0,1440))+
    field('Интенсивность, 1–10',numberInput('intensity',x.intensity,1,10))+field('Стоимость, ₽',numberInput('cost',x.cost,0,10000000))+
    field('Тренер','<input name="coach" maxlength="100" value="'+e(x.coach)+'">');
}
export function eventForm(row, date) {
  const x=row||{};
  return '<form id="history-form" data-id="'+e(x.id)+'" class="stack"><div class="form-grid">'+
    dateInput('date','Дата',x.date||date)+
    field('Занятие','<select name="type">'+Object.entries(EVENT_TYPES).map(([key,title])=>choose(key,title,x.type||'lesson')).join('')+'</select>')+
    field('Время','<input type="time" name="time" value="'+e(x.time)+'">')+activityDetails(x)+
    field('Сложность, 1–10',numberInput('difficulty',x.difficulty,1,10))+
    healthFields(x)+noteField(x.note)+'</div>'+exerciseLog(x.items||[])+
    '<div class="actions">'+(row?action('delete-log','Удалить',{value:x.id,style:'text-button danger'}):'')+submit('Сохранить')+'</div></form>';
}
function healthFields(row) {
  return Object.entries(LABELS).map(([key,label])=>field(label,'<select name="'+key+'">'+choose('','Без оценки',row[key])+choose('good','Комфортно',row[key])+
    choose('mild','Небольшой дискомфорт',row[key])+choose('strong','Выраженный дискомфорт',row[key])+'</select>')).join('')+
    field('Комфортное стояние, мин',numberInput('standing',row.standing,0,600,.5));
}
function exerciseLog(items) {
  if (!items.length) return '';
  return '<details><summary>Фактические подходы и повторения</summary><p class="meta">Заполни только то, что помнишь. Таймер не измеряет движения.</p><div class="log-table">'+
    items.map(item=>'<div class="log-entry"><strong>'+e(BY_ID[item.id].name)+'</strong> <span class="meta">'+e(statusLabel[item.status]||'')+'</span>'+
      '<div class="form-grid">'+field('Повторения'+(BY_ID[item.id].bilateral?' слева':''),numberInput('r:'+item.id,item.reps,0,999))+
      (BY_ID[item.id].bilateral?field('Повторения справа',numberInput('rr:'+item.id,item.rightReps,0,999)):'')+
      field('Подходы',numberInput('s:'+item.id,item.sets,0,99))+field('Вес, кг',numberInput('w:'+item.id,item.weight,0,1000,.1))+
      '</div></div>').join('')+'</div></details>';
}
export const healthNames = {good:'Комфортно',mild:'Небольшой дискомфорт',strong:'Выраженный дискомфорт'};
const activityDate=row=>row.completedDate??row.date;
const newestActivities=(a,b)=>activityDate(b).localeCompare(activityDate(a))||(b.completedAt||b.time||'').localeCompare(a.completedAt||a.time||'');
export function journalView(db) {
  const rows=[...db.history].sort(newestActivities);
  return '<div class="page-narrow">'+heading('Дневник','',action('new-log','Записать',{style:'button',glyph:'plus'}))+
  '<div class="stack">'+(rows.length?rows.map(row=>{
    const measures=[row.difficulty!=null?'Сложность '+row.difficulty+'/10':'',isPartial(row)?'Часть тренировки':'',
      ...Object.entries(LABELS).filter(([key])=>row[key]).map(([key,label])=>label+': '+healthNames[row[key]])].filter(Boolean).join(' · ');
    return '<article class="panel"><div class="meta">'+e(dateText(activityDate(row),{day:'numeric',month:'long',year:'numeric'}))+'</div>'+eventLine(row,false,action('edit-log','Открыть',{value:row.id}))+
    (measures?'<p class="meta">'+e(measures)+'</p>':'')+'</article>';
  }).join(''):'<p class="notice">Записи появятся после первой тренировки.</p>')+'</div></div>';
}
function medal(award,extra='') {
  return '<span class="medal '+award.theme+' '+extra+'" aria-hidden="true">'+icon(award.icon)+'</span>';
}

function floweringHistory(db) {
  const {blooms}=vineProgress(db.history,db.settings.vineActivatedAt);
  if(!blooms.length)return '';
  return '<section class="flowering-history">'+section('Цветения')+'<ol class="flowering-list">'+[...blooms].reverse().map(({branch,date})=>
    '<li>'+vineArt({branch,stage:21},{compact:true})+'<div><strong>Ветвь '+branch+'</strong><time datetime="'+e(date)+'">'+e(dateText(date,{day:'numeric',month:'long',year:'numeric'}))+'</time></div></li>').join('')+'</ol></section>';
}

export function progressView(db,today) {
  const recent=[...db.history].sort(newestActivities).slice(0,5);
  return '<div class="page-narrow rhythm-page">'+heading('Твой ритм')+habitView(db.history,today)+floweringHistory(db)+
    '<section class="history-section">'+section('Занятия',link('journal','Вся история'))+
    (recent.length?recent.map(row=>eventLine(row,false,(isPartial(row)?'<span class="tag">Часть</span>':'')+action('edit-log','',{glyph:'edit',value:row.id,attrs:'aria-label="'+e('Изменить: '+EVENT_TYPES[row.type])+'"'}))).join(''):'<p class="meta">Здесь появятся твои занятия.</p>')+'</section></div>';
}
export function morningForm(settings) {
  const rows=ids=>ids.map(id=>{
    const item=configuredExercise(BY_ID[id],settings);
    const amountLabel={hold:'Секунды',breaths:'Дыхательные циклы',isometric:'Повторения по '+item.holdEach+' сек.'}[item.mode]||
      (item.repUnit?'Циклы':'Повторения');
    return '<fieldset class="dose-edit"><legend>'+e(item.name)+'</legend>'+
      '<label class="switch"><span>В зарядке</span><input type="checkbox" role="switch" name="enabled:'+id+'" aria-label="'+
        e('Включить: '+item.name)+'" '+(item.disabled?'':'checked')+'></label>'+
      '<div class="form-grid">'+field(amountLabel+(item.bilateral?' на сторону':''),numberInput('amount:'+id,item.amount,1,maxExerciseAmount(item),1,true))+
      field('Подходы',numberInput('sets:'+id,item.sets,1,10,1,true))+'</div></fieldset>';
  }).join('');
  return '<form id="morning-form" class="stack"><details class="morning-original"><summary>Основные упражнения</summary>'+
    '<div class="stack">'+rows(PROGRAM.morning.ids.filter(id=>!FOOT_IDS.includes(id)))+'</div></details>'+
    '<section class="stack" aria-labelledby="foot-block"><h3 id="foot-block">'+e(FOOT_BLOCK)+'</h3>'+
    '<p class="meta">Растягивайся в комфортной амплитуде. Включай «Короткую стопу» и «Йогу для пальцев» после стихания боли.</p>'+
    rows(FOOT_IDS)+'</section><div class="actions morning-save">'+submit('Сохранить')+'</div></form>';
}
export function audioControls(settings,name='audioMode') {
  const mode=!settings.sounds?'silent':settings.music?'music':'cues';
  return '<fieldset class="audio-choices"><legend class="sr-only">Режим звука</legend>'+[
    ['music','С музыкой','Сигналы поверх твоей музыки'],['cues','Только сигналы','Музыка может приостановиться'],['silent','Без звука','Следи за таймером на экране']
  ].map(([value,title,hint])=>'<label class="audio-choice"><input type="radio" name="'+name+'" value="'+value+'" '+(value===mode?'checked':'')+'><span><strong>'+title+'</strong><small>'+hint+'</small></span></label>').join('')+'</fieldset>';
}
export function settingsView(settings,cloudStatus='Подключение журнала…') {
  const toggle=(key,label)=>'<label class="switch"><span>'+label+'</span><input role="switch" name="'+key+'" type="checkbox" '+(settings[key]?'checked':'')+'></label>';
  return '<div class="page-narrow settings-page">'+heading('Настройки','Изменения сохраняются сразу')+
    '<form id="settings-form" class="stack"><section class="panel">'+section('Звук')+audioControls(settings)+
    '<p class="meta audio-hint" '+(settings.music&&settings.sounds?'':'hidden')+'>На iPhone выключи беззвучный режим, чтобы слышать сигналы с музыкой.</p>'+
    action('try-audio','Проверить сигнал',{style:'button outline',glyph:'sound'})+
    '<p id="audio-feedback" class="meta" role="status"></p>'+
    '</section><section class="panel">'+section('Таймер')+'<div class="form-grid">'+
    field('Отдых на силовой','<select name="rest">'+restChoices(settings.rest)+'</select>')+
    field('Отдых на гимнастике','<select name="morningRest">'+restChoices(settings.morningRest)+'</select>')+
    field('Опускание, сек.',numberInput('down',settings.down,1,10))+field('Подъём, сек.',numberInput('up',settings.up,1,10))+
    '</div>'+toggle('wake','Не выключать экран во время занятия')+
    '<details class="voice-settings"><summary>Голосовое сопровождение</summary>'+toggle('voice','Называть упражнения голосом').replace('type="checkbox"','type="checkbox" '+(settings.music?'disabled':''))+'<p class="meta">Доступно в режиме «Только сигналы».</p></details></section></form>'+
    '<section class="panel" style="margin-top:16px">'+section('Твой журнал')+
    '<p id="cloud-status" class="meta" role="status">'+e(cloudStatus)+'</p><p class="muted">Занятия и план появляются автоматически в любом браузере. Общий журнал доступен всем, у кого есть адрес приложения.</p><details class="backup-options"><summary>Резервная копия</summary>'+
    '<div class="inline" style="margin-top:12px">'+action('export','Скачать JSON',{style:'button outline'})+action('import','Импорт JSON')+
    '<input type="file" id="backup-file" accept="application/json,.json" hidden></div></details></section>'+
    '<div class="actions">'+action('edit-morning','Состав зарядки',{style:'button outline'})+link('library','Упражнения','button outline')+'</div>'+
    '</div>';
}
