// The rider's posture from the bike's own state (Vehicle.POSTURE, .agent/system/handling.md "The rider's posture"):
// leaning forward under the throttle, tucked at speed by the bike's riding style, braced upright under the brakes. The
// shares follow the ride and move with no step; the hands stay on the grips and the feet on the pegs; no bone of the
// rider (the spine, the neck, the arms, the legs) passes through the tank, the screen or the seat of any detailed bike
// in a full tuck, a full tuck in a bend or a full brace; the physics reads none of it. A ghost shows the posture the
// player saw from its trace alone (no new channel: every trace shows it), and a rider of the crew takes it from its
// own speed.
// Real modules on real three r150; fetch reads the bike files from disk.
import { readFileSync } from 'node:fs';
import { Blob } from 'node:buffer';
import { TextDecoder } from 'node:util';
import { canvasStub, loadGame, loadScript, realThree } from '../helpers/load-game.js';
import { loadGhostTrace } from '../helpers/ghost.js';

const root = new URL('../../', import.meta.url);
const DT = 1 / 60;

function loadModels() {
    const THREE = realThree();
    const source = ['vehicle.js', 'sceneassets.js', 'bikemodels.js', 'traffic.js'].map(loadScript).join('\n;\n');
    const log = [];
    const sink = { log() {}, warn: (...a) => log.push(a.join(' ')), error: (...a) => log.push(a.join(' ')) };
    const fetch = async url => {
        const bytes = readFileSync(new URL(url, root));
        return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    };
    const factory = new Function(
        'THREE', 'document', 'localStorage', 'console', 'fetch', 'Blob', 'TextDecoder', 'performance',
        `${source}\nreturn { Vehicle, CHARACTERS, SceneAssets, BikeModels, AIMotorcycle, BIKE_MODELS };`
    );
    return { THREE, log, ...factory(THREE, canvasStub(), { getItem: () => null, setItem() {} }, sink, fetch, Blob, TextDecoder, performance) };
}

// The rider's bones in the bike's axes: the spine (hips to shoulders), the neck (shoulders to the head), the upper
// and lower arm and leg of each side
function bones(v, THREE) {
    v.group.updateMatrixWorld(true);
    const m = v.rider.matrixWorld;
    const at = p => p.clone().applyMatrix4(m);
    const hip = v.legs[-1].root.clone().add(v.legs[1].root).multiplyScalar(0.5);
    const neck = v.arms[-1].root.clone().add(v.arms[1].root).multiplyScalar(0.5);
    const head = v.rider.getObjectByName('head');
    const list = [['spine', at(hip), at(neck)]];
    if (head) list.push(['neck', at(neck), head.getWorldPosition(new THREE.Vector3())]);
    for (const side of [-1, 1]) {
        for (const [name, limb] of [['arm', v.arms[side]], ['leg', v.legs[side]]]) {
            list.push([`upper ${name} ${side}`, at(limb.root), at(limb.mid())]);
            list.push([`lower ${name} ${side}`, at(limb.mid()), at(limb.at())]);
        }
    }
    return list;
}

// The bike's tank, screen and seat: its body's faces in those finishes (the near level)
const VOLUMES = new Set(['paint', 'paint_dark', 'glass', 'seat']);
function volumes(v, THREE) {
    const out = [];
    v.group.traverse(o => {
        if (!o.isMesh || !VOLUMES.has(o.material.name)) return;
        if (o.parent.isLOD && o.parent.levels[0].object !== o) return;
        let p = o;
        while (p && p !== v.rider) p = p.parent;
        if (p === v.rider) return;
        out.push(o);
    });
    out.forEach(o => { o.userData.side = o.material.side; o.material.side = THREE.DoubleSide; });
    return out;
}

// Which bones cross a face of the volumes
function crossings(v, THREE, meshes) {
    const ray = new THREE.Raycaster(), dir = new THREE.Vector3();
    const hits = [];
    for (const [name, a, b] of bones(v, THREE)) {
        const len = a.distanceTo(b);
        if (len < 1e-6) continue;
        ray.set(a, dir.subVectors(b, a).normalize());
        ray.far = len;
        const hit = ray.intersectObjects(meshes, false)[0];
        if (hit) hits.push(`${name} through ${hit.object.material.name}`);
    }
    return hits;
}

// How near each elbow comes to the volumes' faces (m): a joint whose sleeve is about ELBOW_M thick
function elbowGaps(v, THREE, meshes) {
    const tri = new THREE.Triangle(), q = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    v.group.updateMatrixWorld(true);
    return [-1, 1].map(side => {
        const p = v.arms[side].mid().clone().applyMatrix4(v.rider.matrixWorld);
        let least = Infinity;
        for (const o of meshes) {
            const pos = o.geometry.attributes.position, index = o.geometry.index;
            const n = index ? index.count : pos.count;
            for (let t = 0; t < n; t += 3) {
                const at = k => (index ? index.getX(t + k) : t + k);
                tri.set(a.fromBufferAttribute(pos, at(0)).applyMatrix4(o.matrixWorld), b.fromBufferAttribute(pos, at(1)).applyMatrix4(o.matrixWorld), c.fromBufferAttribute(pos, at(2)).applyMatrix4(o.matrixWorld));
                least = Math.min(least, tri.closestPointToPoint(p, q).distanceTo(p));
            }
        }
        return least;
    });
}
const ELBOW_M = 0.05;

// The bike drawn with its posture shares set as given, at `lean`
function pose(v, shares, lean = 0) {
    Object.assign(v.posture || (v.posture = v.constructor.postureState()), { pull: 0, tuck: 0, brace: 0, pullRate: 0, tuckRate: 0, braceRate: 0 }, shares);
    v.postureDue = false;
    v.speed = 40;
    v.leanAngle = lean;
    v.shownBar = () => 0;
    v.currentDeltaTime = DT;
    v.updateMesh();
    v.group.position.set(0, 0, 0);
    v.group.rotation.set(0, 0, 0);
    v.group.updateMatrixWorld(true);
}

const POSES = {
    pull: [{ pull: 1 }, 0],
    tuck: [{ tuck: 1, pull: 1 }, 0],
    'tuck in a bend': [{ tuck: 1, pull: 1 }, 0.8],
    brace: [{ brace: 1 }, 0],
    'brace in a bend': [{ brace: 1 }, -0.6]
};

const models = loadModels();
describe.each(Object.keys(models.BIKE_MODELS))('the rider of %s', id => {
    let v, meshes;
    beforeAll(async () => {
        await models.BikeModels.preload([id]);
        const owner = models.CHARACTERS.find(c => c.bikes.includes(id));
        v = new models.Vehicle(new models.THREE.Scene(), null, owner, id);
        meshes = volumes(v, models.THREE);
    });

    // (a thigh drawn through a side panel as the rider sits, with no posture, is the seat's and the model's: the posture
    // may add no crossing to what the same lean without it has)
    test('passes through none of its tank, screen and seat in a full tuck or a full brace, upright or in a bend', () => {
        expect(v.modelled).toBe(true);
        const found = {};
        for (const [name, [shares, lean]] of Object.entries(POSES)) {
            pose(v, {}, lean);
            const rest = crossings(v, models.THREE, meshes);
            pose(v, shares, lean);
            const extra = crossings(v, models.THREE, meshes).filter(hit => !rest.includes(hit));
            if (extra.length) found[name] = extra;
        }
        expect(found).toEqual({});
    });

    // (the elbow's sleeve, not only its bone: a pitched body once took the elbows down into the tank's top)
    test('keeps each elbow a sleeve clear of the tank, or no nearer than it sits as built', () => {
        pose(v, {});
        const rest = elbowGaps(v, models.THREE, meshes);
        const near = {};
        for (const [name, [shares, lean]] of Object.entries(POSES)) {
            if (lean) continue;
            pose(v, shares, lean);
            elbowGaps(v, models.THREE, meshes).forEach((gap, i) => {
                if (gap < Math.min(ELBOW_M, rest[i]) - 0.005) near[`${name} ${i ? 'left' : 'right'}`] = Math.round(gap * 1000) / 1000;
            });
        }
        expect(near).toEqual({});
    });

    test('keeps the hands on the grips and the feet on the pegs, and no limb stretched', () => {
        pose(v, {});
        const ends = () => [-1, 1].flatMap(side => [v.arms[side], v.legs[side]].map(limb => limb.at().clone().applyMatrix4(v.rider.matrix)));
        const plain = ends();
        for (const [shares, lean] of Object.values(POSES)) {
            if (lean) continue;
            pose(v, shares, lean);
            expect(v.riderPlain).not.toBe(null);
            ends().forEach((end, i) => expect(end.distanceTo(plain[i])).toBeLessThan(0.001));
            for (const side of [-1, 1]) for (const limb of [v.arms[side], v.legs[side]]) expect(limb.at().distanceTo(limb.root)).toBeLessThanOrEqual(limb.reach * 1.0001);
        }
    });
});

describe('the posture by the riding style', () => {
    const { Vehicle, BIKE_MODELS, CHARACTERS, THREE } = models;
    const spine = v => (v.riderSpec.torsoLean || 0) + v.rider.rotation.x;
    test('a full tuck is deep on the sport bike, slight on the naked and adventure bikes and almost none on the scooter and the dirt bike', async () => {
        const ids = { sport: 'bike13_panigale', naked: 'bike07_mt09', adventure: 'bike10_tiger900', scooter: 'bike14_forza', dirt: 'bike15_crf250' };
        await models.BikeModels.preload(Object.values(ids));
        const deeper = {};
        for (const [kind, id] of Object.entries(ids)) {
            expect(BIKE_MODELS[id].kind).toBe(kind);
            const v = new Vehicle(new THREE.Scene(), null, CHARACTERS.find(c => c.bikes.includes(id)), id);
            pose(v, {});
            const upright = spine(v);
            pose(v, { tuck: 1 });
            deeper[kind] = spine(v) - upright;
            pose(v, { brace: 1 });
            // Braced: the spine rises, and no further back than POSTURE.backMost behind upright
            expect(spine(v)).toBeLessThan(upright);
            expect(spine(v)).toBeGreaterThanOrEqual(-Vehicle.POSTURE.backMost - 1e-9);
        }
        expect(deeper.sport).toBeGreaterThan(0.25);
        for (const kind of ['naked', 'adventure']) {
            expect(deeper[kind]).toBeGreaterThan(0.04);
            expect(deeper[kind]).toBeLessThan(deeper.sport / 2);
        }
        for (const kind of ['scooter', 'dirt']) expect(deeper[kind]).toBeLessThan(0.03);
    });
});

describe('the posture follows the ride', () => {
    const game = loadGame();
    const { Vehicle, CHARACTERS, THREE } = game;
    const steve = CHARACTERS.find(c => c.id === 'steve');
    // Steve's supersport as the procedural sport kind, on a flat plane of the world's physics
    function bike(speed, character = { ...steve, bikes: ['sport'] }) {
        const v = new Vehicle(new THREE.Scene(), null, character, 'sport', { model: false });
        v.environment = {
            physics: game.WorldPhysics,
            route: { unitCount: 0, fromUnits: u => u, project: () => ({ index: -1 }), sample: () => ({ grade: 0, flags: {} }) }
        };
        v.speed = speed;
        return v;
    }

    test('the shares rise with the pull, the speed and the brake, each from its threshold to a whole share', () => {
        const t = (speed, felt) => Vehicle.postureTarget(speed, felt, {});
        const P = Vehicle.POSTURE;
        expect(t(10, 0)).toEqual({ pull: 0, tuck: 0, brace: 0 });
        expect(t(10, P.pullFrom)).toMatchObject({ pull: 0 });
        expect(t(10, P.pullFull)).toMatchObject({ pull: 1, brace: 0 });
        expect(t(10, (P.pullFrom + P.pullFull) / 2).pull).toBeCloseTo(0.5, 12);
        expect(t(P.tuckFrom, 0).tuck).toBe(0);
        expect(t(P.tuckFull, 0).tuck).toBe(1);
        expect(t(90 / 3.6, 0).tuck).toBeLessThan(0.01);
        expect(t(150 / 3.6, 0).tuck).toBeGreaterThan(0.99);
        expect(t(10, -P.braceFrom)).toMatchObject({ brace: 0, pull: 0 });
        expect(t(10, -P.braceFull)).toMatchObject({ brace: 1, pull: 0 });
        // A bike that holds its speed up a slope is on the throttle; one that coasts down at a steady speed is braking
        expect(Vehicle.feltAccel(0, 1, -0.1)).toBeGreaterThan(0.9);
        expect(Vehicle.feltAccel(0, 1, 0.1)).toBeLessThan(-0.9);
    });

    test('a ride: forward under the throttle, tucked at speed, braced under the brakes, and no step from frame to frame', () => {
        const v = bike(8);
        const log = [];
        let most = 0, last = null;
        const step = (throttle, brake) => {
            v.update(DT, 0, throttle, brake, 0);
            const pitch = v.posturePitch || 0;
            if (last !== null) most = Math.max(most, Math.abs(pitch - last));
            last = pitch;
            log.push({ speed: v.speed, pitch, ...v.posture });
        };
        // Full throttle from 8 m/s for 1.5 s: the pull
        for (let i = 0; i < 90; i++) step(1, 0);
        const pulling = log[log.length - 1];
        expect(pulling.pull).toBeGreaterThan(0.6);
        expect(pulling.brace).toBe(0);
        expect(pulling.pitch).toBeGreaterThan(0.08);
        // On to 45 m/s and held there with the throttle: the tuck
        while (v.speed < 45 && log.length < 3000) step(1, 0);
        expect(v.speed).toBeGreaterThanOrEqual(45);
        for (let i = 0; i < 240; i++) step(v.speed > 45 ? 0.6 : 1, 0);
        const tucked = log[log.length - 1];
        expect(tucked.tuck).toBeGreaterThan(0.9);
        expect(tucked.pitch).toBeGreaterThan(0.25);
        // Full brake for 1 s: braced, the spine up past where it rode (this bike's arms are near straight as it sits,
        // so its rider rises little past that: Vehicle.POSTURE reachMost), the arms straighter
        const elbow = () => v.arms[1].mid().distanceTo(v.arms[1].root.clone().add(v.arms[1].at()).multiplyScalar(0.5));
        const bentTucked = elbow();
        for (let i = 0; i < 60; i++) step(0, 1);
        const braced = log[log.length - 1];
        expect(braced.brace).toBeGreaterThan(0.6);
        expect(braced.pitch).toBeLessThanOrEqual(0);
        expect(tucked.pitch - braced.pitch).toBeGreaterThan(0.25);
        expect(elbow()).toBeLessThan(bentTucked);
        // Springs, not snaps: at most 0.04 rad a frame (2.4 rad/s) when the brakes go on at once
        expect(most).toBeLessThan(0.04);
        // To a stop and off again at walking pace: the posture goes back to none
        while (v.speed > 0.5 && log.length < 6000) step(0, 0.3);
        for (let i = 0; i < 180; i++) step(0, 0);
        expect(Math.abs(v.posturePitch || 0)).toBeLessThan(0.005);
    });

    test('none in a crash, and as built again after a reset', () => {
        const v = bike(40);
        for (let i = 0; i < 60; i++) v.update(DT, 0, 0, 1, 0);
        expect(v.posture.brace).toBeGreaterThan(0.5);
        v.crashed = true;
        v.updateMesh();
        expect(v.riderPlain).toBe(null);
        expect(v.posture.brace).toBe(0);
        v.reset();
        v.updateMesh();
        expect(v.rider.rotation.x).toBe(v.riderBaseRotX);
        expect(v.rider.position.toArray()).toEqual(v.riderBasePos.toArray());
    });

    test('the physics does not read it: a ride is the same to the last bit with the posture held at none', () => {
        const a = bike(10), b = bike(10);
        b.drawPosture = () => {};
        const inputs = i => (i < 200 ? [1, 0] : i < 300 ? [0, 1] : [0.6, 0]);
        for (let i = 0; i < 400; i++) {
            const [throttle, brake] = inputs(i);
            a.update(DT, 0.2, throttle, brake, 0);
            b.update(DT, 0.2, throttle, brake, 0);
        }
        for (const key of Vehicle.PHYSICS_STATE) expect(a[key]).toBe(b[key]);
        expect(a.position.toArray()).toEqual(b.position.toArray());
        expect(a.posture.pull + a.posture.tuck + a.posture.brace).toBeGreaterThan(0);
    });
});

describe('a ghost and a rider of the crew', () => {
    const game = loadGame();
    const { Vehicle, CHARACTERS, THREE } = game;
    const GhostTrace = loadGhostTrace();
    const GhostRider = new Function('THREE', 'Vehicle', 'GhostTrace', `${loadScript('world/ghost.js')}\nreturn GhostRider;`)(THREE, Vehicle, GhostTrace);
    const steve = CHARACTERS.find(c => c.id === 'steve');

    test('a ghost shows the posture the player saw, from the trace of the ride, a recorded trace of an old version too', () => {
        const v = new Vehicle(new THREE.Scene(), null, { ...steve, bikes: ['sport'] }, 'sport', { model: false });
        v.environment = {
            physics: game.WorldPhysics,
            route: { unitCount: 0, fromUnits: u => u, project: () => ({ index: -1 }), sample: () => ({ grade: 0, flags: {} }) }
        };
        v.speed = 8;
        const rec = new GhostTrace.Recorder({ boardId: 'b', rider: 'steve', bike: 'sport' });
        const pose = () => ({ x: v.group.position.x, y: v.group.position.y, z: v.group.position.z, yaw: v.group.rotation.y, pitch: v.group.rotation.x, roll: v.group.rotation.z });
        const seen = [];
        rec.step(0, pose());
        // Throttle to 45 m/s, held, then the brakes hard, then a gentle pull away
        const inputs = i => (i < 600 ? [1, 0] : i < 840 ? [0.55, 0] : i < 960 ? [0, 0.6] : [0.4, 0]);
        let tick = 0;
        for (; tick < 1200; tick++) {
            const [throttle, brake] = inputs(tick);
            v.update(DT, 0, throttle, brake, 0);
            rec.step((tick + 1) * 1000 * DT, pose());
            seen.push({ ...v.posture });
        }
        expect(v.crashed).toBe(false);
        const trace = rec.finish(tick * 1000 * DT, pose(), { timeMs: tick * 1000 * DT, gates: [] });
        for (const version of [2, 1]) {
            const read = GhostTrace.unpack(GhostTrace.pack({ ...trace, version }));
            // The ghost's own drawing on the player's rider (a stand-in for the crew's light rider: the same rig)
            const stub = { rider: v.rider, arms: v.arms, legs: v.legs, riderBasePos: v.riderBasePos, riderBaseRotX: v.riderBaseRotX, riderSpec: v.riderSpec, model: 'sport', steerRig: { turn: new THREE.Quaternion(), point: new THREE.Vector3() } };
            const ghost = Object.assign(Object.create(GhostRider.prototype), { trace: read, bike: stub });
            let worst = { pull: 0, tuck: 0, brace: 0 };
            for (let i = 0; i < seen.length; i++) {
                const ms = (i + 1) * 1000 * DT;
                const p = GhostTrace.pose(read, ms, {});
                ghost.drawPosture(ms, ms, p);
                for (const key of ['pull', 'tuck', 'brace']) worst[key] = Math.max(worst[key], Math.abs(ghost.posture[key] - seen[i][key]));
            }
            // Within a fifth of a whole share at every frame (the trace keeps the place to the centimetre every 100 ms)
            expect(worst.pull).toBeLessThan(0.2);
            expect(worst.tuck).toBeLessThan(0.05);
            expect(worst.brace).toBeLessThan(0.2);
            expect(Math.max(...seen.map(s => s.brace))).toBeGreaterThan(0.6);
            expect(stub.riderPlain).not.toBe(undefined);
        }
    });

    test('two ghosts at once (the leg record and the own best) each draw their own posture', () => {
        // A trace at a steady 20 m/s and one that pulls from 5 to 25 m/s over 4 s, on a straight
        const make = (speedAt) => {
            const rec = new GhostTrace.Recorder({ boardId: 'b', rider: 'steve', bike: 'sport' });
            let z = 0;
            for (let i = 0; i <= 300; i++) {
                const ms = i * 1000 * DT;
                if (i) z += speedAt(ms) * DT;
                rec.step(ms, { x: 0, y: 0, z, yaw: 0, pitch: 0, roll: 0 });
            }
            return rec.finish(300 * 1000 * DT, { x: 0, y: 0, z, yaw: 0, pitch: 0, roll: 0 }, { timeMs: 5000, gates: [] });
        };
        const rig = () => {
            const v = new Vehicle(new THREE.Scene(), null, { ...steve, bikes: ['sport'] }, 'sport', { model: false });
            return { rider: v.rider, arms: v.arms, legs: v.legs, riderBasePos: v.riderBasePos, riderBaseRotX: v.riderBaseRotX, riderSpec: v.riderSpec, model: 'sport', steerRig: { turn: new THREE.Quaternion(), point: new THREE.Vector3() } };
        };
        const steady = Object.assign(Object.create(GhostRider.prototype), { trace: make(() => 20), bike: rig() });
        const pulling = Object.assign(Object.create(GhostRider.prototype), { trace: make(ms => 5 + 5 * ms / 1000), bike: rig() });
        for (let i = 1; i <= 240; i++) {
            const ms = i * 1000 * DT;
            for (const ghost of [steady, pulling]) ghost.drawPosture(ms, ms, GhostTrace.pose(ghost.trace, ms, {}));
        }
        expect(steady.posture).not.toBe(pulling.posture);
        expect(steady.posture.pull).toBeLessThan(0.05);
        expect(pulling.posture.pull).toBeGreaterThan(0.5);
        expect(pulling.bike.posturePitch).toBeGreaterThan(0.1);
        expect(Math.abs(steady.bike.posturePitch || 0)).toBeLessThan(0.01);
    });

    test('a ghost picking its bike up is at rest, and a seek on the race clock starts it again from rest', () => {
        const ghost = Object.assign(Object.create(GhostRider.prototype), { trace: GhostTrace.create({}), bike: null });
        expect(() => ghost.drawPosture(0, 0, {})).not.toThrow();
        expect(GhostRider.motionAt({ ...GhostTrace.create({}), endMs: 0 }, 0, 0)).toBeNull();
    });
});

describe('a rider of the crew', () => {
    const { AIMotorcycle, BikeModels, CHARACTERS, THREE } = models;
    test.each(['steve', 'tim'])('%s leans forward as the bike gathers speed, braces as it slows and sits as built at a steady speed', async (id) => {
        const character = CHARACTERS.find(c => c.id === id);
        await BikeModels.preloadCrew();
        const bike = new AIMotorcycle(new THREE.Scene(), null, { character, model: BikeModels.crewBike(character), color: 0x0000ff, style: 'sport' });
        expect(bike.arms).toBeTruthy();
        const step = (speed) => {
            bike.currentSpeed = speed;
            bike.currentDeltaTime = DT;
            bike.postureDue = true;
            bike.leanRider();
            return bike.posturePitch || 0;
        };
        let speed = 10, pitch = 0;
        for (let i = 0; i < 60; i++) pitch = step(speed += 6 * DT);
        expect(bike.posture.pull).toBeGreaterThan(0.5);
        expect(pitch).toBeGreaterThan(0.03);
        for (let i = 0; i < 60; i++) pitch = step(speed -= 9 * DT);
        expect(bike.posture.brace).toBeGreaterThan(0.5);
        expect(pitch).toBeLessThan(0);
        for (let i = 0; i < 240; i++) pitch = step(speed);
        expect(Math.abs(pitch)).toBeLessThan(0.005);
        // A bike put somewhere with a new speed (a slot in the group) is no pull or brake
        step(30);
        expect(Math.abs(bike.posture.pullRate) + Math.abs(bike.posture.braceRate)).toBeLessThan(0.05);
        bike.remove();
    });
});
