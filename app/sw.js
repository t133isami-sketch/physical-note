// Physical Note（app/ のGoogleログイン版）の service worker。
// - 資産は「版ごとにひとまとまり」で扱う：install で全部を HTTP キャッシュを通さず取り直し、1つでも欠ければ install は失敗して旧版がそのまま動く。
//   個別の裏更新はしない（古い画面と新しい処理が混ざるのを防ぐ）。
// - 版の名前（CACHE）は中身のハッシュ。`node tools/sw-version.js` で更新し、tests/unit が食い違いを検出する。
// - activate：このアプリ（physicalnote-app-）の、いまの版以外のキャッシュをすべて消す。ほかのキャッシュや localStorage には触れない。
// - 画面の自動再読み込みはしない（入力中の下書きを守る）。画面側が「新しい版があります」と知らせ、本人が押したら切り替える。
const CACHE = 'physicalnote-app-109635aaeca8';
const PRECACHE = [
  './',
  'app.css',
  'records.js',
  'entry.js',
  'account.js',
  'analytics.js',
  'training-prev-copy.js',
  'training-log-viewer.js',
  'training-date-sync.js',
  'training-guide-hide.js',
  'training-extras.js',
  'template.json',
  'muse.txt',
  '../icon-180.png',
  '../training-entry/module/training-entry-C54xiVcN.js',
  '../training-entry/module/training-entry-nfpa-enb.css',
];
const HOME = new URL('./', self.location).href;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' })))),
  );
});
// 切り替えるのは、本人が「更新」を押したときか、開いている画面がなくなったとき
self.addEventListener('message', (e) => {
  if (e.data === 'go') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('physicalnote-app-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.origin !== self.location.origin) return;
  // 画面を開くとき（?demo などが付いていても）は、保存してある本体を返す。それ以外は URL が一致したものだけ
  const key = req.mode === 'navigate' && (u.origin + u.pathname === HOME || u.origin + u.pathname === HOME + 'index.html') ? HOME : u.href;
  e.respondWith(
    caches
      .open(CACHE)
      .then((c) => c.match(key))
      .then((hit) => hit || fetch(req)),
  );
});
