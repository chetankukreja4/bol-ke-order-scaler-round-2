import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {extract,transcribe,speech,extractionSchema} from '../providers.mjs';
import {sampleExtract,phrases} from '../public/engine.mjs';
const run=promisify(execFile);
test('real adapter HTTP wiring with synthetic audio and a mock provider (not model accuracy)',async t=>{
  try{await run('ffmpeg',['-version']);}catch{t.skip('FFmpeg unavailable; adapter audio test not run.');return;}
  const dir=await mkdtemp(join(tmpdir(),'bko-audio-test-'));let requests=[],fail=false;
  const mock=http.createServer(async(req,res)=>{let bytes=0;for await(const c of req)bytes+=c.length;requests.push({path:req.url,bytes,contentType:req.headers['content-type']});if(fail){res.writeHead(503);return res.end('unavailable');}if(req.url==='/v1/audio/speech'){res.writeHead(200,{'Content-Type':'audio/mpeg'});return res.end('synthetic mock bytes');}res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url.includes('transcriptions')?{text:phrases[0]}:{choices:[{message:{content:JSON.stringify(sampleExtract(phrases[0]))}}]}));});
  await new Promise(r=>mock.listen(0,'127.0.0.1',r));
  Object.assign(process.env,{OPENAI_API_KEY:'mock-only-not-a-real-key',PUBLIC_DEMO:'false',OPENAI_BASE_URL:`http://127.0.0.1:${mock.address().port}/v1`});
  try{
    assert.equal(extractionSchema.additionalProperties,false);assert.equal((await extract(phrases[0])).items[0].quantity,'das');assert.ok((await speech('ABC, das carton Lux.')).length>0);
    for(const ext of ['mp3','m4a','ogg']){const path=join(dir,'synthetic.'+ext);await run('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=440:duration=2','-y',path]);assert.equal(await transcribe(path),phrases[0]);}
    const long=join(dir,'long.wav');await run('ffmpeg',['-v','error','-f','lavfi','-i','anullsrc=r=16000:cl=mono','-t','46','-y',long]);const progress=[];await transcribe(long,(i,n)=>progress.push([i,n]));assert.deepEqual(progress,[[1,2],[2,2]]);
    const tooLong=join(dir,'too-long.wav');await run('ffmpeg',['-v','error','-f','lavfi','-i','anullsrc=r=8000:cl=mono','-t','601','-y',tooLong]);await assert.rejects(()=>transcribe(tooLong),/10 minutes/);
    fail=true;await assert.rejects(()=>transcribe(long),/503/);assert.ok((await readdir(dir)).includes('long.wav'),'Original remains available after failure');assert.ok(requests.some(x=>x.contentType?.includes('multipart/form-data')&&x.bytes>1000));
  }finally{await new Promise(r=>mock.close(r));const safe=resolve(dir);if(!safe.startsWith(resolve(tmpdir())+sep)||!safe.includes('bko-audio-test-'))throw Error('Unsafe temporary cleanup path');await rm(safe,{recursive:true,force:true});}
});
