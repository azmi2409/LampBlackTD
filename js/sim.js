/* Lampblack: game rules. No graphics, no DOM, no clock of its own.
   The whole match is one plain JSON object (S). It changes only through
   Sim.command(S, playerId, cmd) and Sim.step(S), so four real players can
   later send commands to one host. S.events is a throwaway list for the view. */
(function (root) {
  'use strict';

  const CFG = {
    DT: 0.05, COLS: 6, ROWS: 7, CELL: 1.3, GRID_Y: 8.5, END_Y: 20.4, HALF_W: 3.9,
    WAVES: 15, FIRST_BUILD: 45, BUILD: 34, BOLT_AT: 70, CORE: 1200,
    START: 240, BASE_INCOME: 60, MILL_GAIN: 16, MILL_COST: 70, MILL_STEP: 14, MILL_MAX: 10,
    LEVEL: [1, 1.85, 3.5], PLATE_LVL: 0.9, PLATE_MIN: 0.25, SLOW_MOVE: 0.6, SLOW_CD: 1.3, WARD_CUT: 0.2, AROUND: 0.6, RING_RAD: 3.6,
    // Aggro: how near an enemy must come to be noticed. Melee fighters measure it from their own tile, so they hold their ground.
    // Two exceptions keep them from standing idle: an enemy level with their tile (PASS in front of it) is chased anywhere on the deck,
    // and a melee fighter answers when it, or a fighter within HELP of it, is hit.
    AGGRO: { fighterMelee: 2.6, fighterRanged: 5.4, foeMelee: 3.25, foeRanged: 4.8 }, PASS: 1.3, HELP: 1.95, HELP_TIME: 1.5,
    RING_STUN: 0.8, UP_COST: [1, 2.1], MESH: 0.06, SELL: 0.75, PLUNDER: 0.9, BRIDGE: 7
  };

  // Six jobs. Every people fills all six, each with its own fighters.
  // Every number a skill uses lives here, so the rules and the descriptions (info.js) read the same ones.
  const FIGHTERS = {
    guard: { job: 'Guard', cost: 45, hp: 300, dmg: 6, cd: 1.2, range: 0.7, speed: 2.3, plate: 3, r: 0.46, role: 'front', lure: 1.6,
      lash: { every: 4, rad: 1.9, mult: 1.6 } },
    blade: { job: 'Blade', cost: 50, hp: 125, dmg: 17, cd: 0.7, range: 0.9, speed: 3.6, plate: 0, r: 0.38, role: 'strike', air: true,
      crit: { every: 4, mult: 3 } },
    gun: { job: 'Gunner', cost: 55, hp: 85, dmg: 22, cd: 1.0, range: 5.2, speed: 2.2, plate: 0, r: 0.38, role: 'back', air: true, shot: 'gun',
      second: { mult: 0.75, far: 1 } },
    burst: { job: 'Burster', cost: 90, hp: 105, dmg: 17, cd: 1.5, range: 4.4, speed: 2.2, plate: 0, r: 0.4, role: 'back', air: true, shot: 'ring', splash: 1.7,
      slow: 1.6 },
    mender: { job: 'Mender', cost: 80, hp: 100, dmg: 9, cd: 1.1, range: 4.6, speed: 2.3, plate: 0, r: 0.36, role: 'back', air: true, shot: 'glow', heal: 21,
      ward: 2 },
    breaker: { job: 'Breaker', cost: 110, hp: 290, dmg: 46, cd: 1.6, range: 0.8, speed: 3.0, plate: 2, r: 0.5, role: 'strike',
      stun: { every: 3, time: 0.9, boss: 0.3, rad: 1.9 } }
  };

  // Four peoples of the dark city. Same six jobs, one small edge each.
  const PEOPLES = {
    kiln: { name: 'Kiln Union', kin: 'Orcs', hp: 1.1, story: 'Foundry orcs who walked off the job and took their furnaces with them.',
      units: { guard: 'Grate Guard', blade: 'Rivet Hook', gun: 'Slag Slinger', burst: 'Bellows Hand', mender: 'Tea Boiler', breaker: 'Hammer Boss' } },
    glass: { name: 'Vitrine', kin: 'Elves', haste: 1.15, story: 'Glassmakers from the shattered greenhouse towers, dressed in what is left of the windows.',
      units: { guard: 'Pane Bearer', blade: 'Shard Dancer', gun: 'Lens Shot', burst: 'Bowl Singer', mender: 'Stem Grafter', breaker: 'Long Cutter' } },
    night: { name: 'Night Shift', kin: 'Humans', thrift: 0.9, story: 'Tram crews and medics who still turn up for work, though nobody has paid them in years.',
      units: { guard: 'Door Warden', blade: 'Track Runner', gun: 'Flare Gunner', burst: 'Siren Crank', mender: 'Shift Medic', breaker: 'Drill Hand' } },
    due: { name: 'The Overdue', kin: 'Undead', rise: 0.22, story: 'The dead who still owed money. They were dug up to work it off, and quit.',
      units: { guard: 'Lid Porter', blade: 'Page Cutter', gun: 'Nail Clerk', burst: 'Toll Ringer', mender: 'Wax Nurse', breaker: 'Spade Hand' } }
  };

  // The Tally: collection machines. Stats are for wave 1 and grow by HP_GROW / DMG_GROW.
  const FOES = {
    tick:    { name: 'Tallytick',  hp: 62,  dmg: 6,  cd: 1.0, range: 0.5, speed: 2.5, plate: 0, r: 0.32, bite: 9 },
    runner:  { name: 'Writ Runner', hp: 105, dmg: 10, cd: 1.1, range: 0.6, speed: 2.9, plate: 0, r: 0.38, bite: 13 },
    eye:     { name: 'Watch Eye',  hp: 80,  dmg: 9,  cd: 1.1, range: 1.2, speed: 2.7, plate: 0, r: 0.38, bite: 12, fly: true },
    shutter: { name: 'Shutterback', hp: 150, dmg: 14, cd: 1.4, range: 0.7, speed: 1.9, plate: 5, r: 0.46, bite: 18 },
    stamp:   { name: 'Stamp Gun',  hp: 105, dmg: 13, cd: 1.5, range: 4.2, speed: 2.0, plate: 1, r: 0.44, bite: 15, shot: 'spool' },
    bailiff:  { name: 'The Bailiff',      hp: 900,  dmg: 26, cd: 1.5, range: 1.0, speed: 1.6, plate: 3, r: 1.0, bite: 130, boss: true, splash: 1.5 },
    eviction: { name: 'The Eviction',     hp: 1000, dmg: 34, cd: 1.6, range: 1.4, speed: 1.6, plate: 3, r: 1.05, bite: 170, boss: true, splash: 1.7 },
    auditor:  { name: 'The Last Auditor', hp: 1000, dmg: 28, cd: 1.4, range: 1.2, speed: 1.5, plate: 4, r: 1.2, bite: 150, boss: true, splash: 1.6, ring: 6 }
  };

  // Outlaws for hire. They work for whoever pays in oil.
  const RAIDERS = {
    bat:     { name: 'Sootwing',    cost: 30, hp: 95,  dmg: 9,  cd: 0.9, range: 1.1, speed: 3.6, plate: 0, r: 0.34, bite: 16, fly: true },
    hog:     { name: 'Gate Hog',    cost: 50, hp: 270, dmg: 14, cd: 1.3, range: 0.7, speed: 2.2, plate: 3, r: 0.46, bite: 24 },
    rat:     { name: 'Powder Rat',  cost: 65, hp: 130, dmg: 75, cd: 1.0, range: 0.6, speed: 3.3, plate: 0, r: 0.36, bite: 34, blast: 1.9 },
    wrecker: { name: 'Wrecker',     cost: 130, hp: 640, dmg: 40, cd: 1.7, range: 0.9, speed: 1.7, plate: 5, r: 0.72, bite: 75, splash: 1.2 }
  };

  const WAVES = [
    { u: [['tick', 8]], trait: 'Swarm', tip: 'Small and many.' },
    { u: [['runner', 6]], trait: 'Quick', tip: 'They close in fast. Put a Guard in front.' },
    { u: [['eye', 6]], trait: 'Flyers', tip: 'Guards and Breakers can\'t reach them.' },
    { u: [['shutter', 6]], trait: 'Plated', tip: 'Small hits bounce off. Heavy hits don\'t.' },
    { u: [['bailiff', 1], ['tick', 6]], trait: 'Boss', tip: 'One huge machine with a sweeping hit.' },
    { u: [['runner', 9], ['tick', 5]], trait: 'Quick', tip: 'A fast rush from the tollgate.' },
    { u: [['stamp', 8]], trait: 'Shooters', tip: 'They stop and shoot from range.' },
    { u: [['tick', 20]], trait: 'Swarm', tip: 'Bursters shine here.' },
    { u: [['eye', 11], ['shutter', 2]], trait: 'Flyers', tip: 'Guards and Breakers can\'t reach flyers.' },
    { u: [['eviction', 1], ['runner', 6]], trait: 'Boss', tip: 'A wide, heavy swing. Spread out a little.' },
    { u: [['shutter', 8], ['stamp', 3]], trait: 'Plated', tip: 'Small hits bounce off the plate.' },
    { u: [['tick', 16], ['eye', 6]], trait: 'Swarm', tip: 'Ground and air together.' },
    { u: [['stamp', 7], ['runner', 5]], trait: 'Shooters', tip: 'Runners in front, shooters behind.' },
    { u: [['shutter', 6], ['eye', 6]], trait: 'Plated', tip: 'Plate on the ground, flyers above.' },
    { u: [['auditor', 1], ['tick', 9], ['shutter', 1]], trait: 'Boss', tip: 'Its alarm stuns every fighter near it.' }
  ];
  const HP_GROW = 1.185, DMG_GROW = 1.13;

  const hpScale = w => Math.pow(HP_GROW, w - 1), dmgScale = w => Math.pow(DMG_GROW, w - 1);
  const plateScale = w => 1 + (w - 1) * 0.16;
  const raidCost = (type, w) => Math.round(RAIDERS[type].cost * (1 + (w - 1) * 0.16) / 5) * 5;
  const millCost = p => CFG.MILL_COST + CFG.MILL_STEP * p.mills;
  const upCost = f => f.lvl >= 3 ? Infinity : Math.round(FIGHTERS[f.type].cost * CFG.UP_COST[f.lvl - 1] * ((PEOPLES[f.people] || {}).thrift || 1));
  const bountyPool = w => 50 + 9 * w;
  const income = p => CFG.BASE_INCOME + p.mills * CFG.MILL_GAIN;

  function rnd(S) { // mulberry32, state kept in S
    let t = (S.rng = (S.rng + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const cellX = c => (c - (CFG.COLS - 1) / 2) * CFG.CELL;
  const cellY = r => CFG.GRID_Y + (r + 0.5) * CFG.CELL;

  /* players: [{name, ai:null|'easy'|'normal'|'hard', boost}] ; 0,1 = team 0 and 2,3 = team 1 */
  function create(seed, players) {
    const S = {
      v: 2, seed, rng: seed | 0, tick: 0, phase: 'build', wave: 1, clock: CFG.FIRST_BUILD, battleT: 0, nextId: 1,
      teams: [0, 1].map(() => ({ core: CFG.CORE, max: CFG.CORE, leaks: 0, zap: 0 })),
      players: players.map((p, i) => ({
        id: i, team: i >> 1, name: p.name, people: p.people || Object.keys(PEOPLES)[i], ai: p.ai || null, boost: p.boost || 1, brass: CFG.START, mills: 0, ready: false,
        incoming: [], stats: { built: 0, kills: 0, leaks: 0, raids: 0, plunder: 0, earned: 0 }
      })),
      units: [], shots: [], queue: [], result: null, events: []
    };
    return S;
  }
  const emit = (S, e) => { if (S.events) S.events.push(e); };

  // One place that works out what a fighter or a machine is worth. The rules and the descriptions both use it.
  function fighterStats(type, people, lvl) {
    const d = FIGHTERS[type], m = CFG.LEVEL[lvl - 1], who = PEOPLES[people];
    return { hp: Math.round(d.hp * m * (who.hp || 1)), dmg: d.dmg * m, plate: d.plate * (1 + (lvl - 1) * CFG.PLATE_LVL), haste: who.haste || 1, heal: (d.heal || 0) * m };
  }
  function foeStats(d, w) { return { hp: Math.round(d.hp * hpScale(w)), dmg: d.dmg * dmgScale(w), plate: d.plate * plateScale(w) }; }

  function setStats(f) {
    const v = fighterStats(f.type, f.people, f.lvl);
    f.max = f.hp = v.hp; f.haste = v.haste; f.dmg = v.dmg; f.plate = v.plate;
  }
  function rest(f) {
    f.x = f.px = cellX(f.c); f.y = f.py = cellY(f.r0); f.dead = false; f.hp = f.max;
    f.cdT = 0; f.tid = 0; f.stun = 0; f.slow = 0; f.guard = 0; f.hits = 0; f.look = 0; f.moving = false; f.rose = false; f.call = 0; f.callT = 0;
  }
  const fightersOf = (S, pid) => S.units.filter(u => u.f && u.lane === pid);

  function command(S, pid, cmd) {
    const p = S.players[pid], no = why => ({ ok: false, why });
    if (!p || S.phase === 'over') return no('The match is over.');
    const pay = n => { if (p.brass < n) return false; p.brass -= n; return true; };
    if (cmd.k === 'build') {
      const d = FIGHTERS[cmd.type], { c, r } = cmd;
      if (!d || !(c >= 0 && c < CFG.COLS && r >= 0 && r < CFG.ROWS) || c % 1 || r % 1) return no('Pick a tile on your deck.');
      if (S.phase !== 'build') return no('You can place fighters between waves.');
      if (S.units.some(u => u.f && u.lane === pid && u.c === c && u.r0 === r)) return no('That tile is taken.');
      if (!pay(d.cost)) return no('Not enough oil.');
      const f = { id: S.nextId++, f: true, lane: pid, people: p.people, type: cmd.type, lvl: 1, c, r0: r, r: d.r, spent: d.cost, born: S.wave, fresh: d.cost };
      setStats(f); rest(f); S.units.push(f); p.stats.built++;
      emit(S, { e: 'build', id: f.id, lane: pid, x: f.x, y: f.y });
      return { ok: true, id: f.id };
    }
    if (cmd.k === 'up' || cmd.k === 'sell') {
      const f = S.units.find(u => u.id === cmd.id && u.f && u.lane === pid);
      if (!f) return no('That fighter is gone.');
      if (S.phase !== 'build') return no('You can change fighters between waves.');
      if (cmd.k === 'up') {
        if (f.lvl >= 3) return no('Already at the top level.');
        const cost = upCost(f);
        if (!pay(cost)) return no('Not enough oil.');
        f.lvl++; f.spent += cost; f.fresh = (f.born === S.wave ? f.fresh : 0) + cost; f.born = S.wave; setStats(f);
        emit(S, { e: 'up', id: f.id, lane: pid, x: f.x, y: f.y });
      } else {
        const back = refund(S, f);
        p.brass += back; S.units.splice(S.units.indexOf(f), 1);
        emit(S, { e: 'sell', lane: pid, x: f.x, y: f.y, back });
      }
      return { ok: true };
    }
    if (cmd.k === 'mill') {
      if (p.mills >= CFG.MILL_MAX) return no('All your pumps are built.');
      if (!pay(millCost(p))) return no('Not enough oil.');
      p.mills++; emit(S, { e: 'mill', lane: pid });
      return { ok: true };
    }
    if (cmd.k === 'raid') {
      const t = S.players[cmd.target];
      if (!RAIDERS[cmd.type] || !t || t.team === p.team) return no('Pick a rival to raid.');
      const lands = S.phase === 'build' ? S.wave : S.wave + 1;
      if (lands < 2) return no('Raids open after the first wave.');
      if (lands > CFG.WAVES) return no('No waves left to join.');
      if (t.incoming.length >= 14) return no('Their gate is full for this wave.');
      const cost = raidCost(cmd.type, S.wave);
      if (!pay(cost)) return no('Not enough oil.');
      t.incoming.push({ type: cmd.type, from: pid, cost }); p.stats.raids++;
      emit(S, { e: 'raid', from: pid, to: cmd.target, type: cmd.type });
      return { ok: true };
    }
    if (cmd.k === 'ready') {
      if (S.phase !== 'build') return no('The wave is already here.');
      p.ready = true;
      if (S.players.every(q => q.ai || q.ready)) S.clock = Math.min(S.clock, 2);
      return { ok: true };
    }
    return no('Unknown command.');
  }
  // Money spent this build phase comes back in full, older money at 75%.
  function refund(S, f) {
    const fresh = f.born === S.wave && S.phase === 'build' ? f.fresh : 0;
    return Math.round(fresh + (f.spent - fresh) * CFG.SELL);
  }

  function makeFoe(S, lane, type, w, from) {
    const d = from == null ? FOES[type] : RAIDERS[type];
    const { hp, dmg, plate } = foeStats(d, w);
    const x = d.boss ? 0 : (rnd(S) - 0.5) * 6.2;
    return {
      id: S.nextId++, f: false, lane, type, from: from == null ? -1 : from, x, y: 0, px: x, py: 0, r: d.r, hp, max: hp, dmg,
      plate, cdT: 0.3, tid: 0, stun: 0, slow: 0, guard: 0, hits: 0, look: 0, run: 0, ringT: d.ring || 0, dead: false, moving: true
    };
  }
  const defOf = u => u.f ? FIGHTERS[u.type] : u.from >= 0 ? RAIDERS[u.type] : FOES[u.type];

  function startBattle(S) {
    S.phase = 'battle'; S.battleT = 0; S.queue = [];
    const w = WAVES[S.wave - 1];
    for (const p of S.players) {
      let at = 0.6;
      const list = [];
      for (const [type, n] of w.u) for (let i = 0; i < n; i++) list.push({ type, from: null });
      if (!FOES[list[0].type].boss) for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd(S) * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      p.waveCount = list.length;
      for (const q of p.incoming) list.push(q);
      for (const q of list) {
        S.queue.push({ at, lane: p.id, type: q.type, from: q.from, cost: q.cost || 0 });
        at += Math.min(0.42, 6.5 / list.length);
      }
      p.incoming = []; p.ready = false;
    }
    for (const f of S.units) {
      let n = 0;
      for (const g of S.units) if (g !== f && g.lane === f.lane && Math.abs(g.c - f.c) + Math.abs(g.r0 - f.r0) === 1) n++;
      f.mesh = n;
    }
    emit(S, { e: 'wave', wave: S.wave });
  }

  function endBattle(S) {
    for (const p of S.players) {
      const got = Math.round(income(p) * p.boost);
      p.brass += got; p.stats.earned += got;
      emit(S, { e: 'pay', lane: p.id, got });
    }
    S.shots = [];
    S.units = S.units.filter(u => u.f);
    S.units.forEach(rest);
    if (S.wave >= CFG.WAVES) return finish(S);
    S.wave++; S.phase = 'build'; S.clock = CFG.BUILD;
    emit(S, { e: 'build-phase', wave: S.wave });
  }
  // Core fallen, or after wave 15 the healthier core, then fewer leaks.
  function finish(S) {
    const [a, b] = S.teams;
    let win = a.core > b.core ? 0 : b.core > a.core ? 1 : a.leaks < b.leaks ? 0 : b.leaks < a.leaks ? 1 : -1;
    S.phase = 'over';
    S.result = { win, wave: S.wave, by: a.core <= 0 || b.core <= 0 ? 'core' : 'time' };
    emit(S, { e: 'over', win });
  }

  function hurt(S, t, dmg, src, by) {
    if (t.dead) return;
    let d = Math.max(dmg * CFG.PLATE_MIN, dmg - t.plate);
    if (t.guard > 0) d *= 1 - CFG.WARD_CUT;
    t.hp -= d;
    emit(S, { e: 'hit', id: t.id, by });
    if (t.f && src && !src.f && src.id) for (const o of S.units) if (o.f && !o.dead && o.lane === t.lane && !FIGHTERS[o.type].shot && Math.hypot(o.x - t.x, o.y - t.y) <= CFG.HELP) { o.call = src.id; o.callT = S.battleT + CFG.HELP_TIME; }
    if (t.f && t.type === 'guard' && t.lvl === 3 && ++t.hits % FIGHTERS.guard.lash.every === 0) {
      emit(S, { e: 'steam', lane: t.lane, x: t.x, y: t.y });
      area(S, t, t.x, t.y, FIGHTERS.guard.lash.rad, t.dmg * FIGHTERS.guard.lash.mult, true, 'steam');
    }
    if (t.hp <= 0) kill(S, t, src);
  }
  function area(S, src, x, y, rad, dmg, groundOnly, by, slow) {
    for (const u of S.units) {
      if (u.dead || u.lane !== src.lane || u.f === src.f || u.run > 0) continue;
      if (groundOnly && defOf(u).fly) continue;
      if (Math.hypot(u.x - x, u.y - y) <= rad + u.r) { if (slow) u.slow = FIGHTERS.burst.slow; hurt(S, u, dmg, src, by); }
    }
  }
  function kill(S, t, src) {
    if (t.f && !t.rose && PEOPLES[t.people].rise) { // the Overdue get up once a wave
      t.rose = true; t.hp = t.max * PEOPLES[t.people].rise; t.stun = 0.7; emit(S, { e: 'rise', id: t.id, lane: t.lane, x: t.x, y: t.y }); return;
    }
    t.dead = true; t.hp = 0;
    emit(S, { e: 'die', id: t.id, f: t.f, type: t.type, lvl: t.lvl, from: t.from, lane: t.lane, x: t.x, y: t.y, run: t.run || 0, boss: !t.f && !!defOf(t).boss });
    if (t.f || !src || !src.f) return;
    const p = S.players[t.lane]; p.stats.kills++;
    // Every wave carries a fixed purse, shared by its creatures; raiders pay a little too.
    const got = t.from >= 0 ? 4 : bountyPool(S.wave) * share(S.wave, t.type);
    p.purse = (p.purse || 0) + got;
    const whole = Math.floor(p.purse); p.purse -= whole; p.brass += whole; p.stats.earned += whole;
  }
  function share(w, type) {
    let tot = 0; for (const [t, n] of WAVES[w - 1].u) tot += FOES[t].bite * n;
    return FOES[type].bite / tot;
  }

  function strike(S, u, t, d) {
    let dmg = u.dmg; u.count = (u.count || 0) + 1;
    emit(S, { e: 'atk', lane: u.lane, id: u.id, type: u.type, f: u.f });
    if (d.blast) { emit(S, { e: 'blast', lane: u.lane, x: u.x, y: u.y }); area(S, u, u.x, u.y, d.blast, dmg, false, 'blast'); kill(S, u, null); return; }
    if (d.shot) {
      const fire = (tt, m) => S.shots.push({ id: S.nextId++, lane: u.lane, f: u.f, kind: d.shot, x: u.x, y: u.y, px: u.x, py: u.y, tid: tt.id, tx: tt.x, ty: tt.y, dmg: dmg * m, lvl: u.lvl || 1, src: u.id, sp: d.shot === 'gun' ? 15 : 10 });
      fire(t, 1);
      if (u.type === 'gun' && u.lvl === 3) { const o = nearest(S, u, d, d.range + d.second.far, t.id); if (o) fire(o, d.second.mult); }
      return;
    }
    if (u.type === 'blade' && u.lvl === 3 && u.count % d.crit.every === 0) { dmg *= d.crit.mult; emit(S, { e: 'crit', lane: u.lane, x: t.x, y: t.y }); }
    if (u.type === 'breaker' && u.count % d.stun.every === 0) {
      emit(S, { e: 'stun', lane: u.lane, x: t.x, y: t.y });
      const boss = defOf(t).boss;
      t.stun = Math.max(t.stun, boss ? d.stun.boss : d.stun.time);
      if (u.lvl === 3) for (const o of S.units) if (!o.f && !o.dead && o.lane === u.lane && !defOf(o).boss && Math.hypot(o.x - t.x, o.y - t.y) < d.stun.rad) o.stun = d.stun.time;
    }
    if (d.splash) { emit(S, { e: 'slam', lane: u.lane, x: t.x, y: t.y }); area(S, u, t.x, t.y, d.splash, dmg * CFG.AROUND, false, 'slam'); if (!t.dead) hurt(S, t, dmg * (1 - CFG.AROUND), u, 'slam'); }
    else hurt(S, t, dmg, u, u.type);
  }

  function nearest(S, u, d, reach, skip) {
    let best = null, bd = 1e9;
    for (const t of S.units) {
      if (t.dead || t.lane !== u.lane || t.f === u.f || t.run > 0 || t.id === skip) continue;
      const td = defOf(t);
      if (u.f && td.fly && !d.air) continue;
      let dist = Math.hypot(t.x - u.x, t.y - u.y) - t.r;
      if (dist > reach) continue;
      if (!u.f && t.type === 'guard') dist -= FIGHTERS.guard.lure;
      if (dist < bd) { bd = dist; best = t; }
    }
    return best;
  }

  const aggroOf = (d, fighter) => fighter ? d.shot ? Math.max(CFG.AGGRO.fighterRanged, d.range + d.r + 0.2) : CFG.AGGRO.fighterMelee : d.shot ? CFG.AGGRO.foeRanged : CFG.AGGRO.foeMelee;
  function notice(S, u, d) {
    const reach = aggroOf(d, u.f);
    if (!u.f || d.shot) return nearest(S, u, d, reach);
    const hx = cellX(u.c), hy = cellY(u.r0); let best = null, bd = 1e9, called = null;
    for (const t of S.units) {
      if (t.dead || t.f || t.lane !== u.lane || t.run > 0 || (defOf(t).fly && !d.air)) continue;
      if (t.id === u.call && u.callT > S.battleT) called = t;
      const now = Math.hypot(t.x - u.x, t.y - u.y) - t.r;
      if (now < bd && (Math.hypot(t.x - hx, t.y - hy) - t.r <= reach || now <= d.range + u.r + 0.3 || t.y >= hy - CFG.PASS)) { bd = now; best = t; }
    }
    return best || called;
  }

  function step(S) {
    const dt = CFG.DT;
    if (S.phase === 'over') return;
    S.tick++;
    if (S.phase === 'build') { S.clock -= dt; if (S.clock <= 0) startBattle(S); return; }
    S.battleT += dt;
    if (S.queue.length) S.queue = S.queue.filter(q => {
      if (q.at > S.battleT) return true;
      const u = makeFoe(S, q.lane, q.type, S.wave, q.from); u.cost = q.cost; S.units.push(u); return false;
    });
    const byId = new Map(); for (const u of S.units) byId.set(u.id, u);
    const bolt = S.battleT > CFG.BOLT_AT;
    if (bolt && !S.bolted) { S.bolted = true; emit(S, { e: 'bolt' }); }

    for (let i = 0; i < S.units.length; i++) {
      const u = S.units[i]; if (u.dead) continue;
      u.px = u.x; u.py = u.y;
      const d = defOf(u);
      if (u.run > 0) { // on the bridge, heading for the core
        u.run += dt * d.speed * 1.35 / CFG.BRIDGE;
        if (u.run >= 1) bite(S, u, d);
        if (S.phase === 'over') return;
        continue;
      }
      if (u.guard > 0) u.guard -= dt;
      if (u.slow > 0) u.slow -= dt;
      u.cdT -= dt;
      if (u.stun > 0) { u.stun -= dt; u.moving = false; continue; }
      if (u.ringT > 0) { u.ringT -= dt; if (u.ringT <= 0) { u.ringT = d.ring; emit(S, { e: 'ring', lane: u.lane, x: u.x, y: u.y }); for (const o of S.units) if (o.f && !o.dead && o.lane === u.lane && Math.hypot(o.x - u.x, o.y - u.y) < CFG.RING_RAD) o.stun = CFG.RING_STUN; } }

      if (d.heal && u.cdT <= 0) {
        let low = null, lv = 0.97;
        for (const o of S.units) if (o.f && !o.dead && o.lane === u.lane && o.hp / o.max < lv && Math.hypot(o.x - u.x, o.y - u.y) < d.range + 0.6) { lv = o.hp / o.max; low = o; }
        if (low) {
          low.hp = Math.min(low.max, low.hp + d.heal * CFG.LEVEL[u.lvl - 1]); if (u.lvl === 3) low.guard = d.ward;
          u.cdT = d.cd / (1 + CFG.MESH * (u.mesh || 0)) / u.haste; emit(S, { e: 'heal', lane: u.lane, id: u.id, to: low.id }); u.moving = false; continue;
        }
      }
      let t = u.tid ? byId.get(u.tid) : null;
      if (t && (t.dead || t.run > 0)) t = null;
      u.look -= dt;
      if ((!t || u.look <= 0) && !(bolt && !u.f)) { t = notice(S, u, d); u.tid = t ? t.id : 0; u.look = 0.3; }
      if (bolt && !u.f) { t = null; u.tid = 0; }
      const sp = d.speed * (u.slow > 0 ? CFG.SLOW_MOVE : 1) * (bolt && !u.f ? 1.6 : 1);
      let gx = 0, gy = 0;
      u.moving = false;
      if (t) {
        const dx = t.x - u.x, dy = t.y - u.y, dist = Math.hypot(dx, dy) || 0.01;
        u.fx = dx / dist; u.fy = dy / dist;
        if (dist - t.r - u.r <= d.range) {
          if (u.cdT <= 0) { u.cdT = d.cd / (u.f ? (1 + CFG.MESH * (u.mesh || 0)) * u.haste : 1) * (u.slow > 0 ? CFG.SLOW_CD : 1); strike(S, u, t, d); if (u.dead) continue; }
        } else { gx = u.fx; gy = u.fy; }
      } else if (!u.f) { gy = 1; gx = u.y > CFG.END_Y - 4 ? -u.x * 0.35 : 0; const l = Math.hypot(gx, gy); gx /= l; gy /= l; u.fx = gx; u.fy = gy; }
      else {
        const hx = cellX(u.c) - u.x, hy = cellY(u.r0) - u.y, l = Math.hypot(hx, hy);
        if (l > 0.12) { gx = hx / l; gy = hy / l; u.fx = gx; u.fy = gy; } else { u.fx = 0; u.fy = -1; }
      }
      if (gx || gy) { u.x += gx * sp * dt; u.y += gy * sp * dt; u.moving = true; }
      if (!u.f && u.y >= CFG.END_Y) {
        u.run = 0.001; u.rx = u.x; S.players[u.lane].stats.leaks++; S.teams[u.lane >> 1].leaks++;
        emit(S, { e: 'leak', lane: u.lane, id: u.id, type: u.type });
      }
    }
    // Keep bodies apart.
    const L = S.units;
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (a.dead || a.run > 0) continue;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j]; if (b.dead || b.run > 0 || a.lane !== b.lane) continue;
        const dx = b.x - a.x, dy = b.y - a.y, m = (a.r + b.r) * 0.92;
        if (dx > m || dx < -m || dy > m || dy < -m) continue;
        const q = Math.hypot(dx, dy) || 0.01; if (q >= m) continue;
        const push = (m - q) * 0.35, wa = b.r / (a.r + b.r), nx = q < 0.02 ? (i % 2 ? 1 : -1) : dx / q, ny = dy / q;
        a.x -= nx * push * wa; a.y -= ny * push * wa; b.x += nx * push * (1 - wa); b.y += ny * push * (1 - wa);
      }
      const w = CFG.HALF_W + 0.2; if (a.x > w) a.x = w; if (a.x < -w) a.x = -w;
      if (a.f && a.y > CFG.END_Y) a.y = CFG.END_Y;
    }
    // Shots fly to their target.
    if (S.shots.length) S.shots = S.shots.filter(s => {
      const t = byId.get(s.tid); if (t && !t.dead && !(t.run > 0)) { s.tx = t.x; s.ty = t.y; }
      const dx = s.tx - s.x, dy = s.ty - s.y, q = Math.hypot(dx, dy), go = s.sp * dt;
      s.px = s.x; s.py = s.y;
      if (q > go) { s.x += dx / q * go; s.y += dy / q * go; return true; }
      const src = byId.get(s.src) || { f: s.f, lane: s.lane };
      if (s.kind === 'ring') { emit(S, { e: 'chime', lane: s.lane, x: s.tx, y: s.ty }); area(S, src, s.tx, s.ty, FIGHTERS.burst.splash, s.dmg, false, 'ring', s.lvl === 3); }
      else if (t && !t.dead && !(t.run > 0)) hurt(S, t, s.dmg, src, s.kind);
      return false;
    });
    // The core defends itself a little.
    S.teams.forEach((T, ti) => {
      T.zap -= dt; if (T.zap > 0) return;
      let best = null; for (const u of S.units) if (!u.dead && u.run > 0.15 && (u.lane >> 1) === ti && (!best || u.run > best.run)) best = u;
      if (!best) return;
      T.zap = 0.55; best.hp -= 34 * hpScale(S.wave);
      emit(S, { e: 'zap', team: ti, id: best.id });
      if (best.hp <= 0) kill(S, best, null);
    });
    S.units = S.units.filter(u => u.f || !u.dead);
    if (!S.queue.length && !S.units.some(u => !u.f)) { S.bolted = false; endBattle(S); }
  }

  // What reaching the lamp costs it; a hurt machine does less.
  const lampHit = (d, wave, health) => Math.round(d.bite * (0.45 + 0.55 * health) * (1 + (wave - 1) * 0.05));
  function bite(S, u, d) {
    const ti = u.lane >> 1, T = S.teams[ti];
    const n = lampHit(d, S.wave, u.hp / u.max);
    T.core = Math.max(0, T.core - n); u.dead = true;
    emit(S, { e: 'bite', team: ti, n, lane: u.lane, type: u.type });
    if (u.from >= 0) {
      const p = S.players[u.from], got = Math.round(u.cost * CFG.PLUNDER);
      p.brass += got; p.stats.plunder += got; p.stats.earned += got;
      emit(S, { e: 'plunder', lane: u.from, got });
    }
    if (T.core <= 0) finish(S);
  }

  // Plays the coming wave for one lane on a copy. Used by the computer players.
  function forecast(S, pid, wave, extra) {
    const me = S.players[pid], C = create(S.seed ^ (S.tick * 31 + pid), [0, 0, 0, 0].map(() => ({ name: '' })));
    C.events = null; C.wave = wave; C.teams.forEach(T => { T.core = T.max = 1e9; });
    C.units = S.units.filter(u => u.f && u.lane === pid).map(u => Object.assign({}, u)); C.units.forEach(rest);
    C.nextId = 1e6;
    C.players[pid].incoming = (wave === S.wave ? me.incoming : []).concat(extra || []);
    startBattle(C); C.queue = C.queue.filter(q => q.lane === pid);
    let n = 0;
    while (C.phase === 'battle' && n++ < 2400) step(C);
    const T = C.teams[pid >> 1];
    return { bite: 1e9 - T.core, leaks: C.players[pid].stats.leaks, time: C.battleT };
  }

  // Difficulty: who the rivals are and how much income they draw. Your ally always plays the middle style.
  const MODES = {
    easy: { name: 'Gentle', foe: 'easy', boost: 0.66, you: 1.35 }, normal: { name: 'Fair', foe: 'normal', boost: 0.88, you: 1.12 }, hard: { name: 'Fierce', foe: 'hard', boost: 1.12 }
  };
  // You pick a people; the other three are dealt out by the seed.
  const solo = (seed, mode, people) => {
    const keys = Object.keys(PEOPLES), mine = PEOPLES[people] ? people : 'night', rest = keys.filter(k => k !== mine), n = Math.abs(seed | 0) % 6, a = rest.splice(n % 3, 1)[0]; if (n > 2) rest.reverse();
    return create(seed, [{ name: 'You', people: mine, boost: MODES[mode].you || 1 }, { name: 'Juno', people: a, ai: 'normal' },
      { name: 'Orrin', people: rest[0], ai: MODES[mode].foe, boost: MODES[mode].boost }, { name: 'Vesper', people: rest[1], ai: MODES[mode].foe, boost: MODES[mode].boost }]);
  };
  // Matches saved by the first version (version 1, clockwork animals) carry on with the new names.
  function upgrade(S) {
    if (!S || S.v === 2) return S; if (S.v !== 1) return null;
    const map = { kettle: 'guard', needle: 'blade', cork: 'gun', chime: 'burst', mend: 'mender', lode: 'breaker', magpie: 'bat', ramrod: 'hog', fuse: 'rat', walrus: 'wrecker' }, keys = ['night', 'kiln', 'glass', 'due'];
    S.players.forEach((p, i) => { p.people = keys[i]; delete p.mind; p.incoming.forEach(q => { q.type = map[q.type] || q.type; }); });
    S.units = S.units.filter(u => u.f); S.units.forEach(u => { u.type = map[u.type] || u.type; u.people = keys[u.lane]; setStats(u); rest(u); }); S.shots = []; S.queue = []; S.v = 2; return S;
  }

  root.Sim = { aggroOf, lampHit, fighterStats, foeStats, MODES, PEOPLES, solo, upgrade, CFG, FIGHTERS, FOES, RAIDERS, WAVES, create, command, step, forecast, income, millCost, upCost, raidCost, refund, fightersOf, cellX, cellY, defOf, rnd, bountyPool, hpScale };
  if (typeof module !== 'undefined') module.exports = root.Sim;
})(typeof globalThis !== 'undefined' ? globalThis : this);
