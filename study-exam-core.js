/* Functions shared unchanged by the four exam practice apps. Each app script defines its own state
   (DATA, PLAN, state, app and so on) and the functions that differ; these read them
   when called. Loaded before the app script. */
'use strict';
function notice(t){$('#status').textContent=t;}
function switchBank(id){leave();StudyLibrary.select(NEW_BANK);DATA=StudyLibrary.current;E=LearningEngine.makeEngine(DATA);Q=E.questionMap;state=StudyLibrary.state;home();}
function inline(s){return esc(s).replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g,'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');}
function md(text,q){const seen=new Set();return String(text||'').split(/(```[\s\S]*?```)/g).map(chunk=>{if(chunk.startsWith('```'))return '<pre><code>'+esc(chunk.replace(/^```[^\n]*\n?/, '').replace(/```$/,''))+'</code></pre>';return chunk.split(/(!\[[^\]]*\]\(https:\/\/[^)]+\))/g).map(part=>{const m=part.match(/^!\[([^\]]*)\]\((https:\/\/[^)]+)\)$/);if(m){if(seen.has(m[2]))return '';seen.add(m[2]);const image=q?.images?.find(i=>i.url===m[2]);return image?'<figure><img class="source-image" src="'+esc(image.local)+'" alt="'+esc(image.alt)+'"><figcaption class="small muted">設問のデータ表</figcaption></figure>':'<p>画像は原資料を参照してください。</p>';}return inline(part).replace(/\n/g,'<br>');}).join('');}).join('');}
function button(t,attrs='',primary=false){return '<button '+attrs+' class="'+(primary?'primary':'')+'">'+esc(t)+'</button>';}
function tickTime(){if(!timing)return;const s=state.sessions[timing.key];if(!s){timing=null;return;}const now=Date.now();if(!document.hidden)s.timesMs[timing.id]=(s.timesMs[timing.id]||0)+Math.min(Math.max(0,now-timing.at),5000);timing.at=now;}
function leave(){tickTime();timing=null;activeKey=null;save();}
function navigate(v){leave();view=v;document.querySelectorAll('[data-nav]').forEach(b=>b.classList.toggle('selected',b.dataset.nav===v));({home,study,analytics,history,records,drills:study}[v]||home)();}
function resultAnswer(a,id){return a.review?a.review.events.find(e=>e.questionId===id)?.answer:a.answers[id];}
function score(a,map=Q){const ids=a.ids.filter(id=>map[id]&&!map[id].grading_hold);return {n:ids.length,c:ids.filter(id=>LearningEngine.isCorrect(resultAnswer(a,id),map[id])).length,held:a.ids.length-ids.length,answered:ids.filter(id=>own(a.answers,id)).length};}
function exposure(a){const x={first:{n:0,c:0},repeat:{n:0,c:0},unknown:{n:0,c:0},unshown:{n:0,c:0}};for(const id of a.ids){if(!Q[id]||Q[id].grading_hold)continue;const shown=own(a.shown||{},id)||own(a.answers,id),key=!shown?'unshown':a.exposedBefore?.[id]===false?'first':a.exposedBefore?.[id]===true?'repeat':'unknown';x[key].n++;x[key].c+=LearningEngine.isCorrect(resultAnswer(a,id),Q[id]);}return x;}
function archiveEntries(){return Object.entries(StudyLibrary.snapshot().banks).filter(([id])=>id!==NEW_BANK).map(([id,b])=>{const data=id==='spark'?{...SPARK_QUESTION_BANK,exams:[...SPARK_QUESTION_BANK.exams,...STUDY_BUNDLED_BANKS.filter(x=>x.id===StudyLibrary.LEGACY_M5).flatMap(x=>x.exams),...SPARK_PRIORITY_EXAMS],additional:SPARK_ADDITIONAL_QUESTIONS.questions}:b.data;const engine=LearningEngine.makeEngine(data);for(const t of b.state.attempts)t.correct=t.ids.filter(x=>LearningEngine.isCorrect(t.answers[x],engine.questionMap[x])).length;return {id,data,engine,state:b.state};});}
function currentStats(scope='mock'){
 const stats=E.buildStats(state),allowed=new Set(scope==='all'?PLAN.new_question_ids:PLAN.mock_question_ids);
 return E.allQuestions.filter(q=>allowed.has(q.id)&&!q.grading_hold).map(q=>({q,s:stats.questions[q.id]}));
}
function orderedOptions(q,order){return Array.isArray(order)&&order.length===q.options.length?order:q.options.map((_,i)=>i);}
function displayLetters(indexes,order){return letters(indexes.map(i=>order.indexOf(i)).filter(i=>i>=0).sort((a,b)=>a-b));}
function selectionMessage(q,selected,answered){return !answered&&E.correctIndexes(q).length>1?selected.length+' / '+E.correctIndexes(q).length+' 選択':'';}
function originalIds(){return PLAN.retained_question_ids||PLAN.source_question_ids||E.allQuestions.filter(q=>q.number).map(q=>q.id);}
function ensureSettings(){state.settings??={};const previous=StudyLibrary.snapshot().banks.spark?.state?.settings||{};if(StudyPlanner.restoreSettings(state.settings,previous))save();}
function shuffle(a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function move(n){const s=state.sessions[activeKey];tickTime();s.pos+=n;renderQuestion();document.querySelector('.question-card')?.scrollIntoView({block:'start'});}
function clockTick(){if(!activeKey)return;const s=state.sessions[activeKey];if(!s)return;if(s.deadline){const n=Math.max(0,Math.ceil((s.deadline-Date.now())/1000));if($('#clock'))$('#clock').textContent=Math.floor(n/60)+':'+String(n%60).padStart(2,'0');if(n===0)submit(true);}else if($('#clock'))$('#clock').textContent='時間制限なし';}
function submit(auto,confirmed=false){const s=state.sessions[activeKey];if(!s)return;if(!auto&&!confirmed){if($('#submitDialog'))return;const k=activeKey,dialog=document.createElement('dialog');dialog.id='submitDialog';dialog.innerHTML=`<h2>提出して採点しますか？</h2><p>未解答 ${s.ids.length-Object.keys(s.answers).length}問。複数選択で指定数に足りない回答は、未解答として採点します。</p><div class="toolbar">${button('戻る','id="cancelSubmit"')}${button('提出を確定','id="confirmSubmit"',true)}</div>`;document.body.append(dialog);$('#cancelSubmit').onclick=()=>dialog.close();$('#confirmSubmit').onclick=()=>{dialog.close();if(activeKey===k)submit(false,true);};dialog.onclose=()=>dialog.remove();dialog.showModal();return;}$('#submitDialog')?.close();tickTime();timing=null;const a=E.finish(state,activeKey,auto);save();activeKey=null;view='result';showResult(a);if(auto)notice('制限時間になったため自動提出しました。');}
function exportSnapshot(){const snapshot=StudyLibrary.snapshot();snapshot.banks[StudyLibrary.active].state=E.normalizeState(state);return snapshot;}
