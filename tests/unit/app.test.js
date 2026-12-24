// 画面を開かずに確かめるテスト： node tests/unit/app.test.js
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert'), { execFileSync } = require('child_process');
const R = path.join(__dirname, '..', '..'), read = f => fs.readFileSync(path.join(R, f), 'utf8'); let n = 0; const ok = (c, m) => { assert(c, m); n++; };
// 版の名前と資産の一致・資産の実在・読み込むファイルがすべて入っているか
execFileSync('node', [path.join(R, 'tools', 'sw-version.js'), '--check']); n++;
const html = read('app/index.html'), sw = read('app/sw.js'), pre = [...sw.match(/const PRECACHE = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
pre.forEach(f => ok(fs.existsSync(path.join(R, 'app', f)), f + ' がある'));
[...html.matchAll(/<(?:script[^>]*src|link rel="stylesheet" href)="([^"]+)"/g)].map(m => m[1].replace(/^\.\//, '')).forEach(f => ok(pre.includes(f), f + ' が precache にある'));
// 書き込み許可の形（gRecBatchOk 自体は E2E のガードのテストで確かめる）、外部送信先
const csp = html.match(/connect-src ([^;]+);/)[1].split(' '); ok(csp.every(x => x === "'self'" || /^https:\/\/(sheets\.googleapis\.com|www\.googleapis\.com|script\.google\.com|script\.googleusercontent\.com)$/.test(x)), '通信先は Google だけ');
['app/index.html', 'app/records.js', 'app/entry.js', 'app/account.js', 'app/analytics.js', 'app/training-extras.js', 'app/training-prev-copy.js'].forEach(f => { const s = read(f); ok(!/\beval\(|new Function\(|[^.\w]Function\(/.test(s), f + ' は文字列をコードとして実行しない'); ok(!/console\.(log|info)\(/.test(s), f + ' はログに記録を出さない'); });
// 期間の集計：記録のない日を0にしない
const ctx = {}; new Function('ctx', read('app/analytics.js').replace("'use strict';", '') .replace(/function analyticsInit[\s\S]*$/, '') + ';ctx.p=periodStats;ctx.w=weekStats;').call(null, ctx);
global.parse = k => new Date(k + 'T00:00:00Z'); global.addDays = (k, i) => new Date(+parse(k) + i * 864e5).toISOString().slice(0, 10); global.trVolSession = t => t.vol; global.S = { today: '2026-12-25' };
const D = (date, am, kcal, meals = 1) => ({ date, am, pm: null, kcal, p: null, f: null, c: null, meals });
let s = ctx.p([D('2026-12-20', 60, 2000), D('2026-12-22', 62, null)], [{ date: '2026-12-20', kind: '筋トレ', sets: 5, vol: 100 }, { date: '2026-12-21', kind: 'オフ', sets: null, vol: null }], '2026-12-19', '2026-12-25');
ok(s.n === 7 && s.am.v === 61 && s.am.n === 2 && s.kcal.v === 2000 && s.kcal.n === 1 && s.p.v === null, '平均は記録がある日だけ'); ok(s.trDays === 1 && s.sets === 5 && s.vol === 100 && s.mealDays === 2 && s.weightDays === 2, '日数');
s = ctx.p([D('2026-12-24', 60, 2000), D('2026-12-25', 60, 300)], [], '2026-12-19', '2026-12-25'); ok(s.kcal.v === 2000 && s.am.n === 2, '途中の今日は栄養の平均に入れない'); s = ctx.p([Object.assign(D('2026-12-25', 60, 300), { done: true })], [], '2026-12-19', '2026-12-25'); ok(s.kcal.v === 300, '完了した今日は入れる');
s = ctx.p([], [], '2026-12-19', '2026-12-25'); ok(s.am.v === null && s.sets === null && s.vol === null && s.trDays === 0, '記録なし');
s = ctx.w([D('2026-12-26', 60, 1), D('2026-12-27', 62, 1), D('2027-01-01', 64, 1)], '2026-12-20', '2027-01-02'); ok(s.length === 2 && s[1].s === '2026-12-27' && s[1].am.v === 63, '年をまたぐ週');
// メモのセット数
const ms = new Function('window', 'document', 'localStorage', 'setInterval', 'MutationObserver', read('app/training-extras.js') + ';return window.pnMemoSets;')({}, { readyState: 'loading', addEventListener() { } }, {}, () => 0);
[['60×10\n60×8\n60×8', 3], ['60kg×10回×3セット', 3], ['ベンチ 3セット', 3], ['調子よかった', 0], ['', 0], ['80kg x 5 reps, 85 x 3', 2], ['12/25 60分', 0]].forEach(([t, e]) => ok(ms(t) === e, t + '→' + ms(t)));
// 案内ページのリンク切れ
['privacy', 'terms', 'support', 'index', 'guide', 'features'].forEach(f => [...read('start/' + f + '.html').matchAll(/(?:href|src)="([^"#?]+)[^"]*"/g)].map(m => m[1]).filter(u => !/^(https?:|mailto:|data:)/.test(u) && !/[<>'+$]/.test(u)).forEach(u => { let p = path.join(R, 'start', u); if (u.endsWith('/')) p += 'index.html'; ok(fs.existsSync(p), f + ' → ' + u); }));
console.log('OK ' + n + ' checks');
