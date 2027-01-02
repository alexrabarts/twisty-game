// CarTumble: the car to drive once it is no longer on its wheels. CarPhysics (js/world/drivecar.js) leans its body by small
// angles on four springs, which cannot turn over; this is a free body with a whole rotation, standing on points of its
// wheels, bumpers, sides and roof. It takes over when the car tips or turns in the air, and hands back when it is on its
// wheels again. No THREE, so the tests run it alone.
//
// Axes of the car: x to its left, y up, z ahead, from the middle of its weight. Rotations are quaternions [x, y, z, w]
class CarTumble {
    static get RULE() {
        return Object.freeze({
            // What of the car meets the ground: wheels (they roll), then bumpers, sills, bonnet, tail and roof
            wheels: [[0.84, -0.47, 1.457], [-0.84, -0.47, 1.457], [0.87, -0.47, -0.893], [-0.87, -0.47, -0.893]],
            shell: [[0.78, -0.2, 2.35], [-0.78, -0.2, 2.35], [0.82, -0.15, -1.85], [-0.82, -0.15, -1.85], [0.9, 0.05, 0.5], [-0.9, 0.05, 0.5], [0.76, 0.28, 1.7], [-0.76, 0.28, 1.7], [0.78, 0.38, -1.3], [-0.78, 0.38, -1.3],
                [0.56, 0.8, 0.45], [-0.56, 0.8, 0.45], [0.56, 0.78, -0.45], [-0.56, 0.78, -0.45]],
            // A point's push out of the ground (N/m), what it takes going in and coming out (N s/m: metal does not spring back)
            push: 1.5e5, damp: [1.1e4, 2.5e3], most: 1.6e5,
            // Rubbing: metal and glass on the road, a tyre across itself, a tyre along itself
            rub: 0.5, grip: 0.95, rolls: 0.04,
            drag: 0.5, steps: 8,
            // On its wheels again: this upright (cos), turning slower than this (rad/s), for so long (s)
            upright: 0.93, calm: 1.1, calmS: 0.12,
            // It lies still: m/s and rad/s
            stillMs: 0.5, stillTurn: 0.3
        });
    }

    static mul([ax, ay, az, aw], [bx, by, bz, bw]) {
        return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
    }

    // The rotation of a car turned by yaw, then pitch (nose down), then roll (left up): three.js's order YXZ
    static from(yaw, pitch, roll) {
        const half = (a, i) => { const q = [0, 0, 0, Math.cos(a / 2)]; q[i] = Math.sin(a / 2); return q; };
        return CarTumble.mul(CarTumble.mul(half(yaw, 1), half(pitch, 0)), half(roll, 2));
    }

    static turn([x, y, z, w], [a, b, c]) {
        const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
        return [a + w * tx + y * tz - z * ty, b + w * ty + z * tx - x * tz, c + w * tz + x * ty - y * tx];
    }

    static back(q, v) { return CarTumble.turn([-q[0], -q[1], -q[2], q[3]], v); }

    // The points of RULE on a car of this size (`C`: CarPhysics.specOf): the wheels where its axles are, the shell out to its
    // own bumpers, sides and roof
    static pointsOf(C) {
        const R = CarTumble.RULE, front = C.wheelbase * (1 - C.frontShare), rear = front - C.wheelbase, wide = C.trackFront / 1.486, [, nose, , tail] = C.ends || [0, 0.893, 0, 0.957], roof = ((C.roofM || 1.27) - C.heightM) / 0.8;
        const wheels = R.wheels.map(([x, , z]) => [Math.sign(x) * (z > 0 ? C.trackFront : C.trackRear) / 2 + Math.sign(x) * 0.1 * wide, -C.heightM, z > 0 ? front : rear]);
        const along = z => z > 1.457 ? front + (z - 1.457) / 0.893 * nose : z < -0.893 ? rear + (z + 0.893) / 0.957 * tail : rear + (z + 0.893) / 2.35 * C.wheelbase;
        return [...wheels, ...R.shell.map(([x, y, z]) => [x * wide, y > 0 ? y * roof : y * C.heightM / 0.47, along(z)])];
    }

    // `P`: a CarPhysics, as it is at this moment
    constructor(P) {
        const C = P.spec, way = P.way();
        this.points = CarTumble.pointsOf(C);
        // (a light car's metal gives with less: the numbers of RULE are the black coupe's)
        this.stiff = C.kg / 1420;
        this.kg = C.kg;
        this.turns = [C.pitchTurn, C.yawTurn, C.rollTurn];
        this.q = CarTumble.from(P.yaw, P.pitch, P.roll);
        this.p = [P.x, P.y, P.z];
        this.v = [way.x, P.vy, way.z];
        // (each rate about its own axis: yaw about the world's up, pitch about the car's left before it rolls, roll about its nose)
        const nose = CarTumble.turn(this.q, [0, 0, 1]), left = [Math.cos(P.yaw), 0, -Math.sin(P.yaw)];
        this.w = [0, 1, 2].map(i => left[i] * P.pitchV + nose[i] * P.rollV + (i === 1 ? P.turn : 0));
        this.told = P.turn;
        this.t = this.calmS = this.stillS = 0;
        this.touching = 0;
        this.hardest = 0;
    }

    // Throws it: a push (m/s) and a turn (rad/s), both in the world's axes
    kick(push, turn) {
        for (let i = 0; i < 3; i++) { this.v[i] += push[i]; this.w[i] += turn[i]; }
    }

    get up() { return 1 - 2 * (this.q[0] ** 2 + this.q[2] ** 2); }

    // One step of the game. `height(x, z)` is the ground. Returns true when the car is on its wheels again
    step(dt, height, grip = 1) {
        const R = CarTumble.RULE, n = R.steps, h = dt / n, { p, v, w } = this, points = this.points;
        // The ground under each point, as a plane for this step: its height where the point will be, and how it leans
        const g = (x, z) => { const y = height(x, z); return Number.isFinite(y) ? y : p[1] - 5; };
        const e = 1.2, sx = Math.max(-2, Math.min(2, (g(p[0] + e, p[2]) - g(p[0] - e, p[2])) / (2 * e))), sz = Math.max(-2, Math.min(2, (g(p[0], p[2] + e) - g(p[0], p[2] - e)) / (2 * e))), long = Math.hypot(sx, 1, sz);
        const normal = [-sx / long, 1 / long, -sz / long];
        const under = points.map((at) => {
            const r = CarTumble.turn(this.q, at), x = p[0] + r[0] + v[0] * dt / 2, z = p[2] + r[2] + v[2] * dt / 2;
            return { x, z, y: g(x, z) };
        });
        let wheels = 0;
        this.hardest = 0;
        for (let k = 0; k < n; k++) {
            const force = [0, -9.81 * this.kg, 0], twist = [0, 0, 0], fast = Math.hypot(...v);
            for (let i = 0; i < 3; i++) force[i] -= R.drag * fast * v[i];
            wheels = 0;
            this.touching = 0;
            const ahead = CarTumble.turn(this.q, [0, 0, 1]);
            points.forEach((at, i) => {
                const r = CarTumble.turn(this.q, at), u = under[i], floor = u.y + sx * (p[0] + r[0] - u.x) + sz * (p[2] + r[2] - u.z);
                const deep = (floor - p[1] - r[1]) * normal[1];
                if (!(deep > 0)) return;
                const s = [v[0] + w[1] * r[2] - w[2] * r[1], v[1] + w[2] * r[0] - w[0] * r[2], v[2] + w[0] * r[1] - w[1] * r[0]];
                const into = -(s[0] * normal[0] + s[1] * normal[1] + s[2] * normal[2]);
                const N = this.stiff * Math.max(0, Math.min(R.most, R.push * Math.min(deep, 0.6) + R.damp[into > 0 ? 0 : 1] * into));
                this.touching++;
                if (i > 3 && into > this.hardest) { this.hardest = into; this.hit = at; }
                const over = s.map((each, j) => each + into * normal[j]);
                let f;
                if (i < 4) {
                    wheels++;
                    const along = over[0] * ahead[0] + over[1] * ahead[1] + over[2] * ahead[2], across = over.map((each, j) => each - along * ahead[j]), pace = Math.hypot(...across);
                    f = across.map((each, j) => -N * grip * R.grip * each / Math.max(0.4, pace) - N * R.rolls * Math.tanh(along) * ahead[j]);
                } else {
                    const pace = Math.hypot(...over);
                    f = over.map(each => -N * R.rub * each / Math.max(0.4, pace));
                }
                for (let j = 0; j < 3; j++) { f[j] += N * normal[j]; force[j] += f[j]; }
                twist[0] += r[1] * f[2] - r[2] * f[1];
                twist[1] += r[2] * f[0] - r[0] * f[2];
                twist[2] += r[0] * f[1] - r[1] * f[0];
            });
            // Its turning, about its own axes (it turns over about its length sooner than end over end)
            const I = this.turns, b = CarTumble.back(this.q, w), m = CarTumble.back(this.q, twist);
            const next = [b[0] + h * (m[0] - (I[2] - I[1]) * b[1] * b[2]) / I[0], b[1] + h * (m[1] - (I[0] - I[2]) * b[2] * b[0]) / I[1], b[2] + h * (m[2] - (I[1] - I[0]) * b[0] * b[1]) / I[2]].map(each => Math.max(-14, Math.min(14, each)));
            const world = CarTumble.turn(this.q, next);
            for (let i = 0; i < 3; i++) { w[i] = world[i]; v[i] += h * force[i] / this.kg; p[i] += h * v[i]; }
            const spin = CarTumble.mul([w[0], w[1], w[2], 0], this.q), q = this.q.map((each, i) => each + spin[i] * h / 2), size = Math.hypot(...q);
            this.q = q.map(each => each / size);
        }
        this.t += dt;
        // (sheet metal that gives takes the last of the rocking)
        if (this.touching > 1 && Math.hypot(...v) < 1.5) for (let i = 0; i < 3; i++) w[i] *= Math.exp(-3 * dt);
        const turning = Math.hypot(...w);
        this.calmS = wheels >= 3 && this.up > R.upright * normal[1] && turning < R.calm ? this.calmS + dt : 0;
        this.stillS = this.touching > 1 && Math.hypot(...v) < R.stillMs && turning < R.stillTurn ? this.stillS + dt : 0;
        return this.calmS > R.calmS;
    }

    // Yaw, pitch and roll as CarPhysics has them
    angles() {
        const nose = CarTumble.turn(this.q, [0, 0, 1]), left = CarTumble.turn(this.q, [1, 0, 0]), up = CarTumble.turn(this.q, [0, 1, 0]);
        return { yaw: Math.atan2(nose[0], nose[2]), pitch: Math.asin(Math.max(-1, Math.min(1, -nose[1]))), roll: Math.atan2(left[1], up[1]) };
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { CarTumble };
