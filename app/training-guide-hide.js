// Physical Note（app/ 版）用 追加スクリプト：入力モジュールの「説明文・注記」を表示しない
// 入力モジュール本体には触れない。説明文の要素に data-pn-guide を付け、シェル側CSSで非表示にするだけ（文面や React の状態は変えない）。
// 項目名・ラベル・ボタン・エラー／確認の文言・記録内容や計算結果の表示は対象外（下の一覧にある文面だけを隠す）。
(function () {
  'use strict';
  var GUIDE = [
    '空欄のままではオフになりません。',
    'アプリへ戻ります。終了・保存にはなりません。',
    '種目別の詳細から自動で計算しません。',
    '入力した値をそのまま表示します。',
    '終了は保存とは別の操作です。',
    '切り替えても入力した値は残ります。',
    '基準＋調整・プレートのみは未実装です',
    'セットごとに「自重のみ」か「体重を手入力」を選びます。',
    '時間の入力形式は仮です',
    '未実装です（入力方法は未決定）。',
    '入力から記録文を作ります。',
    'コピーした記録文を、いつものMuseに貼り付けます。',
    '入力を変えると、この確認は外れます。',
    '本人の実績と確認でき、作れない理由がなくなるまでは',
    '+10（加重）や -25（補助）のように',
    '文章だけでも記録の形になります。',
    'このアプリでは保存しません。保存と結果の確認は',
    '入力はこのページ内だけ。',
    '記録文を作り、いつものMuseで保存します',
    '試作・保存なし'
  ];
  function isGuide(t) {
    t = (t || '').trim();
    if (!t) return false;
    for (var i = 0; i < GUIDE.length; i++) if (t.indexOf(GUIDE[i]) === 0) return true;
    return false;
  }
  function mark() {
    [].forEach.call(document.querySelectorAll('#trainingEntryRoot p,#trainingEntryRoot span,#trainingEntryRoot li,#trainingEntryRoot div,#trainEntrySlot p,#trainEntrySlot span,.pn-te-launch p'), function (el) {
      // 文面そのものを持つ末端の要素だけ（子に要素がある入れ物は対象にしない）。文面が変わったら印も付け直す（React が同じ要素の文字を差し替えるため）
      if (el.children.length) return;
      var g = isGuide(el.textContent), has = el.hasAttribute('data-pn-guide');
      if (g && !has) el.setAttribute('data-pn-guide', '1');
      else if (!g && has) el.removeAttribute('data-pn-guide');
    });
  }
  var pending = false;
  function schedule() { if (pending) return; pending = true; setTimeout(function () { pending = false; mark(); }, 60); }
  function start() {
    var r = document.getElementById('trainingEntryRoot');
    if (!r) { setTimeout(start, 300); return; }
    new MutationObserver(schedule).observe(r, { childList: true, subtree: true, characterData: true });
    var slot = document.getElementById('trainEntrySlot');
    if (slot) new MutationObserver(schedule).observe(slot, { childList: true, subtree: true, characterData: true });
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
