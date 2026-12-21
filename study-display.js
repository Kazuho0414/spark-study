/* Device-only reading preferences. This module never reads or writes study records. */
(function(){
  'use strict';
  const app=document.querySelector('#app');
  if(!app||document.querySelector('#studyDisplayControls'))return;
  const key='study-display-v1';
  const defaults={focus:false,size:0,line:0,width:0};
  function clean(raw){
    const p=raw&&typeof raw==='object'?raw:{};
    return {focus:p.focus===true,size:[0,18,20,22].includes(p.size)?p.size:0,line:[0,1.85,2.05,2.25].includes(p.line)?p.line:0,width:[0,760,960].includes(p.width)?p.width:0};
  }
  let prefs={...defaults};
  try{prefs=clean(JSON.parse(localStorage.getItem(key)||'null'));}catch{}
  const css=document.createElement('style');
  css.id='studyDisplayStyles';
  css.textContent=`
    #studyDisplayControls[hidden]{display:none!important}
    #studyDisplayControls{position:sticky;top:0;z-index:20;padding:8px 0;margin-bottom:14px;background:var(--paper);border-bottom:1px solid var(--line)}
    .study-display-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    #studyDisplayControls button,#studyDisplayControls summary,#studyDisplayControls select{min-height:44px;font-size:14px}
    #studyDisplayToggle{white-space:nowrap}
    #studyDisplayToggle[aria-pressed="true"]{background:var(--teal);color:var(--paper);font-weight:700}
    #studyDisplayControls details{flex:1;min-width:100px}
    #studyDisplayControls summary{display:flex;align-items:center;padding:8px 12px;border:1px solid var(--line);border-radius:7px;background:var(--surface);width:max-content;font-weight:500}
    #studyDisplayControls summary::before{content:'▸';margin-right:6px}
    #studyDisplayControls details[open]>summary::before{content:'▾'}
    #studyDisplayControls .study-reading-settings{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;padding:12px 0 6px}
    #studyDisplayControls .study-reading-settings label{display:grid;gap:4px;font-size:13px;min-width:120px;flex:1}
    #studyDisplayControls .study-reading-settings select{width:100%;padding:8px}
    #studyDisplayControls .study-reading-caption{margin:8px 0 0;font-size:12px;color:var(--muted)}
    #studyDisplayAside{display:none}
    body.study-focus #studyDisplayAside{display:inline-block}
    body.study-focus>header,body.study-focus>.wrap>nav.toolbar,body.study-focus #bankPanel,body.study-focus #cloudPanel,body.study-focus>.wrap>footer{display:none!important}
    body.study-focus>.wrap{padding-top:0}
    body.study-focus #app>.main{grid-template-columns:minmax(0,1fr)}
    body.study-focus #app>.main>aside{max-width:var(--study-reader-width,960px);width:100%;justify-self:center}
    body.study-focus #app>.main>.question-card{max-width:var(--study-reader-width,960px);width:100%;justify-self:center}
    body.study-custom-width #app>.main>.question-card{max-width:var(--study-reader-width);width:100%;justify-self:center}
    body.study-custom-width.study-display-session:not(.study-focus) #app>.main{grid-template-columns:minmax(0,var(--study-reader-width)) 235px;justify-content:center}
    body.study-custom-size #app .question-card :is(.question,.option span,.explain,.translated-stem,.translated-option-text,.bilingual,.instant-correct,.english-term p){font-size:var(--study-reader-font)!important}
    body.study-custom-line #app .question-card :is(.question,.option span,.explain,.translated-stem,.translated-option-text,.bilingual,.instant-correct,.english-term p){line-height:var(--study-reader-line)!important}
    body.study-display-session #app .question-card,body.study-display-session #instantFeedback,body.study-display-session #app>.main>aside{scroll-margin-top:var(--study-display-offset,120px)}
    @media(max-width:850px){body.study-custom-width.study-display-session:not(.study-focus) #app>.main{grid-template-columns:minmax(0,1fr)}}
    @media(max-width:450px){#studyDisplayControls{margin-bottom:10px}.study-display-bar{gap:6px}#studyDisplayControls button,#studyDisplayControls summary{padding:8px 10px;font-size:13px}#studyDisplayControls .study-reading-settings{gap:8px}#studyDisplayControls .study-reading-settings label{min-width:100px}body.study-focus .question-card{padding:16px 12px}}
    @media print{#studyDisplayControls{display:none!important}}
  `;
  document.head.append(css);
  const controls=document.createElement('section');
  controls.id='studyDisplayControls';
  controls.setAttribute('aria-label','演習の表示設定');
  controls.hidden=true;
  controls.innerHTML=`<div class="study-display-bar"><button id="studyDisplayToggle" type="button" aria-pressed="false">集中表示</button><button id="studyDisplayAside" type="button">問題一覧・提出</button><details id="studyReadingDetails"><summary>文字・行間</summary><div class="study-reading-settings"><label>文字サイズ<select id="studyReadingSize"><option value="0">標準</option><option value="18">大きめ · 18px</option><option value="20">大 · 20px</option><option value="22">特大 · 22px</option></select></label><label>行間<select id="studyReadingLine"><option value="0">標準</option><option value="1.85">ゆったり · 1.85</option><option value="2.05">広め · 2.05</option><option value="2.25">さらに広め · 2.25</option></select></label><label>本文の幅<select id="studyReadingWidth"><option value="0">標準</option><option value="760">狭め · 最大760px</option><option value="960">広め · 最大960px</option></select></label><button id="studyReadingReset" type="button">表示設定を標準に</button></div><p class="study-reading-caption">この端末に保存します。スマホでは画面幅に合わせます。集中表示は上の「集中表示を解除」で戻せます。</p><p id="studyReadingSaveStatus" class="study-reading-caption" role="status"></p></details></div>`;
  app.before(controls);
  const toggle=controls.querySelector('#studyDisplayToggle');
  const size=controls.querySelector('#studyReadingSize'),line=controls.querySelector('#studyReadingLine'),width=controls.querySelector('#studyReadingWidth');
  function apply(){
    const running=!!app.querySelector('.question-card');
    controls.hidden=!running;
    document.body.classList.toggle('study-display-session',running);
    document.body.classList.toggle('study-focus',running&&prefs.focus);
    document.body.classList.toggle('study-custom-size',running&&prefs.size!==0);
    document.body.classList.toggle('study-custom-line',running&&prefs.line!==0);
    document.body.classList.toggle('study-custom-width',running&&prefs.width!==0);
    document.body.style.setProperty('--study-reader-font',(prefs.size||17)+'px');
    document.body.style.setProperty('--study-reader-line',String(prefs.line||1.85));
    document.body.style.setProperty('--study-reader-width',(prefs.width||960)+'px');
    toggle.textContent=prefs.focus?'集中表示を解除':'集中表示';
    toggle.setAttribute('aria-pressed',String(prefs.focus));
    size.value=String(prefs.size);line.value=String(prefs.line);width.value=String(prefs.width);
  }
  function save(){
    const status=controls.querySelector('#studyReadingSaveStatus');
    try{localStorage.setItem(key,JSON.stringify(prefs));status.textContent='';}
    catch{status.textContent='表示設定を保存できませんでした。このページを開いている間は適用されます。';}
    apply();
  }
  toggle.onclick=()=>{prefs.focus=!prefs.focus;save();};
  size.onchange=()=>{prefs.size=Number(size.value);save();};
  line.onchange=()=>{prefs.line=Number(line.value);save();};
  width.onchange=()=>{prefs.width=Number(width.value);save();};
  controls.querySelector('#studyReadingReset').onclick=()=>{prefs={...defaults};save();};
  controls.querySelector('#studyDisplayAside').onclick=()=>{
    const aside=app.querySelector('.main>aside');
    if(aside){aside.setAttribute('tabindex','-1');aside.focus({preventScroll:true});aside.scrollIntoView({block:'start',behavior:'smooth'});}
  };
  // Only observe replacement of the app view. Timer ticks and answer-control events need no interception.
  const observer=new MutationObserver(apply);
  observer.observe(app,{childList:true});
  if(typeof ResizeObserver!=='undefined'){
    const sizeObserver=new ResizeObserver(()=>{document.body.style.setProperty('--study-display-offset',(Math.ceil(controls.getBoundingClientRect().height)+16)+'px');});
    sizeObserver.observe(controls);
  }
  window.addEventListener('storage',event=>{if(event.key===key){try{prefs=clean(JSON.parse(event.newValue||'null'));apply();}catch{}}});
  apply();
})();
