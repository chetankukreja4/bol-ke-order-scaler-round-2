import {catalog,parties,phrases,norm,sampleExtract,makeDraft,question,answer,correct,readback,dispatchParse,csv} from './engine.mjs';
const $=id=>document.getElementById(id),show=(id,yes=true)=>$(id).hidden=!yes;
const session=localStorage.getItem('bko-session')||crypto.randomUUID();localStorage.setItem('bko-session',session);
let cfg,staticMode=false,current=null,saved=null,dispatchDraft=null,selectedLine=0,busy=false,recorder,stream,recordContext='order',audioBlob=null,audioName='',jobId=null,db,stopRequested=false,recordTimer,silenceTimer,recordStarted=0,blobUrl,toastTimer;
let openingMic = false;
let silenceContext;
const preferredTheme = matchMedia('(prefers-color-scheme: dark)');
function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('themeToggle').setAttribute('aria-pressed', String(dark));
  $('themeIcon').textContent = dark ? '☀' : '☾';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#12231f' : '#153e37';
}
setTheme((localStorage.getItem('bko-theme') ?? (preferredTheme.matches ? 'dark' : 'light')) === 'dark');
$('themeToggle').onclick = () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  localStorage.setItem('bko-theme', dark ? 'dark' : 'light');
  setTheme(dark);
};
preferredTheme.addEventListener('change', ({matches}) => {
  if (!localStorage.getItem('bko-theme')) setTheme(matches);
});
function toast(text){$('toast').textContent=text;show('toast');clearTimeout(toastTimer);toastTimer=setTimeout(()=>show('toast',false),8000);}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function step(n){document.querySelectorAll('.steps li').forEach((el,i)=>el.classList.toggle('active',i<=n));}
function lock(value){busy=value;for(const id of ['trySample','correctSend','confirmDispatch'])$(id).disabled=value;$('extract').disabled=value||!!cfg?.publicDemo;$('answerSend').disabled=value||['empty','unclear'].includes(current?.question?.kind);$('prepareDispatch').disabled=value||saved?.status==='dispatched';$('recordStatus').textContent=value?'Checking… please wait':'Ready when you are';}
async function action(fn){if(busy||openingMic||recorder?.state==='recording')return;lock(true);try{await fn();}catch(e){toast(e.message||'Network failed. Please retry.');}finally{lock(false);}}
async function api(path,data,options={}){if(staticMode)return sampleApi(path,data);const r=await fetch('/api'+path,{method:data===undefined?'GET':'POST',headers:{'X-Session':session,...(data!==undefined?{'Content-Type':'application/json'}:{}),...options.headers},body:data===undefined?undefined:JSON.stringify(data),...options});const json=await r.json();if(!r.ok)throw Error(json.error||'Please retry.');return json;}
const localDrafts=new Map(),localDispatches=new Map();
function localOrders(){try{return JSON.parse(localStorage.getItem('bko-orders')||'[]');}catch{return [];}}
function putOrders(orders){localStorage.setItem('bko-orders',JSON.stringify(orders));}
function sampleApi(path,b={}){
  if(path==='/orders')return {orders:localOrders()};
  if(path==='/reset'){putOrders([]);localDrafts.clear();return {ok:true};}
  if(path==='/extract'){const text=b.text.trim();if(text.length<3||text.length>1500)throw Error('Use a short sample order.');const id=crypto.randomUUID(),d=makeDraft(sampleExtract(text),text);const x={id,revision:0,d,question:question(d),readback:readback(d)};localDrafts.set(id,x);return structuredClone(x);}
  if(path.startsWith('/draft/')){const x=localDrafts.get(b.id);if(!x||x.revision!==b.revision)throw Error('Order changed. Please retry.');if(path.endsWith('/answer'))answer(x.d,b.value);if(path.endsWith('/correct'))correct(x.d,b.index,b.text);if(path.endsWith('/review')){if(question(x.d))throw Error('Finish the open question.');x.d.reviewed=true;}else x.revision++;x.question=question(x.d);x.readback=readback(x.d);return structuredClone(x);}
  if(path==='/confirm'){const x=localDrafts.get(b.id);if(!x||b.revision!==x.revision||question(x.d)||!x.d.reviewed||!b.confirmed)throw Error('Review and confirm every quantity first.');const orders=localOrders();let order=orders.find(o=>o.draft===b.id);if(!order){order={id:crypto.randomUUID(),draft:b.id,party:x.d.party,items:structuredClone(x.d.items),date:x.d.date,status:'confirmed',created:new Date().toISOString()};orders.unshift(order);putOrders(orders);}return {order};}
  if(path==='/dispatch/prepare'){const order=localOrders().find(o=>o.id===b.orderId),d=dispatchParse(b.text);if(!order||order.party!==d.party)throw Error('Dispatch party does not match.');if(order.status==='dispatched')throw Error('Already dispatched.');const id=crypto.randomUUID();localDispatches.set(id,{orderId:order.id,d});return {id,d};}
  if(path==='/dispatch/confirm'){const x=localDispatches.get(b.id);if(!x||!b.confirmed)throw Error('Confirm dispatch readback.');const orders=localOrders(),order=orders.find(o=>o.id===x.orderId);if(order.status==='dispatched')throw Error('Already dispatched.');Object.assign(order,{status:'dispatched',dispatch:x.d});putOrders(orders);localDispatches.delete(b.id);return {order};}
  throw Error('This action is unavailable in the public sample.');
}
function renderDraft(result){current=result;show('empty',false);show('done',false);show('draft');step(result.question?1:2);$('transcript').textContent=result.d.transcript;$('understood').textContent=result.readback.join('\n');$('reviewed').checked=false;$('confirm').disabled=true;show('correction',false);
  $('lines').innerHTML=result.d.items.map((x,i)=>`<div class="orderline ${!x.code||!x.quantity||!x.unit?'uncertain':''}"><div><strong>${esc(x.name||x.heard||'Unknown item')}</strong><small>Heard: ${esc(x.quantityHeard)} ${esc(x.unit||'?')} ${esc(x.heard)}${!x.code||!x.quantity||!x.unit?' · Pakka nahi hoon.':''}</small></div><div class="amount">${esc(x.quantity??'?')}<small>${esc(x.unit||'?')}</small></div><button class="textbutton" data-correct="${i}">Correct</button></div>`).join('');
  $('lines').querySelectorAll('[data-correct]').forEach(el=>el.onclick=()=>{selectedLine=Number(el.dataset.correct);$('correctionLabel').textContent=`Correct line ${selectedLine+1}: ${current.d.items[selectedLine].name||current.d.items[selectedLine].heard}`;show('correction');$('correctionText').value='';$('correctionText').focus();});
  const q=result.question;show('clarify',!!q);show('confirmArea',!q);if(q){$('question').textContent=q.text;$('answer').value='';$('choices').innerHTML=(q.options||[]).map(x=>`<button data-answer="${esc(x.value)}">${esc(x.label)}</button>`).join('');$('choices').querySelectorAll('button').forEach(el=>el.onclick=()=>submitAnswer(el.dataset.answer));$('answerSend').disabled=['empty','unclear'].includes(q.kind);$('answerMic').disabled=['empty','unclear'].includes(q.kind);}
}
async function captureText(text){renderDraft(await api('/extract',{text}));await speak(current.question?[current.question.text]:current.readback);if(innerWidth<721)$('draft').scrollIntoView({behavior:'smooth',block:'start'});}
function submitAnswer(value){action(async()=>{renderDraft(await api('/draft/answer',{id:current.id,revision:current.revision,value}));await speak(current.question?[current.question.text]:current.readback);});}
async function applyCorrection(text){renderDraft(await api('/draft/correct',{id:current.id,revision:current.revision,index:selectedLine,text}));await speak(current.question?[current.question.text]:current.readback);}
async function review(){current=await api('/draft/review',{id:current.id,revision:current.revision});$('confirm').disabled=false;}
async function confirmOrder(){if(!$('reviewed').checked||!current?.d.reviewed)throw Error('Check the review box after checking every quantity.');const result=await api('/confirm',{id:current.id,revision:current.revision,confirmed:true});renderDone(result.order);await history();}
function renderDone(order){saved=order;show('empty',false);show('draft',false);show('done');show('dispatchReview',false);step(3);$('savedNote').textContent=staticMode?'Saved on this browser. Hosted sample mode.':'Saved in SQLite after your confirmation.';const party=parties.find(p=>p.id===order.party)?.name||order.party;$('parchi').innerHTML=`<h3>BOL-KE-ORDER</h3><div>ORDER PARCHI · ${esc(order.id.slice(0,8).toUpperCase())}</div><hr><strong>${esc(party)}</strong><div>Delivery: ${esc(order.date)}</div><div>Created: ${esc(new Date(order.created).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}))} IST</div><table><thead><tr><th>ITEM / CODE</th><th>QTY / UNIT</th></tr></thead><tbody>${order.items.map(i=>`<tr><td>${esc(i.name)}<br>${esc(i.code)}</td><td>${esc(i.quantity)} ${esc(i.unit)}</td></tr>`).join('')}</tbody></table><strong>${esc(order.status.toUpperCase())}</strong>${order.dispatch?`<div>${esc(order.dispatch.mode)} · ${esc(order.dispatch.date)}</div>`:''}<p>Checked and confirmed by staff.<br>Order slip only. Not a tax invoice.</p>`;$('dispatchStatus').textContent=order.dispatch?`Dispatched by ${order.dispatch.mode} on ${order.dispatch.date}.`:'';$('dispatchText').value=`${order.party} ka maal gaya, rickshaw se`;$('prepareDispatch').disabled=order.status==='dispatched';}
async function history(){const data=await api('/orders');$('orders').innerHTML=data.orders.length?data.orders.map(o=>`<div class="historyrow"><div><strong>${esc(parties.find(p=>p.id===o.party)?.name||o.party)}</strong><small>${o.items.length} item${o.items.length===1?'':'s'} · Delivery ${esc(o.date)} · ${esc(o.status)}</small></div><button class="secondary" data-open="${esc(o.id)}">Open</button></div>`).join(''):'<p class="muted">No confirmed orders yet.</p>';$('orders').querySelectorAll('button').forEach(el=>el.onclick=()=>{renderDone(data.orders.find(o=>o.id===el.dataset.open));$('done').scrollIntoView({behavior:'smooth'});});}
async function prepareDispatch(text){dispatchDraft=await api('/dispatch/prepare',{orderId:saved.id,text});$('dispatchReadback').textContent=`${parties.find(p=>p.id===dispatchDraft.d.party)?.name}, ${dispatchDraft.d.mode} se, ${dispatchDraft.d.date}. Pakka?`;show('dispatchReview');await speak([$('dispatchReadback').textContent]);}
async function speak(lines){if(!lines.length)return;try{if(cfg.mode==='live'){const r=await fetch('/api/tts',{method:'POST',headers:{'Content-Type':'application/json','X-Session':session},body:JSON.stringify({text:lines.join('\n')})});if(!r.ok)throw Error('TTS unavailable');const url=URL.createObjectURL(await r.blob());const a=new Audio(url);a.onended=()=>URL.revokeObjectURL(url);await a.play();return;}
  if(!('speechSynthesis'in window))throw Error('No device voice');speechSynthesis.cancel();const localVoices=staticMode?speechSynthesis.getVoices().filter(voice=>voice.localService):[];const voice=localVoices.find(voice=>voice.lang.startsWith('hi'))||localVoices.find(voice=>voice.lang.startsWith('en'))||localVoices[0];if(staticMode&&!voice)return;for(const line of lines){const u=new SpeechSynthesisUtterance(line);if(voice)u.voice=voice;u.lang=voice?.lang||'hi-IN';u.rate=.9;speechSynthesis.speak(u);}
}catch{toast('Voice readback is unavailable. Read and check the order shown on screen.');}}
// Audio is stored in IndexedDB, never in URLs or browser localStorage.
async function initAudio(){db=await new Promise((resolve,reject)=>{const r=indexedDB.open('bko-audio',1);r.onupgradeneeded=()=>r.result.createObjectStore('pending');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});const item=await audioDB('get');if(item&&Date.now()-item.time<86400000){audioBlob=item.blob;audioName=item.name;recordContext=item.context||'order';showAudio();}else await audioDB('delete');}
async function audioDB(op,value){if(!db)return;return new Promise((resolve,reject)=>{const tx=db.transaction('pending','readwrite'),s=tx.objectStore('pending');let r;if(op==='put')r=s.put(value,'audio');else if(op==='get')r=s.get('audio');else r=s.delete('audio');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function showAudio(){if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl=URL.createObjectURL(audioBlob);$('playback').src=blobUrl;show('retained');}
async function keepAudio(blob,name){jobId=null;audioBlob=blob;audioName=name;await audioDB('put',{blob,name,time:Date.now(),context:recordContext});showAudio();}
async function deleteAudio(){if(jobId&&!staticMode)await fetch('/api/jobs/'+jobId,{method:'DELETE',headers:{'X-Session':session}}).catch(()=>{});jobId=null;audioBlob=null;await audioDB('delete');$('playback').removeAttribute('src');if(blobUrl)URL.revokeObjectURL(blobUrl);show('retained',false);}
function voiceAllowed(){if(!cfg)return false;if(cfg.publicDemo&&!staticMode){toast('Use the synthetic sample, or configure a voice key in your private app.');return false;}if(!$('consent').checked){toast(staticMode?'Tick the sample-audio checkbox before using the microphone.':'Please confirm recording consent first.');return false;}if(!staticMode&&cfg.mode!=='live'){toast('No voice key configured. You can keep audio locally, but transcription needs a provider key.');}return true;}
async function startRecording(context='order'){
  if(recorder?.state==='recording'||openingMic||busy||!voiceAllowed())return;recordContext=context;stopRequested=false;openingMic=true;
  try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Recording is not supported here. Use HTTPS or localhost, or upload audio.');
    if('speechSynthesis'in window)speechSynthesis.cancel();stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});const type=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));recorder=new MediaRecorder(stream,type?{mimeType:type}:{});const chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=async()=>{clearInterval(recordTimer);clearInterval(silenceTimer);stream?.getTracks().forEach(t=>t.stop());$('record').classList.remove('recording');$('recordStatus').textContent='Recording kept for checking';if(!chunks.length)return;const blob=new Blob(chunks,{type:recorder.mimeType});try{await keepAudio(blob,'recording'+(blob.type.includes('mp4')?'.m4a':blob.type.includes('ogg')?'.ogg':'.webm'));await action(processAudio);}catch(e){toast(e.message);}};
    recorder.start(1000);recordStarted=Date.now();$('record').classList.add('recording');if(staticMode)$('record').setAttribute('aria-label','Stop recording');$('recordStatus').textContent='Listening…';recordTimer=setInterval(()=>{const secs=Math.floor((Date.now()-recordStarted)/1000);$('recordStatus').textContent=`Listening · ${secs}s · ${staticMode?'tap to stop':'release to check'}`;if(secs>=(staticMode?20:600))stopRecording();},250);monitorSilence(stream);if(stopRequested)stopRecording();
  }catch(e){stream?.getTracks().forEach(t=>t.stop());toast(staticMode?'Microphone unavailable here. Try the spoken sample or open the demo in your browser.':e.name==='NotAllowedError'?'Microphone permission denied. Use upload or a sample.':e.message);}
  finally { openingMic=false; }
}
function monitorSilence(s){try{const ctx=new AudioContext(),an=ctx.createAnalyser();silenceContext=ctx;ctx.createMediaStreamSource(s).connect(an);an.fftSize=512;const values=new Uint8Array(an.fftSize);let lastSound=Date.now(),prompted=false;silenceTimer=setInterval(()=>{if(recorder?.state!=='recording')return;an.getByteTimeDomainData(values);const energy=Math.sqrt(values.reduce((sum,v)=>sum+(v-128)**2,0)/values.length);if(energy>4)lastSound=Date.now();if(!prompted&&Date.now()-lastSound>=8000){prompted=true;toast('Aap bol sakte hain. Order ka item aur quantity batayein.');}},200);}catch{/* Silence detection is best effort; recording still works. */}}
function stopRecording(){stopRequested=true;if(staticMode)$('record').setAttribute('aria-label','Record a sample order');if(recorder?.state==='recording')recorder.stop();silenceContext?.close().catch(()=>{});silenceContext=undefined;}
async function processAudio(){if(!audioBlob)throw Error('No retained recording.');if(!$('consent').checked)throw Error('Confirm recording consent before retrying.');
  if(staticMode){const text=await transcribeLocally(audioBlob);await useVoiceText(text);await deleteAudio();return;}
  if(cfg.mode!=='live')throw Error('Voice key not configured. Audio kept on this device. Use a sample order.');let text,result;
  if(!jobId){const ext='.'+audioName.split('.').pop().toLowerCase();const r=await fetch('/api/audio',{method:'POST',headers:{'X-Session':session,'X-Consent':'yes','X-Context':recordContext,'X-Audio-Ext':ext,'Content-Type':'application/octet-stream'},body:audioBlob});const j=await r.json();if(!r.ok)throw Error(j.error);jobId=j.id;}else{const r=await fetch('/api/jobs/'+jobId,{method:'POST',headers:{'X-Session':session}});if(!r.ok){jobId=null;throw Error('Retry session expired. Tap Retry audio again.');}}
  for(let n=0;n<1000;n++){const r=await fetch('/api/jobs/'+jobId,{headers:{'X-Session':session}});const job=await r.json();if(!r.ok)throw Error(job.error);$('recordStatus').textContent=job.progress||'Processing audio';if(job.state==='failed')throw Error(job.error+' Audio kept for retry.');if(job.state==='done'){text=job.transcript;result=job.result;break;}await new Promise(r=>setTimeout(r,1500));}if(!text)throw Error('Taking longer than expected. Audio retained for retry.');
  await useVoiceText(text,result);
  await deleteAudio();
}
async function transcribeLocally(blob, language) {
  const {transcribeDemoAudio}=await import('./demo-speech.mjs');
  return transcribeDemoAudio(blob, message => $('recordStatus').textContent=message, language);
}
async function useVoiceText(text,result) {
  if(recordContext==='order'){if(!result){await captureText(text);return;}renderDraft(result);await speak(current.question?[current.question.text]:current.readback);}
  if(recordContext==='answer'){renderDraft(await api('/draft/answer',{id:current.id,revision:current.revision,value:text.trim()}));await speak(current.question?[current.question.text]:current.readback);}
  if(recordContext==='correction')await applyCorrection(text.trim());
  if(recordContext==='confirm'){if(norm(text).replace(/[.]+$/,'')!=='haan pakka')throw Error('Say only haan, pakka, or tap Confirm.');await confirmOrder();}
  if(recordContext==='dispatch'){$('dispatchText').value=text;await prepareDispatch(text);}
}
for (const [id,context] of [['record','order'],['answerMic','answer'],['correctionMic','correction'],['confirmMic','confirm'],['dispatchMic','dispatch']]) {
  const button = $(id);
  button.addEventListener('click', () => {
    if (!staticMode) return;
    if (recorder?.state === 'recording') stopRecording();
    else startRecording(context);
  });
  button.addEventListener('pointerdown', event => {
    if (staticMode) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    startRecording(context);
  });
  for (const name of ['pointerup','pointercancel']) {
    button.addEventListener(name, () => { if (!staticMode) stopRecording(); });
  }
  button.addEventListener('keydown', event => {
    if (staticMode || ![' ','Enter'].includes(event.key)) return;
    event.preventDefault();
    if (!event.repeat) startRecording(context);
  });
  button.addEventListener('keyup', event => {
    if (staticMode || ![' ','Enter'].includes(event.key)) return;
    event.preventDefault();
    stopRecording();
  });
}
$('tryAudioSample').onclick = () => action(async () => {
  const response = await fetch('./sample-order.mp3');
  if (!response.ok) throw Error('Could not load the spoken sample. Please retry.');
  const text = await transcribeLocally(await response.blob(), 'english');
  await captureText(text);
});
$('uploadButton').onclick=()=>{if(voiceAllowed())$('upload').click();};$('upload').onchange=()=>action(async()=>{const file=$('upload').files[0];if(!file)return;if(file.size>25*1024*1024)throw Error('Audio exceeds 25 MB.');recordContext='order';jobId=null;await keepAudio(file,file.name);await processAudio();});
$('trySample').onclick=()=>action(()=>captureText(phrases[Number($('sample').value)]));$('extract').onclick=()=>action(()=>captureText($('typed').value));$('answerSend').onclick=()=>submitAnswer($('answer').value);$('correctSend').onclick=()=>action(()=>applyCorrection($('correctionText').value));$('readback').onclick=()=>speak(current.readback);
$('reviewed').onchange=()=>action(async()=>{if($('reviewed').checked){await review();}else{$('confirm').disabled=true;}});$('confirm').onclick=()=>action(confirmOrder);
$('prepareDispatch').onclick=()=>action(()=>prepareDispatch($('dispatchText').value));$('confirmDispatch').onclick=()=>action(async()=>{const result=await api('/dispatch/confirm',{id:dispatchDraft.id,confirmed:true});renderDone(result.order);await history();toast('Dispatch confirmed.');});
$('newOrder').onclick=()=>{current=null;saved=null;dispatchDraft=null;show('draft',false);show('done',false);show('empty');step(0);};$('print').onclick=()=>window.print();$('csv').onclick=()=>{const url=URL.createObjectURL(new Blob([csv(saved)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`parchi-${saved.id.slice(0,8)}-review.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('retryAudio').onclick=()=>action(processAudio);$('deleteAudio').onclick=()=>action(deleteAudio);$('clearAll').onclick=()=>action(async()=>{await api('/reset',{});await deleteAudio();$('newOrder').click();await history();toast('Your demo data and retained recording were deleted.');});
window.addEventListener('offline',()=>toast('Network unavailable. Recordings stay on this device for retry.'));
async function boot(){try{try{cfg=await api('/config');}catch(e){const r=await fetch('/demo-config.json');const c=await r.json();if(c.staticSample!==true)throw e;staticMode=true;cfg={mode:'sample',publicDemo:true,storage:'browser',audioRetentionHours:24};}
  $('mode').textContent=cfg.mode==='live'?'● Live voice configured':'● Sample / demo mode';$('modeNote').textContent=cfg.publicDemo?(staticMode?'PUBLIC DEMO · Speak a short sample order or try the built-in audio. Audio and confirmed orders stay on this device. Use fictional orders only.':'SAMPLE MODE · Try synthetic order text. Configure keys in private mode to process recordings.'):(cfg.mode==='live'?'PRIVATE VOICE MODE · Configured speech recognition and readback. Confirmed orders are saved in SQLite.':'KEYLESS SAMPLE MODE · Try a synthetic sample or type an order. Configure server keys for voice.');
  $('typed').disabled=cfg.publicDemo;$('extract').disabled=cfg.publicDemo;$('audioHours').textContent=cfg.audioRetentionHours;$('sample').innerHTML=phrases.map((p,i)=>`<option value="${i}">${esc(p)}</option>`).join('');
  if(staticMode){
    $('consentLabel').textContent='I agree to use the microphone for a fictional sample order. Audio is processed on this device.';
    show('uploadArea',false);show('audioSampleArea');show('manual',false);
    $('record').querySelector('span').textContent='Tap to start · tap to stop · up to 20 seconds';
    $('record').setAttribute('aria-label','Record a sample order');
    $('retentionNote').textContent='Audio stays in this browser for retry and is removed after success or when you next open the app after 24 hours.';
  }
  await history();await initAudio().catch(()=>toast('Device audio retention unavailable. Keep the original file if retry is needed.'));
}catch(e){toast('Could not connect. Restart the app and refresh.');$('mode').textContent='Connection unavailable';}}
await boot();
