import {BREATH_PRACTICES,BREATH_BY_ID,breathConfig,breathAt,fullCycleDuration,wavePoints,breathingProgress} from './breathing-model.mjs';
import {createBreathingAudio} from './breathing-audio.mjs';
import {action,icon,escapeHTML as e,hhmm,duration,field,numberInput} from './ui.mjs';
import {dateKey} from './program.mjs';
import {uid} from './store.mjs';

const plurals=new Intl.PluralRules('ru');
const countText=(n,one,few,many)=>n+' '+({one,few,many,other:many})[plurals.select(n)];
const sceneImage=(practice,css='',priority=false)=>'<img class="breath-scene-image '+css+'" src="./img/breath-'+e(practice)+'-v1.webp" alt="" decoding="async" '+(priority?'fetchpriority="high"':'loading="lazy"')+'>';
const waveSVG=()=>'<svg class="breath-wave" viewBox="0 0 1000 260" preserveAspectRatio="none" aria-hidden="true"><defs><clipPath id="breath-past"><rect width="400" height="260"/></clipPath></defs><path class="breath-future"/><path class="breath-trail" clip-path="url(#breath-past)"/><circle class="breath-halo" r="20"/><circle class="breath-dot" r="6"/></svg>';

export function createBreathing({read,save,go,render,notice,modal,closeModal,pauseWorkout,record=(row)=>{
  if(!read().history.some(item=>item.id===row.id))read().history.unshift(row);
  return save();
}}) {
  const audio=createBreathingAudio(window);
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  let session=null,result=null,frame=0,lastText='',launch=0,pendingPlan=null;
  const settings=()=>read().settings.breathing;
  const elapsed=()=>session?Math.min(session.total,session.paused?session.elapsed:audio.elapsed()):0;
  const persist=()=>{
    try {if(session)sessionStorage.setItem('vremya-breath-session',JSON.stringify({...session,elapsed:elapsed(),paused:true,starting:false}));else sessionStorage.removeItem('vremya-breath-session');}catch{}
  };
  try {
    const saved=JSON.parse(sessionStorage.getItem('vremya-breath-session')||'null');
    if(saved&&BREATH_BY_ID[saved.practice]&&typeof saved.id==='string'&&Number.isFinite(saved.elapsed)&&saved.elapsed>=0&&
      Number.isFinite(saved.total)&&saved.total>0&&saved.total<=624&&saved.elapsed<saved.total&&
      Number.isInteger(saved.inhale)&&saved.inhale>=2&&saved.inhale<=8&&Number.isInteger(saved.exhale)&&saved.exhale>=2&&saved.exhale<=10&&
      Number.isFinite(saved.started)&&Number.isFinite(new Date(saved.started).getTime())&&[60,180,300,600].includes(saved.plannedSeconds)&&
      !read().history.some(r=>r.id===saved.id))session={
        id:saved.id.slice(0,100),practice:saved.practice,inhale:saved.inhale,exhale:saved.exhale,plannedSeconds:saved.plannedSeconds,
        total:saved.total,started:saved.started,elapsed:saved.elapsed,paused:true,starting:false,
        oldAwards:Array.isArray(saved.oldAwards)?saved.oldAwards.filter(id=>typeof id==='string'):[],
        ...(typeof saved.planId==='string'?{planId:saved.planId.slice(0,100)}:{})
      };
  } catch{}
  function draw() {
    cancelAnimationFrame(frame);
    if(!session||location.hash!=='#breathing-session')return;
    const t=elapsed(),state=breathAt(t,session.inhale,session.exhale);
    if(t>=session.total&&!session.paused){finish();return;}
    const svg=document.querySelector('.breath-wave');
    if(svg) {
      const points=wavePoints(motion.matches?0:t,session.inhale,session.exhale,{span:(session.inhale+session.exhale)*2.5});
      svg.querySelectorAll('path').forEach(path=>path.setAttribute('d',points.path));
      svg.querySelectorAll('circle').forEach(circle=>{circle.setAttribute('cx',points.x);circle.setAttribute('cy',points.y);});
    }
    const text=[Math.ceil(session.total-t),state.phase,state.left,session.paused,session.starting].join(':');
    if(text!==lastText) {
      const set=(id,value)=>{const node=document.getElementById(id);if(node&&node.textContent!==value)node.textContent=value;};
      set('breath-remaining',hhmm(Math.ceil(session.total-t)));
      set('breath-phase',session.starting?'…':session.paused?'Пауза':state.phase==='inhale'?'Вдох':'Выдох');
      set('breath-phase-time',session.paused?'':state.left+' сек');
      lastText=text;
    }
    if(!session.paused)frame=requestAnimationFrame(draw);
  }
  function pause() {
    if(!session||session.paused&&!session.starting)return;
    if(!session.starting&&elapsed()>=session.total){finish();return;}
    session.elapsed=elapsed();session.paused=true;session.starting=false;launch++;
    audio.stop();persist();render();
  }
  audio.oninterrupt=pause;
  async function resume() {
    if(!session||session.starting||!session.paused)return;
    const current=session,token=++launch;
    current.starting=true;render();
    const available=await audio.start(current,settings(),current.elapsed,current.total);
    if(token!==launch||session!==current)return;
    current.starting=false;
    if(document.visibilityState!=='visible'||location.hash!=='#breathing-session'){audio.stop();persist();render();return;}
    current.paused=false;persist();render();
    if(!available&&settings().sound)notice('Звук недоступен. Можно следовать за волной.');
  }
  function openRunner() {
    if(!session)return;
    // Keep resume in the click gesture so audio works on iPhone too.
    history.pushState(null,'','#breathing-session');render();void resume();
  }
  function start(id) {
    if(id&&!Object.hasOwn(BREATH_BY_ID,id))return;
    const practice=id||settings().practice;
    if(session?.practice===practice){openRunner();return;}
    if(session)finish({showResult:false});
    pauseWorkout();
    closeModal();
    settings().practice=practice;
    // Each practice starts its default timer.
    settings().minutes=BREATH_BY_ID[practice].minutes;
    const config=breathConfig(settings());
    const prior=breathingProgress(read().history,dateKey());
    session={id:uid(),practice:config.id,inhale:config.inhale,exhale:config.exhale,plannedSeconds:config.minutes*60,
      total:fullCycleDuration(config.minutes*60,config.inhale,config.exhale),started:Date.now(),elapsed:0,paused:true,starting:false,
      oldAwards:prior.awards.map(a=>a.id),...(pendingPlan&&read().events.some(row=>row.id===pendingPlan&&row.date===dateKey())?{planId:pendingPlan}:{})};
    pendingPlan=null;
    result=null;settings().safetySeen=true;save();
    // Set the route synchronously to keep AudioContext creation in the click gesture.
    openRunner();
  }
  function finish({showResult=true}={}) {
    if(!session)return;
    const s=session,actual=elapsed(),completed=Date.now();
    launch++;audio.stop();cancelAnimationFrame(frame);session=null;persist();
    const row={id:s.id,type:'breathing',practice:s.practice,date:dateKey(new Date(s.started)),
      time:new Intl.DateTimeFormat('ru-RU',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'}).format(s.started),startedAt:new Date(s.started).toISOString(),
      seconds:Math.round(actual),actualSeconds:Math.round(actual*1000)/1000,plannedSeconds:s.plannedSeconds,inhale:s.inhale,exhale:s.exhale,
      cycles:Math.floor((actual+.00001)/(s.inhale+s.exhale)),status:'completed',...(s.planId?{planId:s.planId}:{})};
    const saved=actual>0&&record(row,s.planId,{completed,eligible:actual>=s.total,animate:showResult})!==false;
    closeModal();
    const progress=breathingProgress(read().history,dateKey());
    result={row,progress,saved,awards:progress.awards.filter(a=>!s.oldAwards?.includes(a.id))};
    void audio.dispose();if(showResult)go('breathing-summary');
  }
  function catalog() {
    const s=settings();
    return '<div class="breath-catalog"><header class="breath-heading"><h1>Дыхание</h1></header>'+
      '<div class="breath-practices" aria-label="Дыхательные практики">'+BREATH_PRACTICES.map((p,index)=>{
        const c=s.custom[p.id]||p,running=session?.practice===p.id;
        return '<article class="breath-practice breath-scene-'+p.id+'" aria-label="'+e(p.name)+'">'+sceneImage(p.id,'',index<2)+
          '<div class="breath-practice-copy"><h2>'+e(p.name)+'</h2><p class="breath-rhythm">'+c.inhale+' · '+c.exhale+'</p>'+
          '<div class="breath-card-controls">'+action('breath-start',running?'Продолжить':'Начать',{style:'button',glyph:'play',value:p.id,attrs:'aria-label="'+(running?'Продолжить: ':'Начать: ')+e(p.name)+'"'})+
          (running?action('breath-stop','Завершить',{style:'text-button'}):'')+
          action('breath-edit-rhythm','',{glyph:'sliders',value:p.id,attrs:'aria-label="Настроить ритм: '+e(p.name)+'" title="Настроить ритм"'})+
          '</div></div></article>';
      }).join('')+'</div></div>';
  }
  function runner() {
    if(!session)return catalog();
    lastText='';
    return '<section class="breath-player breath-scene-'+session.practice+'" aria-label="Дыхательная практика">'+
      '<div class="breath-backdrop" aria-hidden="true">'+sceneImage(session.practice,'',true)+'</div><header class="breath-player-head">'+action('breath-leave','',{glyph:'close',attrs:'aria-label="Выйти из практики"'})+'<h1>'+e(BREATH_BY_ID[session.practice].name)+'</h1><span id="breath-remaining" class="breath-remaining">'+hhmm(Math.ceil(session.total-elapsed()))+'</span></header>'+
      '<div class="breath-center"><div id="breath-phase" class="breath-phase" role="status" aria-live="polite">'+(session.paused?'Пауза':'Вдох')+'</div><p id="breath-phase-time" class="muted">'+session.inhale+' сек</p></div>'+
      '<div class="breath-wave-wrap">'+waveSVG()+'</div>'+
      '<footer class="breath-player-controls"><div class="breath-sound">'+action('breath-sound','',{glyph:settings().sound?'sound':'mute',attrs:'aria-label="'+(settings().sound?'Выключить':'Включить')+' звук дыхания" aria-pressed="'+settings().sound+'"'})+'<label><span class="sr-only">Громкость дыхания</span><input id="breath-volume" type="range" min="0" max="1" step="0.01" value="'+settings().volume+'"></label></div>'+
      action('breath-pause','',{style:'button breath-toggle',glyph:session.paused?'play':'pause',attrs:'aria-label="'+(session.paused?'Продолжить':'Пауза')+'" title="'+(session.paused?'Продолжить':'Пауза')+'" '+(session.starting?'disabled':'')})+
      action('breath-stop','Завершить',{style:'text-button'})+'</footer></section>';
  }
  function summary() {
    if(!result)return catalog();
    const {row,awards,saved}=result;
    return '<section class="page-narrow breath-summary"><div class="breath-complete-mark">'+icon('check')+'</div><p class="eyebrow">Время для себя</p><h1>'+e(duration(row.seconds))+' для себя</h1><p class="muted">'+(saved?'Практика сохранена.':row.actualSeconds?'Сохранение не удалось.':'Практика ещё не началась.')+'</p><p class="meta">'+countText(row.cycles,'полный цикл','полных цикла','полных циклов')+'</p>'+
      (awards.length?'<div class="breath-awards new">'+awards.map(a=>'<span>'+icon('star')+e(a.name)+'</span>').join('')+'</div>':'')+
      '<fieldset class="breath-feedback"><legend>Как ты сейчас? <span class="meta">По желанию</span></legend>'+[['calmer','Спокойнее'],['same','Без изменений'],['disliked','Не понравилось']].map(([value,label])=>action('breath-feedback',label,{value,attrs:'aria-pressed="'+(row.feeling===value)+'"'})).join('')+'</fieldset><a href="#today" class="button">Готово</a></section>';
  }
  const handlers={
    'breath-start':start,'breath-return':openRunner,
    'breath-edit-rhythm'(id){
      if(!Object.hasOwn(BREATH_BY_ID,id))return;
      const config={...BREATH_BY_ID[id],...settings().custom[id]};
      modal(config.name,'<form id="breath-rhythm-form" data-practice="'+e(id)+'"><div class="form-grid">'+field('Вдох, сек',numberInput('inhale',config.inhale,2,8,1,true))+field('Выдох, сек',numberInput('exhale',config.exhale,2,10,1,true))+'</div><div class="actions">'+action('breath-comfort','Ритм 3–4',{style:'text-button',value:id})+'<button type="submit" class="button outline">Сохранить ритм</button></div></form>');
    },
    'breath-comfort'(id){const practice=Object.hasOwn(BREATH_BY_ID,id)?id:settings().practice;settings().custom[practice]={inhale:3,exhale:4};save();closeModal();render();},
    'breath-pause'(){if(session?.paused)void resume();else pause();},
    'breath-sound'(){settings().sound=!settings().sound;audio.volume(settings());save();render();},
    'breath-stop':()=>finish(),
    'breath-finish':()=>finish(),
    'breath-leave'(){pause();go('breathing');},
    'breath-plan'(){const id=uid();read().events.unshift({id,date:dateKey(),type:'breathing',minutes:settings().minutes});save();notice('Дыхание добавлено в план на сегодня');},
    'breath-feedback'(value){if(!result||!['calmer','same','disliked'].includes(value))return;const row=read().history.find(r=>r.id===result.row.id);if(row){row.feeling=value;result.row.feeling=value;save();render();}}
  };
  return {handlers,view:page=>page==='breathing-session'?runner():page==='breathing-summary'?summary():catalog(),
    get active(){return !!session;},get running(){return !!session&&!session.paused;},
    routeChanged(){if(location.hash!=='#breathing-session')pause();},pause,
    mounted(){draw();},
    volume(value){settings().volume=Math.max(0,Math.min(1,Number(value)));audio.volume(settings());save();},
    rhythm(form){const practice=form.dataset.practice;if(!Object.hasOwn(BREATH_BY_ID,practice))return;const data=new FormData(form),inhale=Number(data.get('inhale')),exhale=Number(data.get('exhale'));if(!Number.isInteger(inhale)||inhale<2||inhale>8||!Number.isInteger(exhale)||exhale<2||exhale>10)return;settings().custom[practice]={inhale,exhale};save();closeModal();render();},
    fromPlan(id){const row=read().events.find(r=>r.id===id);if(!row||row.type!=='breathing')return;
      if(!session){go('breathing');}
      else go('breathing-session');
      // Link the next start to this optional plan without changing its rhythm.
      pendingPlan=id;
    },
    pagehide(){pause();persist();},dispose(){void audio.dispose();}};
}
