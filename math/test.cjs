const assert=require('node:assert/strict');
global.MathFormula=require('./formula.js');
const F=global.MathFormula,C=require('./core.js'),bank=require('./bank.json');
assert.equal(bank.length,120);
assert.equal(new Set(bank.filter(q=>q.source!=='supplement').map(q=>q.source)).size,103);
assert.equal(new Set(bank.map(q=>q.id)).size,bank.length);
let variants=0;
for(const q of bank){
 assert.ok(C.labels[q.category],q.id);
 for(const v of [q,...q.alternatives]){
  variants++;assert.ok(F.equation(v.equation,v.equation).ok,q.id+' '+v.equation);
  const [left,right]=v.equation.split('=');
  assert.ok(F.equation(right+'='+left,v.equation).ok,q.id+' reversal');
  for(const [_,expr] of v.parts||[])assert.ok(F.expression(expr,expr).ok,q.id+' part '+expr);
 }
}
for(const good of ['x²+8x-48=0','48=x(x+8)','2x(x+8)=96','x^2+8*x=48','x(x+8)=48']){
 assert.ok(F.equation(good,'x(x+8)=48').ok,good);
}
for(const bad of ['x(x+8)=49','0=0','x*x(x+8)=48*x','x(x+8)/(x-1)=48/(x-1)']){
 assert.equal(F.equation(bad,'x(x+8)=48').ok,false,bad);
}
assert.ok(F.equation('x²-x-2=0','x=2/x+1').ok);
assert.ok(F.equation('x(x-1)=2','x=2/x+1').ok);
assert.ok(F.equation('x(x-8)=48','(x-8)*x=48').ok);
assert.ok(F.expression('x+x+8','2x+8').ok);
assert.equal(F.expression('x/x','1').ok,false);
assert.equal(F.equation('alert(1)=0','x=1').invalid,true);
const a=C.assignment(bank,['K14'],1,'independent',0,'v','2026-12-18'),p=C.initial(a);
let current=C.current(a,p),seen=[current.id];
C.apply(a,p,bank,{...current,variant:0,formula:'x=1'});current=C.current(a,p);seen.push(current.id);assert.equal(current.mode,'half');assert.notEqual(seen[0],seen[1]);
C.apply(a,p,bank,{...current,variant:0,formula:'x=1'});current=C.current(a,p);assert.equal(current.mode,'guided');
C.apply(a,p,bank,{...current,variant:0,formula:bank.find(q=>q.id===current.id).equation});current=C.current(a,p);assert.equal(current.mode,'verify');
C.apply(a,p,bank,{...current,variant:0,formula:bank.find(q=>q.id===current.id).equation});assert.equal(C.current(a,p),null);assert.equal(C.summary(a,p).status,'green');
console.log('PASS',bank.length,'questions,',variants,'variable settings, equation equivalence and remediation');
