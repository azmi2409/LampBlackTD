// Plays every sound the game asks for through a stand-in for the browser's audio, with and without the recorded file.
const fs = require('fs'), path = require('path'), G = path.join(__dirname, '..'), bad = [], ok = (n, v) => { if (!v) bad.push(n); };
let clips = 0, tones = 0, clock = 0; const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime(v) { this.goal = v; }, exponentialRampToValueAtTime(v) { if (!(v > 0)) throw new Error('ramp to ' + v); } }), node = x => Object.assign({ gain: param(), frequency: param(), Q: param(), playbackRate: param(), connect() {}, start() {}, stop() {} }, x);
global.performance = { now: () => clock }; global.setInterval = () => 0;
global.AudioContext = class { constructor() { this.state = 'running'; this.currentTime = 1; this.sampleRate = 44100; this.destination = {}; } createGain() { return node(); } createDynamicsCompressor() { return node(); } createBiquadFilter() { return node(); } createOscillator() { return node({ start() { tones++; } }); }
  createBuffer(a, n) { return { getChannelData: () => new Float32Array(n) }; } createBufferSource() { return node({ start(t, at, d) { if (this.buffer && this.buffer.tape) { clips++; if (!this.loop) ok('inside the file ' + at, at >= 0 && at + d <= 80.66); } else tones++; } }); } decodeAudioData() { return Promise.resolve({ tape: true }); } };
const names = [...new Set((fs.readFileSync(G + '/js/game.js', 'utf8') + "'gun_kiln''gun_glass''gun_night''gun_due'").match(/'[a-z_]+'/g).map(s => s.slice(1, -1)))], used = ['tap', 'no', 'build', 'up', 'sell', 'mill', 'raid', 'wave', 'boss', 'gun_kiln', 'gun_glass', 'gun_night', 'gun_due', 'chime', 'stab', 'thud', 'slam', 'blast', 'die', 'bossdie', 'leak', 'bite', 'pay', 'rise', 'win', 'lose', 'heal', 'zap'];
(async () => {
  for (const file of [false, true]) {
    global.fetch = async () => ({ ok: file, arrayBuffer: async () => 0 }); delete require.cache[require.resolve(G + '/js/audio.js')]; require(G + '/js/audio.js'); const A = globalThis.Sound; A.start(); await new Promise(r => setTimeout(r, 5)); ok('file ' + file, A.recorded === file);
    for (const n of used) { clock += 5000; const c = clips, t = tones; A.play(n); ok(n + ' is asked for', names.includes(n)); ok(n + (file ? ' recorded' : ' synthesised'), file ? clips > c : tones > t || n === 'heal' || n === 'zap'); }
    A.menu = true; await new Promise(r => setTimeout(r, 5)); ok('start page background, file ' + file, A.title === file);
    for (const p of ['kiln', 'glass', 'night', 'due']) { const said = []; const real = AudioContext.prototype.createBufferSource; AudioContext.prototype.createBufferSource = function () { const n = real.call(this); n.start = (t, at, d) => said.push([at, d]); return n; }; for (let i = 0; i < 3; i++) A.speak(p); AudioContext.prototype.createBufferSource = real; ok(p + ' speaks in turns, file ' + file, file ? said.length === 3 && said[0][0] !== said[1][0] && said[0][0] === said[2][0] : said.length === 0); }
    A.on = false; ok('nobody speaks with the sound off', A.speak('kiln') === false); A.on = true; A.menu = false;
    { clock += 5000; let n = clips + tones; A.click(); await new Promise(r => setTimeout(r, 5)); ok('a button clicks', clips + tones > n); clock += 5000; n = A.asks; A.click(); A.play('sell'); await new Promise(r => setTimeout(r, 5)); ok('one sound for a button with its own', A.asks === n + 1); }
    { const at = Object.values(A.LINES).flat(); at.forEach((c, i) => ok('line ' + i + ' overlaps', c[0] > (i ? at[i - 1][0] + at[i - 1][1] : 29.7) && c[0] + c[1] < 62.31)); }
    if (file) { const at = Object.entries(A.CLIPS).sort((a, b) => a[1][0] - b[1][0]); at.forEach((c, i) => ok(c[0] + ' overlaps', !i || at[i - 1][1][0] + at[i - 1][1][1] < c[1][0])); }
  }
  ok('the sound file is the one CLIPS was cut for', fs.statSync(G + '/sounds/lampblack-sounds.mp3').size === 1130101);
  { const f = G + '/sounds/lampblack-voices-and-start.mp3'; if (fs.existsSync(f)) ok('the voices file is the one LINES was cut for', fs.statSync(f).size === 997712); else console.log('no voices file yet: the start page plays without it'); }
  console.log(bad.length ? 'FAIL ' + bad.join(', ') : 'sounds ok, ' + used.length + ' effects'); process.exit(bad.length ? 1 : 0);
})();
