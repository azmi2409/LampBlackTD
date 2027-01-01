import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { peoples } from './src/game.mjs';

// Serve the same classic scripts in dev and in the static build. No game shell or networking.
const game = new URL('./public/game/', import.meta.url);
mkdirSync(game, { recursive: true });
const three = new URL('./node_modules/three/', import.meta.url);
copyFileSync(new URL('build/three.min.js', three), new URL('three.js', game));
copyFileSync(new URL('LICENSE', three), new URL('three-license.txt', game));
const scripts = ['sim', 'ai', 'surface', 'light', 'models', 'robots', 'sculpt', 'figures', 'fighters', 'world', 'wet', 'view'];
for (const script of scripts) {
  copyFileSync(new URL(`../js/${script}.js`, import.meta.url), new URL(`${script}.js`, game));
}
copyFileSync(new URL('../js/sculpt.wasm', import.meta.url), new URL('sculpt.wasm', game));
for (const asset of ['lantern.svg', 'rooftops.svg']) {
  copyFileSync(new URL(`../css/${asset}`, import.meta.url), new URL(asset, game));
}
const css = readFileSync(new URL('../css/style.css', import.meta.url), 'utf8');
writeFileSync(new URL('tokens.css', game), css.match(/:root\s*\{[^}]+\}/)[0]);

export default defineConfig({
  site: 'https://www.lampblack.web.id',
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: { worker: { format: 'es' }, define: {
    __PEOPLES__: JSON.stringify(peoples),
    __CITY_SCRIPTS__: JSON.stringify(['three', ...scripts]),
  } },
});
