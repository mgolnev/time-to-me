import {createServer} from 'node:http';
import {readdir,readFile,mkdir} from 'node:fs/promises';
import {extname,isAbsolute,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openCloudStore} from './cloud-store.mjs';
import {cloudAPI} from './cloud-api.mjs';

const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.webmanifest':'application/manifest+json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
export async function createAppServer({dataDir=process.env.DATA_DIR||'/data/time-to-me'}={}) {
  if(!isAbsolute(dataDir)) throw new Error('DATA_DIR must be an absolute persistent path.');
  await mkdir(dataDir,{recursive:true});
  const store=openCloudStore(join(dataDir,'journals.sqlite'));
  const api=cloudAPI(store),assets=new Map();
  async function load(path='') {
    const base=new URL('./dist/'+path,import.meta.url);
    for(const entry of await readdir(base,{withFileTypes:true})) {
      const name=path+entry.name;
      if(entry.isDirectory()) await load(name+'/');
      else if(entry.isFile() && types[extname(name)]) assets.set('/'+name,{mime:types[extname(name)],body:await readFile(new URL(entry.name,base))});
    }
  }
  await load();
  const index=assets.get('/index.html');
  if(!index) throw new Error('Missing index.html');
  const server=createServer((req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    const path=(req.url||'/').split('?')[0];
    if(path.startsWith('/api/')) {void api(req,res);return;}
    const end=(code,msg)=>{res.writeHead(code,{'Content-Type':'text/plain; charset=utf-8'});res.end(req.method==='HEAD'?undefined:msg);};
    if(req.method!=='GET' && req.method!=='HEAD') {res.setHeader('Allow','GET, HEAD');return end(405,'Method not allowed');}
    if(path==='/healthz') return end(200,'OK');
    const asset=path==='/'?index:assets.get(path);
    if(!asset)return end(404,'Not found.');
    res.writeHead(200,{'Content-Type':asset.mime,'Content-Length':asset.body.length});
    res.end(req.method==='HEAD'?undefined:asset.body);
  });
  server.on('close',()=>store.close());
  return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const server=await createAppServer();
  server.listen(Number(process.env.SITE_PORT||8080),process.env.SITE_HOST||'0.0.0.0');
  for(const signal of ['SIGINT','SIGTERM']) process.on(signal,()=>server.close(()=>process.exit(0)));
}
