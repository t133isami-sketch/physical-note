# フィジカルノート

筋トレ・食事・体重を記録し、見るための画面です。記録そのものはここには置いていません。

- `index.html`：自分用のアプリ（自分のシートの読み取り口につながっています）
- `demo.html`：見本データで動くお試し版
- `start/`：ほかの人向けの配布ページ（記録シートのコピー → 読み取り口の設置 → アプリの発行）
- `start/guide.html`：Muse版の導入ガイド（記録シートの作成からMuseへの指示文、書き込みテストまで）
- `start/features.html`：アプリの使い方（画面ごとの押す場所とできること）。画面画像は `node tools/use-shots.js start/img` で見本データから撮り直せる
- `app/`：配布版のアプリ。Googleでログインし、自分のドライブの記録シートに記録・訂正・取消をする。記録シートは `app/template.json` と同じ形で作り、Museに送る指示文は `app/muse.txt`。以前の接続リンク（`#api=読み取り口のURL&k=合言葉`）は表示だけ
- `start/privacy.html` `start/terms.html` `start/support.html`：プライバシーポリシー、利用規約、データの削除・問い合わせ
- `tests/`：自動テスト（疑似Googleを使い、本物のGoogleにはつながない）
- `HANDOFF.md`：引き継ぎ（ファイルの役割・守る約束・変えたあとの手順）、`docs/`：完成品化チェックリストと検証計画
- `setup/physical-note.gs`：配布用の読み取り口（Apps Script）。シートを読むだけで、書き込みはしない
- `start/qrcode.js`：QRコード生成（qrcode-generator 1.4.4、MIT License, Copyright (c) 2009 Kazuhiko Arase）
