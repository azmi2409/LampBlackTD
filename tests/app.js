// Lampblack as an app: the icons and manifest are where the page says, and the service worker keeps whole versions only.
const fs = require('fs'), path = require('path'), vm = require('vm'), R = path.join(__dirname, '..'), bad = [], ok = (n, v) => { console.log(v ? 'ok' : 'FAIL', n); if (!v) bad.push(n); };
const read = f => fs.readFileSync(path.join(R, f)), html = read('index.html').toString(), png = f => { const b = read(f); return b.toString('latin1', 1, 4) === 'PNG' && b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); };
const links = [...html.matchAll(/(?:href|content)="(?:https:\/\/play\.lampblack\.web\.id\/)?(css\/app\/[^"]+)"/g)].map(m => m[1]), M = JSON.parse(read('css/app/manifest.json')), to = u => new URL(u, 'https://x.test/css/app/manifest.json').pathname;
ok('the page links ' + links.length + ' files, and all are there', links.length === 5 && links.every(f => fs.existsSync(path.join(R, f))));
ok('the manifest starts the game itself', to(M.start_url) === '/' && to(M.scope) === '/' && M.id === '/');
ok('its icons have the size they claim', M.icons.length === 4 && M.icons.every(i => png('css/app/' + i.src) === i.sizes) && ['any', 'maskable'].every(p => M.icons.some(i => (i.purpose || 'any') === p && i.sizes === '512x512')));
ok('touch icon', png('css/app/apple-touch-icon.png') === '180x180');
ok('no og:url, so a shared room link stays a room link', !html.includes('property="og:url"'));

// The worker, with stand-ins for the browser's cache and network.
const A = 'a'.repeat(40), B = 'b'.repeat(40), base = 'https://x.test/';
function world() {
  const stores = new Map(), on = {}, W = { rev: A, up: true, broken: null, asked: [] }, res = (body, status = 200) => ({ ok: status < 300, status, text: async () => body, clone() { return this; }, body });
  const caches = { keys: async () => [...stores.keys()], delete: async k => stores.delete(k), open: async k => { if (!stores.has(k)) stores.set(k, new Map()); const s = stores.get(k); return { match: async u => s.get(u.url || u), put: async (u, r) => { s.set(u.url || u, r); } }; } };
  const fetch = async q => { const u = q.url || q; W.asked.push(u); if (!W.up) throw new TypeError('offline'); if (u === W.broken) return res('', 404); if (u.startsWith(base + 'revision.txt')) return res(W.rev + '\n'); if (/googleapis/.test(u)) return res('src: url(https://fonts.gstatic.com/one.woff2)'); return res(`${u} ${W.rev[0]}`); };
  const self = { location: new URL(base + 'js/sw.js') }; vm.runInNewContext(read('js/sw.js').toString(), { self, caches, fetch, URL, Map, AbortSignal, TypeError, Response: class { constructor(b) { Object.assign(this, res(b)); } }, addEventListener: (k, f) => on[k] = f, skipWaiting() { }, clients: { claim() { } } });
  W.stores = stores; W.get = async (path, id, nav) => { let r; on.fetch({ request: { url: new URL(path, base).href, method: 'GET', mode: nav ? 'navigate' : 'no-cors' }, clientId: nav ? '' : id, resultingClientId: nav ? id : '', respondWith: p => r = p }); return r && (await r).body; };
  W.keep = async (rev, files) => { let p; on.message({ data: { k: 'keep', rev, files }, waitUntil: q => p = q }); await p; }; W.names = () => [...stores.keys()].join(); return W;
}
const files = ['js/sim.js', 'css/style.css', 'sounds/a.mp3'].map(f => base + f).concat('https://cdn.jsdelivr.net/npm/three.js', 'https://fonts.googleapis.com/css2', 'https://elsewhere.test/x.js');
(async () => {
  let w = world(); ok('before anything is kept, the server answers', await w.get('/', 'p1', true) === base + ' a'); await w.keep(A, files);
  const s = w.stores.get('lampblack-' + A); ok('keeps the page, the files, the library and the fonts, and nothing from elsewhere', s && [base, ...files.slice(0, 5), 'https://fonts.gstatic.com/one.woff2'].every(f => s.has(f)) && !s.has(files[5]));
  w.asked.length = 0; ok('same version: the page and its files come from the device', await w.get('/', 'p2', true) === base + ' a' && await w.get('/js/sim.js', 'p2') === base + 'js/sim.js a' && w.asked.length === 1);
  w.up = false; ok('offline: also with a room link', await w.get('/?room=ABCDE', 'p3', true) === base + ' a' && await w.get('/js/sim.js', 'p3') === base + 'js/sim.js a' && await w.get('/revision.txt?page', 'p3') === A);
  const auth = 'https://auth.lampblack.web.id/providers';
  ok('offline cache never answers OAuth returns or auth requests', await w.get('/?signin=return', 'auth', true) === undefined && await w.get('/index.html?signin=error', 'auth', true) === undefined && await w.get(auth, 'auth') === undefined);
  w.up = true; await w.keep(A, [auth, base + '?signin=return']);
  ok('sign-in stays outside the offline download', !w.asked.includes(auth) && !w.asked.includes(base + '?signin=return'));
  w.up = true; w.rev = B; ok('a new version: page and files come from the server', await w.get('/', 'p4', true) === base + ' b' && await w.get('/js/sim.js', 'p4') === base + 'js/sim.js b');
  w.up = false; ok('and it never falls back to an old file', await w.get('/js/sim.js', 'p4').then(() => false, () => true)); w.up = true;
  w.broken = base + 'js/sim.js'; await w.keep(B, files); ok('a half-finished download is dropped, the old version stays', w.names() === 'lampblack-' + A);
  w.broken = base + 'sounds/a.mp3'; await w.keep(B, files); ok('a missing sound does not matter, and the old version goes', w.names() === 'lampblack-' + B);
  await w.keep(A, files); ok('a version that is no longer live is not kept', w.names() === 'lampblack-' + B);
  ok('leaves other pages and other sites alone', await w.get('/landing/', 'p5', true) === undefined && await w.get('/landing/x.js', 'p5') === undefined && await w.get('/revision.txt', 'p4') === undefined);
  console.log(bad.length ? 'FAIL ' + bad.join(', ') : 'app ok'); process.exit(bad.length ? 1 : 0);
})();
