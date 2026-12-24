// テスト用の疑似 Google（Sheets API v4 / Drive API v3 の、アプリが使う部分だけ）。
// 実際のGoogleには一切つながない。値はメモリの中だけに持つ。
'use strict';
const clone = o => JSON.parse(JSON.stringify(o));
const serial = (y, m, d) => Date.UTC(y, m - 1, d) / 86400000 + 25569;
const colNum = s => [...s].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0);

class FakeGoogle {
  constructor() { this.files = new Map(); this.log = []; this.n = 0; this.fail = []; this.delay = 0; this.token = 'fake-token'; }
  // 次に条件へ合う通信を失敗させる。mode: 'status'（適用せずエラー）/'lost'（適用したが応答が届かない）/'abort'（届かない）
  failNext(match, mode, status) { this.fail.push({ match, mode, status: status || 500 }); }
  id() { this.n++; return ('FAKEFILE' + String(this.n).padStart(4, '0')).padEnd(44, 'x'); }
  cell(v, user) {
    if (v === '' || v == null) return null;
    if (typeof v === 'boolean') return { v: { boolValue: v } };
    if (typeof v === 'number') return { v: { numberValue: v } };
    if (user) {
      if (v.startsWith('=')) return { v: { formulaValue: v } };
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
      if (m) return { v: { numberValue: serial(+m[1], +m[2], +m[3]) }, f: { type: 'DATE', pattern: 'yyyy-mm-dd' } };
    }
    return { v: { stringValue: v } };
  }
  addFile(name, sheets, extra) {
    const id = (extra && extra.id) || this.id();
    const f = { id, name, trashed: false, created: Date.now() + this.n, appProperties: (extra && extra.appProperties) || {}, mine: true, sheets: [] };
    sheets.forEach((s, i) => f.sheets.push({ sheetId: s.sheetId != null ? s.sheetId : 1000 + i, title: s.title, cols: s.cols || 26, rowCount: s.rowCount || 1000, rows: (s.rows || []).map(r => r.map(v => this.cell(v, true))) }));
    this.files.set(id, f); return id;
  }
  // テンプレートと同じ形の記録シートを作る
  addNote(name, tpl, extra) { return this.addFile(name, tpl.map(t => ({ title: t.title, rows: t.rows, cols: Math.max(26, (t.rows[0] || []).length) })), extra); }
  tab(id, title) { return this.files.get(id).sheets.find(s => s.title === title); }
  // 読みやすい値（日付は yyyy-mm-dd、日時は yyyy-mm-dd hh:mm:ss）
  plain(c) {
    if (!c || !c.v) return '';
    const v = c.v;
    if ('numberValue' in v) {
      if (c.f) { const iso = new Date(Math.round((v.numberValue - 25569) * 86400) * 1000).toISOString(); return c.f.type === 'DATE' ? iso.slice(0, 10) : c.f.type === 'DATE_TIME' ? iso.slice(0, 10) + ' ' + iso.slice(11, 19) : v.numberValue; }
      return v.numberValue;
    }
    if ('formulaValue' in v) return '';
    return 'stringValue' in v ? v.stringValue : v.boolValue;
  }
  values(id, title) { return this.tab(id, title).rows.map(r => r.map(c => this.plain(c))); }
  trim(t) { while (t.rows.length && !(t.rows[t.rows.length - 1] || []).some(c => c && c.v)) t.rows.pop(); }
  range(f, a1) {
    const m = /^'?([^'!]+)'?!([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/.exec(a1); if (!m) return null;
    const t = f.sheets.find(s => s.title === m[1]); if (!t) return null;
    const r0 = m[3] ? +m[3] - 1 : 0, c0 = colNum(m[2]) - 1, c1 = m[4] ? colNum(m[4]) - 1 : c0;
    const r1 = m[4] ? (m[5] ? +m[5] - 1 : 1e9) : r0;
    return { t, r0, r1, c0, c1 };
  }
  cellIn(c) { const o = {}; const v = c && c.userEnteredValue; if (v && Object.keys(v).length) o.v = clone(v); const nf = c && c.userEnteredFormat && c.userEnteredFormat.numberFormat; if (nf) o.f = clone(nf); return o.v ? o : null; }
  apply(f, reqs) {
    const work = clone(f.sheets), S = id => { const s = work.find(x => x.sheetId === id); if (!s) throw 400; return s; }, replies = [];
    for (const q of reqs) {
      const k = Object.keys(q)[0], a = q[k]; let rep = {};
      if (k === 'appendCells') { const s = S(a.sheetId); this.trim(s); a.rows.forEach(r => s.rows.push((r.values || []).map(c => this.cellIn(c)))); s.rowCount = Math.max(s.rowCount, s.rows.length); }
      else if (k === 'updateCells') { const s = S(a.range.sheetId), g = a.range; if (!a.rows) for (let y = g.startRowIndex; y < g.endRowIndex; y++) for (let x = g.startColumnIndex; x < g.endColumnIndex; x++) if (s.rows[y] && s.rows[y][x]) s.rows[y][x] = null; if (!a.rows) this.trim(s); (a.rows || []).forEach((r, i) => { const y = g.startRowIndex + i; while (s.rows.length <= y) s.rows.push([]); r.values.forEach((c, j) => { s.rows[y][g.startColumnIndex + j] = this.cellIn(c); }); for (let j = 0; j < s.rows[y].length; j++) if (s.rows[y][j] === undefined) s.rows[y][j] = null; }); }
      else if (k === 'deleteDimension') { const s = S(a.range.sheetId); s.rows.splice(a.range.startIndex, a.range.endIndex - a.range.startIndex); }
      else if (k === 'addSheet') { if (work.some(s => s.title === a.properties.title || s.sheetId === a.properties.sheetId)) throw 400; const sheetId = a.properties.sheetId != null ? a.properties.sheetId : 5000 + work.length; work.push({ sheetId, title: a.properties.title, cols: 26, rowCount: 1000, rows: [] }); rep = { addSheet: { properties: { sheetId, title: a.properties.title } } }; }
      else if (k === 'deleteSheet') { S(a.sheetId); work.splice(work.findIndex(s => s.sheetId === a.sheetId), 1); }
      else if (k === 'appendDimension') S(a.sheetId).rowCount += a.length;
      else if (k !== 'repeatCell' && k !== 'copyPaste') throw 400;
      replies.push(rep);
    }
    f.sheets = work; return { replies };
  }
  handle(method, url, body) {
    const u = new URL(url), p = decodeURIComponent(u.pathname); let m;
    if (u.hostname === 'oauth2.googleapis.com') return [200, {}];
    if (u.hostname === 'www.googleapis.com') {
      if (p === '/drive/v3/about') return [200, { user: { displayName: 'テスト', emailAddress: 'test-user@example.com' } }];
      if ((m = /^\/drive\/v3\/files\/([^/]+)\/copy$/.exec(p)) && method === 'POST') { const f = this.files.get(m[1]); if (!f) return [404, {}]; const id = this.id(); const c = clone(f); Object.assign(c, { id, name: body.name, appProperties: body.appProperties || {}, created: Date.now() + this.n }); this.files.set(id, c); return [200, { id }]; }
      if (p === '/drive/v3/files') { const q = u.searchParams.get('q') || ''; let l = [...this.files.values()].filter(f => f.mine && !f.trashed); const nm = /name='([^']+)'/.exec(q), kd = /value='([^']+)'/.exec(q); if (nm) l = l.filter(f => f.name === nm[1]); if (kd) l = l.filter(f => f.appProperties.pnKind === kd[1]); l.sort((a, b) => /desc/.test(u.searchParams.get('orderBy') || '') ? b.created - a.created : a.created - b.created); return [200, { files: l.slice(0, +u.searchParams.get('pageSize') || 100).map(f => ({ id: f.id, name: f.name, appProperties: f.appProperties })) }]; }
      return [404, {}];
    }
    if (p === '/v4/spreadsheets' && method === 'POST') { const id = this.addFile(body.properties.title, body.sheets.map((s, i) => ({ title: s.properties.title, sheetId: 1000 + i }))); return [200, { spreadsheetId: id, sheets: this.files.get(id).sheets.map(s => ({ properties: { sheetId: s.sheetId, title: s.title } })) }]; }
    m = /^\/v4\/spreadsheets\/([A-Za-z0-9_-]+)(.*)$/.exec(p); if (!m) return [404, {}];
    const f = this.files.get(m[1]); if (!f || f.trashed || !f.mine) return [404, {}];
    const rest = m[2];
    if (rest === ':batchUpdate') { try { return [200, this.apply(f, body.requests)]; } catch (e) { return [typeof e === 'number' ? e : 500, {}]; } }
    if (rest === '/values:batchGet') {
      const out = []; for (const a1 of u.searchParams.getAll('ranges')) { const g = this.range(f, a1); if (!g) return [400, {}]; const vs = g.t.rows.slice(g.r0, g.r1 + 1).map(r => { const x = r.slice(g.c0, g.c1 + 1).map(c => this.plain(c)); while (x.length && x[x.length - 1] === '') x.pop(); return x; }); while (vs.length && !vs[vs.length - 1].length) vs.pop(); out.push(vs.length ? { range: a1, values: vs } : { range: a1 }); }
      return [200, { valueRanges: out }];
    }
    if (rest === '/values:batchUpdate') { const user = body.valueInputOption === 'USER_ENTERED'; body.data.forEach(d => { const g = this.range(f, d.range); d.values.forEach((r, i) => { const y = g.r0 + i; while (g.t.rows.length <= y) g.t.rows.push([]); r.forEach((v, j) => { g.t.rows[y][g.c0 + j] = this.cell(v, user); }); }); }); return [200, {}]; }
    if (rest === '/values:batchClear') { for (const a1 of body.ranges) { const g = this.range(f, a1); if (!g) return [400, {}]; g.t.rows.splice(g.r0, g.r1 - g.r0 + 1); } return [200, {}]; }
    if ((m = /^\/values\/(.+):append$/.exec(rest))) { const g = this.range(f, m[1]); this.trim(g.t); body.values.forEach(r => g.t.rows.push(r.map(v => this.cell(v, false)))); return [200, {}]; }
    if (rest === '' && method === 'GET') {
      const rs = u.searchParams.getAll('ranges'), sh = [];
      const prop = s => ({ sheetId: s.sheetId, title: s.title, gridProperties: { columnCount: s.cols, rowCount: s.rowCount } });
      if (!rs.length) f.sheets.forEach(s => sh.push({ properties: prop(s) }));
      for (const a1 of rs) { const g = this.range(f, a1); if (!g) return [400, {}]; let e = sh.find(x => x.properties.sheetId === g.t.sheetId); if (!e) sh.push(e = { properties: prop(g.t), data: [] }); const d = { rowData: g.t.rows.slice(g.r0, g.r1 + 1).map(r => ({ values: r.slice(g.c0, g.c1 + 1).map(c => c && c.v ? Object.assign({ userEnteredValue: clone(c.v) }, c.f ? { userEnteredFormat: { numberFormat: clone(c.f) } } : {}) : {}) })) }; if (g.r0) d.startRow = g.r0; if (g.c0) d.startColumn = g.c0; e.data.push(d); }
      return [200, { properties: { title: f.name }, sheets: sh }];
    }
    return [404, {}];
  }
  // Playwright の context へつなぐ
  async attach(context) {
    const H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json' };
    await context.route(/^https:\/\/((sheets|www|oauth2)\.googleapis\.com)\//, async route => {
      const r = route.request(), method = r.method(), url = r.url();
      if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: H });
      let body = null; try { body = JSON.parse(r.postData() || 'null'); } catch (_) { }
      this.log.push({ method, url: decodeURIComponent(url), body });
      if (this.delay) await new Promise(z => setTimeout(z, this.delay));
      if (!/oauth2/.test(url) && r.headers().authorization !== 'Bearer ' + this.token) return route.fulfill({ status: 401, headers: H, body: '{}' });
      const i = this.fail.findIndex(x => x.match(method, url, body));
      const fl = i >= 0 ? this.fail.splice(i, 1)[0] : null;
      if (fl && fl.mode === 'status') return route.fulfill({ status: fl.status, headers: H, body: '{}' });
      if (fl && fl.mode === 'abort') return route.abort('failed');
      const [st, o] = this.handle(method, url, body);
      if (fl && fl.mode === 'lost') return route.abort('failed');
      return route.fulfill({ status: st, headers: H, body: JSON.stringify(o) });
    });
    await context.route(/^https:\/\/(accounts\.google\.com|muse\.ai|script\.google\.com)\//, route => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>外部の画面（テスト）</title>' }));
  }
  writes() { return this.log.filter(x => x.method !== 'GET'); }
}
module.exports = { FakeGoogle, serial };
