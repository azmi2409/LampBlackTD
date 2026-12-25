/* Computer players. They see the same state and send the same commands as a person.
   AI.next(S, pid) returns one command, or null when done for now. */
(function (root) {
  'use strict';
  const Sim = root.Sim || require('./sim.js');
  const { CFG, FIGHTERS, FOES, WAVES } = Sim;
  // safe: core damage per wave it will accept; eye: how well it plans; greed: windmills it aims for; raid: share of spare oil
  const STYLE = {
    easy:   { safe: 45, eye: 0.45, mills: 0.55, raid: 0.35, ahead: 0, noise: 0.55 },
    normal: { safe: 18, eye: 0.85, mills: 0.85, raid: 0.6, ahead: 1, noise: 0.25 },
    hard:   { safe: 0, eye: 1, mills: 1, raid: 0.8, ahead: 1, noise: 0.08 }
  };
  const ROWS = { front: [1, 0, 2], strike: [2, 1, 3], back: [4, 5, 3, 6] };
  const COLS = [2, 3, 1, 4, 0, 5];

  function spot(S, pid, role) {
    const used = new Set(Sim.fightersOf(S, pid).map(f => f.c + ',' + f.r0));
    for (const r of ROWS[role].concat([0, 1, 2, 3, 4, 5, 6])) for (const c of COLS) if (!used.has(c + ',' + r)) return { c, r };
    return null;
  }

  // Rough worth of a lane against a wave: sqrt(staying power x damage).
  function worth(list, wave) {
    let hp = 0, dps = 0, near = 0, far = 0, heal = 0, n = 0, air = 0, plate = 0, melee = 0, tanks = 0;
    for (const [t, k] of WAVES[wave - 1].u) { const d = FOES[t]; n += k; if (d.fly) air += k; plate += k * d.plate; }
    air /= n; plate = plate / n * (1 + (wave - 1) * 0.16);
    const group = Math.min(3.4, 1 + n / 7);
    for (const f of list) {
      const d = FIGHTERS[f.type], m = CFG.LEVEL[f.lvl - 1], hit = Math.max(d.dmg * m * 0.25, d.dmg * m - plate) / d.cd;
      hp += d.hp * m * (d.role === 'back' ? 0.45 : 1) * (1 + d.plate * 0.04) / (d.role === 'front' ? 1 + Math.max(0, tanks++ - 3) * 0.16 : 1);
      const out = hit * (d.splash ? group : 1) * (d.air ? 1 : 1 - air);
      if (d.role === 'back') far += out; else near += out / (1 + Math.max(0, melee++ - 4) * 0.13); // the front line gets crowded
      if (d.heal) heal += d.heal * m / d.cd;
    }
    dps = near + far * 1.2;
    return Math.sqrt((hp + Math.min(heal, hp * 0.06) * 20) * (dps + 1));
  }

  function bestFighterMove(S, pid, st, wave) {
    const p = S.players[pid], mine = Sim.fightersOf(S, pid), base = worth(mine, wave) + worth(mine, Math.min(CFG.WAVES, wave + 1)) * 0.6;
    let best = null, bs = 0;
    const judge = (list, cost, cmd) => {
      const same = cmd.k === 'build' ? mine.filter(f => f.type === cmd.type).length : 0; // variety keeps a lane ready for anything
      const gain = (worth(list, wave) + worth(list, Math.min(CFG.WAVES, wave + 1)) * 0.6 - base) / cost * (1 + (Sim.rnd(S) - 0.5) * 2 * st.noise) / (1 + same * 0.09);
      if (gain > bs) { bs = gain; best = Object.assign({ cost }, cmd); }
    };
    for (const type in FIGHTERS) {
      const at = spot(S, pid, FIGHTERS[type].role);
      if (at && mine.length < 26) judge(mine.concat({ type, lvl: 1 }), FIGHTERS[type].cost, { k: 'build', type, c: at.c, r: at.r });
    }
    const seen = new Set();
    for (const f of mine) {
      const key = f.type + f.lvl; if (f.lvl >= CFG.LEVEL.length || seen.has(key)) continue; seen.add(key);
      judge(mine.map(g => g === f ? { type: f.type, lvl: f.lvl + 1 } : g), Sim.upCost(f), { k: 'up', id: f.id });
    }
    return best && best.cost <= p.brass ? best : null;
  }

  function next(S, pid) {
    const p = S.players[pid], st = STYLE[p.ai] || STYLE.normal;
    if (S.sudden && S.phase === 'battle') {
      const foes = S.players.filter(q => q.team !== p.team);
      const target = foes.sort((a, b) => b.stats.leaks - a.stats.leaks)[0].id;
      const type = ['wrecker', 'rat', 'hog', 'bat'].find(k => Sim.raidCost(k, S.wave) <= p.brass);
      return type ? { k: 'raid', target, type } : null;
    }
    if (S.phase !== 'build') return null;
    const element = S.elements[S.wave];
    if (element && p.switches > (p.ai === 'easy' ? CFG.SWITCHES - 1 : 0)) {
      let best, score = 0;
      for (const f of Sim.fightersOf(S, pid)) {
        const gain = (CFG.STRONG - Sim.matchup(f.element, element)) * CFG.LEVEL[f.lvl - 1];
        if (gain > score) { best = f; score = gain; }
      }
      if (best) return { k: 'element', id: best.id, element: Sim.counter(element) };
    }
    if (S.sudden) return bestFighterMove(S, pid, st, S.wave);
    const m = p.mind && p.mind.wave === S.wave ? p.mind : (p.mind = { wave: S.wave, safe: false, done: false, since: 9 });
    if (m.done) return null;
    const left = CFG.WAVES - S.wave;
    // 1. Hold the lane: check by playing the coming wave ahead of time.
    if (!m.safe) {
      if (m.since >= 2) {
        const guess = Sim.fightersOf(S, pid).length ? Sim.forecast(S, pid, S.wave) : { bite: 999 };
        m.since = 0; m.safe = guess.bite <= st.safe * (1 + S.wave * 0.1) && Sim.fightersOf(S, pid).length > 1 || Sim.rnd(S) > st.eye && guess.bite < 120;
        if (m.safe && m.first == null) m.first = 'easy';
      }
      if (!m.safe) { m.since++; const c = bestFighterMove(S, pid, st, S.wave); if (c) return c; m.done = true; return null; }
    }
    // 2. Windmills while they still pay back.
    const goal = Math.round(st.mills * Math.min(CFG.MILL_MAX, 1 + S.wave * 1.1));
    if (p.mills < goal && left * CFG.MILL_GAIN > Sim.millCost(p) * 1.15) { if (p.brass >= Sim.millCost(p)) return { k: 'mill' }; }
    // 3. Raid the softer rival with part of what is left.
    if (S.wave >= 2) {
      if (m.purse == null) {
        const saving = left > 3 && p.mills < goal ? 0.5 : 1;
        m.purse = Sim.rnd(S) < 0.35 + st.raid * 0.4 || left < 4 ? p.brass * st.raid * saving : 0;
        const foes = S.players.filter(q => q.team !== p.team);
        m.target = (st.ahead ? foes.sort((a, b) => worth(Sim.fightersOf(S, a.id), S.wave) - worth(Sim.fightersOf(S, b.id), S.wave))[Sim.rnd(S) < 0.72 ? 0 : 1] : foes[Sim.rnd(S) < 0.5 ? 0 : 1]).id;
        const roll = Sim.rnd(S);
        m.pick = WAVES[S.wave - 1].trait === 'Flyers' || roll < 0.3 ? 'bat' : roll < 0.55 ? 'hog' : roll < 0.8 ? 'rat' : 'wrecker';
      }
      for (const type of [m.pick, 'hog', 'bat']) {
        const cost = Sim.raidCost(type, S.wave);
        if (m.purse >= cost && p.brass >= cost && S.players[m.target].incoming.length < 14) { m.purse -= cost; return { k: 'raid', type, target: m.target }; }
      }
    }
    // 4. Whatever remains strengthens the lane for later waves.
    const keep = p.mills < goal && left > 4 ? 0.4 * Sim.millCost(p) : 0;
    const c = bestFighterMove(S, pid, st, Math.min(CFG.WAVES, S.wave + st.ahead));
    if (c && p.brass - c.cost >= keep) return c;
    m.done = true; return null;
  }

  /* Call once per tick. Computer players act one move at a time, spread over the build phase,
     and hurry when every person is ready. */
  function drive(S) {
    if (S.phase !== 'build' && !(S.sudden && S.phase === 'battle')) return;
    for (const p of S.players) {
      if (!p.ai) continue;
      const hurry = S.phase === 'build' && S.clock <= 3, beat = hurry ? 2 : 24;
      if ((S.tick + p.id * 7) % beat) continue;
      const c = next(S, p.id);
      if (c) Sim.command(S, p.id, c);
    }
  }
  root.AI = { next, drive, worth, STYLE };
  if (typeof module !== 'undefined') module.exports = root.AI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
