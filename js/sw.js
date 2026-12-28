/* Lampblack's service worker: keeps one complete, published version of the game on the device, so an installed game also opens (and teaches its tutorial) offline.
   It never mixes versions. Every page load first asks revision.txt which version is live. Same as the kept one: the whole page comes from here. Another one:
   the whole page comes from the server, and js/app.js then has that version kept instead. No answer: the kept one.
   It lives in js/ because only index.html, js, css and sounds are published, so the server has to allow it the whole site: see server/deploy/Caddyfile. Until then browsers refuse it, and the game works without. */
'use strict';
const ROOT = new URL('../', self.location), NAME = 'lampblack-', DONE = new URL('kept', ROOT).href, PATIENCE = 4000;
const HOSTS = ['https://cdn.jsdelivr.net', 'https://unpkg.com', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
const pages = new Map(); // which version each open page came from: a revision, or 'live' for the server
const at = path => new URL(path, ROOT).href, own = u => ['js/', 'css/', 'sounds/'].some(d => u.href.startsWith(at(d))) && u.href !== self.location.href, ours = u => own(u) || HOSTS.includes(u.origin);
const mark = (id, v) => { pages.set(id, v); if (pages.size > 30) pages.delete(pages.keys().next().value); };

// The live revision. '' when the server answers with something else, undefined when it doesn't answer.
async function live() {
  try { const r = await fetch(at('revision.txt'), { cache: 'no-store', signal: AbortSignal.timeout(PATIENCE) }); if (r.status >= 500) return; const t = r.ok ? (await r.text()).trim() : ''; return /^[0-9a-f]{40}$/.test(t) ? t : ''; } catch (e) { }
}
async function kept() { for (const k of await caches.keys()) if (k.startsWith(NAME)) { const files = await caches.open(k); if (await files.match(DONE)) return { rev: k.slice(NAME.length), get: u => files.match(u, { ignoreVary: true }) }; } }

async function page(e) {
  const have = await kept(), now = have && await live(), copy = have && (now === undefined || now === have.rev) && await have.get(ROOT.href);
  mark(e.resultingClientId, copy ? have.rev : 'live'); return copy || fetch(e.request);
}
async function file(e) {
  const from = pages.get(e.clientId), have = from !== 'live' && await kept(), copy = have && await have.get(e.request.url);
  if (copy && from === have.rev) return copy;
  try { return await fetch(e.request); } catch (why) { if (copy) return copy; throw why; }
}
// What js/app.js asks once: which version am I?
async function revision(e) { const from = pages.get(e.clientId), have = await kept(); if (from && from !== 'live') return new Response(from); const now = await live(); return new Response(now === undefined && have ? have.rev : now || ''); }

addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.searchParams.has('signin') || u.origin === ROOT.origin && u.pathname.startsWith('/rules/')) return;
  if (e.request.mode === 'navigate') { if (u.origin + u.pathname === ROOT.href || u.origin + u.pathname === at('index.html')) e.respondWith(page(e)); }
  else if (u.href === at('revision.txt?page')) e.respondWith(revision(e));
  // Daily data is live WebSocket traffic. Archived rules are immutable URLs and never use the kept game's files.
  else if (ours(u)) e.respondWith(file(e));
});

let busy = false;
async function keep(rev, list) {
  const have = await kept(); if (busy || (have && have.rev === rev) || await live() !== rev) return; busy = true;
  try {
    await caches.delete(NAME + rev); const files = await caches.open(NAME + rev);
    const save = async u => {
      const home = u.startsWith(ROOT.href), optional = u.startsWith(at('sounds/')) || u.startsWith(HOSTS[2]) || u.startsWith(HOSTS[3]); // the game also runs without these
      try {
        const r = await fetch(u, { mode: 'cors', cache: home ? 'no-cache' : 'default' }); if (!r.ok) throw new Error(u);
        if (u.startsWith(HOSTS[2])) await Promise.all([...(await r.clone().text()).matchAll(/url\(([^)]+)\)/g)].map(m => save(m[1]))); // browsers don't list the fonts a style sheet from elsewhere brings in
        await files.put(u, r);
      } catch (why) { if (!optional) throw why; }
    };
    await Promise.all([ROOT.href, ...list.filter(u => ours(new URL(u)))].map(save));
    if (await live() !== rev) throw new Error('a newer version came out meanwhile');
    await files.put(DONE, new Response(rev)); for (const k of await caches.keys()) if (k.startsWith(NAME) && k !== NAME + rev) await caches.delete(k);
  } catch (why) { await caches.delete(NAME + rev); } finally { busy = false; }
}
addEventListener('message', e => { if (e.data && e.data.k === 'keep') e.waitUntil(keep(e.data.rev, e.data.files)); });
addEventListener('install', () => skipWaiting()); addEventListener('activate', e => e.waitUntil(clients.claim()));
