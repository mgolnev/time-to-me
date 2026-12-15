import test from 'node:test';
import assert from 'node:assert/strict';
import {habitDays,nextPractice,todayPractice,dayStory} from '../app/dist/habits.mjs';
import {habitView,settingsView,todayView,practiceContent,homeSceneAt} from '../app/dist/ui.mjs';
import {freshDB} from '../app/dist/store.mjs';
test('chart uses seven actual dates and excludes partial and unrelated entries',()=>{
 const rows=[{date:'2026-12-08',type:'morning'},{date:'2026-12-08',type:'upper'},{date:'2026-12-07',type:'lower',stopped:true},{date:'2026-12-08',type:'recovery'},{date:'2026-12-01',type:'morning'}];
 const days=habitDays(rows,'2026-12-08');assert.equal(days.length,7);assert.equal(days[0].date,'2026-12-02');assert.equal(days[6].count,2);assert.equal(days.slice(0,6).reduce((n,d)=>n+d.count,0),0);
});
test('empty chart does not invent activity',()=>{
 const days=habitDays([],'2026-12-08');assert.ok(days.every(d=>d.count===0));
 assert.ok(habitView([],'2026-12-08').includes('Начни с малого'));
});
test('home week sums real effort per day without inventing time for manual marks',()=>{
 const history=[{date:'2026-12-08',type:'morning',seconds:120},{date:'2026-12-08',type:'upper',seconds:180,stopped:true},{date:'2026-12-08',type:'massage',minutes:60},{date:'2026-12-07',type:'lower'}];
 const days=habitDays(history,'2026-12-09');
 assert.equal(days.find(d=>d.date==='2026-12-08').seconds,300);
 assert.equal(days.find(d=>d.date==='2026-12-07').seconds,0);
 const home=habitView(history,'2026-12-09',{home:true});
 assert.ok(home.includes('<strong>5</strong><small>мин</small>'));
 assert.ok(!home.includes('href="#journal"'));
 assert.ok(habitView(history,'2026-12-09').includes('href="#journal"'));
});
test('next step uses a future planned practice or tomorrow morning, never an immediate repeat',()=>{
 const db=freshDB();db.events=[{date:'2026-12-08',type:'upper'},{date:'2026-12-10',type:'lower',time:'12:00'}];
 assert.equal(nextPractice(db,'2026-12-08').date,'2026-12-09');db.events=[];assert.equal(nextPractice(db,'2026-12-08').date,'2026-12-09');
});
test('settings retain audio controls without the removed sections',()=>{
 const settings=settingsView(freshDB().settings);for(const label of ['Как приложение на iPhone','Правила нагрузки','Использовать отведение ноги','Фактические подходы'])assert.ok(!settings.includes(label));
 assert.ok(settings.includes('Проверить сигнал'));assert.ok(!settings.includes('data-action="cloud-link"'));assert.ok(!settings.includes('data-action="cloud-enter"'));
});

test('today respects unfinished plan, paused session and completed activities',()=>{
 const db=freshDB();db.history=[];db.events=[{id:'later',date:'2026-12-08',type:'upper',time:'19:00'},{id:'early',date:'2026-12-08',type:'lower',time:'12:00'}];
 assert.equal(todayPractice(db,'2026-12-08').id,'early');
 db.history=[{date:'2026-12-08',type:'lower'}];assert.equal(todayPractice(db,'2026-12-08').source,'tomorrow');
 db.session={id:'morning',date:'2026-12-08'};assert.equal(todayPractice(db,'2026-12-08').source,'resume');
 db.session=null;db.events=[];db.history=[{type:'morning',date:'2026-12-08'}];assert.equal(todayPractice(db,'2026-12-08').source,'tomorrow');
 db.history=['morning','lower','upper'].map(type=>({type,date:'2026-12-08'}));
 assert.equal(todayPractice(db,'2026-12-08').source,'tomorrow');
});

test('home has one continuous scene and no horizontal carousel',()=>{
 const html=todayView(freshDB(),'2026-12-08','upper');
 assert.ok(!html.includes('program-carousel'));assert.equal((html.match(/<article/g)||[]).length,1);
 assert.ok(html.includes('Верх тела и пресс'));assert.ok(html.includes('data-value="upper"'));
});

test('home background changes at each Moscow time boundary and stays dark past midnight',()=>{
 const boundaries=[
  ['2026-12-11T02:00:00Z','night','dawn'],
  ['2026-12-11T05:00:00Z','dawn','morning'],
  ['2026-12-11T08:00:00Z','morning','day'],
  ['2026-12-11T14:00:00Z','day','sunset'],
  ['2026-12-11T18:00:00Z','sunset','night'],
  ['2026-12-11T21:00:00Z','night','night'],
 ];
 for (const [timestamp,before,after] of boundaries) {
  const date=new Date(timestamp);
  assert.equal(homeSceneAt(new Date(date.getTime()-1)),before,timestamp);
  assert.equal(homeSceneAt(date),after,timestamp);
 }
});

test('today reflects the actual day without a growth caption before the first counted practice',()=>{
 const db=freshDB();db.history=[{id:'b',date:'2026-12-08',type:'upper',seconds:60,stopped:true,time:'18:00'},{id:'a',date:'2026-12-08',type:'morning',seconds:120},{id:'old',date:'2026-12-07',type:'upper',seconds:900}];
 const story=dayStory(db,'2026-12-08');assert.equal(story.seconds,180);assert.equal(story.completed,1);assert.ok(story.reflection);
 const html=todayView(db,'2026-12-08');assert.ok(html.includes('is-reflection'));assert.ok(html.includes('<h2>3 минуты для себя</h2>'));assert.ok(html.includes('Часть занятия'));
 assert.doesNotMatch(html,/activity-seal|garden-stage|Первое занятие даст росток/);
 db.settings.vineActivatedAt='2026-12-08T06:00:00.000Z';
 Object.assign(db.history[1],{completedDate:'2026-12-08',completedAt:'2026-12-08T07:00:00.000Z',vineEligible:true});
 assert.match(todayView(db,'2026-12-08'),/<p class="garden-stage">1 из 21 дня с практикой<\/p>/);
 assert.ok(!todayView(db,'2026-12-09').includes('is-reflection'));
});
test('choosing another practice keeps the day overview while offering a start',()=>{
 const db=freshDB();db.history=[{id:'a',date:'2026-12-08',type:'morning',seconds:720}];
 const html=todayView(db,'2026-12-08','upper');assert.ok(!html.includes('day-memory'));assert.ok(html.includes('Верх тела и пресс'));assert.ok(html.includes('data-action="start"'));assert.ok(html.includes('is-reflection'));
 assert.doesNotMatch(html,/class="hero-context">Время для себя|data-action="manual-complete"/);
 assert.ok(html.includes('day-overview'));
 assert.ok(!todayView(db,'2026-12-08',null,false).includes('Сохранено в истории.'));
});
test('a paused session wins over the reflection and unknown duration is not invented',()=>{
 const db=freshDB();db.history=[{id:'a',date:'2026-12-08',type:'morning'}];
 assert.ok(practiceContent(db,'2026-12-08').includes('Сегодня ты выбрал время для себя.'));
 const completed=todayView(db,'2026-12-08','morning');
 assert.ok(completed.includes('is-reflection'));
 assert.ok(!completed.includes('data-action="start"'));
 assert.match(completed,/data-value="morning"[^>]+aria-pressed="true"/);
 db.session={id:'upper',date:'2026-12-08'};
 const html=todayView(db,'2026-12-08');assert.ok(html.includes('data-action="resume"'));assert.ok(!html.includes('is-reflection'));
});

test('a newer manual completion is not hidden by an earlier timed partial entry',()=>{
 const db=freshDB();db.history=[{id:'manual',date:'2026-12-08',type:'upper'},{id:'partial',date:'2026-12-08',type:'upper',time:'19:00',seconds:60,stopped:true}];
 assert.equal(dayStory(db,'2026-12-08').latest.id,'manual');
 const html=todayView(db,'2026-12-08');assert.ok(html.includes('<span>Верх тела и пресс</span>'));assert.ok(html.includes('Часть занятия'));assert.ok(!html.includes('· завершено'));
});


test('the daily story includes every recorded activity and only today’s actual time',()=>{
 const db=freshDB();db.events=[{date:'2026-12-09',type:'lower',minutes:100}];
 db.history=[
  {id:'strength',date:'2026-12-09',type:'upper',seconds:900},
  {id:'morning',date:'2026-12-09',type:'morning',seconds:600},
  {id:'padel',date:'2026-12-09',type:'game',minutes:30},
  {id:'recovery',date:'2026-12-09',type:'recovery',minutes:5},
  {id:'yesterday',date:'2026-12-08',type:'morning',seconds:700}
 ];
 const story=dayStory(db,'2026-12-09');assert.equal(story.seconds,3600);assert.equal(story.completed,4);
 assert.deepEqual(story.activities.map(x=>x.type),['recovery','game','morning','upper']);
 const html=practiceContent(db,'2026-12-09');
 assert.ok(html.includes('<h2>60 минут для себя</h2>'));
 for(const name of ['Зарядка','Верх тела и пресс','Самостоятельная игра','Восстановление']) assert.ok(html.includes('<span>'+name+'</span>'));
 assert.ok(!html.includes('data-action="open-day"'));assert.ok(!todayView(db,'2026-12-09').includes('day-reminder'));
});
test('switching completed and pending tabs keeps the same overview and page mode',()=>{
 const db=freshDB();db.history=[{date:'2026-12-09',type:'morning',seconds:600}];
 const views=[null,'morning','lower','upper'].map(id=>todayView(db,'2026-12-09',id));
 const overview=html=>html.match(/<div class="day-overview">[\s\S]*?<\/div>/)?.[0];
 for(const html of views) {assert.ok(html.includes('is-reflection'));assert.equal(overview(html),overview(views[0]));assert.equal(html.includes('class="day-focus"'),html.includes('data-action="start"'));}
 assert.ok(!practiceContent(db,'2026-12-09','morning').includes('data-action="start"'));
 assert.ok(practiceContent(db,'2026-12-09','lower').includes('data-action="start"'));
});
test('unknown time stays unknown, and repeats do not hide completed activities',()=>{
 const db=freshDB();db.history=[{date:'2026-12-09',type:'morning'},{date:'2026-12-09',type:'morning',seconds:600},{date:'2026-12-09',type:'upper',seconds:120,stopped:true}];
 const story=dayStory(db,'2026-12-09');assert.equal(story.seconds,720);assert.ok(story.unknownTime);assert.equal(story.completed,2);
 assert.equal(story.activities.find(x=>x.type==='morning').count,2);
 const html=practiceContent(db,'2026-12-09');assert.ok(html.includes('Не меньше 12 минут для себя'));assert.ok(html.includes('× 2'));assert.ok(html.includes('Часть занятия'));
});
test('rest encouragement follows the plan without inventing a completed workout',()=>{
 const db=freshDB();db.history=[];db.events=[{date:'2026-12-09',type:'rest'}];
 const html=todayView(db,'2026-12-09');assert.ok(html.includes('Сегодня — восстановление'));assert.ok(html.includes('Отдых и восстановление'));assert.equal(dayStory(db,'2026-12-09').completed,0);
 db.events=[];
 const pending=practiceContent(db,'2026-12-09');assert.ok(pending.includes('data-action="start"'));assert.ok(!pending.includes('Отдых и восстановление</span>'));
});

 test('completed practices appear once and program choices follow the daily summary and actions',()=>{
 const db=freshDB();db.history=['morning','upper','hip'].map(type=>({id:type,type,date:'2026-12-09',seconds:120}));
 for(const selected of [null,'morning','upper','hip']) {
  const html=todayView(db,'2026-12-09',selected);
  assert.ok(html.indexOf('id="program-current"')<html.indexOf('class="program-picker"'));
  assert.ok(!html.includes('Сегодня выполнено'));assert.ok(!html.includes('Можно восстанавливаться.'));assert.ok(!html.includes('reflection-bottom'));assert.ok(!html.includes('Хорошая работа'));assert.ok(!html.includes('day-reminder'));
  assert.ok(!html.includes('data-action="start"'));assert.ok(html.includes('Сгибатели'));
  assert.equal((html.match(/<span>Сгибатели бедра<\/span>/g)||[]).length,1);
 }
});
