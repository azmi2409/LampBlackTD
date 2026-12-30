/* How a match went, wave by wave, and your best one so far. It only watches the match, so nothing here can change who wins.
   The best run is kept in this browser, one for each length. */
(function remember(root) {
  'use strict';
  const KEY = 'lampblack-best', num = n => n.toLocaleString('en-US');
  const read = () => { try { return JSON.parse(root.localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  let line = [], bites = {}, waves = 0, old = null, swarm = 0;

  // line[w]: both lamps after wave w, and then at the start of each swarm. A page that joined late has holes, and they are left out.
  function start(S) { line = []; bites = {}; swarm = 0; waves = S.waves; old = read()[waves] || null; if (S.wave === 1 && S.phase === 'build') line[0] = [S.teams[0].core, S.teams[1].core]; }
  function wave(S) { line[S.sudden ? S.waves : S.wave - 1] = [S.teams[0].core, S.teams[1].core]; }
  function watch(S) { if (S.sudden && S.phase === 'battle' && S.swarm !== swarm) { swarm = S.swarm; if (swarm > 1) line[waves + swarm - 1] = [S.teams[0].core, S.teams[1].core]; } }
  function bite(S, e) { if (!e.team) { const k = S.sudden ? 'sudden' : S.wave; bites[k] = (bites[k] || 0) + e.n; } }
  const ghost = S => { const at = old && old.line && old.line[S.sudden ? S.waves + Math.max(0, S.swarm - 1) : S.phase === 'build' ? S.wave - 1 : S.wave]; return at ? at[0] : null; };

  // Wins come before draws, draws before losses. Among wins the brighter lamp counts, among losses the darker rival lamp.
  const rank = q => q.win === 0 ? 1e6 + q.us : q.win < 0 ? 5e5 : 4e5 - q.them;
  const words = q => q.win === 0 ? `won with ${num(q.us)} left` : q.win < 0 ? 'a draw' : `lost with ${num(q.them)} left on theirs`;
  function done(S) {
    const [a, b] = S.teams, now = { win: S.result.win, us: a.core, them: b.core, swarm: S.swarm, wave: S.wave, line: line.map(q => q || null) };
    const before = old, better = !before || rank(now) > rank(before);
    if (better) try { root.localStorage.setItem(KEY, JSON.stringify({ ...read(), [waves]: now })); } catch (e) { }
    const costly = Object.entries(bites).sort((x, y) => y[1] - x[1])[0];
    return { now, before, better, costly: costly && { wave: costly[0], n: Math.min(costly[1], a.max) }, max: a.max };
  }

  function chart(q, best, max) {
    const W = 320, H = 76, end = Math.max(waves + 1, q.line.length, best && best.line ? best.line.length : 0), x = i => (i / end * (W - 12) + 6).toFixed(1), y = v => (H - 6 - v / max * (H - 12)).toFixed(1);
    const path = (rows, i, last) => { const pts = rows.map((r, w) => r && [x(w), y(r[i])]).filter(Boolean); pts.push([x(rows.length), y(last)]); return pts.length > 1 ? 'M' + pts.map(p => p.join(' ')).join('L') : ''; };
    const dot = (v, c) => `<circle cx="${x(q.line.length)}" cy="${y(v)}" r="4" fill="${c}"/>`;
    return `<svg class="run" viewBox="0 0 ${W} ${H}" role="img" aria-label="Both lamps, wave by wave"><path d="M6 ${H - 6}H${W - 6}" stroke="var(--line)"/>
      ${best && best.line ? `<path d="${path(best.line, 0, best.us)}" fill="none" stroke="var(--soft)" stroke-width="1.5" stroke-dasharray="3 4" opacity=".7"/>` : ''}
      <path d="${path(q.line, 1, q.them)}" fill="none" stroke="var(--blue)" stroke-width="2.5" stroke-linejoin="round"/><path d="${path(q.line, 0, q.us)}" fill="none" stroke="var(--us)" stroke-width="2.5" stroke-linejoin="round"/>${dot(q.them, 'var(--blue)')}${dot(q.us, 'var(--us)')}</svg>`;
  }
  // The part of the result sheet that says how close it was.
  function card(S, how) {
    const r = done(S), { now, before, better, costly, max } = r, gap = Math.abs(now.us - now.them), side = (n, name, cls) => `<div class="lampline ${cls}"><span>${name}</span><b>${num(n)}</b><i><u style="width:${n / max * 100}%"></u></i></div>`;
    const close = now.win < 0 ? 'Nothing between you.' : gap <= max * 0.05 ? 'As close as it gets: ' + num(gap) + ' between you.' : gap <= max * 0.2 ? 'A close one: ' + num(gap) + ' between you.' : num(gap) + ' between you.';
    const best = !before ? 'Your first finished match of this length. This is the one to beat.' : better ? `Your best so far. The dashed line is the one before: ${words(before)}.` : `Your best, the dashed line: ${words(before)}.`;
    return `<div class="how"><p class="gap">${close}</p>${side(now.us, 'Your lamp', 'us')}${side(now.them, 'Rival lamp', 'them')}${how ? `<p class="rule">${how}</p>` : ''}${chart(now, before, max)}
      <p class="best${better && before ? ' new' : ''}">${best}</p>${costly ? `<p class="rule">${costly.wave === 'sudden' ? 'Sudden death' : 'Wave ' + costly.wave} cost your lamp the most: ${num(costly.n)}.</p>` : '<p class="rule">Your lamp was never hit.</p>'}</div>`;
  }
  root.Best = { start, wave, watch, bite, ghost, card, done, rank };
  if (typeof module !== 'undefined') module.exports = root.Best;
})(typeof globalThis !== 'undefined' ? globalThis : this);
