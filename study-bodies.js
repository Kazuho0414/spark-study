/* Question banks start from their index (answer keys, domains, plans) and fetch
   each question's text from banks/{bank}/q/{id}.json when a screen shows it.
   Loaded after banks/{bank}/index.js and before the study library. */
(function(root){
'use strict';
const INDEX=root.STUDY_INDEX||{};
const GLOBALS={spark:['EXAM4_BANK','EXAM4_PLAN'],'de-pro':['DEPRO_BANK','DEPRO_PLAN'],'context-engineer':['CE_BANK','CE_PLAN'],'data-analyst':['DA_BANK','DA_PLAN'],vocabulary:['VOCAB_BANK',null]};
// Shown only until the text arrives; validation needs non-empty text.
const HOLD='〔問題文を読み込み中〕';
const dirOf=new Map(),metaOf=new Map(),bankDir=new Map(),editionOf=new Map();
function skeleton(dir,meta){
 const {option_count,...fields}=meta;
 dirOf.set(fields.id,dir);metaOf.set(fields.id,fields);
 return {...fields,stem:HOLD,options:Array.from({length:option_count},()=>HOLD),explanation_ja:HOLD};
}
for(const [dir,[bankName,planName]] of Object.entries(GLOBALS)){
 const index=INDEX[dir];if(!index)continue;
 const {schema,exams,additional,plan,feedback_ja_unmatched,validated_hash,details,summary,...rest}=index;
 bankDir.set(rest.id,dir);editionOf.set(dir,rest.edition??0);
 root[bankName]={...rest,exams:exams.map(({questions,...exam})=>({...exam,questions:questions.map(q=>skeleton(dir,q))})),...(additional?{additional:additional.map(q=>skeleton(dir,q))}:{})};
 if(planName&&plan)root[planName]=plan;
 // Word lists and sorting use these fields; examples and notes come with each question.
 if(details){root.VOCAB_DETAILS=details;root.VOCAB_SUMMARY=summary;}
}
// Japanese explanations for Spark questions arrive with each question.
if(!root.SPARK_FEEDBACK_JA)root.SPARK_FEEDBACK_JA={};

const loaded=new Set(),inflight=new Map();
let pending=0;
const needs=id=>dirOf.has(id)&&!loaded.has(id);
function apply(id,body){
 const {feedback_ja,word_detail,...text}=body;
 const raw={...metaOf.get(id),...text};
 // Same validation as a full bank, so the patched question equals the published one.
 const q=root.StudyLibrary.validateBank({schema_version:1,id:'question-body',title:'question-body',exams:[{id:'question-body',title:'question-body',questions:[raw]}]}).exams[0].questions[0];
 const bank=root.StudyLibrary.packagedBank(root.STUDY_INDEX[dirOf.get(id)].id);
 for(const list of [...(bank?.exams||[]).map(e=>e.questions),bank?.additional||[]])for(const target of list)if(target.id===id)Object.assign(target,q);
 if(feedback_ja)root.SPARK_FEEDBACK_JA[id]=feedback_ja;
 if(word_detail&&root.VOCAB_DETAILS?.[id])Object.assign(root.VOCAB_DETAILS[id],word_detail);
 loaded.add(id);
}
function fetchOne(id){
 if(inflight.has(id))return inflight.get(id);
 const dir=dirOf.get(id);
 pending++;
 const job=fetch('banks/'+dir+'/q/'+encodeURIComponent(id)+'.json?v='+editionOf.get(dir))
  .then(r=>{if(!r.ok)throw Error('問題文を取得できません（'+r.status+'）: '+id);return r.json();})
  .then(body=>apply(id,body))
  .finally(()=>{pending--;inflight.delete(id);});
 inflight.set(id,job);
 return job;
}
function load(ids){
 const list=[...new Set((ids||[]).filter(needs))];
 return Promise.all(list.map(fetchOne)).then(()=>undefined);
}
let ticket=0;
// Wrap a screen function: when its questions are missing, show a short wait,
// fetch them, then draw the screen. Only the latest request is drawn.
function guard(name,idsFor){
 const original=root[name];
 if(typeof original!=='function')return;
 root[name]=function(...args){
  const mine=++ticket;
  let ids=[];
  try{ids=(idsFor(...args)||[]).filter(needs);}catch{ids=[];}
  if(!ids.length)return original.apply(this,args);
  const app=document.getElementById('app');
  if(app)app.innerHTML='<section class="card"><p class="muted">問題文を読み込んでいます…（'+ids.length+'問）</p></section>';
  load(ids).then(()=>{if(mine===ticket)original.apply(this,args);},error=>{
   if(mine!==ticket||!app)return;
   app.innerHTML='<section class="card"><p class="notice">問題文を取得できませんでした（'+String(error.message).replace(/[&<>"]/g,c=>'&#'+c.charCodeAt(0)+';')+'）。</p><p>通信を確認して、もう一度お試しください。記録はそのまま残っています。</p><button id="bodyRetry" class="primary">もう一度読み込む</button></section>';
   document.getElementById('bodyRetry').onclick=()=>root[name].apply(this,args);
  });
 };
}
root.StudyBodies={HOLD,load,guard,needs,pending:()=>pending,loaded:id=>!needs(id),dirOfBank:id=>bankDir.get(id)||null,
 missing:ids=>(ids||[]).filter(needs)};
})(globalThis);
