// Shared deterministic rules. This module runs unchanged in Node and the public sample.
export const catalog = [
  ['S01','Lux Soap','sabun soap lux lux sabun'], ['S02','Lifebuoy Soap','sabun soap lifebuoy lifeboy'],
  ['O01','Fortune Mustard Oil','tel oil fortune sarson mustard oil'], ['O02','Saffola Oil','tel oil saffola refined oil'],
  ['R01','India Gate Rice','chawal rice india gate basmati'], ['R02','Daawat Rice','chawal rice daawat'],
  ['A01','Aashirvaad Atta','atta flour aashirvaad ashirwad'], ['A02','Pillsbury Atta','atta flour pillsbury'],
  ['D01','Tata Salt','namak salt tata namak'], ['D02','Sugar','cheeni chini sugar'],
  ['T01','Tata Tea','chai tea tata chai'], ['T02','Red Label Tea','chai tea red label'],
  ['B01','Parle G Biscuits','biscuit biscuits parle parle g'], ['B02','Britannia Marie','biscuit biscuits marie britannia'],
  ['W01','Surf Excel','detergent surf surf excel'], ['W02','Ghadi Detergent','detergent ghadi washing powder'],
  ['P01','Colgate Toothpaste','toothpaste colgate paste'], ['P02','Pepsodent Toothpaste','toothpaste pepsodent paste'],
  ['N01','Maggi Noodles','noodles maggi'], ['N02','Kissan Ketchup','ketchup kissan sauce']
].map(([code,name,aliases])=>({code,name,aliases:aliases.split(' ')}));
export const parties = [
  {id:'ABC',name:'ABC Traders',aliases:['abc','abc wale','एबीसी']},
  {id:'SK',name:'Sharma Kirana',aliases:['sharma','sharma kirana','sharma ji']},
  {id:'ST',name:'Sharma Traders',aliases:['sharma','sharma traders']},
  {id:'GK',name:'Gupta Store',aliases:['gupta','gupta store','gupta ji']},
  {id:'BK',name:'Bansal Mart',aliases:['bansal','bansal mart']}
];
const hindi = {'एक':'ek','दो':'do','तीन':'teen','चार':'chaar','पांच':'paanch','पाँच':'paanch','छह':'chhe','सात':'saat','आठ':'aath','नौ':'nau','दस':'das','बीस':'bees','पच्चीस':'pachees','साबुन':'sabun','तेल':'tel','कल':'kal','आज':'aaj','कार्टन':'carton','पेटी':'peti','किलो':'kg','नमक':'namak','चीनी':'chini','लक्स':'lux','हाँ':'haan','पक्का':'pakka','नहीं':'nahi','चावल':'chawal','आटा':'atta','परसों':'parso','एबीसी':'abc'};
export function norm(s='') {
  return String(s).toLowerCase().replace(/[०-९]/g,x=>String('०१२३४५६७८९'.indexOf(x)))
    .replace(/[\u0900-\u097f]+/g,x=>hindi[x]||x).replace(/(?<!\d)\.|\.(?!\d)/g,' ').replace(/[^\p{L}\p{M}\p{N}.\-_ ]/gu,' ').replace(/\s+/g,' ').replace(/\ba b c\b/g,'abc').trim();
}

export function changeCatalog(items, change) {
  const original = String(change.originalCode ?? '').trim().toUpperCase();
  const index = items.findIndex(item => item.code === original);
  if (original && index < 0) throw Error('This item no longer exists. Reload the catalog.');
  if (change.remove === true) {
    if (index < 0) throw Error('Choose an item to remove.');
    return items.filter((_, position) => position !== index);
  }
  const code = String(change.code ?? '').trim().toUpperCase();
  const name = String(change.name ?? '').trim().replace(/\s+/g, ' ');
  if (!/^[A-Z0-9][A-Z0-9_-]{0,29}$/.test(code)) {
    throw Error('Enter an item code with up to 30 letters, numbers, hyphens or underscores.');
  }
  if (!name || name.length > 100 || !/\p{L}|\p{N}/u.test(name)) {
    throw Error('Enter an item name of up to 100 characters.');
  }
  if (items.some((item, position) => position !== index && item.code === code)) {
    throw Error('That item code is already in use.');
  }
  const aliases = [...new Set(String(change.aliases ?? '').split(/[,\n]/).map(norm).filter(Boolean))];
  if (aliases.length > 20 || aliases.some(alias => alias.length > 80)) {
    throw Error('Use up to 20 aliases, each up to 80 characters.');
  }
  const next = [...items];
  const item = {code, name, aliases};
  if (index < 0) {
    if (next.length >= 500) throw Error('This catalog can store up to 500 items.');
    next.push(item);
  } else {
    next[index] = item;
  }
  return next;
}
const numbers={ek:1,one:1,do:2,two:2,teen:3,three:3,char:4,chaar:4,four:4,panch:5,paanch:5,five:5,chhe:6,che:6,six:6,saat:7,seven:7,aath:8,ath:8,eight:8,nau:9,nine:9,das:10,dus:10,ten:10,gyarah:11,eleven:11,barah:12,twelve:12,pandra:15,pandrah:15,fifteen:15,bees:20,twenty:20,pachees:25,pachis:25,pachchees:25,'twenty five':25,tees:30,thirty:30,pachas:50,fifty:50,sau:100,hundred:100};
export function quantity(s) {
  const t=norm(s); if(Object.hasOwn(numbers,t)) return numbers[t];
  if(/^\d+(\.\d+)?$/.test(t)) {const n=Number(t);return n>0&&n<=1000000?n:null;}
  return null;
}
const unitMap={carton:'carton',cartons:'carton',peti:'carton',box:'box',boxes:'box',kg:'kg',kilo:'kg',kilogram:'kg',kilograms:'kg',packet:'packet',packets:'packet',piece:'piece',pieces:'piece',pcs:'piece',litre:'litre',liter:'litre',litres:'litre',bottle:'bottle',bottles:'bottle',bag:'bag',bags:'bag'};
export function unit(s){return unitMap[norm(s)]||null;}
export function today(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
export function dateValue(raw,base=today()) {
  const t=norm(raw); const offsets={aaj:0,today:0,kal:1,tomorrow:1,parso:2,'day after tomorrow':2};
  if(Object.hasOwn(offsets,t)) {const d=new Date(base+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+offsets[t]);return d.toISOString().slice(0,10);}
  if(/^\d{4}-\d{2}-\d{2}$/.test(t)&&!isNaN(Date.parse(t))&&new Date(t).toISOString().slice(0,10)===t&&t>=base)return t;
  return null;
}
function distance(a,b){const d=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=1;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]!==b[j-1]));return d[a.length][b.length];}
function score(a,b){return 1-distance(a,b)/Math.max(a.length,b.length,1);}
const fillers=new Set(['aur','and','bhejna','bhej','dena','de','do','kal','aaj','parso','tomorrow','today','please','chahiye','delivery','ko','ke','liye','of']);
export function matches(raw, items = catalog) {
  const input = norm(raw).slice(0, 180);
  const byCode = items.find(item => norm(item.code) === input);
  if (byCode) return {selected: byCode, options: [byCode]};
  const words = input.split(' ').filter(word => word && !fillers.has(word));
  const ranked = items.map(item => {
    const names = [norm(item.name), ...item.aliases.map(norm)];
    const tokens = names.flatMap(name => name.split(' '));
    const exact = words.length > 0 && words.every(word => tokens.includes(word));
    const similarity = exact ? 1 : Math.max(...[...names, ...tokens].map(name => score(words.join(' '), name)));
    return {...item, exact, score: similarity};
  }).sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
  const exact=ranked.filter(p=>p.exact);return {selected:exact.length===1?exact[0]:null,options:(exact.length?exact:ranked).slice(0,3)};
}
export function partyMatches(raw) {const t=norm(raw);const exact=parties.filter(p=>p.aliases.includes(t)||norm(p.name)===t||norm(p.id)===t);return {selected:exact.length===1?exact[0]:null,options:exact.length?exact:parties.slice().sort((a,b)=>score(t,norm(b.name))-score(t,norm(a.name))).slice(0,3)};}
const numPattern='(?:twenty five|'+Object.keys(numbers).filter(x=>!x.includes(' ')).sort((a,b)=>b.length-a.length).join('|')+'|\\d+(?:\\.\\d+)?)';
const unitPattern=Object.keys(unitMap).sort((a,b)=>b.length-a.length).join('|');
// Keyless mode is a constrained grammar, never pretend that audio was transcribed.
export function sampleExtract(text) {
  const t=norm(text);const date=t.match(/\b(day after tomorrow|tomorrow|today|parso|kal|aaj|\d{4}-\d{2}-\d{2})\b/)?.[1]||'';
  const re=new RegExp('(?<![\\w.\\-])('+numPattern+')(?:\\s+(ya|or)\\s+('+numPattern+'))?\\s+('+unitPattern+')\\b','g');
  const found=[...t.matchAll(re)],items=[];
  for(let i=0;i<found.length;i++) {const m=found[i];let name=t.slice(m.index+m[0].length,found[i+1]?.index??t.length).split(/\b(?:kal|aaj|parso|tomorrow|today|rate|discount|bhaav|bargain)\b/)[0];name=name.replace(/\b(aur|and|bhejna|bhej|dena|chahiye|please)\b/g,' ').trim();items.push({item:name,quantity:m[3]?`${m[1]} ya ${m[3]}`:m[1],unit:m[4],evidence:m[0]+' '+name});}
  const before=t.slice(0,found[0]?.index??t.length).replace(/\b(wale|ko|ke|liye|order|ji)\b/g,' ').trim();
  return {party:before,items,delivery_date:date,unclear:false};
}
export function transcriptExtract(text) {
  const turns = text.split(/\r?\n/).map(line => line.trim()
    .replace(/^\[?\d{1,2}:\d{2}(?::\d{2})?\]?[ \t–-]*/, '')
    .replace(/^(?:speaker\s*\d+|customer|buyer|shopkeeper|seller|agent|me|you|person\s*\d+)\s*:\s*/i, ''))
    .filter(Boolean);
  const candidates = new Set();
  const items = [];
  // Keep independent speaker turns separate. Do not attach the next speaker's
  // words to an item name or assume a delivery date from a timestamp.
  for (const turn of turns) {
    const extracted = sampleExtract(turn);
    const party = partyMatches(extracted.party).selected;
    if (party) candidates.add(party.id);
    items.push(...extracted.items);
  }
  const spoken = norm(turns.join(' '));
  if (!candidates.size) {
    for (const party of parties) {
      if ([party.id, party.name, ...party.aliases].some(alias =>
        (' ' + spoken + ' ').includes(' ' + norm(alias) + ' '))) candidates.add(party.id);
    }
  }
  const dates = [...spoken.matchAll(/\b(day after tomorrow|tomorrow|today|parso|kal|aaj|\d{4}-\d{2}-\d{2})\b/g)]
    .map(match => match[0]);
  const distinctDates = new Set(dates.map(date => dateValue(date) || date));
  return {
    party: candidates.size === 1 ? [...candidates][0] : '',
    items,
    delivery_date: distinctDates.size === 1 ? dates[0] : '',
    unclear: false,
  };
}
export function makeDraft(raw,transcript,base=today(),catalogItems=catalog) {
  if(!raw||typeof raw.party!=='string'||!Array.isArray(raw.items)||raw.items.length>50)throw Error('Order fields invalid. Please retry.');
  const p=partyMatches(raw.party);
  const items=raw.items.map((x,i)=>{const m=matches(String(x.item||''),catalogItems);const q=quantity(x.quantity);const evidence=norm(x.evidence||'');const grounded=!!evidence&&norm(transcript).includes(evidence)&&(' '+evidence+' ').includes(' '+norm(x.quantity)+' ');return {line:i+1,heard:String(x.item||''),quantity:grounded?q:null,quantityHeard:String(x.quantity||''),unit:unit(x.unit),code:m.selected?.code||null,name:m.selected?.name||null,options:m.options.map(p=>({code:p.code,name:p.name})),reviewed:false};});
  return {transcript,party:p.selected?.id||null,partyHeard:raw.party,partyOptions:p.options,items,date:dateValue(raw.delivery_date,base),dateHeard:raw.delivery_date||'',unclear:!!raw.unclear,reviewed:false};
}
export function question(d) {
  if(d.unclear)return {kind:'unclear',text:'Awaaz saaf nahi aayi, dobara bolein.'};
  if(!d.party)return {kind:'party',text:'Kaun si party? Naam pakka karein.',options:d.partyOptions.map(p=>({value:p.id,label:p.name}))};
  if(!d.items.length)return {kind:'empty',text:'Kaunsa item, kitni quantity aur unit? Dobara bolein.'};
  for(let i=0;i<d.items.length;i++){const x=d.items[i];if(!x.code)return {kind:'item',index:i,text:`Line ${i+1}: kaunsa item? Pakka nahi hoon.`,options:x.options.map(p=>({value:p.code,label:p.name}))};if(!x.quantity)return {kind:'quantity',index:i,text:`Line ${i+1}: kitni quantity? Pakka nahi hoon.`};if(!x.unit)return {kind:'unit',index:i,text:`Line ${i+1}: kaunsi unit?`,options:['carton','box','kg','packet','piece','litre','bottle','bag'].map(u=>({value:u,label:u}))};}
  if(!d.date)return {kind:'date',text:'Kab bhejna hai? Aaj, kal, ya date bolein.'};
  return null;
}
export function answer(d,value,catalogItems=catalog) {
  const q=question(d);if(!q)throw Error('No question pending.');
  if(q.kind==='unclear'||q.kind==='empty')throw Error('Please capture the order again.');
  if(q.kind==='party'){const p=partyMatches(value);if(!p.selected)throw Error('Choose one party.');d.party=p.selected.id;}
  if(q.kind==='item'){const p=matches(value,catalogItems).selected;if(!p)throw Error('Choose a catalog item.');Object.assign(d.items[q.index],{code:p.code,name:p.name});}
  if(q.kind==='quantity'){const n=quantity(value);if(!n)throw Error('Say one positive quantity.');d.items[q.index].quantity=n;}
  if(q.kind==='unit'){const u=unit(value);if(!u)throw Error('Choose a supported unit.');d.items[q.index].unit=u;}
  if(q.kind==='date'){const date=dateValue(value);if(!date)throw Error('Use aaj, kal, parso or YYYY-MM-DD.');d.date=date;}
  d.reviewed=false;return d;
}
export function correct(d,index,text){if(!Number.isInteger(index)||!d.items[index])throw Error('Choose a line first.');const t=norm(text).replace(/^(nahi|no)\s+/,'');const m=t.match(new RegExp('^('+numPattern+')(?:\\s+('+unitPattern+'))?$'));if(!m||!quantity(m[1]))throw Error('Say e.g. nahi, aath carton.');d.items[index].quantity=quantity(m[1]);if(m[2])d.items[index].unit=unit(m[2]);d.reviewed=false;return d;}
export function readback(d) {const lines=[`${parties.find(p=>p.id===d.party)?.name||d.partyHeard}.`];for(const i of d.items)lines.push(`${i.quantity??'?'} ${i.unit||'?'} ${i.name||i.heard}.`);lines.push(`Delivery ${d.date||'date pakki karein'}.`);return lines;}
export function dispatchParse(text) {const t=norm(text);const m=t.match(/^(.+?)\s+ka\s+maal\s+gaya\s+(.+?)\s+se$/);if(!m)throw Error('Say: ABC ka maal gaya, rickshaw se.');const p=partyMatches(m[1]);const mode=['rickshaw','auto','tempo','truck','pickup','bike','courier'].find(x=>x===m[2]);if(!p.selected||!mode)throw Error('Party ya transport pakka karein.');return {party:p.selected.id,mode,date:today()};}
export function csv(order){const safe=v=>'"'+String(v).replace(/^[=+@\-\t\r]/,"'$&").replaceAll('"','""')+'"';return '\uFEFFparty,item_code,quantity,unit,date\r\n'+order.items.map(i=>[order.party,i.code,i.quantity,i.unit,order.date].map(safe).join(',')).join('\r\n')+'\r\n';}
export const phrases=[
  'ABC wale ko das carton Lux sabun, paanch carton Saffola tel, kal bhejna',
  'Gupta ko pachees packet Tata namak, aaj bhejna',
  'Bansal ko ten box Parle G, tomorrow',
  'ABC ko dus carton Lifebuoy sabun, kal',
  'Gupta ko 25 kg cheeni, aaj',
  'ABC ko aath carton Maggi, parso',
  'Sharma ko do bag Aashirvaad atta, kal',
  'ABC ko das carton sabun, kal',
  'ABC ko das ya bees carton Lux sabun, kal',
  'ABC ko teen box ajnabi shampoo, kal'
];
