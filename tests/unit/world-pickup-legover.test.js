// The pick-up's leg-over (Vehicle.pickupMount, Vehicle.drawPickup; the owner, 2026-12-02: "the picking the bike up
// animation should have the rider lift their leg over the saddle, not through the bike"). On every bike the player
// can ride, from either side, the swing leg's thigh, shin and boot are sampled through the whole mount (from the top of
// the lift to the seat) and held out of the bike: every point of the bike's drawn surface (its triangles, sampled every
// SAMPLE_M, luggage as the bike shows it) stays MARGIN_M outside each bone. The thigh and the shin are capsules about
// the drawn joints, as thick as their own meshes; the boot is its own box about the ankle, turned as it is drawn. In the
// sit the leg may touch the bike only about where it touches it when riding (the points within RIDING_M of the riding
// pose's bones: the riding pose's own thighs lie on the seat's edges).
import { describe, test, expect, afterAll } from '@jest/globals';
import { loadBikes, rideAny } from '../helpers/bike-rig.js';

const game = loadBikes();
const { THREE, Vehicle } = game;
const K = Vehicle.PICKUP;
const MARGIN_M = 0.02, RIDING_M = 0.05, SAMPLE_M = 0.015, CELL = 0.05, STEP = 1 / 120;
// Every bike the player can ride: the detailed bikes (each rider's own) and each kind's file
const BIKES = [...Object.keys(game.BIKE_MODELS), ...Object.keys(game.BikeModels.MODELS)];

// The bike's drawn surface in its own axes, sampled, in a grid of CELL
function surface(v) {
    const group = v.group;
    group.updateMatrixWorld(true);
    const into = group.matrixWorld.clone().invert(), m = new THREE.Matrix4();
    const points = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const walk = (o) => {
        if (o === v.rider || !o.visible || (o.userData && o.userData.contactShadow)) return;
        if (o.isLOD) return walk(o.levels[0].object);
        if (o.isMesh) {
            m.multiplyMatrices(into, o.matrixWorld);
            const position = o.geometry.attributes.position, index = o.geometry.index;
            const count = index ? index.count : position.count;
            for (let n = 0; n + 2 < count; n += 3) {
                a.fromBufferAttribute(position, index ? index.getX(n) : n).applyMatrix4(m);
                b.fromBufferAttribute(position, index ? index.getX(n + 1) : n + 1).applyMatrix4(m);
                c.fromBufferAttribute(position, index ? index.getX(n + 2) : n + 2).applyMatrix4(m);
                const steps = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / SAMPLE_M));
                for (let i = 0; i <= steps; i++) for (let j = 0; i + j <= steps; j++) {
                    const u = i / steps, w = j / steps;
                    points.push(a.x + (b.x - a.x) * u + (c.x - a.x) * w, a.y + (b.y - a.y) * u + (c.y - a.y) * w, a.z + (b.z - a.z) * u + (c.z - a.z) * w);
                }
            }
        }
        for (const child of o.children) walk(child);
    };
    for (const child of group.children) walk(child);
    const cells = new Map();
    const key = (i, j, k) => `${i},${j},${k}`;
    for (let n = 0; n < points.length; n += 3) {
        const id = key(Math.floor(points[n] / CELL), Math.floor(points[n + 1] / CELL), Math.floor(points[n + 2] / CELL));
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id).push(n);
    }
    // The sample indices within `r` of the box [lo, hi]
    const near = (lo, hi, r, visit) => {
        for (let i = Math.floor((lo.x - r) / CELL); i <= Math.floor((hi.x + r) / CELL); i++)
            for (let j = Math.floor((lo.y - r) / CELL); j <= Math.floor((hi.y + r) / CELL); j++)
                for (let k = Math.floor((lo.z - r) / CELL); k <= Math.floor((hi.z + r) / CELL); k++) {
                    const list = cells.get(key(i, j, k));
                    if (list) for (const n of list) visit(n);
                }
    };
    return { points, near };
}

// The swing leg's parts as drawn: the thigh and the shin as capsules about the joints, the boot as its own box about
// the ankle (and the boot itself with the turn it has there, to read how it is turned later), each from its mesh in the riding pose
function legParts(v, side) {
    const leg = v.legs[side];
    const named = (name) => {
        const found = [];
        v.rider.traverse(o => { if (o.name === name) found.push(o); });
        return found.find(o => Math.sign(o.position.x) === side);
    };
    v.rider.updateMatrixWorld(true);
    const into = v.rider.matrixWorld.clone().invert();
    const verts = (object) => {
        const list = [], m = new THREE.Matrix4();
        object.traverse(o => {
            if (!o.isMesh) return;
            m.multiplyMatrices(into, o.matrixWorld);
            const position = o.geometry.attributes.position;
            for (let i = 0; i < position.count; i++) list.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(m));
        });
        return list;
    };
    const radius = (object, from, to) => {
        const line = new THREE.Line3(from, to), p = new THREE.Vector3();
        const r = verts(object).map(q => line.closestPointToPoint(q, true, p).distanceTo(q)).sort((x, y) => x - y);
        return r[Math.floor(r.length * 0.9)];
    };
    const rest = { root: leg.root.clone(), mid: leg.mid().clone(), end: leg.end.clone() };
    const box = new THREE.Box3().setFromPoints(verts(named('boot')));
    return {
        thigh: radius(named('thigh'), rest.root, rest.mid),
        shin: radius(named('shin'), rest.mid, rest.end),
        foot: named('boot'), footQ: named('boot').quaternion.clone(),
        boot: { lo: box.min.clone().sub(rest.end), hi: box.max.clone().sub(rest.end) }
    };
}

// Point to segment distance
const segment = (p, a, b) => {
    const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
    return a.clone().addScaledVector(ab, t).distanceTo(p);
};

// The leg against the bike at one moment: for each sample within reach, how far it is outside each part (m, negative
// inside), the least of them, and the samples within MARGIN_M
function gaps(v, side, parts, bike, skip) {
    const leg = v.legs[side], group = v.group;
    group.updateMatrixWorld(true);
    const toBike = group.matrixWorld.clone().invert().multiply(v.rider.matrixWorld);
    const toRider = toBike.clone().invert();
    const root = leg.root.clone().applyMatrix4(toBike), mid = leg.mid().clone().applyMatrix4(toBike), end = leg.at().clone().applyMatrix4(toBike);
    const ankle = leg.at().clone();
    let least = Infinity, part = null;
    const touched = new Set();
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    let now = '';
    const look = (gap, n) => {
        if (skip && skip.has(n)) return;
        if (gap < least) { least = gap; part = `${now} at bike (${bike.points.slice(n, n + 3).map(x => x.toFixed(2)).join(', ')})`; }
        if (gap < RIDING_M) touched.add(n);
    };
    for (const [a, b, r, name] of [[root, mid, parts.thigh, 'thigh'], [mid, end, parts.shin, 'shin']]) {
        now = name;
        const lo = a.clone().min(b), hi = a.clone().max(b);
        bike.near(lo, hi, r + RIDING_M, n => look(segment(p.set(bike.points[n], bike.points[n + 1], bike.points[n + 2]), a, b) - r, n));
    }
    // The boot: its box about the ankle, in the rider's axes, turned as the drawn boot is from how it rides
    const turn = parts.foot.quaternion.clone().multiply(parts.footQ.clone().invert()), back = turn.clone().invert();
    const { lo, hi } = parts.boot, corners = new THREE.Box3(lo, hi);
    const inBike = new THREE.Box3().setFromPoints([0, 1, 2, 3, 4, 5, 6, 7].map(i => new THREE.Vector3(i & 1 ? hi.x : lo.x, i & 2 ? hi.y : lo.y, i & 4 ? hi.z : lo.z).applyQuaternion(turn).add(ankle).applyMatrix4(toBike)));
    now = 'boot';
    bike.near(inBike.min, inBike.max, RIDING_M, n => {
        q.set(bike.points[n], bike.points[n + 1], bike.points[n + 2]).applyMatrix4(toRider).sub(ankle).applyQuaternion(back);
        const outside = corners.distanceToPoint(q);
        const inside = corners.containsPoint(q) ? -Math.min(q.x - lo.x, hi.x - q.x, q.y - lo.y, hi.y - q.y, q.z - lo.z, hi.z - q.z) : 0;
        look(outside > 0 ? outside : inside, n);
    });
    return { least, touched, end, part };
}

// The pick-up drawn at `t` as Vehicle.update draws a stopped bike (leaned onto its foot, Vehicle.updateFooting)
function drawAt(v, t) {
    v.pickup.t = t;
    v.group.position.set(0, 0, 0);
    v.group.rotation.set(0, 0, -Vehicle.LEFT * Vehicle.FOOT_LEAN);
    v.drawPickup();
    v.group.updateMatrixWorld(true);
}

const found = {};

describe('the leg-over clears every bike', () => {
    test.each(BIKES)('%s: the swing leg passes over the seat, the tail and the luggage, from either side', async (id) => {
        const v = await rideAny(game, id, true);
        v.speed = 0;
        v.position.set(0, 0, 0);
        v.yawAngle = 0;
        v.group.position.set(0, 0, 0);
        v.group.rotation.set(0, 0, 0);
        v.group.updateMatrixWorld(true);
        const bike = surface(v);
        found[id] = {};
        for (const lay of [1, -1]) {
            const low = lay > 0 ? -1 : 1, side = -low;
            v.rider.position.copy(v.riderBasePos);
            for (const limbs of [v.arms, v.legs]) for (const s of [-1, 1]) limbs[s].rest();
            const parts = legParts(v, side);
            v.beginPickup(lay, false);
            // The riding pose's own touches, which the sit may make
            drawAt(v, K.T);
            const riding = gaps(v, side, parts, bike, null).touched;
            let least = Infinity, swing = Infinity, when = null, where = null, last = null, jump = 0, jumpAt = 0;
            for (let t = K.raise; t <= K.T + 1e-9; t += STEP) {
                drawAt(v, t);
                const f = Vehicle.pickupFrame(t);
                const g = gaps(v, side, parts, bike, f.seat > 0 ? riding : null);
                if (g.least < least) { least = g.least; when = t; where = g.part; }
                if (t < K.seatFrom) swing = Math.min(swing, g.least);
                if (last && last.distanceTo(g.end) > jump) { jump = last.distanceTo(g.end); jumpAt = t; }
                last = g.end.clone();
            }
            const mount = v.pickupRig.mounts[low];
            found[id][lay] = { least, swing, when, where, jump, jumpAt, crossBehindHip: v.riderBasePos.z - mount.knots[1].z, footOverGround: mount.knots[1].y };
            v.pickup = null;
        }
        for (const lay of [1, -1]) {
            const r = found[id][lay];
            expect([id, lay, r.least >= MARGIN_M ? 'clear' : `${(r.least * 100).toFixed(1)} cm, ${r.where}, at ${r.when.toFixed(3)} s`]).toEqual([id, lay, 'clear']);
            // (no jump of the ankle: 6 cm in a 120th of a second at the most, 7 m/s, a quick swing of a leg)
            expect([id, lay, r.jump < 0.06]).toEqual([id, lay, true]);
        }
    });

    afterAll(() => {
        const rows = Object.entries(found).map(([id, sides]) => `${id.padEnd(22)} ${[1, -1].map(lay => sides[lay] ? `lay ${lay > 0 ? '+' : '-'}: least gap ${(sides[lay].least * 100).toFixed(1)} cm at ${sides[lay].when.toFixed(2)} s (${sides[lay].where}), before the sit ${(sides[lay].swing * 100).toFixed(1)} cm, crossing ${(sides[lay].crossBehindHip * 100).toFixed(0)} cm behind the seat, ankle ${(sides[lay].footOverGround * 100).toFixed(0)} cm up, step ${(sides[lay].jump * 100).toFixed(1)} cm at ${sides[lay].jumpAt.toFixed(3)} s` : '').join('; ')}`);
        console.log(`the leg-over's least gap to the bike, by bike:\n${rows.join('\n')}`);
    });
});
