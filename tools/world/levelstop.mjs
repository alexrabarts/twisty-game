// Fits the plane of one stop's area of a built world folder again, to the 2 m height model and by the stop's own rule in
// route.json (`trim`), with no import: the plane (and the way in, `turnIn` and `through`) in the manifest and the folder's seals change, no height does (the game
// holds the land under a stop's area itself, StopArea.pits). For a stop movestop.mjs put in place: it reads the folder's
// 8 m land, where a house pad or a hillside inside the outline lifts the plane.
//
//   node tools/world/levelstop.mjs <folder> <stage id> [start]        e.g. worlds/medel disentis-bunker
//
// The model is the cached one (~/Library/Caches/twisty-world/alti3d/2m); nothing is fetched. Safe to run again: it
// gives the same bytes. Then parking.mjs <folder> <stop id>, for the places and their ways in.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { groundPlane, inside } from './stops.mjs';
import { Dem } from './dem.mjs';
import { seal } from './tour.mjs';
import { decodeWorld } from './encode.mjs';
import { rideSamples } from './stations.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..', '..');

export async function levelStop(folder, id, at = 'end') {
  const dir = path.join(ROOT, folder), manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const stop = manifest.stops.find(s => s.stage === id && s.at === at), def = JSON.parse(fs.readFileSync(path.join(HERE, 'route.json'), 'utf8')).slices[id].stops[at];
  const { e0, n0 } = manifest.origin, xs = stop.ring.map(p => p[0]), zs = stop.ring.map(p => p[1]);
  const dem = new Dem(path.join(os.homedir(), 'Library', 'Caches', 'twisty-world', 'alti3d', '2m'));
  await dem.preload([Math.min(...xs) + e0 - 10, n0 - Math.max(...zs) - 10, Math.max(...xs) + e0 + 10, n0 - Math.min(...zs) + 10]);
  const old = stop.plane, plane = groundPlane(stop.ring, stop.x, stop.z, (x, z) => dem.sample(x + e0, n0 - z), !!def.trim);
  if (!plane) throw new Error(`${id}: no height model under the stop`);
  // (`through`: the way in keeps to the road past these points of it before it turns into the area. The nearest corner of
  // the bunker's yard is the end of its stone wall, and riders and camera cut close round it)
  const through = (def.through || []).map(([e, n]) => [Math.round((e - e0) * 100) / 100, Math.round((n0 - n) * 100) / 100]);
  if (through.length) {
    const path_ = stop.path.filter(p => !through.some(q => q[0] === p[0] && q[1] === p[1])), k = path_.findIndex(p => inside(stop.ring, p[0], p[1]));
    path_.splice(k < 0 ? path_.length : k, 0, ...through);
    stop.path = path_;
  }
  // (`turnIn`: the point of the ride the riders leave it at, where a mapped road goes down to the area. The straight way
  // in to the car park at Lauterbrunnen went over its wall, 3 m under the road. The stage's line stays where it is)
  if (def.turnIn) {
    const { ride, edges } = decodeWorld(dir), samples = rideSamples(edges, ride.path), x = def.turnIn[0] - e0, z = n0 - def.turnIn[1];
    let near = 0;
    for (let i = 1; i < samples.s.length; i++) if (Math.hypot(samples.x[i] - x, samples.z[i] - z) < Math.hypot(samples.x[near] - x, samples.z[near] - z)) near = i;
    stop.s = Math.round(samples.s[near] * 10) / 10;
    stop.path[0] = [Math.round(samples.x[near] * 100) / 100, Math.round(samples.z[near] * 100) / 100];
  }
  // (the same area may be another stage's start)
  for (const s of manifest.stops) if (JSON.stringify(s.ring) === JSON.stringify(stop.ring)) s.plane = plane;
  seal(dir, manifest, v => Buffer.from(`${JSON.stringify(v)}\n`));
  return { old, plane };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder, id, at] = process.argv.slice(2), { old, plane } = await levelStop(folder, id, at);
  console.log(`${id}: plane ${JSON.stringify(old)} -> ${JSON.stringify(plane)}`);
}
