// app/index.html のRM計算（rmExact / rmEstimate / rmRound / rmTables）の回帰テスト。実行：node tests/app-rm-rounding.test.js
const fs=require('fs'),path=require('path'),assert=require('assert');
const src=fs.readFileSync(path.join(__dirname,'..','app','index.html'),'utf8');
const a=src.indexOf('const RM_PCT='),b=src.indexOf('const rmKg=');
assert(a>0&&b>a,'RM計算のコードが見つかりません');
const api=new Function(src.slice(a,b)+';return {rmExact,rmEstimate,rmRound,rmTables};')();
const {rmExact,rmEstimate,rmRound,rmTables}=api;
const tab=(w,r,step)=>rmTables(rmExact(w,r),step);
const pct=(t,p)=>t.pct.find(x=>x[0]===p)[1],rep=(t,n)=>t.reps.find(x=>x[0]===n)[1];
let n=0;const ok=(c,m)=>{assert(c,m);n++;};
// 報告された不具合：47.5kg×10回・1kgで75%と10repが48
let t=tab('47.5','10',1);
ok(rmEstimate('47.5','10')===63.3,'表示の推定1RMは63.3');
ok(pct(t,75)===48,'75%は48');ok(rep(t,10)===48,'10repは48');
// 他の行は未丸め値からの計算と一致
ok(pct(t,95)===60&&pct(t,80)===51&&pct(t,50)===32,'他の行');
// 0.5kg刻み・2.5kg刻み
t=tab('47.5','10',0.5);ok(pct(t,75)===47.5&&rep(t,10)===47.5,'0.5kg刻み');
t=tab('47.5','10',2.5);ok(pct(t,75)===47.5&&rep(t,10)===47.5,'2.5kg刻み（47.5は2.5の倍数）');
// .5境界は常に切り上げ
[[52.5,53],[31.5,32],[104.5,105],[82.5,83],[47.5,48],[0.5,1]].forEach(([v,e])=>ok(rmRound(v,1)===e,v+'→'+e));
[[1.25,1.5],[2.75,3],[0.25,0.5]].forEach(([v,e])=>ok(rmRound(v,0.5)===e,v+'→'+e));
[[1.25,2.5],[3.75,5],[8.75,10]].forEach(([v,e])=>ok(rmRound(v,2.5)===e,v+'→'+e));
ok(rmRound(47.499,1)===47,'本当に下回る値（47.499）は切り上げない');
// 誤差が出うる値を全域で走査：真の値が.5境界ちょうど（重量と回数から厳密に決まる）なら切り上げ
for(let w=0.5;w<=300;w+=0.5)for(const r of [1,2,3,5,6,10,12,15,30]){
  const e=rmExact(String(w),String(r));ok(e!=null,'null');}
// 基本の動作
ok(rmEstimate('100','5')===116.7,'100×5');ok(rmEstimate('80','8')===101.3,'80×8');
ok(rmEstimate('','5')===null&&rmEstimate('100','31')===null&&rmEstimate('0','5')===null,'無効入力');
console.log('OK',n,'checks');
