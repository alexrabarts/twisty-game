// The runtime's town rule (js/world/townground.js) in node, from the same file the page loads: TownGround.levelAt
// (buildings, x, z) gives 'core', 'street', 'edge', 'farm' or null, TownGround.yardM(level) the yard each level lays
// round a house, TownGround.RULE the numbers. For the importer's rules that must agree with the runtime's
// (tools/world/access.mjs, tools/world/towns.mjs)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const source = fs.readFileSync(path.join(HERE, '..', '..', 'js', 'world', 'townground.js'), 'utf8');

export const TownGround = new Function(`${source}\nreturn TownGround;`)();
export const townLevelAt = (buildings, x, z) => TownGround.levelAt(buildings, x, z);
export const townYardM = level => TownGround.yardM(level);
