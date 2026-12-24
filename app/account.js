// Physical Note（app/ 版）：設定（アカウント・書き出し・取り消した記録・ログアウト）と、新しい版の知らせ
'use strict';
// ---------- アカウント ----------
async function paintAccount(){
  const a=$('acName'),d=gDest();
  $('acSheet').textContent=d?d.title+(d.own?'（このアプリが作成）':'（'+d.year+'年）'):'未接続';
  $('acBox').hidden=!GMODE();$('acOut').hidden=false;
  if(!gCached()){a.textContent='ログインの期限が切れています';return;}
  a.textContent='確認中…';
  try{const r=await gFetch(G_ABOUT);a.textContent=r&&r.user&&r.user.emailAddress||'確認できませんでした';}catch(_){a.textContent='確認できませんでした';}
}
// 端末にだけある、まだシートに入っていないもの
function localLeft(){
  const o=[];
  if(pendAll().length)o.push('保存できたか未確認の記録 '+pendAll().length+'件');
  try{if(Object.keys(localStorage).some(k=>k.startsWith(LS_ENTRY)))o.push('入力途中の食事・体重');}catch(_){}
  try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);
    if(/^pn\.app\.training\.draft\./.test(k)){const x=JSON.parse(localStorage.getItem(k)||'null'),r=x&&x.draft;if(x&&(x.startedAt!=null||(r&&((r.exercises||[]).length||r.freeText||r.bodyParts)))){o.push('入力途中のトレーニング');break;}}}
    for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(/^pn\.app\.training\.outbox\./.test(k)){const x=JSON.parse(localStorage.getItem(k)||'null');if(x&&x.state!=='saved'){o.push('保存を確かめていないトレーニング');break;}}}
  }catch(_){}
  return o;
}
// ログアウト：ログインの鍵・記録の写し・下書き・接続先を、この端末からすべて消す（Googleドライブの記録シートは変わらない）
function logout(){
  const left=localLeft();
  if(!confirm((left.length?'この端末にだけある内容も消えます：\n・'+left.join('\n・')+'\n\n':'')+'ログアウトして、この端末から記録の写しと接続先を消しますか？\nGoogleドライブの記録シートは消えません。'))return;
  clearTimeout(saveT);window.pnLoggedOut=true;
  const wipe=st=>{try{Object.keys(st).filter(k=>/^(pn\.app\.|pn\.anko\.)/.test(k)).forEach(k=>st.removeItem(k));}catch(_){}};
  wipe(localStorage);wipe(sessionStorage);
  try{outCh.postMessage('out');}catch(_){}
  try{localStorage.setItem(LS_OUT,String(Date.now()));}catch(_){}
  location.replace(location.pathname+'?out');
}
// ほかのタブでログアウトしたら、このタブの表示も消す
const outCh=!DEMO&&typeof BroadcastChannel==='function'?new BroadcastChannel('pn-logout'):null;
// 時刻だけを残し、止められていたタブも、戻ってきたときに気づけるようにする
const LS_OUT='pn-logout',outMark=()=>{try{return localStorage.getItem(LS_OUT);}catch(_){return null;}},outAt=outMark();
let outDone=false;
// 端末へ書く直前に見る印。ほかのタブでログアウトしていれば、合図を受け取れていなくても書かない
Object.defineProperty(window,'pnLoggedOut',{get:()=>outDone||(!DEMO&&!!GCLIENT&&outMark()!==outAt),set:v=>{outDone=!!v;}});
const outNow=()=>{if(outDone)return;clearTimeout(saveT);window.pnLoggedOut=true;try{Object.keys(sessionStorage).filter(k=>/^pn\./.test(k)).forEach(k=>sessionStorage.removeItem(k));}catch(_){}location.replace(location.pathname+'?out');};
if(outCh)outCh.onmessage=outNow;
addEventListener('storage',e=>{if(!DEMO&&GCLIENT&&(e.key===null||e.key===LS_OUT))outNow();});
['pageshow','visibilitychange','focus'].forEach(t=>addEventListener(t,()=>{if(!DEMO&&GCLIENT&&outMark()!==outAt)outNow();},true));

// ---------- 書き出し ----------
// 表計算で開いたときに式として動かないよう、= + - @ で始まる文字列の頭に ' を付ける
const csvCell=v=>{let s=v==null?'':typeof v==='boolean'?(v?'TRUE':'FALSE'):String(v);if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
const csvText=rows=>'\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
async function saveFile(name,text,type){
  const f=typeof File==='function'?new File([text],name,{type}):null;
  if(f&&(navigator.standalone||matchMedia('(display-mode: standalone)').matches)&&navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});return;}catch(e){if(e&&e.name==='AbortError')return;}}
  const u=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
}
async function exportData(){
  const m=$('exMsg2'),k=$('exKind').value,b=$('exRun');b.disabled=true;m.textContent='読み込んでいます…';
  try{
    let R;
    if(DEMO){R={'食事':[],'体重':[],'トレーニング':[]};for(let i=1;i<=12;i++){const d=S.cache[S.year+'-'+pad(i)];if(d)Object.keys(demoList).forEach(t=>d[demoList[t]].forEach(x=>R[t].push(itemToRec[t](x))));}}
    else{if(!gDest()&&!gSheet)throw new Error('Googleでログインすると書き出せます');const all=await gRows(S.year);R=Object.assign({},all);G_REC.forEach(([t,c])=>{if(all[t])R[t]=all[t].filter(r=>{const y=gRowYear(c,r);return !y||y===+S.year;});});}
    const st=jstToday(),name='physical-note-'+S.year;
    if(k==='json'){const o={app:'Physical Note',exported:jstText()+' JST',year:S.year,tabs:{}};Object.keys(G_EX_HEAD).forEach(t=>{if(R[t])o.tabs[t]={columns:G_EX_HEAD[t],rows:R[t]};});await saveFile(name+'-'+st+'.json',JSON.stringify(o,null,1),'application/json');}
    else await saveFile(name+'-'+({'食事':'meals','体重':'weight','トレーニング':'training','月曜体組成':'body'})[k]+'-'+st+'.csv',csvText([G_EX_HEAD[k]].concat(R[k]||[])),'text/csv');
    m.textContent=S.year+'年分を書き出しました';
  }catch(e){m.textContent='書き出せませんでした（'+(e&&e.message||e)+'）';}
  b.disabled=false;
}

// ---------- 取り消した記録 ----------
async function openGone(){
  const box=$('goneList');box.innerHTML='<p class="empty">読み込み中…</p>';$('goneDlg').showModal();$('goneTitle').focus();
  try{
    let a=[];
    if(DEMO)a=demoGone.map(g=>({tab:g.tab,v:g.v}));
    else{gRowsC={};const R=await gRows(S.year);Object.keys(G_REC_TABS).forEach(t=>(R[t]||[]).forEach(r=>{const x=r[G_REC_TABS[t].on];if((x===false||String(x==null?'':x).trim().toUpperCase()==='FALSE')&&+String(gKey(r[1])).slice(0,4)===S.year&&r[0])a.push({tab:t,v:r});}));}
    a.sort((x,y)=>gKey(x.v[1])<gKey(y.v[1])?1:-1);
    const what={'食事':v=>v[3]+' '+v[4],'体重':v=>v[2]+' '+v[3]+'kg','トレーニング':v=>(v[3]||v[2]||'トレーニング')};
    box.innerHTML=a.length?a.slice(0,300).map(({tab,v})=>`<div class="item"><span class="tag p">${tab==='トレーニング'?'筋トレ':tab}</span><div class="body">${esc(what[tab](v))}<small>${esc(dayLabel(gKey(v[1])))}</small></div><button type="button" class="te-mini" data-back="${esc(v[0])}" data-tab="${tab}" data-date="${esc(gKey(v[1]))}">元に戻す</button></div>`).join('')+(a.length>300?'<p class="empty">新しい300件を出しています。残りは記録シートで確かめてください</p>':''):'<p class="empty">取り消した記録はありません</p>';
  }catch(e){box.innerHTML='<p class="empty">'+esc('読み込めませんでした（'+(e&&e.message||e)+'）')+'</p>';}
}

// ---------- 新しい版 ----------
// 新しい版は裏で用意だけしておき、「更新」を押したとき（または全部のタブを閉じたとき）に切り替える。入力を守るため、勝手には読み直さない
let swReg=null;
function swInit(){
  if(PN_STOP()||!('serviceWorker' in navigator)||!(location.protocol==='https:'||window.pnSwTest))return;
  const sw=navigator.serviceWorker,ready=w=>{if(w&&sw.controller){$('verBar').hidden=false;}};
  navigator.serviceWorker.register('sw.js').then(r=>{
    swReg=r;ready(r.waiting);
    r.addEventListener('updatefound',()=>{const w=r.installing;if(w)w.addEventListener('statechange',()=>{if(w.state==='installed')ready(w);});});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')r.update().catch(()=>{});});
  }).catch(()=>{});
}
function swGo(){
  if(pnEditing()||!swReg)return;
  const w=swReg.waiting;if(!w){location.reload();return;} // 別のタブで、もう切り替わっている
  navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});w.postMessage('go');
}

function pnReady(){
  pnBoot();entryInit();analyticsInit();swInit();paintPend();
  $('verBtn').addEventListener('click',swGo);
  // 見本の筋トレ入力が端末に残す下書き・履歴は、開くたびと閉じるときに消す
  const demoWipe=()=>{try{Object.keys(localStorage).filter(k=>k.includes('DEMO-physical-note')).forEach(k=>localStorage.removeItem(k));}catch(_){}};demoWipe();if(DEMO)addEventListener('pagehide',demoWipe);
  $('acOut').addEventListener('click',logout);$('exRun').addEventListener('click',exportData);
  $('setGoal').addEventListener('click',()=>{$('setPanel').hidden=true;openGoal();});
  $('setGone').addEventListener('click',openGone);$('goneClose').addEventListener('click',()=>$('goneDlg').close());
  ['touchstart','touchmove','touchend'].forEach(t=>$('goneDlg').addEventListener(t,e=>e.stopPropagation(),{passive:true}));
  $('goneList').addEventListener('click',async e=>{const b=e.target.closest('[data-back]');if(!b)return;if(recHold(b.dataset.back)){$('goneDlg').close();return;}b.disabled=true;
    const r=await recWrite({tab:b.dataset.tab,op:'復元',id:b.dataset.back,date:b.dataset.date,label:b.dataset.tab+'の復元'});
    if(r.kind==='saved'){b.closest('.item').remove();toast('元に戻しました');}else{b.disabled=false;const m=document.createElement('small');m.textContent=r.message;b.closest('.item').querySelector('.body').appendChild(m);}});
  $('setLink').hidden=false;
  if(/[?&]out\b/.test(location.search)){history.replaceState(null,'',location.pathname);toast('ログアウトしました。この端末の記録の写しは消えています',null,null,5000);}
  // 重ねて出す画面：開いたら見出しへフォーカスを移し、閉じたら元へ戻す。Esc で閉じる
  const closer={keyPanel:null,musePanel:'museClose',mngPanel:'mngClose',exPanel:'exClose',setPanel:'setClose'},from={};
  Object.keys(closer).forEach(id=>{const p=$(id),h=p.querySelector('h2');p.setAttribute('role','dialog');p.setAttribute('aria-modal','true');h.tabIndex=-1;h.id=id+'T';p.setAttribute('aria-labelledby',h.id);
    const act=()=>{document.body.classList.toggle('locked',Object.keys(closer).some(x=>!$(x).hidden));if(!p.hidden){from[id]=document.activeElement;h.focus({preventScroll:true});}else if(from[id]&&from[id].isConnected&&from[id].getClientRects().length){from[id].focus({preventScroll:true});from[id]=null;}};
    new MutationObserver(act).observe(p,{attributes:true,attributeFilter:['hidden']});if(!p.hidden)act();});
  document.addEventListener('keydown',e=>{
    const id=Object.keys(closer).find(x=>!$(x).hidden),te=!$('trEdit').classList.contains('hide');
    if(e.key==='Escape'){if(te)teAsk();else if(id&&closer[id])$(closer[id]).click();return;}
    if(e.key!=='Tab'||document.querySelector('dialog[open]')||(!id&&!te))return;
    const box=te?$('trEdit'):$(id),f=[...box.querySelectorAll('a[href],button,input,select,textarea,summary')].filter(x=>!x.disabled&&x.getClientRects().length);if(!f.length)return;
    const a=document.activeElement;if(!box.contains(a)||(e.shiftKey&&a===f[0])||(!e.shiftKey&&a===f[f.length-1])){e.preventDefault();(e.shiftKey?f[f.length-1]:f[0]).focus();}
  });
  addEventListener('online',()=>{if(!pnEditing()&&Object.keys(S.failed).length)refresh();});
}
