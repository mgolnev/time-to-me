// Large offline checkpoints belong in IndexedDB, not in the small localStorage quota.
export function journalCache(storage) {
  if(!globalThis.indexedDB) return {
    async get(key) {return JSON.parse(storage.getItem('vremya-sync-cache:'+key)||'null');},
    async set(key,value) {storage.setItem('vremya-sync-cache:'+key,JSON.stringify(value));}
  };
  const ready=new Promise((resolve,reject)=>{
    const request=indexedDB.open('vremya-sync-cache',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('journals');
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
  return {
    async get(key) {
      const db=await ready;
      return new Promise((resolve,reject)=>{
        const request=db.transaction('journals').objectStore('journals').get(key);
        request.onsuccess=()=>resolve(request.result||null);request.onerror=()=>reject(request.error);
      });
    },
    async set(key,value) {
      const db=await ready;
      return new Promise((resolve,reject)=>{
        const transaction=db.transaction('journals','readwrite');
        transaction.objectStore('journals').put(value,key);
        transaction.oncomplete=()=>resolve();transaction.onerror=()=>reject(transaction.error);transaction.onabort=()=>reject(transaction.error);
      });
    }
  };
}
