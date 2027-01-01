/* Web Worker for js/sculpt.wasm: generates packed geometry off the main thread. */
'use strict';
let ex = null, bufPtr = 0, bufCap = 0;

self.onmessage = e => {
  const m = e.data;
  try {
    if (m.mod) {
      const inst = new WebAssembly.Instance(m.mod, {});
      ex = inst.exports;
      if (ex.__wasm_call_ctors) ex.__wasm_call_ctors();
      bufCap = 1024 * 1024;
      bufPtr = ex.blood_alloc(bufCap, 8);
      self.postMessage({ ready: true });
      return;
    }
    let n = ex.build_mesh(m.kind, m.idx, bufPtr, bufCap);
    if (n < -1) {
      ex.blood_free(bufPtr, bufCap);
      bufCap = -n + 4096;
      bufPtr = ex.blood_alloc(bufCap, 8);
      n = ex.build_mesh(m.kind, m.idx, bufPtr, bufCap);
    }
    if (n < 16) throw new Error('sculpt.wasm build_mesh failed: kind=' + m.kind + ' idx=' + m.idx + ' rc=' + n);
    const view = new DataView(ex.memory.buffer, bufPtr, 16);
    const points = view.getUint32(0, true);
    const tris = view.getUint32(4, true);
    const extra = view.getUint32(8, true);
    const len = view.getUint32(12, true);
    const buf = ex.memory.buffer.slice(bufPtr + 16, bufPtr + 16 + len);
    self.postMessage({ kind: m.kind, idx: m.idx, points, tris, extra, buf }, [buf]);
  } catch (err) {
    self.postMessage({ error: err && err.message ? err.message : String(err) });
  }
};
