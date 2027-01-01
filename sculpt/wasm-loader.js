/* Loads sculpt.wasm (robots, bosses, wrecks, oil pump, and city architecture) and generates each mesh lazily on demand.
   Appended to js/sculpt.js by sculpt/build.sh after the pre-baked fighter bodies (globalThis.Sculpted). */
(function (root) {
  'use strict';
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

  let ex = null, bufPtr = 0, bufCap = 0;
  function initInstance(inst) {
    ex = inst.exports;
    if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
    bufCap = 1024 * 1024;
    bufPtr = ex.blood_alloc(bufCap, 8);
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
    if (kind === 1 || kind === 3) return [points, tris, extra, bytes];
    return [points, tris, bytes];
  }

  function makeCatalog(kind, names) {
    const obj = {};
    for (let i = 0; i < names.length; i++) {
      const name = names[i], idx = i;
      Object.defineProperty(obj, name, {
        enumerable: true,
        configurable: true,
        get() {
          const val = buildMesh(kind, idx);
          Object.defineProperty(obj, name, { value: val, enumerable: true, writable: false, configurable: false });
          return val;
        }
      });
    }
    return obj;
  }

  root.SculptedRobots = makeCatalog(1, ROBOTS);
  root.SculptedModels = makeCatalog(2, MODELS);
  root.SculptedCity = makeCatalog(3, CITY);

  if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
    const fs = require('fs'), path = require('path');
    const bytes = fs.readFileSync(path.join(__dirname, 'sculpt.wasm'));
    initInstance(new WebAssembly.Instance(new WebAssembly.Module(bytes), {}));
    root.SculptReady = Promise.resolve();
  } else {
    const url = root.SculptWasmUrl || 'js/sculpt.wasm';
    root.SculptReady = (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error('Failed to fetch ' + url + ' (' + res.status + ')');
      let inst;
      if (WebAssembly.instantiateStreaming && (res.headers.get('content-type') || '').includes('wasm')) {
        inst = (await WebAssembly.instantiateStreaming(res, {})).instance;
      } else {
        inst = (await WebAssembly.instantiate(await res.arrayBuffer(), {})).instance;
      }
      initInstance(inst);
    })();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
