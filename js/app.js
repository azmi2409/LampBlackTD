/* Lampblack as an app on your device: it notices a new version and changes to it between matches (never during one), has the game kept for offline (js/sw.js), and offers to install it.
   Everything here is extra. Without a revision.txt, as on your own computer, only the install line is left. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id), body = document.body.classList, get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };

  /* ---- a new version ---- */
  const EVERY = 5 * 60000, UPDATED = 'lampblack-updated', archive = new URLSearchParams(location.search).has('dailyRules'); let mine = '', stale = false;
  const ask = async (page = '') => { try { const r = await fetch('revision.txt' + page, { cache: 'no-store' }), t = r.ok ? (await r.text()).trim() : ''; return /^[0-9a-f]{40}$/.test(t) ? t : ''; } catch (e) { return ''; } };
  // Only the start page and the loading screen may reload. A match, the tutorial, a room, a search and an open sheet all hide the start page or cover it.
  const idle = () => {
    try { if (JSON.parse(sessionStorage.getItem('lampblack-seat'))?.mode === 'daily') return false; } catch (e) { }
    return !archive && !$('menu').hidden && $('guide').hidden && body.contains('menu') && (!body.contains('loading') || body.contains('lit'));
  };
  const update = to => { try { sessionStorage.setItem(UPDATED, 1); } catch (e) { } if (to) location.replace(to); else location.reload(); };
  const fresh = document.createElement('p'); fresh.id = 'fresh'; fresh.hidden = true; fresh.innerHTML = '<span>A new version is out.</span><button id="freshB">Update</button>';
  $('menu').querySelector('.acts').prepend(fresh);
  async function check(back) {
    if (!mine) return; if (!stale) { const now = await ask(); stale = !!now && now !== mine; }
    fresh.hidden = !stale || archive; if (stale && back && idle()) update();
  }
  // Whoever is about to look for other players gets the new version first, because different versions can't share a match.
  document.addEventListener('click', e => {
    const b = (stale || archive) && e.target.closest && e.target.closest('#freshB, #play, #friends, #queueB, #makeB, #joinB'); if (!b) return; e.preventDefault(); e.stopImmediatePropagation();
    const code = b.id === 'joinB' ? $('roomCode').value.replace(/[^A-Za-z0-9]/g, '') : ''; update(code ? location.pathname + '?room=' + code : archive ? location.pathname : '');
  }, true);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(true); }); addEventListener('online', () => check()); setInterval(() => { if (!document.hidden) check(); }, EVERY);
  try { if (sessionStorage.getItem(UPDATED)) { sessionStorage.removeItem(UPDATED); document.querySelector('#load .subtitle').textContent = 'Now up to date'; } } catch (e) { }

  /* ---- kept for offline, once the game is up and the later sounds have had time to arrive ---- */
  async function keep() {
    const reg = await navigator.serviceWorker.register('js/sw.js', { scope: './', updateViaCache: 'none' }); // refused until the server allows it the whole site
    await navigator.serviceWorker.ready; while (!window.Lampblack || body.contains('loading')) await new Promise(ok => setTimeout(ok, 1000)); await new Promise(ok => setTimeout(ok, 15000));
    const files = new Set(performance.getEntriesByType('resource').map(r => r.name.split('#')[0])); for (const f of [...Object.values(Sound.FILES), ...Object.values(Sound.LATER)]) files.add(new URL(f, location.href).href);
    reg.active.postMessage({ k: 'keep', rev: mine, files: [...files] });
  }
  if (!archive) ask('?page').then(r => { mine = r; if (mine && 'serviceWorker' in navigator) keep().catch(() => { }); });

  /* ---- a line about installing: from the second visit, in the place of the start page's story, until it is closed or done ---- */
  const VISITS = 'lampblack-visits', CLOSED = 'lampblack-install-closed', visits = (+get(VISITS) || 0) + 1; set(VISITS, visits);
  if (visits < 2 || get(CLOSED)) return; // an installed game needs no check of its own: it gets neither offer below, and a Mac window in full screen would look like one
  const row = document.createElement('p'); row.id = 'install'; row.className = 'lead'; const story = $('menu').querySelector('.lead'); story.before(row);
  const showing = v => { row.hidden = !v; story.hidden = v; }; showing(false);
  const offer = (say, button = '') => { row.innerHTML = `<span>${say}</span>${button}<button id="installX" aria-label="Hide this">✕</button>`; showing(true); $('installX').onclick = () => { set(CLOSED, 1); showing(false); }; };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer('Lampblack can open like an app, full screen.', '<button id="installB">Install</button>'); $('installB').onclick = () => { showing(false); e.prompt(); }; });
  addEventListener('appinstalled', () => showing(false));
  // iPhones and iPads have no such prompt, and an app there starts with its own empty storage.
  if (navigator.standalone === false) offer('For full screen, open Share and choose <b>Add to Home Screen</b>.' + (get('lampblack-account') ? ' Use a linked sign-in or your recovery code there.' : ''));
})();
