import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {normalizeBackup} from './dist/store.mjs';
import {emptyJournal,makeChanges,applyChanges,normalizeChange,isVineActivation,BATCH_SIZE,BATCH_BYTES} from './dist/sync-model.mjs';
import {earliestVineActivation} from './dist/vine-model.mjs';

export const validKey=key=>typeof key==='string'&&/^[A-Za-z0-9_-]{43}$/.test(key);
// A public, single-owner installation. This identifier is not a credential.
export const SHARED_JOURNAL_KEY=createHash('sha256').update('time-to-me/shared-journal/v1').digest('base64url');
const digest=key=>createHash('sha256').update(key).digest('hex');
export function cloudData(value) {
  if(value?.history?.length>100000||value?.events?.length>100000) throw new Error('Слишком много записей.');
  return normalizeBackup(value);
}
const failure=(status,message)=>Object.assign(new Error(message),{status});
export function openCloudStore(path,{maxProfiles=100,maxJournalBytes=64*1024*1024}={}) {
  const db=new DatabaseSync(path,{timeout:5000});
  db.exec('PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA max_page_count=131072;');
  const legacy=!!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='profiles'").get();
  const transaction=fn=>{
    db.exec('BEGIN IMMEDIATE');
    try {const result=fn();db.exec('COMMIT');return result;} catch(error) {db.exec('ROLLBACK');throw error;}
  };
  try {
    if(legacy&&path!==':memory:'&&!existsSync(path+'.before-v2.sqlite')) db.prepare('VACUUM INTO ?').run(path+'.before-v2.sqlite');
    if(!legacy) db.exec('PRAGMA auto_vacuum=INCREMENTAL;');
    transaction(()=>{
    db.exec(`CREATE TABLE IF NOT EXISTS journals (id INTEGER PRIMARY KEY, key_hash TEXT NOT NULL UNIQUE, revision INTEGER NOT NULL DEFAULT 0, bytes INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS records (journal_id INTEGER NOT NULL, kind TEXT NOT NULL, record_id TEXT NOT NULL, revision INTEGER NOT NULL, deleted INTEGER NOT NULL, data TEXT, bytes INTEGER NOT NULL, PRIMARY KEY(journal_id,kind,record_id));
      CREATE INDEX IF NOT EXISTS records_revision ON records(journal_id,revision);
      CREATE TABLE IF NOT EXISTS receipts (journal_id INTEGER NOT NULL, mutation_id TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY(journal_id,mutation_id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS shared_imports (source_hash TEXT PRIMARY KEY, created INTEGER NOT NULL) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS record_backups (journal_id INTEGER NOT NULL, revision INTEGER NOT NULL, kind TEXT NOT NULL, record_id TEXT NOT NULL, data TEXT NOT NULL, bytes INTEGER NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(journal_id,revision)) WITHOUT ROWID;`);
    if(legacy) {
      for(const row of db.prepare('SELECT key_hash,revision,data FROM profiles').all()) {
        const info=db.prepare('INSERT INTO journals(key_hash,revision) VALUES (?,?)').run(row.key_hash,row.revision);
        let revision=row.revision,bytes=0;
        for(const change of makeChanges(emptyJournal(),cloudData(JSON.parse(row.data)))) {
          const json=JSON.stringify(change.value),size=Buffer.byteLength(json);bytes+=size;
          db.prepare('INSERT INTO records VALUES (?,?,?,?,0,?,?)').run(info.lastInsertRowid,change.kind,change.id,++revision,json,size);
        }
        db.prepare('UPDATE journals SET revision=?,bytes=? WHERE id=?').run(revision,bytes,info.lastInsertRowid);
      }
      db.exec('DROP TABLE profiles; DROP TABLE IF EXISTS snapshots;');
    }
    db.exec('PRAGMA user_version=2;');
  });
  if(legacy) {
    // One-time compaction after the old snapshots have been safely archived.
    db.exec('PRAGMA auto_vacuum=INCREMENTAL; VACUUM;');
  }
  } catch(error) {db.close();throw error;}
  const profile=key=>{
    if(!validKey(key)) throw failure(401,'Неверный ключ журнала.');
    return db.prepare('SELECT * FROM journals WHERE key_hash=?').get(digest(key));
  };
  const getRecord=db.prepare('SELECT * FROM records WHERE journal_id=? AND kind=? AND record_id=?');
  const putRecord=db.prepare('INSERT INTO records VALUES (?,?,?,?,?,?,?) ON CONFLICT(journal_id,kind,record_id) DO UPDATE SET revision=excluded.revision,deleted=excluded.deleted,data=excluded.data,bytes=excluded.bytes');
  const lookupReceipt=db.prepare('SELECT revision FROM receipts WHERE journal_id=? AND mutation_id=?');
  let writes=0;
  function pruneBackups(id) {
    db.prepare('DELETE FROM record_backups WHERE journal_id=? AND (created<? OR revision NOT IN (SELECT revision FROM record_backups WHERE journal_id=? ORDER BY revision DESC LIMIT 200))').run(id,Date.now()-30*86400000,id);
    let total=db.prepare('SELECT coalesce(sum(bytes),0) AS bytes FROM record_backups WHERE journal_id=?').get(id).bytes;
    for(const row of db.prepare('SELECT revision,bytes FROM record_backups WHERE journal_id=? ORDER BY revision').all(id)) {
      if(total<=2*1024*1024) break;
      db.prepare('DELETE FROM record_backups WHERE journal_id=? AND revision=?').run(id,row.revision);total-=row.bytes;
    }
  }
  const api={
    createProfile(key) {
      const existing=profile(key);if(existing) return {protocol:2,revision:existing.revision};
      return transaction(()=>{
        const found=profile(key);if(found) return {protocol:2,revision:found.revision};
        if(key!==SHARED_JOURNAL_KEY&&db.prepare('SELECT count(*) AS n FROM journals').get().n>=maxProfiles) throw failure(429,'Лимит журналов достигнут.');
        db.prepare('INSERT INTO journals(key_hash) VALUES (?)').run(digest(key));return {protocol:2,revision:0};
      });
    },
    exists(key) {return !!profile(key);},
    changes(key,since=0,limit=BATCH_SIZE) {
      const journal=profile(key);if(!journal)return null;
      limit=Math.min(BATCH_SIZE,Math.max(1,Math.trunc(limit)||BATCH_SIZE));
      if(!Number.isSafeInteger(since)||since<0||since>journal.revision) throw failure(409,'Нужно обновить подключение журнала.');
      const rows=db.prepare('SELECT kind,record_id,revision,deleted,data FROM records WHERE journal_id=? AND revision>? ORDER BY revision LIMIT ?').all(journal.id,since,Math.min(BATCH_SIZE,Math.max(1,limit))+1);
      const selected=[];let bytes=1024;
      for(const row of rows.slice(0,limit)) {
        const change={kind:row.kind,id:row.record_id,...(row.deleted?{deleted:true}:{value:JSON.parse(row.data)})};
        const size=Buffer.byteLength(JSON.stringify(change))+1;
        if(selected.length&&bytes+size>BATCH_BYTES)break;
        selected.push({...change,revision:row.revision});bytes+=size;
      }
      const hasMore=selected.length<rows.length;
      return {protocol:2,revision:journal.revision,cursor:hasMore?selected.at(-1).revision:journal.revision,hasMore,
        changes:selected.map(({revision,...change})=>change)};
    },
    write(key,{mutationId,since,changes}) {
      if(typeof mutationId!=='string'||!/^[A-Za-z0-9-]{16,100}$/.test(mutationId)||!Array.isArray(changes)||changes.length>BATCH_SIZE) throw failure(400,'Некорректный пакет изменений.');
      const normalized=changes.map(normalizeChange);
      const result=transaction(()=>{
        const journal=profile(key);if(!journal)return null;
        if(!Number.isSafeInteger(since)||since<0||since>journal.revision) throw failure(409,'Нужно обновить подключение журнала.');
        const receipt=lookupReceipt.get(journal.id,mutationId);
        if(receipt) return {protocol:2,ack:mutationId,revision:receipt.revision};
        let revision=journal.revision,bytes=journal.bytes;
        for(const change of normalized) {
          const old=getRecord.get(journal.id,change.kind,change.id);
          if(isVineActivation(change)) {
            const previous=old?.data?JSON.parse(old.data):undefined;
            if(change.deleted||earliestVineActivation(previous,change.value)!==change.value)continue;
          }
          if(old?.deleted&&old.revision>since&&!change.deleted) continue;
          const json=change.deleted?null:JSON.stringify(change.value),size=json?Buffer.byteLength(json):0;
          if(old&&old.data===json&&!!old.deleted===!!change.deleted) continue;
          bytes+=size-(old?.bytes||0);
          revision++;
          if(old?.data) db.prepare('INSERT INTO record_backups VALUES (?,?,?,?,?,?,?)').run(journal.id,revision,change.kind,change.id,old.data,old.bytes,Date.now());
          putRecord.run(journal.id,change.kind,change.id,revision,change.deleted?1:0,json,size);
        }
        if(bytes>maxJournalBytes&&bytes>journal.bytes) throw failure(507,'Недостаточно места для журнала. Записи остались на устройстве.');
        db.prepare('UPDATE journals SET revision=?,bytes=? WHERE id=?').run(revision,bytes,journal.id);
        db.prepare('INSERT INTO receipts VALUES (?,?,?)').run(journal.id,mutationId,revision);
        pruneBackups(journal.id);
        return {protocol:2,ack:mutationId,revision};
      });
      if(++writes%100===0) db.exec('PRAGMA incremental_vacuum(64);');
      return result;
    },
    importShared(sourceKey) {
      const source=profile(sourceKey);
      if(!source||sourceKey===SHARED_JOURNAL_KEY)return null;
      api.createProfile(SHARED_JOURNAL_KEY);
      return transaction(()=>{
        const target=profile(SHARED_JOURNAL_KEY);
        if(db.prepare('SELECT 1 FROM shared_imports WHERE source_hash=?').get(digest(sourceKey)))return {protocol:2,revision:target.revision};
        let revision=target.revision,bytes=target.bytes;
        // Only a browser holding the old key can import that journal. Other
        // private profiles, including deployment probes, stay private.
        for(const row of db.prepare('SELECT * FROM records WHERE journal_id=? ORDER BY revision').all(source.id)) {
          // Existing common records and tombstones always win over an import.
          const current=getRecord.get(target.id,row.kind,row.record_id);
          if(isVineActivation({kind:row.kind,id:row.record_id})) {
            if(row.deleted)continue;
            const previous=current?.data?JSON.parse(current.data):undefined;
            const imported=JSON.parse(row.data);
            if(earliestVineActivation(previous,imported)!==imported||imported===previous)continue;
          } else if(current)continue;
          bytes+=row.bytes-(current?.bytes||0);
          putRecord.run(target.id,row.kind,row.record_id,++revision,row.deleted,row.data,row.bytes);
        }
        if(bytes>maxJournalBytes&&bytes>target.bytes)throw failure(507,'Недостаточно места для журнала. Записи остались на устройстве.');
        db.prepare('UPDATE journals SET revision=?,bytes=? WHERE id=?').run(revision,bytes,target.id);
        db.prepare('INSERT INTO shared_imports VALUES (?,?)').run(digest(sourceKey),Date.now());
        return {protocol:2,revision};
      });
    },
    read(key) {
      const journal=profile(key);if(!journal)return null;
      const changes=db.prepare('SELECT kind,record_id,data FROM records WHERE journal_id=? AND deleted=0 ORDER BY revision').all(journal.id).map(row=>({kind:row.kind,id:row.record_id,value:JSON.parse(row.data)}));
      return {revision:journal.revision,data:applyChanges(emptyJournal(),changes)};
    },
    // Compatibility for the unpublished first version and one-time imports.
    create(key,value) {
      const exists=api.exists(key);api.createProfile(key);
      if(!exists) {
        const changes=makeChanges(emptyJournal(),cloudData(value));
        for(let i=0;i<changes.length;i+=BATCH_SIZE) api.write(key,{mutationId:randomUUID(),since:profile(key).revision,changes:changes.slice(i,i+BATCH_SIZE)});
      }
      return api.read(key);
    },
    merge(key,base,draft) {
      if(!api.exists(key))return null;
      const changes=makeChanges(cloudData(base),cloudData(draft));
      for(let i=0;i<changes.length;i+=BATCH_SIZE) api.write(key,{mutationId:randomUUID(),since:profile(key).revision,changes:changes.slice(i,i+BATCH_SIZE)});
      return api.read(key);
    },
    close() {db.close();}
  };
  return api;
}
