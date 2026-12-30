/* Lampblack: game rules. No graphics, no DOM, no clock of its own.
   The whole match is one plain JSON object (S). It changes only through
   Sim.command(S, playerId, cmd) and Sim.step(S), so four real players can
   later send commands to one host. S.events is a throwaway list for the view. */
(function rules(root) {
  'use strict';

  // Browsers may round Math.hypot and ** differently in the last digit, and online every browser has to work out the very same match.
  // Square roots, sums and products are exact to the same digit everywhere, so distances and powers use only those.
  const away = (x, y) => Math.sqrt(x * x + y * y), raise = (n, times) => { let v = 1; for (let i = 0; i < times; i++) v *= n; return v; };

  const CFG = {
    DT: 0.05, COLS: 6, ROWS: 7, CELL: 1.3, GRID_Y: 8.5, END_Y: 20.4, HALF_W: 3.9,
    QUICK: 15, FIRST_BUILD: 45, BUILD: 30, QUICK_BUILD: 28, QUICK_HP: 0.05, BOLT_AT: 70, CORE: 2000,
    SLOTS: 2, BOSS_STEP: 0.25, STRONG: 1.5, WEAK: 0.65, BLOCK: 5,
    EQUALIZE: false, INTERVAL: 15, SWARM_GROW: 1.1, SWARM_SIZE: 8, LIMIT: 300,
    EARLY: 0.7, START: 240, BASE_INCOME: 60, MILL_GAIN: 16, MILL_COST: 70, MILL_STEP: 14, MILL_MAX: 10, QUICK_MILLS: 6, TRADE: 0.12,
    LEVEL: [1, 2, 4, 6.4, 9.4], PLATE_LVL: 0.9, PLATE_MIN: 0.25, SLOW_MOVE: 0.6, SLOW_CD: 1.3, WARD_CUT: 0.2, AROUND: 0.6,
    // Aggro: how near an enemy must come to be noticed. Melee fighters measure it from their own tile, so they hold their ground.
    // Two exceptions keep them from standing idle: an enemy level with their tile (PASS in front of it) is chased anywhere on the deck,
    // and a melee fighter answers when it, or a fighter within HELP of it or of its tile, is hit.
    // Ranged fighters answer shooters: when one hits anybody on their roof, those with nothing in range walk up until they can shoot back.
    AGGRO: { fighterMelee: 2.6, fighterRanged: 5.4, foeMelee: 3.25, foeRanged: 4.8 }, PASS: 1.3, HELP: 1.95, HELP_TIME: 1.5,
    UP_COST: [1, 2.1, 2.2, 2.7], MESH: 0.06, SELL: 0.75, PLUNDER: 0.5, BRIDGE: 7,
    // Your one act during a wave. In the last `perfect` seconds before a boss strikes, it staggers the boss, which then takes `more` damage.
    // A team `behind` by this much lamp health gets a second one. In sudden death a new one comes every `swarms` swarms, up to two in hand.
    FLARE: { edge: 4.5, rad: 2.1, stun: 1.2, boss: 0.5, perfect: 0.8, stagger: 2.5, more: 0.5, behind: 300, swarms: 2, most: 2 },
    // A bet before the wave: tougher robots on your own roof, for oil if none get past you. Each clean one in a row pays `step` more.
    DARE: { from: 2, hp: 1.3, dmg: 1.15, pay: 0.4, step: 0.5, steps: 2 }
  };

  // Three sides, two elements each. Forge (Fire, Rock) beats Wild (Leaf, Thunder), Wild beats Tide (Air, Water), Tide beats Forge.
  const SIDES = ['Forge', 'Wild', 'Tide'];
  const ELEMENTS = ['Fire', 'Leaf', 'Air', 'Rock', 'Thunder', 'Water'];
  const DEFAULT = { bat: 'Air', hog: 'Rock', rat: 'Fire', wrecker: 'Thunder' };
  const FX = {
    Fire: { burn: 0.2, time: 3 }, Water: { slow: 0.2, time: 2 }, Thunder: { every: 4, range: 4 },
    Rock: { cut: 0.15 }, Air: { push: 0.35 }, Leaf: { regen: 0.015 }
  };
  // Two elements that meet on one robot. Steam: Water on a robot with enough burns sets them all off at once, and scalds those near it.
  // Fan: Air on a burning robot passes the fire on. Shock: Thunder's jump from a wet robot reaches every wet robot around it.
  const REACT = { steam: { need: 3, rad: 1.5, near: 0.5 }, fan: { rad: 1.8 } };
  const sideOf = e => ELEMENTS.indexOf(e) % 3, side = e => SIDES[sideOf(e)];
  const counter = e => SIDES[(sideOf(e) + 2) % 3]; // the side that beats it
  function matchup(a, b) {
    if (!a || !b) return 1;
    if (Array.isArray(a)) return a.length === 2 ? Math.max(matchup(a[0], b), matchup(a[1], b)) : matchup(a[0], b);
    if (Array.isArray(b)) return b.length === 2 ? Math.min(matchup(a, b[0]), matchup(a, b[1])) : matchup(a, b[0]);
    const gap = (sideOf(b) - sideOf(a) + 3) % 3;
    return gap === 1 ? CFG.STRONG : gap === 2 ? CFG.WEAK : 1;
  }
  const power = (f, e) => (f.element[0] === e) + (f.element[1] === e);
  // The waves up to each boss share one side, so an army can be built against it. No side comes twice in a row.
  function schedule(seed, waves = WAVES.length) {
    const stream = { rng: seed | 0 }, result = [null];
    let side = Math.floor(rnd(stream) * 3);
    while (result.length <= waves) {
      for (let i = 0; i < CFG.BLOCK; i++) result.push(ELEMENTS[side + (rnd(stream) < 0.5 ? 0 : 3)]);
      side = (side + (rnd(stream) < 0.5 ? 1 : 2)) % 3;
    }
    return result.slice(0, waves + 1);
  }

  // Six jobs. Every people fills all six, each with its own fighters.
  // Every number a skill uses lives here, so the rules and the descriptions (info.js) read the same ones.
  const FIGHTERS = {
    guard: { job: 'Guard', cost: 45, hp: 300, dmg: 6, cd: 1.2, range: 0.7, speed: 2.3, plate: 3, r: 0.46, role: 'front', lure: 1.6,
      lash: { every: 4, rad: 1.9, mult: 1.6 } },
    blade: { job: 'Blade', cost: 50, hp: 155, dmg: 20, cd: 0.7, range: 0.9, speed: 3.6, plate: 0, r: 0.38, role: 'strike', air: true,
      crit: { every: 4, mult: 3 } },
    gun: { job: 'Gunner', cost: 55, hp: 85, dmg: 22, cd: 1.0, range: 5.2, speed: 2.2, plate: 0, r: 0.38, role: 'back', air: true, shot: 'gun',
      second: { mult: 0.75, far: 1 } },
    burst: { job: 'Burster', cost: 70, hp: 120, dmg: 19, cd: 1.5, range: 4.4, speed: 2.2, plate: 0, r: 0.4, role: 'back', air: true, shot: 'ring', splash: 1.7,
      slow: 1.6 },
    mender: { job: 'Mender', cost: 75, hp: 100, dmg: 9, cd: 1.1, range: 4.6, speed: 2.3, plate: 0, r: 0.36, role: 'back', air: true, shot: 'glow', heal: 21,
      ward: 2 },
    breaker: { job: 'Breaker', cost: 85, hp: 400, dmg: 66, cd: 1.6, range: 0.8, speed: 3.0, plate: 2, r: 0.5, role: 'strike',
      stun: { every: 3, time: 0.9, boss: 0.3, rad: 1.9 } }
  };

  // Home slots and combat rules for each people. quick: wave pay in a Quick match, where dear fighters have less time to pay off.
  const PEOPLES = {
    kiln: { name: 'Kiln Union', kin: 'Orcs', jobs: ['gun', 'breaker'], cost: 1.26, hp: 1.36, melee: 1.25, quick: 1.09,
      kit: { guard: 'Water', blade: 'Thunder', gun: 'Fire', burst: 'Air', mender: 'Leaf', breaker: 'Rock' },
      rage: 0.04, rageMax: 0.4, flyers: 0.65, ground: { rad: 1.6, time: 3, mult: 0.15 }, slam: { rad: 1.8, mult: 0.6 }, shield: 1.5, story: 'Foundry orcs who walked off the job and took their furnaces with them.',
      units: { guard: 'Grate Guard', blade: 'Rivet Hook', gun: 'Slag Slinger', burst: 'Bellows Hand', mender: 'Tea Boiler', breaker: 'Hammer Boss' } },
    glass: { name: 'Vitrine', kin: 'Elves', jobs: ['gun', 'guard'], hp: 0.82, guardHp: 0.95, swift: 1.25, dodge: 5, cost: 1.12, dmg: 1.14,
      kit: { guard: 'Water', blade: 'Air', gun: 'Leaf', burst: 'Fire', mender: 'Thunder', breaker: 'Rock' }, beam: { width: 0.18, secondary: 0.25 }, reflect: 0.25, shelter: { rad: 2, cut: 0.1 }, story: 'Glassmakers from the shattered greenhouse towers, dressed in what is left of the windows.',
      units: { guard: 'Pane Bearer', blade: 'Shard Dancer', gun: 'Lens Shot', burst: 'Bowl Singer', mender: 'Stem Grafter', breaker: 'Long Cutter' } },
    night: { name: 'Night Shift', kin: 'Humans', jobs: ['burst', 'breaker'], hp: 0.8, reach: 1.3, mill: 0.8, crew: 2,
      kit: { guard: 'Leaf', blade: 'Air', gun: 'Fire', burst: 'Thunder', mender: 'Water', breaker: 'Rock' }, aura: { rad: 4.9, haste: 0.40, hit: 0.7 }, pierce: true, story: 'Tram crews and medics who still turn up for work, though nobody has paid them in years.',
      units: { guard: 'Door Warden', blade: 'Track Runner', gun: 'Flare Gunner', burst: 'Siren Crank', mender: 'Shift Medic', breaker: 'Drill Hand' } },
    due: { name: 'The Overdue', kin: 'Undead', jobs: ['burst', 'mender'], cost: 0.77, hp: 0.72, dmg: 1, quick: 1.1,
      kit: { guard: 'Air', blade: 'Water', gun: 'Thunder', burst: 'Rock', mender: 'Leaf', breaker: 'Fire' },
      helper: { rad: 4, time: 6, cap: 4, power: 0.35 }, nurse: { cost: 0.2, hp: 0.35 }, rise: 0.2, story: 'The dead who still owed money. They were dug up to work it off, and quit.',
      units: { guard: 'Lid Porter', blade: 'Page Cutter', gun: 'Nail Clerk', burst: 'Toll Ringer', mender: 'Wax Nurse', breaker: 'Spade Hand' } }
  };

  const PATHS = {
    kiln: {
      gun: [{ name: 'Wide Crucible', desc: 'Wider burning pools.', rad: 2.4 }, { name: 'White Heat', desc: 'Pools burn twice as hot.', mult: 0.3 }],
      breaker: [{ name: 'Broad Hammer', desc: 'Slams reach farther.', rad: 2.7 }, { name: 'Deep Impact', desc: 'Stuns last longer, including on bosses.', stun: 1.6, bossStun: 0.7 }]
    },
    due: {
      burst: [{ name: 'Full Roll', desc: 'Raise up to six short-lived helpers.', cap: 6 }, { name: 'Heavy Debts', desc: 'Up to three helpers, each twice as strong.', cap: 3, power: 0.7 }],
      mender: [{ name: 'Small Offering', desc: 'Rescues cost half as much of the Nurse’s health.', cost: 0.1 }, { name: 'Fresh Wax', desc: 'Rescued fighters return at 65% health.', hp: 0.65 }]
    },
    glass: {
      gun: [{ name: 'Long Lens', desc: 'Beam reaches three tiles farther.', beamReach: 3.9 }, { name: 'Focal Point', desc: 'First robot in each beam takes 75% more damage.', first: 1.75 }],
      guard: [{ name: 'Silver Back', desc: 'Return 55% of damage taken.', reflect: 0.55 }, { name: 'Window Shelter', desc: 'Nearby allies take 10% less damage.', shelter: 1 }]
    },
    night: {
      burst: [{ name: 'Long Call', desc: 'Siren reaches across the roof.', rad: 8.5 }, { name: 'Double Time', desc: 'Siren grants 55% attack speed.', haste: 0.55 }],
      breaker: [{ name: 'Open Seam', desc: 'Hits permanently strip plate for the whole crew.', strip: 2 }, { name: 'Big Job', desc: 'Deal 45% more damage to bosses.', bossDamage: 1.45 }]
    }
  };
  const basePath = {};
  const pathOf = f => f.path ? PATHS[f.people][f.type][f.path - 1] : basePath;
  const reach = f => f.dim && FIGHTERS[f.type].shot ? TWISTS.dark.sight : f.type === 'burst' && PEOPLES[f.people].aura ? pathOf(f).rad || PEOPLES[f.people].aura.rad : FIGHTERS[f.type].range + (FIGHTERS[f.type].shot ? PEOPLES[f.people].reach || 0 : 0) + (pathOf(f).beamReach || 0);

  // The Tally ran the city until it woke up. These are its robots. Stats are for wave 1 and grow by HP_GROW / DMG_GROW.
  const FOES = {
    tick:    { name: 'Tallytick',  hp: 62,  dmg: 6,  cd: 1.0, range: 0.5, speed: 2.5, plate: 0, r: 0.32, bite: 9,
      huddle: { from: 6, rad: 1.5, need: 2, cut: 0.5 } },
    runner:  { name: 'Writ Runner', hp: 105, dmg: 10, cd: 1.1, range: 0.6, speed: 2.9, plate: 0, r: 0.38, bite: 13,
      vault: { from: 6, far: 1.5, land: 0.5 } },
    eye:     { name: 'Watch Eye',  hp: 80,  dmg: 9,  cd: 1.1, range: 1.2, speed: 2.7, plate: 0, r: 0.38, bite: 12, fly: true,
      light: { from: 9, more: 0.4, time: 2 } },
    shutter: { name: 'Shutterback', hp: 150, dmg: 14, cd: 1.4, range: 0.7, speed: 1.9, plate: 5, r: 0.46, bite: 18,
      shell: { from: 9, cut: 0.6 } },
    stamp:   { name: 'Stamp Gun',  hp: 105, dmg: 13, cd: 1.5, range: 4.2, speed: 2.0, plate: 1, r: 0.44, bite: 15, shot: 'spool',
      crate: { from: 7, every: 3, rad: 1.5 } },
    bailiff:  { name: 'The Bailiff',      hp: 1080, dmg: 28, cd: 1.5, range: 1.0, speed: 1.6, plate: 3, r: 1.0, bite: 130, boss: true, splash: 1.5,
      move: { kind: 'line', first: 3, every: 7, wind: 1.6, reach: 3, len: 5.5, wide: 0.75, mult: 1.8 } },
    eviction: { name: 'The Eviction',     hp: 3000, dmg: 48, cd: 1.6, range: 1.4, speed: 1.6, plate: 3, r: 1.05, bite: 190, boss: true, splash: 1.7,
      move: { kind: 'shove', first: 2, every: 6, wind: 1.6, reach: 2, rad: 3.4, mult: 1.2, push: 3.9, stun: 1 } },
    auditor:  { name: 'The Last Auditor', hp: 2150, dmg: 38, cd: 1.4, range: 1.2, speed: 1.5, plate: 4, r: 1.2, bite: 190, boss: true, splash: 1.6,
      move: { kind: 'alarm', first: 3, every: 7, wind: 1.6, reach: 2.4, rad: 3.9, stun: 1.8, heal: 0.02 } }
  };

  // A robot's skill wakes up in its `from` wave; the waves before that teach you the robot itself.
  const awake = (S, skill) => skill && S.wave >= skill.from;

  /* ---- salvage: parts pulled out of beaten robots. Before some waves you pick one of three, for the rest of the match. ----
     Each one changes what happens on your roof. Three from one set wake the set's own effect. */
  const SALVAGE = {
    tinder:  { set: 'fire', name: 'Tinderbox', burn: 1.4, time: 3 },
    spread:  { set: 'fire', name: 'Wildfire', rad: 3, most: 4 },
    trench:  { set: 'fire', name: 'Fire Trench', y: 6.2, rad: 1.05, spots: 6, share: 0.09 },
    leaky:   { set: 'storm', name: 'Leaky Roof', slow: 0.3 },
    wire:    { set: 'storm', name: 'Live Wire', every: 3, range: 4.5, jumps: 2, mult: 0.8 },
    thunder: { set: 'storm', name: 'Thunderhead', every: 4, share: 0.28, boss: 0.03, rad: 1.6, near: 0.4 },
    embers:  { set: 'lamp', name: 'Ember Jar', every: 8, most: 3 },
    magnet:  { set: 'lamp', name: 'Magnet Flare', rad: 6, stun: 0.6 },
    hot:     { set: 'lamp', name: 'Hot Flare', share: 0.23, boss: 0.05 },
    vests:   { set: 'powder', name: 'Powder Vests', rad: 2.2, mult: 0.8 },
    scrap:   { set: 'powder', name: 'Scrap Bombs', rad: 1.6, share: 0.2 },
    gate:    { set: 'powder', name: 'Gate Charge', at: 3.2, y: 3.4, rad: 3.2, share: 0.26, boss: 0.05, again: 11 },
    giant:   { set: 'crew', name: 'Growth Spurt', hp: 3.6, dmg: 3.4, size: 1.75 },
    shadow:  { set: 'crew', name: 'Shadow Crew', power: 1 },
    leap:    { set: 'crew', name: 'Rooftop Leap', at: 2.6, stun: 1.6, rad: 1.9, mult: 3, ward: 4 }
  };
  const SETS = {
    fire:   { name: 'Firestorm', burn: 2, rad: 1.1, time: 3, share: 0.06 },
    storm:  { name: 'Black Weather', bolts: 3, stun: 0.7 },
    lamp:   { name: 'Daylight', rad: 30 },
    powder: { name: 'Chain Reaction', mult: 2, rad: 1.35 },
    crew:   { name: 'Legends', n: 3 }
  };
  // Two parts that change each other. Nobody tells you which until you've found them.
  const FUSE = {
    inferno: { of: ['spread', 'scrap'], name: 'Inferno', burn: 0.035 },
    titan:   { of: ['wire', 'giant'], name: 'Storm Titan' },
    rod:     { of: ['magnet', 'thunder'], name: 'Lightning Rod', bolts: 4 },
    phoenix: { of: ['embers', 'vests'], name: 'Phoenix Crew', hp: 0.6 },
    walkers: { of: ['trench', 'leap'], name: 'Firewalkers', rad: 1.3, time: 5, share: 0.11 },
    steam:   { of: ['leaky', 'hot'], name: 'White Steam', share: 0.16, boss: 0.03, stun: 1.6 },
    twin:    { of: ['shadow', 'tinder'], name: 'Ember Twin', rad: 2.2, burn: 0.045 },
    sink:    { of: ['magnet', 'gate'], name: 'Sinkhole', rad: 6, more: 1.25 }
  };
  // Your one moment of being unstoppable. Beaten robots fill it, combos fill it faster, and you choose when.
  const OVER = { need: 60, time: 9, haste: 2.2, oil: 2, warn: 2 };
  // One burst that takes out three or more at once pays out of all proportion.
  const COMBO = { from: 3, most: 60, charge: 2 };
  const PICKS = { grow: 1.2, time: 8 }; // robots toughen up a little with every pick handed out, and you get a moment longer to choose
  const picksAt = w => w > 1 && (w % 5 === 2 || w % 5 === 4), picksBy = w => { let n = 0; for (let i = 2; i <= w; i++) if (picksAt(i)) n++; return n; };
  // Three to choose from: never one you have, and from the third time on, one of them fits what you've started.
  function deal(S, p) {
    const stream = { rng: S.seed ^ Math.imul(S.wave * 8 + p.id, 0x51ed2705) ^ 0x7a11 }, open = Object.keys(SALVAGE).filter(k => !p.own[k]), out = [];
    const take = list => { const k = list[Math.floor(rnd(stream) * list.length)]; out.push(k); open.splice(open.indexOf(k), 1); };
    const fits = open.filter(k => count(p, SALVAGE[k].set)); if (fits.length) take(fits);
    while (out.length < 3 && open.length) { const fresh = open.filter(k => !out.some(o => SALVAGE[o].set === SALVAGE[k].set)); take(fresh.length ? fresh : open); }
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd(stream) * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
  const count = (p, set) => { let n = 0; for (const k in SALVAGE) if (SALVAGE[k].set === set && p.own[k]) n++; return n; };
  const full = (p, set) => !!p.own['+' + set];

  /* ---- twists: some waves break the usual fight. Everybody gets the same one, and it's announced before you build. ---- */
  const TWISTS = {
    dark:     { name: 'Blackout', sight: 2.4, glow: 7, flares: 1 },
    stampede: { name: 'Stampede', n: 2, hp: 0.5, dmg: 0.6, speed: 1.45, most: 17 },
    colossus: { name: 'Colossus', hp: 0.62, dmg: 3.2, speed: 0.72, r: 1.05, size: 2.7, splash: 1.7, inside: 7 },
    breach:   { name: 'Break-in', share: 0.7 },
    convoy:   { name: 'Oil Run', n: 5, hp: 1.5, speed: 2.3, oil: 9, keep: 0.6 }
  };
  const fitsWave = (k, w) => { const u = WAVES[w - 1].u, n = u.reduce((a, q) => a + q[1], 0); return k === 'stampede' ? n <= TWISTS.stampede.most : k === 'colossus' ? !FOES[u[0][0]].fly : true; };
  function twists(seed, waves = WAVES.length) {
    const stream = { rng: seed ^ 0x3c6ef35f }, out = {}; let bag = [];
    for (let w = 3; w <= waves; w++) {
      if (w % 5 !== 1 && w % 5 !== 3) continue;
      if (!bag.some(k => fitsWave(k, w))) bag = bag.concat(Object.keys(TWISTS));
      const can = bag.filter(k => fitsWave(k, w)), k = can[Math.floor(rnd(stream) * can.length)];
      bag.splice(bag.indexOf(k), 1); out[w] = k;
    }
    return out;
  }
  const twistOf = S => !S.sudden && S.twists && S.twists[S.wave] || '';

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
    { u: [['bailiff', 1], ['tick', 6]], trait: 'Boss', tip: 'It marks a line, then strikes it. Don\'t line up behind your Guard.' },
    { u: [['runner', 9], ['tick', 5]], trait: 'Quick', tip: 'Runners now vault the first fighter they meet. Keep a second row.' },
    { u: [['stamp', 10]], trait: 'Shooters', tip: 'Every third shot is a crate that bursts. Spread your shooters.' },
    { u: [['tick', 30]], trait: 'Swarm', tip: 'In a huddle, single hits do half damage. Bursters break it.' },
    { u: [['eye', 14], ['shutter', 3]], trait: 'Flyers', tip: 'Whoever their light touches takes 40% more. Shoot them down first.' },
    { u: [['eviction', 1], ['runner', 6]], trait: 'Boss', tip: 'It throws all but Guards off their tiles. A Breaker\'s stun stops it.' },
    { u: [['shutter', 9], ['stamp', 4]], trait: 'Plated', tip: 'Closed shells shrug off shots until a Breaker pries them open.' },
    { u: [['tick', 24], ['eye', 10]], trait: 'Swarm', tip: 'Huddles on the ground, spotlights above.' },
    { u: [['stamp', 10], ['runner', 6]], trait: 'Shooters', tip: 'Runners vault in while crates burst behind them.' },
    { u: [['shutter', 6], ['eye', 6]], trait: 'Plated', tip: 'Breakers for the shells, shooters for the sky.' },
    { u: [['auditor', 1], ['tick', 9], ['shutter', 1]], trait: 'Boss', tip: 'Its alarm stuns everyone near and heals it. Spread out, or stun it.' },
    { u: [['runner', 13], ['stamp', 8]], trait: 'Quick', tip: 'They vault your front row. Guard your shooters.' },
    { u: [['eye', 12], ['shutter', 5]], trait: 'Flyers', tip: 'Spotlights first, then pry the shells open.' },
    { u: [['tick', 16], ['runner', 9], ['stamp', 9]], trait: 'Swarm', tip: 'A huddle in front, vaulters in it, crates behind.' },
    { u: [['stamp', 11], ['shutter', 5]], trait: 'Shooters', tip: 'Shells soak up shots while crates burst on you.' },
    { u: [['bailiff', 2], ['eye', 8]], trait: 'Boss', tip: 'Two marked lines, with spotlights above.' },
    { u: [['runner', 14], ['eye', 9], ['stamp', 5]], trait: 'Quick', tip: 'Vaulters, spotlights and crates at once.' },
    { u: [['shutter', 10], ['stamp', 6]], trait: 'Plated', tip: 'Pry the shells open, and keep your shooters apart.' },
    { u: [['eye', 14], ['stamp', 5]], trait: 'Flyers', tip: 'Cover the sky, and spread out for the crates.' },
    { u: [['tick', 21], ['shutter', 8], ['stamp', 4]], trait: 'Swarm', tip: 'Bursters for the huddle, Breakers for the shells.' },
    { u: [['auditor', 1], ['eviction', 1], ['runner', 5], ['stamp', 2]], trait: 'Boss', tip: 'One throws you together, the other stuns the crowd.' }
  ];
  const HP_GROW = 1.215, DMG_GROW = 1.14, LATE = 1.06;

  const hpScale = w => raise(HP_GROW, Math.min(14, w - 1)) * raise(LATE, Math.max(0, w - 15)), dmgScale = w => raise(DMG_GROW, Math.min(14, w - 1)) * raise(LATE, Math.max(0, w - 15));
  const plateScale = w => 1 + (w - 1) * 0.16;
  const raidCost = (type, w) => Math.round(RAIDERS[type].cost * (1 + (w - 1) * 0.16) / 5) * 5;
  const millCost = p => Math.round((CFG.MILL_COST + CFG.MILL_STEP * p.mills) * (PEOPLES[p.people].mill || 1));
  const cost = (type, people) => Math.round(FIGHTERS[type].cost * (PEOPLES[people]?.cost || 1));
  const upCost = f => f.lvl >= CFG.LEVEL.length ? Infinity : Math.round(cost(f.type, f.people) * CFG.UP_COST[f.lvl - 1]);
  const bountyPool = w => 50 + 9 * w;
  const millMax = S => S.waves === CFG.QUICK ? CFG.QUICK_MILLS : CFG.MILL_MAX;
  // Every raid you send opens a route for your oil: part of its price comes back with each wave's pay, for good.
  const tradeOf = (type, w) => Math.max(1, Math.round(raidCost(type, w) * CFG.TRADE));
  const income = p => CFG.BASE_INCOME + p.mills * CFG.MILL_GAIN + (p.trade || 0);

  function rnd(S) { // mulberry32, state kept in S
    let t = (S.rng = (S.rng + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  const cellX = c => (c - (CFG.COLS - 1) / 2) * CFG.CELL;
  const cellY = r => CFG.GRID_Y + (r + 0.5) * CFG.CELL;

  /* players: [{name, ai:null|'easy'|'normal'|'hard', boost}] ; 0,1 = team 0 and 2,3 = team 1 */
  function offers(seed, waves = WAVES.length) {
    const stream = { rng: seed ^ 0x516ad }, out = {};
    WAVES.forEach((w, i) => { // one boss of each side, in any order
      if (i >= waves || w.trait !== 'Boss') return;
      const bag = SIDES.map((_, n) => ELEMENTS[n + (rnd(stream) < 0.5 ? 0 : 3)]);
      out[i + 1] = Array.from(SIDES, () => bag.splice(Math.floor(rnd(stream) * bag.length), 1)[0]);
    });
    return out;
  }
  function initJobs(p) {
    const who = PEOPLES[p.people];
    p.jobs = Object.fromEntries(Object.keys(FIGHTERS).map(type => [type, [who.kit[type]]]));
    p.pick = null; p.shards = []; p.stats.shards = 0; p.bossesLeft = 0;
    p.own = {}; p.deal = null; p.fell = 0; p.sky = 0; p.boom = 0; p.jump = 0; p.glow = 0; p.did = {}; p.charge = 0; p.over = 0;
  }
  function waveElement(S, lane, w = S.wave) {
    return S.offers[w] ? (w === S.wave && S.players[lane].pick) || S.offers[w][0] : S.elements[w];
  }
  function bossScale(p, element) {
    const who = PEOPLES[p.people];
    let count = 0;
    for (const e of p.shards) if (e === element) count++;
    // The element a job starts with is not an earned shard.
    for (const job in p.jobs) for (const e of p.jobs[job]) if (e === element) count++;
    for (const job in who.kit) if (who.kit[job] === element) count--;
    return 1 + count * CFG.BOSS_STEP;
  }

  function create(seed, players, waves = WAVES.length) {
    if (waves !== WAVES.length && waves !== CFG.QUICK) throw new RangeError('Choose Full or Quick.');
    const S = {
      v: 5, seed, waves, ground: [], offers: offers(seed, waves), twists: twists(seed, waves), elements: schedule(seed, waves), sudden: false, swarm: 0, rng: seed | 0, tick: 0, phase: 'build', wave: 1, clock: CFG.FIRST_BUILD, battleT: 0, nextId: 1,
      teams: [0, 1].map(() => ({ core: CFG.CORE, max: CFG.CORE, leaks: 0, zap: 0 })),
      players: players.map((p, i) => ({
        id: i, team: i >> 1, name: p.name, people: p.people || Object.keys(PEOPLES)[i], ai: p.ai || null, boost: (p.boost || 1) * (waves === CFG.QUICK && PEOPLES[p.people || Object.keys(PEOPLES)[i]].quick || 1), brass: CFG.START, mills: 0, trade: 0, ready: false, flares: 0, dare: false, dares: 0, held: 0,
        incoming: [], stats: { built: 0, kills: 0, leaks: 0, raids: 0, plunder: 0, earned: 0 }
      })),
      units: [], shots: [], queue: [], result: null, events: []
    };
    S.players.forEach(initJobs);
    return S;
  }
  const emit = (S, e) => { if (S.events) S.events.push(e); };

  // One place that works out what a fighter or a machine is worth. The rules and the descriptions both use it.
  function fighterStats(type, people, lvl) {
    const d = FIGHTERS[type], m = CFG.LEVEL[lvl - 1], who = PEOPLES[people];
    return { hp: Math.round(d.hp * m * (type === 'guard' && who.guardHp || who.hp || 1)), dmg: d.dmg * m * (who.dmg || 1) * (d.shot ? 1 : who.melee || 1) * (type === 'burst' && who.aura ? who.aura.hit : 1), plate: d.plate * (1 + (lvl - 1) * CFG.PLATE_LVL), haste: who.swift || 1, heal: (d.heal || 0) * m };
  }
  // A Quick match leaves its oil for fighters instead of pumps, so from wave 6 its robots toughen up faster.
  function foeStats(d, w, quick) { return { hp: Math.round(d.hp * hpScale(w) * raise(PICKS.grow, picksBy(w)) * (quick && w > 5 ? 1 + (w - 5) * CFG.QUICK_HP : 1)), dmg: d.dmg * dmgScale(w), plate: d.plate * plateScale(w) }; }

  function setStats(f) {
    const v = fighterStats(f.type, f.people, f.lvl);
    f.max = f.hp = v.hp; f.haste = v.haste; f.dmg = v.dmg; f.plate = v.plate;
  }
  function rest(f) {
    f.x = f.px = cellX(f.c); f.y = f.py = cellY(f.r0); f.dead = false; f.hp = f.max;
    f.rage = 0; f.shield = 0; f.nursed = false; f.chain = 0;
    f.cdT = 0; f.tid = 0; f.stun = 0; f.slow = 0; f.guard = 0; f.hits = 0; f.look = 0; f.moving = false; f.rose = false; f.call = 0; f.callT = 0; f.sing = 0; f.dodged = 0; f.lit = 0; f.ashes = false;
  }
  const place = f => { f.x = f.px = cellX(f.c); f.y = f.py = cellY(f.r0); };
  const fightersOf = (S, pid) => S.units.filter(u => u.f && u.lane === pid);

  function command(S, pid, cmd) {
    const p = S.players[pid], no = why => ({ ok: false, why });
    if (!p || S.phase === 'over') return no('The match is over.');
    const pay = n => { if (p.brass < n) return false; p.brass -= n; return true; };
    if (cmd.k === 'boss') {
      if (S.phase !== 'build' || S.sudden || !S.offers[S.wave]?.includes(cmd.element)) return no('Choose a boss on offer.');
      p.pick = cmd.element;
      return { ok: true };
    }
    if (cmd.k === 'shard') {
      const i = p.shards.indexOf(cmd.element);
      if (S.phase !== 'build' || i < 0 || !Object.hasOwn(FIGHTERS, cmd.type)) return no('Choose a saved shard and a job between waves.');
      const job = p.jobs[cmd.type];
      if (job.length >= CFG.SLOTS) return no('That job is full.');
      job.push(p.shards.splice(i, 1)[0]);
      for (const f of fightersOf(S, pid)) if (f.type === cmd.type) f.element = job.slice();
      return { ok: true };
    }
    if (cmd.k === 'build') {
      const d = FIGHTERS[cmd.type], { c, r } = cmd;
      if (!Object.hasOwn(FIGHTERS, cmd.type) || !(c >= 0 && c < CFG.COLS && r >= 0 && r < CFG.ROWS) || c % 1 || r % 1) return no('Pick a tile on your deck.');
      if (S.phase !== 'build') return no('You can place fighters between waves.');
      if (S.units.some(u => u.f && u.lane === pid && u.c === c && u.r0 === r)) return no('That tile is taken.');
      const price = cost(cmd.type, p.people);
      if (!pay(price)) return no('Not enough oil.');
      const f = { id: S.nextId++, f: true, lane: pid, people: p.people, type: cmd.type, element: p.jobs[cmd.type].slice(), lvl: 1, c, r0: r, r: d.r, spent: price, born: S.wave, fresh: price };
      setStats(f); rest(f); S.units.push(f); p.stats.built++;
      emit(S, { e: 'build', id: f.id, lane: pid, x: f.x, y: f.y });
      return { ok: true, id: f.id };
    }
    // Between waves a fighter goes to any tile of yours, for free. If somebody stands there, the two swap.
    if (cmd.k === 'move') {
      const f = S.units.find(u => u.id === cmd.id && u.f && u.lane === pid), { c, r } = cmd;
      if (!f) return no('That fighter is gone.');
      if (S.phase !== 'build') return no('You can move fighters between waves.');
      if (!(c >= 0 && c < CFG.COLS && r >= 0 && r < CFG.ROWS) || c % 1 || r % 1) return no('Pick a tile on your deck.');
      const other = S.units.find(u => u.f && u.lane === pid && u.c === c && u.r0 === r);
      if (other === f) return { ok: true };
      if (other) { other.c = f.c; other.r0 = f.r0; place(other); }
      f.c = c; f.r0 = r; place(f);
      emit(S, { e: 'shift', id: f.id, lane: pid, x: f.x, y: f.y, swap: other ? other.id : 0 });
      return { ok: true };
    }
    if (cmd.k === 'up' || cmd.k === 'sell' || cmd.k === 'path') {
      const f = S.units.find(u => u.id === cmd.id && u.f && u.lane === pid);
      if (!f) return no('That fighter is gone.');
      if (S.phase !== 'build') return no('You can change fighters between waves.');
      const special = PATHS[f.people]?.[f.type];
      const validPath = cmd.path === 1 || cmd.path === 2;
      if (cmd.k === 'path') {
        if (!special || f.lvl < 3 || f.path || !validPath) return no('No free path available.');
        f.path = cmd.path;
        return { ok: true };
      }
      if (cmd.k === 'up') {
        const choose = special && f.lvl === 2;
        if (choose ? !validPath : cmd.path != null) return no('Choose a path only at level 3.');
        if (special && f.lvl >= 3 && !f.path) return no('Choose your free path first.');
        if (f.lvl >= CFG.LEVEL.length) return no('Already at the top level.');
        const cost = upCost(f);
        if (!pay(cost)) return no('Not enough oil.');
        if (choose) f.path = cmd.path;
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
      if (S.sudden) return no('No more income.');
      if (p.mills >= millMax(S)) return no('All your pumps are built.');
      if (!pay(millCost(p))) return no('Not enough oil.');
      p.mills++; emit(S, { e: 'mill', lane: pid });
      return { ok: true };
    }
    if (cmd.k === 'raid') {
      const t = S.players[cmd.target];
      if (!Object.hasOwn(RAIDERS, cmd.type) || !t || t.team === p.team) return no('Pick a rival to raid.');
      const lands = S.phase === 'build' ? S.wave : S.wave + 1;
      if (lands < 2) return no('Raids open after the first wave.');
      const instant = S.sudden && S.phase === 'battle';
      if (t.incoming.length >= 14) return no('Their gate is full for this wave.');
      const cost = raidCost(cmd.type, S.wave);
      if (!pay(cost)) return no('Not enough oil.');
      if (instant) S.units.push({ ...makeFoe(S, t.id, cmd.type, S.wave, pid), cost });
      else t.incoming.push({ type: cmd.type, from: pid, cost });
      p.stats.raids++; if (!S.sudden) p.trade += tradeOf(cmd.type, S.wave);
      emit(S, { e: 'raid', from: pid, to: cmd.target, type: cmd.type });
      return { ok: true };
    }
    if (cmd.k === 'salvage') {
      if (!p.deal || !p.deal.includes(cmd.pick)) return no('Pick one of the three on offer.');
      p.own[cmd.pick] = 1; p.deal = null;
      const set = SALVAGE[cmd.pick].set, whole = count(p, set) === 3; if (whole) p.own['+' + set] = 1;
      let fuse = ''; for (const k in FUSE) if (FUSE[k].of.includes(cmd.pick) && FUSE[k].of.every(q => p.own[q])) { p.own['*' + k] = 1; fuse = k; }
      if (S.phase === 'battle') { if (cmd.pick === 'trench') trench(S, p); }
      emit(S, { e: 'salvage', lane: pid, pick: cmd.pick, whole: whole ? set : '', fuse });
      return { ok: true };
    }
    if (cmd.k === 'over') {
      if (S.phase !== 'battle') return no('Save it for the wave.');
      if (p.charge < OVER.need) return no('Beat more robots to fill it.');
      p.charge = 0; p.over = OVER.time; for (const f of S.units) if (f.f && f.lane === pid && !f.dead) f.stun = 0;
      emit(S, { e: 'over-on', lane: pid });
      return { ok: true };
    }
    if (cmd.k === 'dare') {
      if (S.phase !== 'build' || S.sudden || S.wave < CFG.DARE.from) return no('You can take a dare between waves.');
      p.dare = !p.dare;
      return { ok: true };
    }
    if (cmd.k === 'flare') { // the spot comes in tenths, from the left edge and from the gate
      if (S.phase !== 'battle') return no('Save your flare for the wave.');
      if (!(cmd.x >= 0 && cmd.y >= 0)) return no('Aim at your own roof.');
      if (p.flares < 1) return no('No flare left this wave.');
      { const x = cmd.x / 10 - CFG.FLARE.edge, y = cmd.y / 10; p.flares--; burst(S, p, x, y, () => flare(S, pid, x, y)); }
      return { ok: true };
    }
    if (cmd.k === 'ready') {
      if (S.phase !== 'build') return no('The wave is already here.');
      if (!p.ready && !S.sudden && S.clock > 3) { const got = Math.floor(S.clock * CFG.EARLY); p.brass += got; p.stats.earned += got; emit(S, { e: 'early', lane: pid, got }); }
      p.ready = true;
      if (S.players.every(q => q.ai || q.ready)) S.clock = Math.min(S.clock, 2);
      return { ok: true };
    }
    return no('Unknown command.');
  }
  const darePay = (p, w) => Math.round(bountyPool(w) * CFG.DARE.pay * (1 + Math.min(CFG.DARE.steps, p.dares) * CFG.DARE.step));
  function flare(S, lane, x, y) {
    const m = CFG.FLARE, p = S.players[lane], own = p.own, wide = full(p, 'lamp'), rad = wide ? SETS.lamp.rad : m.rad; let perfect = false;
    if (twistOf(S) === 'dark') p.glow = TWISTS.dark.glow;
    for (const u of S.units) {
      if (u.f || u.dead || u.run > 0 || u.lane !== lane) continue;
      const d = defOf(u), gap = away(u.x - x, u.y - y), pulled = own.magnet && !d.boss && (wide || gap <= SALVAGE.magnet.rad);
      if (pulled) { u.x = u.px = x + (u.x - x) * 0.18; u.y = u.py = Math.max(0, y + (u.y - y) * 0.18); u.stun = Math.max(u.stun, SALVAGE.magnet.stun); }
      if (!pulled && gap > rad + u.r) continue;
      if (own.hot) { share(S, u, SALVAGE.hot.share, SALVAGE.hot.boss, 'hot'); if (u.dead) continue; light(S, u, u.max * 0.04); }
      if (!d.boss) { u.stun = Math.max(u.stun, u.big ? m.boss : m.stun); if (u.from < 0 && d.shell) u.used = 1; continue; }
      if (u.wind > 0) {
        if (u.wind <= m.perfect + 1e-9) { perfect = true; u.stun = Math.max(u.stun, m.stagger); u.open = m.stagger; }
        u.wind = 0; u.ringT = d.move.every;
        if (!u.open) emit(S, { e: 'broke', id: u.id, lane, x: u.x, y: u.y, flare: true });
      }
      u.stun = Math.max(u.stun, m.boss);
    }
    if (own['*steam']) for (const u of S.units) if (!u.f && !u.dead && !(u.run > 0) && u.lane === lane && u.y > 1) { if (!defOf(u).boss && !u.big) u.stun = Math.max(u.stun, FUSE.steam.stun); share(S, u, FUSE.steam.share, FUSE.steam.boss, 'hot'); }
    if (own['*rod']) for (const u of S.units.filter(q => !q.f && !q.dead && !(q.run > 0) && q.lane === lane).sort((a, b) => away(a.x - x, a.y - y) - away(b.x - x, b.y - y) || a.id - b.id).slice(0, FUSE.rod.bolts)) if (!u.dead) bolt(S, p, u);
    emit(S, { e: 'flare', lane, x, y, perfect, wide, pull: !!own.magnet, hot: !!own.hot, steam: !!own['*steam'] });
  }

  /* ---- what salvage does ---- */
  const note = (S, lane, k, n) => { const did = S.players[lane].did; did[k] = (did[k] || 0) + n; };
  // Damage as a part of the robot's own health, so it stays worth having in late waves.
  function share(S, u, part, boss, k) { const n = u.max * (defOf(u).boss || u.big ? boss : part); note(S, u.lane, k, Math.min(n, u.hp)); tickDamage(S, u, n); }
  function light(S, u, dmg) { if (!u.burns) u.burns = []; u.burns.push({ left: SALVAGE.tinder.time, next: S.tick + 1 / CFG.DT, dmg }); }
  function trench(S, p) {
    const t = SALVAGE.trench; for (let i = 0; i < t.spots; i++) S.ground.push({ lane: p.id, x: (i - (t.spots - 1) / 2) * 1.32, y: t.y, rad: t.rad, left: 1e6, share: t.share, dmg: 0, element: null });
  }
  // Counts what falls inside one burst, chains included.
  function burst(S, p, x, y, act) {
    if (p.tally != null) return act();
    p.tally = 0; act(); const n = p.tally; delete p.tally;
    if (n < COMBO.from) return;
    const got = Math.min(COMBO.most, n * n); p.brass += got; p.stats.earned += got; if (p.charge < OVER.need && !(p.over > 0)) { p.charge = Math.min(OVER.need, p.charge + (n - 2) * COMBO.charge); if (p.charge === OVER.need) emit(S, { e: 'over-ready', lane: p.id }); }
    emit(S, { e: 'combo', lane: p.id, x, y, n, got });
  }
  // Everything that blows up goes through here. An explosion can set off the next one.
  function explode(S, lane, x, y, rad, k, of) {
    burst(S, S.players[lane], x, y, () => boom(S, lane, x, y, rad, k, of));
  }
  function boom(S, lane, x, y, rad, k, of) {
    const own = S.players[lane].own, big = !!own['+powder']; if (big) rad *= SETS.powder.rad;
    emit(S, { e: 'boom', lane, x, y, rad });
    for (const u of S.units) {
      if (u.f || u.dead || u.run > 0 || u.lane !== lane || away(u.x - x, u.y - y) > rad + u.r) continue;
      const n = of(u) * (big ? SETS.powder.mult : 1); note(S, lane, k, Math.min(n, u.hp)); tickDamage(S, u, n); if (own['*inferno'] && !u.dead) light(S, u, u.max * FUSE.inferno.burn);
    }
  }
  function bolt(S, p, t) { burst(S, p, t.x, t.y, () => strikeDown(S, p, t)); }
  function strikeDown(S, p, t) {
    const m = SALVAGE.thunder, x = t.x, y = t.y; emit(S, { e: 'sky', lane: p.id, x, y });
    for (const o of S.units) {
      if (o.f || o.dead || o.run > 0 || o.lane !== p.id || o !== t && away(o.x - x, o.y - y) > m.rad + o.r) continue;
      if (full(p, 'storm') && !defOf(o).boss && !o.big) o.stun = Math.max(o.stun, SETS.storm.stun);
      share(S, o, o === t ? m.share : m.share * m.near, o === t ? m.boss : m.boss * m.near, 'thunder');
    }
  }
  function wire(S, src, t, base) {
    const m = SALVAGE.wire, p = S.players[t.lane], hit = [t]; let from = t;
    for (let i = 0; i < m.jumps * (full(p, 'storm') ? 2 : 1) * (src.big && p.own['*titan'] ? 2 : 1); i++) {
      let next = null, near = m.range;
      for (const o of S.units) { if (o.f || o.dead || o.run > 0 || o.lane !== t.lane || hit.includes(o)) continue; const gap = away(o.x - from.x, o.y - from.y); if (gap <= near) { near = gap; next = o; } }
      if (!next) return;
      emit(S, { e: 'arc', lane: t.lane, x: from.x, y: from.y, tx: next.x, ty: next.y });
      if (full(p, 'storm') && !defOf(next).boss && !next.big) next.stun = Math.max(next.stun, SETS.storm.stun);
      const was = next.hp; hurt(S, next, base * m.mult, src, 'jump'); note(S, t.lane, 'wire', was - Math.max(0, next.hp)); hit.push(next); from = next;
    }
  }
  // Runs every tick of a wave, for one roof.
  function salvage(S, p, lane, dt) {
    const own = p.own; if (p.glow > 0) p.glow -= dt;
    if (p.over > 0) { const was = p.over; p.over -= dt; if (was > OVER.warn && p.over <= OVER.warn) emit(S, { e: 'over-warn', lane: p.id }); if (p.over <= 0) emit(S, { e: 'over-off', lane: p.id }); }
    if (own['*twin'] && S.tick % 10 === 0) for (const f of lane) if (f.shade && !f.dead) for (const u of lane) if (!u.f && !u.dead && !(u.run > 0) && away(u.x - f.x, u.y - f.y) <= FUSE.twin.rad + u.r) light(S, u, u.max * FUSE.twin.burn / (defOf(u).boss || u.big ? 6 : 1));
    if (own.leaky) for (const u of lane) if (!u.f && !u.dead && !(u.run > 0) && u.y > 2) { u.wet = Math.max(u.wet || 0, 0.5); u.chill = Math.max(u.chill || 0, SALVAGE.leaky.slow); }
    if (own.thunder && (p.sky -= dt) <= 0) {
      p.sky = SALVAGE.thunder.every; const hit = [];
      for (let i = 0; i < (full(p, 'storm') ? SETS.storm.bolts : 1); i++) { let t = null; for (const u of lane) if (!u.f && !u.dead && !(u.run > 0) && u.y > 1.5 && !hit.includes(u) && (!t || u.hp > t.hp)) t = u; if (!t) break; hit.push(t); bolt(S, p, t); }
    }
    if (own.gate && p.boom > 0 && (p.boom -= dt) <= 0) { const m = SALVAGE.gate, sink = own['*sink']; p.boom = m.again; if (sink) { for (const u of lane) if (!u.f && !u.dead && !(u.run > 0) && !defOf(u).boss && !u.big && away(u.x, u.y - m.y) <= FUSE.sink.rad) { u.x = u.px = u.x * 0.2; u.y = u.py = m.y + (u.y - m.y) * 0.2; } emit(S, { e: 'sink', lane: p.id, x: 0, y: m.y }); } explode(S, p.id, 0, m.y, m.rad, 'gate', u => u.max * (defOf(u).boss || u.big ? m.boss : m.share) * (sink ? FUSE.sink.more : 1)); }
    if (own.leap && p.jump > 0 && (p.jump -= dt) <= 0) {
      const m = SALVAGE.leap, prey = lane.filter(u => !u.f && !u.dead && !(u.run > 0) && !defOf(u).fly && u.y > 1); let i = 0;
      if (!prey.length) p.jump = 0.5; else for (const f of lane) {
        if (!f.f || f.dead || f.type !== 'blade' && f.type !== 'breaker' || f.helper && !f.shade) continue;
        const t = prey[i++ % prey.length], y = f.y, x = f.x; f.x = f.px = Math.max(-CFG.HALF_W, Math.min(CFG.HALF_W, t.x + (i % 2 ? 0.7 : -0.7))); f.y = f.py = t.y + 0.7; f.tid = t.id; f.look = 0.3; f.cdT = 0.35; f.stun = 0.35; f.guard = m.ward;
        if (own['*walkers']) { const w = FUSE.walkers; S.ground.push({ lane: p.id, x: f.x, y: f.y, rad: w.rad, left: w.time, share: w.share, dmg: 0, element: null }); }
        emit(S, { e: 'leap', id: f.id, lane: p.id, x, y, tx: f.x, ty: f.y, time: 0.35 });
        for (const u of lane) if (!u.f && !u.dead && !(u.run > 0) && !defOf(u).fly && away(u.x - f.x, u.y - f.y) <= m.rad + u.r) { if (!defOf(u).boss && !u.big) u.stun = Math.max(u.stun, m.stun); const was = u.hp; hurt(S, u, f.dmg * m.mult, f, 'slam'); note(S, p.id, 'leap', was - Math.max(0, u.hp)); }
      }
    }
  }
  // Before a wave: giants grow and shadows step out.
  function muster(S, p) {
    const own = p.own, mine = fightersOf(S, p.id).filter(f => !f.helper).sort((a, b) => b.spent - a.spent || a.id - b.id), n = full(p, 'crew') ? SETS.crew.n : 1;
    p.sky = 1.5; p.boom = own.gate ? SALVAGE.gate.at : 0; p.jump = own.leap ? SALVAGE.leap.at : 0; p.glow = 0; p.did = {}; if (own.trench) trench(S, p);
    if (own.giant) for (const f of mine.slice(0, n)) { const g = SALVAGE.giant; f.max = f.hp = Math.round(f.max * g.hp); f.dmg *= g.dmg; f.r = FIGHTERS[f.type].r * 1.45; f.big = g.size; }
    if (own.shadow) for (const f of mine.slice(0, n)) {
      const m = SALVAGE.shadow, side = f.c < CFG.COLS - 1 ? 1 : -1, h = { ...f, id: S.nextId++, helper: true, shade: true, life: 1e6, element: f.element.slice() };
      h.max = h.hp = Math.round(f.max * m.power); h.dmg = f.dmg * m.power; h.x = h.px = f.x + side * CFG.CELL * 0.6; h.y = h.py = f.y + 0.35; S.units.push(h);
    }
  }

  // Money spent this build phase comes back in full, older money at 75%.
  function refund(S, f) {
    const fresh = f.born === S.wave && S.phase === 'build' ? f.fresh : 0;
    return Math.round(fresh + (f.spent - fresh) * CFG.SELL);
  }

  function makeFoe(S, lane, type, w, from, mod) {
    const d = from == null ? FOES[type] : RAIDERS[type];
    let { hp, dmg, plate } = foeStats(d, w, S.waves === CFG.QUICK);
    const element = from == null ? waveElement(S, lane, w) : DEFAULT[type];
    if (d.boss) hp = Math.round(hp * bossScale(S.players[lane], element));
    if (from == null && S.players[lane].dare) { hp = Math.round(hp * CFG.DARE.hp); dmg *= CFG.DARE.dmg; }
    // Older saves mid-battle finish that wave on their original stream.
    const stream = from == null && S.robots ? S.robots[lane] : S;
    let x = d.boss ? 0 : (rnd(stream) - 0.5) * 6.2;
    const u = {
      id: S.nextId++, f: false, lane, type, element, from: from == null ? -1 : from, x, y: 0, px: x, py: 0, r: d.r, hp, max: hp, dmg,
      plate, cdT: 0.3, tid: 0, stun: 0, slow: 0, guard: 0, hits: 0, look: 0, run: 0, ringT: d.move ? d.move.first : 0, wind: 0, wx: 0, wy: 0, used: 0, open: 0, dead: false, moving: true
    };
    if (mod === 'half') { const m = TWISTS.stampede; u.hp = u.max = Math.round(hp * m.hp); u.dmg = dmg * m.dmg; u.pace = m.speed; u.worth = 1 / m.n; u.size = 0.86; }
    if (mod === 'side') { u.x = u.px = (rnd(stream) < 0.5 ? -1 : 1) * (CFG.HALF_W + 0.1); u.y = u.py = CFG.GRID_Y + CFG.CELL * (1.6 + rnd(stream) * 3.4); u.stun = 0.5; emit(S, { e: 'breach', lane, x: u.x, y: u.y }); }
    if (mod === 'gold') { const m = TWISTS.convoy; u.hp = u.max = Math.round(hp * m.hp); u.pace = m.speed; u.gold = m.oil; u.x = u.px = x * 0.5; }
    if (mod === 'inside') { u.hp = u.max = Math.round(hp * 0.8); u.worth = 0; }
    if (mod && mod.sum) { const m = TWISTS.colossus; u.hp = u.max = Math.round(mod.sum * m.hp); u.dmg = dmg * m.dmg; u.pace = m.speed; u.big = u.size = m.size; u.r = m.r; u.x = u.px = 0; u.used = 1; u.toll = mod.toll; }
    return u;
  }
  const defOf = u => u.f ? FIGHTERS[u.type] : u.from >= 0 ? RAIDERS[u.type] : FOES[u.type];

  const SWARM = ['runner', 'tick', 'shutter', 'eye', 'stamp'];
  function swarm(S) {
    const size = CFG.SWARM_SIZE + S.swarm++;
    if (S.swarm > 1 && S.swarm % CFG.FLARE.swarms === 1) for (const p of S.players) p.flares = Math.min(CFG.FLARE.most, p.flares + 1);
    const scale = raise(CFG.SWARM_GROW, S.swarm - 1);
    for (const p of S.players) for (let i = 0; i < size; i++) {
      const type = SWARM[i % SWARM.length];
      const u = makeFoe(S, p.id, type, S.wave, null);
      u.hp = u.max = Math.round(u.max * scale); u.dmg *= scale;
      u.y = u.py = -Math.floor(i / 5);
      S.units.push(u);
    }
  }

  const adjacent = (a, b) => a.lane === b.lane && Math.abs(a.c - b.c) + Math.abs(a.r0 - b.r0) === 1;
  function loseNeighbor(S, fallen) {
    for (const f of S.units) if (f.f && !f.dead && adjacent(f, fallen)) f.mesh--;
  }

  function startBattle(S) {
    S.phase = 'battle'; S.battleT = 0; S.queue = [];
    const round = S.sudden ? S.waves + 1 : S.wave;
    S.robots = S.players.map(p => ({ rng: S.seed ^ Math.imul(round * 4 + p.id, 0x9e3779b9) }));
    const w = WAVES[S.wave - 1];
    for (const p of S.players) {
      if (!S.sudden && S.offers[S.wave]) {
        p.pick = waveElement(S, p.id);
        p.bossesLeft = w.u.reduce((n, [k, count]) => n + (FOES[k].boss ? count : 0), 0);
      }
      const own = S.teams[p.team], other = S.teams[1 - p.team];
      p.flares = (other.core - own.core >= CFG.FLARE.behind ? 2 : 1) + (twistOf(S) === 'dark' ? TWISTS.dark.flares : 0); p.held = p.stats.leaks;
      let at = 0.6;
      const list = [];
      if (!S.sudden) for (const [type, n] of w.u) for (let i = 0; i < n; i++) list.push({ type, from: null });
      if (list.length && !FOES[list[0].type].boss) for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd(S.robots[p.id]) * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      const twist = twistOf(S);
      if (twist === 'stampede') for (const q of list.slice()) { q.mod = 'half'; for (let i = 1; i < TWISTS.stampede.n; i++) list.push({ ...q }); }
      if (twist === 'breach') list.forEach((q, i) => { if ((i * 7 + 3) % 10 < TWISTS.breach.share * 10) q.mod = 'side'; });
      if (twist === 'colossus') { let sum = 0, toll = 0; for (const q of list) { const d = FOES[q.type]; sum += foeStats(d, S.wave, S.waves === CFG.QUICK).hp; toll += d.bite; } list.splice(0, list.length, { type: w.u[0][0], from: null, mod: { sum, toll } }); }
      if (twist === 'convoy') { list.splice(Math.ceil(list.length * TWISTS.convoy.keep)); for (let i = 0; i < TWISTS.convoy.n; i++) list.splice(Math.floor((i + 1) * list.length / (TWISTS.convoy.n + 1)), 0, { type: 'shutter', from: null, mod: 'gold' }); }
      p.waveCount = list.length;
      for (const q of p.incoming) list.push(q);
      for (const q of list) {
        S.queue.push({ at, lane: p.id, type: q.type, from: q.from, cost: q.cost || 0, ...(q.mod ? { mod: q.mod } : {}) });
        at += Math.min(0.42, (twist === 'stampede' ? 2.4 : 6.5) / list.length);
      }
      p.incoming = []; p.ready = false;
    }
    for (const p of S.players) muster(S, p);
    for (const f of S.units) {
      let n = 0;
      for (const g of S.units) if (adjacent(g, f)) n++;
      f.mesh = n;
    }
    if (S.sudden) {
      S.started = S.tick;
      for (const t of S.teams) {
        t.before = t.leaks; t.zap = 0;
        if (CFG.EQUALIZE) t.core = t.max;
      }
      swarm(S);
    }
    emit(S, { e: 'wave', wave: S.wave });
  }

  function endBattle(S) {
    for (const p of S.players) {
      if (S.offers[S.wave] && p.bossesLeft === 0) {
        p.shards.push(p.pick); p.stats.shards++;
        emit(S, { e: 'shard', lane: p.id, element: p.pick });
      }
      if (S.wave !== S.waves) p.pick = null;
      if (p.dare) {
        const won = p.stats.leaks === p.held, pay = won ? darePay(p, S.wave) : 0;
        p.dares = won ? p.dares + 1 : 0; p.dare = false; p.brass += pay; p.stats.earned += pay;
        emit(S, { e: 'dare', lane: p.id, won, got: pay });
      }
      p.flares = 0;
      const got = Math.round(income(p) * p.boost);
      p.brass += got; p.stats.earned += got;
      emit(S, { e: 'pay', lane: p.id, got });
    }
    S.shots = []; S.ground = [];
    S.units = S.units.filter(u => u.f && !u.helper);
    for (const f of S.units) if (f.big) { f.big = 0; f.r = FIGHTERS[f.type].r; setStats(f); }
    S.units.forEach(rest); S.units.forEach(f => { f.dim = false; });
    if (S.wave === S.waves) {
      S.sudden = true;
      for (const f of S.units) f.fresh = 0;
    } else S.wave++;
    for (const p of S.players) if (p.over > 0) { p.over = 0; emit(S, { e: 'over-off', lane: p.id }); }
    S.phase = 'build'; S.clock = S.waves === CFG.QUICK ? CFG.QUICK_BUILD : CFG.BUILD;
    if (!S.sudden && picksAt(S.wave)) { S.clock += PICKS.time; for (const p of S.players) if (!p.deal) p.deal = deal(S, p); }
    emit(S, { e: 'build-phase', wave: S.wave });
  }
  // Resolve both bridges together. Only leaks start afresh in sudden death.
  function finish(S) {
    const [a, b] = S.teams;
    let diff = a.core - b.core, by = 'core';
    if (!diff) { diff = b.leaks - (b.before || 0) - a.leaks + (a.before || 0); by = 'leaks'; }
    for (const key of ['kills', 'earned']) {
      if (diff) break;
      by = key;
      for (const p of S.players) diff += p.stats[key] * (p.team ? -1 : 1);
    }
    const win = diff > 0 ? 0 : diff < 0 ? 1 : -1;
    S.phase = 'over';
    S.result = { win, wave: S.wave, by: diff ? by : 'draw' };
    emit(S, { e: 'over', win });
  }

  function steam(S, t) {
    let left = 0; for (const b of t.burns) left += b.left * b.dmg;
    t.burns = [];
    emit(S, { e: 'react', kind: 'steam', lane: t.lane, x: t.x, y: t.y });
    for (const o of S.units) if (o !== t && !o.f && !o.dead && !o.run && o.lane === t.lane && away(o.x - t.x, o.y - t.y) <= REACT.steam.rad) tickDamage(S, o, left * REACT.steam.near);
    tickDamage(S, t, left);
  }
  function fan(S, t) {
    let other = null, distance = REACT.fan.rad;
    for (const o of S.units) {
      if (o.f || o.dead || o.run || o === t || o.lane !== t.lane || o.burns && o.burns.length) continue;
      const gap = away(o.x - t.x, o.y - t.y);
      if (gap <= distance) { other = o; distance = gap; }
    }
    if (!other) return;
    other.burns = [{ left: FX.Fire.time, next: S.tick + 1 / CFG.DT, dmg: t.burns[t.burns.length - 1].dmg }];
    emit(S, { e: 'react', kind: 'fan', lane: t.lane, x: t.x, y: t.y, tx: other.x, ty: other.y });
  }
  // Secondary damage never starts a new chain. Burns store final damage, not a live attacker.
  function effects(S, src, t, hit, base) {
    const fire = power(src, 'Fire'), water = power(src, 'Water'), air = power(src, 'Air'), thunder = power(src, 'Thunder');
    if (fire) {
      if (!t.burns) t.burns = [];
      t.burns.push({ left: FX.Fire.time, next: S.tick + 1 / CFG.DT, dmg: hit * fire * FX.Fire.burn / FX.Fire.time });
    }
    if (water) {
      t.wet = FX.Water.time; t.chill = Math.max(t.chill || 0, water * FX.Water.slow);
      if (t.burns && t.burns.length >= REACT.steam.need) { steam(S, t); if (t.dead) return; }
    }
    if (air && !t.big && !defOf(t).boss && !defOf(t).fly && !S.bolted) t.y = Math.max(0, t.y - air * FX.Air.push);
    if (air && t.burns && t.burns.length) fan(S, t);
    if (thunder && ++src.chain % (FX.Thunder.every / thunder) === 0) {
      let other = null, distance = FX.Thunder.range;
      for (const o of S.units) {
        if (o.f || o.dead || o.run || o === t || o.lane !== t.lane) continue;
        const gap = away(o.x - t.x, o.y - t.y);
        if (gap <= distance) { other = o; distance = gap; }
      }
      if (!other) return;
      if (t.wet > 0) {
        const wet = S.units.filter(o => o !== other && o !== t && !o.f && !o.dead && !o.run && o.lane === t.lane && o.wet > 0 && away(o.x - t.x, o.y - t.y) <= FX.Thunder.range);
        if (wet.length || other.wet > 0) emit(S, { e: 'react', kind: 'shock', lane: t.lane, x: t.x, y: t.y });
        for (const o of wet) hurt(S, o, base, src, 'jump');
      }
      hurt(S, other, base, src, 'jump');
    }
  }
  const SHOTS = { gun: 1, glow: 1, ring: 1, beam: 1 }, WIDE = { ring: 1, slam: 1, steam: 1, blast: 1, beam: 1, jump: 1, reflect: 1 };
  function huddled(S, t, huddle) {
    let n = 0;
    for (const o of S.units) if (o !== t && !o.f && !o.dead && !o.run && o.type === t.type && o.lane === t.lane && away(o.x - t.x, o.y - t.y) <= huddle.rad && ++n >= huddle.need) return true;
    return false;
  }
  function hurt(S, t, dmg, src, by) {
    if (t.dead || t.f && S.players[t.lane].over > 0) return;
    const pierce = src.f && src.type === 'breaker' && PEOPLES[src.people].pierce;
    let d = pierce ? dmg : Math.max(dmg * CFG.PLATE_MIN, dmg - t.plate);
    if (t.guard > 0) d *= 1 - CFG.WARD_CUT;
    if (t.lit > 0) d *= 1 + FOES.eye.light.more;
    if (t.open > 0) d *= 1 + CFG.FLARE.more;
    if (src.f && !t.f && t.from < 0) {
      const { huddle, shell } = FOES[t.type];
      if (awake(S, huddle) && !WIDE[by] && huddled(S, t, huddle)) d *= 1 - huddle.cut;
      if (awake(S, shell) && !t.used && SHOTS[by]) d *= 1 - shell.cut;
    }
    d *= matchup(src.element, t.element);
    const own = !t.f && src.f && S.players[t.lane].own;
    if (t.f) {
      const who = PEOPLES[t.people];
      if (who.dodge && ++t.dodged % who.dodge === 0) { emit(S, { e: 'dodge', id: t.id, lane: t.lane, x: t.x, y: t.y }); return; }
      if (who.rage) t.rage = Math.min(who.rageMax, t.rage + who.rage);
      d *= 1 - power(t, 'Rock') * FX.Rock.cut;
      if (who.shelter) for (const o of S.units) if (o.f && !o.dead && o !== t && o.lane === t.lane && o.type === 'guard' && pathOf(o).shelter && away(o.x - t.x, o.y - t.y) <= who.shelter.rad) { d *= 1 - who.shelter.cut; break; }
      const block = Math.min(t.shield, d); t.shield -= block; d -= block;
    } else if (src.f && defOf(t).fly) d *= PEOPLES[src.people]?.flyers || 1;
    t.hp -= d;
    if (src.f && src.element?.length && by !== 'jump' && by !== 'reflect') effects(S, src, t, d, dmg);
    if (own && by !== 'jump' && by !== 'reflect' && !t.dead) {
      if (own.tinder) light(S, t, d * SALVAGE.tinder.burn / SALVAGE.tinder.time);
      if (own.wire && src.id && (src.arcs = (src.arcs || 0) + 1) % (src.big && own['*titan'] ? 1 : SALVAGE.wire.every) === 0) wire(S, src, t, dmg);
      if (t.dead) return;
    }
    if (t.f && t.type === 'guard' && PEOPLES[t.people].reflect && src.id && !src.f && !src.dead) {
      emit(S, { e: 'reflect', id: t.id, to: src.id, lane: t.lane, x: t.x, y: t.y, tx: src.x, ty: src.y, element: t.element });
      hurt(S, src, d * (pathOf(t).reflect || PEOPLES[t.people].reflect), t, 'reflect');
    }
    emit(S, { e: 'hit', id: t.id, by, element: src.element });
    if (t.f && src && !src.f && src.id) {
      const shooter = !!defOf(src).shot;
      for (const o of S.units) if (o.f && !o.dead && o.lane === t.lane && (FIGHTERS[o.type].shot ? shooter && !FIGHTERS[o.type].heal : Math.min(away(o.x - t.x, o.y - t.y), away(cellX(o.c) - cellX(t.c), cellY(o.r0) - cellY(t.r0))) <= CFG.HELP)) { o.call = src.id; o.callT = S.battleT + CFG.HELP_TIME; }
    }
    if (t.f && t.type === 'guard' && t.lvl >= 3 && ++t.hits % FIGHTERS.guard.lash.every === 0) {
      emit(S, { e: 'steam', lane: t.lane, x: t.x, y: t.y });
      area(S, t, t.x, t.y, FIGHTERS.guard.lash.rad, t.dmg * (1 + t.rage) * FIGHTERS.guard.lash.mult, true, 'steam');
    }
    if (t.hp <= 0 && !t.dead) kill(S, t, src);
  }
  function area(S, src, x, y, ...how) { if (src.f) burst(S, S.players[src.lane], x, y, () => sweep(S, src, x, y, ...how)); else sweep(S, src, x, y, ...how); }
  function sweep(S, src, x, y, rad, dmg, groundOnly, by, slow, primary) {
    for (const u of S.units) {
      if (u.dead || u.lane !== src.lane || u.f === src.f || u.run > 0) continue;
      if (groundOnly && defOf(u).fly) continue;
      if (away(u.x - x, u.y - y) <= rad + u.r) { if (slow) u.slow = FIGHTERS.burst.slow; hurt(S, u, primary && u !== primary ? dmg * (PEOPLES[src.people]?.slam?.mult || CFG.AROUND) : dmg, src, by); }
    }
  }
  function raiseHelper(S, t, spec) {
    let bell, count = 0;
    for (const f of S.units) {
      if (!f.f || f.dead || f.lane !== t.lane) continue;
      if (f.helper) count++;
      if (f.type === 'burst' && away(f.x - t.x, f.y - t.y) <= spec.rad) bell = f;
    }
    if (!bell) return;
    spec = { ...spec, ...pathOf(bell) };
    if (count >= spec.cap) return;
    const h = { id: S.nextId++, f: true, helper: true, life: spec.time, type: 'blade', people: bell.people,
      lane: bell.lane, lvl: bell.lvl, element: [], c: bell.c, r0: bell.r0, r: FIGHTERS.blade.r * 0.7 };
    setStats(h); h.max = Math.round(h.max * spec.power); h.dmg *= spec.power; rest(h);
    h.x = h.px = t.x; h.y = h.py = t.y; S.units.push(h);
    emit(S, { e: 'rise', id: h.id, lane: h.lane, x: h.x, y: h.y });
  }
  function vest(S, t) { const m = SALVAGE.vests; explode(S, t.lane, t.x, t.y, m.rad, 'vests', () => t.max * m.mult); }
  function kill(S, t, src) {
    if (!S.sudden && t.f && !t.helper && !t.rose && PEOPLES[t.people].rise) { // the Overdue get up once a wave
      t.rose = true; t.hp = t.max * PEOPLES[t.people].rise; t.stun = 0.7; emit(S, { e: 'rise', id: t.id, lane: t.lane, x: t.x, y: t.y }); if (S.players[t.lane].own.vests) vest(S, t); return;
    }
    t.dead = true; t.hp = 0;
    if (t.f && t.people === 'night') loseNeighbor(S, t);
    emit(S, { e: 'die', id: t.id, f: t.f, type: t.type, lvl: t.lvl, from: t.from, lane: t.lane, x: t.x, y: t.y, run: t.run || 0, boss: !t.f && !!defOf(t).boss });
    if (t.f && S.players[t.lane].own.vests) {
      vest(S, t);
      if (S.players[t.lane].own['*phoenix'] && !t.helper && !t.ashes) { t.ashes = true; t.dead = false; t.hp = t.max * FUSE.phoenix.hp; t.stun = 0.5; emit(S, { e: 'phoenix', id: t.id, lane: t.lane, x: t.x, y: t.y }); return; }
    }
    if (t.f || !src || !src.f) return;
    const p = S.players[t.lane], own = p.own; p.stats.kills++; if (p.tally != null) p.tally++;
    if (p.over > 0) { p.brass += OVER.oil; p.stats.earned += OVER.oil; } else if (p.charge < OVER.need && ++p.charge === OVER.need) emit(S, { e: 'over-ready', lane: t.lane });
    if (!t.run) {
      if (t.burns && t.burns.length) {
        if (full(p, 'fire')) { const m = SETS.fire; S.ground.push({ lane: t.lane, x: t.x, y: t.y, rad: m.rad, left: m.time, share: m.share, dmg: 0, element: null }); }
        if (own.spread) {
          const m = SALVAGE.spread; let sum = 0; for (const b of t.burns) sum += b.dmg;
          const near = S.units.filter(o => !o.f && !o.dead && !(o.run > 0) && o.lane === t.lane && away(o.x - t.x, o.y - t.y) <= m.rad).sort((a, b) => (a.burns ? a.burns.length : 0) - (b.burns ? b.burns.length : 0) || a.id - b.id).slice(0, m.most);
          for (const o of near) { light(S, o, Math.min(sum, o.max * 0.12)); emit(S, { e: 'react', kind: 'fan', quiet: true, lane: t.lane, x: t.x, y: t.y, tx: o.x, ty: o.y }); }
        }
      }
      if (own.scrap) explode(S, t.lane, t.x, t.y, SALVAGE.scrap.rad, 'scrap', () => Math.min(t.max, hpScale(S.wave) * 420) * SALVAGE.scrap.share);
    }
    if (own.embers && ++p.fell % SALVAGE.embers.every === 0 && p.flares < SALVAGE.embers.most) { p.flares++; emit(S, { e: 'refill', lane: t.lane }); }
    if (t.gold) { const got = Math.round(t.gold + S.wave * 1.6); p.brass += got; p.stats.earned += got; emit(S, { e: 'gold', lane: t.lane, x: t.x, y: t.y, got }); return; }
    if (t.toll) for (let i = 0; i < TWISTS.colossus.inside; i++) { const q = makeFoe(S, t.lane, 'tick', S.wave, null, 'inside'); q.x = q.px = Math.max(-CFG.HALF_W, Math.min(CFG.HALF_W, t.x + (i % 3 - 1) * 0.9)); q.y = q.py = t.y + (Math.floor(i / 3) - 1) * 0.8; S.units.push(q); }
    if (defOf(t).boss && !t.run) p.bossesLeft--;
    const spec = PEOPLES[p.people].helper;
    if (spec && t.from < 0) raiseHelper(S, t, spec);
    // Every wave carries a fixed purse, shared by its creatures; raiders pay a little too.
    const got = t.from >= 0 ? 4 : t.toll ? bountyPool(S.wave) : bountyPool(S.wave) * purse(S.wave, t.type) * (t.worth ?? 1);
    p.purse = (p.purse || 0) + got;
    const whole = Math.floor(p.purse); p.purse -= whole; p.brass += whole; p.stats.earned += whole;
  }
  function purse(w, type) {
    let tot = 0; for (const [t, n] of WAVES[w - 1].u) tot += FOES[t].bite * n;
    return FOES[type].bite / tot;
  }

  function strike(S, u, t, d) {
    const who = u.f ? PEOPLES[u.people] : {}, path = u.f ? pathOf(u) : {};
    let dmg = u.dmg * (1 + (u.rage || 0));
    if (who.pierce && u.type === 'breaker') {
      if (defOf(t).boss) dmg *= path.bossDamage || 1;
      if (path.strip) t.plate = Math.max(0, t.plate - path.strip);
    }
    u.count = (u.count || 0) + 1;
    emit(S, { e: 'atk', lane: u.lane, id: u.id, type: u.type, f: u.f });
    if (!u.f && u.from < 0 && awake(S, d.light)) t.lit = d.light.time;
    if (u.type === 'breaker' && !t.f && t.from < 0 && FOES[t.type].shell && !t.used) { t.used = 1; emit(S, { e: 'pry', id: t.id, lane: t.lane, x: t.x, y: t.y }); }
    if (d.blast) { emit(S, { e: 'blast', lane: u.lane, x: u.x, y: u.y }); area(S, u, u.x, u.y, d.blast, dmg, false, 'blast'); kill(S, u, null); return; }
    if (d.shot && !(u.big && !u.f)) {
      if (who.beam && u.type === 'gun') {
        const dx = t.x - u.x, dy = t.y - u.y, len = away(dx, dy) || 1, nx = dx / len, ny = dy / len, range = reach(u) + u.r;
        let first = null, near = Infinity;
        for (const o of S.units) {
          if (o.f || o.dead || o.run || o.lane !== u.lane) continue;
          const x = o.x - u.x, y = o.y - u.y, along = x * nx + y * ny;
          if (along < 0 || along > range + o.r || Math.abs(x * ny - y * nx) > who.beam.width + o.r) continue;
          if (along < near) { first = o; near = along; }
        }
        emit(S, { e: 'beam', id: u.id, lane: u.lane, x: u.x, y: u.y, tx: u.x + nx * range, ty: u.y + ny * range, element: u.element });
        for (const o of S.units) {
          if (o.f || o.dead || o.run || o.lane !== u.lane) continue;
          const x = o.x - u.x, y = o.y - u.y, along = x * nx + y * ny;
          if (along >= 0 && along <= range + o.r && Math.abs(x * ny - y * nx) <= who.beam.width + o.r) hurt(S, o, dmg * (o === first ? path.first || 1 : who.beam.secondary), u, 'beam');
        }
        if (u.lvl >= 3) { const o = nearest(S, u, d, range + d.second.far, t.id); if (o) hurt(S, o, dmg * d.second.mult, u, 'beam'); }
        return;
      }
      const kind = !u.f && awake(S, d.crate) && u.count % d.crate.every === 0 ? 'crate' : d.shot;
      const fire = (tt, m) => S.shots.push({ id: S.nextId++, lane: u.lane, f: u.f, kind, x: u.x, y: u.y, px: u.x, py: u.y, tid: tt.id, tx: tt.x, ty: tt.y, dmg: dmg * m, lvl: u.lvl || 1, src: u.id, element: u.element, sp: d.shot === 'gun' ? 15 : 10 });
      fire(t, 1);
      if (u.type === 'gun' && u.lvl >= 3) { const o = nearest(S, u, d, reach(u) + d.second.far, t.id); if (o) fire(o, d.second.mult); }
      return;
    }
    if (!u.f && u.big) { emit(S, { e: 'slam', lane: u.lane, x: t.x, y: t.y }); area(S, u, t.x, t.y, TWISTS.colossus.splash, dmg, false, 'slam', false, t); return; }
    if (u.type === 'blade' && u.lvl >= 3 && u.count % d.crit.every === 0) { dmg *= d.crit.mult; emit(S, { e: 'crit', lane: u.lane, x: t.x, y: t.y }); }
    if (u.type === 'breaker' && u.count % d.stun.every === 0) {
      emit(S, { e: 'stun', lane: u.lane, x: t.x, y: t.y });
      const boss = defOf(t).boss || t.big;
      t.stun = Math.max(t.stun, boss ? path.bossStun || d.stun.boss : path.stun || d.stun.time);
      if (boss && t.wind > 0) { t.wind = 0; t.ringT = defOf(t).move.every; emit(S, { e: 'broke', id: t.id, lane: t.lane, x: t.x, y: t.y }); }
      if (u.lvl >= 3) for (const o of S.units) if (!o.f && !o.dead && o.lane === u.lane && !defOf(o).boss && !o.big && away(o.x - t.x, o.y - t.y) < d.stun.rad) o.stun = Math.max(o.stun, path.stun || d.stun.time);
    }
    const slam = u.type === 'breaker' && PEOPLES[u.people].slam;
    if (slam) {
      emit(S, { e: 'slam', lane: u.lane, x: u.x, y: u.y });
      area(S, u, u.x, u.y, path.rad || slam.rad, dmg, true, 'slam', false, t);
    } else if (d.splash) { emit(S, { e: 'slam', lane: u.lane, x: t.x, y: t.y }); area(S, u, t.x, t.y, d.splash, dmg, false, 'slam', false, t); }
    else hurt(S, t, dmg, u, u.type);
  }

  function nearest(S, u, d, reach, skip, lane = S.units) {
    let best = null, bd = 1e9;
    for (const t of lane) {
      if (t.dead || t.lane !== u.lane || t.f === u.f || t.run > 0 || t.id === skip) continue;
      if (u.used && d.vault && t.y < u.y - 0.7) continue; // it doesn't turn back for those it vaulted
      const td = defOf(t);
      if (u.f && td.fly && !d.air) continue;
      let dist = away(t.x - u.x, t.y - u.y) - t.r;
      if (dist > reach) continue;
      if (!u.f && t.type === 'guard') dist -= FIGHTERS.guard.lure;
      if (dist < bd) { bd = dist; best = t; }
    }
    return best;
  }

  const aggroOf = (d, fighter) => fighter ? d.shot ? Math.max(CFG.AGGRO.fighterRanged, d.range + d.r + 0.2) : CFG.AGGRO.fighterMelee : d.shot ? CFG.AGGRO.foeRanged : CFG.AGGRO.foeMelee;
  function notice(S, u, d, lane) {
    const noticeRange = u.dim && d.shot ? TWISTS.dark.sight + u.r : aggroOf(d, u.f);
    if (!u.f || d.shot) {
      const near = nearest(S, u, d, u.f ? Math.max(noticeRange, reach(u) + u.r) : noticeRange, null, lane);
      return near || !u.f || u.callT <= S.battleT ? near : lane.find(t => t.id === u.call && !t.dead && !(t.run > 0)) || null;
    }
    const hx = cellX(u.c), hy = cellY(u.r0); let best = null, bd = 1e9, called = null;
    for (const t of lane) {
      if (t.dead || t.f || t.lane !== u.lane || t.run > 0 || (defOf(t).fly && !d.air)) continue;
      if (t.id === u.call && u.callT > S.battleT) called = t;
      const now = away(t.x - u.x, t.y - u.y) - t.r;
      if (now < bd && (away(t.x - hx, t.y - hy) - t.r <= noticeRange || now <= d.range + u.r + 0.3 || t.y >= hy - CFG.PASS)) { bd = now; best = t; }
    }
    return best || called;
  }

  function support(S, u, d, lane) {
    const who = PEOPLES[u.people], nurse = who.nurse && { ...who.nurse, ...pathOf(u) }, amount = d.heal * CFG.LEVEL[u.lvl - 1];
    let target, lowest = who.shield ? Infinity : 0.97;
    for (const o of lane) {
      if (!o.f || away(o.x - u.x, o.y - u.y) >= reach(u) + 0.6) continue;
      if (o.dead) {
        if (nurse && !S.sudden && !o.helper && !o.nursed && u.hp > u.max * nurse.cost) { target = o; break; }
        continue;
      }
      if (who.shield && o.shield >= amount * who.shield) continue;
      const ratio = (o.hp + o.shield) / o.max;
      if (ratio < lowest) { target = o; lowest = ratio; }
    }
    if (!target) return false;
    if (target.dead) {
      u.hp -= u.max * nurse.cost;
      target.dead = false; target.nursed = true; target.hp = target.max * nurse.hp;
      emit(S, { e: 'rise', id: target.id, lane: target.lane, x: target.x, y: target.y });
    } else if (who.shield) target.shield = amount * who.shield;
    else target.hp = Math.min(target.max, target.hp + amount);
    if (u.lvl >= 3) target.guard = d.ward;
    if (u.element.length) {
      const foe = nearest(S, u, d, reach(u), null, lane);
      if (foe) effects(S, u, foe, u.dmg, u.dmg);
    }
    u.cdT = cooldown(S, u, d);
    emit(S, { e: 'heal', lane: u.lane, id: u.id, to: target.id }); u.moving = false;
    return true;
  }

  const cooldown = (S, u, d) => pace(S, u, d) / (S.players[u.lane].over > 0 ? OVER.haste : 1);
  function pace(S, u, d) {
    let aura = 0;
    if (!PEOPLES[u.people].aura) return d.cd / ((1 + CFG.MESH * (u.mesh || 0)) * u.haste);
    for (const o of S.units) {
      if (o === u || !o.f || o.dead || o.lane !== u.lane || o.type !== 'burst' || !PEOPLES[o.people].aura) continue;
      const spec = PEOPLES[o.people].aura, path = pathOf(o);
      if (away(o.x - u.x, o.y - u.y) <= (path.rad || spec.rad)) aura = Math.max(aura, path.haste || spec.haste);
    }
    return d.cd / ((1 + CFG.MESH * (u.mesh || 0) * (PEOPLES[u.people].crew || 1)) * u.haste * (1 + aura));
  }
  // The siren itself: a pulse that shows the aura and shares Leaf and Rock with the crew. It attacks like any other Burster.
  function siren(S, u, d, lane, dt) {
    u.sing = (u.sing || 0) - dt;
    if (u.sing > 0) return;
    const spec = PEOPLES[u.people].aura, path = pathOf(u), rad = path.rad || spec.rad;
    u.sing = cooldown(S, u, d);
    emit(S, { e: 'aura', id: u.id, lane: u.lane, x: u.x, y: u.y, rad, element: u.element });
    const leaf = power(u, 'Leaf'), rock = power(u, 'Rock');
    if (leaf || rock) for (const o of lane) {
      if (!o.f || o.dead || away(o.x - u.x, o.y - u.y) > rad) continue;
      if (leaf) o.hp = Math.min(o.max, o.hp + o.max * FX.Leaf.regen * leaf * d.cd);
      if (rock) o.guard = Math.max(o.guard || 0, d.cd * rock);
    }
  }

  // A boss marks the ground, holds still for `wind` seconds, then strikes what is still standing there. A Breaker's stun breaks it off.
  function bossMove(S, u, m, dt, lane) {
    if (u.wind > 0) {
      u.wind -= dt;
      if (u.wind > 1e-9) return true;
      u.wind = 0; u.ringT = m.every; land(S, u, m);
      return true;
    }
    if (u.ringT > 0) u.ringT -= dt;
    if (u.ringT > 0) return false;
    const t = nearest(S, u, FOES[u.type], m.reach + u.r, null, lane);
    if (!t) return false;
    const dx = t.x - u.x, dy = t.y - u.y, dist = away(dx, dy) || 0.01;
    u.wx = u.fx = dx / dist; u.wy = u.fy = dy / dist; u.wind = m.wind;
    emit(S, { e: 'wind', id: u.id, lane: u.lane, type: u.type });
    return true;
  }
  function land(S, u, m) {
    emit(S, { e: 'move', id: u.id, type: u.type, kind: m.kind, lane: u.lane, x: u.x, y: u.y, wx: u.wx, wy: u.wy });
    let caught = 0;
    for (const o of S.units) {
      if (!o.f || o.dead || o.lane !== u.lane) continue;
      const x = o.x - u.x, y = o.y - u.y;
      if (m.kind === 'line') {
        const along = x * u.wx + y * u.wy;
        if (along >= 0 && along <= m.len + o.r && Math.abs(x * u.wy - y * u.wx) <= m.wide + o.r) hurt(S, o, u.dmg * m.mult, u, 'move');
        continue;
      }
      const gap = away(x, y) || 0.01;
      if (gap > m.rad + o.r) continue;
      if (m.kind === 'alarm') { o.stun = Math.max(o.stun, m.stun); caught++; continue; }
      hurt(S, o, u.dmg * m.mult, u, 'move');
      if (o.dead || o.type === 'guard') continue; // Guards hold their ground
      o.x += x / gap * m.push; o.y += y / gap * m.push; o.stun = Math.max(o.stun, m.stun);
    }
    if (caught) u.hp = Math.min(u.max, u.hp + u.max * m.heal * caught);
  }

  function tickDamage(S, u, dmg) {
    u.hp -= dmg;
    if (u.hp <= 0) kill(S, u, { f: true });
  }
  function step(S, drive) {
    const dt = CFG.DT;
    if (S.phase === 'over') return;
    if (drive) drive(S);
    S.tick++;
    if (S.phase === 'build') { S.clock -= dt; if (S.clock < 1e-9) startBattle(S); return; }
    S.battleT += dt;
    if (S.sudden) {
      const elapsed = S.tick - S.started;
      if (elapsed >= CFG.LIMIT / dt) return finish(S);
      if (elapsed >= S.swarm * CFG.INTERVAL / dt) swarm(S);
    }
    if (S.queue.length) S.queue = S.queue.filter(q => {
      if (q.at > S.battleT) return true;
      const u = makeFoe(S, q.lane, q.type, S.wave, q.from, q.mod); u.cost = q.cost; S.units.push(u); return false;
    });
    const byId = new Map(), lanes = S.players.map(() => []);
    for (const u of S.units) { byId.set(u.id, u); lanes[u.lane].push(u); }
    if (S.ground.length) S.ground = S.ground.filter(g => {
      for (const o of lanes[g.lane]) if (!o.f && !o.dead && !o.run && !defOf(o).fly && away(o.x - g.x, o.y - g.y) <= g.rad + o.r)
        g.share ? share(S, o, g.share * dt, g.share * dt * 0.15, g.left > 99 ? 'trench' : 'fire') : tickDamage(S, o, g.dmg * dt * matchup(g.element, o.element));
      g.left -= dt; return g.left > 1e-9;
    });
    const bolt = !S.sudden && S.battleT > CFG.BOLT_AT, dark = twistOf(S) === 'dark';
    if (bolt && !S.bolted) { S.bolted = true; emit(S, { e: 'bolt' }); }
    for (const p of S.players) salvage(S, p, lanes[p.id], dt);

    for (let i = 0; i < S.units.length; i++) {
      const u = S.units[i]; if (u.dead) continue;
      u.px = u.x; u.py = u.y;
      const d = defOf(u);
      if (u.f) {
        if (dark || u.dim) u.dim = dark && !(S.players[u.lane].glow > 0);
        if (u.helper && (u.life -= dt) < 1e-9) { u.dead = true; continue; }
        if (u.hp < u.max && u.element.length) u.hp = Math.min(u.max, u.hp + u.max * FX.Leaf.regen * power(u, 'Leaf') * dt);
      } else {
        if (u.wet > 0 && (u.wet -= dt) < 1e-9) u.chill = 0;
        if (u.burns) for (let j = u.burns.length - 1; j >= 0; j--) {
          const burn = u.burns[j]; if (burn.next > S.tick) continue;
          const own = S.players[u.lane].own; tickDamage(S, u, burn.dmg * (own['+fire'] ? SETS.fire.burn : 1)); if (u.dead) break;
          burn.next += 1 / dt; if (!--burn.left) u.burns.splice(j, 1);
        }
        if (u.dead) continue;
      }
      if (u.run > 0) { // on the bridge, heading for the core
        u.run += dt * d.speed * 1.35 / CFG.BRIDGE;
        if (u.run >= 1) bite(S, u, d);
        continue;
      }
      if (u.guard > 0) u.guard -= dt;
      if (u.slow > 0) u.slow -= dt;
      if (u.lit > 0) u.lit -= dt;
      if (u.open > 0) u.open -= dt;
      u.cdT -= dt;
      if (u.stun > 0 && !(u.f && S.players[u.lane].over > 0)) { u.stun -= dt; u.moving = false; continue; }
      if (d.move && !bolt && bossMove(S, u, d.move, dt, lanes[u.lane])) { u.moving = false; continue; }

      if (u.f && u.type === 'burst' && PEOPLES[u.people].aura) siren(S, u, d, lanes[u.lane], dt);
      if (d.heal && u.cdT <= 0 && support(S, u, d, lanes[u.lane])) continue;
      let t = u.tid ? byId.get(u.tid) : null;
      if (t && (t.dead || t.run > 0)) t = null;
      u.look -= dt;
      if (u.gold) { t = null; u.tid = 0; u.look = 1; }
      else if ((!t || u.look <= 0) && !(bolt && !u.f)) { t = notice(S, u, d, lanes[u.lane]); u.tid = t ? t.id : 0; u.look = 0.3; }
      if (bolt && !u.f) { t = null; u.tid = 0; }
      const sp = d.speed * (u.f && PEOPLES[u.people].swift || 1) * (1 - (u.chill || 0)) * (u.slow > 0 ? CFG.SLOW_MOVE : 1) * (bolt && !u.f ? 1.6 : 1) * (u.pace || 1);
      let gx = 0, gy = 0;
      u.moving = false;
      if (t) {
        const dx = t.x - u.x, dy = t.y - u.y, dist = away(dx, dy) || 0.01;
        u.fx = dx / dist; u.fy = dy / dist;
        if (!u.f && u.from < 0 && !u.used && awake(S, d.vault) && dist - t.r - u.r <= d.range) {
          const y = u.y;
          u.used = 1; u.y = Math.min(CFG.END_Y - 0.6, Math.max(u.y, t.y) + d.vault.far); u.py = u.y; u.stun = d.vault.land; u.tid = 0; u.look = 0;
          emit(S, { e: 'vault', id: u.id, lane: u.lane, x: u.x, y, to: u.y, time: d.vault.land });
        } else if (dist - t.r - u.r <= (u.f ? reach(u) : u.big ? 1.1 : d.range)) {
          if (u.cdT <= 0) { u.cdT = (u.f ? cooldown(S, u, d) : d.cd) * (u.slow > 0 ? CFG.SLOW_CD : 1); strike(S, u, t, d); if (u.dead) continue; }
        } else { gx = u.fx; gy = u.fy; }
      } else if (!u.f) { gy = 1; gx = u.y > CFG.END_Y - 4 ? -u.x * 0.35 : 0; const l = away(gx, gy); gx /= l; gy /= l; u.fx = gx; u.fy = gy; }
      else {
        const hx = cellX(u.c) - u.x, hy = cellY(u.r0) - u.y, l = away(hx, hy);
        if (l > 0.12) { gx = hx / l; gy = hy / l; u.fx = gx; u.fy = gy; } else { u.fx = 0; u.fy = -1; }
      }
      if (gx || gy) { u.x += gx * sp * dt; u.y += gy * sp * dt; u.moving = true; }
      if (u.gold && u.y >= CFG.END_Y) { u.dead = true; emit(S, { e: 'away', lane: u.lane, id: u.id }); continue; }
      if (!u.f && u.y >= CFG.END_Y) {
        u.run = 0.001; u.rx = u.x; S.players[u.lane].stats.leaks++; S.teams[u.lane >> 1].leaks++;
        emit(S, { e: 'leak', lane: u.lane, id: u.id, type: u.type });
      }
    }
    // Keep bodies apart.
    for (const L of lanes) for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (a.dead || a.run > 0) continue;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j]; if (b.dead || b.run > 0) continue;
        const dx = b.x - a.x, dy = b.y - a.y, m = (a.r + b.r) * 0.92;
        if (dx > m || dx < -m || dy > m || dy < -m) continue;
        const q = away(dx, dy) || 0.01; if (q >= m) continue;
        const push = (m - q) * 0.35, wa = b.r / (a.r + b.r), nx = q < 0.02 ? (i % 2 ? 1 : -1) : dx / q, ny = dy / q;
        a.x -= nx * push * wa; a.y -= ny * push * wa; b.x += nx * push * (1 - wa); b.y += ny * push * (1 - wa);
      }
      const w = CFG.HALF_W + 0.2; if (a.x > w) a.x = w; if (a.x < -w) a.x = -w;
      if (a.f && a.y > CFG.END_Y) a.y = CFG.END_Y;
    }
    // Shots fly to their target.
    if (S.shots.length) S.shots = S.shots.filter(s => {
      const t = byId.get(s.tid); if (t && !t.dead && !(t.run > 0)) { s.tx = t.x; s.ty = t.y; }
      const dx = s.tx - s.x, dy = s.ty - s.y, q = away(dx, dy), go = s.sp * dt;
      s.px = s.x; s.py = s.y;
      if (q > go) { s.x += dx / q * go; s.y += dy / q * go; return true; }
      const src = byId.get(s.src) || { f: s.f, lane: s.lane, element: s.element };
      const patch = s.kind === 'gun' && PEOPLES[src.people]?.ground && { ...PEOPLES[src.people].ground, ...pathOf(src) };
      if (patch) S.ground.push({ lane: s.lane, x: s.tx, y: s.ty, rad: patch.rad, left: patch.time, dmg: s.dmg * patch.mult, element: src.element });
      if (s.kind === 'ring') { emit(S, { e: 'chime', lane: s.lane, x: s.tx, y: s.ty }); area(S, src, s.tx, s.ty, FIGHTERS.burst.splash, s.dmg, false, 'ring', s.lvl >= 3); }
      else if (s.kind === 'crate') { emit(S, { e: 'slam', lane: s.lane, x: s.tx, y: s.ty }); area(S, src, s.tx, s.ty, FOES.stamp.crate.rad, s.dmg, false, 'crate'); }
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
    S.units = S.units.filter(u => !u.dead || (u.f && !u.helper));
    if (S.teams.some(t => !t.core)) return finish(S);
    if (!S.sudden && !S.queue.length && !S.units.some(u => !u.f)) { S.bolted = false; endBattle(S); }
  }

  // What reaching the lamp costs it; a hurt machine does less.
  const lampHit = (d, wave, health) => Math.round(d.bite * (0.45 + 0.55 * health) * (1 + (wave - 1) * 0.05));
  function bite(S, u, d) {
    const ti = u.lane >> 1, T = S.teams[ti];
    const n = Math.round((u.toll ? u.toll / d.bite * 0.8 : u.worth ?? 1) * lampHit(d, S.wave, u.hp / u.max));
    T.core = Math.max(0, T.core - n); u.dead = true;
    emit(S, { e: 'bite', team: ti, n, lane: u.lane, type: u.type });
    if (u.from >= 0) {
      const p = S.players[u.from], got = Math.round(u.cost * CFG.PLUNDER);
      p.brass += got; p.stats.plunder += got; p.stats.earned += got;
      emit(S, { e: 'plunder', lane: u.from, got });
    }
  }

  // Plays the coming wave for one lane on a copy. Used by the computer players.
  function forecast(S, pid, wave, extra, element, dare) {
    const me = S.players[pid], C = create(S.seed ^ (S.tick * 31 + pid), [0, 0, 0, 0].map(() => ({ name: '' })), S.waves);
    C.seed ^= 0x80000000; // Even seat zero at tick zero must not forecast the real robot stream.
    C.events = null; C.elements = S.elements; C.offers = S.offers; C.twists = S.twists; C.wave = wave;
    C.teams.forEach(T => { T.core = T.max = 1e9; });
    const seat = C.players[pid];
    seat.people = me.people; seat.jobs = me.jobs; seat.own = { ...me.own }; seat.shards = me.shards.slice();
    seat.pick = element || waveElement(S, pid, wave); seat.dare = dare === true || wave === S.wave && me.dare;
    C.units = S.units.filter(u => u.f && u.lane === pid).map(u => Object.assign({}, u)); C.units.forEach(rest);
    C.nextId = 1e6;
    C.players[pid].incoming = (wave === S.wave ? me.incoming : []).concat(extra || []);
    startBattle(C); C.queue = C.queue.filter(q => q.lane === pid);
    let n = 0;
    while (C.phase === 'battle' && n++ < 2400) step(C);
    const T = C.teams[pid >> 1];
    return { bossWon: seat.stats.shards > 0, bite: 1e9 - T.core, leaks: seat.stats.leaks, time: C.battleT };
  }

  // Difficulty: who the rivals are and how much income they draw. Your ally always plays the middle style.
  // A Quick match leaves less time for income to add up, so `quick` can hold its own numbers.
  const MODES = {
    easy: { name: 'Gentle', foe: 'easy', boost: 0.76, you: 1.33, quick: { boost: 0.64, you: 1.55 } }, normal: { name: 'Fair', foe: 'normal', boost: 0.92, you: 1.12 }, hard: { name: 'Fierce', foe: 'hard', boost: 1.12 }
  };
  // You pick a people; the other three are dealt out by the seed.
  const solo = (seed, mode, people, waves) => {
    const keys = Object.keys(PEOPLES), mine = PEOPLES[people] ? people : 'night', rest = keys.filter(k => k !== mine), n = Math.abs(seed | 0) % 6, a = rest.splice(n % 3, 1)[0]; if (n > 2) rest.reverse();
    const m = Object.assign({}, MODES[mode], waves === CFG.QUICK && MODES[mode].quick);
    return create(seed, [{ name: 'You', people: mine, boost: m.you || 1 }, { name: 'Juno', people: a, ai: 'normal' },
      { name: 'Orrin', people: rest[0], ai: m.foe, boost: m.boost }, { name: 'Vesper', people: rest[1], ai: m.foe, boost: m.boost }], waves);
  };
  // Matches saved by the first version (version 1, clockwork animals) carry on with the new names.
  function upgrade(S) {
    if (!S || S.v === 5) return S;
    if (S.v === 4) {
      S.v = 5; S.waves = WAVES.length;
      for (const p of S.players) delete p.mind;
      for (const f of S.units) if (f.f && !f.helper) {
        const fraction = f.hp / f.max;
        setStats(f); f.hp = f.max * fraction;
      }
      return S;
    }
    if (S.v === 3) {
      S.v = 5; S.waves = WAVES.length; S.offers = offers(S.seed); S.ground = [];
      for (const p of S.players) {
        delete p.switches; delete p.mind;
        if (!p.stats) p.stats = {};
        initJobs(p);
        if (S.sudden || S.phase === 'battle') p.pick = S.offers[S.wave] ? S.elements[S.wave] : null;
        if (p.pick) p.bossesLeft = WAVES[S.wave - 1].u.reduce((n, [k, count]) => n + (FOES[k].boss ? count : 0), 0);
      }
      for (const f of S.units) if (f.f) {
        const fraction = f.hp / f.max;
        f.element = S.players[f.lane].jobs[f.type].slice();
        setStats(f); f.hp = Math.round(f.max * fraction);
        f.rage = 0; f.shield = 0; f.nursed = false; f.chain = 0;
      }
      for (const shot of S.shots) if (shot.f) shot.element = S.units.find(u => u.id === shot.src)?.element || [];
      return S;
    }
    if (S.v === 2) {
      S.v = 3; S.elements = schedule(S.seed); S.sudden = false; S.swarm = 0;
      for (const t of S.teams || []) { t.core = Math.round(t.core * CFG.CORE / t.max); t.max = CFG.CORE; }
      for (const u of S.units) if (!u.f) u.element = DEFAULT[u.type] || S.elements[S.wave];
      return upgrade(S);
    }
    if (S.v !== 1) return null;
    const map = { kettle: 'guard', needle: 'blade', cork: 'gun', chime: 'burst', mend: 'mender', lode: 'breaker', magpie: 'bat', ramrod: 'hog', fuse: 'rat', walrus: 'wrecker' }, keys = ['night', 'kiln', 'glass', 'due'];
    S.players.forEach((p, i) => { p.people = keys[i]; delete p.mind; p.incoming.forEach(q => { q.type = map[q.type] || q.type; }); });
    S.units = S.units.filter(u => u.f); S.units.forEach(u => { u.type = map[u.type] || u.type; u.people = keys[u.lane]; setStats(u); rest(u); }); S.shots = []; S.queue = []; S.v = 2; return upgrade(S);
  }

  root.Sim = { text: rules.toString(), FUSE, OVER, COMBO, SALVAGE, SETS, TWISTS, PICKS, picksAt, twistOf, count: (p, set) => count(p, set), REACT, darePay, PATHS, reach, FX, cost, bossScale, waveElement, ELEMENTS, SIDES, side, huddled, DEFAULT, counter, matchup, aggroOf, lampHit, fighterStats, foeStats, MODES, PEOPLES, solo, upgrade, CFG, FIGHTERS, FOES, RAIDERS, WAVES, create, command, step, forecast, income, millCost, upCost, raidCost, refund, fightersOf, millMax, tradeOf, cellX, cellY, defOf, rnd, bountyPool, hpScale };
  if (typeof module !== 'undefined') module.exports = root.Sim;
})(typeof globalThis !== 'undefined' ? globalThis : this);
