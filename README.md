<div align="center">

# Lampblack

**A dark 3D lane defense game that runs in a browser tab.**<br>
Lead orcs, elves, humans or undead and keep the city's last lamps lit.

[![Play now](https://img.shields.io/badge/%E2%96%B6_play-in_your_browser-ffab45)](https://play.lampblack.web.id/)
[![Player guide](https://img.shields.io/badge/player-guide-35b8a0)](https://www.lampblack.web.id/guide/)
[![Deploy Lampblack](https://github.com/azmi2409/LampBlackTD/actions/workflows/deploy.yml/badge.svg?branch=main)](https://github.com/azmi2409/LampBlackTD/actions/workflows/deploy.yml)
[![Agent skills: funblood-webgl](https://img.shields.io/badge/agent_skills-funblood--webgl-c0392b)](https://github.com/azmi2409/funblood-webgl)

[![Blood 0.0.23](https://img.shields.io/badge/%F0%9F%A9%B8_Blood-0.0.23-8b0000)](#built-with)
[![three.js r149](https://img.shields.io/badge/three.js-r149-222222?logo=threedotjs)](#built-with)
[![WebGL2 and GLSL](https://img.shields.io/badge/WebGL2-GLSL-990000?logo=webgl)](#built-with)
[![WebAssembly](https://img.shields.io/badge/WebAssembly-654ff0?logo=webassembly&logoColor=white)](#built-with)
[![JavaScript, no framework](https://img.shields.io/badge/JavaScript-no_framework-f7df1e?logo=javascript)](#built-with)
[![SQLite](https://img.shields.io/badge/SQLite-003b57?logo=sqlite)](#built-with)
[![Better Auth](https://img.shields.io/badge/Better_Auth-1.7-222222?logo=betterauth)](#built-with)
[![Neon](https://img.shields.io/badge/Neon-Postgres-00a37a?logo=postgresql&logoColor=white)](#built-with)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](#built-with)
[![Astro 7](https://img.shields.io/badge/Astro-7-bc52ee?logo=astro&logoColor=white)](#built-with)
[![React 19](https://img.shields.io/badge/React-19-087ea4?logo=react&logoColor=white)](#built-with)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-417e38?logo=nodedotjs&logoColor=white)](#built-with)
[![Caddy](https://img.shields.io/badge/Caddy-1f88c0?logo=caddy&logoColor=white)](#built-with)
[![ElevenLabs](https://img.shields.io/badge/ElevenLabs-sound-222222?logo=elevenlabs)](#built-with)

[![Skeletons with lanterns and their champion in a top hat hold a wet rooftop against a giant robot with a glowing red core, in rain and firelight](docs/preview.webp)](https://play.lampblack.web.id/)

**[Play](https://play.lampblack.web.id/)** · [Official site](https://www.lampblack.web.id/) · [Game guide](https://www.lampblack.web.id/guide/) · [About](https://www.lampblack.web.id/about/) · [Support](https://www.lampblack.web.id/support/) · [Privacy](https://www.lampblack.web.id/privacy/) · [Terms](https://www.lampblack.web.id/terms/)

</div>

An original 3D lane defense game. The Tally, the network that ran the city, woke up and switched off the sun. Now orcs, elves, humans and undead are at war with its robots, which come through the tollgates for the last lamps.

Lead one of four peoples and defend your rooftop for **Quick** (15 waves, about 17–20 minutes) or **Full** (25 waves, about 30 minutes). Play a [Daily match](#daily-match), queue for a [ranked or unranked match](#online-matches), or open a private room with friends. Computer players fill empty seats. A short tutorial teaches the basics first and needs no account.

The world, names, figures, voices, sounds and music were all made for this game.

| ![Orcs with furnaces on their backs face spider robots, mirrored in a puddle](docs/orcs-puddle.jpg) | ![Elves on stone tiles over green water, a robot boss behind them](docs/elves-water.jpg) | ![Three humans in gas masks with lanterns, a siren, a drill and a tram door for a shield, on steel plates in the rain](docs/humans-steel.jpg) |
|:---:|:---:|:---:|
| **Kiln Union**, orcs | **Vitrine**, elves | **Night Shift**, humans |

<sub>The fourth people, **The Overdue**, hold the roof in the moving picture. All four pictures come from the game's own renderer, with the interface hidden and the camera moved in close.</sub>

**To play:** [How to play](#play) · [Elements](#elements-and-upgrades) · [Items](#items) · [Peoples and champions](#the-four-peoples) · [Robots and bosses](#the-robots-and-their-skills) · [Install it](#install-it)<br>
**To build:** [Built with](#built-with) · [Run it locally](#run-it-locally) · [Code](#code) · [Light and surfaces](#surfaces-and-light) · [Online matches](#online-matches) · [Tests](#tests)

## Built with

Every surface, flame, puddle and figure is made by code, with no image textures. The server and the 3D models are written in 🩸 [Blood](https://blood-lang.org/).

### The game

| Technology | What it does |
| --- | --- |
| **[three.js](https://threejs.org/) r149** | Scene, camera and draw calls |
| **[WebGL2](https://registry.khronos.org/webgl/specs/latest/2.0/) and GLSL** | Hand-written shaders for light, fog, water, rain, fire and the moving skeletons |
| **JavaScript, HTML and CSS** | The game page, its rules and the computer players, with no framework and no build step |
| 🩸 **[Blood](https://blood-lang.org/)** | Sculpts every fighter, robot, pump and building |
| **[Bloodshot](https://github.com/anomalyco/bloodshot)** | Its mesher, also in Blood, turns soft shapes into the triangle meshes of the fighters |
| **[WebAssembly](https://webassembly.org/)** | The Blood code that builds the robots, the oil pump and the city while the game loads |
| **[Web Audio](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API)** | Mixes the sounds and music, and makes simpler ones itself if a file is missing |
| **[ElevenLabs](https://elevenlabs.io/)** | Made the recorded effects, music and spoken lines |
| **[Service worker](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API) and web app manifest** | Install the game like an app and keep one whole version on the device |
| **[jsDelivr](https://www.jsdelivr.com/) and [Google Fonts](https://fonts.google.com/)** | Deliver three.js and the typefaces Barlow and Saira Stencil One |

### Online play

| Technology | What it does |
| --- | --- |
| 🩸 **[Blood](https://blood-lang.org/) 0.0.23** | The match server, and the judge that replays disputed ranked matches and every daily run |
| **[WebSocket](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API)** | Carries the moves of a live match, in lockstep |
| **[SQLite](https://www.sqlite.org/)** | Stores players, results, ratings and daily boards |
| **[OpenSkill](https://arxiv.org/abs/2401.05451)** | The rating method behind ranked play, written again in Blood |
| **[Web Crypto](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API) with Ed25519** | Signs players in with a key kept in their browser, without a password |
| **[Better Auth](https://better-auth.com/)** | Optional sign-in with another account, in [TypeScript](https://www.typescriptlang.org/) |
| **[Neon](https://neon.com/)** | Runs that sign-in service and its [PostgreSQL](https://www.postgresql.org/) database |
| **[Kysely](https://github.com/kysely-org/kysely), [node-postgres](https://github.com/brianc/node-postgres), [jose](https://github.com/panva/jose) and [ws](https://github.com/websockets/ws)** | Database access, signed tokens and the line to the match server, for the sign-in service |

### Website and player guide

| Technology | What it does |
| --- | --- |
| **[Astro](https://astro.build/) 7 and [React](https://react.dev/) 19** | Build the [website](https://www.lampblack.web.id/) and the guide, with the game's own 3D city behind them |
| **[React Bits](https://github.com/DavidHDev/react-bits)** | Four small text and card effects |
| **[Fontsource](https://github.com/fontsource/fontsource)** | The same two typefaces, served from the site itself |
| **[Vercel](https://vercel.com/)** | Hosts the site |

### Tests and release

| Technology | What it does |
| --- | --- |
| **[Node.js](https://nodejs.org/) 24** | Runs the rules, balance, replay and page tests |
| **[jsdom](https://github.com/jsdom/jsdom), [headless-gl](https://github.com/stackgl/headless-gl) and [pngjs](https://github.com/pngjs/pngjs)** | Press the page's buttons and draw its pictures without a browser |
| **[Playwright](https://github.com/microsoft/playwright)** | Plays online matches in real Chrome and Firefox |
| **[Python](https://www.python.org/) 3** | Serves the game on your own computer |
| **[GitHub Actions](https://github.com/features/actions)** | Tests every change to `main`, then releases it |
| **[Caddy](https://caddyserver.com/)** | Serves the game over HTTPS |
| **[Ubuntu](https://ubuntu.com/server) 24.04 and systemd** | Run the match server, the judge and the backups |

Want to build something like it? [funblood-webgl](https://github.com/azmi2409/funblood-webgl) teaches a coding agent what was learned here, from volumetric fog to online matches: `npx skills add azmi2409/funblood-webgl`.

## Help and feedback

[Report a bug](https://github.com/azmi2409/LampBlackTD/issues) with your browser, device and steps to reproduce it. Issues are public. For account, privacy or security concerns, [contact the developer privately](https://www.lampblack.web.id/support/#contact). Never post recovery codes, device keys or private room links.

## Play

Press **Light the lamp** when the loading screen is done. That press also starts the sound, which is on unless you turn it off. Pick a people and one of its fighters answers you.

- **Play online** finds you a match. If nobody else is around for 15 seconds, an unranked match starts with computer players.
- **Daily match** gives you one Quick run with a computer ally against two computers. No queue. Everyone starts with the same setup.
- **With friends** opens a private room with a code to share.
- **Tutorial** takes about three minutes and runs in your browser alone, also when the match server can't be reached.

In a match:

1. **Place fighters** on your roof before each wave. They battle by themselves.
2. **Spend oil** on upgrades, on pumps that raise your income, on items from the shop, or on raiders that join a rival's wave. Every raider you send also adds 19% of its price to each of your payouts for the rest of the match. Start a wave early and you're paid for the seconds you gave up.
3. **Keep your lamp lit.** Each lamp starts with 2,000 health. Bosses come every fifth wave, two at once on waves 20 and 25. If both lamps survive the final wave, prepare for sudden death.
4. **Throw your flare** once a wave. Press **Flare** (or `F`), then a spot on your roof, to stun the robots there for 1.2 seconds. While a boss marks the ground, the button counts down with it: press it any time to stop the move, or in the gold moment to stagger the boss for 2.5 seconds, when every hit does 50% more. A team 300 or more lamp health behind gets two flares a wave.
5. **Take a dare**, if you like, from wave 2 on. The robots on your own roof get 30% more health and 15% more damage, and more again for each dare you've won in a row. If none get past you, it pays oil on top of the wave's pay, and half as much again for each clean dare in a row, up to two and a half times. Robots that do get past you on a dare cost the lamp 1.5 times as much.
6. **Press Overdrive** when you need it. Every robot your roof beats charges it, and beating three or more at once charges it faster. For 9 seconds your fighters attack 2.2 times as fast and nothing hurts them.
7. **Call your champion** early, for 140 oil. It grows by fighting instead of by oil, and has one skill that you aim: press its button (or `Q`), then a spot on your roof, or pull from the button to the spot.

![Kiln Union fighters hold the front row against the Bailiff, the wave 5 boss](docs/battle.jpg)

Between waves, drag a fighter to another tile to move it for free, or onto another fighter to swap them. Tap a fighter for its reach, numbers and skills. Drag to look around, pinch or scroll to zoom. A calm track plays while you build and a battle track while you fight.

Earlier versions could also be played alone and offline. Those matches can't be continued. Their save stays in your browser, untouched, and the start page says so.

Keys: 1 to 6 pick a fighter, arrows and Enter place it, U upgrades the one you've selected, Q calls your champion or aims its skill, F throws the flare, P or Space opens the help card, Esc backs out.

## Elements and upgrades

The six elements stand on three sides, and the sides beat each other in a circle:

**Forge (Fire, Rock) beats Wild (Leaf, Thunder). Wild beats Tide (Air, Water). Tide beats Forge.**

An up arrow means 50% more damage; a down arrow means 35% less. Two elements of the same side are even. This works in both directions after plate, including on raiders. Healing is unchanged.

Every fighter has an element from the start, and every people has fighters on all three sides. The waves up to each boss share one side, and the next five always bring another. The line above your roof names the side of the coming wave and which of your fighters beat it, so you can build the answer before it arrives.

A fighter keeps its element for the whole match. Support actions can trigger offensive effects on a nearby enemy without a normal attack; Rock and Leaf protect the Mender itself.

Every fifth wave, choose which boss comes to your roof, by the item it drops: one from each side is on offer. The first is the default. Stop every boss on your roof before it leaks to win its item.

| Element | Effect | Raider with that element |
| --- | --- | --- |
| Rock | Take 15% less damage | Gate Hog |
| Leaf | Regain 1.5% max health per second | — |
| Fire | Burn for 20% of a hit over three seconds | Powder Rat |
| Air | Push back ordinary ground enemies | Sootwing |
| Water | Slow movement by 20% for two seconds | — |
| Thunder | Every fourth hit jumps to another enemy | Wrecker |

Some elements react when they meet on one robot:

- **Steam:** Water on a robot with three burns sets them all off at once, and scalds the robots beside it for half.
- **Fan:** Air on a burning robot passes the fire to the nearest one that isn't burning.
- **Shock:** when Thunder jumps from a wet robot, it reaches every wet robot around it.

Skills unlock at level 3 and stay active at levels 4 and 5. Level 5 doubles level 3's base health, damage and healing before rounding.

## Items

A fighter wears up to two items. Put them on, take them off or hand them to someone else between waves, for free. Everyone starts with the same one, bosses drop more, and the shop has three before each wave (35 oil at first, 10 more each wave).

| Item | What it does |
| --- | --- |
| Ember Core | Its hits set robots on fire |
| Storm Coil | Every 2nd hit leaps to 3 more robots |
| Powder Keg | What it beats blows up. A Mender beats too little for it |
| Giant Heart | A giant with double health |
| Dock Hook | Drags the farthest robot to it |
| Cold Lamp | Robots near it are 50% slower |
| Second Wick | Goes down, blows up, stands up again |
| Shadow Mask | A shadow at 60% strength fights beside it |
| Blood Valve | Heals 55% of the damage it does. Wasted on a Mender |
| Brass Bell | Robots go for it, and it takes 40% less |

Two that belong together become one on the same fighter. It still does what both halves did, and leaves room for another. A roof can hold one of each pair.

| Pair | Made of | What it adds |
| --- | --- | --- |
| Inferno Keg | Ember Core + Powder Keg | What it beats blows up and sets the rest on fire |
| Storm Heart | Giant Heart + Storm Coil | A giant whose every hit leaps to 5 more robots |
| Black Anchor | Dock Hook + Cold Lamp | Drags the whole crowd to it every 7 s |
| Phoenix Wick | Ember Core + Second Wick | Stands up again twice and leaves the ground burning |
| Hungry Pack | Shadow Mask + Blood Valve | 3 shadows at 60% strength that heal it with every bite |
| Thunder Bell | Brass Bell + Storm Coil | Whatever hits it is struck by lightning |
| Short Fuse | Powder Keg + Second Wick | Blows up each time it loses a quarter of its health |
| Dead of Winter | Cold Lamp + Brass Bell | Freezes everything around it every 4 s |

## Sudden death

After one last build the lamps go on as they are, so every robot you let through on the way there still counts. Swarms keep your last boss element (wave 15 or 25) and arrive every 15 seconds, each one robot larger per roof and 13% stronger. No building, pump income, free healing or revivals, even for the Overdue. Wax Nurses still heal living allies, Tea Boilers still shield, and Toll Ringers still raise temporary helpers. Spend oil on raiders: they arrive immediately during the fight.

First lamp out loses. If both go out together, fewer sudden-death leaks wins, then more kills over the match, then more oil earned. An exact tie is a draw. If neither goes out in five minutes of swarms, the brighter lamp wins, with the same tie-breaks.

## The four peoples

| People | Who they are | Their edge |
| --- | --- | --- |
| **Kiln Union**, orcs | Foundry workers with furnaces on their backs | **Strength up close.** Guards, Blades and Breakers hit 25% harder, everyone has 36% more health, and rage adds to it. They cost 32% more and are weak against flyers. Quick matches pay them 9% more per wave. |
| **Vitrine**, elves | Glassmakers dressed in what is left of the windows | **Speed.** They move and attack 25% faster, hit 14% harder and dodge every fifth hit. 16% less health (Guards 2%), and they cost 12% more. Piercing beams, reflected hits. |
| **Night Shift**, humans | Tram crews and medics nobody has paid in years | **Gunpowder and machines.** Pumps cost 20% less, and shots reach one tile farther. 8% less health. Double neighbor speed bonus, lost as neighbors fall. Siren Cranks attack and speed up nearby allies. Drills ignore plate. |
| **The Overdue**, undead | The dead who still owed money, and quit | **They get up again.** Each fighter rises once per regular wave at 20% health, and costs 23% less. 28% less health, and nobody rises in sudden death. Quick matches pay them 10% more per wave. Nearby kills raise helpers; Nurses spend health to revive allies. |

Each has its own six fighters: a guard, a blade, a gunner, a burster, a mender and a breaker. Each is also led by one champion:

| Champion | Skill | At level 3 it becomes one of these |
| --- | --- | --- |
| **Bessemer**, Kiln Union | **Hammerfall:** jumps onto a crowd, stuns it and breaks off a boss's move | A second blow, or robots go for him while he takes 60% less |
| **Cullet**, Vitrine | **Clean Line:** cuts everything on the line you draw, and each robot that falls brings it back sooner | The same cut on the way back, or robots below 30% health fall at once |
| **Captain Fuse**, Night Shift | **Powder Drop:** a powder keg lands on the spot you pick, and hits stunned robots harder | A second keg, or ground that burns |
| **Mister Arrears**, The Overdue | **Back to Work:** fallen robots get up and fight for you, and so do your own fallen fighters | They stay twice as long, or blow up when they go |

A champion learns from every robot that falls on its roof, twice as much from those it beats itself, and levels up when the wave is over.

## The robots and their skills

Some robots have a skill from the start. The others' wake partway through a match. The line above your roof names it before the wave starts, and the help sheet explains it.

| Robot | Skill | From wave | What answers it |
| --- | --- | --- | --- |
| Tallytick | **Huddle:** with two others close by, single hits do half | 6 | Bursters hit all of them in full |
| Writ Runner | **Vault:** jumps over the first fighter it meets | 6 | A second row |
| Stamp Gun | **Bursting crate:** every third shot hits everyone around its target | 7 | Gaps between your shooters |
| Watch Eye | **Spotlight:** whoever it hits takes 40% more from everything for two seconds | 9 | Shoot it first |
| Night Courier | **Never stops:** rides past every fighter, straight for the lamp | always | Slow or stun it, and keep somebody at the back |
| Patch Clerk | **Patch up:** gives the most damaged robot near it 30% of its health back, or a boss 3% | always | Shooters, a Dock Hook or your flare |
| Postal Mortar | **Long shells:** shells the fighter standing farthest back and everyone beside it | always | Spread the back row out, and use your flare |
| Fuse Puller | **Dead fuses:** switches off the items of fighters near it | always | Beat it first, from far away |
| Shutterback | **Closed shell:** shots do 60% less | 9 | A Breaker's first blow opens it for good |

Each boss has a move. It marks the ground, holds still for 1.6 seconds, then strikes whoever still stands there. A Breaker's stun, from level 3, breaks it off, and so does your flare.

| Boss | Move | What answers it |
| --- | --- | --- |
| The Bailiff | **Final notice:** strikes everyone on a long line | Don't line up behind your Guard |
| The Eviction | **Clear the roof:** throws everyone near it back | Guards hold their ground |
| The Last Auditor | **Audit alarm:** stuns everyone near it and repairs itself for each | Spread out |

Wave three has a twist, and so do the first and third wave after each boss. Everyone in a match gets the same ones, dealt by the seed.

| Twist | What happens |
| --- | --- |
| Blackout | Shooters see less than two tiles. A flare lights your roof for 7 seconds, and you get one more |
| Stampede | Twice as many robots, half as strong, and running |
| Colossus | One giant with nearly the health of the whole wave. It breaks open into Tallyticks, and drops an item |
| Break-in | Most of them climb in over the sides |
| Oil Run | Five oil carriers run past without fighting. Each one you stop pays, and the rivals share the oil of any that get away |

## Level 3 paths

Choose one path when upgrading a special fighter to level 3. The upgrade price includes it. The path belongs to that fighter alone and cannot be changed. A cyan diamond marks the first path; amber pennants mark the second.

| Fighter | First path | Second path |
| --- | --- | --- |
| Slag Slinger (Gunner) | Wider burning pool | Hotter pool |
| Hammer Boss (Breaker) | Wider slam | Longer stun |
| Toll Ringer (Burster) | More helpers | Fewer, stronger helpers |
| Wax Nurse (Mender) | Spend less health | Revive with more health |
| Lens Shot (Gunner) | Longer beam | Stronger first hit |
| Pane Bearer (Guard) | Reflect more damage | Protect nearby allies |
| Siren Crank (Burster) | Wider aura | Faster crew |
| Drill Hand (Breaker) | Strip plate for allies | More boss damage |

Siren Crank attacks like the other Bursters, at 70% of their damage, because its siren also speeds up the crew around it. It hits robots anywhere its siren reaches. Leaf also heals nearby crew and Rock wards them. Overlapping speed bonuses use the strongest aura.

## Install it

Lampblack can sit on a home screen or a computer like an app and open full screen. In Chrome or Edge, choose **Install** (from the second visit the start page has a line for it). On an iPhone or iPad, open Share and choose **Add to Home Screen**. The iPhone app has its own storage. Link a sign-in before installing, then sign in there, or use your recovery code. If sign-in finishes in Safari, return to the installed game. Type private room codes in the app if links open in Safari.

An installed game changes to a new version when it opens, when you come back to the start page, or when you press Play online. It never does so during a match. Once kept on the device, it opens without a connection too, and the tutorial works there.

## Run it locally

There is no build step and nothing to install. In this folder, run:

```
python3 serve.py
```

Then open http://localhost:8000. Serve only the game files, not the entire checkout: it may contain `.env.local` and private server data. The page loads Three.js r149 from jsDelivr (unpkg as a second source) and its fonts from Google Fonts, so it needs a connection and a browser with WebGL.

## Code

- `js/sim.js` rules. One JSON state, changed only by `Sim.command(S, playerId, cmd)` and `Sim.step(S)` (20 ticks a second). The same seed gives the same match. Numbers sit at the top: `CFG`, `FIGHTERS`, `PEOPLES`, `FOES`, `RAIDERS`, `WAVES`, `MODES`.
- `js/best.js` the result card: how close it was, wave by wave, and your best run, kept in this browser only.
- `js/info.js` unit descriptions. Every number comes from `sim.js`, so change it there and the text follows.
- `js/ai.js` computer players. They send the same commands as a person.
- `js/robots.js` the robots: their joints, what they are made of and how they walk. Their shapes come from `sculpt/`.
- `sculpt/` the shapes, written in Blood. The living are soft shapes melted together, with folds, cuts and paint. The robots, the oil pump and the city are hard plates and parts. `sculpt/build.sh` bakes the living into `js/sculpt.js` and compiles the rest to `js/sculpt.wasm`, which builds them while the game loads.
- `js/figures.js` how the living are put together: those bodies, two bones for every point, and the skeleton that moves them. `js/fighters.js` holds the four peoples, their 24 jobs and the three hired creatures.
- `js/models.js` (the oil pump), `js/world.js`, `js/view.js` drawing. They read the state and never change it.
- `js/surface.js` what things are made of: noise maps, materials, water, fire and ambient occlusion.
- `js/wet.js` the weather: shallow water, rain, splashes, oil and blood. It reads the match and never changes it.
- `js/reel.js` the bosses' scenes: who stands where, where the camera is and when something lands. It never touches the match.
- `js/light.js` how the picture is finished: reflections, light in the smoke, depth of field, glow and the film curve.
- `js/app.js` the game as an app: noticing a new version, the line about installing. `js/sw.js` is the service worker that keeps one whole version on the device. It compares `revision.txt`, which the deployment writes, so none of this happens on your own computer. It also needs the header `Service-Worker-Allowed: /` on `js/sw.js` (in `server/deploy/Caddyfile`). Without that header the browser refuses it, and only opening offline is lost.
- `css/app/` the icons, the web app manifest and the picture that shows when someone shares the link. `favicon.svg` is a simpler lantern for 16 to 48 pixels, `icon.svg` the full one that the larger icons were made from. The maskable ones have more room around the lantern, because Android cuts them to its own shape. The whole folder can be copied to another page of the game.
- `js/game.js` taps, panels, the tutorial (`LESSON`) and the loop. `Sim.solo` still runs the tutorial and the match behind the start page. `js/audio.js` plays the effects and makes the music. `js/boot.js` runs the loading screen: the library, the files in order, then the sounds.

In the code, `mills` are the oil pumps and `brass` is oil. Browser storage uses `springhold-` names from the first version, so people keep their settings.

`css/style.css` starts with the colors, panels and buttons that every screen shares. `css/hud.css` is the match, `css/online.css` the online screens.

### Surfaces and light

The opening screen uses SVG artwork for the lantern and rooftops. At the start, `surface.js` grows three tiling maps from noise: grit for concrete and asphalt, streak for metal and planks, hide for skin and cloth. Each packs a normal map, a roughness map and a tone map into one texture.

One low sun throws soft shadows (`sun` in `view.js`), and ambient occlusion darkens corners and the ground under things (`Occlusion` in `surface.js`).

- **Subsurface scattering:** skin, cloth, wax and leaves let light sink in, so it spreads past the edge of the shadow (`SINK` in `surface.js`).
- **Physically based light:** city, robots, fighters, pumps and water share one model (`PBR` and `SHADE` in `surface.js`). Colors are painted by eye and lit in linear numbers. The sun and the five nearest lamps use the GGX highlight, the sky is a blurred reflection scaled by a split-sum fit, and metal takes its color from what it reflects.
- **Planar reflection:** the scene is drawn once more from below the roofs (`Mirror`), and the puddles, the pools and the canal look into it. The smoke high up is torn so there is something to see in them from above.
- **Caustics:** two drifting copies of a net of light, bright where they agree, on the canal floor and in the deeper puddles.
- **Robots:** bevelled plates, pistons, hoses and lenses, made of chipped paint, bare steel, polished rods or rubber (`robot` in `surface.js`). Legs bend at real knees and are driven by the ground covered, so feet stay where they are put down (`RIG` in `robots.js`).
- **Fighters:** each body is modelled in `sculpt/` from soft shapes that melt together. [Bloodshot](https://github.com/anomalyco/bloodshot)'s mesher cuts the surface ahead of time, shade and wear are baked into its folds, and points are thinned out where it is calm. After a change there, run `sculpt/build.sh` (it needs Clang 16 or newer and fetches Blood and Bloodshot itself) and commit `js/sculpt.js` and `js/sculpt.wasm`. The arms are placed so both hands hold the tool, and stay on it through every blow. Skin, cloth, leather, metal, glass, wax and wood each take light their own way (`living` in `surface.js`).
- **Ground:** each people has its own tiles, road and litter (`GROUND` in `world.js`): brick, mossy pavers, steel plates or old flagstones.
- **Shallow water:** a stream crosses every road and a few pools lie between the tiles (`POOLS` in `wet.js`). One small depth map tells the shader where the water is and the feet when to splash. It is only for looks: nobody walks slower.
- **Rain and spills:** the graphics chip moves every raindrop. Robots leak oil, fighters bleed in their people's color, and the rain washes the stains away after the fight.
- **Volumetric light:** each ray is walked in 16 steps (`Fog`), asking the shadow map and the holes in the smoke (`gap` in `surface.js`) where the sun gets in, and adding the nearest eight lamps and fires. The same holes light the ground, so a shaft ends in its own patch of light. The siren over each gate turns a red beam.
- **Atmospheric perspective:** the farther something is, the more smoke stands before it. Blue goes first, and the smoke glows toward the dead sun (`SMOKE` and `haze`). It replaces three.js's flat fog in every material, and the sky starts from the same colors.
- **Depth of field:** the roof you play on is sharp, the street and the far roofs go soft (`Lens`). Boss scenes and the start page use a stronger lens. An upright phone skips it during play.
- **Glow and tone:** fire and lamps are drawn brighter than white, bleed into their surroundings, and the ACES film curve brings it all back to the screen (`Film`).

If a device falls behind, the game lowers the resolution first, then drops depth of field, reflections, ambient occlusion with the lamplight on surfaces, fog and shadows, one at a time. If that doesn't make it faster, they come back. A browser that can't draw light brighter than white gets the plain picture without reflections, fog, depth of field, glow and film curve.

### Sound

The effects and the city's background sit in one file, `sounds/lampblack-sounds-2.mp3`, made with ElevenLabs. `CLIPS` in `audio.js` says where each one starts and how long it is. While the file loads, or if it isn't there, `audio.js` synthesises simpler versions. Every button clicks, unless it makes a sound of its own.

A second file, `sounds/lampblack-voices-and-start-2.mp3`, holds the start page's loop (`TITLE`) and two spoken lines for each people (`LINES`), also made with ElevenLabs. Pick a people and one of them speaks. If that file isn't there, the start page plays the city's background and the made-up music, and nobody speaks.

The music of a match is in a third file, `sounds/lampblack-music-2.mp3`, made with ElevenLabs too: an uneasy track between waves, a battle track that starts as a ticking pulse and builds, and a third for a boss or a lamp below a quarter. Battle and boss share a tempo, so one takes over from the other in step. The music ducks under the biggest hits, a heartbeat joins while your lamp is almost out, and between waves something far off is heard now and then. `TRACKS` says where each starts and which part repeats. The loading screen doesn't wait for it. Until it has loaded, or if it isn't there, `audio.js` makes up its own music as you play.

### Boss scenes

Each boss has two short scenes made from the game's own figures, camera and light (`js/reel.js`): one as it arrives (`SCENES`), and one as it falls (`FALLS`). A falling robot breaks into the real parts it was built from (`wreck` in `robots.js`).

In a match the first plays as the boss wave opens: about 7 seconds the first time you meet a boss, 3 seconds after that. The second plays as the next build starts, 5 to 6 seconds, if you beat the boss on your roof. The match goes on underneath, with the build clock in view, and a tap, Skip, Esc, Space or Enter ends the scene at once. The help sheet has a switch for them, and the tutorial has none. From the start page, open **See their fighters**, then **Robots**, then a boss to watch either one. With reduced motion, a still picture takes their place.

The arrivals' sound is one file, `sounds/lampblack-boss-scenes.mp3`, made with ElevenLabs and mixed to fit the pictures. `FILMS` in `audio.js` says where each scene starts. If the file isn't there, they use sounds from the match, as the falls do.

Sound is on by default. Browsers keep a page silent until someone presses something, so the loading screen ends on one button, and that press starts the sound. The screen shows how much has really arrived. Once the game is ready it waits at most six seconds for the sounds, and a missing file never holds it back.

### Aggro

`CFG.AGGRO` says how near an enemy must come to be noticed. Melee fighters measure it from their own tile, so they hold their ground. They go farther only for a robot that gets past the row in front of them (`PASS`), or one that hits them or a fighter close by (`HELP`). Ranged fighters answer shooters: when one hits anybody on their roof, Gunners and Bursters with nothing in range walk up until they can shoot back. Menders stay with the wounded.

### Online matches

Open [play.lampblack.web.id](https://play.lampblack.web.id/), press **Light the lamp**, then choose **Play online**, **Daily match** or **With friends**.

- **Private room** (With friends): no account needed. Give your room name, open a room and send its link or five-character code. Two to four friends can play, with computers in empty seats. The host chooses Quick or Full.
- **Play online:** choose Google, GitHub or X when available, or **Play as guest**. Pick a unique game name (3–16 letters, digits, `_` or `-`, ignoring case). Your provider’s name, photo and email are not your player profile.
- **Find a match:** Choose your people and **Unranked** or **Ranked**. Both play Quick (15 waves). Four people play 2v2; otherwise two duel after three seconds with equal computer allies. Alone for 15 seconds, an unranked search starts a match with computers by itself. A ranked one offers an **unranked** match with computers and keeps looking. One queue place per account; reconnect within 30 seconds to keep it.
- **Ranked:** you start at 1000 MMR. Search starts within 100 points and widens by 50 every ten seconds. The server balances teams and limits each pair of opponents to three rated meetings in 24 hours. Only ranked human seats count. After ten rated matches, check your place and the top 100 on **Leaderboard**.
- **Leaving:** pressing Leave or being gone at the end costs a loss even if your side wins. A losing teammate who stays loses half the points. A side with no people left forfeits. Server restarts aren't departures.
- **Disputes:** if reports disagree or a final report misses the deadline, ratings wait for the replay judge. It replays the recorded moves with the original rules. A proven win or draw counts normally. If the recording is intact but stops before the outcome, the match is void. Missing or damaged evidence and unavailable rules stay open for review. Three open disputes pause ranked play only. The judge doesn’t ban players or check unanimous false reports.
- **Account → Link a sign-in:** add one or more services while signed in to keep the same name, rating and history. Accounts never merge. On another device choose the same service and provider account. Your first device stays signed in. A saved device key works even if the [sign-in service](auth/README.md) is down.
- **Recovery:** copy the recovery code when it appears. Your browser remembers a sign-in key, not the code. **Have a recovery code?** replaces the code and signs out all old devices. Save the new code immediately. Without a key, linked sign-in or recovery code, there is no password reset. **Delete account** removes the name, credentials, links, rating and all leaderboard entries. Past regular match results stay under **Deleted player**. If the sign-in service is offline, it removes its login records when it reconnects.

Account operations need Web Crypto with Ed25519 on HTTPS or localhost. Never send a recovery code to another player.

The [match server](server/README.md) orders and times moves. Every browser runs `sim.js` and `ai.js` on that same list and compares fingerprints after each wave. Robot order and landing positions use separate dice for each roof and wave, independent of raids and computer decisions. A separate native Blood judge replays private recordings for ranked disputes and daily runs; only the match server updates ratings.

- `js/match.js` the shared match: takes the list, keeps time with the server, and makes your own view of it, in which you are always seat 0. That is why `game.js` and `view.js` hardly know about it. Your own moves show at once and are confirmed a moment later.
- `js/net.js` the connection: it comes back by itself after a drop or a reload, with your seat.
- `js/online.js` the queue, rooms, account, leaderboard and the one line about the connection during a match. The server's address is at the top: `HOME`, which the deployment fills in, or play.lampblack.web.id. On localhost and home networks the page looks for a server on the same computer.

If you change the rules, keep to `+ - * /`, `Math.sqrt`, `min`, `max`, `abs` and rounding. Browsers may round `Math.hypot`, `**` and sines differently in the last digit, and one digit is enough to end up in two different matches. `tests/online.js` checks this. Players with different versions of the rules can't share a room.

Change [both copies of the rules](server/README.md#changing-the-rules) together. `npm test` and `blood test` replay the same versioned recordings.

There is no manual pause or faster speed.

#### Daily match

The daily match changes at **00:00 UTC** (07:00 in Jakarta). The screen shows the next opening in your own time zone. Kiln Union, Vitrine, Night Shift and The Overdue take turns. Everyone gets the same computer ally, rivals, robots, landing places, elements, twists and choices of bosses. Your moves are yours, and the computers react to them. The board includes the top 100 and your own place. You can also see yesterday's board.

You need an account, guest or linked. Allow 15–20 minutes: starting uses your one run on that board. If you drop, the game waits and no computer takes your seat. You have five minutes away **in total**; server downtime doesn't use them. Sign in on another tab or device and choose **Continue today's match** to resume. Confirming Leave ends the run, as does reaching 50 minutes of match time. A run past midnight counts on the board where it started. If the rules change during the day, a fresh board opens with a new run; the earlier board and any runs already in progress keep their old rules.

Every run is replayed by the judge. A win earns 1,500 plus damage to the rivals' lamp (2,000 minus what is left), plus your own lamp's remaining health. A sudden-death loss or draw gets 1,500 plus that damage. An earlier loss or unfinished run gets 100 per completed wave. Ties favor wins, then fewer leaks on your own roof; exact ties share a place. If available, the result shows what a computer scored in your seat. **Being checked** means your score is provisional. An unchecked run has no place; if the replay fails, it stays off the board.

Only accounts with a linked sign-in can appear on the board. A guest can see where they'd place and link that day to claim it. **Share** makes a picture and a text version; it leaves out your name unless you opt in and never reveals the setup or your moves. Daily matches do not affect ranked ratings.

## Tests

Node only, no packages:

```
npm test
node tests/balance.js 8 normal normal
```

- `tests/rules.js` the rules, exact replay, and packing a match's state.
- `tests/info.js` measures reach, damage, timing, skills and aggro in real fights and compares them with the descriptions.
- `tests/sculpt.js` checks that every sculpted body is there and closed.
- `tests/sounds.js` plays every effect through a stand-in for the browser's audio, with and without the sound files.
- `tests/app.js` checks that the icons and the manifest are there and the right size, and plays the service worker through new versions, lost connections and half-finished downloads.
- `tests/aggro.js` checks that melee fighters hold their ground without standing idle.
- `tests/online.js` the shared match: the rules' math, harmless names and moves, the view from every seat, and four seats with uneven lines and reloads that must stay equal. With a server's address it plays whole matches through it: `node tests/online.js ws://localhost:8123/ws 10`.
- With Node 24 and a **local test server**, `node tests/online.js --queue ws://127.0.0.1:8123/ws 200 2` starts 200 queued matches with drops and reloads. See [server tests](server/README.md#tests) for the accelerated clock, crash tests and browser run.
- `node tests/replay-test.js` checks offline dispute review. On Linux, `node tests/online.js --ranked "$PWD/server/lampblack" 200` runs a disposable ranked queue, checks fingerprints against the archives and reconciles rating changes. See [server tests](server/README.md#tests) for modified clients, upgrades and ranked crash recovery.
- `tests/balance.js [matches] [novice|steady|easy|normal|hard] [easy|normal|hard|all] [seed offset] [kiln|glass|night|due|all]` plays full matches. `node tests/balance.js 20 normal all 0 all` runs 20 per people per difficulty. Add `--quick` for 15 waves or `--json` for match times, shard, element and path counts, and team wins by first boss outcome. Sudden-death times include the last build. Set `CFG.EQUALIZE` to `false` in `js/sim.js` to compare keeping the lead.
- `node tests/daily-picks.js /path/to/judge` measures the daily pick with the matching native judge: 100 days per people, five trials per day, no server or live data. See [server tests](server/README.md#tests).

`tests/page` plays the page through its buttons and draws pictures without a browser. `tests/page/load.js` runs the loading screen with files that are slow, missing or refused. `tests/page/online.js` has a phone page and a computer page play together through a match server on this computer; add `alone` for one player who waits for computers, or `down` for a server that doesn't answer. It needs packages, and a display such as Xvfb on Linux:

```
npm install --no-save three@0.149.0 jsdom pngjs gl
xvfb-run -a node tests/page/dom.js 390 780 phone kiln
xvfb-run -a node tests/page/dom.js 390 780 phone kiln learn
xvfb-run -a node tests/page/online.js 8123 alone
```

`learn` plays the tutorial. Pictures go to `/tmp`.
