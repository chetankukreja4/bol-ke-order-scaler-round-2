import assert from 'node:assert/strict';
import {phrases} from '../public/engine.mjs';
const base=process.env.BASE_URL||'http://127.0.0.1:3000';
const sid='11111111-1111-4111-a111-111111111111';
async function api(path,data,s=sid){const r=await fetch(base+'/api'+path,{method:data===undefined?'GET':'POST',headers:{'X-Session':s,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,...await r.json()};}
assert.equal((await fetch(base)).status,200);assert.equal((await api('/health')).ok,true);
if(process.env.EXPECT_PERSISTED){const result=await api('/orders');assert.ok(result.orders.some(o=>o.status==='dispatched'));console.log('PASS: saved SQLite order and dispatch are present.');} else {
await api('/reset',{});let x=await api('/extract',{text:phrases[0]});assert.equal(x.status,200);assert.equal((await api('/orders')).orders.length,0);
assert.equal((await api('/confirm',{id:x.id,revision:x.revision,confirmed:true})).status,400);
x=await api('/draft/correct',{id:x.id,revision:x.revision,index:0,text:'nahi, aath carton'});assert.equal(x.d.items[0].quantity,8);assert.equal(x.d.items[1].quantity,5);
const stale=await api('/draft/review',{id:x.id,revision:0});assert.equal(stale.status,400);
x=await api('/draft/review',{id:x.id,revision:x.revision});const confirmed=await api('/confirm',{id:x.id,revision:x.revision,confirmed:true});assert.equal(confirmed.status,200);
const duplicate=await api('/confirm',{id:x.id,revision:x.revision,confirmed:true});assert.equal(duplicate.order.id,confirmed.order.id);
assert.equal((await api('/orders')).orders.length,1);assert.equal((await api('/orders',undefined,'22222222-2222-4222-a222-222222222222')).orders.length,0);
assert.equal((await api('/dispatch/prepare',{orderId:confirmed.order.id,text:'Gupta ka maal gaya, rickshaw se'})).status,400);
const dispatch=await api('/dispatch/prepare',{orderId:confirmed.order.id,text:'ABC ka maal gaya, rickshaw se'});assert.equal(dispatch.status,200);assert.equal((await api('/orders')).orders[0].status,'confirmed');
const done=await api('/dispatch/confirm',{id:dispatch.id,confirmed:true});assert.equal(done.order.status,'dispatched');assert.equal((await api('/dispatch/confirm',{id:dispatch.id,confirmed:true})).status,400);
for(let i=0;i<phrases.length;i++){const draft=await api('/extract',{text:phrases[i]});assert.equal(draft.status,200,phrases[i]);if(i>=6)assert.ok(draft.question);}
const denied=await fetch(base+'/api/audio',{method:'POST',headers:{'X-Session':sid,'X-Audio-Ext':'.mp3'},body:'audio'});assert.equal(denied.status,400);
assert.equal((await api('/extract',{text:'real customer data'})).status,400);
console.log('PASS: keyless home → transcript → correction → review → confirmation → SQLite → dispatch; isolation, stale revision, idempotency, 10 phrases and public audio restrictions.');
}
