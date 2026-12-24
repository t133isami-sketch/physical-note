// Physical Note（app/ 版）：食事・体重・目標の入力画面と、はじめの案内。保存は records.js の recWrite に任せる。
// 入力途中の内容は端末に下書きとして残し（保存先ごと）、画面が閉じても・ログインの更新で移動しても戻せる。
'use strict';
const LS_ENTRY='pn.app.entry.v1',LS_START='pn.app.start.v1';
const MEAL_KINDS=['朝食','昼食','夕食','間食'],MEAL_STATUS=['確定','推定','未確認'],NUT=[['kcal','カロリー','kcal'],['p','P たんぱく質','g'],['f','F 脂質','g'],['c','C 炭水化物','g']];
const W_NOTES=['起床後','トイレ後','食前','食後','入浴後','就寝前'];
let en=null; // 開いている入力 {type, id, edit(元の記録), v(値), picks, touched, tab, q}
const enDlg=()=>$('entryDlg');
const enDestKey=()=>DEMO?'demo':(gDest()||{}).id||'';
const nk=s=>String(s==null?'':s).normalize('NFKC');
// 数の入力：空欄は null（未入力）、数でなければ NaN。全角・カンマ・単位を許す
function enNum(s){const t=nk(s).replace(/[,\s]/g,'').replace(/(kcal|kg|g)$/i,'');if(t==='')return null;return /^\d+(\.\d+)?$/.test(t)?Number(t):NaN;}
const r1=n=>Math.round(n*10)/10;
const recId=(tab,date)=>G_REC_TABS[tab].pre+'-'+date.replace(/-/g,'')+'-'+gRand(8);

// ---------- 下書き ----------
// 置き場は 保存先×種類（meal／weight／edit:記録ID＝訂正）ごと。控えから開き直した入力は、保存できるまで控えの中に持つ。見本はメモリの中だけ
const enStore=DEMO?(()=>{const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>{m.set(k,v);},removeItem:k=>{m.delete(k);}};})():localStorage;
const enSlotKey=slot=>LS_ENTRY+':'+slot+':'+enDestKey();
function draftSave(resume){
  if(!en||window.pnLoggedOut)return;
  if(resume)en.resume=true;
  if(en.pend){
    if(pendAll().some(p=>p.ev===en.pend.ev))pendAdd(Object.assign({},en.pend,{form:enForm(en)})); // もう解決した控えは戻さない
    if(!en.resume){draftDrop(en);return;}
  }
  if(en.edit&&!en.resume&&JSON.stringify(en.v)===en.snap){draftDrop(en);return;}
  try{enStore.setItem(enSlotKey(en.slot),JSON.stringify({dest:enDestKey(),at:Date.now(),resume:!!en.resume,slot:en.slot,type:en.type,id:en.id,edit:en.edit||null,snap:en.snap,pend:en.pend||null,v:en.v,picks:en.picks,touched:en.touched}));}catch(_){}
}
function draftLoad(slot){try{const d=JSON.parse(enStore.getItem(enSlotKey(slot))||'null');return d&&d.dest===enDestKey()&&(d.type==='meal'||d.type==='weight')&&d.v&&Date.now()-d.at<72*3600000?d:null;}catch(_){return null;}}
// その入力の下書きだけを消す（同じ記録IDのときだけ）
function draftDrop(x){if(!x)return;try{const d=JSON.parse(enStore.getItem(enSlotKey(x.slot))||'null');if(!d||d.id===x.id)enStore.removeItem(enSlotKey(x.slot));}catch(_){}}
// 追加を送りはじめたら、入力は控えだけが持つ（下書きにも残すと、届いた記録と同じIDでもう一度入力させてしまう）
function draftSent(id){try{['meal','weight','form','pend:'+id].forEach(s=>{const d=JSON.parse(enStore.getItem(enSlotKey(s))||'null');if(d&&d.id===id)enStore.removeItem(enSlotKey(s));});}catch(_){}}
// 訂正が届いていたと分かったら、同じ内容の直しかけを消す
function draftSettled(p){
  const d=p.op==='変更'&&draftLoad('edit:'+p.id),a=p.after||[];if(!d)return;
  const num=(x,y)=>{const n=enNum(x);return n==null?y===''||y==null:n===Number(y);},v=d.v,o=d.edit||{},day=v.date===o.date||v.date===gKey(a[1]);
  if(day&&(d.type==='meal'?(v.time===(o.time||'')||v.time===a[2])&&v.kind===a[3]&&v.content.trim()===a[4]&&NUT.every(([k],i)=>num(v[k],a[5+i]))&&(!v.status||v.status===a[10]):num(v.kg,a[3])&&v.note.trim()===a[4]))draftDrop({slot:'edit:'+p.id,id:p.id});
}
// もう1つの置き場（form）に残った、控えと結びついていない入力
const enSpare=type=>{const d=draftLoad('form');return d&&!d.pend&&d.type===type?d:null;};
// 端末にある下書きの置き場の名前。3日を過ぎたものは消す
function draftSlots(){
  const pre=LS_ENTRY+':',end=':'+enDestKey(),a=[];if(DEMO)return a;
  try{Object.keys(localStorage).filter(k=>k.startsWith(pre)).forEach(k=>{let d=null;try{d=JSON.parse(localStorage.getItem(k));}catch(_){}
    if(!d||!(Date.now()-d.at<72*3600000))localStorage.removeItem(k);else if(k.endsWith(end))a.push(k.slice(pre.length,-end.length));});}catch(_){}
  return a;
}
const enHasInput=()=>en&&(en.type==='meal'?!!(en.v.content.trim()||en.picks.length||NUT.some(([k])=>en.v[k]!=='')):en.v.kg!=='');

// ---------- 開く・閉じる ----------
// 前の年のシートをつないだままのとき、その年の記録として入れてよいかを確かめる
function enYearAsk(){
  const ds=gDest();if(DEMO||!ds||ds.own||ds.year>=+jstToday().slice(0,4))return true;
  return confirm('つないでいるのは'+ds.year+'年の記録シートです。'+ds.year+'年'+dayLabel(S.date>S.today?S.today:S.date)+'の記録として入力しますか？');
}
// type: 'meal' | 'weight'。o: {item（訂正する記録）, when, kind, form（控えから戻す）, pend（その控え）}
function openEntry(type,o){
  o=o||{};
  if(!DEMO&&!gDest()){
    if(GMODE()||gExLock()){if(!gSheet&&!gExLock()&&!gCached())askKey();else openEx();}
    else toast('この接続は表示だけです。Googleでログインすると記録できます','ログイン',()=>askKey());
    return;
  }
  enToday();
  const day=S.date>S.today?S.today:S.date;
  let d=o.resume||(!o.item&&!o.form?draftLoad(type)||enSpare(type):null);
  if(o.item&&recHold(o.item.id))return;
  // 訂正の途中で画面が閉じていたら、続きから直すかを聞く
  if(o.item&&!o.resume){d=draftLoad('edit:'+o.item.id);if(d&&!confirm('直しかけの内容があります。続きから直しますか？\n（キャンセルすると、直しかけの内容を消します）')){draftDrop(d);d=null;}}
  // 別の日・別の朝夜の書きかけは、黙って混ぜない
  if(d&&!o.resume&&!o.item&&(d.v.date!==day||(o.when&&d.v.when!==o.when))&&!confirm(dayLabel(d.v.date)+(type==='weight'?' '+d.v.when:'')+'の書きかけがあります。続きから入力しますか？\n（キャンセルすると書きかけを消し、'+dayLabel(day)+(o.when?' '+o.when:'')+'の入力を新しく始めます）')){draftDrop({slot:d.slot,id:d.id});d=null;}
  if(!d&&!o.item&&!o.form&&!enYearAsk())return;
  const use=o.form||d;
  if(use)en={type,slot:use.slot||(o.pend?'pend:'+o.pend.id:o.form?'form':type),pend:o.pend||use.pend||null,id:use.id,edit:use.edit||null,v:Object.assign({},use.v),picks:(use.picks||[]).slice(),touched:Object.assign({},use.touched)};
  else if(type==='meal'){
    const m=o.item;
    en={type,slot:m?'edit:'+m.id:type,id:m?m.id:recId('食事',day),edit:m||null,picks:[],touched:{},v:m?{date:m.date,time:m.time||'',kind:m.kind,content:m.content,status:m.status,kcal:'',p:'',f:'',c:''}
      :{date:day,time:S.date===S.today?jstIso().slice(11,16):'',kind:o.kind||mealGuess(),content:'',status:'',kcal:'',p:'',f:'',c:''}};
    if(m)NUT.forEach(([k])=>{en.v[k]=m[k]==null?'':String(m[k]);});
  }else{
    const w=o.item;
    en={type,slot:w?'edit:'+w.id:type,id:w?w.id:recId('体重',day),edit:w||null,picks:[],touched:{},v:w?{date:w.date,when:w.when,kg:String(w.kg),note:w.note||''}:{date:day,when:o.when||(+jstIso().slice(11,13)<15?'朝':'夜'),kg:'',note:''}};
  }
  en.tab='recent';en.q='';en.snap=use&&use.snap||JSON.stringify(en.v);
  if(o.resume)draftSave(); // 「戻ったら開く」の印は、1回で外す
  need(addMonth(ymOf(S.date),-1),true);
  paintEntry(o.again?'もう一度「保存する」を押してください':o.resume?(gCached()?'ログインを更新しました。もう一度「保存する」を押してください':'ログインを更新できませんでした。入力した内容は残っています'):d?(o.item?'直しかけの内容です':'入力の途中から再開しました'):'');
  const dl=enDlg();if(!dl.open)dl.showModal();
  dl.querySelector('.en-body').scrollTop=0;
  const f=type==='weight'?$('enKg'):null;if(f&&!en.edit)f.focus();else $('enTitle').focus();
}
function closeEntry(force){
  if(!en){if(enDlg().open)enDlg().close();return;}
  if(en.busy)return; // 保存中は閉じない（結果を必ず伝えるため）
  if(!force&&en.edit&&JSON.stringify(en.v)!==en.snap&&!confirm('直した内容を保存せずに閉じますか？'))return;
  if(en.edit)draftDrop(en);else if(!force){if(enHasInput())draftSave();else{draftDrop(en);if(en.pend)pendDrop(en.pend.ev);}}
  en=null;enDlg().close();paintPend();
}
// 開いたまま日が変わっていたら「今日」を進める（今日を見ていたときは画面も今日へ）
function enToday(){const t=jstToday();if(t!==S.today&&syncToday({today:t}))paintAll();}
const mealGuess=()=>{const h=+jstIso().slice(11,13);return h<4?'夕食':h<11?'朝食':h<15?'昼食':h<17?'間食':'夕食';};

// ---------- 食事の候補 ----------
// 読み込み済みの月から、同じ内容をまとめる。並びは「最近」か「よく使う（回数）」
function mealHistory(){
  const m=new Map();
  Object.keys(S.cache).sort().forEach(ym=>{((S.cache[ym]||{}).meals||[]).forEach(x=>{
    const k=nk(x.content).replace(/\s+/g,'');if(!k||(en&&x.id===en.id))return;
    const o=m.get(k)||{n:0};m.set(k,{n:o.n+1,last:x.date+(x.time||''),item:x});});});
  return [...m.values()];
}
function mealChoices(){
  const q=nk(en.q).toLowerCase().trim(),hit=s=>!q||nk(s).toLowerCase().includes(q);
  if(en.tab==='recipe'){
    const d=S.cache[ymOf(S.date)]||S.cache[ymOf(S.today)]||{recipes:[]};
    return (d.recipes||[]).filter(r=>hit(r.name)).map(r=>({key:'R:'+r.id+':'+r.ver,name:r.name,sub:'1食',kcal:r.kcal,p:r.p,f:r.f,c:r.c,status:r.status==='確定'?'確定':'推定',basis:'レシピ '+(r.id||r.name)+' 版'+r.ver}));
  }
  const a=mealHistory().filter(x=>hit(x.item.content));
  a.sort((x,y)=>en.tab==='often'?y.n-x.n||(x.last<y.last?1:-1):x.last<y.last?1:-1);
  return a.map(({n,item})=>({key:'M:'+item.id,name:item.content,sub:en.tab==='often'?n+'回':dayLabel(item.date),kcal:item.kcal,p:item.p,f:item.f,c:item.c,status:item.status==='確定'?'確定':item.status==='未確認'?'未確認':'推定',basis:'過去の記録 '+item.date+'（'+item.id+'）'}));
}
// 品や量を変えて、内容と栄養へ反映する。1つでも栄養が不明なら合計は空欄（一部だけの小計を合計にしない）
// 手で直した欄は、直したときの値と品（touched[k]={v, q:{品:量}}）を覚え、毎回そこから計算する：
// 直した品の量が変われば同じ割合で動かし、あとから足した品はその分を足す。直した品が除かれたら、残りの品の値に戻して知らせる
const handMark=k=>{const q={};en.picks.forEach(p=>{q[p.key]=p.q;});en.touched[k]={v:en.v[k],q};};
function handValue(k){
  const h=en.touched[k],n=enNum(h.v),old=en.picks.filter(p=>p.key in h.q),add=en.picks.filter(p=>!(p.key in h.q));
  if(old.length<Object.keys(h.q).length)return {gone:true};
  if(n==null||Number.isNaN(n))return {v:h.v};
  const all=old.every(p=>p[k]!=null),b=all?old.reduce((a,p)=>a+p[k]*h.q[p.key],0):0;
  const x=old.every(p=>p.q===h.q[p.key])?n:b>0?n*old.reduce((a,p)=>a+p[k]*p.q,0)/b:old.length===1?n*old[0].q/h.q[old[0].key]:null;
  return {v:x==null||!add.every(p=>p[k]!=null)?'':String(r1(add.reduce((a,p)=>a+p[k]*p.q,x)))};
}
const pickText=p=>p.name+(p.q===1?'':' ×'+p.q);
const pickSum=k=>en.picks.every(p=>p[k]!=null)?en.picks.reduce((a,p)=>a+p[k]*p.q,0):null;
// 内容の文の中で、その品にあたる部分 [始まり, 終わり]。品名に「・」が入っていてもよいように、文字列のまま探す
// others＝ほかの品名。その中に含まれているだけの所（「卵かけご飯」の「卵」）は選ばない。1か所に決まらなければ null
function pickSpan(s,name,others){
  const cover=[];others.filter(o=>o!==name&&o.includes(name)).forEach(o=>{for(let i=s.indexOf(o);i>=0;i=s.indexOf(o,i+1))cover.push([i,i+o.length]);});
  const cand=[];for(let i=s.indexOf(name);i>=0;i=s.indexOf(name,i+1)){
    if((i&&!/[・、\n]/.test(s[i-1]))||cover.some(([a,b])=>i>=a&&i<b))continue;
    const j=s.slice(i+name.length).search(/[・、\n]/),z=j<0?s.length:i+name.length+j;cand.push([i,z,/^(（[^）]*）|\([^)]*\))?( ×[\d.]+)?$/.test(s.slice(i+name.length,z))]);
  }
  const exact=cand.filter(x=>x[2]);return exact[0]||(cand.length===1?cand[0]:null);
}
function pickChange(fn){
  const v=en.v,t=en.touched,q0=new Map(en.picks.map(p=>[p,p.q]));NUT.forEach(([k])=>{if(t[k]&&!t[k].q)handMark(k);});
  fn();
  const now=new Set(en.picks),added=en.picks.filter(p=>!q0.has(p)),gone=[...q0.keys()].filter(p=>!now.has(p)),qty=en.picks.filter(p=>q0.has(p)&&q0.get(p)!==p.q);const names=[...new Set([...q0.keys(),...en.picks])].map(p=>p.name);let lost=false,back=false;
  if(!t.content)v.content=en.picks.map(pickText).join('・');
  else{
    qty.forEach(p=>{const x=pickSpan(v.content,p.name,names);if(!x||!x[2]){lost=true;return;}v.content=v.content.slice(0,x[0])+v.content.slice(x[0],x[1]).replace(/ ×[\d.]+$/,'')+(p.q===1?'':' ×'+p.q)+v.content.slice(x[1]);});
    gone.forEach(p=>{const x=pickSpan(v.content,p.name,names);if(!x||!x[2]){lost=true;return;}v.content=(v.content.slice(0,x[0])+v.content.slice(x[1]+1)).replace(/[・、\n]$/,'');});
    added.forEach(p=>{v.content+=(v.content?'・':'')+pickText(p);});
  }
  NUT.forEach(([k])=>{
    if(t[k]){const h=handValue(k);if(!h.gone){v[k]=h.v;return;}delete t[k];if(en.picks.length)back=true;}
    const s=pickSum(k);v[k]=en.picks.length&&s!=null?String(r1(s)):'';});
  if(!en.picks.length&&!v.content.trim())delete t.content;
  if(!t.status)v.status=!en.picks.length?'':en.picks.some(p=>p.status==='未確認')?'未確認':en.picks.every(p=>p.status==='確定')?'確定':'推定';
  return [lost?'食べたものの文も確かめてください':'',back?'手で直した栄養を、残った品の値に戻しました':''].filter(Boolean).join('。');
}
function pickAdd(c){
  if(!en.picks.length&&(en.v.content.trim()||NUT.some(([k])=>en.v[k]!==''))){ // 先に手で入れた内容も1品として残す
    const o={key:'H',name:en.v.content.trim()||'手入力',q:1,status:en.v.status||'推定',basis:'手入力'};NUT.forEach(([k])=>{const n=enNum(en.v[k]);o[k]=Number.isNaN(n)?null:n;});
    en.picks.push(o);en.touched={};
  }
  const same=en.picks.find(p=>p.key===c.key);
  const note=pickChange(()=>{if(same)same.q=r1(same.q+1);else en.picks.push(Object.assign({q:1},c));});
  paintEntry(note);draftSave();
}

// ---------- 確かめ ----------
// 直すまで保存できない誤り（bad）と、見直しを勧める知らせ（warn）
function entryCheck(){
  const bad=[],warn=[],v=en.v;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v.date)||!Number.isFinite(gSerialDate(v.date)))bad.push('日付を入れてください');
  else if(v.date>jstToday())bad.push('未来の日付には記録できません');
  else if(!DEMO&&gDest()&&!gDestYearOk(gDest(),v.date))bad.push('この記録シートは'+gDest().year+'年分です');
  if(en.type==='meal'){
    if(!v.content.trim())bad.push('食べたものを入れてください');
    if(v.content.length>1000)bad.push('内容が長すぎます（1000字まで）');
    const n={};NUT.forEach(([k,l])=>{n[k]=enNum(v[k]);if(Number.isNaN(n[k]))bad.push(l+'は数字で入れてください');});
    if(n.kcal>5000)warn.push('カロリーが1食で5,000kcalを超えています');
    if(['p','f','c'].some(k=>n[k]>500))warn.push('PFCの量が大きすぎます。単位（g）を確かめてください');
    if([n.kcal,n.p,n.f,n.c].every(x=>x!=null&&!Number.isNaN(x))){const e=n.p*4+n.f*9+n.c*4;if(Math.abs(e-n.kcal)>Math.max(80,n.kcal*0.3))warn.push('PFCから計算すると約'+fmt(e)+'kcalで、カロリーと離れています');}
    if(v.status==='確定'&&NUT.every(([k])=>n[k]==null))warn.push('栄養が未入力のまま「確定」になっています');
  }else{
    const kg=enNum(v.kg);
    if(kg==null||Number.isNaN(kg))bad.push('体重を数字で入れてください');
    else if(kg<20||kg>300)bad.push('体重は20〜300kgで入れてください');
    else{const l=lastWeight(v.date,en.id);if(l&&Math.abs(l.kg-kg)>=Math.max(3,l.kg*0.05))warn.push('前回（'+dayLabel(l.date)+' '+fmt1(l.kg)+'kg）と'+fmt1(Math.abs(l.kg-kg))+'kg違います');}
    if(!en.edit&&weightAt(v.date,v.when))bad.push('この日の'+v.when+'は記録済みです');
  }
  return {bad,warn};
}
const weightAt=(k,when)=>((S.cache[ymOf(k)]||{}).weights||[]).find(w=>w.date===k&&w.when===when&&w.id!==(en&&en.id));
function lastWeight(k,not){let r=null;Object.keys(S.cache).forEach(ym=>((S.cache[ym]||{}).weights||[]).forEach(w=>{if(w.id!==not&&w.date<=k&&(!r||w.date>r.date||(w.date===r.date&&w.when==='夜')))r=w;}));return r;}

// ---------- 描く ----------
const seg=(name,list,cur,label)=>`<div class="seg" role="group" aria-label="${label}">${list.map(x=>`<button type="button" data-seg="${name}" data-val="${esc(x)}" aria-pressed="${x===cur}">${esc(x)}</button>`).join('')}</div>`;
function paintEntry(note){
  const v=en.v,meal=en.type==='meal',ds=gDest();
  $('enTitle').textContent=(meal?'食事':'体重')+(en.edit?'を訂正':'を記録');
  $('enDest').textContent=DEMO?'見本：この画面の中だけに残ります':'保存先：'+(ds?ds.title:'—');
  const date=`<label class="ef"><span>日付</span><input type="date" id="enDate" value="${esc(v.date)}" max="${jstToday()}"></label>`;
  let h='';
  if(meal){
    const kinds=MEAL_KINDS.includes(v.kind)||!v.kind?MEAL_KINDS:MEAL_KINDS.concat(v.kind);
    h=`<div class="erow">${date}<label class="ef"><span>時刻</span><input type="time" id="enTime" value="${esc(/^\d{2}:\d{2}$/.test(v.time)?v.time:'')}"></label></div>
      ${seg('kind',kinds,v.kind,'食事の区分')}`;
    if(!en.edit)h+=`<div class="epick"><div class="etabs" role="group" aria-label="候補">${[['recent','最近'],['often','よく使う'],['recipe','レシピ']].map(([k,l])=>`<button type="button" data-etab="${k}" aria-pressed="${en.tab===k}">${l}</button>`).join('')}</div>
      <input type="search" id="enQ" value="${esc(en.q)}" placeholder="候補を検索" aria-label="候補を検索" autocomplete="off"><div id="enList" class="elist"></div></div>`;
    h+=`<div id="enPicks"></div>
      <label class="ef"><span>食べたもの</span><textarea id="enContent" rows="2" maxlength="1000" placeholder="例：鶏むね肉200g・ご飯150g">${esc(v.content)}</textarea></label>
      <div class="enut">${NUT.map(([k,l,u])=>`<label class="ef"><span>${l}</span><span class="eu"><input type="text" inputmode="decimal" data-nut="${k}" value="${esc(v[k])}" placeholder="未入力" autocomplete="off">${u}</span></label>`).join('')}</div>
      <div class="ef"><span>栄養の値</span>${seg('status',MEAL_STATUS,v.status||'','栄養の値の確かさ')}</div>`;
  }else{
    const l=lastWeight(v.date,en.id);
    h=`<div class="erow">${date}</div>${en.edit?`<p class="efix">${esc(v.when)}の体重</p>`:seg('when',['朝','夜'],v.when,'朝か夜')}
      <div id="enDup"></div>
      <div class="ekg"><button type="button" data-step="-0.1" aria-label="0.1kg減らす">−</button><label><input type="text" inputmode="decimal" id="enKg" value="${esc(v.kg)}" placeholder="${l?fmt1(l.kg):'60.0'}" aria-label="体重（kg）" autocomplete="off"><b>kg</b></label><button type="button" data-step="0.1" aria-label="0.1kg増やす">＋</button></div>
      <div class="ef"><span>測定条件</span><div class="echips">${W_NOTES.map(n=>`<button type="button" data-wnote="${n}" aria-pressed="${v.note.split('・').includes(n)}">${n}</button>`).join('')}</div>
      <input type="text" id="enNote" maxlength="200" value="${esc(v.note)}" placeholder="そのほか（任意）" aria-label="測定条件"></div>`;
  }
  $('enForm').innerHTML=h;
  $('enCancel').hidden=!en.edit;$('enCancel').textContent='この記録を取り消す';$('enCancel').classList.remove('armed');
  enMsg(note||'');
  if(meal){paintPicks();if(!en.edit)paintChoices();}
  paintCheck();
}
function paintChoices(){
  const a=mealChoices(),box=$('enList');if(!box)return;en.choices=a;
  box.innerHTML=a.slice(0,30).map((c,i)=>`<button type="button" data-pick="${i}"><span>${esc(c.name)}<small>${esc(c.sub)}${c.status!=='確定'?' ・'+esc(c.status):''}</small></span><b class="num">${c.kcal==null?'未入力':fmt(c.kcal)}</b></button>`).join('')
    ||`<p class="empty">${en.q?'見つかりません。下に直接入力できます':en.tab==='recipe'?'レシピはまだありません':'まだありません。下に直接入力してください'}</p>`;
}
function paintPicks(){
  const b=$('enPicks');if(!b)return;
  b.innerHTML=en.picks.length?'<div class="epicks">'+en.picks.map((p,i)=>`<div><span>${esc(p.name)}</span><button type="button" data-q="${i}" data-d="-0.5" aria-label="${esc(p.name)}の量を減らす">−</button><b class="num">×${p.q}</b><button type="button" data-q="${i}" data-d="0.5" aria-label="${esc(p.name)}の量を増やす">＋</button></div>`).join('')+'</div>':'';
}
function paintCheck(){
  if(!en)return;const c=entryCheck();
  if(en.type==='meal'){const st=mealStatus();document.querySelectorAll('[data-seg="status"]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.val===st));}
  $('enWarn').innerHTML=c.warn.map(w=>'<p>'+esc(w)+'</p>').join('');
  const d=$('enDup');if(d){const w=!en.edit&&weightAt(en.v.date,en.v.when);d.innerHTML=w?`<p class="edup">${esc(en.v.when)}は ${fmt1(w.kg)} kg で記録済みです <button type="button" data-dup="1">訂正する</button></p>`:'';}
}
// 選んでいないときの扱い：栄養が空なら未確認、手で入れた値は推定
const mealStatus=()=>en.v.status||(NUT.every(([k])=>en.v[k].trim()==='')?'未確認':'推定');
const enMsg=(m,bad)=>{const e=$('enMsg');e.textContent=m;e.classList.toggle('bad',!!bad);};

// ---------- 保存 ----------
function enBusy(x,on){x.busy=on;['enSave','enCancel','enClose'].forEach(i=>{$(i).disabled=on;});$('enForm').inert=on;if(!on&&enDlg().open)$('enSave').focus({preventScroll:true});}
async function entrySave(){
  if(!en||$('enSave').disabled)return;
  const c=entryCheck();
  if(c.bad.length){enMsg(c.bad.join('／'),true);return;}
  const cur=en,v=Object.assign({},cur.v),had=cur.pend&&pendAll().some(p=>p.ev===cur.pend.ev);
  enBusy(cur,true);enMsg('保存しています…');
  if(!DEMO&&!gCached())draftSave(true); // ログインの更新で画面が移っても、ここへ戻れるように
  let r;
  try{
    if(cur.type==='meal'){
      const n=NUT.map(([k])=>{const x=enNum(v[k]);return x==null?'':x;}),none=n.every(x=>x==='');
      const status=v.status||(none?'未確認':'推定');
      const basis=cur.picks.length?'アプリ入力：'+cur.picks.map(p=>p.basis+(p.q===1?'':' ×'+p.q)).join('、')+(NUT.some(([k])=>cur.touched[k])?'（値を手で修正）':''):'アプリ入力（本人の手入力）';
      const row=[cur.id,v.date,v.time,v.kind,v.content.trim(),...n,basis.slice(0,2000),status,true,'',''];
      r=await recWrite(cur.edit?{tab:'食事',op:'変更',id:cur.id,date:v.date,label:v.kind+'の訂正',same:mealSame(cur.edit),edit:x=>{if(v.date!==cur.edit.date)x[1]=v.date;if(v.time!==(cur.edit.time||''))x[2]=v.time;x[3]=v.kind;x[4]=v.content.trim();for(let i=0;i<4;i++)x[5+i]=n[i];x[10]=status;}}
        :{tab:'食事',op:'追加',id:cur.id,date:v.date,label:v.kind+'「'+v.content.trim().slice(0,20)+'」',row,form:enForm(cur)});
    }else{
      const kg=enNum(v.kg),row=[cur.id,v.date,v.when,kg,v.note.trim(),true,'',''];
      r=await recWrite(cur.edit?{tab:'体重',op:'変更',id:cur.id,date:v.date,label:v.when+'の体重の訂正',same:weightSame(cur.edit),edit:x=>{if(v.date!==cur.edit.date)x[1]=v.date;x[3]=kg;x[4]=v.note.trim();}}
        :{tab:'体重',op:'追加',id:cur.id,date:v.date,label:v.when+'の体重 '+fmt1(kg)+'kg',row,form:enForm(cur)});
    }
  }catch(e){r={kind:'failed',message:'保存できませんでした（'+(e&&e.message||e)+'）'};}
  finally{enBusy(cur,false);}
  cur.resume=false;
  if(en!==cur){if(r.kind==='saved')draftDrop(cur);toast(r.message,null,null,8000);return;}
  if(r.kind==='saved'){
    const edit=!!cur.edit,tab=cur.type==='meal'?'食事':'体重';
    draftDrop(cur);en=null;enDlg().close();
    if(v.date!==S.date&&!(edit&&v.date===cur.edit.date)){S.touched=true;if(inYear(ymOf(v.date)))applyDate(v.date);paintAll();}
    if(edit)toast('訂正を保存しました');
    else toast((DEMO?'見本に反映：':'保存しました：')+(tab==='食事'?v.kind:v.when+' '+fmt1(enNum(v.kg))+'kg'),'取り消す',async()=>{
      const x=await recWrite({tab,op:'取消',id:cur.id,date:v.date,label:tab+'の取り消し'});if(x.kind==='saved')recUndoToast('取り消しました',tab,cur.id,v.date);else toast(x.message,null,null,8000);});
    return;
  }
  if(r.kind==='unknown'||(r.kind==='conflict'&&r.ev)){ // 控えに移したので、入力画面は閉じる（同じ内容をもう一度送らせない）
    if(cur.edit)draftSave();else draftDrop(cur); // 訂正は、届いたと確かめられるまで直した内容を残す
    en=null;enDlg().close();show('day');toast(r.message,null,null,9000);return;
  }
  if(r.idHit&&!cur.edit&&confirm('すでに「'+r.idHit+'」が保存されています。別の記録として、もう1件追加しますか？\n（直したいときはキャンセルして、その記録を開いてください）')){
    draftDrop(cur);if(cur.pend){pendDrop(cur.pend.ev);cur.pend=null;const d=draftLoad(cur.type);cur.slot=!d||d.id===cur.id?cur.type:'form';} // 別の書きかけがあれば、それを上書きしない
    cur.id=recId(cur.type==='meal'?'食事':'体重',v.date);return entrySave();
  }
  if(had)pendAdd(cur.pend); // 送れなかったので、控えに戻す
  draftSave();
  enMsg(r.message,true);paintCheck();
}
const enForm=c=>({type:c.type,id:c.id,v:Object.assign({},c.v),picks:c.picks.slice(),touched:Object.assign({},c.touched)});
const sameN=(a,b)=>(a===''||a==null)?b==null:Number(a)===b;
const mealSame=m=>x=>gKey(x[1])===m.date&&String(x[3])===m.kind&&String(x[4])===m.content&&sameN(x[5],m.kcal)&&sameN(x[6],m.p)&&sameN(x[7],m.f)&&sameN(x[8],m.c)&&String(x[10])===m.status;
const weightSame=w=>x=>gKey(x[1])===w.date&&(String(x[2])||'朝')===w.when&&sameN(x[3],w.kg)&&String(x[4])===w.note;
async function entryCancel(){
  const b=$('enCancel');if(!en||!en.edit||b.disabled)return;
  if(!b.classList.contains('armed')){b.classList.add('armed');b.textContent='もう一度押すと取り消し';return;}
  const cur=en,tab=cur.type==='meal'?'食事':'体重';enBusy(cur,true);enMsg('取り消しています…');
  let r;try{r=await recWrite({tab,op:'取消',id:cur.id,date:cur.edit.date,label:tab+'の取り消し',same:(cur.type==='meal'?mealSame:weightSame)(cur.edit)});}
  catch(e){r={kind:'failed',message:'取り消せませんでした（'+(e&&e.message||e)+'）'};}finally{enBusy(cur,false);}
  if(en!==cur){toast(r.message,null,null,8000);return;}
  if(r.kind==='saved'){draftDrop(cur);en=null;enDlg().close();recUndoToast(tab+'の記録を取り消しました',tab,cur.id,cur.edit.date);}
  else{enMsg(r.message,true);b.classList.remove('armed');b.textContent='この記録を取り消す';}
}

// ---------- 目標 ----------
let goalSeen=null,goalBusy=false;
function openGoal(){
  if(!DEMO&&!gDest()){openEntry('weight');return;}
  const d=S.cache[ymOf(S.date)]||S.cache[ymOf(S.today)];
  if(!d){toast('記録を読み込んでから開いてください');return;}
  const s=d.settings;goalSeen=DEMO?null:GOAL_KEYS.map(k=>s[k]);
  $('goalForm').innerHTML=[['kcal','1日のカロリー','kcal'],['p','P たんぱく質','g'],['f','F 脂質','g'],['c','C 炭水化物','g'],['weight','目標体重','kg']].map(([k,l,u])=>`<label class="ef"><span>${l}</span><span class="eu"><input type="text" inputmode="decimal" data-goal="${k}" value="${s[k]==null?'':s[k]}" autocomplete="off">${u}</span></label>`).join('');
  $('goalMsg').textContent='';goalHint();
  $('goalDlg').showModal();$('goalTitle').focus();
}
const goalVals=()=>GOAL_KEYS.map(k=>enNum(document.querySelector('[data-goal="'+k+'"]').value));
function goalHint(){const [k,p,f,c]=goalVals(),ok=[p,f,c].every(x=>x!=null&&!Number.isNaN(x));$('goalHint').textContent=ok?'PFCの合計 '+fmt(p*4+f*9+c*4)+' kcal'+(k!=null&&Math.abs(p*4+f*9+c*4-k)>k*0.1?'（カロリーの目標と離れています）':''):'';}
async function goalSubmit(){
  const v=goalVals(),m=$('goalMsg'),b=$('goalSave');
  if(v.some(x=>x==null||Number.isNaN(x)||x<=0)){m.textContent='すべて0より大きい数字で入れてください';return;}
  if(v[0]<500||v[0]>10000||v[4]<20||v[4]>300){m.textContent='カロリー（500〜10,000）と体重（20〜300）を確かめてください';return;}
  const lock=on=>{goalBusy=on;b.disabled=$('goalClose').disabled=on;$('goalForm').inert=on;};lock(true);m.textContent='保存しています…';
  let r;try{r=await goalSave(v,goalSeen);}finally{lock(false);}
  if(r.kind==='saved'){startMark('goal');$('goalDlg').close();toast('目標を保存しました');paintStart();}else m.textContent=r.message;
}

// ---------- はじめの案内（記録がまだない人にだけ） ----------
function startState(){try{return JSON.parse(enStore.getItem(LS_START)||'{}')||{};}catch(_){return {};}}
function startMark(k){if(window.pnLoggedOut)return;const s=startState();s[k]=1;try{enStore.setItem(LS_START,JSON.stringify(s));}catch(_){}}
function paintStart(){
  const box=$('startCard'),ds=gDest(),st=startState();if(!box)return;
  const ms=Object.keys(S.cache).map(k=>S.cache[k]),any=f=>ms.some(d=>(d[f]||[]).length);
  const w=any('weights'),m=any('meals')||any('training');
  const on=!DEMO&&ds&&!st.hide&&S.cache[ymOf(S.today)]&&!(w&&m);
  if(!on){box.hidden=true;if(ds&&w&&m&&!st.hide)startMark('hide');return;}
  const row=(done,t,a)=>`<button type="button" data-start="${a}"${done?' class="ok"':''}><i aria-hidden="true">${done?'✓':''}</i>${t}${done?'<span class="sr">（済み）</span>':''}</button>`;
  box.hidden=false;
  box.innerHTML='<h3><span>はじめの3つ</span><button class="a" type="button" data-start="hide">閉じる</button></h3>'+row(!!st.goal,'目標を決める','goal')+row(w,'体重を記録する','weight')+row(m,'食事を記録する','meal');
}

// ---------- 操作 ----------
function entryInit(){
  const dl=enDlg();
  [dl,$('goalDlg')].forEach(d=>['touchstart','touchmove','touchend'].forEach(t=>d.addEventListener(t,e=>e.stopPropagation(),{passive:true})));
  dl.addEventListener('cancel',e=>{e.preventDefault();closeEntry();});
  // Esc を続けて押すと、ブラウザは cancel を無視して閉じる。保存中は Esc 自体を止め、それでも閉じたら開き直す
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&((en&&en.busy)||goalBusy||teBusy)){e.preventDefault();e.stopImmediatePropagation();}},true);
  dl.addEventListener('close',()=>{if(!en||dl.open)return;if(en.busy)dl.showModal();else{draftSave();en=null;paintPend();}});
  $('goalDlg').addEventListener('close',()=>{if(goalBusy&&!$('goalDlg').open)$('goalDlg').showModal();});
  // ログイン画面から「戻る」で、保存中のまま止まった画面が戻ってきたら読み直す（入力は下書きから戻る）
  addEventListener('pageshow',e=>{if(e.persisted&&((en&&en.busy)||goalBusy||teBusy))location.reload();});
  $('enClose').addEventListener('click',()=>closeEntry());
  $('enSave').addEventListener('click',entrySave);$('enCancel').addEventListener('click',entryCancel);
  $('goalDlg').addEventListener('cancel',e=>{if(goalBusy)e.preventDefault();});
  $('goalClose').addEventListener('click',()=>$('goalDlg').close());$('goalSave').addEventListener('click',goalSubmit);$('goalForm').addEventListener('input',goalHint);
  $('enForm').addEventListener('input',e=>{
    if(!en)return;const t=e.target,v=en.v;
    if(t.id==='enDate')v.date=t.value;else if(t.id==='enTime')v.time=t.value;
    else if(t.id==='enContent'){v.content=t.value;en.touched.content=1;}
    else if(t.id==='enKg')v.kg=t.value;else if(t.id==='enNote')v.note=t.value;
    else if(t.dataset.nut){v[t.dataset.nut]=t.value;handMark(t.dataset.nut);}
    else if(t.id==='enQ'){en.q=t.value;paintChoices();return;}
    enMsg('');paintCheck();draftSave();
  });
  $('enForm').addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||!en)return;const v=en.v,d=b.dataset;
    if(d.seg){v[d.seg]=d.val;if(d.seg==='status')en.touched.status=1;[...b.parentNode.children].forEach(x=>x.setAttribute('aria-pressed',x===b));}
    else if(d.etab){en.tab=d.etab;[...b.parentNode.children].forEach(x=>x.setAttribute('aria-pressed',x===b));paintChoices();return;}
    else if(d.pick!=null){const y=$('enList').scrollTop;pickAdd(en.choices[+d.pick]);$('enList').scrollTop=y;const f=$('enList').querySelector('[data-pick="'+d.pick+'"]');if(f)f.focus({preventScroll:true});return;}
    else if(d.q!=null){const p=en.picks[+d.q],note=pickChange(()=>{p.q=r1(p.q+Number(d.d));if(p.q<=0)en.picks.splice(+d.q,1);});
      paintEntry(note);draftSave();const f=$('enForm').querySelector('[data-q="'+d.q+'"][data-d="'+d.d+'"]')||$('enQ');if(f)f.focus({preventScroll:true});return;}
    else if(d.step){const n=enNum(v.kg),l=lastWeight(v.date,en.id);v.kg=fmt1(Math.max(0,(n==null||Number.isNaN(n)?(l?l.kg:60):n)+Number(d.step)));$('enKg').value=v.kg;}
    else if(d.wnote){const a=v.note.split('・').filter(Boolean),i=a.indexOf(d.wnote);if(i<0)a.push(d.wnote);else a.splice(i,1);v.note=a.join('・');$('enNote').value=v.note;b.setAttribute('aria-pressed',i<0);}
    else if(d.dup){const w=weightAt(v.date,v.when);if(w){const x=en;en=null;draftDrop(x);openEntry('weight',{item:w});}return;}
    else return;
    enMsg('');paintCheck();draftSave();
  });
  document.addEventListener('click',e=>{
    const b=e.target.closest&&e.target.closest('[data-add],[data-meal],[data-weight],[data-start]');if(!b)return;const d=b.dataset;
    enToday();
    if(d.add)return openEntry(d.add);
    if(d.weight){const ws=((S.cache[ymOf(S.date)]||{}).weights||[]).filter(x=>x.date===S.date&&x.when===d.weight),w=ws[0];
      if(ws.length>1){toast('この日の'+d.weight+'の体重が'+ws.length+'件あります。一覧から選んで直してください','一覧を開く',()=>{S.listYm=ymOf(S.date);S.type='朝夜体重';show('list');paintAll();});return;}
      return openEntry('weight',w?{item:w}:{when:d.weight});}
    if(d.meal){const m=Object.keys(S.cache).map(k=>S.cache[k].meals.find(x=>x.id===d.meal)).find(Boolean);if(m)openEntry('meal',{item:m});return;}
    if(d.start==='hide'){startMark('hide');paintStart();}else if(d.start==='goal')openGoal();else openEntry(d.start);
  });
  setInterval(()=>{if(document.visibilityState==='visible'&&!pnEditing())enToday();},30000);
  addEventListener('pagehide',()=>{if(en&&enHasInput()&&!(en.busy&&!en.edit&&pendAll().some(p=>p.id===en.id)))draftSave();teKeepOpen();});
  // ログインの更新から戻ったら、書きかけの画面へ戻す
  setTimeout(()=>{const d=gDest()&&draftSlots().map(draftLoad).filter(x=>{if(!x||!x.pend||pendAll().some(p=>p.ev===x.pend.ev))return !!x;draftDrop(x);return false;}).find(x=>x.resume);if(d)openEntry(d.type,{resume:d});else if(gDest())teResume();},0);
}
