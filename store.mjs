import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
export class Store {
  constructor(dir){mkdirSync(dir,{recursive:true});this.db=new DatabaseSync(join(dir,'orders.sqlite'));this.db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, session TEXT NOT NULL, draft TEXT UNIQUE NOT NULL, payload TEXT NOT NULL, created TEXT NOT NULL); CREATE INDEX IF NOT EXISTS session_idx ON orders(session);`);}
  save(session,draft,order){const old=this.db.prepare('SELECT payload FROM orders WHERE session=? AND draft=?').get(session,draft);if(old)return JSON.parse(old.payload);this.db.prepare('INSERT INTO orders VALUES(?,?,?,?,?)').run(order.id,session,draft,JSON.stringify(order),order.created);return order;}
  list(session){return this.db.prepare('SELECT payload FROM orders WHERE session=? ORDER BY created DESC LIMIT 100').all(session).map(x=>JSON.parse(x.payload));}
  get(session,id){const x=this.db.prepare('SELECT payload FROM orders WHERE session=? AND id=?').get(session,id);if(!x)throw Error('Order not found.');return JSON.parse(x.payload);}
  dispatch(session,id,d){const o=this.get(session,id);if(o.party!==d.party)throw Error('Dispatch party does not match this order.');if(o.status==='dispatched')throw Error('Already dispatched.');Object.assign(o,{status:'dispatched',dispatch:d});this.db.prepare('UPDATE orders SET payload=? WHERE session=? AND id=?').run(JSON.stringify(o),session,id);return o;}
  clear(session){this.db.prepare('DELETE FROM orders WHERE session=?').run(session);}
  prune(days){this.db.prepare('DELETE FROM orders WHERE created < ?').run(new Date(Date.now()-days*86400000).toISOString());}
  close(){this.db.close();}
}
