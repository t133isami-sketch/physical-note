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
    await pk('B食'); assert.deepEqual(await v(), ['A食（少なめ）・B食', '410', '3']); await page.locator('#enPicks [data-d="0.5"]').first().click(); assert.deepEqual(await v(), ['A食（少なめ） ×1.5・B食', '465', '3.5']); assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BUTTON');
    await page.locator('#enPicks [data-d="-0.5"]').first().click(); assert.deepEqual(await v(), ['A食（少なめ）・B食', '410', '3']);
  });
  test('R-11/12 バックアップ復元：重なる体重は戻さない。応答を失っても読んで決める', async c => {
    const { g, id, page } = await app(c, 'managed', { '体重': [weight('WT-1', T, 60), weight('WT-3', T, 62, '夜')] }); page.on('dialog', d => d.accept());
    await page.click('#sheetLink'); await page.click('#rsBtn'); await page.fill('#rsIn', 'リセット'); g.failNext((m, u, b) => /updateCells/.test(JSON.stringify(b || '')), 'lost'); await page.click('#rsGo'); await until(async () => /記録を消しました/.test(await page.locator('#mngOk').innerText())); assert.equal(val(g, id, '体重').length, 0);
    await page.click('#mngClose'); await wait(300); await addWeight(page, 61); await saved(page); await page.click('#sheetLink'); g.failNext((m, u, b) => /appendCells/.test(JSON.stringify(b || '')), 'lost'); await page.click('[data-restore]'); await until(async () => /重なる1件/.test(await page.locator('#mngOk').innerText()));
    assert.deepEqual(val(g, id, '体重').map(r => [r[2], r[3]]), [['朝', 61], ['夜', 62]]);
  });
  test('R-13 時刻が読めない筋トレも、メモだけ直せて時刻は変わらない', async c => {
    for (const st of ['9:05', '7時頃', '18:00']) { const { g, id, page } = await app(c, 'bind'); raw(g, id, 'トレーニング', train('TR-1', T, { start: st, min: '', h: '' })); g.tab(id, 'トレーニング').rows[1][1] = g.cell(T, true); await reload(page); await page.click('[data-tedit]'); await page.fill('#teMemo', 'x'); await page.click('#teSave'); await saved(page); assert.deepEqual([6, 7].map(i => val(g, id, 'トレーニング')[0][i]), [st, 'x']); }
  });
  test('R-14 前から重なっている行も直せる', async c => {
    const { g, id, page } = await app(c, 'bind', { '体重': [weight('WT-1', T, 60), weight('WT-2', T, 62)], 'トレーニング': [train('TR-1', T), train('TR-2', T, { kind: 'オフ', part: '', min: '', h: '', start: '', sets: '', detail: '' })] });
    await page.click('[data-weight="朝"]'); assert.equal(await page.locator('#entryDlg').isVisible(), false); await until(async () => /2件あります/.test(await toast(page))); await page.click('#toast button'); await page.click('[data-wid="WT-2"]'); assert.equal(await page.inputValue('#enKg'), '62'); await page.fill('#enKg', '61'); await page.click('#enSave'); await saved(page, /訂正/); assert.deepEqual(val(g, id, '体重').map(r => r[3]), [60, 61]); await page.click('.nav [data-v="day"]');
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

  // ---------- 2回目の検査（S-xx） ----------
  const esc4 = async p => { for (let i = 0; i < 4; i++) { await wait(50); await p.keyboard.press('Escape'); } }, idle = (p, id) => until(() => p.evaluate(i => !document.getElementById(i).disabled, id));
  const pick = (p, t) => p.locator('#enList button', { hasText: t }).first().click(), ev = p => p.evaluate(() => [en.v.content, en.v.kcal]), step = (p, d, n = 0) => p.locator('#enPicks [data-d="' + d + '"]').nth(n).click();
  test('S-01 保存中にEscを連打→失敗でも、画面と理由が残る（追加・訂正・目標）', async c => {
    const { g, page } = await app(c, 'bind', { '食事': [meal('ML-1', T)] }); g.delay = 300; page.on('dialog', d => d.accept());
    for (const open of ['[data-add="meal"]', '[data-meal="ML-1"]']) { g.failNext(isPost, 'status', 403); await page.click(open); await page.fill('#enContent', 'カレー'); await page.click('#enSave'); await esc4(page); await idle(page, 'enSave'); assert.equal(await page.locator('#entryDlg').isVisible(), true); assert.match(await page.locator('#enMsg').innerText(), /できませんでした/); await page.click('#enClose'); }
    g.failNext(isPost, 'status', 403); await page.click('#setLink'); await page.click('#setGoal'); await page.fill('[data-goal="kcal"]', '2200'); await page.click('#goalSave'); await esc4(page); await idle(page, 'goalSave'); assert.equal(await page.locator('#goalDlg').isVisible(), true); assert.match(await page.locator('#goalMsg').innerText(), /できませんでした/);
  });
  test('S-02 筋トレの訂正も、保存中は閉じず、失敗が伝わる', async c => {
    const { g, id, page } = await app(c, 'bind', { 'トレーニング': [train('TR-1', T)] }); g.delay = 300; g.failNext(isPost, 'status', 403); await page.click('[data-tedit]'); await page.fill('#teMemo', 'x'); await page.click('#teSave');
    assert.deepEqual(await page.evaluate(() => ['teCancel', 'teDelete'].map(i => $(i).disabled)), [true, true]); await esc4(page); await page.evaluate(() => { teAsk(); teOpen(0); }); await idle(page, 'teSave');
    assert.equal(await page.locator('#trEdit').isVisible(), true); assert.equal(await page.inputValue('#teMemo'), 'x'); assert.match(await page.locator('#teMsg').innerText(), /できませんでした/); await page.click('#teSave'); await saved(page, /訂正/); assert.equal(val(g, id, 'トレーニング')[0][7], 'x');
  });
  test('S-03 控えから開いた入力は、閉じても・読み直しても・失敗しても控えに残る', async c => {
    const { g, id, page } = await app(c); g.failNext(isPost, 'abort'); await page.click('[data-add="meal"]'); await page.fill('#enContent', '大事な夕食'); await page.click('#enSave'); await until(() => page.locator('#pendBar').isVisible()); page.on('dialog', d => d.accept());
    const open = async () => { await page.click('[data-pcheck]'); await until(() => page.locator('#entryDlg').isVisible()); };
    await open(); await page.fill('#enContent', '大事な夕食と汁'); await page.click('#enClose'); await open(); assert.equal(await page.inputValue('#enContent'), '大事な夕食と汁'); await page.reload(); await wait(800); await open(); assert.equal(await page.inputValue('#enContent'), '大事な夕食と汁');
    g.failNext(isPost, 'status', 403); await page.click('#enSave'); await idle(page, 'enSave'); await page.click('#enClose'); await open(); await page.click('#enSave'); await saved(page); assert.deepEqual(val(g, id, '食事').map(r => r[4]), ['大事な夕食と汁']); assert.equal(await page.locator('#pendBar').isVisible(), false);
  });
  test('S-04/08 手直し後の量・品の変更：0や端数を作らず、文にも反映する', async c => {
    const { page } = await app(c, 'bind', { '食事': [meal('ML-1', T, { content: 'A食', kcal: 300, p: 10 }), meal('ML-2', T, { content: '惣菜', kcal: '', p: '', f: '', c: '' }), meal('ML-3', T, { content: '味噌汁', kcal: 50, p: 3 }), meal('ML-4', T, { content: '鶏むね・ご飯', kcal: 500, p: 40 })] });
    const fresh = async () => { if (await page.locator('#entryDlg').isVisible()) { await page.evaluate(() => { draftDrop(en); closeEntry(true); }); } await page.click('[data-add="meal"]'); };
    await fresh(); await pick(page, 'A食'); await page.fill('[data-nut="kcal"]', '140'); await step(page, '-0.5'); assert.deepEqual(await ev(page), ['A食 ×0.5', '70']); await step(page, '-0.5'); assert.deepEqual(await ev(page), ['', '']);
    await pick(page, 'A食'); assert.deepEqual(await ev(page), ['A食', '300'], '空にしたあとは計算し直す');
    await fresh(); await pick(page, '惣菜'); await page.fill('[data-nut="kcal"]', '200'); await pick(page, '味噌汁'); assert.deepEqual(await ev(page), ['惣菜・味噌汁', '250']);
    await fresh(); await pick(page, '鶏むね'); await page.fill('#enContent', '鶏むね・ご飯（外食）'); await step(page, '0.5'); assert.deepEqual(await ev(page), ['鶏むね・ご飯（外食） ×1.5', '750']); await pick(page, '味噌汁'); for (let i = 0; i < 3; i++) await step(page, '-0.5'); assert.deepEqual(await ev(page), ['味噌汁', '50']);
    await page.fill('#enContent', '外食'); await step(page, '0.5'); assert.match(await page.locator('#enMsg').innerText(), /文も確かめて/);
  });
  test('S-05/14 「前回」：重量の訂正が反映され、古い写しだけでは新しい前回を消さない', async c => {
    const { page } = await app(c, 'bind', { 'トレーニング': [train('TR-1', T)] }), h = () => page.evaluate(() => { const k = Object.keys(localStorage).find(k => /history/.test(k)); return k ? JSON.stringify(JSON.parse(localStorage.getItem(k)).items) : ''; }); await until(async () => /"60"/.test(await h()));
    await page.click('[data-tedit]'); const inp = page.locator('#teSets input'); for (let i = 0, n = await inp.count(); i < n; i++) if (await inp.nth(i).inputValue() === '60') { await inp.nth(i).fill('70'); break; } await page.click('#teSave'); await saved(page, /訂正/); await until(async () => /"70"/.test(await h()));
    await page.evaluate(T => { const k = Object.keys(localStorage).find(k => /history/.test(k)), o = JSON.parse(localStorage.getItem(k)); o.items['スクワット'] = Object.assign({}, Object.values(o.items)[0], { name: 'スクワット', date: T }); localStorage.setItem(k, JSON.stringify(o)); localStorage.setItem('pn.app.gtok', JSON.stringify({ t: 'x', exp: 1 })); }, T);
    await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false })); await page.reload(); await wait(1200); assert.match(await h(), /スクワット/);
  });
  test('S-06 前の年のシートでは、筋トレの入力も確かめてから', async c => {
    const { page } = await app(c, 'bind', {}, { ls: tok, year: Y, clock: Date.UTC(Y, 11, 31, 23, 0) }); await page.clock.runFor(2000); const q = []; page.on('dialog', d => { q.push(d.message()); d.dismiss(); }); await page.click('.pn-te-launch-button'); await page.clock.runFor(800); assert.equal(q.length, 1); assert.equal(await page.locator('#trainingEntryRoot dialog[open]').count(), 0);
  });
  test('S-07/10 訂正の途中で読み直しても残り、続きから直せる。戻った画面は一度しか自動で開かない', async c => {
    const { g, id, page } = await app(c, 'bind', { '食事': [meal('ML-1', T)], 'トレーニング': [train('TR-1', T)] }), q = []; let yes = true; page.on('dialog', d => { q.push(d.message()); yes ? d.accept() : d.dismiss(); }); const u = page.url();
    await page.click('[data-meal="ML-1"]'); await page.fill('#enContent', '長い訂正'); await page.reload(); await wait(800); assert.equal(await page.locator('#entryDlg').isVisible(), false); await page.click('[data-meal="ML-1"]'); assert.match(q.pop(), /直しかけ/); assert.equal(await page.inputValue('#enContent'), '長い訂正');
    await page.evaluate(() => localStorage.setItem('pn.app.gtok', JSON.stringify({ t: 'x', exp: 1 }))); await page.click('#enSave'); await wait(1000); await page.goto(u).catch(() => {}); await page.evaluate(t => localStorage.setItem('pn.app.gtok', JSON.stringify({ t, exp: Date.now() + 3e6 })), g.token); await until(() => page.locator('#entryDlg').isVisible());
    await page.click('#enClose'); assert.match(q.pop(), /保存せずに/); await page.reload(); await wait(800); assert.equal(await page.locator('#entryDlg').isVisible(), false); await page.click('[data-meal="ML-1"]'); assert.equal(await page.inputValue('#enContent'), 'テスト定食'); await page.click('#enClose');
    await page.click('[data-tedit]'); await page.fill('#teMemo', '途中'); await page.reload(); await until(() => page.locator('#trEdit').isVisible()); assert.equal(await page.inputValue('#teMemo'), '途中'); await page.click('#teSave'); await saved(page, /訂正/); assert.equal(val(g, id, 'トレーニング')[0][7], '途中');
  });
  test('S-11/12 全部未入力なら0と出さない。週平均のカロリーにも今日を入れない', async c => {
    const y = jst(-1), a = await app(c, 'bind', { '食事': [meal('ML-2', T, { kcal: '', p: '', f: '', c: '' })] }); await a.page.click('.nav [data-v="list"]'); await a.page.locator('#tabs button', { hasText: /^食事$/ }).click(); const t = await a.page.locator('#listBody').innerText(); assert.match(t, /栄養未入力/); assert.doesNotMatch(t, /分かる分 0/);
    if (y.slice(0, 4) !== String(Y)) return; const b = await app(c, 'bind', { '食事': [meal('ML-1', T, { kcal: 300 }), meal('ML-2', y, { kcal: 2000 })] }); await b.page.click('.nav [data-v="graph"]'); await b.page.click('[data-range="30"]'); await wait(500); assert.match(await b.page.locator('#periodPane svg').last().getAttribute('aria-label'), /最後 2,000/);
  });
  test('S-13 記録シートを作り直しても、別のタブはログアウト扱いにならない', async c => {
    const { g, id, page, ctx } = await app(c, 'managed', { '体重': [weight('WT-1', T, 61.5)] }), p2 = await ctx.newPage(); await p2.goto(c.base + '/app/'); await wait(700); await p2.click('[data-add="meal"]'); await p2.fill('#enContent', '別タブの入力');
    g.files.get(id).mine = false; await page.evaluate(() => { refresh(); }); await wait(500); page.on('dialog', d => d.accept()); await page.click('#setLink'); await page.click('#exOpenSet'); await page.click('#exCreate'); await until(() => g.files.size > 1); await wait(1500); assert.equal(await p2.locator('#entryDlg').isVisible(), true); assert.equal(await p2.inputValue('#enContent'), '別タブの入力');
  });

  // ---------- 3回目の検査（U-xx） ----------
  // 届くが、応答の前に画面を読み直す
  const midReload = async (g, id, page, done) => { await page.route(/batchUpdate/, async r => { g.apply(g.files.get(id), JSON.parse(r.request().postData()).requests); await wait(3000); await r.abort().catch(() => {}); }); await page.click('#enSave'); await until(done); await page.reload(); await wait(800); await page.unroute(/batchUpdate/); };
  test('U-01 手で直した品を除いたら、残った品の値になる', async c => {
    for (const h of ['200', '400']) { const { page } = await app(c, 'bind', { '食事': [meal('ML-1', T, { content: 'A食', kcal: 300 }), meal('ML-2', T, { content: 'B食', kcal: 500 })] }); await page.click('[data-add="meal"]'); await pick(page, 'A食'); await page.fill('[data-nut="kcal"]', h); await pick(page, 'B食'); assert.equal((await ev(page))[1], String(+h + 500)); await step(page, '-0.5'); await step(page, '-0.5'); assert.deepEqual(await ev(page), ['B食', '500']); }
  });
  test('U-02 届いていない控えは、本人が選べば消せる', async c => {
    const { g, id, page } = await app(c); g.failNext(isPost, 'abort'); await addWeight(page, 65); await until(() => page.locator('#pendBar').isVisible()); await addWeight(page, 66); await saved(page);
    const q = []; let ans = []; page.on('dialog', d => { q.push(d.message()); ans.shift() ? d.accept() : d.dismiss(); }); ans = [false, false]; await page.click('[data-pcheck]'); await until(() => q.length === 2); assert.equal(await page.locator('#pendBar').isVisible(), true, '残すこともできる');
    ans = [false, true]; await wait(300); await page.click('[data-pcheck]'); await until(async () => !(await page.locator('#pendBar').isVisible())); assert.equal(val(g, id, '体重').length, 1);
  });
  test('U-03 控えの入力も自動で開くのは1回だけ。解決した控えは復活しない', async c => {
    const { g, page } = await app(c), u = page.url(); page.on('dialog', d => d.accept()); g.failNext(isPost, 'abort'); await addWeight(page, 65); await until(() => page.locator('#pendBar').isVisible()); await page.click('[data-pcheck]'); await until(() => page.locator('#entryDlg').isVisible());
    const cut = async () => { await page.evaluate(() => localStorage.setItem('pn.app.gtok', JSON.stringify({ t: 'x', exp: 1 }))); await page.click('#enSave'); await wait(1000); }, back = async () => { await page.goto(u).catch(() => {}); await page.evaluate(t => localStorage.setItem('pn.app.gtok', JSON.stringify({ t, exp: Date.now() + 3e6 })), g.token); };
    await cut(); await back(); await until(() => page.locator('#entryDlg').isVisible()); await page.click('#enClose'); await page.reload(); await wait(800); assert.equal(await page.locator('#entryDlg').isVisible(), false); assert.equal(await page.locator('#pendBar').isVisible(), true);
    await page.click('[data-pcheck]'); await until(() => page.locator('#entryDlg').isVisible()); await cut(); await page.goto(u).catch(() => {}); await page.evaluate(() => { localStorage.removeItem('pn.app.pending.v1'); }); await page.goto(u); await wait(800); await page.reload(); await wait(800); assert.equal(await page.evaluate(() => localStorage.getItem('pn.app.pending.v1')), null);
  });
  test('U-04 新規の保存中に読み直しても、届いた内容が次の入力に混ざらない', async c => {
    const { g, id, page } = await app(c); await page.click('[data-add="meal"]'); await page.fill('#enContent', 'カレー'); await midReload(g, id, page, () => val(g, id, '食事').length); await page.click('[data-pcheck]'); await until(async () => /保存されていました/.test(await toast(page)));
    await page.click('[data-add="meal"]'); assert.equal(await page.inputValue('#enContent'), ''); await page.fill('#enContent', 'うどん'); await page.click('#enSave'); await saved(page, /保存しました/); assert.deepEqual(val(g, id, '食事').map(r => r[4]), ['カレー', 'うどん']);
  });
  test('U-05 名前を含むだけの別の品を、文から消さない', async c => {
    const { page } = await app(c, 'bind', { '食事': [meal('ML-1', T, { content: '卵', kcal: 80 }), meal('ML-2', T, { content: '卵かけご飯', kcal: 400 })] }); await page.click('[data-add="meal"]'); await page.locator('#enList button', { hasText: /^卵(?!か)/ }).click(); await pick(page, '卵かけご飯'); await page.fill('#enContent', 'ゆで卵・卵かけご飯'); await step(page, '-0.5'); await step(page, '-0.5');
    assert.deepEqual(await ev(page), ['ゆで卵・卵かけご飯', '400']); assert.match(await page.locator('#enMsg').innerText(), /文も確かめて/);
  });
  test('U-06 訂正の保存中に読み直し、届いていたら「直しかけ」と聞かない', async c => {
    const { g, id, page } = await app(c, 'bind', { '食事': [meal('ML-1', T)] }), q = []; page.on('dialog', d => { q.push(d.message()); d.accept(); }); await page.click('[data-meal="ML-1"]'); await page.fill('[data-nut="kcal"]', '500'); await midReload(g, id, page, () => val(g, id, '食事')[0][5] === 500);
    await page.click('[data-pcheck]'); await until(async () => /保存されていました/.test(await toast(page))); await page.click('[data-meal="ML-1"]'); assert.deepEqual(q, []); await page.fill('[data-nut="kcal"]', '510'); await page.click('#enSave'); await saved(page, /訂正を保存/); assert.equal(val(g, id, '食事')[0][5], 510);
  });
  test('U-07 ログアウトの合図を受け取れなかったタブも、戻ってきたときに消える', async c => {
    const { page } = await app(c, 'managed', { '体重': [weight('WT-1', T, 61.5)] }); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('pn-logout', '1'); dispatchEvent(new Event('focus')); }); await until(() => page.locator('#gBtn').isVisible()); await wait(700); assert.deepEqual((await lsKeys(page)).filter(k => /^pn\./.test(k)), []); assert.equal(await page.locator('#gBtn').isVisible(), true);
  });

  // ---------- 4回目の検査（V-xx） ----------
  test('V-01 誤って足した品を除いても、ほかの品への手直しは残る', async c => {
    for (const k of [300, '']) { const { page } = await app(c, 'bind', { '食事': [meal('ML-1', T, { content: 'A食', kcal: k }), meal('ML-2', T, { content: 'B食', kcal: 500 })] }); await page.click('[data-add="meal"]'); await pick(page, 'A食'); await page.fill('[data-nut="kcal"]', '200'); await pick(page, 'B食'); assert.equal((await ev(page))[1], '700'); await step(page, '-0.5', 1); assert.equal((await ev(page))[1], '450'); await step(page, '-0.5', 1); assert.deepEqual(await ev(page), ['A食', '200']); await step(page, '0.5'); assert.equal((await ev(page))[1], '300');
      await pick(page, 'B食'); await page.evaluate(() => draftSave()); await page.reload(); await wait(700); await page.click('[data-add="meal"]'); await step(page, '-0.5', 1); await step(page, '-0.5', 1); assert.equal((await ev(page))[1], '300', '読み直しても手直しを覚えている');
      await pick(page, 'B食'); for (let i = 0; i < 3; i++) await step(page, '-0.5'); assert.deepEqual(await ev(page), ['B食', '500']); assert.match(await page.locator('#enMsg').innerText(), /残った品の値/); }
  });
  test('V-02 訂正が届かなかったら、直した内容を開いて保存し直せる（食事・体重）', async c => {
    const { g, id, page } = await app(c, 'bind', { '食事': [meal('ML-1', T)], '体重': [weight('WT-1', T, 60)] }); page.on('dialog', d => d.accept());
    for (const [open, sel, v, tab, i] of [['[data-meal="ML-1"]', '[data-nut="kcal"]', '500', '食事', 5], ['[data-weight="朝"]', '#enKg', '61', '体重', 3]]) { g.failNext(isPost, 'abort'); await page.click(open); await page.fill(sel, v); await page.click('#enSave'); await until(() => page.locator('#pendBar').isVisible()); await page.reload(); await wait(800); await page.click('[data-pcheck]'); await until(() => page.locator('#entryDlg').isVisible()); assert.equal(await page.inputValue(sel), v); await page.click('#enSave'); await saved(page, /訂正を保存/); assert.equal(String(val(g, id, tab)[0][i]), v); assert.equal(await page.locator('#pendBar').isVisible(), false); }
    assert.deepEqual((await lsKeys(page)).filter(k => /entry/.test(k)), []);
  });
  test('V-03 読点・改行で区切った文でも、ほかの食べものを消さない', async c => {
    const { page } = await app(c, 'bind', { '食事': [meal('ML-1', T, { content: 'ご飯', kcal: 200 })] });
    for (const [t, up, off] of [['ご飯、味噌汁と焼き鮭', 'ご飯 ×1.5、味噌汁と焼き鮭', '味噌汁と焼き鮭'], ['焼き鮭\nご飯', '焼き鮭\nご飯 ×1.5', '焼き鮭'], ['ご飯と味噌汁', 'ご飯と味噌汁', 'ご飯と味噌汁']]) { await page.click('[data-add="meal"]'); await pick(page, 'ご飯'); await page.fill('#enContent', t); await step(page, '0.5'); assert.equal((await ev(page))[0], up); for (let i = 0; i < 3; i++) await step(page, '-0.5'); assert.equal((await ev(page))[0], off); if (off.includes('ご飯')) assert.match(await page.locator('#enMsg').innerText(), /文も確かめて/); await page.evaluate(() => { draftDrop(en); closeEntry(true); }); }
  });
  test('V-04 別のタブで保存済みの下書きは、新しい記録として保存できる', async c => {
    const { g, id, page, ctx } = await app(c); page.on('dialog', d => d.accept()); await page.click('[data-add="meal"]'); await page.fill('#enContent', 'カレー'); const p2 = await ctx.newPage(); p2.on('dialog', d => d.accept()); await p2.goto(c.base + '/app/'); await wait(700); await p2.click('[data-add="meal"]'); assert.equal(await p2.inputValue('#enContent'), 'カレー');
    await page.click('#enSave'); await saved(page); await p2.fill('#enContent', 'うどん'); await p2.click('#enSave'); await saved(p2); const r = val(g, id, '食事'); assert.deepEqual(r.map(x => x[4]), ['カレー', 'うどん']); assert.notEqual(r[0][0], r[1][0]); await p2.click('[data-add="meal"]'); assert.equal(await p2.inputValue('#enContent'), '');
  });
  test('V-05/06 訂正の控えがあるうちは、先に確かめるよう案内する', async c => {
    const { g, id, page } = await app(c, 'bind', { '食事': [meal('ML-1', T)] }), q = []; page.on('dialog', d => { q.push(d.message()); d.accept(); }); await page.click('[data-meal="ML-1"]'); await page.fill('[data-nut="kcal"]', '500'); await page.fill('#enTime', '21:15'); await midReload(g, id, page, () => val(g, id, '食事')[0][5] === 500);
    await page.click('[data-meal="ML-1"]'); assert.equal(await page.locator('#entryDlg').isVisible(), false); await until(async () => /先に「確かめる」/.test(await toast(page))); await page.click('[data-pcheck]'); await until(async () => /保存されていました/.test(await toast(page))); await page.click('[data-meal="ML-1"]'); assert.deepEqual(q, []); assert.equal(await page.inputValue('#enTime'), '21:15');
  });
  test('V-07 ほかのタブで消した控えは、保存に失敗しても戻らない', async c => {
    const { g, page } = await app(c); page.on('dialog', d => d.accept()); g.failNext(isPost, 'abort'); await addWeight(page, 65); await until(() => page.locator('#pendBar').isVisible()); await page.click('[data-pcheck]'); await until(() => page.locator('#entryDlg').isVisible()); await page.evaluate(() => localStorage.removeItem('pn.app.pending.v1')); g.failNext(isPost, 'status', 400); await page.click('#enSave'); await idle(page, 'enSave'); assert.equal(await page.evaluate(() => localStorage.getItem('pn.app.pending.v1')), null); assert.equal(await page.inputValue('#enKg'), '65');
  });
  test('V-08 ログアウト後は、合図の前でも端末に書かない。再ログイン後は追い出されない', async c => {
    const { g, page } = await app(c); await page.click('[data-add="meal"]'); await page.evaluate(() => { localStorage.clear(); localStorage.setItem('pn-logout', '1'); en.v.content = '秘密'; draftSave(); pendAdd({ sid: 'a', ev: 'b', id: 'c' }); saveCache(); }); await wait(600); assert.deepEqual((await lsKeys(page)).filter(k => k !== 'pn-logout' && /^pn\.app\.(entry|pending|months)/.test(k)), []);
    await page.evaluate(t => { localStorage.setItem('pn.app.gtok', JSON.stringify({ t, exp: Date.now() + 3e6 })); localStorage.setItem('pn.app.sheet', [...'x'].join('')); }, g.token); await page.reload(); await wait(600); const u = page.url(); await page.evaluate(() => { dispatchEvent(new Event('focus')); dispatchEvent(new Event('pageshow')); }); await wait(300); assert.equal(page.url(), u); assert.equal(await page.evaluate(() => window.pnLoggedOut), false);
  });

  // ---------- 5回目の検査（W-xx） ----------
  test('W-01/05 筋トレの訂正が届かなかったら、直した内容を開いて保存し直せる。先に「確かめる」を案内する', async c => {
    const { g, id, page } = await app(c, 'bind', { 'トレーニング': [train('TR-1', T)] }); page.on('dialog', d => d.accept()); g.failNext(isPost, 'abort'); await page.click('[data-tedit]'); await page.fill('#teMemo', '長いメモ'); await page.locator('#teSets input').first().fill('70'); await page.click('#teSave');
    await until(() => page.locator('#pendBar').isVisible()); assert.equal(await page.locator('#trEdit').isVisible(), false); await page.click('[data-tedit]'); assert.equal(await page.locator('#trEdit').isVisible(), false); await until(async () => /先に「確かめる」/.test(await toast(page)));
    await page.reload(); await wait(800); await page.click('[data-pcheck]'); await until(() => page.locator('#trEdit').isVisible()); assert.equal(await page.inputValue('#teMemo'), '長いメモ'); assert.equal(await page.locator('#teSets input').first().inputValue(), '70'); await page.click('#teSave'); await saved(page, /訂正を保存/);
    const r = val(g, id, 'トレーニング')[0]; assert.equal(r[7], '長いメモ'); assert.match(r[13], /70kg/); assert.equal(val(g, id, '監査ログ').length, 1); assert.equal(await page.locator('#pendBar').isVisible(), false);
  });
  test('W-01 実は届いていた筋トレの訂正は、確かめると保存済みになり、続けて直せる', async c => {
    const { g, id, page } = await app(c, 'bind', { 'トレーニング': [train('TR-1', T)] }); g.failNext(isPost, 'lost'); g.failNext((m, u) => m === 'GET' && /監査ログ/.test(decodeURIComponent(u)) && g.writes().length > 0, 'abort'); await page.click('[data-tedit]'); await page.fill('#teMemo', 'a'); await page.click('#teSave'); await until(() => page.locator('#pendBar').isVisible());
    await page.click('[data-pcheck]'); await until(async () => /保存されていました/.test(await toast(page))); await until(async () => (await page.evaluate(() => teList[0].memo)) === 'a'); await page.click('[data-tedit]'); await page.fill('#teMemo', 'b'); await page.click('#teSave'); await saved(page, /訂正を保存/); assert.equal(val(g, id, 'トレーニング')[0][7], 'b');
  });
  test('W-02/03 記録IDの重なりでは、シートの内容を見せて聞く。別の書きかけも失わない', async c => {
    const { g, id, page } = await app(c), q = []; let yes = true; page.on('dialog', d => { q.push(d.message()); yes ? d.accept() : d.dismiss(); });
    g.failNext(isPost, 'abort'); await page.click('[data-add="meal"]'); await page.fill('#enContent', 'カレー'); await page.fill('[data-nut="kcal"]', '700'); await page.click('#enSave'); await until(() => page.locator('#pendBar').isVisible());
    await page.click('[data-add="meal"]'); await page.fill('#enContent', '別の書きかけ'); await page.click('#enClose'); await page.click('[data-pcheck]'); await until(() => page.locator('#entryDlg').isVisible());
    const rid = await page.evaluate(() => en.id); g.tab(id, '食事').rows.push(meal(rid, T, { content: 'カレー', kcal: 700 }).map(v => g.cell(v, true))); await page.fill('[data-nut="kcal"]', '750');
    yes = false; await page.click('#enSave'); await idle(page, 'enSave'); assert.match(q.pop(), /昼食 カレー 700kcal|カレー 700kcal/); assert.equal(val(g, id, '食事').length, 1); yes = true; g.failNext(isPost, 'status', 400); await page.click('#enSave'); await idle(page, 'enSave'); await until(async () => /できませんでした/.test(await page.locator('#enMsg').innerText())); await page.click('#enClose');
    await page.click('[data-add="meal"]'); assert.equal(await page.inputValue('#enContent'), '別の書きかけ'); await page.click('#enSave'); await saved(page); await page.click('[data-add="meal"]'); assert.equal(await page.inputValue('#enContent'), 'カレー'); assert.equal(await page.inputValue('[data-nut="kcal"]'), '750'); await page.click('#enSave'); await until(() => val(g, id, '食事').length === 3); assert.equal(new Set(val(g, id, '食事').map(r => r[0])).size, 3);
  });
  test('W-04 年別ファイルに移した記録は、開く前にシートへ案内する（今年のシートに残る前年の記録は直せる）', async c => {
    const PD = (Y - 1) + '-06-10', g = new FakeGoogle(), id = g.addNote('Physical Note 記録シート', TPL()), old = g.addNote('前年', TPL(), { appProperties: { pnKind: 'year', pnYear: String(Y - 1) } }); g.tab(old, '食事').rows.push(meal('ML-OLD', PD).map(v => g.cell(v, true))); g.tab(old, 'トレーニング').rows.push(train('TR-OLD', PD).map(v => g.cell(v, true))); g.tab(id, '食事').rows.push(meal('ML-NEW', PD).map(v => g.cell(v, true)));
    const { page } = await app(c, 'managed', {}, { g, id }); await page.evaluate(async d => { await gListFiles(); setYear(+d.slice(0, 4)); applyDate(d); await fetchMonth(ymOf(d)); paintAll(); }, PD); await until(() => page.locator('[data-meal="ML-OLD"]').count());
    await page.click('[data-meal="ML-OLD"]'); assert.equal(await page.locator('#entryDlg').isVisible(), false); await until(async () => /シートに移してあります/.test(await toast(page))); await page.click('[data-tedit]'); assert.equal(await page.locator('#trEdit').isVisible(), false);
    await page.click('[data-meal="ML-NEW"]'); await page.fill('[data-nut="kcal"]', '555'); await page.click('#enSave'); await saved(page, /訂正を保存/); assert.equal(val(g, id, '食事')[0][5], 555);
  });

  // ---------- 6回目の検査（X-xx） ----------
  test('X-01 控え・ログイン復帰で別の日の筋トレを開いて閉じても、「編集」は画面の日の記録を開く', async c => {
    const mm = T.slice(0, 7), PD = mm + (T.slice(8) === '01' ? '-01' : '-' + String(+T.slice(8) - 1).padStart(2, '0')); if (PD === T) return;
    const { g, id, page } = await app(c, 'bind', { 'トレーニング': [train('TR-P', PD), train('TR-T', T)] }), u = page.url(); page.on('dialog', d => d.accept()); const today = async () => { await page.click('#teCancel'); await page.click('[data-tedit]'); assert.equal(await page.evaluate(() => teCur.id), 'TR-T'); await page.click('#teCancel'); };
    const prev = async () => { await page.click('#prevDay'); await wait(500); await page.click('[data-tedit]'); assert.equal(await page.evaluate(() => teCur.id), 'TR-P'); await page.fill('#teMemo', 'きのう'); };
    await prev(); g.failNext(isPost, 'abort'); await page.click('#teSave'); await until(() => page.locator('#pendBar').isVisible()); await page.click('#goToday'); await wait(500); await page.click('[data-pcheck]'); await until(() => page.locator('#trEdit').isVisible()); assert.equal(await page.evaluate(() => teCur.id), 'TR-P'); await today();
    await prev(); await page.reload(); await until(() => page.locator('#trEdit').isVisible()); assert.equal(await page.evaluate(() => teCur.id), 'TR-P'); await today();
    await page.evaluate(d => pnAppendToDay(d), PD); await until(() => page.locator('#trEdit').isVisible()); assert.equal(await page.evaluate(() => teCur.id), 'TR-P'); await today();
    await page.click('[data-tedit]'); await page.fill('#teMemo', '今日'); await page.click('#teSave'); await saved(page, /訂正を保存/); assert.deepEqual(val(g, id, 'トレーニング').map(r => [r[0], r[7]]), [['TR-P', ''], ['TR-T', '今日']]);
  });
  test('X-02 年の移動が途中のとき、1件を2件に見せず、内容が違えば移さない', async c => {
    const PD = (Y - 1) + '-06-10', g = new FakeGoogle(), id = g.addNote('Physical Note 記録シート', TPL()), old = g.addNote('前年', TPL(), { appProperties: { pnKind: 'year', pnYear: String(Y - 1) } }); for (const f of [id, old]) g.tab(f, '食事').rows.push(meal('ML-B', PD).map(v => g.cell(v, true)));
    const { page } = await app(c, 'managed', {}, { g, id }); await page.evaluate(async d => { await gListFiles(); setYear(+d.slice(0, 4)); applyDate(d); await fetchMonth(ymOf(d)); paintAll(); }, PD); await until(() => page.locator('[data-meal="ML-B"]').count()); assert.equal(await page.locator('[data-meal="ML-B"]').count(), 1);
    await page.click('[data-meal="ML-B"]'); assert.equal(await page.locator('#entryDlg').isVisible(), false); await until(async () => /移動が途中/.test(await toast(page)));
    const ref = g.tab(id, '食事').rows[1], keep = ref[5]; ref[5] = g.cell(555); const e = await page.evaluate(y => gRollYear(y).then(() => '', e => e.message), Y - 1); assert.match(e, /内容の違う行が1件/); assert.equal(val(g, id, '食事').length, 1); assert.equal(val(g, old, '食事').length, 1);
    g.tab(id, '食事').rows[1][5] = keep; assert.equal(await page.evaluate(y => gRollYear(y), Y - 1), 1); assert.equal(val(g, id, '食事').length, 0); assert.equal(val(g, old, '食事').length, 1);
  });
  test('X-03/04 筋トレの控えを消すときは内容も消えると伝える。控えの復帰が、残っている別の入力を消さない', async c => {
    const a = await app(c, 'bind', { 'トレーニング': [train('TR-1', T)] }), q = []; a.page.on('dialog', d => { q.push(d.message()); d.dismiss(); }); a.g.failNext(isPost, 'abort'); await a.page.click('[data-tedit]'); await a.page.fill('#teMemo', 'x'); await a.page.click('#teSave'); await until(() => a.page.locator('#pendBar').isVisible()); await a.page.click('[data-pcheck]'); await until(() => q.length === 2); assert.match(q[1], /直した内容を消しますか/); assert.equal(await a.page.locator('#pendBar').isVisible(), true);
    const { g, page } = await app(c), u = page.url(); page.on('dialog', d => d.accept()); await page.evaluate(() => { openEntry('meal'); en.v.content = '残っている入力'; en.slot = 'form'; draftSave(); en.v.content = ''; en.slot = 'meal'; closeEntry(); });
    g.failNext(isPost, 'abort'); await addWeight(page, 65); await until(() => page.locator('#pendBar').isVisible()); await page.click('[data-pcheck]'); await until(() => page.locator('#entryDlg').isVisible()); await page.evaluate(() => localStorage.setItem('pn.app.gtok', JSON.stringify({ t: 'x', exp: 1 }))); await page.click('#enSave'); await wait(1000);
    await page.goto(u).catch(() => {}); await page.evaluate(t => localStorage.setItem('pn.app.gtok', JSON.stringify({ t, exp: Date.now() + 3e6 })), g.token); await until(() => page.locator('#entryDlg').isVisible()); assert.equal(await page.inputValue('#enKg'), '65'); await page.click('#enSave'); await saved(page); await page.click('[data-add="meal"]'); assert.equal(await page.inputValue('#enContent'), '残っている入力');
  });

  // ---------- 7回目の検査（Y-xx） ----------
  test('Y-01 初めての年の移動がコピー直後に止まっても、再実行で終わり、今年の記録を開ける', async c => {
    const PD = (Y - 1) + '-06-10', { g, id, page } = await app(c, 'managed', { '食事': [meal('ML-P', PD), meal('ML-T', T)], 'トレーニング': [train('TR-T', T)] }), roll = () => page.evaluate(y => gRollYear(y).then(n => n, e => 'NG ' + e.message), Y - 1);
    g.failNext((m, u) => m === 'POST' && /:batchUpdate/.test(u) && !u.includes(id), 'abort'); assert.match(String(await roll()), /^NG/); const old = [...g.files.keys()].find(k => k !== id); assert.equal(val(g, old, '食事').length, 2); assert.equal(await roll(), 1);
    assert.deepEqual(val(g, id, '食事').map(r => r[0]), ['ML-T']);
    await page.evaluate(async y => { mngReload(); await gRows(y); }, Y - 1); await wait(500); await page.click('[data-meal="ML-T"]'); assert.equal(await page.locator('#entryDlg').isVisible(), true); assert.equal((await page.evaluate(y => gRows(y), Y - 1))['食事'].filter(r => r[0] === 'ML-P').length, 1);
  });
  test('Y-02 読み込めない月へ移ったら、前の日の記録を残さない', async c => {
    const { page } = await app(c, 'bind', { '体重': [weight('WT-1', T, 61.5)], '食事': [meal('ML-1', T)], 'トレーニング': [train('TR-1', T)] }); assert.equal(await page.locator('[data-meal]').count(), 1);
    await page.evaluate(() => { const m = ymOf(S.date), o = need; delete S.cache[m]; S.failed[m] = true; paintDay(); }); assert.equal(await page.locator('#dayPane [data-meal]').count(), 0); assert.equal(await page.locator('[data-tedit]').count(), 0); assert.equal(await page.locator('#wAm').innerText(), '—'); assert.equal(await page.evaluate(() => teList.length), 0);
  });
  test('Y-03/04 内容が違って移せないときの案内。前年側の行を消せば直せる', async c => {
    const PD = (Y - 1) + '-06-10', g = new FakeGoogle(), id = g.addNote('Physical Note 記録シート', TPL()), old = g.addNote('前年', TPL(), { appProperties: { pnKind: 'year', pnYear: String(Y - 1) } }); g.tab(id, '食事').rows.push(meal('ML-B', PD, { kcal: 555 }).map(v => g.cell(v, true))); g.tab(old, '食事').rows.push(meal('ML-B', PD).map(v => g.cell(v, true)));
    const { page } = await app(c, 'managed', {}, { g, id }); await page.click('#sheetLink'); await until(() => page.locator('#rollBtn').isVisible()); await page.click('#rollBtn'); await until(async () => /移せませんでした/.test(await page.locator('#mngErr').innerText())); assert.doesNotMatch(await page.locator('#mngErr').innerText(), /続きから/); await wait(500); assert.equal(await page.evaluate(() => gBoth.has('ML-B')), true);
    g.tab(old, '食事').rows.splice(1, 1); await page.evaluate(async y => { mngReload(); await gRows(y); }, Y - 1); assert.equal(await page.evaluate(() => recHold('ML-B')), false);
  });

  // ---------- 8回目の検査（Z-xx） ----------
  const LOCK = '年の移動中', PDZ = (Y - 1) + '-06-10', idsOf = (g, f) => val(g, f, '食事').map(r => r[0]).sort(), put = (g, f, r) => g.tab(f, '食事').rows.push(r.map(v => g.cell(v, true))), rollY = p => p.evaluate(y => gRollYear(y).then(n => n, e => 'NG ' + e.message), Y - 1);
  const twoFiles = () => { const g = new FakeGoogle(), id = g.addNote('Physical Note 記録シート', TPL()), old = g.addNote('前年', TPL(), { appProperties: { pnKind: 'year', pnYear: String(Y - 1) } }); put(g, old, meal('ML-T1', T)); put(g, old, meal('DONE-1', PDZ)); put(g, old, meal('DONE-2', PDZ)); for (const n of [1, 2]) put(g, id, meal('OLD-' + n, PDZ)); for (const n of [1, 2, 3]) put(g, id, meal('ML-T' + n, T)); return { g, id, old }; };
  test('Z-01/02 2台で同時に年の移動をしても、記録が消えず、二重にもならない', async c => {
    for (const ms of [0, 100, 300, 600, 1000]) { const { g, id, old } = twoFiles(), A = await app(c, 'managed', {}, { g, id }), B = await app(c, 'managed', {}, { g, id }); g.delay = 120; const r = await Promise.all([rollY(A.page), wait(ms).then(() => rollY(B.page))]); g.delay = 0;
      assert.deepEqual(idsOf(g, id), ['ML-T1', 'ML-T2', 'ML-T3'], ms + ' ' + r); assert.deepEqual(idsOf(g, old), ['DONE-1', 'DONE-2', 'ML-T1', 'OLD-1', 'OLD-2'], ms + ' ' + r); assert.ok(r.includes(2), String(r)); assert.ok(!g.tab(id, LOCK)); }
    const g = new FakeGoogle(), id = g.addNote('Physical Note 記録シート', TPL()); put(g, id, meal('OLD-1', PDZ)); put(g, id, meal('ML-T1', T)); const A = await app(c, 'managed', {}, { g, id }), B = await app(c, 'managed', {}, { g, id }); g.delay = 120; await Promise.all([rollY(A.page), rollY(B.page)]); g.delay = 0; assert.equal(g.files.size, 2, '年別ファイルは1つだけ'); assert.deepEqual(idsOf(g, id), ['ML-T1']); assert.ok(![...g.files.values()].some(f => f.sheets.some(s => s.title === LOCK)));
  });
  test('Z-01 印を別の端末に取られたら行を消さない。止まった印は、その端末ならすぐ、別の端末なら10分後に引き継ぐ', async c => {
    const { g, id, old } = twoFiles(), { page } = await app(c, 'managed', {}, { g, id }), sh = () => g.files.get(id).sheets, mark = s => sh().push({ sheetId: Math.floor(Date.now() / 1000) - s, title: LOCK, cols: 26, rowCount: 10, rows: [] });
    mark(60); assert.match(await rollY(page), /別の端末で記録の移動/); assert.equal(idsOf(g, id).length, 5); assert.ok(g.tab(id, LOCK)); sh().pop();
    const h = g.handle.bind(g); let hit = 0; g.handle = (m, u, b) => { if (b && b.requests && b.requests.some(q => q.deleteDimension) && u.includes(id) && !hit++) { sh().splice(sh().findIndex(s => s.title === LOCK), 1); mark(5); } return h(m, u, b); }; assert.match(await rollY(page), /^NG/); assert.equal(hit, 1); assert.equal(idsOf(g, id).length, 5, '行は1つも消えない'); g.handle = h; sh().pop();
    mark(700); assert.equal(await rollY(page), 2); assert.deepEqual(idsOf(g, id), ['ML-T1', 'ML-T2', 'ML-T3']); assert.equal(idsOf(g, old).length, 5);
    put(g, id, meal('OLD-9', PDZ)); mark(30); await page.evaluate(x => localStorage.setItem('pn.app.rolling', String(x)), g.tab(id, LOCK).sheetId); assert.equal(await rollY(page), 1);
  });
  test('Z-01 移したあとに今年の記録が足りなければ、移したと言わずに知らせる', async c => {
    const { g, id } = twoFiles(), { page } = await app(c, 'managed', {}, { g, id }), h = g.handle.bind(g); g.handle = (m, u, b) => { if (b && b.requests && b.requests.some(q => q.deleteDimension) && u.includes(id)) { const r = g.tab(id, '食事').rows; r.splice(1, 0, r.pop()); } return h(m, u, b); };
    await page.click('#sheetLink'); await until(() => page.locator('#rollBtn').isVisible()); await page.click('#rollBtn'); await until(async () => /見つかりません（食事 ML-T3/.test(await page.locator('#mngErr').innerText())); assert.equal(await page.locator('#mngOk').innerText(), '');
  });
  test('Z-03 別の端末が年の移動をしているあいだは、訂正を保存しない。追加はできる', async c => {
    const { g, id } = twoFiles(), { page } = await app(c, 'managed', {}, { g, id }), sh = g.files.get(id).sheets; sh.push({ sheetId: Math.floor(Date.now() / 1000), title: LOCK, cols: 26, rowCount: 10, rows: [] }); const b4 = JSON.stringify(val(g, id, '食事'));
    await page.click('[data-meal="ML-T2"]'); await page.fill('#enContent', '直した'); await page.click('#enSave'); await until(async () => /別の端末で記録の移動/.test(await page.locator('#enMsg').innerText())); assert.equal(JSON.stringify(val(g, id, '食事')), b4); g.files.get(id).sheets = g.files.get(id).sheets.filter(s => s.title !== LOCK); await page.click('#enSave'); await saved(page, /訂正/); assert.equal(val(g, id, '食事').find(r => r[0] === 'ML-T2')[4], '直した'); assert.equal(val(g, id, '食事').length, 5);
  });

  // ---------- 9回目の検査（AA-xx） ----------
  const hold = async (p, re, f) => { let go, hit; const h = new Promise(r => { hit = r; }), w = new Promise(r => { go = r; }); let n = 0; await p.route(re, async r => { if (r.request().method() !== 'OPTIONS' && (!f || f(r.request())) && !n++) { hit(); await w; } return r.fallback(); }); return { hit: h, go }; };
  const isDel = r => /deleteDimension/.test(r.postData() || ''), isApp = r => /appendCells/.test(r.postData() || ''), edit = async p => { await p.click('[data-meal="ML-T1"]'); await p.fill('[data-nut="kcal"]', '111'); }, okRows = (g, id) => assert.deepEqual(val(g, id, '食事').filter(r => /^ML-T/.test(r[0])).map(r => r[0]).sort(), ['ML-T1', 'ML-T2', 'ML-T3']);
  test('AA-01 移動中の訂正：URLでつないだ端末・読む順番・同じ秒に負けた端末でも、別の記録を上書きしない', async c => {
    { const { g, id } = twoFiles(), A = (await app(c, 'managed', {}, { g, id })).page, B = (await app(c, 'bind', {}, { g, id })).page, h = await hold(A, /:batchUpdate/, isApp), ra = rollY(A); await h.hit; await edit(B); await B.click('#enSave'); await until(async () => /別の端末で記録の移動/.test(await B.locator('#enMsg').innerText())); h.go(); assert.equal(await ra, 2); okRows(g, id); await B.click('#enSave'); await saved(B, /訂正/); okRows(g, id); assert.equal(val(g, id, '食事').find(r => r[0] === 'ML-T1')[5], 111); }
    { const { g, id } = twoFiles(), A = (await app(c, 'managed', {}, { g, id })).page, B = (await app(c, 'managed', {}, { g, id })).page; await edit(B); const h = await hold(A, /:batchUpdate/, isDel), ra = rollY(A); await h.hit; const w = await hold(B, /fields=sheets\.properties/); await B.click('#enSave'); await w.hit; h.go(); assert.equal(await ra, 2); w.go(); await saved(B, /訂正/); okRows(g, id); }
    { const { g, id } = twoFiles(), A = (await app(c, 'managed', {}, { g, id })).page, B = (await app(c, 'managed', {}, { g, id })).page, N = Date.now(); for (const p of [A, B]) await p.evaluate(n => { Date.now = () => n; }, N); const m = await hold(B, /:batchUpdate/), rb = rollY(B); await m.hit; const h = await hold(A, /:batchUpdate/, isApp), ra = rollY(A); await h.hit; m.go(); assert.match(await rb, /別の端末で記録の移動/); await edit(B); await B.click('#enSave'); await until(async () => /別の端末で記録の移動/.test(await B.locator('#enMsg').innerText())); assert.match(await rollY(B), /別の端末で/); h.go(); assert.equal(await ra, 2); okRows(g, id); }
  });
  test('AA-01 移動する側は待ってから消す。時間のかかった訂正は送らない', async c => {
    const { g, id } = twoFiles(), A = (await app(c, 'managed', {}, { g, id, rollWait: true })).page, t = Date.now(), ra = rollY(A); await wait(4000); assert.equal(val(g, id, '食事').length, 5); assert.equal(await ra, 2); assert.ok(Date.now() - t >= 20000); okRows(g, id);
    const B = (await app(c, 'managed', {}, { g, id })).page, n = g.writes().length; await edit(B); await B.evaluate(() => { const f = performance.now.bind(performance); let k = 0; performance.now = () => f() + 13000 * k++; }); await B.click('#enSave'); await until(async () => /時間がかかった/.test(await B.locator('#enMsg').innerText())); assert.equal(g.writes().length, n);
  });
  test('AA-02/03 引き継がれた端末が後から動き出しても、年別ファイルを二重にしない・余分に作らない', async c => {
    const late = p => p.evaluate(() => { const n = Date.now.bind(Date); Date.now = () => n() + 700e3; });
    for (const f of [isApp, r => /addSheet/.test(r.postData() || '') && !r.url().includes(cur)]) { var cur; const { g, id, old } = twoFiles(); cur = id; const A = (await app(c, 'managed', {}, { g, id })).page, B = (await app(c, 'managed', {}, { g, id })).page, h = await hold(A, /:batchUpdate/, f), ra = rollY(A); await h.hit; await late(B); assert.equal(await rollY(B), 2); h.go(); assert.match(String(await ra), /^(NG|0)/); assert.deepEqual(idsOf(g, old), ['DONE-1', 'DONE-2', 'ML-T1', 'OLD-1', 'OLD-2']); assert.deepEqual(idsOf(g, id), ['ML-T1', 'ML-T2', 'ML-T3']); }
    const g = new FakeGoogle(), id = g.addNote('Physical Note 記録シート', TPL()); put(g, id, meal('OLD-1', PDZ)); put(g, id, meal('ML-T1', T)); const A = (await app(c, 'managed', {}, { g, id })).page, B = (await app(c, 'managed', {}, { g, id })).page; await A.evaluate(() => { const f = gRaw; let k = 0; window.__go = null; window.__hit = false; const l = gListFiles; gListFiles = async () => { await l(); if (!k++) { window.__hit = true; await new Promise(r => { window.__go = r; }); } }; }); const ra = rollY(A); await until(() => A.evaluate(() => window.__hit)); await late(B); assert.equal(await rollY(B), 1); await A.evaluate(() => window.__go()); await ra; assert.equal(g.files.size, 2);
  });
  test('AA-04 別の端末が移動しているあいだは、リセットと復元を始めない', async c => {
    const { g, id } = twoFiles(), { page } = await app(c, 'managed', {}, { g, id }); g.files.get(id).sheets.push({ sheetId: Math.floor(Date.now() / 1000), title: LOCK, cols: 26, rowCount: 10, rows: [] }); const n = g.files.size; await page.click('#sheetLink'); await page.click('#rsBtn'); await page.fill('#rsIn', 'リセット'); await page.click('#rsGo'); await until(async () => /別の端末で記録の移動/.test(await page.locator('#mngErr').innerText())); assert.equal(g.files.size, n); assert.equal(val(g, id, '食事').length, 5);
  });

  // ---------- 10回目の検査（AB-xx） ----------
  test('AB-01 削除の直前で長く止まった端末は、動き出しても行を消さない', async c => {
    const { g, id } = twoFiles(), { page } = await app(c, 'managed', {}, { g, id }); await page.evaluate(() => { const f = gFetch; let k = 0; gFetch = async (u, o) => { const r = await f(u, o); if (o && /appendCells/.test(o.body || '')) k = 1; else if (k === 1 && /batchGet/.test(u)) { k = 2; const n = Date.now.bind(Date); Date.now = () => n() + 700e3; } return r; }; });
    assert.match(await rollY(page), /時間がかかりすぎた/); assert.equal(idsOf(g, id).length, 5); assert.ok(!g.tab(id, LOCK)); assert.equal(await rollY(page), 2); okRows(g, id);
    { const { g, id } = twoFiles(), A = (await app(c, 'managed', {}, { g, id })).page, B = (await app(c, 'managed', {}, { g, id })).page, h = await hold(A, /:batchUpdate/, isDel), ra = rollY(A); await h.hit; await B.evaluate(() => { const n = Date.now.bind(Date); Date.now = () => n() + 700e3; }); await edit(B); await B.click('#enSave'); await saved(B, /訂正/); h.go(); assert.match(String(await ra), /^NG/, '時計の進んだ端末が訂正したら、行は消さない'); assert.equal(idsOf(g, id).length, 5); assert.equal(val(g, id, '食事').find(r => r[0] === 'ML-T1')[5], 111); }
  });
  test('AB-02 移動の直前に読んだ端末の訂正が、待ち時間に届いても、そのまま移し終える', async c => {
    const { g, id, old } = twoFiles(), A = (await app(c, 'managed', {}, { g, id, rollWait: true })).page, ra = rollY(A); await until(() => g.tab(id, LOCK)); await wait(3000); g.tab(id, '食事').rows.find(r => r[0] && g.plain(r[0]) === 'OLD-1')[5] = g.cell(222); assert.equal(await ra, 2); assert.equal(val(g, old, '食事').find(r => r[0] === 'OLD-1')[5], 222); okRows(g, id);
  });
  test('AB-03 リセットと復元も印を付け、そのあいだ別の端末の移動と訂正を止める', async c => {
    const { g, id } = twoFiles(), A = (await app(c, 'managed', {}, { g, id })).page, B = (await app(c, 'managed', {}, { g, id })).page; B.on('dialog', d => d.accept()); await edit(A); await B.click('#sheetLink'); await B.click('#rsBtn'); await B.fill('#rsIn', 'リセット'); const h = await hold(B, /:batchUpdate/, r => /updateCells/.test(r.postData() || '')); await B.click('#rsGo'); await h.hit; assert.match(await rollY(A), /別の端末で記録の移動/); await A.click('#enSave'); await until(async () => /別の端末で記録の移動/.test(await A.locator('#enMsg').innerText())); h.go(); await until(async () => /消しました/.test(await B.locator('#mngOk').innerText())); assert.equal(val(g, id, '食事').length, 0); assert.ok(!g.tab(id, LOCK));
    await B.locator('[data-restore]').first().click(); await until(async () => /5件の記録を戻しました/.test(await B.locator('#mngOk').innerText())); assert.equal(idsOf(g, id).length, 5); assert.ok(!g.tab(id, LOCK));
  });
  test('AB-04 読んだ後に端末が眠っていた訂正は送らない', async c => {
    const { g, id } = twoFiles(), { page } = await app(c, 'managed', {}, { g, id }), n = g.writes().length; await edit(page); await page.evaluate(() => { const f = recRead; recRead = async (...a) => { const r = await f(...a), n = Date.now.bind(Date); Date.now = () => n() + 60e3; return r; }; }); await page.click('#enSave'); await until(async () => /時間がかかった/.test(await page.locator('#enMsg').innerText())); assert.equal(g.writes().length, n);
  });

  // ---------- 11回目の検査（AC-xx） ----------
  const liveRows = (g, id) => val(g, id, '食事').filter(r => r[0]).map(r => r[0]).sort(), isClr = r => /updateCells/.test(r.postData() || '') && /deleteSheet/.test(r.postData() || ''), startReset = async p => { p.on('dialog', d => d.accept()); await p.click('#sheetLink'); await p.click('#rsBtn'); await p.fill('#rsIn', 'リセット'); await p.click('#rsGo'); }, mng = p => p.locator('#mngOk').innerText().then(async a => a + await p.locator('#mngErr').innerText());
  test('AC-01 リセットの確認後に足された記録は消さない。印を取られていたら何も消さない', async c => {
    for (const steal of [false, true]) { const { g, id } = twoFiles(), A = (await app(c, 'managed', {}, { g, id })).page, B = (await app(c, 'managed', {}, { g, id })).page, h = await hold(A, /:batchUpdate/, isClr); await startReset(A); await h.hit; await addWeight(B, 65); await saved(B);
      if (steal) { await B.evaluate(() => { const n = Date.now.bind(Date); Date.now = () => n() + 700e3; }); await edit(B); await B.click('#enSave'); await saved(B, /訂正/); }
      h.go(); await until(async () => /消しました|できません/.test(await mng(A))); assert.match(await mng(A), steal ? /リセットできませんでした/ : /記録を消しました/); assert.equal(liveRows(g, id).length, steal ? 5 : 0); assert.equal(val(g, id, '体重').filter(r => r[3] === 65).length, 1); assert.ok(!g.tab(id, LOCK)); }
  });
  test('AC-02 復元の途中で止まった端末が後から動き出しても、二重に戻さない', async c => {
    const { g, id } = twoFiles(), A = (await app(c, 'managed', {}, { g, id })).page; await startReset(A); await until(async () => /消しました/.test(await mng(A))); const B = (await app(c, 'managed', {}, { g, id })).page; B.on('dialog', d => d.accept()); await B.evaluate(() => { const n = Date.now.bind(Date); Date.now = () => n() + 700e3; }); await B.click('#sheetLink'); await until(() => B.locator('[data-restore]').count());
    const h = await hold(A, /:batchUpdate/, isApp); await A.locator('[data-restore]').first().click(); await h.hit; await B.locator('[data-restore]').first().click(); await until(async () => /5件の記録を戻しました/.test(await mng(B))); h.go(); await until(async () => /通信エラー/.test(await mng(A))); assert.deepEqual(liveRows(g, id), ['ML-T1', 'ML-T2', 'ML-T3', 'OLD-1', 'OLD-2']);
  });
  test('AC-03 リセットも、直前に読んだ端末の訂正が届くのを待ってからバックアップを作る', async c => {
    const { g, id } = twoFiles(), { page } = await app(c, 'managed', {}, { g, id, rollWait: true }); await startReset(page); await until(() => g.tab(id, LOCK)); await wait(3000); assert.equal(g.files.size, 2); g.tab(id, '食事').rows.find(r => r[0] && g.plain(r[0]) === 'ML-T1')[5] = g.cell(111); for (let k = 0; k < 40 && !/消しました/.test(await mng(page)); k++) await wait(600); assert.match(await mng(page), /記録を消しました/); const bk = [...g.files.values()].find(f => f.appProperties.pnKind === 'backup'); assert.equal(val(g, bk.id, '食事').find(r => r[0] === 'ML-T1')[5], 111); assert.equal(liveRows(g, id).length, 0);
    await page.evaluate(() => { mngReload(); }); await page.click('#mngClose'); await wait(400); await addWeight(page, 64); await saved(page); assert.equal(val(g, id, '体重').filter(r => r[3] === 64).length, 1);
  });
};
