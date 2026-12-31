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
    QUICK: 15, FIRST_BUILD: 45, BUILD: 30, QUICK_BUILD: 28, QUICK_HP: 0.12, BOLT_AT: 60, CORE: 2000,
    STRONG: 1.5, WEAK: 0.65, BLOCK: 5,
    EQUALIZE: false, INTERVAL: 15, SWARM_GROW: 1.13, SWARM_SIZE: 8, LIMIT: 300,
    EARLY: 0.7, START: 240, BASE_INCOME: 60, MILL_GAIN: 16, MILL_COST: 70, MILL_STEP: 10, MILL_MAX: 10, QUICK_MILLS: 7, TRADE: 0.19,
    LEVEL: [1, 2, 4, 6.4, 9.4], PLATE_LVL: 0.9, PLATE_MIN: 0.25, SLOW_MOVE: 0.6, SLOW_CD: 1.3, WARD_CUT: 0.2, AROUND: 0.6,
    // Aggro: how near an enemy must come to be noticed. Melee fighters measure it from their own tile, so they hold their ground.
    // Two exceptions keep them from standing idle: an enemy level with their tile (PASS in front of it) is chased anywhere on the deck,
    // and a melee fighter answers when it, or a fighter within HELP of it or of its tile, is hit.
    // Ranged fighters answer shooters: when one hits anybody on their roof, those with nothing in range walk up until they can shoot back.
    AGGRO: { fighterMelee: 2.6, fighterRanged: 5.4, foeMelee: 3.25, foeRanged: 4.8 }, PASS: 1.3, HELP: 1.95, HELP_TIME: 1.5,
    UP_COST: [1, 2.1, 2.2, 2.7], WEAR: 2, MESH: 0.06, SELL: 0.75, PLUNDER: 0.5, BRIDGE: 7,
    // Your one act during a wave. In the last `perfect` seconds before a boss strikes, it staggers the boss, which then takes `more` damage.
    // A team `behind` by this much lamp health gets a second one. In sudden death a new one comes every `swarms` swarms, up to two in hand.
    FLARE: { edge: 4.5, rad: 2.1, stun: 1.2, boss: 0.5, perfect: 0.8, stagger: 2.5, more: 0.5, behind: 300, swarms: 2, most: 2 },
    // A bet before the wave: tougher robots on your own roof, for oil if none get past you. Any that do cost the lamp `lamp` times as much.
    // Each clean one in a row pays `step` more, and makes the next lot tougher still.
    DARE: { from: 2, hp: 1.3, dmg: 1.15, pay: 0.4, step: 0.5, steps: 3, moreHp: 0.2, moreDmg: 0.1, lamp: 1.5 }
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
    kiln: { name: 'Kiln Union', kin: 'Orcs', jobs: ['gun', 'breaker'], cost: 1.32, hp: 1.36, melee: 1.25, quick: 1.09,
      kit: { guard: 'Water', blade: 'Thunder', gun: 'Fire', burst: 'Air', mender: 'Leaf', breaker: 'Rock', champ: 'Fire' },
      rage: 0.04, rageMax: 0.4, flyers: 0.65, ground: { rad: 1.6, time: 3, mult: 0.15 }, slam: { rad: 1.8, mult: 0.6 }, shield: 1.5, story: 'Foundry orcs who walked off the job and took their furnaces with them.',
      units: { guard: 'Grate Guard', blade: 'Rivet Hook', gun: 'Slag Slinger', burst: 'Bellows Hand', mender: 'Tea Boiler', breaker: 'Hammer Boss', champ: 'Bessemer' } },
    glass: { name: 'Vitrine', kin: 'Elves', jobs: ['gun', 'guard'], hp: 0.84, guardHp: 0.98, swift: 1.25, dodge: 5, cost: 1.12, dmg: 1.14,
      kit: { guard: 'Water', blade: 'Air', gun: 'Leaf', burst: 'Fire', mender: 'Thunder', breaker: 'Rock', champ: 'Air' }, beam: { width: 0.18, secondary: 0.25 }, reflect: 0.25, shelter: { rad: 2, cut: 0.1 }, story: 'Glassmakers from the shattered greenhouse towers, dressed in what is left of the windows.',
      units: { guard: 'Pane Bearer', blade: 'Shard Dancer', gun: 'Lens Shot', burst: 'Bowl Singer', mender: 'Stem Grafter', breaker: 'Long Cutter', champ: 'Cullet' } },
    night: { name: 'Night Shift', kin: 'Humans', jobs: ['burst', 'breaker'], hp: 0.92, reach: 1.3, mill: 0.8, crew: 2,
      kit: { guard: 'Leaf', blade: 'Air', gun: 'Fire', burst: 'Thunder', mender: 'Water', breaker: 'Rock', champ: 'Thunder' }, aura: { rad: 4.9, haste: 0.40, hit: 0.7 }, pierce: true, story: 'Tram crews and medics who still turn up for work, though nobody has paid them in years.',
      units: { guard: 'Door Warden', blade: 'Track Runner', gun: 'Flare Gunner', burst: 'Siren Crank', mender: 'Shift Medic', breaker: 'Drill Hand', champ: 'Captain Fuse' } },
    due: { name: 'The Overdue', kin: 'Undead', jobs: ['burst', 'mender'], cost: 0.77, hp: 0.72, dmg: 1, quick: 1.1,
      kit: { guard: 'Air', blade: 'Water', gun: 'Thunder', burst: 'Rock', mender: 'Leaf', breaker: 'Fire', champ: 'Water' },
      helper: { rad: 4, time: 6, cap: 4, power: 0.35 }, nurse: { cost: 0.2, hp: 0.35 }, rise: 0.2, story: 'The dead who still owed money. They were dug up to work it off, and quit.',
      units: { guard: 'Lid Porter', blade: 'Page Cutter', gun: 'Nail Clerk', burst: 'Toll Ringer', mender: 'Wax Nurse', breaker: 'Spade Hand', champ: 'Mister Arrears' } }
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
  /* ---- champions: one to a roof, called for oil. A champion grows by fighting instead of by oil, and has one skill, which you aim yourself. ---- */
  const CHAMPS = {
    kiln: { job: 'Champion', name: 'Bessemer', cost: 140, hp: 520, dmg: 47, cd: 1.3, range: 0.9, speed: 3.0, plate: 3, r: 0.56, role: 'strike', air: true,
      skill: { kind: 'leap', name: 'Hammerfall', wait: 15, time: 0.45, rad: 2.1, mult: 3.4, stun: 1.2, boss: 0.6 } },
    glass: { job: 'Champion', name: 'Cullet', cost: 140, hp: 320, dmg: 29, cd: 0.65, range: 0.95, speed: 3.8, plate: 0, r: 0.42, role: 'strike', air: true,
      skill: { kind: 'dash', name: 'Clean Line', wait: 14, time: 0.28, len: 9, wide: 0.5, mult: 4.8, back: 2 } },
    night: { job: 'Champion', name: 'Captain Fuse', cost: 140, hp: 350, dmg: 54, cd: 1.15, range: 5, speed: 2.3, plate: 0, r: 0.42, role: 'back', air: true, shot: 'gun',
      skill: { kind: 'drop', name: 'Powder Drop', wait: 16, delay: 0.9, rad: 1.9, mult: 6.8, pinned: 1.5 } },
    due: { job: 'Champion', name: 'Mister Arrears', cost: 140, hp: 420, dmg: 50, cd: 1.1, range: 4.4, speed: 2.3, plate: 0, r: 0.42, role: 'back', air: true, shot: 'glow',
      skill: { kind: 'raise', name: 'Back to Work', wait: 17, rad: 2.7, n: 7, ago: 10, time: 10, hp: 0.8, dmg: 1, wake: 0.5 } }
  };
  Object.assign(PATHS.kiln, { champ: [{ name: 'Aftershock', desc: 'A second blow follows, with 60% of the damage.', again: 0.6 }, { name: 'Stand Ground', desc: 'For 4 seconds robots go for him, and he takes 60% less.', brace: 4, cut: 0.6 }] });
  Object.assign(PATHS.glass, { champ: [{ name: 'There and Back', desc: 'She cuts the same line again on the way back.', twice: true }, { name: 'Weak Point', desc: 'Robots below 30% health fall at once. Not bosses.', under: 0.3 }] });
  Object.assign(PATHS.night, { champ: [{ name: 'Second Barrel', desc: 'Another lands on the same spot a second later.', again: 1 }, { name: 'Burning Tar', desc: 'The ground burns for 5 seconds.', tar: 5, share: 0.05 }] });
  Object.assign(PATHS.due, { champ: [{ name: 'Overtime', desc: 'The raised ones stay twice as long.', time: 20 }, { name: 'Final Notice', desc: 'The raised ones blow up when they go.', fuse: 1.1 }] });
  // Experience: each wave's robots share out 1 point, double for what the champion beats itself. GROW: the points each level takes.
  const GROW = [0, 1.5, 4.2, 8, 12.5], RAID_XP = 0.03, FIRST_WAIT = 3;
  // What each level multiplies. A champion starts below a fighter of its price and ends above one.
  const HEROIC = [0.8, 1.5, 2.8, 5.2, 9], rankOf = (type, lvl) => (type === 'champ' ? HEROIC : CFG.LEVEL)[lvl - 1];
  const jobOf = u => u.type === 'champ' ? CHAMPS[u.people] : FIGHTERS[u.type];
  const basePath = {};
  const pathOf = f => f.path ? PATHS[f.people][f.type][f.path - 1] : basePath;
  const reach = f => f.dim && jobOf(f).shot ? TWISTS.dark.sight : f.type === 'burst' && PEOPLES[f.people].aura ? pathOf(f).rad || PEOPLES[f.people].aura.rad : jobOf(f).range + (jobOf(f).shot ? PEOPLES[f.people].reach || 0 : 0) + (pathOf(f).beamReach || 0);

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
    // It never stops to fight. Only a slow, a stun or enough damage on the way keeps it from the lamp.
    courier: { name: 'Night Courier', hp: 88, dmg: 0, cd: 1, range: 0.5, speed: 3.5, plate: 0, r: 0.36, bite: 20,
      rush: { from: 1 } },
    // Stays behind and mends the most damaged robot near it.
    clerk:   { name: 'Patch Clerk', hp: 120, dmg: 5, cd: 1.4, range: 3.6, speed: 1.9, plate: 0, r: 0.38, bite: 16, shot: 'spool',
      mend: { from: 1, every: 2.6, rad: 4.2, share: 0.3, boss: 0.03 } },
    // Shells whoever stands farthest back, from beyond their reach, and creeps closer with each shot.
    mortar:  { name: 'Postal Mortar', hp: 150, dmg: 30, cd: 2.6, range: 13, speed: 1.7, plate: 2, r: 0.5, bite: 24, shot: 'spool',
      lob: { from: 1, rad: 1.6, creep: 1, near: 3.5, gate: 2.6 } },
    // Items on fighters near it do nothing.
    puller:  { name: 'Fuse Puller', hp: 230, dmg: 16, cd: 1.3, range: 0.7, speed: 2.0, plate: 3, r: 0.46, bite: 26,
      jam: { from: 1, rad: 3 } },
    bailiff:  { name: 'The Bailiff',      hp: 1700, dmg: 32, cd: 1.5, range: 1.0, speed: 1.6, plate: 3, r: 1.0, bite: 130, boss: true, splash: 1.5,
      move: { kind: 'line', first: 3, every: 7, wind: 1.6, reach: 3, len: 5.5, wide: 0.75, mult: 1.8 } },
    eviction: { name: 'The Eviction',     hp: 3000, dmg: 48, cd: 1.6, range: 1.4, speed: 1.6, plate: 3, r: 1.05, bite: 190, boss: true, splash: 1.7,
      move: { kind: 'shove', first: 2, every: 6, wind: 1.6, reach: 2, rad: 3.4, mult: 1.2, push: 3.9, stun: 1 } },
    auditor:  { name: 'The Last Auditor', hp: 2150, dmg: 38, cd: 1.4, range: 1.2, speed: 1.5, plate: 4, r: 1.2, bite: 130, boss: true, splash: 1.6,
      move: { kind: 'alarm', first: 3, every: 7, wind: 1.6, reach: 2.4, rad: 3.9, stun: 1.8, heal: 0.02 } }
  };

  // A robot's skill wakes up in its `from` wave; the waves before that teach you the robot itself.
  const awake = (S, skill) => skill && S.wave >= skill.from;

  /* ---- items: things a fighter wears. Bosses drop them, the shop sells them, and two that belong together turn into something else. ----
     Each one changes what its wearer does. Whoever wears it can take it off again between waves. */
  const ITEMS = {
    ember: { name: 'Ember Core', burn: 1.4, time: 3 },
    coil:  { name: 'Storm Coil', every: 2, range: 4.5, jumps: 3, mult: 1.1 },
    keg:   { name: 'Powder Keg', rad: 1.9, share: 0.45 },
    heart: { name: 'Giant Heart', hp: 2, dmg: 1.35, size: 1.5, r: 1.35 },
    hook:  { name: 'Dock Hook', every: 5, reach: 9, stun: 0.9, mult: 2 },
    frost: { name: 'Cold Lamp', rad: 3.6, slow: 0.5 },
    wick:  { name: 'Second Wick', rad: 2.2, mult: 0.3, hp: 0.5 },
    mask:  { name: 'Shadow Mask', n: 1, power: 0.6 },
    fang:  { name: 'Blood Valve', heal: 0.55 },
    bell:  { name: 'Brass Bell', lure: 4, cut: 0.4 }
  };
  const FUSED = {
    inferno: { of: ['ember', 'keg'], name: 'Inferno Keg', burn: 0.05, rad: 2.2, share: 0.4 },
    titan:   { of: ['heart', 'coil'], name: 'Storm Heart', jumps: 5 },
    sink:    { of: ['hook', 'frost'], name: 'Black Anchor', every: 7, rad: 6.5, stun: 1.2, share: 0.12 },
    phoenix: { of: ['ember', 'wick'], name: 'Phoenix Wick', times: 2, rad: 1.9, time: 5, share: 0.03 },
    pack:    { of: ['mask', 'fang'], name: 'Hungry Pack', n: 3 },
    peal:    { of: ['bell', 'coil'], name: 'Thunder Bell', mult: 1.3, rest: 0.5, jumps: 2, range: 3.5 },
    short:   { of: ['keg', 'wick'], name: 'Short Fuse', parts: 4, rad: 2.3, mult: 0.07 },
    cold:    { of: ['frost', 'bell'], name: 'Dead of Winter', every: 4, freeze: 1.6, share: 0.1 }
  };
  const itemOf = k => ITEMS[k] || FUSED[k], fuses = (a, b) => a !== b && Object.keys(FUSED).find(k => FUSED[k].of.includes(a) && FUSED[k].of.includes(b)) || '';
  // A roof has room for one of each pair, so ten Storm Hearts are never the answer.
  const owns = (S, pid, k) => S.players[pid].bag.includes(k) || S.units.some(u => u.f && u.lane === pid && !u.helper && u.items.includes(k));
  const pairOn = (S, f, k) => { for (const q of f.items) { const m = fuses(q, k); if (m && !owns(S, f.lane, m)) return m; } return ''; };
  const SHOP = { n: 3, cost: 35, step: 10, from: ['ember', 'coil', 'heart', 'hook', 'keg', 'mask'] };
  const shopCost = w => Math.round((SHOP.cost + SHOP.step * (w - 1)) / 5) * 5;
  // What a unit's gear does, worked out once. A fused item still does what its two halves did.
  function gearOf(items) {
    const g = {};
    for (const k of items || []) { g[k] = 1; if (FUSED[k]) for (const q of FUSED[k].of) g[q] = 1; }
    return g;
  }
  // On sale before each wave. One of the three belongs with something you already have, where there is such a thing.
  function shop(S, p) {
    const stream = { rng: S.seed ^ Math.imul(S.wave * 8 + p.id, 0x51ed2705) ^ 0x7a11 }, all = Object.keys(ITEMS), have = p.bag.concat(...S.units.filter(u => u.f && u.lane === p.id && !u.helper).map(u => u.items)), out = [];
    const take = list => out.push(list[Math.floor(rnd(stream) * list.length)]), free = () => all.filter(k => !out.includes(k));
    const fits = free().filter(k => have.some(h => { const m = fuses(h, k); return m && !have.includes(m); }) && !have.includes(k)); if (fits.length) take(fits);
    while (out.length < SHOP.n) { const fresh = free().filter(k => !have.includes(k)); take(fresh.length ? fresh : free()); }
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd(stream) * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
  // What each of a boss wave's three bosses is carrying. From the second boss on, it's a finished pair.
  function loot(seed, waves = WAVES.length) {
    const stream = { rng: seed ^ 0x2f6b1d }, out = {}; let bag = [], big = [];
    const draw = (from, list) => { if (!from.length) from.push(...list); return from.splice(Math.floor(rnd(stream) * from.length), 1)[0]; };
    WAVES.forEach((w, i) => { if (i < waves && w.trait === 'Boss') out[i + 1] = SIDES.map(() => i < 5 ? draw(bag, Object.keys(ITEMS)) : draw(big, Object.keys(FUSED))); });
    return out;
  }
  // Your one moment of being unstoppable. Beaten robots fill it, combos fill it faster, and you choose when.
  const OVER = { need: 60, time: 9, haste: 2.2, oil: 2, warn: 2 };
  // One burst that takes out three or more at once pays out of all proportion.
  const COMBO = { from: 3, most: 60, charge: 2 };
  const GEAR = 1.2, gearBy = w => { let n = 0; for (let i = 2; i <= w; i++) if (i % 5 === 2 || i % 5 === 4) n++; return n; }; // robots toughen up as items pile up

  /* ---- twists: some waves break the usual fight. Everybody gets the same one, and it's announced before you build. ---- */
  const TWISTS = {
    dark:     { name: 'Blackout', sight: 2.4, glow: 7, flares: 1 },
    stampede: { name: 'Stampede', n: 2, hp: 0.5, dmg: 0.6, speed: 1.45, most: 17 },
    colossus: { name: 'Colossus', hp: 0.9, dmg: 3.2, speed: 0.72, r: 1.05, size: 2.7, splash: 1.7, inside: 7 },
    breach:   { name: 'Break-in', share: 0.7 },
    convoy:   { name: 'Oil Run', n: 5, hp: 1.5, speed: 2.3, oil: 9, keep: 0.9, share: 0.5 }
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
    { u: [['courier', 6], ['tick', 5]], trait: 'Rush', tip: 'Couriers never stop to fight. Keep somebody at the back.' },
    { u: [['bailiff', 1], ['tick', 8]], trait: 'Boss', tip: 'It marks a line, then strikes it. Don\'t line up behind your Guard.' },
    { u: [['runner', 9], ['stamp', 3]], trait: 'Quick', tip: 'Runners now vault the first fighter they meet. Keep a second row.' },
    { u: [['shutter', 9], ['clerk', 3]], trait: 'Plated', tip: 'The Clerks patch up the plated ones. Beat the Clerks first.' },
    { u: [['tick', 30]], trait: 'Swarm', tip: 'In a huddle, single hits do half damage. Bursters break it.' },
    { u: [['mortar', 3], ['runner', 8]], trait: 'Siege', tip: 'Mortars shell your back row from afar. Shooters answer them; a flare stops them.' },
    { u: [['eviction', 1], ['runner', 8]], trait: 'Boss', tip: 'It throws all but Guards off their tiles. A Breaker\'s stun stops it.' },
    { u: [['courier', 8], ['eye', 9]], trait: 'Rush', tip: 'Couriers below, spotlights above. Slow them, and guard the back.' },
    { u: [['puller', 4], ['shutter', 6], ['stamp', 4]], trait: 'Plated', tip: 'Items near a Fuse Puller go dead. Keep yours apart, and beat it first.' },
    { u: [['stamp', 9], ['runner', 6], ['clerk', 3]], trait: 'Shooters', tip: 'Crates burst while Clerks undo your work. Reach their back row.' },
    { u: [['tick', 24], ['mortar', 3], ['courier', 5]], trait: 'Siege', tip: 'A huddle in front, shells on your back row, Couriers slipping past.' },
    { u: [['auditor', 1], ['tick', 9], ['puller', 2]], trait: 'Boss', tip: 'Its alarm stuns everyone near and heals it. Spread out, or stun it.' },
    { u: [['runner', 13], ['stamp', 8]], trait: 'Quick', tip: 'They vault your front row. Guard your shooters.' },
    { u: [['eye', 12], ['shutter', 5], ['clerk', 2]], trait: 'Flyers', tip: 'Spotlights first, then the Clerks behind the shells.' },
    { u: [['tick', 16], ['runner', 9], ['mortar', 4]], trait: 'Swarm', tip: 'A huddle in front, vaulters in it, shells from behind.' },
    { u: [['courier', 12], ['shutter', 6]], trait: 'Rush', tip: 'The plated ones hold you up while Couriers run.' },
    { u: [['bailiff', 2], ['eye', 8]], trait: 'Boss', tip: 'Two marked lines, with spotlights above.' },
    { u: [['runner', 14], ['eye', 9], ['stamp', 5]], trait: 'Quick', tip: 'Vaulters, spotlights and crates at once.' },
    { u: [['puller', 5], ['shutter', 7], ['clerk', 2]], trait: 'Plated', tip: 'Your items go dead around the Pullers. Strike from far away.' },
    { u: [['mortar', 6], ['eye', 9], ['courier', 5]], trait: 'Siege', tip: 'Shells, spotlights and Couriers. No tile is safe.' },
    { u: [['tick', 21], ['shutter', 8], ['clerk', 4]], trait: 'Swarm', tip: 'Bursters for the huddle, Breakers for the shells, and somebody for the Clerks.' },
    { u: [['auditor', 1], ['eviction', 1], ['runner', 5], ['puller', 2]], trait: 'Boss', tip: 'One throws you together, the other stuns the crowd.' }
  ];
  const HP_GROW = 1.31, DMG_GROW = 1.14, LATE = 1.06;

  const hpScale = w => raise(HP_GROW, Math.min(14, w - 1)) * raise(LATE, Math.max(0, w - 15)), dmgScale = w => raise(DMG_GROW, Math.min(14, w - 1)) * raise(LATE, Math.max(0, w - 15));
  const plateScale = w => 1 + (w - 1) * 0.16;
  const raidCost = (type, w) => Math.round(RAIDERS[type].cost * (1 + (w - 1) * 0.16) / 5) * 5;
  const millCost = p => Math.round((CFG.MILL_COST + CFG.MILL_STEP * p.mills) * (PEOPLES[p.people].mill || 1));
  const cost = (type, people) => type === 'champ' ? CHAMPS[people].cost : Math.round(FIGHTERS[type].cost * (PEOPLES[people]?.cost || 1));
  const upCost = f => f.lvl >= CFG.LEVEL.length ? Infinity : Math.round(cost(f.type, f.people) * CFG.UP_COST[f.lvl - 1]);
  const bountyPool = w => 50 + 9 * w;
  const millMax = S => S.waves === CFG.QUICK ? Math.min(CFG.QUICK_MILLS, 3 + (S.wave >> 1)) : CFG.MILL_MAX; // a new spot opens every other wave, so pumps stay a question until the middle of the match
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
    p.jobs = Object.fromEntries([...Object.keys(FIGHTERS), 'champ'].map(type => [type, [who.kit[type]]]));
    p.pick = null; p.stats.items = 0; p.bossesLeft = 0;
    p.bag = []; p.shop = []; p.glow = 0; p.did = {}; p.charge = 0; p.over = 0; p.wait = 0; p.casts = 0;
  }
  function waveElement(S, lane, w = S.wave) {
    return S.offers[w] ? (w === S.wave && S.players[lane].pick) || S.offers[w][0] : S.elements[w];
  }
  const lootOf = (S, p) => { const o = S.offers[S.wave], i = o ? o.indexOf(p.pick || o[0]) : -1; return i < 0 ? '' : S.loot[S.wave][i]; };

  function create(seed, players, waves = WAVES.length) {
    if (waves !== WAVES.length && waves !== CFG.QUICK) throw new RangeError('Choose Full or Quick.');
    const S = {
      v: 5, seed, waves, ground: [], offers: offers(seed, waves), loot: loot(seed, waves), twists: twists(seed, waves), elements: schedule(seed, waves), sudden: false, swarm: 0, rng: seed | 0, tick: 0, phase: 'build', wave: 1, clock: CFG.FIRST_BUILD, battleT: 0, nextId: 1,
      teams: [0, 1].map(() => ({ core: CFG.CORE, max: CFG.CORE, leaks: 0, zap: 0 })),
      players: players.map((p, i) => ({
        id: i, team: i >> 1, name: p.name, people: p.people || Object.keys(PEOPLES)[i], ai: p.ai || null, boost: (p.boost || 1) * (waves === CFG.QUICK && PEOPLES[p.people || Object.keys(PEOPLES)[i]].quick || 1), brass: CFG.START, mills: 0, trade: 0, ready: false, flares: 0, dare: false, dares: 0, held: 0,
        incoming: [], stats: { built: 0, kills: 0, leaks: 0, raids: 0, plunder: 0, earned: 0 }
      })),
      units: [], shots: [], queue: [], falls: [], graves: [], result: null, events: []
    };
    S.players.forEach(initJobs);
    // Everybody starts with the same item, so the first wave already has something in it.
    const first = SHOP.from[Math.floor(rnd({ rng: seed ^ 0x19d3 }) * SHOP.from.length)];
    for (const p of S.players) { p.bag.push(first); p.shop = shop(S, p); }
    return S;
  }
  const emit = (S, e) => { if (S.events) S.events.push(e); };

  // One place that works out what a fighter or a machine is worth. The rules and the descriptions both use it.
  function fighterStats(type, people, lvl) {
    const d = jobOf({ type, people }), m = rankOf(type, lvl), who = PEOPLES[people];
    return { hp: Math.round(d.hp * m * (type === 'guard' && who.guardHp || who.hp || 1)), dmg: d.dmg * m * (who.dmg || 1) * (d.shot ? 1 : who.melee || 1) * (type === 'burst' && who.aura ? who.aura.hit : 1), plate: d.plate * (1 + (lvl - 1) * CFG.PLATE_LVL), haste: who.swift || 1, heal: (d.heal || 0) * m };
  }
  // A Quick match leaves its oil for fighters instead of pumps, so from wave 6 its robots toughen up faster.
  function foeStats(d, w, quick) { return { hp: Math.round(d.hp * hpScale(w) * raise(GEAR, gearBy(w)) * (quick && w > 5 ? 1 + (w - 5) * CFG.QUICK_HP : 1)), dmg: d.dmg * dmgScale(w), plate: d.plate * plateScale(w) }; }

  function setStats(f) {
    const v = fighterStats(f.type, f.people, f.lvl);
    f.max = f.hp = v.hp; f.haste = v.haste; f.dmg = v.dmg; f.plate = v.plate; f.r = jobOf(f).r; f.big = 0;
    f.gear = gearOf(f.items);
    if (f.gear.heart) { const m = ITEMS.heart; f.max = f.hp = Math.round(v.hp * m.hp); f.dmg = v.dmg * m.dmg; f.big = m.size; f.r *= m.r; }
  }
  function rest(f) {
    if (f.off) { f.gear = f.off; f.off = null; } f.jam = 0;
    f.x = f.px = cellX(f.c); f.y = f.py = cellY(f.r0); f.dead = false; f.hp = f.max;
    f.rage = 0; f.shield = 0; f.nursed = false; f.chain = 0;
    f.cdT = 0; f.tid = 0; f.stun = 0; f.slow = 0; f.guard = 0; f.hits = 0; f.look = 0; f.moving = false; f.rose = false; f.call = 0; f.callT = 0; f.sing = 0; f.dodged = 0; f.lit = 0; f.relit = 0; f.arcs = 0; f.q = 0; f.pullT = 2; f.iceT = 2.5; f.pealT = 0; f.act = null; f.brace = 0;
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
    // Between waves a fighter goes to any tile of yours; if somebody stands there, the two swap.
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
    if (cmd.k === 'buy') {
      const i = p.shop.indexOf(cmd.item);
      if (S.phase !== 'build' || i < 0 || !cmd.item) return no('That item is not on sale.');
      if (!pay(shopCost(S.wave))) return no('Not enough oil.');
      p.shop[i] = ''; p.bag.push(cmd.item); p.stats.items++;
      emit(S, { e: 'item', lane: pid, item: cmd.item, how: 'buy' });
      return { ok: true };
    }
    if (cmd.k === 'wear' || cmd.k === 'strip') {
      const f = S.units.find(u => u.id === cmd.id && u.f && u.lane === pid), wear = cmd.k === 'wear';
      if (!f) return no('That fighter is gone.');
      if (S.phase !== 'build') return no('You can change items between waves.');
      const from = wear ? p.bag : f.items, i = from.indexOf(cmd.item);
      if (i < 0) return no(wear ? 'That item is not in your bag.' : 'It does not wear that.');
      if (!wear) { p.bag.push(f.items.splice(i, 1)[0]); setStats(f); emit(S, { e: 'strip', id: f.id, lane: pid }); return { ok: true }; }
      const made = pairOn(S, f, cmd.item), mate = made ? f.items.findIndex(k => fuses(k, cmd.item) === made) : -1;
      if (!made && f.items.length >= CFG.WEAR) return no('It already wears ' + CFG.WEAR + ' items.');
      if (!made && f.gear[cmd.item]) return no('It already wears one of those.');
      p.bag.splice(i, 1); if (made) f.items[mate] = made; else f.items.push(cmd.item);
      setStats(f);
      emit(S, { e: 'wear', id: f.id, lane: pid, x: f.x, y: f.y, item: made || cmd.item, fuse: made });
      return { ok: true };
    }
    if (cmd.k === 'build') {
      const champ = cmd.type === 'champ', d = champ ? CHAMPS[p.people] : FIGHTERS[cmd.type], { c, r } = cmd;
      if (!champ && !Object.hasOwn(FIGHTERS, cmd.type) || !(c >= 0 && c < CFG.COLS && r >= 0 && r < CFG.ROWS) || c % 1 || r % 1) return no('Pick a tile on your deck.');
      if (S.phase !== 'build') return no('You can place fighters between waves.');
      if (S.units.some(u => u.f && u.lane === pid && u.c === c && u.r0 === r)) return no('That tile is taken.');
      if (champ && championOf(S, pid)) return no('A roof has one champion.');
      const price = cost(cmd.type, p.people);
      if (!pay(price)) return no('Not enough oil.');
      const f = { id: S.nextId++, f: true, lane: pid, people: p.people, type: cmd.type, element: p.jobs[cmd.type].slice(), items: [], lvl: 1, c, r0: r, r: d.r, spent: price, born: S.wave, fresh: price, ...(champ ? { xp: 0 } : {}) };
      setStats(f); rest(f); S.units.push(f); p.stats.built++;
      emit(S, { e: 'build', id: f.id, lane: pid, x: f.x, y: f.y });
      return { ok: true, id: f.id };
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
        if (f.type === 'champ') return no('A champion grows by fighting, not by oil.');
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
        p.brass += back; p.bag.push(...f.items); S.units.splice(S.units.indexOf(f), 1);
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
    if (cmd.k === 'skill') { // aimed like the flare
      if (S.phase !== 'battle') return no('Save it for the wave.');
      if (!(cmd.x >= 0 && cmd.y >= 0)) return no('Aim at your own roof.');
      const why = cast(S, p, cmd.x / 10 - CFG.FLARE.edge, cmd.y / 10);
      return why ? no(why) : { ok: true };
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
  const dareStreak = p => Math.min(CFG.DARE.steps, p.dares), dareFoes = p => ({ hp: CFG.DARE.hp + dareStreak(p) * CFG.DARE.moreHp, dmg: CFG.DARE.dmg + dareStreak(p) * CFG.DARE.moreDmg });
  const darePay = (p, w) => Math.round(bountyPool(w) * CFG.DARE.pay * (1 + dareStreak(p) * CFG.DARE.step));
  function flare(S, lane, x, y) {
    const m = CFG.FLARE, p = S.players[lane]; let perfect = false;
    if (twistOf(S) === 'dark') p.glow = TWISTS.dark.glow;
    for (const u of S.units) {
      if (u.f || u.dead || u.run > 0 || u.lane !== lane || away(u.x - x, u.y - y) > m.rad + u.r) continue;
      const d = defOf(u);
      if (!d.boss) { u.stun = Math.max(u.stun, u.big ? m.boss : m.stun); if (u.from < 0 && d.shell) u.used = 1; continue; }
      if (u.wind > 0) {
        if (u.wind <= m.perfect + 1e-9) { perfect = true; u.stun = Math.max(u.stun, m.stagger); u.open = m.stagger; }
        u.wind = 0; u.ringT = d.move.every;
        if (!u.open) emit(S, { e: 'broke', id: u.id, lane, x: u.x, y: u.y, flare: true });
      }
      u.stun = Math.max(u.stun, m.boss);
    }
    emit(S, { e: 'flare', lane, x, y, perfect });
  }

  /* ---- what champions do ---- */
  const championOf = (S, pid) => S.units.find(u => u.f && u.lane === pid && u.type === 'champ' && !u.helper);
  const skillOf = c => ({ ...CHAMPS[c.people].skill, ...pathOf(c) });
  const ledge = (x, y) => [Math.max(-CFG.HALF_W, Math.min(CFG.HALF_W, x)), Math.max(0.6, Math.min(CFG.END_Y - 0.5, y))];
  // Where a dash from here towards that spot ends: at the spot, or as far as she gets.
  function dashTo(c, m, x, y) { const dx = x - c.x, dy = y - c.y, far = away(dx, dy) || 0.01, go = Math.min(m.len, far); return [c.x + dx / far * go, c.y + dy / far * go]; }
  // How far a point is from the line between two others.
  function offLine(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0; return away(px - ax - dx * t, py - ay - dy * t); }
  const bodies = (S, lane, m, x, y) => S.graves.filter(g => g.lane === lane && S.battleT - g.at <= m.ago && away(g.x - x, g.y - y) <= m.rad).slice(-m.n);
  function cast(S, p, tx, ty) {
    const c = championOf(S, p.id);
    if (!c) return 'You have no champion yet.';
    if (c.dead) return 'Your champion is down until the next wave.';
    if (p.wait > 0 || c.act) return 'The skill is not ready yet.';
    if (c.stun > 0 && !(p.over > 0)) return 'Your champion is stunned.';
    const m = skillOf(c); let [x, y] = ledge(tx, ty);
    if (m.kind === 'leap') { c.act = { k: 'leap', fx: c.x, fy: c.y, x, y, left: m.time, time: m.time }; if (m.brace) c.brace = m.brace + m.time; }
    if (m.kind === 'dash') { [x, y] = dashTo(c, m, x, y); c.act = { k: 'dash', fx: c.x, fy: c.y, x, y, left: m.time, time: m.time, hit: [], back: !!m.twice }; }
    if (m.kind === 'drop') { S.falls.push({ lane: p.id, x, y, left: m.delay, src: c.id, mult: m.mult }); if (m.again) S.falls.push({ lane: p.id, x, y, left: m.delay + m.again, src: c.id, mult: m.mult }); }
    if (m.kind === 'raise') {
      const up = bodies(S, p.id, m, x, y), own = S.sudden ? [] : S.units.filter(o => o.f && o.dead && !o.helper && o.lane === p.id && away(o.x - x, o.y - y) <= m.rad);
      if (!up.length && !own.length) return 'Nobody has fallen there yet.';
      S.graves = S.graves.filter(g => !up.includes(g));
      for (const o of own) { o.dead = false; o.hp = o.max * m.wake; o.stun = 0.5; o.q = 0; emit(S, { e: 'rise', id: o.id, lane: o.lane, x: o.x, y: o.y }); }
      for (const g of up) {
        const h = { id: S.nextId++, f: true, helper: true, risen: g.type, life: m.time, type: 'blade', people: c.people, lane: p.id, lvl: 1, element: c.element.slice(), c: Math.max(0, Math.min(CFG.COLS - 1, Math.round(g.x / CFG.CELL + (CFG.COLS - 1) / 2))), r0: Math.max(0, Math.min(CFG.ROWS - 1, Math.round((g.y - CFG.GRID_Y) / CFG.CELL - 0.5))), r: 0.34 };
        setStats(h); rest(h); h.max = h.hp = Math.round(c.max * m.hp); h.dmg = c.dmg * m.dmg; h.stun = 0.4; h.x = h.px = g.x; h.y = h.py = g.y; if (m.fuse) h.fuse = m.fuse; S.units.push(h);
        emit(S, { e: 'rise', id: h.id, lane: h.lane, x: h.x, y: h.y });
      }
    }
    if (x !== c.x || y !== c.y) { const far = away(x - c.x, y - c.y) || 0.01; c.fx = (x - c.x) / far; c.fy = (y - c.y) / far; }
    p.wait = m.wait; p.casts++;
    emit(S, { e: 'skill', kind: m.kind, id: c.id, lane: p.id, people: c.people, x, y, fx: c.x, fy: c.y, rad: m.rad || 0, time: m.time || m.delay || 0, again: m.again || 0 });
    return '';
  }
  // One blow of a champion's skill on everything `in` it.
  function blow(S, c, x, y, dmg, inside, after, by) {
    burst(S, S.players[c.lane], x, y, () => {
      for (const u of S.units) {
        if (!prey(u, c.lane) || !inside(u)) continue;
        hurt(S, u, typeof dmg === 'function' ? dmg(u) : dmg, c, by); if (after) after(u);
      }
    });
  }
  function slam(S, c, m, x, y, part) {
    emit(S, { e: 'land', id: c.id, lane: c.lane, x, y, rad: m.rad, again: part < 1 });
    blow(S, c, x, y, c.dmg * (1 + (c.rage || 0)) * m.mult * part, u => away(u.x - x, u.y - y) <= m.rad + u.r, u => {
      if (u.dead) return; const boss = heavy(u); u.stun = Math.max(u.stun, boss ? m.boss : m.stun);
      if (u.wind > 0) { u.wind = 0; u.ringT = defOf(u).move.every; emit(S, { e: 'broke', id: u.id, lane: c.lane, x: u.x, y: u.y, champ: true }); }
    }, 'slam');
  }
  // A champion in the middle of its skill. Nothing touches it while it lasts.
  function perform(S, c, dt) {
    const a = c.act, m = skillOf(c), ox = c.x, oy = c.y;
    if (a.k === 'shock') { a.left -= dt; if (a.left < 1e-9) { c.act = null; if (!c.dead) slam(S, c, m, a.x, a.y, m.again); } return false; }
    a.left -= dt; const k = Math.min(1, 1 - a.left / a.time); c.x = a.fx + (a.x - a.fx) * k; c.y = a.fy + (a.y - a.fy) * k; c.moving = true; c.tid = 0; c.look = 0;
    if (a.k === 'dash') {
      let beat = 0;
      blow(S, c, c.x, c.y, u => m.under && !heavy(u) && u.hp < u.max * m.under ? 1e9 : c.dmg * m.mult, u => !a.hit.includes(u.id) && offLine(u.x, u.y, ox, oy, c.x, c.y) <= m.wide + u.r && a.hit.push(u.id), u => { if (u.dead) beat++; }, 'dash');
      if (beat) { const p = S.players[c.lane]; p.wait = Math.max(0.5, p.wait - m.back * beat); }
    }
    if (a.left < 1e-9) {
      c.act = null;
      if (a.k === 'leap') { slam(S, c, m, c.x, c.y, 1); if (m.again) c.act = { k: 'shock', x: c.x, y: c.y, left: 0.8 }; }
      if (a.k === 'dash' && a.back) { c.act = { k: 'dash', fx: c.x, fy: c.y, x: a.fx, y: a.fy, left: a.time, time: a.time, hit: [], back: false }; emit(S, { e: 'skill', kind: 'dash', id: c.id, lane: c.lane, people: c.people, x: a.fx, y: a.fy, fx: c.x, fy: c.y, rad: 0, time: a.time, again: 0, back: true }); }
    }
    return true;
  }
  function fall(S, q) {
    const c = S.units.find(u => u.id === q.src); if (!c) return; const m = skillOf(c);
    emit(S, { e: 'boom', lane: q.lane, x: q.x, y: q.y, rad: m.rad, fire: true, champ: true });
    blow(S, c, q.x, q.y, u => c.dmg * q.mult * (u.stun > 0 ? m.pinned : 1), u => away(u.x - q.x, u.y - q.y) <= m.rad + u.r, null, 'blast');
    if (m.tar) S.ground.push({ lane: q.lane, x: q.x, y: q.y, rad: m.rad, left: m.tar, share: m.share, dmg: 0, element: null });
  }
  // The raised ones go out with a bang, where that path was chosen.
  function pop(S, u) { const c = championOf(S, u.lane) || u, n = u.dmg * 2.2 * u.fuse; u.fuse = 0; emit(S, { e: 'boom', lane: u.lane, x: u.x, y: u.y, rad: 1.5 }); blow(S, { ...u, id: c.id, gear: {}, rage: 0 }, u.x, u.y, n, o => away(o.x - u.x, o.y - u.y) <= 1.5 + o.r, null, 'blast'); }
  // The best spot for the skill right now, and what it would do there, as a share of the lamp damage those robots carry. slip: how far off the aim is.
  function aim(S, pid, lead = true) {
    const c = championOf(S, pid), out = { x: 0, y: 0, score: 0, all: 0 }; if (!c || c.dead) return out;
    const m = skillOf(c), dmg = c.dmg * (m.mult || 1), foes = [];
    for (const u of S.units) if (prey(u, pid) && u.y > 1) {
      const d = defOf(u), go = lead && m.delay && u.moving && !(u.stun > m.delay) ? m.delay * d.speed * (u.pace || 1) * (1 - (u.chill || 0)) : 0, w = d.bite * (u.toll ? 6 : u.worth ?? 1);
      foes.push({ u, x: u.x + (u.fx || 0) * go, y: Math.min(CFG.END_Y, u.y + (u.fy ?? 1) * go), w }); out.all += w * u.hp / u.max;
    }
    if (m.kind === 'raise') {
      for (const g of S.graves) if (g.lane === pid && S.battleT - g.at <= m.ago) { const n = bodies(S, pid, m, g.x, g.y).length, own = S.units.filter(o => o.f && o.dead && !o.helper && o.lane === pid && away(o.x - g.x, o.y - g.y) <= m.rad).length, v = foes.length ? (n + own * 2) / m.n * out.all * 0.6 : 0; if (v > out.score) Object.assign(out, { x: g.x, y: g.y, score: v }); }
      return out;
    }
    const step_ = Math.max(1, Math.floor(foes.length / 14));
    for (let i = 0; i < foes.length; i += step_) {
      let { x, y } = foes[i], v = 0;
      if (m.kind === 'dash') { const far = away(x - c.x, y - c.y) || 0.01, go = Math.min(m.len, far + 1.6); [x, y] = ledge(c.x + (x - c.x) / far * go, c.y + (y - c.y) / far * go); }
      else if (m.kind === 'leap' && y < 2) continue;
      for (const q of foes) {
        if (m.kind === 'dash' ? offLine(q.x, q.y, c.x, c.y, x, y) > m.wide + q.u.r : away(q.x - x, q.y - y) > m.rad + q.u.r) continue;
        const hit = dmg * matchup(c.element, q.u.element) * (m.pinned && q.u.stun > m.delay ? m.pinned : 1), down = hit >= q.u.hp;
        v += q.w * (Math.min(q.u.hp, hit) / q.u.max + (m.stun ? heavy(q.u) ? q.u.wind > 0 ? 0.5 : 0.02 : 0.2 : 0) + (down ? m.back ? 0.3 : 0.1 : 0));
      }
      if (v > out.score) Object.assign(out, { x, y, score: v });
    }
    return out;
  }
  // Use it now, or hold it for something better? The longer it has been ready, the less it takes.
  const worthIt = (S, p, a, part = 0.5, patience = 6) => a.score > 3 && a.score >= a.all * part * Math.max(0, 1 + p.wait / patience);
  function learn(S, t, src) {
    const c = championOf(S, t.lane); if (!c || c.dead) return;
    const n = t.from >= 0 ? RAID_XP : t.toll ? 1 : S.sudden ? 0 : purse(S.wave, t.type) * (t.worth ?? 1);
    c.xp += n * (src.id === c.id || src.risen ? 2 : 1);
  }
  function grow(S, f) {
    let up = 0; while (f.lvl < CFG.LEVEL.length && f.xp >= GROW[f.lvl]) { f.lvl++; up++; }
    if (up) { setStats(f); emit(S, { e: 'grown', id: f.id, lane: f.lane, lvl: f.lvl, x: f.x, y: f.y }); }
  }

  /* ---- what items do ---- */
  const note = (S, lane, k, n) => { const did = S.players[lane].did; did[k] = (did[k] || 0) + n; };
  const prey = (u, lane) => !u.f && !u.dead && !(u.run > 0) && u.lane === lane, heavy = u => u.big || defOf(u).boss;
  // Fire remembers whose it is, so a robot that burns to death still counts as that fighter's.
  function light(S, u, dmg, src) { if (!u.burns) u.burns = []; u.burns.push({ left: ITEMS.ember.time, next: S.tick + 1 / CFG.DT, dmg, g: src ? src.gear : 0 }); }
  function embers(S, u, part) { const n = u.max * part * (heavy(u) ? 0.15 : 1); note(S, u.lane, 'phoenix', Math.min(n, u.hp)); tickDamage(S, u, n); }
  // Counts what falls inside one burst, chains included.
  function burst(S, p, x, y, act) {
    if (p.tally != null) return act();
    p.tally = 0; act(); const n = p.tally; delete p.tally;
    if (n < COMBO.from) return;
    const got = Math.min(COMBO.most, n * n); p.brass += got; p.stats.earned += got; if (p.charge < OVER.need && !(p.over > 0)) { p.charge = Math.min(OVER.need, p.charge + (n - 2) * COMBO.charge); if (p.charge === OVER.need) emit(S, { e: 'over-ready', lane: p.id }); }
    emit(S, { e: 'combo', lane: p.id, x, y, n, got });
  }
  // Everything that blows up goes through here. An explosion can set off the next one.
  function explode(S, src, x, y, rad, k, of) {
    burst(S, S.players[src.lane], x, y, () => {
      emit(S, { e: 'boom', lane: src.lane, x, y, rad, fire: !!src.gear.inferno });
      for (const u of S.units) {
        if (!prey(u, src.lane) || away(u.x - x, u.y - y) > rad + u.r) continue;
        const n = of(u); note(S, src.lane, k, Math.min(n, u.hp)); if (src.gear.inferno) light(S, u, u.max * FUSED.inferno.burn / (heavy(u) ? 5 : 1), src); tickDamage(S, u, n, src);
      }
    });
  }
  function arcs(S, src, t, base, jumps, range, k) {
    const hit = [t]; let from = t;
    for (let i = 0; i < jumps; i++) {
      let next = null, near = range;
      for (const o of S.units) { if (!prey(o, src.lane) || hit.includes(o)) continue; const gap = away(o.x - from.x, o.y - from.y); if (gap <= near) { near = gap; next = o; } }
      if (!next) return;
      emit(S, { e: 'arc', lane: src.lane, x: from.x, y: from.y, tx: next.x, ty: next.y });
      const was = next.hp; hurt(S, next, base, src, 'jump'); note(S, src.lane, k, was - Math.max(0, next.hp)); hit.push(next); from = next;
    }
  }
  // Runs every tick of a wave, for each fighter that wears something.
  function gear(S, f, lane, dt) {
    const g = f.gear;
    if (f.pealT > 0) f.pealT -= dt;
    if (g.frost && S.tick % 4 === 0) for (const u of lane) if (prey(u, f.lane) && away(u.x - f.x, u.y - f.y) <= ITEMS.frost.rad + u.r) { u.wet = Math.max(u.wet || 0, 0.5); u.chill = Math.max(u.chill || 0, ITEMS.frost.slow); }
    if (g.cold && (f.iceT -= dt) <= 0) {
      const m = FUSED.cold, near = lane.filter(u => prey(u, f.lane) && away(u.x - f.x, u.y - f.y) <= ITEMS.frost.rad + u.r);
      if (!near.length) f.iceT = 0.3; else {
        f.iceT = m.every; emit(S, { e: 'freeze', lane: f.lane, x: f.x, y: f.y, rad: ITEMS.frost.rad, time: m.freeze });
        burst(S, S.players[f.lane], f.x, f.y, () => { for (const u of near) { if (!heavy(u)) { u.stun = Math.max(u.stun, m.freeze); u.ice = m.freeze; } const n = u.max * m.share / (heavy(u) ? 4 : 1); note(S, f.lane, 'cold', Math.min(n, u.hp)); tickDamage(S, u, n, f); } });
      }
    }
    if ((g.hook || g.sink) && !(f.stun > 0) && (f.pullT -= dt) <= 0) {
      const y = f.y - 1.1 - f.r;
      if (g.sink) {
        const m = FUSED.sink, near = lane.filter(u => prey(u, f.lane) && !heavy(u) && !u.gold && away(u.x - f.x, u.y - f.y) <= m.rad);
        if (near.length < 3) f.pullT = 0.3; else {
          f.pullT = m.every; emit(S, { e: 'sink', lane: f.lane, x: f.x, y, rad: m.rad });
          burst(S, S.players[f.lane], f.x, y, () => { for (const u of near) { u.x = u.px = f.x + (u.x - f.x) * 0.16; u.y = u.py = y + (u.y - y) * 0.16; u.stun = Math.max(u.stun, m.stun); const n = u.max * m.share; note(S, f.lane, 'sink', Math.min(n, u.hp)); tickDamage(S, u, n, f); } });
        }
      } else {
        const m = ITEMS.hook; let t = null, far = 2.4; // the one farthest away: shooters, and those about to slip past
        for (const u of lane) if (prey(u, f.lane) && !heavy(u) && u.y > 0.8) { const gap = away(u.x - f.x, u.y - f.y); if (gap <= m.reach && gap > far) { far = gap; t = u; } }
        if (!t) f.pullT = 0.3; else {
          f.pullT = m.every; emit(S, { e: 'hook', id: f.id, to: t.id, lane: f.lane, x: f.x, y: f.y, tx: t.x, ty: t.y });
          t.x = t.px = f.x + (t.x > f.x ? 0.25 : -0.25); t.y = t.py = f.y - f.r - t.r - 0.15; t.stun = Math.max(t.stun, m.stun); if (t.type === 'shutter') t.used = 1;
          const was = t.hp; hurt(S, t, f.dmg * m.mult, f, 'hook'); note(S, f.lane, 'hook', was - Math.max(0, t.hp));
        }
      }
    }
  }
  function charge(S, p, dt) {
    if (p.glow > 0) p.glow -= dt;
    { const was = p.wait; p.wait = Math.max(-30, p.wait - dt * (p.over > 0 ? OVER.haste : 1)); if (was > 0 && p.wait <= 0 && championOf(S, p.id)) emit(S, { e: 'skill-ready', lane: p.id }); }
    if (p.over > 0) { const was = p.over; p.over -= dt; if (was > OVER.warn && p.over <= OVER.warn) emit(S, { e: 'over-warn', lane: p.id }); if (p.over <= 0) emit(S, { e: 'over-off', lane: p.id }); }
  }
  // Before a wave: shadows step out beside whoever wears a mask.
  function muster(S, p) {
    p.glow = 0; p.did = {}; p.wait = FIRST_WAIT;
    for (const f of fightersOf(S, p.id)) if (f.gear.mask) for (let i = 0; i < (f.gear.pack ? FUSED.pack.n : ITEMS.mask.n); i++) {
      const side = i % 2 ? -1 : 1, items = f.items.filter(k => k !== 'mask' && k !== 'pack' && k !== 'wick' && k !== 'phoenix' && k !== 'short'), h = { ...f, id: S.nextId++, helper: true, shade: f.id, life: 1e6, element: f.element.slice(), items, gear: gearOf(items) };
      if (f.gear.pack) h.gear.fang = 1;
      h.max = h.hp = Math.round(f.max * ITEMS.mask.power); h.dmg = f.dmg * ITEMS.mask.power; h.x = h.px = Math.max(-CFG.HALF_W, Math.min(CFG.HALF_W, f.x + (i < 2 ? side * 0.8 : 0))); h.y = h.py = f.y + (i < 2 ? 0.3 : 0.8); S.units.push(h);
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
    const bold = from == null && S.players[lane].dare; if (bold) { const q = dareFoes(S.players[lane]); hp = Math.round(hp * q.hp); dmg *= q.dmg; }
    // Older saves mid-battle finish that wave on their original stream.
    const stream = from == null && S.robots ? S.robots[lane] : S;
    let x = d.boss ? 0 : (rnd(stream) - 0.5) * 6.2;
    const u = {
      id: S.nextId++, f: false, lane, type, element, from: from == null ? -1 : from, x, y: 0, px: x, py: 0, r: d.r, hp, max: hp, dmg,
      plate, cdT: 0.3, tid: 0, stun: 0, slow: 0, guard: 0, hits: 0, look: 0, run: 0, ringT: d.move ? d.move.first : d.mend ? d.mend.every : 0, wind: 0, wx: 0, wy: 0, used: 0, open: 0, dead: false, moving: true, ...(bold ? { bold: 1 } : {})
    };
    if (mod === 'half') { const m = TWISTS.stampede; u.hp = u.max = Math.round(hp * m.hp); u.dmg = dmg * m.dmg; u.pace = m.speed; u.worth = 1 / m.n; u.size = 0.86; }
    if (mod === 'side') { u.x = u.px = (rnd(stream) < 0.5 ? -1 : 1) * (CFG.HALF_W + 0.1); u.y = u.py = CFG.GRID_Y + CFG.CELL * (1.6 + rnd(stream) * 3.4); u.stun = 0.5; emit(S, { e: 'breach', lane, x: u.x, y: u.y }); }
    if (mod === 'gold') { const m = TWISTS.convoy; u.hp = u.max = Math.round(hp * m.hp); u.pace = m.speed; u.gold = m.oil; u.x = u.px = x * 0.5; }
    if (mod === 'inside') { u.hp = u.max = Math.round(hp * 0.8); u.worth = 0; }
    if (mod && mod.sum) { const m = TWISTS.colossus; u.hp = u.max = Math.round(mod.sum * m.hp); u.dmg = dmg * m.dmg; u.pace = m.speed; u.big = u.size = m.size; u.r = m.r; u.x = u.px = 0; u.used = 1; u.toll = mod.toll; }
    return u;
  }
  const defOf = u => u.f ? jobOf(u) : u.from >= 0 ? RAIDERS[u.type] : FOES[u.type];

  const SWARM = ['runner', 'tick', 'shutter', 'eye', 'stamp', 'courier', 'clerk'];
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
      if (S.offers[S.wave] && p.bossesLeft === 0) { const item = lootOf(S, p); p.bag.push(item); p.stats.items++; emit(S, { e: 'item', lane: p.id, item, how: 'boss' }); }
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
    S.shots = []; S.ground = []; S.falls = []; S.graves = [];
    S.units = S.units.filter(u => u.f && !u.helper);
    S.units.forEach(rest); S.units.forEach(f => { f.dim = false; if (f.type === 'champ') grow(S, f); });
    if (S.wave === S.waves) {
      S.sudden = true;
      for (const f of S.units) f.fresh = 0;
    } else S.wave++;
    for (const p of S.players) if (p.over > 0) { p.over = 0; emit(S, { e: 'over-off', lane: p.id }); }
    S.phase = 'build'; S.clock = S.waves === CFG.QUICK ? CFG.QUICK_BUILD : CFG.BUILD;
    for (const p of S.players) p.shop = S.sudden ? [] : shop(S, p);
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
  const SHOTS = { gun: 1, glow: 1, ring: 1, beam: 1 }, WIDE = { dash: 1, ring: 1, slam: 1, steam: 1, blast: 1, beam: 1, jump: 1, reflect: 1 };
  function huddled(S, t, huddle) {
    let n = 0;
    for (const o of S.units) if (o !== t && !o.f && !o.dead && !o.run && o.type === t.type && o.lane === t.lane && away(o.x - t.x, o.y - t.y) <= huddle.rad && ++n >= huddle.need) return true;
    return false;
  }
  function hurt(S, t, dmg, src, by) {
    if (t.dead || t.f && (S.players[t.lane].over > 0 || t.act && t.act.k !== 'shock')) return;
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
    const g = src.f && src.gear;
    if (t.f && t.gear?.bell) d *= 1 - ITEMS.bell.cut;
    if (t.brace > 0) d *= 1 - pathOf(t).cut;
    if (t.f) {
      const who = PEOPLES[t.people];
      if (who.dodge && ++t.dodged % who.dodge === 0) { emit(S, { e: 'dodge', id: t.id, lane: t.lane, x: t.x, y: t.y }); return; }
      if (who.rage) t.rage = Math.min(who.rageMax, t.rage + who.rage);
      d *= 1 - power(t, 'Rock') * FX.Rock.cut;
      if (who.shelter) for (const o of S.units) if (o.f && !o.dead && o !== t && o.lane === t.lane && o.type === 'guard' && pathOf(o).shelter && away(o.x - t.x, o.y - t.y) <= who.shelter.rad) { d *= 1 - who.shelter.cut; break; }
      const block = Math.min(t.shield, d); t.shield -= block; d -= block;
    } else if (src.f && defOf(t).fly) d *= PEOPLES[src.people]?.flyers || 1;
    if (!t.f && (src.type === 'champ' || src.risen)) note(S, t.lane, 'champ', Math.min(d, t.hp));
    t.hp -= d;
    if (src.f && src.element?.length && by !== 'jump' && by !== 'reflect') effects(S, src, t, d, dmg);
    if (!t.f && g) {
      if (g.fang && d > 0) { const who = src.shade && S.units.find(u => u.id === src.shade && !u.dead) || src; if (!who.dead) { const back = Math.min(d, t.max) * ITEMS.fang.heal; who.hp = Math.min(who.max, who.hp + back); if (src.shade) src.hp = Math.min(src.max, src.hp + back); } }
      if (by !== 'jump' && by !== 'reflect' && !t.dead) {
        if (g.ember) light(S, t, d * ITEMS.ember.burn / ITEMS.ember.time, src);
        if (g.coil && src.id && (src.arcs = (src.arcs || 0) + 1) % (g.titan ? 1 : ITEMS.coil.every) === 0) arcs(S, src, t, dmg * ITEMS.coil.mult, g.titan ? FUSED.titan.jumps : ITEMS.coil.jumps, ITEMS.coil.range, g.titan ? 'titan' : 'coil');
        if (t.dead) return;
      }
    }
    if (t.f && t.gear && !t.dead) {
      if (t.gear.peal && !(t.pealT > 0) && src.id && !src.f && !src.dead) { const m = FUSED.peal; t.pealT = m.rest; emit(S, { e: 'arc', lane: t.lane, x: t.x, y: t.y, tx: src.x, ty: src.y }); const was = src.hp; hurt(S, src, t.dmg * m.mult + src.max * 0.03, t, 'jump'); note(S, t.lane, 'peal', was - Math.max(0, src.hp)); arcs(S, t, src, t.dmg * m.mult, m.jumps, m.range, 'peal'); }
      if (t.gear.short) { const m = FUSED.short, q = Math.floor((1 - Math.max(0, t.hp) / t.max) * m.parts); if (q > t.q) { t.q = q; explode(S, t, t.x, t.y, m.rad, 'short', () => t.max * m.mult); } }
    }
    if (t.f && t.type === 'guard' && PEOPLES[t.people].reflect && src.id && !src.f && !src.dead) {
      emit(S, { e: 'reflect', id: t.id, to: src.id, lane: t.lane, x: t.x, y: t.y, tx: src.x, ty: src.y, element: t.element });
      hurt(S, src, d * (pathOf(t).reflect || PEOPLES[t.people].reflect), t, 'reflect');
    }
    emit(S, { e: 'hit', id: t.id, by, element: src.element });
    if (t.f && src && !src.f && src.id) {
      const shooter = !!defOf(src).shot;
      for (const o of S.units) if (o.f && !o.dead && o.lane === t.lane && (jobOf(o).shot ? shooter && !jobOf(o).heal : Math.min(away(o.x - t.x, o.y - t.y), away(cellX(o.c) - cellX(t.c), cellY(o.r0) - cellY(t.r0))) <= CFG.HELP)) { o.call = src.id; o.callT = S.battleT + CFG.HELP_TIME; }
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
      if (f.helper && !f.risen) count++;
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
  function kill(S, t, src) {
    if (!S.sudden && t.f && !t.helper && !t.rose && PEOPLES[t.people].rise) { // the Overdue get up once a wave
      t.rose = true; t.hp = t.max * PEOPLES[t.people].rise; t.stun = 0.7; t.q = 0; emit(S, { e: 'rise', id: t.id, lane: t.lane, x: t.x, y: t.y }); return;
    }
    t.dead = true; t.hp = 0; if (t.fuse) pop(S, t);
    if (t.f && t.people === 'night') loseNeighbor(S, t);
    emit(S, { e: 'die', id: t.id, f: t.f, type: t.type, lvl: t.lvl, from: t.from, lane: t.lane, x: t.x, y: t.y, run: t.run || 0, boss: !t.f && !!defOf(t).boss });
    if (t.f && t.gear && t.gear.wick && !t.helper && t.relit < (t.gear.phoenix ? FUSED.phoenix.times : 1)) { // the wick: it blows up, and stands up again
      const m = ITEMS.wick; t.relit++; t.dead = false; t.hp = t.max * m.hp; t.q = 0; t.stun = 0.5; emit(S, { e: 'phoenix', id: t.id, lane: t.lane, x: t.x, y: t.y });
      if (t.people === 'night') for (const f of S.units) if (f.f && !f.dead && adjacent(f, t)) f.mesh++;
      if (t.gear.phoenix) { const q = FUSED.phoenix; S.ground.push({ lane: t.lane, x: t.x, y: t.y, rad: q.rad, left: q.time, share: q.share, dmg: 0, element: null }); }
      explode(S, t, t.x, t.y, m.rad, 'wick', () => t.max * m.mult); return;
    }
    if (t.f || !src || !src.f) return;
    if (t.from >= 0 || t.type) learn(S, t, src);
    if (S.players[t.lane].people === 'due' && !t.run) { S.graves.push({ lane: t.lane, x: t.x, y: t.y, at: S.battleT, type: t.type }); if (S.graves.length > 80) S.graves.shift(); }
    const p = S.players[t.lane]; p.stats.kills++; if (p.tally != null) p.tally++;
    if (p.over > 0) { p.brass += OVER.oil; p.stats.earned += OVER.oil; } else if (p.charge < OVER.need && ++p.charge === OVER.need) emit(S, { e: 'over-ready', lane: t.lane });
    if (src.gear && src.gear.keg && !t.run) { const m = src.gear.inferno ? FUSED.inferno : ITEMS.keg; explode(S, { f: true, lane: t.lane, gear: src.gear }, t.x, t.y, m.rad, src.gear.inferno ? 'inferno' : 'keg', () => Math.min(t.max, hpScale(S.wave) * 420) * m.share); }
    if (t.gold) { const got = Math.round(t.gold + S.wave * 1.6); p.brass += got; p.stats.earned += got; emit(S, { e: 'gold', lane: t.lane, x: t.x, y: t.y, got }); return; }
    if (t.toll) { const all = Object.keys(ITEMS), item = all[Math.floor(rnd(S) * all.length)]; p.bag.push(item); p.stats.items++; emit(S, { e: 'item', lane: t.lane, item, how: 'giant', x: t.x, y: t.y }); }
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
      const kind = !u.f && (d.lob || awake(S, d.crate) && u.count % d.crate.every === 0) ? 'crate' : d.shot;
      const fire = (tt, m) => S.shots.push({ id: S.nextId++, lane: u.lane, f: u.f, kind, x: u.x, y: u.y, px: u.x, py: u.y, tid: tt.id, tx: tt.x, ty: tt.y, dmg: dmg * m, lvl: u.lvl || 1, src: u.id, element: u.element, sp: d.shot === 'gun' ? 15 : d.lob ? 7 : 10, ...(d.lob ? { rad: d.lob.rad, fx: u.x, fy: u.y } : {}) });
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
      if (!u.f && t.gear && t.gear.bell) dist -= ITEMS.bell.lure;
      if (!u.f && t.brace > 0) dist -= 6;
      if (dist < bd) { bd = dist; best = t; }
    }
    return best;
  }

  const lobAt = (u, d) => u.y < d.lob.gate ? 0 : Math.max(d.lob.near, d.range - (u.count || 0) * d.lob.creep);
  const aggroOf = (d, fighter) => fighter ? d.shot ? Math.max(CFG.AGGRO.fighterRanged, d.range + d.r + 0.2) : CFG.AGGRO.fighterMelee : d.shot ? CFG.AGGRO.foeRanged : CFG.AGGRO.foeMelee;
  function notice(S, u, d, lane) {
    const noticeRange = u.dim && d.shot ? TWISTS.dark.sight + u.r : aggroOf(d, u.f);
    if (d.lob && !u.big) { // whoever stands farthest back within reach
      let back = null; const far = lobAt(u, d) + u.r;
      for (const t of lane) if (t.f && !t.dead && away(t.x - u.x, t.y - u.y) - t.r <= far && (!back || t.y > back.y)) back = t;
      return back || nearest(S, u, d, d.range + u.r, null, lane);
    }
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

  // The Clerk's work: the most damaged robot near it gets part of its health back.
  function mend(S, u, m, lane) {
    let worst = null, low = 0.92;
    for (const o of lane) if (!o.f && !o.dead && o !== u && !o.gold && !(o.run > 0) && o.hp / o.max < low && away(o.x - u.x, o.y - u.y) <= m.rad) { low = o.hp / o.max; worst = o; }
    u.ringT = worst ? m.every : 0.3; if (!worst) return;
    worst.hp = Math.min(worst.max, worst.hp + worst.max * (heavy(worst) ? m.boss : m.share));
    emit(S, { e: 'mend', lane: u.lane, id: u.id, to: worst.id, x: u.x, y: u.y, tx: worst.x, ty: worst.y });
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

  function tickDamage(S, u, dmg, src) {
    if (u.dead) return;
    u.hp -= dmg;
    if (u.hp <= 0) kill(S, u, src || { f: true });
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
        g.share ? embers(S, o, g.share * dt) : tickDamage(S, o, g.dmg * dt * matchup(g.element, o.element));
      g.left -= dt; return g.left > 1e-9;
    });
    const bolt = !S.sudden && S.battleT > CFG.BOLT_AT, dark = twistOf(S) === 'dark';
    if (bolt && !S.bolted) { S.bolted = true; emit(S, { e: 'bolt' }); }
    for (const p of S.players) charge(S, p, dt);
    if (S.falls.length) S.falls = S.falls.filter(q => { if ((q.left -= dt) > 1e-9) return true; fall(S, q); return false; });
    if (S.auto != null && S.tick % 6 === 0) { const p = S.players[S.auto]; if (p.wait <= 0) { const a = aim(S, p.id); if (worthIt(S, p, a)) cast(S, p, a.x, a.y); } }

    for (let i = 0; i < S.units.length; i++) {
      const u = S.units[i]; if (u.dead) continue;
      u.px = u.x; u.py = u.y;
      const d = defOf(u);
      if (u.f) {
        if (dark || u.dim) u.dim = dark && !(S.players[u.lane].glow > 0);
        if (u.helper && (u.life -= dt) < 1e-9) { u.dead = true; if (u.fuse) pop(S, u); continue; }
        if (u.brace > 0) u.brace -= dt;
        if (u.act && perform(S, u, dt)) continue;
        if (u.hp < u.max && u.element.length) u.hp = Math.min(u.max, u.hp + u.max * FX.Leaf.regen * power(u, 'Leaf') * dt);
      } else {
        if (u.wet > 0 && (u.wet -= dt) < 1e-9) u.chill = 0;
        if (u.burns) for (let j = u.burns.length - 1; j >= 0; j--) {
          const burn = u.burns[j]; if (burn.next > S.tick) continue;
          tickDamage(S, u, burn.dmg, burn.g ? { f: true, gear: burn.g } : null); if (u.dead) break;
          burn.next += 1 / dt; if (!--burn.left) u.burns.splice(j, 1);
        }
        if (u.dead) continue;
      }
      if (u.run > 0) { // on the bridge, heading for the core
        u.run += dt * d.speed * 1.35 / CFG.BRIDGE;
        if (u.run >= 1) bite(S, u, d);
        continue;
      }
      if (u.ice > 0) u.ice -= dt;
      if (u.jam > 0 && (u.jam -= dt) < 1e-9 && u.off) { u.gear = u.off; u.off = null; }
      if (u.f && u.items && u.items.length || u.shade) gear(S, u, lanes[u.lane], dt);
      if (u.guard > 0) u.guard -= dt;
      if (u.slow > 0) u.slow -= dt;
      if (u.lit > 0) u.lit -= dt;
      if (u.open > 0) u.open -= dt;
      u.cdT -= dt;
      if (u.stun > 0 && !(u.f && S.players[u.lane].over > 0)) { u.stun -= dt; u.moving = false; continue; }
      if (d.mend && (u.ringT -= dt) <= 0) mend(S, u, d.mend, lanes[u.lane]);
      if (d.jam && S.tick % 4 === 0) for (const o of lanes[u.lane]) if (o.f && !o.dead && away(o.x - u.x, o.y - u.y) <= d.jam.rad + o.r) { if (!o.off && o.items && (o.items.length || o.shade)) { o.off = o.gear; o.gear = {}; emit(S, { e: 'jam', id: o.id, lane: o.lane, x: o.x, y: o.y }); } o.jam = 0.3; }
      if (d.move && !bolt && bossMove(S, u, d.move, dt, lanes[u.lane])) { u.moving = false; continue; }

      if (u.f && u.type === 'burst' && PEOPLES[u.people].aura) siren(S, u, d, lanes[u.lane], dt);
      if (d.heal && u.cdT <= 0 && support(S, u, d, lanes[u.lane])) continue;
      let t = u.tid ? byId.get(u.tid) : null;
      if (t && (t.dead || t.run > 0)) t = null;
      u.look -= dt;
      if (u.gold || d.rush) { t = null; u.tid = 0; u.look = 1; }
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
        } else if (dist - t.r - u.r <= (u.f ? reach(u) : u.big ? 1.1 : d.lob ? lobAt(u, d) : d.range)) {
          if (u.cdT <= 0) { u.cdT = (u.f ? cooldown(S, u, d) : d.cd) * (u.slow > 0 ? CFG.SLOW_CD : 1) * (1 + (u.chill || 0) * 0.8); strike(S, u, t, d); if (u.dead) continue; }
        } else { gx = u.fx; gy = u.fy; }
      } else if (!u.f) { gy = 1; gx = u.y > CFG.END_Y - 4 ? -u.x * 0.35 : 0; const l = away(gx, gy); gx /= l; gy /= l; u.fx = gx; u.fy = gy; }
      else {
        const hx = cellX(u.c) - u.x, hy = cellY(u.r0) - u.y, l = away(hx, hy);
        if (l > 0.12) { gx = hx / l; gy = hy / l; u.fx = gx; u.fy = gy; } else { u.fx = 0; u.fy = -1; }
      }
      if (gx || gy) { u.x += gx * sp * dt; u.y += gy * sp * dt; u.moving = true; }
      if (u.gold && u.y >= CFG.END_Y) { // whatever gets away ends up with the rivals
        u.dead = true; const got = Math.round((u.gold + S.wave * 1.6) * TWISTS.convoy.share); for (const q of S.players) if (q.team !== u.lane >> 1) { q.brass += got; q.stats.earned += got; }
        emit(S, { e: 'away', lane: u.lane, id: u.id, got }); continue;
      }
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
      else if (s.kind === 'crate') { emit(S, { e: 'slam', lane: s.lane, x: s.tx, y: s.ty }); area(S, src, s.tx, s.ty, s.rad || FOES.stamp.crate.rad, s.dmg, false, 'crate'); }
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
  const lampHit = (d, wave, health) => Math.round(d.bite * (0.45 + 0.55 * health) * (1 + (wave - 1) * 0.08));
  function bite(S, u, d) {
    const ti = u.lane >> 1, T = S.teams[ti];
    const n = Math.round((u.toll ? u.toll / d.bite * 0.8 : u.worth ?? 1) * lampHit(d, S.wave, u.hp / u.max) * (u.bold ? CFG.DARE.lamp : 1));
    T.core = Math.max(0, T.core - n); u.dead = true;
    emit(S, { e: 'bite', team: ti, n, lane: u.lane, type: u.type });
    if (u.from >= 0) {
      const p = S.players[u.from], got = Math.round(u.cost * CFG.PLUNDER);
      p.brass += got; p.stats.plunder += got; p.stats.earned += got;
      emit(S, { e: 'plunder', lane: u.from, got });
    }
  }

  // Plays the coming wave for one lane on a copy. Used by the computer players.
  // It can be run a piece at a time, so planning never holds up a frame. shift: [id, column, row], a fighter tried on another tile. act: a purchase tried first.
  function forecast(S, pid, wave, extra, element, dare) { const q = rehearse(S, pid, wave, { extra, element, dare }); while (!q.run(400)); return q.read(); }
  function rehearse(S, pid, wave, { extra, element, dare, shift, act } = {}) {
    const me = S.players[pid], C = create(S.seed ^ (S.tick * 31 + pid), [0, 0, 0, 0].map(() => ({ name: '' })), S.waves);
    C.seed ^= 0x80000000; // Even seat zero at tick zero must not forecast the real robot stream.
    C.events = null; C.auto = pid; C.elements = S.elements; C.offers = S.offers; C.twists = S.twists; C.wave = wave;
    C.teams.forEach(T => { T.core = T.max = 1e9; });
    const seat = C.players[pid];
    seat.people = me.people; seat.jobs = me.jobs; 
    seat.pick = element || waveElement(S, pid, wave); seat.dares = me.dares; seat.dare = dare === true || wave === S.wave && me.dare;
    C.units = S.units.filter(u => u.f && u.lane === pid).map(u => Object.assign({}, u)); C.units.forEach(rest);
    if (shift) { const f = C.units.find(u => u.id === shift[0]), o = f && C.units.find(u => u.c === shift[1] && u.r0 === shift[2]); if (f) { if (o) { o.c = f.c; o.r0 = f.r0; place(o); } f.c = shift[1]; f.r0 = shift[2]; place(f); } }
    C.nextId = 1e6;
    if (act) { seat.brass = 1e9; command(C, pid, act); }
    C.players[pid].incoming = (wave === S.wave ? me.incoming : []).concat(extra || []);
    startBattle(C); C.queue = C.queue.filter(q => q.lane === pid);
    let n = 0;
    return {
      run(steps) { while (steps-- > 0 && C.phase === 'battle' && n++ < 2400) step(C); return C.phase !== 'battle' || n >= 2400; },
      read() { return { bossWon: seat.stats.items > 0, bite: 1e9 - C.teams[pid >> 1].core, leaks: seat.stats.leaks, time: C.battleT }; }
    };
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

  root.Sim = { text: rules.toString(), CHAMPS, GROW, HEROIC, FIRST_WAIT, rankOf, jobOf, championOf, skillOf, aim, worthIt, dashTo, bodies, ITEMS, FUSED, GEAR, gearBy, loot, owns, pairOn, SHOP, SWARM, itemOf, fuses, gearOf, shopCost, lootOf, OVER, COMBO, TWISTS, twistOf, REACT, darePay, dareFoes, PATHS, reach, FX, cost, waveElement, ELEMENTS, SIDES, side, huddled, DEFAULT, counter, matchup, aggroOf, lampHit, fighterStats, foeStats, MODES, PEOPLES, solo, upgrade, CFG, FIGHTERS, FOES, RAIDERS, WAVES, create, command, step, forecast, rehearse, income, millCost, upCost, raidCost, refund, fightersOf, millMax, tradeOf, cellX, cellY, defOf, rnd, bountyPool, hpScale };
  if (typeof module !== 'undefined') module.exports = root.Sim;
})(typeof globalThis !== 'undefined' ? globalThis : this);
