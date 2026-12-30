// Where the riders park at a stop: a place for each bike, found on the stop as it is (its outline, the houses, walls
// and road round it), with the way a bike rides into it. The owner, 2026-12-28: "rather than build the map around the
// bays, how about we adapt the finishing places of each bike depending on the map?"
//
//   node tools/world/parking.mjs [folder or stop id ...] [--dry]        e.g. worlds/susten; every folder with none
//
// Run it after an import or movestop.mjs, and after a change to what stands on a stop (js/world/sights.js). It writes
// each stop's `slots` ([{x, z, heading, way}], the first to fill first), `wayFrom` (the point of `path` the ways
// leave it at), `leave` (where the crew stands to set off, below), `out` (the player's
// place and where its straight way out meets its lane) and the folder's seals; nothing else. Safe to run
// again: it gives the same bytes.
//
// Where the stop has painted car bays (CarPark), the bikes share those, three abreast in each (`bay: true`), and no
// car is parked there. The owner: "we already have bays there. you can fit 3-4 bikes in a car bay". Bikes that close
// cannot all turn to the road at once, so the next leg's crew stands in the lane beside them (`leave`). In a yard with
// no paint each bike takes a free place:
//
// How: every pose a bike can ride to from the way in is found first (reachable: a flood over place and heading, in arcs
// of TURN_M and straights), so a place always has a way into it. Then a group is grown from many first places, each
// next one the pose that costs the least beside those taken, and the cheapest group is kept.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { seal } from './tour.mjs';
import { STOP } from './stops.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const json = v => Buffer.from(`${JSON.stringify(v)}\n`);
const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 1e4) / 1e4;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export const PARK = Object.freeze({
  // the flood: headings, metres a move, the cell two poses share, and how far past the stop it looks
  turns: 24, turnM: 3, straightM: 0.6, cellM: 0.4, nearM: 10,
  // room from the middle of a bike under way to the edge of the paving and to a wall
  edgeM: 0.45, wallM: 0.7, kerbM: 0.6,
  // a parked bike's half length and half width, its room to the edge, to a wall and to the carriageway
  half: [1.1, 0.45], parkEdgeM: 0.25, parkWallM: 0.6, roadM: 1.6,
  // straight in over this at the end of a way; the free room each side of a parked bike
  lastM: 1.2, roomM: 0.4,
  // what a rider likes: the bike this far in from the edge, its neighbours this far off, middle to middle
  nearEdgeM: [1.1, 2.2], beside: [1.9, 3.4],
  firsts: 60, vergeCost: 12, vergeM: 6, noOutCost: 6,
  // in a car bay: bikes abreast, metres between their middles, the middle one this far back, their noses from the head
  abreast: 3, pitchM: 2.5 / 3, backM: 0.45, noseM: 0.4,
  // the way into a bay ends straight, from a pose this far behind the bike, this near its line
  // on that line before it is level with its neighbours
  behindM: [4, 6.8], lineM: 2.5, offM: 0.35, overM: 0.2, offRad: 0.16,
  // the crew that sets off from the lane: middle to middle, and clear of the player's way out
  leaveGapM: 2.3, leaveWayM: 1.3, outWallM: 0.7
});

// Every pose a bike reaches from `start` {x, z, heading}: Map(cell -> {x, z, heading, m, from, straight}). `free(x, z)`:
// a bike under way may be there
export function reachable(start, free, near, P = PARK) {
  // (a metre over a verge, where no paving joins the road and the stop, costs vergeCost: it is crossed at its narrowest)
  const price = (x, z) => (free(x, z) === 'verge' ? P.vergeCost : 1);
  const da = 2 * Math.PI / P.turns, arc = P.turnM * da, out = new Map(), queue = [];
  const key = p => `${Math.round(p.x / P.cellM)},${Math.round(p.z / P.cellM)},${((Math.round((p.heading - start.heading) / da) % P.turns) + P.turns) % P.turns}`;
  const put = p => { let i = queue.push(p) - 1; while (i > 0) { const up = (i - 1) >> 1; if (queue[up].m <= queue[i].m) break; [queue[up], queue[i]] = [queue[i], queue[up]]; i = up; } };
  const take = () => {
    const top = queue[0], end = queue.pop();
    if (queue.length) { queue[0] = end; for (let i = 0; ;) { let c = 2 * i + 1; if (c >= queue.length) break; if (c + 1 < queue.length && queue[c + 1].m < queue[c].m) c++; if (queue[i].m <= queue[c].m) break; [queue[c], queue[i]] = [queue[i], queue[c]]; i = c; } }
    return top;
  };
  put({ ...start, m: 0, from: null, straight: 0 });
  while (queue.length) {
    const p = take(), k = key(p), old = out.get(k);
    // (a pose is kept a second time when it is come to straighter: a way must end straight)
    if (old && (old.straight >= P.lastM || p.straight <= old.straight)) continue;
    out.set(k, p);
    for (const turn of [0, 1, -1]) {
      const d = turn ? arc : P.straightM, h = p.heading + turn * da, mid = p.heading + turn * da / 2;
      const chord = turn ? 2 * P.turnM * Math.sin(da / 2) : d;
      const x = p.x + Math.sin(mid) * chord, z = p.z + Math.cos(mid) * chord;
      if (!near(x, z) || !free(x, z) || !free((x + p.x) / 2, (z + p.z) / 2)) continue;
      put({ x, z, heading: h, m: p.m + d * (turn ? 1.15 : 1) * price(x, z), from: p, straight: turn ? 0 : p.straight + d });
    }
  }
  return out;
}

// Two parked bikes (or one parked and one under way), each a box of half length and width with `room` round it, apart
export function apart(a, b, room = PARK.roomM, P = PARK) {
  const [hl, hw] = [P.half[0] + room / 2, P.half[1] + room / 2], dx = b.x - a.x, dz = b.z - a.z;
  const box = h => [[Math.sin(h), Math.cos(h)], [Math.cos(h), -Math.sin(h)]];
  const A = box(a.heading), B = box(b.heading);
  return [...A, ...B].some(([ux, uz]) => {
    const spread = X => hl * Math.abs(X[0][0] * ux + X[0][1] * uz) + hw * Math.abs(X[1][0] * ux + X[1][1] * uz);
    return Math.abs(dx * ux + dz * uz) > spread(A) + spread(B);
  });
}

const wayTo = (pose) => { const pts = []; for (let p = pose; p; p = p.from) pts.unshift(p); return pts; };

// The places for `count` bikes: [{x, z, heading, way: [[x, z], ...]}], the first to fill first, or null. `free` as
// reachable; `stands(pose)`: a bike may stand there; `edge(x, z)`: {m, nx, nz}, the nearest edge or wall and the way
// in from it; `out(pose)`: what riding away from there costs, 0 to 1
export function placesFor({ start, free, stands, edge, out, near, seen = null, count = STOP.slots }, P = PARK) {
  const all = reachable(start, free, near, P), poses = [];
  for (const p of all.values()) {
    if (p.straight < P.lastM || !stands(p) || (seen && !seen(p.x, p.z))) continue;
    const e = edge(p.x, p.z);
    const off = Math.max(0, P.nearEdgeM[0] - e.m, e.m - P.nearEdgeM[1]);
    // (its nose out from the edge or along it, not into it)
    const into = Math.max(0, -(Math.sin(p.heading) * e.nx + Math.cos(p.heading) * e.nz));
    poses.push({ p, own: 0.35 * Math.min(off, 5) + 0.9 * into + 0.012 * p.m });
  }
  if (poses.length < count) return null;
  for (const q of poses) q.own += 0.8 * out(q.p);
  poses.sort((a, b) => a.own - b.own);
  // (first places spread over the stop, so a group is tried in each part of it)
  const firsts = [];
  for (const q of poses) if (firsts.length < P.firsts && firsts.every(f => Math.hypot(f.p.x - q.p.x, f.p.z - q.p.z) > 1.5)) firsts.push(q);
  const groups = firsts.map((first) => {
    const taken = [first];
    let cost = first.own;
    let left = poses.filter(q => Math.hypot(q.p.x - first.p.x, q.p.z - first.p.z) < 14 && apart(q.p, first.p));
    while (taken.length < count) {
      let best = null, least = Infinity;
      for (const q of left) {
        let gap = Infinity, by = null;
        for (const t of taken) { const d = Math.hypot(t.p.x - q.p.x, t.p.z - q.p.z); if (d < gap) { gap = d; by = t; } }
        const turned = Math.abs(wrap(q.p.heading - by.p.heading));
        const c = q.own + 0.7 * Math.max(0, P.beside[0] - gap, gap - P.beside[1]) + 0.35 * turned + 0.05 * Math.hypot(first.p.x - q.p.x, first.p.z - q.p.z);
        if (c < least) { least = c; best = q; }
      }
      if (!best) return null;
      taken.push(best);
      cost += least;
      left = left.filter(q => apart(q.p, best.p));
    }
    return { taken, cost };
  }).filter(Boolean).sort((a, b) => a.cost - b.cost);
  // The furthest in fills first, and each later one still has a way past those parked
  for (const { taken } of groups) {
    const order = taken.map(t => t.p).sort((a, b) => b.m - a.m), placed = [];
    for (const want of order) {
      const past = (x, z) => free(x, z) && placed.every(q => Math.abs((x - q.x) * Math.sin(q.heading) + (z - q.z) * Math.cos(q.heading)) > P.half[0] + 0.55 || Math.abs((x - q.x) * Math.cos(q.heading) - (z - q.z) * Math.sin(q.heading)) > P.half[1] + 0.55);
      const ok = pts => pts.every((p, k) => (k === pts.length - 1 || past(p.x, p.z)));
      let way = wayTo(want), pose = want;
      if (!ok(way)) {
        const again = [...reachable(start, past, near, P).values()].filter(p => p.straight >= P.lastM && Math.hypot(p.x - want.x, p.z - want.z) < 0.5 && Math.abs(wrap(p.heading - want.heading)) < 0.3 && stands(p) && placed.every(q => apart(p, q))).sort((a, b) => a.m - b.m)[0];
        if (!again) break;
        pose = again;
        way = wayTo(again);
      }
      placed.push({ x: pose.x, z: pose.z, heading: wrap(pose.heading), way });
    }
    if (placed.length === count) return placed.map(q => ({ x: r2(q.x), z: r2(q.z), heading: r4(q.heading), way: thin(q.way) }));
  }
  return null;
}

// Whether (x, z) is in a painted bay, or within `room` of it
export const inBay = (b, x, z, room = 0) => {
  const dx = x - b.x, dz = z - b.z, s = Math.sin(b.heading), c = Math.cos(b.heading);
  return Math.abs(dx * s + dz * c) <= b.lengthM / 2 + room && Math.abs(dx * c - dz * s) <= b.widthM / 2 + room;
};

// The places of the bikes that share one car bay, nose in: the outer two up to its head, the middle one a little back
export function abreast(bay, P = PARK) {
  const s = Math.sin(bay.heading), c = Math.cos(bay.heading), up = bay.lengthM / 2 - P.half[0] - P.noseM;
  return Array.from({ length: P.abreast }, (_, k) => k - (P.abreast - 1) / 2).map(k => { const v = k * P.pitchM, u = up - (Number.isInteger(k) && k === 0 ? P.backM : 0); return { x: bay.x + s * u + c * v, z: bay.z + c * u - s * v, heading: wrap(bay.heading) }; });
}

// Places in the painted car bays of a stop, or null where too few can be ridden into. `bays`: the car bays free of a
// vehicle that stands there by name; `all`: every bay (a car may stand in any but those taken)
export function baysFor({ start, free, out, near, bays, all, count = STOP.slots }, P = PARK) {
  const need = Math.ceil(count / P.abreast);
  if (bays.length < need) return null;
  const flood = [...reachable(start, (x, z) => free(x, z) && !all.some(b => inBay(b, x, z, 0.5)), near, P).values()];
  // The row fills from one side, and each bike comes in over the side still free: none swings over one that stands
  const lateral = b => b.x * Math.cos(b.heading) - b.z * Math.sin(b.heading);
  const fill = (side) => {
    const open = bays.map((bay) => {
      const places = abreast(bay, P).map((q) => {
        const s = Math.sin(q.heading), c = Math.cos(q.heading);
        let best = null, least = Infinity;
        for (const p of flood) {
          const dx = p.x - q.x, dz = p.z - q.z, back = -(dx * s + dz * c), off = side * (dx * c - dz * s), turn = Math.abs(wrap(p.heading - q.heading));
          if (back < P.behindM[0] || back > P.behindM[1] || off > P.offM || off < -P.overM || turn > P.offRad) continue;
          const cost = p.m + 20 * Math.abs(off) + 10 * turn;
          if (cost < least) { least = cost; best = p; }
        }
        return best && { ...q, m: best.m, way: [...wayTo(best), { x: q.x - s * P.lineM, z: q.z - c * P.lineM }, q] };
      });
      return places.every(Boolean) ? { bay, places, own: 0.012 * places[1].m + outCost(Math.min(...places.map(out)), P) } : null;
    }).filter(Boolean);
    let best = null, least = Infinity;
    if (open.length >= need) for (const first of open) {
      const by = open.slice().sort((a, b) => Math.hypot(a.bay.x - first.bay.x, a.bay.z - first.bay.z) - Math.hypot(b.bay.x - first.bay.x, b.bay.z - first.bay.z)).slice(0, need);
      const cost = by.reduce((n, b) => n + b.own + 0.25 * Math.hypot(b.bay.x - first.bay.x, b.bay.z - first.bay.z), 0);
      if (cost < least) { least = cost; best = by; }
    }
    return best && { best, cost: least, side };
  };
  const fills = [1, -1].map(fill).filter(Boolean).sort((a, b) => a.cost - b.cost);
  if (!fills.length) return null;
  const { best, side } = fills[0], facing = b => Math.round(Math.abs(wrap(b.heading - best[0].bay.heading)));
  return best.sort((a, b) => facing(a.bay) - facing(b.bay) || side * (lateral(a.bay) - lateral(b.bay))).flatMap(b => (side > 0 ? b.places : b.places.slice().reverse())).slice(0, count).map(q => ({ x: r2(q.x), z: r2(q.z), heading: r4(q.heading), bay: true, way: [...thin(q.way.slice(0, -2)), ...q.way.slice(-2).map(p => [r2(p.x), r2(p.z)])] }));
}

// (a place with no straight way out is taken only where the stop has no other)
const outCost = (o, P) => (o < 1 ? 0.8 * o : P.noOutCost);

const thin = way => way.slice(1).filter((p, k, a) => k === a.length - 1 || k % 2 === 1).map(p => [r2(p.x), r2(p.z)]);

// The player's place and its straight way out onto the next leg ({slot, x, z, joinX, joinZ}, the last two on its lane):
// the least turn, past the fewest car bays (CarPark leaves the bays it passes empty) and, where the crew stays in its
// places, past none of them. Null with none
export function outOf({ slots, wayOut, bays, crewStays }, P = PARK) {
  let best = null;
  slots.forEach((slot, k) => {
    const w = wayOut(slot, true);
    if (!w || (crewStays && slots.some((s, j) => j !== k && lineM(s.x, s.z, w) < P.leaveWayM))) return;
    const cost = w.angle + 0.01 * w.len + 0.2 * bays.filter(b => lineM(b.x, b.z, w) < 1.6 && Math.hypot(b.x - slot.x, b.z - slot.z) > 1.8).length;
    if (!best || cost < best.cost) best = { slot: k, cost, ...w };
  });
  return best;
}
const lineM = (x, z, w) => { const dx = w.joinX - w.x, dz = w.joinZ - w.z, l = dx * dx + dz * dz, t = Math.max(0, Math.min(1, ((x - w.x) * dx + (z - w.z) * dz) / l)); return Math.hypot(w.x + dx * t - x, w.z + dz * t - z); };

// Where the crew stands to set off from a stop whose bikes park close: in the open beside them, each with room to turn,
// clear of the bays, of the bikes' places and of the ways out ([{x, z, joinX, joinZ}]); or null
export function leaveFrom({ slots, ways, stands, out, all, stop, count = STOP.slots - 1 }, P = PARK) {
  const mx = slots.reduce((n, s) => n + s.x, 0) / slots.length, mz = slots.reduce((n, s) => n + s.z, 0) / slots.length, spots = [];
  for (let i = -36; i <= 36; i++) for (let j = -36; j <= 36; j++) {
    const x = mx + i * 0.7, z = mz + j * 0.7;
    if (all.some(b => inBay(b, x, z, 1.2)) || slots.some(s => Math.hypot(s.x - x, s.z - z) < P.leaveGapM) || ways.some(w => lineM(x, z, w) < P.leaveWayM)) continue;
    // (it is turned to the road as it sets off, so it needs room whichever way it stands)
    if (![0, 1, 2, 3].every(k => stands({ x, z, heading: k * Math.PI / 4 }))) continue;
    const p = { x, z, heading: slots[0].heading }, o = out(p);
    // (one with no straight way out pulls out after the player: LegStart.crewBays)
    spots.push({ p, cost: 0.12 * Math.hypot(x - mx, z - mz) + (o < 1 ? o : 3) });
  }
  spots.sort((a, b) => a.cost - b.cost);
  const taken = [];
  for (const { p } of spots) if (taken.length < count && taken.every(t => Math.hypot(t.x - p.x, t.z - p.z) >= P.leaveGapM)) taken.push(p);
  return taken.length === count ? taken.map(p => ({ x: r2(p.x), z: r2(p.z), heading: r4(p.heading) })) : null;
}

// The stop's ground as the game has it (the world loaded with no pictures): what placesFor asks of it
export function groundOf(env, area, stop, game, start, P = PARK) {
  const box = area.box;
  const { route, ground } = env, loc = {}, faces = env.cameraFaces(stop.x, stop.z, Math.hypot(area.box[2] - area.box[0], area.box[3] - area.box[1]) / 2 + 25), walls = [], W = game.WorldSights;
  const y0 = stop.plane.y;
  for (let i = 0; i < faces.count; i++) {
    const d = faces.data.subarray(i * 9, i * 9 + 9);
    // (one that stands up out of the ground here: not a wall under it, nor a bridge over it)
    if (Math.max(d[4], d[5]) > y0 - 0.5 && Math.min(d[6], d[7]) < y0 + 2) walls.push([d[0], d[1], d[2], d[3]]);
  }
  // (what stands on the car park, but not its cars: those give way to the bikes, save the ones that stand by name)
  const named = (env.carPark && env.carPark.solids || []).filter(b => !/parked/.test(b.label || ''));
  const look = game.CarPark.lookOf(stop);
  for (const v of (look && look.parked) || []) { const size = game.ParkedCars.size(v.kind); named.push({ x: v.x, z: v.z, heading: Math.PI - v.bearing * Math.PI / 180, along: size[2], across: size[0] }); }
  const solids = [...(W ? W.solidsOf(env.stage.id) : []), ...named];
  for (const b of solids) {
    const s = Math.sin(b.heading), c = Math.cos(b.heading), at = (u, v) => [b.x + s * u + c * v, b.z + c * u - s * v], hu = b.along / 2, hv = b.across / 2;
    const q = [at(-hu, -hv), at(hu, -hv), at(hu, hv), at(-hu, hv)];
    q.forEach((p, k) => walls.push([...p, ...q[(k + 1) % 4]]));
  }
  const cells = new Map(), toWall = (x, z) => {
    const k = Math.round(x * 5) * 1048576 + Math.round(z * 5);
    if (!cells.has(k)) cells.set(k, wallAt(x, z));
    return cells.get(k);
  };
  const wallAt = (x, z) => {
    let best = { m: Infinity, nx: 0, nz: 0 };
    for (const [ax, az, bx, bz] of walls) {
      const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0, px = ax + dx * t, pz = az + dz * t, m = Math.hypot(x - px, z - pz);
      if (m < best.m) best = { m, nx: (x - px) / (m || 1), nz: (z - pz) / (m || 1) };
    }
    return best;
  };
  const toEdge = (x, z) => {
    let best = { m: Infinity, nx: 0, nz: 0 };
    const ring = area.ring;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[j], [bx, bz] = ring[i], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0, px = ax + dx * t, pz = az + dz * t, m = Math.hypot(x - px, z - pz);
      // (not where the stop opens onto the road: that is its way in)
      if (m < best.m && area.roadOut(px, pz) > 1) best = { m, nx: (x - px) / (m || 1), nz: (z - pz) / (m || 1) };
    }
    return best;
  };
  const kept = new Map();
  const paved = (x, z) => {
    const k = `${Math.round(x * 4)},${Math.round(z * 4)}`;
    if (!kept.has(k)) {
      let on = area.holds(x, z) || area.paved(x, z);
      if (!on) { const y = ground.sideRoadY(x, z); on = y !== null && Math.abs(y - y0) < 4; }
      if (!on) { ground.locate(x, z, null, loc); on = Math.abs(loc.along) < 1 && Math.abs(loc.lateral) <= loc.width / 2 && Math.abs(loc.roadY - y0) < 5; }
      if (on && W && W.onTerrace(x, z)) on = false;
      kept.set(k, on);
    }
    return kept.get(k);
  };
  const round = (x, z, m) => [0, 1, 2, 3].every(k => paved(x + m * Math.cos(k * Math.PI / 2), z + m * Math.sin(k * Math.PI / 2)));
  // (a kerb beside the opening is ridden round: at the lookout the shortest way in went over its end)
  const free = (x, z) => paved(x, z) && round(x, z, P.edgeM) && toWall(x, z).m >= P.wallM && !game.CarPark.onKerb(area, x, z, P.kerbM);
  const overVerge = (x, z) => free(x, z) || (toWall(x, z).m >= P.wallM && x > box[0] - P.nearM && x < box[2] + P.nearM && z > box[1] - P.nearM && z < box[3] + P.nearM && toEdge(x, z).m < P.vergeM && !(W && W.onTerrace(x, z)) && 'verge');
  const inside = (x, z) => game.StopArea.inside(area.ring, x, z);
  const [hl, hw] = P.half;
  const roads = env.carPark && env.carPark.roads;
  const stands = (p) => {
    const s = Math.sin(p.heading), c = Math.cos(p.heading);
    for (const u of [-hl - P.parkEdgeM, 0, hl + P.parkEdgeM]) for (const v of [-hw - P.parkEdgeM, hw + P.parkEdgeM]) {
      const x = p.x + s * u + c * v, z = p.z + c * u - s * v;
      if (!inside(x, z) || !paved(x, z) || area.roadOut(x, z) < P.roadM || toWall(x, z).m < P.parkWallM - P.parkEdgeM) return false;
      if (roads && roads(x, z, P.roadM)) return false;
    }
    return true;
  };
  const edge = (x, z) => { const a = toEdge(x, z), b = toWall(x, z); return a.m < b.m ? a : b; };
  // What riding off from there costs, by the angle its straight way out meets the lane at (LegStart.waysAt, on the kept
  // cells), 0 to 1; 1 with none
  const lanes = [], keep = game.Route && game.Route.keepRight ? game.Route.keepRight(1) : -1;
  const rows = area.strands.flat().map(e => route.points[e.i].s), from = env.stage.from, last = Math.min(env.endS, (rows.length ? Math.max(...rows) : from) + game.LegStart.JOIN_PAST_M);
  for (let s = from; s <= last; s += 2) { const p = route.sample(s, {}); lanes.push([p.x + keep * p.width / 4 * Math.cos(p.heading), p.z - keep * p.width / 4 * Math.sin(p.heading), p.heading]); }
  const ridden = new Map(), rides = (x, z) => { const k = Math.round(x * 4) * 1048576 + Math.round(z * 4); if (!ridden.has(k)) ridden.set(k, game.LegStart.rideable(env, area, x, z, loc)); return ridden.get(k); };
  const wayOut = (p, seams = false) => {
    let best = null, least = game.LegStart.TURN_MOST_DEG * Math.PI / 180;
    for (const [x, z, h] of lanes) {
      const dx = x - p.x, dz = z - p.z, len = Math.hypot(dx, dz), a = Math.abs(wrap(Math.atan2(dx, dz) - h));
      if (len < 3 || a >= least) continue;
      let open = true;
      for (let d = 1; d < len && open; d += 0.5) open = rides(p.x + dx * d / len, p.z + dz * d / len) && toWall(p.x + dx * d / len, p.z + dz * d / len).m > P.outWallM;
      // (step by step at the last: a seam of the paving a hand wide is land under the wheels)
      for (let d = 0; seams && d < len && open; d += 0.1) open = game.LegStart.rideable(env, area, p.x + dx * d / len, p.z + dz * d / len, loc);
      if (open) { least = a; best = { x: p.x, z: p.z, joinX: x, joinZ: z, angle: a, len }; }
    }
    return best;
  };
  const out = (p) => { const w = wayOut(p); return w ? w.angle / Math.PI : 1; };
  return { free, overVerge, stands, edge, out, wayOut, near: (x, z) => (x > box[0] - P.nearM && x < box[2] + P.nearM && z > box[1] - P.nearM && z < box[3] + P.nearM) || Math.hypot(x - start.x, z - start.z) < 2 * P.nearM };
}

// Where the ways into the stop begin: {start {x, z, heading}, wayFrom (the point of the stop's path)}
export function wayIn(env, area, stop) {
  const { route } = env, p = {};
  if (stop.access === 'direct') {
    route.sample(Math.min(route.length, stop.s), p);
    // (a stop behind the leg's line is ridden back to, on the other side of the road: EndShot.roadPart)
    const back = !!stop.keepLine, lane = (back ? 1 : -1) * p.width / 4;
    return { start: { x: p.x + lane * Math.cos(p.heading), z: p.z - lane * Math.sin(p.heading), heading: p.heading + (back ? Math.PI : 0) }, wayFrom: 0 };
  }
  let k = stop.path.findIndex(([x, z]) => area.holds(x, z));
  if (k < 0) k = stop.path.length - 1;
  // (from two metres before the stop at least, with room to turn in)
  let from = Math.max(0, k - 1);
  while (from > 0 && Math.hypot(stop.path[from][0] - stop.path[k][0], stop.path[from][1] - stop.path[k][1]) < 2) from--;
  const a = stop.path[from], b = stop.path[Math.min(stop.path.length - 1, from + 1)];
  return { start: { x: a[0], z: a[1], heading: Math.atan2(b[0] - a[0], b[1] - a[1]) }, wayFrom: from };
}

const same = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 0.01;

export async function main(argv) {
  const { loadGame } = await import('../../tests/helpers/load-game.js');
  const { diskFetch } = await import('../../tests/helpers/world-fetch.js');
  const game = loadGame(undefined, []), { THREE, WorldEnvironment, StopArea, CarPark, LegStart, EndShot } = game;
  const dry = argv.includes('--dry'), only = argv.filter(a => !a.startsWith('--') && a.startsWith('world')), picked = argv.filter(a => !a.startsWith('--') && !a.startsWith('world'));
  const folders = ['world', ...fs.readdirSync(path.join(ROOT, 'worlds')).map(d => `worlds/${d}`)].filter(d => fs.existsSync(path.join(ROOT, d, 'manifest.json')));
  const manifests = new Map(folders.map(d => [d, JSON.parse(fs.readFileSync(path.join(ROOT, d, 'manifest.json'), 'utf8'))]));
  // Each place once, from the record of the leg that ends there: that one has a way in. A start or a stop on the way at
  // the same place in any folder parks the bikes in the same places
  const places = [];
  for (const [folder, manifest] of manifests) for (const stop of manifest.stops || []) {
    let place = places.find(p => same(p.records[0].stop, stop));
    if (!place) places.push(place = { records: [] });
    place.records.push({ folder, stop });
  }
  // A stage's world with no pictures; its stops' old places give way: the car park is laid as if no bike were there
  const load = async (id) => {
    const disk = diskFetch();
    const fetchFn = async (url) => {
      const file = await disk.fetchFn(url);
      if (!/manifest\.json$/.test(url) || !file.ok) return file;
      const held = JSON.parse(new TextDecoder().decode(await file.arrayBuffer()));
      for (const st of held.stops || []) delete st.arrive;
      for (const st of held.stops || []) if (st.slots) { st.slots = st.slots.map(q => ({ x: q.x, z: q.z, heading: q.heading, bay: true })); delete st.out; }
      const bytes = json(held);
      return { ...file, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    };
    return WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
  };
  // The places of another leg that ends at a place already parked in: it comes in its own way
  const arrive = async (stop) => {
    const env = await load(stop.stage);
    env.update({ x: stop.x, z: stop.z }, stop.s, null, Infinity);
    await env.streamer.settle({ x: stop.x, z: stop.z }, stop.s);
    const area = env.stopAreas.find(a => same(a.stop, stop)) || new StopArea(stop, env.route), { start, wayFrom } = wayIn(env, area, stop);
    const ground = groundOf(env, area, stop, game, start), out = () => 0, over = { ...ground, free: ground.overVerge }, lot = env.carPark && env.carPark.lots.find(l => same(l.area.stop, stop));
    const all = lot ? lot.plan.bays : [], look = CarPark.lookOf(stop), named = (look && look.parked) || [], bays = all.filter(b => b.kind === 'car' && !named.some(v => Math.hypot(v.x - b.x, v.z - b.z) < 2.5));
    return { wayFrom, found: baysFor({ start, ...ground, out, bays, all }) || baysFor({ start, ...over, out, bays, all }) || placesFor({ start, ...ground, out }) || placesFor({ start, ...over, out }) };
  };
  const touched = new Set(), report = [];
  for (const { records } of places) {
    if (only.length && !records.some(r => only.includes(r.folder))) continue;
    const lead = records.find(r => r.stop.at === 'end') || records.find(r => r.stop.at === 'start') || records[0], { stop } = lead;
    if (!stop.plane || (picked.length && !picked.includes(stop.id))) continue;
    const t0 = Date.now();
    // (a place no leg's own record ends at may be where a leg ridden the other way ends, a stage made from another's
    // road: its group comes in from the other side. Planned for the leg that sets off there, the way into the yard at
    // Andermatt began with a circle in the road)
    const turned = lead.stop.at === 'end' ? null : records.flatMap(r => (manifests.get(r.folder).stages || []).filter(s => s.base && s.endStop === r.stop.id))[0];
    const env = await load(turned ? turned.id : stop.stage);
    env.update({ x: stop.x, z: stop.z }, stop.s, null, Infinity);
    await env.streamer.settle({ x: stop.x, z: stop.z }, stop.s);
    const area = env.stopAreas.find(a => same(a.stop, stop)) || new StopArea(stop, env.route);
    const { start, wayFrom } = wayIn(env, area, turned ? area.stop : stop);
    // (the way out is the next leg's, on its own ride: it may be in another folder, or go the other way)
    const starts = records.filter(r => r.stop.at === 'start' && r.stop.stage !== stop.stage).map(r => LegStart.legOf(r.stop.stage)).find(l => l && l.folder), next = starts || LegStart.legAfter(stop.stage), onward = next ? await load(next.id) : null, going = onward && LegStart.stopOf(onward);
    const set = going && Math.hypot(going.stop.x - stop.x, going.stop.z - stop.z) < 1 ? going : null;
    if (set) { onward.update({ x: stop.x, z: stop.z }, set.stop.s, null, Infinity); await onward.streamer.settle({ x: stop.x, z: stop.z }, set.stop.s); }
    const off = set ? groundOf(onward, set.area, set.stop, game, start) : null, out = off ? off.out : () => 0;
    const ground = groundOf(env, area, stop, game, start), lot = env.carPark && env.carPark.lots.find(l => same(l.area.stop, stop));
    const all = lot ? lot.plan.bays : [], look = CarPark.lookOf(stop), named = (look && look.parked) || [];
    const bays = all.filter(b => b.kind === 'car' && !named.some(v => Math.hypot(v.x - b.x, v.z - b.z) < 2.5));
    const over = { ...ground, free: ground.overVerge };
    const inBays = baysFor({ start, ...ground, out, bays, all }) || baysFor({ start, ...over, out, bays, all });
    const view = EndShot.SHOTS[stop.id], bearing = view && view.bearing * Math.PI / 180;
    // (where the end's camera is set by hand, in its picture)
    const seen = view && ((x, z) => { const dx = x - view.x, dz = z - view.z, f = dx * Math.sin(bearing) - dz * Math.cos(bearing), r = dx * Math.cos(bearing) + dz * Math.sin(bearing); return f > 6 && f < 45 && Math.abs(Math.atan2(r, f)) < (view.hfov / 2 - 3) * Math.PI / 180; });
    const found = inBays || (seen && placesFor({ start, ...ground, out, seen })) || placesFor({ start, ...ground, out }) || placesFor({ start, ...over, out });
    let leave = null, exit = null;
    if (found && set) {
      exit = outOf({ slots: found, wayOut: off.wayOut, bays, crewStays: !inBays });
      if (inBays) leave = leaveFrom({ ...off, slots: found, ways: exit ? [exit] : [], all, stop });
      if (inBays && !leave) exit = outOf({ slots: found, wayOut: off.wayOut, bays, crewStays: true }) || exit;
    }
    report.push({ id: stop.id, next: set ? next.id : null, bays: bays.length, where: inBays ? 'bays' : found ? 'free' : 'none', leave: leave ? leave.length : 0, out: exit ? [exit.slot, Math.round(exit.angle * 57.3), Math.round(exit.len)] : null, s: Math.round((Date.now() - t0) / 1000) });
    if (found) for (const r of records) {
      // (the ways in are the arriving leg's: another record of the place has none)
      const own = r === lead ? { found, wayFrom } : r.stop.at === 'end' && r.stop.stage !== stop.stage ? await arrive(r.stop) : null;
      // (`slots` are where the group stands when the next leg starts, the same in every record of the place; a leg that ends
      // here from the other side has its own, `arrive`: with them in `slots` leg 2 started 44 m from where leg 1 parks)
      r.stop.slots = r === lead ? found : found.map(q => ({ ...q, way: [] }));
      if (r === lead) r.stop.wayFrom = wayFrom; else delete r.stop.wayFrom;
      if (r !== lead && own && own.found) r.stop.arrive = { slots: own.found, wayFrom: own.wayFrom }; else delete r.stop.arrive;
      if (leave) r.stop.leave = leave; else delete r.stop.leave;
      if (exit) r.stop.out = { next: next.id, slot: exit.slot, to: [r2(exit.joinX), r2(exit.joinZ)] }; else delete r.stop.out;
      touched.add(r.folder);
    }
    for (const e of [env, onward]) if (e && e.dispose) e.dispose();
  }
  if (!dry) for (const folder of touched) seal(path.join(ROOT, folder), manifests.get(folder), json);
  for (const line of report) console.log(JSON.stringify(line));
  return { report, places };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
