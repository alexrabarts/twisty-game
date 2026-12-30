// The ways (js/world/access.js) that lead to a house the game leaves out: the importer gives a mapped house its way, and
// the page may find no room for the house itself (land that falls more than Scenery.FOOTING_MAX_M under it, a front door
// with no room for its steps, water). Its drive then ended in the air. Every house with a way is seated here as the page
// seats it (Scenery.buildTileSteps); a way no drawn house uses goes in `unbuilt` of the folder's access/doors.json, and
// WorldAccess.decode gives it no points. Idempotent; run it again after access.mjs or infill.mjs.
//   node --experimental-vm-modules tools/world/unbuilt.mjs <folder> [--check]    (world, or a folder of worlds/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGame } from '../../tests/helpers/load-game.js';
import { diskFetch } from '../../tests/helpers/world-fetch.js';
import { realHouses } from '../../tests/helpers/house-models.js';
import { modelStandIns } from '../../tests/helpers/world-clearance.js';
import { seal } from './tour.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const [folder, ...flags] = process.argv.slice(2);
const base = folder === 'world' ? 'world' : `worlds/${folder}`, dir = path.join(ROOT, base);
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const game = loadGame(undefined, []), { THREE, Scenery, WorldAccess, WorldEnvironment } = game, M = 512;
// (the ways as the importer made them, those already in the list too: some houses are left out because their own way
// crosses their steps. With it gone such a house stands, with no way, and a second run would call the way back)
const decode = WorldAccess.decode;
WorldAccess.decode = json => decode({ ...json, unbuilt: [] });

const real = realHouses(game);
const models = { ...modelStandIns(THREE, fs.readFileSync, new URL('../../', import.meta.url)), houses: real.filter(h => h.name.startsWith('house_')), sheds: real.filter(h => h.name.startsWith('shed_')) };
const env = await WorldEnvironment.load(new THREE.Scene(), { id: manifest.stages[0].id, fetchFn: diskFetch().fetchFn, models, digest: async () => '0' });
const { scenery, data } = env, { paths } = env.ground.access;
// (no trees, and the last step of a house that stands tells where)
scenery.treeSitesSteps = scenery.gardenSitesSteps = function* () { return []; };
let stands = [];
scenery.doorOfSteps = function* (foot, at) { stands.push(at); return null; };

const byIndex = new Map(data.buildings.map(b => [b.index, b])), tiles = new Map();
for (const p of paths) {
    const b = p.from && byIndex.get(p.from.b);
    // (a mapped wall is drawn by its own rules)
    if (!b || b.kind === Scenery.KIND_WALL) continue;
    const key = `${Math.floor(b.x / M)},${Math.floor(b.z / M)}`;
    if (env.hasTileData(key)) (tiles.get(key) || tiles.set(key, []).get(key)).push([p, b]);
}
const gone = new Set();
for (const [key, list] of tiles) {
    const [tx, tz] = key.split(',').map(Number);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (env.hasTileData(`${tx + i},${tz + j}`)) await data.ensureTile(`${tx + i},${tz + j}`);
    await data.ensureTile(key);
    await data.ensureChunks(data.chunksNear((tx + 0.5) * M, (tz + 0.5) * M, M));
    stands = [];
    scenery.buildTile(data.tile(key), null, data.buildings.filter(b => Math.floor(b.x / M) === tx && Math.floor(b.z / M) === tz), null, false);
    for (const [p, b] of list) if (!Scenery.rowOf(b).some(r => stands.some(([x, z]) => Math.hypot(x - r.x, z - r.z) < 0.5))) gone.add(p.id);
}
// (a way that another house's way runs into stays)
const byId = new Map(paths.map(p => [p.id, p]));
for (const p of paths) {
    if (gone.has(p.id)) continue;
    for (let q = p.to && byId.get(p.to.path); q && gone.has(q.id); q = q.to && byId.get(q.to.path)) gone.delete(q.id);
}

const unbuilt = [...gone].sort((a, b) => a - b), file = path.join(dir, 'access/doors.json'), doors = JSON.parse(fs.readFileSync(file, 'utf8'));
const same = JSON.stringify(doors.unbuilt || []) === JSON.stringify(unbuilt);
console.log(`${folder}: ${unbuilt.length} of ${paths.length} ways lead to no house${same ? '' : flags.includes('--check') ? `; the file has ${JSON.stringify(doors.unbuilt || [])}, not ${JSON.stringify(unbuilt)}` : '; written'}`);
if (!same && flags.includes('--check')) process.exit(1);
if (!same) {
    fs.writeFileSync(file, `${JSON.stringify({ ...doors, unbuilt })}\n`);
    seal(dir, manifest, v => Buffer.from(`${JSON.stringify(v)}\n`));
}
process.exit(0);
