// E2Eテスト（疑似Google・ダミーデータだけ。実際のGoogleにはつながない）
// 実行： node tests/e2e/run.js [名前の一部]    並列数： PN_JOBS=6
'use strict';
const assert = require('assert'), H = require('./harness');
const { serve, open, launch, FakeGoogle, TPL, jst } = H;
const Y = +jst().slice(0, 4), T = jst(), YD = jst(-1).slice(0, 4) === String(Y) ? jst(-1) : null, tests = [];
const test = (name, fn) => tests.push({ name, fn });
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(f, ms = 9000, what = '') { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error('時間切れ：' + what); await wait(60); } }
const isPost = (m, u) => m === 'POST' && /batchUpdate/.test(u);
// 記録シートを1つ用意して開く
async function app(c, state = 'managed', rows = {}, o = {}) {
  const g = o.g || new FakeGoogle(), id = o.id || g.addNote(state === 'bind' ? 'テスト用 記録シート' : 'Physical Note 記録シート', TPL());
  for (const t in rows) rows[t].forEach(r => g.tab(id, t).rows.push(r.map(v => g.cell(v, true))));
  const r = await open(c.browser, c.base, g, state, Object.assign({ id }, o)); c.ctxs.push(r.ctx);
  const page = r.page; page.csp = []; page.on('console', m => { if (/Content Security Policy/.test(m.text())) page.csp.push(m.text()); });
  c.pages.push(page);
  return { g, id, page, ctx: r.ctx };
}
const val = (g, id, t) => g.values(id, t).slice(1);
const toast = p => p.locator('#toast').innerText();
const saved = (p, re = /保存しました|訂正を保存|取り消しました|元に戻しました/) => until(async () => (await p.locator('#toast.on').count()) && re.test(await toast(p)), 9000, '保存の知らせ');
async function addWeight(p, kg, when = '朝') { await p.click(`[data-weight="${when}"]`); await p.fill('#enKg', String(kg)); await p.click('#enSave'); }
async function addMeal(p, o) { await p.click('[data-add="meal"]'); if (o.kind) await p.click(`#enForm [data-val="${o.kind}"]`); await p.fill('#enContent', o.content); for (const k of ['kcal', 'p', 'f', 'c']) if (o[k] != null) await p.fill(`[data-nut="${k}"]`, String(o[k])); await p.click('#enSave'); }
const meal = (id, d, o = {}) => [id, d, o.time || '12:00', o.kind || '昼食', o.content || 'テスト定食', o.kcal ?? 600, o.p ?? 30, o.f ?? 20, o.c ?? 75, 'テスト', '推定', o.on ?? true, d + ' 12:00:00', d + ' 12:00:00'];
const weight = (id, d, kg, when = '朝', on = true) => [id, d, when, kg, '', on, d + ' 07:00:00', d + ' 07:00:00'];
const DET = 'ベンチプレス（通常・回数制）：セット1 重量 60kg／回数 10回、セット2 重量 62.5kg／回数 8回';
const train = (id, d, o = {}) => [id, d, o.kind || '筋トレ', o.part ?? '胸', o.min ?? 60, o.h ?? 1, o.start ?? '18:00', o.memo || '', o.on ?? true, d + ' 19:00:00', d + ' 19:00:00', 'アプリ入力', o.sets ?? 2, o.detail ?? DET];

for (const st of ['bind', 'managed']) {
  test(st + '：食事を追加→読み戻し→画面と監査に反映', async c => {
    const { g, id, page } = await app(c, st);
    await addMeal(page, { kind: '昼食', content: '鶏むね肉200g・ご飯150g', kcal: '４７０', p: 52, f: '4.5', c: 55 }); await saved(page);
    const r = val(g, id, '食事'); assert.equal(r.length, 1); assert.deepEqual(r[0].slice(3, 9), ['昼食', '鶏むね肉200g・ご飯150g', 470, 52, 4.5, 55]); assert.equal(r[0][1], T); assert.equal(r[0][10], '推定'); assert.equal(r[0][11], true);
    const a = val(g, id, '監査ログ'); assert.equal(a.length, 1); assert.equal(a[0][4], r[0][0]); assert.equal(a[0][2], '追加');
    await until(async () => /470/.test(await page.locator('#dayPane').innerText()), 5000, '画面へ反映');
    assert.equal(await page.evaluate(() => localStorage.getItem('pn.app.pending.v1')), null);
  });
  test(st + '：体重の追加→訂正→取消→元に戻す', async c => {
    const { g, id, page } = await app(c, st);
    await addWeight(page, 65.4); await saved(page);
    await until(async () => /65\.4/.test(await page.locator('#wAm').innerText()), 5000);
    await page.click('[data-weight="朝"]'); await page.fill('#enKg', '65.2'); await page.click('#enSave'); await saved(page, /訂正を保存/);
    let r = val(g, id, '体重'); assert.equal(r.length, 1); assert.equal(r[0][3], 65.2);
    await until(async () => /65\.2/.test(await page.locator('#wAm').innerText()), 5000);
    await page.click('[data-weight="朝"]'); await page.click('#enCancel'); await page.click('#enCancel'); await saved(page, /取り消しました/);
    r = val(g, id, '体重'); assert.equal(r.length, 1, '行は消さない'); assert.equal(r[0][5], false);
    await page.locator('#toast button').click(); await saved(page, /元に戻しました/); r = val(g, id, '体重'); assert.equal(r[0][5], true);
    assert.deepEqual(val(g, id, '監査ログ').map(x => x[2]), ['追加', '変更', '取消', '復元']);
  });
  test(st + '：筋トレを入力して保存→前回に反映', async c => {
    const { g, id, page } = await app(c, st); const R = page.locator('#trainingEntryRoot');
    await page.click('.pn-te-launch-button'); await R.getByRole('button', { name: 'Start', exact: true }).first().click(); await R.getByRole('button', { name: '胸' }).click();
    await page.locator('.pn-ex-chip', { hasText: /^ベンチプレス$/ }).click(); await until(async () => (await R.locator('.name-field input').count()) && (await R.locator('.name-field input').inputValue()) === 'ベンチプレス');
    await wait(500); await R.locator('.w-kg input').first().fill('60'); await R.locator('.w-rep input').first().fill('10'); await R.getByRole('button', { name: 'Back' }).click();
    await R.getByRole('button', { name: 'Finish' }).click(); const r = await until(() => { const v = val(g, id, 'トレーニング'); return v.length && v; }, 9000, '筋トレの行');
    assert.equal(r.length, 1); assert.match(r[0][13], /ベンチプレス（通常・回数制）：セット1 重量 60kg／回数 10回/); assert.equal(r[0][12], 1); assert.equal(val(g, id, '監査ログ').length, 1);
    await until(async () => /保存しました/.test(await R.innerText()), 6000, '保存の表示');
  });
}
test('筋トレの訂正：日またぎ・時刻の消去、オフの日の取消', async c => {
  const { g, id, page } = await app(c, 'bind', { 'トレーニング': [train('TR-1', T)] });
  await page.click('[data-tedit]'); await page.fill('#teStart', '23:30'); await page.fill('#teEnd', '00:30'); await page.click('#teSave'); await saved(page, /訂正/);
  let r = val(g, id, 'トレーニング')[0]; assert.equal(r[4], 60); assert.equal(r[6], '23:30'); assert.equal(r[13], DET);
  await wait(500); await page.click('[data-tedit]'); await page.fill('#teStart', ''); await page.fill('#teEnd', ''); await page.click('#teSave'); await wait(300); await saved(page, /訂正/); await until(() => val(g, id, 'トレーニング')[0][6] === '');
  const b = await app(c, 'bind', { 'トレーニング': [train('TR-2', T, { kind: 'オフ', part: '', min: '', h: '', start: '', sets: '', detail: '' })] });
  await b.page.click('[data-tedit]'); await b.page.click('#teDelete'); await b.page.click('#teDelete'); await saved(b.page, /取り消しました/); assert.equal(val(b.g, b.id, 'トレーニング')[0][8], false);
});
test('Muse作成の行（文字列の日付・日時、有効が空欄）も訂正でき、触らないセルは変わらない', async c => {
  const { g, id, page } = await app(c, 'bind', {}); g.tab(id, '体重').rows.push(['WT-M', T.replace(/-/g, '/'), '朝', 70.1, '起床後', '', T + ' 07:00', '7時'].map(v => g.cell(v, false)));
  await page.evaluate(() => { gRowsC = {}; return refresh(); }); await until(async () => /70\.1/.test(await page.locator('#wAm').innerText()));
  await page.click('[data-weight="朝"]'); await page.fill('#enKg', '70.3'); await page.click('#enSave'); await saved(page, /訂正/);
  const r = val(g, id, '体重')[0]; assert.equal(r[3], 70.3); assert.equal(r[1], T.replace(/-/g, '/')); assert.equal(r[4], '起床後'); assert.equal(r[6], T + ' 07:00');
});
test('数式の入った行は書き換えない', async c => {
  const { g, id, page } = await app(c, 'bind', {}); const row = weight('WT-F', T, 70); g.tab(id, '体重').rows.push(row.map((v, i) => i === 4 ? g.cell('=1+1', true) : g.cell(v, true)));
  await page.evaluate(() => { gRowsC = {}; return refresh(); }); await until(async () => /70\.0/.test(await page.locator('#wAm').innerText()));
  await page.click('[data-weight="朝"]'); await page.fill('#enKg', '71'); await page.click('#enSave'); await until(async () => /数式/.test(await page.locator('#enMsg').innerText())); assert.equal(g.writes().length, 0);
});
test('応答が届かない（書けていた）：保存済みと確認でき、二重にならない', async c => {
  const { g, id, page } = await app(c); g.failNext(isPost, 'lost'); await addWeight(page, 65); await saved(page); assert.equal(val(g, id, '体重').length, 1); assert.equal(g.writes().length, 1);
});
test('応答も確認も届かない：未確認の帯→「確かめる」で保存済み', async c => {
  const { g, id, page } = await app(c); g.failNext(isPost, 'lost'); g.failNext((m, u) => m === 'GET' && /監査ログ/.test(decodeURIComponent(u)) && g.writes().length > 0, 'abort');
  await addWeight(page, 65); await until(async () => /確かめられませんでした/.test(await toast(page))); assert.ok(!/保存しました/.test(await toast(page))); assert.ok(await page.locator('#pendBar').isVisible());
  await page.reload(); await wait(600); assert.ok(await page.locator('#pendBar').isVisible(), '読み直しても残る'); assert.equal(g.writes().length, 1, '自動で送り直さない');
  await page.click('[data-pcheck]'); await saved(page, /保存されていました/); assert.equal(await page.locator('#pendBar').isVisible(), false); assert.equal(val(g, id, '体重').length, 1);
});
test('届かなかった：「確かめる」→入力を開き直して保存、1件だけ', async c => {
  const { g, id, page } = await app(c); g.failNext(isPost, 'abort'); await addWeight(page, 65.5); await until(() => page.locator('#pendBar').isVisible()); assert.equal(val(g, id, '体重').length, 0);
  page.on('dialog', d => d.accept()); await page.click('[data-pcheck]'); await until(() => page.locator('#entryDlg').isVisible()); assert.equal(await page.inputValue('#enKg'), '65.5'); await page.click('#enSave'); await saved(page); assert.equal(val(g, id, '体重').length, 1);
});
for (const [code, re] of [[400, /保存できませんでした/], [403, /権限/], [404, /保存できませんでした/], [401, /接続が切れました/]]) test('保存時に ' + code + '：保存していないと伝え、入力を残す', async c => {
  const { g, id, page } = await app(c); g.failNext(isPost, 'status', code); await addMeal(page, { content: 'おにぎり', kcal: 180 }); await until(async () => re.test(await page.locator('#enMsg').innerText())); assert.ok(await page.locator('#entryDlg').isVisible()); assert.equal(await page.inputValue('#enContent'), 'おにぎり'); assert.equal(val(g, id, '食事').length, 0);
});
for (const code of [429, 500, 503]) test('保存時に ' + code + '：自動で送り直さず未確認にする', async c => { const { g, id, page } = await app(c); g.failNext(isPost, 'status', code); await addWeight(page, 65); await until(() => page.locator('#pendBar').isVisible()); assert.equal(g.writes().length, 1); assert.equal(val(g, id, '体重').length, 0); });
test('読み取りの 429 は待って読み直す', async c => { const g = new FakeGoogle(); g.failNext((m, u) => m === 'GET' && /batchGet/.test(u), 'status', 429); const { page } = await app(c, 'managed', { '体重': [weight('WT-1', T, 61.5)] }, { g }); await until(async () => /61\.5/.test(await page.locator('#wAm').innerText()), 9000); });
test('連打しても1件だけ', async c => { const { g, id, page } = await app(c); g.delay = 150; await page.click('[data-weight="朝"]'); await page.fill('#enKg', '66'); await page.evaluate(() => { for (let i = 0; i < 6; i++) document.getElementById('enSave').click(); }); await saved(page); await wait(500); assert.equal(val(g, id, '体重').length, 1); });
test('2つの端末で同じ朝の体重：2件目は止める', async c => {
  const a = await app(c); const b = await app(c, 'managed', {}, { g: a.g, id: a.id }); await b.page.click('[data-weight="朝"]'); await b.page.fill('#enKg', '66'); await addWeight(a.page, 65); await saved(a.page); await b.page.click('#enSave'); await until(async () => /すでに記録/.test(await b.page.locator('#enMsg').innerText())); assert.equal(val(a.g, a.id, '体重').length, 1);
});
test('別の端末で変わった記録は上書きしない', async c => {
  const { g, id, page } = await app(c, 'bind', { '食事': [meal('ML-1', T)] }); await page.click('[data-meal="ML-1"]'); g.tab(id, '食事').rows[1][5] = g.cell(999, true); await page.fill('[data-nut="kcal"]', '500'); await page.click('#enSave'); await until(async () => /変わっています/.test(await page.locator('#enMsg').innerText())); assert.equal(val(g, id, '食事')[0][5], 999); assert.equal(g.writes().length, 0);
});
test('行の位置がずれても、記録IDの行だけを直す', async c => {
  const { g, id, page } = await app(c, 'bind', { '食事': [meal('ML-1', T), meal('ML-2', T, { content: '別の食事', kcal: 100 })] }); await page.click('[data-meal="ML-2"]'); g.tab(id, '食事').rows.splice(1, 0, meal('ML-0', T, { content: '割り込み', kcal: 1 }).map(v => g.cell(v, true))); await page.fill('[data-nut="kcal"]', '120'); await page.click('#enSave'); await saved(page, /訂正/); assert.deepEqual(val(g, id, '食事').map(r => [r[0], r[5]]), [['ML-0', 1], ['ML-1', 600], ['ML-2', 120]]);
});
test('見出しが変わったシートには書かない', async c => { const { g, id, page } = await app(c, 'bind'); g.tab(id, '体重').rows[0][3] = g.cell('重さ'); await addWeight(page, 65); await until(async () => /見出し/.test(await page.locator('#enMsg').innerText())); assert.equal(g.writes().length, 0); });
test('入力の誤り・異常値・未来日', async c => {
  const { g, page } = await app(c); const msg = () => page.locator('#enMsg').innerText(), warn = () => page.locator('#enWarn').innerText();
  await page.click('[data-weight="朝"]'); for (const [v, re] of [['', /数字/], ['abc', /数字/], ['-5', /数字/], ['5', /20〜300/], ['999', /20〜300/]]) { await page.fill('#enKg', v); await page.click('#enSave'); assert.match(await msg(), re, v); }
  await page.fill('#enKg', '65'); await page.evaluate(() => { const d = document.getElementById('enDate'); d.value = '2099-01-01'; d.dispatchEvent(new Event('input', { bubbles: true })); }); await page.click('#enSave'); assert.match(await msg(), /未来/); await page.click('#enClose');
  await page.click('[data-add="meal"]'); await page.click('#enSave'); assert.match(await msg(), /食べたもの/); await page.fill('#enContent', 'x'); await page.fill('[data-nut="kcal"]', '9000'); assert.match(await warn(), /5,000/); await page.fill('[data-nut="kcal"]', '100'); await page.fill('[data-nut="p"]', '50'); await page.fill('[data-nut="f"]', '50'); await page.fill('[data-nut="c"]', '50'); assert.match(await warn(), /離れています/); assert.equal(g.writes().length, 0);
});
test('栄養が未入力なら0にせず空欄・未確認、合計も出さない', async c => { const { g, id, page } = await app(c, 'managed', { '食事': [meal('ML-1', T)] }); await addMeal(page, { content: '外食（量不明）' }); await saved(page); const r = val(g, id, '食事')[1]; assert.deepEqual(r.slice(5, 9), ['', '', '', '']); assert.equal(r[10], '未確認'); await until(async () => /未入力の食事がある/.test(await page.locator('#nutNote').innerText())); });
test('過去の食事・レシピから選ぶ、量を変える、栄養が不明な品があれば合計は空欄', async c => {
  const rc = new Array(20).fill(''); Object.assign(rc, ['RC-1', 'テストカレー', 2, 4, '', '', '', '', '', '', 500, 20, 15, 70, '推定']); rc[17] = true;
  const { g, id, page } = await app(c, 'managed', { '食事': [meal('ML-1', T, { content: 'プロテイン', kcal: 120, p: 24, f: 1, c: 3 }), meal('ML-2', T, { content: '謎の惣菜', kcal: '', p: '', f: '', c: '' })], 'レシピ': [rc] });
  await page.click('[data-add="meal"]'); await page.locator('#enList button', { hasText: 'プロテイン' }).click(); await page.locator('#enPicks [data-d="0.5"]').click(); assert.equal(await page.inputValue('[data-nut="kcal"]'), '180'); assert.equal(await page.inputValue('#enContent'), 'プロテイン ×1.5');
  await page.click('[data-etab="recipe"]'); await page.locator('#enList button', { hasText: 'テストカレー' }).click(); assert.equal(await page.inputValue('[data-nut="kcal"]'), '680');
  await page.click('[data-etab="recent"]'); await page.locator('#enList button', { hasText: '謎の惣菜' }).click(); assert.equal(await page.inputValue('[data-nut="kcal"]'), ''); await page.locator('#enPicks .epicks > div').nth(2).locator('[data-d="-0.5"]').click(); await page.locator('#enPicks .epicks > div').nth(2).locator('[data-d="-0.5"]').click(); assert.equal(await page.inputValue('[data-nut="kcal"]'), '680');
  await page.click('#enSave'); await saved(page); const r = val(g, id, '食事')[2]; assert.equal(r[5], 680); assert.match(r[9], /レシピ RC-1 版2/); assert.match(r[9], /ML-1.*×1\.5/);
});
test('下書き：閉じても・読み直しても戻り、別の保存先には出ない', async c => {
  const { g, page } = await app(c); await page.click('[data-add="meal"]'); await page.fill('#enContent', '書きかけ'); await page.click('#enClose'); await page.reload(); await wait(600); await page.click('[data-add="meal"]'); assert.equal(await page.inputValue('#enContent'), '書きかけ'); assert.match(await page.locator('#enMsg').innerText(), /途中から/);
  const id2 = g.addNote('別', TPL()); await page.evaluate(i => localStorage.setItem('pn.app.sheet', i), id2); await page.reload(); await wait(600); await page.click('[data-add="meal"]'); assert.equal(await page.inputValue('#enContent'), '');
});
test('目標の変更と監査、別の端末での変更は止める', async c => {
  const { g, id, page } = await app(c); await page.click('#setLink'); await page.click('#setGoal'); await page.fill('[data-goal="kcal"]', '2200'); await page.click('#goalSave'); await saved(page, /目標を保存/); assert.equal(g.values(id, '設定')[1][1], 2200); assert.equal(val(g, id, '監査ログ')[0][3], '設定');
  await until(async () => /2,200/.test(await page.locator('#dayPane').innerText())); await page.click('#setLink'); await page.click('#setGoal'); g.tab(id, '設定').rows[1][1] = g.cell(1800); await page.fill('[data-goal="kcal"]', '2300'); await page.click('#goalSave'); await until(async () => /変わっています/.test(await page.locator('#goalMsg').innerText())); assert.equal(g.values(id, '設定')[1][1], 1800);
});
test('はじめての人：新しい記録シートを作り、案内から体重を記録', async c => {
  const { g, page } = await app(c, 'new', {}, { g: new FakeGoogle(), id: 'none' }); await page.click('#exCreate'); await until(() => page.locator('#startCard').isVisible(), 9000, '案内'); const f = [...g.files.values()]; assert.equal(f.length, 1); assert.equal(f[0].sheets.length, TPL().length);
  await page.click('[data-start="weight"]'); await page.fill('#enKg', '60'); await page.click('#enSave'); await saved(page); await until(async () => (await page.locator('[data-start="weight"].ok').count()) === 1); assert.equal(val(g, f[0].id, '体重').length, 1);
});
test('作成の途中で切れても、開き直すと直り、2つ目を作らない', async c => {
  const g = new FakeGoogle(); g.failNext((m, u) => m === 'POST' && /values:batchUpdate/.test(u), 'abort'); const { page } = await app(c, 'new', {}, { g, id: 'none' }); await page.click('#exCreate'); await wait(1500); await page.reload(); await wait(1500); const f = [...g.files.values()]; assert.equal(f.length, 1); await until(() => g.values(f[0].id, '食事').length >= 1 && g.values(f[0].id, '食事')[0][0] === '記録ID', 6000, '見出し');
});
test('シートが見つからない：勝手に作らず、紐づけも消さない', async c => { const { g, id, page } = await app(c); g.files.get(id).mine = false; await page.reload(); await wait(1200); assert.equal(await page.evaluate(() => localStorage.getItem('pn.app.sheet')), id); assert.equal(g.writes().length, 0); assert.match(await page.locator('body').innerText(), /見つかりません/); await page.click('#setLink'); await page.click('#exOpenSet'); assert.ok(await page.locator('#exCreate').isVisible()); });
test('リセット→バックアップ→ここから戻す', async c => {
  const { g, id, page } = await app(c, 'managed', { '食事': [meal('ML-1', T)], '体重': [weight('WT-1', T, 60)], 'トレーニング': [train('TR-1', T)] }); page.on('dialog', d => d.accept()); await page.click('#sheetLink'); await page.click('#rsBtn'); await page.fill('#rsIn', 'リセット'); await page.click('#rsGo'); await until(async () => /記録を消しました/.test(await page.locator('#mngOk').innerText())); assert.equal(val(g, id, '食事').length, 0); assert.equal(g.files.size, 2);
  await page.click('[data-restore]'); await until(async () => /3件の記録を戻しました/.test(await page.locator('#mngOk').innerText())); assert.equal(val(g, id, '食事')[0][5], 600); assert.equal(val(g, id, '食事')[0][1], T); assert.equal(val(g, id, 'トレーニング')[0][13], DET);
  await page.click('[data-restore]'); await until(async () => /戻す記録はありません/.test(await page.locator('#mngOk').innerText())); assert.equal(val(g, id, '食事').length, 1);
});
test('バックアップの件数が合わなければ消さない', async c => { const { g, id, page } = await app(c, 'managed', { '食事': [meal('ML-1', T)] }); const h = g.handle.bind(g); g.handle = (m, u, b) => { const r = h(m, u, b); if (/\/copy/.test(u)) g.tab(r[1].id, '食事').rows.length = 1; return r; }; await page.click('#sheetLink'); await page.click('#rsBtn'); await page.fill('#rsIn', 'リセット'); await page.click('#rsGo'); await until(async () => /件数が元のシートと合わない/.test(await page.locator('#mngErr').innerText())); assert.equal(val(g, id, '食事').length, 1); });
test('既存シートの接続中は、リセットや年移動を出さない', async c => { const { g, page } = await app(c, 'bind', { '食事': [meal('ML-1', T)] }); await page.click('#sheetLink'); assert.equal(await page.locator('#mngWrite').isVisible(), false); const e = await page.evaluate(() => gReset(false).then(() => '', x => x.message)); assert.match(e, /リセットはしません/); assert.equal(g.writes().length, 0); });
test('ガード：許可のない書き込み・形の違う書き込みは通さない', async c => {
  const { g, id, page } = await app(c, 'bind'); const r = await page.evaluate(async id => { const U = 'https://sheets.googleapis.com/v4/spreadsheets/' + id, o = []; const t = async (u, b) => { try { await gFetch(u, { method: 'POST', body: JSON.stringify(b) }); o.push('通った'); } catch (e) { o.push(e.blocked ? '拒否' : e.message); } }; await t(U + ':batchUpdate', { requests: [{ deleteDimension: { range: { sheetId: 1, dimension: 'ROWS', startIndex: 1, endIndex: 2 } } }] }); await t(U + '/values:batchClear', { ranges: ["'食事'!A2:Z"] }); const body = JSON.stringify({ requests: [{ deleteSheet: { sheetId: 1 } }, {}] }); gRecTicket = { sid: id, body, tab: '食事', op: '追加', id: 'x', ev: 'y', sheet: 1, au: 2 }; await t(U + ':batchUpdate', JSON.parse(body)); return o; }, id); assert.deepEqual(r, ['拒否', '拒否', '拒否']); assert.equal(g.writes().length, 0);
});
test('取り消した記録の一覧から元に戻す', async c => { const { g, id, page } = await app(c, 'bind', { '体重': [weight('WT-1', T, 60, '朝', false)] }); await page.click('#setLink'); await page.click('#setGone'); await page.click('[data-back="WT-1"]'); await saved(page, /元に戻しました/); assert.equal(val(g, id, '体重')[0][5], true); });
test('ログアウト：鍵・写し・下書きをすべて消し、ほかのタブも閉じる。シートは変えない', async c => {
  const { g, page, ctx } = await app(c, 'managed', { '体重': [weight('WT-1', T, 60)] }); const p2 = await ctx.newPage(); await p2.goto(c.base + '/app/'); await p2.evaluate(() => 0); await wait(600); await page.click('[data-add="meal"]'); await page.fill('#enContent', 'x'); await page.click('#enClose');
  let text = ''; page.on('dialog', d => { text = d.message(); d.accept(); }); await page.click('#setLink'); await until(async () => /test-user@example\.com/.test(await page.locator('#acName').innerText())); await page.click('#acOut'); await until(() => page.locator('#gBtn').isVisible()); assert.match(text, /入力途中/); await wait(500);
  for (const p of [page, p2]) { assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter(k => /^pn\./.test(k))), []); await until(() => p.locator('#gBtn').isVisible(), 5000, 'ログイン画面'); } assert.equal(g.writes().length, 0);
});
test('書き出し：CSVの数式を無害化し、BOMを付ける', async c => { const { page } = await app(c, 'bind', {}); const r = await page.evaluate(() => csvText([['a', '=1+1', -5, 'x"y', 'い\nろ', true, '@cmd']])); assert.equal(r, '\ufeffa,\'=1+1,-5,"x""y","い\nろ",TRUE,\'@cmd\r\n'); await page.click('#setLink'); const [d] = await Promise.all([page.waitForEvent('download'), page.click('#exRun')]); assert.match(d.suggestedFilename(), /^physical-note-\d{4}-meals-.*\.csv$/); });
test('端末の時間帯が違っても日本の日付で記録', async c => { const { g, id, page } = await app(c, 'managed', {}, { ctx: { timezoneId: 'America/Los_Angeles' } }); await addWeight(page, 65); await saved(page); assert.equal(val(g, id, '体重')[0][1], T); });
test('年末年始：接続シートが前年なら案内し、書き込まない', async c => { const { g, page } = await app(c, 'bind', { '体重': [weight('WT-1', (Y - 1) + '-12-31', 60)] }, { year: Y - 1 }); await until(() => page.locator('#yearBar').isVisible()); assert.match(await page.locator('#yearBar').innerText(), /つなぐ/); await page.click('[data-weight="夜"]').catch(() => {}); assert.equal(g.writes().length, 0); });
test('年始：managed で前年の記録が残っていても読め、移せる', async c => { const d = (Y - 1) + '-12-31'; const { g, id, page } = await app(c, 'managed', { '体重': [weight('WT-1', d, 60)], '食事': [meal('ML-1', d), meal('ML-2', T)] }); await until(async () => /移せます/.test(await page.locator('#yearBar').innerText())); await page.click('#yearBtn'); await page.click('#rollBtn'); await until(async () => /移しました/.test(await page.locator('#mngOk').innerText())); assert.equal(val(g, id, '食事').length, 1); const old = [...g.files.values()].find(f => f.id !== id); assert.equal(val(g, old.id, '食事')[0][0], 'ML-1'); assert.equal(val(g, old.id, '食事')[0][1], d); });
test('記録が多くても（食事5,000件・筋トレ365件）使える', async c => { const ms = [], ts = []; for (let i = 0; i < 5000; i++) ms.push(meal('ML-' + i, jst(-(i % Math.max(1, Math.min(350, Math.floor((Date.parse(T) - Date.parse(Y + '-01-01')) / 864e5) + 1)))))); for (let i = 0; i < 365; i++) ts.push(train('TR-' + i, jst(-(i % 300)))); const { g, id, page } = await app(c, 'managed', { '食事': ms, 'トレーニング': ts }); const t = Date.now(); await until(async () => /食事（\d+件）/.test(await page.locator('#dayPane').innerText()), 9000); await addWeight(page, 65); await saved(page); assert.ok(Date.now() - t < 8000); assert.equal(val(g, id, '体重').length, 1); });
test('筋トレ：シートの記録から前回を補う・セットの印・見直しの知らせ', async c => {
  const { page } = await app(c, 'bind', { 'トレーニング': [train('TR-1', T)] }); const R = page.locator('#trainingEntryRoot'); await page.click('.pn-te-launch-button'); await R.getByRole('button', { name: 'Start', exact: true }).first().click(); await R.getByRole('button', { name: '胸' }).click(); await page.locator('.pn-ex-chip', { hasText: /^ベンチプレス$/ }).click(); await until(async () => (await R.locator('.w-kg input').count()) === 2, 6000, '前回の2セット'); await until(async () => (await R.locator('.w-kg input').nth(1).inputValue()) === '62.5'); await R.locator('.pn-set-tag button', { hasText: 'ドロップ' }).nth(1).click(); assert.equal(await R.locator('.set-memo input').nth(1).inputValue(), 'ドロップ');
  await R.locator('.w-kg input').first().fill('600'); await R.getByRole('button', { name: 'Back' }).click(); await R.locator('textarea.free-text').fill('60×10×3セット'); await wait(300); await R.getByRole('button', { name: 'Finish' }).click(); const w = await until(async () => (await page.locator('#pnExWarn').count()) && page.locator('#pnExWarn').innerText()); assert.match(w, /3セット.*2セット/); assert.match(w, /600kg/);
});
test('分析：期間の平均は記録がある日だけ、記録率、種目の指標', async c => {
  const r = []; if (YD) r.push(weight('WT-1', YD, 60)); r.push(weight('WT-2', T, 62)); const { page } = await app(c, 'bind', { '体重': r, 'トレーニング': [train('TR-1', T)] }); await page.click('.nav [data-v="graph"]'); await page.click('[data-range="7"]'); await until(async () => /記録率/.test(await page.locator('#periodPane').innerText())); const t = await page.locator('#periodPane').innerText(); assert.match(t, YD ? /61\.0 kg/ : /62\.0 kg/); assert.match(t, YD ? /2 \/ 7日/ : /1 \/ 7日/);
  for (const n of ['30', '90', '0']) { await page.click(`[data-range="${n}"]`); await wait(150); } await page.click('.nav [data-v="list"]'); await page.locator('#tabs button', { hasText: '種目別' }).click(); await page.click('[data-exm="vol"]'); assert.match(await page.locator('#listBody').innerText(), /1,100kg/); await page.click('[data-exm="w"]'); assert.match(await page.locator('#listBody').innerText(), /62\.5kg/);
});
test('見本：追加・訂正・取消・筋トレがすべて画面の中だけで動く', async c => {
  const g = new FakeGoogle(); const { page } = await app(c, 'none', {}, { g, id: 'none', q: '?demo' }); await addMeal(page, { content: '見本の追加', kcal: 111 }); await saved(page, /見本に反映/); const tap = t => page.locator('[data-meal]', { hasText: t }).evaluate(e => e.click()); await tap('見本の追加'); await page.fill('#enContent', '見本の訂正'); await page.click('#enSave'); await saved(page, /訂正/); await tap('見本の訂正'); await page.click('#enCancel'); await page.click('#enCancel'); await saved(page, /取り消しました/); await page.locator('#toast button').click(); await saved(page, /元に戻しました/); await page.locator('#toast.on').waitFor({ state: 'hidden' }).catch(() => {});
  await page.click('.nav [data-v="list"]'); await page.locator('#tabs button', { hasText: '種目別' }).click(); assert.match(await page.locator('#listBody').innerText(), /ベンチプレス/); assert.ok(!/試作|未実装|保存先未接続/.test(await page.locator('body').innerText())); assert.equal(g.log.length, 0);
});
test('画面幅320〜横向き・大きい画面で横にはみ出さない', async c => {
  for (const [w, h] of [[320, 568], [390, 844], [844, 390], [1024, 768]]) { const { page } = await app(c, 'none', {}, { g: new FakeGoogle(), id: 'none', q: '?demo', ctx: { viewport: { width: w, height: h } } }); const chk = async n => { const o = await page.evaluate(() => { const W = document.documentElement.clientWidth, d = document.querySelector('dialog[open]') || document.querySelector('.wrap'); return [...d.querySelectorAll('button,input,select,textarea,h2,h3,b')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > W + 1 || r.left < -1) && !e.closest('.ghost,.parts,.week,#tabs,.actions'); }).map(e => e.outerHTML.slice(0, 90)); }); assert.deepEqual(o, [], w + ' ' + n); };
    for (const v of ['day', 'list', 'graph', 'rm']) { await page.click(`.nav [data-v="${v}"]`); await wait(250); await chk(v); } await page.click('.nav [data-v="graph"]'); await page.click('[data-range="30"]'); await wait(200); await chk('30日'); await page.click('.nav [data-v="day"]'); await page.click('[data-add="meal"]'); await wait(350); await chk('食事'); const s = await page.locator('#enSave').boundingBox(); assert.ok(s.y + s.height <= h, w + ' 保存ボタンが画面内'); await page.click('#enClose'); await page.click('[data-weight="夜"]'); await chk('体重'); await page.click('#enClose'); }
});
test('キーボード：Escで閉じ、フォーカスが戻る。入力欄に名前がある', async c => { const { page } = await app(c); await page.focus('[data-add="meal"]'); await page.keyboard.press('Enter'); await until(() => page.locator('#entryDlg').isVisible()); const nameless = await page.evaluate(() => [...document.querySelectorAll('#entryDlg input,#entryDlg textarea,#entryDlg button')].filter(e => !(e.getAttribute('aria-label') || (e.labels && e.labels.length) || e.textContent.trim())).map(e => e.outerHTML)); assert.deepEqual(nameless, []); await page.keyboard.press('Escape'); assert.equal(await page.locator('#entryDlg').isVisible(), false); assert.equal(await page.evaluate(() => document.activeElement.dataset.add), 'meal'); });
test('旧接続（表示だけ）では書き込みへ進めず、ログインを案内', async c => { const g = new FakeGoogle(); const { page } = await app(c, 'none', {}, { g, id: 'none', ls: { 'pn.app.api': 'https://script.google.com/macros/s/AKfyTEST/exec', 'pn.app.key': 'k' } }); await page.click('[data-add="meal"]', { timeout: 3000 }).catch(() => {}); assert.equal(await page.locator('#entryDlg').isVisible(), false); assert.equal(g.writes().length, 0); });

require('./review.js')({ test, app, val, toast, saved, addWeight, addMeal, meal, weight, train, T, Y, wait, until, isPost, FakeGoogle, TPL, jst, assert });
(async () => {
  const q = process.argv[2], list = q ? tests.filter(t => t.name.includes(q)) : tests, s = await serve(), browser = await launch(); let i = 0, ng = 0; const t0 = Date.now();
  await Promise.all([...Array(+process.env.PN_JOBS || 6)].map(async () => { while (i < list.length) { const t = list[i++], c = { base: s.base, browser, ctxs: [], pages: [] }, a = Date.now(); let err = null; let tm; try { await Promise.race([t.fn(c), new Promise((_, r) => { tm = setTimeout(() => r(new Error('60秒を超えました')), 60000); })]); c.pages.forEach(p => { assert.deepEqual(p.errors, [], 'ページのエラー'); assert.deepEqual(p.csp, [], 'CSP違反'); }); } catch (e) { err = e; ng++; if (process.env.PN_SHOTS) for (const [n, p] of c.pages.entries()) await p.screenshot({ path: process.env.PN_SHOTS + '/ng-' + tests.indexOf(t) + '-' + n + '.png' }).catch(() => {}); } clearTimeout(tm);
    console.log((err ? 'NG ' : 'OK ') + t.name + ' (' + (Date.now() - a) + 'ms)' + (err ? '\n   ' + String(err.message).split('\n').slice(0, 14).join('\n   ') : '')); for (const x of c.ctxs) await x.close().catch(() => {}); } }));
  await browser.close(); s.close(); console.log(`\n${list.length - ng}/${list.length} 成功（${Math.round((Date.now() - t0) / 1000)}秒）`); process.exit(ng ? 1 : 0);
})();
