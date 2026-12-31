// node tests/trial/build.js folder: a copy of the game that plays against computers without the server, for trying new rules on a phone.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '../..'), out = path.resolve(process.argv[2] || '/tmp/trial'), Sim = require('../../js/sim.js'), AI = require('../../js/ai.js');
if (fs.existsSync(out) && !fs.existsSync(path.join(out, '.trial'))) throw new Error(out + ' is not a trial folder');
for (const d of ['js', 'css', 'sounds']) fs.cpSync(path.join(root, d), path.join(out, d), { recursive: true });
fs.writeFileSync(path.join(out, '.trial'), '');
for (const f of ['net', 'online', 'daily', 'app', 'sw', 'match']) fs.rmSync(path.join(out, 'js', f + '.js'), { force: true });
fs.rmSync(path.join(out, 'css/app'), { recursive: true, force: true }); fs.copyFileSync(path.join(__dirname, 'trial.js'), path.join(out, 'js/trial.js'));
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error('not found: ' + a); return s.replace(a, b); };
let boot = fs.readFileSync(path.join(root, 'js/boot.js'), 'utf8'); boot = swap(boot, "'match', 'daily', 'net', 'info'", "'info'"); boot = swap(boot, "'game', 'online']", "'game', 'trial']"); fs.writeFileSync(path.join(out, 'js/boot.js'), boot);
let page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
page = page.split('\n').filter(l => !/css\/app\/|rel="manifest"|og:|twitter:|js\/app\.js/.test(l)).join('\n');
page = swap(page, '<title>Lampblack</title>', '<title>Lampblack test</title>');
page = page.replace(/<meta name="claude:search" content="[^"]*">/, '<meta name="claude:search" content="A test version of Lampblack, a dark 3D lane defense game: hold a rooftop against waves of robots. Fighters you can move, raids that raise your pay, items to buy, wear and combine, and waves with a twist such as a blackout or one giant robot. Plays against computer players on a phone or a computer. Smoky red city, lamplight. Also: tower defense, auto battler, prototype.">');
page = swap(page, '</head>', '<style>#trial > .seg { margin-bottom: 10px; background: var(--tray); } #trialSay b { color: var(--lit); } #foundB { width: 100%; margin-bottom: 8px; background: var(--cream2); }</style>\n</head>');
fs.writeFileSync(path.join(out, 'index.html'), page);
// Matches that computers have carried to wave 7, three for each people, with different items in seat 0.
const jump = {};
for (const people of Object.keys(Sim.PEOPLES)) {
  jump[people] = []; const seen = new Set();
  for (let seed = 1; jump[people].length < 3; seed++) {
    const S = Sim.solo(seed * 7919, 'normal', people, Sim.CFG.QUICK); S.players[0].ai = 'hard'; S.players[0].boost *= 1.05;
    while (S.phase !== 'over' && !(S.wave === 7 && S.phase === 'build')) { Sim.step(S, AI.drive); S.events.length = 0; }
    const worn = S.units.filter(u => u.f && u.lane === 0 && !u.helper).flatMap(u => u.items), key = worn.slice().sort().join(), near = Math.abs(S.teams[0].core - S.teams[1].core) < 350;
    if (S.phase === 'over' || !near || seen.has(key) || worn.length < 4 || !(Sim.championOf(S, 0)?.lvl >= 3)) continue; seen.add(key);
    for (const f of S.units) { const k = f.lane === 0 && !S.players[0].bag.length && f.items.find(q => Sim.ITEMS[q]); if (k) Sim.command(S, 0, { k: 'strip', id: f.id, item: k }); } // one to put on yourself
    const c = Sim.championOf(S, 0); if (c) c.path = 0; // the choice is yours
    for (const p of S.players) delete p.mind; jump[people].push(S); console.log(people, 'seed', seed * 7919, 'wears', worn.join(', '), 'shop', S.players[0].shop.join(', '), 'next twist', S.twists[8]);
  }
}
fs.writeFileSync(path.join(out, 'js/jump.json'), JSON.stringify(jump)); console.log('jump.json', fs.statSync(path.join(out, 'js/jump.json')).size);
