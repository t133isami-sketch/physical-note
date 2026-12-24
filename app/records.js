// Physical Note（app/ 版）：記録1件の保存（食事・体重・トレーニングの訂正と取消・目標）。index.html の本体のすぐ後に読み込む。
// 約束：
// - 対象の1行と監査ログ1行を、1つの batchUpdate で同時に書く（片方だけにはならない）。書く直前に読み、書いた後に読み戻して確かめる。
// - 結果は saved／failed（書いていないことが確か）／unknown（届いたか分からない）／conflict の4つ。unknown を saved とも failed とも言わない。
// - unknown の記録は端末に控え（pending）を残し、本人が「確かめる」を押したときに GET だけで照合する。自動では送り直さない。
// - 取消は行を消さず「有効」を FALSE にする。訂正は同じ記録ID。書き込みの形は index.html の gRecBatchOk でも確かめる。
'use strict';
const LS_PEND='pn.app.pending.v1';
const REC_UNK='保存できたか確かめられませんでした。電波のよいところで「確かめる」を押してください（自動では送り直しません）';
const recBusy=new Set();
// 画面と同じ決まり：FALSE だけを取消とみなす（空欄は有効）
const recOn=c=>{if(!gHas(c))return true;const v=c.userEnteredValue;return !(v.boolValue===false||(typeof v.stringValue==='string'&&v.stringValue.trim().toUpperCase()==='FALSE'));};

// ---------- 控え（送ったが結果を確かめていない記録） ----------
function pendAll(){try{const a=JSON.parse(localStorage.getItem(LS_PEND)||'[]');return Array.isArray(a)?a.filter(p=>p&&typeof p.sid==='string'&&typeof p.ev==='string'&&typeof p.id==='string'):[];}catch(_){return [];}}
function pendWrite(a){if(window.pnLoggedOut)return false;try{if(a.length)localStorage.setItem(LS_PEND,JSON.stringify(a));else localStorage.removeItem(LS_PEND);return true;}catch(_){return false;}}
const pendAdd=p=>pendWrite(pendAll().filter(x=>x.ev!==p.ev).concat([p]));
const pendDrop=ev=>pendWrite(pendAll().filter(x=>x.ev!==ev));
const pendHere=()=>{const d=gDest();return d?pendAll().filter(p=>p.sid===d.id):[];};

// ---------- 読み取り ----------
// 対象タブの全行と、監査ログの見出し・イベントID列だけを読む
async function recRead(sid,tab){
  const goal=tab==='設定',n=goal?3:G_REC_TABS[tab].n;
  const r=await gFetch(gSsBase(sid)+'?ranges='+encodeURIComponent("'"+tab+"'!A1:"+gExCol(n-1)+(goal?'6':''))+'&ranges='+encodeURIComponent("'"+G_AU_TAB+"'!A1:I1")+'&ranges='+encodeURIComponent("'"+G_AU_TAB+"'!A1:A")
    +'&fields='+encodeURIComponent('sheets(properties(sheetId,title),data(startRow,startColumn,rowData(values(userEnteredValue,userEnteredFormat.numberFormat))))'));
  const sh=t=>{const x=(r&&Array.isArray(r.sheets)?r.sheets:[]).filter(s=>s&&s.properties&&s.properties.title===t);return x.length===1?x[0]:null;};
  const rows=g=>{const o=(g&&Array.isArray(g.rowData)?g.rowData:[]).map(x=>x&&Array.isArray(x.values)?x.values:[]);while(o.length&&!o[o.length-1].some(gHas))o.pop();return o;};
  const t=sh(tab),a=sh(G_AU_TAB);if(!t||!a)return null;
  const ad=Array.isArray(a.data)?a.data:[],td=Array.isArray(t.data)?t.data:[];
  if(td.length!==1||ad.length!==2||(td[0].startRow||0)||(td[0].startColumn||0))throw new Error('読み取りの形が想定と違います');
  return {sheet:t.properties.sheetId,rows:rows(td[0]),au:a.properties.sheetId,auHead:(rows(ad[0])[0]||[]),evs:rows(ad[1]).map(x=>gStrOf(x[0]))};
}
function recIssue(s,tab){
  if(!s)return '「'+tab+'」「'+G_AU_TAB+'」のタブが見つからないため、保存していません';
  const want=G_EX_HEAD[tab],h=s.rows[0]||[];
  if(!want.every((w,i)=>gExNorm(gStrOf(h[i]))===gExNorm(w))||!G_AU_HEAD.every((w,i)=>gExNorm(gStrOf(s.auHead[i]))===gExNorm(w)))return 'シートの見出し（1行目）が変わっているため、保存していません。見出しを元に戻してからお試しください';
  return '';
}
// 有効な行だけを、読みやすい値で返す
const recRows=(s,tab)=>{const sp=G_REC_TABS[tab];return s.rows.slice(1).filter(r=>recOn(r[sp.on])).map(r=>recVals(r,tab));};
function recVals(r,tab){const sp=G_REC_TABS[tab],a=[];for(let i=0;i<sp.n;i++)a.push(r[i]||{});return teRowValues(a,sp.kind);}

// 書いてよいかの、記録どうしの決まり（体重は1日の朝・夜に1件ずつ／同じ日にオフと実施を両方は持たない）
function recRule(s,tab,v){
  const on=recRows(s,tab).filter(x=>x[0]!==v[0]&&gKey(x[1])===gKey(v[1]));
  const w=x=>String(x[2]).trim()||'朝'; // 朝夜の空欄は、画面と同じく朝とみなす
  if(tab==='体重'&&on.some(x=>w(x)===w(v)))return {kind:'conflict',message:gKey(v[1]).slice(5).replace('-','/')+' の'+w(v)+'の体重は、すでに記録されています。最新の記録を読み込みました。訂正するときは、その記録を開いてください'};
  if(tab==='トレーニング'){const off=v[2]==='オフ',x=on.find(y=>(y[2]==='オフ')!==off&&String(y[2]).trim()!=='');if(x)return {kind:'conflict',message:'同じ日に'+(off?'トレーニング':'オフ（休養日）')+'の記録があるため、保存していません'};}
  return null;
}

// ---------- 書き込み ----------
// o = {tab, op:'追加'|'変更'|'取消'|'復元', id, date, label, row（追加する行）, same(値)→開いたときと同じか, edit(値)→直す, form（控えに残す入力内容）}
async function recWrite(o){
  const ng=(m,x)=>Object.assign({kind:'failed',message:m},x);
  if(DEMO)return demoWrite(o);
  if(PN_STOP())return ng(G_STOP_MSG);
  const ds=gDest(),sp=G_REC_TABS[o.tab];
  if(!ds)return ng('記録シートにつないでから保存してください');
  if(!sp||!o.id)return ng('記録IDが読めないため、保存していません。再読み込みしてからお試しください');
  if(!gDestYearOk(ds,o.date))return ng('この記録シートは'+ds.year+'年分です。日付を確かめてください');
  const locks=gTrLocks();
  if(!locks)return ng('このブラウザーでは同時の保存を防げないため、保存していません。ブラウザーを最新にしてください');
  if(recBusy.has(o.id))return ng('同じ記録を保存している途中です');
  recBusy.add(o.id);
  try{return await locks.request('pn-bridge-save:'+ds.id,{mode:'exclusive'},()=>recWriteLocked(o,ds,sp));}
  catch(e){return ng('保存の準備ができませんでした（'+(e&&e.message||e)+'）');}
  finally{recBusy.delete(o.id);}
}
async function recWriteLocked(o,ds,sp){
  const ng=(m,x)=>Object.assign({kind:'failed',message:m},x);
  if(ds.own&&gTabsP)await gTabsP;
  let s;
  // 訂正は行の位置で書くので、先に印を見てから行を読む（逆だと、読んだ後に移動が終わったのを見落とす）。
  // 印を見てから送るまでを12秒に限り、移動する側は印を付けて20秒待ってから行を消すので、すれ違わない。別の端末が年の移動で行を消しているあいだは保存しない
  const took=gSince();
  try{
    const lk=o.op==='追加'?{}:gLockOf(await gMeta(ds.id));if(lk.busy)return ng('別の端末で記録の移動・リセット・復元をしているため、保存していません。終わってからもう一度保存してください');
    // 古い印は先に消す。止まっていた端末が後から動き出しても、行の削除は送信ごと失敗する
    if(lk.id!=null&&ds.own)await gFetch(gSsBase(ds.id)+':batchUpdate',{method:'POST',body:JSON.stringify({requests:[{deleteSheet:{sheetId:lk.id}}]})});
    s=await recRead(ds.id,o.tab);}catch(e){return ng('シートを読めなかったため、保存していません（'+(e&&e.message||'通信を確かめてください')+'）');}
  const bad=recIssue(s,o.tab);if(bad)return ng(bad);
  const hits=[];s.rows.forEach((r,i)=>{if(i&&gStrOf(r[0])===o.id)hits.push(i);});
  const now=jstText(),add=o.op==='追加';
  let first,before=null,after,want;
  if(add){
    after=o.row.slice();after[sp.made]=after[sp.upd]=now;
    if(hits.length){ // 前に送ったものが届いていた：同じ内容なら保存済み、違えば何もしない
      const old=recVals(s.rows[hits[0]],o.tab);
      if(hits.length===1&&recSameRow(old,after,sp,true)&&s.evs.includes('EV-'+o.id)){pendDrop('EV-'+o.id);return recSaved(o);}
      return {kind:'conflict',message:'同じ記録IDの別の内容がシートにあります。シートを確かめてください（送り直しません）',idHit:o.tab==='食事'?old[3]+' '+old[4]+(old[5]===''?'':' '+old[5]+'kcal'):old[2]+' '+old[3]+'kg'};
    }
    const last=s.rows[s.rows.length-1];
    if(s.rows.length>1&&!gStrOf(last[0]))return ng('「'+o.tab+'」の最後の行に記録IDがないため、保存していません。シートの一番下の行を確かめてください');
    const rule=recRule(s,o.tab,after);if(rule){if(rule.kind==='conflict')recRefresh();return rule;}
    want=after.map((v,i)=>sp.kind[i]==='d'?gDV(gSerialDate(v),'d'):sp.kind[i]==='t'?gDV(gSerialTime(v),'t'):gCV(v));
    if(after.some((v,i)=>sp.kind[i]&&!Number.isFinite(want[i].userEnteredValue.numberValue)))return ng('日付を確かめてください');
    first={appendCells:{sheetId:s.sheet,rows:[{values:want}],fields:G_FIELDS}};
  }else{
    if(hits.length!==1)return ng(hits.length?'同じ記録IDの行が'+hits.length+'件あるため、保存していません。シートを確かめてください':'この記録はシートに見つかりませんでした。再読み込みしてください',{stale:true});
    const idx=hits[0],old=[];for(let i=0;i<sp.n;i++)old.push(s.rows[idx][i]||{});
    if(old.some(c=>c.userEnteredValue&&c.userEnteredValue.formulaValue!==undefined))return ng('この行には数式が入っているため、アプリでは直せません。シートで直してください');
    before=teRowValues(old,sp.kind);
    if(recOn(old[sp.on])!==(o.op!=='復元')){recRefresh();return ng(o.op==='復元'?'この記録はすでに有効です':'この記録はすでに取り消されています',{stale:true});}
    if(o.same&&!o.same(before)){recRefresh();return ng('この記録は、別の端末やMuseで変わっています。上書きを防ぐため保存していません。閉じて開き直してください',{stale:true});}
    after=before.slice();
    if(o.op==='変更')o.edit(after);else after[sp.on]=o.op==='復元';
    after[sp.upd]=now;
    // 訂正は、日付・朝夜・区分を変えたときだけ重なりを見る（前から重なっている行も直せるように）
    if(o.op==='復元'||(o.op==='変更'&&(gKey(after[1])!==gKey(before[1])||after[2]!==before[2]))){const rule=recRule(s,o.tab,after);if(rule){recRefresh();return rule;}}
    // 変えていないセルは、読み取った値と表示形式のまま書き戻す
    want=after.map((v,i)=>i===sp.upd?gDV(gSerialTime(now),'t'):v===before[i]?teKeepCell(old[i]):sp.kind[i]==='d'?gDV(gSerialDate(v),'d'):gCV(v));
    first={updateCells:{range:{sheetId:s.sheet,startRowIndex:idx,endRowIndex:idx+1,startColumnIndex:0,endColumnIndex:sp.n},rows:[{values:want}],fields:G_FIELDS}};
  }
  if(!add&&took()>12000)return ng('通信に時間がかかったため、保存していません。もう一度保存してください');
  const ev=add?'EV-'+o.id:'EV-EDIT-'+gRand(12);
  return recSend({o,ds,s,ev,first,before,after,now,verify:async()=>recVerify(ds.id,o.tab,o.id,ev,after)});
}
// 監査ログ1行を足して送り、読み戻す。o・before・after は監査に残す
async function recSend({o,ds,s,ev,first,before,after,now,verify}){
  const ng=m=>({kind:'failed',message:m});
  const au=[gCV(ev),gDV(gSerialTime(now),'t'),gCV(o.op),gCV(o.tab),gCV(o.id),before?gCV(JSON.stringify(before)):{},gCV(JSON.stringify(after)),gCV('アプリ'),gCV('成功')];
  const body=JSON.stringify({requests:[first,{appendCells:{sheetId:s.au,rows:[{values:au}],fields:G_FIELDS}}]});
  const pend={sid:ds.id,tab:o.tab,op:o.op,id:o.id,ev,date:o.date,label:o.label||o.tab,after,at:Date.now(),form:o.form||null};
  if(!pendAdd(pend))return ng('この端末に控えを残せないため、送っていません（保存容量かプライベートモードを確かめてください）');
  if(o.op==='追加'&&o.form)draftSent(o.id);
  gRecTicket={sid:ds.id,body,tab:o.tab,sheet:s.sheet,au:s.au,id:o.id,op:o.op,ev};
  try{await gFetch(gSsBase(ds.id)+':batchUpdate',{method:'POST',body});}
  catch(e){
    const st=e&&e.status;
    if((e&&(e.relogin||e.blocked))||(st>=400&&st<500&&st!==408&&st!==429)){pendDrop(ev);return ng('保存できませんでした（'+(e&&e.message||st)+'）。シートは変わっていません');}
  }finally{gRecTicket=null;}
  const v=await verify().catch(()=>'unknown');
  if(v==='same'){pendDrop(ev);return recSaved(o);}
  paintPend();
  if(v==='conflict'||v==='later')return {kind:'conflict',message:'保存した行を確かめたところ、内容が違っていました。別の端末と同時に変わった可能性があります。シートと監査ログを確かめてください',ev};
  return {kind:'unknown',message:REC_UNK,ev};
}
function recSameRow(a,b,sp,loose){return b.every((v,i)=>(loose&&(i===sp.made||i===sp.upd))||(sp.kind[i]==='d'?gKey(a[i])===gKey(v):a[i]===v||(v===''&&a[i]==='')));}
// 照合（GET だけ）：same＝行も監査もある／none＝監査がない／conflict＝監査はあるが行の内容が違う
async function recVerify(sid,tab,id,ev,after){
  const s=await recRead(sid,tab);if(!s)return 'unknown';
  if(tab==='設定')return s.evs.includes(ev)?(after.every((v,i)=>teNum((s.rows[i+1]||[])[1])===v)?'same':'conflict'):'none';
  const sp=G_REC_TABS[tab],hit=s.rows.slice(1).filter(r=>gStrOf(r[0])===id);
  if(!s.evs.includes(ev))return 'none';
  return hit.length===1&&recSameRow(recVals(hit[0],tab),after,sp)?'same':hit.length===1&&ev==='EV-'+id?'later':'conflict'; // later＝追加は届いていて、その後に変わった
}
function recRefresh(){try{const p=refresh();if(p&&p.catch)p.catch(()=>{});}catch(_){}}
function recSaved(o){recRefresh();paintPend();return {kind:'saved',message:(o.label||o.tab)+'を保存しました'};}

// 控えを1件確かめる。見つかれば控えを消し、なければ本人がもう一度入力画面から保存できる（同じ記録IDなので二重にならない）
async function pendCheck(ev){
  const p=pendAll().find(x=>x.ev===ev),d=gDest();if(!p||!d||p.sid!==d.id)return {kind:'unknown',message:'保存したときの記録シートとつながっていないため、確かめられません'};
  let v;try{const locks=gTrLocks(),f=()=>recVerify(p.sid,p.tab,p.id,p.ev,p.after);v=locks?await locks.request('pn-bridge-save:'+p.sid,{mode:'exclusive'},f):await f();}
  catch(e){return {kind:'unknown',message:'確かめられませんでした（'+(e&&e.message||'通信を確かめてください')+'）'};}
  if(v==='same'){pendDrop(ev);draftSettled(p);recRefresh();return {kind:'saved',message:p.label+'は保存されていました'};}
  if(v==='later'){pendDrop(ev);recRefresh();return {kind:'saved',message:p.label+'は保存されていました（その後に変わっています）'};}
  if(v==='none')return {kind:'none',message:'シートに届いていませんでした'};
  return {kind:'conflict',message:'シートの内容が、送った内容と違います。その後に変わったか、同時に変わった可能性があります。シートを確かめてください'};
}

// ---------- 目標（設定 B2:B6） ----------
const GOAL_KEYS=['kcal','p','f','c','weight'],GOAL_HEAD=['kcal目標','P目標','F目標','C目標','体重目標'];
async function goalSave(vals,seen){
  const ng=m=>({kind:'failed',message:m});
  if(DEMO){Object.keys(demoMem).forEach(ym=>GOAL_KEYS.forEach((k,i)=>{demoMem[ym].settings[k]=vals[i];}));demoTouch();return {kind:'saved',message:'目標を保存しました'};}
  const ds=gDest(),locks=gTrLocks();
  if(!ds)return ng('記録シートにつないでから保存してください');
  if(!locks)return ng('このブラウザーでは同時の保存を防げないため、保存していません');
  return locks.request('pn-bridge-save:'+ds.id,{mode:'exclusive'},async()=>{
    if(ds.own&&gTabsP)await gTabsP;
    let s;try{s=await recRead(ds.id,'設定');}catch(e){return ng('シートを読めなかったため、保存していません（'+(e&&e.message||'')+'）');}
    const bad=recIssue(s,'設定');if(bad)return ng(bad);
    if(!GOAL_HEAD.every((h,i)=>gExNorm(gStrOf((s.rows[i+1]||[])[0])).indexOf(h)===0))return ng('「設定」タブの目標の並びが変わっているため、保存していません');
    const cells=GOAL_KEYS.map((_,i)=>(s.rows[i+1]||[])[1]||{});
    if(cells.some(c=>c.userEnteredValue&&c.userEnteredValue.formulaValue!==undefined))return ng('目標のセルに数式が入っているため、アプリでは変えられません。シートで直してください');
    const before=cells.map(teNum);
    if(seen&&before.some((v,i)=>v!==seen[i])){recRefresh();return ng('目標が別の端末やMuseで変わっています。閉じて開き直してください');}
    const o={tab:'設定',op:'変更',id:'設定B2:B6',date:jstToday(),label:'目標'},ev='EV-EDIT-'+gRand(12);
    return recSend({o,ds,s,ev,before,after:vals,now:jstText(),
      first:{updateCells:{range:{sheetId:s.sheet,startRowIndex:1,endRowIndex:6,startColumnIndex:1,endColumnIndex:2},rows:vals.map(v=>({values:[{userEnteredValue:{numberValue:v}}]})),fields:G_FIELDS}},
      verify:()=>recVerify(ds.id,'設定',o.id,ev,vals)});
  }).catch(e=>ng('保存できませんでした（'+(e&&e.message||e)+'）'));
}

// ---------- 見本（?demo）：画面のメモリの中だけ ----------
const demoGone=[]; // 見本で取り消した記録（戻せるように）
function demoMonthOf(k){const ym=ymOf(k);return demoMem[ym]||(demoMem[ym]=demoMonth(ym));}
function demoTouch(){Object.keys(demoMem).forEach(ym=>{if(S.cache[ym]){S.cache[ym]=demoMem[ym];S.raw[ym]=JSON.stringify(demoMem[ym]);}});paintAll();}
const demoList={'食事':'meals','体重':'weights','トレーニング':'training'};
const recToItem={
  '食事':v=>({id:v[0],date:v[1],time:String(v[2]).slice(0,5),kind:v[3],content:v[4],kcal:v[5]===''?null:v[5],p:v[6]===''?null:v[6],f:v[7]===''?null:v[7],c:v[8]===''?null:v[8],basis:v[9],status:v[10]}),
  '体重':v=>({id:v[0],date:v[1],when:v[2],kg:v[3],note:v[4]}),
  'トレーニング':v=>({id:v[0],date:v[1],kind:v[2],part:v[3],minutes:v[4]===''?null:v[4],hours:v[5]===''?null:v[5],start:v[6],memo:v[7],sets:v[12]===''?null:v[12],detail:v[13]})};
const itemToRec={
  '食事':m=>[m.id,m.date,m.time,m.kind,m.content,...['kcal','p','f','c'].map(f=>m[f]==null?'':m[f]),m.basis||'',m.status,true,'',''],
  '体重':w=>[w.id,w.date,w.when,w.kg,w.note,true,'',''],
  'トレーニング':t=>[t.id,t.date,t.kind,t.part,t.minutes==null?'':t.minutes,t.hours==null?'':t.hours,t.start,t.memo,true,'','','アプリ入力',t.sets==null?'':t.sets,t.detail]};
function demoWrite(o){
  const key=demoList[o.tab];
  const put=(v)=>{const d=demoMonthOf(v[1]);d[key].push(recToItem[o.tab](v));};
  const fix=k=>{const d=demoMonthOf(k),i=d.days.findIndex(x=>x.date===k),dn={};if(d.days[i].done)dn[k]=true;d.days[i]=gDayRow(k,d.meals,d.weights,d.training,dn);};
  const dup=v=>o.tab==='体重'&&demoMonthOf(v[1]).weights.some(w=>w.id!==v[0]&&w.date===v[1]&&w.when===v[2]);
  const sameDay={kind:'conflict',message:'この日の体重は、すでに記録されています。訂正するときは、その記録を開いてください'};
  if(o.op==='追加'){if(dup(o.row))return sameDay;put(o.row);fix(o.date);}
  else if(o.op==='復元'){const i=demoGone.findIndex(g=>g.v[0]===o.id);if(i<0)return {kind:'failed',message:'見つかりませんでした'};if(dup(demoGone[i].v))return sameDay;put(demoGone.splice(i,1)[0].v);fix(o.date);}
  else{
    const d=Object.keys(demoMem).map(k=>demoMem[k]).find(m=>m[key].some(x=>x.id===o.id))||demoMonthOf(o.date),i=d[key].findIndex(x=>x.id===o.id);if(i<0)return {kind:'failed',message:'見つかりませんでした'};
    const v=itemToRec[o.tab](d[key][i]);
    if(o.op==='変更'){const w=v.slice();o.edit(w);if(dup(w))return sameDay;d[key].splice(i,1);put(w);fix(w[1]);}else{d[key].splice(i,1);demoGone.push({tab:o.tab,v});}
    fix(v[1]);
  }
  demoTouch();
  return {kind:'saved',message:'見本に反映しました（この画面の中だけ）'};
}
const demoPrepare=async q=>({kind:'ok',payload:{id:q.id,row:q.row.slice()}});
const demoSave=async p=>{if(!demoMonthOf(p.row[1]).training.some(t=>t.id===p.id))demoWrite({tab:'トレーニング',op:'追加',id:p.id,date:p.row[1],row:p.row});return {kind:'saved',message:'見本に反映しました（この画面の中だけ）'};};

// ---------- 知らせ ----------
let toastT=0;
function toast(msg,act,fn,ms){
  const t=$('toast');clearTimeout(toastT);t.innerHTML='';
  const s=document.createElement('span');s.textContent=msg;t.appendChild(s);
  if(act){const b=document.createElement('button');b.type='button';b.textContent=act;b.addEventListener('click',()=>{t.classList.remove('on');fn();});t.appendChild(b);}
  t.classList.add('on');toastT=setTimeout(()=>t.classList.remove('on'),ms||(act?8000:3000));
}
// 取り消した直後に「元に戻す」を出す
function recUndoToast(msg,tab,id,date){toast(msg,'元に戻す',async()=>{const r=await recWrite({tab,op:'復元',id,date,label:tab+'の記録'});toast(r.kind==='saved'?'元に戻しました':r.message,null,null,r.kind==='saved'?3000:8000);});}
// 直しはじめる前に止めるもの：確かめていない訂正があるとき、年別ファイルに移した記録のとき
function recHold(id){
  if(DEMO)return false;
  if(pendAll().some(p=>p.id===id&&p.op==='変更')){toast('前の訂正が保存できたか未確認です。先に「確かめる」を押してください',null,null,6000);return true;}
  if(gBoth.has(id)){toast('前の年の記録の移動が途中です。先に「記録シート」から移動を終えてください',null,null,6000);return true;}
  const y=gArch.get(id);if(!y||!gYears[y])return false;
  toast('この記録は'+y+'年のシートに移してあります。直すときはシートで','シートを開く',()=>window.open('https://docs.google.com/spreadsheets/d/'+gYears[y]+'/edit','_blank','noopener'));return true;
}
// 結果が分からない記録の帯（今日の画面の上）
function paintPend(){
  const box=$('pendBar');if(!box)return;const a=DEMO?[]:pendAll(),sid=(gDest()||{}).id;box.hidden=!a.length;
  box.innerHTML=a.map(p=>`<div class="prow"><span><b>保存できたか未確認${p.sid===sid?'':'（前につないでいたシート）'}</b>${esc(p.label)}</span><button type="button" data-pcheck="${esc(p.ev)}">確かめる</button></div>`).join('');
}
document.addEventListener('click',async e=>{
  const b=e.target.closest&&e.target.closest('[data-pcheck]');if(!b)return;
  b.disabled=true;b.textContent='確認中…';
  const p=pendAll().find(x=>x.ev===b.dataset.pcheck),r=await pendCheck(b.dataset.pcheck);
  if(r.kind==='saved'){toast(r.message);paintPend();return;}
  b.disabled=false;b.textContent='確かめる';
  if(r.kind==='none'&&p){
    if(p.form&&p.op==='追加'){if(confirm(r.message+'。入力した内容を開いて、もう一度保存しますか？'))openEntry(p.form.type,{form:p.form,pend:p});
      else if(confirm('この入力を消しますか？\n'+p.label+'\n（キャンセルすると、残しておきます）')){pendDrop(p.ev);paintPend();}}
    else if(p.op==='変更'&&p.tab===G_TR_TAB&&p.form&&confirm(r.message+'。直した内容を開いて、もう一度保存しますか？')){pendDrop(p.ev);paintPend();teRestore(p.form,'もう一度「保存する」を押してください');}
    else if(p.op==='変更'&&draftLoad('edit:'+p.id)&&confirm(r.message+'。直した内容を開いて、もう一度保存しますか？')){const d=draftLoad('edit:'+p.id);pendDrop(p.ev);paintPend();openEntry(d.type,{resume:d,again:true});}
    else if(confirm(r.message+(p.form&&p.tab===G_TR_TAB?'。この知らせと、直した内容を消しますか？':'。この知らせを消しますか？（もう一度行うときは、記録を開いて操作してください）'))){pendDrop(p.ev);paintPend();}
  }else if(r.kind==='conflict'){if(confirm(r.message+'。この知らせを消しますか？')){pendDrop(p.ev);paintPend();}}
  else if(p&&p.sid!==(gDest()||{}).id){if(confirm(r.message+'。この知らせを消しますか？')){pendDrop(p.ev);paintPend();}}
  else toast(r.message,null,null,6000);
});
