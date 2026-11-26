import {mkdir,copyFile,writeFile} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
for(const file of ['index.html','style.css','app.mjs','engine.mjs','demo-speech.mjs','demo-speech-worker.mjs','sample-order.mp3'])await copyFile('public/'+file,'dist/'+file);
await writeFile('dist/demo-config.json',JSON.stringify({staticSample:true}));
console.log('Built public sample with on-device speech and browser storage.');
