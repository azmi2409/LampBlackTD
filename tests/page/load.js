// The loading screen: how it fills up, what it waits for, and that nothing missing or slow can hold the game back.
const fs = require('fs'), path = require('path'), { JSDOM } = require('jsdom'), G = path.join(__dirname, '../..'), bad = [], sleep = ms => new Promise(r => setTimeout(r, ms));
const html = fs.readFileSync(G + '/index.html', 'utf8').replace('<script src="js/boot.js"></script>', ''), boot = fs.readFileSync(G + '/js/boot.js', 'utf8').replace('PATIENCE = 6000', 'PATIENCE = 300');
async function open({ lib = 'ok', code = 'ok', sound = 20, on = true, resumed = false, start = null }) {
  const dom = new JSDOM(html, { url: 'https://example.test/', runScripts: 'outside-only', pretendToBeVisual: true }), w = dom.window, d = w.document, seen = [], calls = { start: 0 };
  w.Sound = { FILES: { a: 1, b: 2 }, start() { calls.start++; }, bring: (k, note) => new Promise(ok => { if (sound == null) return; setTimeout(() => note(50, 100), sound / 2); setTimeout(ok, sound); }) };
  w.startLampblack = ready => { if (start) throw new Error(start); setTimeout(() => ready({ resumed, sound: on }), 20); };
  const add = d.head.append.bind(d.head); d.head.append = s => { if (s.tagName !== 'SCRIPT') return add(s); const f = /three/.test(s.src) ? lib : /world/.test(s.src) ? code : 'ok', no = f === 'no' || (f === 'second' && /jsdelivr/.test(s.src)); setTimeout(() => (no ? s.onerror : s.onload)(), 4); };
  const $ = i => d.getElementById(i); w.eval(boot); const t = setInterval(() => seen.push(+$('loadBar').getAttribute('aria-valuenow')), 5);
  return { w, d, $, seen, calls, ready: async ms => { const end = Date.now() + ms; while (Date.now() < end && $('enter').hidden && !$('load').classList.contains('gone')) await sleep(10); clearInterval(t); return !$('enter').hidden; } };
}
const ok = (n, v) => { console.log(v ? 'ok' : 'FAIL', n); if (!v) bad.push(n); };
(async () => {
  let p = await open({}); ok('covers the start page at first', p.$('enter').hidden && p.d.body.classList.contains('loading') && p.$('menu').hasAttribute('inert'));
  ok('ends on one button', await p.ready(3000)); ok('the bar only ever grows, in steps', p.seen.every((v, i) => !i || v >= p.seen[i - 1]) && new Set(p.seen).size > 5); ok('full at the end', p.$('loadBar').getAttribute('aria-valuenow') === '100'); ok('silent until the press', p.calls.start === 0);
  p.$('enter').click(); ok('the press starts the sound and opens the start page', p.calls.start > 0 && !p.d.body.classList.contains('loading') && p.$('load').classList.contains('gone') && !p.$('menu').inert); await sleep(800); ok('then it is out of the way', p.$('load').hidden);
  p = await open({}); await p.ready(3000); p.w.dispatchEvent(Object.assign(new p.w.Event('keydown'), { key: 'Enter' })); ok('Enter works too', p.calls.start === 1 && p.$('load').classList.contains('gone'));
  p = await open({ sound: null }); ok('sounds that never arrive do not block it', await p.ready(3000));
  p = await open({ sound: null, on: false }); const t = Date.now(); await p.ready(3000); ok('with sound off it does not wait for them', Date.now() - t < 280);
  p = await open({ lib: 'second' }); ok('second source for the 3D library', await p.ready(3000) && p.$('fail').hidden);
  for (const [n, o] of [['no 3D library', { lib: 'no' }], ['a missing game file', { code: 'no' }], ['no WebGL', { start: 'WebGL missing' }]]) { p = await open(o); p.w.console.error = () => {}; await p.ready(3000); ok(n + ' says so and offers another try', !p.$('fail').hidden && p.$('fail').textContent.length > 20 && p.$('enter').textContent === 'Try again' && p.$('loadBar').hidden); }
  p = await open({ resumed: true }); await p.ready(3000); ok('a match that carries on skips it', p.$('load').classList.contains('gone') && p.$('enter').hidden);
  console.log(bad.length ? 'FAIL ' + bad.join(', ') : 'loading screen ok'); process.exit(bad.length ? 1 : 0);
})();
