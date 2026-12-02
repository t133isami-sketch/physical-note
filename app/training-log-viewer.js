// Physical Note（app/ 版）用 追加スクリプト：入力画面から「記録を見る」を開く（読み取り専用）
// 入力モジュール本体には触れない。入力画面のダイアログはそのまま残し、その上に別のダイアログ（#pnLogViewer）を重ねて出すため、
// 閉じれば入力中の下書き・種目・セットは元のまま（モジュールの状態を一切書き換えない）。
// 記録の読み取りは本体の window.pnTrainingLog（既存の月ごとの読み込みを使う。書き込みなし）。
(function () {
  'use strict';
  var BTN_ID = 'pnLogOpen', VIEW_ID = 'pnLogViewer', opener = null;

  function root() { return document.getElementById('trainingEntryRoot'); }

  function ensureViewer() {
    var v = document.getElementById(VIEW_ID);
    if (v) return v;
    v = document.createElement('dialog');
    v.id = VIEW_ID;
    v.setAttribute('aria-label', 'トレーニング記録（全日程）');
    v.innerHTML = '<div class="lv-head"><h2>トレーニング記録（全日程）</h2><button type="button" class="lv-close">閉じる</button></div>' +
      '<div class="lv-body" tabindex="-1"></div>';
    v.querySelector('.lv-close').addEventListener('click', function () { v.close(); });
    v.addEventListener('close', function () {
      var o = opener; opener = null;
      if (o && o.isConnected) { try { o.focus(); } catch (e) { /* 戻せなくても進む */ } }
    });
    document.body.appendChild(v);
    return v;
  }

  function openViewer(btn) {
    var v = ensureViewer(), body = v.querySelector('.lv-body');
    opener = btn || null;
    body.innerHTML = '<p class="lv-note">読み込み中…</p>';
    if (!v.open) v.showModal();
    var api = window.pnTrainingLog;
    if (typeof api !== 'function') { body.innerHTML = '<p class="lv-note">記録を読み取れませんでした。</p>'; return; }
    api().then(function (r) {
      var head = '<p class="lv-note">' + r.year + '年の記録 ' + r.count + '件（新しい順・見るだけ）' +
        (r.failed ? '・読み込めない月が' + r.failed + 'か月あります' : '') + '</p>';
      body.innerHTML = head + (r.count ? r.html : '<p class="lv-note">この年のトレーニング記録はまだありません。</p>');
      body.scrollTop = 0;
    }, function () { body.innerHTML = '<p class="lv-note">記録を読み取れませんでした。</p>'; });
  }

  // 入力画面（メイン・種目の詳細とも）の見出し「Physical Note」の下にボタンを置く
  function ensureButton() {
    var r = root(), dlg = r && r.querySelector('dialog.pn-te[open]');
    var btn = document.getElementById(BTN_ID);
    var brand = dlg && dlg.querySelector('.page > .brand');
    if (!brand) { if (btn) btn.remove(); return; }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = BTN_ID;
      btn.className = 'pn-log-open';
      btn.textContent = '記録を見る';
      btn.addEventListener('click', function () { openViewer(btn); });
    }
    if (brand.nextElementSibling !== btn) brand.insertAdjacentElement('afterend', btn);
  }

  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; ensureButton(); }, 80);
  }
  function start() {
    var r = root();
    if (!r) { setTimeout(start, 300); return; }
    new MutationObserver(schedule).observe(r, { childList: true, subtree: true });
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
