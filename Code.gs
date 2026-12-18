// Google Apps Script backend. Set TEACHER_PASSWORD in Script Properties; deploy as a Web App.
const GRAMMAR_URL='https://raw.githubusercontent.com/kaoelvmpvm/Eng_test/main/grammar.json';
const GRAMMAR_CATEGORIES=['transport','directions','leisure','future','cost','extension'];
const BANK_URL='https://raw.githubusercontent.com/kaoelvmpvm/Eng_test/main/bank.json';
const P=()=>PropertiesService.getScriptProperties();
const date=()=>Utilities.formatDate(new Date(),'Asia/Taipei','yyyy-MM-dd');
const out=x=>ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);
const seat=id=>/^815(0[1-9]|[12][0-9]|3[0-2])$/.test(id);
const get=(k,d)=>{const v=P().getProperty(k);return v?JSON.parse(v):d;};
const put=(k,v)=>P().setProperty(k,JSON.stringify(v));
const norm=s=>String(s).toLowerCase().replace(/[.’]/g,x=>x==='’'?"'":'').trim();
function bank(includeGrammar=false){const r=UrlFetchApp.fetch(BANK_URL,{muteHttpExceptions:true});if(r.getResponseCode()!==200)throw Error('題庫讀取失敗');const b=JSON.parse(r.getContentText());if(includeGrammar){const g=UrlFetchApp.fetch(GRAMMAR_URL,{muteHttpExceptions:true});if(g.getResponseCode()!==200)throw Error('文法題庫讀取失敗');b.questions.push(...JSON.parse(g.getContentText()).map(q=>({...q,grammar:true})));}return b;}
function session(role,id){const token=Utilities.getUuid()+Utilities.getUuid();CacheService.getScriptCache().put('session:'+token,JSON.stringify({role,id}),21600);return token;}
function auth(token){const s=CacheService.getScriptCache().get('session:'+String(token||''));if(!s)throw Error('登入已逾時，請重新登入');return JSON.parse(s);}
function shuffle(a){a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a;}
function assignment(){const a=get('assignment',null);return a&&a.date===date()?a:null;}
function state(a,id){const p=get('student:'+id,null);return p&&p.version===a.version?p:{version:a.version,first:{},wrong:[],done:false};}
function summary(a,p){const n=a.ids.length,answered=Object.keys(p.first).length;return {total:n,answered,wrong:p.wrong.length,status:answered<n?'red':p.wrong.length?'yellow':'green'};}
function checkRanges(r){if(!Array.isArray(r)||!r.length||r.length>2)throw Error('請選擇範圍');return r.map(x=>{const u=Number(x.u),start=Number(x.start),end=Number(x.end);if(![5,6].includes(u)||!Number.isInteger(start)||!Number.isInteger(end)||start<1||end>45||start>end)throw Error('範圍不正確');return {u,start,end};});}
const contains=(r,u,n)=>r.some(x=>x.u===u&&n>=x.start&&n<=x.end);
function createAssignment(x){const grammar=x.action==='publishPractice'?x.grammarCategories:[];if(!Array.isArray(grammar)||grammar.some(g=>!GRAMMAR_CATEGORIES.includes(g)))throw Error('文法範圍不正確');const vocabulary=x.action!=='publishPractice'||x.vocabulary===true;if(!vocabulary&&!grammar.length)throw Error('請選擇出題範圍');const b=bank(!!grammar.length),ranges=vocabulary?checkRanges(x.ranges):[],optionRanges=vocabulary?checkRanges(x.optionRanges):[],pool=b.words.filter(w=>contains(optionRanges,w.u,w.n));if(vocabulary&&new Set(pool.map(w=>norm(w.word))).size<4)throw Error('選項範圍至少需四個不同單字');let qs=vocabulary?b.questions.filter(q=>!q.grammar&&(x.special||!q.special)&&(x.source==='base'?Number(q.id.slice(1))<=90:x.source==='extra'?Number(q.id.slice(1))>90:true)&&q.refs.some(([u,n])=>contains(ranges,u,n))):[];const count=Number(x.perWord)||0;if(count){const chosen=new Set();for(const w of b.words.filter(w=>contains(ranges,w.u,w.n)))shuffle(qs.filter(q=>q.refs.some(([u,n])=>u===w.u&&n===w.n))).slice(0,Math.min(3,count)).forEach(q=>chosen.add(q.id));qs=qs.filter(q=>chosen.has(q.id));}
if(grammar.length)qs.push(...b.questions.filter(q=>q.grammar&&grammar.includes(q.category)));if(!qs.length)throw Error('選定範圍沒有題目');const a={date:date(),version:Utilities.getUuid(),ids:qs.map(q=>q.id),ranges,optionRanges,grammarCategories:grammar,grammarHint:!!x.grammarHint,vocabulary,mode:x.mode==='hint'?'hint':'en',showCN:!!x.showCN,sentenceCN:!!x.sentenceCN,shuffle:!!x.shuffle};if(a.shuffle)a.ids=shuffle(a.ids);put('assignment',a);return a;}
function next(a,p,b){const initial=a.ids.find(id=>!(id in p.first));const id=initial||p.wrong[0];if(!id)return null;const q=b.questions.find(q=>q.id===id);if(!q)throw Error('題庫已變更，請教師重新安排');return {...questionPayload(q,a,b),phase:initial?'initial':'retry'};}
function questionPayload(q,a,b){return {id:q.id,en:q.grammar?q.en:q[a.mode]||q.en,cn:a.sentenceCN?q.cn:'',image:q.image||null,grammar:!!q.grammar,category:q.category||'',grammarHint:q.grammar&&a.grammarHint?q.grammarHint:'',marks:q.grammar&&a.grammarHint?q.marks:[],options:makeOptions(q,a,b)};}
function makeOptions(q,a,b){ // reproducible for the same assignment and question
 const seed=(a.optionSeed||a.version)+q.id;let h=2166136261;for(const c of seed){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}
 function random(){h^=h<<13;h^=h>>>17;h^=h<<5;return (h>>>0)/4294967296;}
 function sh(v){v=[...v];for(let i=v.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[v[i],v[j]]=[v[j],v[i]]}return v;}
 let opts;
 if(q.grammar)opts=q.original.map((word,i)=>({word,zh:'',correct:i===q.correctIndex}));
 else if(q.special)opts=q.original.map((word,i)=>({word,zh:q.originalCN[i]||'',correct:i===q.correctIndex}));
 else{const seen=new Set([norm(q.word),norm(q.answer)]),c=[];const pool=b.words.filter(w=>contains(a.optionRanges,w.u,w.n));if(q.original)for(const v of sh(q.original.filter((_,i)=>i!==q.correctIndex))){const d=pool.find(w=>[norm(w.word),norm(w.answer),norm(w.word)+'s',norm(w.word)+'es',norm(w.word).replace(/^go /,'')].includes(norm(v)));if(d&&!seen.has(norm(v))&&!seen.has(norm(d.word))){seen.add(norm(v));seen.add(norm(d.word));c.push({word:v,zh:d.zh,correct:false});}}
 for(const w of sh(pool))if(!seen.has(norm(w.word))){seen.add(norm(w.word));c.push({word:w.word,zh:w.zh,correct:false});}
 if(c.length<3)throw Error('選項池不足');opts=[{word:q.answer,zh:q.zh,correct:true},...c.slice(0,3)];}
 return sh(opts).map((o,i)=>({id:String(i),word:o.word,zh:a.showCN?o.zh:'',correct:o.correct}));
}
function payload(a,p,b){const q=next(a,p,b);if(q)q.options=q.options.map(({id,word,zh})=>({id,word,zh}));return {assignment:{date:a.date,version:a.version,total:a.ids.length},progress:summary(a,p),question:q};}
function batchPayload(a,p,b){
 const questions=a.ids.map(id=>{const q=b.questions.find(q=>q.id===id);if(!q)throw Error('題庫已變更，請教師重新安排');return questionPayload(q,a,b);});
 return {assignment:{date:a.date,version:a.version,total:a.ids.length},progress:summary(a,p),state:{first:p.first,wrong:p.wrong,revision:p.revision||0,lastBatch:p.lastBatch||''},questions};
}
function applyBatch(a,p,events,b){
 if(!Array.isArray(events)||!events.length||events.length>2000)throw Error('保存資料格式錯誤');
 for(const event of events){
  const q=next(a,p,b);if(!q||q.id!==event.questionId||q.phase!==event.phase)throw Error('作答順序已變更，請重新登入');
  const o=q.options.find(o=>o.id===String(event.option));if(!o)throw Error('無效選項');
  if(q.phase==='initial'){p.first[q.id]=o.correct?1:0;if(!o.correct)p.wrong.push(q.id);}
  else{p.wrong=p.wrong.filter(id=>id!==q.id);if(!o.correct)p.wrong.push(q.id);}
 }
 p.done=summary(a,p).status==='green';return p;
}
function doGet(){return out({ok:true,service:'Eng_test',date:date()});}
function doPost(e){let lock;try{const x=JSON.parse(e.postData.contents||'{}'),action=x.action;
 if(action==='teacherLogin'){const password=P().getProperty('TEACHER_PASSWORD');if(!password)throw Error('教師密碼尚未設定');if(x.password!==password)throw Error('密碼錯誤');return out({ok:true,token:session('teacher','teacher')});}
 if(action==='studentLogin'){const id=String(x.id||'');if(!seat(id))throw Error('請輸入 81501～81532');return out({ok:true,token:session('student',id)});}
 const s=auth(x.token);
 if(String(action||'').startsWith('math'))return mathRoute(x,s);
 if(['publish','publishPractice','dashboard','clearProgress','clearTask'].includes(action)){if(s.role!=='teacher')throw Error('沒有教師權限');
 if(action==='publish'||action==='publishPractice'){lock=LockService.getScriptLock();lock.waitLock(15000);const a=createAssignment(x);return out({ok:true,assignment:a});}
 if(action==='clearProgress'||action==='clearTask'){
 lock=LockService.getScriptLock();lock.waitLock(15000);
 const a=assignment();if(!a)throw Error('今日尚無任務');
 if(x.version!==a.version)throw Error('今日任務已變更，請重新整理後再操作');
 if(action==='clearTask') P().deleteProperty('assignment');
 else {a.optionSeed=a.optionSeed||a.version;a.version=Utilities.getUuid();put('assignment',a);}
 for(let i=1;i<=32;i++)P().deleteProperty('student:815'+String(i).padStart(2,'0'));
 return out({ok:true,assignment:action==='clearTask'?null:a});
 }
 const a=assignment();return out({ok:true,assignment:a,students:Array.from({length:32},(_,i)=>{const id='815'+String(i+1).padStart(2,'0');return {id,...(a?summary(a,state(a,id)):{status:'red',answered:0,total:0,wrong:0})};})});}
 if(s.role!=='student')throw Error('學生操作需要學生登入');
 const a=assignment();if(!a)return out({ok:true,assignment:null});const b=bank(!!(a.grammarCategories&&a.grammarCategories.length));
 if(action==='today')return out({ok:true,...payload(a,state(a,s.id),b)});
 if(action==='todayBatch')return out({ok:true,...batchPayload(a,state(a,s.id),b)});
 if(action==='saveBatch'){
  lock=LockService.getScriptLock();lock.waitLock(15000);
  const current=assignment();if(!current||current.version!==a.version||x.version!==a.version)throw Error('今日進度已更新，請重新登入');
  const p=state(a,s.id);
  if(typeof x.batchId!=='string'||!x.batchId||x.batchId.length>100)throw Error('保存識別無效');
  if(p.lastBatch===x.batchId)return out({ok:true,version:a.version,progress:summary(a,p),state:{first:p.first,wrong:p.wrong,revision:p.revision||0,lastBatch:p.lastBatch}});
  if((p.revision||0)!==x.revision)throw Error('其他裝置已保存新進度，請重新登入');
  applyBatch(a,p,x.events,b);p.revision=(p.revision||0)+1;p.lastBatch=x.batchId;put('student:'+s.id,p);
  return out({ok:true,version:a.version,progress:summary(a,p),state:{first:p.first,wrong:p.wrong,revision:p.revision,lastBatch:p.lastBatch}});
 }
 if(action==='answer'){lock=LockService.getScriptLock();lock.waitLock(15000);const current=assignment();if(!current||current.version!==a.version||x.version!==a.version)throw Error('今日進度已更新，請重新開始');const p=state(a,s.id);const q=next(a,p,b);if(!q||q.id!==x.questionId||q.phase!==x.phase)throw Error('目前題目已變更，請重新整理');const selected=q.options.find(o=>o.id===String(x.option));if(!selected)throw Error('無效選項');if(q.phase==='initial'){p.first[q.id]=selected.correct?1:0;if(!selected.correct)p.wrong.push(q.id);}else{p.wrong=p.wrong.filter(id=>id!==q.id);if(!selected.correct)p.wrong.push(q.id);}
 p.done=summary(a,p).status==='green';p.revision=(p.revision||0)+1;p.lastBatch='';put('student:'+s.id,p);return out({ok:true,correct:selected.correct,correctWord:q.options.find(o=>o.correct).word,...payload(a,p,b)});}
 throw Error('不支援的操作');
 }catch(err){return out({ok:false,error:String(err.message||err)});}finally{if(lock)lock.releaseLock();}}


