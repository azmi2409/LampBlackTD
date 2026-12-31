/* A test page for new rules: matches against computer players that run in the page, with no server and no account.
   tests/trial/build.js puts it in the place of js/online.js, in a copy of the game. The game itself never loads it. */
(start => {
  'use strict';
  window.startLampblack = ready => { start(ready); trial(); };
  function trial() {
  const $ = id => document.getElementById(id), G = window.Lampblack, KEY = 'lampblack-trial', btn = (a, t) => `<button ${a}>${t}</button>`;
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }, keep = v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { } };
  let mode = read().mode || 'normal', how = 'new';
  const acts = document.querySelector('#menu .acts'), mine = document.createElement('div'); acts.style.display = 'none'; $('menuSay').style.display = 'none';
  mine.innerHTML = `<p class="rule" id="trialSay"><b>Test version.</b> New: every people has a champion. Call yours with the round portrait. It grows by fighting, and in a fight you aim its skill yourself: pull from the portrait to a spot on your roof. Computer players fill the other seats, and nothing here counts.</p>
    <div class="seg" role="group" aria-label="How hard the rivals play">${Object.entries(Sim.MODES).map(([k, m]) => btn(`data-mode="${k}"`, m.name)).join('')}</div>
    ${btn('id="foundB" aria-haspopup="dialog"', '')}
    <div class="acts" id="trialActs">${btn('class="big" id="fromStart"', 'Play from wave 1')}${btn('class="plain" id="jumpIn"', 'Jump in at wave 7')}</div>`;
  acts.after(mine); mine.id = 'trial';
  const modes = () => mine.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode)); modes();
  mine.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { mode = b.dataset.mode; keep({ ...read(), mode }); modes(); });

  function play(S) {
    let acc = 0; S.events = [];
    const line = {
      waits: true, send: c => Sim.command(S, 0, c), get view() { return S; }, get alpha() { return acc / Sim.CFG.DT; },
      run(dt) {
        const still = !$('paused').hidden || !$('guide').hidden; if (still) return S;
        acc += dt; let n = 0; while (acc >= Sim.CFG.DT && n++ < 9) { acc -= Sim.CFG.DT; Sim.step(S, AI.drive); } if (acc > Sim.CFG.DT) acc = 0; return S;
      },
      quit: () => G.home(),
      over(sheet, reveal) {
        const w = S.result.win, own = S.units.filter(u => u.f && u.lane === 0 && !u.helper).flatMap(u => u.items); Sound.tense = 0; if (w >= 0) Sound.play(w === 0 ? 'win' : 'lose');
        sheet.innerHTML = `<h2>${w === 0 ? 'Your lamp still burns' : w < 0 ? 'A draw' : 'The rivals win'}</h2>${Best.card(S, '')}<p class="rule"><b>Your items:</b> ${own.map(k => Sim.itemOf(k).name).join(', ') || 'none'}. Pairs found so far: ${Object.keys(G.pref.pairs || {}).length} of ${Object.keys(Sim.FUSED).length}.</p><div class="acts">${btn('class="big" id="againB"', 'Play again')}${btn('class="plain" id="toMenu"', 'Main menu')}</div>`;
        reveal(); $('againB').onclick = () => { $('over').hidden = true; how === 'jump' ? jump() : fresh(); }; $('toMenu').onclick = () => G.home();
      }
    };
    G.begin(S, line); G.view.lead = 0;
  }
  const seed = () => crypto.getRandomValues(new Int32Array(1))[0];
  function fresh() { how = 'new'; play(Sim.solo(seed(), mode, G.pref.people, Sim.CFG.QUICK)); }
  // A match that computer players have carried to wave 7, handed over between two waves. Which one differs every time.
  let last = -1;
  async function jump() {
    how = 'jump'; const b = $('jumpIn'); b.disabled = true;
    try {
      const all = await (await fetch('js/jump.json')).json(), list = all[G.pref.people]; let i; do i = Math.random() * list.length | 0; while (list.length > 1 && i === last); last = i;
      const S = JSON.parse(JSON.stringify(list[i])), m = Sim.MODES[mode], q = m.quick || {};
      S.players.forEach(p => { const quick = Sim.PEOPLES[p.people].quick || 1; p.ai = p.id === 0 ? null : p.id === 1 ? 'normal' : m.foe; p.boost = (p.id === 0 ? q.you || m.you || 1 : p.id === 1 ? 1 : q.boost || m.boost) * quick; });
      S.clock = 45; play(S);
    } catch (e) { console.error(e); G.toast('That start did not load. Try from wave 1.', 'bad'); }
    b.disabled = false;
  }
  // The list of pairs, with gaps for the ones still to find.
  const count = () => { $('foundB').textContent = `Pairs found: ${Object.keys(G.pref.pairs || {}).length} of ${Object.keys(Sim.FUSED).length}`; }; count();
  $('foundB').onclick = () => { Sound.play('tap'); $('paused').hidden = false; $('pauseCard').innerHTML = `${G.pairs()}<div class="acts">${btn('class="big" id="foundX"', 'Close')}</div>`; $('foundX').onclick = () => { $('paused').hidden = true; }; };
  new MutationObserver(() => { if (!$('menu').hidden) count(); }).observe($('menu'), { attributes: true });
  $('fromStart').onclick = () => { Sound.play('tap'); fresh(); }; $('jumpIn').onclick = () => { Sound.play('tap'); jump(); };
  }
})(window.startLampblack);
