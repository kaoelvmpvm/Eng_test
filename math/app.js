'use strict';
const $=id=>document.getElementById(id), hide=(id,v=true)=>$(id).classList.toggle('hidden',v), text=(id,v)=>$(id).textContent=v;
const C=MathPractice,F=MathFormula,day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei'}).format(new Date());
const el=(tag,cls,t)=>{let n=document.createElement(tag);if(cls)n.className=cls;if(t!==undefined)n.textContent=t;return n};
const uuid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
let bank=[],role='student',token='',id='',syncReady=false,kind='',a=null,p=null,pending=[],baseRevision=0,inflight=null,active=null,variant=null,partOK=false,relationOK=false,scaffoldErrors={},waiting=false,busy=false,teacherAssignment=null,inputTarget='equation';
const apiURL=()=>window.ENG_API||localStorage.getItem('eng_api')||'';
const draftKey=()=>kind==='class'?'math:class:'+id+':'+a.version:'math:free:'+id;
function storeDraft(){if(!a||!p)return true;try{localStorage.setItem(draftKey(),JSON.stringify({a,p,pending,baseRevision,inflight,date:day()}));return true;}catch(e){return false;}}
function loadDraft(key){try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}}
async function api(action,params={}){
 if(!apiURL())throw Error('同步服務尚未設定');
 const r=await fetch(apiURL(),{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action,token,...params}),redirect:'follow'});
 let x;try{x=await r.json()}catch{throw Error('同步服務連線失敗。')}
 if(!x.ok)throw Error(x.error||'同步服務錯誤');
 if(action.startsWith('math')&&x.mathVersion!==1)throw Error('數學後端尚未部署，請老師更新 Apps Script。');
 return x;
}
async function guard(fn,err='studentError'){if(busy)return;busy=true;text(err,'');try{await fn()}catch(e){text(err,e.message||'操作失敗')}finally{busy=false;refreshSave()}}
const bankReady=fetch('bank.json').then(r=>{if(!r.ok)throw Error('題庫載入失敗');return r.json()}).then(q=>{bank=q;return q});
function fillCategories(id){for(const [k,t]of Object.entries(C.labels)){const label=el('label');const c=el('input');c.type='checkbox';c.value=k;c.checked=true;label.append(c,document.createTextNode(t));$(id).append(label);}}
fillCategories('freeCategories');fillCategories('teacherCategories');text('today',day());
const selected=id=>[...$(id).querySelectorAll('input:checked')].map(x=>x.value);
function setRole(r){role=r;$('studentTab').classList.toggle('active',r==='student');$('teacherTab').classList.toggle('active',r==='teacher');text('loginLabel',r==='student'?'座號':'教師密碼');$('loginInput').type=r==='teacher'?'password':'text';$('loginInput').inputMode=r==='teacher'?'text':'numeric';$('loginInput').placeholder=r==='teacher'?'輸入教師密碼':'81501～81532';$('loginInput').value='';text('loginError','');}
$('studentTab').onclick=()=>setRole('student');$('teacherTab').onclick=()=>setRole('teacher');
function enterStudent(){hide('login');hide('student',false);hide('logout',false);text('who',id==='guest'?'自主練習':'座號 '+id);hide('reload',!syncReady);hide('save',!syncReady);hide('free',false);}
$('loginForm').onsubmit=e=>{e.preventDefault();guard(async()=>{
 await bankReady;const value=$('loginInput').value.trim();
 if(role==='student'&&!/^815(0[1-9]|[12][0-9]|3[0-2])$/.test(value))throw Error('座號必須為 81501～81532。');
 $('loginSubmit').disabled=true;
 try{
 const r=await api(role==='teacher'?'teacherLogin':'studentLogin',role==='teacher'?{password:value}:{id:value});token=r.token;id=role==='teacher'?'teacher':value;
 try{await api('mathPing');syncReady=true;}catch(e){
  if(role==='teacher')throw Error('數學後端未開啟：請先依 GitHub README 更新 Apps Script 部署。原英語功能不受影響。');
  syncReady=false;enterStudent();text('syncStatus','數學同步尚未部署，目前為本機自主練習。');resumeFree();return;
 }
 if(role==='teacher'){await dashboard();hide('login');hide('teacher',false);hide('logout',false);}else{enterStudent();try{await today();}catch(e){a=p=null;showHome();text('studentError',e.message);}}
 }finally{$('loginSubmit').disabled=false;$('loginInput').value='';}
 },'loginError')};
$('guest').onclick=()=>guard(async()=>{await bankReady;token='';id='guest';role='student';syncReady=false;enterStudent();resumeFree();},'loginError');
$('logout').onclick=()=>{if(busy)return;if(kind==='class'&&pending.length&&!confirm('尚有未同步作答，已嘗試存於本機。確定登出？'))return;token='';id='';syncReady=false;kind='';a=p=active=null;pending=[];inflight=null;hide('student');hide('teacher');hide('logout');hide('quiz');hide('login',false);setRole('student');};
function metrics(root,rows){$(root).replaceChildren();for(const [label,val]of rows){const m=el('div','metric');m.append(el('span','',label),el('b','',val));$(root).append(m)}}
function refreshSave(){hide('save',kind!=='class'||!syncReady);$('save').disabled=busy||!pending.length||kind!=='class';text('syncStatus',kind==='class'?pending.length?'有 '+pending.length+' 次作答待同步':'班級任務進度已同步':syncReady?'自主練習・僅本機資料':'本機自主練習・不計入班級任務');}
function showHome(){active=null;waiting=false;hide('quiz');hide('freeSetup');hide('home',false);refreshSave();
 if(!a){text('homeTitle',syncReady?'尚無今日數學任務':'開始自主練習');text('homeText',syncReady?'等老師發布後可按重新載入，或先自主練習。':'先選擇知識節點，開始練習。');$('start').disabled=true;hide('start');$('homeBar').style.width='0%';metrics('homeMetrics',[]);return;}
 hide('start',false);const s=C.summary(a,p);text('taskTitle',kind==='class'?'今日數學任務':'自主練習');text('homeTitle',s.complete===s.total?'任務完成':'你的練習進度');text('homeText',s.complete===s.total?'所有題目已達標。'+(kind==='class'&&pending.length?' 請保存進度。':''):'答錯會安排同概念補救，完成驗證才算過關。');$('homeBar').style.width=100*s.complete/s.total+'%';metrics('homeMetrics',[['任務達標',s.complete+'/'+s.total],['首次正確',s.correct+'/'+s.attempted],['練習模式',C.modes[a.mode]]]);$('start').disabled=s.complete===s.total;text('start',s.attempted?'繼續練習':'開始練習');}
function resumeFree(){kind='free';const d=loadDraft('math:free:'+id);a=d?.date===day()?d.a:null;p=a?d.p:null;pending=[];inflight=null;baseRevision=0;showHome();}
function replayLocal(events){for(const e of events)C.apply(a,p,bank,e);}
async function today(){const x=await api('mathToday');kind='class';a=x.assignment;p=x.state;pending=[];inflight=null;baseRevision=p?.revision||0;
 if(a){const d=loadDraft(draftKey());if(d?.pending?.length){if(d.inflight&&p.lastBatch===d.inflight.id){pending=d.pending.slice(d.inflight.length);}else if(d.baseRevision===p.revision){pending=d.pending;inflight=d.inflight;}else{throw Error('其他裝置已更新任務。原本機紀錄保留，請登出後聯絡教師。');}
 try{replayLocal(pending)}catch(e){throw Error('本機作答與雲端進度不一致，請聯絡教師。')}storeDraft();}}
 showHome();}
$('reload').onclick=()=>guard(async()=>{if(kind==='class'&&pending.length)await save();await today();});
$('save').onclick=()=>guard(save);
async function save(){
 if(kind!=='class'||!pending.length)return;
 while(pending.length){
  if(!inflight)inflight={id:uuid(),length:Math.min(pending.length,100)};
  storeDraft();const x=await api('mathSave',{version:a.version,revision:baseRevision,batchId:inflight.id,events:pending.slice(0,inflight.length)});
  pending=pending.slice(inflight.length);inflight=null;p=x.state;baseRevision=p.revision;replayLocal(pending);storeDraft();
 }refreshSave();
}
$('free').onclick=()=>{if(busy)return;if(kind==='class'&&pending.length){text('studentError','請先保存班級任務，再切換自主練習。');return;}hide('home');hide('quiz');hide('freeSetup',false);};
$('freeCancel').onclick=showHome;
$('freeStart').onclick=()=>guard(async()=>{await bankReady;kind='free';a=C.assignment(bank,selected('freeCategories'),Number($('freeCount').value),$('freeMode').value,Number($('freeDifficulty').value),uuid(),day());p=C.initial(a);pending=[];inflight=null;baseRevision=0;storeDraft();renderQuiz();});
$('start').onclick=()=>{if(a&&p&&!busy)renderQuiz()};
$('leave').onclick=()=>{if(!busy)showHome()};
function qCurrent(){return bank.find(q=>q.id===active.id);}
function vCurrent(){return [qCurrent(),...qCurrent().alternatives][variant];}
const rels={K01:'數量的和、差、積或平方關係',K02:'連續數字的關係與指定的運算',K03:'平方、倍數與差額關係',K04:'年份或年齡的前後變化',K05:'長寬、高與面積的關係',K06:'原面積與改變後面積的關係',K07:'全體與扣除道路／地毯的面積關係',K08:'直角三角形兩股平方和等於斜邊平方',K09:'單位金額乘以數量的關係',K10:'價格變動後的單價、數量與總價',K11:'總量、分配人數與平均量的關係',K12:'十位乘10加個位的位值關係',K13:'兩兩配對，避免重複計算',K14:'每天工作量乘天數的累積關係'};
function opt(v,t){let o=el('option','',t);o.value=v;return o;}
function renderQuiz(){
 if(!a||!p)return;active=C.current(a,p);if(!active){showHome();return}
 waiting=false;variant=null;partOK=false;relationOK=false;scaffoldErrors={};inputTarget='equation';
 const q=qCurrent(),guided=active.mode==='guided',assisted=guided||active.mode==='half';
 hide('quiz',false);hide('home');hide('freeSetup');hide('next');hide('hint');hide('showHint',!assisted);text('quizFeedback','');text('variantError','');text('partFeedback','');text('relationFeedback','');$('equation').value='';$('part').value='';$('submit').disabled=false;$('equation').disabled=false;$('variant').disabled=false;$('part').disabled=false;$('relation').disabled=false;
 text('modeBadge',C.modes[active.mode]);text('categoryBadge',C.labels[q.category]);text('stem',q.prompt);const s=C.summary(a,p);text('quizProgress','任務 '+(active.i+1)+' / '+s.total+(active.attempt?'・補救第 '+active.attempt+' 次':''));$('quizBar').style.width=(s.complete/s.total*100)+'%';
 $('variant').replaceChildren(opt('','選擇未知數設定'));
 for(const [i,v] of [q,...q.alternatives].entries())$('variant').append(opt(String(i),v.setting));
 if(guided)$('variant').append(opt('bad','設題目中已知的結果為 x'));
 hide('partWrap',true);hide('relationWrap',true);
 // Use the default definition when the learner has only one supported choice, except guided identification.
 if(!guided&&q.alternatives.length===0){$('variant').value='0';chooseVariant();}
 $('relation').replaceChildren(opt('','選擇你要使用的數量關係'));
 let choices=[[q.category,rels[q.category]],...Object.keys(rels).filter(k=>k!==q.category).sort(()=>Math.random()-.5).slice(0,2).map(k=>[k,rels[k]])].sort(()=>Math.random()-.5);
 choices.forEach(([k,t])=>$('relation').append(opt(k,t)));
 refreshSave();
}
function chooseVariant(){const v=$('variant').value;partOK=false;relationOK=false;variant=null;$('part').value='';$('relation').value='';text('partFeedback','');text('relationFeedback','');text('variantError','');hide('hint');hide('partWrap');hide('relationWrap');
 if(v==='')return;
 if(v==='bad'){scaffoldErrors.E01=(scaffoldErrors.E01||0)+1;text('variantError','這是已知量，不適合當成待求的未知數。');return;}
 variant=Number(v);const part=vCurrent().parts?.[0];const assisted=['guided','half'].includes(active.mode);hide('partWrap',!assisted||!part);if(assisted&&part)text('partLabel','用 x 表示：'+part[0]);else partOK=true;hide('relationWrap',active.mode!=='guided');relationOK=active.mode!=='guided';
}
$('variant').onchange=chooseVariant;
$('part').oninput=()=>{partOK=false;text('partFeedback','')};
$('checkPart').onclick=()=>{if(waiting||variant===null)return;const r=F.expression($('part').value,vCurrent().parts[0][1]);partOK=r.ok;text('partFeedback',r.ok?'正確！':r.message);$('partFeedback').className=r.ok?'ok':'wrong';if(!r.ok&&!r.invalid)scaffoldErrors.E02=(scaffoldErrors.E02||0)+1;};
$('partHelp').onclick=()=>{if(variant===null)return;text('partFeedback','先找出題目所述的增減、倍數或公式。參考表示：'+vCurrent().parts[0][1]);$('partFeedback').className='muted';};
$('relation').onchange=()=>{if(waiting||variant===null)return;relationOK=$('relation').value===qCurrent().category;text('relationFeedback',relationOK?'正確！'+(variant===0?qCurrent().hint:'請用你選擇的未知數表示相關數量。'):'再想想題目給了什麼數量關係。');$('relationFeedback').className=relationOK?'ok':'wrong';if(!relationOK&&$('relation').value)scaffoldErrors.E06=(scaffoldErrors.E06||0)+1;};
$('showHint').onclick=()=>{if(waiting||!active||!['guided','half'].includes(active.mode))return;hide('hint',false);text('hint',variant===0?qCurrent().hint:'將你選定的未知數代入原有數量關係，注意加減、倍數與面積。');};
for(const k of ['7','8','9','(',')','^','4','5','6','+','-','x²','1','2','3','×','÷','x','0','.','=','⌫','清除','^2']){
 const b=el('button','',k);b.type='button';b.addEventListener('pointerdown',e=>e.preventDefault());b.onclick=()=>{const t=$(inputTarget);if(t.disabled||waiting||t=== $('part')&&$('partWrap').classList.contains('hidden'))return;const start=t.selectionStart??t.value.length,end=t.selectionEnd??start;
 let next=k==='x²'?'x^2':k;
 if(k==='清除'){t.value='';t.setSelectionRange(0,0);}else if(k==='⌫'){const left=start===end?Math.max(0,start-1):start;t.setRangeText('',left,end,'end');}else t.setRangeText(next,start,end,'end');t.focus();t.dispatchEvent(new Event('input'));};$('keys').append(b);
}
['part','equation'].forEach(k=>$(k).onfocus=()=>{inputTarget=k});
$('equation').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('submit').click();}};
$('part').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('checkPart').click();}};
$('submit').onclick=()=>{
 if(waiting||busy||!active)return;text('quizFeedback','');
 if(variant===null){text('quizFeedback','請先設定未知數。');$('quizFeedback').className='wrong';return;}
 if(!partOK||!relationOK){text('quizFeedback','請先完成上方引導步驟。');$('quizFeedback').className='wrong';return;}
 try{const v=vCurrent(),formula=$('equation').value.trim(),verdict=F.equation(formula,v.equation);
 if(verdict.invalid){text('quizFeedback',verdict.message);$('quizFeedback').className='wrong';return;}
 const event={id:active.id,i:active.i,attempt:active.attempt,variant,formula,scaffoldErrors};
 const result=C.apply(a,p,bank,event);if(kind==='class')pending.push(event);
 const stored=storeDraft();
 waiting=true;$('submit').disabled=true;$('equation').disabled=true;$('variant').disabled=true;$('part').disabled=true;$('relation').disabled=true;
 hide('next',false);text('next',C.current(a,p)?'下一題':'查看結果');
 text('quizFeedback',result.ok?'列式正確！':('列式未通過。\n'+(verdict.message||'請檢查數量關係。')+'\n參考列式：'+v.equation+'\n接著練習另一道同概念題目。'));
 $('quizFeedback').className=result.ok?'ok':'wrong';
 text('studentError',stored?'':'裝置儲存空間不足，請立即保存班級進度。');refreshSave();
 }catch(e){text('studentError',e.message);}
};
$('next').onclick=()=>guard(async()=>{if(!waiting)return;waiting=false;if(C.current(a,p))renderQuiz();else{showHome();if(kind==='class'&&pending.length)await save();refreshSave();}});
const ERROR_NAMES={E01:'未知數設定',E02:'代數式轉換',E06:'等量關係選擇',E08:'完整列式未通過（原因待診斷）'};
$('selectAll').onclick=()=>[...$('teacherCategories').querySelectorAll('input')].forEach(c=>c.checked=true);
$('selectNone').onclick=()=>[...$('teacherCategories').querySelectorAll('input')].forEach(c=>c.checked=false);
$('publish').onclick=()=>guard(async()=>{if(teacherAssignment&&!confirm('重新派發只會重設今日數學任務，確定？'))return;const x=await api('mathPublish',{categories:selected('teacherCategories'),count:Number($('teacherCount').value),difficulty:Number($('teacherDifficulty').value),mode:$('teacherMode').value});text('teacherMessage','已發布 '+x.assignment.slots.length+' 題數學任務。');await dashboard();},'teacherMessage');
$('refresh').onclick=()=>guard(dashboard,'teacherMessage');
for(const [button,action,msg] of [['clearMath','mathClear','確定清空今日數學進度？'],['cancelMath','mathCancel','確定取消今日數學任務？']])$(button).onclick=()=>guard(async()=>{if(!teacherAssignment||!confirm(msg))return;await api(action,{version:teacherAssignment.version});await dashboard();text('teacherMessage','已完成。原英語任務未變更。');},'teacherMessage');
async function dashboard(){const x=await api('mathDashboard');teacherAssignment=x.assignment;const students=x.students;
 text('assignmentInfo',teacherAssignment?teacherAssignment.date+'｜'+teacherAssignment.slots.length+' 題｜'+C.modes[teacherAssignment.mode]:'尚無今日數學任務');
 $('clearMath').disabled=$('cancelMath').disabled=!teacherAssignment;const done=students.filter(s=>s.status==='green').length,attempted=students.reduce((n,s)=>n+s.attempted,0),correct=students.reduce((n,s)=>n+s.correct,0);
 metrics('teacherMetrics',[['完成學生',done+'/'+students.length],['首次列式正確率',attempted?Math.round(correct/attempted*100)+'%':'—'],['已開始學生',students.filter(s=>s.attempted).length]]);
 $('seats').replaceChildren();hide('seatDetail');
 const totals={},errors={};
 for(const s of students){const b=el('button','seat '+s.status,s.id.slice(-2));b.append(el('small','',s.total?s.complete+'/'+s.total:'未開始'));b.onclick=()=>{hide('seatDetail',false);text('seatDetail','座號 '+s.id+'｜首次正確 '+s.correct+'/'+s.attempted+'｜達標 '+s.complete+'/'+s.total+'\n'+Object.entries(s.counts||{}).map(([k,n])=>C.labels[k]+'：'+n.correct+'/'+n.attempted+' 首次正確，'+n.complete+'/'+n.total+' 達標').join('\n')+'\n'+Object.entries(s.errors||{}).map(([k,n])=>(ERROR_NAMES[k]||k)+'：'+n+' 次').join('、'));};$('seats').append(b);
 for(const [k,v]of Object.entries(s.counts||{})){const n=totals[k]||(totals[k]={correct:0,attempted:0});n.correct+=v.correct;n.attempted+=v.attempted;}
 for(const [k,v]of Object.entries(s.errors||{}))errors[k]=(errors[k]||0)+v;}
 $('knowledge').replaceChildren();for(const [k,v]of Object.entries(totals)){const row=el('div','knowledge-row');row.append(el('span','',C.labels[k]));const bar=el('div','bar'),i=el('i');i.style.width=(v.attempted?100*v.correct/v.attempted:0)+'%';bar.append(i);row.append(bar,el('span','',v.attempted?v.correct+'/'+v.attempted+'・'+Math.round(100*v.correct/v.attempted)+'%':'尚無作答'));$('knowledge').append(row)}
 if(!Object.keys(totals).length)$('knowledge').append(el('p','muted','尚無可分析的作答。'));
 $('errors').replaceChildren();for(const [k,n]of Object.entries(errors).sort((a,b)=>b[1]-a[1]))$('errors').append(el('p','',(ERROR_NAMES[k]||k)+'：'+n+' 次'));if(!Object.keys(errors).length)$('errors').append(el('p','muted','尚無補救紀錄。'));
}
