/* Computer players. They see the same state and send the same commands as a person.
   AI.next(S, pid) returns one command, or null when done for now. */
(function players(root) {
  'use strict';
  const Sim = root.Sim || require('./sim.js');
  const { CFG, FIGHTERS, FOES, WAVES } = Sim;
  // safe: core damage per wave it will accept; eye: how well it plans; greed: windmills it aims for; raid: share of spare oil
  const STYLE = {
    easy:   { safe: 45, eye: 0.45, dare: 0, flare: 0.2, mills: 0.55, raid: 0.35, ahead: 0, noise: 0.55 },
    normal: { safe: 18, eye: 0.85, dare: 0.5, flare: 0.5, mills: 1, raid: 0.2, ahead: 1, noise: 0.08 },
    hard:   { safe: 0, eye: 1, dare: 0.8, flare: 0.8, mills: 1, raid: 0.1, ahead: 1, noise: 0.04 }
  };
  // What a computer player leans on. Each match deals these out, so one rival digs in behind pumps while another keeps raiding.
  const BENT = { even: { mills: 1, raid: 0.3 }, pumps: { mills: 1.25, raid: 0.08 }, raids: { mills: 0.55, raid: 0.6 } };
  const bentOf = (S, p) => BENT[p.bent] || BENT[Object.keys(BENT)[Math.abs(Math.imul(S.seed ^ (p.id + 1) * 0x9e37, 0x5bd1e995) >> 7) % 3]];
  const ROWS = { front: [1, 0, 2], strike: [2, 1, 3], back: [4, 5, 3, 6] };
  const COLS = [2, 3, 1, 4, 0, 5];

  function spot(S, pid, role) {
    const used = new Set(Sim.fightersOf(S, pid).map(f => f.c + ',' + f.r0));
    for (const r of ROWS[role].concat([0, 1, 2, 3, 4, 5, 6])) for (const c of COLS) if (!used.has(c + ',' + r)) return { c, r };
    return null;
  }

  // Rough worth of a lane against a wave: sqrt(staying power x damage).
  function worth(list, wave, S, pid) {
    let hp = 0, dps = 0, near = 0, far = 0, heal = 0, n = 0, air = 0, plate = 0, melee = 0, tanks = 0, bosses = 0, support = 1;
    for (const [t, k] of WAVES[wave - 1].u) { const d = FOES[t]; n += k; if (d.fly) air += k; if (d.boss) bosses += k; plate += k * d.plate; }
    air /= n; plate = plate / n * (1 + (wave - 1) * 0.16);
    const group = Math.min(3.4, 1 + n / 7), opponent = S && Sim.waveElement(S, pid, wave);
    const { Fire, Leaf, Rock, Water, Air, Thunder } = Sim.FX;
    for (const f of list) {
      const d = FIGHTERS[f.type], who = Sim.PEOPLES[f.people || (S && S.players[pid].people)] || {}, m = CFG.LEVEL[f.lvl - 1];
      const path = Sim.PATHS[f.people || (S && S.players[pid].people)]?.[f.type]?.[f.path - 1];
      const elements = f.element || (S && S.players[pid].jobs[f.type]);
      let force = 1, staying = 1;
      for (const e of elements || []) {
        if (e === 'Fire') force += Fire.burn;
        if (e === 'Thunder') force += 1 / Thunder.every;
        if (e === 'Rock') staying += Rock.cut;
        if (e === 'Leaf') staying += Leaf.regen * 10;
        if (e === 'Air') force += Air.push * (1 - air) / 4;
        if (e === 'Water') staying += Water.slow / 2;
      }
      staying /= Sim.matchup(opponent, elements);
      if (who.rise) staying += who.rise;
      if (who.rage && d.role !== 'back') force += who.rageMax / 2;
      if (who.ground && f.type === 'gun') force += who.ground.mult * (1 - air);
      if (who.slam && f.type === 'breaker') force += who.slam.mult * (1 - air);
      if (who.helper && f.type === 'burst') staying += who.helper.power;
      if (who.swift) force *= who.swift;
      if (who.melee && !d.shot) force *= who.melee;
      if (who.dodge) staying += 1 / (who.dodge - 1);
      if (who.crew) force *= 1 + Math.min(2, list.length - 1) * 0.04 * who.crew;
      if (who.beam && f.type === 'gun') force *= (1 + (group - 1) * who.beam.secondary) * (path?.first ? 1 + (path.first - 1) / group : 1);
      if (who.reflect && f.type === 'guard') { force += (path?.reflect || who.reflect) * 2; if (path?.shelter) staying += who.shelter.cut * Math.min(2, list.length - 1); }
      if (who.pierce && f.type === 'breaker') force *= 1 + plate / Math.max(1, d.dmg * m);
      if (who.aura && f.type === 'burst') support = Math.max(support, 1 + (path?.haste || who.aura.haste) * Math.min(1, (path?.rad || who.aura.rad) / 6) * (0.85 + f.lvl * 0.15));
      if (path && who.ground && f.type === 'gun') force += ((path.mult || who.ground.mult) / who.ground.mult - 1 + (path.rad || who.ground.rad) / who.ground.rad - 1) * 0.15 * (1 - air);
      if (path && who.slam && f.type === 'breaker') force += path.rad ? (path.rad / who.slam.rad - 1) * 0.3 : path.stun * 0.1;
      if (path && who.helper && f.type === 'burst') staying += (path.cap || who.helper.cap) * (path.power || who.helper.power) * 0.15;
      if (path && who.nurse && f.type === 'mender') staying += path.hp || (who.nurse.cost - path.cost) * 2;
      if (path?.strip) force += plate ? 0.12 : 0;
      if (path?.bossDamage && bosses) force *= 1 + (path.bossDamage - 1) * Math.min(1, bosses * 0.4);
      if (f.people && d.role === 'back') force *= Math.sqrt(Sim.reach(f) / d.range);
      const fit = Sim.matchup(elements, opponent), match = force * fit * fit; // lean hard on what beats this side
      const dmg = d.dmg * (who.dmg || 1) * m * (who.aura && f.type === 'burst' ? who.aura.hit : 1), hit = Math.max(dmg * 0.25, dmg - plate) / d.cd * match;
      hp += staying * d.hp * (f.type === 'guard' && who.guardHp || who.hp || 1) * m * (d.role === 'back' ? 0.45 : 1) * (1 + d.plate * 0.04) / (d.role === 'front' ? 1 + Math.max(0, tanks++ - 3) * 0.16 : 1);
      const out = hit * (d.splash ? group : 1) * (d.air ? 1 - air * (1 - (who.flyers || 1)) : 1 - air);
      if (d.role === 'back') far += out; else near += out / (1 + Math.max(0, melee++ - 4) * 0.13); // the front line gets crowded
      if (d.heal) heal += d.heal * m / d.cd * (who.shield || (who.nurse ? 1 + who.nurse.hp : 1));
    }
    dps = (near + far * 1.2) * support;
    return Math.sqrt((hp + Math.min(heal, hp * 0.06) * 20) * (dps + 1));
  }

  function bestFighterMove(S, pid, st, wave) {
    const p = S.players[pid], mine = Sim.fightersOf(S, pid), value = list => worth(list, wave, S, pid) + worth(list, Math.min(S.waves, wave + 1), S, pid) * 0.6, base = value(mine);
    let best = null, bs = 0;
    const judge = (list, cost, cmd) => {
      const same = cmd.k === 'build' ? mine.filter(f => f.type === cmd.type).length : 0; // variety keeps a lane ready for anything
      if (cost > p.brass) return;
      const siren = p.people === 'night' && (cmd.type === 'burst' || mine.some(f => f.id === cmd.id && f.type === 'burst' && f.lvl < 3));
      const gain = (siren ? 1.8 : 1) * (value(list) - base) / cost * (1 + (Sim.rnd(S) - 0.5) * 2 * st.noise) / (1 + same * 0.09);
      if (gain > bs) { bs = gain; best = Object.assign({ cost }, cmd); }
    };
    for (const type in FIGHTERS) {
      const at = spot(S, pid, p.people === 'night' && type === 'burst' ? 'strike' : FIGHTERS[type].role);
      if (at && mine.length < 25 && !(type === 'burst' && p.people === 'night' && mine.some(f => f.type === type))) judge(mine.concat({ type, lvl: 1, people: p.people, element: p.jobs[type] }), Sim.cost(type, p.people), { k: 'build', type, c: at.c, r: at.r });
    }
    const seen = new Set();
    for (const f of mine) {
      const key = f.type + f.lvl + ':' + (f.path || 0); if (f.lvl >= CFG.LEVEL.length || seen.has(key)) continue; seen.add(key);
      const paths = f.lvl === 2 && Sim.PATHS[p.people]?.[f.type] ? [1, 2] : [f.path];
      for (const path of paths) judge(mine.map(g => g === f ? Object.assign({}, f, { lvl: f.lvl + 1, path }) : g), Sim.upCost(f), { k: 'up', id: f.id, ...(f.lvl === 2 && Sim.PATHS[p.people]?.[f.type] ? { path } : {}) });
    }
    return best && best.cost <= p.brass ? best : null;
  }

  function next(S, pid) {
    const p = S.players[pid], st = STYLE[p.ai] || STYLE.normal, bent = bentOf(S, p);
    if (S.sudden && S.phase === 'battle') {
      const foes = S.players.filter(q => q.team !== p.team);
      const target = foes.sort((a, b) => b.stats.leaks - a.stats.leaks)[0].id;
      const type = ['wrecker', 'rat', 'hog', 'bat'].find(k => Sim.raidCost(k, S.wave) <= p.brass);
      return type ? { k: 'raid', target, type } : null;
    }
    if (S.phase !== 'build') return null;
    if (p.deal) { // a set that is under way comes first
      let best = p.deal[0], score = -1;
      for (const k of p.deal) { const v = 1 + Sim.count(p, Sim.SALVAGE[k].set) * 0.8 + (Object.values(Sim.FUSE).some(q => q.of.includes(k) && q.of.some(o => p.own[o])) ? 1 : 0) + Sim.rnd(S) * 1.4; if (v > score) { score = v; best = k; } }
      return { k: 'salvage', pick: best };
    }
    const mine = Sim.fightersOf(S, pid);
    const unpathed = mine.find(f => f.lvl >= 3 && !f.path && Sim.PATHS[p.people]?.[f.type]);
    if (unpathed) {
      const scores = [1, 2].map(path => worth(mine.map(f => f === unpathed ? { ...f, path } : f), S.wave, S, pid));
      return { k: 'path', id: unpathed.id, path: scores[1] > scores[0] ? 2 : 1 };
    }
    if (p.shards.length) {
      let best = null, score = -Infinity;
      for (const element of new Set(p.shards)) for (const type in FIGHTERS) {
        const slots = p.jobs[type];
        if (slots.length >= CFG.SLOTS) continue;
        const d = FIGHTERS[type], weight = mine.filter(f => f.type === type).reduce((n, f) => n + CFG.LEVEL[f.lvl - 1], 0);
        const pure = slots.length === 1 && slots[0] === element;
        const utility = element === 'Leaf' ? d.hp / 100 : element === 'Rock' ? (d.role === 'front' ? 3 : 1) : (d.dmg + (d.heal || 0)) / d.cd / 12;
        const value = (weight + 0.25) * utility * (pure ? 2 : 1) / (1 + slots.length * 0.2);
        if (value > score) { score = value; best = { k: 'shard', type, element }; }
      }
      if (best) { if (p.mind) p.mind.safe = p.mind.done = false; return best; }
    }
    if (!S.sudden && S.offers[S.wave]) {
      const mind = p.mind && p.mind.wave === S.wave ? p.mind : (p.mind = { wave: S.wave, safe: false, done: false, since: 9 });
      if (!mind.boss) {
        let best = S.offers[S.wave][0], score = -Infinity;
        for (const element of S.offers[S.wave]) {
          const guess = Sim.forecast(S, pid, S.wave, undefined, element);
          const need = Object.keys(FIGHTERS).reduce((n, type) => n + (p.jobs[type].length < CFG.SLOTS ? 1 : 0) * (p.jobs[type].includes(element) ? 2 : 1) * (1 + mine.filter(f => f.type === type).length), 0);
          const value = need * 0.8 + (guess.bossWon ? 30 : 0) - guess.bite - guess.leaks * 4 - (Sim.bossScale(p, element) - 1) * 8;
          if (value > score) { score = value; best = element; }
        }
        mind.boss = true;
        if (p.pick !== best) return { k: 'boss', element: best };
      }
    }
    if (S.sudden) return bestFighterMove(S, pid, st, S.wave);
    const m = p.mind && p.mind.wave === S.wave ? p.mind : (p.mind = { wave: S.wave, safe: false, done: false, since: 9 });
    if (m.done) return null;
    const left = S.waves - S.wave;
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
    const goal = Math.min(Sim.millMax(S), Math.round(st.mills * bent.mills * (1 + S.wave * 1.1)));
    if (p.mills < goal && left * CFG.MILL_GAIN > Sim.millCost(p) * 1.15) { if (p.brass >= Sim.millCost(p)) return { k: 'mill' }; }
    // 3. Take the dare, if the lane would stay clean with it.
    if (!m.dared && S.wave >= CFG.DARE.from) {
      m.dared = true;
      if (Sim.rnd(S) < st.dare && Sim.forecast(S, pid, S.wave, undefined, undefined, true).leaks === 0) return { k: 'dare' };
    }
    // 4. Raid the softer rival. Early on it's mostly for the pay it brings; later, to break through.
    if (S.wave >= 2) {
      if (m.purse == null) {
        const pays = Math.min(1.6, left * CFG.TRADE + 0.35);
        m.purse = Sim.rnd(S) < 0.85 ? p.brass * bent.raid * pays * (0.7 + st.raid) : 0;
        const foes = S.players.filter(q => q.team !== p.team);
        m.target = (st.ahead ? foes.sort((a, b) => worth(Sim.fightersOf(S, a.id), S.wave, S, a.id) - worth(Sim.fightersOf(S, b.id), S.wave, S, b.id))[Sim.rnd(S) < 0.72 ? 0 : 1] : foes[Sim.rnd(S) < 0.5 ? 0 : 1]).id;
        const roll = Sim.rnd(S);
        m.pick = WAVES[S.wave - 1].trait === 'Flyers' || roll < 0.3 ? 'bat' : roll < 0.55 ? 'hog' : roll < 0.8 ? 'rat' : 'wrecker';
      }
      for (const type of [m.pick, 'hog', 'bat']) {
        const cost = Sim.raidCost(type, S.wave);
        if (m.purse >= cost && p.brass >= cost && S.players[m.target].incoming.length < 14) { m.purse -= cost; return { k: 'raid', type, target: m.target }; }
      }
    }
    // 5. Whatever remains strengthens the lane for later waves.
    const keep = p.mills < goal && left > 4 ? 0.4 * Sim.millCost(p) : 0;
    const c = bestFighterMove(S, pid, st, Math.min(S.waves, S.wave + st.ahead));
    if (c && p.brass - c.cost >= keep) return c;
    m.done = true; return null;
  }

  // The flare: a boss about to strike comes first. Without a boss, whatever is about to slip past.
  function flare(S, p) {
    const st = STYLE[p.ai] || STYLE.normal, aim = u => ({ k: 'flare', x: Math.max(0, Math.min(90, Math.round((u.x + CFG.FLARE.edge) * 10))), y: Math.max(0, Math.min(210, Math.round(u.y * 10))) });
    let late = null, boss = false;
    for (const u of S.units) {
      if (u.f || u.dead || u.lane !== p.id || u.run > 0) continue;
      if (u.from < 0 && FOES[u.type].boss) {
        boss = true;
        if (u.wind > 0 && Math.round(u.wind / CFG.DT) === 10 && Sim.rnd(S) < st.flare) return aim(u);
      } else if (u.y > CFG.END_Y - 1.5 && u.stun <= 0 && (!late || u.y > late.y)) late = u;
    }
    // With a flare that does more than stun, a crowd is worth one. In the dark, so is the first robot to reach the roof.
    if (!boss && (p.own.hot || p.own.magnet || p.own['+lamp'] || Sim.twistOf(S) === 'dark' && !(p.glow > 0)) && S.tick % 10 === 0) {
      let mid = null, most = Sim.twistOf(S) === 'dark' ? 0 : 3;
      for (const u of S.units) { if (u.f || u.dead || u.lane !== p.id || u.run > 0 || u.y < 7) continue; let n = 0; for (const o of S.units) if (!o.f && !o.dead && o.lane === p.id && !(o.run > 0) && Math.abs(o.x - u.x) < 2 && Math.abs(o.y - u.y) < 2) n++; if (n > most) { most = n; mid = u; } }
      if (mid && Sim.rnd(S) < st.flare) return aim(mid);
    }
    return late && !boss ? aim(late) : null;
  }

  /* Call once per tick. Computer players act one move at a time, spread over the build phase,
     and hurry when every person is ready. */
  function drive(S) {
    for (const p of S.players) {
      if (!p.ai) continue;
      if (S.phase === 'battle') {
        if (p.charge >= Sim.OVER.need && S.tick % 20 === 0) { // when the roof is in trouble, or a boss is on it
          const st = STYLE[p.ai] || STYLE.normal, near = S.units.filter(u => !u.f && !u.dead && u.lane === p.id && u.y > 7 && !(u.run > 0)), down = S.units.filter(u => u.f && u.lane === p.id && u.dead).length;
          if ((near.length > 7 || down > 1 || near.some(u => u.big || FOES[u.type]?.boss)) && Sim.rnd(S) < st.flare) Sim.command(S, p.id, { k: 'over' });
        }
        const c = p.flares > 0 && flare(S, p);
        if (c) Sim.command(S, p.id, c);
        if (!S.sudden) continue;
      }
      const hurry = S.phase === 'build' && S.clock <= 3, beat = hurry ? 2 : 24;
      if ((S.tick + p.id * 7) % beat) continue;
      const c = next(S, p.id);
      if (c) Sim.command(S, p.id, c);
    }
  }
  root.AI = { text: players.toString(), next, drive, worth, STYLE, BENT, bentOf };
  if (typeof module !== 'undefined') module.exports = root.AI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
