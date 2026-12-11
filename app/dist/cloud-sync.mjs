import {normalizeBackup,uid} from './store.mjs';
import {changeBatch,emptyJournal,makeChanges,applyChanges,reconcile} from './sync-model.mjs';
import {journalCache} from './journal-cache.mjs';
export const CLOUD_KEY='vremya-cloud-v1';
export const SHARED_KEY='vremya-shared-v1';
const snapshot=value=>normalizeBackup(value);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const validJournalKey=key=>typeof key==='string'&&/^[A-Za-z0-9_-]{43}$/.test(key);
const makeKey=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export class CloudJournal {
  constructor({storage,fetcher=globalThis.fetch,read,apply,onStatus=()=>{},cache=journalCache(storage),shared=false,importLocal=true,legacyKey=null}) {
    Object.assign(this,{storage,fetcher,read,apply,onStatus,cache,shared,importLocal,legacyKey});
    // Native browser fetch requires its Window/Worker receiver, not this journal.
    this.fetcher=fetcher.bind(globalThis);
    this.initialLocal=snapshot(read());
    this.meta={};this.dirty=true;this.generation=0;this.active=false;this.busy=null;this.timer=null;this.status='Подключение журнала…';
    let saved;
    try {saved=JSON.parse(storage.getItem(CLOUD_KEY)||'null');if(validJournalKey(saved?.key))this.meta={key:saved.key};} catch {}
    this.ready=this.load(saved).catch(error=>{this.loadError=error;});
  }
  async load(saved) {
    if(this.shared) {
      const cached=await this.cache.get(SHARED_KEY);
      this.legacyKey=validJournalKey(this.legacyKey)?this.legacyKey:validJournalKey(saved?.key)?saved.key:null;
      this.meta=cached?{...cached,key:SHARED_KEY}:{key:SHARED_KEY,protocol:2,base:emptyJournal(),cursor:0,initialized:false,bootstrap:true,pending:null};
      return;
    }
    if(!this.meta.key)return;
    const cached=saved.protocol===2?await this.cache.get(saved.key):null;
    this.meta=cached?{...cached,key:saved.key}:{key:saved.key,protocol:2,base:saved.base?snapshot(saved.base):emptyJournal(),cursor:0,initialized:false,bootstrap:true,pending:null};
  }
  setStatus(value) {if(this.status!==value) {this.status=value;this.onStatus(value);}}
  async persist(meta=this.meta) {
    const generation=this.generation;
    await this.cache.set(meta.key,meta);
    if(generation!==this.generation)throw new Error('Подключение отменено.');
    this.storage.setItem(this.shared?SHARED_KEY:CLOUD_KEY,JSON.stringify({key:meta.key,protocol:2}));
    this.meta=meta;
  }
  async request(method,key,input=null,since=null) {
    const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),12000);
    try {
      const importing=method==='IMPORT';
      const path=importing?'/api/shared-journal/import':this.shared?'/api/shared-journal':'/api/journal';
      const response=await this.fetcher(path+(since!==null?'?since='+since:''),{method:importing?'POST':method,cache:'no-store',signal:controller.signal,
        headers:{...(!this.shared||importing?{Authorization:'Bearer '+key}:{}),...(input?{'Content-Type':'application/json'}:{}),...(since!==null?{'If-None-Match':'"'+since+'"'}:{})},
        ...(input?{body:JSON.stringify(input)}:{})});
      if(response.status===304) return null;
      if(importing&&response.status===404)return {protocol:2,revision:0};
      if(!response.ok) {
        if(response.status===507) throw new Error('Недостаточно места для журнала. Записи остались на устройстве.');
        throw new Error(response.status===404?'Журнал недоступен. Записи остались на устройстве.':'Нет связи. Записи остались на устройстве.');
      }
      const result=await response.json();
      if(result.protocol!==2||!Number.isSafeInteger(result.revision)||result.revision<0) throw new Error('Неверный ответ журнала.');
      return result;
    } finally {clearTimeout(timeout);}
  }
  async feed(key,base,cursor) {
    let data=base;const deleted=[];
    for(let page=0;page<1000;page++) {
      const result=await this.request('GET',key,null,cursor);
      if(!result) return {data,cursor,deleted};
      if(!Array.isArray(result.changes)||!Number.isSafeInteger(result.cursor)||result.cursor<cursor||result.cursor>result.revision||(result.hasMore&&result.cursor===cursor)) throw new Error('Неверная страница журнала.');
      if(result.changes.length)data=applyChanges(data,result.changes);deleted.push(...result.changes.filter(row=>row.deleted));cursor=result.cursor;
      if(!result.hasMore)return {data,cursor,deleted};
    }
    throw new Error('Слишком много страниц журнала.');
  }
  async commit(meta,data) {
    // If the local save fails, do not advance the checkpoint; the next pull retries it.
    const before=snapshot(this.read()),generation=this.generation;
    try {
      if(!same(data,before)) await this.apply(data);
      await this.persist(meta);
    } catch(error) {
      if(generation===this.generation) {
        const restored=reconcile(data,snapshot(this.read()),before);
        if(!same(restored,snapshot(this.read()))) await this.apply(restored);
      }
      throw error;
    }
  }
  async start() {
    try {
      await this.ready;
      if(this.loadError)throw this.loadError;
      if(!this.meta.key) {
        await this.persist({key:makeKey(),protocol:2,base:emptyJournal(),cursor:0,initialized:false,bootstrap:true,pending:null});
      }
      this.dirty=true;this.active=true;return await this.sync();
    } catch {this.setStatus('Пока сохранено на устройстве');}
  }
  changed() {
    this.dirty=true;
    if(!this.active) return;
    clearTimeout(this.timer);this.timer=setTimeout(()=>{this.timer=null;void this.sync(false);},350);
  }
  poll() {return this.sync(false);}
  async sync(force=true) {
    if(!this.active||this.busy)return this.busy;
    clearTimeout(this.timer);this.timer=null;
    this.busy=this.run(force).catch(error=>this.setStatus(/^(Журнал недоступен|Недостаточно места)/.test(error.message)?error.message:'Нет связи. Записи остались на устройстве.')).finally(()=>{this.busy=null;});
    return this.busy;
  }
  async run(force) {
    await this.ready;if(this.loadError)throw this.loadError;const generation=this.generation;
    this.setStatus('Синхронизация…');
    if(!this.meta.initialized) {
      await this.request('POST',this.meta.key,{protocol:2});
      if(generation!==this.generation)return;
      await this.persist({...this.meta,initialized:true});
    }
    if(this.shared&&(!this.meta.imported||(this.legacyKey&&this.meta.importedKey!==this.legacyKey))) {
      if(this.legacyKey)await this.request('IMPORT',this.legacyKey,{protocol:2});
      if(generation!==this.generation)return;
      await this.persist({...this.meta,imported:true,importedKey:this.legacyKey});
    }
    if(this.meta.bootstrap) {
      const initial=await this.feed(this.meta.key,emptyJournal(),0);
      if(generation!==this.generation)return;
      let next;
      if(this.shared) {
        const local=snapshot(this.read());
        // A new browser must not upload its initial sample plan. On upgrade,
        // add only missing local records; the common journal is authoritative.
        next=reconcile(this.initialLocal,local,initial.data,initial.deleted);
        if(this.importLocal) {
          if(initial.cursor===0)next=reconcile(emptyJournal(),local,initial.data,initial.deleted);
          else for(const field of ['history','events']) {
            const ids=new Set(next[field].map(row=>row.id));
            const deleted=new Set(initial.deleted.filter(row=>row.kind===field).map(row=>row.id));
            next[field].push(...local[field].filter(row=>!ids.has(row.id)&&!deleted.has(row.id)));
          }
        }
      } else next=reconcile(this.meta.base,snapshot(this.read()),initial.data,initial.deleted);
      await this.commit({...this.meta,base:initial.data,cursor:initial.cursor,bootstrap:false},next);
    }
    if(!this.meta.pending&&(force||this.dirty)) {
      const changes=changeBatch(makeChanges(this.meta.base,snapshot(this.read())));
      if(changes.length) await this.persist({...this.meta,pending:{id:uid(),since:this.meta.cursor,changes}});
    }
    const pending=this.meta.pending;
    const assumed=pending?applyChanges(this.meta.base,pending.changes):this.meta.base;
    let acknowledged=this.meta.cursor;
    if(pending) {
      this.setStatus('Сохраняем в журнал…');
      const result=await this.request('PUT',this.meta.key,{protocol:2,mutationId:pending.id,since:pending.since,changes:pending.changes});
      if(result.ack!==pending.id)throw new Error('Не подтверждено сохранение.');
      acknowledged=result.revision;
    }
    const remote=await this.feed(this.meta.key,this.meta.base,this.meta.cursor);
    if(generation!==this.generation)return;
    if(!pending&&remote.cursor===this.meta.cursor&&!force&&!this.dirty) {this.setStatus('Синхронизировано');return;}
    if(remote.cursor<acknowledged)throw new Error('Не получено подтверждённое изменение.');
    const next=reconcile(assumed,snapshot(this.read()),remote.data,remote.deleted);
    await this.commit({...this.meta,base:remote.data,cursor:remote.cursor,pending:null},next);
    const waiting=makeChanges(this.meta.base,snapshot(this.read())).length>0;
    this.dirty=waiting;
    if(waiting)this.changed();
    this.setStatus(waiting?'Сохраняем в журнал…':'Синхронизировано');
  }
  async connect(key,importLocal=false) {
    if(!validJournalKey(key))throw new Error('Личная ссылка не распознана.');
    await this.ready;if(this.busy)await this.busy;
    const wasActive=this.active;this.close();const generation=this.generation;
    let remote;
    try {remote=await this.feed(key,emptyJournal(),0);} catch(error) {if(generation===this.generation)this.active=wasActive;throw error;}
    if(generation!==this.generation)throw new Error('Подключение отменено.');
    const next=structuredClone(remote.data);
    if(importLocal) {
      const local=snapshot(this.read());
      for(const field of ['history','events']) {
        const ids=new Set(next[field].map(row=>row.id));next[field]=[...local[field].filter(row=>!ids.has(row.id)),...next[field]];
      }
    }
    if(this.meta.key&&this.meta.key!==key)await this.cache.set('previous',{meta:this.meta,data:snapshot(this.read())});
    if(generation!==this.generation)throw new Error('Подключение отменено.');
    const previous=this.meta,before=snapshot(this.read());
    await this.persist({key,protocol:2,base:remote.data,cursor:remote.cursor,initialized:true,bootstrap:false,pending:null});
    try {await this.apply(next);} catch(error) {
      await this.persist(previous);await this.apply(before);this.active=wasActive;throw error;
    }
    this.active=true;await this.sync();
  }
  personalLink(base) {
    if(!this.meta.initialized)return null;
    const url=new URL(base);url.hash='connect='+this.meta.key;url.search='';return url.href;
  }
  close() {this.generation++;this.active=false;clearTimeout(this.timer);}
}
