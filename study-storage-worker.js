/* Optional compression only: the main thread has already saved the answer. */
'use strict';
importScripts('lz-string.min.js?v=20261103-storage-quota-r1');
function checksum(value){let hash=2166136261;for(let i=0;i<value.length;i++){hash^=value.charCodeAt(i);hash=Math.imul(hash,16777619);}return(hash>>>0).toString(16);}
self.onmessage=({data:{id,value}})=>{
 try{
  const compressed=LZString.compressToUTF16(value);
  if(LZString.decompressFromUTF16(compressed)!==value)throw Error('Compression verification failed');
  const packed=JSON.stringify({schema:'study-storage-lz-v1',codec:'lz-string-utf16',length:value.length,checksum:checksum(value),data:compressed});
  self.postMessage({id,packed});
 }catch{self.postMessage({id});}
};
