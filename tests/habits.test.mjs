import test from 'node:test';
import assert from 'node:assert/strict';
import {habitDays,nextPractice,todayPractice,dayStory} from '../app/dist/habits.mjs';
import {habitView,settingsView,todayView,practiceContent} from '../app/dist/ui.mjs';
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
 assert.ok(settings.includes('Проверить сигнал'));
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

test('today reflects the actual day, including partial time without calling it complete',()=>{
 const db=freshDB();db.history=[{id:'b',date:'2026-12-08',type:'upper',seconds:60,stopped:true,time:'18:00'},{id:'a',date:'2026-12-08',type:'morning',seconds:120},{id:'old',date:'2026-12-07',type:'upper',seconds:900}];
 const story=dayStory(db,'2026-12-08');assert.equal(story.seconds,180);assert.equal(story.completed,1);assert.ok(story.reflection);
 const html=todayView(db,'2026-12-08');assert.ok(html.includes('is-reflection'));assert.ok(html.includes('3 мин для себя'));assert.ok(html.includes('Часть занятия'));assert.ok(!html.includes('summary-done'));
 assert.ok(!todayView(db,'2026-12-09').includes('is-reflection'));
});
test('choosing another practice offers a start without the removed memory strip',()=>{
 const db=freshDB();db.history=[{id:'a',date:'2026-12-08',type:'morning',seconds:720}];
 const html=todayView(db,'2026-12-08','upper');assert.ok(!html.includes('day-memory'));assert.ok(html.includes('Верх тела и пресс'));assert.ok(html.includes('data-action="start"'));assert.ok(!html.includes('is-reflection'));
 assert.ok(!todayView(db,'2026-12-08',null,false).includes('Сохранено в истории.'));
});
test('a paused session wins over the reflection and unknown duration is not invented',()=>{
 const db=freshDB();db.history=[{id:'a',date:'2026-12-08',type:'morning'}];
 assert.ok(practiceContent(db,'2026-12-08').includes('Ты сделал это.'));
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
 assert.ok(todayView(db,'2026-12-08').includes('Верх тела и пресс · завершено'));
});
