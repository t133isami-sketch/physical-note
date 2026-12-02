// Physical Note（app/ 版）用 追加スクリプト：入力画面を開いたとき、日付を「アプリで表示中の日」に合わせる
// 入力モジュール本体には触れない。モジュール自身の日付欄へ、人が入力したときと同じ input イベントを送って変えるだけ
// （下書きの保存・競合の仕組みはモジュール側のまま。再読み込みは要らない）。種目・セット等の入力内容はそのまま残る。
// 合わせないとき：人が日付を直した／日付欄が使えない（モジュールが固定している）／ワークアウト開始済み（Finish が出ている）。
(function () {
  'use strict';
  var wasOpen = false, pendingSync = false, userTouched = false;

  function dlg() { return document.querySelector('#trainingEntryRoot dialog.pn-te[open]'); }
  function selected() {
    try { var b = window.pnTrainingBridge; var d = b && typeof b.selectedDate === 'function' ? b.selectedDate() : null; return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null; }
    catch (e) { return null; }
  }
  function setNative(el, v) {
    var set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function started(d) {
    var sess = d.querySelector('main.screen section.session');
    if (!sess) return false; // 試作（デモ）にはセッション欄がない
    return !![].some.call(sess.querySelectorAll('button'), function (b) { return b.textContent.trim() === 'Finish'; });
  }

  // 人が日付を直したら、このあと自動では触らない（信頼されたイベントだけ数える）
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (e.isTrusted && t && t.type === 'date' && t.closest && t.closest('#trainingEntryRoot')) userTouched = true;
  }, true);

  function tick() {
    var d = dlg();
    if (!d) { wasOpen = false; return; }
    if (!wasOpen) { wasOpen = true; pendingSync = true; userTouched = false; }
    if (!pendingSync) return;
    var input = d.querySelector('main.screen input[type="date"]');
    if (!input) return; // 種目の詳細などで日付欄がまだ出ていない：メイン画面になるまで待つ
    pendingSync = false;
    var sel = selected();
    if (!sel || userTouched || input.disabled || started(d) || input.value === sel) return;
    setNative(input, sel);
  }
  setInterval(tick, 250);
})();
