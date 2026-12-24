# 引き継ぎ

最終更新 2026-12-25。作業ブランチ `claude/keen-turing-p55f5h`（起点は `main` の `7fe6adb`）。**`main` には反映していない**。`main` に入れると GitHub Pages で公開される。

## いまの状態

- `app/`（Googleログイン版）だけで、食事・体重・筋トレ・目標の記録、訂正、取消、復元、書き出し、ログアウトまでできる。
- **一般への販売はまだ不可**。実機確認・運営者情報・料金と決済・Googleのログイン画面の公開状態・βテストが残る → `docs/VALIDATION.md`
- 項目ごとの状態と確認方法 → `docs/CHECKLIST.md`

## ファイル

| ファイル | 役割 |
|---|---|
| `app/index.html` | 画面、Googleとの通信、書き込みのガード、記録の表示、筋トレの訂正画面 |
| `app/records.js` | 記録1件の保存（追加・変更・取消・復元）、結果が不明な記録の控え、見本 |
| `app/entry.js` | 食事・体重・目標の入力画面、下書き、はじめの案内 |
| `app/account.js` | 設定、ログアウト、書き出し、取り消した記録、更新の知らせ、起動（`pnReady`） |
| `app/analytics.js` | 7・30・90日の集計と比較 |
| `app/training-extras.js` | 筋トレ入力の追加機能（前回の補完・種目の候補・セットの印・見直し） |
| `app/training-*.js`（ほか） | 以前からある筋トレ入力の拡張 |
| `training-entry/module/` | 筋トレ入力の本体。**圧縮済みのものしかなく、ソースはこのリポジトリにない** |
| `app/sw.js` | オフライン用の保存。版の名前は中身のハッシュ |
| `app/template.json` `app/muse.txt` | 記録シートのひな形、Museに送る指示文 |

`index.html`（一番上）`demo.html` `gemini/` は以前の版で、今回は変えていない。

## 変えてはいけない約束

1. 対象の1行と監査ログ1行を、1つの `batchUpdate` で書く。直前に読み、直後に読み戻す。
2. 結果は 保存済み／失敗／不明／食い違い。**不明を保存済みとも失敗とも言わない。自動で送り直さない。**
3. 取消は行を消さず「有効」を FALSE。訂正は同じ記録ID。
4. 未入力は空欄。0にしない。一部だけの小計を合計にしない。
5. 既存シートへの書き込みは `gExGuard` の一度限りの許可と形の検査を通す。
6. 画面に説明文を増やさない（以前の決定）。ログに記録の中身を出さない。
7. 日付は日本時間。

## 変えたあとの手順

```bash
node tools/sw-version.js
```
```bash
node tests/unit/app.test.js && node tests/app-rm-rounding.test.js
```
```bash
node tests/e2e/run.js
```
```bash
node tests/e2e/sw.js
```

最初の1つを忘れると、利用者の端末に新しい版が届かない（単体テストが検出する）。E2Eは疑似Googleを使い、本物のGoogleにはつながない。画面が変わったら `node tools/use-shots.js start/img` で使い方の画像を撮り直す（要 `python3 -m http.server 8123`）。

## 証拠

- 起点の失敗と今の成功：`docs/CHECKLIST.md` の3節。再現は次のとおり（1つ目が起点、2つ目が今）。

```bash
mkdir -p /tmp/old && git archive 7fe6adb | tar -x -C /tmp/old && PN_ROOT=/tmp/old node tests/e2e/before-after.js
```
```bash
node tests/e2e/before-after.js
```

- 独立した検査：実装とは別の担当が操作して不具合を探し、直して再検査した。見つかったものと直し方は `docs/CHECKLIST.md` の4節（R・S・U・V・W・X・Y）、回帰テストは `tests/e2e/review.js`。
- 2026-12-25 時点のテスト数：画面操作104、単体133、RM計算5,422、オフライン・更新5。
- どれも疑似GoogleとPCのブラウザ（スマホ幅）での結果。**実際のGoogleと実機では確かめていない。**

## 入力が失われないための置き場

| 状態 | 置き場 |
|---|---|
| 食事・体重の書きかけ | `pn.app.entry.v1:meal`／`:weight`（保存先ごと） |
| 食事・体重の直しかけ | `pn.app.entry.v1:edit:記録ID` |
| 筋トレの直しかけ | `sessionStorage` の `pn.app.tedraft` |
| 送ったが結果が不明 | `pn.app.pending.v1`（控え）。入力の内容も持ち、「確かめる」から開き直せる |

## 残っている制約

- Sheets API に排他更新がない。読み取りと書き込みの間に別端末が行を動かすと、読み戻しで検知して知らせるが、防ぐことはできない。
- 端末の写しと下書きは暗号化していない。
- 前の年へ移した年別ファイルは、値を文字列で足すため日付のセルが文字列になる（表示と集計は動く）。
- スーパーセットの組み合わせ表示と荷重方式の選択欄は、筋トレ入力のソースがないため作れない。
- 食品検索・バーコード・写真・月曜体組成のアプリ入力は未実装。
