// What a hit does to the two that meet (Wreck): momentum, spin, and how the energy is split into bounce and crush. Pure
// numbers, in the ground plane: x and z in metres, a yaw whose forward is (sin, cos), speeds in m/s.
const CrashPhysics = (() => {
    // A kind's weight (kg), footprint (m) and how hard its body is to crush (N/m: the force a metre of crush takes, as a
    // bike's narrow end finds it). A bike's own weight is its catalogue's (Vehicle.bikeKgOf)
    const KINDS = {
        bike: { kg: 200, length: 2.1, width: 0.8, stiff: 240e3 },
        hatchback: { kg: 1200, length: 4.3, width: 1.8, stiff: 520e3, roof: 1.5, bonnet: { long: 0.9, up: 1 } },
        estate: { kg: 1600, length: 4.7, width: 1.85, stiff: 560e3, roof: 1.5, bonnet: { long: 1.1, up: 1 } },
        van: { kg: 1700, length: 4.34, width: 1.84, stiff: 560e3, roof: 1.87, bonnet: { long: 0.7, up: 1.1 } },
        sports: { kg: 1450, length: 4.37, width: 1.91, stiff: 600e3, roof: 1.25, bonnet: { long: 1.3, up: 0.85 } },
        camper: { kg: 3300, length: 7, width: 2.3, stiff: 420e3, roof: 2.9 },
        coach: { kg: 15000, length: 12.4, width: 2.55, stiff: 700e3, roof: 3.9 },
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

    return { KINDS, kindOf, body, face, hit, bounce, severity };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { CrashPhysics };
