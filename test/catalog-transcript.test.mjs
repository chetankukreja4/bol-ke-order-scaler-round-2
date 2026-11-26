import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve, sep} from 'node:path';
import {catalog, changeCatalog, makeDraft, question, transcriptExtract} from '../public/engine.mjs';
import {Store} from '../store.mjs';

const transcript = '[00:02] Customer: ABC Traders ko 10 packet assam chai.\n[00:06] Shopkeeper: Kal bhej denge.';
const extraItem = {code:'tea-33',name:'Assam Tea',aliases:'assam chai, loose tea'};

test('a pasted conversation matches a custom alias and preserves the original for review', () => {
  const items = changeCatalog(catalog, extraItem);
  const raw = transcriptExtract(transcript);
  const draft = makeDraft(raw,transcript,'2026-11-27',items);
  assert.equal(question(draft),null);
  assert.equal(draft.party,'ABC');
  assert.equal(draft.items[0].code,'TEA-33');
  assert.equal(draft.items[0].quantity,10);
  assert.equal(draft.date,'2026-11-28');
  assert.equal(draft.transcript,transcript);
});

test('ambiguous delivery dates in a pasted transcript need clarification', () => {
  const input = transcript + '\nCustomer: Aaj possible hai?';
  const draft = makeDraft(transcriptExtract(input),input,undefined,changeCatalog(catalog,extraItem));
  assert.equal(question(draft).kind,'date');
});

test('catalog changes survive SQLite restart and preserve past order codes', () => {
  const dir = mkdtempSync(join(tmpdir(),'bko-catalog-'));
  let store = new Store(dir);
  try {
    store.updateItems('one',extraItem);
    assert.throws(()=>store.updateItems('one',extraItem),/already in use/);
    assert.equal(store.items('two').length,catalog.length);
    store.save('one','draft-1',{id:'order-1',created:new Date().toISOString(),items:[{code:'TEA-33',name:'Assam Tea'}]});
    store.updateItems('one',{...extraItem,originalCode:'TEA-33',code:'TEA-34'});
    store.close();
    store = new Store(dir);
    assert.ok(store.items('one').some(item=>item.code==='TEA-34'));
    assert.equal(store.get('one','order-1').items[0].code,'TEA-33');
    store.updateItems('one',{originalCode:'TEA-34',remove:true});
    assert.ok(!store.items('one').some(item=>item.code==='TEA-34'));
    assert.equal(store.get('one','order-1').items[0].name,'Assam Tea');
  } finally {
    store.close();
    const path = resolve(dir);
    assert.ok(path.startsWith(resolve(tmpdir())+sep) && path.includes('bko-catalog-'));
    rmSync(path,{recursive:true,force:true});
  }
});
