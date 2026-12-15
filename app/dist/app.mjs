import {CloudJournal} from './cloud-sync.mjs';
import {emptyJournal} from './sync-model.mjs';
import {PROGRAM,BY_ID,EVENT_TYPES,LABELS,REST_OPTIONS,dateKey} from './program.mjs';
import {buildPlan,startSession,catchUp,advance,skipExercise,restartExercise,restartPhase,togglePause,addTime} from './engine.mjs';
import {createSignals} from './audio.mjs';
import {createBreathing} from './breathing.mjs';
import {runner,sessionView,secondsLeft,workDetail} from './session-view.mjs';
import {isPartial} from './progress.mjs';
import {STORAGE_KEY,mergeState,appendActivity,parseLocal,normalizeBackup,sanitizeSettings,uid,validDate} from './store.mjs';
import {earliestVineActivation,vineDateKey,vineProgress,vineTransition} from './vine-model.mjs';
import {
  action,field,plate,heading,link,icon,escapeHTML as e,navigation,duration,hhmm,dateOf,
  todayView,homeSceneAt,libraryView,libraryCards,exerciseView,calendarView,planForm,eventForm,journalView,progressView,settingsView,
  restChoices,submit,audioControls,morningForm
} from './ui.mjs';

const root=document.querySelector('#main');
const header=document.querySelector('#site-header');
const mobile=document.querySelector('#mobile-nav');
const modal=document.querySelector('#dialog');
const toast=document.querySelector('#toast');
let toastTimer;
let homeSceneTimer;
let unavailable=false;
let cloud=null;
let cloudStatus='Подключение журнала…';
let hasLocalJournal=false;
const legacyJournalKey=location.hash.startsWith('#connect=')?location.hash.slice(9):null;
if(legacyJournalKey!==null) history.replaceState(null,'',location.pathname+location.search+'#today');
let db=emptyJournal();
try {
  const saved=localStorage.getItem(STORAGE_KEY);
  if (saved) {db=parseLocal(saved);hasLocalJournal=true;}
} catch {
  unavailable=true;
}
let cloudLoading=!hasLocalJournal;
let persisted=structuredClone(db);
const today=()=>dateKey();
let dateSelected=today();
let selectedProgram=null;
let audioTested=false;
let month=dateSelected.slice(0,7);
let importData=null;
let wakeLock=null;
let wakePending=false;
const signals=createSignals(window);
let lastCue='';
let lastPhase='';
let renderedPhase='';
let dayShown=today();
let practiceDayShown=vineDateKey();
const vineOpenedAt=new Date().toISOString();
let completionToSave=null;
let vineToShow=null;
let visibleVineResult=null;
let appStarted=false;
const ROUTES=['today','calendar','library','journal','progress','settings','training','breathing','breathing-session','breathing-summary'];
const sides={left:'Левая сторона',right:'Правая сторона'};
const phaseNames={prep:'Подготовка',work:'Выполнение',side:'Смена стороны',rest:'Отдых',between:'Между подходами'};
const route=()=>{
  const key=location.hash.slice(1);
  return key==='summary'?'today':ROUTES.includes(key)?key:'today';
};
function refreshHomeScene() {
  const now=new Date();
  const scene=homeSceneAt(now);
  const page=document.documentElement;
  if (page.dataset.homeScene!==scene) {
    page.dataset.homeScene=scene;
    document.querySelector('meta[name="theme-color"]').content=getComputedStyle(page).backgroundColor;
  }
  clearTimeout(homeSceneTimer);
  homeSceneTimer=setTimeout(refreshHomeScene,60_000-now.getTime()%60_000);
}
function notice(message) {
  clearTimeout(toastTimer);
  toast.textContent=message;
  toast.hidden=false;
  toastTimer=setTimeout(()=>{toast.hidden=true;},3800);
}
const breathing=createBreathing({read:()=>db,record:recordActivity,save,go,render,notice,modal:showModal,closeModal,pauseWorkout:()=>{
  if(db.session?.paused===null)withSession(togglePause);
  signals.stop();quietVoice();
}});
function save(replace=false) {
  try {
    const raw=localStorage.getItem(STORAGE_KEY);
    const latest=!replace&&raw?parseLocal(raw):structuredClone(persisted);
    const next=replace?db:mergeState(persisted,db,latest);
    localStorage.setItem(STORAGE_KEY,JSON.stringify(next));
    db=next;persisted=structuredClone(db);
    unavailable=false;hasLocalJournal=true;
    if(completionToSave&&next.history.some(row=>row.id===completionToSave.row.id)) {
      const {before,row}=completionToSave;
      completionToSave=null;
      const motion=vineTransition(before,vineProgress(next.history,next.settings.vineActivatedAt),row);
      if(motion&&document.visibilityState==='visible'&&row.completedDate===vineDateKey())vineToShow={motion,row};
    }
    cloud?.changed();
    return true;
  } catch {
    unavailable=true;
    notice('Браузер не смог сохранить данные. Резервную копию можно скачать в настройках.');
    return false;
  }
}
function activateVine() {
  if(db.settings.vineActivatedAt)return;
  db.settings.vineActivatedAt=vineOpenedAt;
  save();
}
function go(next) {
  if (route()===next && location.hash) {render();window.scrollTo(0,0);}
  else location.hash=next;
}
function showModal(title,content) {
  modal.innerHTML='<header class="dialog-head"><h2 id="modal-title">'+e(title)+'</h2>'+
    action('close','',{attrs:'aria-label="Закрыть"',glyph:'close'})+'</header><div class="dialog-body">'+content+'</div>';
  modal.setAttribute('aria-labelledby','modal-title');
  if (!modal.open) modal.showModal();
}
function closeModal() {
  if (modal.open) modal.close();
}
function scheduleSound(frequencies=[660],settings=db.settings) {
  return signals.play(frequencies,settings);
}
function unlockSound(settings=db.settings) {
  return signals.unlock(settings);
}
function voice(message,settings=db.settings) {
  if (settings.music) return;
  if (!('speechSynthesis' in window)||!window.SpeechSynthesisUtterance) return;
  try {
    const utterance=new SpeechSynthesisUtterance(message);
    utterance.lang='ru-RU';
    utterance.rate=.96;
    const available=speechSynthesis.getVoices().find(item=>item.lang.toLowerCase().startsWith('ru')&&item.localService);
    if (!available) { speechSynthesis.getVoices(); return; }
    utterance.voice=available;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  } catch {
    // Voice is optional when no usable local voice is installed.
  }
}
function quietVoice() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
async function tryAudio(settings) {
  if (!settings.sounds&&!settings.voice) {notice('Звук выключен');return;}
  if (settings.sounds&&!await scheduleSound([650,850],settings)) {
    notice('Нажми проверку ещё раз и проверь громкость iPhone');
  }
  if (settings.voice&&!settings.music) voice('Следующее упражнение. Дыхание.',settings);
}
async function testSignal(settings) {
  const feedback=document.querySelector('#audio-feedback');
  if (!settings.sounds) {if(feedback)feedback.textContent='Выбран режим без звука.';return;}
  audioTested=await scheduleSound([650,850],settings);
  if(feedback)feedback.textContent=audioTested?'Слышен сигнал?':'Не удалось включить звук. Попробуй ещё раз.';
  const confirm=document.querySelector('#audio-confirm');if(confirm)confirm.hidden=!audioTested;
}
async function setWake() {
  const active=()=>route()==='training'&&db.session&&db.session.paused===null||route()==='breathing-session'&&breathing.running;
  const enabled=active()&&db.settings.wake&&document.visibilityState==='visible';
  if (!enabled) {
    if (wakeLock) {
      const current=wakeLock;
      wakeLock=null;
      try { await current.release(); } catch {}
    }
    return;
  }
  if (!navigator.wakeLock||wakeLock||wakePending) return;
  wakePending=true;
  try {
    const lock=await navigator.wakeLock.request('screen');
    wakeLock=lock;
    lock.addEventListener('release',()=>{if (wakeLock===lock) wakeLock=null;},{once:true});
    if (!active()||!db.settings.wake||document.visibilityState!=='visible') {
      await lock.release();
    }
  } catch {} finally { wakePending=false; }
}
function start(id,eventId) {
  breathing.pause();
  if (!Object.hasOwn(PROGRAM,id)) return;
  eventId??=db.events.find(row=>row.type===id&&row.date===today())?.id;
  if (db.session?.id===id) { handlers.resume();return; }
  if (db.session) {
    showModal('Переключить тренировку?','<div class="actions">'+action('close','Отмена')+
      action('switch-session','Переключить',{style:'button',value:JSON.stringify([id,eventId])})+'</div>');
    return;
  }
  const plan=buildPlan(id,db.settings);
  if (!plan.items.length) {notice('Включи хотя бы одно упражнение в настройках.');return;}
  unlockSound();
  if (!db.settings.music&&db.settings.voice) voice(plan.items[0].name+(plan.items[0].bilateral?'. '+sides.left:''));
  db.session=startSession(id,plan,uid(),today(),Date.now());
  if (eventId) db.session.eventId=eventId;
  lastCue='';
  lastPhase=db.session.stamp+':0';
  save();
  go('training');
}
function finish(stopped=false,showResult=true) {
  const s=db.session;
  if (!s) return;
  const now=s.ended??Date.now();
  const activePause=s.pauseAt===null?0:Math.max(0,now-s.pauseAt);
  const items=s.items.map((item,index)=>({id:item.id,status:s.results[item.id]||
    (stopped&&s.phases[s.cursor]?.index===index&&s.phases[s.cursor]?.kind!=='prep'?'partial':'notStarted')}));
  const row={
    id:s.stamp,date:s.date,type:s.id,time:new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'}).format(s.started),
    seconds:Math.max(0,Math.min(86400,Math.round((now-s.started-s.pausedMs-activePause)/1000))),
    stopped,items,...(s.programVersion?{programVersion:s.programVersion}:{})
  };
  db.session=null;
  recordActivity(row,s.eventId,{completed:now,eligible:!isPartial(row),animate:showResult&&appStarted&&route()==='training'});
  if (!showResult) return;
  if (db.settings.sounds&&document.visibilityState==='visible') scheduleSound([490,660,830]);
  if (!db.settings.music&&db.settings.voice&&document.visibilityState==='visible') voice(isPartial(row)?'Занятие сохранено.':'Тренировка завершена.');
  selectedProgram=null;go('today');
}
function recordActivity(row,eventId,{completed,eligible=false,animate=true}={}) {
  if(completed!==undefined) {
    const date=new Date(completed);
    row={...row,completedAt:date.toISOString(),completedDate:vineDateKey(date),...(eligible?{vineEligible:true}:{})};
  }
  if(eligible&&!db.history.some(item=>item.id===row.id)) {
    db.settings.vineActivatedAt??=vineOpenedAt;
    if(animate&&document.visibilityState==='visible')completionToSave={row,before:vineProgress(persisted.history,db.settings.vineActivatedAt)};
  }
  appendActivity(db,row,eventId);
  const saved=save();
  closeModal();
  setWake();
  return saved;
}
function cueForPhase(s,now) {
  if (s.paused!==null||document.visibilityState!=='visible'||route()!=='training') return;
  const phase=s.phases[s.cursor];
  const item=s.items[phase.index];
  const marker=s.stamp+':'+s.cursor;
  if (marker!==lastPhase) {
    lastPhase=marker;
    if (s.deadline-now<500) return;
    if (db.settings.sounds) scheduleSound(({work:[800],side:[850,630],rest:[580,410],between:[580,410],prep:[650,810]})[phase.kind]);
    if (!db.settings.music&&db.settings.voice) {
      if (phase.kind==='side') voice(sides[phase.side]);
      if (phase.kind==='prep') voice(item.name+(phase.side?'. '+sides[phase.side]:''));
    }
  }
  const left=secondsLeft(s);
  if (['prep','side','rest','between'].includes(phase.kind)&&left===3&&lastCue!==marker) {
    if (db.settings.sounds) scheduleSound([650]);
    lastCue=marker;
  }
}
function render() {
  const page=route();
  dayShown=today();
  practiceDayShown=vineDateKey();
  document.body.classList.toggle('at-home',page==='today');
  document.body.classList.toggle('training',page==='training'&&!!db.session);
  document.body.classList.toggle('breathing-active',page==='breathing-session'&&breathing.active);
  header.hidden=true;
  header.innerHTML='';
  mobile.innerHTML=navigation(page);
  const previousPlant=page==='today'?root.querySelector('.garden-plant'):null;
  const newVineResult=page==='today'&&!cloudLoading?vineToShow:null;
  if(newVineResult) {
    visibleVineResult=newVineResult;
    vineToShow=null;
  }
  if(visibleVineResult?.row.completedDate!==practiceDayShown)visibleVineResult=null;
  let pageContent;
  switch (page) {
    case 'breathing': case 'breathing-session': case 'breathing-summary': pageContent=breathing.view(page);break;
    case 'library': pageContent=libraryView(); break;
    case 'calendar': pageContent=calendarView(db,dateSelected,month,dayShown,root.querySelector('#month-calendar')?.open); break;
    case 'journal': pageContent=journalView(db); break;
    case 'progress': pageContent=progressView(db,dayShown); break;
    case 'settings': pageContent=settingsView(db.settings,cloudStatus); break;
    case 'training':
      if (!db.session) { go('today'); return; }
      pageContent=runner(db.session,db.settings);
      renderedPhase=db.session.stamp+':'+db.session.cursor+':'+db.session.paused;
      break;
    default: pageContent=todayView(db,dayShown,selectedProgram,!unavailable,{
      practiceDay:practiceDayShown,progress:unavailable?vineProgress(persisted.history,persisted.settings.vineActivatedAt):undefined,
      motion:newVineResult?.motion,result:visibleVineResult
    });
  }
  const storageNotice=unavailable?'<p class="notice attention" style="margin-bottom:12px">Хранение в этом браузере сейчас недоступно. Данные могут не пережить перезагрузку.</p>':'';
  root.innerHTML=storageNotice+(cloudLoading?'<div class="journal-loading" role="status">Открываем твой день…</div>':pageContent);
  if(previousPlant&&!newVineResult) {
    const plant=root.querySelector('.garden-plant');
    if(plant?.dataset.vineState===previousPlant.dataset.vineState)plant.replaceWith(previousPlant);
  }
  if(newVineResult) {
    const update=root.querySelector('.garden-live');
    const message=root.querySelector('.garden-result')?.textContent;
    if(update&&message)requestAnimationFrame(()=>{update.textContent=message;});
  }
  if(!cloudLoading)breathing.mounted();
  setWake();
}
function sync() {
  const s=db.session;
  if (!s) {
    if(route()==='training'){go('today');return;}
    if ((today()!==dayShown||vineDateKey()!==practiceDayShown) && route()==='today') { selectedProgram=null;render(); }
    return;
  }
  const now=Date.now();
  const changed=catchUp(s,now);
  if (s.ended!==null) { finish();return; }
  if (changed) save();
  if (route()!=='training') return;
  const phase=s.phases[s.cursor];
  if (renderedPhase!==s.stamp+':'+s.cursor+':'+s.paused) render();
  cueForPhase(s,now);
  const clock=document.querySelector('#clock');
  const current=hhmm(secondsLeft(s));
  const view=sessionView(s,now);
  document.querySelector('#session-remaining').textContent='До конца ≈ '+hhmm(view.remaining);
  const track=document.querySelector('.track');
  track.setAttribute('aria-valuenow',view.progress);
  track.firstElementChild.style.width=view.progress+'%';
  document.querySelector('#phase-fill').style.width=Math.min(100,view.left/phase.seconds*100)+'%';
  if (clock&&clock.textContent!==current) {
    clock.textContent=current;
    if (phase.kind==='work'&&s.paused===null) document.querySelector('#timer-detail').textContent=workDetail(s,phase,s.items[phase.index]);
  }
}
function withSession(callback) {
  const s=db.session;
  if (!s) return;
  const now=Date.now();
  if (catchUp(s,now)&&s.ended!==null) { finish();return; }
  callback(s,now);
  if (s.ended!==null) finish();
  else {save();sync();}
}
function openEditor(log,row,date) {
  const day=date||today();
  const title=log?(row?'Запись дневника':'Записать занятие'):(row?'Изменить занятие':'Добавить занятие');
  showModal(title,log?eventForm(row,day):planForm(row,day));
}
function chooseMonth(offset) {
  const anchor=dateOf(month+'-01');
  anchor.setUTCMonth(anchor.getUTCMonth()+offset);
  month=dateKey(anchor).slice(0,7);
  dateSelected=month+'-01';
  render();
}
function writeRow(form,isLog) {
  const values=new FormData(form);
  if (!validDate(values.get('date'))||!Object.hasOwn(EVENT_TYPES,values.get('type'))) return;
  const rows=isLog?db.history:db.events;
  const id=form.dataset.id||uid();
  const previous=rows.find(item=>item.id===id);
  const row={...previous,id,date:values.get('date'),type:values.get('type')};
  for (const key of ['time','coach','note',...Object.keys(LABELS)]) {
    const value=values.get(key)?.trim();
    if (value) row[key]=value;
    else delete row[key];
  }
  for (const key of ['minutes','intensity','cost','difficulty','standing']) {
    const value=values.get(key);
    if (value!==null&&value!=='') row[key]=Number(value);
    else delete row[key];
  }
  if (row.seconds!=null&&values.get('minutes')!==String(Math.round(row.seconds/60))) delete row.seconds;
  if (row.items) row.items=row.items.map(item=>{
    const measured={...item};
    for (const [prefix,key] of [['r','reps'],['rr','rightReps'],['s','sets'],['w','weight']]) {
      const value=values.get(prefix+':'+item.id);
      if (value!==null&&value!=='') measured[key]=Number(value);
      else delete measured[key];
    }
    return measured;
  });
  const index=rows.findIndex(item=>item.id===id);
  if (isLog&&index===-1) {
    recordActivity(row);
    selectedProgram=null;go('today');
    return;
  }
  if (index===-1) rows.unshift(row);
  else rows[index]=row;
  save();
  closeModal();
  notice('Запись сохранена');
  render();
}
function exportData() {
  const {session,...backup}=db;
  const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));
  const anchor=document.createElement('a');
  anchor.href=url;
  anchor.download='vremya-dlya-sebya-'+today()+'.json';
  root.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),4000);
}
async function readBackup(file) {
  if (!file) return;
  if (file.size>8*1024*1024) {notice('Файл резервной копии слишком большой.');return;}
  try {
    importData=normalizeBackup(JSON.parse(await file.text()));
    showModal('Импорт резервной копии','<p>В файле '+importData.history.length+' записей дневника и '+importData.events.length+' событий. Импорт заменит общий дневник, календарь и настройки во всех браузерах.</p><div class="actions">'+
      action('close','Отмена')+action('import-confirm','Заменить данные',{style:'button'})+'</div>');
  } catch (error) {notice(error instanceof SyntaxError?'В выбранном файле не удалось прочитать JSON.':error.message);}
}
function settingData(form) {
  const config=structuredClone(db.settings);
  const data=new FormData(form);
  for (const key of ['rest','morningRest','down','up']) {
    if (form.elements[key]) config[key]=Number(data.get(key));
  }
  if (data.has('audioMode')) {config.sounds=data.get('audioMode')!=='silent';config.music=data.get('audioMode')!=='cues';}
  for (const key of ['voice','wake']) {
    if (form.elements[key]) config[key]=form.elements[key].checked;
  }
  if (config.music||!config.sounds) config.voice=false;
  if (config.music!==db.settings.music||config.sounds!==db.settings.sounds) config.audioConfirmed=false;
  return sanitizeSettings(config);
}
function selectProgram(id) {
  if (!Object.hasOwn(PROGRAM,id)||id===selectedProgram) return;
  const position=window.scrollY;
  selectedProgram=id;render();window.scrollTo(0,position);
  root.querySelector('[data-action="select-program"][data-value="'+id+'"]')?.focus({preventScroll:true});
}
const handlers = {
  ...breathing.handlers,
  'breath-plan-start'(id){breathing.fromPlan(id);},
  start,close() {closeModal();},resume() {
    breathing.pause();
    closeModal();
    unlockSound();
    if(db.session?.paused!==null&&db.session) withSession(togglePause);
    go('training');
  },
  'select-program'(value) { selectProgram(value); },
  'edit-morning'() {showModal('Состав зарядки · '+PROGRAM.morning.version,morningForm(db.settings));},
  'cal-day'(value) { dateSelected=value;month=value.slice(0,7);render(); },
  'cal-today'() { dateSelected=today();month=dateSelected.slice(0,7);render(); },
  'month-prev'() { chooseMonth(-1); },
  'month-next'() { chooseMonth(1); },
  exercise(id) { if (BY_ID[id]) showModal(BY_ID[id].name,exerciseView(BY_ID[id])); },
  'new-event'(date) { openEditor(false,null,date); },
  'start-event'(id) {
    const row=db.events.find(item=>item.id===id&&item.date===today());
    if (row) start(row.type,row.id);
  },
  'edit-event'(id) { const row=db.events.find(item=>item.id===id);if(row) openEditor(false,row); },
  'new-log'() { openEditor(true); },
  'edit-log'(id) { const row=db.history.find(item=>item.id===id);if(row) openEditor(true,row); },
  'event-complete'(id) {
    const row=db.events.find(item=>item.id===id);
    if (!row) return;
    if(db.history.some(item=>item.planId===id)) return;
    if (row.date>today()) {notice('Отметить можно сегодня или позже.');return;}
    if (db.session?.eventId===id) { handlers.resume();return; }
    const eligible=row.date===today()&&Object.hasOwn(PROGRAM,row.type);
    recordActivity({...row,id:uid()},id,eligible?{completed:Date.now(),eligible}:undefined);
    selectedProgram=null;go('today');
  },
  'manual-complete'(type) {
    if (!Object.hasOwn(PROGRAM,type)) return;
    const date=today();
    if (db.session?.id===type) { handlers.resume();return; }
    if (db.history.some(row=>row.type===type&&row.date===date&&!isPartial(row))) return;
    const scheduled=db.events.find(item=>item.type===type&&item.date===date);
    recordActivity({...scheduled,id:uid(),date,type},scheduled?.id,{completed:Date.now(),eligible:true});
    selectedProgram=null;go('today');
  },
  'switch-session'(value) {
    const [type,eventId]=JSON.parse(value);
    finish(true,false);
    quietVoice();
    start(type,eventId);
  },
  'delete-event'(id) {
    showModal('Удалить занятие?','<div class="actions">'+action('close','Отмена')+action('confirm-delete-event','Удалить',{style:'button',value:id})+'</div>');
  },
  'delete-log'(id) {
    showModal('Удалить запись?','<p>Запись будет удалена из дневника и статистики.</p><div class="actions">'+action('close','Отмена')+action('confirm-delete-log','Удалить',{style:'button',value:id})+'</div>');
  },
  'confirm-delete-event'(id) {db.events=db.events.filter(item=>item.id!==id);save();closeModal();render();},
  'confirm-delete-log'(id) {db.history=db.history.filter(item=>item.id!==id);save();closeModal();render();},
  'retry-save'() {if(save())render();},
  'try-audio'() { testSignal(db.settings); },
  'test-audio'() { testSignal(db.settings); },
  'audio-heard'() {
    if (!audioTested) return;
    db.settings.audioConfirmed=true;save();
    document.querySelector('#audio-feedback').textContent='Хорошо. Этот режим запомнен.';
    document.querySelector('#audio-confirm').hidden=true;
  },
  'audio-help'() {document.querySelector('#audio-feedback').textContent='Проверь громкость, Bluetooth и беззвучный режим iPhone. Можно выбрать «Без звука».';},
  'open-day'(value) {
    const next=JSON.parse(value);dateSelected=next.date;month=next.date.slice(0,7);
    go('calendar');
  },
  export:exportData,
  import() {document.querySelector('#backup-file').click();},
  'import-confirm'() {
    if (!importData) return;
    if (db.session||breathing.active) {closeModal();notice('Заверши текущее занятие перед импортом.');return;}
    const activation=earliestVineActivation(db.settings.vineActivatedAt,importData.settings.vineActivatedAt);
    if(activation)importData.settings.vineActivatedAt=activation;
    db=importData;
    importData=null;
    save(true);closeModal();render();notice('Резервная копия восстановлена');
  },
  pause() {
    unlockSound();
    withSession(togglePause);
    if (db.session?.paused!=null) quietVoice();
    setWake();
  },
  advance() {withSession((s,now)=>{if(s.paused!==null)togglePause(s,now);advance(s,now);});},
  'restart-phase'() {withSession((s,now)=>{restartPhase(s,now);lastCue='';render();});},
  skip() {withSession(skipExercise);},
  extra(value) {withSession(s=>{addTime(s,Number(value));render();});},
  previous() {withSession((s,now)=>{const p=s.phases[s.cursor];restartExercise(s,p.index-(p.kind==='rest'?0:1),now);});},
  'session-audio'() {
    showModal('Звук','<form id="session-audio-form">'+audioControls(db.settings)+'<p class="meta audio-hint" '+(db.settings.music&&db.settings.sounds?'':'hidden')+'>На iPhone выключи беззвучный режим для сигналов с музыкой.</p>'+action('test-audio','Проверить сигнал',{style:'button outline',glyph:'sound'})+'<p id="audio-feedback" class="meta" role="status"></p><div id="audio-confirm" hidden>'+action('audio-heard','Слышно',{style:'button outline'})+action('audio-help','Не слышно',{style:'text-button'})+'</div>'+action('close','Готово',{style:'button'})+'</form>');
  },
  'session-rest'() {
    const s=db.session;
    if (!s) return;
    const key=s.id==='morning'?'morningRest':'rest';
    showModal('Отдых в этой тренировке','<form id="rest-form" class="stack">'+
      field('Отдых','<select name="rest">'+restChoices(s.restOverride||db.settings[key])+'</select>')+
      '<div class="actions">'+submit('Применить')+'</div></form>');
  },
  'leave-session'() {
    showModal('Выйти из тренировки?','<p>Можно поставить таймер на паузу и вернуться к занятию позже.</p><div class="actions">'+
      action('finish-early','Завершить занятие',{style:'text-button danger'})+
      action('pause-leave','На паузу и выйти',{style:'button'})+'</div>');
  },
  'pause-leave'() {
    closeModal();
    withSession((s,now)=>{if(s.paused===null)togglePause(s,now);});
    quietVoice();
    if (db.session) go('today');
  },
  'finish-early'() {finish(true);}
};

document.addEventListener('click',event=>{
  if(event.target.closest('a.nav-link[href="#today"]')) {event.preventDefault();selectedProgram=null;go('today');return;}
  const button=event.target.closest('button[data-action]');
  if (!button||button.disabled) return;
  const key=button.dataset.action;
  if (Object.hasOwn(handlers,key)) handlers[key](button.dataset.value);
});
document.addEventListener('input',event=>{
  if(event.target.id==='breath-volume')breathing.volume(event.target.value);
  if (['exercise-search','exercise-filter'].includes(event.target.id)) {
    document.querySelector('#library-list').innerHTML=libraryCards(document.querySelector('#exercise-search').value,document.querySelector('#exercise-filter').value);
  }
});
document.addEventListener('change',event=>{
  const form=event.target.closest('form');
  if (['settings-form','session-audio-form'].includes(form?.id)) {
    db.settings=settingData(form);signals.stop();quietVoice();audioTested=false;save();
    const hint=form.querySelector('.audio-hint');if(hint)hint.hidden=!db.settings.music||!db.settings.sounds;
    const voiceField=form.querySelector('[name=voice]');if(voiceField){voiceField.disabled=db.settings.music||!db.settings.sounds;voiceField.checked=db.settings.voice;}
    const feedback=form.querySelector('#audio-feedback');if(feedback)feedback.textContent='';
    const confirm=form.querySelector('#audio-confirm');if(confirm)confirm.hidden=true;
    if(form.id==='session-audio-form') render();
  }
  if (event.target.id==='backup-file') {
    readBackup(event.target.files[0]);
    event.target.value='';
  }
});
document.addEventListener('submit',event=>{
  const form=event.target;
  event.preventDefault();
  if (form.id==='settings-form') {
    db.settings=settingData(form);
    signals.stop();
    if(db.settings.music||!db.settings.voice) quietVoice();
    save();render();notice('Настройки сохранены');
  }
  if (form.id==='event-form') writeRow(form,false);
  if (form.id==='history-form') writeRow(form,true);
  if (form.id==='breath-rhythm-form')breathing.rhythm(form);
  if (form.id==='morning-form') {
    const settings=structuredClone(db.settings);
    for (const id of PROGRAM.morning.ids) {
      const {amount,sets=1,defaultDisabled=false}=BY_ID[id];
      const override=settings.overrides[id]??={};
      for (const [key,baseline] of [['amount',amount],['sets',sets]]) {
        const control=form.elements.namedItem(key+':'+id);
        if (control.value===control.defaultValue) continue;
        if (control.valueAsNumber===baseline) delete override[key];
        else override[key]=control.valueAsNumber;
      }
      const enabled=form.elements.namedItem('enabled:'+id);
      if (enabled.checked!==enabled.defaultChecked) {
        const disabled=!enabled.checked;
        if (disabled===defaultDisabled) delete override.disabled;
        else override.disabled=disabled;
      }
    }
    db.settings=sanitizeSettings(settings);
    save();closeModal();render();notice('Состав зарядки сохранён');
  }
  if (form.id==='rest-form') {
    const seconds=Number(new FormData(form).get('rest'));
    closeModal();
    if (!REST_OPTIONS.includes(seconds)) return;
    withSession((s,now)=>{
      s.restOverride=seconds;
      const isRest=p=>p.kind==='rest'||(p.kind==='between'&&!s.items[p.index].stretch);
      const current=s.phases[s.cursor];
      if (isRest(current)) {
        const left=s.paused??(s.deadline-now);
        const residual=Math.max(1000,left+(seconds-current.seconds)*1000);
        if (s.paused===null) s.deadline=now+residual;
        else s.paused=residual;
      }
      s.phases.slice(s.cursor).filter(isRest).forEach(p=>{p.seconds=seconds;});
      render();
    });
  }
});
window.addEventListener('hashchange',()=>{
  breathing.routeChanged();
  if(location.hash.startsWith('#connect=')) {location.reload();return;}
  if(location.hash==='#summary') history.replaceState(null,'','#today');
  closeModal();
  if (route()!=='training') quietVoice();
  if(route()==='today') selectedProgram=null;
  else {
    visibleVineResult=null;
    if(route()!=='breathing-summary')vineToShow=null;
  }
  render();
  window.scrollTo(0,0);
  sync();
});
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState!=='visible')breathing.pause();
  if (document.visibilityState==='visible') {refreshHomeScene();sync();void cloud?.sync();}
  setWake();
});
window.addEventListener('pagehide',()=>{vineToShow=null;visibleVineResult=null;breathing.pagehide();});
window.addEventListener('pageshow',()=>{refreshHomeScene();sync();void cloud?.sync();});
window.addEventListener('online',()=>void cloud?.sync());
window.addEventListener('storage',event=>{
  if (event.key!==STORAGE_KEY||!event.newValue) return;
  try {
    db=parseLocal(event.newValue);persisted=structuredClone(db); render(); sync();cloud?.changed();
  } catch {notice('Не удалось прочитать обновление из другой вкладки.');}
});
if ('serviceWorker' in navigator) {
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register('./sw.js').catch(()=>{});
  });
}
if(location.hash==='#summary') history.replaceState(null,'','#today');
refreshHomeScene();
render();
sync();
appStarted=true;
setInterval(sync,200);

cloud=new CloudJournal({shared:true,importLocal:hasLocalJournal,legacyKey:legacyJournalKey,storage:(()=>{try{return localStorage;}catch{return null;}})(),read:()=>db,apply:next=>{
  const session=db.session;
  db={...next,session:session&&next.history.some(row=>row.id===session.stamp)?null:session};
  save(true);if(unavailable)throw new Error('Не удалось сохранить локальную копию.');render();sync();
},onStatus:status=>{
  cloudStatus=status;
  if(cloudLoading&&(/Синхронизировано|Нет связи|Пока сохранено|Недостаточно места/.test(status))) {cloudLoading=false;render();}
  const label=document.querySelector('#cloud-status');if(label) label.textContent=status;
}});
cloudStatus=cloud.status;
const initialCloudLabel=document.querySelector('#cloud-status');if(initialCloudLabel)initialCloudLabel.textContent=cloudStatus;
void cloud.start().finally(()=>{activateVine();if(cloudLoading){cloudLoading=false;render();}});
setInterval(()=>{if(document.visibilityState==='visible') void cloud.poll();},3000);
