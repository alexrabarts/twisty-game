// What stands by the road takes damage (js/world/struck.js): its faces come out of a merged mesh and go back, a light
// thing goes over about its foot, a heavy one is only pushed, and no faster than its kind goes
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const Struck = new Function('THREE', 'CrashPhysics', 'Wreck', 'Damage', `${loadScript('world/struck.js')}\nreturn Struck;`)(THREE, { KINDS: { van: {} } }, {}, {});

// Two boxes 6 m apart in one mesh, each 1 m wide, 1 m high, 0.4 m deep
function merged(indexed) {
    const parts = [0, 6].map(x => new THREE.BoxGeometry(1, 1, 0.4).toNonIndexed().translate(x, 0.5, 0));
    const at = new Float32Array(parts.flatMap(g => [...g.attributes.position.array]));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
    if (indexed) geometry.setIndex([...Array(at.length / 3).keys()]);
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
}

// The area of the faces drawn within 2 m of x
function area(geometry, x) {
    const P = geometry.attributes.position, index = geometry.index, n = index ? index.count : P.count, v = [0, 1, 2].map(() => new THREE.Vector3());
    let sum = 0;
    for (let t = 0; t < n; t += 3) {
        v.forEach((p, k) => p.fromBufferAttribute(P, index ? index.getX(t + k) : t + k));
        if (Math.abs(v[0].x - x) < 2) sum += new THREE.Triangle(...v).getArea();
    }
    return sum;
}

// (a box less its underside, which stays on the ground as paving does)
const BOX = 2 * (1 + 0.4 + 0.4), REST = 0.4;

describe.each([['with an index', true], ['without one', false]])('a prop of a merged mesh %s', (name, indexed) => {
    test('becomes a thing of its own, whole, and is gone from the mesh until a new ride', () => {
        const mesh = merged(indexed), group = new THREE.Group(), vehicle = { group: new THREE.Group(), position: new THREE.Vector3(6, 0, -2) };
        const w = { x: 6, z: 0, heading: 0, along: 0.4, across: 1, label: 'bench' };
        const thing = Struck.prop(group, [mesh], w, vehicle, 0);
        expect(vehicle.hitVehicle).toBe(thing);
        expect(area(thing.body.children[0].geometry, 0)).toBeCloseTo(BOX - REST, 5);
        expect(thing.tall).toBeCloseTo(1, 5);
        // (told as linear, or they are made so once more and it is black)
        expect(thing.body.children[0].geometry.userData.linearColors).toBe(true);
        expect(area(mesh.geometry, 6)).toBeCloseTo(REST, 5);
        expect(area(mesh.geometry, 0)).toBeCloseTo(BOX, 5);
        Struck.mend(w);
        expect(area(mesh.geometry, 6)).toBeCloseTo(BOX, 5);
        expect(group.children.length).toBe(0);
        expect(w.struck).toBe(null);
    });
});

describe('a hit', () => {
    const thing = (name) => new Struck.Thing(new THREE.Group(), { name, parts: [{ geometry: new THREE.BoxGeometry(1, 1, 0.4), material: new THREE.MeshBasicMaterial(), color: null, shadow: true }],
        at: new THREE.Vector3(3, 2, 1), q: new THREE.Quaternion(), box: { x0: -0.5, x1: 0.5, z0: -0.2, z1: 0.2, y1: 1 } });

    test('sends a bench over the way it was pushed, flat on the ground', () => {
        const bench = thing('bench');
        const [vx, vz] = bench.sent(0, 9);
        expect(Math.hypot(vx, vz)).toBeCloseTo(Struck.RULE.bench.most, 6);
        for (let t = 0; t < 2; t += 1 / 60) bench.tip(1 / 60);
        bench.group.updateMatrixWorld(true);
        // (its top lies past its foot on the far side, just over the ground)
        const top = new THREE.Vector3(0, 1 - bench.lift, 0).applyMatrix4(bench.body.matrixWorld);
        expect(top.z - 1).toBeGreaterThan(1);
        expect(top.y - 2).toBeGreaterThanOrEqual(0);
        expect(top.y - 2).toBeLessThan(0.5);
    });

    test('only pushes a digger, and a slow touch leaves a bench on its feet', () => {
        const digger = thing('digger'), bench = thing('bench');
        digger.sent(0, 9);
        bench.sent(0, 0.5);
        expect(digger.over).toBe(null);
        expect(bench.over).toBe(null);
    });
});
