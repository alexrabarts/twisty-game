// The Blender-made traffic cars (js/carmodels.js, assets/cars, built by
// tools/blender/car_*.py): the committed files fit their budgets, and swapping
// a car's procedural model for the modelled one keeps the wheels on their
// hubs, the car's footprint, its colours and the parts Car.update drives. It
// draws no random number, and a file that fails leaves the procedural car.
// Real modules on real three.js; fetch reads the files from disk.
import { readFileSync, statSync } from 'node:fs';
import { Blob } from 'node:buffer';
import { TextDecoder } from 'node:util';
import { jest } from '@jest/globals';
import { canvasStub, loadScript, realThree } from '../helpers/load-game.js';

const root = new URL('../../', import.meta.url);
const BUDGET = { car: 5000, file: 150 * 1024, total: 1024 * 1024 };
// The coach is three cars long: its own budget, its far file within the car's
const COACH_BUDGET = { drawn: 9600, file: 220 * 1024, far: 700, farFile: 40 * 1024 };
// The camper is a car and a half long, with its cab and body seen through the glass
const CAMPER_BUDGET = { drawn: 9000, file: 240 * 1024, far: 1250, farFile: 44 * 1024 };
// The cars of known shapes (tools/blender/car_shapes.py) come in files of their own, fetched after the first five
// (CarModels.LATER): each with its far level, their own budget each and together
// (2026-12-31, the owner: "give the car models another iteration. the 997 looks a bit blobby": the near level, within 45 m,
// got a finer surface and real wheels; the coupe the player can drive is the finest)
const SHAPE_BUDGET = { drawn: 16000, far: 3400, file: 330 * 1024, total: 5 * 1024 * 1024 };
const FINE_BUDGET = { drawn: 20000, far: 3400, file: 376 * 1024 };
const OWN_BUDGET = { coach: COACH_BUDGET, camper: CAMPER_BUDGET, flatsix: FINE_BUDGET };
const HATCH = 0x8b0000;
const VAN = 0xf5f5f5;
const INDICATORS = ['leftFrontIndicator', 'rightFrontIndicator', 'leftRearIndicator', 'rightRearIndicator'];
// Car.checkCollision: a ball of this radius about the car's origin
const REACH = 2.2;

function load({ failing = [], held = false, models = true } = {}) {
    const THREE = realThree();
    const source = ['sceneassets.js', ...(models ? ['carmodels.js'] : []), 'world/route.js', 'world/legroute.js', 'traffic.js'].map(loadScript).join('\n;\n');
    const log = [];
    const sink = { log() {}, warn: (...a) => log.push(a.join(' ')), error: (...a) => log.push(a.join(' ')) };
    let release;
    const gate = held ? new Promise(done => { release = done; }) : Promise.resolve();
    const fetch = async url => {
        await gate;
        if (failing.some(part => url.includes(part))) return { ok: false, status: 404 };
        const bytes = readFileSync(new URL(url, root));
        return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
    };
    const factory = new Function(
        'THREE', 'document', 'localStorage', 'console', 'fetch', 'Blob', 'TextDecoder', 'performance',
        `${source}\nreturn { SceneAssets, CarModels: typeof CarModels === 'undefined' ? null : CarModels, Car, Traffic, LegRoute };`
    );
    const game = factory(THREE, canvasStub(), { getItem: () => null, setItem() {} }, sink, fetch, Blob, TextDecoder, performance);
    return { THREE, log, release, ...game };
}

// A straight, level road for Car.update to drive along
function road(length = 40) {
    const roadPath = Array.from({ length }, (unused, i) => ({ x: 0, y: 0, z: i * 20, heading: 0 }));
    return { roadPath, startSegment: 0, endSegment: length - 20 };
}

function drive(game, color, environment = null) {
    if (environment && !environment.route) environment.route = new game.LegRoute(environment);
    return new game.Car(new game.THREE.Scene(), environment, { direction: -1, speed: 20, startSegment: 10, lane: 'right', color });
}

function measure(game, car) {
    const { THREE } = game;
    car.carGroup.position.set(0, 0, 0);
    car.carGroup.rotation.set(0, 0, 0);
    car.carGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(car.carGroup);
    const tyre = new THREE.Box3().setFromObject(car.wheels[0]);
    return { box, size: box.getSize(new THREE.Vector3()), tyre: tyre.getSize(new THREE.Vector3()).y / 2, hubs: car.wheels.map(wheel => wheel.position.toArray()) };
}

function triangles(object) {
    let count = 0;
    object.traverse(o => {
        if (o.isMesh) count += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    });
    return count;
}

const settle = () => new Promise(done => setTimeout(done, 0));

// The far side's pane seen from inside through the near one is an opaque wall in the cabin's colour, matt; the near pane
// stays see-through (js/carmodels.js seeThrough)
function expectSolidFromInside(material) {
    const shader = { fragmentShader: '#include <color_fragment>\n#include <metalnessmap_fragment>\n#include <opaque_fragment>' };
    material.onBeforeCompile(shader);
    expect(shader.fragmentShader).toContain('if ( paneInside ) diffuseColor.rgb');
    expect(shader.fragmentShader).toContain('diffuseColor.a = paneInside ? 1.000 :');
    expect(shader.fragmentShader).toContain('metalnessFactor = 0.0');
}

describe('the car files', () => {
    const game = load();
    const files = Object.values(game.CarModels.CARS);
    const fars = Object.values(game.CarModels.LAYOUT).flatMap(layout => (layout.far ? [layout.far] : []));

    test('each file and all of them together fit the download budget', () => {
        const size = file => statSync(new URL(file, root)).size;
        Object.entries(game.CarModels.CARS).forEach(([kind, file]) => expect(size(file)).toBeLessThanOrEqual(OWN_BUDGET[kind] ? OWN_BUDGET[kind].file : game.CarModels.LATER.has(kind) ? SHAPE_BUDGET.file : BUDGET.file));
        Object.entries(game.CarModels.LAYOUT).forEach(([kind, layout]) => { if (layout.far) expect(size(layout.far)).toBeLessThanOrEqual(OWN_BUDGET[kind].farFile); });
        const { CARS, LATER } = game.CarModels, sum = list => list.map(size).reduce((a, b) => a + b, 0);
        expect(sum([...Object.keys(CARS).filter(kind => !LATER.has(kind)).map(kind => CARS[kind]), ...fars])).toBeLessThanOrEqual(BUDGET.total);
        expect(sum([...LATER].map(kind => CARS[kind]))).toBeLessThanOrEqual(SHAPE_BUDGET.total);
    });

    test('the reader takes their byte normals, vertex colours and the wheel\'s hub', async () => {
        for (const [kind, file] of Object.entries(game.CarModels.CARS)) {
            const layout = game.CarModels.LAYOUT[kind];
            const model = await game.SceneAssets.loadModel(file);
            ['body', 'wheel', 'headlights', 'taillights', 'indicator_fl', 'indicator_fr', 'indicator_rl', 'indicator_rr'].forEach(name => {
                expect(model.meshes.has(name)).toBe(true);
            });
            expect(model.places.get('wheel').toArray()).toEqual([expect.closeTo(layout.track, 5), expect.closeTo(layout.tyre, 5), expect.closeTo(layout.axles[0], 5)]);
            const names = new Set();
            for (const primitives of model.meshes.values()) {
                for (const { geometry, material } of primitives) {
                    names.add(material.name);
                    const normal = geometry.attributes.normal;
                    expect(normal.array).toBeInstanceOf(Int8Array);
                    expect(normal.normalized).toBe(true);
                    const length = Math.hypot(normal.getX(0), normal.getY(0), normal.getZ(0));
                    expect(length).toBeGreaterThan(0.97);
                    expect(length).toBeLessThan(1.03);
                    expect(geometry.attributes.color.array).toBeInstanceOf(Uint8Array);
                    expect(material.vertexColors).toBe(true);
                }
            }
            ['paint', 'glass', 'headlight', 'taillight', 'indicator', 'rubber'].forEach(name => expect(names.has(name)).toBe(true));
        }
    });

    test('a car as drawn, with its four wheels, is within the triangle budget', async () => {
        await game.CarModels.preload();
        for (const color of [HATCH, VAN]) {
            const car = drive(game, color);
            expect(car.modelled).toBe(true);
            const [near, far] = car.carGroup.getObjectByName('carLevels').levels.map(level => level.object);
            const meshes = object => { let count = 0; object.traverse(o => { if (o.isMesh) count++; }); return count; };
            expect(triangles(near)).toBeLessThanOrEqual(BUDGET.car);
            expect(meshes(near)).toBeLessThan(40);
            // Past MERGED_M the same car is a few merged parts of the same size, on the materials the car drives
            expect(meshes(far)).toBeLessThanOrEqual(9);
            expect(triangles(far)).toBeLessThanOrEqual(BUDGET.car);
            car.carGroup.updateMatrixWorld(true);
            const box = object => new game.THREE.Box3().setFromObject(object);
            for (const end of ['min', 'max']) for (const axis of ['x', 'y', 'z']) expect(box(far)[end][axis]).toBeCloseTo(box(near)[end][axis], 3);
            const worn = new Set();
            far.traverse(o => { if (o.isMesh) worn.add(o.material); });
            for (const field of ['body', ...INDICATORS]) expect(worn.has(car[field].material)).toBe(true);
        }
    });
});

describe('which body a car gets', () => {
    const game = load();

    test('its colour decides, and the traffic\'s palette holds both kinds', () => {
        const traffic = Object.create(game.Traffic.prototype);
        const spy = jest.spyOn(Math, 'random');
        const kinds = {};
        for (let i = 0; i < 12; i++) {
            spy.mockReturnValueOnce((i + 0.5) / 12);
            const color = traffic.getRandomCarColor();
            kinds[game.CarModels.kind({ color })] = (kinds[game.CarModels.kind({ color })] || 0) + 1;
        }
        spy.mockRestore();
        expect(kinds).toEqual({ hatchback: 8, van: 4 });
        expect(game.CarModels.kind({ color: VAN })).toBe('van');
        expect(game.CarModels.kind({ color: HATCH })).toBe('hatchback');
    });

    test('building a car draws the same random numbers with the models as without', async () => {
        await game.CarModels.preload();
        const plain = load({ models: false });
        const count = (from, color) => {
            const spy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
            drive(from, color);
            const calls = spy.mock.calls.length;
            spy.mockRestore();
            return calls;
        };
        // three draws an id for each object it makes; the swap's objects take theirs elsewhere
        for (const color of [HATCH, VAN]) {
            expect(count(game, color)).toBe(count(plain, color));
            expect(drive(game, color).modelled).toBe(true);
        }
        // Two-tone or not, the roll is Car's own
        const spy = jest.spyOn(Math, 'random').mockReturnValue(0.1);
        const car = drive(game, HATCH);
        spy.mockRestore();
        expect(car.roofColor).toBe(0x1a1a1a);
        const roofs = [];
        car.carGroup.traverse(o => { if (o.isMesh && o.material.name === 'paint_roof') roofs.push(o.material.color.getHex()); });
        expect(roofs).toContain(0x1a1a1a);
    });
});

describe.each([['hatchback', HATCH], ['van', VAN]])('swapping the model of a %s', (kind, color) => {
    const game = load({ held: true });
    const car = drive(game, color, road());
    const procedural = measure(game, car);
    const before = { children: car.carGroup.children.length, body: car.body, paint: car.body.material, wheels: car.wheels.slice() };
    let modelled;

    beforeAll(async () => {
        game.release();
        await game.CarModels.preload();
        await settle();
        modelled = measure(game, car);
    });

    test('the procedural car stands until the file is in, then the model takes its place', () => {
        expect(before.children).toBeGreaterThan(25);
        expect(car.modelled).toBe(true);
        expect(car.kind).toBe(kind);
        expect(car.body).not.toBe(before.body);
        expect(before.body.parent).toBeNull();
        before.wheels.forEach(wheel => expect(wheel.parent).toBeNull());
        const [levels] = car.carGroup.children;
        expect(car.carGroup.children.length).toBe(1);
        expect(levels.levels.map(level => level.distance)).toEqual([0, game.CarModels.MERGED_M]);
        // (the body with its lamps, and the four wheels)
        expect(levels.levels[0].object.children.length).toBe(5);
        expect(game.log).toEqual([]);
    });

    test('its wheels are on the hubs and the tyres are the size Car spins them for', () => {
        expect(modelled.hubs).toEqual(procedural.hubs);
        expect(modelled.tyre).toBeCloseTo(0.32, 2);
        expect(procedural.tyre).toBeCloseTo(0.32, 2);
        // Tyres on the road: Car lifts its origin by the wheel radius
        expect(modelled.box.min.y).toBeCloseTo(-0.32, 2);
    });

    test('its footprint is the procedural car\'s, inside what the collision reaches', () => {
        expect(Math.abs(modelled.size.z - procedural.size.z)).toBeLessThan(0.15);
        expect(Math.abs(modelled.size.x - procedural.size.x)).toBeLessThan(0.2);
        expect(Math.abs(modelled.box.max.z - procedural.box.max.z)).toBeLessThan(0.1);
        expect(Math.abs(modelled.box.min.z - procedural.box.min.z)).toBeLessThan(0.1);
        expect(modelled.box.max.z).toBeLessThan(REACH);
        expect(-modelled.box.min.z).toBeLessThan(REACH);
        expect(modelled.box.max.x).toBeLessThan(1.1);
        expect(modelled.box.min.x).toBeCloseTo(-modelled.box.max.x, 2);
    });

    test('it wears the car\'s paint, on the material the collision flash writes to', () => {
        expect(car.body.material).toBe(before.paint);
        expect(car.body.material.color.getHex()).toBe(color);
        car.carGroup.traverse(o => {
            if (!o.isMesh) return;
            expect(o.geometry.attributes.color).toBeTruthy();
            expect(o.material.vertexColors).toBe(true);
            // (a see-through pane casts none: its people would sit in the dark)
            expect(o.castShadow).toBe(!o.material.transparent);
        });
        // A collision leaves the paint alone: the car has no red flash
        expect(car.onCollision).toBeUndefined();
        expect(car.body.material.color.getHex()).toBe(color);
    });

    test('update still spins the wheels, blinks the indicators and lights the brakes', () => {
        const lamps = INDICATORS.map(name => car[name]);
        lamps.forEach(lamp => {
            expect(lamp.isMesh).toBe(true);
            expect(lamp.material.emissiveIntensity).toBe(0);
        });
        expect(new Set(lamps.map(lamp => lamp.material)).size).toBe(4);
        // Left is +x, as on the procedural car
        expect(car.leftFrontIndicator.getWorldPosition(new game.THREE.Vector3()).x).toBeGreaterThan(0.5);
        expect(car.rightRearIndicator.getWorldPosition(new game.THREE.Vector3()).x).toBeLessThan(-0.3);
        expect(car.leftFrontIndicator.getWorldPosition(new game.THREE.Vector3()).z).toBeGreaterThan(1.5);
        expect(car.rightRearIndicator.getWorldPosition(new game.THREE.Vector3()).z).toBeLessThan(-1.5);

        car.update(1 / 60);
        const spin = car.wheels[0].rotation.x;
        expect(spin).not.toBe(0);
        car.wheels.forEach(wheel => expect(wheel.rotation.x).toBe(spin));

        car.inDetour = true;
        car.detourSide = 'left';
        car.indicatorTimer = 0;
        car.update(1 / 60);
        expect(car.leftFrontIndicator.material.emissive.getHex()).toBe(0xff8800);
        expect(car.leftFrontIndicator.material.emissiveIntensity).toBe(0.6);
        expect(car.rightFrontIndicator.material.emissiveIntensity).toBe(0);
        car.inDetour = false;
        car.detourSide = null;

        car.lampSpeed = car.currentSpeed + 2;
        car.update(1 / 60);
        // The red lamps at the back, near and far, and not the amber ones; they go off again a moment after
        const red = [];
        car.carGroup.traverse(o => { if (o.isMesh && o.material.name === 'taillight') red.push(o.material); });
        expect(red.length).toBeGreaterThan(1);
        expect(new Set(red)).toEqual(new Set([car.brakeLamp]));
        expect(car.brakeLamp.emissiveIntensity).toBe(game.Car.BRAKE_ON);
        expect(car.rightRearIndicator.material.emissiveIntensity).toBe(0);
        for (let i = 0; i < 30; i++) car.update(1 / 60);
        expect(car.brakeLamp.emissiveIntensity).toBe(game.Car.BRAKE_OFF);
        // (another car's stay as they are)
        const other = drive(game, HATCH);
        game.CarModels.dress(other);
        expect(other.brakeLamp).not.toBe(car.brakeLamp);
    });

    test('its lamps are lit as the procedural car\'s were', () => {
        const glow = {};
        car.carGroup.traverse(o => { if (o.isMesh && o.material.emissive.getHex() !== 0 && o.material.emissiveIntensity > 0) glow[o.material.name] = [o.material.emissive.getHex(), o.material.emissiveIntensity]; });
        expect(glow).toEqual({ headlight: [0xffffee, 0.8], taillight: [0xff0000, 0.3] });
    });

    test('its headlamps come on with the rider\'s headlight, as a uniform only, and go off again', () => {
        const lamps = [];
        car.carGroup.traverse(o => { if (o.isMesh && o.material.name === 'headlight') lamps.push(o.material); });
        expect(lamps.length).toBeGreaterThan(0);
        const versions = lamps.map(m => m.version);
        // The rider's threshold: any headlight strength over 0 (rain in a world, or the dark)
        expect(game.Traffic.headlightsOn(0)).toBe(false);
        expect(game.Traffic.headlightsOn(0.5)).toBe(true);
        car.setHeadlights(game.Traffic.headlightsOn(0.5));
        lamps.forEach(m => expect(m.emissiveIntensity).toBe(game.Car.LAMP_ON));
        // No material is marked for a new program: the switch costs no shader compile when the rain arrives
        expect(lamps.map(m => m.version)).toEqual(versions);
        car.setHeadlights(false);
        lamps.forEach(m => expect(m.emissiveIntensity).toBe(game.Car.LAMP_DAY));
    });

    test('removing it frees the model without spoiling the next car', () => {
        const scene = car.carGroup.parent;
        car.remove();
        expect(car.carGroup.parent).toBeNull();
        expect(scene.children).toEqual([]);
        const next = drive(game, color);
        expect(next.modelled).toBe(true);
        expect(next.body.geometry.attributes.position.count).toBeGreaterThan(0);
    });
});

// Counts the near level only where a part has a far one (THREE.LOD): that is what the game draws close by
function nearTriangles(object) {
    let count = 0;
    const walk = o => {
        if (o.isLOD) return walk(o.levels[0].object);
        if (o.isMesh) count += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
        o.children.forEach(walk);
    };
    walk(object);
    return count;
}

describe('the sports car', () => {
    const game = load();
    const RED = 0xb3121c;
    let car, procedural;

    beforeAll(async () => {
        await game.CarModels.preload();
        const plain = load({ models: false });
        procedural = measure(plain, drive(plain, RED));
        car = drive(game, RED, road());
        car.style = 'sports';
        expect(game.CarModels.dress(car)).toBe(true);
    });

    test('a car that names it gets it, and the colour alone never does', () => {
        expect(car.kind).toBe('sports');
        expect(car.modelled).toBe(true);
        expect(game.CarModels.kind({ color: RED })).toBe('hatchback');
        expect(game.CarModels.LAYOUT.sports).toMatchObject({ length: 4.37, width: 1.91, height: 1.25, tyre: 0.32, track: 0.76, axles: [1.35, -1.35] });
        expect(game.CarModels.PAINTS.sports.length).toBeGreaterThan(3);
    });

    test('near and far it is within the triangle budget, and the far level is a real saving', () => {
        expect(nearTriangles(car.carGroup)).toBeLessThanOrEqual(BUDGET.car);
        let far = 0;
        const [near, merged] = car.carGroup.getObjectByName('carLevels').levels.map(level => level.object);
        near.traverse(o => {
            if (o.isLOD) {
                expect(o.levels.map(l => l.distance)).toEqual([0, game.CarModels.FAR_M]);
                o.levels[1].object.traverse(m => { if (m.isMesh) far += m.geometry.index.count / 3; });
            }
        });
        // Five LODs: the body and the four wheels
        let lods = 0;
        near.traverse(o => { if (o.isLOD) lods++; });
        expect(lods).toBe(5);
        // and past MERGED_M the far parts as one (with the lamps, which have no far level of their own)
        expect(triangles(merged)).toBeLessThan(nearTriangles(car.carGroup) / 2);
        expect(far).toBeGreaterThan(0);
        expect(far).toBeLessThan(nearTriangles(car.carGroup) / 2);
    });

    test('its wheels are on the hubs, its tyres the size Car spins, its length and height its own', () => {
        const modelled = measure(game, car);
        expect(modelled.hubs).toEqual(procedural.hubs);
        expect(modelled.tyre).toBeCloseTo(0.32, 2);
        expect(modelled.box.min.y).toBeCloseTo(-0.32, 2);
        expect(modelled.box.max.z).toBeLessThan(REACH);
        expect(-modelled.box.min.z).toBeLessThan(REACH);
        expect(modelled.size.z).toBeGreaterThan(4.3);
        expect(modelled.box.max.x).toBeLessThan(1.1);
        expect(modelled.box.min.x).toBeCloseTo(-modelled.box.max.x, 2);
        // Low: the roof at 1.25 m over the road, a quarter metre under the hatchback's
        expect(modelled.box.max.y + 0.32).toBeCloseTo(1.25 + 0.025, 1);
    });

    test('its glass is see-through over a cabin, writes no depth and casts no shadow', () => {
        const glass = [], cabin = new Set();
        car.carGroup.traverse(o => {
            if (!o.isMesh) return;
            if (o.material.name === 'glass') glass.push(o);
            cabin.add(o.material.name);
        });
        expect(glass.length).toBe(1);
        const [pane] = glass;
        expect(pane.material.transparent).toBe(true);
        expect(pane.material.opacity).toBeGreaterThan(0.3);
        expect(pane.material.opacity).toBeLessThan(0.8);
        expect(pane.material.depthWrite).toBe(false);
        expect(pane.material.side).toBe(game.THREE.DoubleSide);
        expectSolidFromInside(pane.material);
        expect(pane.castShadow).toBe(false);
        ['seat', 'dash', 'interior', 'caliper', 'disc', 'glass_far'].forEach(name => expect(cabin.has(name)).toBe(true));
        // The hatchback's glass is see-through too: its people are seen in it (js/people.js)
        const hatch = drive(game, HATCH);
        hatch.carGroup.traverse(o => { if (o.isMesh && o.material.name === 'glass') expect(o.material.transparent).toBe(true); });
    });

    test('update spins its wheels and blinks its indicators as on any car', () => {
        const local = lamp => car.carGroup.worldToLocal(lamp.getWorldPosition(new game.THREE.Vector3()));
        expect(local(car.leftFrontIndicator).x).toBeGreaterThan(0.5);
        expect(local(car.leftFrontIndicator).z).toBeGreaterThan(1.5);
        expect(local(car.rightRearIndicator).z).toBeLessThan(-1.5);
        car.update(1 / 60);
        const spin = car.wheels[0].rotation.x;
        expect(spin).not.toBe(0);
        car.wheels.forEach(wheel => expect(wheel.rotation.x).toBe(spin));
        car.lampSpeed = car.currentSpeed + 2;
        car.update(1 / 60);
        expect(car.brakeLamp.emissiveIntensity).toBe(game.Car.BRAKE_ON);
    });
});

describe('the cars of known shapes', () => {
    const game = load();
    beforeAll(async () => { await game.CarModels.everyFile(); });

    test.each([...game.CarModels.LATER])('%s: its size, its wheels on its own axles, its glass and its far level', (style) => {
        const layout = game.CarModels.LAYOUT[style], car = drive(game, 0x9a1219, road());
        car.style = style;
        expect(game.CarModels.dress(car)).toBe(true);
        expect(car.kind).toBe(style);
        expect(nearTriangles(car.carGroup)).toBeLessThanOrEqual((OWN_BUDGET[style] || SHAPE_BUDGET).drawn);
        const [near, merged] = car.carGroup.getObjectByName('carLevels').levels.map(level => level.object);
        expect(triangles(merged)).toBeLessThanOrEqual(SHAPE_BUDGET.far);
        const seen = measure(game, car);
        expect(seen.hubs).toEqual(layout.axles.flatMap(z => [1, -1].map(side => [side * (z < 0 && layout.trackRear || layout.track), expect.closeTo(layout.tyre - 0.32, 5), z])));
        expect(seen.tyre).toBeCloseTo(layout.tyre, 2);
        expect(seen.box.min.y).toBeCloseTo(-0.32, 1);
        expect(Math.abs(seen.size.z - layout.length)).toBeLessThan(0.1);
        expect(Math.abs(seen.box.max.y + 0.32 - layout.height)).toBeLessThan(0.12);
        // (its mirrors stand out past its body, one each side)
        expect(seen.size.x).toBeGreaterThan(layout.width);
        expect(seen.size.x).toBeLessThan(layout.width + 0.35);
        const names = new Set(), panes = [];
        near.traverse(o => { if (o.isMesh) { names.add(o.material.name); if (o.material.name === 'glass') panes.push(o.material); } });
        // (its paint is the car's own material)
        ['glass', 'headlight', 'taillight', 'indicator', 'rubber'].forEach(name => expect(names.has(name)).toBe(true));
        // A closed car's far pane is dark from inside; through an open one's windscreen there is only the road
        for (const pane of panes) {
            expect(pane.transparent).toBe(true);
            expect(String(pane.onBeforeCompile).includes('paneInside')).toBe(!layout.open);
        }
        car.update(1 / 60);
        expect(car.wheels[0].rotation.x).not.toBe(0);
    });

    test('a file two cars ask for is fetched once', () => {
        const [style] = game.CarModels.LATER;
        expect(game.CarModels.CARS[style]).toMatch(new RegExp(`${style}\\.glb$`));
        expect(game.CarModels.everyFile()).toBe(game.CarModels.everyFile());
    });
});

describe('when the files are already in', () => {
    const game = load();

    beforeAll(() => game.CarModels.preload());

    test('a new car is modelled as it is built', () => {
        expect(drive(game, HATCH).modelled).toBe(true);
        expect(game.CarModels.dress(drive(game, VAN))).toBe(true);
    });

    test('two cars of one kind share geometry and keep their own paint', () => {
        const a = drive(game, HATCH);
        const b = drive(game, 0x1a1a1a);
        expect(a.body.geometry).toBe(b.body.geometry);
        expect(a.body.material).not.toBe(b.body.material);
        expect(a.body.material.color.getHex()).toBe(HATCH);
        expect(b.body.material.color.getHex()).toBe(0x1a1a1a);
        expect(a.leftRearIndicator.material).not.toBe(b.leftRearIndicator.material);
    });
});

describe('a car that is on the road when its file arrives', () => {
    const game = load({ held: true });
    const environment = road();
    const car = drive(game, VAN, environment);

    test('keeps its procedural model until it wraps round the leg, out of sight', async () => {
        car.update(1 / 60);
        const body = car.body;
        game.release();
        await game.CarModels.preload();
        await settle();
        expect(car.modelled).toBeFalsy();
        expect(car.body).toBe(body);
        expect(typeof car.modelWaiting).toBe('function');
        car.update(1 / 60);
        expect(car.modelled).toBeFalsy();

        // Off the start of the leg: Car hides it and puts it back at the far end
        jest.useFakeTimers();
        car.currentSegment = -1;
        car.update(1 / 60);
        expect(car.carGroup.visible).toBe(false);
        expect(car.modelled).toBe(true);
        expect(car.modelWaiting).toBeNull();
        expect(car.wheels[0].rotation.x).not.toBe(0);
        jest.advanceTimersByTime(150);
        jest.useRealTimers();
        expect(game.log).toEqual([]);
    });
});

describe('a car without its file', () => {
    const game = load({ failing: ['hatchback.glb'] });
    const car = drive(game, HATCH, road());
    const parts = car.carGroup.children.slice();

    test('keeps its procedural model, whole and working, while the other kind is modelled', async () => {
        await game.CarModels.preload();
        expect(await game.CarModels.dress(car)).toBe(false);
        expect(car.modelled).toBeFalsy();
        expect(car.carGroup.children).toEqual(parts);
        expect(game.log.some(line => line.includes('hatchback.glb') && line.includes('procedural'))).toBe(true);
        car.lampSpeed = car.currentSpeed + 2;
        car.update(1 / 60);
        expect(car.brakeLamp.emissiveIntensity).toBe(game.Car.BRAKE_ON);
        expect(car.wheels[0].rotation.x).not.toBe(0);
        // The procedural headlamps switch as the modelled ones do
        car.setHeadlights(true);
        const lamps = car.carGroup.children.filter(o => o.name === 'headlights');
        expect(lamps).toHaveLength(2);
        lamps.forEach(o => expect(o.material.emissiveIntensity).toBe(game.Car.LAMP_ON));
        expect(drive(game, VAN).modelled).toBe(true);
    });
});

describe('a car file that lacks a part', () => {
    const game = load();

    test('is refused before anything of the procedural car is removed', async () => {
        await game.CarModels.preload();
        const model = await game.SceneAssets.loadModel(game.CarModels.CARS.van);
        const lamp = model.meshes.get('indicator_rr');
        model.meshes.delete('indicator_rr');
        const car = drive(game, VAN);
        model.meshes.set('indicator_rr', lamp);
        expect(car.modelled).toBeFalsy();
        expect(car.carGroup.children.length).toBeGreaterThan(25);
        expect(car.body.parent).toBe(car.carGroup);
        expect(car.body.material.vertexColors).toBe(false);
        expect(game.log.some(line => line.includes('indicator_rr'))).toBe(true);
    });
});

describe('the coach', () => {
    const game = load();
    const layout = game.CarModels.LAYOUT.coach;
    let car;
    // The traffic asks for a coach with `style`; the colour still picks the others
    const coach = () => {
        game.Car.prototype.style = 'coach';
        try {
            return drive(game, VAN, road());
        } finally {
            delete game.Car.prototype.style;
        }
    };

    beforeAll(async () => {
        await game.CarModels.preload();
        car = coach();
    });

    test('is asked for by style, never by colour', () => {
        expect(car.modelled).toBe(true);
        expect(car.kind).toBe('coach');
        expect(game.CarModels.kind({ color: VAN })).toBe('van');
        expect(game.CarModels.kind({ color: VAN, style: 'coach' })).toBe('coach');
        expect(game.CarModels.kind({ color: VAN, style: 'tank' })).toBe('van');
    });

    test('stands on six wheels on its own axles, its tyres on the road', () => {
        car.carGroup.position.set(0, 0, 0);
        car.carGroup.rotation.set(0, 0, 0);
        car.carGroup.updateMatrixWorld(true);
        expect(car.wheels).toHaveLength(6);
        expect(car.wheelRadius).toBe(layout.tyre);
        const hubs = car.wheels.map(w => w.position.toArray());
        layout.axles.forEach(z => [1, -1].forEach(side => {
            expect(hubs).toContainEqual([expect.closeTo(side * layout.track, 5), expect.closeTo(layout.tyre - game.CarModels.HUB, 5), expect.closeTo(z, 5)]);
        }));
        const tyre = new game.THREE.Box3().setFromObject(car.wheels[0]);
        expect(tyre.getSize(new game.THREE.Vector3()).y / 2).toBeCloseTo(layout.tyre, 2);
        expect(tyre.min.y).toBeCloseTo(-game.CarModels.HUB, 2);
    });

    test('is the size its layout gives, within its triangle budget', () => {
        const near = car.carGroup.getObjectByName('carLevels').levels[0].object;
        const box = new game.THREE.Box3().setFromObject(near);
        const size = box.getSize(new game.THREE.Vector3());
        // (the mirrors stand out before the nose and beside the body)
        expect(size.z).toBeGreaterThan(layout.length - 0.05);
        expect(size.z).toBeLessThan(layout.length + 0.6);
        expect(size.x).toBeLessThan(layout.width + 0.6);
        expect(size.x).toBeGreaterThan(layout.width - 0.05);
        expect(size.y).toBeCloseTo(layout.height, 1);
        expect(box.min.y).toBeCloseTo(-game.CarModels.HUB, 2);
        expect(triangles(near)).toBeLessThanOrEqual(COACH_BUDGET.drawn);
        expect(triangles(car.carGroup.getObjectByName('carLevels').levels[1].object)).toBeLessThanOrEqual(COACH_BUDGET.far);
    });

    test('draws its far file past farM, in its own paint', () => {
        const lod = car.carGroup.getObjectByName('carLevels');
        expect(lod.levels.map(l => l.distance)).toEqual([0, layout.farM]);
        const camera = new game.THREE.PerspectiveCamera();
        car.carGroup.updateMatrixWorld(true);
        camera.position.set(0, 2, layout.farM + 20);
        camera.updateMatrixWorld(true);
        lod.update(camera);
        expect(lod.levels[0].object.visible).toBe(false);
        expect(lod.levels[1].object.visible).toBe(true);
        let painted = 0;
        lod.levels[1].object.traverse(o => { if (o.isMesh && o.material === car.body.material) painted++; });
        expect(painted).toBe(1);
        camera.position.set(0, 2, 20);
        camera.updateMatrixWorld(true);
        lod.update(camera);
        expect(lod.levels[0].object.visible).toBe(true);
    });

    test('has see-through windows that write no depth and cast no shadow', () => {
        const glass = [];
        car.carGroup.traverse(o => { if (o.isMesh && o.material.name === 'glass') glass.push(o); });
        expect(glass.length).toBeGreaterThan(0);
        glass.forEach(o => {
            expect(o.material.transparent).toBe(true);
            expect(o.material.opacity).toBeGreaterThan(0.4);
            expect(o.material.opacity).toBeLessThan(0.85);
            expect(o.material.depthWrite).toBe(false);
            expect(o.material.side).toBe(game.THREE.DoubleSide);
            expectSolidFromInside(o.material);
            expect(o.castShadow).toBe(false);
        });
        // The hatchback's glass is see-through as well: its people are seen in it (js/people.js)
        const hatch = drive(game, HATCH);
        hatch.carGroup.traverse(o => { if (o.isMesh && o.material.name === 'glass') expect(o.material.transparent).toBe(true); });
    });

    test('blinks and brakes on its own lamps, left at +x', () => {
        const at = name => car[name].getWorldPosition(new game.THREE.Vector3());
        expect(at('leftFrontIndicator').x).toBeGreaterThan(0.8);
        expect(at('rightRearIndicator').x).toBeLessThan(-0.8);
        expect(at('leftFrontIndicator').z).toBeGreaterThan(5.5);
        expect(at('rightRearIndicator').z).toBeLessThan(-5.5);
        car.lampSpeed = car.currentSpeed + 2;
        car.update(1 / 60);
        expect(car.brakeLamp.emissiveIntensity).toBe(game.Car.BRAKE_ON);
        car.wheels.forEach(wheel => expect(wheel.rotation.x).toBe(car.wheels[0].rotation.x));
    });

    test('draws the same random numbers as a car without the models', () => {
        const plain = load({ models: false });
        const count = (from) => {
            const spy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
            from.Car.prototype.style = 'coach';
            try {
                drive(from, VAN);
            } finally {
                delete from.Car.prototype.style;
            }
            const calls = spy.mock.calls.length;
            spy.mockRestore();
            return calls;
        };
        expect(count(game)).toBe(count(plain));
    });
});

describe('the camper', () => {
    const game = load();
    const layout = game.CarModels.LAYOUT.camper;
    let car;
    // The traffic asks for a camper with `style`, as for the coach
    const camper = () => {
        game.Car.prototype.style = 'camper';
        try {
            return drive(game, game.CarModels.PAINTS.camper[0], road());
        } finally {
            delete game.Car.prototype.style;
        }
    };

    beforeAll(async () => {
        await game.CarModels.preload();
        car = camper();
    });

    test('is asked for by style, never by colour', () => {
        expect(car.modelled).toBe(true);
        expect(car.kind).toBe('camper');
        expect(game.CarModels.kind({ color: 0xecece8 })).toBe('hatchback');
        expect(game.CarModels.kind({ color: VAN, style: 'camper' })).toBe('camper');
    });

    test('stands on four wheels on its own axles, its tyres on the road', () => {
        car.carGroup.position.set(0, 0, 0);
        car.carGroup.rotation.set(0, 0, 0);
        car.carGroup.updateMatrixWorld(true);
        expect(car.wheels).toHaveLength(4);
        expect(car.wheelRadius).toBe(layout.tyre);
        const hubs = car.wheels.map(w => w.position.toArray());
        layout.axles.forEach(z => [1, -1].forEach(side => {
            expect(hubs).toContainEqual([expect.closeTo(side * layout.track, 5), expect.closeTo(layout.tyre - game.CarModels.HUB, 5), expect.closeTo(z, 5)]);
        }));
        const tyre = new game.THREE.Box3().setFromObject(car.wheels[0]);
        expect(tyre.getSize(new game.THREE.Vector3()).y / 2).toBeCloseTo(layout.tyre, 2);
        expect(tyre.min.y).toBeCloseTo(-game.CarModels.HUB, 2);
    });

    test('is the size its layout gives, within its triangle budget, near and far', () => {
        const lod = car.carGroup.getObjectByName('carLevels');
        expect(lod.levels.map(l => l.distance)).toEqual([0, layout.farM]);
        for (const level of lod.levels) {
            const box = new game.THREE.Box3().setFromObject(level.object);
            const size = box.getSize(new game.THREE.Vector3());
            expect(size.z).toBeGreaterThan(layout.length - 0.1);
            expect(size.z).toBeLessThan(layout.length + 0.25);
            // (the mirrors on their arms stand out past the body)
            expect(size.x).toBeGreaterThan(layout.width - 0.05);
            expect(size.x).toBeLessThan(layout.width + 0.5);
            expect(size.y).toBeGreaterThan(layout.height - 0.1);
            expect(size.y).toBeLessThan(layout.height + 0.1);
            expect(box.min.y).toBeCloseTo(-game.CarModels.HUB, 2);
        }
        expect(triangles(lod.levels[0].object)).toBeLessThanOrEqual(CAMPER_BUDGET.drawn);
        expect(triangles(lod.levels[1].object)).toBeLessThanOrEqual(CAMPER_BUDGET.far);
        let painted = 0;
        lod.levels[1].object.traverse(o => { if (o.isMesh && o.material === car.body.material) painted++; });
        expect(painted).toBe(1);
    });

    test('wears its gloss white finish on the paint the collision flash writes to', () => {
        expect(car.body.material.roughness).toBe(layout.paint.roughness);
        expect(car.body.material.metalness).toBe(layout.paint.metalness);
    });

    test('has see-through cab glass and tinted body windows, with an inside behind them', () => {
        const near = car.carGroup.getObjectByName('carLevels').levels[0].object;
        const glass = {}, names = new Set();
        near.traverse(o => {
            if (!o.isMesh) return;
            names.add(o.material.name);
            if (o.material.transparent) (glass[o.material.name] = glass[o.material.name] || []).push(o);
        });
        expect(Object.keys(glass).sort()).toEqual(['glass', 'glass_tint']);
        Object.values(glass).flat().forEach(o => {
            expect(o.material.depthWrite).toBe(false);
            expect(o.material.side).toBe(game.THREE.DoubleSide);
            expectSolidFromInside(o.material);
            expect(o.castShadow).toBe(false);
        });
        expect(glass.glass[0].material.opacity).toBeLessThan(glass.glass_tint[0].material.opacity);
        // the cab's seats, the dashboard, the furniture, the graphic and the roof's solar panel
        ['seat', 'dash_top', 'interior', 'graphic', 'solar'].forEach(name => expect(names.has(name)).toBe(true));
        // no finish that could carry a maker's mark
        [...names].forEach(name => expect(name).not.toMatch(/logo|badge|text|brand|maker/));
        // the far level's glass is opaque
        car.carGroup.getObjectByName('carLevels').levels[1].object.traverse(o => { if (o.isMesh) expect(o.material.transparent).toBe(false); });
    });

    test('blinks and brakes on its own lamps, left at +x', () => {
        const at = name => car[name].getWorldPosition(new game.THREE.Vector3());
        expect(at('leftFrontIndicator').x).toBeGreaterThan(0.6);
        expect(at('rightRearIndicator').x).toBeLessThan(-0.6);
        expect(at('leftFrontIndicator').z).toBeGreaterThan(2.8);
        expect(at('rightRearIndicator').z).toBeLessThan(-3.2);
        car.lampSpeed = car.currentSpeed + 2;
        car.update(1 / 60);
        expect(car.brakeLamp.emissiveIntensity).toBe(game.Car.BRAKE_ON);
    });
});

// The last car of a kind in sight took the shaders of every car with it, and the next one built them again in mid-ride
describe('a car taken off the road', () => {
    test('leaves what all cars draw, and disposes what is its own', async () => {
        const game = load();
        await game.CarModels.preload();
        const car = drive(game, HATCH);
        const gone = new Set(), shared = [], own = [];
        car.carGroup.traverse(o => {
            if (!o.isMesh) return;
            for (const part of [o.geometry, o.material]) {
                part.addEventListener('dispose', () => gone.add(part));
                (part.userData.shared ? shared : own).push(part);
            }
        });
        expect(shared.some(part => part.name === 'car_far')).toBe(true);
        expect(own).toEqual(expect.arrayContaining([car.body.material, car.leftRearIndicator.material]));
        car.remove();
        expect(shared.filter(part => gone.has(part))).toEqual([]);
        expect(own.filter(part => !gone.has(part))).toEqual([]);
    });
});
