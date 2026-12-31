/* Computer players. They see the same state and send the same commands as a person.
   AI.next(S, pid) returns one command, or null when done for now. */
(function players(root) {
  'use strict';
  const Sim = root.Sim || require('./sim.js');
  const { CFG, FIGHTERS, FOES, WAVES } = Sim;
  // moves: other tiles it tries out when a wave would get through; scout: how often it works out which raid hurts a rival most.
  // call: the wave it hires its champion in. slip: how many tiles off its aim is. wait: how long it holds the skill for a better moment.
  // safe: core damage per wave it will accept; eye: how well it plans; greed: windmills it aims for; raid: share of spare oil
  const STYLE = {
    easy:   { safe: 45, eye: 0.45, dare: 0, flare: 0.2, mills: 0.55, raid: 0.35, ahead: 0, noise: 0.55, moves: 0, scout: 0, tries: 1, call: 3, slip: 1.6, wait: 3 },
    normal: { safe: 18, eye: 0.85, dare: 0.5, flare: 0.5, mills: 1, raid: 0.2, ahead: 1, noise: 0.08, moves: 2, scout: 0.35, tries: 1, call: 2, slip: 0.5, wait: 5 },
    hard:   { safe: 0, eye: 1, dare: 0.8, flare: 0.8, mills: 1, raid: 0.1, ahead: 1, noise: 0.04, moves: 7, scout: 1, tries: 3, call: 2, slip: 0, wait: 7 }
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
      const people = f.people || (S && S.players[pid].people), d = Sim.jobOf({ type: f.type, people }), who = Sim.PEOPLES[people] || {}, m = Sim.rankOf(f.type, f.lvl);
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
      if (f.type === 'champ') force *= 1.7; // its skill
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

  const bestFighterMove = (S, pid, st, wave) => goodMoves(S, pid, st, wave)[0] || null;
  // Every purchase it can pay for, best first by rule of thumb.
  function goodMoves(S, pid, st, wave) {
    const p = S.players[pid], mine = Sim.fightersOf(S, pid), value = list => worth(list, wave, S, pid) + worth(list, Math.min(S.waves, wave + 1), S, pid) * 0.6, base = value(mine);
    const all = [];
    const judge = (list, cost, cmd) => {
      const same = cmd.k === 'build' ? mine.filter(f => f.type === cmd.type).length : 0; // variety keeps a lane ready for anything
      if (cost > p.brass) return;
      const siren = p.people === 'night' && (cmd.type === 'burst' || mine.some(f => f.id === cmd.id && f.type === 'burst' && f.lvl < 3));
      const gain = (siren ? 1.8 : 1) * (value(list) - base) / cost * (1 + (Sim.rnd(S) - 0.5) * 2 * st.noise) / (1 + same * 0.09);
      if (gain > 0) all.push([gain, Object.assign({ cost }, cmd)]);
    };
    for (const type in FIGHTERS) {
      const at = spot(S, pid, p.people === 'night' && type === 'burst' ? 'strike' : FIGHTERS[type].role);
      if (at && mine.length < 25 && !(type === 'burst' && p.people === 'night' && mine.some(f => f.type === type))) judge(mine.concat({ type, lvl: 1, people: p.people, element: p.jobs[type] }), Sim.cost(type, p.people), { k: 'build', type, c: at.c, r: at.r });
    }
    const seen = new Set();
    for (const f of mine) {
      const key = f.type + f.lvl + ':' + (f.path || 0); if (f.type === 'champ' || f.lvl >= CFG.LEVEL.length || seen.has(key)) continue; seen.add(key);
      const paths = f.lvl === 2 && Sim.PATHS[p.people]?.[f.type] ? [1, 2] : [f.path];
      for (const path of paths) judge(mine.map(g => g === f ? Object.assign({}, f, { lvl: f.lvl + 1, path }) : g), Sim.upCost(f), { k: 'up', id: f.id, ...(f.lvl === 2 && Sim.PATHS[p.people]?.[f.type] ? { path } : {}) });
    }
    return all.sort((a, b) => b[0] - a[0]).map(q => q[1]);
  }

  // How well each item sits on each kind of fighter. An item on a strong fighter does more, and a pair more again.
  const SUITS = {
    ember: { blade: 3, burst: 3, gun: 2.2, breaker: 2, guard: 1, mender: 0.5 }, coil: { blade: 3, burst: 3, gun: 2.4, breaker: 1.6, guard: 1, mender: 0.6 },
    keg: { blade: 2.2, burst: 2.6, gun: 2.6, breaker: 2.4, guard: 0.6, mender: 0.3 }, heart: { breaker: 3, blade: 2.2, guard: 2.2, burst: 1.4, gun: 1.4, mender: 0.8 },
    hook: { breaker: 3, guard: 2, blade: 1.8, burst: 0.6, gun: 0.6, mender: 0.3 }, frost: { guard: 3, breaker: 2, blade: 1.4, mender: 0.4, burst: 0.4, gun: 0.4 },
    wick: { guard: 2.5, breaker: 2.2, blade: 2, mender: 0.5, burst: 0.5, gun: 0.5 }, mask: { breaker: 3, gun: 2, blade: 2.2, burst: 2, guard: 1.6, mender: 0.8 },
    fang: { breaker: 3, blade: 2.6, guard: 1, gun: 0.4, burst: 0.4, mender: 0.1 }, bell: { guard: 3, breaker: 1, blade: 0.4, mender: 0, burst: 0, gun: 0 }
  };
  const HERO = { kiln: 'breaker', glass: 'blade', night: 'gun', due: 'gun' }; // a champion wears what this job would
  const SUIT = (k, f) => SUITS[k][f.type === 'champ' ? HERO[f.people] : f.type] * (f.type === 'champ' ? 1.5 : 1);
  function suits(S, f, k) {
    const pair = Sim.FUSED[k], base = pair ? SUIT(pair.of[0], f) + SUIT(pair.of[1], f) : SUIT(k, f), mate = Sim.pairOn(S, f, k);
    if (!mate && f.items.length >= CFG.WEAR || !mate && f.gear[k]) return 0;
    return base * Sim.rankOf(f.type, f.lvl) * (mate ? 2.2 : 1) / (1 + f.items.length * 0.15);
  }
  function outfit(S, p, mine) {
    let best = null, most = 0;
    for (const k of new Set(p.bag)) for (const f of mine) { const v = suits(S, f, k); if (v > most) { most = v; best = { k: 'wear', id: f.id, item: k }; } }
    return best;
  }

  /* Planning takes time to work out, so a computer player asks a question, thinks for half a second and acts on the answer.
     The work is spread over those ticks. The answer depends only on the match at the moment of asking. */
  const THINK = 14, desks = new WeakMap();
  const later = {}; // what `next` returns while an answer is on its way
  function ask(S, p, m, tag, roof, how) {
    if (m.got && m.got[0] === tag) { const g = m.got[1]; m.got = null; return g; }
    if (!m.ask) {
      m.ask = { tag, at: S.tick, roof };
      if (!desks.has(S)) desks.set(S, []);
      desks.get(S)[p.id] = Sim.rehearse(S, roof, S.wave, how); m.how = how || {};
    }
    return null;
  }
  // True once the answer is there. A page opened again halfway works it out afresh.
  function ponder(S, p, hurry) {
    const m = p.mind, a = m.ask, all = desks.get(S) || [], q = all[p.id] || Sim.rehearse(S, a.roof, S.wave, m.how);
    if (!desks.has(S)) desks.set(S, all); all[p.id] = q;
    if (S.tick - a.at < THINK && !hurry) { q.run(60); return false; }
    while (!q.run(400)); m.got = [a.tag, q.read()]; m.ask = null; m.how = null; all[p.id] = null;
    return true;
  }
  const settle = (S, pid) => { for (let i = 0; i < 40; i++) { const c = plan(S, pid); if (c !== later) return c; ponder(S, S.players[pid], true); } return null; };
  const next = settle; // for anybody who wants the answer at once

  function plan(S, pid) {
    const p = S.players[pid], st = STYLE[p.ai] || STYLE.normal, bent = bentOf(S, p);
    if (S.sudden && S.phase === 'battle') {
      const foes = S.players.filter(q => q.team !== p.team);
      const target = foes.sort((a, b) => b.stats.leaks - a.stats.leaks)[0].id;
      const type = ['wrecker', 'rat', 'hog', 'bat'].find(k => Sim.raidCost(k, S.wave) <= p.brass);
      return type ? { k: 'raid', target, type } : null;
    }
    if (S.phase !== 'build') return null;
    const mine = Sim.fightersOf(S, pid);
    // The champion comes early or it never catches up: it only grows while it fights.
    const lead = mine.find(f => f.type === 'champ');
    if (!lead && !S.sudden && mine.length > 1 && S.wave >= (p.call ?? st.call) && p.brass >= Sim.cost('champ', p.people)) { const at = spot(S, pid, Sim.CHAMPS[p.people].role); if (at) return { k: 'build', type: 'champ', c: at.c, r: at.r }; }
    if (lead && lead.lvl >= 3 && !lead.path) return { k: 'path', id: lead.id, path: p.fork || (Sim.rnd(S) < 0.5 ? 1 : 2) };
    const unpathed = mine.find(f => f.type !== 'champ' && f.lvl >= 3 && !f.path && Sim.PATHS[p.people]?.[f.type]);
    if (unpathed) {
      const scores = [1, 2].map(path => worth(mine.map(f => f === unpathed ? { ...f, path } : f), S.wave, S, pid));
      return { k: 'path', id: unpathed.id, path: scores[1] > scores[0] ? 2 : 1 };
    }
    const dress = p.bag.length && mine.length && outfit(S, p, mine);
    if (dress) { if (p.mind) p.mind.safe = p.mind.done = false, p.mind.since = 9; return dress; }
    if (S.sudden) return bestFighterMove(S, pid, st, S.wave);
    const m = p.mind && p.mind.wave === S.wave ? p.mind : (p.mind = { wave: S.wave, safe: false, done: false, since: 9, n: 0 });
    if (S.offers[S.wave] && !m.boss) {
      const offers = S.offers[S.wave]; m.tried ??= [];
      while (m.tried.length < offers.length) {
        const i = m.tried.length, element = offers[i], guess = ask(S, p, m, 'boss' + i, pid, { element }); if (!guess) return later;
        const item = S.loot[S.wave][i], fit = Math.max(0, ...mine.map(f => suits(S, f, item)));
        m.tried.push(fit * 2 + (guess.bossWon ? 30 : 0) - guess.bite - guess.leaks * 4);
      }
      m.boss = true; const best = offers[m.tried.indexOf(Math.max(...m.tried))];
      if (p.pick !== best) return { k: 'boss', element: best };
    }
    if (m.done) return null;
    const left = S.waves - S.wave;
    // 1. Hold the lane: check by playing the coming wave ahead of time.
    if (!m.safe) {
      if (m.since >= 2) {
        const guess = mine.length ? ask(S, p, m, 'hold' + m.n, pid) : { bite: 999, leaks: 9 }; if (!guess) return later;
        m.n++; m.since = 0; m.bite = guess.bite; m.safe = guess.bite <= st.safe * (1 + S.wave * 0.1) && mine.length > 1 || Sim.rnd(S) > st.eye && guess.bite < 120;
      }
      if (!m.safe) {
        // The best computer players play the wave with each of a few purchases before they pay for one.
        if (st.tries > 1 && m.bite < 900) {
          m.menu ??= goodMoves(S, pid, st, S.wave).slice(0, st.tries).map(c => ({ c }));
          for (const q of m.menu) if (q.bite == null) { const guess = ask(S, p, m, 'try' + m.n, pid, { act: q.c }); if (!guess) return later; m.n++; q.bite = guess.bite; }
          let best = null, most = 0; for (const q of m.menu) { const v = (m.bite - q.bite) / q.c.cost; if (v > most) { most = v; best = q; } }
          const first = m.menu[0]; m.menu = null;
          if (best) { m.bite = best.bite; m.safe = m.bite <= st.safe * (1 + S.wave * 0.1); m.stale = false; return best.c; }
          if (first) { m.stale = true; m.since = 2; return first.c; }
        }
        m.since++; const c = bestFighterMove(S, pid, st, S.wave); if (c) { m.stale = true; return c; }
        // Out of oil: see whether the same fighters do better on other tiles.
        if (m.stale) { const guess = ask(S, p, m, 'left' + m.n, pid); if (!guess) return later; m.n++; m.stale = false; m.bite = guess.bite; }
        while (mine.length > 2 && m.bite > st.safe && (m.moves || 0) < st.moves && S.clock > 4) {
          if (!m.shift) { const f = mine[Math.floor(Sim.rnd(S) * mine.length)], c = Math.floor(Sim.rnd(S) * CFG.COLS), r = Math.floor(Sim.rnd(S) * CFG.ROWS); if (f.c === c && f.r0 === r) continue; m.shift = [f.id, c, r]; }
          const [id, c, r] = m.shift, guess = ask(S, p, m, 'move' + m.moves, pid, { shift: m.shift }); if (!guess) return later;
          m.moves = (m.moves || 0) + 1; m.shift = null;
          if (guess.bite < m.bite * 0.92) { m.bite = guess.bite; return { k: 'move', id, c, r }; }
        }
        m.done = true; return null;
      }
    }
    // 2. Windmills while they still pay back.
    const goal = Math.min(Sim.millMax(S), Math.round(st.mills * bent.mills * (1 + S.wave * 1.1)));
    if (p.mills < goal && left * CFG.MILL_GAIN > Sim.millCost(p) * 1.05) { if (p.brass >= Sim.millCost(p)) return { k: 'mill' }; }
    // 3. Take the dare, if the lane would stay clean with it.
    if (!m.dared && S.wave >= CFG.DARE.from) {
      if (st.dare > 1) { m.dared = true; return { k: 'dare' }; }
      if (m.bold == null) m.bold = Sim.rnd(S) < st.dare;
      const guess = m.bold ? ask(S, p, m, 'dare', pid, { dare: true }) : { leaks: 1 }; if (!guess) return later;
      m.dared = true; if (guess.leaks === 0) return { k: 'dare' };
    }
    // 4. Raid the softer rival. Early on it's mostly for the pay it brings; later, to break through.
    if (S.wave >= 2) {
      if (m.purse == null) {
        const pays = Math.min(1.6, left * CFG.TRADE + 0.35);
        m.purse = Sim.rnd(S) < 0.85 ? p.brass * bent.raid * pays * (0.7 + st.raid) : 0;
        const foes = S.players.filter(q => q.team !== p.team);
        m.target = (st.ahead ? foes.sort((a, b) => worth(Sim.fightersOf(S, a.id), S.wave, S, a.id) - worth(Sim.fightersOf(S, b.id), S.wave, S, b.id))[Sim.rnd(S) < 0.72 ? 0 : 1] : foes[Sim.rnd(S) < 0.5 ? 0 : 1]).id;
        const roll = Sim.rnd(S); m.scout = Sim.rnd(S) < st.scout ? { best: '', most: -1, n: 0 } : null;
        m.pick = WAVES[S.wave - 1].trait === 'Flyers' || roll < 0.3 ? 'bat' : roll < 0.55 ? 'hog' : roll < 0.8 ? 'rat' : 'wrecker';
      }
      // A good one works out which raid that roof is least ready for.
      if (m.scout) {
        const kinds = Object.keys(Sim.RAIDERS).filter(k => Sim.raidCost(k, S.wave) <= Math.min(m.purse, p.brass));
        while (m.scout.n < kinds.length) {
          const type = kinds[m.scout.n], cost = Sim.raidCost(type, S.wave), n = Math.min(14, Math.floor(m.purse / cost)), guess = ask(S, p, m, 'raid' + type, m.target, { extra: Array.from({ length: n }, () => ({ type, from: pid, cost })) }); if (!guess) return later;
          const value = guess.bite / (n * cost); m.scout.n++; if (value > m.scout.most + 0.02) { m.scout.most = value; m.scout.best = type; }
        }
        if (m.scout.most > 0.1) m.pick = m.scout.best; m.scout = null;
      }
      for (const type of [m.pick, 'hog', 'bat']) {
        const cost = Sim.raidCost(type, S.wave);
        if (m.purse >= cost && p.brass >= cost && S.players[m.target].incoming.length < 14) { m.purse -= cost; return { k: 'raid', type, target: m.target }; }
      }
    }
    // 5. Something to wear, one a wave: what completes a pair first.
    if (!m.shopped) {
      m.shopped = true;
      const price = Sim.shopCost(S.wave), sale = p.shop.filter(Boolean).map(k => ({ k, v: Math.max(0, ...mine.map(f => suits(S, f, k))) * (1 + (Sim.rnd(S) - 0.5) * 2 * st.noise) })).sort((a, b) => b.v - a.v)[0];
      if (sale && sale.v > 0 && p.brass >= price && Sim.rnd(S) < st.eye) return { k: 'buy', item: sale.k };
    }
    // 6. Whatever remains strengthens the lane for later waves.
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
    // In the dark, the first robot to reach the roof is worth one.
    if (!boss && Sim.twistOf(S) === 'dark' && !(p.glow > 0) && S.tick % 10 === 0) {
      let mid = null, most = 0;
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
        if (p.wait <= 0 && (S.tick + p.id) % 6 === 0 && p.skill !== 'off') {
          const st = STYLE[p.ai] || STYLE.normal, a = Sim.aim(S, p.id, p.ai !== 'easy'), slip = (p.skill === 'wild' ? 5 : st.slip) * CFG.CELL;
          if (p.skill === 'wild' ? a.all > 0 : Sim.worthIt(S, p, a, 0.5, st.wait)) {
            if (p.skill === 'wild') { a.x = 0; a.y = 11; }
            const x = a.x + (Sim.rnd(S) - 0.5) * 2 * slip, y = a.y + (Sim.rnd(S) - 0.5) * 2 * slip;
            Sim.command(S, p.id, { k: 'skill', x: Math.max(0, Math.min(90, Math.round((x + CFG.FLARE.edge) * 10))), y: Math.max(0, Math.min(210, Math.round(y * 10))) });
          }
        }
        const c = p.flares > 0 && flare(S, p);
        if (c) Sim.command(S, p.id, c);
        if (!S.sudden) continue;
      }
      const hurry = S.phase === 'build' && S.clock <= 3, beat = hurry ? 2 : 24, asked = p.mind && p.mind.ask;
      if (asked && S.phase !== 'build') { p.mind.ask = p.mind.how = null; continue; }
      if (asked ? !ponder(S, p, hurry) : (S.tick + p.id * 7) % beat) continue;
      const c = plan(S, p.id);
      if (c && c !== later) Sim.command(S, p.id, c);
    }
  }
  root.AI = { text: players.toString(), next, drive, worth, SUITS, HERO, suits, STYLE, BENT, bentOf };
  if (typeof module !== 'undefined') module.exports = root.AI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
