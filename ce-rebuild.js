/* Keep stable question IDs and original records while retiring CE exams 1–2. */
(function(root){
'use strict';
const VERSION='ce-priority-20261130',BACKUP_KEY='study-ce-before-20261130';
const copy=x=>JSON.parse(JSON.stringify(x)),own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const fields=['optionOrders','answers','draftAnswers','answeredAt','englishViewed','englishReading','confidence','flags','timesMs','notes','shown','exposedBefore','choicesRevealed','causes'];
function hash(text){let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return(h>>>0).toString(36);}
function isArchive(state,s){return state.settings['ce-archive:'+s.id]===VERSION;}
function migrate(engine,input,plan){
 if(plan.rebuild_version!==VERSION)return{state:input,changed:false};
 const allowed=new Set(plan.new_question_ids),candidates=Object.entries(input.sessions).filter(([,s])=>s.ids.some(id=>!allowed.has(id))),unmarkedTrash=Object.values(input.sessionTrash||{}).some(s=>s.ids.some(id=>!allowed.has(id))&&!isArchive(input,s));
 if(!candidates.length&&!unmarkedTrash&&input.settings['ce-rebuild-version']===VERSION)return{state:input,changed:false};
 const state=copy(input);state.sessionTrash??={};
 for(const[key,old]of candidates){
  let archived=copy(old);
  if(state.sessionTrash[old.id]&&JSON.stringify(state.sessionTrash[old.id])!==JSON.stringify(old))archived.id=old.id+'-archive-'+hash(JSON.stringify(old));
  state.sessionTrash[archived.id]=archived;
  state.settings['session-deleted:'+archived.id]=true;state.settings['ce-archive:'+archived.id]=VERSION;
  state.settings['session-deleted:'+old.id]=true;delete state.sessions[key];
  const ids=old.ids.filter(id=>allowed.has(id));if(!ids.length)continue;
  const next=copy(old);next.id=old.id+'-'+VERSION+'-'+hash(key);next.ids=ids;
  next.title=old.title+'（継続対象のみ）';
  for(const field of fields)if(old[field]!==undefined)next[field]=Object.fromEntries(Object.entries(old[field]).filter(([id])=>ids.includes(id)));
  if(old.review){
   next.review={queue:old.review.queue.filter(id=>allowed.has(id)),pending:old.review.pending&&allowed.has(old.ids[old.pos]),events:old.review.events.filter(e=>allowed.has(e.questionId))};
   if(!next.review.queue.length&&!next.review.pending)continue;
  }
  const current=old.ids[old.pos];next.pos=ids.includes(current)?ids.indexOf(current):Math.max(0,ids.findIndex(id=>!own(next.answers,id)));
  if(next.review&&!next.review.pending)next.pos=ids.indexOf(next.review.queue[0]);
  state.sessions[key]=next;
 }
 for(const s of Object.values(state.sessionTrash))if(s.ids.some(id=>!allowed.has(id)))state.settings['ce-archive:'+s.id]=VERSION;
 state.settings['ce-rebuild-version']=VERSION;
 return{state:engine.normalizeState(state),changed:true};
}
function prepareLibrary(library,plan,storage){
 const entry=library.banks[plan.bank_id];if(!entry)return library;
 const engine=root.LearningEngine.makeEngine(entry.data),result=migrate(engine,entry.state,plan);
 if(!result.changed)return library;
 const hasRecords=entry.state.attempts.length||Object.keys(entry.state.sessions).length||Object.keys(entry.state.exposures).length||Object.keys(entry.state.sessionTrash||{}).length;
 if(hasRecords&&!storage.getItem(BACKUP_KEY)){const text=JSON.stringify({schema:'study-bank-record-v1',bankId:plan.bank_id,state:entry.state});storage.setItem(BACKUP_KEY,storage.encode?storage.encode(text):text);}
 return{...library,banks:{...library.banks,[plan.bank_id]:{...entry,state:result.state}}};
}
root.CERebuild={VERSION,BACKUP_KEY,migrate,prepareLibrary,isArchive};
})(globalThis);

