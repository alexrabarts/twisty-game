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
