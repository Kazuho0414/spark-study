/* Hash used to recognise a saved copy of a published question bank. Shared by the
   pages and tools/split-banks.mjs, so both compute exactly the same value. */
(function(root){
'use strict';
root.StudyBodyHash=function(text){
 let a=2166136261,b=5381;
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a^=c;a=Math.imul(a,16777619);b=(Math.imul(b,33)^c)>>>0;}
 return (a>>>0).toString(36)+'-'+b.toString(36)+'-'+text.length.toString(36);
};
})(globalThis);
