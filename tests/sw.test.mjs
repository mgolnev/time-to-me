import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const source=await readFile(new URL('../app/dist/sw.js',import.meta.url),'utf8');
async function activate(oldCaches,navigation=()=>Promise.resolve()) {
 const handlers={},deleted=[],navigated=[];let claimed=false,job;
 const tabs=['https://app.test/#today','https://app.test/#training','https://app.test/#breathing-session','https://other.test/'];
 runInNewContext(source,{URL,Set,self:{location:new URL('https://app.test/sw.js'),addEventListener:(name,fn)=>{handlers[name]=fn;},clients:{claim:async()=>{claimed=true;},matchAll:async()=>tabs.map(url=>({url,navigate:value=>{navigated.push(value);return navigation();}}))}},caches:{keys:async()=>oldCaches,delete:async key=>deleted.push(key)}});
 handlers.activate({waitUntil:value=>{job=value;}});await job;return {deleted,navigated,claimed};
}
test('a shell upgrade refreshes old home screens while leaving the active workout untouched',async()=>{
 const result=await activate(['vremya-shell-20261209-full-1','unrelated-cache']);
 assert.ok(result.claimed);assert.deepEqual(result.deleted,['vremya-shell-20261209-full-1']);
 assert.deepEqual(result.navigated,['https://app.test/#today']);
});
test('the first service worker installation does not reload the new page',async()=>{
 assert.deepEqual((await activate([])).navigated,[]);
});
test('activation completes while the refreshed page is still waiting for the worker',async()=>{
 const result=await activate(['vremya-shell-20261209-full-1'],()=>new Promise(()=>{}));
 assert.deepEqual(result.navigated,['https://app.test/#today']);
 assert.ok(result.claimed);
});
