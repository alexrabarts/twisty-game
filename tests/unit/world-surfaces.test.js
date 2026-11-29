// The side roads that are not plain asphalt (js/world/surfaces.js): leg 3's track from the gorge's gallery up to the
// old fortifications is found in the data by its nodes, its samples carry its classes' flags, the physics reads the
// class under the bike on the track and never on the ride beside its mouth, and the bike's grip is the class's
// (Vehicle.syncWorldSurface; .agent/system/world.md, "The track to the forts")
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const game = loadGame();
const { WorldData, WorldSurfaces, RoadMesh, RoadSurface, Vehicle } = game;
const C = () => WorldSurfaces.CLASSES;

let data;
beforeAll(async () => {
    data = new WorldData({ base: 'worlds/susten/', fetchFn: diskFetch().fetchFn });
    await data.load();
});

// The track's edges in order up it, from the ride's junction (j39's side edge)
const trackEdges = () => {
    const out = [];
    for (const [id, kind] of data.surfaces.edges) out.push({ id, kind });
    return out;
};

describe('the track is found in the data', () => {
    test('every piece of the table matches one edge off the ride, and no edge twice', () => {
        expect(data.surfaces.missing).toEqual([]);
        expect(data.surfaces.edges.size).toBe(WorldSurfaces.TRACKS['worlds/susten/'].length);
        for (const { id } of trackEdges()) expect(data.edges[id].onRide).toBe(false);
    });

    test('the piece that leaves the ride is the side road of the junction in the gallery (j39), and it is worn asphalt', () => {
        const j39 = data.junctions.find(j => j.id === 'j39');
        const side = j39.incident.map(i => i.edgeId).filter(id => !data.edges[id].onRide);
        expect(side).toHaveLength(1);
        expect(data.surfaces.edges.get(side[0])).toBe('worn');
    });

    test('a folder with no track has no marked edges, and a table whose nodes moved reports the piece', async () => {
        const other = new WorldSurfaces(data, { 'worlds/susten/': [{ surface: 'gravel', a: [1e6, 1e6], b: [1e6 + 10, 1e6] }] });
        expect(other.edges.size).toBe(0);
        expect(other.missing).toHaveLength(1);
        expect(new WorldSurfaces({ ...data, base: 'world/' }).edges.size).toBe(0);
    });
});

describe('the samples carry the class', () => {
    test('each marked edge\'s samples carry its class\'s flag and keep their structure flags', async () => {
        for (const { id, kind } of trackEdges()) {
            const edge = data.edges[id];
            const chunks = [];
            for (let k = data.chunkOf(edge.first); k <= data.chunkOf(edge.first + edge.count - 1); k++) chunks.push(k);
            await data.ensureChunks(chunks);
            const samples = data.edgeSamples(id);
            for (const flags of samples.flags) {
                expect(WorldSurfaces.kindOf(flags)).toBe(kind);
                expect(flags & ~WorldSurfaces.MASK).toBeLessThan(16);
            }
        }
        // (the underpass out of the gallery stays a tunnel)
        const first = trackEdges()[0];
        expect(data.edgeSamples(first.id).flags.every(f => (f & 1) === 1)).toBe(true);
    });

    test('a ride edge is never marked', () => {
        const ride = data.edges.find(e => e.onRide);
        expect(data.edgeSamples(ride.id).flags.every(f => (f & WorldSurfaces.MASK) === 0)).toBe(true);
    });
});

describe('the physics reads the class on the track only', () => {
    const middle = id => {
        const s = data.edgeSamples(id), i = Math.floor(s.x.length / 2);
        return { x: s.x[i], z: s.z[i], y: s.y[i], heading: s.heading[i], width: s.width[i] };
    };
    let ground;
    beforeAll(async () => {
        const env = await game.WorldEnvironment.load(new game.THREE.Scene(), { id: 'andermatt-goeschenen', fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
        ground = env.ground;
        // Every edge of the track resident, as the side chunks give them to the physics when they stream in
        const edges = trackEdges().map(({ id }) => data.edgeSamples(id)).map(s => ({ x: [...s.x], z: [...s.z], y: [...s.y], width: [...s.width] }));
        ground.setSideEdges(edges);
        expect(ground.data.surfaces.edges.size).toBe(data.surfaces.edges.size);
        for (const { id } of trackEdges()) ground.data.surfaces.mark(id, data.edgeSamples(id));
    });

    test('on each piece\'s carriageway, at its height, the class is its own', () => {
        for (const { id, kind } of trackEdges()) {
            const p = middle(id);
            const found = ground.surfaceAt(p.x, p.z, p.y);
            expect(found && found.name).toBe(kind);
            expect(found.grip).toBe(C()[kind].grip);
            // (and off it, past the verge, nothing: the land is the land's)
            const off = p.width / 2 + 3;
            expect(ground.surfaceAt(p.x + Math.cos(p.heading) * off, p.z - Math.sin(p.heading) * off, p.y)).toBeNull();
            // (and far over or under it: another road at another level)
            expect(ground.surfaceAt(p.x, p.z, p.y + 20)).toBeNull();
        }
    });

    test('on the ride beside the track\'s mouth, across its whole carriageway and its verge as drawn, the ride keeps its grip', () => {
        const j39 = data.junctions.find(j => j.id === 'j39');
        const s0 = j39.passes[0].sIn;
        let read = 0;
        for (let s = s0 - 15; s <= s0 + 15; s += 1) {
            const p = ground.route.sample(s, {});
            // (out to the ride's verge as drawn there, WorldGround.vergeAt: past it in the mouth is the track itself)
            const at = ground.locate(p.x, p.z, null, {});
            for (const sign of [-1, 1]) {
                const edge = p.width / 2 + ground.vergeAt(at.index, sign, at.t) - 0.05;
                for (let d = 0; d <= edge; d += 0.25) {
                    const lat = sign * d, x = p.x + Math.cos(p.heading) * lat, z = p.z - Math.sin(p.heading) * lat;
                    expect(ground.surfaceAt(x, z, p.y)).toBeNull();
                    read++;
                }
            }
        }
        expect(read).toBeGreaterThan(400);
    });
});

describe('the bike grips as the class says', () => {
    // syncWorldSurface on its own: a route sample with no cobbles and the class `under` the bike
    const sync = (under, offroad = 0, runoff = false) => {
        const bike = { worldPhysics: { cobbleGrip: 0.85 }, routeS: 10, runoff, offroad, position: { x: 0, y: 0, z: 0 }, yawAngle: 0,
            environment: { route: { sample: () => ({ grade: 0, heading: 0, flags: { cobbles: false } }) }, ground: { surfaceAt: () => under } } };
        Vehicle.prototype.syncWorldSurface.call(bike);
        return bike;
    };

    test('plain asphalt keeps full grip', () => {
        expect(sync(null)).toMatchObject({ worldSurfaceGrip: 1, worldSurfaceKind: 'asphalt', worldSurfaceRough: 0 });
    });

    test.each(['worn', 'gravel'])('%s grips its class\'s share, and an off-road bike its offroadGrip', kind => {
        const under = { name: kind, ...C()[kind] };
        expect(sync(under)).toMatchObject({ worldSurfaceGrip: under.grip, worldSurfaceKind: kind, worldSurfaceRough: under.rough });
        expect(sync(under, 1).worldSurfaceGrip).toBeCloseTo(under.offroadGrip, 6);
        expect(sync(under, 0.5).worldSurfaceGrip).toBeCloseTo((under.grip + under.offroadGrip) / 2, 6);
    });

    test('gravel grips less than a worn lane, and a worn lane less than asphalt', () => {
        expect(C().gravel.grip).toBeLessThan(C().worn.grip);
        expect(C().worn.grip).toBeLessThan(1);
    });

    test('on the land the land\'s rule holds: no surface class is read', () => {
        expect(sync({ name: 'gravel', ...C().gravel }, 0, true)).toMatchObject({ worldSurfaceGrip: 1, worldSurfaceKind: 'asphalt' });
    });
});

describe('the ribbons draw the class', () => {
    // A side road along +z, 20 rows 4 m apart: plain, then worn, then gravel
    const rows = Array.from({ length: 30 }, (_, i) => ({ x: 0, y: 100, z: i * 4, heading: 0, width: 3, s: i * 4, bits: i < 10 ? 0 : i < 20 ? C().worn.bit : C().gravel.bit }));
    test('a near ribbon carries each row\'s shares (worn, gravel), blended at a change and pure away from it', () => {
        const { geometry } = RoadMesh.ribbon(rows, 0);
        const kind = geometry.attributes.roadKind;
        expect(kind.count).toBe(geometry.attributes.position.count);
        const W = geometry.userData.columns;
        const at = k => [kind.array[k * W * 2], kind.array[k * W * 2 + 1]];
        expect(at(2)).toEqual([0, 0]);
        expect(at(15)).toEqual([1, 0]);
        expect(at(27)).toEqual([0, 1]);
    });

    test('a ride ribbon has the attribute with no share, so every near ribbon draws with one material', () => {
        const plain = rows.map(row => ({ ...row, bits: 0, width: 10 }));
        expect(Array.from(RoadMesh.ribbon(plain, 0).geometry.attributes.roadKind.array).every(v => v === 0)).toBe(true);
    });

    test('a far ribbon takes the classes\' colours', () => {
        const colors = RoadMesh.COLORS;
        const shades = RoadMesh.ribbon(rows, 1, null, true).geometry.attributes.color.array;
        const near = (c, want) => Math.abs(c[0] - want[0]) < 0.02 && Math.abs(c[1] - want[1]) < 0.02 && Math.abs(c[2] - want[2]) < 0.02;
        const all = [];
        for (let i = 0; i < shades.length; i += 3) all.push([shades[i], shades[i + 1], shades[i + 2]]);
        expect(all.some(c => near(c, colors.gravelTrack))).toBe(true);
        expect(all.some(c => near(c, colors.wornAsphalt))).toBe(true);
        expect(all.some(c => near(c, colors.sideAsphalt))).toBe(true);
    });

    test('the shader reads the attribute and draws no paint on gravel', () => {
        // (the material's compile and its look are proven by the GPU pictures; here the source it adds)
        const source = RoadSurface.shader.toString();
        expect(source).toMatch(/attribute vec2 roadKind/);
        expect(source).toMatch(/\(1\.0 - roadGravelK\)/);
    });

    test('a track\'s edge stands on a low dry-stone wall at most; a road\'s on the wall its land asks for', () => {
        // A side row 3 m wide along +z at 1600 m, and land that asks for a wall down 50 m on both sides
        const side = bits => ({ bits, l: [-1.5, 1600, 0], r: [1.5, 1600, 0], lc: [-1, 1600, 0], rc: [1, 1600, 0] });
        const foot = { wall: () => ({ y: 1550 }) };
        for (const kind of ['worn', 'gravel']) {
            const end = RoadMesh.wallEnd(side(C()[kind].bit), 'l', foot, null);
            expect(1600 - end.y).toBeCloseTo(RoadMesh.TRACK_WALL_M, 6);
        }
        expect(1600 - RoadMesh.wallEnd(side(0), 'l', foot, null).y).toBeCloseTo(50, 6);
    });
});
