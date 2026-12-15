import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyJournal} from '../app/dist/sync-model.mjs';
test('real app startup wires the breathing route and delegated controls without a browser',async()=>{
  const previous=new Map(),listeners=new Map(),windowListeners=new Map(),frames=new Map(),nodes=new Map();let frameId=0;
  const local=new Map([['vremya-db-v1',JSON.stringify(emptyJournal())]]),tab=new Map();
  const storage=map=>({getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)});
  const node=()=>({innerHTML:'',hidden:false,content:'',open:false,textContent:'',classList:{toggle(){}},querySelector:()=>null});
  for(const name of ['#main','#site-header','#mobile-nav','#dialog','#toast','meta[name="theme-color"]'])nodes.set(name,node());
  let hash='#breathing';
  const location={pathname:'/',search:'',get hash(){return hash;},set hash(value){hash=value.startsWith('#')?value:'#'+value;queueMicrotask(()=>windowListeners.get('hashchange')?.());}};
  const globals={localStorage:storage(local),sessionStorage:storage(tab),location,navigator:{},
    history:{pushState:(a,b,value)=>{hash=value;},replaceState(){}},getComputedStyle:()=>({backgroundColor:'#000'}),
    document:{visibilityState:'visible',body:{classList:{toggle(){}}},documentElement:{dataset:{}},querySelector:name=>nodes.get(name)||null,getElementById:()=>null,addEventListener:(name,fn)=>listeners.set(name,fn)},
    window:{performance,matchMedia:()=>({matches:false}),scrollTo(){},addEventListener:(name,fn)=>windowListeners.set(name,fn)},
    fetch:async()=>{throw new Error('offline test');},setInterval:()=>0,setTimeout:()=>0,clearTimeout(){},
    requestAnimationFrame:fn=>{frames.set(++frameId,fn);return frameId;},cancelAnimationFrame:id=>frames.delete(id)};
  for(const [key,value] of Object.entries(globals)){previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});}
  const click=name=>listeners.get('click')({target:{closest:selector=>selector.startsWith('button')?{dataset:{action:name,value:''}}:null}});
  try {
    await import('../app/dist/app.mjs');await new Promise(resolve=>setImmediate(resolve));
    assert.match(nodes.get('#main').innerHTML,/<h1>Дыхание<\/h1>/);
    assert.match(nodes.get('#main').innerHTML,/<div class="breath-catalog">/);
    assert.equal((nodes.get('#main').innerHTML.match(/<article class="breath-practice /g)||[]).length,4);
    assert.equal((nodes.get('#main').innerHTML.match(/data-action="breath-start"/g)||[]).length,4);
    assert.doesNotMatch(nodes.get('#main').innerHTML,/О практике|Твои спокойные минуты|breath-minutes|breath-duration|breath-feature/);
    assert.match(nodes.get('#mobile-nav').innerHTML,/href="#breathing" aria-current="page"/);
    click('breath-start');await new Promise(resolve=>setImmediate(resolve));assert.equal(location.hash,'#breathing-session');assert.match(nodes.get('#main').innerHTML,/breath-wave/);
    assert.match(nodes.get('#main').innerHTML,/breath-backdrop/);assert.doesNotMatch(nodes.get('#main').innerHTML,/В своём ритме|Продолжи в своём темпе|Не нужно дышать глубже обычного/);
    click('breath-pause');assert.match(nodes.get('#main').innerHTML,/Продолжить/);
    click('breath-finish');await new Promise(resolve=>setImmediate(resolve));assert.equal(location.hash,'#breathing-summary');assert.match(nodes.get('#main').innerHTML,/для себя/);
  } finally {
    windowListeners.get('pagehide')?.();
    for(const [key,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}
  }
});
