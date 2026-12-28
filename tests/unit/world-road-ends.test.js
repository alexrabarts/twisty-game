/**
 * @jest-environment node
 */
// What the walk of the whole course found and the rules that came from it: a road the map cuts short ends in a rounded
// end on the land, a stub of a few metres is not drawn unless a path goes on from it, and a tunnel's roof that comes out
// of the hill is covered with the hill's own earth, so the land's coarse grid draws no teeth against bare concrete.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const { THREE, TubeShade, WorldData, WorldEnvironment, RoadMesh } = loadGame(undefined, []);
const FOLDERS = ['world/', 'worlds/airolo/', 'worlds/gotthard/', 'worlds/susten/', 'worlds/haslital/', 'worlds/furka/'];

describe.each(FOLDERS)('the short stubs of %s', base => {
    test('a stub that leads nowhere is dropped, and one a path goes on from stays', async () => {
        const data = new WorldData({ base, fetchFn: diskFetch().fetchFn, digest: async () => '0' });
        await data.load();
        const N = data.nodes, ride = new Set(data.edges.filter(e => e.onRide).flatMap(e => [e.a, e.b]));
        const paths = (data.access && data.access.paths) || [];
        const leads = n => paths.some(p => [0, p.x.length - 1].some(k => Math.hypot(p.x[k] - N.x[n], p.z[k] - N.z[n]) < WorldData.SPUR_PATH_M));
        const degree = new Map();
        for (const e of data.edges) if (!e.spur) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) || 0) + 1);
        for (const e of data.edges) {
            if (e.spur) {
                expect(e.onRide).toBeFalsy();
                expect(e.length).toBeLessThan(WorldData.LONE_M);
                for (const j of data.junctions) expect(j.incident.some(i => i.edgeId === e.id)).toBe(false);
            } else {
                for (const n of [e.a, e.b]) expect(N.degree[n]).toBe(degree.get(n));
                const loose = [e.a, e.b].filter(n => degree.get(n) === 1 && !ride.has(n));
                // (the pass is one: a road left loose by a stub it lost is no stub itself unless it is as short)
                if (!e.onRide && loose.length === 2 && e.length < WorldData.LONE_M) expect([e.id, loose.some(leads)]).toEqual([e.id, true]);
            }
        }
    });
});

describe('a road\'s finished end', () => {
    const E = WorldEnvironment.ROAD_END;
    const make = (land, over = {}) => {
        const env = Object.create(WorldEnvironment.prototype);
        env.data = { edges: [{ id: 0, a: 0, b: 1, onRide: false, ...over }], nodes: { x: [0, 0], z: [0, 20], degree: [2, 1] } };
        env.rideEnds = () => new Set();
        env.ground = { landY: land };
        return env;
    };
    const rows = (bits = 0) => [0, 10, 20].map(z => ({ x: 0, z, y: 5, heading: 0, width: 4, bits, s: z }));

    test('narrows to nothing past the end, and leaves the end a road goes on from as it is', () => {
        const out = make(() => 5).endedRows(0, rows());
        expect(out.slice(0, 3)).toEqual(rows());
        const end = out.slice(3);
        expect(end).toHaveLength(E.shares.length + 1);
        let z = 20, width = 4;
        for (const row of end) {
            expect(row.z).toBeGreaterThan(z);
            expect(row.width).toBeLessThan(width);
            expect(row.unlined).toBe(true);
            z = row.z; width = row.width;
        }
        expect(width).toBeLessThanOrEqual(0.1);
        expect(z - 20).toBeLessThanOrEqual(E.mostM + E.vergeM + 1e-6);
    });

    test('follows the land down no steeper than its limit', () => {
        for (const row of make(() => -20).endedRows(0, rows()).slice(3)) expect(5 - row.y).toBeLessThanOrEqual((row.z - 20) * E.fall + 1e-6);
        for (const row of make(() => 4.9).endedRows(0, rows()).slice(4)) expect(Math.abs(row.y - 4.9 - E.overM)).toBeLessThan(0.2);
    });

    test('a bridge that ends on the land is finished; one left in the air, a tube and the ride are not', () => {
        const deck = make(() => 5).endedRows(0, rows(2));
        expect(deck.length).toBeGreaterThan(3);
        for (const row of deck.slice(3)) expect(row.bits & 2).toBe(0);
        expect(make(() => 0).endedRows(0, rows(2))).toHaveLength(3);
        expect(make(() => 5).endedRows(0, rows(1))).toHaveLength(3);
        expect(make(() => 5, { onRide: true }).endedRows(0, rows())).toHaveLength(3);
    });
});

describe('the earth on a tunnel\'s roof', () => {
    const seg = { la: [-4, 10, 0], ra: [4, 10, 0], lb: [-4, 10, 10], rb: [4, 10, 10], roof: 6, profile: 'box' };
    const top = out => { let y = -Infinity; for (let i = 1; i < out.positions.length; i += 3) y = Math.max(y, out.positions[i]); return y; };

    test('a roof out of the hill has it, in the land\'s colour; one deep in the hill has none', () => {
        const out = RoadMesh.roofTurf([seg], () => 15, () => [0.1, 0.2, 0.3]);
        expect(out.positions.length).toBeGreaterThan(0);
        expect(out.shades).toHaveLength(out.positions.length);
        expect(out.shades.slice(0, 3)).toEqual([0.1, 0.2, 0.3]);
        expect(top(out)).toBeCloseTo(16 + RoadMesh.TURF.overM, 6);
        expect(RoadMesh.roofTurf([seg], () => 30, null).positions).toHaveLength(0);
    });

    test('is drawn in the land\'s linear colours, and not pushed back behind the roof it lies on', () => {
        const group = new THREE.Group();
        expect(RoadMesh.addRoofTurf(group, [seg], () => 12, null)).toBeGreaterThan(0);
        expect(group.children[0].geometry.userData.linearColors).toBe(true);
        // (at the lining's own slope in depth, so the earth keeps its place over the roof at every distance)
        const lining = TubeShade.material(), earth = group.children[0].material;
        expect(earth.polygonOffsetFactor).toBe(lining.polygonOffsetFactor);
        expect(earth.polygonOffsetUnits).toBeLessThan(lining.polygonOffsetUnits);
    });

    test('its top faces up and its edges face out, and nothing hangs under the roof into the road', () => {
        const { positions: p } = RoadMesh.roofTurf([seg], () => 12, null);
        for (let i = 0; i < p.length; i += 9) {
            const [a, b, c] = [0, 3, 6].map(k => p.slice(i + k, i + k + 3));
            const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
            const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
            const x = (a[0] + b[0] + c[0]) / 3;
            if (Math.abs(n[1]) > 1e-6) expect(n[1]).toBeGreaterThan(0);
            else expect(n[0] * x).toBeGreaterThan(0);
            for (const q of [a, b, c]) if (q[1] < 16) expect(Math.abs(q[0])).toBeCloseTo(4 + RoadMesh.TURF.outM, 6);
        }
    });
});

test('a road\'s bank in a village takes the village\'s paving, as the land beside it does', () => {
    const material = RoadMesh.apronMaterial(), shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <worldpos_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <normal_fragment_begin>\n#include <lights_fragment_end>\n#include <fog_fragment>' };
    material.onBeforeCompile(shader, null);
    expect(Object.keys(shader.uniforms).some(k => /town/i.test(k))).toBe(true);
});

// The ride's own walls and parapets stood across the lanes of a side road: its retaining wall came down through the
// underpass at Airolo and beside the bridge at Andermatt, and the parapet of the bridge at Gadmen closed a lane
describe.each([
    ['airolo-lookout', 10070, -1391, 10817, 'under'],
    ['gotthard-north', 2753.6, -1180, 1066, 'under'],
    ['gadmen-innertkirchen', 7350, -23958, -9159, 'beside']
])('the works of the ride on %s at %i', (id, at, x, z, how) => {
    test('leave the side road there open', async () => {
        const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
        const s = env.startS + at, p = env.route.sample(s, {});
        env.update(p, s, null, Infinity);
        await env.streamer.settle(p, s);
        const lanes = [];
        for (const list of env.sideEdges.values()) for (const e of list) for (let i = 0; i + 1 < e.x.length; i++) if (Math.hypot(e.x[i] - x, e.z[i] - z) < 25) lanes.push([e, i]);
        expect(lanes.length).toBeGreaterThan(2);
        // Each ride section's works, cut by a level line a metre over every lane, half its width to either side
        const boxes = [], ray = new THREE.Raycaster(), side = new THREE.Vector3(), from = new THREE.Vector3();
        for (const object of env.roadMeshes.values()) object.traverse(o => { if (o.isMesh && /works|structure|bridge/.test(o.name)) { o.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }); boxes.push(o); } });
        expect(boxes.length).toBeGreaterThan(0);
        const found = [];
        for (const [e, i] of lanes) for (const t of [0, 0.25, 0.5, 0.75]) {
            const dx = e.x[i + 1] - e.x[i], dz = e.z[i + 1] - e.z[i], l = Math.hypot(dx, dz), reach = e.width[i] / 2 - 0.2;
            const q = [e.x[i] + dx * t, e.y[i] + (e.y[i + 1] - e.y[i]) * t + 0.9, e.z[i] + dz * t];
            // (on the ride itself the lane is the ride's)
            const near = env.route.project(q[0], q[2], null, {});
            if (how === 'beside' && Math.abs(near.lateral) + reach < near.width / 2) continue;
            for (const sign of [-1, 1]) {
                side.set((sign * dz) / l, 0, (-sign * dx) / l);
                ray.set(from.fromArray(q), side);
                ray.far = reach;
                const hit = ray.intersectObjects(boxes, false)[0];
                if (hit) found.push({ edge: e.edge ?? e.id, i, t, sign, m: +hit.distance.toFixed(2), of: hit.object.name });
            }
        }
        expect(found).toEqual([]);
    }, 240000);
});
