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
