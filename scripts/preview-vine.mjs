import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';

const dist=new URL('../app/dist/',import.meta.url);
const types={'.mjs':'text/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png'};
const port=Number(process.env.VINE_PREVIEW_PORT||8099);
const preview=`<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Предпросмотр лианы</title><link rel="icon" href="data:,"><link rel="stylesheet" href="./style.css"><link rel="stylesheet" href="./atmosphere.css"><link rel="stylesheet" href="./vine-art.css">
<style>
.preview-tools { position:relative;z-index:5;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:8px 12px;background:var(--surface);border-bottom:1px solid var(--border);font:13px system-ui }
.preview-tools[hidden] { display:none }
.preview-tools label { display:flex;align-items:center;gap:5px }
.preview-tools input,.preview-tools button,.preview-tools select { width:auto;min-height:32px;margin:0;padding:2px 6px;font:inherit }
.preview-tools input[type=range] { width:95px }
</style></head>
<body class="at-home"><form class="preview-tools" aria-label="Предпросмотр лианы">
<label>Ветвь <select id="branch"><option>1</option><option>2</option><option>3</option></select></label>
<label>День <input id="stage" type="range" min="0" max="21" value="0"><output id="count" for="stage">0</output></label>
<label>Тема <select id="theme"><option value="dawn">Рассвет</option><option value="morning" selected>Утро</option><option value="day">День</option><option value="sunset">Закат</option><option value="night">Ночь</option></select></label>
<button id="advance" type="button">Следующее завершение</button><button id="repeat" type="button">Ещё занятие сегодня</button></form>
<main id="main" class="shell"></main><nav class="mobile-nav" aria-label="Основное меню"></nav>
<script type="module">
import {emptyJournal} from './sync-model.mjs';
import {todayView,progressView,navigation} from './ui.mjs';
import {vineProgress,vineTransition} from './vine-model.mjs';

const branch=document.querySelector('#branch');
const stage=document.querySelector('#stage');
const theme=document.querySelector('#theme');
const count=document.querySelector('#count');
const main=document.querySelector('#main');
const date='2026-12-15';
let extras=0;
const params=new URLSearchParams(location.search);
if(['1','2','3'].includes(params.get('branch')))branch.value=params.get('branch');
if(params.has('day'))stage.value=params.get('day');
if([...theme.options].some(option=>option.value===params.get('theme')))theme.value=params.get('theme');
if(params.has('clean'))document.querySelector('.preview-tools').hidden=true;

function fixture() {
  const db=emptyJournal();
  db.settings.vineActivatedAt='2026-10-01T04:00:00.000Z';
  const total=(Number(branch.value)-1)*21+Number(stage.value);
  for(let i=0;i<total;i++) {
    const completedDate=new Date(Date.parse(date+'T12:00:00Z')-(total-i-1)*86400000).toISOString().slice(0,10);
    db.history.unshift({id:'day-'+i,type:'morning',date:completedDate,seconds:540,vineEligible:true,
      completedAt:completedDate+'T11:00:00.000Z',completedDate});
  }
  for(let i=0;i<extras;i++) db.history.unshift({id:'extra-'+i,type:i%2?'lower':'breathing',date,seconds:300,vineEligible:true,
    completedAt:date+'T12:'+String(i%60).padStart(2,'0')+':00.000Z',completedDate:date});
  return db;
}
function render(before=null) {
  document.documentElement.dataset.homeScene=theme.value;
  const db=fixture();
  const progress=vineProgress(db.history,db.settings.vineActivatedAt);
  const row=db.history[0];
  const motion=before&&row?vineTransition(before,progress,row):null;
  const page=location.hash==='#progress'?'progress':'today';
  document.body.classList.toggle('at-home',page==='today');
  main.innerHTML=page==='today'?todayView(db,date,null,true,{progress,motion,result:motion?{motion,row}:null}):progressView(db,date);
  document.querySelector('.mobile-nav').innerHTML=navigation(page);
  document.querySelector('#repeat').disabled=!progress.totalDays;
  count.value=progress.stage;
  return progress;
}
function reset() {
  if(Number(branch.value)>1&&Number(stage.value)===0)stage.value=1;
  extras=0;
  render();
}
for(const control of [branch,stage,theme])control.addEventListener('input',reset);
document.querySelector('#advance').addEventListener('click',()=>{
  const before=render();
  if(stage.value==='21') {
    if(branch.value==='3')return;
    branch.value=Number(branch.value)+1;
    stage.value=1;
  } else stage.value=Number(stage.value)+1;
  extras=0;
  render(before);
});
document.querySelector('#repeat').addEventListener('click',()=>{
  const before=render();
  extras++;
  render(before);
});
window.addEventListener('hashchange',()=>render());
reset();
</script></body></html>`;

createServer(async(req,res)=>{
  try {
    const pathname=new URL(req.url,'http://127.0.0.1').pathname;
    const asset=new URL('.'+pathname,dist);
    const type=types[extname(pathname)];
    if(pathname==='/')res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(preview);
    else if(type&&asset.href.startsWith(dist.href)) {
      const body=await readFile(asset);
      res.writeHead(200,{'Content-Type':type}).end(body);
    }
    else res.writeHead(404).end();
  } catch {
    res.writeHead(404).end();
  }
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/'));
