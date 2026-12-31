// The fades of the models (js/world/modelfade.js) and of the trains (js/world/railtrains.js): what one level leaves out
// the other draws, all of a thing is drawn over the whole distance, and no frame changes much of it
import { loadGame } from '../helpers/load-game.js';

const game = loadGame();
const { THREE, ModelFade, FadeLevels, RailTrains, ParkedCars } = game;
const FRAME = 1 / 60;

// Whether a pixel of noise n is drawn with a cut (Scenery.injectFade)
const drawn = (cut, n) => !(cut > 0 ? n < cut : cut < 0 && n >= 1 + cut);
const NOISE = Array.from({ length: 400 }, (_, k) => (k + 0.5) / 400);
const shareOf = cut => NOISE.filter(n => drawn(cut, n)).length / NOISE.length;
// The layers a pixel has under each of `cuts`
const layers = cuts => NOISE.map(n => cuts.filter(cut => drawn(cut, n)).length);

let clock = 0;
const frame = (dt = FRAME) => { clock += dt * 1000; ModelFade.step(dt); };
const plainNow = ModelFade.now;
// (each test starts with the clock stopped: no frame has come for a minute)
beforeEach(() => {
    clock += 60000;
    ModelFade.now = () => clock;
});
afterAll(() => { ModelFade.now = plainNow; });

describe('a cut', () => {
    test('draws its share, and the two of one change draw each pixel once', () => {
        for (let share = 0; share <= 1; share += 0.05) {
            expect(shareOf(ModelFade.cut(share))).toBeCloseTo(share, 1);
            expect(layers([ModelFade.cut(share), ModelFade.cut(1 - share, true)]).every(n => n === 1)).toBe(true);
        }
    });
});

describe('a thing shown and hidden', () => {
    const mesh = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial());

    test('changes at once where no frames are drawn', () => {
        const o = mesh();
        ModelFade.show(o, false);
        expect(o.visible).toBe(false);
        ModelFade.show(o, true);
        expect([o.visible, ModelFade.cutOf(o)]).toEqual([true, 0]);
    });

    test('goes over FADE_S with no large step, and turns round where it is', () => {
        const o = mesh();
        frame();
        let was = 1, frames = 0;
        ModelFade.show(o, false);
        for (; o.visible; frames++) {
            const share = shareOf(ModelFade.cutOf(o));
            expect(Math.abs(share - was)).toBeLessThan(0.03);
            was = share;
            frame();
        }
        expect(was).toBeLessThan(0.03);
        expect(frames * FRAME).toBeCloseTo(ModelFade.FADE_S, 1);
        ModelFade.show(o, true);
        for (let k = 0; k < 30; k++) frame();
        const half = ModelFade.cutOf(o);
        ModelFade.show(o, false);
        expect(ModelFade.cutOf(o)).toBe(half);
        ModelFade.show(o, true);
        for (let k = 0; k < 60; k++) frame();
        expect([o.visible, ModelFade.cutOf(o)]).toEqual([true, 0]);
    });

    test('a stall does not end a fade in one frame', () => {
        const o = mesh();
        frame();
        ModelFade.show(o, false);
        ModelFade.step(5);
        expect(shareOf(ModelFade.cutOf(o))).toBeGreaterThan(0.85);
    });

    test('a mesh takes the strongest cut of what it hangs in, in its view matrix alone', () => {
        const group = new THREE.Group(), o = mesh();
        group.add(o);
        ModelFade.dress(group);
        group.fadeCut = 0.25;
        o.fadeTime = -0.5;
        group.updateMatrixWorld(true);
        const world = [...o.matrixWorld.elements];
        o.modelViewMatrix.multiplyMatrices(new THREE.Matrix4(), o.matrixWorld);
        expect(o.modelViewMatrix.elements[3]).toBe(-0.5);
        expect([...o.matrixWorld.elements]).toEqual(world);
        // (a material put on since, which does not read it)
        o.material = new THREE.MeshLambertMaterial();
        o.modelViewMatrix.multiplyMatrices(new THREE.Matrix4(), o.matrixWorld);
        expect(o.modelViewMatrix.elements[3]).toBe(0);
    });

    test('an exchange draws what is in both meshes whole all the while', () => {
        const parent = new THREE.Group(), old = mesh(), fresh = mesh();
        parent.add(old, fresh);
        frame();
        ModelFade.exchange(parent, [old], [fresh]);
        for (let k = 0; k < 90 && old.parent; k++) {
            expect(layers([ModelFade.cutOf(old), ModelFade.cutOf(fresh)]).every(n => n === 1)).toBe(true);
            frame();
        }
        expect(parent.children).toEqual([fresh]);
        expect(ModelFade.cutOf(fresh)).toBe(0);
    });
});

test('the levels of a THREE.LOD change over a band, both drawn in it', () => {
    const lod = new THREE.LOD(), camera = new THREE.PerspectiveCamera();
    for (const at of [0, 45, 90]) lod.addLevel(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial()), at);
    ModelFade.lod(lod);
    let was = null;
    for (let d = 1; d < 130; d += 0.25) {
        camera.position.set(0, 0, d);
        camera.updateMatrixWorld();
        lod.update(camera);
        const cuts = lod.levels.filter(l => l.object.visible).map(l => l.object.fadeCut);
        expect(cuts.length).toBeLessThanOrEqual(2);
        expect(layers(cuts).every(n => n === 1)).toBe(true);
        const shares = lod.levels.map(l => (l.object.visible ? shareOf(l.object.fadeCut) : 0));
        if (was) shares.forEach((share, k) => expect(Math.abs(share - was[k])).toBeLessThan(0.05));
        was = shares;
    }
    expect(was).toEqual([0, 0, 1]);
});

describe('FadeLevels', () => {
    const cutsOf = crowd => { const out = []; crowd.each((thing, level, cut) => out.push([level, cut])); return out; };
    const want = (crowd, level) => { crowd.begin(); if (level !== null) crowd.want('a', level); crowd.settle(); };

    test('takes a thing from level to level with one whole picture of it all the while', () => {
        const crowd = new FadeLevels(() => {});
        want(crowd, 'far');
        expect(cutsOf(crowd)).toEqual([['far', 0]]);
        frame();
        want(crowd, 'mid');
        let turned = false;
        for (let k = 0; k < 400; k++) {
            const cuts = cutsOf(crowd);
            expect(layers(cuts.map(c => c[1])).every(n => n === 1)).toBe(true);
            // (asked for a third level in the middle of a change: it waits for the end of it)
            if (k === 20) want(crowd, 'near');
            if (cuts.some(c => c[0] === 'near')) turned = true;
            expect(cuts.length).toBeLessThanOrEqual(2);
            frame();
        }
        expect(turned).toBe(true);
        expect(cutsOf(crowd)).toEqual([['near', 0]]);
        want(crowd, null);
        for (let k = 0; k < 90; k++) frame();
        expect(crowd.things.size).toBe(0);
        expect(ModelFade.crowds.has(crowd)).toBe(false);
    });
});

describe('the trains', () => {
    const at = (d, fine = 1, whole = 1) => ({ ...RailTrains.shares(d, fine, whole, {}) });

    test('a car is drawn whole over the whole distance, by its model, its box or both, and thins out at the edge', () => {
        let was = at(0);
        expect(was).toEqual({ near: 1, far: 0 });
        for (let d = 0; d <= RailTrains.VIEW_M + 10; d += 1) {
            const { near, far } = at(d);
            if (d <= RailTrains.VIEW_M - RailTrains.EDGE_M) {
                expect(near + far).toBeCloseTo(1, 9);
                const cuts = [near > 0 && ModelFade.cut(near, true), far > 0 && ModelFade.cut(far)].filter(c => c !== false);
                expect(layers(cuts).every(n => n === 1)).toBe(true);
            }
            // (a metre is more than a train and a bike that meet close in a frame)
            expect(Math.abs(near - was.near)).toBeLessThan(0.02);
            expect(Math.abs(far - was.far)).toBeLessThan(0.02);
            was = { near, far };
        }
        expect(was).toEqual({ near: 0, far: 0 });
    });

    // A line of one car that stands still at `x`
    const line = () => {
        const car = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, kind: 'std_cab', mid: 0, tunnel: false };
        const rail = { routes: [{ id: 'r', line: 'main' }], trainsAt: () => [{ route: 'r', dir: 1, tau: 100, left: 100, cars: [car] }] };
        return { car, trains: new RailTrains(rail, new THREE.Group()) };
    };
    const cutsIn = trains => [...trains.kinds.values()].filter(e => e.count).map(e => e.mesh.instanceMatrix.array[3]);
    const model = () => new Map(Object.keys(RailTrains.KINDS).map(kind => [kind, [{ geometry: new THREE.BoxGeometry(2.9, 4, 26), material: new THREE.MeshLambertMaterial({ name: 'body' }) }]]));

    test('the models come in over the boxes when their file has loaded', () => {
        const { trains } = line();
        frame();
        trains.update(10, 50, 0);
        expect(cutsIn(trains)).toEqual([0]);
        trains.models = model();
        for (let k = 1; k < 100; k++) {
            frame();
            trains.update(10 + k * FRAME, 50, 0);
            const cuts = cutsIn(trains);
            expect(layers(cuts).every(n => n === 1)).toBe(true);
            expect(trains.drawn).toBe(1);
        }
        expect(trains.group.children.map(m => m.name)).toEqual(['rail-train-std_cab:red']);
    });

    test('and a car that goes by changes its mesh by shares', () => {
        const { car, trains } = line();
        trains.models = model();
        trains.update(10, 0, 0);
        for (car.x = 200; car.x < 330; car.x += 1) {
            trains.update(10, 0, 0);
            expect(layers(cutsIn(trains)).every(n => n === 1)).toBe(true);
        }
        expect(trains.group.children.map(m => m.name)).toEqual(['rail-train-far:std:red']);
        const plain = trains.triangles;
        car.x = RailTrains.NEAR_M;
        trains.update(10, 0, 0);
        expect(trains.group.children.length).toBe(2);
        expect(trains.triangles).toBeGreaterThan(plain);
    });
});

test('the materials of a fading mesh read the cut, a list of them each', () => {
    const list = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()];
    ParkedCars.instanced(new THREE.BoxGeometry(), list, 2, false, 'x');
    for (const material of list) expect(material.customProgramCacheKey()).toMatch(/\|fade$/);
    const copy = ModelFade.material(list[0].clone());
    expect(copy.customProgramCacheKey()).toMatch(/\|fade-object$/);
    const shader = { vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <clipping_planes_fragment>', uniforms: {} };
    copy.onBeforeCompile(shader);
    expect(shader.vertexShader).toContain('fadeWhole');
    expect(shader.fragmentShader).toContain('discard');
});

// The colours were set by drawing both levels of each in the same light and taking the mean of their pixels
// (docs/sequential-progress.md, "Every model fades"): one that changes has to be measured again
describe('the colours of the far levels', () => {
    const { RailMesh } = game;

    test('the far track has the near one\'s painted top, and its shoulders and skirts', () => {
        const { ballast, formation } = RailMesh.COLOUR, track = { positions: [], colours: [], uvs: [] };
        const out = { positions: [], colours: [] };
        const pc = { section: { ballastY: -0.2, topHalf: 1.35, trackGap: 4, sleeper: [1.9, 0.22, 0.15, 0.65] }, gauge: 'narrow', f: [0, 0], x: [0, 0], y: [0, 0], z: [0, 24], heading: [0, 0], s: [0, 24], formation: [-0.6, -0.6], n: 2 };
        RailMesh.prototype.bedFar.call({ clip: () => [-1.35, 1.35], track, top: RailMesh.prototype.top }, out, pc, 0, 1);
        const colours = new Set();
        for (let k = 0; k < out.colours.length; k += 3) colours.add(out.colours.slice(k, k + 3).join());
        expect([...colours].sort()).toEqual([ballast, formation].map(c => c.join()).sort());
        // (one strip, the tile's length along it as near by: 8 sleepers a tile)
        expect(track.positions.length).toBe(18);
        expect(Math.max(...track.uvs.filter((v, k) => k % 2))).toBeCloseTo(24 / (8 * pc.section.sleeper[3]), 6);
    });

    test('a train\'s box is as dark as the occlusion in its model leaves it', () => {
        expect(RailTrains.TONES).toEqual({ std: { body: 0.44, upper: 0.63, skirt: 0.57, roof: 0.64 }, narrow: { body: 0.38, upper: 0.42, skirt: 0.52, roof: 0.65 }, funicular: { body: 0.5, upper: 0.55, skirt: 0.5, roof: 0.93 } });
        const red = RailTrains.linear(RailTrains.LIVERIES.red.body), colours = RailTrains.box('narrow_cab', 'red').attributes.color.array;
        const has = want => { for (let k = 0; k < colours.length; k += 3) if (want.every((v, e) => Math.abs(colours[k + e] - v) < 1e-5)) return true; return false; };
        expect(has(red.map(v => v * 0.38))).toBe(true);
        expect(has(red)).toBe(false);
    });

    test('the paint of a parked car is on its body, not on its windows and tyres', () => {
        const shades = ParkedCars.untinted([1, 1, 1, 0.3, 0.31, 0.33]);
        expect(shades.slice(0, 3)).toEqual([1, 1, 1]);
        expect(shades.slice(3).every(v => v < 0)).toBe(true);
    });
});
