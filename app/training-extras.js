// Physical Note（app/ 版）：トレーニング入力の追加機能。入力モジュール本体には触れない。
//  1) シートの記録から「前回」の履歴を補う（機種変更・別端末で入れた記録・Museの記録でも前回が出る）
//  2) 種目名の候補（履歴＋標準の種目）
//  3) セットの印（ウォームアップ・ドロップ・スーパーセット・片側）。セットのメモに書くので、シートの形は変わらない
//  4) Finish の前の見直し（メモと詳細のセット数の違い・大きすぎる値・長すぎる時間）。もう一度押せば進める
(function () {
  'use strict';
  var STD = {
    '胸': ['ベンチプレス', 'インクラインベンチプレス', 'ダンベルプレス', 'ダンベルフライ', 'チェストプレス', 'ケーブルフライ', 'ディップス', '腕立て伏せ'],
    '背中': ['デッドリフト', '懸垂', 'ラットプルダウン', 'ベントオーバーロー', 'シーテッドロー', 'ワンハンドロー'],
    '脚': ['スクワット', 'レッグプレス', 'ブルガリアンスクワット', 'ルーマニアンデッドリフト', 'レッグエクステンション', 'レッグカール', 'カーフレイズ'],
    '肩': ['ショルダープレス', 'サイドレイズ', 'フロントレイズ', 'リアレイズ', 'フェイスプル'],
    '腕': ['アームカール', 'ハンマーカール', 'トライセプスプレスダウン', 'スカルクラッシャー'],
    '二頭': ['アームカール', 'ハンマーカール', 'インクラインカール', 'プリーチャーカール'],
    '三頭': ['トライセプスプレスダウン', 'スカルクラッシャー', 'ナローベンチプレス', 'フレンチプレス'],
    '前腕': ['リストカール', 'リバースリストカール', 'ファーマーズウォーク'],
    '腹筋': ['プランク', 'クランチ', 'レッグレイズ', 'アブローラー', 'ケーブルクランチ']
  };
  window.pnStdExercises = STD;
  var TAGS = ['ウォームアップ', 'ドロップ', 'スーパーセット', '片側'];
  var norm = function (s) { return String(s == null ? '' : s).trim().replace(/\s+/g, ' '); };
  var root = function () { return document.getElementById('trainingEntryRoot'); };
  function dest() { try { var d = window.pnTrainingBridge.destination(); return d && d.url || null; } catch (e) { return null; } }
  function readJson(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }

  // ---------- 1) 履歴の補完 ----------
  function toSets(ex) {
    var g = function (x, l) { var m = String(x).match(new RegExp('(?:^|／)' + l + ' ([^／]+)')); return m && m[1] !== '—' ? m[1].trim() : ''; };
    var n = function (s) { s = s.replace(/(kg|回)$/, ''); return s.length > 20 ? '' : s; };
    return ex.sets.slice(0, 50).map(function (x) {
      var bw = String(x).match(/^体重 ([^（]+)（手入力）/), o = {
        weightKg: n(g(x, '重量')), reps: n(g(x, '回数')), minutes: g(x, '分'), seconds: g(x, '秒'),
        bodyWeightSource: ex.kind === '自重' ? (bw && bw[1] !== '—' ? 'manual' : /^自重のみ/.test(x) ? 'bodyweight-only' : '') : '',
        bodyWeightKg: bw && bw[1] !== '—' ? n(bw[1]) : '', adjustKg: n(g(x, '加重・補助'))
      }, r = g(x, 'RPE');
      if (r && r.length <= 10) o.rpe = r;
      return o;
    }).filter(function (o) { return o.weightKg || o.reps || o.minutes || o.seconds; });
  }
  var histSig = null;
  function syncHistory() {
    var url = dest(), R = root();
    if (!url || window.pnLoggedOut || (R && R.querySelector('dialog[open]')) || typeof S === 'undefined' || typeof trParse !== 'function') return;
    var yms = Object.keys(S.cache), sig = [url].concat(yms.map(function (y) { return S.raw[y]; }), yms.map(function (y) { return !!S.at[y]; }), yms.map(function (y) { return S.cache[y]; }));
    if (histSig && histSig.length === sig.length && sig.every(function (x, i) { return x === histSig[i]; })) return;
    var key = 'pn.app.training.history.v2:' + url, h = readJson(key), items = h && h.v === 1 && h.items && typeof h.items === 'object' ? h.items : {}, ch = false;
    var latest = {};
    yms.forEach(function (ym) {
      (S.cache[ym] && S.cache[ym].training || []).forEach(function (t) {
        if (t.kind === 'オフ' || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return;
        var ex = t.detail && trParse(t.detail); if (!ex) return;
        ex.forEach(function (e) {
          var name = norm(e.name), old = latest[name]; if (!name || name.length > 200 || (old && old.date > t.date)) return;
          var sets = toSets(e); if (sets.length) latest[name] = { date: t.date, name: name, kind: e.kind === '自重' ? 'bodyweight' : 'normal', mode: e.mode === '時間制' ? 'time' : 'reps', sets: sets };
        });
      });
    });
    // 読み込んだ月の「前回」は、いまシートにある記録に合わせる（訂正・取消が反映されるように）。まだ読み直せていない月（端末の写しだけ）のものは残す
    Object.keys(items).forEach(function (n) { var o = items[n]; if (o && S.at[String(o.date).slice(0, 7)] && !latest[n]) { delete items[n]; ch = true; } });
    Object.keys(latest).forEach(function (n) { var o = items[n], l = latest[n]; if (o && ((o.date > l.date && !S.at[o.date.slice(0, 7)]) || (o.date === l.date && !S.at[l.date.slice(0, 7)]))) return; if (JSON.stringify(o) !== JSON.stringify(l)) { items[n] = l; ch = true; } });
    if (ch) {
      var a = Object.keys(items).map(function (k) { return items[k]; }).sort(function (x, y) { return x.date < y.date ? 1 : -1; }).slice(0, 300), o = {};
      a.forEach(function (x) { o[norm(x.name)] = x; });
      try { localStorage.setItem(key, JSON.stringify({ v: 1, items: o })); } catch (e) { /* 前回が出ないだけ */ }
    }
    histSig = sig;
  }
  setInterval(function () { if (document.visibilityState === 'visible') { syncHistory(); draftNote(); } }, 3000);
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('.pn-te-launch-button')) return;
    if (typeof enYearAsk === 'function' && !enYearAsk()) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    syncHistory();
  }, true);

  // ---------- 2) 種目名の候補 ----------
  function nameList(R) {
    var i = R.querySelector('.name-field input'); if (!i) return;
    var dl = document.getElementById('pnExNames');
    if (!dl) { dl = document.createElement('datalist'); dl.id = 'pnExNames'; document.body.appendChild(dl); }
    if (i.getAttribute('list') !== 'pnExNames') {
      var h = readJson('pn.app.training.history.v2:' + dest()), names = h && h.items ? Object.keys(h.items) : [];
      Object.keys(STD).forEach(function (p) { names = names.concat(STD[p]); });
      dl.textContent = '';
      names.filter(function (n, k) { return names.indexOf(n) === k; }).forEach(function (n) { var o = document.createElement('option'); o.value = n; dl.appendChild(o); });
      i.setAttribute('list', 'pnExNames');
    }
  }

  // ---------- 3) セットの印 ----------
  function setVal(el, v) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  var parts = function (s) { return norm(s).split('・').filter(Boolean); };
  function setTags(R) {
    R.querySelectorAll('ol.sets fieldset.set').forEach(function (fs) {
      var memo = fs.querySelector('.set-memo input'); if (!memo) return;
      var box = fs.querySelector('.pn-set-tag');
      if (!box) {
        box = document.createElement('div'); box.className = 'pn-set-tag'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'セットの種類');
        TAGS.forEach(function (t) {
          var b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.setAttribute('aria-pressed', 'false');
          b.addEventListener('click', function () {
            var m = fs.querySelector('.set-memo input'), a = parts(m.value), k = a.indexOf(t);
            if (k < 0) a.unshift(t); else a.splice(k, 1);
            var v = a.join('・'); if (v.length <= 200) setVal(m, v);
            setTags(R);
          });
          box.appendChild(b);
        });
        fs.appendChild(box);
      }
      var a = parts(memo.value);
      [].forEach.call(box.children, function (b) { var on = String(a.indexOf(b.textContent) >= 0); if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on); });
    });
  }

  // ---------- 4) Finish の前の見直し ----------
  // メモに書かれたセット数を数える（「60×10」は1セット、「60kg×10回×3セット」は3セット）。読み取れなければ 0
  function memoSets(s) {
    var n = 0;
    String(s || '').normalize('NFKC').split(/[\n、,;]+/).forEach(function (l) {
      var m = l.match(/\d+(?:\.\d+)?\s*(?:kg|キロ)?\s*[×xX*✕]\s*\d+\s*(?:回|reps?)?(?:\s*[×xX*✕]\s*(\d+)\s*(?:セット|sets?)?)?/i);
      if (m) { n += m[1] ? +m[1] : 1; return; }
      m = l.match(/(\d+)\s*(?:セット|sets?)/i); if (m) n += +m[1];
    });
    return n;
  }
  window.pnMemoSets = memoSets;
  function review() {
    var o = readJson('pn.app.training.draft.v2:' + dest()), d = o && o.draft, w = [];
    if (!d) return w;
    var sets = 0, num = function (x) { return parseFloat(String(x == null ? '' : x).normalize('NFKC')); };
    (d.exercises || []).forEach(function (e) {
      (e.sets || []).forEach(function (s, i) {
        var at = (e.name || '種目') + ' ' + (i + 1) + 'セット目';
        if (['weightKg', 'reps', 'minutes', 'seconds'].some(function (k) { return norm(s[k]); })) sets++;
        if (num(s.weightKg) > 400) w.push(at + '：重量が ' + s.weightKg + 'kg です');
        if (num(s.reps) > 100) w.push(at + '：回数が ' + s.reps + '回 です');
        if (num(s.minutes) > 180) w.push(at + '：時間が ' + s.minutes + '分 です');
      });
    });
    var m = memoSets(d.freeText);
    if (m && sets && m !== sets) w.push('メモには' + m + 'セット、種目の詳細には' + sets + 'セットあります。記録されるセット数は詳細の' + sets + 'セットです');
    if (typeof o.startedAt === 'number' && Date.now() - o.startedAt > 5 * 3600000) w.push('開始から' + Math.floor((Date.now() - o.startedAt) / 3600000) + '時間たっています。所要時間を確かめてください');
    return w;
  }
  var passed = '';
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#trainingEntryRoot button');
    if (!b || b.textContent.trim() !== 'Finish') return;
    var w = review(), sig = w.join('|'), old = document.getElementById('pnExWarn'); if (old) old.remove();
    if (!w.length || sig === passed) { passed = ''; return; }
    e.preventDefault(); e.stopPropagation(); passed = sig;
    var box = document.createElement('div'); box.id = 'pnExWarn'; box.className = 'pn-ex-warn'; box.setAttribute('role', 'alert');
    w.concat('このままでよければ、もう一度 Finish を押してください').forEach(function (t) { var p = document.createElement('p'); p.textContent = t; box.appendChild(p); });
    (b.closest('section') || b.parentNode).insertAdjacentElement('afterend', box); box.scrollIntoView({ block: 'nearest' });
  }, true);

  // ---------- 5) 入力ボタンの下の一言：下書きが本当に残っているときだけ出す ----------
  function draftNote() {
    var p = document.querySelector('.pn-te-launch-note'); if (!p || /^保存|確認/.test(p.textContent)) return;
    var o = readJson('pn.app.training.draft.v2:' + dest()), d = o && o.draft, box = readJson('pn.app.training.outbox.v1:' + dest());
    var on = !!d && !(box && box.state === 'saved') && (o.startedAt != null || (d.exercises || []).length > 0 || !!norm(d.freeText) || !!norm(d.bodyParts));
    p.hidden = !on;
  }

  var due = 0;
  function tick() { due = 0; draftNote(); var R = root(); if (!R) return; nameList(R); setTags(R); }
  var later = function () { if (!due) due = setTimeout(tick, 60); };
  function start() { var R = root(); if (!R) return; new MutationObserver(later).observe(R, { childList: true, subtree: true }); R.addEventListener('input', later); syncHistory(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
