// A graphics level made ready before it is in force (js/qualitywarm.js, Game.changeQuality): a few materials a frame, with
// the lights of the new level, the world's own scene and renderer left as they were
import { describe, expect, test } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const { QualityWarm } = new Function('THREE', `${loadScript('qualitywarm.js')}\nreturn { QualityWarm };`)(THREE);

function world(materials = 20) {
    const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(), far = new THREE.DirectionalLight(), calls = [];
    sun.castShadow = true;
    scene.add(sun, far);
    for (let i = 0; i < materials; i++) scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
    const program = { ready: false, isReady() { return this.ready; } };
    let target = 'screen';
    const note = kind => (a, b, c) => calls.push({ kind, map: renderer.shadowMap.enabled, lights: (c || a).children.filter(o => o.isLight).map(l => l.castShadow), target });
    const renderer = {
        shadowMap: { enabled: true, autoUpdate: true, needsUpdate: true }, getRenderTarget: () => target, setRenderTarget: t => { target = t; },
        compile: note('compile'), render: note('draw'), properties: { get: () => ({ currentProgram: program }) }
    };
    return { game: { scene, renderer, camera: new THREE.PerspectiveCamera(), distantLight: far, graphics: {} }, scene, sun, far, calls, program, target: () => target };
}

describe('a level made ready', () => {
    test('a few materials a frame, then the wait for the driver, then the draws, then the level', () => {
        const w = world(), children = [...w.scene.children];
        let done = 0;
        const warm = new QualityWarm(w.game, { sun: true, far: true, msaa: 4 }, () => done++, 0);
        for (let frame = 0; warm.phase === 'compile'; frame++) {
            const before = w.calls.length;
            warm.step(performance.now());
            expect(w.calls.length - before).toBeLessThanOrEqual(QualityWarm.COMPILES);
            expect(frame).toBeLessThan(200);
        }
        expect(w.calls.filter(c => c.kind === 'compile')).toHaveLength(20);
        // (the driver is not done: nothing is drawn yet)
        for (let i = 0; i < 5; i++) expect(warm.step(warm.began + 10)).toBe(false);
        expect(w.calls.some(c => c.kind === 'draw')).toBe(false);
        w.program.ready = true;
        for (let frame = 0; !done; frame++) {
            const before = w.calls.length;
            warm.step(performance.now());
            expect(w.calls.length - before).toBeLessThanOrEqual(QualityWarm.DRAWS);
            expect(frame).toBeLessThan(200);
        }
        expect(w.calls.filter(c => c.kind === 'draw')).toHaveLength(20);
        expect(done).toBe(1);
        // The world is as it was: its meshes, its lights, the renderer's target and shadow map
        expect(w.scene.children).toEqual(children);
        expect([w.sun.castShadow, w.far.castShadow]).toEqual([true, false]);
        expect(w.game.renderer.shadowMap).toEqual({ enabled: true, autoUpdate: true, needsUpdate: true });
        expect(w.target()).toBe('screen');
    });

    // (a program counts the lights that cast, also while the map is off: Low compiled for a wrong count, a 334 ms frame)
    test('without shadows the sun keeps its flag and only the map is off', () => {
        const w = world(3);
        new QualityWarm(w.game, { sun: false, far: false, msaa: 0 }, () => {}, 0).step(performance.now());
        expect(w.calls.length).toBeGreaterThan(0);
        for (const call of w.calls) expect(call).toMatchObject({ map: false, lights: [true, false] });
    });

    test('a driver that never answers does not hold the level for ever', () => {
        const w = world(2);
        let done = 0;
        const warm = new QualityWarm(w.game, { sun: true, far: false, msaa: 0 }, () => done++, 0);
        for (let i = 0; i < 20 && !done; i++) warm.step(QualityWarm.WAIT_MS + 1 + performance.now());
        expect(done).toBe(1);
    });
});

test('only shadows and samples need it', () => {
    const a = { sun: true, far: false, msaa: 4 };
    expect(QualityWarm.same(a, { ...a })).toBe(true);
    for (const change of [{ sun: false }, { far: true }, { msaa: 0 }]) expect(QualityWarm.same(a, { ...a, ...change })).toBe(false);
});

test('the page loads it before the game', () => {
    const page = loadScript('../index.html');
    expect(page.indexOf('js/qualitywarm.js')).toBeGreaterThan(0);
    expect(page.indexOf('js/qualitywarm.js')).toBeLessThan(page.indexOf('js/main.js'));
});
