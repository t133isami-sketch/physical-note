// 公開版の確認：node tests/e2e/live.js https://…/physical-note/
// 配信中のファイルが手元と同じかを比べ、見本（?demo）だけを操作する。Google への通信はすべて遮断する。
'use strict';
const { execSync } = require('child_process'), fs = require('fs'), path = require('path'), assert = require('assert');
const { launch, ROOT } = require('./harness.js');
const U = (process.argv[2] || '').replace(/\/?$/, '/'); if (!/^https?:/.test(U)) { console.error('公開版のURLを付けてください'); process.exit(2); }
(async () => {
  const b = await launch(); let bad = 0; const ok = (n, c, m) => { if (!c) bad++; console.log((c ? 'OK ' : 'NG ') + n + (c || !m ? '' : '：' + m)); };
  const x = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  const files = execSync('git ls-files app start', { cwd: ROOT }).toString().trim().split('\n'), diff = [];
  await Promise.all(files.map(async f => { const r = await x.request.get(U + f + '?check=' + Date.now()).catch(() => null); if (!r || !r.ok() || !fs.readFileSync(path.join(ROOT, f)).equals(await r.body())) diff.push(f); }));
  ok('配信中のファイルが手元と同じ（' + files.length + '件）', !diff.length, diff.slice(0, 8).join(' '));
  let sent = 0; await x.route(/googleapis\.com|accounts\.google\.com|script\.google\.com/, r => { sent++; return r.abort(); });
  const p = await x.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept()); p.setDefaultTimeout(8000);
  try {
    await p.goto(U + 'app/?demo'); await p.locator('[data-add="meal"]').first().waitFor(); const n = await p.locator('#dayPane [data-meal]').count();
    await p.locator('[data-add="meal"]').first().click(); await p.fill('#enContent', '公開版の確認'); await p.click('#enSave');
    await p.waitForFunction(k => document.querySelectorAll('#dayPane [data-meal]').length === k, n + 1); ok('見本：食事を追加すると一覧に出る', true);
    await p.locator('.nav [data-v]').last().click(); await p.waitForTimeout(500); ok('見本：ほかの画面へ移れる', true);
    for (const f of ['index', 'guide', 'features', 'privacy', 'terms', 'support']) { const r = await p.goto(U + 'start/' + f + '.html'); assert(r.ok(), f); } ok('案内ページ6つが開ける', true);
    await p.goto(U + 'app/'); await p.waitForTimeout(800); ok('はじめの画面が出る', (await p.locator('body').innerText()).trim().length > 20);
  } catch (e) { ok('操作', false, e.message.split('\n')[0]); }
  ok('画面のエラーなし', !errs.length, errs.join(' / ')); ok('Googleへの通信なし', !sent, sent + '回'); await b.close(); process.exit(bad ? 1 : 0);
})();
