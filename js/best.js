/* How a match went, wave by wave, and your best one so far. It only watches the match, so nothing here can change who wins.
   The best run is kept in this browser, one for each length. */
(function remember(root) {
  'use strict';
  const KEY = 'lampblack-best', num = n => n.toLocaleString('en-US');
  const read = () => { try { return JSON.parse(root.localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
  const Sim = root.Sim || (typeof require !== 'undefined' ? require('./sim.js') : null), Info = root.Info || (typeof require !== 'undefined' ? require('./info.js') : null);
  let line = [], bites = [], waves = 0, old = null, swarm = 0;

  // line[w]: both lamps after wave w, and then at the start of each swarm. A page that joined late has holes, and they are left out.
  function start(S) { line = []; bites = []; swarm = 0; waves = S.waves; old = read()[waves] || null; if (S.wave === 1 && S.phase === 'build') line[0] = [S.teams[0].core, S.teams[1].core]; }
  function wave(S) { line[S.sudden ? S.waves : S.wave - 1] = [S.teams[0].core, S.teams[1].core]; }
  function watch(S) { if (S.sudden && S.phase === 'battle' && S.swarm !== swarm) { swarm = S.swarm; if (swarm > 1) line[waves + swarm - 1] = [S.teams[0].core, S.teams[1].core]; } }
  // Everything that reached your lamp: when, over whose roof, and what it was.
  function bite(S, e) { if (!e.team) bites.push({ wave: S.sudden ? 0 : S.wave, swarm: S.sudden ? S.swarm || 1 : 0, lane: e.lane || 0, type: e.type, n: e.n }); }
  const most = (list, key) => { const sum = {}; for (const b of list) sum[b[key]] = (sum[b[key]] || 0) + b.n; const top = Object.entries(sum).sort((x, y) => y[1] - x[1])[0]; return top && { key: top[0], n: top[1] }; };
  const robot = type => (Sim.FOES[type] || Sim.RAIDERS[type] || { name: 'Robots' }).name;
  // Where the lamp went, in a few lines you can act on: the roof, the wave, the robot, and what helps against it.
  function why(S) {
    if (!bites.length) return ['<b>Nothing reached your lamp.</b>'];
    const all = bites.reduce((n, b) => n + b.n, 0), out = [], ally = S.players[1].name, mine = bites.filter(b => b.lane === 0).reduce((n, b) => n + b.n, 0), part = Math.round(mine / all * 100), whose = b => b === '0' ? 'your roof' : ally + "'s roof";
    out.push(part >= 45 && part <= 55 ? `<b>Roofs:</b> yours and ${ally}'s let in about the same.` : part > 50 ? `<b>Roofs:</b> ${part}% of the damage came over yours, ${100 - part}% over ${ally}'s.` : `<b>Roofs:</b> ${100 - part}% of the damage came over ${ally}'s, ${part}% over yours.`);
    const inWaves = bites.filter(b => b.wave), late = bites.filter(b => b.swarm);
    if (inWaves.length) { const w = most(inWaves, 'wave'), list = inWaves.filter(b => b.wave === +w.key), r = most(list, 'type'), l = most(list, 'lane'); out.push(`<b>Worst wave:</b> ${w.key} cost ${num(w.n)}, mostly ${robot(r.key)}s over ${whose(l.key)}.`); }
    if (late.length) { const first = late[0], w = most(late, 'swarm'); out.push(`<b>Sudden death:</b> ${whose(String(first.lane))} broke first, in swarm ${first.swarm}. Swarm ${w.key} cost the most, ${num(w.n)}.`); }
    const worst = most(inWaves.length ? inWaves : bites, 'type'), help = Info.beat[worst.key];
    if (help) out.push(`<b>Next time:</b> ${help}`);
    return out;
  }
  const ghost = S => { const at = old && old.line && old.line[S.sudden ? S.waves + Math.max(0, S.swarm - 1) : S.phase === 'build' ? S.wave - 1 : S.wave]; return at ? at[0] : null; };

  // Wins come before draws, draws before losses. Among wins the brighter lamp counts, among losses the darker rival lamp.
  const rank = q => q.win === 0 ? 1e6 + q.us : q.win < 0 ? 5e5 : 4e5 - q.them;
  const words = q => q.win === 0 ? `won with ${num(q.us)} left` : q.win < 0 ? 'a draw' : `lost with ${num(q.them)} left on theirs`;
  function done(S) {
    const [a, b] = S.teams, now = { win: S.result.win, us: a.core, them: b.core, swarm: S.swarm, wave: S.wave, line: line.map(q => q || null) };
    const before = old, better = !before || rank(now) > rank(before);
    if (better) try { root.localStorage.setItem(KEY, JSON.stringify({ ...read(), [waves]: now })); } catch (e) { }
    return { now, before, better, why: why(S), max: a.max };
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
    const r = done(S), { now, before, better, max } = r, gap = Math.abs(now.us - now.them), side = (n, name, cls) => `<div class="lampline ${cls}"><span>${name}</span><b>${num(n)}</b><i><u style="width:${n / max * 100}%"></u></i></div>`;
    const close = now.win < 0 ? 'Nothing between you.' : gap <= max * 0.05 ? 'As close as it gets: ' + num(gap) + ' between you.' : gap <= max * 0.2 ? 'A close one: ' + num(gap) + ' between you.' : num(gap) + ' between you.';
    const best = !before ? 'Your first finished match of this length. This is the one to beat.' : better ? `Your best so far. The dashed line is the one before: ${words(before)}.` : `Your best, the dashed line: ${words(before)}.`;
    return `<div class="how"><p class="gap">${close}</p>${side(now.us, 'Your lamp', 'us')}${side(now.them, 'Rival lamp', 'them')}${how ? `<p class="rule">${how}</p>` : ''}<div class="why"><h3>${now.win === 1 ? 'What beat you' : 'What cost your lamp'}</h3>${r.why.map(q => `<p>${q}</p>`).join('')}</div>${chart(now, before, max)}
      <p class="best${better && before ? ' new' : ''}">${best}</p></div>`;
  }
  root.Best = { start, wave, watch, bite, ghost, card, done, rank, why };
  if (typeof module !== 'undefined') module.exports = root.Best;
})(typeof globalThis !== 'undefined' ? globalThis : this);
