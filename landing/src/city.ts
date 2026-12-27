import type { Shot } from './render';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const connection = (navigator as Navigator & { connection?: { saveData: boolean } }).connection;

function start() {
  const canvas = document.querySelector<HTMLCanvasElement>('#city')!;
  if (!canvas.transferControlToOffscreen || reduced.matches || connection?.saveData || matchMedia('(prefers-reduced-data: reduce)').matches) return;
  const control = document.querySelector<HTMLButtonElement>('#motion')!;
  const chapters = [...document.querySelectorAll<HTMLElement>('main > section')];
  const worker = new Worker(new URL('./render.ts', import.meta.url), { type: 'module' });
  const offscreen = canvas.transferControlToOffscreen();
  const events = new AbortController();
  const options = { signal: events.signal };
  let paused = false;

  function shot(): Shot {
    let index = 0;
    while (index < chapters.length - 2 && scrollY >= chapters[index + 1].offsetTop) index++;
    const start = chapters[index].offsetTop;
    const fraction = Math.min(1, Math.max(0, (scrollY - start) / (chapters[index + 1].offsetTop - start)));
    return { w: canvas.clientWidth, h: canvas.clientHeight, index, fraction, active: !paused && !document.hidden && !reduced.matches };
  }
  function update() {
    worker.postMessage(shot());
    if (paused || reduced.matches) canvas.classList.remove('ready');
    if (reduced.matches) control.hidden = true;
  }
  function stop() {
    events.abort();
    worker.terminate();
    canvas.classList.remove('ready');
    control.hidden = true;
  }
  worker.onerror = stop;
  worker.onmessage = ({ data }) => {
    if (!data) return stop();
    control.hidden = reduced.matches;
    if (!paused && !reduced.matches) canvas.classList.add('ready');
  };
  control.addEventListener('click', () => {
    paused = !paused;
    control.classList.toggle('paused', paused);
    control.ariaLabel = control.title = paused ? 'Resume city animation' : 'Pause city animation';
    update();
  }, options);
  reduced.addEventListener('change', update, options);
  document.addEventListener('visibilitychange', update, options);
  window.addEventListener('scroll', update, { ...options, passive: true });
  window.addEventListener('resize', update, options);
  worker.postMessage({ ...shot(), canvas: offscreen, ratio: Math.min(devicePixelRatio, 1.5) }, [offscreen]);
}

window.addEventListener('load', () => requestAnimationFrame(() => requestAnimationFrame(start)), { once: true });
