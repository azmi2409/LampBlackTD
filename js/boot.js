/* Lampblack: loads three.js (with a second source), then the game files in order. */
{
  const load = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error(src)); document.head.append(s); });
  const lib = 'three@0.149.0/build/three.min.js';
  const fail = why => { const f = document.getElementById('fail'), b = document.getElementById('play'); f.hidden = false; f.textContent = why; b.textContent = 'Try again'; b.disabled = false; b.onclick = () => location.reload(); };
  (async () => {
    try { await load('https://cdn.jsdelivr.net/npm/' + lib); } catch (e) { try { await load('https://unpkg.com/' + lib); } catch (e2) { return fail('The 3D library did not load. Check your connection.'); } }
    try { for (const f of ['sim', 'ai', 'info', 'audio', 'surface', 'light', 'models', 'world', 'view', 'game']) await load('js/' + f + '.js'); } catch (e) { return fail('Part of the game did not load. Check your connection.'); }
    try { window.startLampblack(); } catch (e) { console.error(e); fail(/webgl/i.test(e && e.message) ? 'This browser could not start 3D graphics (WebGL).' : 'The game could not start in this browser.'); }
  })();
}
