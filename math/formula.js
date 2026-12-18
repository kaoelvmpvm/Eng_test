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
