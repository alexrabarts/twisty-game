// The towns' ground (js/world/townground.js) on a synthetic street: the levels from the buildings' density, the
// paving each level lays (a core wall to wall, a village street by its roads and houses, a farmstead's yard), the
// ride's sidewalks (where a house front stands, none on a bridge, a stopping place's pad or a side road's mouth, one
// width a run, dropped at the ends), the physics on them (a step of the kerb's height, ridden as a road) and the
// markings (no edge line beside a sidewalk; a lane in a core in setts with no lines).
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { samplesOf, fakeData, allTiles, straight } from '../helpers/world-synthetic.js';

const game = loadGame();
const { THREE, WorldRoute, WorldGround, WorldPhysics, TownGround, RoadSurface, Vehicle } = game;
const R = TownGround.RULE, S = R.sidewalk, V = TownGround.LEVEL;

// A 10 m road along +z at height 100 (its +lateral side is +x), a bridge from z 400 to 412, a stopping place's pad on
// the +x side from z 260 to 268 and a side road's mouth there at z 180. Houses 10 m across and 12 m along the road in
// three columns on the +x side, z 100 to 300, their fronts 4 m from the carriageway's edge; three columns 2.5 m from it
// at z 330 to 380; a farmhouse 30 m off the road and another 145 m off it
function street() {
    const route = new WorldRoute(samplesOf(straight(600), { flags: i => (i * 4 >= 400 && i * 4 <= 412 ? 2 : 0) }), {});
    for (const p of route.points) if (p.s >= 260 && p.s <= 268) p.padP = 3;
    const ground = new WorldGround(route, fakeData({ tiles: allTiles(-1, 0, -1, 1) }));
    const buildings = [];
    const house = (x, z, w = 10, d = 12) => buildings.push({ x, z, w, d, heading: 0, h: 8, kind: 1 });
    for (let z = 106; z <= 300; z += 16) for (const x of [14, 30, 46]) house(x, z);
    for (let z = 336; z <= 380; z += 16) { house(12.5, z); house(28.5, z); house(44.5, z); }
    house(-40, 470);
    house(-150, 470);
    // A square of houses round a courtyard about 34 m across, 70 m off the road (z 600 to 660, x 70 to 130)
    for (const x of [70, 86, 102, 118, 134]) { house(x, 600); house(x, 664); }
    for (const z of [616, 632, 648]) { house(70, z); house(134, z); }
    const styles = route.points.map(p => ({ left: 1, right: 1, centre: 1, ...(Math.abs(p.s - 180) <= 6 ? { mouthR: true } : {}) }));
    // A drive 3 m wide from a house's door to the carriageway's edge at z 230 on the +x side (AccessWorld's paths)
    const drive = { id: 0, half: 1.5, x: [20, 5.2], z: [230, 230], y: [100, 100], n: 2 };
    const env = { route, ground, data: { buildings }, styles, walledAt: () => false, physics: WorldPhysics, access: { access: { paths: [drive] } } };
    const town = new TownGround(env);
    ground.town = town;
    return { route, ground, town, env, styles };
}

describe('TownGround on a synthetic street', () => {
    test('the levels: a core among the houses, a village street beside them, a farmstead by a lone house', () => {
        const { town } = street();
        expect(town.levelAt(30, 200)).toBe(V.core);
        expect(town.density(30, 200)).toBeGreaterThanOrEqual(R.levels.core);
        expect(town.levelAt(-7, 200)).toBe(V.street);
        expect(town.levelAt(-32, 470)).toBe(V.farm);
        expect(town.levelAt(-100, 200)).toBe(V.none);
    });

    test('a core is paved wall to wall in setts', () => {
        const { town } = street();
        for (const [x, z] of [[22, 200], [38, 152], [30, 210], [7, 230]]) {
            const out = town.surfaceAt(x, z, {});
            expect(out.level).toBe(V.core);
            expect(out.share).toBe(1);
            expect(out.kind).toBe(TownGround.KIND.setts);
        }
    });

    test('paving lies on near level land alone: a core\'s lanes may climb a little, a yard hardly, a bank never', () => {
        const { town, ground } = street();
        const flat = ground.tileHeight.bind(ground), F = R.fall;
        const lean = (x, z, grade) => { ground.tileHeight = (a, b) => flat(a, b) + grade * a; town.falls.clear(); return town.pavedShare(x, z); };
        town.fallAt(0, 0);
        for (const [x, z, [least, most]] of [[22, 200, F.core], [-34, 463, F.yard]]) {
            const level = lean(x, z, 0);
            expect(level).toBeGreaterThanOrEqual(R.pavedShare);
            expect(lean(x, z, least - 0.005)).toBeCloseTo(level, 5);
            expect(lean(x, z, (least + most) / 2)).toBeCloseTo(level / 2, 5);
            expect(lean(x, z, most + 0.005)).toBe(0);
        }
        lean(22, 200, F.core[1] + 0.005);
        expect(town.paved(22, 200)).toBe(false);
        expect(F.core[1]).toBeGreaterThan(F.yard[1]);
    });

    test('the level verge at the foot of a bank keeps no sliver of paving', () => {
        const { town, ground } = street();
        const flat = ground.tileHeight.bind(ground), was = town.pavedShare(6.5, 350);
        expect(was).toBeGreaterThanOrEqual(R.pavedShare);
        ground.tileHeight = (x, z) => flat(x, z) + Math.max(0, x - 16) * 0.4;
        town.falls.clear();
        expect(town.fallAt(6.5, 350)).toBeLessThan(R.fall.yard[0]);
        expect(town.pavedShare(6.5, 350)).toBeLessThan(R.pavedShare);
    });

    test('land not held yet leaves the paving, and says it was not read', () => {
        const { town, ground } = street();
        ground.tileHeight = () => null;
        expect(town.pavedShare(22, 200)).toBe(1);
        expect(town.unread).toBe(true);
    });

    test('a core\'s open courtyard, far from every wall and road, is a garden: the land', () => {
        const { town } = street();
        const yard = town.surfaceAt(102, 632, {});
        expect(yard.level).toBe(V.core);
        expect(yard.share).toBe(0);
        // (and the ground along its walls stays paved)
        expect(town.surfaceAt(102, 609, {}).share).toBe(1);
    });

    test('a core\'s small open plot between rows of houses is paved; behind the last row it is the land', () => {
        // (three columns of houses along the road, the first two 12 m apart: a plot 6 m from the walls either side)
        const route = new WorldRoute(samplesOf(straight(600)), {});
        const ground = new WorldGround(route, fakeData({ tiles: allTiles(-1, 0, -1, 1) }));
        const buildings = [];
        for (let z = 106; z <= 300; z += 16) for (const x of [14, 36, 52]) buildings.push({ x, z, w: 10, d: 12, heading: 0, h: 8, kind: 1 });
        const town = new TownGround({ route, ground, data: { buildings }, styles: route.points.map(() => ({})), walledAt: () => false, physics: WorldPhysics });
        const gap = town.surfaceAt(25, 200, {});
        expect(gap.level).toBe(V.core);
        expect(town.houseDistance(25, 200)).toBeGreaterThan(R.coreYardM);
        expect(gap.share).toBe(1);
        // (behind the last column, 5 m from its walls, nothing stands further from the road: a garden)
        expect(town.surfaceAt(62, 200, {}).share).toBe(0);
    });

    test('setts give way to asphalt over the blend; the mask carries the share of setts, and a blank texel the kind beside it', () => {
        const { town } = street();
        // (a point of the village street by the road: its share of setts follows the density over settBlend)
        let seen = 0;
        for (let x = -12; x <= 8; x += 0.5) {
            const out = town.surfaceAt(x, 200, {});
            if (out.share > 0 && out.sett > 0.02 && out.sett < 0.98) seen++;
            expect(out.kind === TownGround.KIND.setts).toBe(out.share > 0 && out.kind !== TownGround.KIND.gravel && out.sett >= 0.5);
        }
        expect(seen).toBeGreaterThan(0);
        town.makeMask({ x: 0, z: 200 });
        const W = R.window, n = W.sizeM / W.texelM, box = town.maskBox, bytes = town.maskBytes;
        const texel = (x, z) => ((Math.floor((z - box.z) / W.texelM)) * n + Math.floor((x - box.x) / W.texelM)) * 4;
        // (setts in the core read 0, the village street's asphalt about a half, the farmstead's gravel 1)
        expect(bytes[texel(30, 200) + 1]).toBeLessThan(20);
        expect(bytes[texel(-32, 470) + 1]).toBe(255);
        let blank = 0;
        for (let i = 0; i < n * n; i++) {
            if (bytes[i * 4]) continue;
            const j = Math.floor(i / n), k = i % n;
            const by = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([a, b]) => k + a >= 0 && k + a < n && j + b >= 0 && j + b < n && bytes[((j + b) * n + k + a) * 4]);
            if (!by) continue;
            const from = ((j + by[1]) * n + k + by[0]) * 4;
            expect(bytes[i * 4 + 1]).toBe(bytes[from + 1]);
            blank++;
        }
        expect(blank).toBeGreaterThan(0);
    });

    test('a village street is paved by its road and its houses, and its gardens are the land', () => {
        const { town } = street();
        // (a strip along the road, and a house's front to it; across the road from the houses a garden comes to the strip)
        expect(town.surfaceAt(5.5, 320, {}).share).toBe(1);
        expect(town.surfaceAt(7.5, 320, {}).share).toBe(0);
        expect(town.surfaceAt(-8, 200, {})).toMatchObject({ level: V.street, share: 0 });
        const byRoad = town.surfaceAt(7.5, 350, {});
        expect(byRoad.level).toBe(V.street);
        expect(byRoad.share).toBeGreaterThan(R.pavedShare);
        expect(byRoad.kind).toBe(TownGround.KIND.asphalt);
        const garden = town.surfaceAt(62, 200, {});
        expect(garden.level).toBe(V.street);
        expect(garden.share).toBe(0);
        expect(town.paved(7.5, 350)).toBe(true);
        expect(town.paved(62, 200)).toBe(false);
    });

    test('a farmstead has a gravel yard where a road is near, and none far from every road', () => {
        const { town } = street();
        const yard = town.surfaceAt(-32, 470, {});
        expect(yard.share).toBe(1);
        expect(yard.kind).toBe(TownGround.KIND.gravel);
        expect(town.surfaceAt(-26, 470, {}).share).toBe(0);
        expect(town.surfaceAt(-142, 470, {}).share).toBe(0);
    });

    test('the sidewalks: on the side with house fronts, 1.8 m wide, 1.5 m where the gap is short, none elsewhere', () => {
        const { town, route } = street();
        const want = town.wants();
        const at = (s, sign) => want[route.indexAt(s) * 2 + (sign > 0 ? 1 : 0)];
        expect(at(140, 1)).toBeCloseTo(S.widthM, 5);
        expect(at(240, 1)).toBeCloseTo(S.widthM, 5);
        expect(at(356, 1)).toBeCloseTo(S.narrowM, 5);
        expect(at(200, -1)).toBe(0);
        // (none at the side road's mouth, on the pad, on the bridge, nor past the houses)
        expect(at(180, 1)).toBe(0);
        expect(at(264, 1)).toBe(0);
        expect(at(560, 1)).toBe(0);
        expect(route.points.filter((p, i) => (p.bits & 2) && want[i * 2 + 1] > 0)).toEqual([]);
    });

    test('no edge line on a side with a sidewalk', () => {
        const { town, route, styles } = street();
        town.restyle(styles);
        const i = route.indexAt(220);
        expect(styles[i].right).toBe(RoadSurface.EDGE.none);
        expect(styles[i].left).toBe(1);
    });

    test('the physics stands on the sidewalk: a step of the kerb at the edge, dropped at the ends, ridden as a road', () => {
        const { town, route, ground } = street();
        town.update(route.sample(220, {}), true);
        const loc = {};
        const p = route.sample(222, {});
        const y = x => ground.groundY(x, p.z, null, false, loc);
        expect(y(4.9) - p.y).toBeCloseTo(0, 6);
        expect(y(5.1) - p.y).toBeCloseTo(S.kerbM, 6);
        expect(y(5 + S.widthM - 0.05) - p.y).toBeCloseTo(S.kerbM, 6);
        const zone = ground.zoneAt(ground.locate(6, p.z, null, {}), 5);
        expect(zone.kind).toBe('road');
        expect(zone.paved).toBe(true);
        // (past it, the land)
        expect(Math.abs(y(5 + S.widthM + 0.3) - p.y - S.kerbM)).toBeGreaterThan(0.05);
        // The first row of the run is dropped to dropM, the next is the kerb's height
        const want = town.wants();
        let first = route.indexAt(100);
        while (!(want[first * 2 + 1] > 0)) first++;
        expect(town.liftAt(first, 1)).toBe(S.dropM);
        expect(town.liftAt(first + 2, 1)).toBe(S.kerbM);
        // The mesh is the same surface
        expect(town.mesh).not.toBeNull();
        expect(town.triangles).toBeGreaterThan(0);
    });

    test('each run\'s end slopes down into the land, facing up, from the kerb to the back edge', () => {
        const { town, route, ground } = street();
        town.update(route.sample(220, {}), true);
        const want = town.wants(), pos = town.mesh.geometry.attributes.position.array, points = route.points;
        const run = i => want[i * 2 + 1] > 0;
        let ends = 0;
        points.forEach((p, i) => {
            if (!run(i) || Math.abs(p.z - 220) > 100 || (run(i - 1) && run(i + 1))) return;
            const way = run(i + 1) ? -1 : 1;
            // (what lies past the end's row, seen from above: as wide as the walk, its foot in the land)
            let area = 0, low = Infinity;
            for (let k = 0; k < pos.length; k += 9) {
                const past = [2, 5, 8].map(j => (pos[k + j] - p.z) * way);
                if (Math.min(...past) < -1e-3 || Math.max(...past) > S.endRunM + 1e-3 || Math.max(...past) < 0.5 || pos[k] < p.x) continue;
                const up = (pos[k + 5] - pos[k + 2]) * (pos[k + 6] - pos[k]) - (pos[k + 3] - pos[k]) * (pos[k + 8] - pos[k + 2]);
                expect(up).toBeGreaterThan(-1e-6);
                area += up / 2;
                for (const j of [0, 3, 6]) if ((pos[k + j + 2] - p.z) * way > 0.5) low = Math.min(low, pos[k + j + 1] - ground.tileHeight(pos[k + j], pos[k + j + 2]));
            }
            ends++;
            expect(area).toBeGreaterThan(want[i * 2 + 1] * S.endRunM * 0.95);
            expect(low).toBeLessThan(0);
        });
        expect(ends).toBeGreaterThan(1);
    });

    test('a town row\'s flag bits share none with a surface class or a structure', () => {
        // BIT was 16, the worn lane's: a town street read as a worn lane, and its wall as a track's (1.5 m deep at most)
        const { WorldSurfaces } = game;
        expect(TownGround.BIT & WorldSurfaces.MASK).toBe(0);
        expect(TownGround.COBBLES & (WorldSurfaces.MASK | TownGround.BIT)).toBe(0);
        expect(TownGround.BIT & 15).toBe(0);
        expect(TownGround.BIT & game.RoadMesh.TRACK_BITS).toBe(0);
    });

    test('a side road in a core: setts and no lines on a lane; no edge line on a main street in a village street', () => {
        const { town } = street();
        expect(town.laneBits(30, 200, '3m Strasse')).toBe(TownGround.COBBLES | TownGround.BIT);
        expect(town.laneBits(30, 200, '6m Strasse')).toBe(TownGround.BIT);
        expect(town.laneBits(-7, 200, '4m Strasse')).toBe(TownGround.BIT);
        expect(town.laneBits(-300, 200, '4m Strasse')).toBe(0);
        const style = RoadSurface.styles([{ s: 0, heading: 0, bits: TownGround.BIT, cls: '6m Strasse' }, { s: 4, heading: 0, bits: TownGround.BIT, cls: '6m Strasse' }]);
        expect(style[0].left).toBe(RoadSurface.EDGE.none);
        expect(style[0].centre).not.toBe(RoadSurface.CENTRE.none);
        const lane = RoadSurface.styles([{ s: 0, heading: 0, bits: TownGround.COBBLES | TownGround.BIT, cls: '6m Strasse' }, { s: 4, heading: 0, bits: TownGround.COBBLES | TownGround.BIT, cls: '6m Strasse' }]);
        expect(lane[0].centre).toBe(RoadSurface.CENTRE.none);
    });

    test('a bike rides up the kerb at a slant and on along the sidewalk, and stays up', () => {
        const { town, route, env } = street();
        town.update(route.sample(220, {}), true);
        const v = new Vehicle(new THREE.Scene());
        v.environment = env;
        v.assistLevel = 'off';
        const p = route.sample(200, {});
        // 3.5 m left of the edge on the carriageway, turned 15 degrees toward the sidewalk on the +x side, at 12 m/s
        v.position.set(3, p.y, p.z);
        v.yawAngle = 15 * Math.PI / 180;
        v.findNearestRoadSegment();
        v.speed = 12;
        let most = 0;
        for (let k = 0; k < 180 && v.position.x < 5 + S.widthM - 0.4; k++) {
            v.update(1 / 60, 0, 0, 0, 0);
            most = Math.max(most, v.position.x);
        }
        expect(v.crashed).toBeFalsy();
        expect(most).toBeGreaterThan(5.3);
        expect(v.position.y - p.y).toBeCloseTo(S.kerbM, 2);
        expect(v.runoff).toBeFalsy();
    });

    test('the level from a list of buildings alone is the runtime\'s, in node from the same file (the importer\'s rule)', async () => {
        const { town, env } = street();
        const { townLevelAt, townYardM } = await import('../../tools/world/townground.mjs');
        for (const [x, z] of [[30, 200], [-7, 200], [-32, 470], [-100, 200], [62, 200]]) {
            expect(TownGround.levelAt(env.data.buildings, x, z)).toBe(TownGround.LEVEL_NAMES[town.levelAt(x, z)]);
            expect(townLevelAt(env.data.buildings, x, z)).toBe(TownGround.LEVEL_NAMES[town.levelAt(x, z)]);
        }
        expect(townYardM('edge')).toBe(R.edgeYardM);
        expect(townYardM('farm')).toBe(R.farmYardM);
        expect(townYardM('core')).toBe(Infinity);
        expect(townYardM(null)).toBe(0);
    });

    test('a dropped kerb where a drive meets the sidewalk: the sidewalk ramps down to the road across it and up again', () => {
        const { town, route, ground } = street();
        town.update(route.sample(230, {}), true);
        const i = route.indexAt(230), j = route.indexAt(214);
        expect(town.active(i, 1)).toBe(true);
        expect(town.liftAt(i, 1)).toBe(S.dropM);
        expect(town.liftAt(j, 1)).toBe(S.kerbM);
        const p = route.sample(route.points[i].s, {});
        expect(ground.groundY(5.5, p.z, null, false, {}) - p.y).toBeCloseTo(S.dropM, 6);
        // (and no drop on the other side, nor where no drive is)
        expect(town.drops[i * 2]).toBe(0);
        expect(town.drops[route.indexAt(150) * 2 + 1]).toBe(0);
    });
});
