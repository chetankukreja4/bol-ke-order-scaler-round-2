import {catalog,changeCatalog,parties,phrases,norm,sampleExtract,transcriptExtract,makeDraft,question,answer,correct,readback,dispatchParse,csv} from './engine.mjs';
const $=id=>document.getElementById(id),show=(id,yes=true)=>$(id).hidden=!yes;
const session=localStorage.getItem('bko-session')||crypto.randomUUID();localStorage.setItem('bko-session',session);
let cfg,staticMode=false,current=null,saved=null,dispatchDraft=null,selectedLine=0,busy=false,recorder,stream,recordContext='order',audioBlob=null,audioName='',jobId=null,db,stopRequested=false,recordTimer,silenceTimer,recordStarted=0,blobUrl,toastTimer;
let openingMic = false;
let silenceContext;
let confirmedOrders = [];
let dispatchOrder = null;
let catalogItems = [];
let editingCode = '';
let activePage;
let recordedDispatchId = null;
const maxTranscriptLength = 15000;
const pageNames = new Set([...document.querySelectorAll('[data-page]')].map(page => page.dataset.page));

function renderPage() {
  const [target, code] = location.hash.slice(1).split('/');
  const page = pageNames.has(target) ? target : 'capture';
  const changedPage = page !== activePage;
  if (activePage && changedPage && (openingMic || recorder?.state === 'recording')) stopRecording();
  activePage = page;
  for (const panel of document.querySelectorAll('[data-page]')) panel.hidden = panel.dataset.page !== page;
  for (const link of document.querySelectorAll('.pageNav a')) {
    if (link.hash === '#' + page) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  if (page === 'item-editor' && (changedPage || editingCode !== (code || ''))) fillItemEditor(code || '');
  if (changedPage) window.scrollTo(0,0);
}
function go(page) {
  if (location.hash !== '#' + page) location.hash = page;
  renderPage();
}
window.addEventListener('hashchange', renderPage);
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
function setVoiceStatus(text) {
  $('recordStatus').textContent = text;
  $('dispatchVoiceStatus').textContent = recordContext === 'dispatch' ? text : '';
}
function lock(value){busy=value;for(const id of ['trySample','tryAudioSample','extract','correctSend','confirmDispatch','saveItem','confirmRemove'])$(id).disabled=value;$('dispatchOrder').disabled=value||$('dispatchOrder').options.length<2;$('answerSend').disabled=value||['empty','unclear'].includes(current?.question?.kind);$('prepareDispatch').disabled=value||!dispatchOrder||dispatchOrder.status==='dispatched';setVoiceStatus(value?'Checking… please wait':'Ready when you are');}
async function action(fn){if(busy||openingMic||recorder?.state==='recording')return;lock(true);try{await fn();}catch(e){toast(e.message||'Network failed. Please retry.');}finally{lock(false);}}
async function api(path,data,options={}){if(staticMode)return sampleApi(path,data);const r=await fetch('/api'+path,{method:data===undefined?'GET':'POST',headers:{'X-Session':session,...(data!==undefined?{'Content-Type':'application/json'}:{}),...options.headers},body:data===undefined?undefined:JSON.stringify(data),...options});const json=await r.json();if(!r.ok)throw Error(json.error||'Please retry.');return json;}
const localDrafts=new Map(),localDispatches=new Map();
function localOrders(){try{return JSON.parse(localStorage.getItem('bko-orders')||'[]');}catch{return [];}}
function putOrders(orders){localStorage.setItem('bko-orders',JSON.stringify(orders));}
function localCatalog() {
  try { return JSON.parse(localStorage.getItem('bko-catalog')) ?? catalog; }
  catch { return catalog; }
}
function sampleApi(path,b={}){
  if(path==='/orders')return {orders:localOrders()};
  if(path==='/reset'){putOrders([]);localDrafts.clear();localDispatches.clear();return {ok:true};}
  if(path==='/catalog'){
    const items = b.code || b.originalCode || b.remove ? changeCatalog(localCatalog(),b) : localCatalog();
    if (b.code || b.originalCode || b.remove) localStorage.setItem('bko-catalog',JSON.stringify(items));
    return {items};
  }
  if(path==='/extract'){
    const text=b.text.trim();
    if(text.length<3||text.length>maxTranscriptLength)throw Error('Enter a transcript of 3 to 15,000 characters.');
    const items=localCatalog();
    const raw=b.source==='transcript'?transcriptExtract(text):sampleExtract(text);
    const id=crypto.randomUUID(),d=makeDraft(raw,text,undefined,items);
    const x={id,revision:0,d,question:question(d),readback:readback(d)};
    localDrafts.set(id,{...x,items});
    return structuredClone(x);
  }
  if(path.startsWith('/draft/')){const x=localDrafts.get(b.id);if(!x||x.revision!==b.revision)throw Error('Order changed. Please retry.');if(path.endsWith('/answer'))answer(x.d,b.value,x.items);if(path.endsWith('/correct'))correct(x.d,b.index,b.text);if(path.endsWith('/review')){if(question(x.d))throw Error('Finish the open question.');x.d.reviewed=true;}else x.revision++;x.question=question(x.d);x.readback=readback(x.d);const {items,...draft}=x;return structuredClone(draft);}
  if(path==='/confirm'){const x=localDrafts.get(b.id);if(!x||b.revision!==x.revision||question(x.d)||!x.d.reviewed||!b.confirmed)throw Error('Review and confirm every quantity first.');const orders=localOrders();let order=orders.find(o=>o.draft===b.id);if(!order){order={id:crypto.randomUUID(),draft:b.id,party:x.d.party,items:structuredClone(x.d.items),date:x.d.date,status:'confirmed',created:new Date().toISOString()};orders.unshift(order);putOrders(orders);}return {order};}
  if(path==='/dispatch/prepare'){const order=localOrders().find(o=>o.id===b.orderId),d=dispatchParse(b.text);if(!order||order.party!==d.party)throw Error('Dispatch party does not match.');if(order.status==='dispatched')throw Error('Already dispatched.');const id=crypto.randomUUID();localDispatches.set(id,{orderId:order.id,d});return {id,d};}
  if(path==='/dispatch/confirm'){const x=localDispatches.get(b.id);if(!x||!b.confirmed)throw Error('Confirm dispatch readback.');const orders=localOrders(),order=orders.find(o=>o.id===x.orderId);if(order.status==='dispatched')throw Error('Already dispatched.');Object.assign(order,{status:'dispatched',dispatch:x.d});putOrders(orders);localDispatches.delete(b.id);return {order};}
  throw Error('This action is unavailable in the public sample.');
}
function renderDraft(result){current=result;show('empty',false);show('draft');$('transcript').textContent=result.d.transcript;$('understood').textContent=result.readback.join('\n');$('reviewed').checked=false;$('confirm').disabled=true;show('correction',false);
  $('lines').innerHTML=result.d.items.map((x,i)=>`<div class="orderline ${!x.code||!x.quantity||!x.unit?'uncertain':''}"><div><strong>${esc(x.name||x.heard||'Unknown item')}</strong><small>Heard: ${esc(x.quantityHeard)} ${esc(x.unit||'?')} ${esc(x.heard)}${!x.code||!x.quantity||!x.unit?' · Pakka nahi hoon.':''}</small></div><div class="amount">${esc(x.quantity??'?')}<small>${esc(x.unit||'?')}</small></div><button class="textbutton" data-correct="${i}">Correct</button></div>`).join('');
  $('lines').querySelectorAll('[data-correct]').forEach(el=>el.onclick=()=>{selectedLine=Number(el.dataset.correct);$('correctionLabel').textContent=`Correct line ${selectedLine+1}: ${current.d.items[selectedLine].name||current.d.items[selectedLine].heard}`;show('correction');$('correctionText').value='';$('correctionText').focus();});
  const q=result.question;show('clarify',!!q);show('confirmArea',!q);if(q){$('question').textContent=q.text;$('answer').value='';$('choices').innerHTML=(q.options||[]).map(x=>`<button data-answer="${esc(x.value)}">${esc(x.label)}</button>`).join('');$('choices').querySelectorAll('button').forEach(el=>el.onclick=()=>submitAnswer(el.dataset.answer));const canAnswer=!['empty','unclear'].includes(q.kind);$('answerSend').disabled=!canAnswer;$('answerMic').disabled=!canAnswer;$('answer').disabled=!canAnswer;$('answer').placeholder=q.kind==='item'?'Type an item name or code':'Type one answer';}
}
async function showNewDraft(result) {
  renderDraft(result);
  go('review');
  await speak(current.question?[current.question.text]:current.readback);
}
async function captureText(text, source) {
  await showNewDraft(await api('/extract',{text,source,authorized:$('transcriptConsent').checked}));
}
function submitAnswer(value){action(async()=>{renderDraft(await api('/draft/answer',{id:current.id,revision:current.revision,value}));await speak(current.question?[current.question.text]:current.readback);});}
async function applyCorrection(text){renderDraft(await api('/draft/correct',{id:current.id,revision:current.revision,index:selectedLine,text}));await speak(current.question?[current.question.text]:current.readback);}
async function review(){current=await api('/draft/review',{id:current.id,revision:current.revision});$('confirm').disabled=false;}
async function confirmOrder(){if(!$('reviewed').checked||!current?.d.reviewed)throw Error('Check the review box after checking every quantity.');const result=await api('/confirm',{id:current.id,revision:current.revision,confirmed:true});current=null;show('draft',false);show('empty');$('typed').value='';$('transcriptConsent').checked=false;renderDone(result.order);go('orders');await history();}
const partyName = id => parties.find(p => p.id === id)?.name ?? id;
function renderDone(order){saved=order;show('done');$('savedNote').textContent=staticMode?'Saved in this browser.':'Saved after confirmation.';const party=partyName(order.party);$('parchi').innerHTML=`<h3>BOL-KE-ORDER</h3><div>ORDER PARCHI · ${esc(order.id.slice(0,8).toUpperCase())}</div><hr><strong>${esc(party)}</strong><div>Delivery: ${esc(order.date)}</div><div>Created: ${esc(new Date(order.created).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}))} IST</div><table><thead><tr><th>ITEM / CODE</th><th>QTY / UNIT</th></tr></thead><tbody>${order.items.map(i=>`<tr><td>${esc(i.name)}<br>${esc(i.code)}</td><td>${esc(i.quantity)} ${esc(i.unit)}</td></tr>`).join('')}</tbody></table><strong>${esc(order.status.toUpperCase())}</strong>${order.dispatch?`<div>${esc(order.dispatch.mode)} · ${esc(order.dispatch.date)}</div>`:''}<p>Order slip only. Not a tax invoice.</p>`;show('openDispatch',order.status!=='dispatched');}
async function history() {
  confirmedOrders = (await api('/orders')).orders;
  $('orders').innerHTML=confirmedOrders.length?confirmedOrders.map(o=>`<div class="historyrow"><div><strong>${esc(partyName(o.party))}</strong><small>${o.items.length} item${o.items.length===1?'':'s'} · Delivery ${esc(o.date)} · ${esc(o.status)}</small></div><button class="secondary" data-open="${esc(o.id)}">Open</button></div>`).join(''):'<p class="muted">No confirmed orders yet.</p>';
  $('orders').querySelectorAll('button').forEach(button => button.onclick = () => {
    renderDone(confirmedOrders.find(order => order.id === button.dataset.open));
    $('done').scrollIntoView({behavior:'smooth',block:'nearest'});
  });
  $('dispatchOrder').innerHTML='<option value="">Choose an order</option>'+confirmedOrders.filter(o=>o.status!=='dispatched').map(o=>
    `<option value="${esc(o.id)}">${esc(partyName(o.party))} · ${esc(o.date)} · #${esc(o.id.slice(0,8).toUpperCase())}</option>`).join('');
  const currentDispatch=confirmedOrders.find(order=>order.id===dispatchOrder?.id);
  if (!currentDispatch || currentDispatch.status === 'dispatched') selectDispatch('');
}
function selectDispatch(id) {
  dispatchOrder=confirmedOrders.find(order=>order.id===id&&order.status!=='dispatched')??null;
  $('dispatchOrder').value=dispatchOrder?.id??'';
  $('dispatchOrder').disabled=busy||$('dispatchOrder').options.length===1;
  $('prepareDispatch').disabled=busy||!dispatchOrder;
  $('dispatchStatus').textContent=$('dispatchOrder').options.length===1?'No orders are waiting for dispatch.':'';
  show('dispatchControls',!!dispatchOrder);
  show('dispatchReview',false);
  dispatchDraft=null;
  if(dispatchOrder) $('dispatchText').value=`${dispatchOrder.party} ka maal gaya, rickshaw se`;
}
async function prepareDispatch(text){if(!dispatchOrder)throw Error('Choose a confirmed order.');dispatchDraft=await api('/dispatch/prepare',{orderId:dispatchOrder.id,text});$('dispatchReadback').textContent=`${partyName(dispatchDraft.d.party)}, ${dispatchDraft.d.mode} se, ${dispatchDraft.d.date}. Pakka?`;show('dispatchReview');await speak([$('dispatchReadback').textContent]);}
async function speak(lines){if(!lines.length)return;try{if(cfg.mode==='live'){const r=await fetch('/api/tts',{method:'POST',headers:{'Content-Type':'application/json','X-Session':session},body:JSON.stringify({text:lines.join('\n')})});if(!r.ok)throw Error('TTS unavailable');const url=URL.createObjectURL(await r.blob());const a=new Audio(url);a.onended=()=>URL.revokeObjectURL(url);await a.play();return;}
  if(!('speechSynthesis'in window))throw Error('No device voice');speechSynthesis.cancel();const localVoices=staticMode?speechSynthesis.getVoices().filter(voice=>voice.localService):[];const voice=localVoices.find(voice=>voice.lang.startsWith('hi'))||localVoices.find(voice=>voice.lang.startsWith('en'))||localVoices[0];if(staticMode&&!voice)return;for(const line of lines){const u=new SpeechSynthesisUtterance(line);if(voice)u.voice=voice;u.lang=voice?.lang||'hi-IN';u.rate=.9;speechSynthesis.speak(u);}
}catch{toast('Voice readback is unavailable. Read and check the order shown on screen.');}}
// Audio is stored in IndexedDB, never in URLs or browser localStorage.
async function initAudio(){db=await new Promise((resolve,reject)=>{const r=indexedDB.open('bko-audio',1);r.onupgradeneeded=()=>r.result.createObjectStore('pending');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});const item=await audioDB('get');if(item&&Date.now()-item.time<86400000){audioBlob=item.blob;audioName=item.name;recordContext=item.context||'order';recordedDispatchId=item.dispatchId??null;showAudio();}else await audioDB('delete');}
async function audioDB(op,value){if(!db)return;return new Promise((resolve,reject)=>{const tx=db.transaction('pending','readwrite'),s=tx.objectStore('pending');let r;if(op==='put')r=s.put(value,'audio');else if(op==='get')r=s.get('audio');else r=s.delete('audio');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function showAudio(){if(blobUrl)URL.revokeObjectURL(blobUrl);blobUrl=URL.createObjectURL(audioBlob);$('playback').src=blobUrl;show('retained');}
async function keepAudio(blob,name){jobId=null;audioBlob=blob;audioName=name;await audioDB('put',{blob,name,time:Date.now(),context:recordContext,dispatchId:recordedDispatchId});showAudio();}
async function deleteAudio(){if(jobId&&!staticMode)await fetch('/api/jobs/'+jobId,{method:'DELETE',headers:{'X-Session':session}}).catch(()=>{});jobId=null;audioBlob=null;await audioDB('delete');$('playback').removeAttribute('src');if(blobUrl)URL.revokeObjectURL(blobUrl);show('retained',false);}
function voiceAllowed(){if(!cfg)return false;if(cfg.publicDemo&&!staticMode){toast('Use the synthetic sample, or configure a voice key in your private app.');return false;}if(!$('consent').checked){toast(staticMode?'Tick the sample-audio checkbox before using the microphone.':'Please confirm recording consent first.');return false;}if(!staticMode&&cfg.mode!=='live'){toast('No voice key configured. You can keep audio locally, but transcription needs a provider key.');}return true;}
async function startRecording(context='order'){
  if(recorder?.state==='recording'||openingMic||busy||!voiceAllowed())return;
  recordContext=context;recordedDispatchId=context==='dispatch'?dispatchOrder?.id:null;stopRequested=false;openingMic=true;
  try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Recording is not supported here. Use HTTPS or localhost, or upload audio.');
    if('speechSynthesis'in window)speechSynthesis.cancel();stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});const type=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));recorder=new MediaRecorder(stream,type?{mimeType:type}:{});const chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=async()=>{clearInterval(recordTimer);clearInterval(silenceTimer);stream?.getTracks().forEach(t=>t.stop());$('record').classList.remove('recording');$('recordStatus').textContent='Recording kept for checking';if(!chunks.length)return;const blob=new Blob(chunks,{type:recorder.mimeType});try{await keepAudio(blob,'recording'+(blob.type.includes('mp4')?'.m4a':blob.type.includes('ogg')?'.ogg':'.webm'));await action(processAudio);}catch(e){toast(e.message);}};
    recorder.start(1000);recordStarted=Date.now();$('record').classList.add('recording');if(staticMode)$('record').setAttribute('aria-label','Stop recording');setVoiceStatus('Listening…');recordTimer=setInterval(()=>{const secs=Math.floor((Date.now()-recordStarted)/1000);setVoiceStatus(`Listening · ${secs}s · ${staticMode?'tap to stop':'release to check'}`);if(secs>=(staticMode?20:600))stopRecording();},250);monitorSilence(stream);if(stopRequested)stopRecording();
  }catch(e){stream?.getTracks().forEach(t=>t.stop());toast(staticMode?'Microphone unavailable here. Try the spoken sample or open the demo in your browser.':e.name==='NotAllowedError'?'Microphone permission denied. Use upload or a sample.':e.message);}
  finally { openingMic=false; }
}
function monitorSilence(s){try{const ctx=new AudioContext(),an=ctx.createAnalyser();silenceContext=ctx;ctx.createMediaStreamSource(s).connect(an);an.fftSize=512;const values=new Uint8Array(an.fftSize);let lastSound=Date.now(),prompted=false;silenceTimer=setInterval(()=>{if(recorder?.state!=='recording')return;an.getByteTimeDomainData(values);const energy=Math.sqrt(values.reduce((sum,v)=>sum+(v-128)**2,0)/values.length);if(energy>4)lastSound=Date.now();if(!prompted&&Date.now()-lastSound>=8000){prompted=true;toast('Aap bol sakte hain. Order ka item aur quantity batayein.');}},200);}catch{/* Silence detection is best effort; recording still works. */}}
function stopRecording(){stopRequested=true;if(staticMode)$('record').setAttribute('aria-label','Record a sample order');if(recorder?.state==='recording')recorder.stop();silenceContext?.close().catch(()=>{});silenceContext=undefined;}
async function processAudio(){if(!audioBlob)throw Error('No retained recording.');if(!$('consent').checked)throw Error('Confirm recording consent before retrying.');
  if(staticMode){const text=await transcribeLocally(audioBlob);await useVoiceText(text);await deleteAudio();return;}
  if(cfg.mode!=='live')throw Error('Voice key not configured. Audio kept on this device. Use a sample order.');let text,result;
  if(!jobId){const ext='.'+audioName.split('.').pop().toLowerCase();const r=await fetch('/api/audio',{method:'POST',headers:{'X-Session':session,'X-Consent':'yes','X-Context':recordContext,'X-Audio-Ext':ext,'Content-Type':'application/octet-stream'},body:audioBlob});const j=await r.json();if(!r.ok)throw Error(j.error);jobId=j.id;}else{const r=await fetch('/api/jobs/'+jobId,{method:'POST',headers:{'X-Session':session}});if(!r.ok){jobId=null;throw Error('Retry session expired. Tap Retry audio again.');}}
  for(let n=0;n<1000;n++){const r=await fetch('/api/jobs/'+jobId,{headers:{'X-Session':session}});const job=await r.json();if(!r.ok)throw Error(job.error);setVoiceStatus(job.progress||'Processing audio');if(job.state==='failed')throw Error(job.error+' Audio kept for retry.');if(job.state==='done'){text=job.transcript;result=job.result;break;}await new Promise(r=>setTimeout(r,1500));}if(!text)throw Error('Taking longer than expected. Audio retained for retry.');
  await useVoiceText(text,result);
  await deleteAudio();
}
async function transcribeLocally(blob, language) {
  const {transcribeDemoAudio}=await import('./demo-speech.mjs');
  return transcribeDemoAudio(blob, setVoiceStatus, language);
}
async function useVoiceText(text,result) {
  if(recordContext==='order'){if(!result){await captureText(text);return;}await showNewDraft(result);}
  if(recordContext==='answer'){renderDraft(await api('/draft/answer',{id:current.id,revision:current.revision,value:text.trim()}));await speak(current.question?[current.question.text]:current.readback);}
  if(recordContext==='correction')await applyCorrection(text.trim());
  if(recordContext==='confirm'){if(norm(text).replace(/[.]+$/,'')!=='haan pakka')throw Error('Say only haan, pakka, or tap Confirm.');await confirmOrder();}
  if(recordContext==='dispatch'){
    if(dispatchOrder?.id!==recordedDispatchId)throw Error('Select the original order again or record a new update.');
    $('dispatchText').value=text;await prepareDispatch(text);
  }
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
$('trySample').onclick=()=>action(()=>captureText(phrases[Number($('sample').value)]));
$('transcriptForm').onsubmit=event=>{
  event.preventDefault();
  action(()=>captureText($('typed').value,'transcript'));
};
$('jumpToTranscript').onclick=()=>{
  $('pasteTitle').scrollIntoView({block:'start'});
  $('typed').focus({preventScroll:true});
};
$('answerSend').onclick=()=>submitAnswer($('answer').value);$('correctSend').onclick=()=>action(()=>applyCorrection($('correctionText').value));$('readback').onclick=()=>speak(current.readback);
$('reviewed').onchange=()=>action(async()=>{if($('reviewed').checked){await review();}else{$('confirm').disabled=true;}});$('confirm').onclick=()=>action(confirmOrder);
$('dispatchOrder').onchange=event=>selectDispatch(event.target.value);
$('openDispatch').onclick=()=>{selectDispatch(saved.id);go('dispatch');};
$('dispatchText').oninput=()=>{dispatchDraft=null;show('dispatchReview',false);};
$('prepareDispatch').onclick=()=>action(()=>prepareDispatch($('dispatchText').value));
$('confirmDispatch').onclick=()=>action(async()=>{if(!dispatchDraft)return;const result=await api('/dispatch/confirm',{id:dispatchDraft.id,confirmed:true});renderDone(result.order);await history();$('dispatchStatus').textContent=`${partyName(result.order.party)} dispatched by ${result.order.dispatch.mode}.`;toast('Dispatch confirmed.');});
$('newOrder').onclick=()=>{current=null;show('draft',false);show('empty');$('typed').value='';$('transcriptConsent').checked=false;go('capture');};
$('print').onclick=()=>window.print();$('csv').onclick=()=>{const url=URL.createObjectURL(new Blob([csv(saved)],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`parchi-${saved.id.slice(0,8)}-review.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('retryAudio').onclick=()=>action(processAudio);$('deleteAudio').onclick=()=>action(deleteAudio);$('clearAll').onclick=()=>action(async()=>{await api('/reset',{});await deleteAudio();saved=null;show('done',false);$('newOrder').click();await history();toast('Orders and retained audio cleared.');});
window.addEventListener('offline',()=>toast('Network unavailable. Recordings stay on this device for retry.'));

function renderItems() {
  const search = norm($('itemSearch').value);
  const visible = catalogItems.filter(item =>
    [item.name,item.code,...item.aliases].some(value=>norm(value).includes(search)));
  $('itemCount').textContent = `${visible.length} of ${catalogItems.length} items`;
  $('itemList').innerHTML = visible.length ? visible.map(item => `
    <article class="itemRow">
      <div class="itemIdentity"><span class="itemCode">${esc(item.code)}</span><h3>${esc(item.name)}</h3></div>
      <p class="muted itemAliases">${esc(item.aliases.join(', '))}</p>
      <a class="subLink" href="#item-editor/${encodeURIComponent(item.code)}" aria-label="Edit ${esc(item.name)}">Edit</a>
    </article>`).join('') : '<p class="muted">No items match this search.</p>';
}
function fillItemEditor(code) {
  editingCode = code;
  const item = catalogItems.find(entry => entry.code === code);
  $('editorTitle').textContent = code ? 'Edit item' : 'Add item';
  $('itemCode').value = item?.code ?? '';
  $('itemName').value = item?.name ?? '';
  $('itemAliases').value = item?.aliases.join(', ') ?? '';
  show('removeItem',!!item);
  show('removeConfirm',false);
}
$('itemSearch').oninput = renderItems;
$('itemForm').onsubmit = event => {
  event.preventDefault();
  action(async () => {
    const result = await api('/catalog',{
      originalCode:editingCode,code:$('itemCode').value,name:$('itemName').value,aliases:$('itemAliases').value,
    });
    catalogItems = result.items;
    $('itemSearch').value = '';
    renderItems();
    go('items');
    toast('Item saved.');
  });
};
$('removeItem').onclick = () => {
  const item = catalogItems.find(entry => entry.code === editingCode);
  if (!item) return;
  $('removeNote').textContent = `Remove ${item.name} (${item.code}) from matching for new orders? Existing orders retain these details.`;
  show('removeConfirm');
  $('cancelRemove').focus();
};
$('cancelRemove').onclick = () => { show('removeConfirm',false); $('removeItem').focus(); };
$('confirmRemove').onclick = () => action(async () => {
  catalogItems = (await api('/catalog',{originalCode:editingCode,remove:true})).items;
  renderItems();
  go('items');
  toast('Item removed from the catalog.');
});

async function boot(){try{try{cfg=await api('/config');}catch(e){const r=await fetch('/demo-config.json');const c=await r.json();if(c.staticSample!==true)throw e;staticMode=true;cfg={mode:'sample',publicDemo:true,storage:'browser',audioRetentionHours:24};}
  $('mode').textContent=cfg.mode==='live'?'Private voice':staticMode?'Public demo':'Keyless mode';
  $('modeNote').textContent=staticMode?'Use fictional orders. Audio, transcripts and catalog edits stay in this browser.':cfg.mode==='live'?'Voice and transcript processing use the configured provider.':'Paste a transcript or try a sample. Add a provider key in private mode to process recordings.';
  $('transcriptHint').textContent=cfg.mode==='live'?'Plain text, up to 15,000 characters.': 'For best results, include the party, quantity and unit before each item, and the delivery date. Use fictional text on the public demo.';
  show('transcriptConsentRow',cfg.mode==='live');$('transcriptConsent').required=cfg.mode==='live';
  $('audioHours').textContent=cfg.audioRetentionHours;$('sample').innerHTML=phrases.map((p,i)=>`<option value="${i}">${esc(p)}</option>`).join('');
  if(staticMode){
    $('consentLabel').textContent='I agree to use the microphone for a fictional sample order. Audio is processed on this device.';
    show('uploadArea',false);show('audioSampleArea');
    $('record').lastElementChild.textContent='Tap to start · tap to stop · up to 20 seconds';
    $('record').setAttribute('aria-label','Record a sample order');
    $('retentionNote').textContent='Audio stays in this browser for retry and is removed after success or when you next open the app after 24 hours.';
  }
  catalogItems=(await api('/catalog')).items;
  renderItems();renderPage();if(activePage==='item-editor')fillItemEditor(editingCode);
  await history();await initAudio().catch(()=>toast('Device audio retention unavailable. Keep the original file if retry is needed.'));
}catch(e){toast('Could not connect. Restart the app and refresh.');$('mode').textContent='Connection unavailable';}}
await boot();
