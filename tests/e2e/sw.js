// service worker のテスト：オフラインで開ける／新しい版で混ざらない／旧キャッシュだけ消す。 実行： node tests/e2e/sw.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert'), http = require('http'), { execFileSync } = require('child_process'), { launch, ROOT } = require('./harness');
(async () => {
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'pn-sw-')); for (const d of ['app', 'training-entry', 'tools', 'start']) fs.cpSync(path.join(ROOT, d), path.join(D, d), { recursive: true }); fs.copyFileSync(path.join(ROOT, 'icon-180.png'), path.join(D, 'icon-180.png'));
  let broken = '';
  const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.txt': 'text/plain' };
  const s = http.createServer((q, r) => { let p = q.url.split('?')[0]; if (p.endsWith('/')) p += 'index.html'; const f = path.join(D, p); if ((broken && p.endsWith(broken)) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'x', 'cache-control': 'max-age=600' }); r.end(fs.readFileSync(f)); }); await new Promise(z => s.listen(0, '127.0.0.1', z));
  const U = 'http://127.0.0.1:' + s.address().port + '/app/', b = await launch(), x = await b.newContext(), p = await x.newPage(); p.setDefaultTimeout(8000);
  const keys = () => p.evaluate(() => caches.keys()), wait = ms => new Promise(z => setTimeout(z, ms)), until = async f => { for (let i = 0; i < 100; i++) { if (await f()) return; await wait(80); } throw new Error('時間切れ'); };
  const bump = t => { fs.appendFileSync(path.join(D, 'app/entry.js'), `\nwindow.pnVer='${t}';`); fs.appendFileSync(path.join(D, 'app/records.js'), `\nwindow.pnVer2='${t}';`); execFileSync('node', [path.join(D, 'tools/sw-version.js')]); };
  const reg = () => p.evaluate(async () => { const r = await navigator.serviceWorker.register('sw.js'); await r.update().catch(() => {}); }), ver = () => p.evaluate(() => [window.pnVer, window.pnVer2].join());
  bump('1'); await p.goto(U + '?demo'); await p.evaluate(async () => { await caches.open('physicalnote-app-v30-old'); await caches.open('other-app'); }); await reg();
  await until(async () => (await keys()).length === 2); let k = await keys(); assert.ok(k.includes('other-app'), 'ほかのキャッシュは残す'); assert.ok(!k.includes('physicalnote-app-v30-old')); console.log('OK 旧キャッシュだけ消す');
  await x.setOffline(true); await p.goto(U + '?demo'); assert.equal(await p.locator('#v-day').isVisible(), true); assert.equal(await ver(), '1,1'); await p.goto(U); assert.equal(await p.locator('#gBtn').isVisible(), true); await x.setOffline(false); console.log('OK オフラインで開ける');
  await p.addInitScript(() => { window.pnSwTest = true; });
  bump('2'); await p.goto(U + '?demo'); assert.equal(await ver(), '1,1', '切り替わるまでは全部が古い版'); await p.locator('#verBtn').waitFor(); await wait(500); assert.equal(await ver(), '1,1', '開いている画面は勝手に読み直さない'); assert.ok((await keys()).includes(k.find(n => /^physicalnote/.test(n))), '押すまでは古い版のキャッシュを残す');
  const p2 = await x.newPage(); await p2.addInitScript(() => { window.pnSwTest = true; }); await p2.goto(U + '?demo'); await p2.locator('#verBtn').waitFor();
  await p.click('#verBtn'); await until(async () => (await ver().catch(() => '')) === '2,2'); assert.ok(!(await keys()).includes(k.find(n => /^physicalnote/.test(n)))); console.log('OK 「更新」を押すと新しい版へまとめて切り替わる');
  await p2.click('#verBtn'); await until(async () => (await p2.evaluate(() => window.pnVer).catch(() => '')) === '2'); await p2.close(); console.log('OK 別のタブも「更新」で新しい版になる');
  bump('3'); broken = 'account.js'; await reg().catch(() => {}); await wait(800); await p.reload(); assert.equal(await p.locator('#verBar').isHidden(), true); assert.equal(await ver(), '2,2'); console.log('OK 1つでも取れなければ前の版のまま');
  await b.close(); s.close(); fs.rmSync(D, { recursive: true, force: true });
})().catch(e => { console.error('NG ' + e.stack); process.exit(1); });
