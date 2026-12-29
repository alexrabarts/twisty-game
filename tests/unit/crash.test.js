/**
 * @jest-environment node
 */
// A crash: the hit (js/crashphysics.js), the loose rider (js/ragdoll.js) and the damage (js/damage.js).
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
// (the cracks and the scratches are painted on a canvas, which node has none of)
const brush = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
const page = { createElement: () => ({ getContext: () => brush }) };
const load = (file, name) => new Function('THREE', 'module', 'document', `${loadScript(file)}\nreturn ${name};`)(THREE, undefined, page);
const CrashPhysics = load('crashphysics.js', 'CrashPhysics'), Ragdoll = load('ragdoll.js', 'Ragdoll'), Damage = load('damage.js', 'Damage');

describe('the hit', () => {
    const headOn = (kind, mine, theirs, kg = 270) => {
        const a = CrashPhysics.body('bike', { x: 0, z: 0, vz: mine, kg }), b = CrashPhysics.body(kind, { x: 0, z: 3, vz: theirs });
        return { a, b, out: CrashPhysics.hit(a, b, { x: 0, z: 1, nx: 0, nz: -1 }) };
    };

    test('keeps the momentum of the two, whatever they weigh', () => {
        for (const kind of ['bike', 'hatchback', 'van', 'coach']) for (const [mine, theirs] of [[5, 0], [25, -15], [25, 12]]) {
            const { a, b, out } = headOn(kind, mine, theirs);
            expect(a.kg * out.a.dvz + b.kg * out.b.dvz).toBeCloseTo(0, 3);
            expect(a.kg * out.a.dvx + b.kg * out.b.dvx).toBeCloseTo(0, 3);
        }
    });

    test('the energy that is gone is the energy the bodies took in', () => {
        const { a, b, out } = headOn('hatchback', 25, -15), had = (a.kg * 25 ** 2 + b.kg * 15 ** 2) / 2;
        const has = (a.kg * (25 + out.a.dvz) ** 2 + b.kg * (-15 + out.b.dvz) ** 2) / 2;
        expect(out.energy).toBeGreaterThan(0);
        expect(had - has).toBeCloseTo(out.energy, 0);
    });

    test('a slow crash is a small one: nothing to show at 20 mph into a car, little into a wall, all of it at 60', () => {
        const bad = (kind, mph) => {
            const vz = mph * 0.447, bike = CrashPhysics.body('bike', { x: 0, z: -1.05, vz, kg: 255 }), other = CrashPhysics.body(kind, { x: 0, z: 1.05 });
            const { a, b } = CrashPhysics.hit(bike, kind === 'wall' ? { ...other, kg: Infinity } : other, { x: 0, z: 0, nx: 0, nz: -1 });
            return CrashPhysics.severity(Math.max(a.crush, b.crush));
        };
        expect([bad('wall', 10), bad('hatchback', 10), bad('hatchback', 20), bad('bike', 25)].map(n => +n.toFixed(2))).toEqual([0, 0, 0, 0]);
        expect(bad('wall', 20)).toBeLessThan(0.2);
        expect(bad('hatchback', 30)).toBeLessThan(0.35);
        expect(Math.min(bad('wall', 60), bad('hatchback', 60))).toBe(1);
    });

    test('a slow knock bounces and marks little; a fast one crushes and hardly bounces', () => {
        const slow = headOn('hatchback', 3, 0).out, fast = headOn('hatchback', 25, 0).out;
        expect(slow.back).toBeGreaterThan(2 * fast.back);
        expect(fast.b.crush).toBeGreaterThan(3 * slow.b.crush);
        expect(CrashPhysics.severity(fast.a.crush)).toBe(1);
    });

    test('the lighter one is thrown the more, and a wall not at all', () => {
        const { out } = headOn('van', 20, 0), wall = headOn('wall', 12, 0).out;
        expect(Math.abs(out.a.dvz)).toBeGreaterThan(4 * Math.abs(out.b.dvz));
        expect(wall.b.dvz).toBeCloseTo(0, 9);
        expect(wall.b.crush).toBe(0);
    });

    test('a hit off the middle turns the car', () => {
        const a = CrashPhysics.body('bike', { x: 0.7, z: 0, vz: 20 }), b = CrashPhysics.body('hatchback', { x: 0, z: 3 });
        expect(Math.abs(CrashPhysics.hit(a, b, { x: 0.7, z: 1, nx: 0, nz: -1 }).b.spin)).toBeGreaterThan(0.1);
    });

    test('a head-on is met on the front even when a step has taken the two deep into each other', () => {
        const a = CrashPhysics.body('bike', { x: 0.5, z: 0.9, vz: 24 }), b = CrashPhysics.body('hatchback', { x: 0, z: 3, vz: -12 });
        const at = CrashPhysics.face(a, 0, b, Math.PI);
        expect(at.deep).toBeGreaterThan(0);
        expect([at.nx, at.nz].map(x => Math.round(x) + 0)).toEqual([0, -1]);
    });
});

describe('the damage', () => {
    const box = () => {
        const root = new THREE.Group(), mesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1, 4), Object.assign(new THREE.MeshStandardMaterial(), { name: 'paint' }));
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.05), Object.assign(new THREE.MeshStandardMaterial(), { name: 'headlight' }));
        lamp.position.set(0.3, 0, 2.03);
        root.add(mesh, lamp);
        return { root, mesh, lamp };
    };
    const hit = { point: new THREE.Vector3(0, 0, 2), dir: new THREE.Vector3(0, 0, -1), depth: 0.4 };

    test('pushes the panel in where it was hit and nowhere else', () => {
        const { root, mesh } = box();
        new Damage.Body(root).hit(hit);
        const P = mesh.geometry.attributes.position;
        let deepest = Infinity, back = Infinity;
        for (let i = 0; i < P.count; i++) {
            const at = new THREE.Vector3().fromBufferAttribute(P, i);
            if (Math.hypot(at.x, at.y) < 0.15 && at.z > 0) deepest = Math.min(deepest, at.z);
            back = Math.min(back, at.z);
            expect(Number.isFinite(at.x + at.y + at.z)).toBe(true);
        }
        expect(2 - deepest).toBeGreaterThan(0.2);
        expect(2 - deepest).toBeLessThan(0.6);
        expect(back).toBeCloseTo(-2, 6);
    });

    test('takes a lamp near the hit off, once', () => {
        const { root, lamp } = box(), body = new Damage.Body(root);
        expect(body.hit({ ...hit, parts: 3 }).loose).toHaveLength(1);
        expect(lamp.geometry.index.count).toBe(0);
        expect(body.hit({ ...hit, parts: 3 }).loose).toHaveLength(0);
    });

    test('undo gives back the very same model', () => {
        const { root, mesh, lamp } = box(), was = [mesh.geometry, lamp.geometry], numbers = Array.from(mesh.geometry.attributes.position.array), body = new Damage.Body(root);
        body.hit({ ...hit, parts: 3 });
        body.hit({ ...hit, point: new THREE.Vector3(0.9, 0, 0), dir: new THREE.Vector3(-1, 0, 0) });
        expect(mesh.geometry).not.toBe(was[0]);
        body.undo();
        expect([mesh.geometry, lamp.geometry]).toEqual(was);
        expect(mesh.geometry).toBe(was[0]);
        expect(Array.from(mesh.geometry.attributes.position.array)).toEqual(numbers);
        expect(mesh.children).toHaveLength(0);
    });
});

describe('the loose rider', () => {
    const doll = (speed, up, spin, solid = null) => {
        const rider = new THREE.Group(), v3 = (x, y, z) => new THREE.Vector3(x, y, z);
        rider.position.y = 1.2;
        const limb = (root, middle, end) => ({ root, middle, end, mid: () => middle.clone(), at: () => end.clone() });
        const arm = s => limb(v3(0.19 * s, 0.2, 0), v3(0.25 * s, 0, 0.18), v3(0.25 * s, 0, 0.45)), leg = s => limb(v3(0.1 * s, -0.2, 0), v3(0.16 * s, -0.25, 0.4), v3(0.16 * s, -0.65, 0.25));
        return new Ragdoll.Doll({ rider, lean: 0.3, helmet: null, arms: { [-1]: arm(-1), 1: arm(1) }, legs: { [-1]: leg(-1), 1: leg(1) } }, { v: v3(0, up, speed), spin: v3(...spin), ground: () => 0, solid });
    };
    const run = (d, seconds, dt = 1 / 60) => {
        const spine = d.points[1].p.distanceTo(d.points[2].p), seen = { stretch: 0, low: 0, high: 0 };
        for (let t = 0; t < seconds; t += dt) {
            d.step(dt);
            seen.stretch = Math.max(seen.stretch, Math.abs(d.points[1].p.distanceTo(d.points[2].p) / spine - 1));
            for (const { p } of d.points) { seen.low = Math.min(seen.low, p.y); seen.high = Math.max(seen.high, p.y); expect(Number.isFinite(p.x + p.y + p.z)).toBe(true); }
        }
        return seen;
    };

    test('tumbles along the road, holds together, stays on top of it and comes to rest', () => {
        for (const [speed, up, spin] of [[8, 0, [2, 0, 0]], [20, 2, [5, 0, 2]], [30, 2.5, [-6, 2, 3]]]) {
            const d = doll(speed, up, spin), seen = run(d, 9);
            expect(seen.stretch).toBeLessThan(0.15);
            expect(seen.low).toBeGreaterThan(-0.02);
            expect(seen.high).toBeLessThan(3);
            expect(d.middle(new THREE.Vector3()).z).toBeGreaterThan(speed / 4);
            expect(d.pace()).toBeLessThan(0.3);
        }
    });

    // The speed of his hands and feet against his hips, the most of it, and how far out they are on average
    const limbs = (d, seconds, dt) => {
        const P = d.points, seen = { top: 0, out: 0, n: 0 }, v = new THREE.Vector3();
        for (let t = 0; t < seconds; t += dt) {
            d.step(dt);
            for (const i of [4, 6, 8, 10]) {
                v.subVectors(P[i].p, P[i].was).sub(P[2].p).add(P[2].was);
                seen.top = Math.max(seen.top, v.length() / dt); seen.out += P[i].p.distanceTo(P[2].p); seen.n++;
            }
        }
        return { top: seen.top, out: seen.out / seen.n };
    };

    test('his muscles hold his limbs: they do not flail, and he comes to rest in slow motion too', () => {
        for (const dt of [1 / 60, 1 / 240, 1 / 500]) for (const [speed, spin] of [[8, [2, 0, 1]], [25, [0, 0, 4]]]) {
            const d = doll(speed, 1.5, spin);
            expect(limbs(d, 2, dt).top).toBeLessThan(14);
            run(d, 5, dt);
            expect(d.pace()).toBeLessThan(0.3);
        }
    });

    test('a fast turn throws his limbs out against them', () => {
        const turning = (spin) => { const d = doll(0, 0, [spin, 0, 0]); for (const { p } of d.points) p.y += 40; return limbs(d, 0.8, 1 / 240).out; };
        expect(turning(14)).toBeGreaterThan(turning(0) * 1.1);
    });

    // How far a knee is bent the way no knee goes (the sine): the shin to the front of the thigh, or to its side
    const wrong = (d, k) => {
        const knee = d.joints.find(j => j.name === 'knee' && j.side === k), w = d.axes(), right = w.x.clone(), P = d.points;
        const up = P[knee.mid].p.clone().sub(d.socket(knee.of, k, new THREE.Vector3())).normalize(), low = P[knee.mid + 1].p.clone().sub(P[knee.mid].p).normalize();
        const side = right.addScaledVector(up, -right.dot(up));
        if (side.length() < 0.5) return 0;
        const front = new THREE.Vector3().crossVectors(up, side.normalize());
        return Math.max(low.dot(front), Math.abs(low.dot(side)) - 0.6);
    };
    const hit = (d, seconds, wall) => { d.solid = (p, r) => { if (p.z > wall - r) { p.z = wall - r; return 'side'; } return false; }; run(d, seconds, 1 / 240); };

    test('a joint holds the way a body goes, and a fall at a walking pace breaks none', () => {
        for (const spin of [[0, 0, 0], [6, 0, 2], [0, 5, 0]]) {
            const d = doll(2, 1, spin);
            let worst = 0;
            for (let t = 0; t < 2.5; t += 1 / 240) { d.step(1 / 240); for (const k of [-1, 1]) worst = Math.max(worst, wrong(d, k)); }
            expect(d.joints.filter(j => j.broken && j.name !== 'elbow' && j.name !== 'shoulder').map(j => `${spin} ${j.name}`)).toEqual([]);
            expect(worst).toBeLessThan(0.55);
        }
    });

    test('a hard blow breaks joints, and a broken one goes any way', () => {
        const slow = doll(6, 1, [3, 0, 0]), hard = doll(36, 1, [3, 0, 0]);
        hit(slow, 1.5, 2); hit(hard, 1.5, 2);
        const broken = (d) => d.joints.filter(j => j.broken).length;
        expect(broken(slow)).toBe(0);
        for (const speed of [10, 13]) { const some = doll(speed, 1, [3, 0, 0]); hit(some, 1.5, 2); expect(broken(some)).toBe(0); }
        expect(broken(hard)).toBeGreaterThan(1);
        // The shin pulled up in front of a level thigh: a whole knee brings it back, a broken one lets it be
        const pulled = (loose) => {
            const d = doll(0, 0, [0, 0, 0]);
            run(d, 0.3);
            for (const joint of d.joints) { joint.broken = loose; joint.rule = { ...joint.rule, bears: Infinity }; }
            let worst = 0;
            for (let t = 0; t < 0.4; t += 1 / 60) { for (const k of [8, 10]) { const w = d.axes(); d.points[k].p.addScaledVector(w.z, 0.03).addScaledVector(w.y, 0.03); } d.step(1 / 60); worst = Math.max(worst, wrong(d, 1), wrong(d, -1)); }
            return worst;
        };
        expect(pulled(true)).toBeGreaterThan(pulled(false) + 0.2);
    });

    // A bike of 180 kg that lies or slides, as Wreck hands it to him
    const lying = (z, vz = 0) => {
        const bike = { v: new THREE.Vector3(0, 0, vz), key: {}, at: new THREE.Vector3(0, 0, z), q: new THREE.Quaternion(), boxes: [[0, 0.3, 0, 0.9, 0.3, 0.25]] };
        return Object.assign(bike, { speed: (at, out) => out.copy(bike.v), gives: () => 1 / 180, push: (at, much) => { bike.v.x += much.x / 180; bike.v.z += much.z / 180; } });
    };
    const inside = (d, { at, boxes: [[x, y, z, l, h, k]] }) => d.points.filter(({ p }) => Math.abs(p.x - at.x - x) < l && Math.abs(p.y - at.y - y) < h - 0.02 && Math.abs(p.z - at.z - z) < k).length;

    test('does not go through a bike: he stops at it or goes over it, and pushes it along', () => {
        for (const speed of [4, 9, 16]) for (const dt of [1 / 60, 1 / 240]) {
            const d = doll(speed, 0, [0, 0, 0]), bike = lying(2.5);
            d.things = [bike];
            let worst = 0;
            for (let t = 0; t < 3; t += dt) { d.step(dt); bike.at.z += bike.v.z * dt; bike.v.z *= Math.exp(-2 * dt); worst = Math.max(worst, inside(d, bike)); }
            expect(worst).toBe(0);
            expect(bike.at.z).toBeGreaterThan(2.5);
        }
    });

    test('a bike that slides into him takes him with it, and loses speed for it', () => {
        const d = doll(0, 0, [0, 0, 0]), bike = lying(-4);
        run(d, 1.5);
        const from = d.middle(new THREE.Vector3()).z;
        bike.v.z = 10; bike.at.z = from - 2; d.things = [bike];
        for (let t = 0; t < 0.5; t += 1 / 120) { d.step(1 / 120); expect(inside(d, bike)).toBe(0); bike.at.z += bike.v.z / 120; }
        expect(d.middle(new THREE.Vector3()).z).toBeGreaterThan(from + 1);
        expect(bike.v.z).toBeLessThan(9.5);
        expect(bike.v.z).toBeGreaterThan(3);
    });

    test('touching a bike never makes speed: the two have no more of it after than before', () => {
        for (const [mine, its] of [[24, -12], [24, 4], [3, 15], [16, 0]]) {
            const d = doll(mine, 0, [0, 0, 0]), bike = lying(1.6, its), kg = d.mass;
            bike.boxes = [[0, 0.62, 0, 0.17, 0.32, 0.6], [0, 0.32, 0.7, 0.07, 0.31, 0.33]];
            d.things = [bike];
            const all = () => kg * d.pace() ** 2 + 180 * bike.v.z ** 2, before = kg * mine * mine + 180 * its * its;
            for (let t = 0; t < 1.5; t += 1 / 240) {
                d.step(1 / 240);
                bike.at.z += bike.v.z / 240;
                expect(all()).toBeLessThan(before * 1.05);
            }
        }
    });

    test('two riders do not lie in each other', () => {
        const a = doll(8, 0, [0, 0, 0]), b = doll(0, 0, [0, 0, 0]);
        for (const { p } of b.points) p.z += 2;
        for (let t = 0; t < 3; t += 1 / 60) { a.step(1 / 60); b.step(1 / 60); Ragdoll.meet(a, b); }
        const near = Math.min(...[0, 1, 2].flatMap(i => [0, 1, 2].map(j => a.points[i].p.distanceTo(b.points[j].p))));
        expect(near).toBeGreaterThan(0.22);
        expect(b.middle(new THREE.Vector3()).z).toBeGreaterThan(2.1);
    });

    test('goes as far in the fine steps of slow motion as in the full ones', () => {
        const far = dt => { const d = doll(15, 1, [3, 0, 0]); run(d, 0.5, dt); return d.middle(new THREE.Vector3()).z; };
        expect(Math.abs(far(1 / 240) - far(1 / 60))).toBeLessThan(1);
    });
});

describe('the people in a car', () => {
    const { Belt } = load('wreck.js', 'Wreck');
    const vec = (...p) => new THREE.Vector3(...p);
    const person = () => new Belt.Body({ hip: vec(0.4, 0.6, 0), neck: vec(0.4, 1.05, -0.08), crown: vec(0.4, 1.24, -0.08), size: 0.94, ranges: [],
        arms: [1, -1].map(side => ({ side, shoulder: vec(0.4 + side * 0.17, 0.96, -0.06), elbow: vec(0.4 + side * 0.2, 0.74, 0.08), hand: vec(0.4 + side * 0.16, 0.86, 0.29) })) });
    const none = { x: 0, z: 0, spin: 0, turn: 0 };

    test('front on, the belt catches the chest, the head goes on from it, the arms fly up, and they come back', () => {
        const one = person();
        let chest = 0, head = 0, hand = 0;
        for (let t = 0; t < 3; t += 1 / 60) {
            one.step(1 / 60, t ? none : { ...none, z: -11 });
            const ahead = one.neck.p.z - one.neck.rest.z, tip = one.crown.p.clone().sub(one.neck.p);
            chest = Math.max(chest, ahead); head = Math.max(head, tip.z); hand = Math.max(hand, one.arms[0].hand.p.y);
            expect(tip.length()).toBeCloseTo(0.19, 5);
            expect(tip.y).toBeGreaterThan(0);
        }
        expect(chest).toBeGreaterThan(0.08);
        expect(chest).toBeLessThan(0.32);
        expect(head).toBeGreaterThan(0.08);
        expect(Math.abs(one.neck.p.z - one.neck.rest.z)).toBeLessThan(0.05);
        expect(hand).toBeGreaterThan(0.86);
    });

    test('hit from behind, the seat holds the back; from the side, they go to that side', () => {
        const back = person(), side = person();
        let far = 0;
        for (let t = 0; t < 1; t += 1 / 60) { back.step(1 / 60, t ? none : { ...none, z: 9 }); far = Math.min(far, back.neck.p.z - back.neck.rest.z); }
        expect(far).toBeGreaterThan(-0.05);
        for (let t = 0; t < 0.1; t += 1 / 60) side.step(1 / 60, t ? none : { ...none, x: 5 });
        expect(side.neck.p.x).toBeLessThan(0.34);
    });
});

describe('the bike on the road', () => {
    const Tumble = load('tumble.js', 'Tumble');
    // A bike's outline: two wheels, the bars, the tank and the tail
    const bike = () => {
        const group = new THREE.Group(), add = (w, h, l, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l)); m.position.set(x, y, z); group.add(m); };
        add(0.12, 0.62, 0.62, 0, 0.31, 0.68); add(0.14, 0.62, 0.62, 0, 0.31, -0.68); add(0.8, 0.06, 0.06, 0, 1.05, 0.45); add(0.3, 0.6, 1.1, 0, 0.65, 0); add(0.2, 0.1, 0.4, 0, 0.85, -0.8);
        group.rotation.order = 'YXZ';
        return group;
    };
    const crash = (ground, { closing, into = 1, vz = 0, spin = 0, side = 1, dt = 1 / 60 }) => {
        const group = bike(), points = Tumble.hull(group, group.children), v = new THREE.Vector3(0, 0, vz), out = { nose: 0, under: 0, up: 0 };
        group.position.y = ground(0, 0);
        const turned = Tumble.thrown(group, { into, closing, side, spin }), body = new Tumble.Body(group, points, { v: v.add(turned.v), spin: turned.spin, ground });
        const corners = group.children.flatMap(m => { const P = m.geometry.attributes.position; return Array.from({ length: P.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(P, i).add(m.position)); });
        for (let t = 0; t < 4; t += dt) {
            body.step(dt, body.v.x * dt, body.v.z * dt);
            body.draw(group);
            out.under = Math.min(out.under, Tumble.clearance(corners, group.position, group.quaternion, ground));
            out.nose = Math.max(out.nose, Math.asin(-new THREE.Vector3(0, 0, 1).applyQuaternion(group.quaternion).y) * 180 / Math.PI);
            out.up = Math.max(out.up, body.c.y - ground(body.c.x, body.c.z));
        }
        return Object.assign(out, { body, group });
    };

    test('front on, the rear comes up and drops back: it never goes over its front wheel', () => {
        for (const closing of [10, 24, 40]) for (const vz of [-9, 0, 4]) for (const dt of [1 / 60, 1 / 240]) {
            const out = crash(() => 0, { closing, vz, dt });
            // (one the car carries back the way it came is held down by that)
            if (vz >= 0) expect(out.nose).toBeGreaterThan(closing / 4);
            expect(out.nose).toBeLessThan(62);
            expect(out.up).toBeLessThan(1.4);
        }
    });

    test('no part of it is ever under the road, on the level or on a slope, and it comes to lie on its side', () => {
        for (const ground of [() => 0, (x, z) => 0.1 * z, (x, z) => -0.08 * z + 0.12 * x]) for (const [closing, into, spin, side] of [[36, 1, 0, 1], [20, 0.7, 4, -1], [15, 0, -5, 1]]) {
            const out = crash(ground, { closing, into, spin, side, vz: 3 });
            expect(out.under).toBeGreaterThan(-0.02);
            expect(out.body.lies()).not.toBe(0);
            expect(out.body.w.length()).toBeLessThan(0.3);
        }
    });
});

describe('which crash is shown slowly', () => {
    const CrashCine = load('wreck.js', 'CrashCine');
    const shot = (wreck) => {
        const v = { position: new THREE.Vector3(), yawAngle: 0 }, from = { position: new THREE.Vector3(0, 3, -8), fov: 60 };
        const cine = CrashCine.begin({ sliding: false, dropped: false, closing: 0, severity: 0, ...wreck }, v, { ground: () => 0, clear: () => true, from });
        return cine && (cine.calm ? 'back' : 'slow');
    };

    test('a hit on another bike at a pace, a hard hit on anything, a fast fall; the rest only goes back', () => {
        expect(shot({ struck: 'bike', speed: 20, closing: 3 })).toBe('slow');
        expect(shot({ struck: 'bike', speed: 4, closing: 15 })).toBe('slow');
        expect(shot({ struck: 'hatchback', speed: 18, severity: 0.6 })).toBe('slow');
        expect(shot({ struck: 'hatchback', speed: 11, severity: 0.1 })).toBe('back');
        expect(shot({ sliding: true, speed: 12, severity: 0.06 })).toBe('back');
        expect(shot({ struck: 'bike', speed: 6, closing: 5, dropped: true })).toBe(null);
    });
});
