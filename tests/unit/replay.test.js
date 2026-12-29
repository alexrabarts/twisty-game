// The replay of a crash or a jump (js/replay.js): what the tape keeps, what the film shows, and the watcher's camera
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const { ReplayTape, Replay, ReplayView, ReplayBar } = new Function('THREE', 'window', `${loadScript('replay.js')}\nreturn { ReplayTape, Replay, ReplayView, ReplayBar };`)(THREE, undefined);

const DT = 1 / 60;
function ride() {
    const bike = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 2), new THREE.MeshBasicMaterial()), wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1), body.material);
    bike.add(body, wheel);
    const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 100), tape = new ReplayTape(), extra = [], state = { x: 0 };
    const step = (kind = null, n = 1, dt = DT, move = 0.3) => {
        let done = null;
        for (let i = 0; i < n; i++) {
            state.x += move;
            bike.position.x = state.x;
            wheel.rotation.x += 1.3;
            camera.position.set(state.x - 6, 2, 0);
            bike.updateMatrixWorld(true);
            for (const { object } of extra) object.updateMatrixWorld(true);
            done = tape.frame(dt, { kind, roots: [{ object: bike }, ...extra], camera, bike: { x: state.x, y: 0.5, z: 0 }, rider: { x: state.x, y: 1, z: 0 }, other: null }) || done;
        }
        return done;
    };
    return { bike, body, wheel, camera, tape, extra, state, step };
}

describe('the tape', () => {
    test('a ride with no crash keeps its last moments and no more', () => {
        const { tape, step } = ride();
        step(null, 1200);
        const { ring } = tape;
        expect(ring[ring.length - 1].t - ring[0].t).toBeGreaterThan(ReplayTape.RULE.beforeS - 0.05);
        expect(ring[ring.length - 1].t - ring[0].t).toBeLessThan(ReplayTape.RULE.beforeS + 0.1);
        expect(tape.takes.length).toBe(0);
    });

    test('a jump is a film from before it to after its landing; one that ends in a crash is one film', () => {
        const { tape, step } = ride();
        step(null, 200);
        step('jump', 60);
        const jump = step(null, 200);
        expect(jump.kind).toBe('jump');
        const { frames, mark } = jump;
        expect(mark - frames[0].t).toBeCloseTo(ReplayTape.RULE.beforeS, 1);
        expect(frames[frames.length - 1].t - mark).toBeCloseTo(1 + ReplayTape.RULE.afterS, 1);
        step('jump', 60);
        step('crash', 60);
        expect(step(null, 5).kind).toBe('crash');
        expect(tape.takes.map(t => t.kind)).toEqual(['jump', 'crash']);
        for (let i = 0; i < 4; i++) { step(null, 60); step('crash', 60); step(null, 5); }
        expect(tape.takes.length).toBe(ReplayTape.RULE.keeps);
    });

    test('the put-down after a crash is not in its film, nor in the next', () => {
        const { step, state, tape } = ride();
        step(null, 60);
        step('crash', 60);
        const at = state.x;
        state.x -= 40;
        const film = step(null, 1);
        expect(Math.max(...film.frames.map(f => f.bike[0]))).toBeCloseTo(at, 4);
        expect(tape.ring.length).toBe(1);
    });
});

describe('the film', () => {
    test('shows each mesh where it was, a wheel as big between two frames as in them', () => {
        const { step, wheel, bike, tape } = ride();
        step(null, 100);
        step('crash', 60);
        step(null, 1);
        const film = new Replay(tape.takes[0]), mesh = film.group.children[1], frame = film.take.frames[50];
        film.show(frame.t - film.start);
        expect(mesh.matrixWorld.elements[12]).toBeCloseTo(frame.bike[0], 3);
        film.show(frame.t - film.start + DT / 2);
        const e = mesh.matrixWorld.elements;
        expect(e[12]).toBeCloseTo(frame.bike[0] + 0.15, 3);
        expect(Math.hypot(e[4], e[5], e[6])).toBeCloseTo(1, 4);
        expect(e[4] * e[8] + e[5] * e[9] + e[6] * e[10]).toBeCloseTo(0, 4);
        expect(film.pose.position.x).toBeCloseTo(film.bike.x - 6, 3);
        // (the ride's own meshes are not touched)
        expect(wheel.parent).toBe(bike);
        film.dispose();
    });

    test('a shape bent by the crash is whole before it and bent after it, also once the ride has it whole again', () => {
        const { step, body, tape } = ride(), whole = body.geometry, bent = whole.clone();
        step(null, 60);
        step('crash', 1);
        body.geometry = bent;
        step('crash', 60);
        body.geometry = whole;
        bent.dispose();
        step(null, 1);
        const film = new Replay(tape.takes[0]), mesh = film.group.children[0];
        film.show(film.mark - 0.2);
        expect(mesh.geometry).toBe(whole);
        film.show(film.mark + 0.5);
        expect(mesh.geometry).toBe(bent);
    });

    test('a part that comes off is seen from then on; a sign by the road was there before it was hit', () => {
        const { step, extra, tape } = ride(), make = x => { const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()); m.position.x = x; return m; };
        step(null, 60);
        const part = make(5), sign = make(9);
        extra.push({ object: part }, { object: sign, stays: true });
        step('crash', 60);
        extra.length = 0;
        step(null, 1);
        const film = new Replay(tape.takes[0]), [, , a, b] = film.group.children;
        film.show(0.1);
        expect([a.visible, b.visible]).toEqual([false, true]);
        expect(b.matrixWorld.elements[12]).toBe(9);
        film.show(film.mark + 0.3);
        expect([a.visible, b.visible]).toEqual([true, true]);
    });
});

describe('the camera of the one who watches', () => {
    const film = () => ({ pose: { position: new THREE.Vector3(-6, 2, 0), quaternion: new THREE.Quaternion(), fov: 40 } });
    const at = new THREE.Vector3(0, 1, 0);

    test('goes over to the free one from where it stands, and turns and zooms round the rider', () => {
        const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 100), view = new ReplayView();
        view.place(camera, film(), at, DT);
        expect(camera.position.x).toBe(-6);
        view.free(camera, at);
        view.place(camera, film(), at, 1);
        expect(camera.position.distanceTo(new THREE.Vector3(-6, 2, 0))).toBeLessThan(0.01);
        view.turn(Math.PI, 0);
        view.zoom(0.5);
        view.place(camera, film(), at, DT);
        expect(camera.position.x).toBeCloseTo(3, 2);
        expect(new THREE.Vector3().copy(at).project(camera).length()).toBeLessThan(1.01);
    });

    test('stays over the land and comes in front of a wall, never into the rider', () => {
        const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 100), view = new ReplayView();
        Object.assign(view, { film: false, yaw: Math.PI / 2, pitch: 0, distance: 10 });
        const low = new THREE.Vector3(0, 0.1, 0), ground = () => 0, land = (a, b) => b.y < 0.45;
        view.place(camera, film(), low, 5, { ground, blocked: land });
        expect(camera.position.x).toBeCloseTo(10, 1);
        expect(camera.position.y).toBeGreaterThan(0.4);
        view.place(camera, film(), low, 5, { ground, blocked: (a, b) => b.x > 4 });
        expect(camera.position.x).toBeLessThan(4.01);
        view.place(camera, film(), low, 5, { ground, blocked: () => true });
        expect(camera.position.x).toBeGreaterThan(1.4);
    });
});

test('the GIF starts just before the crash, lasts eight seconds at the most, and is small on a tall screen too', () => {
    const replay = { mark: 1.6, length: 30 };
    const wide = ReplayBar.gifOf(2880, 1800, replay, 0.5), tall = ReplayBar.gifOf(1170, 2532, replay, 1);
    expect(wide.times[0]).toBeCloseTo(0.8, 5);
    expect(wide.times.length * ReplayBar.GIF.every / 100).toBeLessThan(8.2);
    for (const { width, height } of [wide, tall]) expect(width * height).toBeLessThan(ReplayBar.GIF.pixels * 1.02);
    expect(tall.height).toBeLessThanOrEqual(ReplayBar.GIF.wide);
});
