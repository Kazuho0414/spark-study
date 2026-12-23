/* Functions shared unchanged by every practice app (exam banks and vocabulary). Each app script defines its own state
   (DATA, PLAN, state, app and so on) and the functions that differ; these read them
   when called. Loaded before the app script. */
'use strict';
function refreshBankList(){}
function download(value,name){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
// Once the answer is shown: correct options green, a wrong choice red. Questions on grading hold keep the plain highlight.
function optionClass(q,i,selected,revealed){const chosen=selected.includes(i),correct=E.correctIndexes(q).includes(i);return (chosen?'chosen':'')+(!revealed||q.grading_hold?'':correct?' answer-correct':chosen?' answer-wrong':'');}
function drills(){study();}
