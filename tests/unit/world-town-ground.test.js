/**
 * @jest-environment node
 */
// The towns' ground on the built legs that ride through a town (js/world/townground.js; .agent/system/world.md, "Town
// ground"). Each stage is streamed every 200 m through each of its towns (manifest.towns) and:
//   - the sidewalks: the physics stands on the drawn top of every sidewalk segment drawn (within 1 cm of it, the
//     ribbon's own lift over the physics), the kerb is a step of its height at the carriageway's edge, and the
//     sidewalk is ridden as a road;
//   - no grass in a core: every point of a core's paving within 30 m of the ride is paved in the mask the land's and
//     the verge's shaders read (its texel 0.9 or more, or, at a core's edge, the rule's share over the texel and its neighbours, and there a half or
//     more where the rule paves the texel itself), and
//     no tree or bush stands on paving.
// MIN holds the sidewalk segments drawn on 2026-11-30 in each stage's towns (a floor: fewer means a rule lost them).
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { stagesFor } from '../helpers/world-stages.js';

const MIN = {
    // (246 when the leg set off at the town's first house; it sets off 607 m on now, from the hotel: 115 before the
    // piece at the yard's mouth went)
    'andermatt-goeschenen': 113,
    'lookout-andermatt': 23,
    'goeschenen-susten': 85,
    'innertkirchen-guttannen': 49
};
const STAGES = stagesFor().filter(id => id in MIN);

const game = loadGame(undefined, []);
const { THREE, WorldEnvironment, TownGround, RoadMesh, Scenery } = game;

function trianglesOf(mesh) {
    const pos = mesh.geometry.attributes.position, tris = [], hash = new Map(), cell = 2;
    for (let i = 0; i + 2 < pos.count; i += 3) {
        const t = [];
        for (let k = 0; k < 3; k++) t.push(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k));
        if (Math.abs((t[3] - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (t[5] - t[2])) < 1e-6) continue;
        const ref = tris.push(t) - 1;
        for (let cx = Math.floor(Math.min(t[0], t[3], t[6]) / cell); cx <= Math.floor(Math.max(t[0], t[3], t[6]) / cell); cx++) {
            for (let cz = Math.floor(Math.min(t[2], t[5], t[8]) / cell); cz <= Math.floor(Math.max(t[2], t[5], t[8]) / cell); cz++) {
                const key = cx * 65536 + cz;
                (hash.get(key) || hash.set(key, []).get(key)).push(ref);
            }
        }
    }
    return (x, z) => {
        let best = null;
        for (const ref of hash.get(Math.floor(x / cell) * 65536 + Math.floor(z / cell)) || []) {
            const t = tris[ref];
            const d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]);
            const a = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d, b = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d, c = 1 - a - b;
            if (a < -1e-9 || b < -1e-9 || c < -1e-9) continue;
            const y = a * t[1] + b * t[4] + c * t[7];
            if (best === null || y > best) best = y;
        }
        return best;
    };
}

describe.each(STAGES)('the %s stage: the towns\' ground', (stage) => {
    const found = { segments: 0, steps: [], kerbs: [], zones: [], core: 0, unpaved: [], trees: [] };
    beforeAll(async () => {
        const { fetchFn } = diskFetch();
        const env = await WorldEnvironment.load(new THREE.Scene(), { id: stage, fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
        const town = env.town, route = env.route, points = route.points;
        TownGround.shaded = true;
        const towns = (env.data.manifest.towns || []).filter(t => t.s1 > env.startS && t.s0 < env.endS);
        const loc = {};
        const seen = new Set();
        for (const t of towns) {
            for (let s = Math.max(env.startS, t.s0 - 100); s < Math.min(env.endS, t.s1 + 100); s += 200) {
                const p = route.sample(s, {});
                env.update(p, s, null, Infinity);
                await env.streamer.settle(p, s);
                town.update(p, true);
                town.makeMask(p);
                const top = town.mesh ? trianglesOf(town.mesh) : () => null;
                for (let i = route.indexAt(s - 100); i <= route.indexAt(s + 100) && i + 1 < points.length; i++) {
                    for (const sign of [-1, 1]) {
                        const code = i * 2 + (sign > 0 ? 1 : 0);
                        if (!town.active(i, sign) || seen.has(code)) continue;
                        seen.add(code);
                        found.segments++;
                        const width = town.wants()[i * 2 + (sign > 0 ? 1 : 0)];
                        for (const u of [0.25, 0.75]) {
                            const q = route.sample(points[i].s + (points[i + 1].s - points[i].s) * u, {});
                            const half = q.width / 2, nx = Math.cos(q.heading) * sign, nz = -Math.sin(q.heading) * sign;
                            const hint = { start: Math.max(0, i - 1), end: i + 1 };
                            for (let d = half + 0.05; d <= half + width - 0.05; d += 0.1) {
                                const x = q.x + nx * d, z = q.z + nz * d;
                                const y = env.ground.groundY(x, z, hint, false, loc);
                                const drawn = top(x, z);
                                if (drawn === null || Math.abs(drawn - RoadMesh.LIFT_M - y) > 0.01) found.steps.push({ s: Math.round(q.s), sign, d: Math.round(d * 100) / 100, y, drawn });
                                const zone = env.ground.zoneAt(loc, loc.width / 2);
                                if (zone.kind !== 'road') found.zones.push({ s: Math.round(q.s), sign, kind: zone.kind });
                            }
                            const inside = env.ground.groundY(q.x + nx * (half - 0.05), q.z + nz * (half - 0.05), hint, false, loc);
                            const outside = env.ground.groundY(q.x + nx * (half + 0.05), q.z + nz * (half + 0.05), hint, false, loc);
                            found.kerbs.push(outside - inside);
                        }
                    }
                }
                // A core's paving within 30 m of the ride, as the mask holds it
                for (let at = s - 100; at < s + 100; at += 10) {
                    const q = route.sample(at, {});
                    for (const sign of [-1, 1]) {
                        for (let d = q.width / 2 + 1; d <= 30; d += 3) {
                            const x = q.x + Math.cos(q.heading) * sign * d, z = q.z - Math.sin(q.heading) * sign * d;
                            const surface = town.surfaceAt(x, z, {});
                            if (surface.level !== TownGround.LEVEL.core || surface.share < 1) continue;
                            const zone = env.ground.tileZone(x, z);
                            if (zone === 3 || zone === 4 || zone === 5) continue;
                            found.core++;
                            // (the texel holds the rule's share at its own centre, 2 m a side)
                            const share = town.maskShare(x, z), t = TownGround.RULE.window.texelM;
                            const cx = town.maskBox.x + (Math.floor((x - town.maskBox.x) / t) + 0.5) * t, cz = town.maskBox.z + (Math.floor((z - town.maskBox.z) / t) + 0.5) * t;
                            // (sharpened about a half, as the mask is made: TownGround.STRETCH, and the mean over the texel's
                            // neighbours, 1 2 1 each way)
                            const sharp = (a, b) => { const z = env.ground.tileZone(a, b); return z === 3 || z === 4 || z === 5 ? 0 : Math.max(0, Math.min(1, (town.surfaceAt(a, b, {}).share - 0.5) * TownGround.STRETCH + 0.5)); };
                            let rule = 0;
                            for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) rule += sharp(cx + i * t, cz + j * t) * (2 - Math.abs(i)) * (2 - Math.abs(j)) / 16;
                            if (!(share >= 0.9 || (rule < 0.9 && Math.abs(share - rule) <= 2 / 255 && (share >= 0.5 || sharp(cx, cz) < 0.9)))) found.unpaved.push({ s: Math.round(at), sign, d, share, rule });
                        }
                    }
                }
            }
        }
        // No tree or bush on paving, in every tile held
        for (const key of env.tileMeshes.keys()) {
            const tile = env.data.tile(key), cover = env.data.cover(key);
            if (!tile || !cover) continue;
            for (const site of Scenery.drain(env.scenery.treeSitesSteps(tile, cover))) if (town.pavedShare(site.x, site.z) > 0) found.trees.push({ x: Math.round(site.x), z: Math.round(site.z) });
        }
        console.log(`town ground (${stage}): ${found.segments} sidewalk segments, ${found.core} core points`);
    }, 3600000);

    test('sidewalks are drawn where the rule asks for them', () => {
        expect(found.segments).toBeGreaterThanOrEqual(MIN[stage]);
    });

    test('the physics stands on each sidewalk\'s drawn top, and rides it as a road', () => {
        expect(found.steps.slice(0, 10)).toEqual([]);
        expect(found.zones.slice(0, 10)).toEqual([]);
    });

    test('the kerb is a step of its height at the carriageway\'s edge (dropped at a run\'s ends)', () => {
        for (const step of found.kerbs) {
            expect(step).toBeGreaterThan(TownGround.RULE.sidewalk.dropM - 0.005);
            expect(step).toBeLessThan(TownGround.RULE.sidewalk.kerbM + 0.005);
        }
        expect(found.kerbs.filter(k => k > TownGround.RULE.sidewalk.kerbM - 0.005).length).toBeGreaterThan(found.kerbs.length / 2);
    });

    test('no grass in a core: its paving is paved in the mask the shaders read', () => {
        expect(found.unpaved.slice(0, 10)).toEqual([]);
    });

    test('no tree or bush stands on paving', () => {
        expect(found.trees.slice(0, 10)).toEqual([]);
    });
});
