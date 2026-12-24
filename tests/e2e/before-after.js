// 起点の版と今の版で同じ操作をして、結果を並べる（修正の証拠）。
//   mkdir /tmp/old && git archive 7fe6adb | tar -x -C /tmp/old
//   PN_ROOT=/tmp/old node tests/e2e/before-after.js ; node tests/e2e/before-after.js
'use strict';
const { serve, open, launch, FakeGoogle, TPL, jst } = require('./harness');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const s = await serve(), b = await launch(), T = jst(), out = {};
  const go = async (g, st, o) => { const r = await open(b, s.base, g, st, o); r.page.setDefaultTimeout(4000); return r; };
  const jobs = {
    'K-01 アプリが作ったシートで筋トレを保存': async () => {
      const g = new FakeGoogle(), id = g.addNote('Physical Note 記録シート', TPL()), { page } = await go(g, 'managed', { id }), R = page.locator('#trainingEntryRoot');
      await page.click('.pn-te-launch-button'); await R.getByRole('button', { name: 'Start', exact: true }).first().click(); await R.getByRole('button', { name: '胸' }).click(); await page.getByText('種目別の詳細を入力').click(); await R.locator('.name-field input').fill('ベンチプレス'); await R.locator('.w-kg input').fill('60'); await R.locator('.w-rep input').fill('10'); await R.getByRole('button', { name: 'Back' }).click(); await R.getByRole('button', { name: 'Finish' }).click(); await wait(2000);
      const n = g.values(id, 'トレーニング').length - 1; return n + '行保存' + (n ? '' : '／画面：' + ((await R.innerText()).match(/[^\n]*(つないで|保存して)[^\n]*/) || [''])[0]);
    },
    'K-02 シートが404のときの紐づけ': async () => { const g = new FakeGoogle(), id = g.addNote('Physical Note 記録シート', TPL()); g.files.get(id).mine = false; const { page } = await go(g, 'managed', { id, wait: 2500 }); const v = await page.evaluate(() => localStorage.getItem('pn.app.sheet')); return (v === id ? '保持' : v ? '別のシートに変わった' : '消えた') + '／新しく作ったシート ' + (g.files.size - 1) + '件'; },
    'K-04 筋トレの取消': async () => { const g = new FakeGoogle(), id = g.addNote('テスト用 記録シート', TPL()); g.tab(id, 'トレーニング').rows.push(['TR-1', T, '筋トレ', '胸', 60, 1, '18:00', '', true, T + ' 19:00:00', T + ' 19:00:00', 'テスト', 1, 'ベンチプレス（通常・回数制）：セット1 重量 60kg／回数 10回'].map(v => g.cell(v, true))); const { page } = await go(g, 'bind', { id }); await page.click('[data-tedit]'); await page.click('#teDelete'); await page.click('#teDelete'); await wait(1500); const r = g.values(id, 'トレーニング').slice(1); return r.length ? '行が残り、有効=' + r[0][8] : '行が消えた'; },
    'K-10 ロサンゼルスの端末での「今日」': async () => { const g = new FakeGoogle(), { page } = await go(g, 'none', { q: '?demo', ctx: { timezoneId: 'America/Los_Angeles' }, clock: '2026-12-25T10:00:00+09:00' }); return page.evaluate(() => S.today); },
    'A-03 食事の入力ボタン': async () => { const { page } = await go(new FakeGoogle(), 'none', { q: '?demo' }); return String(await page.locator('[data-add="meal"]').count()); },
    'D-01 100kg×5の100%行': async () => { const { page } = await go(new FakeGoogle(), 'none', { q: '?demo' }); await page.click('.nav [data-v="rm"]'); await page.fill('#rmW', '100'); await page.fill('#rmR', '5'); return '推定' + await page.locator('#rmOut').innerText() + ' → ' + (await page.locator('#rmPct tbody tr').first().innerText()).replace(/\s+/g, ' '); },
  };
  await Promise.all(Object.keys(jobs).map(async k => { try { out[k] = await jobs[k](); } catch (e) { out[k] = '操作できない：' + e.message.split('\n')[0]; } }));
  Object.keys(jobs).forEach(k => console.log(k + '： ' + out[k])); await b.close(); s.close();
})();
