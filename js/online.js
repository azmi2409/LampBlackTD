/* Lampblack online: the screens. Finding a match, a room with a code, who sits where, and the match once it starts.
   net.js holds the connection, match.js the shared match, game.js plays it like any other. */
(() => {
  'use strict';
  // The match server's address. On your own computer or network it is the server you run there instead (see server/README.md).
  const HOME = '';
  const own = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname), URL_ = own ? `ws://${location.hostname}:8123/ws` : HOME || 'wss://play.lampblack.web.id/ws';
  const start = window.startLampblack; if (!start) return;
  window.startLampblack = ready => { start(state => { if (ready) ready(state); setTimeout(open, 0); }); };

  const $ = id => document.getElementById(id), KEEP = 'lampblack-seat', QUEUE = 'lampblack-queue', ACCOUNT = 'lampblack-account', NAME = 'lampblack-name', KIN = Sim.PEOPLES;
  const get = (k, at = 'localStorage') => { try { return JSON.parse(window[at].getItem(k)); } catch (e) { return null; } }, set = (k, v, at = 'localStorage') => { try { v == null ? window[at].removeItem(k) : window[at].setItem(k, JSON.stringify(v)); } catch (e) { } }, TAB = 'sessionStorage'; // the seat belongs to this tab: it outlives a reload, and a second tab is a second player
  const WHY = { gone: 'No room has that code. Check it with your friend.', ended: 'That match is over, or its room has closed.', full: 'That room is full.', started: 'That match has already started.', version: 'The game has been updated. Reload it, then try again.', busy: 'The server is full right now. Try again in a few minutes.', away: 'The match server isn\'t answering. Try again in a moment.', elsewhere: 'This account or match is active in another tab. This tab has stopped; nothing will reconnect until you choose to play.', name: 'Use 3–16 letters, digits, underscores or hyphens for your game name.', taken: 'That name is taken. Choose another.', limited: 'Too many attempts. Wait a few minutes before trying again.', invalid: 'Those account details are not valid. Check your recovery code.', blocked: 'This account cannot play online.', crypto: 'Secure account access is unavailable. Use HTTPS or localhost in a current browser.', uncertain: 'The connection closed after your request was sent. It was not repeated: the server may already have changed your account. If you saved a recovery code, keep it and do not retry it automatically.' };
  const letters = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5), link = id => location.origin + location.pathname + '?room=' + id;
  const escape = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let G, net, box, note = '', busy = false, code = '', account = get(ACCOUNT), credentials = null, screen = '', wait = null, recoverText = '', deleteConfirm = false;
  let mode = 'queue', rating = null, board = null, boardLoading = false, rankedEnd = null;
  const DAILY_ROUTE = 'lampblack-daily', DAILY_RESULT = 'lampblack-daily-result';
  const params = new URLSearchParams(location.search), archive = params.get('dailyRules') === Match.VERSION;
  let dailyCurrent, dailyView, dailyPick = 0, dailyRoute = false, dailyReadAt = 0, dailyClock, dailyOnline = false, dailyShared = false, dailyFile, dailyText, dailyNamed = false, dailyError = '';
  let localDaily = get(DAILY_RESULT), cardVisit = params.get('daily') === 'share', cardTryAt = 0;
  // ponytail: keep only this account's latest board in memory; persist only if offline browsing is needed.
  const PLACEMENT = 10, PAUSED = 'Ranked is paused for this account until its disputed matches are resolved. You can still play unranked.', BLOCKED = 'This account cannot play ranked. You can still play unranked.';
  WHY.rankedPaused = PAUSED; WHY.rankedBlocked = BLOCKED;
  WHY.conflict = 'That sign-in belongs to another player. Accounts cannot be merged.';
  WHY.signin = 'Sign-in expired or could not be verified. Start again.';
  const AUTH = own ? 'http://localhost:3000' : 'https://auth.lampblack.web.id', PENDING = 'lampblack-signin';
  const SERVICES = { google: 'Google', twitter: 'X', github: 'GitHub' };
  let providers, checking = false, exchanging = false;
  const owner = `${Date.now()}:${Math.random()}`;
  let owns = '', channel, duplicate = false;
  const scope = seat => account && ['queue', 'ranked', 'daily'].includes(seat.mode) ? `account:${account.id}` : `seat:${seat.room}:${seat.you}`;
  function claim(which) { owns = which; if (channel) channel.postMessage({ k: 'claim', owner, scope: owns }); }

  function open() {
    G = window.Lampblack; box = $('online');
    net = new Net(URL_, { get: () => get(KEEP, TAB), set: v => set(KEEP, v, TAB) }, {
      card: c => { busy = false; wait = null; set(QUEUE, null, TAB); claim(scope({ mode: c.mode, room: c.id, you: c.you })); if (c.mode === 'daily') dailyContext(c.n || net.seat.board); if (c.on) return; note = ''; if (!playing()) show(); },
      credentials: m => {
        clearRank(); account = { id: m.id, key: m.key, name: m.name }; set(ACCOUNT, account); credentials = m.recovery ? { recovery: m.recovery } : null;
        dailyCurrent = dailyView = null; recoverText = ''; busy = false; screen = dailyRoute ? 'daily' : ''; note = '';
        if (get(ACCOUNT)?.key !== account.key) note = 'This browser could not save your sign-in key. ' + (credentials ? 'Keep the code to recover after leaving.' : 'Sign in again next time.');
        else if (channel) channel.postMessage({ k: 'credentials', id: m.id });
        show(); if (dailyRoute) readDaily();
      },
      choose: () => { busy = false; screen = 'name'; note = ''; show('myName'); },
      linked: () => { busy = false; if (dailyRoute) { openDaily(dailyPick); return; } screen = 'account'; note = 'Sign-in linked. Use it on another device to play as ' + account.name + '.'; show('linkB'); },
      account: m => { account = { ...net.identity, name: m.name }; set(ACCOUNT, account); if (!net.queued && !net.operation && !net.dailyAction && net.seat?.mode !== 'daily') busy = false; },
      rating: m => { rating = m; if (!box.hidden && !credentials && !net.card && !net.seat && !net.queued && !screen) show(); },
      leaderboard: m => { board = m; boardLoading = false; if (screen === 'board' && !box.hidden) { note = ''; show(); } },
      daily: receiveDaily, checking: dailyChecking, dailyEnd: memoDaily,
      waiting: m => {
        wait = { ...m, at: Date.now() }; busy = false; screen = ''; note = '';
        if (m.offer && m.mode !== 'ranked' && net.acceptBots()) busy = true; // a server from before the 15 seconds still asks; an unranked match needs no asking
        show();
      },
      cancelled: () => { wait = null; owns = ''; set(QUEUE, null, TAB); busy = false; note = 'Search cancelled.'; lobby(); },
      deleted: () => { if (channel && account) channel.postMessage({ k: 'deleted', id: account.id }); clearRank(); if (localDaily?.id === account?.id) saveDaily(null); dailyCurrent = dailyView = null; account = null; credentials = null; owns = ''; set(ACCOUNT, null); set(KEEP, null, TAB); screen = ''; busy = false; deleteConfirm = false; note = 'Account deleted. Its devices and sign-ins have been disconnected.'; if (dailyRoute) { screen = 'daily'; show('dailyTitle'); readDaily(); } else lobby(); },
      begin: play, end: matchEnd,
      no: (why, request) => {
        if (request === 'leaderboard') {
          boardLoading = false;
          if (screen === 'board' && !box.hidden) { note = 'Leaderboard requested too often. Try again in a moment.'; show(); }
          return;
        }
        if (['daily', 'dailyStart', 'dailyResume'].includes(request)) { dailyNo(why, request); return; }
        const ranked = wait?.mode === 'ranked' || mode === 'ranked' && !!get(QUEUE, TAB);
        busy = boardLoading = false; wait = null; owns = ''; set(QUEUE, null, TAB);
        if (rating && why === 'rankedPaused') rating.paused = true;
        if (rating && why === 'rankedBlocked') rating.blocked = true;
        note = why === 'limited' && ranked ? 'Too many ranked search requests. Wait a few minutes before trying again.' : WHY[why] || WHY.away;
        if (request === 'revoked' && account) {
          if (get(ACCOUNT)?.key === account.key) set(ACCOUNT, null);
          clearRank(); dailyCurrent = dailyView = null; account = get(ACCOUNT); net.identity = account; credentials = null; screen = dailyRoute ? 'daily' : '';
          note = 'This device key is no longer valid. Sign in again or use your recovery code.';
          if (!account) loadProviders();
        }
        if (screen === 'return' || (screen === 'name' && !net.choosing)) { screen = account ? 'account' : ''; if (!account) loadProviders(); }
        if (playing()) stop(); if (!box.hidden || dailyRoute) show(); if (request === 'revoked') readDaily();
      },
      lost: request => {
        dailyOnline = false; dailyMenu();
        if (playing()) strip();
        else if (screen === 'daily') { if (request === 'dailyStart' || request === 'dailyResume') busy = false; dailyNote(); }
        else if (net.card || net.queued) { note = 'Reconnecting… Your place is held for 30 seconds.'; show(); }
      }, back: () => { if (playing()) strip(); else if (net.card && net.card.mode !== 'daily') show(); },
      refused: why => G.toast(why, 'bad'), renamed: G.renamed
    }, account);
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('lampblack-online');
      channel.onmessage = e => {
        const m = e.data;
        if (m && (m.k === 'credentials' || m.k === 'deleted')) {
          if (account && account.id === m.id && owns === `account:${m.id}`) { net.leave(false); owns = ''; wait = null; busy = false; if (playing()) stop(); }
          const current = get(ACCOUNT);
          if (current?.id !== account?.id || current?.key !== account?.key) { clearRank(); dailyCurrent = dailyView = null; }
          if (m.k === 'deleted' && localDaily?.id === m.id) saveDaily(null);
          account = current; credentials = null; set(QUEUE, null, TAB);
          if (!net.card && !net.queued) { net.leave(false); net.identity = account; if (!get(PENDING, TAB) && !exchanging) readDaily(); }
          if (!box.hidden) screen ? show() : lobby();
        }
        if (m && m.k === 'probe' && owns && m.scope === owns) channel.postMessage({ k: 'owned', owner, to: m.owner });
        if (m && ((m.k === 'claim' && m.owner !== owner && owns && m.scope === owns) || (m.k === 'owned' && m.to === owner))) {
          duplicate = true; owns = ''; net.leave(false); busy = false; wait = null; set(QUEUE, null, TAB);
          if (playing()) stop(); note = dailyRoute ? 'Your run is open in another tab. Continue here only if you want to move it to this tab.' : 'Online play is open in another tab. Choose Find a match here only if you want to move it to this tab.';
          if (dailyRoute) { screen = 'daily'; readDaily(); } show();
        }
      };
    }
    box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Online play');
    $('play').onclick = () => { Sound.play('tap'); note = ''; lobby('onlineTitle'); };
    $('friends').onclick = () => { Sound.play('tap'); note = ''; screen = 'friends'; show('onlineTitle'); };
    $('daily').onclick = () => { Sound.play('tap'); openDaily(0, 'dailyTitle'); };
    $('play').disabled = $('friends').disabled = $('daily').disabled = false;
    box.onclick = press; box.onsubmit = e => { e.preventDefault(); if (e.target.id === 'joinForm') join(); else if (e.target.id === 'registerForm') register(); else if (e.target.id === 'recoverForm') recover(); };
    box.oninput = e => { if (e.target.id === 'roomCode') { const v = letters(e.target.value); if (v !== e.target.value) e.target.value = v; code = v; $('joinB').disabled = v.length < 5 || busy; } if (e.target.id === 'myName') set(NAME, Array.from(e.target.value).slice(0, 16).join('')); if (e.target.id === 'recoverCode') recoverText = e.target.value; };
    box.onchange = e => { if (e.target.id === 'dailyBoard') openDaily(+e.target.value, 'dailyBoard'); else if (e.target.id === 'dailyName') { dailyNamed = e.target.checked; drawDailyCard(); } };
    setInterval(() => { strip(); dailyTick(); if ($('waitTime') && wait) { $('waitTime').textContent = elapsed(); if ($('fillSay')) $('fillSay').textContent = fill(); } }, 500);
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); else { net.check(); dailyReadAt = 0; } });
    addEventListener('online', () => { sendCardVisit(); dailyReadAt = 0; });
    addEventListener('offline', () => { dailyOnline = false; dailyMenu(); if (screen === 'daily') show(); });
    const asked = letters(params.get('room') || ''), kept = get(KEEP, TAB), queued = get(QUEUE, TAB), route = get(DAILY_ROUTE, TAB);
    sendCardVisit();
    if (asked.length === 5) code = asked;
    // Duplicated tabs ask the live owner before authenticating; reloads have no live owner.
    if (account && params.get('dailyResume') === '1') {
      updateAddress(url => url.searchParams.delete('dailyResume'));
      openDaily(route?.board || 0, 'dailyTitle'); startDaily(true);
    } else if (kept?.mode === 'daily' && kept.v !== Match.VERSION) {
      openDaily(kept.board || 0, 'dailyTitle');
    } else if ((kept && (!asked || asked === kept.room || kept.match)) || (queued && account && !asked)) {
      if (kept?.mode === 'daily') dailyContext(kept.board || 0);
      const which = kept ? scope(kept) : `account:${account.id}`;
      if (channel) channel.postMessage({ k: 'probe', owner, scope: which });
      setTimeout(() => {
        if (duplicate) return;
        claim(which);
        if (kept ? net.resume() : (mode = queued.mode || 'queue', net.queue(queued.people, mode), true)) {
          if (kept?.mode === 'daily') { dailyContext(kept.board || 0); screen = 'daily'; }
          busy = true; note = kept ? 'Returning to your match…' : 'Returning to your search…'; show();
        }
      }, channel ? 150 : 0);
    }
    if (asked.length === 5) { screen = 'friends'; show(); }
    const result = params.get('signin');
    if (result) updateAddress(url => url.searchParams.delete('signin'));
    if (!asked && !kept && !queued && params.get('dailyResume') !== '1') {
      if (route || params.get('daily') === 'open' || cardVisit && (G.pref.taught || G.pref.played)) openDaily(route?.board || 0, 'dailyTitle');
      if (params.get('daily') === 'open') updateAddress(url => url.searchParams.delete('daily'));
      if (result && !get(PENDING, TAB)) {
        note = 'Return to the game where you started sign-in. On iPhone, open Lampblack from the Home Screen.';
        screen = 'elsewhere'; show();
      } else if (result === 'error') cancelSignIn('Sign-in cancelled. Your account has not changed.');
      else resumeSignIn();
      if (!dailyRoute && !result && !get(PENDING, TAB)) readDaily();
    }
    addEventListener('pageshow', e => { if (e.persisted) resumeSignIn(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) resumeSignIn(); });
  }
  let ended = null, line = null; const playing = () => !!line;

  /* Only a sign-in attempt contacts auth. A device key is enough for every game after that. */
  async function loadProviders() {
    if (checking) return;
    checking = true;
    try {
      const response = await fetch(AUTH + '/providers', { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(60000) });
      const list = response.ok && (await response.json()).providers;
      providers = Object.keys(SERVICES).filter(id => Array.isArray(list) && list.includes(id));
    } catch { providers = []; }
    checking = false;
    if (!box.hidden && (screen === 'link' || screen === 'dailyAccount' || (!screen && !account && !net.card))) show();
  }
  function options() {
    if (checking) return '<p class="rule" role="status">Checking sign-in options…</p>';
    if (!providers?.length) return `<p class="rule" role="status">Sign-in services are unavailable. ${btn('id="retryB" class="link"', 'Try again')}</p>`;
    return `<div class="services">${providers.map(id => btn(`data-service="${id}" ${busy ? 'disabled' : ''}`, (account ? 'Link ' : 'Continue with ') + SERVICES[id])).join('')}</div>`;
  }
  function cancelSignIn(message) {
    set(PENDING, null, TAB); busy = false; note = message;
    if (dailyRoute) { screen = 'daily'; show('dailyTitle'); readDaily(); }
    else if (account) { screen = 'account'; show('linkB'); } else lobby('guestB');
  }
  async function startSignIn(provider) {
    const hex = b => Array.from(new Uint8Array(b), n => n.toString(16).padStart(2, '0')).join('');
    if (busy || !providers.includes(provider)) return;
    busy = true; note = 'Opening ' + SERVICES[provider] + '…'; show();
    try {
      const verifier = hex(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      if (!busy) return;
      set(PENDING, { verifier, id: account?.id || 0, until: Date.now() + 5 * 60000 }, TAB);
      if (get(PENDING, TAB)?.verifier !== verifier) return cancelSignIn('Allow this tab to store sign-in progress, then try again.');
      const form = document.createElement('form'); form.method = 'post'; form.action = AUTH + '/start';
      for (const [name, value] of Object.entries({ provider, challenge })) {
        const input = document.createElement('input'); input.type = 'hidden'; input.name = name; input.value = value; form.append(input);
      }
      screen = 'return'; show(); box.append(form); form.submit();
    } catch { cancelSignIn(WHY.crypto); }
  }
  // Safari and an installed game may not share cookies. Only the initiating tab holds the verifier.
  async function resumeSignIn() {
    const pending = get(PENDING, TAB);
    if (!pending || exchanging || net.queued || net.card || playing() || G.playing) return;
    if (pending.until < Date.now() || pending.id !== (account?.id || 0) || pending.id !== (get(ACCOUNT)?.id || 0)) return cancelSignIn(WHY.signin);
    exchanging = busy = true; screen = 'return'; note = 'Finishing sign-in. This can take a moment…'; show();
    try {
      const response = await fetch(AUTH + '/redeem', { method: 'POST', cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(60000),
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ verifier: pending.verifier }) });
      const token = response.status === 200 && (await response.json()).token;
      if (get(PENDING, TAB)?.verifier !== pending.verifier) return;
      if (response.status === 202) { busy = false; note = 'Finish signing in, then come back here and choose Continue.'; show(); return; }
      if (typeof token !== 'string' || !token || pending.id !== (get(ACCOUNT)?.id || 0)) return cancelSignIn(WHY.signin);
      set(PENDING, null, TAB); net.leave(false); net.signIn(token, !!pending.id);
    } catch { if (get(PENDING, TAB)?.verifier === pending.verifier) cancelSignIn('Sign-in is unavailable right now. Try again later.'); }
    finally { exchanging = false; }
  }
  /* ---- the room ---- */
  const btn = (attrs, html) => `<button ${attrs}>${html}</button>`, me = () => ({ name: Match.plain(account ? account.name : $('roomName').value), people: G.pref.people });
  const waited = () => Math.max(0, Math.floor(wait.seconds + (Date.now() - wait.at) / 1000));
  // What happens if nobody comes. 'fill' is the server's own number of seconds; an older server doesn't send it.
  const fill = () => {
    if (!wait) return ''; const left = wait.fill - waited(), ranked = wait.mode === 'ranked';
    if (!(left > 0)) return ranked ? 'Still looking for rivals near your rating.' : 'Computer players are taking the empty seats.';
    return ranked ? `Nobody yet? In ${left} s you can play computers instead, unranked.` : `If nobody comes, computer players start with you in ${left} s.`;
  };
  const elapsed = () => { const s = waited(); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const people = () => `<div id="queueKin" role="group" aria-label="Your people">${Object.entries(KIN).map(([k, v]) => btn(`type="button" id="queue-kin-${k}" data-queue-kin="${k}" aria-pressed="${G.pref.people === k}"`, v.kin)).join('')}</div>`;
  const placed = n => n >= PLACEMENT ? 'Placement complete' : `${PLACEMENT - n} of ${PLACEMENT} matches left to place`;
  const restriction = () => rating?.blocked ? BLOCKED : rating?.paused ? PAUSED : '';
  function clearRank() { mode = 'queue'; rating = board = null; boardLoading = false; if (screen === 'board') screen = ''; }
  function lobby(focus) {
    screen = ''; if (!account) loadProviders(); show(focus);
    // A rating reply advertises ranked support. Older servers still get the same unranked lobby.
    if (account && !net.authenticated && !net.card && !net.seat && !net.queued && !busy) net.auth(account);
  }
  function openBoard() { screen = 'board'; boardLoading = true; note = ''; show('boardTitle'); net.leaderboard(); }
  function boardRows() {
    if (!board) return boardLoading ? '' : '<p class="rule">Leaderboard unavailable.</p>';
    const { top, me } = board;
    return `${me ? `<p class="your-place" role="status"><b>${me.place > 0 ? `Your place: #${escape(me.place)}` : 'Your place: Unplaced'}</b> · ${escape(me.mmr)} MMR<br><small>${escape(!me.place && restriction() || placed(me.played))}</small></p>` : ''}
      ${top.length ? `<table aria-label="Top ranked players"><thead><tr><th scope="col">Place</th><th scope="col">Player</th><th scope="col">MMR</th><th scope="col">Played</th></tr></thead><tbody>${top.map(p => `<tr><td>${escape(p.place)}</td><th scope="row"><bdi>${escape(p.name)}</bdi></th><td>${escape(p.mmr)}</td><td>${escape(p.played)}</td></tr>`).join('')}</tbody></table>` : '<p>No placed players yet.</p>'}`;
  }
  function show(focus = box.contains(document.activeElement) && document.activeElement.id) {
    $('menu').hidden = true; box.hidden = false; const c = net.card;
    const message = note ? `<p class="note" role="status">${escape(note)}${note === WHY.away ? ` ${btn('id="learnB" class="link"', 'Play the tutorial meanwhile')}` : note === WHY.version ? ` ${btn('id="reloadB" class="link"', 'Reload')}` : ''}</p>` : '', disabled = busy ? 'disabled' : '';
    if (credentials) box.innerHTML = `<small class="eyebrow">Account · ${escape(account.name)}</small><h2>Keep your way back</h2>${message}<p>This recovery code appears only now. Save it somewhere private. Anyone with it can take over your account.</p><code id="recoveryCode">${escape(credentials.recovery)}</code>${btn('id="copyRecoveryB"', 'Copy code')}<p class="rule">Recovery changes both the key and recovery code, signing out your old devices. We cannot retrieve a lost code.</p><div class="acts">${btn('id="credentialsDoneB" class="big"', 'I saved my recovery code')}</div>`;
    else if (wait || net.queued) {
      const ranked = (wait?.mode || net.queueMode) === 'ranked';
      box.innerHTML = `<small class="eyebrow">${ranked ? 'Ranked' : 'Unranked'} · Quick match</small><h2>Finding your rivals</h2>${message}<div class="waiting-clock"><strong id="waitTime">${wait ? elapsed() : '0:00'}</strong><span>time waiting</span></div><p>Stay here while we find players. Two players can duel, and four fill the match.${wait?.fill ? ` <b id="fillSay">${fill()}</b>` : ''}</p>
      ${ranked ? `<p class="rule">${Number.isSafeInteger(wait?.range) ? `Looking within ${wait.range} MMR of your rating. ` : ''}The search widens by 50 MMR every 10 seconds.</p>${wait?.why === 'rivalLimit' ? '<p class="note" role="status">A rival has reached the limit of three rated matches against you in 24 hours. Still looking for other rivals.</p>' : ''}` : ''}
      ${wait?.offer && ranked ? `<section class="bot-offer"><h3>Want to play now?</h3><p>Play an unranked match with computers. It won’t change your MMR or count toward placement.</p>${btn(`id="acceptBotsB" class="big" ${disabled}`, 'Play unranked with computers')}${btn(`id="waitMoreB" class="plain" ${disabled}`, 'Keep waiting')}</section>` : ''}<div class="acts">${btn('id="cancelB" class="plain"', 'Leave search')}</div>`;
    }
    else if (screen === 'daily') box.innerHTML = dailySheet(message);
    else if (screen === 'dailyAccount') box.innerHTML = `<small class="eyebrow">Daily match</small><h2 id="onlineTitle" tabindex="-1">Choose an account</h2>${message}<p>Sign in to place on the board, or play once as a guest.</p>${options()}${btn(`id="guestB" class="big" ${disabled}`, 'Play as guest')}${btn(`id="accountB" class="link" ${disabled}`, 'Have a recovery code?')}<div class="acts">${btn('id="dailyBackB" class="plain"', 'Back to daily')}</div>`;
    else if (screen === 'board') box.innerHTML = `<small class="eyebrow">Ranked play</small><h2 id="boardTitle" tabindex="-1">Leaderboard</h2>${message}<section id="leaderboard" aria-labelledby="boardTitle"><p class="rule">Top 100 players after ${PLACEMENT} rated matches.</p>${boardLoading ? `<p class="rule" role="status">${board ? 'Updating leaderboard…' : 'Loading leaderboard…'}</p>` : ''}${boardRows()}</section><div class="acts">${btn('id="boardBackB" class="plain"', 'Back')}</div>`;
    else if (screen === 'friends' && !c) box.innerHTML = `<small class="eyebrow">Private room</small><h2 id="onlineTitle" tabindex="-1">Play with friends</h2>${message}
      ${account ? `<p>Playing as <b>${escape(account.name)}</b></p>` : `<label>Your name<input id="roomName" maxlength="14" autocomplete="nickname" placeholder="Player" value="${escape(get(NAME) || '')}"></label>`}${btn(`id="makeB" class="big" ${disabled}`, busy ? 'One moment…' : 'Open a room')}
      <form id="joinForm"><label>Or join with a code<input id="roomCode" maxlength="7" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDE" value="${code}"></label>${btn(`id="joinB" type="submit" ${code.length < 5 || busy ? 'disabled' : ''}`, 'Join')}</form><p class="rule">Send your friends the link or the code. No account needed. Two to four of you play, and computer players fill the empty seats.</p>
      <div class="acts">${btn('id="closeB" class="plain"', 'Main menu')}</div>`;
    else if (screen === 'return' || screen === 'elsewhere') box.innerHTML = `<small class="eyebrow">Lampblack · online</small><h2>Sign in</h2>${message}<div class="acts">${!busy && screen === 'return' ? btn('id="resumeB" class="big"', 'Continue') : ''}${btn('id="cancelSignInB" class="plain"', screen === 'return' ? 'Cancel' : 'Back')}</div>`;
    else if (screen === 'guest' || screen === 'name') box.innerHTML = `<small class="eyebrow">${net.choosing ? 'New account' : 'Play as guest'}</small><h2>Choose a game name</h2>${message}
      <p class="rule">Use 3–16 letters, digits, underscores or hyphens. Other players will see this name.</p><form id="registerForm"><label>Game name<input id="myName" maxlength="32" autocomplete="nickname" placeholder="Player" value="${escape(get(NAME) || '')}" required></label>${btn(`id="registerB" type="submit" class="big" ${disabled}`, busy ? 'Creating account…' : net.choosing ? 'Create account' : 'Create guest account')}</form><div class="acts">${btn('id="onlineBackB" class="plain"', 'Back')}</div>`;
    else if (screen === 'link' && account) box.innerHTML = `<small class="eyebrow">Account · ${escape(account.name)}</small><h2 id="linkTitle" tabindex="-1">Link a sign-in</h2>${message}
      <p>Use another device without losing your name, rating or match history.</p>${options()}<p class="rule">You can link more than one service. Only link accounts you control. Players can’t be merged.</p><div class="acts">${btn('id="accountB" class="plain"', 'Back')}</div>`;
    else if (screen === 'account') box.innerHTML = `<small class="eyebrow">${account ? 'Account #' + account.id : 'Account recovery'}</small><h2 id="accountTitle" tabindex="-1">${escape(account ? account.name : 'Recover your account')}</h2>${message}
      ${account ? `<p class="rule">Your sign-in key is saved on this device. Link a service to play on another device without signing out here.</p>${btn(`id="linkB" class="big" ${disabled}`, 'Link a sign-in')}` : ''}
      <form id="recoverForm"><label>Recovery code<input id="recoverCode" maxlength="32" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" value="${escape(recoverText)}" required></label>${btn(`id="recoverB" type="submit" ${disabled}`, busy && !deleteConfirm ? 'Recovering…' : 'Recover account')}</form><p class="rule">Recovery signs out all devices and replaces your code. Keep it private.</p>
      ${account ? deleteConfirm ? `<p class="note">Delete this account permanently? All device keys, linked sign-ins and the recovery code will stop working. Finished matches may remain without your name. This cannot be undone.</p>${btn(`id="deleteConfirmB" class="danger" ${disabled}`, busy ? 'Deleting…' : 'Delete permanently')}` : btn(`id="deleteB" class="plain" ${disabled}`, 'Delete account') : ''}<div class="acts">${btn('id="onlineBackB" class="plain"', 'Back')}</div>`;
    else if (c && c.on) box.innerHTML = `<h2>Almost there</h2><p>The others are still watching the end. The room opens when everyone is done.</p><div class="acts">${btn('id="outB" class="plain"', 'Leave')}</div>`;
    else if (!c && !account) box.innerHTML = `<small class="eyebrow">Lampblack · online</small><h2 id="onlineTitle" tabindex="-1">Play online</h2>${message}
      <p>Sign in to use the same player on any device.</p>${options()}
      ${btn(`id="guestB" class="big" ${disabled}`, 'Play as guest')}${btn(`id="accountB" class="link" ${disabled}`, 'Have a recovery code?')}<div class="acts">${btn('id="closeB" class="plain"', 'Main menu')}</div>`;
    else if (!c) box.innerHTML = `<small class="eyebrow">Lampblack · online</small><h2 id="onlineTitle" tabindex="-1">Find your rivals</h2>${message}
      <div class="account-line"><span>Playing as <b>${escape(account.name)}</b></span>${btn('id="accountB" class="plain"', 'Account')}</div>
      ${rating ? `<div id="queueMode" role="group" aria-label="Match type">${btn(`id="unrankedB" aria-pressed="${mode === 'queue'}" ${disabled}`, 'Unranked')}${btn(`id="rankedB" aria-pressed="${mode === 'ranked'}" ${disabled}`, 'Ranked')}</div><div class="rating-line"><p><b>${escape(rating.mmr)} MMR</b><small>${escape(placed(rating.played))}</small></p>${btn(`id="leaderboardB" class="plain" ${disabled}`, 'Leaderboard')}</div>${mode === 'ranked' ? `<p class="rule" id="rankedRule">${restriction() || 'Quick matches count toward your rating. Leaving a ranked match counts as a loss.'}</p>` : ''}` : ''}
      ${people()}${btn(`id="queueB" class="big" ${busy || mode === 'ranked' && restriction() ? 'disabled' : ''} ${mode === 'ranked' && rating ? 'aria-describedby="rankedRule"' : ''}`, busy ? 'Connecting…' : mode === 'ranked' ? 'Find a ranked match' : 'Find a match')}
      <div class="acts">${btn('id="closeB" class="plain"', 'Main menu')}</div>`;
    else {
      const host = c.host === c.you, here = c.seats.filter(s => s.here).length, seat = i => { const s = c.seats[i], own = i === c.you;
        return s.on ? `<li class="${own ? 'own' : ''}${s.here ? '' : ' off'}"><canvas width="88" height="88" data-pic="${face(s.people)}"></canvas><span><b>${escape(Match.plain(s.name))}</b><small>${s.here ? `${(KIN[s.people] || KIN.night).kin}${own ? ', you' : i === c.host ? ', host' : ''}` : 'Reconnecting…'}</small></span></li>`
          : `<li class="free">${btn(`data-sit="${i}"`, `<b>Sit here</b><small>Or a computer player</small>`)}</li>`; };
      const side = (t, name) => `<section><h3>${name}</h3><ul>${seat(t * 2)}${seat(t * 2 + 1)}</ul></section>`, mine = c.you >> 1;
      box.innerHTML = `<div class="code"><div><small>Room code</small><strong id="roomId">${c.id}</strong></div>${btn('id="shareB"', navigator.share ? 'Send link' : 'Copy link')}</div>
        ${note || net.waiting ? `<p class="note" role="status">${net.waiting ? 'Reconnecting…' : escape(note)}</p>` : ''}
        <div class="sides">${side(mine, 'Your side')}${side(1 - mine, 'Rivals')}</div>
        <div id="roomKin" role="radiogroup" aria-label="Your people">${Object.entries(KIN).map(([k, v]) => btn(`role="radio" data-kin="${k}" aria-checked="${c.seats[c.you].people === k}"`, v.kin)).join('')}</div>
        <div id="roomLen" role="radiogroup" aria-label="Match length">${[[15, 'Quick', '17–20 minutes'], [25, 'Full', '30 minutes']].map(([n, t, m]) => btn(`role="radio" data-len="${n}" aria-checked="${c.waves === n}" ${host ? '' : 'disabled'}`, `${t} · ${n} waves<small>About ${m}</small>`)).join('')}</div>
        <div class="acts">${btn(`id="goB" class="big" ${host && here > 1 ? '' : 'disabled'}`, here < 2 ? 'Waiting for a friend…' : host ? 'Start match' : `Waiting for ${escape(Match.plain(c.seats[c.host] ? c.seats[c.host].name : ''))} to start`)}${btn('id="outB" class="plain"', 'Leave')}</div>`;
      G.paintAll(box);
    }
    if (screen === 'daily') { dailyNote(); if (dailyShared) drawDailyCard(); }
    if (focus && $(focus) && !$(focus).disabled) { $(focus).focus(); if ($(focus).setSelectionRange && $(focus).tagName === 'INPUT' && $(focus).type !== 'checkbox') $(focus).setSelectionRange(99, 99); }
  }
  const face = k => { const p = KIN[k] ? k : 'night'; return p + '_' + { kiln: 'breaker', glass: 'gun', night: 'burst', due: 'mender' }[p]; };
  function hide() { const daily = dailyRoute; dailyRoute = dailyShared = dailyNamed = false; set(DAILY_ROUTE, null, TAB); box.hidden = true; $('menu').hidden = false; note = ''; screen = ''; credentials = null; recoverText = ''; $(daily ? 'daily' : G.pref.taught || G.pref.played ? 'play' : 'learn').focus(); }
  function register() { if (busy) return; const name = $('myName').value.normalize('NFC'); if (!/^[\p{L}\p{N}_-]{3,16}$/u.test(name)) { note = WHY.name; show(); return; } busy = true; note = ''; net.register(name); show(); }
  function recover() { if (busy) return; busy = true; note = ''; net.leave(false); net.recover(recoverText); show(); }
  function roomName() { if ($('roomName')) set(NAME, $('roomName').value.slice(0, 14)); }
  function join() { const v = letters($('roomCode').value); if (v.length < 5 || busy) return; roomName(); busy = true; note = ''; code = v; net.join(v, me()); show(); }
  function find() { claim(`account:${account.id}`); set(QUEUE, { people: G.pref.people, mode }, TAB); busy = true; note = ''; if (!net.identity || net.identity.id !== account.id || net.identity.key !== account.key) net.auth(account); net.queue(G.pref.people, mode); show('cancelB'); }
  const again = () => { if (account && !busy && !(mode === 'ranked' && restriction())) find(); }; // from the result, straight into the next search
  function press(e) {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset; Sound.play('tap');
    if (b.id === 'credentialsDoneB') { credentials = null; note = ''; if (dailyRoute) { show('dailyTitle'); readDaily(); } else show(); }
    else if (b.id === 'copyRecoveryB') {
      const select = () => { b.textContent = 'Select the code to copy'; if ($('recoveryCode')) window.getSelection()?.selectAllChildren($('recoveryCode')); };
      if (navigator.clipboard) navigator.clipboard.writeText(credentials.recovery).then(() => { b.textContent = 'Copied'; }, select);
      else select();
    }
    else if (d.service) startSignIn(d.service);
    else if (b.id === 'retryB') { loadProviders(); show(); }
    else if (b.id === 'resumeB') resumeSignIn();
    else if (b.id === 'cancelSignInB') { net.leave(false); cancelSignIn(''); }
    else if (b.id === 'guestB') { screen = 'guest'; note = ''; show('myName'); }
    else if (b.id === 'linkB') { screen = 'link'; deleteConfirm = false; recoverText = ''; note = ''; loadProviders(); show('linkTitle'); }
    else if (b.id === 'accountB') { screen = 'account'; deleteConfirm = false; note = ''; show('accountTitle'); }
    else if (b.id === 'onlineBackB') { if (busy || net.choosing) net.leave(); busy = false; recoverText = ''; note = ''; if (dailyRoute) openDaily(dailyPick, 'dailyTitle'); else lobby('accountB'); }
    else if (b.id === 'deleteB') { deleteConfirm = true; show(); }
    else if (b.id === 'deleteConfirmB') { claim(`account:${account.id}`); busy = true; note = ''; net.deleteAccount(); show(); }
    else if (b.id === 'rankedB' || b.id === 'unrankedB') { mode = b.id === 'rankedB' ? 'ranked' : 'queue'; note = ''; show(); }
    else if (b.id === 'leaderboardB') openBoard();
    else if (b.id === 'boardBackB') { note = ''; lobby('leaderboardB'); }
    else if (b.id === 'queueB') find();
    else if (b.id === 'cancelB') { if (net.queued) { busy = true; note = 'Leaving search…'; net.cancel(); show(); } }
    else if (b.id === 'acceptBotsB') { if (net.acceptBots()) { busy = true; note = 'Starting match…'; show('cancelB'); } }
    else if (b.id === 'waitMoreB') { if (net.waitMore()) { wait.offer = false; show('cancelB'); } }
    else if (d.queueKin) { G.pref.people = d.queueKin; show(); }
    else if (b.id === 'makeB') { roomName(); busy = true; note = ''; net.make({ ...me(), n: G.pref.waves }); show(); }
    else if (b.id === 'closeB') { net.leave(); busy = false; hide(); }
    else if (b.id === 'dailyCloseB') { if (busy || net.seat) return; if (archive) { set(DAILY_ROUTE, null, TAB); location.replace(location.pathname); } else { hide(); readDaily(); } }
    else if (b.id === 'dailyMainB') openDaily(0, 'dailyTitle');
    else if (b.id === 'dailyBackB') openDaily(dailyPick, 'dailyTitle');
    else if (b.id === 'dailyRefreshB') { note = dailyError = ''; readDaily(); show(); }
    else if (b.id === 'dailyAccountB') { screen = 'dailyAccount'; note = ''; loadProviders(); show('onlineTitle'); }
    else if (b.id === 'dailyStartB') startDaily(false);
    else if (b.id === 'dailyResumeB') startDaily(true);
    else if (b.id === 'dailyShareB') { dailyShared = true; dailyNamed = false; show('dailyShareTitle'); }
    else if (b.id === 'dailyCardB') shareDaily();
    else if (b.id === 'dailyCopyB') copyDaily();
    else if (b.id === 'reloadB') { if (archive && screen === 'daily') location.replace(location.pathname); else location.reload(); }
    else if (b.id === 'learnB') { net.leave(); busy = false; hide(); $('learn').click(); }
    else if (b.id === 'outB') { if (net.card?.mode === 'ranked' && !canLeaveRanked()) return; net.leave(); owns = ''; hide(); }
    else if (b.id === 'goB') net.say({ k: 'go' });
    else if (b.id === 'shareB') share();
    else if (d.sit) net.say({ k: 'sit', p: +d.sit });
    else if (d.len) { G.pref.waves = +d.len; net.say({ k: 'len', n: +d.len }); }
    else if (d.kin) { G.pref.people = d.kin; net.say({ k: 'kin', people: d.kin }); }
  }
  async function share() {
    const url = link(net.card.id);
    if (navigator.share) { try { await navigator.share({ title: 'Lampblack', text: `Play Lampblack with me. Room code ${net.card.id}.`, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); note = 'Link copied.'; } catch (e) { note = `Send your friend the code, or this link: ${url}`; } show();
  }

  /* ---- daily ---- */
  const dailyNow = () => dailyClock ? dailyClock.now + performance.now() - dailyClock.at : Date.now();
  const dailyDay = () => Math.floor(dailyNow() / Daily.DAY);
  const dailyPeople = key => KIN[key]?.name || '';
  const dailySelected = () => dailyPick ? (dailyView?.board === dailyPick ? dailyView : dailyCurrent?.board === dailyPick ? dailyCurrent : null) : dailyCurrent?.day === dailyDay() ? dailyCurrent : null;
  const estimate = board => localDaily && account?.id === localDaily.id && (board ? board.board === localDaily.board && (!board.me || board.me.game === localDaily.game) : dailyPick === localDaily.board) ? localDaily : null;
  const dailyResult = board => board?.me?.state === 'checked' || board?.me?.state === 'failed' ? board.me : estimate(board);
  function dailyContext(n) {
    dailyRoute = true; dailyPick = n || 0;
    const boards = dailySelected()?.boards || dailyCurrent?.boards || dailyView?.boards, last = get(DAILY_ROUTE, TAB);
    const before = boards?.find(b => b.board === n);
    if (last?.board !== dailyPick || before && (last.day !== before.day || last.people !== before.people)) {
      set(DAILY_ROUTE, before ? { board: n, day: before.day, people: before.people } : { board: dailyPick }, TAB);
    }
  }
  function updateAddress(change) { const url = new URL(location.href); change(url); history.replaceState(null, '', url); }
  function sendCardVisit() {
    if (!cardVisit || !navigator.onLine || Date.now() < cardTryAt) return;
    cardTryAt = Date.now() + 15000;
    Daily.anonymous(URL_, () => { cardVisit = false; updateAddress(url => url.searchParams.delete('daily')); });
  }
  function saveDaily(v) { localDaily = v; set(DAILY_RESULT, v); }
  function memoDaily(seat, match, finished) {
    if (!account || !seat?.game || !match?.S || !match.daily) return;
    const board = dailySelected();
    const last = get(DAILY_ROUTE, TAB);
    const meta = board?.board === seat.board ? board : last?.board === seat.board ? last : null;
    saveDaily({ ...match.daily(finished), state: 'pending', id: account.id, board: seat.board, game: seat.game, day: meta?.day, people: meta?.people || match.S.players[0].people });
  }
  function openDaily(n = 0, focus) {
    dailyContext(n); dailyShared = dailyNamed = false; busy = false; note = dailyError = ''; screen = 'daily'; box.scrollTop = 0; show(focus); readDaily();
  }
  function readDaily() {
    dailyReadAt = Date.now();
    if (!navigator.onLine || net.seat || net.card || net.queued || net.operation || net.uncertain || net.choosing || exchanging || playing() || G.playing) return;
    net.daily(screen === 'daily' ? dailyPick : 0);
  }
  function dailyTick() {
    if (document.hidden) return;
    sendCardVisit(); dailyMenu();
    if (screen === 'daily') {
      const selected = dailySelected();
      if (!selected && !dailyPick && $('dailyTop')) { note = ''; show(); }
      dailyNote();
      const status = selected?.me?.state;
      if (!busy && Date.now() - dailyReadAt >= (!selected || status === 'pending' ? 3000 : 15000)) readDaily();
    } else if (!$('menu').hidden && Date.now() - dailyReadAt >= (dailyCurrent && dailyCurrent.day !== dailyDay() && dailyOnline ? 3000 : 60000)) readDaily();
  }
  function dailyMenu() {
    const board = dailyOnline && dailyCurrent?.day === dailyDay() ? dailyCurrent : null, r = board?.me;
    const text = board ? `${dailyPeople(board.people)} · ${r?.state === 'checked' ? `${Daily.points(r.score)} pts${Daily.place(r) ? ` · #${Daily.place(r)}` : !r.eligible && !r.removed && r.place ? ` · would be #${r.place}` : ''}` : r?.state === 'pending' ? 'Being checked' : r?.state === 'active' ? 'Continue run' : r?.state === 'failed' ? 'Could not check' : `${Daily.clock(dailyNow()).left} left`}`
      : dailyOnline ? 'New board soon' : navigator.onLine ? 'One run a day' : 'Connect to play';
    if ($('dailyMenuSay').textContent !== text) $('dailyMenuSay').textContent = text;
  }
  function dailyNote() {
    const label = $('dailyLive'), seconds = $('dailyNext'); if (!label) return;
    const d = dailySelected(), online = dailyOnline && navigator.onLine;
    const text = !navigator.onLine ? 'Offline. Connect to start, continue or refresh the board.' : dailyError || (!online ? (d ? 'Connecting… Board not live.' : 'Connecting to the daily board…') : !d && !busy && !estimate(d) ? 'Loading board…' : '');
    if (label.textContent !== text) label.textContent = text;
    for (const id of ['dailyStartB', 'dailyResumeB', 'dailyAccountB']) if ($(id)) $(id).disabled = busy || !online || id === 'dailyStartB' && d?.day !== dailyDay();
    if (seconds) {
      const c = Daily.clock(dailyNow()), text = `Next match in ${c.left} · ${Daily.time(c.next)} local time`;
      if (seconds.textContent !== text) seconds.textContent = text;
    }
  }
  function receiveDaily(m, request) {
    const old = dailySelected(), wasOnline = dailyOnline, wasBusy = busy;
    dailyClock = { now: m.now * 1000, at: performance.now() }; dailyOnline = true;
    const current = m.board === m.boards[0]?.board && m.day === dailyDay();
    if (current) dailyCurrent = m;
    if (dailyPick ? m.board === dailyPick : current) {
      dailyView = m;
      if (dailyRoute && dailyPick) dailyContext(dailyPick);
    }
    const local = estimate(m);
    if (local && m.me?.state !== 'pending') saveDaily(null);
    dailyError = '';
    if (request?.k !== 'daily' || !net.dailyAction && !net.seat && screen === 'daily') busy = false;
    if (request?.k === 'dailyStart') note = m.me ? 'You already have a run for this board.' : '';
    if (request?.k === 'dailyResume' && !m.active) note = 'This run is no longer active.';
    dailyMenu();
    if (screen === 'daily' && !box.hidden) {
      const view = dailySelected(), signature = d => d && JSON.stringify([d.board, d.final, d.played, d.top, d.me, d.boards, d.active]);
      if (wasBusy || !wasOnline || signature(old) !== signature(view)) show(document.activeElement === document.body ? 'dailyTitle' : undefined); else dailyNote();
    }
  }
  function dailyNo(why, request) {
    const board = dailySelected(); busy = false;
    if (request === 'daily') {
      dailyOnline = why !== 'away';
      const messages = { gone: dailyPick ? 'That board is unavailable.' : 'Today’s board is not open yet.', limited: 'Board requested too often. Try again in a moment.' };
      dailyError = messages[why] || WHY[why] || WHY.away;
      if (screen === 'daily') dailyNote();
      dailyMenu(); return;
    }
    owns = ''; if (playing()) stop();
    if (!dailyRoute) return;
    const messages = { busy: 'This board may have changed or your account is already in a match or search.', gone: 'This run is no longer active.', ended: 'This run is no longer active.', invalid: 'Sign in again or refresh the board before trying again.', limited: 'Too many attempts to start or continue. Wait a few minutes and try again.' };
    if (why === 'version' && board?.v === Match.VERSION && !dailyPick) dailyCurrent = null;
    note = messages[why] || WHY[why] || WHY.away; screen = 'daily'; show('dailyTitle'); readDaily();
  }
  function startDaily(resume) {
    if (busy || !account) return;
    const board = dailySelected(), active = board?.active;
    if (resume && active && active.v !== Match.VERSION) {
      if (!/^[a-z0-9]{1,16}$/.test(active.v)) return;
      dailyContext(active.board);
      const url = new URL(location.pathname, location.href); url.searchParams.set('dailyRules', active.v); url.searchParams.set('dailyResume', '1');
      location.replace(url); return;
    }
    if (!resume) {
      if (!board || dailyPick || board.day !== dailyDay() || board.me || board.active) return;
      if (archive || board.v !== Match.VERSION) { location.replace(location.pathname + '?daily=open'); return; }
      if (!window.confirm('Start today’s only run? A daily match takes about 15–20 minutes.')) return;
    }
    busy = true; note = resume ? 'Continuing your run…' : 'Starting your run…'; show();
    if (resume) net.dailyResume(); else net.dailyStart(board.board);
  }
  function dailyChecking(m, match, predicted = false) {
    if (!dailyRoute && !playing()) return;
    if (localDaily?.game !== m.game) memoDaily({ game: m.game, board: m.n || dailyPick }, match);
    if (playing()) {
      if (match?.S?.phase === 'over' && match.S.result?.win >= 0) Sound.play(match.S.result.win === 0 ? 'win' : 'lose');
      stop();
    }
    dailyContext(m.n || dailyPick); screen = 'daily'; busy = false; note = dailyError = '';
    if (!predicted) { owns = ''; readDaily(); }
    if (predicted || !dailyShared) box.scrollTop = 0;
    show(predicted || !dailyShared ? 'dailyTitle' : undefined);
  }
  function boardLabel(d, boards) {
    const earlier = boards.some(q => q.day === d.day && q.board > d.board);
    const when = d.day === dailyDay() ? 'Today' : d.day === dailyDay() - 1 ? 'Yesterday' : Daily.day(d.day);
    return `${when}${earlier ? ' · Before the update' : ''}`;
  }
  function dailySheet(message) {
    const d = dailySelected(), r = dailyResult(d), active = d?.active?.game !== r?.game ? d?.active : null, n = d?.board || dailyPick, available = d?.boards || dailyCurrent?.boards || dailyView?.boards || [];
    const sub = d || Number.isInteger(r?.day) && r;
    const title = r || d?.me?.state === 'pending' ? 'Your daily result' : 'Daily match';
    const dates = available.length ? `<div class="daily-select"><label for="dailyBoard">Daily board</label><select id="dailyBoard"><option value="0" ${!dailyPick ? 'selected' : ''}>Current board</option>${available.filter((b, i) => i || b.day !== dailyDay() || b.board === dailyPick).map(b => `<option value="${b.board}" ${b.board === dailyPick ? 'selected' : ''}>${escape(boardLabel(b, available))}</option>`).join('')}${dailyPick && !available.some(b => b.board === n) ? `<option value="${n}" selected>${escape(d ? Daily.day(d.day) : 'Selected board')}</option>` : ''}</select></div>` : dailyPick && !busy && !net.seat ? btn('id="dailyMainB" class="plain"', 'Current board') : '';
    const start = active && !net.seat ? btn('id="dailyResumeB" class="big"', active.day === dailyDay() ? 'Continue today’s match' : 'Continue your daily match')
      : d?.board && !dailyPick && !d.me && !r ? account ? btn('id="dailyStartB" class="big"', archive || d.v !== Match.VERSION ? 'Update to start' : 'Start daily match') : btn('id="dailyAccountB" class="big"', 'Sign in or play as guest') : '';
    const player = account ? `<div class="account-line"><span>Playing as <bdi><b>${escape(account.name)}</b></bdi></span>${btn('id="accountB" class="plain"', 'Account')}</div>` : '';
    const checked = r?.state === 'checked', failed = r?.state === 'failed', place = checked && Daily.place(r), guest = checked && !r.eligible && !r.removed && d.day === dailyDay();
    const score = r && !failed ? `<section class="daily-result" aria-label="Score"><div class="daily-score"><strong>${Daily.points(r.score)}</strong><span>points<br>${r.won ? 'Win' : r.finished ? 'No win' : 'Unfinished'}</span></div><dl>${Daily.parts(r).map(([k, v]) => `<div><dt>${escape(k)}</dt><dd>${Daily.points(v)}</dd></div>`).join('')}</dl><ol class="daily-lamps" aria-label="Lamp condition by wave">${Daily.lamps(r).map((l, i) => `<li class="${l}" title="Wave ${i + 1}: ${l}"><span class="unseen">Wave ${i + 1}: ${l}</span></li>`).join('')}</ol></section>` : '';
    const result = !checked && !failed && (r || d?.me?.state === 'pending') ? '<p id="dailyOutcome" class="daily-status" role="status"><b>Being checked</b> · Only the replay judge’s score counts.</p>'
      : failed ? '<p id="dailyOutcome" class="daily-status" role="status"><b>We couldn’t check this run.</b> It won’t appear on the board.</p>'
      : checked ? `<p id="dailyOutcome" class="daily-status"><b>${place ? `Your place: #${place}` : r.removed ? 'This run is off the board.' : guest && r.place ? `You’d be #${r.place}.` : 'Not on the board.'}</b>${guest ? ` ${btn('id="linkB"', r.place ? 'Link a sign-in to take that place' : 'Link a sign-in to join the board')}` : ''}</p>${r.benchmark != null ? `<p>A computer in your seat scored <b>${Daily.points(r.benchmark)}</b>.</p>` : ''}${r.mismatch ? '<p class="note" role="status">The replay judge got a different result from your browser. The judge’s score counts.</p>' : ''}` : '';
    const share = r && !failed && sub ? (dailyShared ? `<section class="daily-share" aria-labelledby="dailyShareTitle"><h3 id="dailyShareTitle" tabindex="-1">Share your card</h3><canvas id="dailyImage" role="img" aria-label="Lampblack daily result card"></canvas>${account ? `<label for="dailyName"><input id="dailyName" type="checkbox" ${dailyNamed ? 'checked' : ''}> Include my game name</label>` : ''}<div class="daily-share-buttons">${btn('id="dailyCardB" disabled', navigator.share ? 'Share card' : 'Save picture')}${btn('id="dailyCopyB"', 'Copy text')}</div><textarea id="dailyShareText" rows="4" readonly aria-label="Result text and link"></textarea><p class="rule" id="dailyShareSay" role="status"></p></section>` : btn('id="dailyShareB" class="plain"', 'Share')) : '';
    const board = d ? `<section class="daily-board" aria-labelledby="dailyTop"><h3 id="dailyTop">${escape(boardLabel(d, d.boards))} · Top 100</h3><p class="rule">${Daily.points(d.played)} ${d.played === 1 ? 'player' : 'players'} started · ${d.final ? 'Final board' : 'Board so far'}</p>${d.top.length ? `<table aria-label="Daily leaderboard"><thead><tr><th scope="col">Place</th><th scope="col">Player</th><th scope="col">Points</th><th scope="col">Result</th><th scope="col">Leaks</th></tr></thead><tbody>${d.top.map(p => `<tr><td>${p.place}</td><th scope="row"><bdi>${escape(p.name)}</bdi></th><td>${Daily.points(p.score)}</td><td>${p.won ? 'Win' : 'No win'}</td><td>${p.leaks}</td></tr>`).join('')}</tbody></table>` : '<p>No checked, eligible scores yet.</p>'}</section>` : '';
    return `<small class="eyebrow">${sub ? escape(Daily.day(sub.day)) + ' · ' + escape(dailyPeople(sub.people)) : 'Lampblack · Quick match'}</small><h2 id="dailyTitle" tabindex="-1" ${result ? 'aria-describedby="dailyOutcome"' : ''}>${title}</h2>${message}<p id="dailyLive" class="rule" role="status"></p>${!result ? '<p class="daily-intro"><b>One run a day.</b> You and a computer ally against two computers. Your only run takes 15–20 minutes.</p>' : ''}${score}${result}${start}${share}${player}<p class="rule" id="dailyNext"></p>${dates}${board}<div class="acts">${btn(`id="dailyCloseB" class="plain" ${busy || net.seat ? 'disabled' : ''}`, 'Main menu')}${btn('id="dailyRefreshB" class="plain"', 'Refresh board')}</div>`;
  }
  function drawDailyCard() {
    const canvas = $('dailyImage'), board = dailySelected(), r = dailyResult(board); if (!canvas || !r) return;
    const sub = board || r, name = dailyNamed ? account?.name : '';
    const text = Daily.card(canvas, r, Daily.day(sub.day), dailyPeople(sub.people), name);
    $('dailyShareText').value = dailyText = text;
    dailyFile = null; $('dailyCardB').disabled = true;
    canvas.toBlob(blob => {
      if ($('dailyImage') !== canvas || dailyText !== text || !blob) return;
      dailyFile = new File([blob], `lampblack-daily-${new Date(sub.day * Daily.DAY).toISOString().slice(0, 10)}.png`, { type: 'image/png' });
      $('dailyCardB').disabled = false;
    });
  }
  function downloadDaily(file) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function shareDaily() {
    if (!dailyFile) return;
    const file = dailyFile, data = { title: 'Lampblack Daily', text: dailyText, files: [file] };
    if (navigator.share && navigator.canShare?.(data)) {
      try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    downloadDaily(file);
    if (navigator.share) {
      try { await navigator.share({ title: data.title, text: data.text }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    copyDaily('Picture download started. ');
  }
  async function copyDaily(prefix = '') {
    const say = $('dailyShareSay'), field = $('dailyShareText');
    try { await navigator.clipboard.writeText(field.value); say.textContent = `${prefix}Text copied.`; }
    catch { field.focus(); field.select(); say.textContent = `${prefix}Select and copy the result text.`; }
  }

  /* ---- the match ---- */
  const warnClose = e => { if (!rankedEnd) { e.preventDefault(); e.returnValue = true; } };
  const canLeaveRanked = () => rankedEnd || window.confirm('Leave this ranked match? Leaving counts as a loss, even if your team wins.');
  const resultHead = win => win === 0 ? 'Your team wins' : win === 1 ? 'The rivals win' : 'A draw';
  const scores = V => `<table><thead><tr><th scope="col">Player</th><th scope="col">Beaten</th><th scope="col">Let through</th><th scope="col">Raiders</th><th scope="col">Plunder</th></tr></thead><tbody>${V.players.map(p => `<tr><td class="${p.team ? 'them' : 'us'}">${escape(p.name)}, ${KIN[p.people].kin.toLowerCase()}</td><td>${p.stats.kills}</td><td>${p.stats.leaks}</td><td>${p.stats.raids}</td><td>${p.stats.plunder}</td></tr>`).join('')}</tbody></table>`;
  function matchEnd(how, result) {
    if (how === 'disputed' || (net.card?.mode || net.seat?.mode) === 'ranked') {
      const m = net.match, you = net.card?.you ?? net.seat?.you;
      rankedEnd = result; owns = ''; busy = false;
      removeEventListener('beforeunload', warnClose);
      if (how === 'done') rating = { ...rating, mmr: result.after, played: result.played };
      if (!playing() || m?.S?.phase !== 'over') {
        stop(); box.hidden = $('menu').hidden = true; showRankedResult(m, you);
      } else if (!$('over').hidden) showRankedResult(m, you);
    } else {
      if (how === 'split') G.toast('The browsers worked out different matches, so this one was stopped.', 'bad');
      if (playing()) ended = how;
    }
  }
  function showRankedResult(m, you, reveal) {
    const sheet = $('over'), result = rankedEnd, first = sheet.hidden;
    if (first) {
      Sound.tense = 0; box.replaceChildren();
      sheet.innerHTML = `<h2 id="rankedResultTitle" tabindex="-1">Ranked match ended</h2><p class="ranked-summary" role="status"></p>${m?.S?.phase === 'over' ? Best.card(m.look()) + scores(m.look()) : ''}<div class="acts ranked-acts">${btn('id="queueAgainB" class="big"', 'Play again')}${btn('id="leaderboardB" class="plain"', 'Leaderboard')}${btn('id="toMenu" class="plain"', 'Main menu')}</div>`;
      for (const id of ['queueAgainB', 'leaderboardB', 'toMenu']) $(id).onclick = () => {
        if (!canLeaveRanked()) return;
        net.leave(); stop(); sheet.replaceChildren(); owns = ''; note = ''; busy = false;
        if (id === 'leaderboardB') openBoard(); else if (id === 'toMenu') hide(); else { lobby('onlineTitle'); mode = 'ranked'; again(); }
      };
      if (reveal) reveal(); else sheet.hidden = false;
    }
    const title = $('rankedResultTitle'), delta = sheet.querySelector('.ranked-summary');
    if (result) delta.id = 'ratingDelta';
    if (!result) delta.textContent = 'Waiting for the server to confirm this result and save your rating…';
    else if (result.k !== 'done') {
      const why = result.reason === 'mismatch' ? 'Players reported different results or match states.' : result.reason === 'missing' ? 'The server did not receive every required result.' : 'The server could not verify the result.';
      title.textContent = 'Ranked match disputed'; delta.textContent = `${why} Your MMR is on hold while the replay is checked.`;
    } else {
      const win = result.win < 0 ? -1 : result.win === (you >> 1) ? 0 : 1;
      const why = { leaver: 'Leaving counted as a loss.', protected: 'A teammate left, so your rating loss was reduced.', forfeit: 'A side forfeited by leaving the match.', settled: 'A disputed result was resolved.' };
      title.textContent = result.reason === 'leaver' ? 'You left the match' : result.reason === 'forfeit' && win === 0 ? 'You win by forfeit' : resultHead(win);
      delta.textContent = `${result.before} to ${result.after} MMR (${result.delta > 0 ? '+' : ''}${result.delta}). ${placed(result.played)}.${why[result.reason] ? ' ' + why[result.reason] : ''}`;
      if (!playing() && result.reason !== 'leaver' && win >= 0) Sound.play(win === 0 ? 'win' : 'lose');
    }
    if (first) title.focus();
  }
  function play(m) {
    ended = rankedEnd = null; box.hidden = true; let was = null;
    const ranked = net.card?.mode === 'ranked';
    const daily = net.card?.mode === 'daily';
    if (ranked) addEventListener('beforeunload', warnClose);
    if (daily) dailyShared = false;
    line = {
      send: c => net.send(c), get view() { return m.look(); }, get alpha() { return m.alpha; },
      run(dt) { const f = m.fast; m.advance(dt); if (f && !m.fast) setTimeout(() => { if (playing() && G.playing) { Sound.tense = m.S.phase === 'battle'; G.panel(); } }, 0); if (m.S.phase === 'over' && was !== 'over') { was = 'over'; const w = m.S.result.win; if (!m.events.some(e => e.e === 'over')) m.events.push({ e: 'over', win: w < 0 ? w : w ^ m.seat >> 1 }); m.stale = true; } return m.look(); },
      quit() {
        if (daily) { if (!net.dailyOut && window.confirm('End this daily run? You cannot start it again. Only finished waves count if you leave.')) { memoDaily(net.seat, m, false); net.finishDaily(); $('paused').hidden = true; strip(); } }
        else if (!ranked || canLeaveRanked()) { net.leave(); stop(); hide(); }
      },
      over(sheet, reveal) { // the same result table, with the way back to the room
        if (ranked) return showRankedResult(m, m.seat, reveal);
        if (daily) { if (net.seat) dailyChecking({ game: net.seat.game, n: net.seat.board }, m, true); return; }
        const V = m.look(), r = V.result, [a, b] = V.teams, by = { core: '', leaks: 'Lamp health tied. Fewer leaks decided the match.', kills: 'Lamp health and leaks tied. More kills decided the match.', earned: 'Lamp health, leaks, and kills tied. More oil earned decided the match.', draw: 'Both teams finished equal on lamp health, leaks, kills, and oil earned.' };
        Sound.tense = 0; if (r.win >= 0) Sound.play(r.win === 0 ? 'win' : 'lose');
        const queued = net.card && net.card.mode === 'queue';
        sheet.innerHTML = `<h2>${resultHead(r.win)}</h2>${Best.card(V, by[r.by])}${scores(V)}<div class="acts">${btn(`class="big" id="${queued ? 'queueAgainB' : 'toRoom'}"`, queued ? 'Play again' : 'Back to the room')}${btn('class="plain" id="toMenu"', 'Main menu')}</div>`;
        reveal(); $(queued ? 'queueAgainB' : 'toRoom').onclick = () => { if (queued) net.leave(); stop(); lobby(); if (queued) again(); }; $('toMenu').onclick = () => { net.leave(); stop(); hide(); };
      }
    };
    G.begin(m.look(), line); strip();
  }
  function stop() { removeEventListener('beforeunload', warnClose); line = null; strip(); G.home(); if (net.card && !net.card.on) $('menu').hidden = true; }
  // One line under the lamps when something about the connection matters.
  function strip() {
    const el = $('wire'), m = net && net.match; let say = '';
    if (playing() && G.playing && m && m.S.phase !== 'over') {
      const off = m.start.seats.map((s, i) => s.on && i !== m.seat && !net.here[i] && !m.S.players[i].ai ? Match.plain(s.name) : '').filter(Boolean);
      if (net.dailyOut) say = net.live ? 'Ending your daily run…' : 'Reconnecting to end your run…';
      else if (!net.live) say = net.seat?.mode === 'daily' ? 'Reconnecting… Drops share a 5-minute limit.' : 'Reconnecting…'; else if (m.fast) say = `Catching up, ${Math.max(0, Math.ceil(m.behind * Sim.CFG.DT))} s to go`; else if (off.length) say = `${off.join(' and ')} lost the connection`;
      if (ended === 'split') say = 'This match was stopped';
    }
    if (el.textContent !== say) el.textContent = say; el.hidden = !say;
    if (playing() && G.playing && m) { const names = m.start.seats.map((s, i) => s.on && !m.S.players[i].ai).join(); if (names !== strip.names) { strip.names = names; m.stale = true; } }
    if (ended === 'split' && playing()) { stop(); note = 'The browsers worked out different matches, so that one was stopped. Its log is kept to find out why.'; show(); }
  }
  // In a hidden tab the page draws nothing, but the match keeps up, so coming back is quick.
  function away() { const t = setInterval(() => { if (!document.hidden || !playing()) return clearInterval(t); const m = net.match; if (m) { m.fast = true; m.advance(0); } }, 1000); }
})();
