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
