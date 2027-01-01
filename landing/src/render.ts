import { solarFlare } from './flare.js';

declare const THREE: unknown;
// The game scripts export classic globals. Keep this bridge limited to the menu's drawing API.
declare const __CITY_SCRIPTS__: string[];
type Match = { players: { people: string; ai: string | null }[]; events: unknown[]; phase: string; wave: number; battleT: number; tick: number };
type Camera = { x: number; z: number; d: number; pitch: number; yaw: number };
type Overlay = { layers: { set(layer: number): void } };
declare const Sim: { CFG: { DT: number }; solo(seed: number, mode: string, people: string): Match; step(state: Match, drive: unknown): void };
declare const AI: { drive: unknown };
declare class View {
  constructor(canvas: OffscreenCanvas, options: { context: WebGLRenderingContext });
  world: { sky: unknown; dress(peoples: string[]): void };
  resize(w: number, h: number, rect: { x: number; y: number; w: number; h: number }, ratio: number): void;
  at: Camera; goal: Camera;
  cam: { fov: number; setViewOffset(w: number, h: number, x: number, y: number, width: number, height: number): void };
  hp: Overlay; arrows: Overlay; pads: Overlay;
  level: number;
  detail(level: number): void;
  look: Map<number, unknown>;
  event(event: unknown, state: Match): void;
  draw(state: Match, dt: number, alpha: number): void;
}

export type Shot = { w: number; h: number; index: number; fraction: number; active: boolean };
// x, z, distance, pitch, yaw, horizontal and vertical lens shifts, vertical field of view.
const wide = [
  [0, 10, 32, .098, -.215, -.18, -.33, 36],
  [-7.7, -6.9, 7, .19, -.38, .208, -.27, 40],
  [-7.7, -1, 14, .35, -1.16, .1, -.06, 36],
  [-7.7, -1.8, 7, .31, -1.18, -.2, -.18, 40],
  [0, 2, 47, .5, .58, .18, -.02, 39],
  [0, 19, 14, .22, -.74, 0, -.065, 50],
];
const upright = [
  [0, 10, 32, .125, -.25, .085, -.065, 56],
  [-7.7, -6.9, 8, .16, -.31, 0, .09, 57],
  wide[2],
  [-7.7, -1.75, 11, .54, -1.54, 0, .17, 56],
  [0, 2, 53, .57, .58, 0, .18, 64],
  [0, 19, 14, .18, -.36, 0, .04, 62],
];

self.onmessage = async ({ data }: MessageEvent<Shot & { canvas: OffscreenCanvas; ratio: number }>) => {
  const { canvas } = data;
  const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
  if (!gl) return self.postMessage(false);
  canvas.addEventListener('webglcontextlost', () => self.postMessage(false));
  let shot: Shot = data;
  self.onmessage = event => { shot = event.data; };
  self.addEventListener('unhandledrejection', () => self.postMessage(false));
  // Static imports would load the game before checking worker WebGL support.
  // These unbundled platform scripts publish globals in boot order.
  (globalThis as { SculptWasmUrl?: string }).SculptWasmUrl = '/game/sculpt.wasm';
  for (const name of __CITY_SCRIPTS__) await import(/* @vite-ignore */ `/game/${name}.js`);
  const ready = (globalThis as { SculptReady?: Promise<void> }).SculptReady;
  if (ready) await ready;
  const view = new View(canvas, { context: gl });
  const flare = solarFlare(THREE, view.world.sky);
  for (const overlay of [view.hp, view.arrows, view.pads]) overlay.layers.set(3);
  const step = Sim.CFG.DT;
  const state = Sim.solo(42, 'normal', 'kiln');
  state.players[0].ai = 'normal';
  view.world.dress(state.players.map(p => p.people));
  // Seek into the first plated wave and the first boss entrance using real AI commands.
  // Freeze the gate tableau; the other shots loop a short stretch of the same battle.
  function seek(wave: number, seconds: number) {
    while (state.wave < wave || state.phase === 'build' || state.battleT + step / 2 < seconds) {
      Sim.step(state, AI.drive);
      state.events.length = 0;
      if (state.phase === 'over') throw Error('Demo ended before camera cue');
    }
    return structuredClone(state);
  }
  const battle = seek(4, 10);
  const gate = seek(5, 2.6);
  let match = structuredClone(battle);
  let boss = false;
  let ratio = data.ratio;
  let previous = 0, accumulated = 0, slow = 0, request = 0;
  function position() {
    const { w, h, index: i, fraction: k } = shot;
    const shots = w / h <= .8 ? upright : wide;
    const p = k * k * (3 - 2*k);
    const mix = (j: number) => shots[i][j] + (shots[i+1][j] - shots[i][j]) * p;
    const atGate = i + p > .48 && i + p < 1.55;
    if (boss !== atGate) { boss = atGate; view.look.clear(); }
    view.cam.fov = mix(7);
    view.at = view.goal = { x: mix(0), z: mix(1), d: mix(2), pitch: mix(3), yaw: mix(4) };
    view.cam.setViewOffset(w, h, w * mix(5), h * mix(6), w, h);
  }
  function resize() {
    const { w, h } = shot;
    view.resize(w, h, { x: 0, y: 0, w, h }, ratio);
    position();
  }
  function frame(now: number) {
    const ms = previous ? now - previous : 0;
    previous = now;
    const dt = Math.min(0.1, ms / 1000);
    flare.value += dt;
    if (!boss) accumulated += dt;
    while (accumulated >= step) {
      accumulated -= step;
      Sim.step(match, AI.drive);
      for (const event of match.events) view.event(event, match);
      match.events.length = 0;
      if (match.phase !== 'battle' || match.battleT - battle.battleT >= 10) {
        match = structuredClone(battle);
        view.look.clear();
      }
    }
    view.draw(boss ? gate : match, dt, boss ? 1 : accumulated / step);
    if (!ms) self.postMessage(true);
    slow = Math.max(0, slow + (ms > 32 ? 1 : -0.5));
    if (slow >= 36) {
      slow = 0;
      if (ratio > 1) { ratio = Math.max(1, ratio - 0.25); resize(); }
      else if (view.level) view.detail(view.level - 1);
    }
    request = requestAnimationFrame(frame);
  }
  function sync() {
    if (!shot.active) {
      cancelAnimationFrame(request);
      previous = request = 0;
    } else if (!request) request = requestAnimationFrame(frame);
  }
  self.onmessage = event => {
    const last = shot;
    shot = event.data;
    if (shot.w !== last.w || shot.h !== last.h) resize();
    else position();
    sync();
  };
  resize();
  sync();
};
