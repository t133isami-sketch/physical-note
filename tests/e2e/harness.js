// E2Eテストの共通部分：静的サーバー、疑似Google、つないだ状態のページを用意する
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
let pw; try { pw = require('playwright'); } catch (_) { pw = require('@playwright/test'); }
const { FakeGoogle, serial } = require('./fake-google');
const ROOT = process.env.PN_ROOT || path.join(__dirname, '..', '..'); // PN_ROOT：比べたい別の版のフォルダ
const TPL = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'app', 'template.json'), 'utf8'));
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css', json: 'application/json', txt: 'text/plain; charset=utf-8', png: 'image/png' };
function serve() {
  return new Promise(ok => { const s = http.createServer((q, r) => {
    let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p); if (!f.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPE[path.extname(f).slice(1)] || 'application/octet-stream' }); r.end(b); });
  }); s.listen(0, '127.0.0.1', () => ok({ base: 'http://127.0.0.1:' + s.address().port, close: () => s.close() })); });
}
const jst = (o = 0) => { const d = new Date(Date.now() + 9 * 3600e3 + o * 86400e3); return d.toISOString().slice(0, 10); };
// state: 'bind'（既存シートに接続）/'managed'（このアプリが作ったシート）/'new'（ログイン済み・未選択）/'none'
async function open(browser, base, g, state, o = {}) {
  const ctx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, serviceWorkers: 'block', timezoneId: 'Asia/Tokyo', locale: 'ja-JP' }, o.ctx || {}));
  await g.attach(ctx);
  const ls = Object.assign({}, state === 'none' ? {} : { 'pn.app.gtok': JSON.stringify({ t: g.token, exp: Date.now() + 3300e3 }) },
    state === 'bind' ? { 'pn.app.exstate': JSON.stringify({ v: 1, bind: { id: o.id, year: o.year || +jst().slice(0, 4), title: o.title || 'テスト用 記録シート' }, intent: null }) } : {},
    state === 'managed' ? { 'pn.app.sheet': o.id, 'pn.app.excreate': '1', 'pn.app.tabs': o.id + ':tpl1' } : {}, o.ls || {});
  if (!o.rollWait) await ctx.addInitScript(() => { window.PN_ROLL_WAIT = 0; });
  await ctx.addInitScript(x => { if (location.hostname !== '127.0.0.1' || sessionStorage.getItem('__seed')) return; sessionStorage.setItem('__seed', '1'); for (const k in x) localStorage.setItem(k, x[k]); }, ls);
  const page = await ctx.newPage(); page.errors = []; page.setDefaultTimeout(6000);
  page.on('pageerror', e => page.errors.push(e.message));
  if (o.clock) await page.clock.install({ time: new Date(o.clock) });
  await page.goto(base + '/app/' + (o.q || ''));
  await page.waitForTimeout(o.wait || 700);
  return { ctx, page };
}
const launch = () => pw.chromium.launch();
module.exports = { serve, open, launch, FakeGoogle, serial, TPL, jst, ROOT };
