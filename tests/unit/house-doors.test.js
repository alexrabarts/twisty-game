// The doors of a house's cellar storey (the owner: "we could add a cellar/garage door on larger plinths"). An Alpine
// house on a slope shows a storey of stone on its downhill side with a timber door in it, and a garage door where a road
// reaches that side (Scenery.doorOf, Scenery.DOOR). Built here on synthetic slopes, so each rule is read on its own:
// the threshold, the face, the sill on the drawn land, a garage only where a road reaches it, the same door every time.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { fakeData, allTiles, samplesOf, straight } from '../helpers/world-synthetic.js';

const game = loadGame();
const { THREE, Scenery, WorldGround, WorldRoute } = game;

// A world whose land is level at 1000 up to x = 120 and rises `grade` (rise over run) past it, a road `roadY` high
// along x = `roadX`. Its road zone is the road's band
function world({ grade = 1 / 3, roadX = 0, roadY = 1000, bank = null } = {}) {
    const shape = (x) => {
        const y = x <= 120 ? 1000 : 1000 + (x - 120) * grade;
        return bank ? bank(x, y) : y;
    };
    const data = fakeData({ tiles: allTiles(0, 0, 0, 0), shape, zone: x => (Math.abs(x - roadX) <= 5 ? 1 : 0) });
    const route = new WorldRoute(samplesOf(straight(500, { y: roadY }).map(q => ({ ...q, x: roadX }))), {});
    const ground = new WorldGround(route, data);
    return { data, ground, scenery: new Scenery(ground, data) };
}

// A house's walls: 10 m along z, 8 m across x, its middle at (x, z)
const walls = (x, z = 250) => ({ x, z, heading: 0, along: 10, across: 8 });

// The door of the house at (x, z) on a world, with its footing and face
function doorOn(w, x, z = 250) {
    const foot = w.scenery.footing(walls(x, z), Scenery.HOUSE_RING_M);
    const door = w.scenery.doorOf(foot, [x, z], [foot]);
    return { foot, door, face: door ? Scenery.faces(foot.rect)[door.face] : null };
}

// Points along a door's width (its frame's) at `d` metres out of its face
const across = (door, face, d) => {
    const half = door.width / 2 + door.jamb, out = [];
    for (let k = -half; k <= half + 1e-6; k += 0.1) out.push([face.cx + face.ux * (door.u + k) + face.nx * d, face.cz + face.uz * (door.u + k) + face.nz * d]);
    return out;
};

describe('a cellar door by rule (Scenery.doorOf)', () => {
    const D = Scenery.DOOR;

    test('the threshold: a door only where the plinth shows a door and its lintel over the sill', () => {
        // Level land: the plinth shows a few centimetres, no door
        expect(doorOn(world({ grade: 0 }), 150).door).toBeNull();
        // A gentle slope (1 in 8: 1.4 m over the walls and their ring): too little
        expect(doorOn(world({ grade: 1 / 8 }), 150).door).toBeNull();
        // The thresholds are a real door's: a cellar door and its lintel, a garage door and its lintel
        expect(D.cellar.height[0] + D.cellar.lintel + D.head).toBeCloseTo(2.14, 6);
        expect(D.garage.height[0] + D.garage.lintel + D.head).toBeCloseTo(2.45, 6);
        // A steep one (1 in 3): a door, its lintel under the floor and its height a real door's
        const { door } = doorOn(world({ grade: 1 / 3 }), 150);
        expect(door).not.toBeNull();
        expect(door.sill + door.height + door.lintel).toBeLessThanOrEqual(door.floor - D.head + 1e-6);
        expect(door.height).toBeGreaterThanOrEqual(D.cellar.height[0] - 1e-6);
        expect(door.height).toBeLessThanOrEqual(D.cellar.height[1] + 1e-6);
        expect(door.width).toBeGreaterThanOrEqual(D.cellar.width[0]);
        expect(door.width).toBeLessThanOrEqual(D.cellar.width[1]);
    });

    test('the door is on the downhill face, kept from its corners', () => {
        const { door, face, foot } = doorOn(world({ grade: 1 / 3 }), 150);
        // The land rises toward +x: the downhill face looks toward -x
        expect(face.nx).toBeCloseTo(-1, 6);
        expect(Math.abs(door.u) + door.width / 2 + door.jamb).toBeLessThanOrEqual(face.length / 2 - D.corner + 1e-6);
        // Of the places along it, the one where the plinth shows most; on a face the land runs level along, the middle
        expect(door.u).toBeCloseTo(0, 6);
        expect(door.floor).toBe(foot.floor);
    });

    test('the sill stands on the drawn land: no land over it along the door or in its swing, and its step reaches the land', () => {
        for (const x of [131, 150, 163.5]) {
            const w = world({ grade: 0.38 });
            const { door, face } = doorOn(w, x);
            expect(door).not.toBeNull();
            for (const d of [0.15, 0.6]) for (const [px, pz] of across(door, face, d)) expect(w.ground.tileHeight(px, pz)).toBeLessThanOrEqual(door.sill + 0.02);
            for (const d of [0.9, 1.2]) for (const [px, pz] of across(door, face, d)) expect(w.ground.tileHeight(px, pz)).toBeLessThanOrEqual(door.sill + D.bank + 0.02);
            // The step goes down to the lowest land at the face, so nothing floats
            for (const [px, pz] of across(door, face, 0.15)) expect(w.ground.tileHeight(px, pz)).toBeGreaterThanOrEqual(door.step - 0.02);
            expect(door.sill - door.step).toBeLessThanOrEqual(D.fall + 1e-6);
        }
    });

    test('no door faces a bank closer than its swing', () => {
        // A bank: the land in front of the downhill face (x 141 to 145) is raised to the house's floor
        const w = world({ grade: 1 / 3, bank: (x, y) => (x >= 140 && x <= 145 ? 1012 : y) });
        const { door, face } = doorOn(w, 150);
        // (no door on the face the bank stands in front of)
        if (door) expect(face.nx).not.toBeCloseTo(-1, 3);
    });

    test('a garage door only where a road reaches the face at its sill\'s height, else a cellar door', () => {
        // The road along x = 113, its edge 2 m out from the house's downhill face (x = 120), level with the land there
        const reach = world({ grade: 1 / 3, roadX: 113, roadY: 1000 });
        const x = 124;
        const near = doorOn(reach, x).door;
        expect(near.kind).toBe('garage');
        expect(near.width).toBeGreaterThanOrEqual(D.garage.width[0]);
        expect(near.width).toBeLessThanOrEqual(D.garage.width[1]);
        expect(near.height).toBeGreaterThanOrEqual(D.garage.height[0] - 1e-6);
        expect(Math.abs(1000 - near.sill)).toBeLessThanOrEqual(D.level);
        // The same road 3 m over the sill (on a wall): no way in, a cellar door
        expect(doorOn(world({ grade: 1 / 3, roadX: 113, roadY: 1003 }), x).door.kind).toBe('cellar');
        // No road near: a cellar door
        expect(doorOn(world({ grade: 1 / 3, roadX: 0 }), x).door.kind).toBe('cellar');
    });

    test('where the folder has the import\'s access records, a garage door only where a record\'s drive reaches it', () => {
        // The house at x 124 (its downhill face on x 120), as in the test above, on a world with no road near
        const w = world({ grade: 1 / 3, roadX: 0 });
        const foot = w.scenery.footing(walls(124), Scenery.HOUSE_RING_M);
        // (the record's garage: on the -x side, its middle 2 m along, its sill on the land there)
        const y = w.ground.tileHeight(119.8, 252);
        const record = { garage: { side: 3, facing: -Math.PI / 2, x: 120, z: 252, y, plinthM: foot.floor - y, reach: 'road', path: 7 } };
        const door = w.scenery.doorOf(foot, [124, 250], [foot], [], record);
        expect(door.kind).toBe('garage');
        const f = Scenery.faces(foot.rect)[door.face];
        expect(f.nx).toBeCloseTo(-1, 6);
        expect(f.cz + f.uz * door.u).toBeCloseTo(252, 1);
        expect(door.sill).toBeCloseTo(y, 6);
        // A record with no drive to its garage, or none for the building: a cellar door, though a road were in front
        expect(w.scenery.doorOf(foot, [124, 250], [foot], [], { garage: { ...record.garage, reach: null } }).kind).toBe('cellar');
        const road = world({ grade: 1 / 3, roadX: 113 });
        const foot2 = road.scenery.footing(walls(124), Scenery.HOUSE_RING_M);
        expect(road.scenery.doorOf(foot2, [124, 250], [foot2], [], null).kind).toBe('cellar');
        expect(road.scenery.doorOf(foot2, [124, 250], [foot2]).kind).toBe('garage');
    });

    test('the same house has the same door every time, and the hash of its place chooses its size and tone', () => {
        const a = doorOn(world({ grade: 1 / 3 }), 150).door;
        const b = doorOn(world({ grade: 1 / 3 }), 150).door;
        expect(b).toEqual(a);
        const widths = new Set(), tones = new Set();
        for (let z = 100; z < 400; z += 37) {
            const door = doorOn(world({ grade: 1 / 3 }), 150, z).door;
            widths.add(door.width.toFixed(3));
            tones.add(Scenery.doorTone(door).join());
        }
        expect(widths.size).toBeGreaterThan(3);
        expect(tones.size).toBeGreaterThan(2);
    });

    test('a long face takes a small barred window, over the land and under the floor, clear of the door', () => {
        const w = world({ grade: 1 / 3 });
        // 14 m along the downhill face
        const foot = w.scenery.footing({ x: 150, z: 250, heading: 0, along: 14, across: 8 }, Scenery.HOUSE_RING_M);
        const door = w.scenery.doorOf(foot, [150, 250], [foot]);
        expect(door.window).not.toBeNull();
        const face = Scenery.faces(foot.rect)[door.face];
        const win = door.window;
        expect(Math.abs(win.u - door.u)).toBeGreaterThanOrEqual(door.width / 2 + door.jamb + D.window.gap);
        expect(Math.abs(win.u) + win.width / 2).toBeLessThanOrEqual(face.length / 2 - D.corner);
        expect(win.bottom + win.height).toBeLessThanOrEqual(door.floor - D.head);
        const land = w.ground.tileHeight(face.cx + face.ux * win.u + face.nx * 0.15, face.cz + face.uz * win.u + face.nz * 0.15);
        expect(win.bottom).toBeGreaterThanOrEqual(land + D.window.over - 1e-6);
        // A short face (6 m) has none
        const short = w.scenery.footing({ x: 150, z: 250, heading: 0, along: 6, across: 8 }, Scenery.HOUSE_RING_M);
        expect(w.scenery.doorOf(short, [150, 250], [short]).window).toBeNull();
    });

    test('the doors are drawn with the footings: each house a run of the mesh, the door\'s faces turned out of the wall, few triangles', () => {
        const w = world({ grade: 1 / 3 });
        const foot = w.scenery.footing(walls(150), Scenery.HOUSE_RING_M);
        const door = w.scenery.doorOf(foot, [150, 250], [foot]);
        const flat = w.scenery.footing(walls(150, 330), Scenery.HOUSE_RING_M);
        const mesh = Scenery.footingMesh([{ ...foot, door, doorLevel: 'near' }, { ...flat, door: null }], 'houses:footing', true);
        const runs = mesh.userData.runs;
        expect(runs).toHaveLength(2);
        expect(runs[0].first).toBe(0);
        expect(runs[1].first).toBe(runs[0].count);
        expect(runs[0].count - runs[0].box).toBe(Scenery.doorTriangles(door, 'near') * 3);
        expect(runs[1].count).toBe(Scenery.FOOTING_TRIANGLES * 3);
        expect(mesh.geometry.attributes.fadeCut.count).toBe(mesh.geometry.attributes.position.count);
        expect(mesh.userData.doors).toHaveLength(1);
        expect(mesh.userData.footings).toHaveLength(2);
        // Every face of the door that looks along the wall's normal looks out of it (none faces into the house)
        const face = Scenery.faces(foot.rect)[door.face];
        const nor = mesh.geometry.attributes.normal;
        let out = 0;
        for (let i = runs[0].box; i < runs[0].count; i++) {
            const dot = nor.getX(i) * face.nx + nor.getZ(i) * face.nz;
            expect(dot).toBeGreaterThan(-0.99);
            if (dot > 0.99) out++;
        }
        expect(out).toBeGreaterThan(0);
        // Nothing of the door stands inside the walls or over the floor
        const pos = mesh.geometry.attributes.position;
        for (let i = runs[0].box; i < runs[0].count; i++) {
            const d = (pos.getX(i) - face.cx) * face.nx + (pos.getZ(i) - face.cz) * face.nz;
            expect(d).toBeGreaterThanOrEqual(-1e-6);
            expect(pos.getY(i)).toBeLessThanOrEqual(foot.floor + 1e-6);
        }
        // Few triangles: a door is no more than a modelled house's footing a few times over, and the far one a few
        expect(Scenery.doorTriangles(door, 'near')).toBeLessThanOrEqual(170);
        expect(Scenery.doorTriangles(door, 'far')).toBeLessThanOrEqual(4);
        for (const kind of ['cellar', 'garage']) for (const style of ['boards', 'panel']) expect(Scenery.doorTriangles({ ...door, kind, style, window: { u: 3, bottom: 1001, width: 0.5, height: 0.4 } }, 'near')).toBeLessThanOrEqual(190);
    });

    test('a house of a tile takes its door when it is built, and its cost counts it', () => {
        const w = world({ grade: 1 / 3 });
        const scenery = w.scenery;
        const tile = w.data.tile('0,0');
        scenery.buildTile(tile, null, [{ x: 150, z: 250, w: 8, d: 10, heading: 0, h: 6, kind: 1 }, { x: 150, z: 60, w: 8, d: 10, heading: 0, h: 6, kind: 1 }], { x: 150, z: 250 });
        const held = scenery.perTile.get('0,0');
        const houses = held.candidates.houses;
        expect(houses.length).toBeGreaterThan(0);
        for (const c of houses) {
            const again = scenery.doorOf(c.foot, [c.x, c.z], houses.map(h => h.foot));
            expect(c.door).toEqual(again);
        }
        const footing = scenery.houseGroup.children.find(m => m.name === 'houses:footing');
        expect(houses.filter(c => c.door).length).toBeGreaterThan(0);
        expect(footing.userData.doors.length).toBe(houses.filter(c => c.door).length);
        expect(new THREE.Vector3().copy(footing.position).length()).toBe(0);
    });
});

describe('a front door on the land or with its steps (Scenery.frontDoor, Scenery.stepsOf)', () => {
    const S = Scenery.STEPS;
    // A chalet as Scenery builds it: its model's walls (13 m along its front, 9 m deep, the front on z 0) placed at
    // (x, 250) turned `turn`, its floor on its footing
    const chalet = (w, x, turn) => {
        const home = { name: 'house_chalet', parts: [], wallBox: { x0: -6.5, x1: 6.5, z0: 0, z1: 9 } };
        const walls = Scenery.wallRect(home, x, 250, turn, 1, [0, 4.5]);
        const foot = w.scenery.footing(walls, Scenery.HOUSE_RING_M);
        const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn);
        const position = new THREE.Vector3(0, 0, -4.5).applyQuaternion(rotation);
        position.x += x; position.z += 250; position.y = foot.floor;
        const house = { home, walls, foot, matrix: new THREE.Matrix4().compose(position, rotation, new THREE.Vector3(1, 1, 1)) };
        house.front = Scenery.frontDoor(house);
        house.steps = w.scenery.stepsOf(house.front);
        return house;
    };

    test('the front door is the model\'s own, on its walls\' face, looking out of the house', () => {
        const w = world({ grade: 0 });
        const h = chalet(w, 150, Math.PI / 2);
        const f = Scenery.faces(h.walls)[h.front.face];
        // Turned a quarter, the model's front (-z) looks to -x
        expect(h.front.facing[0]).toBeCloseTo(-1, 6);
        expect(f.nx).toBeCloseTo(-1, 6);
        expect((h.front.x - f.cx) * f.nx + (h.front.z - f.cz) * f.nz).toBeCloseTo(0, 6);
        expect(h.front.y).toBeCloseTo(h.foot.floor + Scenery.FRONT_DOORS.house_chalet.sill, 6);
        // On level land it stands on the land: no steps
        expect(h.steps.flight).toBe(false);
        // A model with no door named has none
        expect(Scenery.frontDoor({ home: { name: 'plain_hut' }, matrix: h.matrix, walls: h.walls })).toBeNull();
    });

    test('a front door over falling land has a flight of real steps from a landing at its sill to the land', () => {
        // The land rises to +x; the front looks down it (-x)
        const w = world({ grade: 1 / 4 });
        const h = chalet(w, 150, Math.PI / 2);
        const st = h.steps;
        expect(st.flight).toBe(true);
        expect(st.rise).toBeLessThanOrEqual(S.rise + 1e-9);
        expect(st.rise).toBeGreaterThan(0.1);
        expect(st.run).toBeCloseTo(0.29, 6);
        expect(st.width).toBeGreaterThanOrEqual(S.wide);
        const [nx, nz] = h.front.facing;
        // On 1 in 4 a flight straight out chases the falling land past STEPS.cap: it runs along the wall, on the level
        expect(st.way).not.toBe('out');
        const [tx, tz] = st.flightFrame.t;
        const end = st.n * st.run;
        const land = a => w.ground.tileHeight(st.flightFrame.origin[0] + tx * a, st.flightFrame.origin[1] + tz * a);
        // The foot on the land (its highest across the flight), and no land over any tread
        expect(Math.abs(land(end + 0.15) - (h.front.y - (st.n + 1) * st.rise))).toBeLessThan(0.35);
        for (let k = 1; k <= st.n; k++) expect(land((k - 0.5) * st.run)).toBeLessThanOrEqual(h.front.y - k * st.rise + 0.05);
        // On a gentle fall (1 in 20) it goes straight out
        const gentle = chalet(world({ grade: 1 / 20 }), 150, Math.PI / 2);
        expect(gentle.steps.flight).toBe(true);
        expect(gentle.steps.way).toBe('out');
        // Rails past three steps
        expect(st.rail).toBe(st.n >= S.railFrom);
        // Drawn: the landing and each step, the rails, and a few faces far off
        const out = { positions: [], shades: [], kinds: [], turns: [] };
        Scenery.stepsFaces(out, st, 'near');
        expect(out.positions.length / 9).toBe(Scenery.stepsTriangles(st, 'near'));
        expect(Scenery.stepsTriangles(st, 'far')).toBeLessThanOrEqual(16);
        // Nothing of them stands over the sill's railing height, or behind the face
        for (let i = 0; i < out.positions.length; i += 3) {
            const d = (out.positions[i] - h.front.x) * nx + (out.positions[i + 2] - h.front.z) * nz;
            expect(d).toBeGreaterThanOrEqual(-1e-6);
            expect(out.positions[i + 1]).toBeLessThanOrEqual(h.front.y + S.rail + 0.06);
        }
        // Their plan is solid to the bike
        expect(st.rects.some(r => Scenery.inRect(r, st.flightFrame.origin[0] + tx * (end - 0.1), st.flightFrame.origin[1] + tz * (end - 0.1)))).toBe(true);
    });

    test('where the land falls along the wall, the flight runs down beside the wall, its wall side against it', () => {
        // The land falls toward -z; the front looks to -x, along the contour: straight out stays high, along the wall
        // toward -z it meets the land
        const data = fakeData({ tiles: allTiles(0, 0, 0, 0), shape: (x, z) => 1000 + Math.max(0, z - 200) * 0.3, zone: () => 0 });
        const route = new WorldRoute(samplesOf(straight(500, { y: 1000 })), {});
        const ground = new WorldGround(route, data);
        const w = { data, ground, scenery: new Scenery(ground, data) };
        const h = chalet(w, 150, Math.PI / 2);
        const st = h.steps;
        expect(st.flight).toBe(true);
        expect(st.way).not.toBe('out');
        const [ox, oz] = st.flightFrame.t;
        // (along the wall)
        expect(Math.abs(ox * h.front.facing[0] + oz * h.front.facing[1])).toBeLessThan(1e-6);
        const end = st.n * st.run + 0.15;
        const foot = w.ground.tileHeight(st.flightFrame.origin[0] + ox * end, st.flightFrame.origin[1] + oz * end);
        expect(Math.abs(foot - (h.front.y - (st.n + 1) * st.rise))).toBeLessThan(0.12);
        // Its plan clear of the house's walls
        const mid = [st.flightFrame.origin[0] + ox * end / 2, st.flightFrame.origin[1] + oz * end / 2];
        expect(Scenery.inRect(h.walls, mid[0], mid[1], -0.05)).toBe(false);
    });

    test('a barn\'s wagon door meets the land, or a ramp from its sill down to the land', () => {
        const barn = (w, x, turn) => {
            const home = { name: 'house_barn', parts: [], wallBox: { x0: -7.5, x1: 7.5, z0: 0, z1: 9 } };
            const walls = Scenery.wallRect(home, x, 250, turn, 1, [0, 4.5]);
            const foot = w.scenery.footing(walls, Scenery.HOUSE_RING_M);
            const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn);
            const position = new THREE.Vector3(0, 0, -4.5).applyQuaternion(rotation);
            position.x += x; position.z += 250; position.y = foot.floor;
            return { home, walls, foot, matrix: new THREE.Matrix4().compose(position, rotation, new THREE.Vector3(1, 1, 1)) };
        };
        const flat = world({ grade: 0 });
        const h0 = barn(flat, 150, Math.PI / 2);
        const door0 = Scenery.wagonDoor(h0);
        expect(door0.width).toBeCloseTo(2.8, 6);
        expect(flat.scenery.rampOf(door0).ramp).toBe(false);
        // Down a gentle slope (the front looks to -x, the land falls that way): a ramp
        const w = world({ grade: 1 / 10 });
        const h = barn(w, 150, Math.PI / 2);
        const door = Scenery.wagonDoor(h);
        const rp = w.scenery.rampOf(door);
        expect(rp.ramp).toBe(true);
        const [nx, nz] = door.facing;
        const land = d => w.ground.tileHeight(door.x + nx * d, door.z + nz * d);
        for (let d = 0.1; d < rp.length; d += 0.1) expect(land(d)).toBeLessThanOrEqual(door.y - d * rp.grade + 0.03);
        expect(Math.abs(land(rp.length) - (door.y - rp.length * rp.grade))).toBeLessThan(0.1);
        expect(rp.grade).toBeLessThanOrEqual(0.3);
        // Drawn: 8 triangles, nothing behind the wall
        const out = { positions: [], shades: [], kinds: [], turns: [] };
        Scenery.rampFaces(out, rp);
        expect(out.positions.length / 9).toBe(Scenery.RAMP_TRIANGLES);
        for (let i = 0; i < out.positions.length; i += 3) expect((out.positions[i] - door.x) * nx + (out.positions[i + 2] - door.z) * nz).toBeGreaterThanOrEqual(-1e-6);
        // Too steep a fall for a ramp (past RAMP.cap): none
        expect(world({ grade: 0.45 }).scenery.rampOf(Scenery.wagonDoor(barn(world({ grade: 0.45 }), 150, Math.PI / 2))).blocked).toBe(true);
    });

    test('a flight that would fall past STEPS.most is marked high; the house turned half round looks up the slope', () => {
        const w = world({ grade: 0.3 });
        const down = chalet(w, 150, Math.PI / 2);
        expect(down.steps.high).toBe(true);
        const up = chalet(w, 150, -Math.PI / 2);
        expect(up.front.facing[0]).toBeCloseTo(1, 6);
        expect(!up.steps.flight || up.steps.drop < down.steps.drop).toBe(true);
    });

    test('a tile turns a house whose front door would need too high a flight, and its steps are solid', () => {
        const w = world({ grade: 0.45 });
        const box = new THREE.BoxGeometry(13, 8, 9);
        box.translate(0, 4, 4.5);
        const models = { trees: [], houses: [{ name: 'house_chalet', parts: [{ geometry: box, material: new THREE.MeshStandardMaterial() }], wallBox: { x0: -6.5, x1: 6.5, z0: 0, z1: 9 } }] };
        const scenery = new Scenery(w.ground, w.data, models);
        // The footprint's heading turns the model's front down the slope (-x)
        scenery.buildTile(w.data.tile('0,0'), null, [{ x: 150, z: 250, w: 13.5, d: 9.5, heading: Math.PI / 2, h: 8, kind: 1 }], { x: 150, z: 250 });
        const [c] = scenery.perTile.get('0,0').candidates.houses;
        expect(c).toBeDefined();
        const front = Scenery.frontDoor(c);
        if (c.moved) expect(front.facing[0]).toBeGreaterThan(0.9);
        expect(c.steps.high && !c.moved).toBe(false);
        if (c.steps.flight) {
            const [nx, nz] = front.facing;
            const d = c.steps.landing + 0.2;
            expect(c.solids).toEqual(c.steps.rects);
            expect(c.steps.rects.some(r => Scenery.inRect(r, front.x + nx * (c.steps.landing - 0.2), front.z + nz * (c.steps.landing - 0.2)))).toBe(true);
        }
    });
});
