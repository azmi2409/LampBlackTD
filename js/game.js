/* Lampblack: the player's seat. Turns taps into commands, fills the panels, and teaches the tutorial. */
window.startLampblack = ready => {
  'use strict';
  const $ = id => document.getElementById(id), { CFG, FIGHTERS, FOES, RAIDERS, WAVES } = Sim, PEOPLES = Sim.PEOPLES, PREF = 'springhold-prefs'; // the name is from the first version, so people keep their settings
  const ME = 0, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = { get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
  const pref = Object.assign({ sound: true, people: 'kiln', waves: 15, scenes: true, met: {} }, store.get(PREF));
  const phone = Math.min(screen.width, screen.height) < 600 || matchMedia('(pointer: coarse)').matches;
  let dprCap = phone ? 1.75 : 2;

  const stage = $('stage'), pics = {}; let view;
  view = new View(stage);
  drawPortraits();

  let S = Sim.solo(7, 'normal'), playing = false, paused = false, acc = 0, lastT = 0, tab = 'fight', type = null, picked = null, target = 2, hover = null, cursor = null, last = 0, demo = true, saveT = 0, hinted = store.get('springhold-hinted');
  let net = null; // set during a match: S is then your own view of the shared one, and moves go through it (js/online.js)
  let lesson = null; // set during the tutorial, the only thing that plays without the server
  Sound.on = pref.sound;

  /* ---- portraits: each creature photographed once by the same renderer ---- */
  function drawPortraits() {
    const T = THREE, r = view.r, sc = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 0.1, 50), size = 176;
    sc.add(new T.HemisphereLight('#d9d2dc', '#7a5a4c', 0.95)); const d = new T.DirectionalLight('#ffd2a8', 0.55); d.position.set(3, 6, 5); sc.add(d);
    r.setPixelRatio(1); r.setSize(size * 2, size * 2, false); // twice the size, then halved, for smooth edges
    const BG = { kiln: '#5a3428', glass: '#3c4a30', night: '#3d4650', due: '#50303e' }, tall = { bailiff: 2.5, eviction: 2.8, auditor: 3.5, wrecker: 2.2, mill: 1.6, runner: 1.4, eye: 1.05, shutter: 1.3, hog: 1.2, bat: 1.4, stamp: 1.35 };
    for (const n of [...Models.names, ...Robots.names, ...Figures.names]) {
      const bot = Robots.has(n), live = Figures.has(n), g = (bot ? Robots : live ? Figures : Models).model(n, 1).clone(), one = (a) => new T.InstancedBufferAttribute(new Float32Array(a), 4); g.setAttribute('iAnim', one([0.6, bot ? 0.7 : live ? 0 : 0.4, 0, live ? 2 : 0])); const who = n.split('_')[0], own = PEOPLES[who], team = own ? [0.72, 0.78, 0.8] : [0.31, 0.7, 0.63]; g.setAttribute('iTint', one([...team, 1]));
      const grp = new T.Group(); for (const m of bot ? [view.metal] : live ? [Figures.skin(n).mat] : [view.ink, view.mat]) { const q = new T.InstancedMesh(g, m, 1); q.setMatrixAt(0, new T.Matrix4().makeRotationY(0.55)); q.frustumCulled = false; grp.add(q); }
      sc.add(grp); sc.background = new T.Color(BG[who] || (FOES[n] ? '#4a2020' : '#3b3436'));
      const h = own ? { glass: 1.62, night: 1.45, kiln: 1.3, due: 1.4 }[who] : tall[n] || 0.9, mid = n === 'bat' || n === 'eye' ? 0.68 : own ? h * 0.52 : h * 0.47; const far = own ? 2.35 : 2.75; cam.position.set(0, mid + h * (own ? 0.62 : 0.9), h * far); cam.lookAt(0, mid, 0);
      r.render(sc, cam); const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); if (x) x.imageSmoothingQuality = 'high', x.drawImage(stage, 0, 0, size, size); pics[n] = c; sc.remove(grp);
    }
  }
  const paint = (el, n) => { const x = el.getContext('2d'); if (x && pics[n]) x.drawImage(pics[n], 0, 0, el.width, el.height); };
  const paintAll = box => box.querySelectorAll('canvas[data-pic]').forEach(c => paint(c, c.dataset.pic));

  /* ---- layout ---- */
  let dockAt = { top: 0, w: 0, h: 0 }, base = dockAt, fray = dockAt;
  function layout() {
    const w = innerWidth, h = innerHeight; if (!w || !h) return;
    let R = { x: 0, y: 0, w, h };
    if (playing) {
      const d = $('dock').getBoundingClientRect(), side = d.left > w * 0.3 && d.height > h * 0.9, top = $('top').getBoundingClientRect().bottom;
      document.documentElement.style.setProperty('--dock', (side ? 0 : h - d.top) + 'px');
      // Small changes of the panel's height do not move the camera.
      let dt = d.top; if (Math.abs(dt - dockAt.top) < (w <= 640 ? 14 : 46) && dockAt.w === w && dockAt.h === h) dt = dockAt.top; else dockAt = { top: d.top, w, h };
      const bar = !side && w > 640 && w < 1250 ? 56 : 0;
      // While you build, the roof keeps its size: panels taller than the fighter cards cover the back rows for a moment.
      // In a fight the roof keeps its size too, whichever tab is open.
      const own = tab === 'fight' && !picked && !shardPick, kept = S.phase === 'build' ? base : fray;
      if (!side && !own && kept.w === w && kept.h === h) dt = kept.top; else if (S.phase === 'build') base = { top: dt, w, h }; else fray = { top: dt, w, h };
      // On phones and tablets the boxes reach over the roof. The roof starts below them, so nothing covers the front row.
      const phone = side || w <= 1240, box = $(lesson ? 'coach' : 'info').getBoundingClientRect(), roofTop = 4 + (phone ? Math.max(top, box.bottom) : top);
      R = side ? { x: 0, y: roofTop, w: d.left, h: h - 6 - roofTop } : { x: 0, y: roofTop, w, h: dt - roofTop - 8 - bar };
      if (side && w >= 780) { const y = $('cores').getBoundingClientRect().bottom + 4, x = box.right + 4; R = { x, y, w: d.left - 4 - x, h: h - 6 - y }; } // wide enough for a box beside the roof
      R.phone = phone; R.battle = S.phase !== 'build';
    }
    view.resize(w, h, R, Math.max(1, Math.min(devicePixelRatio || 1, dprCap, Math.sqrt(3.2e6 / (w * h))))); // a very large screen gets fewer pixels, not less light
  }
  new ResizeObserver(layout).observe(document.body); new ResizeObserver(layout).observe($('dock')); addEventListener('resize', () => { if (wide.matches || tall) remeasure(); });

  /* ---- commands ---- */
  function send(cmd, quiet) {
    const r = net ? net.send(cmd) : Sim.command(S, ME, cmd); if (net) S = net.view;
    if (!r.ok) { if (!quiet) { toast(r.why, 'bad'); Sound.play('no'); if (/oil/.test(r.why)) bump($('purse'), 'short'); } }
    else if (cmd.k !== 'flare' && cmd.k !== 'dare') { Sound.play({ build: 'build', up: 'up', sell: 'sell', move: 'build', mill: 'mill', raid: 'raid', ready: 'tap', boss: 'tap', shard: 'up', path: 'up' }[cmd.k]); }
    drain(); if (lesson) teach(); refresh(); return r;
  }

  /* ---- a boss's scenes: one as it comes in, one as the next build starts after you beat it. The match goes on underneath (live), so either ends where the match is by then. ---- */
  let reel = null; const CUE = { step: 'thud', knock: 'thud', grind: 'thud', bolt: 'build', slam: 'slam', alarm: 'wave', burst: 'bossdie', splash: 'leak' }, DIP = 0.22; // CUE: from the match's own sounds, until the scenes' recording is there
  let fallen = [], later = []; // the bosses beaten on your roof this wave; what the match had to say during a scene
  const free = () => pref.scenes && playing && !demo && !lesson && !reel && !document.hidden && $('guide').hidden && $('paused').hidden && $('over').hidden;
  function watch(types, { auto = false, live = auto || !!net, fall = false, full = true, says = '' } = {}) {
    end(); const p = fall ? Reel.end(types, still) : Reel.plan(types, full && !still); if (says) p.says = says;
    reel = { p, live, auto, t: p.from - DIP, b: 0, heard: false, on: false, back: document.activeElement }; $('reelClock').textContent = '';
    $('reelName').textContent = types.length > 1 && types[0] === types[1] ? FOES[types[0]].name + ' × 2' : types.map(k => FOES[k].name).join(' and '); $('reelKick').textContent = fall ? 'Destroyed' : types.length > 1 ? 'Bosses' : 'Boss'; $('reelSay').textContent = p.says; $('reelText').className = 'bar'; $('reelDark').style.opacity = 0; $('reel').hidden = false; $('reelSkip').focus({ preventScroll: true }); Sound.showing(null);
  }
  function end() {
    if (!reel) return; const r = reel; reel = null; if (!r.live) acc = 0; Sound.showing(null);
    if (r.on) { view.waves = []; $('veil').hidden = true; void $('veil').offsetWidth; $('veil').hidden = false; } document.body.classList.remove('reel'); $('reel').classList.remove('on'); $('reel').hidden = true; if (r.back && r.back !== document.body && r.back.isConnected) r.back.focus({ preventScroll: true }); else document.activeElement && document.activeElement.blur();
    for (const q of later.splice(0)) toast(...q); if (r.p.fall && wonShard && playing) { justWon = true; panel(); }
  }
  function roll(dt) { // one picture of the scene
    const r = reel, p = r.p, heard = Sound.showed; r.t += dt; if (heard != null && Math.abs(p.from + heard - r.t) > 0.12) r.t = p.from + heard; // the picture follows the sound
    if (r.t >= p.from && !r.on) { r.t = p.from; if (!r.set) { r.set = true; $('reelDark').style.opacity = 1; view.draw(S, dt, r.live ? acc / CFG.DT : 1, { reel: Reel.pose(p, p.from, still, view.w < view.h), still, title: !playing }); return true; } // the first picture is made in the dark, so a slow one doesn't hold up the sound
      r.on = true; document.body.classList.add('reel'); $('reel').classList.add('on'); r.heard = Sound.showing(p.types[0], p.full, p.fall); if (!r.heard && !p.fall) Sound.play('boss'); }
    if (r.t >= p.len) { end(); return false; }
    const t = r.t, dark = !r.on ? 1 + (t - p.from) / DIP : Math.max(1 - (t - p.from) / 0.4, 1 - (p.len - t) / 0.25); $('reelDark').style.opacity = Math.max(0, Math.min(1, dark)).toFixed(3); if (!r.on) return false;
    $('reelText').className = 'bar ' + (t >= p.hero + (p.full ? 0.35 : 0.1) ? 'name ' : '') + (p.says && t >= p.at[0] && t < p.at[1] ? 'say' : '');
    const q = Reel.pose(p, t, still, view.w < view.h); while (p.beats[r.b] && p.beats[r.b][0] <= t) { const [, what, k] = p.beats[r.b++]; view.beat(what, k, q.cast); if (!r.heard && CUE[what]) Sound.play(CUE[what]); }
    if (r.live) { const say = S.phase === 'build' ? `Build: ${Math.max(0, Math.ceil(S.clock))} s left` : `Wave ${S.wave} is under way`; if ($('reelClock').textContent !== say) $('reelClock').textContent = say; }
    view.draw(S, dt, r.live ? acc / CFG.DT : 1, { reel: q, still, title: !playing }); return true;
  }

  /* ---- match events: sound, sparks, words ---- */
  function drain() {
    for (const e of S.events) {
      view.event(e, S);
      const near = !reel && (e.lane === ME || view.spot !== 'mine'), heard = !demo && !reel; // a scene has its own sounds
      switch (e.e) {
        case 'atk': if (near && !demo && view.look.has(e.id)) { const u = e.type === 'gun' && S.units.find(q => q.id === e.id), s = u && u.people ? 'gun_' + u.people : { blade: 'stab', gun: 'gun', burst: 'chime', breaker: 'thud', guard: 'thud', bailiff: 'slam', eviction: 'slam', auditor: 'slam', wrecker: 'slam' }[e.type]; if (s) Sound.play(s); } break;
        case 'heal': if (near && !demo) Sound.play('heal'); break;
        case 'zap': if (e.team === 0 && heard) Sound.play('zap'); break;
        case 'die': if (e.lane === ME && !demo) { if (heard) Sound.play(e.boss ? 'bossdie' : 'die'); if (e.boss && !e.run && !S.sudden) fallen.push(e.type); } break;
        case 'wind': if (e.lane === ME && heard) Sound.play('wind'); if (e.lane === ME && !demo && S.players[ME].flares > 0 && !pref.met.flare) toast('Press Flare when the mark turns gold'); break;
        case 'move': if (e.lane === ME && heard) Sound.play(e.kind === 'alarm' ? 'wave' : 'slam'); break;
        case 'flare': if (e.lane === ME && !demo) { if (!reel) Sound.play(e.perfect ? 'perfect' : 'flare'); if (e.perfect) { bump($('flare'), 'bump'); toast(`Perfect! ${Info.pct(CFG.FLARE.more)} more damage for ${CFG.FLARE.stagger} seconds`, 'good'); } } break;
        case 'react': if (e.lane === ME && !demo && !pref.met[e.kind]) { pref.met = { ...pref.met, [e.kind]: 1 }; store.set(PREF, pref); toast(Info.react[e.kind]); } break;
        case 'boom': if (near && heard && performance.now() - boomed > 130) { boomed = performance.now(); Sound.play('blast'); } break;
        case 'sky': if (near && heard) Sound.play('zap'); break;
        case 'leap': if (near && heard) Sound.play('slam'); break;
        case 'breach': if (near && heard) Sound.play('thud'); break;
        case 'refill': if (e.lane === ME && !demo) { bump($('flare'), 'bump'); if (heard) Sound.play('up'); toast('Your flare is back', 'good'); } break;
        case 'gold': if (e.lane === ME && !demo) { if (heard) Sound.play('pay'); toast(`Oil carrier stopped: +${e.got} oil`, 'good'); } break;
        case 'away': if (e.lane === ME && !demo) toast('An oil carrier got away', 'bad'); break;
        case 'early': if (e.lane === ME && !demo) toast(`Early start: +${e.got} oil`, 'good'); break;
        case 'combo': if (e.lane === ME && !demo) { const c = $('combo'), at = view.screen(World.toWorld(ME, e.x, e.y)); if (view.spot === 'mine' && at) { c.hidden = true; void c.offsetWidth; c.style.left = Math.max(70, Math.min(innerWidth - 70, at.x)) + 'px'; c.style.top = Math.max(130, at.y) + 'px'; c.innerHTML = `×${e.n}<small>+${e.got} oil</small>`; c.className = e.n >= 8 ? 'huge' : e.n >= 5 ? 'big' : ''; c.hidden = false; } if (heard) Sound.play(e.n >= 5 ? 'perfect' : 'pay'); hold = Math.min(0.16, 0.05 + e.n * 0.012); bump($('purse'), 'bump'); } break;
        case 'over-ready': if (e.lane === ME && !demo) { if (heard) Sound.play('now'); toast('Overdrive is ready. Press it when you need it most.', 'good'); } break;
        case 'over-on': if (e.lane === ME && !demo) { if (heard) { Sound.play('perfect'); Sound.play('boss'); } banner('Overdrive', 'Nothing can hurt your fighters. Every robot pays.', 'over'); document.body.classList.add('driven'); hold = 0.25; } break;
        case 'over-warn': if (e.lane === ME && !demo) { document.body.classList.add('ending'); if (heard) Sound.play('now'); } break;
        case 'over-off': if (e.lane === ME) document.body.classList.remove('driven', 'ending'); break;
        case 'phoenix': if (near && heard) Sound.play('rise'); break;
        case 'salvage': if (e.lane === ME && !demo) { Sound.play('up'); if (e.fuse) { const first = !(pref.found || {})[e.fuse]; pref.found = { ...pref.found, [e.fuse]: 1 }; store.set(PREF, pref); if (heard) Sound.play('perfect'); banner(Sim.FUSE[e.fuse].name, `${first ? 'New fusion' : 'Fusion'}: ${Info.fuse[e.fuse]}`, 'fuse'); } else if (e.whole) banner(Sim.SETS[e.whole].name, 'Set complete: ' + Info.sets[e.whole], 'set'); } break;
        case 'dare': if (e.lane === ME && !demo) toast(e.won ? `Dare won: +${e.got} oil` : 'They got past you, so the dare pays nothing', e.won ? 'good' : 'bad'); break;
        case 'broke': if (e.flare) { if (e.lane === ME && !demo) toast('Your flare stopped it', 'good'); break; } if (e.lane === ME && !demo) { if (heard) Sound.play('up'); toast('Your Breaker stopped it', 'good'); } break;
        case 'rise': if (e.lane === ME && heard) Sound.play('rise'); break;
        case 'blast': if (e.lane === ME && !reel) Sound.play('blast'); break;
        case 'wave': if (demo) break; if (S.players[ME].flares > 1 && !S.sudden) toast('Your lamp is behind, so you get two flares'); if (reel && reel.auto) end(); fallen = []; wonShard = shardPick = shardJob = null; { const w = WAVES[e.wave - 1], bosses = S.sudden ? [] : w.u.flatMap(q => FOES[q[0]].boss ? Array(q[1]).fill(q[0]) : []); Sound.near = S.teams[0].core < CFG.CORE / 4; Sound.tense = 1; if (bosses.length && free()) { view.prepare(new Set(bosses)); watch(bosses, { auto: true, full: bosses.length < 2 && !pref.met[bosses[0]] }); if (!pref.met[bosses[0]]) { pref.met = { ...pref.met, [bosses[0]]: 1 }; store.set(PREF, pref); } } else { Sound.play(S.sudden || w.trait === 'Boss' ? 'boss' : 'wave'); const tw = Sim.twistOf(S); if (tw) banner(Sim.TWISTS[tw].name, Info.twist[tw].cry, tw); else toast(S.sudden ? `Sudden death: swarm ${S.swarm}` : w.trait === 'Boss' ? FOES[w.u[0][0]].name + ' is here' : 'Wave ' + e.wave + ' is here'); } } last = 0; picked = null; type = null; carry = null; hover = cursor = null; panel(); break;
        case 'leak': if (e.lane === ME && !demo) { Sound.play('leak'); toast((FOES[e.type] || RAIDERS[e.type]).name + ' got past you', 'bad'); } break;
        case 'bite': if (!demo) { Best.bite(S, e); bump(document.querySelector(e.team ? '.them' : '.us'), 'bump'); if (!e.team) { Sound.play('bite'); Sound.near = S.teams[0].core < CFG.CORE / 4; } } break;
        case 'raid': if (!demo && S.players[e.from].team === 1 && e.to === ME) toast(S.players[e.from].name + ' sent a ' + RAIDERS[e.type].name + ' at you', 'bad'); break;
        case 'plunder': if (e.lane === ME && !demo) toast('Your raider hit their lamp: +' + e.got + ' oil', 'good'); break;
        case 'shard': if (e.lane === ME && !demo) { Sound.play('up'); justWon = true; wonShard = shardPick = e.element; shardJob = type = picked = null; $('tell').textContent = `You won the ${e.element} shard.`; } break;
        case 'pay': if (e.lane === ME && !demo) { toast('Wave pay: +' + e.got + ' oil', 'good'); Sound.play('pay'); } break;
        case 'bolt': if (!demo) toast('Time is up. What is left runs for the lamp.'); break;
        case 'build-phase': armed = false; if (!demo) { closed = false; const tw = Sim.twistOf(S), did = Object.entries(S.players[ME].did || {}).filter(q => q[1] >= 1).sort((a, b) => b[1] - a[1])[0]; if (tw) banner('Next: ' + Sim.TWISTS[tw].name, Info.twist[tw].says, tw + ' next'); else if (did) toast(`${did[0] === 'fire' ? Sim.SETS.fire.name : Sim.SALVAGE[did[0]].name} did ${num(did[1]).toLocaleString('en-US')} damage`, 'good'); } if (!demo) Best.wave(S); Sound.tense = 0; $('dockBody').scrollTop = 0; if (!demo) { if (S.sudden) toast('Last build. Sudden death starts next: finish upgrades and bind your saved shards.', 'bad'); panel(); const down = fallen; fallen = []; if (down.length && free()) watch(down, { auto: true, fall: true, says: wonShard ? `You won the ${wonShard} shard.` : '' }); } break;
        case 'over': if (reel && reel.auto) end(); if (!demo) setTimeout(finish, 900); break;
      }
    }
    S.events.length = 0;
  }
  function toast(text, cls) { if (reel && reel.live) { if (cls || later.length < 2) later.push([text, cls]); return; } const b = $('toasts'), p = document.createElement('p'); if ([...b.children].some(q => q.textContent === text)) return; p.textContent = text; if (cls) p.className = cls; b.append(p); while (b.children.length > 2) b.firstChild.remove(); setTimeout(() => p.remove(), 2400); }
  let boomed = 0, bannerT = 0, hold = 0; // hold: a blink of a freeze when a burst takes out a crowd
  // A line across the roof: a twist that is coming or here, or a whole set. The roof stays in view behind it.
  function banner(title, say, cls = '') { const b = $('banner'); b.hidden = true; void b.offsetWidth; b.className = cls; b.querySelector('b').textContent = title; b.querySelector('span').textContent = say; b.hidden = false; clearTimeout(bannerT); bannerT = setTimeout(() => { b.hidden = true; }, / next|fuse|set/.test(cls) ? 4200 : 2600); }

  /* ---- salvage: pick one of three. The cards stand over the lower part of the screen; Later puts them away until you press the strip. ---- */
  const SIGN = {
    fire: ['#ff8a5a', 'M12 1c1 5 7 7 7 14a7 7 0 0 1-14 0c0-3 2-4 3-7 1 2 2 3 3 3 1-3 0-6 1-10z'], storm: ['#dcc0ff', 'M14 1 4 14h6l-1 9 11-14h-7z'],
    lamp: ['#ffd27a', 'M12 1.5 14 9l7.5-2-5.5 5.5L21.5 18 14 16l-2 7-2-7-7.5 2L8 12.5 2.5 7 10 9z'], powder: ['#ff7f7f', 'M14 3h5v2h-3v2.3A8 8 0 1 1 9.500 6.600L14 6z'], crew: ['#b8d98a', 'M12 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 22c0-7 3-10 8-10s8 3 8 10z']
  };
  let closed = false;
  // A card that would fuse with something you have says so. What comes out stays a secret until you've seen it once.
  const mixOf = (p, k) => { const f = Object.keys(Sim.FUSE).find(q => Sim.FUSE[q].of.includes(k) && Sim.FUSE[q].of.some(o => o !== k && p.own[o])); if (!f) return ''; const o = Sim.FUSE[f].of.find(q => q !== k); return `Fuses with your ${Sim.SALVAGE[o].name} into <strong>${(pref.found || {})[f] ? Sim.FUSE[f].name : 'something new'}</strong>`; };
  const fusions = p => { const found = pref.found || {}, all = Object.keys(Sim.FUSE); return `<h3 class="fusions">Fusions found: ${all.filter(k => found[k]).length} of ${all.length}</h3><ul class="found">${all.map(k => { const m = Sim.FUSE[k], icons = m.of.map(o => `<span style="--c:${SIGN[Sim.SALVAGE[o].set][0]}">${sign(Sim.SALVAGE[o].set)}</span>`).join(''); return found[k] ? `<li class="${p && p.own['*' + k] ? 'mine' : ''}">${icons}<div><b>${m.name}</b> ${m.of.map(o => Sim.SALVAGE[o].name).join(' + ')}: ${Info.fuse[k]}</div></li>` : `<li class="gap">${icons}<div><b>?</b> Not found yet</div></li>`; }).join('')}</ul>`; };
  const sign = set => `<svg class="sign" viewBox="0 0 24 24" aria-hidden="true"><path d="${SIGN[set][1]}"/></svg>`, pipsOf = (p, set) => `<i class="pipset" aria-hidden="true">${[0, 1, 2].map(i => `<u class="${i < Sim.count(p, set) ? 'on' : ''}"></u>`).join('')}</i>`;
  function salvage() {
    const p = S.players[ME], box = $('salvage'), strip = $('parts'), own = p.own ? Object.keys(p.own).filter(k => Sim.SALVAGE[k]) : [], on = playing && !demo && !lesson && S.phase !== 'over';
    strip.hidden = !on || !own.length && !p.deal; const open = on && p.deal && !closed && S.phase === 'build' && $('guide').hidden && $('paused').hidden;
    const key = own.join() + '|' + (p.deal || '') + '|' + !!open; if (shown.salvage === key) return; shown.salvage = key;
    strip.classList.toggle('due', !!p.deal); strip.setAttribute('aria-label', p.deal ? 'Pick salvage' : 'Your salvage');
    strip.innerHTML = (p.deal ? '<b>Pick 1 of 3</b>' : '') + [...new Set(own.map(k => Sim.SALVAGE[k].set))].map(set => `<span style="--c:${SIGN[set][0]}" class="${p.own['+' + set] ? 'whole' : ''}">${sign(set)}${Sim.count(p, set)}</span>`).join('');
    box.hidden = !open; document.body.classList.toggle('picking', !!open); if (!open) return;
    box.innerHTML = `<header><h2>Pick one of three</h2>${btn('id="laterB"', 'Later')}</header>${p.deal.map(k => { const m = Sim.SALVAGE[k], n = Sim.count(p, m.set); return btn(`data-part="${k}" style="--c:${SIGN[m.set][0]}" class="${mixOf(p, k) ? 'mix' : n === 2 ? 'last' : ''}"`, `${sign(m.set)}<span><b>${m.name}</b><small>${Info.salvage[k]}</small><em>${pipsOf(p, m.set)}${mixOf(p, k) ? mixOf(p, k) : n === 2 ? `Completes <strong>${Sim.SETS[m.set].name}</strong>: ${Info.sets[m.set]}` : `${Sim.SETS[m.set].name} set, ${n + 1} of 3`}</em></span>`); }).join('')}`;
    $('laterB').onclick = () => { closed = true; salvage(); };
    box.querySelectorAll('[data-part]').forEach(b => b.onclick = () => { const k = b.dataset.part; if (send({ k: 'salvage', pick: k }).ok) { if (!S.players[ME].own['+' + Sim.SALVAGE[k].set]) toast(Sim.SALVAGE[k].name + ' is yours', 'good'); salvage(); } });
  }
  $('parts').onclick = () => {
    const p = S.players[ME]; if (p.deal && S.phase === 'build') { closed = false; return salvage(); }
    paused = true; $('paused').hidden = false;
    $('pauseCard').innerHTML = `<h2>Your salvage</h2>${Object.keys(Sim.SETS).filter(set => Sim.count(p, set)).map(set => `<div class="own" style="--c:${SIGN[set][0]}">${sign(set)}<div><h3>${Sim.SETS[set].name} ${pipsOf(p, set)}</h3>${Object.keys(p.own).filter(k => Sim.SALVAGE[k] && Sim.SALVAGE[k].set === set).map(k => `<p><b>${Sim.SALVAGE[k].name}.</b> ${Info.salvage[k]}</p>`).join('')}<p class="whole">${p.own['+' + set] ? 'Complete' : 'All three'}: ${Info.sets[set]}</p></div></div>`).join('')}${fusions(p)}<div class="acts">${btn('class="big" id="goOn"', 'Keep playing')}</div>`;
    $('goOn').onclick = () => pause(false); $('goOn').focus();
  };
  function bump(el, c) { el.classList.remove(c); void el.offsetWidth; el.classList.add(c); setTimeout(() => el.classList.remove(c), 400); }

  /* ---- panels ---- */
  const btn = (attrs, html) => `<button ${attrs}>${html}</button>`, pic = (n, s = 132) => `<canvas width="${s}" height="${s}" data-pic="${n}"></canvas>`;
  const num = n => Math.round(n);
  const elements = { Fire: ['▲', '#ff8a5a'], Leaf: ['♣', '#b8d98a'], Air: ['≋', '#b9dce5'], Rock: ['◆', '#c6aa88'], Thunder: ['ϟ', '#dcc0ff'], Water: ['●', '#72b8e0'] };
  const badge = e => Array.isArray(e) ? (e.length ? e.map(badge).join(' + ') : '<span class="element">No element</span>') : e ? `<span class="element" style="--element:${elements[e][1]}"><span aria-hidden="true">${elements[e][0]}</span> ${e}</span>` : '<span class="element">Neutral</span>';
  const sides = { Forge: ['▲', '#ff8a5a'], Wild: ['♣', '#b8d98a'], Tide: ['≋', '#72b8e0'] }, sideOf = n => `<span class="element" style="--element:${sides[n][1]}"><span aria-hidden="true">${sides[n][0]}</span> ${n}</span>`;
  const beats = e => Sim.SIDES[(Sim.SIDES.indexOf(Sim.side(e)) + 1) % 3];
  const matchup = e => Array.isArray(e) ? (e.length ? e.map(matchup).join('<br>') : badge(null)) : e ? `${badge(e)}, ${sideOf(Sim.side(e))} <span class="advantage" aria-label="strong against">↑</span> ${sideOf(beats(e))} <span class="disadvantage" aria-label="weak against">↓</span> ${sideOf(Sim.counter(e))}` : badge(null);
  // Before you build: the side of the waves ahead, and which of your fighters beat it.
  const answers = (e, p) => Object.keys(FIGHTERS).filter(k => Sim.matchup(p.jobs[k], e) > 1).map(k => PEOPLES[p.people].units[k]);
  const advice = (e, p) => `${sideOf(Sim.side(e))} wave. ${sideOf(Sim.counter(e))} beats it<span class="who">: ${answers(e, p).join(', ') || 'none yet'}</span>`;
  const glyph = e => `<i class="glyph" style="--element:${elements[e][1]}" title="${e}"><span aria-hidden="true">${elements[e][0]}</span><span class="unseen">${e}</span></i>`;
  const drop = '<svg class="drop" viewBox="0 0 10 13" aria-hidden="true"><path d="M5 0c1 3 5 5 5 8.3a5 4.7 0 0 1-10 0C0 5 4 3 5 0z"/></svg>', price = n => `${drop}${n}`;
  const boxy = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M7 0h2v3h5v10H2V3h5zM4.5 6v3h2.5V6zM9 6v3h2.5V6zM5 11h6v-1H5z"/></svg>';
  // What a card says about elements: its signs in one corner, and an arrow in the other when they matter against this wave. The same arrows stand over the fighters on the roof.
  const signs = e => { const m = Sim.matchup(e, Sim.waveElement(S, ME)), all = [].concat(e || []); return `<small class="signs">${all.map(glyph).join('')}</small>${m > 1 ? '<strong class="fit advantage" title="Strong against this wave" aria-label="strong against this wave">↑</strong>' : m < 1 ? '<strong class="fit disadvantage" title="Weak against this wave" aria-label="weak against this wave">↓</strong>' : ''}`; };

  let shardPick = null, shardJob = null, wonShard = null, justWon = false; // justWon: the shard has just been won, so it arrives with a flash
  const gem = '<svg class="gem" viewBox="0 0 40 48" aria-hidden="true"><path d="M21 1 35 15 30 43 15 47 5 19Z"/><path class="hi" d="M21 1 35 15 20 21Z"/><path class="lo" d="M35 15 30 43 20 21Z"/><path class="lo2" d="M30 43 15 47 20 21Z"/><path class="lo3" d="M15 47 5 19 20 21Z"/></svg>';
  function bossAndShards() {
    const p = S.players[ME], build = S.phase === 'build', offers = S.offers[S.wave] || [], next = WAVES.findIndex((w, i) => i < S.waves && i + 1 >= S.wave && w.trait === 'Boss') + 1;
    $('bossPanel').hidden = !build || S.sudden || !offers.length || !!picked; // a picked fighter gets the room
    const bosses = WAVES[S.wave - 1].u.filter(([k]) => FOES[k].boss);
    const health = scale => bosses.reduce((total, [k, n]) => total + n * num(Sim.foeStats(FOES[k], S.wave, S.waves === CFG.QUICK).hp * scale), 0);
    $('bossPanel').innerHTML = `<h3>Choose the boss's side. Beat it to win that shard.</h3><div class="boss-options">${offers.map(e => { const selected = (p.pick || offers[0]) === e, scale = Sim.bossScale(p, e); return btn(`data-boss="${e}" aria-pressed="${selected}" style="--element:${elements[e][1]}"`, `<i class="sigil" aria-hidden="true">${elements[e][0]}</i><span><b>${e}, ${Sim.side(e)}</b><small>${Info.effect(e)}</small><em>${health(scale)} health${scale > 1 ? ', ' + Info.pct(scale - 1) + ' tougher' : ''}</em></span>`); }).join('')}</div><p class="boss-effect">${type ? hint() : offers.length ? `${badge(p.pick || offers[0])} shard: ${Info.effect(p.pick || offers[0])}` : ''}</p>`;
    
    $('bossPanel').querySelectorAll('[data-boss]').forEach(b => b.onclick = () => { send({ k: 'boss', element: b.dataset.boss }); panel(); });
    $('bossCountdown').hidden = S.sudden || !build || next - S.wave !== 1;
    $('bossCountdown').innerHTML = next && !S.sudden ? `<b>Boss after this wave.</b> You'll choose from ${S.offers[next].map(badge).join(', ')}.` : '';
    if (!build || !p.shards.includes(shardPick)) shardPick = shardJob = null;
    const kinds = [...new Set(p.shards)], count = e => p.shards.filter(q => q === e).length, box = $('shardPanel'), name = k => PEOPLES[p.people].units[k];
    // One shard at a time, over the tabs' own cards: what it does, the six jobs with their two sockets, and the choice.
    document.body.classList.toggle('binding', !!shardPick);
    box.hidden = !build || !kinds.length || (!shardPick && innerWidth <= 640 && (tab !== 'fight' || !!picked));
    const chip = (e, big) => btn(`data-shard="${e}" aria-label="${e} shard${count(e) > 1 ? ', you have ' + count(e) : ''}" style="--element:${elements[e][1]}"`, `${gem}<span>${big ? e : ''}${count(e) > 1 ? ` ×${count(e)}` : ''}</span>`);
    if (box.hidden) box.innerHTML = '';
    else if (!shardPick) box.innerHTML = `<div class="held"><p>${type && $('bossPanel').hidden ? hint() : kinds.length > 1 ? 'Shards to bind. Tap one to give it to a job.' : 'A shard to bind. Tap it to give it to a job.'}</p>${kinds.map(e => chip(e, kinds.length < 3)).join('')}</div>`;
    else {
      const sockets = k => Array.from({ length: CFG.SLOTS }, (_, i) => { const e = p.jobs[k][i], next = !e && shardJob === k && i === p.jobs[k].length; return e || next ? `<i class="${next ? 'next' : ''}" style="--element:${elements[e || shardPick][1]}">${elements[e || shardPick][0]}</i>` : '<i></i>'; }).join('');
      const says = k => p.jobs[k].length ? 'has ' + p.jobs[k].join(' and ') : 'has no element', full = k => p.jobs[k].length >= CFG.SLOTS;
      box.innerHTML = `<div class="shard-top${justWon ? ' won' : ''}" style="--element:${elements[shardPick][1]}">${gem}<div><h3>${shardPick} shard${wonShard ? ' won' : ''}</h3><p>${Info.effect(shardPick)}</p></div>${kinds.filter(e => e !== shardPick).map(e => chip(e)).join('')}</div>
        <div class="fight" style="--element:${elements[shardPick][1]}"><div class="cards">${Object.entries(FIGHTERS).map(([k, d]) => btn(`class="card" data-job="${k}" aria-pressed="${shardJob === k}" aria-label="${unit(k)}, ${says(k)}${full(k) ? ', full' : ''}" ${full(k) ? 'disabled' : ''}`, `${pic(p.people + '_' + k)}<span><i class="name">${unit(k)}</i><i class="job">${d.job}</i><b class="sockets" aria-hidden="true">${sockets(k)}</b></span>`)).join('')}</div></div>
        <div class="bind"><p>${shardJob ? `Every ${name(shardJob)} gets it for good.${p.jobs[shardJob].includes(shardPick) ? ` A second ${shardPick} doubles it.` : ''}` : 'Pick a job. It keeps the shard for good.'}</p>${btn('id="waitShard"', 'Later')}${btn('id="confirmShard" ' + (shardJob ? '' : 'disabled'), shardJob ? `Bind to ${FIGHTERS[shardJob].job}s` : 'Bind')}</div>`;
      const done = () => { wonShard = shardPick = shardJob = null; panel(); $('dockBody').scrollTop = 0; };
      box.querySelectorAll('[data-job]').forEach(b => b.onclick = () => { shardJob = b.dataset.job; panel(); });
      $('confirmShard').onclick = () => { const job = shardJob, e = shardPick; if (send({ k: 'shard', type: job, element: e }).ok) { done(); toast(`${name(job)}: ${e} shard bound`, 'good'); } };
      $('waitShard').onclick = done; paintAll(box); justWon = false;
    }
    box.querySelectorAll('[data-shard]').forEach(b => b.onclick = () => { shardPick = b.dataset.shard; wonShard = shardJob = type = picked = null; panel(); $('dockBody').scrollTop = 0; });
    document.body.classList.toggle('extra', !$('bossPanel').hidden || !box.hidden); // a phone drops the hint line then
  }
  // On wide screens the panel keeps the height of its tallest view, so the tabs and Start wave stay under the pointer.
  const wide = matchMedia('(min-width: 641px) and (min-height: 521px)'); let tall = 0;
  function steady(box) { box.style.minHeight = ''; if (box.classList.contains('pick') || !wide.matches || S.phase === 'battle') return; tall = Math.max(tall, box.offsetHeight); box.style.minHeight = tall + 'px'; }
  function remeasure() { tall = 0; if (!playing) return; const was = [tab, picked]; picked = null; for (tab of ['raid', 'mill', 'fight']) panel(); [tab, picked] = was; panel(); }
  function panel() {
    bossAndShards();
    const box = $('panel'), p = S.players[ME], f = picked && S.units.find(u => u.id === picked && u.f);
    document.querySelectorAll('#tabs [role=tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.t === tab && !shardPick));
    if (f && tab === 'fight') {
      const up = Sim.upCost(f), L = f.lvl;
      const v = Info.fighter(f.type, p.people, L, f.path), nx = L < CFG.LEVEL.length && Info.fighter(f.type, p.people, L + 1, f.path), paths = Sim.PATHS[p.people]?.[f.type], needsPath = paths && !f.path && L >= 2;
      const stat = (k, now, then) => `<div><dt>${k}</dt><dd>${now}${then && then !== now ? ` <ins>${then}</ins>` : ''}</dd></div>`, power = q => q.shield ? ['Shields', q.shield] : q.heal ? ['Heals', q.heal] : ['Damage', q.dmg];
      const stats = `<dl class="stats">${stat('Health', v.hp, nx && nx.hp)}${stat(power(v)[0], power(v)[1], nx && power(nx)[1])}${stat('Every', v.every)}${stat(`${v.kind}, reach`, v.reach.replace(/ tiles?/, ''))}</dl>`;
      box.className = 'pick'; box.innerHTML = `<div class="one">${pic(p.people + '_' + f.type, 168)}<div><h2>${PEOPLES[p.people].units[f.type]} <span class="pips" role="img" aria-label="level ${L} of ${CFG.LEVEL.length}">${CFG.LEVEL.map((_, i) => `<i class="${i < L ? 'on' : ''}"></i>`).join('')}</span></h2><p class="who">${d_(f.type)}${f.path ? ', ' + paths[f.path - 1].name : ''} ${[].concat(f.element || []).map(badge).join(' ')}</p>${stats}</div></div>
        <p class="skill">${pref.met.move || S.phase !== 'build' ? '' : '<b>Drag it to another tile to move it.</b> '}${L === 1 ? `Level 3 adds a skill. ${v.skill}` : L === 2 ? `Next: ${v.skill}` : v.skill}</p>
        ${needsPath ? `<fieldset class="path-options" id="pathChoices"><legend>${L === 2 ? 'Level 3: choose a path for good' : 'Choose a path for good. It\'s free'}</legend>${paths.map((q, i) => btn(`data-path="${i + 1}" data-cost="${L === 2 ? up : 0}"`, `<b>${q.name}</b><small>${q.desc}</small>${L === 2 ? `<em>${price(up)}</em>` : ''}`)).join('')}</fieldset>` : ''}
        <div class="row">${needsPath ? '' : btn(`class="main" id="upB" data-cost="${L < CFG.LEVEL.length ? up : ''}" ${L >= CFG.LEVEL.length ? 'disabled' : ''}`, L < CFG.LEVEL.length ? `Upgrade ${price(up)}` : 'Top level')}${btn('id="sellB"', `Sell ${price(Sim.refund(S, f))}`)}${btn('id="moreB" aria-haspopup="dialog"', 'Details')}${btn('id="backB"', 'Done')}</div>`;
      $('moreB').onclick = () => guide('fight', f.type, p.people);
      box.querySelectorAll('[data-path]').forEach(b => b.onclick = () => { if (send({ k: L === 2 ? 'up' : 'path', id: f.id, path: +b.dataset.path }).ok) panel(); });
      if (!needsPath) $('upB').onclick = () => { send({ k: 'up', id: f.id }); panel(); }; $('sellB').onclick = () => { send({ k: 'sell', id: f.id }); last = 0; picked = null; panel(); }; $('backB').onclick = () => { last = 0; picked = null; panel(); };
    } else if (tab === 'fight') {
      box.className = 'fight'; const fighting = S.phase === 'battle';
      box.innerHTML = `<div class="cards">${Object.entries(FIGHTERS).map(([k, d]) => btn(`class="card${type === k ? ' on' : ''}" data-f="${k}" data-cost="${Sim.cost(k, p.people)}" aria-pressed="${type === k}"`, `${pic(p.people + '_' + k)}<span><i class="name">${PEOPLES[p.people].units[k]}</i><i class="job">${d.job}<em>, ${Info.fighter(k, p.people, 1).kind.toLowerCase()}</em></i><b>${price(Sim.cost(k, p.people))}</b></span>${signs(p.jobs[k])}`)).join('')}</div>
        <div class="talk"><p id="say">${type ? brief(Info.fighter(type, p.people, 1)) : fighting ? (S.sudden ? 'Sudden death: no building, pumps, or Overdue rising. Send raiders immediately; swarms keep coming.' : 'Your fighters are busy. You can still build pumps and send raiders.') : p.stats.built ? heads() || `Pick a fighter to place, or tap one on your roof. Neighbors spur each other on: +${Info.pct(CFG.MESH * (PEOPLES[p.people].crew || 1))} speed each.` : `Pick a fighter, then tap a glowing tile. Start with ${/^[AEIOU]/.test(unit('guard')) ? 'an' : 'a'} ${unit('guard')} in the front row.`}</p>${btn('id="moreB" aria-haspopup="dialog"', 'Details')}</div>`;
      $('moreB').onclick = () => guide('fight', type || 'guard', p.people);
      box.querySelectorAll('[data-f]').forEach(b => b.onclick = () => choose(b.dataset.f));
    } else if (tab === 'mill') {
      const c = Sim.millCost(p), most = Sim.millMax(S), full = p.mills >= most || S.sudden, gain = Math.round(CFG.MILL_GAIN * p.boost), back = Math.ceil(c / gain), by = S.wave + back - 1;
      box.className = 'mill'; box.innerHTML = `<div class="one">${pic('mill', 168)}<div><h2>${p.mills} of ${most} pumps</h2><p>Each one adds ${gain} oil to every wave's pay.</p><p>${S.sudden ? 'Pumps are closed during sudden death.' : full ? 'Every spot is taken. Raids can still raise your pay.' : by <= S.waves ? `The next one has paid for itself after wave ${by}. Your roof is weaker until then.` : `It can't pay for itself before wave ${S.waves}, the last one.`}</p></div></div><div class="row">${btn(`class="main" id="millB" data-cost="${full ? '' : c}" ${full ? 'disabled' : ''}`, S.sudden ? 'Closed' : full ? 'All built' : `Build a pump ${price(c)}`)}</div>`;
      $('millB').onclick = () => { send({ k: 'mill' }); panel(); };
    } else {
      const lands = S.phase === 'build' ? S.wave : S.wave + 1, shut = lands < 2;
      box.className = 'raid'; box.innerHTML = `<div class="cards raids">${Object.entries(RAIDERS).map(([k, d]) => btn(`class="card" data-r="${k}" data-cost="${Sim.raidCost(k, S.wave)}" ${shut ? 'disabled' : ''}`, `${pic(k)}<span><i class="name">${d.name}</i><i class="job"><em>${Info.raider(k, S.wave).kind}${d.fly ? ', flies' : ''}</em></i><b>${price(Sim.raidCost(k, S.wave))}${S.sudden ? '' : `<em class="gain">+${Math.round(Sim.tradeOf(k, S.wave) * p.boost)} a wave</em>`}</b></span><small class="signs">${glyph(Sim.DEFAULT[k])}</small>`)).join('')}</div>
        <div class="talk"><p id="say">${shut ? 'Raids open after the first wave.' : `${S.sudden && S.phase === 'battle' ? 'They enter immediately.' : lands > S.waves || S.sudden ? 'They queue for the first sudden-death swarm.' : `They join ${S.players[target].name}'s wave ${lands}.`} ${S.sudden ? '' : 'Each one raises your pay for good. '}You get ${Info.pct(CFG.PLUNDER)} back if it reaches the lamp.`}</p><div class="seg who" role="group" aria-label="Send to">${[2, 3].map(i => btn(`data-to="${i}" aria-pressed="${target === i}"`, `${S.players[i].name}${S.players[i].incoming.length ? ` · ${S.players[i].incoming.length}` : ''}`)).join('')}</div>${btn('id="moreB" aria-haspopup="dialog"', 'Details')}</div>`;
      $('moreB').onclick = () => guide('raid', sentLast);
      box.querySelectorAll('[data-to]').forEach(b => b.onclick = () => { target = +b.dataset.to; panel(); });
      box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { const k = b.dataset.r; if (send({ k: 'raid', type: k, target }).ok) { sentLast = k; panel(); const v = Info.raider(k, Math.min(S.waves, lands)); $('say').textContent = `${v.name} is on its way to ${S.players[target].name}.${S.sudden ? '' : ` Your pay is now +${Math.round(Sim.income(S.players[ME]) * S.players[ME].boost)} a wave.`}`; bump($('purse'), 'bump'); } });
    }
    paintAll(box); refresh(); steady(box);
  }
  const d_ = k => FIGHTERS[k].job;
  // The first robot of the coming wave that has a skill, named before you build.
  const heads = () => { const tw = Sim.twistOf(S); if (tw) return `<b class="twist">${Sim.TWISTS[tw].name}.</b> ${Info.twist[tw].says}`; const w = WAVES[S.wave - 1], k = !S.sudden && w.u.map(q => Info.skill(q[0])).find(q => S.wave >= q.from); return k ? `<b>${k.name}.</b> ${w.tip}` : ''; };
  const numbers = v => `${v.hp} health, ${v.shield ? `shields ${v.shield}` : v.heal ? `heals ${v.heal}` : `${v.dmg} damage`} every ${v.every}.${v.hits === 'Ground only' ? ' No flyers.' : ''}`;
  const hint = () => { const v = Info.fighter(type, S.players[ME].people, 1); return `<b>${v.kind}</b>, reach ${v.reach}. ${numbers(v)}`; };
  const brief = v => `<b>${v.kind}</b>, reach ${v.reach}, aggro ${v.aggro}. <br>${numbers(v)}`;
  let sentLast = 'bat';

  /* ---- unit details: a sheet with three lists. The match waits while it is open. ---- */
  const G = { tab: 'fight', key: 'guard', people: 'kiln' };
  function guide(tab_, key, people) {
    G.tab = tab_; G.key = key; if (people) G.people = people; paused = true; Sound.play('tap'); $('guide').hidden = false; drawGuide(); $('guideCard').scrollTop = 0; $('guideX').focus();
  }
  function closeGuide() { $('guide').hidden = true; paused = !$('paused').hidden; }
  function drawGuide() {
    const wave = playing ? S.wave : 1, list = { fight: Object.keys(FIGHTERS), foe: Object.keys(FOES), raid: Object.keys(RAIDERS) }[G.tab], K = PEOPLES[G.people]; if (!list.includes(G.key)) G.key = list[0];
    const row = (k, ...v) => `<tr><th>${k}</th>${v.map(q => `<td>${q}</td>`).join('')}</tr>`, face = k => G.tab === 'fight' ? G.people + '_' + k : k;
    let name, sub, body;
    if (G.tab === 'fight') {
      const current = playing && picked && S.units.find(f => f.id === picked && f.people === G.people && f.type === G.key);
      const L = CFG.LEVEL.map((_, i) => Info.fighter(G.key, G.people, i + 1, current?.path)), v = L[0], d = FIGHTERS[G.key], up = L.slice(1).map((_, i) => Sim.upCost({ type: G.key, people: G.people, lvl: i + 1 }));
      const selected = current;
      name = v.name; sub = `${v.kind}, reach ${v.reach}, aggro ${v.aggro}. ${v.hits}.${selected?.path ? ' Path: ' + Sim.PATHS[G.people][G.key][selected.path - 1].name + '.' : ''}`;
      body = `<p>${v.how}</p><p>${Info.aggroSays(v)}</p><p><b>Level 3 skill (kept through level ${CFG.LEVEL.length}):</b> ${v.skill}</p><p><b>${K.name}:</b> ${Info.edge(G.people)}</p>
        <table><thead><tr><th></th>${L.map((_, i) => `<th>Level ${i + 1}</th>`).join('')}</tr></thead><tbody>${row('Health', ...L.map(q => q.hp))}${v.shield ? row('Shield', ...L.map(q => q.shield)) : d.heal ? row('Heals', ...L.map(q => q.heal)) : ''}${row(v.kind === 'Support' ? 'Pulse strength' : 'Damage', ...L.map(q => q.dmg))}${row(d.heal || v.kind === 'Support' ? 'Acts every' : 'Attacks every', ...L.map(q => q.every))}${d.plate ? row('Plate', ...L.map(q => q.plate)) : ''}${row('Price', Sim.cost(G.key, G.people), ...up.map(n => '+' + n))}</tbody></table>${d.plate ? `<p class="note">${Info.plateSays}</p>` : ''}`;
    } else {
      const v = G.tab === 'foe' ? Info.machine(G.key, wave, playing && S.waves === CFG.QUICK) : Info.raider(G.key, Math.max(2, Math.min(S.waves, S.phase === 'build' ? wave : wave + 1))), mine = playing ? S.players[ME].people : pref.people;
      name = v.name; sub = `${v.boss ? 'Boss. ' : ''}${v.kind}, reach ${v.reach}, aggro ${v.aggro}.${v.fly ? ' Flies.' : ''}`;
      body = `${v.skill ? `<p class="trick"><b>${v.skill.name}${v.skill.from ? `, from wave ${v.skill.from}` : ''}:</b> ${v.skill.says}</p>` : ''}<p>${v.how}</p><p>${Info.aggroSays(v)}</p>${v.fly ? `<p>${G.tab === 'foe' ? `Your ${Info.cantFly(mine)} can't reach it.` : "Guards and Breakers can't reach it."}</p>` : ''}${G.tab === 'foe' ? `<p><b>Comes in:</b> ${v.waves.length > 1 ? 'waves' : 'wave'} ${v.waves.join(', ')}.</p>` : `<p><b>Price now:</b> ${Sim.raidCost(G.key, wave)}. It adds ${Math.round(Sim.raidCost(G.key, wave) * CFG.TRADE)} to every wave's pay, for good. You get ${v.back} of the price back if it reaches their lamp.</p>`}
        <table><thead><tr><th></th><th>In wave ${v.wave}</th></tr></thead><tbody>${row('Health', v.hp)}${row('Damage', v.dmg)}${v.every ? row('Attacks every', v.every) : ''}${v.plate ? row('Plate', v.plate) : ''}${row('Walks', v.walk + ' tiles a second')}${row('Lamp loses', 'up to ' + v.lamp)}</tbody></table>${v.plate ? `<p class="note">${Info.plateSays}</p>` : ''}`;
    }
    $('guideCard').innerHTML = `<div class="top"><div class="seg">${[['fight', 'Fighters'], ['foe', 'Robots'], ['raid', 'Raiders']].map(([k, t]) => btn(`data-gt="${k}" aria-pressed="${G.tab === k}"`, t)).join('')}</div>${btn('id="guideX"', 'Close')}</div>
      ${G.tab === 'fight' ? `<div class="seg four">${Object.entries(PEOPLES).map(([k, q]) => btn(`data-gp="${k}" aria-pressed="${G.people === k}"`, q.kin)).join('')}</div>` : ''}
      <div class="faces n${list.length}">${list.map(k => btn(`data-gk="${k}" aria-pressed="${G.key === k}" aria-label="${(G.tab === 'fight' ? K.units[k] + ' (' + FIGHTERS[k].job + ')' : (FOES[k] || RAIDERS[k]).name)}"`, pic(face(k), 120))).join('')}</div>
      <h2>${name}</h2><p class="sub">${sub}</p>${G.tab === 'foe' && Reel.SCENES[G.key] ? `<div class="scenes">${btn('class="plain" id="watch"', 'Watch it arrive')}${btn('class="plain" id="watchEnd"', 'Watch it fall')}</div>` : ''}${G.tab !== 'foe' ? `<p>${matchup(G.tab === 'fight' ? (playing && S.players[ME].people === G.people ? S.players[ME].jobs[G.key] : [PEOPLES[G.people].kit[G.key]]) : Sim.DEFAULT[G.key])}</p>` : ''}${body}<section class="element-circle" aria-label="The three sides"><h3>The three sides</h3><p>${Sim.SIDES.map(sideOf).join(' beats ')} beats ${sideOf(Sim.SIDES[0])}</p><p>Forge is Fire and Rock, Wild is Leaf and Thunder, Tide is Air and Water. The stronger side does ${CFG.STRONG}× damage, the weaker one ${CFG.WEAK}×, both ways. All waves up to a boss share one side, and you choose the boss's.</p><p>Every job starts with one element. A boss shard fills its second place for good: another side to beat, or the same element twice for double its effect. Healing ignores sides.</p>${Sim.ELEMENTS.map(e => `<p>${badge(e)} · ${Info.effect(e)}</p>`).join('')}<p>Support actions pulse offensive effects onto nearby enemies using base damage, without direct damage except Thunder.</p></section>`;
    if (G.tab === 'fight' && Sim.PATHS[G.people]?.[G.key]) $('guideCard').insertAdjacentHTML('beforeend', `<section class="path-details"><h3>Permanent level 3 paths</h3>${Sim.PATHS[G.people][G.key].map((q, i) => `<p><b>${i + 1}. ${q.name}</b> — ${q.desc}</p>`).join('')}</section>`);
    paintAll($('guideCard')); $('guideX').onclick = closeGuide; if ($('watch')) { $('watch').onclick = () => { Sound.start(); watch([G.key]); }; $('watchEnd').onclick = () => { Sound.start(); watch([G.key], { fall: true }); }; }
  }
  $('guide').onclick = e => {
    if (e.target === $('guide')) return closeGuide(); const b = e.target.closest('[data-gt],[data-gp],[data-gk]'); if (!b) return; Sound.play('tap');
    if (b.dataset.gt) { G.tab = b.dataset.gt; G.key = G.tab === 'foe' && playing ? WAVES[Math.min(S.wave, S.waves) - 1].u[0][0] : ''; } else if (b.dataset.gp) G.people = b.dataset.gp; else G.key = b.dataset.gk;
    const y = $('guideCard').scrollTop; drawGuide(); $('guideCard').scrollTop = b.dataset.gk ? y : 0;
  };
  $('nextUp').onclick = () => guide('foe', WAVES[Math.min(S.wave, S.waves) - 1].u[0][0]); $('kinMore').onclick = () => guide('fight', 'guard', pref.people);

  const unit = k => `${PEOPLES[S.players[ME].people].units[k]} (${FIGHTERS[k].job})`;
  function choose(k) {
    Sound.play('tap'); if (S.phase !== 'build') return toast('You can place fighters between waves.');
    type = type === k ? null : k; last = 0; picked = null; cursor = null; hover = null; if (view.spot !== 'mine') look('mine'); panel();
  }
  const LOOKS = [['mine', 'You'], ['ally', 'Juno'], ['core', 'Lamp'], ['rival1', 'Orrin'], ['rival2', 'Vesper']];
  function label() { for (const [k, i] of [['ally', 1], ['rival1', 2], ['rival2', 3]]) { const n = S.players[i].name.replace(' (away)', ''), b = $('views').querySelector(`[data-v=${k}]`); LOOKS.find(q => q[0] === k)[1] = n; if (b.textContent !== n) b.textContent = n; } }
  function look(v) { view.focus(v); document.querySelectorAll('#views button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); $('viewB').textContent = 'View: ' + (LOOKS.find(q => q[0] === v) || LOOKS[2])[1]; }
  $('viewB').onclick = () => { Sound.play('tap'); look(LOOKS[(LOOKS.findIndex(q => q[0] === view.spot) + 1) % LOOKS.length][0]); };

  let shown = {};
  const put = (id, v) => { if (shown[id] !== v) { shown[id] = v; $(id).textContent = v; } };
  /* ---- the flare: one press while a boss marks the ground, or a press and then a spot on your roof ---- */
  let armed = false, called = 0;
  const winding = () => S.units.filter(u => !u.f && !u.dead && u.lane === ME && u.wind > 0).sort((a, b) => a.wind - b.wind)[0];
  function throwFlare(at) {
    const r = send({ k: 'flare', x: Math.max(0, Math.min(90, Math.round((at.x + CFG.FLARE.edge) * 10))), y: Math.max(0, Math.min(210, Math.round(at.y * 10))) });
    armed = false; if (r.ok) { if (net) Sound.play('up'); if (!pref.met.flare) { pref.met = { ...pref.met, flare: 1 }; store.set(PREF, pref); } } cue();
  }
  $('flare').onclick = () => {
    const boss = winding(); if (S.phase !== 'battle' || S.players[ME].flares < 1) return;
    if (boss) return throwFlare(boss); armed = !armed; Sound.play('tap'); if (armed) { if (view.spot !== 'mine') look('mine'); toast('Tap your roof where it should land'); } cue();
  };
  $('over-b').onclick = () => { send({ k: 'over' }); };
  function driver() {
    const p = S.players[ME], b = $('over-b'), full = p.charge >= Sim.OVER.need, on = playing && !demo && !lesson && S.phase === 'battle' && (p.charge > 0 || p.over > 0); if (b.hidden === on) b.hidden = !on; if (!on) return;
    const v = p.over > 0 ? p.over / Sim.OVER.time : p.charge / Sim.OVER.need; if (shown.over !== v) { shown.over = v; b.style.setProperty('--p', v.toFixed(3)); } const c = p.over > 0 ? 'on' : full ? 'ready' : ''; if (b.className !== c) b.className = c; b.disabled = !full;
  }
  function cue() { driver(); // every frame of a fight: the button counts down with the boss
    const on = playing && S.phase === 'battle', n = on ? S.players[ME].flares : 0, boss = n && winding(), b = $('flare'), now = !!boss && boss.wind <= CFG.FLARE.perfect + view.lead;
    if (b.hidden === on) b.hidden = !on; if (!on) return;
    put('flareN', n > 1 ? '×' + n : ''); put('flareSay', !n ? 'Used' : now ? 'Now!' : boss ? 'Wait' : armed ? 'Aim' : 'Flare');
    const state = !n ? 'used' : now ? 'now' : boss ? 'wait' : armed ? 'armed' : ''; if (shown.flareState !== state) { shown.flareState = state; b.className = state; b.disabled = !n; if (now && boss.id !== called) { called = boss.id; if (!reel) Sound.play('now'); } } if (!now) called = 0;
    b.style.setProperty('--p', boss ? Math.min(1, 1 - (boss.wind - CFG.FLARE.perfect - view.lead) / (FOES[boss.type].move.wind - CFG.FLARE.perfect - view.lead)).toFixed(3) : 0);
  }
  $('dare').onclick = () => { if (send({ k: 'dare' }).ok) { Sound.play(S.players[ME].dare ? 'raid' : 'tap'); refresh(); } };

  let most = 0; // the most robots seen in this fight, for the bar behind "In battle"
  function refresh() { // cheap: runs a few times a second
    salvage(); const p = S.players[ME], b = S.phase === 'build', sec = Math.max(0, Math.ceil(S.clock)), w = WAVES[Math.min(S.wave, S.waves) - 1];
    put('waveNo', S.sudden ? (b ? 'Last build' : `Swarm ${S.swarm}`) : `Wave ${S.wave}/${S.waves}`); put('oil', String(Math.floor(p.brass))); put('income', S.sudden ? 'No wave pay' : `+${Math.round(Sim.income(p) * p.boost)} a wave`);
    const mine = S.units.filter(u => !u.f && u.lane === ME).length + S.queue.filter(q => q.lane === ME).length;
    put('phase', b ? lesson ? 'Build' : `Build 0:${String(sec).padStart(2, '0')}` : S.phase === 'over' ? 'Match over' : mine ? `${mine} left` : 'Roof clear');
    $('clock').classList.toggle('hurry', b && sec <= 5);
    const dare = b && !lesson && !S.sudden && S.wave >= CFG.DARE.from; if ($('dare').hidden === dare) $('dare').hidden = !dare;
    if (dare) { const pays = Sim.darePay(p, S.wave), k = p.dare + ':' + pays; if (shown.dare !== k) { shown.dare = k; $('dare').setAttribute('aria-pressed', p.dare); $('dareSay').textContent = `${p.dare ? 'Dare on' : 'Dare'}: +${pays} oil`; $('dareTip').textContent = p.dare ? 'If none get past you' : `Robots ${Info.pct(CFG.DARE.hp - 1)} tougher`; } }
    Best.watch(S); const old = lesson ? null : Best.ghost(S), mark = old == null ? '' : (old / CFG.CORE * 100).toFixed(1) + '%'; if (shown.ghost !== mark) { shown.ghost = mark; $('ghostA').hidden = !mark; $('ghostA').style.right = mark; }
    S.teams.forEach((t, i) => { const k = i ? 'coreB' : 'coreA'; put(k + 'n', String(t.core)); const wd = t.core / t.max * 100 + '%'; if (shown[k] !== wd) { shown[k] = wd; $(k).style.width = wd; $(k).closest('.core').classList.toggle('low', t.core < t.max * 0.3); } });
    const list = w.u.map(([t, n]) => FOES[t].boss ? (n > 1 ? n + ' × ' : '') + FOES[t].name : `${n} ${FOES[t].name}${n === 1 ? '' : 's'}`).join(', '), inc = p.incoming.length;
    const tw = Sim.twistOf(S); $('info').classList.toggle('twisted', !!tw); put('nextWhen', S.sudden ? 'Sudden death' : b ? 'Next wave' : 'This wave'); put('nextName', S.sudden ? (b ? 'Swarms come next' : 'Endless swarms') : tw ? `${Sim.TWISTS[tw].name}: ${tw === 'colossus' ? 'one giant ' + FOES[w.u[0][0]].name : tw === 'stampede' ? w.u.map(([t, n]) => `${n * Sim.TWISTS.stampede.n} ${FOES[t].name}s`).join(', ') : list}` : list); put('nextTip', tw ? Info.twist[tw].says : S.sudden ? `${b && CFG.EQUALIZE ? 'Both lamps refill. ' : ''}A swarm every ${CFG.INTERVAL} seconds, no revivals. Raiders ${b ? 'join the first one' : 'land at once'}.` : `${w.tip}` + (inc && b ? ` Plus ${inc} ${inc === 1 ? 'raider' : 'raiders'}.` : ''));
    if (shown.pic !== w.u[0][0]) { shown.pic = w.u[0][0]; paint($('nextPic'), shown.pic); }
    const lane = { mine: 0, ally: 1, rival1: 2, rival2: 3 }[view.spot] ?? ME, roof = S.players[lane];
    $('roofShards').hidden = lane === ME;
    const roofKey = `${roof.people}:${lane}:${roof.stats.shards}:${roof.shards.length}`;
    if (lane !== ME && shown.roof !== roofKey) { shown.roof = roofKey; $('roofShards').innerHTML = `<b>${roof.name}'s roof</b> · ${roof.stats.shards || 0} shards earned · unspent: ${roof.shards.length ? badge(roof.shards) : 'none'}<small>${Object.keys(FIGHTERS).filter(k => roof.jobs[k].length).map(k => `${PEOPLES[roof.people].units[k]} (${FIGHTERS[k].job}) ${badge(roof.jobs[k])}`).join(' · ')}</small>`; }
    const key = `${S.wave}:${S.sudden}:${b}:${lane}:${roof.pick}`;
    if (shown.preview !== key) {
      shown.preview = key;
      const e = Sim.waveElement(S, lane); $('advice').innerHTML = (lane === ME ? '' : `<span class="roof-of">${roof.name}'s roof. </span>`) + advice(e, roof); $('wavePreview').hidden = !!S.sudden || S.wave >= S.waves;
      $('wavePreview').innerHTML = WAVES.slice(S.wave, Math.min(S.waves, S.wave + 5)).map((w, i) => { const n = S.wave + i + 1, q = Sim.waveElement(S, lane, n); return S.twists && S.twists[n] ? `<li class="twisted" title="Wave ${n}: ${Sim.TWISTS[S.twists[n]].name}, ${Sim.side(q)}"><b>${n}</b><i class="glyph" style="--element:${sides[Sim.side(q)][1]}"><span aria-hidden="true">${sides[Sim.side(q)][0]}</span></i></li>` : S.offers[n] ? `<li class="boss" title="Wave ${n}: boss"><b>${n}</b>${boxy}<span class="unseen">boss</span></li>` : `<li title="Wave ${n}: ${Sim.side(q)}"><b>${n}</b><i class="glyph" style="--element:${sides[Sim.side(q)][1]}"><span aria-hidden="true">${sides[Sim.side(q)][0]}</span><span class="unseen">${Sim.side(q)}</span></i></li>`; }).join('');
    }

    document.body.classList.toggle('sudden', !!S.sudden);
    if (shown.battle !== !b) { shown.battle = !b; document.body.classList.toggle('battle', !b); layout(); }
    const bonus = Math.floor(S.clock * CFG.EARLY), go = b ? (p.ready ? 'Starting…' : S.sudden ? 'Start swarms' : lesson || bonus < 3 ? 'Start wave' : `Start wave +${bonus}`) : 'In battle'; put('go', go); $('go').classList.toggle('wait', !b || p.ready);
    if (b) most = 0; else most = Math.max(most, mine); const beaten = b || !most ? 0 : 1 - mine / most; if (shown.beaten !== beaten) { shown.beaten = beaten; $('go').style.setProperty('--beaten', beaten); } $('go').disabled = !b || p.ready;
    // Fighters can only be placed between waves, so their cards are dim in battle.
    document.querySelectorAll('#panel [data-cost]').forEach(el => { if (el.dataset.cost) { const poor = p.brass < +el.dataset.cost; el.classList.toggle('poor', poor || (!!el.dataset.f && !b)); if (el.classList.contains('main')) el.disabled = poor || (el.id === 'upB' && !b) || (el.id === 'millB' && S.sudden && !b); if (el.dataset.path) el.disabled = poor || !b; } });
    const sb = $('sellB'); if (sb) sb.disabled = !b;
  }

  /* ---- input on the decks ---- */
  const touches = new Map(); let moved = 0, pinch = 0;
  const cellAt = e => view.cell(e.clientX, e.clientY), unitAt = c => c && S.units.find(u => u.f && u.lane === ME && u.c === c.c && u.r0 === c.r);
  function tapCell(c, at) {
    if (S.phase === 'battle' && at && S.players[ME].flares > 0) { const boss = winding(); if (armed) return throwFlare(at); if (boss && Math.hypot(boss.x - at.x, boss.y - at.y) < 2.2) return throwFlare(boss); }
    if (!c) { last = 0; if (type || picked) { type = picked = null; panel(); } return; }
    const u = unitAt(c);
    if (shardPick) { if (u && S.players[ME].jobs[u.type].length < CFG.SLOTS) { shardJob = u.type; Sound.play('tap'); panel(); } return; } // with a shard in hand, a tap on a fighter picks its job
    if (u) { type = null; picked = picked === u.id ? null : u.id; tab = 'fight'; Sound.play('tap'); panel(); return $('panel').scrollIntoView({ block: 'end' }); }
    if (type) { const made = send({ k: 'build', type, c: c.c, r: c.r }); if (made.ok) { last = made.id; if (S.players[ME].brass < Sim.cost(type, S.players[ME].people)) type = null; hover = null; panel(); if (!hinted) { hinted = true; store.set('springhold-hinted', true); toast('Nice. Tap a fighter to upgrade or sell it, drag it to move it.'); } } }
    else if (picked && S.phase === 'build') shift(picked, c);
    else if (picked) { picked = null; panel(); }
    else if (S.phase === 'build') toast('Pick a fighter below first.');
  }
  // A fighter you hold and drag goes along with your finger, and to the tile you let go over. If someone stands there, the two swap.
  let carry = null;
  function shift(id, c) { if (!send({ k: 'move', id, c: c.c, r: c.r }).ok) return; if (!pref.met.move) { pref.met = { ...pref.met, move: 1 }; store.set(PREF, pref); } hover = null; panel(); }
  const hold_ = e => { const up = e.pointerType === 'mouse' ? 0 : 10, p = view.spotAt(e.clientX, e.clientY - up); carry.on = true; carry.cell = view.cell(e.clientX, e.clientY - up); if (p) { carry.x = p.x; carry.y = p.y; } }; // a touch above the finger; the fighter itself is lifted, so you can see it
  stage.addEventListener('pointerdown', e => { Sound.start(); if (!playing) return; try { stage.setPointerCapture(e.pointerId); } catch (x) { } touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touches.size === 1) { moved = 0; const u = S.phase === 'build' && view.spot === 'mine' && !type && !shardPick && !paused && unitAt(cellAt(e)); carry = u ? { id: u.id } : null; } else { moved = 99; pinch = gap(); carry = null; } });
  const gap = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  stage.addEventListener('pointermove', e => {
    if (!playing) return; const t = touches.get(e.pointerId);
    if (!t) { hover = type && e.pointerType === 'mouse' && view.spot === 'mine' ? cellAt(e) : null; if (hover && unitAt(hover)) hover = null; return; }
    const dx = e.clientX - t.x, dy = e.clientY - t.y; moved += Math.hypot(dx, dy); t.x = e.clientX; t.y = e.clientY; if (carry) { if (moved > 9) hold_(e); return; }
    if (touches.size === 2) { const g = gap(); if (pinch > 0 && g > 0) view.zoom(pinch / g); pinch = g; view.drag(dx / 2, dy / 2); } else if (moved > 9) view.drag(dx, dy);
  });
  const lift = e => { const t = touches.get(e.pointerId), had = carry; touches.delete(e.pointerId); carry = null; if (had && had.on) { if (e.type === 'pointerup' && had.cell && S.phase === 'build') shift(had.id, had.cell); return; } if (t && !touches.size && moved <= 9 && e.type === 'pointerup' && playing && $('paused').hidden && $('guide').hidden && S.phase !== 'over') { if (view.spot === 'mine') tapCell(cellAt(e), view.spotAt(e.clientX, e.clientY)); } };
  stage.addEventListener('pointerup', lift); stage.addEventListener('pointercancel', lift);
  stage.addEventListener('wheel', e => { if (!playing) return; e.preventDefault(); view.zoom(Math.exp(e.deltaY * 0.0012)); }, { passive: false });
  for (const g of ['gesturestart', 'dblclick']) document.addEventListener(g, e => e.preventDefault());
  $('reel').onclick = e => { if (reel && (e.target.closest('#reelSkip') || reel.t > reel.p.from + 0.7)) end(); }; // a tap anywhere skips, but not one still meant for the button before it
  addEventListener('keydown', e => {
    if (reel) { if (['Escape', ' ', 'Enter', 'Tab'].includes(e.key)) e.preventDefault(); if (!e.repeat && ['Escape', ' ', 'Enter'].includes(e.key)) end(); return; }
    if (e.key === 'Escape' && !$('guide').hidden) return closeGuide();
    if (!playing || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key, onBtn = e.target.closest && e.target.closest('button');
    if (!$('guide').hidden) return;
    if (k === 'Escape') { if (paused) return pause(false); if (type || picked) { type = picked = null; return panel(); } return pause(true); }
    if (paused) return;
    if (k >= '1' && k <= '6') { tab = 'fight'; type = null; return choose(Object.keys(FIGHTERS)[k - 1]); }
    if (k === 'p' || (k === ' ' && !onBtn)) { e.preventDefault(); return pause(true); }
    if (k === 'f' && !$('flare').hidden) return $('flare').click();
    if (k === 'u' && picked) { const b = $('upB'); if (b && !b.disabled) b.click(); else if ($('pathChoices')) $('pathChoices').querySelector('button').focus(); return; }
    if (/^Arrow/.test(k) && !onBtn || /^Arrow/.test(k) && type) { e.preventDefault(); const c = cursor || { c: 2, r: 1 }; cursor = !cursor ? c : { c: Math.max(0, Math.min(5, c.c + (k === 'ArrowRight') - (k === 'ArrowLeft'))), r: Math.max(0, Math.min(6, c.r + (k === 'ArrowDown') - (k === 'ArrowUp'))) }; hover = cursor; return; }
    if (k === 'Enter' && cursor && !onBtn) { e.preventDefault(); return tapCell(cursor); }
  });

  /* ---- buttons ---- */
  $('tabs').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; Sound.play('tap'); tab = b.dataset.t; last = 0; type = picked = wonShard = shardPick = shardJob = null; panel(); $('dockBody').scrollTop = 0; };
  $('go').onclick = () => { if (lesson && !lesson.at.go) return toast('Finish this step first. The wave waits.'); if (!S.units.some(u => u.f && u.lane === ME)) return toast('Place a fighter first, or your lamp takes the whole wave.', 'bad'); send({ k: 'ready' }); last = 0; type = picked = null; panel(); };
  $('views').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { Sound.play('tap'); look(b.dataset.v); } };
  // Sound is on unless the player turned it off. Browsers keep a page silent until the first press; the loading screen ends on one, and any other press wakes it too.
  const hear = () => { $('hear').setAttribute('aria-pressed', pref.sound); $('hear').querySelector('span').textContent = pref.sound ? 'Sound on' : 'Sound off'; };
  for (const t of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) addEventListener(t, () => { if (!Sound.awake) Sound.start(); }, true);
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button')) Sound.click(); }, true);
  $('hear').onpointerdown = $('hear').onkeydown = () => { $('hear').dataset.was = Sound.awake ? 1 : ''; };
  $('hear').onclick = () => { if (!pref.sound || $('hear').dataset.was !== '' || document.body.classList.contains('loading')) pref.sound = !pref.sound; $('hear').dataset.was = 1; prefs(); Sound.start(); if (pref.sound) Sound.play('tap'); hear(); };
  $('sound').onclick = () => { pref.sound = !pref.sound; prefs(); Sound.start(); Sound.play('tap'); };
  $('help').onclick = () => pause(true);
  function prefs() { store.set(PREF, pref); Sound.on = pref.sound; hear(); $('sound').setAttribute('aria-pressed', pref.sound); $('sound').setAttribute('aria-label', pref.sound ? 'Sound on' : 'Sound off');
    const K = PEOPLES[pref.people] || PEOPLES[pref.people = 'kiln']; document.querySelectorAll('#kin button').forEach(b => b.setAttribute('aria-checked', b.dataset.k === pref.people)); $('kinSay').innerHTML = `<b>${K.name}.</b> ${Info.gift(pref.people)[0]} <span class="flaw">${Info.gift(pref.people)[1]}</span>`; }
  $('kin').innerHTML = Object.entries(PEOPLES).map(([k, v]) => btn(`role="radio" data-k="${k}"`, `${pic(k + '_' + { kiln: 'breaker', glass: 'gun', night: 'burst', due: 'mender' }[k], 176)}${v.kin}`)).join('');
  $('kin').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; Sound.start(); Sound.play('tap'); pref.people = b.dataset.k; prefs(); home(); Sound.speak(pref.people); };

  function pause(v) {
    if (!playing || S.phase === 'over' || !$('over').hidden) return; paused = v; $('paused').hidden = !v; if (!v) { stage.focus && document.activeElement && document.activeElement.blur(); return; }
    $('pauseCard').innerHTML = `<h2>How to play</h2><p>${net && !net.waits ? 'The match goes on while you read.' : 'The match waits while you read.'}</p><ul>
      <li><b>Your people:</b> ${PEOPLES[S.players[ME].people].name}, ${PEOPLES[S.players[ME].people].kin.toLowerCase()}. ${Info.edge(S.players[ME].people)}</li>
      <li><b>Front to back:</b> ${unit('guard')} near the gate, ${unit('blade')} and ${unit('breaker')} behind, then ${unit('gun')}, ${unit('burst')} and ${unit('mender')}.</li>
      <li><b>Paths:</b> special fighters choose one permanent path at level 3, included in the upgrade price.</li>
      <li><b>Holding ground:</b> melee fighters notice robots within ${Info.fighter('guard', S.players[ME].people, 1).aggro} of their tile, the wide ring on the board. The small ring is how far they can hit.</li>
      <li><b>Flare:</b> one a wave. It stuns robots for ${CFG.FLARE.stun} seconds and stops a boss's move. Press it while the mark is gold, and the boss takes ${Info.pct(CFG.FLARE.more)} more damage. A team ${CFG.FLARE.behind} or more behind gets two.</li>
      <li><b>Dare:</b> robots on your own roof get ${Info.pct(CFG.DARE.hp - 1)} more health and ${Info.pct(CFG.DARE.dmg - 1)} more damage. If none get past you, it pays oil, and more for each one in a row.</li>
      <li><b>Mixes:</b> ${Object.values(Info.react).join('. ')}.</li>
      <li><b>Flyers:</b> ${Info.cantFly(S.players[ME].people)} can't reach them.</li>
      <li><b>Plate:</b> it takes the same amount off every hit, so a few heavy hits beat many small ones.</li>
      <li><b>Neighbors:</b> fighters side by side attack ${Info.pct(CFG.MESH * (PEOPLES[S.players[ME].people].crew || 1))} faster for each ${PEOPLES[S.players[ME].people].crew ? 'living neighbor' : 'neighbor at wave start'}.</li>
      <li><b>Moving a fighter:</b> between waves, drag it to another tile, or tap it and then a free tile. It's free, and onto another fighter the two swap.</li>
      <li><b>Oil:</b> pumps and raids both raise every later wave's pay. A raid adds ${Info.pct(CFG.TRADE)} of its price for good, and hits a rival.</li>
      <li><b>Selling:</b> full price in the wave you bought it, ${Info.pct(CFG.SELL)} later.</li>
      <li><b>Winning:</b> the first lamp to go out loses. After wave ${S.waves} comes one last build, then swarms for up to ${CFG.LIMIT / 60} minutes. At the limit the brighter lamp wins. Ties use fewer sudden-death leaks, then match kills and oil earned. Equal scores draw.</li>
      <li><b>Looking around:</b> drag to look, pinch or scroll to zoom.</li></ul>
      <div class="acts">${btn('class="big" id="goOn"', 'Keep playing')}${btn('class="plain" id="units"', 'Unit details')}${btn('class="plain" id="soundRow"', 'Sound: ' + (pref.sound ? 'on' : 'off'))}${lesson ? '' : btn('class="plain" id="scenesRow"', 'Boss scenes: ' + (pref.scenes ? 'on' : 'off'))}${btn('class="plain" id="quit"', net ? 'Leave the match' : 'Leave the tutorial')}</div>`; $('soundRow').onclick = () => { $('sound').onclick(); $('soundRow').textContent = 'Sound: ' + (pref.sound ? 'on' : 'off'); }; if ($('scenesRow')) $('scenesRow').onclick = () => { pref.scenes = !pref.scenes; store.set(PREF, pref); $('scenesRow').textContent = 'Boss scenes: ' + (pref.scenes ? 'on' : 'off'); }; $('units').onclick = () => guide('fight', 'guard', S.players[ME].people);
    $('goOn').onclick = () => pause(false); $('quit').onclick = () => net ? net.quit() : home(); $('goOn').focus();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { end(); if (lesson && $('over').hidden) pause(true); Sound.hush(true); } else Sound.hush(false); });

  /* ---- start, end ---- */
  function begin(state, line) {
    end(); net = line || null; if (net) { leaveLesson(); if (!pref.played) { pref.played = true; store.set(PREF, pref); } } S = state; armed = false; view.lead = net ? 0.3 : 0; if (!demo || playing || net) Best.start(S); wonShard = null; $('dockBody').scrollTop = 0; last = 0; $('guide').hidden = true; demo = false; playing = true; paused = false; acc = 0; shardPick = shardJob = null; type = picked = hover = cursor = null; tab = 'fight'; target = 2; shown = {}; view.look.clear(); view.world.dress(S.players.map(p => p.people)); view.ghosts = []; view.beams = []; view.waves = []; closed = false; $('banner').hidden = true; document.body.classList.remove('driven', 'ending');
    $('menu').hidden = true; $('over').hidden = true; $('paused').hidden = true; document.body.classList.remove('menu'); $('toasts').textContent = '';
    Sound.start(); Sound.tense = S.phase === 'battle'; Sound.menu = false; label(); remeasure(); layout(); look('mine'); prefs();
  }
  function home() {
    end(); net = null; leaveLesson(); paused = false; $('paused').hidden = $('guide').hidden = true; playing = false; demo = true; Sound.menu = true; S = Sim.solo(crypto.getRandomValues(new Int32Array(1))[0], 'normal', pref.people); S.players[0].ai = 'normal'; view.look.clear(); view.world.dress(S.players.map(p => p.people)); document.body.classList.add('menu'); $('over').hidden = true; $('menu').hidden = false; $('parts').hidden = $('salvage').hidden = $('banner').hidden = true; $('over-b').hidden = $('combo').hidden = true; document.body.classList.remove('picking', 'driven', 'ending'); Sound.tense = 0;
    const first = !pref.taught && !pref.played, learn = $('learn'), play = $('play');
    if (first && learn.nextElementSibling !== play) play.before(learn);
    if (!first && learn.previousElementSibling !== $('friends')) $('friends').after(learn);
    for (const [button, primary] of [[learn, first], [play, !first]]) { button.classList.toggle('big', primary); button.classList.toggle('plain', !primary); }
    $('menuSay').innerHTML = (store.get('springhold-match') ? 'Matches are online now, so a saved solo match can\'t go on. ' : '') + `Matches take about 20 minutes, and computer players fill empty seats.${first ? ' <b>New here?</b> The tutorial takes about three minutes.' : ''}`;
    layout();
  }
  function finish() { // the match went on behind an open sheet
    if (net && playing && S.result) net.over($('over'), () => { paused = false; $('paused').hidden = $('guide').hidden = true; $('over').hidden = false; look('core'); });
  }

  /* ---- the tutorial: the first two waves of a match with computer players, one step at a time. It runs here, without the server. ---- */
  const mine = () => S.units.filter(u => u.f && u.lane === ME), me = () => S.players[ME], has = type => mine().some(u => u.type === type), fee = type => Sim.cost(type, me().people);
  // say: what to do. done: when it is done. oil: what it costs, so nobody gets stuck without. go: Start wave is open. A step's name also marks what to press (hud.css).
  const LESSON = [
    { name: 'guard', say: () => 'Robots come through the gate, at the top. Pick a Guard below, then tap a glowing tile in the front row.', oil: () => fee('guard'), done: () => has('guard') },
    { name: 'gun', say: () => 'Now place a Gunner. It shoots from far, so put it a few rows behind.', oil: () => fee('gun'), done: () => has('gun') },
    { name: 'go', go: true, say: () => 'Press Start wave. Your fighters battle by themselves.', done: () => S.phase === 'battle' || S.wave > 1 },
    { name: 'fight', say: () => 'Robots that get past your roof drain your lamp. You have one flare a wave: press Flare, then your roof, to stun a group.', done: () => S.wave > 1 && S.phase === 'build' },
    { name: 'mill', say: () => `Each wave pays you oil. Open Pumps and build one: it adds ${CFG.MILL_GAIN} oil to every pay from now on.`, oil: () => Sim.millCost(me()), done: () => me().mills > 0 },
    { name: 'up', say: () => 'Tap a fighter on your roof and upgrade it. At level 3 it learns a skill.', oil: () => mine().length ? Math.min(...mine().map(Sim.upCost)) : fee('guard'), done: () => mine().some(u => u.lvl > 1), start: () => { type = picked = null; tab = 'fight'; panel(); } },
    { name: 'raid', say: () => "Open Raiders and send one. It joins a rival's next wave.", oil: () => Sim.raidCost('rat', S.wave), done: () => me().stats.raids > 0 },
    { name: 'shard', say: () => 'Every fifth wave is a boss. Beat it on your roof to win a sun shard. Here is one to try, under Fighters: tap it, pick a job, then bind it.', done: () => !me().shards.length, start: () => { me().shards.push('Water'); type = picked = shardPick = null; tab = 'fight'; panel(); } },
    { name: 'go', go: true, say: () => 'Start the second wave, and see your roof hold it.', done: () => S.phase === 'battle' },
    { name: 'watch', say: () => `Every wave has a side: ${Sim.SIDES[0]} beats ${Sim.SIDES[1]}, ${Sim.SIDES[1]} beats ${Sim.SIDES[2]}, ${Sim.SIDES[2]} beats ${Sim.SIDES[0]}. An up arrow over a fighter means it beats this wave. A down arrow means it is weak.`, done: () => S.wave > 2 && S.phase === 'build' }
  ];
  function learn() {
    lesson = { n: -1, at: null }; document.body.classList.add('lesson'); $('coach').hidden = false; begin(Sim.solo(7, 'easy', pref.people, CFG.QUICK)); next();
  }
  function next() {
    const at = lesson.at = LESSON[++lesson.n]; if (!at) return learned();
    document.body.dataset.step = at.name; $('coachAt').textContent = `Tutorial, ${lesson.n + 1} of ${LESSON.length}`; $('coachSay').textContent = at.say(); if (at.start) at.start(); layout();
  }
  function teach() {
    if (!lesson.at) return; if (S.phase === 'build' && !me().ready) S.clock = CFG.FIRST_BUILD; // no hurry here
    if (lesson.at.done()) return next(); const need = lesson.at.oil ? lesson.at.oil() : 0; if (S.phase === 'build' && me().brass < need) me().brass = need;
  }
  function learned() {
    pref.taught = true; store.set(PREF, pref); paused = true; $('coach').hidden = true; type = picked = null; Sound.tense = 0; Sound.play('win'); look('core');
    $('over').innerHTML = `<h2>You're ready</h2><p>A real match works the same way, with ${CFG.QUICK} or ${WAVES.length} waves and people on the other roofs.</p><ul><li><b>Time:</b> you get about half a minute to build between waves.</li><li><b>Bosses:</b> you choose their element, and so the shard you can win.</li><li><b>Winning:</b> the first lamp to go out loses. If both last, sudden death decides.</li></ul><div class="acts">${btn('class="big" id="nowPlay"', 'Play online')}${btn('class="plain" id="toMenu"', 'Main menu')}</div>`;
    $('over').hidden = false; $('nowPlay').onclick = () => { home(); $('play').click(); }; $('toMenu').onclick = home; $('nowPlay').focus();
  }
  function leaveLesson() { lesson = null; $('coach').hidden = true; document.body.classList.remove('lesson'); delete document.body.dataset.step; }
  $('learn').onclick = () => { Sound.play('tap'); learn(); }; $('coachX').onclick = () => { Sound.play('tap'); home(); };

  /* ---- the loop ---- */
  let slow = 0, hudT = 0;
  function frame(now) {
    requestAnimationFrame(frame); tick(Math.min(0.1, (now - lastT) / 1000 || 0.016));
    const ms = now - lastT; lastT = now; if (ms < 200 && !reel) govern(ms);
  }
  // If the device falls behind, drop the resolution, then depth of field, reflections, ambient occlusion, fog and shadows, one at a time.
  // If none of that made it faster, the drawing was not what held it up, so everything comes back.
  let pace = 16, from = null;
  function govern(ms) {
    pace += (ms - pace) * 0.04; slow = Math.max(0, slow + (ms > 26 ? 1 : -0.6)); if (from === 'done' || slow <= 70) return; slow = 25;
    const dpr = view.dpr; if (!from) from = { pace, dprCap, level: view.level };
    if (dpr > 1) { dprCap = Math.max(1, dpr - 0.375); layout(); } else if (view.level) view.detail(view.level - 1);
    else { if (pace > from.pace * 0.88) { dprCap = from.dprCap; view.detail(from.level); layout(); } from = 'done'; }
  }
  function tick(dt) {
    if (reel && !reel.live && roll(dt)) return; // from the guide, with no match to keep going
    if (hold > 0 && net && net.waits) { hold -= dt; dt *= 0.06; }
    if (net) { S = net.run(dt); acc = net.alpha * CFG.DT; if (S.events.length) drain(); }
    else if (!paused && !(reel && !reel.live)) {
      acc += dt; let n = 0;
      while (acc >= CFG.DT && n++ < 9 && !(reel && !reel.live)) { acc -= CFG.DT; Sim.step(S, AI.drive); if (S.events.length) drain(); }
      if (acc > CFG.DT) acc = 0;
      if (lesson) teach(); else if (demo && S.phase === 'over') home();
    }
    cue(); if (playing && (hudT += dt) > 0.15) { hudT = 0; refresh(); }
    if (reel && reel.live && roll(dt)) return;
    let ui = { title: !playing, still };
    if (playing && S.phase === 'build') {
      ui.picked = carry && carry.on ? carry.id : picked || (tab === 'fight' && !type && last) || null; if (carry && carry.on) ui.carry = carry;
      if (!type && (ui.carry || picked)) { ui.free = []; for (let c = 0; c < CFG.COLS; c++) for (let r = 0; r < CFG.ROWS; r++) if (!unitAt({ c, r })) ui.free.push({ c, r }); }
      if (type) { const used = new Set(S.units.filter(u => u.f && u.lane === ME).map(u => u.c + ',' + u.r0)); ui.free = []; for (let c = 0; c < CFG.COLS; c++) for (let r = 0; r < CFG.ROWS; r++) if (!used.has(c + ',' + r)) ui.free.push({ c, r }); 
        // Show the reach before buying (on a good free tile for the job, or under the pointer) and right after placing.
        const placed = !hover && last && S.units.find(u => u.id === last && u.type === type), row = { front: 0, strike: 1, back: 3 }[FIGHTERS[type].role];
        const at = hover || (!placed && [row, 1, 2, 3, 4, 5, 6, 0].flatMap(r => [2, 3, 1, 4, 0, 5].map(c => ({ c, r }))).find(q => !used.has(q.c + ',' + q.r)));
        if (placed) ui.picked = last; else if (at) ui.ghost = { type, cell: at }; }
    }
    view.draw(S, paused && !net ? 0 : dt, acc / CFG.DT, ui);
  }
  paintAll($('menu')); prefs(); $('learn').disabled = false; $('play').textContent = 'Play online'; home(); // js/online.js opens the other two
  requestAnimationFrame(t => { lastT = t; requestAnimationFrame(frame); });
  if (ready) ready({ sound: pref.sound }); // the loading screen can finish
  window.Lampblack = { fusions, get S() { return S; }, get playing() { return playing; }, home, toast, panel, refresh, pref, pic, paintAll, label, renamed(from, to) { if (last === from) last = to; if (picked === from) picked = to; if (view.look.has(from)) { view.look.set(to, view.look.get(from)); view.look.delete(from); } }, view, tick, begin, send, pause, look, govern, watch, learn, get lesson() { return lesson; }, get reel() { return reel; } }; // handy in the console and in tests
};
