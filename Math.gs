/* Restricted arithmetic parser: no eval, functions or arbitrary identifiers.
   Polynomials/rational functions, with conservative equation equivalence. */
var MathFormula = (function(){
  const EPS=1e-8, MAX=16;
  const trim=p=>{p=p.slice();while(p.length>1&&Math.abs(p[p.length-1])<EPS)p.pop();return p.map(x=>Math.abs(x)<EPS?0:x);};
  const zero=p=>trim(p).length===1&&Math.abs(p[0])<EPS;
  const add=(a,b,sign=1)=>trim(Array.from({length:Math.max(a.length,b.length)},(_,i)=>(a[i]||0)+sign*(b[i]||0)));
  function mul(a,b){if(a.length+b.length-2>MAX)throw Error('次數過高');const c=Array(a.length+b.length-1).fill(0);for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++)c[i+j]+=a[i]*b[j];if(c.some(v=>!Number.isFinite(v)||Math.abs(v)>1e20))throw Error('數值過大');return trim(c);}
  function same(a,b){a=trim(a);b=trim(b);return a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<=EPS*Math.max(1,Math.abs(v),Math.abs(b[i])));}
  function proportional(a,b){a=trim(a);b=trim(b);if(zero(a)||zero(b)||a.length!==b.length)return false;return same(a.map(v=>v/a[a.length-1]),b.map(v=>v/b[b.length-1]));}
  function clean(r){if(zero(r.d))throw Error('分母不可為 0');if(r.d.length===1){r.n=trim(r.n.map(v=>v/r.d[0]));r.d=[1];}return r;}
  const rat=(n,d=[1],poles=[])=>clean({n,d,poles});
  const combine=(a,b,op)=>{const poles=a.poles.concat(b.poles);if(op==='+')return rat(add(mul(a.n,b.d),mul(b.n,a.d)),mul(a.d,b.d),poles);if(op==='-')return rat(add(mul(a.n,b.d),mul(b.n,a.d),-1),mul(a.d,b.d),poles);if(op==='*')return rat(mul(a.n,b.n),mul(a.d,b.d),poles);if(zero(b.n))throw Error('除以 0');return rat(mul(a.n,b.d),mul(a.d,b.n),poles.concat([b.n]));};
  function norm(input){return String(input).normalize('NFKC').replace(/²/g,'^2').replace(/³/g,'^3').replace(/[×·]/g,'*').replace(/[÷]/g,'/').replace(/[−–]/g,'-').replace(/[\[\{]/g,'(').replace(/[\]\}]/g,')').replace(/\s+/g,'').replace(/X/g,'x');}
  // superscripts must be expanded before NFKC
  function tokenize(s){s=norm(String(s).replace(/²/g,'^2').replace(/³/g,'^3'));if(!s||s.length>240)throw Error('請輸入合理長度的代數式');const a=s.match(/(?:\d*\.\d+|\d+\.?\d*|x|[+\-*/^()])/g)||[];if(a.join('')!==s||a.length>160)throw Error('僅支援數字、x、四則運算、次方及括號');const b=[];for(const t of a){const prev=b[b.length-1];if(prev&&(/^\d|^\./.test(prev)||prev==='x'||prev===')')&&(t==='x'||t==='('||((prev==='x'||prev===')')&&/^\d/.test(t))))b.push('*');b.push(t);}return b;}
  function parse(s){const a=tokenize(s);let i=0;const take=t=>a[i]===t?(i++,true):false;
    function atom(){if(take('(')){const r=expr();if(!take(')'))throw Error('括號未配對');return r;}const t=a[i++];if(t==='x')return rat([0,1]);if(t&&/^\d|^\./.test(t))return rat([Number(t)]);throw Error('代數式不完整');}
    function power(){let r=atom();if(take('^')){const n=a[i++];if(!/^\d+$/.test(n||'')||+n>6)throw Error('次方限 0～6 的整數');let z=rat([1]);for(let k=0;k<+n;k++)z=combine(z,r,'*');r=z;}return r;}
    function unary(){if(take('+'))return unary();if(take('-'))return combine(rat([-1]),unary(),'*');return power();}
    function term(){let r=unary();while(a[i]==='*'||a[i]==='/'){const op=a[i++];r=combine(r,unary(),op);}return r;}
    function expr(){let r=term();while(a[i]==='+'||a[i]==='-'){const op=a[i++];r=combine(r,term(),op);}return r;}
    const r=expr();if(i!==a.length)throw Error('代數式格式不正確');return r;}
  function divExact(a,b){a=trim(a);b=trim(b);if(zero(b))return false;while(a.length>=b.length&&!zero(a)){const d=a.length-b.length,coef=a[a.length-1]/b[b.length-1],v=Array(d).fill(0).concat(b.map(x=>x*coef));a=add(a,v,-1);}return zero(a);}
  function domainAllowed(user,ref){let common=[1];for(const p of ref.poles)if(p.length>1)common=mul(common,p);for(const p of user.poles){if(p.length===1)continue;let pool=common;for(let i=0;i<3;i++){if(divExact(pool,p))break;if(i===2)return false;pool=mul(pool,common);}}return true;}
  function difference(s){const p=String(s).normalize('NFKC').split('=');if(p.length!==2||!p[0]||!p[1])throw Error('請輸入含有一個等號的完整方程式'); // preserve superscripts from original
    const original=String(s).replace(/＝/g,'=').split('=');
    return combine(parse(original[0]),parse(original[1]),'-');}
  function equation(input,expected){try{const u=difference(input),r=difference(expected);if(!domainAllowed(u,r))return {ok:false,message:'分母引入額外的限制，請保留原題的定義域。'};const simplify=(v)=>{let n=v.n;for(const p of v.poles){if(p.length<2)continue;while(!zero(n)&&n.length>=p.length&&divExact(n,p)){let a=n.slice(),q=Array(a.length-p.length+1).fill(0);while(a.length>=p.length&&!zero(a)){let d=a.length-p.length,coef=a[a.length-1]/p[p.length-1];q[d]=coef;a=add(a,Array(d).fill(0).concat(p.map(x=>x*coef)),-1);}n=trim(q);}}return n;};
    // Numerators can differ by nonzero factors already excluded by the reference domain.
    u.poles=u.poles.concat(r.poles);r.poles=r.poles.concat(u.poles);
    return {ok:proportional(simplify(u),simplify(r)),message:'檢查等號兩側的數量關係。'};
  }catch(e){return {ok:false,invalid:true,message:e.message};}}
  function expression(input,expected){try{const u=parse(input),r=parse(expected);return {ok:domainAllowed(u,r)&&same(mul(u.n,r.d),mul(r.n,u.d)),message:'檢查你所表示的數量。'};}catch(e){return {ok:false,invalid:true,message:e.message};}}
  return {equation,expression,parse};
})();
if(typeof module!=='undefined')module.exports=MathFormula;
var MathPractice = (function(){
 const labels={K01:'數量的和與積',K02:'連續整數',K03:'平方與倍數',K04:'年齡與年代',K05:'基本面積',K06:'幾何面積增減',K07:'等寬道路與地毯',K08:'畢氏定理',K09:'總價與利潤',K10:'價格與數量變動',K11:'平均分配',K12:'二位數與位值',K13:'兩兩配對',K14:'工作效率'};
 const modes={independent:'獨立列式',half:'半引導',guided:'完整引導',verify:'獨立驗證'};
 const random=(a)=>{a=a.slice();for(let i=a.length-1;i>0;i--){let j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
 function assignment(bank,categories,count,mode,difficulty,version,date){
   if(!Array.isArray(categories)||!categories.length||categories.some(c=>!labels[c]))throw Error('請選擇知識節點');
   if(!Number.isInteger(count)||count<1||count>20)throw Error('題數限1～20題');
   if(!['independent','half','guided'].includes(mode))throw Error('練習模式無效');
   if(![0,1,2,3].includes(difficulty))throw Error('難度無效');
   const pools=categories.map(c=>random(bank.filter(q=>q.category===c&&q.source!=='supplement'&&(!difficulty||q.difficulty===difficulty))));
   const chosen=[];let remaining=true;while(chosen.length<count&&remaining){remaining=false;for(const p of pools){if(p.length){remaining=true;chosen.push(p.shift());if(chosen.length===count)break;}}}
   if(!chosen.length)throw Error('此範圍沒有題目，請調整難度或知識節點。');
   const slots=random(chosen).map(q=>({id:q.id,category:q.category,remedies:random(bank.filter(v=>v.category===q.category&&v.id!==q.id&&!chosen.some(c=>c.id===v.id))).concat(random(chosen.filter(v=>v.category===q.category&&v.id!==q.id))).map(v=>v.id)}));
   return {version,date,slots,mode,categories,difficulty};
 }
 const initial=a=>({version:a.version,revision:0,lastBatch:'',slots:a.slots.map(()=>({attempts:0,first:null,done:false,stage:'initial',remedy:0,errors:{}}))});
 function current(a,p){let i=p.slots.findIndex(s=>!s.done);if(i<0)return null;const s=p.slots[i],slot=a.slots[i];let id=s.stage==='initial'?slot.id:slot.remedies[s.remedy%slot.remedies.length]||slot.id;return {i,id,mode:s.stage==='initial'?a.mode:s.stage,attempt:s.attempts};}
 function apply(a,p,bank,event){
   const c=current(a,p);if(!c||event.id!==c.id||event.i!==c.i||event.attempt!==c.attempt)throw Error('作答順序不符，請重新載入任務');
   const q=bank.find(q=>q.id===c.id);const v=[q,...q.alternatives][event.variant];
   if(!v||typeof event.formula!=='string'||event.formula.length>240)throw Error('作答資料格式不正確');
   const result=MathFormula.equation(event.formula,v.equation);if(result.invalid)throw Error(result.message);
   const s=p.slots[c.i];s.attempts++;if(s.first===null)s.first=result.ok;
   if(event.scaffoldErrors&&typeof event.scaffoldErrors==='object')for(const k of ['E01','E02','E06']){const n=event.scaffoldErrors[k];if(Number.isInteger(n)&&n>0&&n<100)s.errors[k]=(s.errors[k]||0)+n;}
   if(!result.ok)s.errors.E08=(s.errors.E08||0)+1;
   if(result.ok&&(s.stage==='initial'||s.stage==='verify'))s.done=true;
   else if(s.stage==='initial'){s.stage='half';s.remedy=0;}
   else if(result.ok){s.stage='verify';s.remedy++;}
   else if(s.stage==='half'){s.stage='guided';s.remedy++;}
   else if(s.stage==='guided'){s.remedy++;}
   else {s.stage='half';s.remedy++;}
   return result;
 }
 function summary(a,p){const counts={};let attempted=0,correct=0,complete=0,errors={};p.slots.forEach((s,i)=>{const c=a.slots[i].category,n=counts[c]||(counts[c]={total:0,attempted:0,correct:0,complete:0});n.total++;if(s.first!==null){attempted++;n.attempted++;if(s.first){correct++;n.correct++;}}if(s.done){complete++;n.complete++;}for(const [e,v] of Object.entries(s.errors||{}))errors[e]=(errors[e]||0)+v;});return {total:a.slots.length,attempted,correct,complete,counts,errors,status:complete===a.slots.length?'green':attempted?'yellow':'red'};}
 return {labels,modes,assignment,initial,current,apply,summary};
})();
if(typeof module!=='undefined')module.exports=MathPractice;
// Math module uses separate Script Properties; English keys remain untouched.
const MATH_BANK_URL='https://raw.githubusercontent.com/kaoelvmpvm/Eng_test/main/math/bank.json';
function mathBank(){const cache=CacheService.getScriptCache(),k='math-bank-v1';let v=cache.get(k);if(v)return JSON.parse(v);const r=UrlFetchApp.fetch(MATH_BANK_URL,{muteHttpExceptions:true});if(r.getResponseCode()!==200)throw Error('數學題庫讀取失敗，請教師稍後重試');v=r.getContentText();try{cache.put(k,v,300)}catch(e){}return JSON.parse(v);}
function mathAssignment(){const a=get('math:assignment',null);return a&&a.date===date()?a:null;}
function mathState(a,id){const p=get('math:student:'+id,null);return p&&p.version===a.version?p:MathPractice.initial(a);}
function mathResponse(x){return out({ok:true,mathVersion:1,...x});}
function mathRoute(x,s){
 let lock;try{
  const action=x.action;if(action==='mathPing')return mathResponse({});
  const teacher=['mathPublish','mathDashboard','mathClear','mathCancel'].includes(action);
  if(teacher&&s.role!=='teacher')throw Error('沒有教師權限');
  if(!teacher&&s.role!=='student')throw Error('需要學生登入');
  if(action==='mathPublish'){
   const b=mathBank();lock=LockService.getScriptLock();lock.waitLock(15000);
   const a=MathPractice.assignment(b,x.categories,Number(x.count),x.mode,Number(x.difficulty),Utilities.getUuid(),date());put('math:assignment',a);
   return mathResponse({assignment:a});
  }
  if(action==='mathClear'||action==='mathCancel'){
   lock=LockService.getScriptLock();lock.waitLock(15000);const a=mathAssignment();
   if(!a||x.version!==a.version)throw Error('今日任務已變更，請重新整理');
   if(action==='mathCancel')P().deleteProperty('math:assignment');else{a.version=Utilities.getUuid();put('math:assignment',a);}
   for(let i=1;i<=32;i++)P().deleteProperty('math:student:815'+String(i).padStart(2,'0'));
   return mathResponse({assignment:action==='mathCancel'?null:a});
  }
  const a=mathAssignment();
  if(action==='mathDashboard')return mathResponse({assignment:a,students:Array.from({length:32},(_,i)=>{const id='815'+String(i+1).padStart(2,'0');return {id,...(a?MathPractice.summary(a,mathState(a,id)):{status:'red',total:0,attempted:0,correct:0,complete:0,counts:{},errors:{}})};})});
  if(action==='mathToday')return mathResponse({assignment:a,state:a?mathState(a,s.id):null});
  if(action==='mathSave'){
   const b=mathBank();lock=LockService.getScriptLock();lock.waitLock(15000);
   const current=mathAssignment();if(!current||x.version!==current.version)throw Error('數學任務已更新，請重新載入');
   const p=mathState(current,s.id);if(typeof x.batchId!=='string'||!x.batchId||x.batchId.length>100)throw Error('同步識別無效');
   if(p.lastBatch===x.batchId)return mathResponse({state:p});
   if(p.revision!==x.revision)throw Error('其他裝置已保存新進度，請重新登入');
   if(!Array.isArray(x.events)||!x.events.length||x.events.length>100)throw Error('作答資料格式錯誤');
   for(const e of x.events)MathPractice.apply(current,p,b,e);
   p.revision++;p.lastBatch=x.batchId;put('math:student:'+s.id,p);
   return mathResponse({state:p});
  }
  throw Error('不支援數學操作');
 }finally{if(lock)lock.releaseLock();}
}
