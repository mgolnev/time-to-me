import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,copyFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

test('flat Amvera package contains the complete runtime and boots with an isolated journal',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'vremya-amvera-'));
  const bundle=join(dir,'bundle'),runtime=join(dir,'runtime');
  try {
    execFileSync('python3',[fileURLToPath(new URL('../scripts/package-amvera.py',import.meta.url)),'--output',bundle]);
    execFileSync('python3',['-c',[
      'import pathlib,sys,tarfile',
      'archive=pathlib.Path(sys.argv[1])',
      'destination=pathlib.Path(sys.argv[2])',
      'destination.mkdir()',
      'with tarfile.open(archive) as source:',
      ' for entry in source.getmembers():',
      '  path=pathlib.PurePosixPath(entry.name)',
      '  assert not path.is_absolute() and ".." not in path.parts',
      '  assert entry.isfile() or entry.isdir()',
      ' source.extractall(destination)'
    ].join('\n'),join(bundle,'dist.tar.gz'),runtime]);
    await copyFile(join(bundle,'server.mjs'),join(runtime,'server.mjs'));
    const docker=await readFile(join(bundle,'Dockerfile'),'utf8');
    assert.ok(docker.includes('ADD --chown=node:node dist.tar.gz ./\n'));
    assert.ok(docker.includes('ENTRYPOINT ["/bin/sh", "/app/entrypoint.sh"]'));
    for(const name of ['cloud-store.mjs','cloud-api.mjs','entrypoint.sh','dist/breathing.mjs','dist/breathing-audio.mjs','dist/breathing.css','dist/img/breath-balance-v1.webp']) {
      assert.ok((await readFile(join(runtime,name))).length>0,name);
    }
    const script=`import {createAppServer} from ${JSON.stringify(pathToFileURL(join(runtime,'server.mjs')).href)};
      const server=await createAppServer({dataDir:${JSON.stringify(join(dir,'journal'))}});
      await new Promise(resolve=>server.close(resolve));
      console.log('runtime-ready');`;
    const result=execFileSync(process.execPath,['--input-type=module','-e',script],{encoding:'utf8'});
    assert.match(result,/runtime-ready/);
    assert.ok((await readFile(join(dir,'journal','journals.sqlite'))).length>0);
  } finally {await rm(dir,{recursive:true,force:true});}
});
