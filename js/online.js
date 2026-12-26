/* Lampblack online: the screens. A room with a code, who sits where, and the match once it starts.
   net.js holds the connection, match.js the shared match, game.js plays it like any other. */
(() => {
  'use strict';
  // The match server's address. While it is empty, the game has no online button. On your own computer or network it is the server you run there (see server/README.md).
  const HOME = '';
  const own = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname), URL_ = HOME || (own ? `ws://${location.hostname}:8123/ws` : '');
  const start = window.startLampblack; if (!URL_ || !start) return;
  window.startLampblack = ready => { start(state => { if (ready) ready(state); setTimeout(open, 0); }); };

  const $ = id => document.getElementById(id), KEEP = 'lampblack-seat', NAME = 'lampblack-name', KIN = Sim.PEOPLES;
  const get = (k, at = 'localStorage') => { try { return JSON.parse(window[at].getItem(k)); } catch (e) { return null; } }, set = (k, v, at = 'localStorage') => { try { v == null ? window[at].removeItem(k) : window[at].setItem(k, JSON.stringify(v)); } catch (e) { } }, TAB = 'sessionStorage'; // the seat belongs to this tab: it outlives a reload, and a second tab is a second player
  const WHY = { gone: 'No room has that code. Check it with your friend.', ended: 'That match is over, or its room has closed.', full: 'That room is full.', started: 'That match has already started.', version: 'The game has been updated. Reload the page, then try again.', busy: 'The server is full right now. Try again in a few minutes.', away: 'The match server isn\'t answering. Try again in a moment.', elsewhere: 'This match is open in another tab.' };
  const letters = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5), link = id => location.origin + location.pathname + '?room=' + id;
  let G, net, box, note = '', busy = false, code = '';

  function open() {
    G = window.Lampblack; box = $('online');
    net = new Net(URL_, { get: () => get(KEEP, TAB), set: v => set(KEEP, v, TAB) }, {
      card: c => { busy = false; if (c.on) return; note = ''; if (!playing()) show(); },
      begin: play, end: how => { if (how === 'split') G.toast('The browsers worked out different matches, so this one was stopped.', 'bad'); if (playing()) ended = how; },
      no: why => { busy = false; note = WHY[why] || WHY.away; if (playing()) { G.home(); } show(); },
      lost: () => { if (playing()) strip(); else if (net.card) show(); }, back: () => { if (playing()) strip(); else if (net.card) show(); },
      refused: why => G.toast(why, 'bad'), renamed: G.renamed
    });
    $('friends').hidden = false; $('friends').onclick = () => { Sound.play('tap'); note = ''; show(); };
    box.onclick = press; box.onsubmit = e => { e.preventDefault(); if (e.target.id === 'joinForm') join(); };
    box.oninput = e => { if (e.target.id === 'roomCode') { const v = letters(e.target.value); if (v !== e.target.value) e.target.value = v; code = v; $('joinB').disabled = v.length < 5 || busy; } if (e.target.id === 'myName') set(NAME, e.target.value.slice(0, 14)); };
    setInterval(strip, 500);
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); else net.check(); });
    const asked = letters(new URLSearchParams(location.search).get('room') || ''), kept = get(KEEP, TAB);
    if (net.resume()) { busy = true; if (kept.match || !asked || asked === kept.room) { note = 'Back to your room…'; show(); return; } net.leave(); busy = false; }
    if (asked.length === 5) { code = asked; show(); }
  }
  let ended = null, line = null; const playing = () => !!line;

  /* ---- the room ---- */
  const btn = (attrs, html) => `<button ${attrs}>${html}</button>`, me = () => ({ name: Match.plain(get(NAME)), people: G.pref.people });
  function show() {
    $('menu').hidden = true; box.hidden = false; const c = net.card, focus = document.activeElement && box.contains(document.activeElement) && document.activeElement.id;
    if (c && c.on) box.innerHTML = `<h2>Almost there</h2><p>The others are still watching the end. The room opens when everyone is done.</p><div class="acts">${btn('id="outB" class="plain"', 'Leave')}</div>`;
    else if (!c) box.innerHTML = `<h2>Play with friends</h2>
      ${note ? `<p class="note" role="status">${note}</p>` : ''}
      <label>Your name<input id="myName" maxlength="14" autocomplete="nickname" placeholder="Player" value="${(get(NAME) || '').replace(/[&<>"]/g, '')}"></label>
      ${btn(`id="makeB" class="big" ${busy ? 'disabled' : ''}`, busy ? 'One moment…' : 'Open a room')}
      <form id="joinForm"><label>Or join with a code<input id="roomCode" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE" value="${code}"></label>${btn(`id="joinB" type="submit" ${code.length < 5 || busy ? 'disabled' : ''}`, 'Join')}</form>
      <p class="rule">Two to four people share a match, and computer players take the empty seats. You play as ${KIN[G.pref.people].name}, and you can change that in the room.</p>
      <div class="acts">${btn('id="closeB" class="plain"', 'Main menu')}</div>`;
    else {
      const host = c.host === c.you, here = c.seats.filter(s => s.here).length, seat = i => { const s = c.seats[i], own = i === c.you;
        return s.on ? `<li class="${own ? 'own' : ''}${s.here ? '' : ' off'}"><canvas width="88" height="88" data-pic="${face(s.people)}"></canvas><span><b>${Match.plain(s.name)}</b><small>${s.here ? `${(KIN[s.people] || KIN.night).kin}${own ? ', you' : i === c.host ? ', host' : ''}` : 'Reconnecting…'}</small></span></li>`
          : `<li class="free">${btn(`data-sit="${i}"`, `<b>Sit here</b><small>Or a computer player</small>`)}</li>`; };
      const side = (t, name) => `<section><h3>${name}</h3><ul>${seat(t * 2)}${seat(t * 2 + 1)}</ul></section>`, mine = c.you >> 1;
      box.innerHTML = `<div class="code"><div><small>Room code</small><strong id="roomId">${c.id}</strong></div>${btn('id="shareB"', navigator.share ? 'Send link' : 'Copy link')}</div>
        ${note || net.waiting ? `<p class="note" role="status">${net.waiting ? 'Reconnecting…' : note}</p>` : ''}
        <div class="sides">${side(mine, 'Your side')}${side(1 - mine, 'Rivals')}</div>
        <div id="roomKin" role="radiogroup" aria-label="Your people">${Object.entries(KIN).map(([k, v]) => btn(`role="radio" data-kin="${k}" aria-checked="${c.seats[c.you].people === k}"`, v.kin)).join('')}</div>
        <div id="roomLen" role="radiogroup" aria-label="Match length">${[[15, 'Quick', '17–20 minutes'], [25, 'Full', '30 minutes']].map(([n, t, m]) => btn(`role="radio" data-len="${n}" aria-checked="${c.waves === n}" ${host ? '' : 'disabled'}`, `${t} · ${n} waves<small>About ${m}</small>`)).join('')}</div>
        <div class="acts">${btn(`id="goB" class="big" ${host && here > 1 ? '' : 'disabled'}`, here < 2 ? 'Waiting for a friend…' : host ? 'Start match' : `Waiting for ${Match.plain(c.seats[c.host] ? c.seats[c.host].name : '')} to start`)}${btn('id="outB" class="plain"', 'Leave')}</div>`;
      G.paintAll(box);
    }
    if (focus && $(focus) && !$(focus).disabled) { $(focus).focus(); if ($(focus).setSelectionRange) $(focus).setSelectionRange(99, 99); }
  }
  const face = k => { const p = KIN[k] ? k : 'night'; return p + '_' + { kiln: 'breaker', glass: 'gun', night: 'burst', due: 'mender' }[p]; };
  function hide() { box.hidden = true; $('menu').hidden = false; note = ''; }
  function join() { const v = letters($('roomCode').value); if (v.length < 5 || busy) return; busy = true; note = ''; code = v; net.join(v, me()); show(); }
  function press(e) {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset; Sound.play('tap');
    if (b.id === 'makeB') { busy = true; note = ''; net.make({ ...me(), n: G.pref.waves }); show(); }
    else if (b.id === 'closeB') { if (busy) net.leave(); busy = false; hide(); }
    else if (b.id === 'outB') { net.leave(); hide(); }
    else if (b.id === 'goB') net.say({ k: 'go' });
    else if (b.id === 'shareB') share();
    else if (d.sit) net.say({ k: 'sit', p: +d.sit });
    else if (d.len) net.say({ k: 'len', n: +d.len });
    else if (d.kin) { G.pref.people = d.kin; net.say({ k: 'kin', people: d.kin }); }
  }
  async function share() {
    const url = link(net.card.id);
    if (navigator.share) { try { await navigator.share({ title: 'Lampblack', text: `Play Lampblack with me. Room code ${net.card.id}.`, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); note = 'Link copied.'; } catch (e) { note = `Send your friend the code, or this link: ${url}`; } show();
  }

  /* ---- the match ---- */
  function play(m) {
    ended = null; box.hidden = true; let was = null;
    line = {
      send: c => net.send(c), get view() { return m.look(); }, get alpha() { return m.alpha; },
      run(dt) { const f = m.fast; m.advance(dt); if (f && !m.fast) setTimeout(() => { if (playing() && G.playing) { Sound.tense = m.S.phase === 'battle'; G.panel(); } }, 0); if (m.S.phase === 'over' && was !== 'over') { was = 'over'; const w = m.S.result.win; if (!m.events.some(e => e.e === 'over')) m.events.push({ e: 'over', win: w < 0 ? w : w ^ m.seat >> 1 }); m.stale = true; } return m.look(); },
      quit() { net.leave(); stop(); hide(); },
      over(sheet, reveal) { // the same result table, with the way back to the room
        const V = m.look(), r = V.result, [a, b] = V.teams, by = { core: `Lamp health decided the match. Yours: ${a.core}; rivals: ${b.core}.`, leaks: 'Lamp health tied. Fewer leaks decided the match.', kills: 'Lamp health and leaks tied. More kills decided the match.', earned: 'Lamp health, leaks, and kills tied. More oil earned decided the match.', draw: 'Both teams finished equal on lamp health, leaks, kills, and oil earned.' };
        Sound.tense = 0; if (r.win >= 0) Sound.play(r.win === 0 ? 'win' : 'lose');
        sheet.innerHTML = `<h2>${r.win === 0 ? 'Your team wins' : r.win === 1 ? 'The rivals win' : 'A draw'}</h2><p>${by[r.by]}</p><table><thead><tr><th>Player</th><th>Beaten</th><th>Let through</th><th>Raiders</th><th>Plunder</th></tr></thead><tbody>${V.players.map(p => `<tr><td class="${p.team ? 'them' : 'us'}">${p.name}, ${KIN[p.people].kin.toLowerCase()}</td><td>${p.stats.kills}</td><td>${p.stats.leaks}</td><td>${p.stats.raids}</td><td>${p.stats.plunder}</td></tr>`).join('')}</tbody></table><div class="acts">${btn('class="big" id="toRoom"', 'Back to the room')}${btn('class="plain" id="toMenu"', 'Main menu')}</div>`;
        reveal(); $('toRoom').onclick = () => { stop(); show(); }; $('toMenu').onclick = () => { net.leave(); stop(); hide(); };
      }
    };
    G.begin(m.look(), line); strip();
  }
  function stop() { line = null; strip(); G.home(); if (net.card && !net.card.on) $('menu').hidden = true; }
  // One line under the lamps when something about the connection matters.
  function strip() {
    const el = $('wire'), m = net && net.match; let say = '';
    if (playing() && G.playing && m && m.S.phase !== 'over') {
      const off = m.start.seats.map((s, i) => s.on && i !== m.seat && !net.here[i] && !m.S.players[i].ai ? Match.plain(s.name) : '').filter(Boolean);
      if (!net.live) say = 'Reconnecting…'; else if (m.fast) say = `Catching up, ${Math.max(0, Math.ceil(m.behind * Sim.CFG.DT))} s to go`; else if (off.length) say = `${off.join(' and ')} lost the connection`;
      if (ended === 'split') say = 'This match was stopped';
    }
    if (el.textContent !== say) el.textContent = say; el.hidden = !say;
    if (playing() && G.playing && m) { const names = m.start.seats.map((s, i) => s.on && !m.S.players[i].ai).join(); if (names !== strip.names) { strip.names = names; m.stale = true; } }
    if (ended === 'split' && playing()) { stop(); note = 'The browsers worked out different matches, so that one was stopped. Its log is kept to find out why.'; show(); }
  }
  // In a hidden tab the page draws nothing, but the match keeps up, so coming back is quick.
  function away() { const t = setInterval(() => { if (!document.hidden || !playing()) return clearInterval(t); const m = net.match; if (m) { m.fast = true; m.advance(0); } }, 1000); }
})();
