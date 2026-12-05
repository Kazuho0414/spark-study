/* Lossless local record compression. Downloaded backups remain ordinary JSON. */
(function(root){
'use strict';
const FORMAT='study-storage-lz-v1', backend=root.localStorage, decodedCache=new Map();
let compressor=null,jobSerial=0;const jobs=new Map(),pendingByKey=new Map();
if(typeof root.Worker==='function'){
 try{
  compressor=new root.Worker('study-storage-worker.js?v=20261206-ui-performance-r1');
  compressor.onmessage=({data})=>{
   const job=jobs.get(data?.id);if(!job)return;jobs.delete(data.id);
   if(pendingByKey.get(job.key)===data.id)pendingByKey.delete(job.key);
   // Compression must never replace an answer saved meanwhile by either tab.
   if(typeof data.packed!=='string'||data.packed.length>=job.raw.length||backend.getItem(job.key)!==job.raw)return;
   try{backend.setItem(job.key,data.packed);remember(job.key,data.packed,job.text);}catch{/* The original durable write remains intact. */}
  };
  compressor.onerror=()=>{compressor?.terminate();compressor=null;jobs.clear();pendingByKey.clear();};
 }catch{compressor=null;}
}
const managed=k=>k==='study-library-v1'||k==='study-sync-backup'||/^study-cloud-base:/.test(k)||/^study-mock1to5-backup:(local|cloud|import)$/.test(k)||/^study-(147|abcd)-before-20261025:(local|cloud|import)$/.test(k)||k==='study-exam4-before-20261025'||/^study-recovery-\d+$/.test(k)||/^spark-study-v[12]$/.test(k);
function checksum(value){let hash=2166136261;for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619);}return (hash>>>0).toString(16);}
function decode(raw){
 if(raw===null)return null;
 let envelope;try{envelope=JSON.parse(raw);}catch{return raw;}
 if(envelope?.schema!==FORMAT)return raw;
 if(envelope.codec!=='lz-string-utf16'||typeof envelope.data!=='string'||!Number.isSafeInteger(envelope.length)||envelope.length<0)throw Error('圧縮保存記録の形式を確認してください。元の記録は保持しています。');
 const value=root.LZString.decompressFromUTF16(envelope.data);
 if(typeof value!=='string'||value.length!==envelope.length||checksum(value)!==envelope.checksum)throw Error('圧縮保存記録を検証できません。元の記録は保持しています。');
 return value;
}
function encode(value){
 if(value.length<512)return value;
 const data=root.LZString.compressToUTF16(value);
 const envelope=JSON.stringify({schema:FORMAT,codec:'lz-string-utf16',length:value.length,checksum:checksum(value),data});
 if(envelope.length>=value.length)return value;
 if(decode(envelope)!==value)throw Error('保存記録の圧縮検証に失敗しました。元の記録は保持しています。');
 return envelope;
}
function remember(key,raw,text){decodedCache.delete(key);decodedCache.set(key,{raw,text});if(decodedCache.size>8)decodedCache.delete(decodedCache.keys().next().value);}
function compressLater(key,raw,text=raw){
 if(!compressor||raw===null||raw.length<512||raw.startsWith('{"schema":"'+FORMAT+'"'))return;
 const previous=pendingByKey.get(key);if(previous){const job=jobs.get(previous);if(job?.raw===raw)return;jobs.delete(previous);}
 const id=++jobSerial;jobs.set(id,{key,raw,text});pendingByKey.set(key,id);
 try{compressor.postMessage({id,value:text});}catch{jobs.delete(id);pendingByKey.delete(key);}
}
function getItem(key){
 const raw=backend.getItem(key);if(!managed(key))return raw;
 const cached=decodedCache.get(key);if(cached&&cached.raw===raw)return cached.text;
 const text=decode(raw);remember(key,raw,text);return text;
}
function setItem(key,value){
 const text=String(value);
 if(managed(key)&&compressor){
  try{
   // The answer is durable before returning. Only optional compression is async.
   backend.setItem(key,text);remember(key,text,text);compressLater(key,text);return;
  }catch{/* If space is tight, retain the verified synchronous quota-safe path. */}
 }
 const raw=managed(key)?encode(text):text;backend.setItem(key,raw);if(managed(key))remember(key,raw,text);
}
// Every replacement is atomic and verified. Attempts, sessions and backups are never deleted.
function compactExisting(){
 const keys=Array.from({length:backend.length},(_,i)=>backend.key(i)).filter(k=>k&&managed(k));
 const result={compacted:0,charactersSaved:0,failed:[]};
 keys.sort((a,b)=>(backend.getItem(b)?.length||0)-(backend.getItem(a)?.length||0));
 for(const key of keys){try{
  const raw=backend.getItem(key);if(raw===null||raw.startsWith('{"schema":"'+FORMAT+'"'))continue;
  const packed=encode(decode(raw));
  if(packed.length<raw.length&&backend.getItem(key)===raw){backend.setItem(key,packed);result.compacted++;result.charactersSaved+=raw.length-packed.length;}
 }catch(e){result.failed.push({key,message:e.message});}}
 return result;
}
root.StudyStorage={getItem,setItem,decode,encode,compactExisting};
if(compressor){
 root.StudyStorage.migration={compacted:0,charactersSaved:0,failed:[],background:true};
 for(let i=0;i<backend.length;i++){const key=backend.key(i);if(key&&managed(key))compressLater(key,backend.getItem(key));}
}else root.StudyStorage.migration=compactExisting();
})(globalThis);
