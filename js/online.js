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
  const scope = seat => account && (seat.mode === 'queue' || seat.mode === 'ranked') ? `account:${account.id}` : `seat:${seat.room}:${seat.you}`;
  function claim(which) { owns = which; if (channel) channel.postMessage({ k: 'claim', owner, scope: owns }); }

  function open() {
    G = window.Lampblack; box = $('online');
    net = new Net(URL_, { get: () => get(KEEP, TAB), set: v => set(KEEP, v, TAB) }, {
      card: c => { busy = false; wait = null; set(QUEUE, null, TAB); claim(scope({ mode: c.mode, room: c.id, you: c.you })); if (c.on) return; note = ''; if (!playing()) show(); },
      credentials: m => {
        clearRank(); account = { id: m.id, key: m.key, name: m.name }; set(ACCOUNT, account); credentials = m.recovery ? { recovery: m.recovery } : null;
        recoverText = ''; busy = false; screen = ''; note = '';
        if (get(ACCOUNT)?.key !== account.key) note = 'This browser could not save your sign-in key. ' + (credentials ? 'Keep the code to recover after leaving.' : 'Sign in again next time.');
        else if (channel) channel.postMessage({ k: 'credentials', id: m.id });
        show();
      },
      choose: () => { busy = false; screen = 'name'; note = ''; show('myName'); },
      linked: () => { busy = false; screen = 'account'; note = 'Sign-in linked. Use it on another device to play as ' + account.name + '.'; show('linkB'); },
      account: m => { account = { ...net.identity, name: m.name }; set(ACCOUNT, account); if (!net.queued && !net.operation) busy = false; },
      rating: m => { rating = m; if (!box.hidden && !credentials && !net.card && !net.seat && !net.queued && !screen) show(); },
      leaderboard: m => { board = m; boardLoading = false; if (screen === 'board' && !box.hidden) { note = ''; show(); } },
      waiting: m => {
        wait = { ...m, at: Date.now() }; busy = false; screen = ''; note = '';
        if (m.offer && m.mode !== 'ranked' && net.acceptBots()) busy = true; // a server from before the 15 seconds still asks; an unranked match needs no asking
        show();
      },
      cancelled: () => { wait = null; owns = ''; set(QUEUE, null, TAB); busy = false; note = 'Search cancelled.'; lobby(); },
      deleted: () => { if (channel && account) channel.postMessage({ k: 'deleted', id: account.id }); clearRank(); account = null; credentials = null; owns = ''; set(ACCOUNT, null); set(KEEP, null, TAB); screen = ''; busy = false; deleteConfirm = false; note = 'Account deleted. Its devices and sign-ins have been disconnected.'; lobby(); },
      begin: play, end: matchEnd,
      no: (why, request) => {
        if (request === 'leaderboard') {
          boardLoading = false;
          if (screen === 'board' && !box.hidden) { note = 'Leaderboard requested too often. Try again in a moment.'; show(); }
          return;
        }
        const ranked = wait?.mode === 'ranked' || mode === 'ranked' && !!get(QUEUE, TAB);
        busy = boardLoading = false; wait = null; owns = ''; set(QUEUE, null, TAB);
        if (rating && why === 'rankedPaused') rating.paused = true;
        if (rating && why === 'rankedBlocked') rating.blocked = true;
        note = why === 'limited' && ranked ? 'Too many ranked search requests. Wait a few minutes before trying again.' : WHY[why] || WHY.away;
        if (request === 'revoked' && account) {
          if (get(ACCOUNT)?.key === account.key) set(ACCOUNT, null);
          clearRank(); account = get(ACCOUNT); net.identity = account; credentials = null; screen = '';
          note = 'This device key is no longer valid. Sign in again or use your recovery code.';
          if (!account) loadProviders();
        }
        if (screen === 'return' || (screen === 'name' && !net.choosing)) { screen = account ? 'account' : ''; if (!account) loadProviders(); }
        if (playing()) stop(); show();
      },
      lost: () => { if (playing()) strip(); else if (net.card || net.queued) { note = 'Reconnecting… Your place is held for 30 seconds.'; show(); } }, back: () => { if (playing()) strip(); else if (net.card) show(); },
      refused: why => G.toast(why, 'bad'), renamed: G.renamed
    }, account);
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('lampblack-online');
      channel.onmessage = e => {
        const m = e.data;
        if (m && (m.k === 'credentials' || m.k === 'deleted')) {
          if (account && account.id === m.id && owns === `account:${m.id}`) { net.leave(false); owns = ''; wait = null; busy = false; if (playing()) stop(); }
          const current = get(ACCOUNT);
          if (current?.id !== account?.id || current?.key !== account?.key) clearRank();
          account = current; credentials = null; set(QUEUE, null, TAB);
          if (!net.card && !net.queued) { net.leave(false); net.identity = account; }
          if (!box.hidden) screen ? show() : lobby();
        }
        if (m && m.k === 'probe' && owns && m.scope === owns) channel.postMessage({ k: 'owned', owner, to: m.owner });
        if (m && ((m.k === 'claim' && m.owner !== owner && owns && m.scope === owns) || (m.k === 'owned' && m.to === owner))) {
          duplicate = true; owns = ''; net.leave(false); busy = false; wait = null; set(QUEUE, null, TAB);
          if (playing()) stop(); note = 'Online play is open in another tab. Choose Find a match here only if you want to move it to this tab.'; show();
        }
      };
    }
    box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Online play');
    $('play').onclick = () => { Sound.play('tap'); note = ''; lobby('onlineTitle'); };
    $('friends').onclick = () => { Sound.play('tap'); note = ''; screen = 'friends'; show('onlineTitle'); };
    $('play').disabled = $('friends').disabled = false;
    box.onclick = press; box.onsubmit = e => { e.preventDefault(); if (e.target.id === 'joinForm') join(); else if (e.target.id === 'registerForm') register(); else if (e.target.id === 'recoverForm') recover(); };
    box.oninput = e => { if (e.target.id === 'roomCode') { const v = letters(e.target.value); if (v !== e.target.value) e.target.value = v; code = v; $('joinB').disabled = v.length < 5 || busy; } if (e.target.id === 'myName') set(NAME, Array.from(e.target.value).slice(0, 16).join('')); if (e.target.id === 'recoverCode') recoverText = e.target.value; };
    setInterval(() => { strip(); if ($('waitTime') && wait) { $('waitTime').textContent = elapsed(); if ($('fillSay')) $('fillSay').textContent = fill(); } }, 500);
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); else net.check(); });
    const asked = letters(new URLSearchParams(location.search).get('room') || ''), kept = get(KEEP, TAB), queued = get(QUEUE, TAB);
    if (asked.length === 5) code = asked;
    // Duplicated tabs ask the live owner before authenticating; reloads have no live owner.
    if ((kept && (!asked || asked === kept.room || kept.match)) || (queued && account && !asked)) {
      const which = kept ? scope(kept) : `account:${account.id}`;
      if (channel) channel.postMessage({ k: 'probe', owner, scope: which });
      setTimeout(() => {
        if (duplicate) return;
        claim(which);
        if (kept ? net.resume() : (mode = queued.mode || 'queue', net.queue(queued.people, mode), true)) { busy = true; note = kept ? 'Returning to your match…' : 'Returning to your search…'; show(); }
      }, channel ? 150 : 0);
    }
    if (asked.length === 5) { screen = 'friends'; show(); }
    const result = new URLSearchParams(location.search).get('signin');
    if (result) history.replaceState(null, '', location.pathname);
    if (!asked && !kept && !queued) {
      if (result && !get(PENDING, TAB)) {
        note = 'Return to the game where you started sign-in. On iPhone, open Lampblack from the Home Screen.';
        screen = 'elsewhere'; show();
      } else if (result === 'error') cancelSignIn('Sign-in cancelled. Your account has not changed.');
      else resumeSignIn();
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
    if (!box.hidden && (screen === 'link' || (!screen && !account && !net.card))) show();
  }
  function options() {
    if (checking) return '<p class="rule" role="status">Checking sign-in options…</p>';
    if (!providers?.length) return `<p class="rule" role="status">Sign-in services are unavailable. ${btn('id="retryB" class="link"', 'Try again')}</p>`;
    return `<div class="services">${providers.map(id => btn(`data-service="${id}" ${busy ? 'disabled' : ''}`, (account ? 'Link ' : 'Continue with ') + SERVICES[id])).join('')}</div>`;
  }
  function cancelSignIn(message) {
    set(PENDING, null, TAB); busy = false; note = message;
    if (account) { screen = 'account'; show('linkB'); } else lobby('guestB');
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
    if (focus && $(focus) && !$(focus).disabled) { $(focus).focus(); if ($(focus).setSelectionRange) $(focus).setSelectionRange(99, 99); }
  }
  const face = k => { const p = KIN[k] ? k : 'night'; return p + '_' + { kiln: 'breaker', glass: 'gun', night: 'burst', due: 'mender' }[p]; };
  function hide() { box.hidden = true; $('menu').hidden = false; note = ''; screen = ''; credentials = null; recoverText = ''; $('play').focus(); }
  function register() { if (busy) return; const name = $('myName').value.normalize('NFC'); if (!/^[\p{L}\p{N}_-]{3,16}$/u.test(name)) { note = WHY.name; show(); return; } busy = true; note = ''; net.register(name); show(); }
  function recover() { if (busy) return; busy = true; note = ''; net.leave(false); net.recover(recoverText); show(); }
  function roomName() { if ($('roomName')) set(NAME, $('roomName').value.slice(0, 14)); }
  function join() { const v = letters($('roomCode').value); if (v.length < 5 || busy) return; roomName(); busy = true; note = ''; code = v; net.join(v, me()); show(); }
  function press(e) {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset; Sound.play('tap');
    if (b.id === 'credentialsDoneB') { credentials = null; note = ''; show(); }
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
    else if (b.id === 'onlineBackB') { if (busy || net.choosing) net.leave(); busy = false; recoverText = ''; note = ''; lobby('accountB'); }
    else if (b.id === 'deleteB') { deleteConfirm = true; show(); }
    else if (b.id === 'deleteConfirmB') { claim(`account:${account.id}`); busy = true; note = ''; net.deleteAccount(); show(); }
    else if (b.id === 'rankedB' || b.id === 'unrankedB') { mode = b.id === 'rankedB' ? 'ranked' : 'queue'; note = ''; show(); }
    else if (b.id === 'leaderboardB') openBoard();
    else if (b.id === 'boardBackB') { note = ''; lobby('leaderboardB'); }
    else if (b.id === 'queueB') { claim(`account:${account.id}`); set(QUEUE, { people: G.pref.people, mode }, TAB); busy = true; note = ''; if (!net.identity || net.identity.id !== account.id || net.identity.key !== account.key) net.auth(account); net.queue(G.pref.people, mode); show('cancelB'); }
    else if (b.id === 'cancelB') { if (net.queued) { busy = true; note = 'Leaving search…'; net.cancel(); show(); } }
    else if (b.id === 'acceptBotsB') { if (net.acceptBots()) { busy = true; note = 'Starting match…'; show('cancelB'); } }
    else if (b.id === 'waitMoreB') { if (net.waitMore()) { wait.offer = false; show('cancelB'); } }
    else if (d.queueKin) { G.pref.people = d.queueKin; show(); }
    else if (b.id === 'makeB') { roomName(); busy = true; note = ''; net.make({ ...me(), n: G.pref.waves }); show(); }
    else if (b.id === 'closeB') { net.leave(); busy = false; hide(); }
    else if (b.id === 'reloadB') location.reload();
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
      sheet.innerHTML = `<h2 id="rankedResultTitle" tabindex="-1">Ranked match ended</h2><p class="ranked-summary" role="status"></p>${m?.S?.phase === 'over' ? scores(m.look()) : ''}<div class="acts ranked-acts">${btn('id="queueAgainB" class="big"', 'Find another match')}${btn('id="leaderboardB" class="plain"', 'Leaderboard')}${btn('id="toMenu" class="plain"', 'Main menu')}</div>`;
      for (const id of ['queueAgainB', 'leaderboardB', 'toMenu']) $(id).onclick = () => {
        if (!canLeaveRanked()) return;
        net.leave(); stop(); sheet.replaceChildren(); owns = ''; note = ''; busy = false;
        if (id === 'leaderboardB') openBoard(); else if (id === 'toMenu') hide(); else lobby('onlineTitle');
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
    if (ranked) addEventListener('beforeunload', warnClose);
    line = {
      send: c => net.send(c), get view() { return m.look(); }, get alpha() { return m.alpha; },
      run(dt) { const f = m.fast; m.advance(dt); if (f && !m.fast) setTimeout(() => { if (playing() && G.playing) { Sound.tense = m.S.phase === 'battle'; G.panel(); } }, 0); if (m.S.phase === 'over' && was !== 'over') { was = 'over'; const w = m.S.result.win; if (!m.events.some(e => e.e === 'over')) m.events.push({ e: 'over', win: w < 0 ? w : w ^ m.seat >> 1 }); m.stale = true; } return m.look(); },
      quit() { if (!ranked || canLeaveRanked()) { net.leave(); stop(); hide(); } },
      over(sheet, reveal) { // the same result table, with the way back to the room
        if (ranked) return showRankedResult(m, m.seat, reveal);
        const V = m.look(), r = V.result, [a, b] = V.teams, by = { core: `Lamp health decided the match. Yours: ${a.core}; rivals: ${b.core}.`, leaks: 'Lamp health tied. Fewer leaks decided the match.', kills: 'Lamp health and leaks tied. More kills decided the match.', earned: 'Lamp health, leaks, and kills tied. More oil earned decided the match.', draw: 'Both teams finished equal on lamp health, leaks, kills, and oil earned.' };
        Sound.tense = 0; if (r.win >= 0) Sound.play(r.win === 0 ? 'win' : 'lose');
        const queued = net.card && net.card.mode === 'queue';
        sheet.innerHTML = `<h2>${resultHead(r.win)}</h2><p>${by[r.by]}</p>${scores(V)}<div class="acts">${btn(`class="big" id="${queued ? 'queueAgainB' : 'toRoom'}"`, queued ? 'Find another match' : 'Back to the room')}${btn('class="plain" id="toMenu"', 'Main menu')}</div>`;
        reveal(); $(queued ? 'queueAgainB' : 'toRoom').onclick = () => { if (queued) net.leave(); stop(); lobby(); }; $('toMenu').onclick = () => { net.leave(); stop(); hide(); };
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
