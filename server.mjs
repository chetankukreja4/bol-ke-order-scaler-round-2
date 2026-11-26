import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFile,writeFile,mkdir,readdir,stat,unlink} from 'node:fs/promises';
import {join,resolve,extname} from 'node:path';
import {Store} from './store.mjs';
import {config,extract,transcribe,speech} from './providers.mjs';
import {makeDraft,sampleExtract,transcriptExtract,question,answer,correct,readback,dispatchParse,phrases} from './public/engine.mjs';
const dataDir=resolve(process.env.DATA_DIR||'./data'),audioDir=join(dataDir,'audio');await mkdir(audioDir,{recursive:true});
const store=new Store(dataDir),drafts=new Map(),jobs=new Map(),dispatches=new Map(),limits=new Map();
const retention=Math.max(1,Number(process.env.AUDIO_RETENTION_HOURS)||24),days=Math.max(1,Number(process.env.ORDER_RETENTION_DAYS)||7);
const usable=()=>!!config().key&&!config().publicDemo;
function clean(){const now=Date.now();for(const map of [drafts,jobs,dispatches])for(const [id,v]of map)if(now-v.time>3600000)map.delete(id);for(const [k,v]of limits)if(now-v.time>60000)limits.delete(k);store.prune(days);}
async function pruneAudio(){for(const name of await readdir(audioDir)){const p=join(audioDir,name);if(Date.now()-(await stat(p)).mtimeMs>retention*3600000)await unlink(p);}}
clean();await pruneAudio();const timer=setInterval(()=>{clean();pruneAudio().catch(()=>{});},60000);timer.unref();
async function body(req,max=100000){let total=0;const chunks=[];for await(const c of req){total+=c.length;if(total>max)throw Error('File or request is too large.');chunks.push(c);}return Buffer.concat(chunks);}
function json(res,status,value){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));}
function own(map,id,sid){const x=map.get(id);if(!x||x.sid!==sid)throw Error('Session expired. Please start again.');return x;}
function newDraft(sid,raw,text){const items=store.items(sid);const d=makeDraft(raw,text,undefined,items);const id=randomUUID();drafts.set(id,{sid,time:Date.now(),revision:0,d,items});return {id,revision:0,d,question:question(d),readback:readback(d)};}
function snapshot(id,x){return {id,revision:x.revision,d:x.d,question:question(x.d),readback:readback(x.d)};}
function checkRevision(x,b){if(b.revision!==x.revision)throw Error('Order changed. Review the latest version.');}
function assertReal(){if(!usable())throw Error('Real voice is disabled. Use a sample, or configure keys in a private deployment.');}
let activeJobs=0;
const server=http.createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://localhost');
  res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');
  if(url.pathname==='/api/health')return json(res,200,{ok:true,storage:'sqlite'});
  if(!url.pathname.startsWith('/api/')){const allowed={'/':'index.html','/index.html':'index.html','/app.mjs':'app.mjs','/style.css':'style.css','/engine.mjs':'engine.mjs'};const file=allowed[url.pathname];if(!file)return json(res,404,{error:'Not found'});const data=await readFile(new URL('./public/'+file,import.meta.url));res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':'text/javascript','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; media-src 'self' blob:; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'"});return res.end(data);}
  const sid=req.headers['x-session'];if(typeof sid!=='string'||!/^[\da-f-]{36}$/.test(sid))return json(res,400,{error:'Session required.'});
  if(req.method!=='GET'){const origin=req.headers.origin;if(origin&&new URL(origin).host!==req.headers.host)return json(res,403,{error:'Origin rejected.'});const rate=limits.get(sid)||{time:Date.now(),count:0};rate.count++;limits.set(sid,rate);if(rate.count>80)return json(res,429,{error:'Too many requests. Try again shortly.'});}
  const path=url.pathname;
  if(path==='/api/config')return json(res,200,{mode:usable()?'live':'sample',publicDemo:config().publicDemo,storage:'SQLite',audioRetentionHours:retention,orderRetentionDays:days});
  if(path==='/api/orders'&&req.method==='GET')return json(res,200,{orders:store.list(sid)});
  if(path==='/api/catalog'&&req.method==='GET')return json(res,200,{items:store.items(sid)});
  if(path==='/api/reset'&&req.method==='POST'){store.clear(sid);for(const map of [drafts,dispatches])for(const [id,x]of map)if(x.sid===sid)map.delete(id);for(const [id,j]of jobs)if(j.sid===sid){j.deleted=true;await unlink(j.path).catch(()=>{});jobs.delete(id);}return json(res,200,{ok:true});}
  if(path==='/api/audio'&&req.method==='POST'){
    assertReal();if(req.headers['x-consent']!=='yes')throw Error('Recording consent is required.');
    const ext=String(req.headers['x-audio-ext']||'').toLowerCase();if(!['.m4a','.mp3','.ogg','.webm','.wav','.mp4'].includes(ext))throw Error('Unsupported audio format.');
    const bytes=await body(req,25*1024*1024);if(!bytes.length)throw Error('Recording is empty.');const id=randomUUID(),p=join(audioDir,id+ext);await writeFile(p,bytes,{mode:0o600});const context=['answer','correction','confirm','dispatch'].includes(req.headers['x-context'])?req.headers['x-context']:'order';const j={sid,path:p,context,time:Date.now(),state:'queued',consentAt:new Date().toISOString(),progress:''};jobs.set(id,j);startJob(id,j);return json(res,202,{id});
  }
  if(path.startsWith('/api/jobs/')){const id=path.split('/').pop(),j=own(jobs,id,sid);if(req.method==='DELETE'){j.deleted=true;await unlink(j.path).catch(()=>{});jobs.delete(id);return json(res,200,{ok:true});}if(req.method==='POST'){assertReal();if(j.state==='failed')startJob(id,j);}return json(res,200,{id,state:j.state,progress:j.progress,error:j.error,result:j.result,transcript:j.transcript});}
  const b=req.method==='POST'?JSON.parse((await body(req)).toString()||'{}'):{};
  if(path==='/api/catalog'&&req.method==='POST')return json(res,200,{items:store.updateItems(sid,b)});
  if(path==='/api/extract'&&req.method==='POST'){
    const text=String(b.text||'').trim();
    const pasted=b.source==='transcript';
    if(text.length<3||text.length>15000)throw Error('Enter a transcript of 3 to 15,000 characters.');
    if(config().publicDemo&&!pasted&&!phrases.includes(text))throw Error('Public demo accepts only the synthetic sample phrases.');
    if(pasted&&usable()&&b.authorized!==true)throw Error('Confirm permission to process this transcript.');
    const raw=usable()?await extract(text):pasted?transcriptExtract(text):sampleExtract(text);
    return json(res,200,newDraft(sid,raw,text));
  }
  if(path==='/api/draft/answer'){const x=own(drafts,b.id,sid);checkRevision(x,b);answer(x.d,String(b.value||''),x.items);x.revision++;return json(res,200,snapshot(b.id,x));}
  if(path==='/api/draft/correct'){const x=own(drafts,b.id,sid);checkRevision(x,b);correct(x.d,b.index,String(b.text||''));x.revision++;return json(res,200,snapshot(b.id,x));}
  if(path==='/api/draft/review'){const x=own(drafts,b.id,sid);checkRevision(x,b);if(question(x.d))throw Error('Resolve missing details first.');x.d.reviewed=true;return json(res,200,snapshot(b.id,x));}
  if(path==='/api/confirm'){const x=own(drafts,b.id,sid);checkRevision(x,b);if(question(x.d)||!x.d.reviewed||b.confirmed!==true)throw Error('Review every quantity and confirm first.');const order={id:randomUUID(),party:x.d.party,items:x.d.items.map(({code,name,quantity,unit})=>({code,name,quantity,unit})),date:x.d.date,status:'confirmed',created:new Date().toISOString()};return json(res,200,{order:store.save(sid,b.id,order)});}
  if(path==='/api/dispatch/prepare'){const o=store.get(sid,b.orderId);const d=dispatchParse(String(b.text||''));if(d.party!==o.party)throw Error('Party does not match selected order.');if(o.status==='dispatched')throw Error('Already dispatched.');const id=randomUUID();dispatches.set(id,{sid,time:Date.now(),orderId:o.id,d});return json(res,200,{id,d});}
  if(path==='/api/dispatch/confirm'){const x=own(dispatches,b.id,sid);if(b.confirmed!==true)throw Error('Confirm dispatch readback first.');const order=store.dispatch(sid,x.orderId,x.d);dispatches.delete(b.id);return json(res,200,{order});}
  if(path==='/api/tts'){assertReal();const text=String(b.text||'');if(text.length>1800)throw Error('Readback too long.');const audio=await speech(text);res.writeHead(200,{'Content-Type':'audio/mpeg','Cache-Control':'no-store'});return res.end(audio);}
  return json(res,404,{error:'Not found.'});
}catch(e){return json(res,400,{error:e instanceof SyntaxError?'Invalid request.':e.message||'Please retry.'});}});
function startJob(id,j){if(activeJobs>=2){j.state='failed';j.error='Service busy. Recording retained; retry shortly.';return;}activeJobs++;j.state='processing';j.error=null;(async()=>{try{const text=await transcribe(j.path,(i,n)=>{j.progress=`Audio chunk ${i} of ${n}`;});if(j.deleted)return;j.transcript=text;if(j.context==='order'){j.progress='Understanding order';const raw=await extract(text);if(j.deleted)return;j.result=newDraft(j.sid,raw,text);}j.state='done';await unlink(j.path).catch(()=>{});}catch(e){if(!j.deleted){j.state='failed';j.error=e.message;}}finally{activeJobs--;}})();}
server.listen(Number(process.env.PORT)||3000,process.env.HOST||'127.0.0.1',()=>console.log(`Bol-ke-Order: http://localhost:${process.env.PORT||3000} (${usable()?'live provider':'sample mode'}; SQLite)`));
function shutdown(){clearInterval(timer);server.close(()=>{store.close();process.exit(0);});}process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
