// Run npm start, a disposable match server on :8123 and auth dev on :3000 with test providers.
// No provider traffic. The test registers disposable guests, never captures a key or code.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const output = process.argv[2] || fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'lampblack-signin-'));
fs.mkdirSync(output, { recursive: true });
async function run(browser, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(90000);
  const errors = [], auth = [];
  let offline = false;
  page.on('pageerror', e => errors.push(e.name));
  await page.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.pathname.endsWith('/three@0.149.0/build/three.min.js')) return route.fulfill({ path: path.join(path.dirname(require.resolve('three')), 'three.min.js'), contentType: 'text/javascript' });
    if (u.hostname === 'fonts.googleapis.com') {
      const body = ['barlow:500','barlow:700','saira-stencil-one:400'].map(pair => {
        const [family, weight] = pair.split(':');
        const file = path.resolve(__dirname, `../landing/node_modules/@fontsource/${family}/files/${family}-latin-${weight}-normal.woff2`);
        return `@font-face{font-family:'${family.replaceAll('-', ' ')}';font-weight:${weight};src:url(data:font/woff2;base64,${fs.readFileSync(file).toString('base64')})}`;
      }).join('');
      return route.fulfill({ contentType: 'text/css', body });
    }
    if (u.origin === 'http://localhost:3000') { auth.push(u.pathname); if (offline) return route.abort(); }
    return u.hostname === 'localhost' ? route.continue() : route.abort();
  });
  const capture = async name => {
    await page.evaluate(() => document.fonts.ready);
    for (const box of await page.locator('#online :is(button,input)').all()) {
      const b = await box.boundingBox();
      assert(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= width + 1 && b.y + b.height <= height + 1 && b.height >= 44, `${name} ${await box.getAttribute('id')} control out of bounds: ${JSON.stringify(b)}`);
    }
    await page.screenshot({ path: path.join(output, `${name}-${width}x${height}.png`) });
  };
  const click = selector => page.locator(selector).click();
  const enter = async () => { await page.goto('http://localhost:8000', { waitUntil: 'domcontentloaded' }); await click('#enter'); await page.locator('#load').waitFor({ state: 'hidden' }); };
  await enter(); await click('#friends'); await click('#closeB'); assert.deepEqual(auth, []);
  await click('#play'); await page.locator('[data-service="google"]').waitFor();
  assert.deepEqual(await page.locator('.services button').allTextContents(), ['Continue with Google', 'Continue with X', 'Continue with GitHub']);
  await capture('sign-in');
  // Go as far as the provider redirect. Never send test credentials to Google.
  let provider;
  await page.route('http://localhost:3000/start', async route => {
    const redirect = await route.fetch({ maxRedirects: 0 });
    assert.equal(redirect.status(), 303);
    provider = new URL(redirect.headers().location);
    await route.fulfill({ status: 204 });
  });
  const stopped = page.waitForResponse('http://localhost:3000/start');
  await click('[data-service="google"]'); await stopped;
  assert.equal(provider.hostname, 'accounts.google.com');
  assert.equal(provider.searchParams.get('redirect_uri'), 'http://localhost:3000/api/auth/callback/google');
  assert.equal(provider.searchParams.get('scope'), 'openid');
  await enter(); await page.locator('#resumeB').waitFor();
  await click('#cancelSignInB'); assert.equal(await page.evaluate(() => sessionStorage.getItem('lampblack-signin') === null), true);
  await click('#guestB');
  await page.fill('#myName', 'Ember' + String(process.pid) + width); await click('#registerB'); await click('#credentialsDoneB');
  await click('#accountB'); await capture('account'); await click('#linkB');
  await page.locator('[data-service="github"]').waitFor(); await capture('link');
  assert.deepEqual(auth, ['/providers', '/redeem', '/providers', '/providers']);
  offline = true; await enter(); await click('#play'); await page.locator('#rankedB').waitFor();
  assert.equal(auth.length, 4, 'Existing key must work without auth');
  await click('#accountB'); await click('#linkB'); await page.locator('#retryB').waitFor(); await click('#accountB');
  await click('#deleteB'); await click('#deleteConfirmB'); await page.locator('#retryB').waitFor();
  await click('#guestB'); await page.locator('#myName').waitFor(); assert.deepEqual(errors, []);
  await page.close();
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try { await run(browser, 390, 844); await run(browser, 1440, 900); console.log('Sign-in screens, device reload and outage passed:', output); }
  finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
