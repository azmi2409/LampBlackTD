/* Loads js/sculpt.wasm (built by sculpt/build.sh from sculpt/src/*.blood) and lazily generates each mesh on demand.
   Replaces the 9 MB pre-baked geometry bundle with a ~390 KB WebAssembly module compiled directly from Blood. */
(function (root) {
  'use strict';
  const BODIES = [
    'kiln_body', 'kiln_legs', 'kiln_head', 'kiln_beard', 'kiln_bib', 'kiln_arm', 'kiln_hand',
    'glass_body', 'glass_legs', 'glass_head', 'glass_mane', 'glass_arm', 'glass_hand',
    'night_body', 'night_legs', 'night_head', 'night_mask', 'night_arm', 'night_hand',
    'due_legs', 'due_cape', 'due_kilt', 'due_head', 'due_arm', 'due_hand',
    'bat_body', 'bat_head', 'hog_body', 'hog_legs', 'hog_head', 'rat_body', 'rat_legs', 'rat_head'
  ];
  const ROBOTS = [
    'tick', 'runner', 'eye', 'shutter', 'stamp', 'courier', 'clerk', 'mortar', 'puller', 'wrecker',
    'bailiff', 'eviction', 'auditor', 'bailiff_wreck', 'eviction_wreck', 'auditor_wreck'
  ];
  const MODELS = ['mill'];
  const CITY = [
    'city_0_low', 'city_0_high', 'city_1_low', 'city_1_high', 'city_far', 'city_siren',
    'home_kiln_low', 'home_kiln_high', 'home_glass_low', 'home_glass_high',
    'home_night_low', 'home_night_high', 'home_due_low', 'home_due_high'
  ];

  let ex = null, bufPtr = 0, bufCap = 0, wasmMod = null;
  function initInstance(inst) {
    ex = inst.exports;
    if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
    bufCap = 1024 * 1024;
    bufPtr = ex.blood_alloc(bufCap, 8);
  }

  function packResult(kind, points, tris, extra, bytes) {
    if (kind === 1 || kind === 3) return [points, tris, extra, bytes];
    return [points, tris, bytes];
  }

  function buildMesh(kind, idx) {
    if (!ex) throw new Error('sculpt.wasm not loaded yet');
    let n = ex.build_mesh(kind, idx, bufPtr, bufCap);
    if (n < -1) {
      ex.blood_free(bufPtr, bufCap);
      bufCap = -n + 4096;
      bufPtr = ex.blood_alloc(bufCap, 8);
      n = ex.build_mesh(kind, idx, bufPtr, bufCap);
    }
    if (n < 16) throw new Error('sculpt.wasm build_mesh failed: kind=' + kind + ' idx=' + idx + ' rc=' + n);
    const view = new DataView(ex.memory.buffer, bufPtr, 16);
    const points = view.getUint32(0, true);
    const tris = view.getUint32(4, true);
    const extra = view.getUint32(8, true);
    const len = view.getUint32(12, true);
    const bytes = new Uint8Array(ex.memory.buffer.slice(bufPtr + 16, bufPtr + 16 + len));
    return packResult(kind, points, tris, extra, bytes);
  }

  function cacheEntry(obj, name, val) {
    Object.defineProperty(obj, name, { value: val, enumerable: true, writable: false, configurable: false });
    return val;
  }

  function makeCatalog(kind, names) {
    const obj = {};
    for (let i = 0; i < names.length; i++) {
      const name = names[i], idx = i;
      Object.defineProperty(obj, name, {
        enumerable: true,
        configurable: true,
        get() { return cacheEntry(obj, name, buildMesh(kind, idx)); }
      });
    }
    return obj;
  }

  root.Sculpted = makeCatalog(0, BODIES);
  root.SculptedRobots = makeCatalog(1, ROBOTS);
  root.SculptedModels = makeCatalog(2, MODELS);
  root.SculptedCity = makeCatalog(3, CITY);

  const CATALOGS = [
    [root.Sculpted, BODIES],
    [root.SculptedRobots, ROBOTS],
    [root.SculptedModels, MODELS],
    [root.SculptedCity, CITY]
  ];

  function pendingJobs() {
    const jobs = [];
    for (let kind = 0; kind < CATALOGS.length; kind++) {
      const [cat, names] = CATALOGS[kind];
      for (let idx = 0; idx < names.length; idx++) {
        const desc = Object.getOwnPropertyDescriptor(cat, names[idx]);
        if (desc && desc.get) jobs.push({ kind, idx, cat, name: names[idx] });
      }
    }
    return jobs;
  }

  async function preloadCooperative(jobs, done, total, onProgress) {
    for (const j of jobs) {
      const desc = Object.getOwnPropertyDescriptor(j.cat, j.name);
      if (desc && desc.get) void j.cat[j.name];
      done++;
      if (onProgress) onProgress(done / total);
      await new Promise(r => setTimeout(r, 0));
    }
  }

  root.SculptPreload = async onProgress => {
    if (root.SculptReady) await root.SculptReady;
    const jobs = pendingJobs(), total = jobs.length;
    if (!total) { if (onProgress) onProgress(1); return; }
    if (typeof Worker !== 'function' || !wasmMod) {
      await preloadCooperative(jobs, 0, total, onProgress);
      return;
    }
    const count = Math.min(4, Math.max(1, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency - 1 : 2)), total);
    let next = 0, done = 0;
    const ok = await new Promise(resolve => {
      const workers = [];
      let settled = false;
      const finish = good => {
        if (settled) return;
        settled = true;
        for (const w of workers) w.terminate();
        resolve(good);
      };
      const feed = w => {
        if (settled) return;
        if (next < total) { const j = jobs[next++]; w.postMessage({ kind: j.kind, idx: j.idx }); }
        else w.terminate();
      };
      try {
        for (let i = 0; i < count; i++) {
          const w = new Worker('js/sculpt-worker.js');
          workers.push(w);
          w.onmessage = e => {
            const m = e.data;
            if (m.error) { finish(false); return; }
            if (m.ready) { feed(w); return; }
            const [cat, names] = CATALOGS[m.kind];
            cacheEntry(cat, names[m.idx], packResult(m.kind, m.points, m.tris, m.extra, new Uint8Array(m.buf)));
            done++;
            if (onProgress) onProgress(done / total);
            if (done === total) finish(true);
            else feed(w);
          };
          w.onerror = () => finish(false);
          w.postMessage({ mod: wasmMod });
        }
      } catch (e) { finish(false); }
    });
    if (!ok) {
      const rem = pendingJobs();
      await preloadCooperative(rem, total - rem.length, total, onProgress);
    }
  };

  if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
    const fs = require('fs'), path = require('path');
    const bytes = fs.readFileSync(path.join(__dirname, 'sculpt.wasm'));
    wasmMod = new WebAssembly.Module(bytes);
    initInstance(new WebAssembly.Instance(wasmMod, {}));
    root.SculptReady = Promise.resolve();
  } else {
    const url = 'js/sculpt.wasm';
    root.SculptReady = (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch ' + url + ' (' + res.status + ')');
      if (WebAssembly.compileStreaming && (res.headers.get('content-type') || '').includes('wasm')) {
        wasmMod = await WebAssembly.compileStreaming(res);
      } else {
        wasmMod = await WebAssembly.compile(await res.arrayBuffer());
      }
      initInstance(new WebAssembly.Instance(wasmMod, {}));
    })();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
