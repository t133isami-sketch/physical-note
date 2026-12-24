// 独立検査で見つかった不具合の回帰テスト（run.js から読み込む）。番号は docs/CHECKLIST.md の R-xx
'use strict';
module.exports = L => {
  const { test, app, val, toast, saved, addWeight, meal, weight, train, T, Y, wait, until, isPost, FakeGoogle, TPL, jst, assert } = L;
  const tok = { 'pn.app.gtok': JSON.stringify({ t: 'fake-token', exp: 9e12 }) }, SL = T.replace(/-/g, '/');
  const raw = (g, id, t, r) => g.tab(id, t).rows.push(r.map(v => g.cell(v, false)));
  const reload = p => p.evaluate(() => { gRowsC = {}; return refresh(); }).then(() => wait(300));
  const lsKeys = p => p.evaluate(() => Object.keys(localStorage));
  const draftText = async p => { await p.click('[data-add="meal"]'); return p.inputValue('#enContent'); };
  const putDraft = async (p, t) => { await p.click('[data-add="meal"]'); await p.fill('#enContent', t); await p.click('#enClose'); };

  test('R-01/02 保存中は入力も閉じるもできず、押したときの値だけが書かれる', async c => {
    const { g, id, page } = await app(c, 'bind', { '食事': [meal('ML-1', T)] }); g.delay = 300;
    await page.click('[data-meal="ML-1"]'); await page.fill('[data-nut="kcal"]', '500'); await page.click('#enSave');
    await page.evaluate(() => { en.v.content = ''; en.v.kcal = '9'; }); assert.equal(await page.evaluate(() => $('enForm').inert && $('enClose').disabled), true); await page.keyboard.press('Escape');
    await saved(page); assert.deepEqual(val(g, id, '食事')[0].slice(4, 6), ['テスト定食', 500]);
  });
  test('R-02 保存中のEsc→失敗でも、画面は残り失敗が伝わる（食事・目標）', async c => {
    const { g, id, page } = await app(c); g.delay = 300; g.failNext(isPost, 'status', 403);
    await page.click('[data-add="meal"]'); await page.fill('#enContent', 'カレー'); await page.click('#enSave'); await wait(100); await page.keyboard.press('Escape');
    await until(async () => !(await page.evaluate(() => $('enSave').disabled))); assert.equal(await page.locator('#entryDlg').isVisible(), true); assert.match(await page.locator('#enMsg').innerText(), /できません|していません|保存/); assert.equal(val(g, id, '食事').length, 0); await page.click('#enClose');
    g.failNext(isPost, 'status', 403); await page.click('#setLink'); await page.click('#setGoal'); await page.fill('[data-goal="kcal"]', '2200'); await page.click('#goalSave'); await wait(100); await page.keyboard.press('Escape');
    await until(async () => !(await page.evaluate(() => $('goalSave').disabled))); assert.equal(await page.locator('#goalDlg').isVisible(), true);
  });
  test('R-03 日付が文字列の行でも、体重の重複を止める', async c => {
    const { g, id, page } = await app(c, 'bind', { '体重': [weight('WT-2', T, 61)] }); g.tab(id, '体重').rows.splice(1, 0, ['WT-1', SL, '朝', 60, '', false, '', ''].map(v => g.cell(v, false)));
    await page.click('#setLink'); await page.click('#setGone'); await page.click('[data-back="WT-1"]'); await wait(1200); assert.equal(val(g, id, '体重')[0][5], false); assert.equal(g.writes().length, 0);
  });
  test('R-04 日付が文字列の筋トレも訂正・取消できる', async c => {
    const { g, id, page } = await app(c, 'bind'); raw(g, id, 'トレーニング', train('TR-1', SL)); await reload(page);
    await page.click('[data-tedit]'); await page.fill('#teMemo', '直した'); await page.click('#teSave'); await saved(page); assert.equal(val(g, id, 'トレーニング')[0][7], '直した');
    await page.click('[data-tedit]'); await page.click('#teDelete'); await page.click('#teDelete'); await saved(page, /取り消しました/); assert.equal(val(g, id, 'トレーニング')[0][8], false);
  });
  test('R-05 開いたまま年を越しても、新しい日付で記録される', async c => {
    const { g, id, page } = await app(c, 'managed', {}, { ls: tok, clock: Date.UTC(Y, 11, 31, 14, 58) }); await page.clock.runFor(3000); await page.clock.fastForward(600000);
    await page.click('[data-weight="朝"]'); assert.equal(await page.inputValue('#enDate'), (Y + 1) + '-01-01'); await page.fill('#enKg', '65'); await page.click('#enSave');
    await until(async () => { await page.clock.runFor(500); return val(g, id, '体重').length; }); assert.equal(val(g, id, '体重')[0][1], (Y + 1) + '-01-01');
  });
  test('R-06 食事の下書きは、体重の記録や別の食事の訂正で消えない', async c => {
    const { page } = await app(c, 'bind', { '食事': [meal('ML-1', T)] }); await putDraft(page, '大事な下書き'); await addWeight(page, 65); await saved(page);
    await page.click('[data-meal="ML-1"]'); await page.fill('[data-nut="kcal"]', '500'); await page.click('#enSave'); await saved(page, /訂正/); assert.equal(await draftText(page), '大事な下書き');
  });
  test('R-07 見本は、本物の下書きや端末の保存に触れない', async c => {
    const { page } = await app(c); await putDraft(page, '本物の下書き'); const u = page.url(), snap = () => page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => /entry|start/.test(k)))), a = await snap(); assert.match(a, /本物の下書き/);
    await page.goto(u + '?demo'); await wait(600); await putDraft(page, '見本の入力'); await page.click('#setLink'); await page.click('#setGoal'); await page.click('#goalSave'); await wait(300); assert.equal(await snap(), a);
    await page.goto(u); await wait(700); assert.equal((await lsKeys(page)).filter(k => /DEMO/.test(k)).length, 0); assert.equal(await draftText(page), '本物の下書き');
  });
  test('R-08 ログアウトすると、別タブの入力も端末に残らない（鍵が先に消えていても）', async c => {
    const { page, ctx } = await app(c, 'managed', { '体重': [weight('WT-1', T, 61.5)] }), p2 = await ctx.newPage(); await p2.goto(c.base + '/app/'); await wait(700); await p2.click('[data-add="meal"]'); await p2.fill('#enContent', '秘密の食事');
    await page.evaluate(() => localStorage.removeItem('pn.app.gtok')); page.on('dialog', d => d.accept()); await page.evaluate(() => { logout(); }); await until(() => p2.locator('#gBtn').isVisible()); await wait(500);
    assert.equal(await p2.evaluate(() => JSON.stringify(Object.entries(localStorage)).includes('秘密')), false); assert.deepEqual((await lsKeys(p2)).filter(k => /^pn\./.test(k)), []);
  });
  test('R-09 鍵が切れていてもオフラインならログイン画面へ飛ばず、写しを見せる', async c => {
    const { page } = await app(c, 'managed', { '体重': [weight('WT-1', T, 61.5)] }); await wait(500); const u = page.url();
    await page.evaluate(() => { localStorage.setItem('pn.app.gtok', JSON.stringify({ t: 'x', exp: 1 })); Object.defineProperty(navigator, 'onLine', { get: () => false }); refresh(); }); await wait(1000); assert.equal(page.url(), u); assert.match(await page.locator('#wAm').innerText(), /61\.5/); assert.match(await page.locator('#err').innerText(), /オフライン/);
  });
  test('R-10 一部しか分からない数字を合計と呼ばない', async c => {
    const { page } = await app(c, 'bind', { 'トレーニング': [train('TR-1', T), train('TR-2', T, { sets: '', detail: '' })], '食事': [meal('ML-1', T), meal('ML-2', T, { kcal: '', p: '', f: '', c: '' })] });
    await page.click('.nav [data-v="graph"]'); await page.click('[data-range="7"]'); await wait(500); assert.match(await page.locator('#periodPane').innerText(), /2回のうち1回分/);
    await page.click('.nav [data-v="list"]'); await page.locator('#tabs button', { hasText: /^食事$/ }).click(); const t = await page.locator('#listBody').innerText(); assert.match(t, /分かる分 600/); assert.doesNotMatch(t, /合計 600/);
  });
  test('R-10/20 手で直した栄養は、品や量を変えた分だけ動く。フォーカスも残る', async c => {
    const { page } = await app(c, 'bind', { '食事': [meal('ML-1', T, { content: 'A食', kcal: 100, p: 1, f: 1, c: 21 }), meal('ML-2', T, { content: 'B食', kcal: 300, p: 2, f: 2, c: 70 })] }); await page.click('[data-add="meal"]');
    const pk = t => page.locator('#enList button', { hasText: t }).click(), v = () => page.evaluate(() => [en.v.content, en.v.kcal, en.v.p]); await pk('A食'); await page.fill('[data-nut="kcal"]', '110'); await page.fill('#enContent', 'A食（少なめ）');
    await pk('B食'); assert.deepEqual(await v(), ['A食（少なめ）・B食', '410', '3']); await page.locator('#enPicks [data-d="0.5"]').first().click(); assert.deepEqual(await v(), ['A食（少なめ） ×1.5・B食', '460', '3.5']); assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BUTTON');
    await page.locator('#enPicks [data-d="-0.5"]').first().click(); assert.deepEqual(await v(), ['A食（少なめ）・B食', '410', '3']);
  });
  test('R-11/12 バックアップ復元：重なる体重は戻さない。応答を失っても読んで決める', async c => {
    const { g, id, page } = await app(c, 'managed', { '体重': [weight('WT-1', T, 60), weight('WT-3', T, 62, '夜')] }); page.on('dialog', d => d.accept());
    await page.click('#sheetLink'); await page.click('#rsBtn'); await page.fill('#rsIn', 'リセット'); g.failNext((m, u) => /batchClear/.test(u), 'lost'); await page.click('#rsGo'); await until(async () => /記録を消しました/.test(await page.locator('#mngOk').innerText())); assert.equal(val(g, id, '体重').length, 0);
    await page.click('#mngClose'); await wait(300); await addWeight(page, 61); await saved(page); await page.click('#sheetLink'); g.failNext(isPost, 'lost'); await page.click('[data-restore]'); await until(async () => /重なる1件/.test(await page.locator('#mngOk').innerText()));
    assert.deepEqual(val(g, id, '体重').map(r => [r[2], r[3]]), [['朝', 61], ['夜', 62]]);
  });
  test('R-13 時刻が読めない筋トレも、メモだけ直せて時刻は変わらない', async c => {
    for (const st of ['9:05', '7時頃', '18:00']) { const { g, id, page } = await app(c, 'bind'); raw(g, id, 'トレーニング', train('TR-1', T, { start: st, min: '', h: '' })); g.tab(id, 'トレーニング').rows[1][1] = g.cell(T, true); await reload(page); await page.click('[data-tedit]'); await page.fill('#teMemo', 'x'); await page.click('#teSave'); await saved(page); assert.deepEqual([6, 7].map(i => val(g, id, 'トレーニング')[0][i]), [st, 'x']); }
  });
  test('R-14 前から重なっている行も直せる', async c => {
    const { g, id, page } = await app(c, 'bind', { '体重': [weight('WT-1', T, 60), weight('WT-2', T, 62)], 'トレーニング': [train('TR-1', T), train('TR-2', T, { kind: 'オフ', part: '', min: '', h: '', start: '', sets: '', detail: '' })] });
    await page.click('[data-weight="朝"]'); await page.fill('#enKg', '61'); await page.click('#enSave'); await saved(page, /訂正/); assert.equal(val(g, id, '体重').filter(r => r[3] === 61).length, 1);
    await page.click('[data-tedit="0"]'); await page.fill('#teMemo', 'x'); await page.click('#teSave'); await until(() => val(g, id, 'トレーニング').some(r => r[7] === 'x'));
  });
  test('R-15 ログイン更新から戻ると入力画面が開き、更新できていなければそう伝える', async c => {
    const { page } = await app(c); const u = page.url(); await page.click('[data-add="meal"]'); await page.fill('#enContent', 'カレー'); await page.evaluate(() => localStorage.setItem('pn.app.gtok', JSON.stringify({ t: 'x', exp: 1 }))); await page.click('#enSave'); await wait(1200); assert.match(page.url(), /accounts\.google/);
    await page.goto(u).catch(() => {}); await until(() => page.locator('#entryDlg').isVisible()); assert.equal(await page.inputValue('#enContent'), 'カレー'); assert.match(await page.locator('#enMsg').innerText(), /更新できませんでした/);
  });
  test('R-16 前年が読めない期間は記録率を出さない。前年ファイルがあれば探して読む', async c => {
    const day = (Y + 1) + '-01-05', clock = Date.UTC(Y + 1, 0, 10, 3, 0), go = async p => { await p.clock.runFor(2000); await p.click('.nav [data-v="graph"]'); await p.click('[data-range="30"]'); await p.clock.runFor(2000); await wait(500); return p.locator('#periodPane').innerText(); };
    const a = await app(c, 'bind', { '体重': [weight('W1', day, 60)] }, { ls: tok, year: Y + 1, clock }), t = await go(a.page); assert.match(t, /読めない月があります/); assert.doesNotMatch(t, /\/ 30日/);
    const g = new FakeGoogle(), id = g.addNote('Physical Note 記録シート', TPL()), old = g.addNote('前年', TPL(), { appProperties: { pnKind: 'year', pnYear: String(Y) } }); g.tab(old, '体重').rows.push(weight('W0', Y + '-12-20', 60).map(v => g.cell(v, true)));
    const b = await app(c, 'managed', {}, { g, id, ls: tok, clock }); assert.match(await go(b.page), /1 \/ 30日/);
  });
  test('R-17 前の年のシートへの追加は、確かめてから', async c => {
    const { g, page } = await app(c, 'bind', {}, { ls: tok, year: Y, clock: Date.UTC(Y, 11, 31, 23, 0) }); await page.clock.runFor(2000); const q = []; page.on('dialog', d => { q.push(d.message()); d.dismiss(); }); await page.click('[data-weight="朝"]'); await wait(200);
    assert.match(q[0], new RegExp(Y + '年の記録シート')); assert.equal(await page.locator('#entryDlg').isVisible(), false); assert.equal(g.writes().length, 0);
  });
  test('R-18 別の日の書きかけは、使うかどうかを聞く', async c => {
    const { page } = await app(c); await page.click('#prevDay'); await wait(600); await page.click('[data-weight="朝"]'); await page.fill('#enKg', '65'); await page.click('#enClose'); await page.click('#goToday'); await wait(600);
    const q = []; page.on('dialog', d => { q.push(d.message()); d.dismiss(); }); await page.click('[data-weight="夜"]'); assert.equal(q.length, 1); assert.equal(await page.inputValue('#enDate'), T); assert.equal(await page.inputValue('#enKg'), '');
  });
  test('R-19 筋トレを取り消すと「前回」からも消える', async c => {
    const { page } = await app(c, 'bind', { 'トレーニング': [train('TR-1', T)] }), h = () => page.evaluate(() => { const k = Object.keys(localStorage).find(k => /history/.test(k)); return k ? Object.keys(JSON.parse(localStorage.getItem(k)).items).length : 0; });
    await until(h); await page.click('[data-tedit]'); await page.click('#teDelete'); await page.click('#teDelete'); await saved(page); await until(async () => (await h()) === 0);
  });
  test('R-21 届いたあと取り消した記録の控えは「その後に変わっています」', async c => {
    const { g, page } = await app(c); g.failNext(isPost, 'lost'); g.failNext((m, u) => m === 'GET' && /監査ログ/.test(decodeURIComponent(u)) && g.writes().length > 0, 'abort'); await addWeight(page, 65); await until(() => page.locator('#pendBar').isVisible()); await page.reload(); await wait(800);
    await page.click('[data-weight="朝"]'); await page.click('#enCancel'); await page.click('#enCancel'); await saved(page); await page.click('[data-pcheck]'); await until(async () => /その後に変わっています/.test(await toast(page))); assert.equal(await page.locator('#pendBar').isVisible(), false);
  });
  test('R-22/23 見本の月またぎの訂正／過去の体重を直しても今日の画面のまま', async c => {
    const d = await app(c, 'none', {}, { g: new FakeGoogle(), id: 'none', q: '?demo' }); await d.page.locator('[data-meal]').first().evaluate(e => e.click()); await d.page.fill('#enDate', await d.page.evaluate(() => addMonth(ymOf(S.today), -1) + '-15')); await d.page.click('#enSave'); await saved(d.page, /訂正を保存/);
    const day = jst(-2).slice(0, 4) === String(Y) ? jst(-2) : T, { page } = await app(c, 'bind', { '体重': [weight('WT-1', day, 61.5)] }); if (day.slice(0, 7) !== T.slice(0, 7)) return; await page.click('.nav [data-v="list"]'); await page.locator('#tabs button', { hasText: '朝夜体重' }).click(); await page.click('[data-wid="WT-1"]'); await page.fill('#enKg', '61'); await page.click('#enSave'); await saved(page); assert.equal(await page.evaluate(() => S.date), T);
  });
};
