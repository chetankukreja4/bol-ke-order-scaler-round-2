import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {extract,transcribe,speech,extractionSchema} from '../providers.mjs';
import {sampleExtract,phrases} from '../public/engine.mjs';
const run=promisify(execFile);
test('real adapter HTTP wiring with synthetic audio and a mock provider (not model accuracy)',async t=>{
  try{await run('ffmpeg',['-version']);}catch{t.skip('FFmpeg unavailable; adapter audio test not run.');return;}
  const dir=await mkdtemp(join(tmpdir(),'bko-audio-test-'));let requests=[],fail=false,transcript=phrases[0],child;
  const mock=http.createServer(async(req,res)=>{let bytes=0;for await(const c of req)bytes+=c.length;requests.push({path:req.url,bytes,contentType:req.headers['content-type']});if(fail){res.writeHead(503);return res.end('unavailable');}if(req.url==='/v1/audio/speech'){res.writeHead(200,{'Content-Type':'audio/mpeg'});return res.end('synthetic mock bytes');}res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url.includes('transcriptions')?{text:transcript}:{choices:[{message:{content:JSON.stringify(sampleExtract(phrases[0]))}}]}));});
  await new Promise(r=>mock.listen(0,'127.0.0.1',r));
  Object.assign(process.env,{OPENAI_API_KEY:'mock-only-not-a-real-key',PUBLIC_DEMO:'false',OPENAI_BASE_URL:`http://127.0.0.1:${mock.address().port}/v1`});
  try{
    assert.equal(extractionSchema.additionalProperties,false);assert.equal((await extract(phrases[0])).items[0].quantity,'das');assert.ok((await speech('ABC, das carton Lux.')).length>0);
    for(const ext of ['mp3','m4a','ogg']){const path=join(dir,'synthetic.'+ext);await run('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=440:duration=2','-y',path]);assert.equal(await transcribe(path),phrases[0]);}
    const long=join(dir,'long.wav');await run('ffmpeg',['-v','error','-f','lavfi','-i','anullsrc=r=16000:cl=mono','-t','46','-y',long]);const progress=[];await transcribe(long,(i,n)=>progress.push([i,n]));assert.deepEqual(progress,[[1,2],[2,2]]);
    const tooLong=join(dir,'too-long.wav');await run('ffmpeg',['-v','error','-f','lavfi','-i','anullsrc=r=8000:cl=mono','-t','601','-y',tooLong]);await assert.rejects(()=>transcribe(tooLong),/10 minutes/);
    fail=true;await assert.rejects(()=>transcribe(long),/503/);assert.ok((await readdir(dir)).includes('long.wav'),'Original remains available after failure');assert.ok(requests.some(x=>x.contentType?.includes('multipart/form-data')&&x.bytes>1000));
    // Exercise the actual private server upload/job/retry and voice-control paths.
    const port=51000+Math.floor(Math.random()*5000),base=`http://127.0.0.1:${port}`,data=join(dir,'server-data'),sid='33333333-3333-4333-a333-333333333333';
    child=spawn(process.execPath,['server.mjs'],{env:{...process.env,HOST:'127.0.0.1',PORT:String(port),DATA_DIR:data},stdio:'pipe'});child.stdout.resume();child.stderr.resume();
    for(let i=0;i<100;i++){try{if((await fetch(base+'/api/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,50));}
    async function call(path,b){const r=await fetch(base+'/api'+path,{method:b===undefined?'GET':'POST',headers:{'X-Session':sid,'Content-Type':'application/json'},body:b===undefined?undefined:JSON.stringify(b)});const j=await r.json();return {status:r.status,...j};}
    const {readFile}=await import('node:fs/promises'),bytes=await readFile(join(dir,'synthetic.mp3'));
    async function upload(context='order',consent=true){const r=await fetch(base+'/api/audio',{method:'POST',headers:{'X-Session':sid,'X-Audio-Ext':'.mp3','X-Context':context,...(consent?{'X-Consent':'yes'}:{})},body:bytes});return {status:r.status,...await r.json()};}
    async function poll(id){for(let i=0;i<100;i++){const j=await call('/jobs/'+id);if(j.state==='done'||j.state==='failed')return j;await new Promise(r=>setTimeout(r,50));}throw Error('Audio job timed out.');}
    assert.equal((await upload('order',false)).status,400);
    const failed=await upload();assert.equal(failed.status,202);assert.equal((await poll(failed.id)).state,'failed');assert.equal((await readdir(join(data,'audio'))).length,1);
    fail=false;await call('/jobs/'+failed.id,{});const ready=await poll(failed.id);assert.equal(ready.state,'done');assert.equal((await readdir(join(data,'audio'))).length,0);let draft=ready.result;assert.equal(draft.d.items[0].quantity,10);
    const count=requests.filter(x=>x.path.includes('chat/completions')).length;transcript='Nahi, aath carton.';const control=await upload('correction');const heard=await poll(control.id);assert.equal(heard.transcript,transcript);assert.equal(requests.filter(x=>x.path.includes('chat/completions')).length,count,'Control audio bypasses extraction LLM');
    draft=await call('/draft/correct',{id:draft.id,revision:draft.revision,index:0,text:heard.transcript});assert.equal(draft.d.items[0].quantity,8);assert.equal(draft.d.items[1].quantity,5);assert.equal((await call('/orders')).orders.length,0);
    draft=await call('/draft/review',{id:draft.id,revision:draft.revision});const saved=await call('/confirm',{id:draft.id,revision:draft.revision,confirmed:true});assert.equal(saved.status,200);
    transcript='ABC ka maal gaya, rickshaw se.';const dispatched=await upload('dispatch');const dispatchHeard=await poll(dispatched.id);const prepared=await call('/dispatch/prepare',{orderId:saved.order.id,text:dispatchHeard.transcript});assert.equal(prepared.status,200);assert.equal((await call('/orders')).orders[0].status,'confirmed');assert.equal((await call('/dispatch/confirm',{id:prepared.id,confirmed:true})).order.status,'dispatched');
    const voice=await fetch(base+'/api/tts',{method:'POST',headers:{'X-Session':sid,'Content-Type':'application/json'},body:JSON.stringify({text:'ABC, aath carton Lux.'})});assert.equal(voice.status,200);assert.equal(voice.headers.get('content-type'),'audio/mpeg');
  }finally{if(child&&child.exitCode===null){const exit=new Promise(r=>child.once('exit',r));child.kill();await exit;}await new Promise(r=>mock.close(r));const safe=resolve(dir);if(!safe.startsWith(resolve(tmpdir())+sep)||!safe.includes('bko-audio-test-'))throw Error('Unsafe temporary cleanup path');await rm(safe,{recursive:true,force:true});}
});
