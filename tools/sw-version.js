// app/sw.js の CACHE を、入れる資産の中身のハッシュに合わせる。app/ を変えたら最後に実行する： node tools/sw-version.js
// --check を付けると書き換えず、食い違っていれば終了コード1
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const APP = path.join(__dirname, '..', 'app'), F = path.join(APP, 'sw.js'), src = fs.readFileSync(F, 'utf8');
const list = [...src.match(/const PRECACHE = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
const h = crypto.createHash('sha256');
for (const f of list) { h.update(f + '\0'); h.update(fs.readFileSync(path.join(APP, f === './' ? 'index.html' : f))); }
h.update(src.replace(/const CACHE = '[^']*';/, ''));
const name = 'physicalnote-app-' + h.digest('hex').slice(0, 12), cur = src.match(/const CACHE = '([^']*)';/)[1];
if (process.argv.includes('--check')) { if (cur !== name) { console.error('sw.js の版が中身と合っていません。node tools/sw-version.js を実行してください'); process.exit(1); } console.log('OK ' + name); }
else { fs.writeFileSync(F, src.replace(/const CACHE = '[^']*';/, "const CACHE = '" + name + "';")); console.log(name); }
