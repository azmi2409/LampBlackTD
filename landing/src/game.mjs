// Build time only. Use the shipped rules and the same descriptions as the in-game guide.
import { createRequire } from 'node:module';
const require = createRequire(`${process.cwd()}/package.json`);
require('../js/sim.js');
export const info = require('../js/info.js');
export const sim = globalThis.Sim;
export const peoples = Object.fromEntries(Object.entries(sim.PEOPLES).map(([id, {name, kin, units}]) => [id, {name, kin, units}]));
