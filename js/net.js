/* Lampblack online transport. Browser and Node 24 use the same WebCrypto and WebSocket APIs. */
(function (root) {
  'use strict';
  const Match = root.Match || require('./match.js'), Daily = root.Daily || require('./daily.js');
  const QUIET = 12000, time = () => Date.now(), utf8 = s => new TextEncoder().encode(s);
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  const bytes = s => Uint8Array.from(s.match(/../g), b => parseInt(b, 16));
  const seedOK = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
  const identityOK = a => a && Number.isSafeInteger(a.id) && a.id > 0 && seedOK(a.key);
  const matchmade = mode => mode === 'queue' || mode === 'ranked' || mode === 'daily';
  async function signer(seed) {
    const key = await root.crypto.subtle.importKey('pkcs8', bytes('302e020100300506032b657004220420' + seed), 'Ed25519', true, ['sign']);
    const jwk = await root.crypto.subtle.exportKey('jwk', key);
    const raw = atob(jwk.x.replace(/-/g, '+').replace(/_/g, '/'));
    return { key, publicKey: hex(Uint8Array.from(raw, c => c.charCodeAt(0))) };
  }
  async function proof(seed, k, nonce) {
    const s = await signer(seed);
    return { publicKey: s.publicKey, proof: hex(new Uint8Array(await root.crypto.subtle.sign('Ed25519', s.key, utf8('lampblack:' + k + ':' + nonce)))) };
  }
  async function backProof(key, nonce) {
    const hash = await root.crypto.subtle.digest('SHA-256', utf8(key));
    const secret = await root.crypto.subtle.importKey('raw', hash, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(new Uint8Array(await root.crypto.subtle.sign('HMAC', secret, utf8('lampblack:back:' + nonce))));
  }

  class Net {
    /* keep: {get(), set(seat)}; identity is optional and does not open a connection. */
    constructor(url, keep, on, identity) {
      this.url = url; this.keep = keep || { get: () => null, set() {} }; this.on = on || {};
      this.identity = identityOK(identity) ? { id: identity.id, key: identity.key } : null;
      this.ws = this.card = this.match = this.seat = null; this.here = [true, true, true, true];
      this.live = false; this.gone = true; this.tries = 0; this.sent = this.heard = 0;
      this.timer = this.pulse = null; this.queued = false; this.nonce = null; this.authenticated = false;
      this.dailyAt = 0;
    }
    tell(what, ...v) { if (this.on[what]) this.on[what](...v); }
    get waiting() { return !this.gone && !this.live; }
    make(me) { this.open({ k: 'new', v: Match.VERSION, ...me }); }
    join(room, me) { this.open({ k: 'join', v: Match.VERSION, room, ...me }); }
    signIn(token, link = false) {
      if (link && !this.identity) { this.tell('no', 'invalid'); return false; }
      this.operation = { k: link ? 'link' : 'signin', token }; this.activate(); return this.flush();
    }
    register(name) {
      if (typeof name !== 'string' || !/^[\p{L}\p{N}_-]{3,16}$/u.test(name.normalize('NFC'))) { this.tell('no', 'name'); return Promise.resolve(false); }
      this.operation = { k: this.choosing ? 'name' : 'register', name: name.normalize('NFC') }; this.activate(); return this.flush();
    }
    auth(identity) {
      if (!identityOK(identity)) { this.tell('no', 'invalid'); return Promise.resolve(false); }
      if (this.authenticated && this.identity.id === identity.id && this.identity.key === identity.key) return this.flush();
      this.identity = { id: identity.id, key: identity.key }; this.wantAuth = true; this.authenticated = false; this.activate(); return this.flush();
    }
    async recover(code) {
      const normal = typeof code === 'string' ? code.toUpperCase().replace(/[\s-]/g, '') : '';
      if (!/^[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{20}$/.test(normal)) { this.tell('no', 'invalid'); return false; }
      try {
        const key = hex(new Uint8Array(await root.crypto.subtle.digest('SHA-256', utf8('lampblack:recovery:' + normal))));
        this.operation = { k: 'recover', key }; this.activate(); return this.flush();
      } catch (e) { this.tell('no', 'crypto'); return false; }
    }
    deleteAccount() {
      if (!this.identity) { this.tell('no', 'invalid'); return Promise.resolve(false); }
      this.operation = { k: 'delete' }; this.activate(); return this.flush();
    }
    queue(people, mode = 'queue') { this.people = people; this.queueMode = mode; this.queued = true; this.queueSent = false; this.activate(); this.flush(); }
    leaderboard() {
      if (!this.identity) { this.tell('no', 'invalid'); return Promise.resolve(false); }
      this.wantLeaderboard = true; this.activate(); return this.flush();
    }
    daily(n = 0) {
      if (this.dailySent?.k === 'daily' && this.dailySent.n === n) { this.dailyWanted = null; return; }
      this.dailyWanted = { k: 'daily', n }; this.activate(); this.flush();
    }
    dailyStart(n) { this.dailyAction = { k: 'dailyStart', v: Match.VERSION, n }; this.activate(); this.flush(); }
    dailyResume() { this.dailyAction = { k: 'dailyResume', v: Match.VERSION }; this.activate(); this.flush(); }
    finishDaily() { this.dailyOut = true; this.remember({ out: true }); this.flush(); }
    cancel() {
      this.queued = false; this.queueSent = false;
      if (!this.authenticated || !this.ws || this.ws.readyState !== 1) { this.leave(); this.tell('cancelled'); return; }
      this.cancelling = true; this.say({ k: 'cancel' });
    }
    acceptBots() { return this.say({ k: 'acceptBots' }); }
    waitMore() { return this.say({ k: 'wait' }); }
    resume() {
      const k = this.keep.get();
      if (!k || !k.room || !k.key || k.v !== Match.VERSION || (matchmade(k.mode) && !this.identity)) { if (k) this.keep.set(null); return false; }
      this.seat = k; this.dailyOut = k.mode === 'daily' && k.out;
      if (k.match) { try { this.match = this.fresh(k.you, k); this.match.load(k.match); this.match.fast = true; } catch (e) { this.match = null; } }
      this.open(null); return true;
    }
    activate() { if (this.gone) this.open(null); }
    open(first) {
      if (first) { this.wantAuth = this.wantLeaderboard = false; this.dailySent = this.dailyWanted = this.dailyAction = null; }
      const previous = this.ws; this.ws = null; if (previous) try { previous.close(); } catch (e) {}
      this.gone = false; this.live = this.finished = false; this.first = first; this.connect(); clearInterval(this.pulse);
      this.pulse = setInterval(() => {
        if (this.ws && time() - this.heard > (this.ws.readyState ? QUIET : QUIET / 2)) this.drop(this.ws);
        else if (this.dailySent?.k === 'daily' && time() - this.dailyAt > 6000) { this.dailySent = null; this.tell('no', 'away', 'daily'); this.flush(); }
      }, 2000);
    }
    connect() {
      clearTimeout(this.timer); this.heard = time(); this.nonce = null; this.authenticated = false; this.authSent = this.backSent = this.queueSent = this.boardSent = false;
      let ws; try { ws = this.ws = new root.WebSocket(this.url); } catch (e) { return this.drop(null); }
      ws.onopen = () => { if (ws === this.ws && this.first) this.say(this.first); };
      ws.onmessage = e => {
        if (ws !== this.ws) return; this.heard = time(); let m;
        try { m = JSON.parse(e.data); } catch (x) { return; }
        this.take(m); if (time() - this.sent > 5000) this.say({ k: 'hi' });
      };
      ws.onclose = ws.onerror = () => this.drop(ws);
    }
    async flush() {
      if (this.signing || !this.ws || this.ws.readyState !== 1 || this.gone || this.first) return false;
      const ws = this.ws, op = this.operation; let m, nonce;
      try {
        if (op && ['register', 'signin', 'name'].includes(op.k)) { this.operation = null; this.nonce = null; this.uncertain = true; return this.say(op); }
        const device = op && (op.k === 'delete' || op.k === 'link');
        const needsAccount = this.queued || matchmade(this.seat?.mode) || device || this.wantAuth || this.wantLeaderboard || this.dailyWanted || this.dailyAction;
        const k = op?.k === 'recover' ? 'recover' : this.identity && needsAccount && !this.authenticated ? 'auth' : device ? op.k : this.seat && !this.backSent ? 'back' : null;
        if (k) {
          if (!this.nonce || (k === 'auth' && this.authSent)) return false;
          nonce = this.nonce; this.nonce = null; this.signing = true;
          if (k === 'back') m = { k, room: this.seat.room, v: Match.VERSION, n: this.match ? this.match.lines : 0, ...(this.seat.game != null ? { game: this.seat.game } : {}), proof: await backProof(this.seat.key, nonce) };
          else m = { k, ...(k === 'recover' ? {} : { id: this.identity.id }), ...await proof(k === 'recover' ? op.key : this.identity.key, k, nonce) };
          if (ws !== this.ws || this.gone) return false;
          if (k === 'link') m.token = op.token;
          if (k === 'recover' || k === 'delete' || k === 'link') { this.operation = null; this.uncertain = true; }
          if (k === 'auth') this.authSent = true;
          if (k === 'back') this.backSent = true;
          return this.say(m);
        }
        if (this.queued && this.authenticated && !this.queueSent && !this.seat) {
          this.queueSent = true;
          return this.say({ k: 'queue', v: Match.VERSION, people: this.people, ...(this.queueMode === 'queue' ? {} : { mode: this.queueMode }) });
        }
        if (this.wantLeaderboard && this.authenticated && !this.boardSent && !this.dailySent) { this.boardSent = true; return this.say({ k: 'leaderboard' }); }
        if (this.dailyOut && this.live && this.card?.mode === 'daily' && !this.dailySent) {
          this.dailySent = { k: 'out', n: this.seat.board }; return this.say({ k: 'out' });
        }
        if (this.dailySent || this.seat || this.queued) return false;
        if (this.dailyAction && !this.boardSent && this.authenticated) {
          this.dailySent = this.dailyAction; this.dailyAction = null; return this.say(this.dailySent);
        }
        if (this.dailyWanted && !this.boardSent && (!this.identity || this.authenticated)) {
          this.dailyAt = time(); this.dailySent = this.dailyWanted; this.dailyWanted = null; return this.say(this.dailySent);
        }
        return false;
      } catch (e) { if (ws === this.ws) { this.leave(); this.tell('no', 'crypto'); } return false; }
      finally { this.signing = false; if (nonce && this.nonce && !this.gone) queueMicrotask(() => this.flush()); }
    }
    check() { if (this.ws && time() - this.heard > QUIET / 2) this.drop(this.ws); }
    drop(ws) {
      if (ws !== this.ws) return; this.ws = null; if (ws) try { ws.close(); } catch (e) {}
      if (this.gone) return;
      const was = this.live, daily = this.dailySent; this.live = this.authenticated = false; this.dailySent = null;
      if (daily?.k === 'daily') this.dailyWanted ||= daily;
      else if (daily?.k && daily.k !== 'out') this.dailyWanted ||= { k: 'daily', n: daily.n || 0 };
      if (was || this.queued || daily || this.dailyWanted || this.dailyAction) this.tell('lost', daily?.k);
      // A successful register/recovery may already have rotated credentials. Never repeat it after a lost reply.
      if (this.uncertain) { this.uncertain = false; this.operation = null; this.leave(); this.tell('no', 'uncertain'); return; }
      if (this.choosing) { this.leave(false); this.tell('no', 'signin'); return; }
      if (this.cancelling) { this.leave(); this.tell('cancelled'); return; }
      if (this.finished && !this.wantLeaderboard) { this.gone = true; clearTimeout(this.timer); clearInterval(this.pulse); return; }
      // Someone in a match keeps trying, because the match outlives a restart of the server. A place in the queue is held for 30 seconds. Anyone else is told soon.
      if (!this.seat && this.tries >= (this.placed ? 12 : 3)) { const request = this.dailyWanted?.k || this.dailyAction?.k; this.leave(); this.tell('no', 'away', request); return; }
      this.timer = setTimeout(() => this.connect(), Math.min(4000, 300 * 1.6 ** Math.min(8, this.tries++)));
    }
    say(m) {
      if (!this.ws || this.ws.readyState !== 1) return false;
      try { this.sent = time(); this.ws.send(JSON.stringify(m)); return true; } catch (e) { this.drop(this.ws); return false; }
    }
    leave(notify = true) {
      this.gone = true; this.live = this.choosing = false; if (notify) this.say({ k: this.queued && !this.card ? 'cancel' : 'out' });
      clearTimeout(this.timer); clearInterval(this.pulse); const ws = this.ws; this.ws = null; if (ws) try { ws.close(); } catch (e) {}
      this.match = this.card = this.seat = this.first = this.operation = this.last = null; this.tries = 0; this.queued = this.queueSent = this.uncertain = this.authenticated = this.wantAuth = this.wantLeaderboard = this.cancelling = this.placed = false; this.keep.set(null);
      this.dailySent = this.dailyWanted = this.dailyAction = null; this.dailyOut = false;
    }
    fresh(you, kept) {
      const track = this.seat?.mode === 'daily' ? { lamps: kept?.lamps || '', core: kept?.match.S.teams[0].core ?? 2000 } : null;
      const m = new Match(you, {
        move: s => this.say({ k: 'cmd', s }), print: (w, h) => this.say({ k: 'fp', w, h }),
        end: (h, win) => { if (track) this.tell('dailyEnd', this.seat, m); this.last = { h, win }; this.say({ k: 'end', h, win }); },
        save: match => {
          if (!this.seat) return;
          if (track) Daily.mark(track, match.S);
          this.remember(track ? { match, lamps: track.lamps } : { match });
        }, refused: why => this.tell('refused', why), renamed: (a, b) => this.tell('renamed', a, b)
      });
      if (track) m.daily = (finished = m.S.phase === 'over') => Daily.result(m.S, track, finished);
      return m;
    }
    begin() { if (!this.match.begun) { this.match.begun = true; this.tell('begin', this.match); } }
    remember(more) { this.seat = { ...this.seat, ...more }; this.keep.set(this.seat); }
    take(m) {
      const up = () => { const was = this.live; this.live = true; this.tries = 0; this.first = null; if (!was) this.tell('back'); };
      switch (m.k) {
        case 'challenge': if (seedOK(m.nonce)) { this.nonce = m.nonce; this.flush(); } break;
        case 'choose': this.uncertain = false; this.choosing = true; this.tell('choose'); break;
        case 'linked': this.uncertain = false; this.tell('linked'); break;
        case 'credentials':
          this.choosing = false;
          if (!identityOK(m)) { this.leave(); this.tell('no', 'invalid'); break; }
          this.identity = { id: m.id, key: m.key }; this.uncertain = false; this.authenticated = true; this.authSent = false; this.operation = null;
          this.tell('credentials', m); this.flush(); break;
        case 'account': this.authenticated = true; this.authSent = false; this.uncertain = false; this.tell('account', m); this.flush(); break;
        case 'rating': this.tell('rating', m); break;
        case 'leaderboard': this.wantLeaderboard = this.boardSent = false; this.tell('leaderboard', m); this.flush(); break;
        case 'daily': {
          const request = this.dailySent; this.dailySent = null;
          if (!this.seat) up();
          this.tell('daily', m, request); this.flush(); break;
        }
        case 'checking': {
          const match = this.match; this.keep.set(null); this.last = this.seat = this.card = this.match = this.dailySent = null; this.dailyOut = false;
          up(); this.tell('checking', m, match); this.flush(); break;
        }
        case 'waiting': this.queueMode = m.mode || this.queueMode || 'queue'; this.queued = this.queueSent = this.placed = true; up(); this.tell('waiting', m); break;
        case 'cancelled': this.queued = this.queueSent = this.cancelling = false; this.tell('cancelled'); break;
        case 'deleted': this.identity = null; this.uncertain = false; this.leave(); this.tell('deleted'); break;
        case 'room': {
          const old = this.seat, sameRoom = old && old.room === m.id, same = sameRoom && old.you === m.you;
          this.card = m; this.queued = false; this.first = null;
          const mode = m.mode || 'private', game = m.game ? { game: m.game } : {}, board = mode === 'daily' ? { board: m.n || old?.board || this.dailySent?.n || 0 } : {};
          if (mode === 'daily') {
            this.backSent = true;
            if (this.dailySent?.k !== 'out') this.dailySent = this.dailyWanted = null;
          }
          if (!same) { this.seat = null; this.remember({ room: m.id, key: m.key || (sameRoom ? old.key : ''), you: m.you, mode, v: Match.VERSION, match: null, ...game, ...board }); }
          else if (m.key || old.mode !== mode || (game.game != null && game.game !== old.game)) this.remember({ key: m.key || old.key, mode, ...game, ...board });
          if (!m.on) { this.match = null; if (this.seat.match) this.remember({ match: null }); up(); }
          this.tell('card', m); break;
        }
        case 'start': if (this.card) { this.match = this.fresh(this.card.you); this.match.line(m); this.last = null; up(); this.begin(); } break;
        case 'cmd': case 'bot': case 'back': if (this.match) this.match.line(m); break;
        case 't': if (this.match) this.match.clock(m.t); break;
        case 'now': if (this.match) { this.match.clock(m.t); const lost = this.match.settle(); if (this.last) this.say({ k: 'end', ...this.last }); up(); this.begin(); this.flush(); if (lost) this.tell('refused', 'Your last move didn\'t get through.'); } break;
        case 'who': this.here = m.here; break;
        case 'done': case 'split': case 'disputed': {
          const seat = this.seat, queued = matchmade(this.card?.mode || seat?.mode);
          this.over = this.match;
          if (queued) { this.finished = true; this.keep.set(null); }
          this.tell('end', m.k, m);
          if (queued && this.seat === seat) this.seat = null;
          break;
        }
        case 'no': {
          if (this.choosing && (m.why === 'name' || m.why === 'taken')) { this.uncertain = false; this.tell('no', m.why); break; }
          if (m.why === 'limited' && this.boardSent) { this.wantLeaderboard = this.boardSent = false; this.tell('no', m.why, 'leaderboard'); this.flush(); break; }
          const daily = this.dailySent;
          if (daily && !this.seat) { this.dailySent = null; this.tell('no', m.why, daily.k); this.flush(); break; }
          const dailySeat = this.seat?.mode === 'daily';
          const why = m.why === 'gone' && !this.first ? 'ended' : m.why;
          const revoked = why === 'invalid' && this.authSent;
          this.uncertain = false; this.leave(false);
          if (revoked) this.identity = null;
          this.tell('no', why, revoked ? 'revoked' : dailySeat ? 'dailyResume' : undefined); break;
        }
      }
    }
    send(cmd) { return this.dailyOut ? { ok: false, why: 'Ending your daily run.' } : this.live && this.match && this.ws && this.ws.readyState === 1 ? this.match.send(cmd) : { ok: false, why: 'Reconnecting. Try again in a moment.' }; }
  }
  root.Net = Net;
  if (typeof module !== 'undefined') module.exports = Net;
})(typeof globalThis !== 'undefined' ? globalThis : this);
