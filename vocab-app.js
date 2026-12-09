'use strict';
const NEW_BANK=VOCAB_BANK.id;
StudyLibrary.select(NEW_BANK);
let DATA=StudyLibrary.current,E=LearningEngine.makeEngine(DATA),Q=E.questionMap,state=StudyLibrary.state;
let activeKey=null,view='home',timing=null,storageBlocked=!!StudyLibrary.error,bandFilter='先に確認';
const VOCAB_BACKUP_KEY='study-vocabulary-reading-backup-v1';
try{
 const backup=StudyStorage.getItem(VOCAB_BACKUP_KEY);
 if(backup&&!storageBlocked){
  const record=JSON.parse(backup);
  if(record.schema!=='study-bank-record-v1'||record.bankId!==NEW_BANK)throw Error('語彙の退避記録を確認してください');
  if(!StudyLibrary.equal(E.normalizeState(record.state),E.normalizeState(state))){
   const merged=StudyLibrary.merge(null,StudyLibrary.snapshot(),record);
   StudyLibrary.accept(merged.value);state=StudyLibrary.state;
  }
 }
}catch(e){storageBlocked=true;}
const $=s=>document.querySelector(s),app=$('#app'),own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pct=(a,b)=>b?Math.round(100*a/b)+'%':'—',date=v=>new Date(v).toLocaleString('ja-JP');
const bands=['先に確認','次に確認','必要なら確認'];
function notice(s){$('#status').textContent=s;}
function refreshBankList(){}
function prepareRebuildLibrary(value){return value;}
function drills(){study();}
function tickTime(){if(!timing)return;const s=state.sessions[timing.key];if(!s)return;const now=Date.now();if(!document.hidden)s.timesMs[timing.id]=(s.timesMs[timing.id]||0)+Math.min(5000,Math.max(0,now-timing.at));timing.at=now;}
function save(){
 if(storageBlocked){notice('元の保存記録を保護しています。記録・参照からバックアップしてください。');return false;}
 try{
  // An already-open older exam page cannot erase this separate vocabulary copy.
  const record={schema:'study-bank-record-v1',bankId:NEW_BANK,state:E.normalizeState(state)};
  const text=JSON.stringify(record);if(StudyStorage.getItem(VOCAB_BACKUP_KEY)!==text)StudyStorage.setItem(VOCAB_BACKUP_KEY,text);
  if(StudyLibrary.capture(state))window.dispatchEvent(new Event('study-saved'));if($('#status').textContent.startsWith('保存できません'))notice('');return true;
 }
 catch(e){notice('保存できません：'+e.message+'。記録を書き出してください。');return false;}
}
function leave(){tickTime();timing=null;save();activeKey=null;}
function button(label,attrs='',primary=false){return '<button '+attrs+' class="'+(primary?'primary':'')+'">'+esc(label)+'</button>';}
function stats(){const rows=E.buildStats(state).questions;for(const s of Object.values(rows))s.unresolved=s.answered>0&&s.latestCorrect===false;return rows;}
function ensureSettings(){let changed=false;for(const[k,v]of Object.entries({immediateFeedback:true,shuffleQuestions:false,shuffleOptions:true,timeLimit:false}))if(typeof state.settings[k]!=='boolean'){state.settings[k]=v;changed=true;}if(changed)save();}
function activeQuestions(){return DATA.exams.flatMap(e=>e.questions);}
function vocabularySessionTitle(s){const current=DATA.exams.some(e=>e.id===s.key);return !current&&(/^VOCAB-SET-/.test(s.key)||s.key==="VOCAB-REVIEW-ALL"||s.key==="VOCAB-NEXT")?s.title+"（再編前のセット）":s.title;}
function reviewIds(){const st=stats(),now=Date.now();return activeQuestions().filter(q=>st[q.id].answered>0&&(st[q.id].unresolved||(st[q.id].dueAt!=null&&st[q.id].dueAt<=now))).map(q=>q.id);}
function reviewPanel(){const ids=reviewIds(),running=state.sessions['VOCAB-REVIEW-20261203'];return `<section class="card"><h3>英語だけを復習</h3><p>復習期限を迎えた語と、まだ克服していない誤答が対象です。未回答の語は含みません。</p><p>${running?'途中の復習：残り '+running.review.queue.length+'語':'現在の対象 '+ids.length+'語'}</p>${button(running?'復習の続きから':'対象がなくなるまで復習',`data-review-all ${running||ids.length?'':'disabled'}`,true)}<p class="small muted">誤答は同じ復習の後ろへ戻ります。模試の復習・正答率とは別に記録します。</p></section>`;}
function resumePanel(){const sessions=Object.entries(state.sessions);return sessions.length?`<section class="card"><h3>途中の語彙練習</h3>${sessions.map(([k,s])=>`<div class="history-row"><div>${esc(vocabularySessionTitle(s))}<br><span class="small muted">${s.review?'残り '+s.review.queue.length+'語':Object.keys(s.answers).length+' / '+s.ids.length+'語回答'}</span></div>${button('続きから',`data-resume="${esc(k)}"`,true)}</div>`).join('')}</section>`:'';}
function finalVocabularySelection(){
 const config=globalThis.STUDY_FINAL_REVIEW,st=stats(),active=new Set(activeQuestions().map(q=>q.id));
 const wrong=activeQuestions().filter(q=>st[q.id]?.wrong>0).map(q=>q.id),critical=(config?.vocabulary_critical_ids||[]).filter(id=>active.has(id));
 const tier=id=>st[id]?.unresolved?0:st[id]?.wrong>0?1:2;
 const ids=[...new Set([...wrong,...critical])].sort((a,b)=>tier(a)-tier(b)||(VOCAB_DETAILS[b]?.risk||0)-(VOCAB_DETAILS[a]?.risk||0)||(VOCAB_DETAILS[b]?.score||0)-(VOCAB_DETAILS[a]?.score||0)||a.localeCompare(b));
 return {ids,wrong,critical,key:config?.vocabulary_key||'VOCAB-FINAL-20261209',title:config?.vocabulary_title||'試験直前 英語総点検'};
}
function finalVocabularyPanel(){
 if(!globalThis.STUDY_FINAL_REVIEW)return '';
 const final=finalVocabularySelection(),running=state.sessions[final.key],last=state.attempts.filter(a=>a.key===final.key).at(-1),result=last?accuracy(last):null;
 return `<section class="card" id="finalVocabulary"><div class="eyebrow">EXAM EVE · ONE SET</div><h3>試験直前 英語総点検</h3><p>過去に間違えた語${final.wrong.length}語と、否定・限定・比較・前後関係・重要な技術用語${final.critical.length}語を、重複を除いて1つにまとめます。</p><p><b>${running?running.ids.length:final.ids.length}問</b> · 誤答経験のある語を先に出題 · 時間制限なし</p>${result?`<p>前回 ${result.c}/${result.n}問正解 · ${pct(result.c,result.n)}</p>`:''}<div class="toolbar">${button(running?'直前英語の続きから':'直前英語を始める','id="startFinalVocabulary"',true)}${last?button('前回の回答を見る',`data-result="${last.id}"`):''}</div><p class="small muted">開始時点の対象を保存し、途中は同じセットを再開。完了後は結果画面から誤答だけをループ復習できます。英語の成績・復習だけに記録し、模試とは混ざりません。</p></section>`;
}
function home(){
 ensureSettings();view='home';const st=stats(),answered=activeQuestions().filter(q=>st[q.id].answered).length,wrong=activeQuestions().filter(q=>st[q.id].unresolved).length;
 app.innerHTML=`<section class="card"><div class="eyebrow">READING VOCABULARY</div><h2>英語を見て、日本語の意味を選ぶ</h2><p>新模試1〜3の135問から選んだ、総合40点以上の${VOCAB_SUMMARY.total}語を、先に確認・次に確認・必要なら確認の順に収録。各区分内は総合点の高い順です。1セット17〜20問、時間制限なしで進められます。</p><div class="metrics"><div><b>${VOCAB_SUMMARY.total}</b><span>語彙・熟語</span></div><div><b>${answered}</b><span>回答済みの語</span></div><div><b>${wrong}</b><span>未克服の誤答</span></div><div><b>${VOCAB_SUMMARY.sets}</b><span>学習セット</span></div></div><div class="toolbar">${button('未回答の次の20語','id="nextWords"',true)}${button('英語だけを復習','data-nav="study"')}</div><p class="small muted">まず代表語形で意味を確認し、回答後に関連語形・原文例・混同する意味を確認します。模試の成績と復習には混ざりません。</p></section>${resumePanel()}${finalVocabularyPanel()}${reviewPanel()}<h3 class="section-title">学習セット</h3><div class="toolbar band-tabs" role="group" aria-label="優先区分">${bands.map(b=>button(b+' · '+VOCAB_SUMMARY.bands[b]+'語',`data-band="${b}" aria-pressed="${bandFilter===b}"`,bandFilter===b)).join('')}</div><div class="grid form-grid">${DATA.exams.filter(e=>e.questions[0].domain===bandFilter).map(e=>{const ns=e.questions.filter(q=>st[q.id].answered).length;const scores=e.questions.map(q=>VOCAB_DETAILS[q.id].score);return `<section class="card"><h3>${esc(e.title)}</h3><p>${e.questions.length}問 · 総合${Math.min(...scores).toFixed(1)}〜${Math.max(...scores).toFixed(1)}点</p><p class="small muted">回答済み ${ns} / ${e.questions.length}語</p>${button(state.sessions[e.id]?'続きから':'開始する',`data-set="${e.id}"`,true)}</section>`;}).join('')}</div><section class="card settings"><h3>英語の出題設定</h3><label><input type="checkbox" id="instant" ${state.settings.immediateFeedback?'checked':''}> 選択後すぐに解説を表示</label><label><input type="checkbox" id="shuffleQ" ${state.settings.shuffleQuestions?'checked':''}> セット内の問題順をシャッフル</label><label><input type="checkbox" id="shuffleO" ${state.settings.shuffleOptions?'checked':''}> 選択肢をシャッフル</label><p class="small muted">最初は優先順で出題します。設定は新しく始める練習に適用します。復習は回答後すぐに解説を表示します。</p></section>`;
 if($('#startFinalVocabulary'))$('#startFinalVocabulary').onclick=()=>{const f=finalVocabularySelection();begin({key:f.key,title:f.title,ids:f.ids,shuffleQuestions:false});};
 $('#nextWords').onclick=()=>begin({key:'VOCAB-NEXT-20261203',title:'未回答の次の20語',ids:activeQuestions().filter(q=>!st[q.id].answered).slice(0,20).map(q=>q.id)});
 for(const[id,k]of [['instant','immediateFeedback'],['shuffleQ','shuffleQuestions'],['shuffleO','shuffleOptions']])$('#'+id).onchange=e=>{state.settings[k]=e.target.checked;save();home();};bindCommon();
}
function begin(c){
 if(state.sessions[c.key])return resume(c.key);
 if(!c.ids.length){notice('対象の語はありません。');return;}
 if(c.ids.some(id=>!Q[id]))throw Error('語彙以外の問題は出題できません');
 leave();E.newSession(state,{...c,minutes:0,mode:'vocabulary',immediateFeedback:c.review||state.settings.immediateFeedback,shuffleQuestions:c.shuffleQuestions??state.settings.shuffleQuestions,shuffleOptions:state.settings.shuffleOptions});activeKey=c.key;view='question';save();renderQuestion();$('.question-card')?.scrollIntoView({block:'start'});
}
function resume(key){leave();if(!state.sessions[key])return home();activeKey=key;view='question';renderQuestion();}
function inline(s){return esc(s).replace(/`([^`]+)`/g,'<code>$1</code>');}
function contextExample(d){
 const sample=String(d.example||'').slice(0,900),forms=Object.keys(d.forms).sort((a,b)=>b.length-a.length);
 const escaped=forms.map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
 if(!escaped.length)return esc(sample);
 const rx=new RegExp('(?<![a-zA-Z])('+escaped.join('|')+')(?![a-zA-Z])','gi');
 return sample.split(rx).map((x,i)=>i%2?'<mark>'+esc(x)+'</mark>':esc(x)).join('');
}
function answerMarkup(q,answer,order,instant=false){
 const d=VOCAB_DETAILS[q.id],ok=E.isCorrect(answer,q),letter=String.fromCharCode(65+order.indexOf(q.correct));
 return `<section ${instant?'id="instantFeedback" tabindex="-1"':''} class="explain answer-feedback" aria-label="語彙の解説"><h3 class="${answer===undefined?'':ok?'good':'bad'}">${answer===undefined?'未回答':ok?'正解':'不正解'} · 正答 ${letter}</h3><h4><span lang="en">${esc(d.term)}</span></h4><p class="vocab-meaning">${esc(d.meaning)}</p><div class="vocab-notes">${inline(q.explanation_ja.split('\n').slice(1).join('\n')).replace(/\n/g,'<br>')}</div><h4>関連語形</h4><p class="word-forms" lang="en">${esc(Object.keys(d.forms).join(' / '))}</p><p class="small muted">派生語は品詞によって訳し方が変わります。この問題では語族の中心的な意味を確認します。</p><h4>原文で読む</h4><p class="vocab-example" lang="en">${contextExample(d)}</p><p class="small muted">${esc(d.source)}</p><h4>選択肢を区別する</h4>${order.map((i,pos)=>`<div class="option-explanation ${i===q.correct?'is-correct':''}"><h5>${String.fromCharCode(65+pos)}. ${esc(q.options[i])}${i===answer?' · あなたの選択':''}</h5><p>${esc(q.distractors_ja[i])}</p></div>`).join('')}<details><summary>学習の優先度</summary><p>${esc(d.band)} · 総合 ${d.score.toFixed(1)}点</p><p>試験関連度 ${d.related} / 誤読 ${d.risk} / 混同・多義性 ${d.confusion} / 頻度 ${d.frequency}</p><p class="small muted">${VOCAB_SUMMARY.source_questions}問中${d.df}問に登場。出題確率・本人の誤答確率ではありません。</p></details></section>`;
}
function firstAnswers(s){return s.review?s.review.events.reduce((o,e)=>{if(!own(o,e.questionId))o[e.questionId]=e.answer;return o;},{}):s.answers;}
function accuracy(s){const a=firstAnswers(s),ids=s.ids.filter(id=>own(a,id));return {n:ids.length,c:ids.filter(id=>E.isCorrect(a[id],Q[id])).length};}
function renderQuestion(){
 const s=state.sessions[activeKey];if(!s)return home();tickTime();timing=null;
 const id=s.ids[s.pos],q=Q[id],d=VOCAB_DETAILS[id];E.markShown(state,s,id);
 const review=!!s.review,answered=review?s.review.pending:own(s.answers,id),reveal=review?answered:answered&&s.immediateFeedback;
 const answer=own(s.answers,id)?s.answers[id]:undefined,order=s.optionOrders[id],a=accuracy(s);
 app.innerHTML=`<div class="main"><section class="card question-card"><div class="eyebrow">${esc(vocabularySessionTitle(s))} · ${review?'残り '+s.review.queue.length+'語':(s.pos+1)+' / '+s.ids.length}</div><p class="small muted">${esc(d.band)} · 総合${d.score.toFixed(1)}点</p><h2>この語彙は何か？</h2><div class="vocab-word" lang="en">${esc(d.term)}</div><p>最も適切な日本語の意味を選んでください。</p><details class="context-hint"><summary>英文の手掛かりを見る</summary><p class="vocab-example" lang="en">${contextExample(d)}</p></details><fieldset id="answers" class="vocab-answers" ${reveal?'disabled':''}><legend class="sr-only">日本語の意味を一つ選択</legend>${order.map((i,pos)=>`<label class="option ${answered&&answer===i?'chosen':''}"><input type="radio" name="vocabAnswer" value="${i}" ${answered&&answer===i?'checked':''}><span><b>${String.fromCharCode(65+pos)}.</b> ${esc(q.options[i])}</span></label>`).join('')}</fieldset>${reveal?answerMarkup(q,answer,order,true):''}<div class="nav vocab-actions">${review?'':button('前の語',`id="prev" ${s.pos?'':'disabled'}`)}${button('中断してホーム','data-nav="home"')}${button(review?(s.review.queue.length?'次の語':'復習を完了'):(s.pos+1===s.ids.length?'採点して完了':'次の語'),`id="next" ${review&&!answered?'disabled':''}`,true)}</div></section><aside class="card"><h3>英語の練習</h3><div class="session-accuracy"><b>${review?'初回正答率':'正答率'} ${s.immediateFeedback||review?pct(a.c,a.n):'完了後に表示'}</b><span>${s.immediateFeedback||review?'正解 '+a.c+' / 回答 '+a.n+'語':'回答 '+a.n+' / '+s.ids.length+'語'}</span></div>${review?'<p>誤答は後ろへ自動追加されます。正解すると今回の復習から外れます。</p>':`<div class="qgrid">${s.ids.map((qid,i)=>{const done=own(s.answers,qid),cls=done?(s.immediateFeedback?(E.isCorrect(s.answers[qid],Q[qid])?'nav-correct':'nav-wrong'):'done'):'';return button(String(i+1),`data-pos="${i}" aria-label="${i+1}問目 ${done?(s.immediateFeedback?(cls==='nav-correct'?'正解':'不正解'):'回答済み'):'未回答'}" class="${cls} ${i===s.pos?'active':''}"`).replace(' class=""','');}).join('')}</div>`}<p class="small muted">時間制限なし。模試の履歴とは別に保存します。</p></aside></div>`;
 $('#answers').onchange=()=>{
  if(reveal||state.sessions[activeKey]!==s)return;const value=Number($('#answers input:checked').value);tickTime();
  if(review)E.commitReviewAnswer(state,activeKey,value);else{s.answers[id]=value;s.answeredAt??={};s.answeredAt[id]=Date.now();}
  renderQuestion();if(s.immediateFeedback||review)scrollToFeedback(id);
 };
 if(!review){$('#prev').onclick=()=>move(s.pos-1);app.querySelectorAll('[data-pos]').forEach(b=>b.onclick=()=>move(Number(b.dataset.pos)));}
 $('#next').onclick=()=>{
  if(review){if(!s.review.pending)return;if(!s.review.queue.length)return finish();tickTime();E.advanceReview(state,activeKey);save();renderQuestion();$('.question-card').scrollIntoView({block:'start'});}
  else if(s.pos+1===s.ids.length)finish();else move(s.pos+1);
 };
 bindCommon();if(!reveal)timing={key:activeKey,id,at:Date.now()};save();
}
function scrollToFeedback(id){requestAnimationFrame(()=>requestAnimationFrame(()=>{const p=$('#instantFeedback');if(!p||!activeKey||state.sessions[activeKey]?.ids[state.sessions[activeKey]?.pos]!==id)return;p.focus({preventScroll:true});p.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}));}
function move(pos){tickTime();state.sessions[activeKey].pos=pos;save();renderQuestion();$('.question-card').scrollIntoView({block:'start'});}
function finish(){const s=state.sessions[activeKey];tickTime();timing=null;const a=E.finish(state,activeKey,false);activeKey=null;save();showResult(a);window.scrollTo({top:0});}
function showResult(a){view='result';const answers=firstAnswers(a),correct=a.ids.filter(id=>E.isCorrect(answers[id],Q[id])).length,wrong=a.ids.filter(id=>!E.isCorrect(answers[id],Q[id]));app.innerHTML=`<section class="card"><h2>${esc(a.title)}</h2><div class="score">${correct} / ${a.ids.length} · ${pct(correct,a.ids.length)}</div><p>${a.review?'初回回答で集計しています。復習中の再回答も履歴に保持しています。':'未回答も含めて集計しています。'}</p><div class="toolbar">${button('誤答・未回答を復習',`id="retry" ${wrong.length?'':'disabled'}`,true)}${button('ホーム','data-nav="home"')}</div><h3>回答と解説</h3>${a.ids.map(id=>`<details class="review"><summary><span lang="en">${esc(VOCAB_DETAILS[id].term)}</span> · ${own(answers,id)?E.isCorrect(answers[id],Q[id])?'正解':'不正解':'未回答'}</summary>${answerMarkup(Q[id],answers[id],a.optionOrders[id])}</details>`).join('')}</section>`;$('#retry').onclick=()=>begin({key:'VOCAB-RETRY-'+Date.now(),title:'今回の誤答・未回答',ids:wrong,review:true});bindCommon();}
function study(){view='study';const st=stats();app.innerHTML=reviewPanel()+resumePanel()+`<section class="card"><h2>英語の学習対象を選ぶ</h2><div class="toolbar">${button('未克服の誤答','id="wrongOnly"',true)}${button('未回答の次の20語','id="newOnly"')}</div><p>誤答・期限の復習は語彙だけが対象です。模試の問題は追加されません。</p></section>`;$('#wrongOnly').onclick=()=>begin({key:'VOCAB-WRONG-20261203',title:'英語の未克服の誤答',ids:activeQuestions().filter(q=>st[q.id].answered>0&&st[q.id].unresolved).map(q=>q.id),review:true});$('#newOnly').onclick=()=>begin({key:'VOCAB-NEXT-20261203',title:'未回答の次の20語',ids:activeQuestions().filter(q=>!st[q.id].answered).slice(0,20).map(q=>q.id)});bindCommon();}
function analytics(){view='analytics';const st=stats();app.innerHTML=`<section class="card"><h2>英語読解の学習状況</h2><div class="table-wrap"><table><thead><tr><th>区分</th><th>収録</th><th>回答済みの語</th><th>正答 / 回答</th><th>未克服の誤答</th></tr></thead><tbody>${bands.map(b=>{const rs=activeQuestions().filter(q=>q.domain===b).map(q=>st[q.id]),n=rs.reduce((a,s)=>a+s.answered,0),c=rs.reduce((a,s)=>a+s.correct,0);return `<tr><td>${b}</td><td>${rs.length}</td><td>${rs.filter(s=>s.answered).length}</td><td>${c}/${n} · ${pct(c,n)}</td><td>${rs.filter(s=>s.unresolved).length}</td></tr>`;}).join('')}</tbody></table></div><p class="small muted">語形を分けて問題数を増やさず、同じ語族の学習は1語として蓄積します。模試の成績は含みません。</p></section>`;}
function history(){view='history';app.innerHTML=resumePanel()+`<section class="card"><h2>英語読解の学習履歴</h2>${state.attempts.slice().reverse().map(a=>{const c=accuracy(a);return `<div class="history-row"><div>${esc(a.title)}<br><span class="small muted">${date(a.date)}</span></div><span>${a.review?'初回 ':''}${c.c}/${a.ids.length}</span>${button('回答を見る',`data-result="${a.id}"`)}</div>`;}).join('')||'<p>完了した語彙練習はまだありません。</p>'}</section>`;bindCommon();app.querySelectorAll('[data-result]').forEach(b=>b.onclick=()=>showResult(state.attempts.find(a=>a.id===b.dataset.result)));}
function download(value,name){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function records(){view='records';app.innerHTML=`<section class="card"><h2>記録の保存</h2>${StudyLibrary.error?'<p class="notice">'+esc(StudyLibrary.error)+'</p>':''}<div class="toolbar">${button('全問題集・履歴を保存','id="exportAll"',true)}${button('英語の履歴だけ保存','id="exportVocab"')}</div><p>模試と英語は独立した問題集として記録します。Googleでの同期・全体バックアップには、どちらの記録も含まれます。</p><p class="small muted">復元は模試ページの「記録・参照」からバックアップJSONを統合できます。</p></section><section class="card"><h3>収録と出題方法</h3><p>新模試1〜3の135問の問題文・全選択肢から作成した語彙表が元です。総合点40点以上の${VOCAB_SUMMARY.total}項目を全件収録し、優先区分ごとに総合点の降順で並べています。</p><p>出題時は代表語形を1つ表示。原文の関連語形と用例は回答後にまとめて確認します。文脈が必要な場合は英文の手掛かりを開いてください。発音・綴りの書き取りではなく、英語を見て意味を読み取るための問題です。</p><p>選択肢には、似た語の意味、前後・大小・範囲を逆にした説明、同じ分野の異なる概念を組み合わせています。製品名・略語はその役割を日本語で確認します。</p><p>総合点の重みは試験関連度35%、誤読リスク30%、混同・多義性20%、頻度15%。語族・熟語は元の表の単位を維持しています。</p></section>`;$('#exportAll').onclick=()=>{save();download(StudyLibrary.cloudSnapshot(StudyLibrary.snapshot()),'全学習履歴バックアップ.json');};$('#exportVocab').onclick=()=>{tickTime();download({schema:'study-bank-record-v1',bankId:NEW_BANK,state:E.normalizeState(state)},'英語読解の履歴.json');};}
function navigate(v){leave();view=v;document.querySelectorAll('nav [data-nav]').forEach(b=>b.classList.toggle('selected',b.dataset.nav===v));({home,study,analytics,history,records}[v]||home)();window.scrollTo({top:0});}
function bindCommon(){app.querySelectorAll('[data-result]').forEach(b=>b.onclick=()=>{const a=state.attempts.find(a=>a.id===b.dataset.result);if(a)showResult(a);});app.querySelectorAll('[data-nav]').forEach(b=>b.onclick=()=>navigate(b.dataset.nav));app.querySelectorAll('[data-set]').forEach(b=>b.onclick=()=>{const e=DATA.exams.find(e=>e.id===b.dataset.set);begin({key:e.id,title:e.title,ids:e.questions.map(q=>q.id)});});app.querySelectorAll('[data-resume]').forEach(b=>b.onclick=()=>resume(b.dataset.resume));app.querySelectorAll('[data-band]').forEach(b=>b.onclick=()=>{bandFilter=b.dataset.band;home();});app.querySelectorAll('[data-review-all]').forEach(b=>b.onclick=()=>begin({key:'VOCAB-REVIEW-20261203',title:'対象がなくなるまで英語を復習',ids:reviewIds(),review:true}));}
document.querySelectorAll('nav [data-nav]').forEach(b=>b.onclick=()=>navigate(b.dataset.nav));
document.addEventListener('visibilitychange',()=>{tickTime();save();});window.addEventListener('pagehide',()=>{tickTime();save();});
setInterval(()=>{tickTime();if(activeKey)save();},5000);
home();
