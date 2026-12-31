/* Lampblack: unit descriptions. Every number comes from sim.js, so the words cannot drift from what the game does. */
(function (root) {
  'use strict';
  const Sim = root.Sim || require('./sim.js');
  const { CFG, FIGHTERS, FOES, RAIDERS, WAVES, PEOPLES } = Sim;
  const n1 = v => String(Math.round(v * 10) / 10), n0 = v => String(Math.round(v)), pct = v => Math.round(v * 100) + '%', sec = v => n1(v) + ' s';
  const tiles = v => { const t = n1(v / CFG.CELL); return t + (t === '1' ? ' tile' : ' tiles'); };
  const nth = n => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
  const jobs = test => Object.keys(FIGHTERS).filter(k => test(FIGHTERS[k]));

  // What each people is best at, and what it pays for it.
  const GIFT = {
    kiln: w => [`Hardest up close: Guards, Blades and Breakers hit ${pct(w.melee - 1)} harder, and everyone has ${pct(w.hp - 1)} more health.`, `Fighters cost ${pct(w.cost - 1)} more, and flyers take only ${pct(w.flyers)} of their damage.`],
    glass: w => [`Fastest: they move and attack ${pct(w.swift - 1)} faster, and dodge every ${nth(w.dodge)} hit.`, `They have ${pct(1 - w.hp)} less health, and cost ${pct(w.cost - 1)} more.`],
    night: w => [`Gunpowder and machines: pumps cost ${pct(1 - w.mill)} less, and shots reach ${tiles(w.reach)} farther.`, `They have ${pct(1 - w.hp)} less health, so keep robots away from them.`],
    due: w => [`They don't stay down: each one gets up once a wave with ${pct(w.rise)} health, and they cost ${pct(1 - w.cost)} less.`, `They have ${pct(1 - w.hp)} less health, and nobody gets up in sudden death.`]
  };
  const gift = people => GIFT[people](PEOPLES[people]);
  const EXTRA = {
    kiln: w => `Heavy fighters gain ${pct(w.rage)} damage per hit taken, up to ${pct(w.rageMax)} each wave.`,
    glass: () => 'Lens Shots fire through a whole line, and Pane Bearers send hits back.',
    night: w => `Side by side they spur each other on ${w.crew} times as much. Siren Cranks attack and speed up nearby crew; Drill Hands ignore plate.`,
    due: () => 'Toll Ringers raise helpers from beaten robots, and Wax Nurses trade health for revivals.'
  };
  const edge = people => [...gift(people), EXTRA[people](PEOPLES[people])].join(' ');

  // What a robot can do besides hitting, and what to build against it.
  const SKILLS = {
    tick: ({ huddle: h }) => ['Huddle', `With ${h.need} others within ${tiles(h.rad)}, a hit on one of them does ${pct(h.cut)} less. Hits that strike several do full damage, so bring Bursters.`],
    runner: ({ vault: v }) => ['Vault', `Jumps over the first fighter in its way, ${tiles(v.far)} past it, and goes for the row behind. Keep a second line.`],
    eye: ({ light: l }) => ['Spotlight', `The fighter it hits takes ${pct(l.more)} more damage from everything for ${sec(l.time)}. Shoot these down first.`],
    shutter: ({ shell: c }) => ['Closed shell', `Shots do ${pct(c.cut)} less to it, until a Breaker's first blow pries it open for good. Blades and Guards hit it as usual.`],
    stamp: ({ crate: c }) => ['Bursting crate', `Every ${nth(c.every)} shot is a crate that hits every fighter within ${tiles(c.rad)}. Leave gaps between your shooters.`],
    courier: () => ['Never stops', `Rides past every fighter, straight for the lamp. Water, a Burster's slow, a stun or a hook hold it back, and somebody at the back catches it.`],
    clerk: ({ mend: m }) => ['Patch up', `Every ${sec(m.every)} it gives the most damaged robot within ${tiles(m.rad)} ${pct(m.share)} of its health back, or a boss ${pct(m.boss)}. Beat it first: shooters, a Dock Hook or a flare reach it.`],
    mortar: ({ lob: l }) => ['Long shells', `Shells the fighter standing farthest back, and everyone within ${tiles(l.rad)} of it. It fires from beyond most reach and comes closer with each shot. Shooters walk up to answer it.`],
    puller: ({ jam: j }) => ['Dead fuses', `Items on fighters within ${tiles(j.rad)} of it do nothing. Don't put all your best items side by side, and strike it from far away.`],
    bailiff: ({ move: m }) => ['Final notice', `Marks a line ${tiles(m.len)} long, holds still for ${sec(m.wind)}, then strikes everyone on it for ${m.mult} times its damage. Don't line up behind your Guard.`],
    eviction: ({ move: m }) => ['Clear the roof', `Marks a circle of ${tiles(m.rad)}, holds still for ${sec(m.wind)}, then hits everyone in it and throws them ${tiles(m.push)} away. Guards hold their ground, so put more than one in front.`],
    auditor: ({ move: m }) => ['Audit alarm', `Marks a circle of ${tiles(m.rad)}, holds still for ${sec(m.wind)}, then stuns everyone in it for ${sec(m.stun)}, and gets ${pct(m.heal)} of its health back for each. Spread out.`]
  };
  // One line of advice for each robot, for the end of a match.
  const beat = {
    tick: 'Tallyticks come in crowds. A Burster or two hits them all at once.',
    runner: 'Writ Runners jump your front row. Put fighters in a second row behind it.',
    eye: 'Guards and Breakers can\'t reach Watch Eyes. Add Gunners, Blades or Bursters.',
    shutter: 'Shots bounce off Shutterbacks. A Breaker opens them.',
    stamp: 'Stamp Guns burst on groups. Leave gaps between your shooters.',
    courier: 'Night Couriers never stop to fight. Slow them, and keep a Blade or a Breaker near the back edge.',
    clerk: 'Patch Clerks undo your work from behind. Reach them with Gunners, a hook or your flare.',
    mortar: 'Postal Mortars shell your back row. Stun them with your flare, and spread that row out.',
    puller: 'Fuse Pullers switch items off. Spread your items over the roof and beat the Puller first.',
    bailiff: 'The Bailiff strikes in a line. Don\'t stand behind your Guard, and flare it in the last moment.',
    eviction: 'The Eviction throws your crew around. Two Guards in front, and a Breaker or a flare to stop it.',
    auditor: 'The Last Auditor heals from everyone it stuns. Spread out, and break its alarm with a flare or a Breaker.',
    bat: 'Sootwings fly. Keep something that can shoot on that roof.',
    hog: 'Gate Hogs are plated. Heavy hits stop them.',
    rat: 'Powder Rats blow up next to a fighter. Shoot them before they arrive.',
    wrecker: 'Wreckers take a lot of hits. A Breaker\'s stun buys time.'
  };
  function skill(type) {
    if (!SKILLS[type]) return null;
    const d = FOES[type], [name, says] = SKILLS[type](d), from = Object.values(d).find(v => v && v.from)?.from || 0;
    return { name, from: from > 1 ? from : 0, says: says + (d.boss ? ` It does this about every ${sec(d.move.every)}. A Breaker's stun breaks it off.` : '') };
  }

  // What a champion's skill does, with the numbers of this level.
  function deed(people, lvl, path) {
    const m = Sim.skillOf({ people, path, type: 'champ' }), v = Sim.fighterStats('champ', people, lvl, path), hit = n0(v.dmg * (m.mult || 0)), wait = `Ready every ${sec(m.wait)}.`;
    return { name: Sim.CHAMPS[people].skill.name, wait: m.wait, short: { leap: 'jumps onto a crowd and stuns it', dash: 'cuts everything on the line you draw', drop: 'drops powder on the spot you pick', raise: 'gets fallen robots up to fight for you' }[m.kind], verb: { leap: 'Slam', dash: 'Dash', drop: 'Drop', raise: 'Raise' }[m.kind], where: { leap: 'Tap your roof where he should land', dash: 'Tap your roof: she cuts the line to it', drop: 'Tap your roof where the powder should land', raise: 'Tap where robots or fighters have fallen' }[m.kind], says: {
      leap: `He jumps to the spot you pick and strikes everything within ${tiles(m.rad)} for ${hit} damage. It stuns for ${sec(m.stun)}, bosses for ${sec(m.boss)}, and breaks off a boss's move.`,
      dash: `She cuts along the line you draw, up to ${tiles(m.len)} long, for ${hit} damage. Each robot that falls to it brings the skill back ${sec(m.back)} sooner.`,
      drop: `A powder keg lands on the spot you pick ${sec(m.delay)} later: ${hit} damage within ${tiles(m.rad)}, and ${m.pinned} times that on stunned robots.`,
      raise: `Up to ${m.n} robots that fell within ${tiles(m.rad)} in the last ${sec(m.ago)} get up and fight for you for ${sec(m.time)}. Your own fallen fighters there get up too, at ${pct(m.wake)} health.` }[m.kind] + ' ' + wait };
  }

  function fighter(type, people, lvl, path) {
    const d = Sim.jobOf({ type, people }), v = Sim.fighterStats(type, people, lvl, path), top = Sim.fighterStats(type, people, Math.max(3, lvl));
    const who = PEOPLES[people], choice = Sim.PATHS[people]?.[type]?.[path - 1];
    const spec = base => choice && base ? { ...base, ...choice } : base;
    const ground = spec(who.ground), slam = spec(who.slam), helper = spec(who.helper), nurse = spec(who.nurse);
    let how, skill;
    if (d.lure) how = `Hits one robot at a time. Robots treat it as ${tiles(d.lure)} closer than it is, so they go for it first.`;
    if (d.crit) how = 'Stabs one robot at a time.';
    if (d.second) how = 'Shoots one robot at a time.';
    if (d.splash) how = `Each hit strikes every robot within ${tiles(d.splash)} of the target.`;
    if (d.heal) how = who.shield ? 'Shields allies in reach instead of healing. Shields do not stack.' : 'Heals the most hurt fighter in reach. Shoots when nobody needs healing.';
    if (d.stun) how = `Every ${nth(d.stun.every)} blow stuns its target for ${sec(choice?.stun || d.stun.time)}, or a boss for ${sec(choice?.bossStun || d.stun.boss)}. A stun also breaks off a boss's special move.`;
    if (d.lash) skill = `Every ${nth(d.lash.every)} hit it takes, it strikes everything on the ground within ${tiles(d.lash.rad)} for ${n0(top.dmg * d.lash.mult)} damage.`;
    if (d.crit) skill = `Every ${nth(d.crit.every)} stab does ${d.crit.mult} times the damage: ${n0(top.dmg * d.crit.mult)}.`;
    if (d.second) skill = `Each shot also hits a second robot for ${pct(d.second.mult)} damage: ${n0(top.dmg * d.second.mult)}.`;
    if (d.slow) skill = `Robots it hits move ${pct(1 - CFG.SLOW_MOVE)} slower and wait ${pct(CFG.SLOW_CD - 1)} longer between attacks for ${sec(d.slow)}.`;
    if (d.ward) skill = `Fighters it ${who.shield ? 'shields' : 'heals'} take ${pct(CFG.WARD_CUT)} less damage for ${sec(d.ward)}.`;
    if (d.stun) skill = `The stun spreads to every robot within ${tiles(d.stun.rad)}, except bosses.`;
    if (type === 'champ') { how = `Your one champion. Called once for oil, then grows by fighting: every robot beaten on your roof counts, and double if your champion beat it.${d.shot ? '' : ' Hits one robot at a time.'}`; const s = deed(people, lvl, path); skill = `<b>${s.name}.</b> ${s.says}`; }
    if (who.rage) {
      how += ` Each hit taken adds ${pct(who.rage)} damage, up to ${pct(who.rageMax)}.`;
      if (d.second && ground) how += ` Shots burn ground within ${tiles(ground.rad)} for ${pct(ground.mult)} shot damage per second for ${sec(ground.time)}.`;
      if (d.stun && slam) how += ` Slams ground enemies within ${tiles(slam.rad)} of itself for ${pct(slam.mult)} damage, full damage to its target.`;
      if (d.air) how += ` Deals ${pct(who.flyers)} damage to flyers.`;
    }
    if (helper && d.splash) how += ` Each robot beaten within ${tiles(helper.rad)} raises a Blade at ${pct(helper.power)} power for ${sec(helper.time)}. Limit ${helper.cap} per roof. Helpers still appear in sudden death and never revive.`;
    if (nurse && d.heal) how += ` Spends ${pct(nurse.cost)} of her max health to revive a nearby ally at ${pct(nurse.hp)} health once per ally per wave. In sudden death she only heals living allies.`;
    if (who.beam && d.second) { how = `A precision beam hits every robot in its line, within ${tiles(who.beam.width)} of the beam. Beyond the first target it deals ${pct(who.beam.secondary)} damage.`; }
    if (who.reflect && d.lure) how += ` Returns ${pct(choice?.reflect || who.reflect)} of each hit to its attacker.`;
    if (who.aura && d.splash) how += ` Hits for ${pct(who.aura.hit)} of the usual Burster damage, but speeds up the attacks of every ally within ${tiles(choice?.rad || who.aura.rad)} by ${pct(choice?.haste || who.aura.haste)}. Leaf also heals that crew and Rock wards it.`;
    if (who.pierce && d.stun) how += ' Ignores plate.';
    if (path && Sim.PATHS[people]?.[type]) how += ` ${Sim.PATHS[people][type][path - 1].name}: ${Sim.PATHS[people][type][path - 1].desc}`;
    return {
      name: `${PEOPLES[people].units[type]} (${d.job})`, job: d.job, kind: d.shot ? 'Ranged' : 'Melee', reach: tiles(Sim.reach({ type, people, lvl, path })), aggro: tiles(Math.max(Sim.aggroOf(d, true), d.shot ? Sim.reach({ type, people, path }) + d.r : 0)), stands: !d.shot, hits: d.air ? 'Ground and flyers' : 'Ground only',
      hp: v.hp, dmg: n0(v.dmg), heal: d.heal && !who.shield ? n0(v.heal) : null, shield: d.heal && who.shield ? n0(v.heal * who.shield) : null, every: sec(d.cd / v.haste), plate: n1(v.plate), how, skill, hasSkill: lvl >= 3 || type === 'champ'
    };
  }

  const common = (d, w, quick) => {
    const v = Sim.foeStats(d, w, quick);
    let how = 'Hits one fighter at a time.';
    if (d.splash) how = `Each blow does full damage to its target and ${pct(CFG.AROUND)} to other fighters within ${tiles(d.splash)}.`;
    if (d.blast) how = `Bursts next to a fighter, hits every fighter within ${tiles(d.blast)}, and is gone.`;
    if (d.rush) how = 'It carries nothing to fight with.';
    if (d.lob) how = 'Its shells do full damage to everyone they reach.';
    return { rush: !!d.rush, name: d.name, kind: d.shot ? 'Ranged' : 'Melee', reach: tiles(d.range), aggro: tiles(Sim.aggroOf(d, false)), hp: v.hp, dmg: n0(v.dmg), every: d.blast ? null : sec(d.cd), plate: v.plate ? n1(v.plate) : null, fly: !!d.fly, boss: !!d.boss, walk: n1(d.speed / CFG.CELL), lamp: Sim.lampHit(d, w, 1), how };
  };
  // Robots and raiders grow every wave, so their numbers are for one wave.
  function machine(type, from, quick) {
    const waves = WAVES.map((w, i) => w.u.some(([t]) => t === type) ? i + 1 : 0).filter(Boolean), wave = waves.find(w => w >= from) || waves[waves.length - 1];
    return Object.assign(common(FOES[type], wave, quick), { waves, wave, skill: skill(type) });
  }
  const raider = (type, wave) => Object.assign(common(RAIDERS[type], wave), { wave, back: pct(CFG.PLUNDER) });
  // How far a unit notices enemies, and what makes a melee fighter move sooner.
  const aggroSays = v => v.stands ? `<b>Aggro range:</b> ${v.aggro} around its tile. It goes farther only for a robot that gets past the row in front of it, or one that hits it or a fighter within ${tiles(CFG.HELP)}.`
    : `<b>Aggro range:</b> ${v.aggro}. Nearer than that, it goes for its target.${v.kind === 'Ranged' ? ' When a shooter hits anyone on the roof, it walks up until it can shoot back.' : ''}`;
  const cantFly = people => jobs(d => !d.air).map(k => `${PEOPLES[people].units[k]} (${FIGHTERS[k].job})`).join(' and ');
  const plateSays = `Plate takes that much off every hit, but at least ${pct(CFG.PLATE_MIN)} always gets through.`;

  const { Fire, Water, Thunder, Rock, Air, Leaf } = Sim.FX;
  const effects = {
    Fire: `Burn for ${pct(Fire.burn)} of each hit over ${sec(Fire.time)}.`,
    Water: `Slow movement ${pct(Water.slow)} for ${sec(Water.time)}.`,
    Thunder: `Every ${nth(Thunder.every)} hit jumps to a foe within ${tiles(Thunder.range)}.`,
    Rock: `Take ${pct(Rock.cut)} less damage.`,
    Air: `Push ground foes back ${tiles(Air.push)}. Not bosses.`,
    Leaf: `Regain ${n1(Leaf.regen * 100)}% health per second.`
  };
  // What two elements do when they meet on one robot, each in a line short enough for a phone.
  const react = { steam: `Steam: Water boiled ${Sim.REACT.steam.need} burns off at once`, fan: 'Fan: Air blew the fire onto the next robot', shock: 'Shock: Thunder jumped to every wet robot near' };
  // Items: what each one does, in a line short enough for a card on a phone.
  const V = Sim.ITEMS, F = Sim.FUSED, X = Sim.TWISTS;
  const item = {
    ember: `Its hits set robots on fire`,
    coil: `Every ${nth(V.coil.every)} hit leaps to ${V.coil.jumps} more robots`,
    keg: `What it beats blows up. A Mender beats too little for it`,
    heart: `A giant with ${V.heart.hp === 2 ? 'double' : V.heart.hp + ' times'} health`,
    hook: `Drags the farthest robot to it`,
    frost: `Robots near it are ${pct(V.frost.slow)} slower`,
    wick: `Goes down, blows up, stands up again`,
    mask: `A shadow at ${pct(V.mask.power)} strength fights beside it`,
    fang: `Heals ${pct(V.fang.heal)} of the damage it does. Wasted on a Mender`,
    bell: `Robots go for it, and it takes ${pct(V.bell.cut)} less`,
    inferno: `What it beats blows up and sets the rest on fire`,
    titan: `A giant whose every hit leaps to ${F.titan.jumps} more robots`,
    sink: `Drags the whole crowd to it every ${sec(F.sink.every)}`,
    phoenix: `Stands up again ${F.phoenix.times === 2 ? 'twice' : F.phoenix.times + ' times'} and leaves the ground burning`,
    pack: `${F.pack.n} shadows at ${pct(V.mask.power)} strength that heal it with every bite`,
    peal: `Whatever hits it is struck by lightning`,
    short: `Blows up each time it loses a quarter of its health`,
    cold: `Freezes everything around it every ${sec(F.cold.every)}`
  };
  const twist = {
    dark: { says: `Your shooters see only ${tiles(X.dark.sight)}. A flare lights your roof up for ${sec(X.dark.glow)}, and you get one more.`, cry: 'Light it up with a flare' },
    stampede: { says: `Twice as many, half as strong, and running. Bring something that hits a crowd.`, cry: 'They all come at once' },
    colossus: { says: `One giant with nearly the health of the whole wave. It breaks open into Tallyticks when it falls.`, cry: 'One of them is enough' },
    breach: { says: `Most of them climb in over the sides, at the red marks. Guard your back rows.`, cry: 'They come over the sides' },
    convoy: { says: `${X.convoy.n} oil carriers run past without fighting. Each one you stop pays; the rivals share the oil of any that get away.`, cry: 'Stop the carriers' }
  };
  // The two short lines under the dare button. It gets harder with each one won in a row.
  const dare = p => { const q = Sim.dareFoes(p); return p.dare ? `Any that get past cost ${CFG.DARE.lamp} times as much` : `Robots: ${pct(q.hp - 1)} more health, hit ${pct(q.dmg - 1)} harder`; };
  const effect = element => effects[element];
  root.Info = { deed, beat, dare, item, twist, edge, gift, skill, effect, react, fighter, machine, raider, cantFly, aggroSays, plateSays, tiles, pct };
  if (typeof module !== 'undefined') module.exports = root.Info;
})(typeof globalThis !== 'undefined' ? globalThis : this);
