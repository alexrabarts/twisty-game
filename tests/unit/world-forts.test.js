// The old forts at the top of leg 3's hidden track (js/world/forts.js, assets/forts/forts.glb,
// tools/blender/forts.py; .agent/system/world.md, "The track to the forts"): every site's model is in the file, the
// file is within its budget, each site is near the hidden find and off the track's carriageway (the standing beside
// it, level with it), and each piece faces where its site says
import { describe, test, expect, beforeAll } from '@jest/globals';
import { readFileSync, statSync } from 'node:fs';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const { WorldForts } = new Function(`${loadScript('world/forts.js')}\nreturn { WorldForts };`)();
const { WorldDiscoveries } = new Function(`${loadScript('world/discoveries.js')}\nreturn { WorldDiscoveries };`)();
const game = loadGame();
const sites = WorldForts.SITES['andermatt-goeschenen'];
const file = new URL('../../assets/forts/forts.glb', import.meta.url);

// The node names and triangle counts of a glb's JSON chunk
function glb(path) {
    const bytes = readFileSync(path);
    const length = bytes.readUInt32LE(12);
    const json = JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
    const triangles = {};
    for (const node of json.nodes || []) {
        if (node.mesh === undefined) continue;
        triangles[node.name] = json.meshes[node.mesh].primitives.reduce((n, p) => n + json.accessors[p.indices].count / 3, 0);
    }
    return { bytes: bytes.length, names: (json.nodes || []).map(n => n.name), triangles };
}

describe('the forts\' model file', () => {
    test('has every node a site names, each within 3200 triangles, the file within 280 KB', () => {
        const { bytes, names, triangles } = glb(file);
        for (const site of sites) expect(names).toContain(site.node);
        for (const [name, count] of Object.entries(triangles)) expect([name, count <= 3200]).toEqual([name, true]);
        expect(bytes).toBeLessThan(280 * 1024);
    });
});

describe('where the forts stand', () => {
    let data;
    beforeAll(async () => {
        data = new game.WorldData({ base: 'worlds/susten/', fetchFn: diskFetch().fetchFn });
        await data.load();
        await data.ensureChunks([...new Set([...data.surfaces.edges.keys()].flatMap(id => { const e = data.edges[id]; return [data.chunkOf(e.first), data.chunkOf(e.first + e.count - 1)]; }))]);
    });

    test('every site is within 80 m of the hidden find at the forts', () => {
        const [find] = WorldDiscoveries.HIDDEN['andermatt-goeschenen'];
        for (const site of sites) expect(Math.hypot(site.x - find.x, site.z - find.z)).toBeLessThan(80);
    });

    test('no site stands on the track\'s carriageway', () => {
        const near = (x, z) => {
            let best = { d: Infinity, y: null };
            for (const id of data.surfaces.edges.keys()) {
                const s = data.edgeSamples(id);
                for (let i = 0; i < s.x.length; i++) {
                    const d = Math.hypot(s.x[i] - x, s.z[i] - z);
                    if (d < best.d) best = { d, y: s.y[i], w: s.width[i] };
                }
            }
            return best;
        };
        for (const site of sites) {
            const road = near(site.x, site.z);
            expect([site.node, road.d > site.r + road.w / 2 + 3]).toEqual([site.node, true]);
        }
    });

    test('a piece faces its look point; none is placed before the land is in', () => {
        const flat = () => 1800;
        for (const site of sites) {
            const p = WorldForts.placeOf(site, flat);
            if (site.look) {
                // (the model's front is its -z: turned by yaw it points at (-sin yaw, -cos yaw))
                const dx = site.look[0] - site.x, dz = site.look[1] - site.z, d = Math.hypot(dx, dz);
                expect(-Math.sin(p.yaw)).toBeCloseTo(dx / d, 6);
                expect(-Math.cos(p.yaw)).toBeCloseTo(dz / d, 6);
            } else {
                expect(p.yaw).toBe(site.along);
            }
        }
        expect(WorldForts.placeOf(sites[1], () => null)).toBeNull();
        // (into the slope: the lower of the land at its middle and the mean round it; on a hollow, its middle)
        expect(WorldForts.placeOf({ x: 0, z: 0, r: 2, look: [0, -5] }, (x, z) => 100 + x).y).toBeCloseTo(100, 6);
        expect(WorldForts.placeOf({ x: 0, z: 0, r: 2, look: [0, -5] }, (x, z) => 100 + Math.hypot(x, z)).y).toBeCloseTo(100, 6);
        expect(WorldForts.placeOf({ x: 0, z: 0, r: 2, look: [0, -5] }, (x, z) => 100 - Math.hypot(x, z)).y).toBeCloseTo(98, 6);
    });

    test('the shelters, the hut and the gun position are solid where they stand; the land round them is not', () => {
        const places = sites.map(site => WorldForts.placeOf(site, () => 1800));
        const solids = WorldForts.solidsOf(sites, places);
        expect(solids.map(w => w.label).sort()).toEqual(['bunker', 'bunker', 'gun position', 'hut']);
        const forts = Object.create(WorldForts.prototype);
        forts.solids = solids;
        for (const site of sites.filter(site => WorldForts.SOLIDS[site.node])) {
            const solid = WorldForts.SOLIDS[site.node], p = WorldForts.placeOf(site, () => 1800);
            // (a point 1 m into the front from its middle, in the model's own frame turned by its yaw)
            const z = solid.z0 + 1, x = p.x + Math.sin(p.yaw) * z, zz = p.z + Math.cos(p.yaw) * z;
            expect(forts.at(x, zz)).not.toBeNull();
            // (and 2 m in front of its face: clear)
            const fx = p.x + Math.sin(p.yaw) * (solid.z0 - 2), fz = p.z + Math.cos(p.yaw) * (solid.z0 - 2);
            expect(forts.at(fx, fz)).toBeNull();
        }
    });

    test('with the surface maps, a piece\'s faces of the five kinds are one part on the atlas, each vertex its kind\'s cell', () => {
        const { WorldForts: Forts } = new Function('THREE', 'Scenery', `${loadScript('world/forts.js')}\nreturn { WorldForts };`)(game.THREE, game.Scenery);
        const THREE = game.THREE;
        const face = name => {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0], 3));
            geometry.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
            return { geometry, material: new THREE.MeshStandardMaterial({ name }) };
        };
        const forts = Object.create(Forts.prototype);
        forts.maps = { colour: new THREE.Texture(), normal: new THREE.Texture(), orm: new THREE.Texture() };
        const parts = forts.partsOf(['body', 'turf', 'granite', 'steel'].map(face));
        expect(parts).toHaveLength(2);
        expect(parts[0].material.name).toBe('body');
        const kinds = Array.from(parts[1].geometry.attributes.surfaceKind.array);
        expect([...new Set(kinds)].sort()).toEqual([Forts.SURFACE.turf.tile, Forts.SURFACE.granite.tile, Forts.SURFACE.steel.tile].sort());
        expect(parts[1].geometry.attributes.uv).toBeDefined();
        // (without the maps, the file's parts as they are)
        forts.maps = null;
        expect(forts.partsOf(['body', 'turf'].map(face))).toHaveLength(2);
    });

    test('the model and its atlas are within 600 KB together', () => {
        const atlas = ['colour', 'normal', 'orm'].reduce((n, m) => n + statSync(new URL(`../../assets/forts/surface/${m}.webp`, import.meta.url)).size, 0);
        expect(glb(file).bytes + atlas).toBeLessThan(600 * 1024);
    });
});
