/* Lampblack: unit descriptions. Every number comes from sim.js, so the words cannot drift from what the game does. */
(function (root) {
  'use strict';
  const Sim = root.Sim || require('./sim.js');
  const { CFG, FIGHTERS, FOES, RAIDERS, WAVES, PEOPLES } = Sim;
  const n1 = v => String(Math.round(v * 10) / 10), n0 = v => String(Math.round(v)), pct = v => Math.round(v * 100) + '%', sec = v => n1(v) + ' s';
  const tiles = v => { const t = n1(v / CFG.CELL); return t + (t === '1' ? ' tile' : ' tiles'); };
  const nth = n => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
  const jobs = test => Object.keys(FIGHTERS).filter(k => test(FIGHTERS[k]));

  // A people's edge, in words
  function edge(people) {
    const w = PEOPLES[people], out = [];
    if (w.hp) out.push(`${pct(w.hp)} of standard health.`);
    if (w.rise) out.push(`Each gets up once a normal wave with ${pct(w.rise)} health; no rising in sudden death.`);
    if (w.cost) out.push(`Fighters cost ${pct(w.cost)} of standard price.`);
    if (w.quick) out.push(`Quick matches pay them ${pct(w.quick)} of the usual oil.`);
    if (w.dmg) out.push(`Deal ${pct(w.dmg)} of standard damage.`);
    if (w.rage) out.push(`Heavy fighters gain ${pct(w.rage)} damage per hit taken, up to ${pct(w.rageMax)} each wave. Ground fire, hammer slams and shields. Only ${pct(w.flyers)} damage to flyers.`);
    if (w.helper) out.push('Swarm the roof with cheap fighters. Toll Ringers raise temporary helpers; Wax Nurses trade health for revivals. Beware boss sweeps.');
    if (w.precision) out.push(`Full-health fighters deal ${pct(w.precision)} more damage. Ranged fighters reach ${tiles(w.reach)} farther. Fragile when the front breaks.`);
    if (w.crew) out.push(`Neighbor speed bonus is multiplied by ${w.crew}, and falls as neighbors die. Siren Cranks speed nearby crew; Drill Hands ignore plate. Ordinary alone.`);
    out.push(`${w.home}: ${w.jobs.map(k => w.units[k]).join(' and ')}.`);
    return out.join(' ');
  }

  function fighter(type, people, lvl, path) {
    const d = FIGHTERS[type], v = Sim.fighterStats(type, people, lvl, path), top = Sim.fighterStats(type, people, Math.max(3, lvl));
    const who = PEOPLES[people], choice = Sim.PATHS[people]?.[type]?.[path - 1];
    const spec = base => choice && base ? { ...base, ...choice } : base;
    const ground = spec(who.ground), slam = spec(who.slam), helper = spec(who.helper), nurse = spec(who.nurse);
    let how, skill;
    if (d.lure) how = `Hits one machine at a time. Machines treat it as ${tiles(d.lure)} closer than it is, so they go for it first.`;
    if (d.crit) how = 'Stabs one machine at a time.';
    if (d.second) how = 'Shoots one machine at a time.';
    if (d.splash) how = `Each hit strikes every machine within ${tiles(d.splash)} of the target.`;
    if (d.heal) how = who.shield ? 'Shields allies in reach instead of healing. Shields do not stack.' : 'Heals the most hurt fighter in reach. Shoots when nobody needs healing.';
    if (d.stun) how = `Every ${nth(d.stun.every)} blow stuns its target for ${sec(choice?.stun || d.stun.time)}, or a boss for ${sec(choice?.bossStun || d.stun.boss)}.`;
    if (d.lash) skill = `Every ${nth(d.lash.every)} hit it takes, it strikes everything on the ground within ${tiles(d.lash.rad)} for ${n0(top.dmg * d.lash.mult)} damage.`;
    if (d.crit) skill = `Every ${nth(d.crit.every)} stab does ${d.crit.mult} times the damage: ${n0(top.dmg * d.crit.mult)}.`;
    if (d.second) skill = `Each shot also hits a second machine for ${pct(d.second.mult)} damage: ${n0(top.dmg * d.second.mult)}.`;
    if (d.slow) skill = `Machines it hits move ${pct(1 - CFG.SLOW_MOVE)} slower and wait ${pct(CFG.SLOW_CD - 1)} longer between attacks for ${sec(d.slow)}.`;
    if (d.ward) skill = `Fighters it ${who.shield ? 'shields' : 'heals'} take ${pct(CFG.WARD_CUT)} less damage for ${sec(d.ward)}.`;
    if (d.stun) skill = `The stun spreads to every machine within ${tiles(d.stun.rad)}, except bosses.`;
    if (who.rage) {
      how += ` Each hit taken adds ${pct(who.rage)} damage, up to ${pct(who.rageMax)}.`;
      if (d.second && ground) how += ` Shots burn ground within ${tiles(ground.rad)} for ${pct(ground.mult)} shot damage per second for ${sec(ground.time)}.`;
      if (d.stun && slam) how += ` Slams ground enemies within ${tiles(slam.rad)} of itself for ${pct(slam.mult)} damage, full damage to its target.`;
      if (d.air) how += ` Deals ${pct(who.flyers)} damage to flyers.`;
    }
    if (helper && d.splash) how += ` Each machine beaten within ${tiles(helper.rad)} raises a Blade at ${pct(helper.power)} power for ${sec(helper.time)}. Limit ${helper.cap} per roof. Helpers still appear in sudden death and never revive.`;
    if (nurse && d.heal) how += ` Spends ${pct(nurse.cost)} of her max health to revive a nearby ally at ${pct(nurse.hp)} health once per ally per wave. In sudden death she only heals living allies.`;
    if (who.beam && d.second) { how = `A precision beam hits every machine in its line, within ${tiles(who.beam.width)} of the beam. Beyond the first target it deals ${pct(who.beam.secondary)} damage.`; }
    if (who.reflect && d.lure) how += ` Returns ${pct(choice?.reflect || who.reflect)} of each hit to its attacker.`;
    if (who.aura && d.splash) { how = `Never attacks. Speeds attacks of allies within ${tiles(choice?.rad || who.aura.rad)} by ${pct(choice?.haste || who.aura.haste)}. Offensive elements pulse onto a nearby foe; Leaf also heals crew and Rock wards crew. Leaf regenerates itself and Rock reduces its incoming damage.`; skill = 'Keeps its crew aura instead of the normal attack skill.'; }
    if (who.pierce && d.stun) how += ' Ignores plate.';
    if (path && Sim.PATHS[people]?.[type]) how += ` ${Sim.PATHS[people][type][path - 1].name}: ${Sim.PATHS[people][type][path - 1].desc}`;
    return {
      name: `${PEOPLES[people].units[type]} (${d.job})`, job: d.job, kind: who.aura && d.splash ? 'Support' : d.shot ? 'Ranged' : 'Melee', reach: tiles(Sim.reach({ type, people, lvl, path })), aggro: tiles(who.aura && d.splash ? Sim.reach({ type, people, path }) : Math.max(Sim.aggroOf(d, true), d.shot ? Sim.reach({ type, people, path }) + d.r : 0)), stands: !d.shot, hits: d.air ? 'Ground and flyers' : 'Ground only',
      hp: v.hp, dmg: n0(v.dmg), heal: d.heal && !who.shield ? n0(v.heal) : null, shield: d.heal && who.shield ? n0(v.heal * who.shield) : null, every: sec(d.cd / v.haste), plate: n1(v.plate), how, skill, hasSkill: lvl >= 3
    };
  }

  const common = (d, w) => {
    const v = Sim.foeStats(d, w);
    let how = 'Hits one fighter at a time.';
    if (d.splash) how = `Each blow does full damage to its target and ${pct(CFG.AROUND)} to other fighters within ${tiles(d.splash)}.`;
    if (d.blast) how = `Bursts next to a fighter, hits every fighter within ${tiles(d.blast)}, and is gone.`;
    if (d.ring) how += ` Every ${sec(d.ring)} its alarm stuns fighters within ${tiles(CFG.RING_RAD)} for ${sec(CFG.RING_STUN)}.`;
    return { name: d.name, kind: d.shot ? 'Ranged' : 'Melee', reach: tiles(d.range), aggro: tiles(Sim.aggroOf(d, false)), hp: v.hp, dmg: n0(v.dmg), every: d.blast ? null : sec(d.cd), plate: v.plate ? n1(v.plate) : null, fly: !!d.fly, boss: !!d.boss, walk: n1(d.speed / CFG.CELL), lamp: Sim.lampHit(d, w, 1), how };
  };
  // Machines and raiders grow every wave, so their numbers are for one wave.
  function machine(type, from) {
    const waves = WAVES.map((w, i) => w.u.some(([t]) => t === type) ? i + 1 : 0).filter(Boolean), wave = waves.find(w => w >= from) || waves[waves.length - 1];
    return Object.assign(common(FOES[type], wave), { waves, wave });
  }
  const raider = (type, wave) => Object.assign(common(RAIDERS[type], wave), { wave, back: pct(CFG.PLUNDER) });
  // How far a unit notices enemies, and what makes a melee fighter move sooner.
  const aggroSays = v => v.stands ? `<b>Aggro range:</b> ${v.aggro} around its tile. It goes farther only for a machine that gets past the row in front of it, or one that hits it or a fighter within ${tiles(CFG.HELP)}.`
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
  const effect = element => effects[element];
  root.Info = { edge, effect, fighter, machine, raider, cantFly, aggroSays, plateSays, tiles, pct };
  if (typeof module !== 'undefined') module.exports = root.Info;
})(typeof globalThis !== 'undefined' ? globalThis : this);
