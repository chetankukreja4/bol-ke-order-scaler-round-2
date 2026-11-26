import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
const run=promisify(execFile);
test('fresh keyless server, full flow, SQLite process restart persistence',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'bko-api-')),port=41000+Math.floor(Math.random()*10000),base=`http://127.0.0.1:${port}`;
  const env={...process.env,PORT:String(port),HOST:'127.0.0.1',DATA_DIR:dir,OPENAI_API_KEY:'',PUBLIC_DEMO:'true',BASE_URL:base};
  let child;
  async function start(){child=spawn(process.execPath,['server.mjs'],{env,stdio:'pipe'});let log='';child.stdout.on('data',d=>log+=d);child.stderr.on('data',d=>log+=d);for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok)return;}catch{}if(child.exitCode!==null)throw Error(log);await new Promise(r=>setTimeout(r,50));}throw Error('App did not start: '+log);}
  async function stop(){if(child&&child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill();await exited;}}
  try{await start();const first=await run(process.execPath,['test/smoke.mjs'],{env,timeout:20000});assert.match(first.stdout,/PASS/);await stop();await start();const persisted=await run(process.execPath,['test/smoke.mjs'],{env:{...env,EXPECT_PERSISTED:'1'},timeout:10000});assert.match(persisted.stdout,/PASS/);}finally{await stop();const safe=resolve(dir);if(!safe.startsWith(resolve(tmpdir())+sep)||!safe.includes('bko-api-'))throw Error('Unsafe temporary cleanup path');await rm(safe,{recursive:true,force:true});}
});
