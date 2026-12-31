// The wing mirrors (js/mirrors.js, Damage.Body.mirror). The owner: "allow wing mirrors to break off in a crash and make
// sure the collision box changes as a result"
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree, loadGame } from '../helpers/load-game.js';

const THREE = realThree();
const { Traffic } = loadGame();
const { Mirrors, Damage, CrashPhysics } = new Function('THREE', 'Traffic', 'document',
    `${loadScript('crashphysics.js')}\n${loadScript('mirrors.js')}\n${loadScript('damage.js')}\nreturn { Mirrors, Damage, CrashPhysics };`)(THREE, Traffic, null);

function car(kind, x = 0, yaw = 0) {
    const carGroup = new THREE.Group(), size = CrashPhysics.KINDS[kind], spot = Mirrors.SPOTS[kind];
    const add = (w, h, l, at) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), new THREE.MeshBasicMaterial()); mesh.position.set(...at); carGroup.add(mesh); return mesh; };
    add(size.width, 0.8, size.length, [0, 0.3, 0]);
    const mean = pair => (pair[0] + pair[1]) / 2;
    const mirrors = [1, -1].map(side => add(spot.x[1] - spot.x[0], spot.y[1] - spot.y[0], spot.z[1] - spot.z[0], [side * mean(spot.x), mean(spot.y) - 0.32, mean(spot.z)]));
    carGroup.position.set(x, 0.32, 0);
    carGroup.rotation.y = yaw;
    return { carGroup, kind, currentSpeed: 0, mirrors };
}
// The bike beside the car's left mirror, `over` metres of its bar past the mirror's end
const beside = (kind, over, speed = 20) => {
    const player = { position: new THREE.Vector3(Mirrors.SPOTS[kind].x[1] + 0.4 - over, 0, Mirrors.SPOTS[kind].z[0]), yawAngle: 0, speed };
    return [player, Traffic.box(player.position.x, player.position.z, 0, { length: 2.1, width: 0.8 })];
};

describe('the wing mirrors', () => {
    for (const kind of Object.keys(Mirrors.SPOTS).filter(name => name !== 'coach')) test(`a ${kind}: a clip breaks the mirror, and the next pass on the same line touches nothing`, () => {
        const one = car(kind), [player, box] = beside(kind, 0.03);
        // (the body itself is clear)
        expect(Traffic.overlap(box, Traffic.box(0, 0, 0, CrashPhysics.KINDS[kind]))).toBe(0);
        const met = Mirrors.clip(one, player, box);
        expect(met).toMatchObject({ side: 1, own: -1 });
        expect(player.speed).toBeLessThan(20);
        expect(player.contactWobble).not.toBe(0);
        expect(Mirrors.boxOf(kind, one.carGroup, 1)).toBeNull();
        expect(Mirrors.boxOf(kind, one.carGroup, -1)).not.toBeNull();
        expect(Mirrors.clip(one, ...beside(kind, 0.03))).toBeNull();
    });

    test('a car that comes the other way loses the one on the bike\'s side', () => {
        const one = car('hatchback', 0, Math.PI), at = Mirrors.SPOTS.hatchback;
        const player = { position: new THREE.Vector3(at.x[1] + 0.37, 0, -at.z[0]), yawAngle: 0, speed: 20 };
        expect(Mirrors.clip(one, player, Traffic.box(player.position.x, player.position.z, 0, { length: 2.1, width: 0.8 }))).toMatchObject({ side: -1, own: -1 });
    });

    test('past it by a hand, at walking pace, and under a coach\'s, nothing breaks', () => {
        expect(Mirrors.clip(car('van'), ...beside('van', -0.05))).toBeNull();
        const slow = car('van');
        expect(Mirrors.clip(slow, ...beside('van', 0.03, 2))).toBeNull();
        expect(Mirrors.gone(slow.carGroup, 1)).toBe(false);
        expect(Mirrors.boxOf('coach', car('coach').carGroup, 1)).toBeNull();
    });

    test('it comes off the drawn car as one part, and undo puts it back', () => {
        const one = car('hatchback'), body = new Damage.Body(one.carGroup, () => false, 'hatchback'), count = () => one.mirrors[0].geometry.index.count;
        one.carGroup.updateMatrixWorld(true);
        const was = count(), off = body.mirror(1);
        expect(off).toHaveLength(1);
        expect(off[0].position.x).toBeCloseTo(0.96, 2);
        expect(count()).toBe(0);
        expect(one.mirrors[1].geometry.index.count).toBe(was);
        expect(body.mirror(1)).toEqual([]);
        body.undo();
        expect(count()).toBe(was);
        expect(Mirrors.gone(one.carGroup, 1)).toBe(false);
    });
});
