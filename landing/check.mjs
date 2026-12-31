// Run after building. Check what a visitor without JavaScript can read and follow.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sim } from './src/game.mjs';

const site = 'https://www.lampblack.web.id';
const play = 'https://play.lampblack.web.id/';
const read = path => readFileSync(`dist${path}`, 'utf8');
const pages = new Map();
for (const [, url] of read('/sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g)) {
  assert.equal(new URL(url).origin, site);
  const path = new URL(url).pathname;
  const html = read(`${path}index.html`);
  assert(html.includes(`rel="canonical" href="${url}"`), path);
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.equal((data.about ?? data).potentialAction.target, play);
  assert(!/\b(?:NaN|undefined)\b/.test(html.replace(/<script\b[^>]*>.*?<\/script>/gs, '')), path);
  pages.set(path, html);
}
for (const [path, html] of pages) {
  for (const [, href] of html.matchAll(/<a\s[^>]*?href="([^"]+)"/g)) {
    if ([play, 'https://azmi.web.id/', 'mailto:azmimuwahid@gmail.com', 'https://policies.google.com/privacy', 'https://myaccount.google.com/connections'].includes(href)) continue;
    if (/^https:\/\/github\.com\/azmi2409\/LampBlackTD(?:\/issues(?:\/new)?)?$/.test(href)) continue;
    if (href === '/game/three-license.txt' || href === '/react-bits-license.txt') { assert(read(href).includes('Copyright')); continue; }
    const { pathname, hash, origin } = new URL(href, site + path);
    assert.equal(origin, site);
    assert(pages.has(pathname), `${path} links to missing page ${href}`);
    if (hash) assert(pages.get(pathname).includes(`id="${hash.slice(1)}"`), `${path} links to missing target ${href}`);
  }
}
const fighters = pages.get('/guide/fighters/'), champions = pages.get('/guide/champions/');
for (const [id, people] of Object.entries(sim.PEOPLES)) {
  for (const [job, name] of Object.entries(people.units)) {
    assert(pages.get('/').includes(name), `Missing from roster: ${name}`);
    const article = (job === 'champ' ? champions.split(`<article id="${id}"`) : fighters.split(`<article id="${id}-${job}"`))[1].split('</article>')[0];
    assert(article.includes(name));
    assert.equal(article.match(/<th scope="row">/g).length, sim.CFG.LEVEL.length);
    for (const path of sim.PATHS[id]?.[job] ?? []) assert(article.includes(path.name));
    if (people.aura && job === 'burst') assert(article.includes('<th>Hit</th>'));
  }
}
for (const [i, wave] of sim.WAVES.entries()) {
  const article = pages.get('/guide/waves/').split(`<article id="wave-${i+1}"`)[1].split('</article>')[0];
  for (const [type,count] of wave.u) assert(article.includes(`${count} × <a href="#${type}">${sim.FOES[type].name}</a>`));
}
console.log('Static guide, roster, wave lineups, canonical URLs, Play actions and links passed.');
