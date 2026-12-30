// The gravel stands beside the ride (js/world/stands-data.js), found from the shipped land: where a lay-by or a viewpoint
// (manifest.places) has level open ground behind its pad, and up on the passes where any stretch of the road has level open
// ground beside it. The gravel of the stands in the photos runs over it, as big as the ground allows. Reads the game's own land and writes that one script; no data folder changes.
//
//   node tools/world/stands.mjs            write js/world/stands-data.js
//   node tools/world/stands.mjs <stage>    print one stage's rows as JSON
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { loadGame, loadScript } from '../../tests/helpers/load-game.js';
import { diskFetch } from '../../tests/helpers/world-fetch.js';
import { ALL_STAGES } from '../../tests/helpers/world-stages.js';

// acrossM the widths tried, widest first; the oval's side lies underM + underShare of its width under the pad or the road, so
// its ragged edge is open to the road and a bike can pull in; freeShare the least of it clear of the ride; riseM the most any of it may stand over
// or under the pad, stepM over 2 m; houseM and roadM kept clear; a village (more than villageMost houses within villageM) has its own yards; gapM between two stands on a leg
const RULE = { acrossM: [19, 15, 12, 9.5], underM: 1.4, underShare: 0.14, freeShare: 0.72, riseM: 1.6, stepM: 0.42, houseM: 4, villageM: 80, villageMost: 2, roadM: 2.5, gapM: 320,
    // on the open road: every eachM of the ride over leastY m, one in openGapM at the most, on ground this much more level
    eachM: 24, leastY: 1050, openGapM: 1900, level: 0.75 };
// (every cover but glacier, water and settlement: in a wood the stand is its clearing, Scenery.standsOnSight)
const OPEN = [0, 1, 2, 3, 4, 5];
const SELF = fileURLToPath(import.meta.url), OUT = fileURLToPath(new URL('../../js/world/stands-data.js', import.meta.url));

const hash = (x, z, salt) => {
    let h = Math.imul(Math.round(x), 73856093) ^ Math.imul(Math.round(z), 19349663) ^ Math.imul(salt + 31337, 83492791);
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
// What stands on it, as beside the passes: a table low down, a cairn high up, a waymark at either, on some nothing
const thingAt = (y, h) => (h < 0.22 ? null : h < 0.5 ? 'post' : y > 1750 ? 'cairn' : 'picnic');
const r = (v, n = 1) => Number(v.toFixed(n));

async function readStage(id) {
    const { THREE, WorldEnvironment, WorldData } = loadGame(undefined, []);
    globalThis.Streams = new Function('THREE', 'WorldData', 'module', `${loadScript('world/streams.js')}\nreturn Streams;`)(THREE, WorldData, undefined);
    const { fetchFn } = diskFetch();
    // (the page loads the streams beside the game's other scripts: the test loader does not)
    const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    if (!env.data.streams) throw new Error(`${id}: no streams`);
    const { route, ground, data } = env, M = WorldData.TILE_M, buildings = data.buildings || [], rows = [], seen = {};
    const why = k => { seen[k] = (seen[k] || 0) + 1; };
    const coverAt = (x, z) => {
        const cover = data.cover(`${Math.floor(x / M)},${Math.floor(z / M)}`), n = WorldData.COVER_N;
        return cover ? cover[Math.floor((z / M - Math.floor(z / M)) * n) * n + Math.floor((x / M - Math.floor(x / M)) * n)] : -1;
    };
    let settled = null;
    const settle = async (p, s) => {
        if (settled && Math.hypot(p.x - settled.x, p.z - settled.z) < 120) return;
        settled = { x: p.x, z: p.z };
        env.update(settled, s, null, Infinity);
        await env.streamer.settle(settled, s);
    };
    // The widest stand that fits `side` of the ride at s, past a pad `depth` deep: {x, z, along, across}, or why none does
    const fit = (p, side, depth, length, level) => {
        const lx = Math.cos(p.heading) * side, lz = -Math.sin(p.heading) * side, fx = Math.sin(p.heading), fz = Math.cos(p.heading);
        const base = ground.groundY(p.x + lx * (p.width / 2 + 1), p.z + lz * (p.width / 2 + 1), null);
        let no = null;
        for (const across of RULE.acrossM) {
            const along = Math.min(34, Math.max(across * 1.25, length)), off = p.width / 2 + depth - RULE.underM - RULE.underShare * across + across / 2, x = p.x + lx * off, z = p.z + lz * off;
            no = null;
            let all = 0, free = 0;
            for (let a = -along / 2; a <= along / 2 && !no; a += 2) for (let c = -across / 2; c <= across / 2 && !no; c += 2) {
                if (Math.hypot(a * 2 / along, c * 2 / across) > 1) continue;
                all++;
                const X = x + fx * a + lx * c, Z = z + fz * a + lz * c;
                // The part under the ride's own edge is the ride's; where the ride comes back past the place it is not
                const near = route.nearestSegment(X, Z, 0, route.points.length - 2, {});
                if (near.distance < p.width / 2 + 1.1) { if (Math.abs(route.points[near.index].s - p.s) > 60) no = 'ride'; continue; }
                free++;
                const y = ground.tileHeight(X, Z);
                if (!Number.isFinite(y) || Math.abs(y - base) > RULE.riseM * level) no = 'height';
                else if (Math.abs(ground.tileHeight(X + 2, Z) - y) > RULE.stepM * level || Math.abs(ground.tileHeight(X, Z + 2) - y) > RULE.stepM * level) no = 'slope';
                else if (!OPEN.includes(coverAt(X, Z))) no = 'cover';
                else if (ground.sideRoadY(X, Z, RULE.roadM) !== null || (ground.access && ground.access.pathAt(X, Z, 1))) no = 'road';
                else if (env.rail && env.rail.rail.bedOver(X, Z, 3)) no = 'rail';
                else if (['wall', 'fall'].includes(ground.kindAt(X, Z)) || ground.tileZone(X, Z) === WorldData.ZONE.water || (data.streams && Streams.wet(data.streams, X, Z, 1.5))) no = 'zone';
                else if (buildings.some(b => Math.hypot(b.x - X, b.z - Z) < Math.max(b.w, b.d) / 2 + RULE.houseM)) no = 'house';
                else if (env.scenery.standsOnSight(X, Z, 2)) no = 'sight';
            }
            if (!no && free < all * RULE.freeShare) no = 'ride';
            // (a bridge, a gallery or a tunnel anywhere along it has its wall between the two)
            if (!no && route.points.some(q => Math.abs(q.s - p.s) < along / 2 + 6 && (q.flags & 7))) no = 'bridge';
            if (!no && buildings.filter(b => Math.hypot(b.x - x, b.z - z) < RULE.villageM).length > RULE.villageMost) no = 'village';
            if (!no) return { x, z, along, across };
        }
        return no;
    };
    const stand = (p, side, got, gap) => {
        if (rows.some(q => Math.hypot(q[0] - got.x, q[1] - got.z) < gap)) return why('gap');
        // High up nothing grows back; lower down the turf takes part of it
        const high = Math.max(0, Math.min(1, (p.y - 1300) / 800)), bare = Math.min(1, 0.8 + 0.12 * high + 0.1 * hash(got.x, got.z, 1));
        rows.push([r(got.x), r(got.z), r(Math.atan2(Math.sin(p.heading) * side, Math.cos(p.heading) * side), 2), r(got.along), r(got.across), bare > 0.92 ? 1 : r(bare, 2), Math.floor(hash(got.x, got.z, 2) * 4), thingAt(p.y, hash(got.x, got.z, 4))]);
        why(gap === RULE.gapM ? 'layby' : 'open');
    };
    for (const place of env.places.all) {
        const s = place.s + place.length / 2;
        if (s < env.startS + 60 || s > env.endS - 60 || !['gravel', 'asphalt'].includes(place.surface) || place.kind === 'carpark') continue;
        const p = route.sample(s, {});
        await settle(p, s);
        const got = fit(p, place.side, place.depth, place.length * 0.85, 1);
        if (typeof got === 'string') why(got); else stand(p, place.side, got, RULE.gapM);
    }
    // (looked for in stretches, the biggest of each: the widest is the plainest place to pull in)
    const best = new Map(), step = RULE.openGapM;
    for (let s = env.startS + 150; s < env.endS - 150; s += RULE.eachM) {
        const p = route.sample(s, {});
        if (p.y < RULE.leastY || (route.points[route.indexAt(s)].flags & 7)) continue;
        await settle(p, s);
        for (const side of [1, -1]) {
            const got = fit(p, side, 0, 22, RULE.level), key = Math.floor((s - env.startS) / step);
            if (typeof got === 'string') continue;
            const size = got.across + 3 * hash(got.x, got.z, 3);
            if (!best.has(key) || best.get(key).size < size) best.set(key, { size, p, side, got });
        }
    }
    for (const { p, side, got } of best.values()) stand(p, side, got, step * 0.6);
    return { rows, seen };
}

if (process.argv[2]) {
    readStage(process.argv[2]).then(got => process.stdout.write(`${JSON.stringify(got)}\n`, () => process.exit(0)), e => { console.error(e); process.exit(1); });
} else {
    // (the longest first: the others fill the time beside it)
    const queue = [...ALL_STAGES].sort((a, b) => (b === 'iseltwald-lauterbrunnen') - (a === 'iseltwald-lauterbrunnen')), all = [];
    const read = id => new Promise((resolve, reject) => {
        let out = '';
        const child = spawn(process.execPath, [SELF, id], { stdio: ['ignore', 'pipe', 'inherit'] });
        child.stdout.on('data', d => { out += d; });
        child.on('close', code => (code ? reject(new Error(`${id}: exit ${code}`)) : resolve(JSON.parse(out.trim().split('\n').pop()))));
    });
    await Promise.all(Array.from({ length: Math.max(1, Math.min(4, availableParallelism() - 2)) }, async () => {
        for (let id = queue.shift(); id; id = queue.shift()) {
            // (STANDS_ROWS=<folder>: a leg's rows are kept there and not looked for again, so a run that was cut off goes on)
            const kept = process.env.STANDS_ROWS && path.join(process.env.STANDS_ROWS, `${id}.json`), got = kept && fs.existsSync(kept) ? JSON.parse(fs.readFileSync(kept, 'utf8')) : await read(id);
            if (kept) { fs.mkdirSync(process.env.STANDS_ROWS, { recursive: true }); fs.writeFileSync(kept, JSON.stringify(got)); }
            console.log(id, JSON.stringify(got.seen));
            all.push([id, got.rows]);
        }
    }));
    // One row for each place, with every leg that passes it
    const merged = [];
    for (const [id, rows] of all.sort((a, b) => ALL_STAGES.indexOf(a[0]) - ALL_STAGES.indexOf(b[0]))) for (const row of rows) {
        const same = merged.find(m => Math.hypot(m.row[0] - row[0], m.row[1] - row[1]) < 25);
        if (same) same.stages.push(id); else merged.push({ row, stages: [id] });
    }
    fs.writeFileSync(OUT, `// The gravel stands behind the lay-bys, written by tools/world/stands.mjs (do not edit by hand):\n// [x, z, heading, along, across, bare, tone (Stands.TONES), the legs that pass it,\n// what stands on it (WorldSights.standSites)]. Its heading has the road on its right\nconst StandsData = Object.freeze([\n${merged.map(m => `    ${JSON.stringify([...m.row.slice(0, 7), m.stages, m.row[7]])}`).join(',\n')}\n]);\n\nif (typeof module !== 'undefined' && module.exports) module.exports = { StandsData };\n`);
    console.log(merged.length, 'stands');
}
