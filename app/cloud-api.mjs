import {validKey,SHARED_JOURNAL_KEY} from './cloud-store.mjs';
const json=(res,status,value)=>{
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(value));
};
async function body(req) {
  if(!req.headers['content-type']?.startsWith('application/json')) throw {status:415};
  return new Promise((resolve,reject)=>{
    let length=0,limited=false;const chunks=[];
    req.on('data',chunk=>{
      if(limited) return;
      length+=chunk.length;
      if(length>4*1024*1024) {limited=true;chunks.length=0;reject({status:413});return;}
      chunks.push(chunk);
    });
    req.on('end',()=>{
      if(limited) return;
      try {resolve(JSON.parse(Buffer.concat(chunks).toString()));} catch {reject({status:400});}
    });
    req.on('error',()=>reject({status:400}));
  });
}
export function cloudAPI(store) {
  let creations=[];
  return async(req,res)=>{
    const url=new URL(req.url,'http://localhost');const path=url.pathname;
    const shared=path==='/api/shared-journal',importing=path==='/api/shared-journal/import';
    if(path!=='/api/journal'&&!shared&&!importing) return json(res,404,{error:'Не найдено.'});
    const origin=req.headers.origin;
    if(origin) {
      try {if(new URL(origin).host!==req.headers.host) return json(res,403,{error:'Другой источник.'});}
      catch {return json(res,403,{error:'Неверный источник.'});}
    }
    const key=shared?SHARED_JOURNAL_KEY:req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
    if(!validKey(key)) return json(res,401,{error:'Нужна личная ссылка журнала.'});
    try {
      if(importing) {
        if(req.method!=='POST') {res.setHeader('Allow','POST');return json(res,405,{error:'Метод не поддерживается.'});}
        await body(req);
        const result=store.importShared(key);
        return json(res,result?200:404,result||{error:'Журнал не найден.'});
      }
      if(shared)store.createProfile(key);
      if(req.method==='GET') {
        const incremental=shared||url.searchParams.has('since');
        const result=incremental?store.changes(key,Number(url.searchParams.get('since'))):store.read(key);
        if(!result) return json(res,404,{error:'Журнал не найден.'});
        res.setHeader('ETag','"'+result.revision+'"');
        if(req.headers['if-none-match']==='"'+result.revision+'"'&&(!incremental||Number(url.searchParams.get('since'))===result.revision)) {res.writeHead(304);return res.end();}
        return json(res,200,result);
      }
      if(req.method==='POST') {
        const input=await body(req);
        if(shared&&input.protocol!==2)return json(res,400,{error:'Неверная версия журнала.'});
        const existing=store.exists(key);
        if(existing) return json(res,200,input.protocol===2?store.createProfile(key):store.read(key));
        const now=Date.now();creations=creations.filter(time=>now-time<3600000);
        if(creations.length>=30) {res.setHeader('Retry-After','3600');return json(res,429,{error:'Попробуй подключиться позже.'});}
        const result=input.protocol===2?store.createProfile(key):store.create(key,input.data);creations.push(now);
        return json(res,201,result);
      }
      if(req.method==='PUT') {
        if(!store.exists(key)) return json(res,404,{error:'Журнал не найден.'});
        const input=await body(req);
        if(shared&&input.protocol!==2)return json(res,400,{error:'Неверная версия журнала.'});
        const result=input.protocol===2?store.write(key,input):store.merge(key,input.base,input.draft);
        return json(res,200,result);
      }
      res.setHeader('Allow','GET, POST, PUT');return json(res,405,{error:'Метод не поддерживается.'});
    } catch(error) {
      return json(res,error.status||(error.code==='ERR_SQLITE_ERROR'?503:400),{error:error.status===507?error.message:'Не удалось обработать запись.'});
    }
  };
}
