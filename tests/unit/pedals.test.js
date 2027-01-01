/** @jest-environment node */
// Steve's trail bicycle (js/pedals.js): its drive, what it takes off the road, its cranks and feet, the body on it, and
// that it opens with the rider and opens no other bike
import { describe, test, expect, beforeAll } from '@jest/globals';
import { realThree } from '../helpers/load-game.js';
import { loadScript } from '../helpers/load-game.js';

globalThis.Image = class { decode() { return Promise.resolve(); } };

const THREE = realThree();
const source = ['vehicle.js', 'sceneassets.js', 'bikemodels.js', 'world/physics.js', 'world/cyclists.js', 'pedals.js', 'tours.js'].map(loadScript).join('\n;\n');
const names = 'Vehicle, BikeModels, SceneAssets, BIKE_MODELS, CHARACTERS, WorldPhysics, Cyclists, Pedals, TourSystem';

async function load() {
    const { readFileSync } = await import('node:fs');
    const fetchFn = async url => ({ ok: true, arrayBuffer: async () => { const b = readFileSync(new URL(`../../${String(url).split('?')[0]}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } });
    const quiet = { ...console, log() {} };
    return new Function('THREE', 'console', 'fetch', 'localStorage', 'document', 'window', `${source}\nreturn { ${names} };`)(
        THREE, quiet, fetchFn, { getItem: () => null, setItem() {} }, { createElement: () => ({ getContext: () => null, style: {} }) }, { location: { search: '' } });
}

const ID = 'bike21_trail';
let game, steve;
beforeAll(async () => {
    game = await load();
    steve = game.CHARACTERS.find(c => c.id === 'steve');
});

// The speed a minute of full pushing reaches on a slope
function settle(pedals, grade) {
    let v = 0;
    for (let t = 0; t < 60; t += 1 / 60) v = Math.max(0, v + (pedals.drive(v) - 9.81 * grade - 0.002 * v * v) / 60);
    return v;
}

describe('the drive', () => {
    test('it holds about 60 km/h on the flat, climbs a pass road and a steep meadow, and has nothing to add past its gears', () => {
        const pedals = game.Pedals.of(ID);
        expect(settle(pedals, 0) * 3.6).toBeGreaterThan(55);
        expect(settle(pedals, 0) * 3.6).toBeLessThan(66);
        expect(settle(pedals, 0.1) * 3.6).toBeGreaterThan(45);
        expect(settle(pedals, 0.4)).toBeGreaterThan(4);
        expect(pedals.drive(pedals.kind.spunOutMs + 1)).toBe(0);
        expect(game.Pedals.of('bike08_xsr900')).toBeNull();
    });
});

describe('off the road', () => {
    test('no speed on grass and no slope under 68 degrees ends the ride, and a landing may be three times as hard', () => {
        const v = new game.Vehicle(new THREE.Scene(), null, steve, ID, { model: false }), other = new game.Vehicle(new THREE.Scene(), null, steve, 'bike08_xsr900', { model: false });
        const world = v.pedals.world(game.WorldPhysics);
        expect(world.offroad.top.landCrashSpeed).toBeGreaterThan(v.maxSpeed * 2);
        expect(Math.atan(world.offroad.top.landSteepSlope) * 180 / Math.PI).toBeGreaterThan(68);
        expect(world.landHold).toBeGreaterThan(0);
        expect(v.airHardMs()).toBeGreaterThan(other.airHardMs() * 3);
        expect(v.pedals.air().roughTailDeg).toBeGreaterThan(game.Vehicle.AIR.roughTailDeg);
        // Every other bike's world stays as it was
        expect(other.pedals).toBeNull();
        expect(game.WorldPhysics.landHold).toBeUndefined();
    });
});

// The bicycle on a flat plane, held on the land or on the road
function rideOn(land, speed) {
    const v = new game.Vehicle(new THREE.Scene(), null, steve, ID, { model: false });
    v.environment = { physics: game.WorldPhysics, route: { unitCount: 0, fromUnits: u => u, project: () => ({ index: -1 }), sample: () => ({ grade: 0, flags: {} }) } };
    v.leanDare = 1;
    v.speed = speed;
    v.surfaceAt = () => 0;
    v.position.y = 0;
    return (steer, throttle, brake, squat = 0) => {
        v.runoff = land ? { drag: 0.35, grip: 0.9, floorSpeed: 6 } : null;
        v.squatInput = squat;
        v.update(1 / 60, steer, throttle, brake, 0);
        v.worldContact(1 / 60);
        return v;
    };
}

describe('skids and hops', () => {
    test.each([[true, 30], [false, 15]])('pedalling never steps the rear out, and a braked turn swings it (land %s)', (land, least) => {
        const push = rideOn(land, 13);
        for (let i = 0; i < 120; i++) expect(push(1, 1, 0).slideAngle).toBe(0);
        const brake = rideOn(land, 13);
        let most = 0, v;
        for (let i = 0; i < 60; i++) most = Math.max(most, (v = brake(1, 0, 1)).slideAngle);
        expect(most * 180 / Math.PI).toBeGreaterThan(least);
        expect(most * 180 / Math.PI).toBeLessThan(60);
        for (let i = 0; i < 90; i++) v = brake(0, 0, 0);
        expect(Math.abs(v.slideAngle)).toBeLessThan(0.02);
        expect(v.crashed).toBe(false);
    });

    test('a locked wheel takes longer to stop than one that turns', () => {
        const S = game.Pedals.KINDS.trail.skid, stop = (brake) => {
            const step = rideOn(true, 13);
            let v = step(0, 0, brake), n = 1;
            while (v.speed > 2 && n < 600) { v = step(0, 0, brake); n++; }
            return n * brake;
        };
        expect(stop(1)).toBeGreaterThan(stop(S.from) * 1.3);
    });

    test('the longer the squat the higher the hop, leaned over or not, and a tap is none', () => {
        const hop = (steps, steer = 0) => {
            const step = rideOn(false, 10);
            let top = 0, v;
            for (let i = 0; i < 150; i++) { v = step(steer, 0, 0, i >= 30 && i < 30 + steps ? 1 : 0); top = Math.max(top, v.position.y); }
            expect([v.crashed, v.isJumping]).toEqual([false, false]);
            return top;
        };
        expect(hop(1)).toBe(0);
        expect(hop(10)).toBeGreaterThan(0.2);
        expect(hop(40)).toBeGreaterThan(hop(10) + 0.3);
        expect(hop(40)).toBeLessThan(1);
        expect(hop(40, 1)).toBeCloseTo(hop(40), 1);
    });
});

describe('the whip', () => {
    // The widest the rear hung out over a flight that leaves the ground at `up` m/s, and what was left of it as the
    // wheels touched (deg)
    const flight = (steer, up) => {
        const step = rideOn(false, 10);
        let most = 0, land = null, v, last = 0;
        for (let i = 0; i < 160; i++) {
            if (i === 30) v.hop(up, 0);
            v = step(i >= 30 ? steer : 0, 0, 0);
            if (Math.abs(v.whipAngle) > Math.abs(most)) most = v.whipAngle;
            if (last && !v.isJumping) land = v.whipAngle;
            last = v.isJumping;
        }
        expect(v.crashed).toBe(false);
        expect(v.whipAngle).toBe(0);
        return { most: most * 180 / Math.PI, land: land * 180 / Math.PI };
    };
    test('steered in the air of a big jump the rear is flicked out to that side, and is home again as the wheels touch', () => {
        const left = flight(1, 6), right = flight(-1, 6);
        expect(left.most).toBeGreaterThan(30);
        expect(right.most).toBeCloseTo(-left.most, 3);
        expect(Math.abs(left.land)).toBeLessThan(8);
    });
    test('none with the steering let go, in a little skip or in the highest hop of all, and a smaller one in a middling jump', () => {
        expect(flight(0, 6).most).toBe(0);
        expect(flight(1, 2.5).most).toBe(0);
        expect(flight(1, game.Pedals.KINDS.trail.hop.mostMs).most).toBe(0);
        const some = flight(1, 4.7).most;
        expect(some).toBeGreaterThan(0);
        expect(some).toBeLessThan(flight(1, 6).most * 0.8);
    });
});

describe('the body on it', () => {
    test('is the cyclist, with every limb its own length, the feet on the pedals all the way round', async () => {
        await game.Pedals.load();
        await game.BikeModels.preload([ID]);
        const v = new game.Vehicle(new THREE.Scene(), null, steve, ID);
        expect(v.modelled).toBe(true);
        const J = v.figure, rest = game.Pedals.rest(), B = v.pedals.kind;
        for (const side of [-1, 1]) for (const [a, b] of [['hip', 'knee'], ['knee', 'ankle'], ['shoulder', 'elbow'], ['elbow', 'wrist']]) {
            expect(J[a][side].distanceTo(J[b][side])).toBeCloseTo(rest[a][side].distanceTo(rest[b][side]), 3);
        }
        const bodies = [];
        v.rider.traverse(o => { if (o.isSkinnedMesh) bodies.push(o); else if (o.isMesh && o.parent.name !== 'rider_helmet' && !o.visible) expect(o.layers.mask).toBe(0); });
        expect(bodies).toHaveLength(2);
        v.speed = 6;
        v.currentThrottleInput = 1;
        for (let i = 0; i < 90; i++) {
            v.pedals.step(v, 1 / 60);
            for (const side of [-1, 1]) {
                const from = v.legs[side].end.clone().add(v.riderBasePos).sub(new THREE.Vector3(0, B.crank[1], B.crank[2]));
                // (the shoe's sole is turned with the pedal: the ankle is the arm and the shoe away from the crank)
                const sole = new THREE.Vector3(0, B.sole[1], B.sole[2]).applyQuaternion(v.pedals.spins[side]);
                expect(from.add(sole).setX(0).length()).toBeCloseTo(B.arm, 4);
            }
        }
        expect(v.pedals.pushing).toBe(true);
        v.currentThrottleInput = 0;
        v.pedals.step(v, 1 / 60);
        expect(v.pedals.free).toBe(6);
    });
});

describe('the garage', () => {
    test('it is open from the start, and the other bikes still open one by one', () => {
        const tours = Object.create(game.TourSystem.prototype);
        tours.bikeUnlocks = {};
        expect(tours.openBikes('steve')).toEqual(['bike08_xsr900', ID]);
        tours.bikeUnlocks = { steve: 2 };
        expect(tours.openBikes('steve')).toEqual(['bike08_xsr900', ID, 'bike17_minimoto']);
        tours.bikeUnlocks = { steve: 3 };
        expect(tours.openBikes('steve')).toEqual(steve.bikes);
        tours.bikeUnlocks = { lucy: 2 };
        expect(tours.openBikes('lucy')).toHaveLength(2);
    });
});
