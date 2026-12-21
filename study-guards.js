/* Screens that show question text wait for it to arrive (see study-bodies.js). */
(function(root){
'use strict';
if(!root.StudyBodies)return;
const sessionIds=()=>{try{return state.sessions[activeKey]?.ids||[];}catch{return [];}};
const guard=root.StudyBodies.guard;
guard('renderQuestion',sessionIds);
guard('showResult',a=>a?.ids||[]);
guard('review',a=>a?.ids||[]);
guard('feedback',q=>q?.id?[q.id]:[]);
// Downloaded backups leave out published question text (it is in the site), as the saved library does.
if(typeof root.exportSnapshot==='function'){const original=root.exportSnapshot;root.exportSnapshot=function(...args){return StudyLibrary.cloudSnapshot(original.apply(this,args));};}
})(globalThis);
