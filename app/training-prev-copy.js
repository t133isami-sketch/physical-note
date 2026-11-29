// Physical Note（app/ 版）用 追加スクリプト
// 既存のトレーニング入力モジュールには一切触れず、次の3つを足すだけの拡張。
//  1) 種目の詳細画面に「前回をそのまま入力」ボタン（前回のセットを丸ごと写す）
//  2) 詳細画面に「前回との差」の表示（トップ重量・合計回数・合計時間）
//  3) 入力のメイン画面で、選んだ部位でよくやる種目のチップ（押すと詳細が開いて前回が入る）
// 前回の記録は、既存モジュールが保存成功時に端末内へ残している履歴
// （localStorage の pn.app.training.history.v2:<シートURL>）を読む。
// 部位と種目の対応は、アプリ本体が読み込み済みの月の記録から集計する。
// 履歴がない・デモ表示のときは何も表示しない。
(function () {
  'use strict';
  var BAR_ID = 'pnPrevCopyBar';
  var DIFF_ID = 'pnPrevDiff';
  var CHIPS_ID = 'pnPartChips';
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
      '.pn-prev-copy{margin:10px 0 2px}' +
      '.pn-prev-copy-btn{width:100%;padding:12px;border:0;border-radius:12px;' +
      'background:#6a4c9c;color:#fff;font-size:15px;font-weight:700;cursor:pointer}' +
      '.pn-prev-copy-btn:active{opacity:.85}' +
      '.pn-prev-copy-btn.done{background:#4b2e83}' +
      '.pn-prev-diff{margin:8px 0 2px;font-size:14px;color:#4b2e83}' +
      '.pn-part-chips{margin:10px 0 2px}' +
      '.pn-part-chips .pn-pc-label{font-size:12px;color:#6e6878;margin-bottom:6px}' +
      '.pn-part-chips .pn-pc-row{display:flex;flex-wrap:wrap;gap:6px}' +
      '.pn-ex-chip{padding:8px 12px;border:0;border-radius:999px;background:#efe9f7;' +
      'color:#4b2e83;font-size:14px;cursor:pointer}' +
      '.pn-ex-chip:active{opacity:.85}';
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
        var ti = timeInput(fs);
        var mm = s.minutes || '', ss = s.seconds || '';
        if (ti && (mm !== '' || ss !== '')) {
          setValue(ti, String(mm || '0') + ':' + String(ss || '0').padStart(2, '0'));
        }
      }
      var rpe = fieldInput(fs, 'w-rpe');
      if (rpe && typeof s.rpe === 'string') setValue(rpe, s.rpe);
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

  // ---------- 起動と監視 ----------
  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () {
      pending = false;
      ensureBar();
      updateDiff();
      renderPartChips();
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
