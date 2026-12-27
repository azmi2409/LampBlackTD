# Lampblack landing page

The public site is https://www.lampblack.web.id/. The apex redirects there. Both Play buttons and the guide open https://play.lampblack.web.id/. This project is static HTML, CSS and browser JavaScript. It does not start a game server or connect to matchmaking.

## Local setup

Use the whole repository, Node 24 and npm. Run these commands in `landing/`:

```sh
npm ci
npm run dev -- --host 127.0.0.1 --port 4321
```

Open http://127.0.0.1:4321/. Stop the dev server before previewing the production build.

```sh
npm run build
node check.mjs
npm run preview -- --host 127.0.0.1 --port 4321
```

`npm run build` runs Astro diagnostics and emits `dist/`. The check reads that output, including guide links, roster entries, wave lineups, canonical URLs and Play actions. Stop a background Astro preview with `npm run preview -- stop`.

## Updating the site

- `src/pages/index.astro` sets the six sections in camera order. Edit the Play target in `src/Play.tsx`, `src/Guide.astro`, `src/Head.astro`, guide copy, `public/llms.txt` and the check together if the game moves.
- `src/pages/guide/` covers controls, economy, fighters, elements, waves and online rules. `src/game.mjs` reads the game's `../js/sim.js` and `../js/info.js` at build time. Check prose and online rules against the root README whenever gameplay changes. Restart the dev process after changing game sources.
- `astro.config.mjs` copies the game's drawing scripts in load order, Three.js r149, its license, HUD tokens and SVGs into generated `public/game/`. Never edit copies. Check `../js/boot.js` before changing order or upgrading Three.js. The site does not load `game.js`, `online.js`, audio or the game HUD.
- `src/city.ts` sends section offsets to `src/render.ts`, which renders the canvas in a worker so shader compilation cannot block Play. Browsers without transferable canvas or WebGL keep the stills. Camera presets are `[x, z, distance, pitch, yaw, offsetX, offsetY, fov]`. Keep both arrays and page order aligned. The demo uses seed 42, normal AI, Kiln Union, wave 4 at 10 seconds and wave 5 at 2.6 seconds. Check the Bailiff is still in frame after rules changes. `src/flare.js` follows the direction and radius of the eclipse in `../js/world.js`.
- Refresh `public/images/` from the game when graphics change. Capture the camera presets with the flare and no HUD, before adding page copy. Save landscape and `-tall` WebP pairs for `city`, `boss`, `fight`, `roofs` and `lamp`. Update the four portraits and crew shots from the fighter models. For `lampblack.jpg`, frame the wide city at 1200×630, keep the eclipse visible and put the lantern and title on the left.
- `public/clips/` holds the three how-to scenes shown by `src/Clip.astro`: `place`, `spend` and `lamp`, each five seconds at 960×600 and 30 frames a second, with a still. Film them again with the game's own figures when those change.
- Fonts come from Fontsource. The four React Bits components live in `src/bits/`; retain `public/react-bits-license.txt`. Do not redistribute components separately.
- When adding guide pages, update navigation in `src/Guide.astro`, `public/sitemap.xml` and `public/llms.txt`. For a hostname change also update `site` in Astro config, `robots.txt` and the check. `src/Head.astro` uses `site` for canonical, social and structured URLs.

## Release checks

At 390×844 and 1440×900, scroll through all six shots, check both Play links, pause and resume, and keyboard-select each people. At 360px check for horizontal overflow with all guide tables expanded. With JavaScript disabled, WebGL blocked, data saver enabled or reduced motion selected, check the stills and links. Reduced motion must skip the text effects too. Check the network panel for no game scripts in these modes, and one WebGL context on the live page. Check the browser console, mobile Lighthouse and a physical phone before release.

## Vercel

Project `lampblacktd` tracks `main`. Root directory: `landing` (relative to the repository). Preset: Astro. Install: `npm ci`. Build: `npm run build`. Output: `dist`. **Keep access to source files outside the root directory enabled** so the build can read `../js/` and `../css/`. Do not upload `landing/` alone. No environment variables or server adapter are needed.

Git pushes can trigger Vercel previews. A push to `main` also triggers the separate game deployment. Before approving a release, ensure the selected commit includes `landing/` and the lockfile. Changing the Vercel root does not replace an already published build. After release, check the apex redirect, `/guide/`, `/robots.txt`, `/sitemap.xml`, `/images/lampblack.jpg` and both Play destinations. For a landing-only rollback, restore a known-good landing deployment in Vercel; do not revert game rules or change the play subdomain.
