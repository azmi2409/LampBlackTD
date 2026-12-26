/* Lampblack online: the connection. It keeps your seat in one room, feeds the shared match, and comes back by itself after a drop or a reload.
   No page code in here, so the tests run it as it is. */
(function (root) {
  'use strict';
  const Match = root.Match || require('./match.js');
  const QUIET = 12000;  // the server speaks at least every 5 seconds; silent for this long, the line is dead
  const time = () => Date.now();

  class Net {
    /* keep: { get(), set(value) } remembers the seat across a reload.
       on: { card, begin, end, no, lost, back, refused, renamed } are called when something happens. */
    constructor(url, keep, on) { this.url = url; this.keep = keep || { get: () => null, set() { } }; this.on = on || {}; this.ws = null; this.card = null; this.match = null; this.here = [true, true, true, true]; this.live = false; this.gone = true; this.tries = 0; this.sent = 0; this.heard = 0; this.timer = null; this.pulse = null; }
    tell(what, ...v) { if (this.on[what]) this.on[what](...v); }
    get waiting() { return !this.gone && !this.live; }

    make(me) { this.open({ k: 'new', v: Match.VERSION, ...me }); }
    join(room, me) { this.open({ k: 'join', v: Match.VERSION, room, ...me }); }
    // After a reload: the seat, and the match as it stood when the last wave ended.
    resume() {
      const k = this.keep.get(); if (!k || !k.room || !k.key || k.v !== Match.VERSION) { if (k) this.keep.set(null); return false; }
      this.seat = k; if (k.match) { try { this.match = this.fresh(k.you); this.match.load(k.match); this.match.fast = true; } catch (e) { this.match = null; } }
      this.open(null); return true;
    }
    open(first) { this.gone = false; this.first = first; this.connect(); clearInterval(this.pulse); this.pulse = setInterval(() => { if (this.ws && time() - this.heard > QUIET) this.drop(this.ws); }, 2000); }
    connect() {
      clearTimeout(this.timer); let ws; this.heard = time();
      try { ws = this.ws = new WebSocket(this.url); } catch (e) { return this.drop(null); }
      ws.onopen = () => { if (ws !== this.ws) return; if (this.first) this.say(this.first); else this.say({ k: 'back', v: Match.VERSION, room: this.seat.room, key: this.seat.key, n: this.match ? this.match.lines : 0 }); };
      ws.onmessage = e => { if (ws === this.ws) { this.heard = time(); let m; try { m = JSON.parse(e.data); } catch (x) { return; } this.take(m); if (time() - this.sent > 5000) this.say({ k: 'hi' }); } };
      ws.onclose = ws.onerror = () => this.drop(ws);
    }
    // Back on screen after a while: don't wait for the pulse to notice a dead line.
    check() { if (this.ws && time() - this.heard > QUIET / 2) this.drop(this.ws); }
    drop(ws) {
      if (ws !== this.ws) return; this.ws = null; if (ws) try { ws.close(); } catch (e) { }
      if (this.gone) return; const was = this.live; this.live = false; if (was) this.tell('lost');
      if (this.first && ++this.tries > 3) { this.leave(); return this.tell('no', 'away'); } // never got in at all
      this.timer = setTimeout(() => this.connect(), Math.min(4000, 300 * 1.6 ** Math.min(8, this.tries++)));
    }
    say(m) { if (this.ws && this.ws.readyState === 1) { this.sent = time(); this.ws.send(JSON.stringify(m)); return true; } return false; }
    leave() { this.say({ k: 'out' }); this.gone = true; this.live = false; clearTimeout(this.timer); clearInterval(this.pulse); const ws = this.ws; this.ws = null; if (ws) try { ws.close(); } catch (e) { } this.match = this.card = this.seat = null; this.first = null; this.tries = 0; this.keep.set(null); }

    fresh(you) {
      return new Match(you, {
        move: s => this.say({ k: 'cmd', s }), print: (w, h) => this.say({ k: 'fp', w, h }), end: h => { this.last = h; this.say({ k: 'end', h }); },
        save: match => { if (this.seat) this.remember({ match }); }, refused: why => this.tell('refused', why), renamed: (a, b) => this.tell('renamed', a, b)
      });
    }
    begin() { if (!this.match.begun) { this.match.begun = true; this.tell('begin', this.match); } }
    remember(more) { this.seat = { ...this.seat, ...more }; this.keep.set(this.seat); }
    take(m) {
      const up = () => { const was = this.live; this.live = true; this.tries = 0; this.first = null; if (!was) this.tell('back'); };
      switch (m.k) {
        case 'room': this.card = m; if (!this.seat || this.seat.key !== m.key || this.seat.you !== m.you) this.remember({ room: m.id, key: m.key, you: m.you, v: Match.VERSION, match: null }); if (!m.on) { this.match = null; if (this.seat.match) this.remember({ match: null }); up(); } this.tell('card', m); break;
        case 'start': this.match = this.fresh(this.card.you); this.match.line(m); this.last = null; up(); this.begin(); break;
        case 'cmd': case 'bot': case 'back': if (this.match) this.match.line(m); break;
        case 't': if (this.match) this.match.clock(m.t); break;
        case 'now': if (this.match) { this.match.clock(m.t); const lost = this.match.settle(); if (this.last) this.say({ k: 'end', h: this.last }); up(); this.begin(); if (lost) this.tell('refused', 'Your last move didn\'t get through.'); } break;
        case 'who': this.here = m.here; break;
        case 'done': case 'split': this.over = this.match; this.tell('end', m.k); break;
        case 'no': { const why = m.why === 'gone' && !this.first ? 'ended' : m.why; this.leave(); this.tell('no', why); break; }
      }
    }
    // A move of yours. While the line is down nothing is sent, so nothing is shown either.
    send(cmd) { return this.live && this.ws && this.ws.readyState === 1 ? this.match.send(cmd) : { ok: false, why: 'Reconnecting. Try again in a moment.' }; }
  }
  root.Net = Net;
  if (typeof module !== 'undefined') module.exports = Net;
})(typeof globalThis !== 'undefined' ? globalThis : this);
