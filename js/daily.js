/* Daily scores shown here are estimates until the match server's judge checks the replay. */
(function (root) {
  'use strict';
  const DAY = 86400000, CORE = 2000, WAVES = 15, HOST = 'play.lampblack.web.id', LINK = `https://${HOST}/?daily=share`;
  const points = (score, locale) => score.toLocaleString(locale);
  const day = epoch => new Date(epoch * DAY).toLocaleDateString(undefined, { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
  const time = next => new Date(next).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  function clock(now) {
    const next = (Math.floor(now / DAY) + 1) * DAY, minutes = Math.ceil((next - now) / 60000);
    return { next, left: `${Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)}h ` : ''}${minutes % 60}m` };
  }
  function parts({ won, sudden, draw, score, finished, completed, own, rival }) {
    if (!finished || !won && !sudden && !(draw || score > completed * 100)) return [[`${completed} ${completed === 1 ? 'wave' : 'waves'} finished × 100`, completed * 100]];
    return [['Match points', 1500], ['Damage to rival lamp', CORE - rival], ...(won ? [['Your lamp remaining', own]] : [])];
  }
  function mark(track, S) {
    const core = S.teams[0].core;
    track.lamps += core < track.core ? '1' : '2';
    track.core = core;
  }
  function result(S, track, finished = S.phase === 'over') {
    const won = finished && S.result?.win === 0, own = S.teams[0].core, rival = S.teams[1].core, completed = S.sudden ? S.waves : S.wave - 1;
    let lamps = track.lamps;
    if (!S.sudden && (S.phase === 'battle' || S.phase === 'over')) lamps += own < track.core ? '1' : '2';
    const r = { won, draw: finished && S.result?.win === -1, own, rival, completed, finished, sudden: S.sudden, leaks: S.players[0].stats.leaks, lamps: lamps.padEnd(WAVES, '0') };
    return { ...r, score: parts(r).reduce((total, [, n]) => total + n, 0) };
  }
  const place = r => r.state === 'checked' && r.eligible && !r.removed && r.place > 0 ? r.place : 0;
  const light = s => s === '2' ? 'bright' : s === '1' ? 'dim' : 'dark';
  const lamps = r => Array.from({ length: WAVES }, (_, i) => light(r.lamps?.[i]));
  function card(canvas, r, date, people, name) {
    canvas.width = 1080; canvas.height = 1350;
    const g = canvas.getContext('2d'), fill = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const text = (s, y, size, c = '#f9e9cc', display = false) => {
      g.font = display ? `${size}px 'Saira Stencil One', Impact, sans-serif` : `700 ${size}px Barlow, system-ui, sans-serif`;
      g.textAlign = 'center'; g.fillStyle = c; g.fillText(s, 540, y, 904);
    };
    const amber = '#ffc067', faint = '#cfbba3', soot = g.createLinearGradient(0, 0, 1080, 1350);
    soot.addColorStop(0, '#312221'); soot.addColorStop(1, '#151116'); fill(soot, 0, 0, 1080, 1350);
    g.strokeStyle = '#885940'; g.lineWidth = 2; g.strokeRect(28, 28, 1024, 1294); g.strokeRect(42, 42, 996, 1266);
    fill(amber, 435, 82, 210, 4); text('LAMPBLACK', 192, 106, undefined, true); text('D A I L Y   M A T C H', 253, 30, amber);
    text(`${date}  ·  ${people}`, 348, 42); fill('#885940', 112, 395, 856, 2);
    text(points(r.score), 590, 206, amber, true); text(`POINTS  ·  ${r.won ? 'WIN' : r.finished ? 'NO WIN' : 'UNFINISHED'}`, 649, 36);
    text(place(r) ? `#${place(r)} on the daily board` : r.state === 'checked' ? '' : 'Being checked', 726, 40, faint);
    text('Y O U R   L A M P   B Y   W A V E', 818, 26, faint);
    lamps(r).forEach((l, i) => {
      const x = 106 + i * 62, y = 872;
      g.fillStyle = l === 'bright' ? '#ffcd72' : l === 'dim' ? '#ad5f39' : '#292027'; g.strokeStyle = l === 'dark' ? '#694f4c' : '#ba8454';
      g.beginPath(); g.moveTo(x - 17, y + 14); g.lineTo(x - 12, y - 18); g.lineTo(x, y - 29); g.lineTo(x + 12, y - 18); g.lineTo(x + 17, y + 14); g.closePath(); g.fill(); g.stroke();
      fill('#885940', x - 21, y + 17, 42, 4);
    });
    text('No damage  /  Took damage  /  Not reached', 972, 30, faint);
    if (name) text(name, 1076, 42);
    fill('#885940', 112, 1125, 856, 2); text(HOST, 1225, 54, amber);
    return [`Lampblack Daily · ${date} · ${people}`, `${points(r.score)} points · ${r.won ? 'Win' : r.finished ? 'No win' : 'Unfinished'}${place(r) ? ` · #${place(r)}` : r.state === 'checked' ? '' : ' · Being checked'}`, name, LINK].filter(Boolean).join('\n');
  }
  function anonymous(url, sent) {
    let ws; try { ws = new WebSocket(url); } catch { return; }
    const timeout = setTimeout(() => ws.close(), 5000);
    ws.onclose = () => clearTimeout(timeout);
    ws.onopen = () => { ws.send(JSON.stringify({ k: 'cardOpen' })); sent(); ws.close(); };
  }
  root.Daily = { DAY, points, day, time, clock, parts, mark, result, place, lamps, card, anonymous };
  if (typeof module !== 'undefined') module.exports = root.Daily;
})(typeof globalThis !== 'undefined' ? globalThis : this);
