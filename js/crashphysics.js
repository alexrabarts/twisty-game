// What a hit does to the two that meet (Wreck): momentum, spin, and how the energy is split into bounce and crush. Pure
// numbers, in the ground plane: x and z in metres, a yaw whose forward is (sin, cos), speeds in m/s.
const CrashPhysics = (() => {
    // A kind's weight (kg), footprint (m) and how hard its body is to crush (N/m: the force a metre of crush takes, as a
    // bike's narrow end finds it). A bike's own weight is its catalogue's (Vehicle.bikeKgOf)
    // `shape`: a vehicle's outline from the side, as the models are, in convex pieces: [share of the width, its corners from the
    // front over the top to the back (m ahead of the middle, m over the road), which of its sides is the windscreen]. A van's nose is
    // lower here than it is drawn: it folds, and the bike's tank lifts its rider over the edge
    const KINDS = {
        bike: { kg: 200, length: 2.1, width: 0.8, stiff: 240e3 },
        hatchback: { kg: 1200, length: 4.3, width: 1.8, stiff: 520e3, shape: [[1, [[2.15, 0.15], [2.12, 0.74], [1.95, 0.86], [1.15, 1], [-2.2, 1], [-2.2, 0.15]]], [0.88, [[1.15, 0.96], [0.3, 1.45], [-0.4, 1.5], [-1.6, 1.49], [-2.15, 1]], 0]] },
        estate: { kg: 1600, length: 4.7, width: 1.85, stiff: 560e3, shape: [[1, [[2.35, 0.15], [2.35, 0.65], [2.12, 0.86], [1.15, 1], [-2.35, 1], [-2.35, 0.15]]], [0.88, [[1.15, 0.96], [0.3, 1.44], [-0.4, 1.48], [-1.8, 1.49], [-2.35, 1]], 0]] },
        van: { kg: 1700, length: 4.34, width: 1.84, stiff: 560e3, shape: [[1, [[2.17, 0.15], [2.16, 0.5], [1.9, 0.97], [1.4, 1.12], [-2.17, 1.14], [-2.17, 0.15]]], [0.94, [[1.4, 1.1], [0.77, 1.81], [0.1, 1.87], [-2.17, 1.87], [-2.17, 1.1]], 0]] },
        sports: { kg: 1450, length: 4.37, width: 1.91, stiff: 600e3, shape: [[1, [[2.18, 0.15], [2.17, 0.62], [1.95, 0.79], [0.6, 1], [-2.18, 1], [-2.18, 0.15]]], [0.85, [[0.6, 0.97], [0.1, 1.24], [-0.4, 1.28], [-1, 1.21], [-2.1, 0.99]], 0]] },
        camper: { kg: 3300, length: 7, width: 2.3, stiff: 420e3, shape: [[1, [[3.5, 0.2], [3.5, 0.9], [3.28, 1.18], [2.9, 1.37], [-3.5, 1.37], [-3.5, 0.2]]], [0.95, [[2.9, 1.3], [2.1, 2.05], [-3.5, 2.05], [-3.5, 1.3]], 0], [1, [[2.1, 2], [2, 2.55], [1.2, 2.83], [-0.2, 2.95], [-3.5, 2.95], [-3.5, 2]]]] },
        coach: { kg: 15000, length: 12.4, width: 2.55, stiff: 700e3, shape: [[1, [[6.2, 0.3], [6.2, 1.9], [5.85, 3.1], [5.45, 3.65], [5, 3.75], [-0.4, 3.91], [-6.2, 3.8], [-6.2, 0.3]], 1]] },
        // The cars of known shapes, measured off their models. An open one's second piece is its windscreen and who sits behind it
        coupe90: { kg: 1360, length: 4.45, width: 1.66, stiff: 540e3, shape: [[1, [[2.12, 0.15], [2.12, 0.56], [2.0, 0.76], [1.6, 0.86], [0.81, 0.97], [-2.33, 0.94], [-2.33, 0.15]]], [0.86, [[0.81, 0.9], [0.17, 1.31], [-0.45, 1.36], [-1.22, 1.33], [-2.29, 1.0]], 0]] },
        coupe00: { kg: 1430, length: 4.51, width: 1.75, stiff: 540e3, shape: [[1, [[2.15, 0.15], [2.15, 0.56], [2.04, 0.78], [1.66, 0.88], [0.91, 0.99], [-2.35, 0.96], [-2.35, 0.15]]], [0.86, [[0.91, 0.92], [0.2, 1.34], [-0.49, 1.4], [-1.22, 1.35], [-2.31, 1.01]], 0]] },
        saloon00: { kg: 1200, length: 4.36, width: 1.7, stiff: 520e3, shape: [[1, [[2.14, 0.15], [2.12, 0.58], [1.95, 0.76], [1.5, 0.89], [1.08, 0.95], [-2.2, 1.0], [-2.2, 0.15]]], [0.86, [[1.08, 0.93], [0.27, 1.36], [-0.35, 1.43], [-1.1, 1.37], [-2.14, 1.03]], 0]] },
        saloon05: { kg: 1480, length: 4.53, width: 1.78, stiff: 540e3, shape: [[1, [[2.15, 0.15], [2.13, 0.69], [1.93, 0.8], [1.43, 0.91], [0.83, 0.99], [-2.39, 0.97], [-2.39, 0.15]]], [0.86, [[0.83, 0.93], [0.17, 1.35], [-0.4, 1.42], [-1.25, 1.37], [-2.34, 1.03]], 0]] },
        tourer05: { kg: 1560, length: 4.54, width: 1.78, stiff: 540e3, shape: [[1, [[2.15, 0.15], [2.13, 0.69], [1.93, 0.8], [0.83, 0.99], [-2.2, 0.97], [-2.39, 0.93], [-2.39, 0.15]]], [0.86, [[0.83, 0.93], [0.17, 1.35], [-0.75, 1.44], [-2.05, 1.34], [-2.28, 1.02]], 0]] },
        saloon12: { kg: 1500, length: 4.62, width: 1.8, stiff: 540e3, shape: [[1, [[2.2, 0.15], [2.18, 0.67], [1.87, 0.83], [1.36, 0.93], [0.84, 1.0], [-2.42, 0.97], [-2.42, 0.15]]], [0.86, [[0.84, 0.93], [0.19, 1.35], [-0.51, 1.42], [-1.26, 1.35], [-2.37, 1.0]], 0]] },
        tourer12: { kg: 1580, length: 4.63, width: 1.8, stiff: 540e3, shape: [[1, [[2.2, 0.15], [2.18, 0.67], [1.87, 0.83], [1.36, 0.93], [0.84, 1.0], [-2.43, 0.96], [-2.43, 0.15]]], [0.86, [[0.84, 0.93], [0.19, 1.35], [-0.87, 1.43], [-2.15, 1.29], [-2.33, 1.01]], 0]] },
        hatch05: { kg: 1330, length: 4.23, width: 1.76, stiff: 540e3, shape: [[1, [[2.18, 0.15], [2.16, 0.71], [1.91, 0.85], [1.07, 1.04], [-1.87, 1.01], [-2.05, 0.94], [-2.05, 0.15]]], [0.86, [[1.07, 0.97], [0.25, 1.44], [-0.58, 1.49], [-1.74, 1.44], [-1.95, 1.06]], 0]] },
        popup: { kg: 980, length: 3.99, width: 1.68, stiff: 600e3, shape: [[1, [[1.94, 0.15], [1.92, 0.52], [1.62, 0.83], [0.6, 0.84], [-1.75, 0.83], [-2.04, 0.73], [-2.04, 0.15]]], [0.78, [[0.6, 0.8], [0.02, 1.15], [-0.28, 1.15], [-0.9, 0.93], [-1.2, 0.8]], 0]] },
        roadster: { kg: 1010, length: 3.94, width: 1.74, stiff: 600e3, shape: [[1, [[1.92, 0.15], [1.79, 0.63], [1.26, 0.82], [0.51, 0.87], [-1.87, 0.86], [-2.02, 0.75], [-2.02, 0.15]]], [0.78, [[0.51, 0.83], [-0.15, 1.22], [-0.45, 1.22], [-0.92, 0.96], [-1.22, 0.83]], 0]] },
        longnose: { kg: 1290, length: 4.04, width: 1.76, stiff: 600e3, shape: [[1, [[2.05, 0.15], [1.92, 0.69], [1.27, 0.87], [0.83, 0.91], [-1.56, 0.86], [-1.99, 0.75], [-1.99, 0.15]]], [0.78, [[0.61, 0.83], [-0.02, 1.22], [-0.32, 1.22], [-0.9, 0.96], [-1.2, 0.83]], 0]] },
        highrev: { kg: 1270, length: 4.17, width: 1.74, stiff: 600e3, shape: [[1, [[2.02, 0.15], [2.0, 0.55], [1.3, 0.78], [0.48, 0.89], [-1.99, 0.87], [-2.15, 0.86], [-2.15, 0.15]]], [0.86, [[0.48, 0.83], [0.2, 1.1], [-0.54, 1.27], [-0.99, 1.23], [-1.88, 0.9]], 0]] },
        flatsix: { kg: 1420, length: 4.46, width: 1.8, stiff: 600e3, shape: [[1, [[2.19, 0.15], [2.17, 0.58], [1.61, 0.84], [0.7, 0.95], [-1.78, 0.93], [-2.26, 0.72], [-2.26, 0.15]]], [0.86, [[0.7, 0.89], [0.15, 1.27], [-0.09, 1.3], [-0.68, 1.26], [-1.77, 0.96]], 0]] },
        flatsix96: { kg: 1320, length: 4.46, width: 1.76, stiff: 600e3, shape: [[1, [[2.19, 0.15], [2.17, 0.58], [1.61, 0.84], [0.7, 0.95], [-1.78, 0.93], [-2.26, 0.72], [-2.26, 0.15]]], [0.86, [[0.7, 0.89], [0.15, 1.27], [-0.09, 1.3], [-0.68, 1.26], [-1.77, 0.96]], 0]] },
        flatsix84: { kg: 1160, length: 4.29, width: 1.65, stiff: 520e3, shape: [[1, [[2.07, 0.25], [2.05, 0.55], [1.66, 0.82], [0.7, 0.92], [-1.7, 0.86], [-2.1, 0.6], [-2.18, 0.28]]], [0.84, [[0.63, 0.88], [0.11, 1.25], [-0.2, 1.3], [-0.85, 1.22], [-1.6, 0.9]], 0]] },
        midlight: { kg: 930, length: 3.82, width: 1.72, stiff: 600e3, shape: [[1, [[1.93, 0.15], [1.93, 0.42], [1.5, 0.65], [1.33, 0.7], [0.83, 0.77], [-1.89, 0.76], [-1.89, 0.15]]], [0.86, [[0.83, 0.72], [0.29, 1.02], [-0.11, 1.1], [-0.8, 1.04], [-1.6, 0.8]], 0]] },
        tiny: { kg: 600, length: 3.03, width: 1.38, stiff: 600e3, shape: [[1, [[1.45, 0.15], [1.43, 0.72], [1.32, 0.79], [0.71, 0.93], [-1.32, 0.88], [-1.58, 0.74], [-1.58, 0.15]]], [0.86, [[0.71, 0.83], [0.29, 1.3], [-0.25, 1.34], [-0.99, 1.28], [-1.38, 0.91]], 0]] },
        bubble: { kg: 930, length: 3.51, width: 1.63, stiff: 540e3, shape: [[1, [[1.82, 0.15], [1.74, 0.77], [1.5, 0.93], [1.03, 1.0], [-1.39, 1.0], [-1.69, 0.85], [-1.69, 0.15]]], [0.86, [[1.03, 0.96], [0.35, 1.41], [-0.27, 1.49], [-1.12, 1.43], [-1.46, 1.03]], 0]] },
        crossover: { kg: 1865, length: 4.68, width: 1.92, stiff: 560e3, shape: [[1, [[2.31, 0.24], [2.3, 0.76], [2.06, 0.94], [0.97, 1.12], [-2.1, 1.12], [-2.36, 0.74], [-2.36, 0.24]]], [0.86, [[0.97, 1.08], [0.25, 1.52], [-0.6, 1.6], [-1.66, 1.5], [-2.14, 1.14]], 0]] },
        offroader: { kg: 2050, length: 4.51, width: 1.79, stiff: 540e3, shape: [[1, [[2.07, 0.15], [2.07, 0.55], [2.05, 0.7], [1.94, 1.18], [0.64, 1.48], [-2.44, 1.37], [-2.44, 0.15]]], [0.86, [[0.64, 1.33], [0.48, 1.82], [-0.86, 1.94], [-2.18, 1.94], [-2.39, 1.43]], 0]] },
        // Somebody on their feet (Bystander): all the give there is, and no bike is dented by it
        person: { kg: 78, length: 0.36, width: 0.52, stiff: 12e3 },
        // What stands: a wall, a house, a rock
        wall: { kg: Infinity, length: 1, width: 1, stiff: 6e6 }
    };
    // Slow metal springs back and fast metal folds: the share of the closing speed given back, from `most` at a touch,
    // falling away over `overMs`, and never under `least`
    const BOUNCE = { most: 0.28, least: 0.05, overMs: 9 };
    // The rub along the face (a coefficient of friction), and the most either body folds (m)
    const RUB = 0.35, CRUSH_MOST_M = { bike: 0.42, other: 0.5 };
    // What gives way and comes back before anything folds (m): a bike's fork and tyre, a car's bumper. Under about
    // 7 m/s into a wall it is all there is to it
    const SLACK_M = { bike: 0.18, other: 0.05 };

    // The steepest bank each kind's nose and tail clear (degrees), measured off its model (tools/car-angles.mjs). The
    // off-roader's are the real type's, from memory: its model's bumper hangs lower. A bike's wheels lead everything
    const SLOPES = {
        hatchback: [19, 22], van: [20, 23], coach: [9, 9], sports: [9, 15], camper: [22, 10], coupe90: [19, 17], coupe00: [19, 15], saloon00: [16, 17], saloon05: [18, 15], tourer05: [18, 15], saloon12: [15, 14], tourer12: [15, 14], hatch05: [15, 19], popup: [20, 16], roadster: [15, 16], longnose: [15, 16], highrev: [14, 14], flatsix: [15, 14], flatsix96: [15, 14], flatsix84: [18, 14], midlight: [7, 13], tiny: [31, 19], bubble: [19, 28], crossover: [20, 22],
        offroader: [45, 34]
    };
    // A nose that only scrapes goes up with the car: it takes this much more than it clears to stop one
    const SCRAPES_DEG = 12;
    // The slope (rise over run) that stops a car of this kind that goes into it with its nose, its tail or its side
    const stopsAt = (kind, end) => {
        const row = SLOPES[kind] || SLOPES.hatchback, deg = end > 0 ? row[0] : end < 0 ? row[1] : 30;
        return Math.tan((deg + SCRAPES_DEG) * Math.PI / 180);
    };

    const kindOf = (name) => KINDS[name] || KINDS.hatchback;
    const bounce = (closing) => Math.max(BOUNCE.least, BOUNCE.most * Math.exp(-Math.max(0, closing) / BOUNCE.overMs));

    // A body for `hit`: `kg` over the kind's own where it is known
    function body(kind, { x, z, vx = 0, vz = 0, spin = 0, kg = null }) {
        const k = kindOf(kind), m = kg || k.kg;
        return { kind, x, z, vx, vz, spin, kg: m, stiff: k.stiff, turn: m * (k.length * k.length + k.width * k.width) / 12 };
    }

    // `a` and `b` meet at (x, z); (nx, nz) points out of b toward a. What each takes from it: {dvx, dvz, spin} for both,
    // the closing speed, the share given back, the energy that went into metal (J) and the crush of each (m)
    function hit(a, b, { x, z, nx, nz }) {
        const wa = 1 / a.kg, wb = Number.isFinite(b.kg) ? 1 / b.kg : 0;
        const ia = 1 / a.turn, ib = Number.isFinite(b.turn) ? 1 / b.turn : 0;
        const ra = { x: x - a.x, z: z - a.z }, rb = { x: x - b.x, z: z - b.z };
        // (a turn w about the world's up moves the point r by (w rz, -w rx))
        const vx = a.vx + a.spin * ra.z - b.vx - b.spin * rb.z, vz = a.vz - a.spin * ra.x - b.vz + b.spin * rb.x;
        const closing = -(vx * nx + vz * nz);
        const none = { dvx: 0, dvz: 0, spin: 0, crush: 0 };
        if (!(closing > 0)) return { closing, back: 0, energy: 0, a: { ...none }, b: { ...none } };
        const arm = (r, ax, az) => r.z * ax - r.x * az;
        const ease = (ax, az) => wa + wb + ia * arm(ra, ax, az) ** 2 + ib * arm(rb, ax, az) ** 2;
        const back = bounce(closing), heavy = 1 / ease(nx, nz);
        const push = (1 + back) * closing * heavy;
        const tx = -nz, tz = nx, along = vx * tx + vz * tz;
        const rub = Math.max(-RUB * push, Math.min(RUB * push, -along / ease(tx, tz)));
        const jx = nx * push + tx * rub, jz = nz * push + tz * rub;
        // The same force folds both, so the softer one takes the more of it
        const energy = 0.5 * heavy * closing * closing * (1 - back * back);
        const share = b.stiff / (a.stiff + b.stiff);
        const crush = (body, part) => {
            const own = body.kind === 'bike' ? 'bike' : 'other';
            return Math.max(0, Math.min(CRUSH_MOST_M[own], Math.sqrt(2 * energy * part / body.stiff) - SLACK_M[own]));
        };
        return {
            closing, back, energy,
            a: { dvx: jx * wa, dvz: jz * wa, spin: ia * arm(ra, jx, jz), crush: crush(a, share) },
            b: { dvx: -jx * wb, dvz: -jz * wb, spin: -ib * arm(rb, jx, jz), crush: wb ? crush(b, 1 - share) : 0 }
        };
    }

    // Where `a`, on its heading, meets `b`: the point, the face of b it came through ((nx, nz) out of b toward a) and how
    // deep they are in each other. At speed one step takes two boxes deep into each other both ways, so the face is the
    // one it came through last: by the time each way has taken, not by the depth
    function face(a, aYaw, b, bYaw) {
        const A = kindOf(a.kind), B = kindOf(b.kind), sin = Math.sin(aYaw), cos = Math.cos(aYaw), fx = Math.sin(bYaw), fz = Math.cos(bYaw);
        const same = Math.abs(sin * fx + cos * fz), cross = Math.abs(sin * fz - cos * fx), l = B.length / 2, w = B.width / 2;
        const dx = a.x - b.x, dz = a.z - b.z, along = dx * fx + dz * fz, side = dx * fz - dz * fx;
        const va = (a.vx - b.vx) * fx + (a.vz - b.vz) * fz, vs = (a.vx - b.vx) * fz - (a.vz - b.vz) * fx;
        const deepA = l + (same * A.length + cross * A.width) / 2 - Math.abs(along), deepS = w + (cross * A.length + same * A.width) / 2 - Math.abs(side);
        const since = (deep, speed, at) => (speed * Math.sign(at || 1) < -0.2 ? Math.max(0, deep) / Math.abs(speed) : Infinity);
        const s = since(deepS, vs, side), t = since(deepA, va, along);
        const beside = s === t ? deepS < deepA : s < t, sign = (beside ? side : along) >= 0 ? 1 : -1;
        // (the end of `a` nearer to b, held to b's own face)
        const reach = A.length / 2 * (sin * dx + cos * dz > 0 ? -1 : 1), px = dx + sin * reach, pz = dz + cos * reach;
        const pa = beside ? Math.max(-l, Math.min(l, px * fx + pz * fz)) : l * sign, ps = beside ? w * sign : Math.max(-w, Math.min(w, px * fz - pz * fx));
        return { nx: (beside ? fz : fx) * sign, nz: (beside ? -fx : fz) * sign, x: b.x + fx * pa + fz * ps, z: b.z + fz * pa - fx * ps, deep: Math.min(deepA, deepS) };
    }

    // How bad it was, 0 to 1, from the crush: what the pieces, the sparks and the slow motion go by. A dent of a few
    // centimetres is none of that
    const severity = (crush) => Math.max(0, Math.min(1, (crush - 0.05) / 0.35));

    // Each piece of a kind's shape as planes [nx (to the side), ny, nz (ahead), d, glass]: inside is under all of them
    const planes = (kind) => {
        const k = kindOf(kind);
        if (!k.shape) return null;
        return k.planes || (k.planes = k.shape.map(([share, corners, glass = -1]) => {
            const w = k.width / 2 * share, list = [[1, 0, 0, w, false], [-1, 0, 0, w, false]];
            corners.forEach(([z, y], i) => {
                const [z2, y2] = corners[(i + 1) % corners.length], l = Math.hypot(z2 - z, y2 - y), ny = (z - z2) / l, nz = (y2 - y) / l;
                list.push([0, ny, nz, ny * y + nz * z, i === glass]);
            });
            return list;
        }));
    };

    // Where a ball of `radius` at (x to the side, y over the road, z ahead) that goes at (vx, vy, vz) past a vehicle of `kind`
    // is in it: {n: the plane it came in through, deep, key}, or null. `key` from the last answer keeps to that plane
    function touch(kind, x, y, z, radius, vx, vy, vz, key = -1) {
        const pieces = planes(kind);
        let best = null;
        if (pieces) for (let p = 0; p < pieces.length; p++) {
            let least = Infinity, on = -1, deep = 0, out = false;
            const list = pieces[p];
            for (let i = 0; i < list.length; i++) {
                const [nx, ny, nz, d] = list[i], far = d + radius - (nx * x + ny * y + nz * z);
                if (far <= 0) { out = true; break; }
                // (how long ago it went through this one: the last it went through is the one it met. Never out by the floor)
                const ago = ny < -0.5 ? Infinity : p * 100 + i === key ? -1 : far / Math.max(0.5, -(nx * vx + ny * vy + nz * vz));
                if (ago < least) { least = ago; on = i; deep = far; }
            }
            // (in two of them at once, out of the one it is deeper in first)
            if (!out && on >= 0 && (!best || deep > best.deep)) best = { n: list[on], deep, key: p * 100 + on };
        }
        return best;
    }

    return { touch, KINDS, SLOPES, stopsAt, kindOf, body, face, hit, bounce, severity };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { CrashPhysics };
