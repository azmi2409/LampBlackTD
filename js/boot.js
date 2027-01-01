/* Lampblack: loads three.js (with a second source), the game files in order and the sounds, shows how far along that is, then waits for one press.
   That press is also what lets a browser play sound, so the start page opens with it on. Missing or slow sounds never hold the game back. */
{
  const $ = id => document.getElementById(id), body = document.body.classList, share = { lib: 25, code: 25, sound: 35, game: 15 }, done = { lib: 0, code: 0, sound: 0, game: 0 };
  const PATIENCE = 6000; // once the game is ready, how long the screen waits for sounds still on their way
  const requested = new URLSearchParams(location.search).get('dailyRules'), archive = /^[a-z0-9]{1,16}$/.test(requested || '') ? requested : '';
  let shown = 0, dead = false;
  const step = (part, v, say) => {
    done[part] = Math.max(done[part], Math.min(1, v)); let p = 0; for (const k in share) p += share[k] * done[k]; p = shown = Math.max(shown, Math.floor(p));
    $('load').style.setProperty('--p', p / 100); $('loadBar').setAttribute('aria-valuenow', p); if (say) $('loadSay').textContent = say;
  };
  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error(src)); document.head.append(s); });
  const wait = ms => new Promise(ok => setTimeout(ok, ms)), painted = () => Promise.race([new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(ok))), wait(120)]);
  const lib = 'three@0.149.0/build/three.min.js';
  const fail = why => { dead = true; $('loadBar').hidden = true; $('loadSay').hidden = true; $('fail').hidden = false; $('fail').textContent = why; $('enter').hidden = false; $('enter').textContent = 'Try again'; $('enter').onclick = () => location.reload(); $('currentRules').hidden = !archive; };
  const leave = () => { if (!body.contains('loading')) return; body.remove('loading', 'lit'); $('load').classList.add('gone'); $('menu').inert = false; removeEventListener('keydown', key); setTimeout(() => { $('load').hidden = true; }, 750); };
  const enter = () => { Sound.start(); leave(); };
  const key = e => { if ((e.key === 'Enter' || e.key === ' ') && !(e.target.closest && e.target.closest('button'))) { e.preventDefault(); enter(); } };
  // Both sound files, side by side. A file that is missing simply counts as done.
  const sounds = () => { const part = {}, keys = Object.keys(Sound.FILES), tell = () => step('sound', keys.reduce((n, k) => n + (part[k] || 0), 0) / keys.length); return Promise.all(keys.map(k => Sound.bring(k, (got, of) => { part[k] = 0.95 * got / of; tell(); }).then(() => { part[k] = 1; tell(); }))); };
  (async () => {
    let heard; step('lib', 0.1, 'Fetching the 3D engine');
    try { await load('https://cdn.jsdelivr.net/npm/' + lib); } catch (e) { try { await load('https://unpkg.com/' + lib); } catch (e2) { return fail('The 3D library did not load. Check your connection.'); } }
    step('lib', 1, 'Building the city'); const files = ['audio', 'sim', 'ai', 'match', 'daily', 'net', 'info', 'best', 'surface', 'light', 'sculpt', 'models', 'robots', 'figures', 'fighters', 'world', 'wet', 'reel', 'view', 'game', 'online'];
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        await load((archive && ['sim', 'ai', 'match'].includes(file) ? `/rules/${archive}/` : 'js/') + file + '.js');
        if (file === 'sculpt' && window.SculptReady) await window.SculptReady;
        if (!i) heard = sounds();
        if (archive && file === 'match' && window.Match.VERSION !== archive) throw new Error('Daily rules version mismatch');
        step('code', (i + 1) / files.length);
      }
    } catch (e) { return fail(archive ? 'The rules for this daily run could not load. Reconnect and try again.' : 'Part of the game did not load. Check your connection.'); }
    step('game', 0.1, 'Sculpting the fighters'); await painted();
    if (window.SculptPreload) await window.SculptPreload(p => step('game', 0.1 + 0.75 * p));
    step('game', 0.85, 'Waking the fighters'); await painted();
    let state; try { state = await new Promise(ok => window.startLampblack(ok)); } catch (e) { console.error(e); return fail(/webgl/i.test(e && e.message) ? 'This browser could not start 3D graphics (WebGL).' : 'The game could not start in this browser.'); }
    step('game', 1, 'Tuning the sounds'); if (state.sound) await Promise.race([heard, wait(PATIENCE)]);
    if (dead) return; step('sound', 1); $('loadBar').hidden = true; $('loadSay').hidden = true; $('enter').hidden = false; body.add('lit'); $('load').onclick = enter; addEventListener('keydown', key);
  })();
}
