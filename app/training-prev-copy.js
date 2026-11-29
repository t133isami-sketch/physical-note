// Physical Note（app/ 版）用 追加スクリプト: 前回コピー
// 既存のトレーニング入力モジュールには一切触れず、種目の詳細画面に
// 「前回をそのまま入力」ボタンを足すだけの拡張。
// 前回の記録は、既存モジュールが保存成功時に端末内へ残している履歴
// （localStorage の pn.app.training.history.v2:<シートURL>）を読む。
// 履歴がない・デモ表示のときは何も表示しない。
(function () {
  'use strict';
  var BAR_ID = 'pnPrevCopyBar';
  var STYLE_ID = 'pnPrevCopyStyle';

  function norm(s) { return String(s == null ? '' : s).trim().replace(/\s+/g, ' '); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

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

  function setValue(el, value) {
    if (!el) return;
    var proto = el.tagName === 'SELECT' ? window.HTMLSelectElement.prototype
      : el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
    var desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc && desc.set) desc.set.call(el, value); else el.value = value;
    el.dispatchEvent(new window.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  }

  function detailCtx() {
    var root = document.getElementById('trainingEntryRoot');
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
      '.pn-prev-copy{margin:10px 0 2px}' +
      '.pn-prev-copy-btn{width:100%;padding:12px;border:0;border-radius:12px;' +
      'background:#6a4c9c;color:#fff;font-size:15px;font-weight:700;cursor:pointer}' +
      '.pn-prev-copy-btn:active{opacity:.85}' +
      '.pn-prev-copy-btn.done{background:#4b2e83}';
    document.head.appendChild(st);
  }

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
  function baseWeightInput(fs) {
    var fields = fs.querySelectorAll('.bw .field');
    for (var i = 0; i < fields.length; i++) {
      var lab = fields[i].querySelector('label');
      if (lab && lab.textContent.indexOf('基準体重') >= 0) return fields[i].querySelector('input');
    }
    return null;
  }

  async function onCopy() {
    var ctx = detailCtx();
    if (!ctx) return;
    var rec = readRecord(ctx.nameInput.value);
    if (!rec) return;
    var root = ctx.root;
    var btn = document.querySelector('#' + BAR_ID + ' button');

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
      var s = rec.sets[i] || {};
      var rowsNow = setRows(root);
      var fs = rowsNow[i];
      if (!fs) break;
      if (rec.kind === 'bodyweight' && s.bodyWeightSource) {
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
      if (rec.mode === 'reps') {
        setValue(fieldInput(fs, 'w-rep'), s.reps || '');
      } else {
        var timeInput = null;
        var allInputs = fs.querySelectorAll('input');
        for (var ti = 0; ti < allInputs.length; ti++) {
          var lab = allInputs[ti].id ? fs.querySelector('label[for="' + allInputs[ti].id + '"]') : null;
          if (lab && lab.textContent.trim() === 'Time') { timeInput = allInputs[ti]; break; }
        }
        var mm = s.minutes || '', ss = s.seconds || '';
        if (timeInput && (mm !== '' || ss !== '')) {
          setValue(timeInput, String(mm || '0') + ':' + String(ss || '0').padStart(2, '0'));
        }
      }
      var rpe = fieldInput(fs, 'w-rpe');
      if (rpe && typeof s.rpe === 'string') setValue(rpe, s.rpe);
      await sleep(30);
    }

    if (btn) {
      btn.textContent = '入力しました';
      btn.classList.add('done');
      setTimeout(function () { btn.classList.remove('done'); ensureBar(); }, 2000);
    }
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; ensureBar(); }, 80);
  }

  function start() {
    var root = document.getElementById('trainingEntryRoot');
    if (!root) { setTimeout(start, 300); return; }
    var mo = new MutationObserver(schedule);
    mo.observe(root, { childList: true, subtree: true });
    document.addEventListener('input', schedule, true);
    document.addEventListener('change', schedule, true);
    ensureBar();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
