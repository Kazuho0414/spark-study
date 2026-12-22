/* Portable, versioned question libraries and loss-preserving three-way synchronization. */
(function(root){
'use strict';
const storage=root.StudyStorage||root.localStorage;
const KEY='study-library-v1', clone=x=>JSON.parse(JSON.stringify(x)), equal=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b);
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const safe=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
function text(x,name,max=30000){if(typeof x!=='string'||!x.trim()||x.length>max)throw Error(name+'を確認してください');return x;}
function validateBank(raw){
 if(!plain(raw)||raw.schema_version!==1||!safe(raw.id)||raw.id==='spark')throw Error('問題集のschema_versionは1、idはspark以外の英数字・ハイフン等にしてください');
 const title=text(raw.title,'問題集名',200), list=raw.exams;
 if(!Array.isArray(list)||!list.length||list.length>100)throw Error('examsに1〜100個の問題グループが必要です');
 const seen=new Set(), examIds=new Set();let total=0;
 const history=raw.id===root.VOCAB_BANK?.id&&Array.isArray(raw.additional)&&raw.additional.length?raw.additional:null;
 const sourceExams=history?[...list,{id:raw.id+'-history',title:'履歴参照用の語彙',minutes:0,questions:history}]:list;
 const exams=sourceExams.map(e=>{
  if(!safe(e.id)||examIds.has(e.id))throw Error('問題グループIDが不正または重複しています');examIds.add(e.id);
  if(!Array.isArray(e.questions)||!e.questions.length)throw Error('空の問題グループは追加できません');
  const minutes=e.minutes??0;if(!Number.isInteger(minutes)||minutes<0||minutes>1440)throw Error('minutesは0〜1440の整数です');
  return {id:e.id,title:text(e.title,'グループ名',200),minutes,questions:e.questions.map(q=>{
   if(++total>5000||!safe(q.id)||seen.has(q.id))throw Error('問題IDの重複・形式・上限5000問を確認してください');seen.add(q.id);
   if(!Array.isArray(q.options)||q.options.length<2||q.options.length>8||!Number.isInteger(q.correct)||q.correct<0||q.correct>=q.options.length)throw Error(q.id+'：選択肢は2〜8個、correctは0始まりの正解番号です');
   const options=q.options.map(v=>text(v,'選択肢'));
   if(q.correct_many!==undefined&&(!Array.isArray(q.correct_many)||q.correct_many.length<2||new Set(q.correct_many).size!==q.correct_many.length||q.correct_many.some(i=>!Number.isInteger(i)||i<0||i>=options.length)))throw Error('複数正解キーが不正です');
   const array=(v,fallback,name)=>{if(v===undefined)return fallback;if(!Array.isArray(v)||v.length!==options.length)throw Error(q.id+'：'+name+'の数が選択肢と一致しません');return v.map(x=>text(x,name));};
   const source=q.source_url||'';if(source&&!/^https:\/\//i.test(source))throw Error('source_urlはhttps://のURLにしてください');
   const stem=text(q.stem,'問題文'),domain=text(q.domain||'一般','分野',100),topic=text(q.topic||domain,'論点',200);
   return {id:q.id,stem,options,correct:q.correct,...(q.correct_many?{correct_many:q.correct_many.slice()}:{}),...(Number.isInteger(q.correct_before)&&q.correct_before>=0&&q.correct_before<options.length?{correct_before:q.correct_before}:{}),number:q.number,source_explanation:q.source_explanation||null,source_option_explanations:q.source_option_explanations||null,references:q.references||[],images:q.images||[],source_hash:q.source_hash||null,source_kind:q.source_kind==='authored'?'authored':'provided',family_id:q.family_id||q.concept||topic,decision_id:q.decision_id||q.concept||topic,content_revision:q.content_revision||null,difficulty:q.difficulty||null,revision:q.revision||null,grading_hold:q.grading_hold||null,domain,topic,concept:text(q.concept||topic,'論点ID',200),concept_label:topic,
    stem_ja:q.stem_ja===undefined?stem:text(q.stem_ja,'日本語訳'),options_ja:array(q.options_ja,options,'選択肢訳'),
    explanation_ja:text(q.explanation_ja,'解説'),distractors_ja:array(q.distractors_ja,options.map((_,i)=>i===q.correct?'正解です。':'解説を参照してください。'),'選択肢ごとの理由'),source_url:source,validation:typeof q.validation==='string'?q.validation:'追加した教材'};
  })};
 });
 const additional=history?exams.pop().questions:[];
 return {schema_version:1,id:raw.id,title,edition:Number.isInteger(raw.edition)?raw.edition:0,description:typeof raw.description==='string'?raw.description.slice(0,3000):'',exams,variants:[],additional,drills:[],generic:true};
}
const LEGACY_M5='spark-mock5-20261017',MIGRATION_BACKUP='study-mock1to5-backup:';
const packaged=[...(root.STUDY_BUNDLED_BANKS||[]),root.EXAM4_BANK,root.DEPRO_BANK,root.CE_BANK,root.DA_BANK,root.VOCAB_BANK].filter(Boolean).map(validateBank),mock5=packaged.find(b=>b.id===LEGACY_M5);
const builtin={...root.SPARK_QUESTION_BANK,exams:[...root.SPARK_QUESTION_BANK.exams,...(mock5?mock5.exams.filter(e=>!root.SPARK_QUESTION_BANK.exams.some(x=>x.id===e.id)).map(e=>({...e,title:'本番形式模試 5'})):[]),...(root.SPARK_PRIORITY_EXAMS||[])],additional:root.SPARK_ADDITIONAL_QUESTIONS.questions};
const bundled=packaged.filter(b=>b.id!==LEGACY_M5);
function needsMigration(raw){return !!(mock5&&raw?.schema==='study-library-v1'&&raw.banks?.[LEGACY_M5]);}
function backupBeforeMigration(raw,source){
 if(needsMigration(raw)&&!storage.getItem(MIGRATION_BACKUP+source))storage.setItem(MIGRATION_BACKUP+source,JSON.stringify(raw));
 const previous=raw?.banks?.[root.EXAM4_BANK.id];
 const key='study-147-before-20261025:'+source;
 if(previous&&(previous.data?.edition||0)<(root.EXAM4_BANK.edition||0)&&!storage.getItem(key)){
  try{storage.setItem(key,JSON.stringify(raw));}
  catch{
   // Keep every state field; bundled question bodies already remain in the published edition.
   const compact={...raw,banks:Object.fromEntries(Object.entries(raw.banks).map(([id,b])=>[id,{...b,data:id==='spark'||id===root.EXAM4_BANK.id?undefined:b.data}])),backup_note:'Bundled question bodies omitted to fit storage; every saved state field is retained.'};
   try{storage.setItem(key,JSON.stringify(compact));}catch{/* The original saved library remains untouched; backup space must not hide its history. */}
  }
 }
}
function migrationBackups(){const out={};for(const source of ['local','cloud','import']){const value=storage.getItem(MIGRATION_BACKUP+source);if(value)out[source]=JSON.parse(value);}return out;}
function data(id,entry){
 if(id==='spark')return builtin;
 const current=packaged.find(bank=>bank.id===id);
 if(!entry.data&&current)return current;
 // The published edition extends stable IDs; normalizing old local/cloud copies must load it.
 const raw=(id===root.EXAM4_BANK.id||id===root.CE_BANK?.id||id===root.DA_BANK?.id||id===root.VOCAB_BANK?.id)&&current&&(current.edition||0)>=(entry.data?.edition||0)?current:entry.data;
 // Packaged material was already validated at startup. Reuse its immutable
 // content instead of rebuilding thousands of question objects on every answer.
 if(raw===current)return current;
 // A copy taken from this page before every question text arrived is the published edition.
 if(current&&indexHash(id)&&plain(raw)&&raw.edition===current.edition&&JSON.stringify(raw).includes(root.StudyBodies.HOLD))return current;
 const validated=validateBank(raw);
 return current&&published(id,current,validated)?current:validated;
}
// Pages load only each bank's index and fetch question text when it is shown.
// A saved copy is the published edition when its validated JSON has the
// published hash; with the full bank loaded, compare the content directly.
const indexHash=id=>{const dir=root.StudyBodies?.dirOfBank(id);return dir?root.STUDY_INDEX[dir].validated_hash:null;};
function published(id,current,validated){const h=indexHash(id);return h?root.StudyBodyHash(JSON.stringify(validated))===h:equal(current,validated);}
// Older tabs without the Data Analyst bank read its text from the saved library.
// Keep the saved published copy so every write still carries it.
const retained={};
function retain(id,raw){
 const h=indexHash(id);
 if(!h||id!=='data-analyst-20261215'||!plain(raw)||retained[id]===raw||packaged.some(bank=>bank===raw))return;
 if(root.StudyBodyHash(JSON.stringify(raw))===h){retained[id]=raw;return;}
 // A copy saved before this edition still serves tabs that have no Data Analyst text.
 if(raw.edition<packaged.find(bank=>bank.id===id).edition&&!JSON.stringify(raw).includes(root.StudyBodies.HOLD)){try{if(validateBank(raw).id===id)retained[id]=raw;}catch{}return;}
 try{const validated=validateBank(raw);if(root.StudyBodyHash(JSON.stringify(validated))===h)retained[id]=validated;}catch{}
}
const savedData=(id,entry)=>indexHash(id)?(id==='data-analyst-20261215'?retained[id]||null:entry.data===packaged.find(bank=>bank.id===id)?null:entry.data):entry.data;
function normalize(raw){
 if(raw?.schema==='study-bank-record-v1'){const id=raw.bankId,known=id==='spark'?null:packaged.find(b=>b.id===id);if(id!=='spark'&&!known)throw Error('この問題集の教材がありません：'+id);raw={schema:'study-library-v1',banks:{[id]:{data:known,state:raw.state}}};}
 if(raw?.schema!=='study-library-v1')raw={schema:'study-library-v1',banks:{spark:{data:null,state:raw}}};
 if(!plain(raw.banks)||!Object.keys(raw.banks).length||Object.keys(raw.banks).length>50)throw Error('問題集の保存形式を確認してください（上限50冊）');
 const out={schema:'study-library-v1',banks:{}};
 for(const [id,entry]of Object.entries(raw.banks)){
  if(!safe(id)||!plain(entry))throw Error('問題集の識別子が不正です');
  const bank=data(id,entry);if(entry.data)retain(id,entry.data);if(id!=='spark'&&bank.id!==id)throw Error('問題集IDが一致しません');
  out.banks[id]={data:id==='spark'?null:bank,state:LearningEngine.makeEngine(bank).normalizeState(entry.state)};
 }
 for(const bank of bundled)if(!out.banks[bank.id])out.banks[bank.id]={data:bank,state:LearningEngine.makeEngine(bank).emptyState()};
 const engine=LearningEngine.makeEngine(builtin);
 if(!out.banks.spark)out.banks.spark={data:null,state:engine.emptyState()};
 if(needsMigration(raw)){
  const legacy=out.banks[LEGACY_M5];
  if(!equal(legacy.data.exams.flatMap(e=>e.questions).map(q=>[q.id,q.correct,q.options.length]),mock5.exams.flatMap(e=>e.questions).map(q=>[q.id,q.correct,q.options.length])))throw Error('模試5の教材内容が常設版と異なります。元の記録は保持しています。');
  out.banks.spark.state=mergeStates(engine,engine.emptyState(),out.banks.spark.state,legacy.state,{count:0});
  delete out.banks[LEGACY_M5];
 }
 return root.CERebuild&&root.CE_PLAN?root.CERebuild.prepareLibrary(out,root.CE_PLAN,storage):out;
}
let library,error='',saveError='',committedText=null;
try{const old=storage.getItem(KEY),raw=JSON.parse(old||storage.getItem('spark-study-v2')||storage.getItem('spark-study-v1')||JSON.stringify(LearningEngine.makeEngine(builtin).emptyState()));committedText=old;backupBeforeMigration(raw,'local');library=normalize(raw);}catch(e){error=e.message;library=normalize(LearningEngine.makeEngine(builtin).emptyState());}
let active=storage.getItem('study-active-bank')||'spark';
const newDefault=root.EXAM4_BANK.id;
if(!storage.getItem('study-exam4-default-20261025')){try{const original=storage.getItem(KEY)||storage.getItem('spark-study-v2')||storage.getItem('spark-study-v1');if(original&&!storage.getItem('study-exam4-before-20261025'))storage.setItem('study-exam4-before-20261025',original);storage.setItem('study-active-bank',newDefault);storage.setItem('study-exam4-default-20261025','1');active=newDefault;}catch(e){error='移行前バックアップを保存できません: '+e.message;}}
if(active==='spark')active=newDefault;if(active===LEGACY_M5&&mock5)active='spark';if(!library.banks[active])active='spark';
function storageSnapshot(value){
 return {...value,banks:Object.fromEntries(Object.entries(value.banks).map(([id,entry])=>{
  const current=packaged.find(bank=>bank.id===id);
  if(id!=='spark'&&indexHash(id))return [id,{...entry,data:savedData(id,entry)}];
  return [id,{...entry,data:id==='spark'||(current&&id!=='data-analyst-20261215'&&equal(current,entry.data))?null:entry.data}];
 }))};
}
function persist(next){
 if(error)throw Error('元の保存記録を保護しています：'+error);
 const normalized=normalize(next);library=normalized;
 try{const text=JSON.stringify(storageSnapshot(normalized));storage.setItem(KEY,text);committedText=text;saveError='';}
 catch(e){saveError=e.message;throw e;}
}
// Merge values changed on only one device. Concurrent edits prefer this device;
// both complete inputs are retained in the synchronization backup when conflicts occur.
function mergeValue(base,local,remote,conflicts){
 if(equal(local,base))return remote;if(equal(remote,base)||equal(local,remote))return local;
 if(plain(local)&&plain(remote)){
  const out={};for(const k of new Set([...Object.keys(local),...Object.keys(remote)])){
   if(['__proto__','constructor','prototype'].includes(k))throw Error('不正な保存キー');
   const v=mergeValue(base?.[k],local[k],remote[k],conflicts);if(v!==undefined)out[k]=v;
  }return out;
 }
 conflicts.count++;return local===undefined?remote:local;
}
function mergeStates(engine,bs,ls,rs,conflicts){
  const merged=engine.mergeState(ls,rs);
  const bm=Object.fromEntries(bs.attempts.map(a=>[a.id,a])),lm=Object.fromEntries(ls.attempts.map(a=>[a.id,a])),rm=Object.fromEntries(rs.attempts.map(a=>[a.id,a]));
  // Completed attempts are append-only. An older snapshot cannot delete a result.
  merged.attempts=[...new Set([...Object.keys(lm),...Object.keys(rm)])].map(id=>!lm[id]||!rm[id]?clone(lm[id]||rm[id]):mergeValue(bm[id],lm[id],rm[id],conflicts)).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  merged.settings=mergeValue(bs.settings,ls.settings,rs.settings,conflicts);
  for(const k of new Set([...Object.keys(ls.settings),...Object.keys(rs.settings)]))if(k.startsWith('session-deleted:')&&(ls.settings[k]===undefined||rs.settings[k]===undefined))merged.settings[k]=ls.settings[k]??rs.settings[k];
  merged.drills=mergeValue(bs.drills,ls.drills,rs.drills,conflicts);
  merged.sessions={};merged.sessionTrash=mergeValue(bs.sessionTrash||{},ls.sessionTrash||{},rs.sessionTrash||{},conflicts);
  for(const k of new Set([...Object.keys(ls.sessions),...Object.keys(rs.sessions)])){
   let a=ls.sessions[k],z=rs.sessions[k];const old=bs.sessions[k];
   for(const candidate of [a,z])if(candidate&&merged.settings['session-deleted:'+candidate.id]===true){const prior=merged.sessionTrash[candidate.id];if(!prior)merged.sessionTrash[candidate.id]=clone(candidate);else merged.sessionTrash[candidate.id]=mergeValue(old,candidate,prior,conflicts);}
   if(a&&merged.settings['session-deleted:'+a.id]===true)a=undefined;
   if(z&&merged.settings['session-deleted:'+z.id]===true)z=undefined;
   if(!a&&!z)continue;
   // A completed session must not be resurrected by an idle device.
   const finished=s=>s&&merged.attempts.some(t=>(t.key===s.key||t.key==='conflict-'+s.id)&&t.started===s.started);
   if(!a||!z){const s=a||z;if(!finished(s))merged.sessions[k]=clone(s);continue;}
   const reviewClash=(a.review||z.review)&&!equal(a.review,z.review)&&!equal(a.review,old?.review)&&!equal(z.review,old?.review);
   const clashes=reviewClash||Object.keys(a.answers).some(id=>z.answers[id]!==undefined&&!equal(a.answers[id],z.answers[id])&&!equal(a.answers[id],old?.answers[id])&&!equal(z.answers[id],old?.answers[id]));
   if(a.id!==z.id||clashes){
    merged.sessions[k]=clone(a);
    const fork='conflict-'+z.id;
    if(!finished(z)&&!Object.values(merged.sessions).some(s=>s.id===z.id&&equal(s.answers,z.answers)&&equal(s.review,z.review))){merged.sessions[fork]={...clone(z),key:fork,title:z.title+'（別端末の続き）'};conflicts.count++;}
   }else{const s=mergeValue(old,a,z,conflicts);for(const id of Object.keys(s.timesMs))s.timesMs[id]=Math.max(a.timesMs[id]||0,z.timesMs[id]||0);if(!finished(s))merged.sessions[k]=clone(s);}
  }
  return engine.normalizeState(merged);
}
function merge(base,local,remote){
 local=normalize(local);remote=normalize(remote);base=base?normalize(base):{banks:{}};
 const out={schema:'study-library-v1',banks:{}},conflicts={count:0};
 for(const id of new Set([...Object.keys(local.banks),...Object.keys(remote.banks)])){
  const l=local.banks[id],r=remote.banks[id],b=base.banks[id];if(!l||!r){out.banks[id]=clone(l||r);continue;}
  if(!equal(l.data,r.data))throw Error('同じIDの異なる問題集があります：'+id+'。別のIDで追加してください');
  const engine=LearningEngine.makeEngine(data(id,l)),empty=engine.emptyState(),bs=b?.state||empty;
  // Default UI settings are not intentional edits on a fresh device.
  if(!b)empty.settings={reserveM4:id==='spark',shuffleQuestions:true,shuffleOptions:true,immediateFeedback:true};
  out.banks[id]={data:l.data,state:mergeStates(engine,bs,l.state,r.state,conflicts)};
 }
 return {value:normalize(out),conflicts:conflicts.count};
}
root.StudyLibrary={KEY,LEGACY_M5,get error(){return error;},get saveError(){return saveError;},validateBank,normalize,merge,equal,needsMigration,backupBeforeMigration,migrationBackups,
 get active(){return active;},get current(){return data(active,library.banks[active]);},get state(){return clone(library.banks[active].state);},
 cloudSnapshot:value=>storageSnapshot(normalize(value)),snapshot:()=>clone(library),packagedBank:id=>packaged.find(bank=>bank.id===id),list:()=>Object.entries(library.banks).map(([id,e])=>({id,title:data(id,e).title})),
 capture(s){
  const normalized=LearningEngine.makeEngine(data(active,library.banks[active])).normalizeState(s);
  if(equal(normalized,library.banks[active].state)&&!saveError)return false;
  // Saved states remain isolated by normalization. Unchanged static material
  // and other banks need no deep copy to construct this transaction.
  const next={...library,banks:{...library.banks,[active]:{...library.banks[active],state:normalized}}};
  // A vocabulary tab and an exam tab may both be open. Preserve the other tab's
  // saved work with the same three-way merge used by cloud synchronization.
  const disk=storage.getItem(KEY),latest=disk&&disk!==committedText?normalize(JSON.parse(disk)):null;
  persist(latest&&!equal(latest,library)?merge(library,next,latest).value:next);return true;
 },
 accept(next){persist(next);},
 recover(){storage.setItem('study-recovery-'+Date.now(),storage.getItem(KEY)||storage.getItem('spark-study-v2')||storage.getItem('spark-study-v1')||'{}');error='';persist(library);},
 select(id){if(id===LEGACY_M5&&mock5)id='spark';if(!library.banks[id])throw Error('問題集がありません');storage.setItem('study-active-bank',id);active=id;},
 add(raw){const bank=validateBank(raw);if(bank.id===LEGACY_M5&&mock5)throw Error('模試5はSpark合格演習室の模試1〜5に収録済みです。');if(library.banks[bank.id])throw Error('同じ問題集IDが存在します。既存問題集と別のIDにしてください');const next=clone(library);next.banks[bank.id]={data:bank,state:LearningEngine.makeEngine(bank).emptyState()};persist(next);return bank.id;}
};
})(globalThis);

