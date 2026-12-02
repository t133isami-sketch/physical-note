// Physical Note（app/ 版）用 追加スクリプト
// 既存のトレーニング入力モジュールには一切触れず、次の3つを足すだけの拡張。
//  1) 種目の詳細画面に「前回をそのまま入力」ボタン（前回のセットを丸ごと写す）
//  2) 詳細画面に「前回との差」の表示（トップ重量・合計回数・合計時間）
//  3) 入力のメイン画面で、選んだ部位でよくやる種目のチップ（押すと詳細が開いて前回が入る）
//  4) 詳細画面のセット操作（前のセットをコピー／1セット目を全部にコピー）
//  5) レストタイマーの見た目（大きく・見やすく・カード化とアニメーション）※CSSのみ
//  6) セット入力行のコンパクト化（1行に収まる幅＋小さめの入力欄・メモ）※CSSのみ
//  7) 入力中の下書きの保護（控えを取って消えていたら戻す／進行中の下書きがあれば開き直す）
//  8) 開始時刻と所要時間の手入力（タイマーを使わなくても時刻・時間を記録できるようにする）
//  9) 重量欄の「＋」ボタン（フォーカス中の入力欄に追従）／セット追加直後の自動フォーカス止め
// 前回の記録は、既存モジュールが保存成功時に端末内へ残している履歴
// （localStorage の pn.app.training.history.v2:<シートURL>）を読む。
// 部位と種目の対応は、アプリ本体が読み込み済みの月の記録から集計する。
// 履歴がない・デモ表示のときは何も表示しない。
(function () {
  'use strict';
  var BAR_ID = 'pnPrevCopyBar';
  var DIFF_ID = 'pnPrevDiff';
  var CHIPS_ID = 'pnPartChips';
  var TOOLS_ID = 'pnSetTools';
  var STYLE_ID = 'pnPrevCopyStyle';

  function norm(s) { return String(s == null ? '' : s).trim().replace(/\s+/g, ' '); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function num(s) { var n = parseFloat(String(s == null ? '' : s).replace(/kg$/, '')); return Number.isFinite(n) ? n : null; }
  function fmtKg(v) { return (Math.round(v * 100) / 100).toString(); }
  function fmtSec(sec) {
    var sign = sec < 0 ? '-' : '+';
    var a = Math.abs(sec), m = Math.floor(a / 60), s = a % 60;
    return sign + (m ? m + '分' : '') + (s || !m ? s + '秒' : '');
  }

  function destUrl() {
    try {
      var b = window.pnTrainingBridge;
      if (b && typeof b.destination === 'function') {
        var d = b.destination();
        if (d && typeof d.url === 'string' && d.url) return d.url;
      }
    } catch (e) { /* 宛先が取れないときは無効 */ }
    return null;
  }

  function readRecord(name) {
    var url = destUrl();
    if (!url) return null;
    try {
      var raw = window.localStorage.getItem('pn.app.training.history.v2:' + url);
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (!data || data.v !== 1 || !data.items || typeof data.items !== 'object') return null;
      var rec = data.items[norm(name)];
      if (!rec || !Array.isArray(rec.sets) || rec.sets.length === 0) return null;
      if (rec.kind !== 'normal' && rec.kind !== 'bodyweight') return null;
      if (rec.mode !== 'reps' && rec.mode !== 'time') return null;
      return rec;
    } catch (e) { return null; }
  }
  function hasRecord(name) { return !!readRecord(name); }

  function setValue(el, value) {
    if (!el) return;
    var proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype
      : el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, value); else el.value = value;
    el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }

  function entryRoot() { return document.getElementById('trainingEntryRoot'); }
  function detailCtx() {
    var root = entryRoot();
    if (!root) return null;
    var nameInput = root.querySelector('.name-field input');
    if (!nameInput) return null;
    return { root: root, nameInput: nameInput };
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent =
      // 横スライド防止：入力欄を16pxにしてフォーカス時の自動ズーム（拡大したまま横に動く）を止め、入力画面内は縦の動きだけにする
      '#trainingEntryRoot dialog.pn-te{touch-action:pan-y !important}' +
      '#trainingEntryRoot .pn-te input,#trainingEntryRoot .pn-te select,#trainingEntryRoot .pn-te textarea{font-size:16px !important}' +
      '.pn-prev-copy{margin:10px 0 2px}' +
      '.pn-prev-copy-btn{width:100%;padding:12px;border:0;border-radius:12px;' +
      'background:#6a4c9c;color:#fff;font-size:15px;font-weight:700;cursor:pointer}' +
      '.pn-prev-copy-btn:active{opacity:.85}' +
      '.pn-prev-copy-btn.done{background:#4b2e83}' +
      '.pn-prev-diff{margin:8px 0 2px;font-size:14px;color:light-dark(#4b2e83,#b79ced)}' +
      '.pn-part-chips{margin:10px 0 2px}' +
      '.pn-part-chips .pn-pc-label{font-size:12px;color:light-dark(#6e6878,#aeaeb2);margin-bottom:6px}' +
      '.pn-part-chips .pn-pc-row{display:flex;flex-wrap:wrap;gap:6px}' +
      '.pn-ex-chip{padding:8px 12px;border:0;border-radius:999px;background:var(--fill,#efe9f7);' +
      'color:light-dark(#4b2e83,#d8ccf5);font-size:14px;cursor:pointer}' +
      '.pn-ex-chip:active{opacity:.85}' +
      '.pn-set-tools{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 2px}' +
      '.pn-tool-btn{padding:8px 12px;border:1px solid var(--hairline,#d9d0ea);border-radius:999px;' +
      'background:var(--section,#fff);color:light-dark(#4b2e83,#d8ccf5);font-size:13px;cursor:pointer}' +
      '.pn-tool-btn:active{opacity:.85}' +
      '.pn-copy-prev{margin-top:6px;padding:6px 10px;border:1px solid var(--hairline,#d9d0ea);' +
      'border-radius:8px;background:var(--section,#fff);color:light-dark(#4b2e83,#d8ccf5);font-size:12px;cursor:pointer}' +
      // レストタイマー（既存モジュールの .rest-bar を大きく見やすくする。色はモジュールのテーマ変数に従い、明・暗どちらのモードでも周りと揃える）
      '#trainingEntryRoot .rest-bar{background:var(--section,#f6f2fb);border:1px solid var(--hairline,#e3daf3);' +
      'border-radius:20px;padding:16px;margin:12px 0;box-shadow:0 6px 18px rgba(0,0,0,.10);' +
      'animation:pnRestIn .35s ease both}' +
      '@keyframes pnRestIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}' +
      '#trainingEntryRoot .rest-row{justify-content:center;gap:14px}' +
      '#trainingEntryRoot .rest-bar .label{font-size:12px;letter-spacing:.14em;' +
      'text-transform:uppercase;color:var(--text-2,#8a7fa8);font-weight:700}' +
      '#trainingEntryRoot .rest-len{font-size:40px;font-weight:700;line-height:1;' +
      'color:light-dark(#4b2e83,#cfc0f0);background:transparent;border:0;padding:2px 6px;cursor:pointer}' +
      '#trainingEntryRoot .rest-actions{margin-left:0;gap:8px}' +
      '#trainingEntryRoot .rest-actions button{border-radius:999px;padding:12px 22px;' +
      'font-size:16px;font-weight:700;transition:transform .15s ease,opacity .2s ease}' +
      '#trainingEntryRoot .rest-actions button:active{transform:scale(.95)}' +
      '#trainingEntryRoot .rest-mini{gap:14px}' +
      '#trainingEntryRoot .rest-mini svg{width:76px;height:76px}' +
      '#trainingEntryRoot .rest-mini .ring-track{stroke:var(--fill,#ddd2f0)}' +
      '#trainingEntryRoot .rest-mini .ring-bar{stroke:#6a4c9c;stroke-linecap:round;' +
      'transition:stroke-dasharray .3s linear}' +
      '#trainingEntryRoot .rest-mini strong{font-size:38px;font-weight:700;color:light-dark(#4b2e83,#cfc0f0);line-height:1}' +
      '#trainingEntryRoot .rest-mini .hint{font-size:12px;color:var(--text-2,#8a7fa8);' +
      'border:1px solid var(--hairline,#d9d0ea);border-radius:999px;padding:3px 9px}' +
      '#trainingEntryRoot .rest-bar:has(.rest-mini){animation:pnRestIn .35s ease both,pnRestBreath 2.6s ease-in-out .4s infinite}' +
      '@keyframes pnRestBreath{0%,100%{box-shadow:0 6px 18px rgba(0,0,0,.10)}' +
      '50%{box-shadow:0 6px 24px rgba(0,0,0,.18)}}' +
      '#trainingEntryRoot .rest-mini strong.rest-done{background:#6a4c9c;color:#fff;' +
      'font-size:22px;padding:10px 18px;border-radius:999px;animation:pnRestDone 1.1s ease-in-out infinite}' +
      '@keyframes pnRestDone{0%,100%{transform:scale(1)}50%{transform:scale(1.07)}}' +
      '#trainingEntryRoot .rest-bar .dial-wrap{max-width:12rem;margin:10px auto 2px}' +
      '#trainingEntryRoot .dial-item{font-size:1.35rem}' +
      '#trainingEntryRoot .dial-item.on{font-size:1.7rem;color:light-dark(#4b2e83,#cfc0f0)}' +
      '@media (prefers-reduced-motion: reduce){#trainingEntryRoot .rest-bar,' +
      '#trainingEntryRoot .rest-mini strong.rest-done{animation:none}}' +
      // 画面切り替え・新規表示のアニメーション（入力画面）
      '@keyframes pnTeFade{from{opacity:0}to{opacity:1}}' +
      '@keyframes pnTeIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}' +
      '#trainingEntryRoot dialog.pn-te{animation:pnTeFade .18s ease both}' +
      '#trainingEntryRoot .pn-te .set{animation:pnTeIn .2s ease both}' +
      '#trainingEntryRoot .pn-te .exercise-list li{animation:pnTeIn .2s ease both}' +
      '@media (prefers-reduced-motion: reduce){#trainingEntryRoot dialog.pn-te,' +
      '#trainingEntryRoot .pn-te .set,#trainingEntryRoot .pn-te .exercise-list li{animation:none}}' +
      // ボタンの押し心地（入力画面の全ボタン＋追加スクリプトのボタン類）
      '#trainingEntryRoot .pn-te button{transition:transform .12s ease,opacity .15s ease}' +
      '#trainingEntryRoot .pn-te button:active{transform:scale(.96)}' +
      '.pn-te-launch-button{transition:transform .12s ease,opacity .15s ease}' +
      '.pn-te-launch-button:active{transform:scale(.97)}' +
      '.pn-prev-copy-btn,.pn-tool-btn,.pn-copy-prev,.pn-ex-chip{transition:transform .12s ease,opacity .15s ease}' +
      '.pn-prev-copy-btn:active,.pn-tool-btn:active,.pn-copy-prev:active{transform:scale(.95)}' +
      '.pn-ex-chip:active{transform:scale(.93)}' +
      '@media (prefers-reduced-motion: reduce){#trainingEntryRoot .pn-te button:active,' +
      '.pn-te-launch-button:active,.pn-prev-copy-btn:active,.pn-tool-btn:active,' +
      '.pn-copy-prev:active,.pn-ex-chip:active{transform:none}}' +
      // セグメント切り替えとダイアルの押し心地（ボタン以外の tappable。セグメントは上の input が押されるので label 側の :active で受ける）
      '#trainingEntryRoot .pn-te .segment span{transition:transform .12s ease,background-color .15s ease,border-color .15s ease}' +
      '#trainingEntryRoot .pn-te .segment:active span{transform:scale(.95)}' +
      '#trainingEntryRoot .pn-te .dial-item{transition:transform .12s ease}' +
      '#trainingEntryRoot .pn-te .dial-item:active{transform:scale(.94)}' +
      '@media (prefers-reduced-motion: reduce){#trainingEntryRoot .pn-te .segment:active span,' +
      '#trainingEntryRoot .pn-te .dial-item:active{transform:none}}' +
      // チェック行（ラベル全体がタップ領域）の押し心地：全幅の行なので scale ではなく背景で返す
      '#trainingEntryRoot .pn-te .check{border-radius:var(--radius-control);transition:background-color .15s ease}' +
      '#trainingEntryRoot .pn-te .check:active{background:var(--fill)}' +
      // セット入力行のコンパクト化（「Set N：」だけ1行目、重量・回数・RPE・1RMは2行目に全部、メモは細く）
      '#trainingEntryRoot .sets{gap:.5rem}' +
      '#trainingEntryRoot .set{padding:.6rem}' +
      '#trainingEntryRoot .set .row.set-row{flex-wrap:wrap;gap:.3rem}' +
      '#trainingEntryRoot .set .row.set-row>.set-label{flex:0 0 100%;font-size:.85rem}' +
      '#trainingEntryRoot .set .row.set-row input{height:2.4rem;min-height:2.4rem;' +
      'font-size:1rem;padding:.3rem .2rem}' +
      '#trainingEntryRoot .set .row.set-row .w-kg input{width:52px}' +
      '#trainingEntryRoot .set .row.set-row .w-rep input{width:40px}' +
      '#trainingEntryRoot .set .row.set-row .w-rpe input{width:42px}' +
      '#trainingEntryRoot .set .row.set-row .unit-input{gap:.15rem}' +
      '#trainingEntryRoot .set .row.set-row .unit-input>span{font-size:.8rem}' +
      '#trainingEntryRoot .set .row.set-row .seg{gap:.25rem}' +
      '#trainingEntryRoot .set .row.set-row .sep{font-size:.8rem}' +
      '#trainingEntryRoot .set .row.set-row .rm-slot{min-width:0;font-size:.8rem;' +
      'margin-left:auto;flex:0 1 auto;white-space:nowrap}' +
      '#trainingEntryRoot .set.inline-title .row.set-row{padding-right:0}' +
      '#trainingEntryRoot .set-memo{margin-top:.4rem;gap:.4rem}' +
      '#trainingEntryRoot .set-memo input{height:2.1rem;min-height:2.1rem;font-size:.9rem;padding:.35rem .6rem}' +
      '#trainingEntryRoot .set-memo .memo-icon{width:18px;height:18px}' +
      '#trainingEntryRoot .set .segment span{min-height:2rem;padding:.3rem .7rem;font-size:.9rem}' +
      '#trainingEntryRoot .set .set-clock{margin-top:.4rem;gap:.5rem}' +
      '#trainingEntryRoot .set .set-clock-time{font-size:1.15rem}' +
      '#trainingEntryRoot .field.w-adj .unit-input>input{height:2.4rem;min-height:2.4rem;' +
      'font-size:1rem;width:46px}' +
      '#trainingEntryRoot .pn-copy-prev{padding:3px 8px;font-size:11px;margin-top:4px}' +
      // 開始時刻と所要時間の手入力パネル
      '.pn-manual-time{background:var(--section,#f5f5f7);border:1px solid var(--hairline,#d2d2d7);' +
      'border-radius:16px;padding:12px;margin:12px 0}' +
      '.pn-mt-label{font-size:13px;font-weight:700;color:var(--text-2,#56565b);margin-bottom:8px}' +
      '.pn-mt-row{display:flex;gap:12px;flex-wrap:wrap}' +
      '.pn-mt-row label{display:flex;align-items:center;gap:6px;font-size:14px;color:var(--text,#1d1d1f)}' +
      '.pn-mt-row input{padding:8px;border:1px solid var(--hairline,#d2d2d7);border-radius:10px;' +
      'background:var(--surface,#fff);color:var(--text,#1d1d1f)}' +
      '.pn-mt-min{width:5.5em}' +
      '.pn-mt-apply{margin-top:10px;width:100%;padding:11px;border:0;border-radius:12px;' +
      'background:#6a4c9c;color:#fff;font-size:15px;font-weight:700;cursor:pointer;' +
      'transition:transform .12s ease,opacity .15s ease}' +
      '.pn-mt-apply:active{transform:scale(.97)}' +
      '.pn-mt-note{margin:8px 0 0;font-size:12px;color:var(--text-2,#56565b);line-height:1.5}' +
      '.pn-mt-msg{margin:6px 0 0;font-size:13px;color:light-dark(#4b2e83,#b79ced)}' +
      '.pn-mt-msg:empty{display:none}' +
      '@media (prefers-reduced-motion: reduce){.pn-mt-apply:active{transform:none}}' +
      // 重量欄の「＋」ボタン（フォーカス中の入力欄に追従する浮動ボタン。位置は JS が top/left で決める）
      '.pn-addset-fab{position:fixed;left:0;top:0;z-index:9999;width:52px;height:52px;' +
      'border-radius:50%;border:1px solid var(--hairline,#d2d2d7);background:#6a4c9c;color:#fff;' +
      'font-size:26px;line-height:1;display:flex;align-items:center;justify-content:center;' +
      'box-shadow:0 6px 18px rgba(0,0,0,.28);cursor:pointer;padding:0;' +
      'transition:transform .12s ease,opacity .15s ease}' +
      '.pn-addset-fab:active{transform:scale(.93)}' +
      '@media (prefers-reduced-motion: reduce){.pn-addset-fab:active{transform:none}}';
    document.head.appendChild(st);
  }

  // ---------- 1) 前回コピー ----------
  function ensureBar() {
    var ctx = detailCtx();
    var bar = document.getElementById(BAR_ID);
    if (!ctx) { if (bar) bar.remove(); return; }
    var rec = readRecord(ctx.nameInput.value);
    if (!rec) { if (bar) bar.remove(); return; }
    var nameRow = ctx.root.querySelector('.name-row');
    if (!nameRow) { if (bar) bar.remove(); return; }
    ensureStyle();
    if (!bar) {
      bar = document.createElement('div');
      bar.id = BAR_ID;
      bar.className = 'pn-prev-copy';
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pn-prev-copy-btn';
      btn.addEventListener('click', onCopy);
      bar.appendChild(btn);
    }
    if (bar.previousElementSibling !== nameRow) nameRow.insertAdjacentElement('afterend', bar);
    var btn2 = bar.querySelector('button');
    if (!btn2.classList.contains('done')) {
      var d = typeof rec.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.date)
        ? rec.date.slice(5).replace('-', '/') : '';
      btn2.textContent = '前回' + (d ? '（' + d + '）' : '') + 'をそのまま入力';
    }
  }

  function setRows(root) {
    return Array.prototype.slice.call(root.querySelectorAll('ol.sets > li fieldset.set'));
  }
  function findBtn(root, text) {
    return Array.prototype.slice.call(root.querySelectorAll('button')).find(function (b) {
      return b.textContent.trim() === text;
    });
  }
  function fieldInput(fs, cls) {
    var f = fs.querySelector('.field.' + cls + ' input');
    return f || null;
  }
  function timeInput(fs) {
    var inputs = fs.querySelectorAll('input');
    for (var i = 0; i < inputs.length; i++) {
      var lab = inputs[i].id ? fs.querySelector('label[for="' + inputs[i].id + '"]') : null;
      if (lab && lab.textContent.trim() === 'Time') return inputs[i];
    }
    return null;
  }
  function baseWeightInput(fs) {
    var fields = fs.querySelectorAll('.bw .field');
    for (var i = 0; i < fields.length; i++) {
      var lab = fields[i].querySelector('label');
      if (lab && lab.textContent.indexOf('基準体重') >= 0) return fields[i].querySelector('input');
    }
    return null;
  }

  // セット1行へ値を書き込む（前回コピー・セット間コピー共通）
  async function setRowValues(root, i, s, kind, mode) {
    var fs = setRows(root)[i];
    if (!fs) return;
    if (kind === 'bodyweight' && s.bodyWeightSource) {
      var radio = fs.querySelector('input[type="radio"][value="' + s.bodyWeightSource + '"]');
      if (radio && !radio.checked) {
        radio.click();
        await sleep(120);
        fs = setRows(root)[i] || fs;
      }
      if (s.bodyWeightSource === 'manual') setValue(baseWeightInput(fs), s.bodyWeightKg || '');
      setValue(fieldInput(fs, 'w-adj'), s.adjustKg || '');
    } else {
      setValue(fieldInput(fs, 'w-kg'), s.weightKg || '');
    }
    if (mode === 'reps') {
      setValue(fieldInput(fs, 'w-rep'), s.reps || '');
    } else {
      var ti = timeInput(fs);
      var mm = s.minutes || '', ss = s.seconds || '';
      if (ti && (mm !== '' || ss !== '')) {
        setValue(ti, String(mm || '0') + ':' + String(ss || '0').padStart(2, '0'));
      }
    }
    var rpe = fieldInput(fs, 'w-rpe');
    if (rpe && typeof s.rpe === 'string') setValue(rpe, s.rpe);
  }
  // セット1行の現在の値を読む（履歴レコードと同じ形で返す）
  function getRowValues(fs, kind, mode) {
    var out = { weightKg: '', reps: '', minutes: '', seconds: '', bodyWeightSource: '', bodyWeightKg: '', adjustKg: '', rpe: '' };
    if (!fs) return out;
    var v = function (el) { return el ? el.value : ''; };
    if (kind === 'bodyweight') {
      var checked = fs.querySelector('input[type="radio"]:checked');
      out.bodyWeightSource = checked ? checked.value : '';
      out.bodyWeightKg = v(baseWeightInput(fs));
      out.adjustKg = v(fieldInput(fs, 'w-adj'));
    } else {
      out.weightKg = v(fieldInput(fs, 'w-kg'));
    }
    if (mode === 'reps') {
      out.reps = v(fieldInput(fs, 'w-rep'));
    } else {
      var ti = timeInput(fs);
      var m = ti && ti.value ? ti.value.match(/(\d+)\s*[:：]\s*(\d+)/) : null;
      if (m) { out.minutes = m[1]; out.seconds = m[2]; }
    }
    out.rpe = v(fieldInput(fs, 'w-rpe'));
    return out;
  }
  function formKindMode(root) {
    var selects = root.querySelectorAll('.name-row select');
    return {
      kind: selects[0] ? selects[0].value : 'normal',
      mode: selects[1] ? selects[1].value : 'reps',
    };
  }

  async function fillFromRecord() {
    var ctx = detailCtx();
    if (!ctx) return false;
    var rec = readRecord(ctx.nameInput.value);
    if (!rec) return false;
    var root = ctx.root;

    // 1) 種目の区分（通常/自重）と方式（回数制/時間制）を前回に合わせる
    var selects = root.querySelectorAll('.name-row select');
    if (selects[0] && selects[0].value !== rec.kind) { setValue(selects[0], rec.kind); await sleep(120); }
    selects = root.querySelectorAll('.name-row select');
    if (selects[1] && selects[1].value !== rec.mode) { setValue(selects[1], rec.mode); await sleep(120); }

    // 2) セット行の数を前回に合わせる
    for (var guard = 0; guard < 60; guard++) {
      var rows = setRows(root);
      if (rows.length === rec.sets.length) break;
      if (rows.length < rec.sets.length) {
        var add = findBtn(root, 'Add set');
        if (!add) break;
        add.click();
      } else {
        var del = rows[rows.length - 1].querySelector('.set-del');
        if (!del) break;
        del.click();
      }
      await sleep(80);
    }

    // 3) セットごとに値を写す
    for (var i = 0; i < rec.sets.length; i++) {
      if (!setRows(root)[i]) break;
      await setRowValues(root, i, rec.sets[i] || {}, rec.kind, rec.mode);
      await sleep(30);
    }
    return true;
  }

  async function onCopy() {
    var ok = await fillFromRecord();
    var btn = document.querySelector('#' + BAR_ID + ' button');
    if (ok && btn) {
      btn.textContent = '入力しました';
      btn.classList.add('done');
      setTimeout(function () { btn.classList.remove('done'); ensureBar(); }, 2000);
    }
    updateDiff();
  }

  // ---------- 2) 前回との差 ----------
  function recAgg(rec) {
    var topW = null, totR = 0, hasR = false, topAdj = null, totSec = 0, hasT = false;
    rec.sets.forEach(function (s) {
      var w = num(s.weightKg), r = s.reps === '' || s.reps == null ? null : parseInt(s.reps, 10);
      if (w != null && (topW == null || w > topW)) topW = w;
      if (r != null && Number.isFinite(r)) { totR += r; hasR = true; }
      var adj = num(s.adjustKg);
      if (adj != null && (topAdj == null || adj > topAdj)) topAdj = adj;
      var sec = (parseInt(s.minutes || '0', 10) || 0) * 60 + (parseInt(s.seconds || '0', 10) || 0);
      if (sec > 0) { totSec += sec; hasT = true; }
    });
    return { topW: topW, totR: hasR ? totR : null, topAdj: topAdj, totSec: hasT ? totSec : null };
  }
  function curAgg(root, rec) {
    var topW = null, totR = 0, hasR = false, topAdj = null, totSec = 0, hasT = false, any = false;
    setRows(root).forEach(function (fs) {
      if (rec.kind === 'bodyweight') {
        var adjEl = fieldInput(fs, 'w-adj');
        var adj = adjEl ? num(adjEl.value) : null;
        if (adj != null && (topAdj == null || adj > topAdj)) { topAdj = adj; any = true; }
      } else {
        var wEl = fieldInput(fs, 'w-kg');
        var w = wEl ? num(wEl.value) : null;
        if (w != null && (topW == null || w > topW)) { topW = w; any = true; }
      }
      if (rec.mode === 'reps') {
        var rEl = fieldInput(fs, 'w-rep');
        var r = rEl && rEl.value !== '' ? parseInt(rEl.value, 10) : null;
        if (r != null && Number.isFinite(r)) { totR += r; hasR = true; any = true; }
      } else {
        var ti = timeInput(fs);
        if (ti && ti.value) {
          var m = ti.value.match(/(\d+)\s*[:：]\s*(\d+)/) || ti.value.match(/^(\d+)$/);
          if (m) {
            var sec = m.length > 2 ? (+m[1]) * 60 + (+m[2]) : (+m[1]) * 60;
            if (sec > 0) { totSec += sec; hasT = true; any = true; }
          }
        }
      }
    });
    return { topW: topW, totR: hasR ? totR : null, topAdj: topAdj, totSec: hasT ? totSec : null, any: any };
  }
  function signed(v, unit) { return (v > 0 ? '+' : '') + fmtKg(v) + unit; }

  function updateDiff() {
    var bar = document.getElementById(BAR_ID);
    var diff = document.getElementById(DIFF_ID);
    var ctx = detailCtx();
    if (!bar || !ctx) { if (diff) diff.remove(); return; }
    var rec = readRecord(ctx.nameInput.value);
    if (!rec) { if (diff) diff.remove(); return; }
    var cur = curAgg(ctx.root, rec);
    if (!cur.any) { if (diff) diff.remove(); return; }
    var prev = recAgg(rec);
    var parts = [];
    if (rec.kind === 'bodyweight') {
      if (cur.topAdj != null && prev.topAdj != null && cur.topAdj !== prev.topAdj) parts.push('加重 ' + signed(cur.topAdj - prev.topAdj, 'kg'));
    } else if (cur.topW != null && prev.topW != null && cur.topW !== prev.topW) {
      parts.push('トップ重量 ' + signed(cur.topW - prev.topW, 'kg'));
    }
    if (rec.mode === 'reps') {
      if (cur.totR != null && prev.totR != null && cur.totR !== prev.totR) parts.push('合計回数 ' + (cur.totR - prev.totR > 0 ? '+' : '') + (cur.totR - prev.totR) + '回');
    } else if (cur.totSec != null && prev.totSec != null && cur.totSec !== prev.totSec) {
      parts.push('合計時間 ' + fmtSec(cur.totSec - prev.totSec));
    }
    ensureStyle();
    if (!diff) {
      diff = document.createElement('div');
      diff.id = DIFF_ID;
      diff.className = 'pn-prev-diff num';
    }
    if (diff.previousElementSibling !== bar) bar.insertAdjacentElement('afterend', diff);
    diff.textContent = parts.length ? '前回との差：' + parts.join(' ・ ') : '前回と同じ内容';
  }

  // ---------- 3) 部位でよくやる種目のチップ ----------
  function appS() {
    try { return Function('return typeof S!=="undefined"?S:null')(); } catch (e) { return null; }
  }
  function appTrParse() {
    try { return Function('return typeof trParse==="function"?trParse:null')(); } catch (e) { return null; }
  }
  var partMapCache = { sig: '', map: null };
  function buildPartMap() {
    var S = appS(), parse = appTrParse();
    if (!S || !S.cache || !parse) return null;
    var sig = '', total = 0;
    Object.keys(S.cache).forEach(function (ym) { var d = S.cache[ym]; if (d && d.training) { sig += ym + ':' + d.training.length + ';'; total += d.training.length; } });
    if (partMapCache.map && partMapCache.sig === sig) return partMapCache.map;
    var map = {};
    Object.keys(S.cache).forEach(function (ym) {
      var d = S.cache[ym];
      if (!d || !d.training) return;
      d.training.forEach(function (t) {
        if (t.kind === 'オフ' || !t.detail) return;
        var ex = null;
        try { ex = parse(t.detail); } catch (e) { ex = null; }
        if (!ex) return;
        var parts = String(t.part || '').split(/[・、,，/／\s]+/).map(function (x) { return x.trim(); }).filter(Boolean);
        parts.forEach(function (p) {
          if (!map[p]) map[p] = {};
          ex.forEach(function (e) { map[p][e.name] = (map[p][e.name] || 0) + 1; });
        });
      });
    });
    partMapCache = { sig: sig, map: map };
    return map;
  }

  function renderPartChips() {
    var root = entryRoot();
    var box = document.getElementById(CHIPS_ID);
    if (!root || detailCtx()) { if (box) box.remove(); if (box) box.dataset.sig = ''; return; }
    var partsFs = root.querySelector('fieldset.parts');
    if (!partsFs) { if (box) box.remove(); return; }
    var pressed = Array.prototype.slice.call(partsFs.querySelectorAll('button[aria-pressed="true"]'))
      .map(function (b) { return b.textContent.trim(); })
      .filter(function (t) { return t && t !== '入力'; });
    if (!pressed.length) { if (box) box.remove(); return; }
    var map = buildPartMap();
    var counts = {};
    pressed.forEach(function (p) {
      var per = map && map[p];
      if (per) Object.keys(per).forEach(function (n) { counts[n] = (counts[n] || 0) + per[n]; });
    });
    var names = Object.keys(counts);
    if (!names.length) {
      // 対応データがない部位では、履歴のある種目を候補にする
      names = [];
      try {
        var url = destUrl();
        var raw = url ? window.localStorage.getItem('pn.app.training.history.v2:' + url) : null;
        var data = raw ? JSON.parse(raw) : null;
        if (data && data.items) names = Object.keys(data.items);
      } catch (e) { names = []; }
      names.forEach(function (n) { counts[n] = 0; });
    }
    if (!names.length) { if (box) box.remove(); return; }
    names.sort(function (a, b) {
      var ha = hasRecord(a) ? 1 : 0, hb = hasRecord(b) ? 1 : 0;
      if (ha !== hb) return hb - ha;
      if (counts[b] !== counts[a]) return counts[b] - counts[a];
      return a.localeCompare(b, 'ja');
    });
    names = names.slice(0, 10);
    var sig = pressed.join(',') + '|' + names.join(',');
    ensureStyle();
    if (!box) {
      box = document.createElement('div');
      box.id = CHIPS_ID;
      box.className = 'pn-part-chips';
    }
    if (box.previousElementSibling !== partsFs) partsFs.insertAdjacentElement('afterend', box);
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.innerHTML = '';
    var label = document.createElement('div');
    label.className = 'pn-pc-label';
    label.textContent = '種目を選ぶ（' + pressed.join('・') + '）';
    box.appendChild(label);
    var row = document.createElement('div');
    row.className = 'pn-pc-row';
    names.forEach(function (n) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pn-ex-chip';
      b.textContent = n;
      b.addEventListener('click', function () { openExercise(n); });
      row.appendChild(b);
    });
    box.appendChild(row);
  }

  async function openExercise(name) {
    var root = entryRoot();
    if (!root) return;
    var listBtn = Array.prototype.slice.call(root.querySelectorAll('button.list-button'))
      .find(function (b) { return b.textContent.trim() === name; });
    if (listBtn) listBtn.click();
    else {
      var det = findBtn(root, '種目別の詳細を入力');
      if (!det) return;
      det.click();
    }
    for (var i = 0; i < 30; i++) {
      await sleep(60);
      var ctx = detailCtx();
      if (ctx) {
        if (norm(ctx.nameInput.value) !== norm(name)) setValue(ctx.nameInput, name);
        break;
      }
    }
    await sleep(250);
    if (hasRecord(name)) {
      await fillFromRecord();
      updateDiff();
    }
  }

  // ---------- 4) セット操作 ----------
  async function copySetTo(root, fromIdx, toIdx) {
    var km = formKindMode(root);
    var rows = setRows(root);
    if (!rows[fromIdx] || !rows[toIdx]) return;
    var vals = getRowValues(rows[fromIdx], km.kind, km.mode);
    await setRowValues(root, toIdx, vals, km.kind, km.mode);
    updateDiff();
  }
  async function applyFirstToAll(root) {
    var rows = setRows(root);
    for (var i = 1; i < rows.length; i++) {
      await copySetTo(root, 0, i);
      await sleep(30);
    }
    updateDiff();
  }
  function ensureSetTools() {
    var ctx = detailCtx();
    var tools = document.getElementById(TOOLS_ID);
    if (!ctx) { if (tools) tools.remove(); return; }
    var root = ctx.root;
    ensureStyle();
    if (!tools) {
      tools = document.createElement('div');
      tools.id = TOOLS_ID;
      tools.className = 'pn-set-tools';
      var mk = function (label, fn) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'pn-tool-btn';
        b.textContent = label;
        b.addEventListener('click', fn);
        tools.appendChild(b);
        return b;
      };
      mk('1セット目を全部にコピー', function () { applyFirstToAll(root); });
    }
    var anchor = document.getElementById(DIFF_ID) || document.getElementById(BAR_ID) || root.querySelector('.name-row');
    if (anchor && tools.previousElementSibling !== anchor) anchor.insertAdjacentElement('afterend', tools);
    var rows = setRows(root);
    var first = tools.querySelector('button');
    if (first) first.style.display = rows.length >= 2 ? '' : 'none';
    rows.forEach(function (fs, i) {
      var old = fs.querySelector('.pn-copy-prev');
      if (i === 0) { if (old) old.remove(); return; }
      if (old) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pn-copy-prev';
      b.textContent = '前のセットをコピー';
      b.addEventListener('click', function () { copySetTo(root, i - 1, i); });
      fs.appendChild(b);
    });
  }

  // ---------- 7) 入力中の下書きの保護 ----------
  // 入力モジュールは下書きを localStorage（pn.app.training.draft.v2:<保存先URL>）へ自動保存し、
  // 入力画面を開き直すと復元する。ただしページが再読み込みされると入力画面は閉じたままになり、
  // 下書きがあること自体に気づけない。また端末側で一時保存が消えると下書きごと失われる。
  // ここでは (1) 下書きの控えを取り、消えていたら戻す (2) 進行中の下書きがあるときは、
  // ページを開いた直後に限り入力画面を自動で開き直す（本人が先に操作したら開かない）。
  var DRAFT_PREFIX = 'pn.app.training.draft.v2:';
  var DRAFT_BACKUP_KEY = 'pn.anko.draft-backup.v1';
  var draftSeen = {};
  var draftTouched = false;

  function draftToday() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function draftEntries() {
    var out = [];
    try {
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (k && k.indexOf(DRAFT_PREFIX) === 0) out.push({ key: k, raw: window.localStorage.getItem(k) });
      }
    } catch (e) { /* 読めないときは何もしない */ }
    return out;
  }
  function draftParse(raw) {
    try { var o = JSON.parse(raw); return o && o.v === 3 && o.draft ? o : null; } catch (e) { return null; }
  }
  function draftActive(o) {
    if (!o) return false;
    if (o.startedAt != null) return true;
    return !!(o.draft.exercises && o.draft.exercises.length);
  }
  function readBackups() {
    try {
      var o = JSON.parse(window.localStorage.getItem(DRAFT_BACKUP_KEY) || 'null');
      return o && typeof o === 'object' ? o : {};
    } catch (e) { return {}; }
  }
  function writeBackups(b) {
    try {
      if (Object.keys(b).length) window.localStorage.setItem(DRAFT_BACKUP_KEY, JSON.stringify(b));
      else window.localStorage.removeItem(DRAFT_BACKUP_KEY);
    } catch (e) { /* 書けなくても本体の下書きは無事 */ }
  }
  // 控えとの同期：下書きが変わったら控えに写し、ページ内で消えた下書きは控えからも消す
  // （保存・破棄で消えたものを、後から復活させないため）
  function draftSync() {
    var now = Date.now();
    var cur = draftEntries();
    var curKeys = {};
    var b = readBackups();
    var changed = false;
    cur.forEach(function (e) {
      curKeys[e.key] = true;
      if (draftSeen[e.key] !== e.raw && !(b[e.key] && b[e.key].raw === e.raw)) {
        b[e.key] = { raw: e.raw, at: now };
        changed = true;
      }
    });
    Object.keys(draftSeen).forEach(function (k) {
      if (!curKeys[k] && b[k]) { delete b[k]; changed = true; }
    });
    draftSeen = {};
    cur.forEach(function (e) { draftSeen[e.key] = e.raw; });
    if (changed) writeBackups(b);
  }
  // 起動時：下書きが消えていて、48時間以内の控えが残っているときだけ戻す
  function draftRestore() {
    var b = readBackups();
    var now = Date.now();
    var curKeys = {};
    draftEntries().forEach(function (e) { curKeys[e.key] = true; });
    Object.keys(b).forEach(function (k) {
      var rec = b[k];
      if (!rec || typeof rec.raw !== 'string' || now - (rec.at || 0) > 48 * 3600 * 1000) return;
      if (curKeys[k]) return;
      try { window.localStorage.setItem(k, rec.raw); } catch (e) { /* 戻せなくても進む */ }
    });
    draftSeen = {};
    draftEntries().forEach(function (e) { draftSeen[e.key] = e.raw; });
  }
  // 進行中の下書き（今日の日付で、開始済み or 種目あり）があれば入力画面を開き直す
  function draftAutoOpen() {
    var today = draftToday();
    var hit = false;
    draftEntries().forEach(function (e) {
      var o = draftParse(e.raw);
      if (o && o.draft.date === today && draftActive(o)) hit = true;
    });
    if (!hit) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (draftTouched || tries > 40) { clearInterval(timer); return; }
      if (document.querySelector('dialog.pn-te[open]')) { clearInterval(timer); return; }
      var btn = document.querySelector('.pn-te-launch-button');
      if (btn) { clearInterval(timer); btn.click(); }
    }, 250);
  }
  function draftGuardInit() {
    ensureStyle();
    draftRestore();
    draftSync();
    setInterval(draftSync, 2000);
    document.addEventListener('visibilitychange', function () { if (document.hidden) draftSync(); });
    window.addEventListener('pagehide', draftSync);
    document.addEventListener('pointerdown', function () { draftTouched = true; }, true);
    document.addEventListener('keydown', function () { draftTouched = true; }, true);
    draftAutoOpen();
  }
  draftGuardInit();

  // ---------- 8) 開始時刻と所要時間の手入力 ----------
  // personal 版の入力画面では、開始時刻（下書きの time）と所要時間（下書きの durationH・時間単位）を
  // 入れる欄が画面に出ない。値はモジュール側に最初からあり、タイマー未開始のまま保存すると
  // そのまま行（開始時刻・時間分）になる。ただし入力中（ダイアログ表示中）に localStorage の
  // 下書きを書き換えると、モジュールの競合ガードが働いて保存が止まってしまう（実測で確認済み）。
  // そのため手入力は「下書きへ書く → ページを開き直す → モジュールが読み直した状態で開く」の
  // 順序でのみ反映する。開き直しはモジュール自身の下書き復元の仕組みに乗るため、競合扱いにならない。
  // タイマー実行中（startedAt あり）はタイマーが優先されるので、このパネルは出さない。
  // 保存の送信箱（outbox）が残っている間も出さない（保存済み・未送信の記録と競合させないため）。
  var MT_ID = 'pnManualTime';
  var MT_FLAG = 'pn.anko.manual-time.v1';
  var OUTBOX_PREFIX = 'pn.app.training.outbox.v1:';
  var mtLastSyncRaw = null;
  var mtDirty = false;
  var mtApplying = false;
  var mtLastModuleInput = 0;

  function storedDraft(url) {
    try { return draftParse(window.localStorage.getItem(DRAFT_PREFIX + url)); } catch (e) { return null; }
  }
  function manualBlockedByOutbox(url) {
    var raw = null;
    try { raw = window.localStorage.getItem(OUTBOX_PREFIX + url); } catch (e) { return true; }
    if (!raw) return false;
    var o = null;
    try { o = JSON.parse(raw); } catch (e) { return true; }
    if (!o || typeof o !== 'object') return true;
    if (o.state === 'sending' || o.state === 'unsent') return true;
    if (o.state === 'saved') {
      // 保存済みの表示が出ている間は、その記録の下書きを触らない
      return !!document.querySelector('dialog.pn-te .session-ok');
    }
    return true;
  }
  function manualPanelState() {
    var root = entryRoot();
    if (!root) return null;
    var dlg = root.querySelector('dialog.pn-te');
    if (!dlg || !dlg.hasAttribute('open')) return null;
    var main = dlg.querySelector('main.screen');
    if (!main) return null;
    var session = main.querySelector('section.session');
    if (!session) return null; // メイン画面のときだけ（種目の詳細画面には出さない）
    var url = destUrl();
    if (!url) return null;
    var o = storedDraft(url);
    if (!o) return null;
    if (o.startedAt != null) return null; // タイマー実行中はタイマー優先
    if (manualBlockedByOutbox(url)) return null;
    return { root: root, main: main, session: session, url: url, stored: o };
  }

  function buildManualPanel() {
    var panel = document.createElement('div');
    panel.id = MT_ID;
    panel.className = 'pn-manual-time';
    var label = document.createElement('div');
    label.className = 'pn-mt-label';
    label.textContent = '開始時刻と所要時間（手入力）';
    panel.appendChild(label);
    var row = document.createElement('div');
    row.className = 'pn-mt-row';
    var l1 = document.createElement('label');
    l1.appendChild(document.createTextNode('開始 '));
    var timeIn = document.createElement('input');
    timeIn.type = 'time';
    timeIn.className = 'pn-mt-time';
    l1.appendChild(timeIn);
    row.appendChild(l1);
    var l2 = document.createElement('label');
    l2.appendChild(document.createTextNode('所要 '));
    var minIn = document.createElement('input');
    minIn.type = 'number';
    minIn.className = 'pn-mt-min';
    minIn.min = '0';
    minIn.step = '1';
    minIn.inputMode = 'numeric';
    l2.appendChild(minIn);
    l2.appendChild(document.createTextNode(' 分'));
    row.appendChild(l2);
    panel.appendChild(row);
    var apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'pn-mt-apply';
    apply.textContent = 'この内容でセット';
    apply.addEventListener('click', applyManualTime);
    panel.appendChild(apply);
    var note = document.createElement('p');
    note.className = 'pn-mt-note';
    note.textContent = 'セットすると画面が一度開き直します。所要時間（分）を入れると、タイマーなしでも「Finish」から保存できます。タイマーを使ったときはタイマーが優先されます。';
    panel.appendChild(note);
    var msg = document.createElement('p');
    msg.className = 'pn-mt-msg';
    msg.setAttribute('role', 'status');
    panel.appendChild(msg);
    panel.addEventListener('input', function () { mtDirty = true; });
    return panel;
  }

  function ensureManualPanel() {
    var st = manualPanelState();
    var panel = document.getElementById(MT_ID);
    if (!st) { if (panel) panel.remove(); mtLastSyncRaw = null; return; }
    ensureStyle();
    if (!panel) { panel = buildManualPanel(); mtLastSyncRaw = null; mtDirty = false; }
    var stats = st.main.querySelector('.field.stats');
    var rowEl = stats && stats.closest ? stats.closest('.row') : null;
    if (rowEl) {
      if (panel.previousElementSibling !== rowEl) rowEl.insertAdjacentElement('afterend', panel);
    } else if (panel.nextElementSibling !== st.session) {
      st.session.insertAdjacentElement('beforebegin', panel);
    }
    var raw = null;
    try { raw = window.localStorage.getItem(DRAFT_PREFIX + st.url); } catch (e) { /* 読めなければ同期しない */ }
    if (raw !== mtLastSyncRaw) {
      mtLastSyncRaw = raw;
      var ae = document.activeElement;
      if (!mtDirty && !(ae && panel.contains(ae))) {
        panel.querySelector('.pn-mt-time').value = st.stored.draft.time || '';
        var dh = st.stored.draft.durationH;
        panel.querySelector('.pn-mt-min').value =
          dh != null && String(dh).trim() !== '' && Number.isFinite(Number(dh))
            ? String(Math.round(Number(dh) * 60)) : '';
      }
    }
  }

  async function applyManualTime() {
    var panel = document.getElementById(MT_ID);
    if (!panel || mtApplying) return;
    var msg = panel.querySelector('.pn-mt-msg');
    var timeVal = panel.querySelector('.pn-mt-time').value || '';
    var minVal = (panel.querySelector('.pn-mt-min').value || '').trim();
    if (timeVal !== '' && !/^\d{2}:\d{2}$/.test(timeVal)) {
      msg.textContent = '開始時刻を確認してください。';
      return;
    }
    if (minVal !== '' && !/^\d+$/.test(minVal)) {
      msg.textContent = '所要時間は分単位の数字で入れてください。';
      return;
    }
    mtApplying = true;
    msg.textContent = 'セットしています…';
    // モジュール側の下書き保存が落ち着いてから読む（直前の入力を取りこぼさないため）
    var t0 = Date.now();
    while (Date.now() - t0 < 2500 && Date.now() - mtLastModuleInput < 800) await sleep(150);
    var url = destUrl();
    var o = url ? storedDraft(url) : null;
    if (!url || !o) {
      msg.textContent = '下書きが見つかりませんでした。';
      mtApplying = false;
      return;
    }
    if (o.startedAt != null) {
      msg.textContent = 'タイマーが動いているため使えません。';
      mtApplying = false;
      return;
    }
    if (manualBlockedByOutbox(url)) {
      msg.textContent = '保存の処理中のため使えません。';
      mtApplying = false;
      return;
    }
    o.draft.time = timeVal;
    // 所要時間はモジュールのタイマー換算（ct）と同じ丸めで「時間」の文字列にする
    o.draft.durationH = minVal === '' ? '' : String(Math.round(parseInt(minVal, 10) / 60 * 100) / 100);
    try {
      window.localStorage.setItem(DRAFT_PREFIX + url, JSON.stringify(o));
      window.sessionStorage.setItem(MT_FLAG, JSON.stringify({ at: Date.now(), dest: url }));
    } catch (e) {
      msg.textContent = '書き込みできませんでした。';
      mtApplying = false;
      return;
    }
    msg.textContent = 'セットしました。画面を開き直します…';
    await sleep(60);
    window.location.reload();
  }

  // セット後の開き直しで、入力画面を自動で開く（本人が先に操作したら開かない）
  function manualTimeInit() {
    var flag = null;
    try {
      flag = JSON.parse(window.sessionStorage.getItem(MT_FLAG) || 'null');
      window.sessionStorage.removeItem(MT_FLAG);
    } catch (e) { flag = null; }
    if (!flag || typeof flag.dest !== 'string' || Date.now() - (flag.at || 0) > 10 * 60 * 1000) return;
    if (!storedDraft(flag.dest)) return;
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (draftTouched || tries > 40) { clearInterval(timer); return; }
      if (document.querySelector('dialog.pn-te[open]')) { clearInterval(timer); return; }
      var btn = document.querySelector('.pn-te-launch-button');
      if (btn) { clearInterval(timer); btn.click(); }
    }, 250);
  }
  document.addEventListener('input', function (e) {
    var p = document.getElementById(MT_ID);
    if (p && e.target && p.contains(e.target)) return; // パネル内の入力はモジュール側の変更に数えない
    if (e.target && e.target.closest && e.target.closest('dialog.pn-te')) mtLastModuleInput = Date.now();
  }, true);
  document.addEventListener('change', function (e) {
    if (e.target && e.target.closest && e.target.closest('dialog.pn-te')) mtLastModuleInput = Date.now();
  }, true);
  manualTimeInit();

  // ---------- 9) 重量欄の「＋」ボタン／セット追加時の自動フォーカス止め ----------
  // (a)「＋」ボタン：本人の用途はセット追加ではなく、重量欄へ「+40」のような値を
  //     入れるための「+」文字の入力。マシン種目でマシン自体の重さが分からないとき、
  //     プレート分の重さだけを +40 と記録する使い方をする。
  //     入力中にキーボードの上へ出る白いバー（∧ ∨ ✓）は iOS Safari 標準の入力
  //     アシストバーで、ページ側の要素ではない（モジュール・画面本体のどちらにも
  //     該当する要素・記号・ツールバー実装がないことを実物で確認済み）。そこへボタンは
  //     足せないので、重量欄にフォーカスがある間だけ、入力欄に追従する「＋」を
  //     アドオン側で出す。置き場所はモーダルダイアログの内側（外だとダイアログ
  //     の下に隠れて見えない・押せない）。
  //     配置はキーボード高さの推定に頼らない。以前は visualViewport から求めた
  //     キーボード高さ＋10px の位置に置いていたが、サードパーティ製キーボードでは
  //     visualViewport の縮小量・変化タイミングが標準キーボードと異なり、推定が
  //     小さく出て FAB の下半分がキーボード領域に入り込み、OS のキーボード
  //     （Web コンテンツより常に前面）に隠れて押せなくなった（実機で確認）。
  //     フォーカス中の入力欄はブラウザが必ず見える領域内へスクロールさせるので、
  //     その getBoundingClientRect を基準に「入力欄の上（空きがなければ下、
  //     それもなければ横）」へ置き、見えている領域（visualViewport）の内側へ
  //     必ずクランプする。キーボードは見えている領域より下にしか来ないため、
  //     推定がずれても重ならない。
  //     押すとフォーカス中の重量欄の先頭へ「+」を足す（既に「+」始まりなら何もしない）。
  //     モジュール側の数字検証は先頭の「+」を許す形（/^[+-]?(?:\d+...)$/、実物で
  //     確認済み）で、保存すると内訳テキストに「重量 +40kg」とそのまま残り、
  //     1RM 表示も 40kg として計算される（実モジュールの smoke テストで確認済み）。
  // (b) 自動フォーカス止め：セットが増えるとモジュールは最後のセット行の最初の入力欄へ
  //     focus() する（詳細画面コンポーネントの useEffect、モジュール実物で確認済み）ため、
  //     追加のたびにキーボードが勝手に出る。「Add set」が押された時点で抑止時間枠を開き、
  //     その間に ol.sets 内の入力欄へプログラムからフォーカスが移ったら blur する。
  //     本人が入力欄を直接タップした場合は、直前の pointerdown の対象で見分けて妨げない。
  var FAB_ID = 'pnAddSetFab';
  var suppressFocusUntil = 0;
  var lastSetCount = -1;
  var lastPointer = { t: 0, target: null };
  var fabFiredAt = 0;
  var fabTarget = null; // 最後にフォーカスした重量欄（「＋」の入力先）

  function armSuppress() { suppressFocusUntil = Date.now() + 1200; }

  // 重量欄の判別：セット行（fieldset.set）の中にあり、.field の幅クラスが w-kg か、
  // ラベル文言が「重量」/「Weight」。基準体重（手入力）や加重／補助は対象外。
  function isWeightInput(el) {
    if (!el || el.tagName !== 'INPUT' || !el.closest) return false;
    if (!el.closest('fieldset.set')) return false;
    var f = el.closest('.field');
    if (!f) return false;
    if ((f.className || '').split(/\s+/).indexOf('w-kg') >= 0) return true;
    var lab = f.querySelector('label');
    var tx = lab ? lab.textContent.trim() : '';
    return tx === '重量' || tx === 'Weight';
  }

  // 「＋」ボタンの表示先になる重量欄を追いかけ、表示の再評価を促す
  document.addEventListener('focusin', function (e) {
    if (isWeightInput(e.target)) fabTarget = e.target;
    schedule();
  }, true);
  document.addEventListener('focusout', function () { setTimeout(schedule, 60); }, true);

  document.addEventListener('pointerdown', function (e) {
    lastPointer = { t: Date.now(), target: e.target };
  }, true);

  // 「Add set」が押されたら、モジュールの再描画・自動フォーカスより前に時間枠を開く。
  // 前回コピー等がプログラムから click() した場合も、click イベントは伝播するので拾える。
  document.addEventListener('click', function (e) {
    var root = entryRoot();
    if (!root || !e.target || !root.contains(e.target)) return;
    var b = e.target.closest ? e.target.closest('button') : null;
    if (b && (b.textContent.trim() === 'Add set' || b.textContent.trim() === 'セットを追加')) armSuppress();
  }, true);

  document.addEventListener('focusin', function (e) {
    if (Date.now() > suppressFocusUntil) return;
    var el = e.target;
    if (!el || !el.closest || !el.closest('ol.sets')) return;
    if (Date.now() - (window.pnLastTabAt || 0) < 500) return; // キーボードのTabで入った場合は妨げない
    if (Date.now() - lastPointer.t < 700 && lastPointer.target) {
      var t = lastPointer.target;
      if (t === el || el.contains(t) || (t.contains && t.contains(el))) return; // 本人のタップ
    }
    el.blur();
  }, true);

  // クリック経由でない追加（将来の経路追加）への保険：行数が増えたら時間枠を開く
  function trackSetCount() {
    var ctx = detailCtx();
    if (!ctx) { lastSetCount = -1; return; }
    var n = setRows(ctx.root).length;
    if (lastSetCount >= 0 && n > lastSetCount) armSuppress();
    lastSetCount = n;
  }

  // 「＋」を押したとき：フォーカス中の重量欄の先頭へ「+」を足す。
  // 値の書き換えは既存の setValue（ネイティブセッター＋input イベント）で行い、
  // モジュール（React）の状態にも反映させる。キャレットは「+」の分だけ後ろへずらす。
  function onFabPlus() {
    var el = fabTarget;
    if (!el || !el.isConnected || !isWeightInput(el)) return;
    if (document.activeElement !== el) { try { el.focus(); } catch (_) {} }
    var v = el.value || '';
    if (v.trim().charAt(0) === '+') return; // 既に「+」始まりなら二重に付けない
    var start = 0, end = 0;
    try { start = el.selectionStart || 0; end = el.selectionEnd || 0; } catch (_) {}
    setValue(el, '+' + v);
    try { el.setSelectionRange(start + 1, end + 1); } catch (_) {}
    setTimeout(schedule, 60);
  }
  var FAB_SIZE = 52;
  var FAB_GAP = 8;
  var FAB_EDGE = 14;
  function placeFab() {
    var fab = document.getElementById(FAB_ID);
    if (!fab) return;
    var vv = window.visualViewport;
    var offTop = vv && typeof vv.offsetTop === 'number' ? vv.offsetTop : 0;
    var offLeft = vv && typeof vv.offsetLeft === 'number' ? vv.offsetLeft : 0;
    var visW = vv && typeof vv.width === 'number' ? vv.width : window.innerWidth;
    var visH = vv && typeof vv.height === 'number' ? vv.height : window.innerHeight;
    // 見えている領域（レイアウト座標）。キーボードはこの下端より下にしか来ない
    var visTop = offTop;
    var visBottom = offTop + visH;
    // 横位置は見えている領域の右端（従来どおり）
    var left = offLeft + visW - FAB_EDGE - FAB_SIZE;
    var top = null;
    var el = fabTarget;
    if (el && el.isConnected && el.getBoundingClientRect) {
      // getBoundingClientRect は見えている領域基準の座標。fixed の基準
      // （レイアウト座標）へは visualViewport のオフセットを足して直す
      var r = el.getBoundingClientRect();
      var inputTop = r.top + offTop;
      var inputBottom = r.bottom + offTop;
      var above = inputTop - FAB_GAP - FAB_SIZE;
      var below = inputBottom + FAB_GAP;
      if (above >= visTop + 4) top = above; // 入力欄の上に空きがあればそこ
      else if (below + FAB_SIZE <= visBottom - 4) top = below; // なければ入力欄のすぐ下
      else top = inputTop + (r.height || 0) / 2 - FAB_SIZE / 2; // 最後は入力欄の横の高さ
    }
    if (top == null) top = visBottom - FAB_EDGE - FAB_SIZE; // 欄が取れないときは見えている領域の右下
    // 見えている領域からはみ出さないよう必ずクランプする（キーボード領域へは入らない）
    if (visH >= FAB_SIZE + 16) {
      if (top < visTop + 4) top = visTop + 4;
      if (top > visBottom - 4 - FAB_SIZE) top = visBottom - 4 - FAB_SIZE;
    }
    fab.style.top = Math.round(top) + 'px';
    fab.style.left = Math.round(left) + 'px';
    fab.style.right = 'auto';
    fab.style.bottom = 'auto';
  }
  function ensureFab() {
    var ctx = detailCtx();
    var fab = document.getElementById(FAB_ID);
    // 出すのは「詳細画面で、重量欄にフォーカスがある間」だけ
    var active = document.activeElement;
    var show = !!ctx && !!fabTarget && fabTarget.isConnected &&
      active === fabTarget && isWeightInput(fabTarget);
    if (!show) { if (fab) fab.remove(); return; }
    var dlg = ctx.root.querySelector('dialog.pn-te');
    if (!dlg) { if (fab) fab.remove(); return; }
    ensureStyle();
    if (!fab) {
      fab = document.createElement('button');
      fab.id = FAB_ID;
      fab.type = 'button';
      fab.className = 'pn-addset-fab';
      fab.textContent = '＋';
      fab.setAttribute('aria-label', '重量に「+」を入力');
      fab.addEventListener('pointerdown', function (e) {
        e.preventDefault(); // 入力欄からフォーカスを奪わず、キーボードを開いたままにする
        fabFiredAt = Date.now();
        onFabPlus();
      });
      fab.addEventListener('click', function (e) {
        if (Date.now() - fabFiredAt < 500) { e.preventDefault(); return; }
        onFabPlus(); // キーボード操作など pointerdown を伴わないクリック
      });
    }
    if (fab.parentElement !== dlg) dlg.appendChild(fab);
    placeFab();
  }
  if (window.visualViewport && window.visualViewport.addEventListener) {
    window.visualViewport.addEventListener('resize', placeFab);
    window.visualViewport.addEventListener('scroll', placeFab);
  }
  window.addEventListener('resize', placeFab);
  // ダイアログ内のスクロールでは入力欄だけが動く（visualViewport のイベントが
  // 来ないことがある）ので、スクロールにも追随させる（capture で内側の
  // スクローラの分まで拾う）
  document.addEventListener('scroll', placeFab, true);

  // ---------- 10) キーボードの統一（重量・回数・RPE） ----------
  // 本人の指示：重量・レップ数・RPE の入力欄では、スクリーンショットの数字
  // キーパッド（数字＋小数点「.」＋削除、いわゆる decimal パッド）を、どんな時も
  // 固定で出す。実物の現状（モジュール training-entry-C54xiVcN.js と実DOMで確認）:
  // セット行の数値欄は共通部品 Jt が <input type="text" inputMode={mode}> を描き、
  // mode は 重量（Weight）= decimal / RPE = decimal / 回数（Reps）= numeric。
  // 回数だけ numeric で「.」のないキーパッドになるため、欄ごとにキーボードが違う。
  // type は全て text、pattern 属性は無し。なお保存済み記録の編集画面（画面本体の
  // teRenderSets）は、メモ・加重／補助以外の全欄に最初から decimal を付けている
  // ため、そちらは変更不要（実物で確認済み）。
  // 判別方法：Jt は .field の中にラベル要素を必ず描く（詳細レイアウトでは
  // 重量 / 回数 / RPE、コンパクト表示では隠しラベル Weight / Reps / RPE）。
  // コンパクト表示では .field に幅クラス w-kg / w-rep / w-rpe も付く。
  // ラベル文言か幅クラスのどちらかが一致した欄だけを対象にし、時間（Time）・
  // 基準体重・加重／補助・メモ等の欄には触れない。
  // 設定はアドオン側で inputmode="decimal" を上書きするだけ（モジュール本体は
  // 無改造）。React は props の変わらない属性を再描画で書き直さないため上書きは
  // 保たれ、行が作り直された場合は監視（schedule）で付け直す。
  var KB_TARGET_LABELS = { '重量': 1, '回数': 1, 'RPE': 1, 'Weight': 1, 'Reps': 1 };
  var KB_TARGET_CLASSES = { 'w-kg': 1, 'w-rep': 1, 'w-rpe': 1 };
  function isKbTargetInput(inp) {
    var f = inp.closest ? inp.closest('.field') : null;
    if (!f) return false;
    var cls = (f.className || '').split(/\s+/);
    for (var i = 0; i < cls.length; i++) if (KB_TARGET_CLASSES[cls[i]]) return true;
    var lab = f.querySelector('label');
    return !!(lab && KB_TARGET_LABELS[lab.textContent.trim()]);
  }
  function unifySetInputModes() {
    var root = entryRoot();
    if (!root) return;
    var rows = setRows(root);
    for (var i = 0; i < rows.length; i++) {
      var inputs = rows[i].querySelectorAll('input');
      for (var j = 0; j < inputs.length; j++) {
        if (isKbTargetInput(inputs[j]) && inputs[j].inputMode !== 'decimal') {
          inputs[j].inputMode = 'decimal';
        }
      }
    }
  }

  // ---------- 起動と監視 ----------
  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () {
      pending = false;
      ensureBar();
      updateDiff();
      ensureSetTools();
      renderPartChips();
      ensureManualPanel();
      trackSetCount();
      ensureFab();
      unifySetInputModes();
    }, 80);
  }

  function start() {
    var root = entryRoot();
    if (!root) { setTimeout(start, 300); return; }
    var mo = new MutationObserver(schedule);
    mo.observe(root, { childList: true, subtree: true });
    document.addEventListener('input', schedule, true);
    document.addEventListener('change', schedule, true);
    document.addEventListener('click', function () { setTimeout(schedule, 150); }, true);
    schedule();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
