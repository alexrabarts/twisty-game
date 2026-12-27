// The swing leg's way over each bike as the rider gets on (Vehicle.MOUNT_WAYS in js/vehicle.js): searched for here and
// written between the marks there, since the search takes seconds and a phone must not wait for it.
//   node --experimental-vm-modules tools/mount-ways.mjs            prints how much room each bike's way leaves
//   ... tools/mount-ways.mjs --write [bike ...]                    writes them (for the bikes named, or for all)
// The leg is the drawn one (Vehicle.mountPose, Vehicle.mountLeg) against every cell of the bike's surface, measured as
// tests/unit/world-pickup-legover.test.js measures it: the thigh and the shin as capsules, the boot as its box, and what
// the leg touches when he rides left out once he sits down. First the crossing, then the way down, of each the first in a
// list that starts with the plainest that keeps GAP off the bike, or the one with the most room
import { readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadBikes, rideAny } from '../tests/helpers/bike-rig.js';

// (a picture is only drawn on the bike, and nothing is drawn here)
globalThis.Image = class { decode() { return Promise.resolve(); } };

// (the boot's own 1 cm is for what stands between the points it is measured at)
const GAP = 0.032, THICK = [0.085, 0.07, 0.01], RIDING = 0.05, SEE = 0.14, FAST = 6.9, CELL = 0.024, THREADS = 6;
const file = new URL('../js/vehicle.js', import.meta.url);

// How far a point is from the bike's nearest filled cell, up to SEE: a grid worked out from each cell's neighbours, once
// forward and once back. `but` leaves cells out
function distances({ filled, fine, halfX, halfZ, fx, fy, fz }, but) {
    const most = Math.round(SEE * 1000), grid = new Uint8Array(filled.length).fill(most), layer = fx * fz;
    for (let n = 0; n < filled.length; n++) {
        if (!filled[n]) continue;
        const i = n % fx, j = Math.floor(n / fx) % fz, k = Math.floor(n / layer);
        if (!but || !but(-halfX + (i + 0.5) * fine, (k + 0.5) * fine, -halfZ + (j + 0.5) * fine)) grid[n] = 0;
    }
    const steps = [], costs = [];
    for (let k = -1; k <= 0; k++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (k * 9 + j * 3 + i < 0) {
        steps.push(k * layer + j * fx + i);
        costs.push(Math.hypot(i, j, k) * fine * 1000);
    }
    for (const sign of [1, -1]) for (let a = 1; a < fy - 1; a++) for (let b = 1; b < fz - 1; b++) for (let c = 1; c < fx - 1; c++) {
        const n = sign > 0 ? a * layer + b * fx + c : (fy - 1 - a) * layer + (fz - 1 - b) * fx + fx - 1 - c;
        let best = grid[n];
        if (best === 0) continue;
        for (let q = 0; q < steps.length; q++) best = Math.min(best, grid[n + sign * steps[q]] + costs[q]);
        grid[n] = best;
    }
    return (x, y, z) => {
        const i = Math.floor((x + halfX) / fine), j = Math.floor((z + halfZ) / fine), k = Math.floor(y / fine);
        return (i < 0 || j < 0 || k < 0 || i >= fx || j >= fz || k >= fy ? most : grid[k * layer + j * fx + i]) / 1000;
    };
}

const apart = (x, y, z, a, b) => {
    const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, u = Math.max(0, Math.min(1, ((x - a.x) * bx + (y - a.y) * by + (z - a.z) * bz) / (bx * bx + by * by + bz * bz)));
    return Math.hypot(x - a.x - bx * u, y - a.y - by * u, z - a.z - bz * u);
};

function search(game, rig, low, field) {
    const { THREE, Vehicle } = game, M = Vehicle.MOUNT, K = Vehicle.PICKUP, T = M.knots;
    const s = rig.mount, from = s.from, leg = rig.legs[-low], rest = s.rests[-low].clone(), mount = rig.mounts[low], p = new THREE.Vector3();
    const box = rig.boots[-low], sole = [];
    for (let x = 0; x <= 1.01; x += 0.25) for (let y = 0; y <= 1.01; y += 1 / 7) for (let z = 0; z <= 1.01; z += 0.125) sole.push(new THREE.Vector3(box.min.x + (box.max.x - box.min.x) * x, box.min.y + (box.max.y - box.min.y) * y, box.min.z + (box.max.z - box.min.z) * z));
    // The leg as he ends, on the peg or with the foot on the ground
    mount.knots.forEach(k => k.copy(rest));
    const end = Vehicle.mountLeg(rig, low, mount, s, { p: rig.basePos, q: rig.baseQ }, K.T);
    const riding = { hip: end.hip.clone(), knee: end.knee.clone(), end: end.end.clone(), boot: end.boot.clone().invert() };
    const full = distances(field.cells);
    const late = distances(field.cells, (x, y, z) => apart(x, y, z, riding.hip, riding.knee) < THICK[0] + RIDING || apart(x, y, z, riding.knee, riding.end) < THICK[1] + RIDING
        || box.distanceToPoint(p.set(x, y, z).sub(riding.end).applyQuaternion(riding.boot)) < RIDING);
    const poses = new Map();
    const poseAt = t => {
        const w = mount.way, key = `${w.tip},${w.rise},${w.over},${t}`;
        if (!poses.has(key)) {
            const o = Vehicle.mountPose(rig, low, from, w, t, rig.pose);
            poses.set(key, { p: o.p.clone(), q: o.q.clone() });
        }
        return poses.get(key);
    };
    // The least room round the leg from `t0` to `t1`; given up once it is under `least`
    // (the ankle no faster than FAST, or the leg is thrown and not swung)
    const calm = () => {
        const a = new THREE.Vector3(), b = new THREE.Vector3();
        Vehicle.mountAt(mount, s.start, T[0], a);
        for (let t = T[0]; t < T[6]; t += 0.008) {
            Vehicle.mountAt(mount, s.start, t + 0.008, b);
            if (a.distanceTo(b) > FAST * 0.008) return false;
            a.copy(b);
        }
        return true;
    };
    let where = '';
    const room = (t0, t1, least) => {
        if (!calm()) {
            where = 'too fast';
            return -1;
        }
        let worst = Infinity, inside = 0;
        const note = (gap, part, t) => {
            if (gap <= 0) inside++;
            if (gap < worst) { worst = gap; where = `${part} at ${t.toFixed(2)} s`; } };
        const step = 0.004, n = Math.floor((t1 - t0) / step);
        for (const [first, stride] of [[0, 24], [12, 24], [6, 12], [3, 6], [1, 3], [2, 3]]) for (let i = first; i <= n; i += stride) {
            const t = t0 + i * step, near = t > K.seatFrom ? late : full, l = Vehicle.mountLeg(rig, low, mount, s, poseAt(+t.toFixed(3)), t);
            const { hip, knee, end } = l;
            // (a bent knee that faces along the line from the hip to the ankle has no side to go to, and would jump)
            if (l.sure < 0.12) note(-0.1 + 0.1 * l.sure, 'knee', t);
            for (let k = 0; k <= 8; k++) {
                const u = k / 8, v = 1 - u;
                note(near(hip.x * v + knee.x * u, hip.y * v + knee.y * u, hip.z * v + knee.z * u) - THICK[0], 'thigh', t);
                note(near(knee.x * v + end.x * u, knee.y * v + end.y * u, knee.z * v + end.z * u) - THICK[1], 'shin', t);
            }
            if (worst <= least && least > 0) return worst;
            for (const q of sole) {
                p.copy(q).applyQuaternion(l.boot).add(end);
                note(near(p.x, p.y, p.z) - THICK[2], 'boot', t);
            }
            if (worst <= least && least > 0) return worst;
        }
        // (in the bike, a way with less of the leg in it is the better one)
        return worst <= 0 ? -0.0001 * inside : worst;
    };
    // The crossings, the plainest first: [the share of the leg's length], [m higher, the hips up by 0.6 of it], [the
    // knee's turn upward], [degrees tipped away], [m further out on the near side], [m higher there]
    const list = [];
    [0.92, 0.84, 0.76, 0.64, 0.52].forEach((long, a) => [0, 0.04, 0.08, 0.13, 0.18, 0.24].forEach((high, b) => [0.5, 0.1, 1.2].forEach((knee, c) => [12, 20, 28].forEach((tip, e) =>
        [0, 0.07, 0.14].forEach((out, g) => [0, 0.07, 0.14].forEach((lift, h) => list.push({ long, high, knee, tip, out, lift, cost: 1.5 * a + 0.7 * b + 0.3 * c + 0.7 * e + 0.5 * g + 0.4 * h })))))));
    const take = one => {
        Object.assign(mount.way, { tip: one.tip, rise: 0.6 * one.high, knee: one.knee });
        Vehicle.mountCross(rig, low, from, s, mount, one, poseAt);
    };
    const starts = [];
    for (const over of [0, 0.04, 0.08, 0.12]) {
        Object.assign(mount.way, { over, wide: 0 });
        // (a boot far over his hips is a kick and not a swing: over luggage the leg goes bent, in front of it, if it can)
        for (const one of list) {
            take(one);
            one.sum = one.cost + 25 * Math.max(0, mount.knots[1].y - from.hip.y - 0.35);
        }
        list.sort((a, b) => a.sum - b.sum);
        let best = null;
        for (const one of list) {
            take(one);
            const gap = room(T[0] + 0.004, T[3] + 0.04, Math.min(GAP, best ? best.gap : -Infinity));
            if (!best || gap > best.gap) best = { gap, one, where };
            if (gap >= GAP) break;
        }
        take(best.one);
        // The way down from there: beside the seat and in to its place from outside, over a floorboard's rim or down through
        // a scooter's step-through, or low out beside the seat behind the footrest
        const helds = [], ways = [], zc = mount.knots[1].z, mid = (mount.knots[2].y + rest.y) / 2;
        for (const y of [mid + 0.05, mid + 0.15, mid + 0.25]) for (const x of [0.44, 0.38, 0.52, 0.62]) for (const z of [(zc + rest.z) / 2 + 0.06, rest.z - 0.1]) helds.push([x, y, z]);
        for (const z of [rest.z - 0.12, rest.z - 0.24]) for (const x of [0.5, 0.62]) helds.push([x, rest.y + 0.2, z]);
        for (const [dx, up, back] of [[0.1, 0.1, 0.02], [0.16, 0.06, 0.02], [0.14, 0.18, 0.02], [0.06, 0.2, 0.02], [0.2, 0.28, 0.04], [0.3, 0.2, 0.04], [0.3, 0.38, 0.1], [0.02, 0.22, 0.02], [0.06, 0.12, 0.14], [0.2, 0.12, 0.14], [0.2, 0.2, 0.24], [0, 0.2, 0.14], [0, 0.04, 0.24], [-0.05, 0.24, 0.14], [0, 0.14, 0.24], [0, 0.28, 0.22], [0.05, 0.36, 0.3], [-0.05, 0.1, 0.18], [0.08, 0.05, 0.3], [-0.07, 0.2, 0.1], [-0.07, 0.12, 0.15], [-0.1, 0.25, 0.2], [-0.04, 0.12, 0.08]]) ways.push([Math.abs(rest.x) + dx, rest.y + up, rest.z - back]);
        let down = null;
        const others = new Map();
        search: for (const wide of [0, 0.5, 1, 1.6]) for (const way of ways) for (const held of helds) {
            mount.way.wide = wide;
            mount.knots[3].set(-low * held[0], held[1], held[2]);
            mount.knots[4].set(-low * way[0], way[1], way[2]);
            const gap = room(T[2], T[6] + 0.05, Math.min(GAP, others.has(way) ? others.get(way).gap : -Infinity));
            if (!down || gap > down.gap) down = { gap, where, row: [mount.way.tip, mount.way.rise, over, mount.way.knee, wide, ...mount.knots.slice(0, 5).flatMap(k => k.toArray())] };
            const other = others.get(way);
            if (!other || gap > other.gap) others.set(way, { gap, cross: best, down: { gap, where }, row: [mount.way.tip, mount.way.rise, over, mount.way.knee, wide, ...mount.knots.slice(0, 5).flatMap(k => k.toArray())] });
            if (gap >= GAP) break search;
        }
        const gap = Math.min(best.gap, down.gap);
        starts.push({ gap, cross: best, down, row: down.row.map(x => +x.toFixed(3)) }, ...[...others.values()].filter(o => o.gap !== down.gap));
        if (gap >= GAP) return Object.assign(starts.find(o => o.down === down), { where: gap === best.gap ? best.where : down.where });
    }
    starts.sort((a, b) => b.gap - a.gap);
    // A way that is still too near somewhere is moved a little at a time, any place of it, for as long as that helps
    // (the same numbers each time, so the same bike gives the same way)
    let seed = 1;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
    const put = row => {
        ['tip', 'rise', 'over', 'knee', 'wide'].forEach((key, i) => { mount.way[key] = row[i]; });
        for (let i = 0; i < 5; i++) mount.knots[i].fromArray(row, 5 + i * 3);
    };
    for (const found of starts) {
        put(found.row);
        found.gap = room(T[0] + 0.004, T[6] + 0.05, -Infinity);
        found.where = where;
        const first = [...found.row];
        for (let n = 0; n < 2500 && found.gap < GAP; n++) {
            const row = [...found.row], size = [0.05, 0.02, 0.008][n % 3], few = n % 2 ? 0.4 : -0.6;
            for (let i = 0; i < row.length; i++) {
                const far = i < 14 ? 0.15 : 0.3;
                if (random() < -few) continue;
                // (near where the search put it, so it stays the same swing: the last two places, on the way down, have more room)
                if (i > 4) row[i] = Math.max(first[i] - far, Math.min(first[i] + far, row[i] + random() * size));
                else if (i === 2) row[i] = Math.max(0, Math.min(0.12, row[i] + random() * 0.02));
                else if (i > 2) row[i] = Math.max(0, Math.min(1.6, row[i] + random() * 0.2));
            }
            put(row);
            const gap = room(T[0] + 0.004, T[6] + 0.05, found.gap);
            if (gap > found.gap) Object.assign(found, { gap, where, row: row.map(x => +x.toFixed(3)) });
        }
        if (found.gap >= GAP) return found;
    }
    return starts.reduce((a, b) => (b.gap > a.gap ? b : a));
}

async function ways(id) {
    const game = loadBikes(), { Vehicle, THREE } = game;
    const v = await rideAny(game, id, true), rows = [], said = [], short = [];
    v.speed = 0;
    v.position.set(0, 0, 0);
    v.yawAngle = 0;
    // The bike as it stands at a stop, leaned onto the foot he puts down
    v.group.position.set(0, 0, 0);
    v.group.rotation.set(0, 0, -Vehicle.LEFT * Vehicle.FOOT_LEAN);
    v.group.updateMatrixWorld(true);
    const field = Vehicle.mountField(v.bikeGroup && v.rider.parent !== v.group ? v.rider.parent : v.group, v.rider, CELL);
    for (const low of [-1, 1]) {
        v.beginPickup(-low, false);
        v.pickup.t = Vehicle.PICKUP.legFrom + 0.001;
        v.drawPickup();
        const { row, gap, where, cross, down } = search(game, v.pickupRig, low, field);
        rows.push(row);
        if (gap < GAP) short.push(`${id} ${low < 0 ? 'right' : 'left'}`);
        said.push(`${low < 0 ? 'right' : 'left '} ${(gap * 100).toFixed(1).padStart(5)} cm, ${where} (over ${(cross.gap * 100).toFixed(1)} ${cross.where}, down ${(down.gap * 100).toFixed(1)} ${down.where}; leg ${cross.one.long}, high ${cross.one.high}, tip ${cross.one.tip}, cost ${cross.one.sum.toFixed(1)})`);
        v.pickup = null;
        v.group.position.set(0, 0, 0);
        v.group.rotation.set(0, 0, -Vehicle.LEFT * Vehicle.FOOT_LEAN);
    }
    return { id, rows, short, said: `${id.padEnd(22)} ${said.join(`\n${' '.repeat(23)}`)}` };
}

if (!isMainThread) {
    ways(workerData).then(made => parentPort.postMessage(made));
} else {
    const args = process.argv.slice(2), write = args.includes('--write'), named = args.filter(a => !a.startsWith('--'));
    const game = loadBikes(), all = [...Object.keys(game.BIKE_MODELS), ...Object.keys(game.BikeModels.MODELS)];
    const queue = named.length ? [...named] : [...all], made = {};
    await Promise.all(Array.from({ length: THREADS }, async () => {
        while (queue.length) {
            const id = queue.shift();
            made[id] = await new Promise((done, fail) => new Worker(new URL(import.meta.url), { workerData: id }).once('message', done).once('error', fail));
            console.log(made[id].said);
        }
    }));
    if (write) {
        const text = readFileSync(file, 'utf8'), begin = '// mount-ways: begin\n', stop = '// mount-ways: end\n';
        const kept = game.Vehicle.MOUNT_WAYS;
        const rows = all.map(id => [id, made[id] ? made[id].rows : kept[id]]).filter(([, r]) => r).map(([id, r]) => `    ${id}: ${JSON.stringify(r)}`);
        writeFileSync(file, `${text.slice(0, text.indexOf(begin) + begin.length)}Vehicle.MOUNT_WAYS = Object.freeze({\n${rows.join(',\n')}\n});\n${text.slice(text.indexOf(stop))}`);
        console.log(`${rows.length} bikes written`);
    }
}
