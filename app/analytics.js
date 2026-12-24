// Physical Note（app/ 版）：グラフの「7日・30日・90日」。直前の同じ長さの期間と比べる。
// 平均は記録がある日だけで出し、記録のない日を 0 として混ぜない。何日分の平均かを必ず添える。
'use strict';
let anRange=0; // 0＝月ごと
const anMonths=n=>{const a=[];for(let ym=ymOf(addDays(S.today,-(n*2-1)));ym<=ymOf(S.today);ym=addMonth(ym,1))a.push(ym);return a;};
// 前の年の月も読む（今年のシートしかつないでいないときは空になる）
function anNeed(ym){if(!S.at[ym]&&!S.failed[ym])fetchMonth(ym,true);return S.cache[ym]||null;}
function periodStats(days,training,from,to){
  const ds=days.filter(d=>d.date>=from&&d.date<=to),n=Math.round((parse(to)-parse(from))/86400000)+1;
  const mean=f=>{const v=ds.map(d=>d[f]).filter(x=>x!=null);return {v:v.length?v.reduce((a,x)=>a+x,0)/v.length:null,n:v.length};};
  const ts=training.filter(t=>t.date>=from&&t.date<=to&&t.kind!=='オフ'),dayW={};ds.forEach(d=>{dayW[d.date]=d.am!=null?d.am:d.pm;});
  const vols=ts.map(t=>trVolSession(t,dayW)).filter(x=>x!=null),sets=ts.map(t=>t.sets).filter(x=>x!=null);
  return {n,kcal:mean('kcal'),p:mean('p'),f:mean('f'),c:mean('c'),am:mean('am'),pm:mean('pm'),
    mealDays:ds.filter(d=>d.meals>0).length,weightDays:ds.filter(d=>d.am!=null||d.pm!=null).length,
    trDays:new Set(ts.map(t=>t.date)).size,sets:sets.length?sets.reduce((a,x)=>a+x,0):null,vol:vols.length?vols.reduce((a,x)=>a+x,0):null};
}
// 週（日曜はじまり）の平均。記録がある日だけ
function weekStats(days,from,to){
  const m={};days.filter(d=>d.date>=from&&d.date<=to).forEach(d=>{const s=addDays(d.date,-parse(d.date).getUTCDay());(m[s]=m[s]||[]).push(d);});
  const mean=(a,f)=>{const v=a.map(d=>d[f]).filter(x=>x!=null);return v.length?{v:v.reduce((x,y)=>x+y,0)/v.length,n:v.length}:null;};
  return Object.keys(m).sort().map(s=>({s,am:mean(m[s],'am'),kcal:mean(m[s],'kcal')}));
}
function anChart(pts,label,unit,dec){
  const v=pts.filter(p=>p.y!=null);if(!v.length)return '<div class="empty">この期間の記録はありません</div>';
  const W=330,H=150,L=40,R=18,T=10,B=22,ys=v.map(p=>p.y);let lo=Math.min(...ys),hi=Math.max(...ys);const pd=Math.max((hi-lo)*.15,dec?.3:50);lo-=pd;hi+=pd;
  const X=i=>pts.length<2?L+(W-L-R)/2:L+(W-L-R)*i/(pts.length-1),Y=y=>T+(H-T-B)*(1-(y-lo)/(hi-lo)),f=y=>dec?y.toFixed(1):fmt(y);
  let s='';for(let i=0;i<=3;i++){const y=lo+(hi-lo)*i/3;s+=`<line x1="${L}" x2="${W-R}" y1="${Y(y)}" y2="${Y(y)}" stroke="#f0ecf6"/><text x="${L-5}" y="${Y(y)+3.5}" font-size="10" text-anchor="end" fill="#6e6878">${f(y)}</text>`;}
  const step=Math.max(1,Math.ceil(pts.length/5));pts.forEach((p,i)=>{if(i%step===0)s+=`<text x="${X(i)}" y="${H-6}" font-size="10" text-anchor="middle" fill="#6e6878">${p.x}</text>`;});
  const xy=pts.map((p,i)=>p.y==null?null:[X(i),Y(p.y)]).filter(Boolean);
  if(xy.length>1)s+=`<polyline fill="none" stroke="#6a4c9c" stroke-width="2.2" stroke-linejoin="round" points="${xy.map(p=>p.join(',')).join(' ')}"/>`;
  s+=xy.map(p=>`<circle cx="${p[0]}" cy="${p[1]}" r="3.4" fill="#6a4c9c"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${label}。${v.length}点、最初 ${f(v[0].y)}${unit}、最後 ${f(v[v.length-1].y)}${unit}">${s}</svg>`;
}
function paintPeriod(){
  const n=anRange,to=S.today,from=addDays(to,-(n-1)),pt=addDays(from,-1),pf=addDays(pt,-(n-1)),yms=anMonths(n);
  yms.forEach(anNeed);
  const box=$('periodPane'),ds=yms.map(ym=>S.cache[ym]).filter(Boolean),wait=yms.some(ym=>!S.cache[ym]&&!S.failed[ym]),miss=yms.some(ym=>!S.cache[ym]&&S.failed[ym]);
  if(wait){box.innerHTML='<div class="card"><div class="empty">読み込み中…</div></div>';return;}
  const days=[].concat(...ds.map(d=>d.days)),tr=[].concat(...ds.map(d=>d.training)),A=periodStats(days,tr,from,to),B=periodStats(days,tr,pf,pt);
  const d=(a,b,u,dec)=>{if(a==null||b==null)return '<small>前の期間 —</small>';const rr=v=>dec?Math.round(v*10)/10:Math.round(v),x=rr(rr(a)-rr(b)),z=!x; /* 見えている数どうしの差 */ return `<small>前の期間 ${dec?fmt1(b):fmt(b)}${u}（${z?'±0':(x>0?'+':'−')+(dec?fmt1(Math.abs(x)):fmt(Math.abs(x)))}）</small>`;};
  const row=(l,a,b,u,dec,sub)=>`<div class="kv2"><span>${l}${sub?`<small>${sub}</small>`:''}</span><div><b class="num">${a==null?'—':(dec?fmt1(a):fmt(a))+u}</b>${d(a,b,u,dec)}</div></div>`;
  const rate=(l,x,y)=>`<div class="kv2"><span>${l}</span><div><b class="num">${x} / ${n}日（${Math.round(x/n*100)}%）</b><small>前の期間 ${y}日</small></div></div>`;
  const wk=weekStats(days,from,to),lab=s=>+s.slice(5,7)+'/'+ +s.slice(8,10);
  const daily=n===7?[...Array(7)].map((_,i)=>{const k=addDays(from,i),x=days.find(r=>r.date===k)||{};return {x:lab(k),am:x.am,kcal:x.kcal};}):wk.map(w=>({x:lab(w.s),am:w.am&&w.am.v,kcal:w.kcal&&w.kcal.v}));
  const unit=n===7?'':'（週平均）';
  box.innerHTML=(miss?'<div class="card"><div class="empty">読み込めない月があります。その月は計算に入っていません</div></div>':'')
    +`<div class="card"><h3><span>朝の体重${unit}</span><span class="num">${dayLabel(from).replace(/（.*/,'')}〜${dayLabel(to).replace(/（.*/,'')}</span></h3>${anChart(daily.map(p=>({x:p.x,y:p.am})),'朝の体重','kg',true)}</div>`
    +`<div class="card"><h3><span>カロリー${unit}</span></h3>${anChart(daily.map(p=>({x:p.x,y:p.kcal})),'カロリー','kcal',false)}</div>`
    +'<div class="card"><h3><span>記録がある日の平均</span></h3>'
    +row('朝の体重',A.am.v,B.am.v,' kg',true,A.am.n+'日分')+row('夜の体重',A.pm.v,B.pm.v,' kg',true,A.pm.n+'日分')
    +row('カロリー',A.kcal.v,B.kcal.v,' kcal',false,A.kcal.n+'日分')+row('たんぱく質',A.p.v,B.p.v,' g',false,A.p.n+'日分')+row('脂質',A.f.v,B.f.v,' g',false,A.f.n+'日分')+row('炭水化物',A.c.v,B.c.v,' g',false,A.c.n+'日分')+'</div>'
    +'<div class="card"><h3><span>トレーニング</span></h3>'+row('日数',A.trDays,B.trDays,'日')+row('合計セット',A.sets,B.sets,'')+row('総ボリューム',A.vol,B.vol,' kg')+'</div>'
    +'<div class="card"><h3><span>記録率</span></h3>'+rate('食事',A.mealDays,B.mealDays)+rate('体重',A.weightDays,B.weightDays)+'</div>';
}
function analyticsInit(){
  $('rangeSeg').addEventListener('click',e=>{const b=e.target.closest('button[data-range]');if(!b)return;anRange=+b.dataset.range;paintGraph();});
}
