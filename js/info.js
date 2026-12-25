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
    if (w.hp) out.push(`${pct(w.hp - 1)} more health.`); if (w.haste) out.push(`Attack and heal ${pct(w.haste - 1)} faster.`);
    if (w.thrift) out.push(`Upgrades cost ${pct(1 - w.thrift)} less.`); if (w.rise) out.push(`Each gets up once a normal wave with ${pct(w.rise)} health; no rising in sudden death.`);
    return out.join(' ');
  }

  function fighter(type, people, lvl) {
    const d = FIGHTERS[type], v = Sim.fighterStats(type, people, lvl), top = Sim.fighterStats(type, people, Math.max(3, lvl));
    let how, skill;
    if (d.lure) how = `Hits one machine at a time. Machines treat it as ${tiles(d.lure)} closer than it is, so they go for it first.`;
    if (d.crit) how = 'Stabs one machine at a time.';
    if (d.second) how = 'Shoots one machine at a time.';
    if (d.splash) how = `Each hit strikes every machine within ${tiles(d.splash)} of the target.`;
    if (d.heal) how = `Heals the most hurt fighter in reach. It shoots only when nobody needs healing.`;
    if (d.stun) how = `Every ${nth(d.stun.every)} blow stuns its target for ${sec(d.stun.time)}, or a boss for ${sec(d.stun.boss)}.`;
    if (d.lash) skill = `Every ${nth(d.lash.every)} hit it takes, it strikes everything on the ground within ${tiles(d.lash.rad)} for ${n0(top.dmg * d.lash.mult)} damage.`;
    if (d.crit) skill = `Every ${nth(d.crit.every)} stab does ${d.crit.mult} times the damage: ${n0(top.dmg * d.crit.mult)}.`;
    if (d.second) skill = `Each shot also hits a second machine for ${pct(d.second.mult)} damage: ${n0(top.dmg * d.second.mult)}.`;
    if (d.slow) skill = `Machines it hits move ${pct(1 - CFG.SLOW_MOVE)} slower and wait ${pct(CFG.SLOW_CD - 1)} longer between attacks for ${sec(d.slow)}.`;
    if (d.ward) skill = `Fighters it heals take ${pct(CFG.WARD_CUT)} less damage for ${sec(d.ward)}.`;
    if (d.stun) skill = `The stun spreads to every machine within ${tiles(d.stun.rad)}, except bosses.`;
    return {
      name: PEOPLES[people].units[type], job: d.job, kind: d.shot ? 'Ranged' : 'Melee', reach: tiles(d.range), aggro: tiles(Sim.aggroOf(d, true)), stands: !d.shot, hits: d.air ? 'Ground and flyers' : 'Ground only',
      hp: v.hp, dmg: n0(v.dmg), heal: d.heal ? n0(v.heal) : null, every: sec(d.cd / v.haste), plate: n1(v.plate), how, skill, hasSkill: lvl >= 3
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
    : `<b>Aggro range:</b> ${v.aggro}. Nearer than that, it goes for its target.`;
  const cantFly = people => jobs(d => !d.air).map(k => PEOPLES[people].units[k]).join(' and ');
  const plateSays = `Plate takes that much off every hit, but at least ${pct(CFG.PLATE_MIN)} always gets through.`;

  root.Info = { edge, fighter, machine, raider, cantFly, aggroSays, plateSays, tiles, pct };
  if (typeof module !== 'undefined') module.exports = root.Info;
})(typeof globalThis !== 'undefined' ? globalThis : this);
