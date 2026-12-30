// What a frame leaves out must not show: the matrices of hidden objects (Graphics.passHidden), the haze of hidden
// materials (LandShade.hazeTree), the railway bed read in place (WorldRail.bedAt) and the draws of cars that are not there
import { readFileSync } from 'node:fs';
import { describe, test, expect } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';

const { THREE, LandShade, WorldRail, ParkedCars } = loadGame(undefined, []);
const { Graphics } = new Function('THREE', `${loadScript('graphics.js')}\nreturn { Graphics };`)(THREE);

describe('hidden objects', () => {
    const tree = scene => {
        const a = new THREE.Group(), b = new THREE.Group(), c = new THREE.Mesh(), cam = new THREE.PerspectiveCamera();
        scene.add(a); a.add(b, cam); b.add(c);
        return { a, b, c, cam };
    };
    test('are passed over, and stand where three.js puts them in the frame that shows them', () => {
        const lean = Graphics.passHidden(new THREE.Scene()), plain = new THREE.Scene(), L = tree(lean), S = tree(plain);
        const same = () => { for (const k of ['a', 'b', 'c', 'cam']) L[k].matrixWorld.elements.forEach((v, i) => expect(v).toBeCloseTo(S[k].matrixWorld.elements[i], 9)); };
        const step = move => { for (const T of [L, S]) move(T); lean.updateMatrixWorld(); plain.updateMatrixWorld(); };
        step(T => T.a.position.set(1, 2, 3)); same();
        // (it holds still itself, and what it stands in moves while it is hidden)
        step(T => { T.b.visible = false; T.b.matrixAutoUpdate = false; T.c.matrixAutoUpdate = false; T.a.position.x = 9; });
        expect(L.c.matrixWorld.elements[12]).toBe(1);
        step(T => { T.a.rotation.y = 0.5; });
        step(T => { T.b.visible = true; }); same();
        // (and the camera's own inverse follows)
        L.cam.matrixWorldInverse.elements.forEach((v, i) => expect(v).toBeCloseTo(S.cam.matrixWorldInverse.elements[i], 9));
        L.b.visible = false; L.a.position.x = 20; L.b.updateMatrixWorld(true);
        expect(L.b.matrixWorldNeedsUpdate).toBe(false);
    });

    // The renderer changes the level after the matrices: the one that came in stood where the car last changed level
    test('the level a vehicle changes to stands where the vehicle is, in the frame that changes it', () => {
        const scene = Graphics.passHidden(new THREE.Scene()), car = new THREE.Group(), lod = new THREE.LOD(), camera = new THREE.PerspectiveCamera();
        const near = new THREE.Group().add(new THREE.Mesh()), far = new THREE.Group().add(new THREE.Mesh());
        lod.addLevel(near, 0); lod.addLevel(far, 50);
        car.add(lod); scene.add(car, camera);
        for (const x of [10, 30, 60, 80, 40, 20]) {
            car.position.x = x;
            scene.updateMatrixWorld();
            lod.update(camera);
            expect(near.visible).toBe(x < 50);
            expect((near.visible ? near : far).children[0].matrixWorld.elements[12]).toBe(x);
        }
    });

    test('take the haze when they are shown', () => {
        const group = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial());
        group.add(mesh);
        mesh.visible = false;
        LandShade.hazeTree(group, true);
        expect(mesh.material.userData.haze).toBeUndefined();
        mesh.visible = true;
        LandShade.hazeTree(group, true);
        expect(mesh.material.userData.haze).toBe(true);
    });
});

test('the railway bed read in place is the highest of the segments near() finds', () => {
    const F = WorldRail.FLAG;
    let on = 0;
    for (const name of ['susten', 'furka']) {
        const rail = new WorldRail(WorldRail.decode(JSON.parse(readFileSync(`assets/rail/${name}.json`, 'utf8'))));
        const slow = (x, z, land) => rail.near(x, z, 16).reduce((best, o) => {
            const f = o.pc.f[o.i], S = o.pc.section, half = WorldRail.bedHalf(o.pc, o.i), top = S.topHalf + (f & F.double ? S.trackGap / 2 : 0);
            if (f & (F.tunnel | F.crossing) || (o.t <= 0 && o.i > 0) || (o.t >= 1 && o.i < o.pc.n - 2)) return best;
            const form = o.y + o.pc.formation[o.i] + (o.pc.formation[o.i + 1] - o.pc.formation[o.i]) * o.t, ballast = o.y + S.ballastY;
            const y = f & F.bridge ? (o.d > half - 0.4 ? null : o.d <= top ? ballast : ballast - 0.05) : o.d <= top ? ballast
                : o.d <= half ? ballast + ((form - ballast) * (o.d - top)) / (half - top) : form - land > 1.4 ? form - (o.d - half) / 1.5 : null;
            return y === null || (best !== null && y <= best) ? best : y;
        }, null);
        rail.pieces.forEach((pc, n) => {
            const i = Math.floor(pc.n * ((n * 0.37) % 1)), x = pc.x[i] + (n % 13) - 6, z = pc.z[i] + (n % 11) - 5, land = pc.y[i] - (n % 4);
            const want = slow(x, z, land), got = rail.bedAt(x, z, land);
            if (want === null) expect(got).toBeNull();
            else { on++; expect(got).toBeCloseTo(want, 9); }
        });
    }
    expect(on).toBeGreaterThan(20);
});

test('a mesh of no parked cars is not drawn after its first looks, and is again with a car in it', () => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2);
    mesh.count = 0;
    const looks = Array.from({ length: 5 }, () => { ParkedCars.show(mesh); return mesh.visible; });
    expect(looks).toEqual([true, true, true, false, false]);
    mesh.count = 1;
    ParkedCars.show(mesh);
    expect(mesh.visible).toBe(true);
});
