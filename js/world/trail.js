// What a mountain bike trail is built of (WorldTour.TRAILS): earth and timber berms on its bends, shaped jumps, rollers,
// plank decks, drops and kickers on its straights, a trestle under its bridge, and the course's banners, flags, markers
// and arrow boards. Everything that is ridden is one height over the trail at a place along it and across it (`rise`):
// the mesh is laid on it and the bicycle rides on it (Vehicle.freeZone), so the two cannot differ
class TrailWorks {
    // Metres. `wide`: a way this narrow is the trail's own, a wider one a road it runs along or over.
    static get RULE() {
        return TrailWorks.rule || (TrailWorks.rule = Object.freeze({
            wide: 2.6, clearM: 9, strandM: 3.4, chunkM: 160, seenM: 420,
            bend: { radius: 24, turnDeg: 35, woodDeg: 95 },
            // the corners where tyres have worn a rut: it starts and ends within rampM of the bend
            dug: { radius: 32, turnDeg: 20, rampM: 5 },
            // the berm's section: it rises from q0 to its crest qc, and falls at `back` behind it
            berm: { q0: 0.35, qc: 2.5, top: 0.4, high: 1.05, back: 0.9, taper: 5, out: 3 },
            wood: { q0: 0.45, qc: 2.9, top: 0.05, high: 1.75, back: 0, taper: 4, out: 3.5 },
            gapM: 26, fromM: 30, markerM: 150, backM: 60,
            draw: { inM: 1.3, outM: 2.8, aheadM: 2.6, aheadS: 0.55, keeps: 0.6, bermM: 1.1, gain: 7, most: 0.8, leanDeg: 42, crossDeg: 50, leastMs: 2, yields: 0.5, bank: 0.9, bankM: 1.2 },
            // A tyre climbs a timber edge of stepM and no more, and is let out of one it is less than deepM into, or underM and more under. `bendM`: how
            // tight a berm's section is, which is how hard it turns a rider who runs up it
            edge: { stepM: 0.22, deepM: 0.5, skinM: 0.12, underM: 0.5 }, bendM: 1.5
        }));
    }

    // The jumps and decks in the order they come down a trail. `m`: the length each needs on a straight, with its run-out
    static get KINDS() {
        return TrailWorks.kinds || (TrailWorks.kinds = Object.freeze({
            rollers: { m: 24, earth: true, half: 1.25 },
            boards: { m: 26, half: 0.85 },
            table: { m: 20, earth: true, half: 1.5, high: 0.75, kick: 5, flat: 5, land: 7 },
            drop: { m: 22, half: 0.95 },
            kicker: { m: 24, half: 0.85 },
            long: { m: 34, earth: true, half: 1.7, high: 0.95, kick: 6.5, flat: 9, land: 11 }
        }));
    }

    static row(stage) {
        return stage && typeof WorldTour !== 'undefined' && WorldTour.TRAILS ? WorldTour.TRAILS.find(t => t.id === stage.id) || null : null;
    }

    // The works of a stage that is a trail, or null
    static make(env) {
        const row = TrailWorks.row(env.stage);
        return row ? new TrailWorks(env, row) : null;
    }

    constructor(env, row) {
        this.env = env;
        this.route = env.route;
        this.row = row;
        const wide = TrailWorks.RULE.wide;
        for (const p of this.route.points) if (p.width <= wide) {
            p.trail = true;
            p.bits |= 32;
            if (p.flags && typeof WorldRoute !== 'undefined') p.flags = WorldRoute.flagsOf(p.bits & 255);
        }
        this.from = env.startS;
        this.to = env.endS;
        this.bends = TrailWorks.bendsOf(this.route.points);
        this.list = this.plan();
        this.ruts = TrailWorks.bendsOf(this.route.points, TrailWorks.RULE.dug);
        // (by the 8 m of the trail each lies on)
        this.cells = new Map();
        this.list.forEach(f => { for (let c = Math.floor(f.s0 / 8); c <= Math.floor(f.s1 / 8); c++) (this.cells.get(c) || this.cells.set(c, []).get(c)).push(f); });
        this.falling = [];
        this.solids = [];
        this.chunks = [];
        for (let s = this.from; s < this.to; s += TrailWorks.RULE.chunkM) this.chunks.push({ s0: s, s1: Math.min(this.to, s + TrailWorks.RULE.chunkM), group: null });
        this.group = typeof THREE !== 'undefined' ? new THREE.Group() : null;
        if (this.group) this.group.name = 'world-trail';
    }

    // The bends that take a berm: {s0, s1, turn (radians, + to the rider's left), radius}
    static bendsOf(points, B = TrailWorks.RULE.bend) {
        const out = [];
        const step = i => { const d = points[i + 1].heading - points[i].heading; return Math.atan2(Math.sin(d), Math.cos(d)); };
        for (let i = 0; i + 1 < points.length; i++) {
            const tight = k => k + 1 < points.length && Math.abs(step(k)) * B.radius > points[k + 1].s - points[k].s;
            if (!tight(i)) continue;
            const sign = Math.sign(step(i));
            let j = i, turn = 0;
            while (tight(j) && Math.sign(step(j)) === sign) turn += step(j++);
            const s0 = points[i].s, s1 = points[j].s;
            if (Math.abs(turn) >= B.turnDeg * Math.PI / 180) out.push({ s0, s1, turn, radius: (s1 - s0) / Math.abs(turn) });
            i = j - 1;
        }
        return out;
    }

    place(s, u = 0) {
        const p = this.route.sample(s, {});
        return { x: p.x + Math.cos(p.heading) * u, y: p.y, z: p.z - Math.sin(p.heading) * u, heading: p.heading };
    }

    // Whether (s, u) keeps clear of every other part of the ride: a switchback's berm is not laid over the leg below it
    clear(s, u, apart = 14) {
        const at = this.place(s, u), pts = this.route.points, near = TrailWorks.RULE.strandM;
        for (let i = Math.max(0, this.route.indexAt(Math.max(0, s - 160))); i < pts.length && pts[i].s < s + 160; i++) {
            if (Math.abs(pts[i].s - s) < apart) continue;
            if (Math.hypot(pts[i].x - at.x, pts[i].z - at.z) < near) return false;
        }
        return true;
    }

    plan() {
        const R = TrailWorks.RULE, K = TrailWorks.KINDS, pts = this.route.points, list = [], shut = [];
        // Shut to all works: where the trail is a road, on a structure, or crosses another way
        for (let i = 0; i + 1 < pts.length; i++) if (!pts[i].trail || pts[i].bits & 7) shut.push([pts[i].s - R.clearM, pts[i + 1].s + R.clearM]);
        for (const j of (this.env.graph && this.env.graph.junctions) || []) for (const pass of j.passes || []) shut.push([pass.sIn - R.clearM, (pass.sOut ?? pass.sIn) + R.clearM]);
        const open = (a, b) => a > this.from + R.fromM - 20 && b < this.to - 25 && !shut.some(([p, q]) => a < q && b > p);
        for (const bend of this.bends) {
            const outer = -Math.sign(bend.turn), deg = Math.abs(bend.turn) * 180 / Math.PI;
            const wooden = deg >= R.bend.woodDeg && list.filter(f => f.kind === 'berm').length % 3 === 1, S = wooden ? R.wood : R.berm;
            const s0 = bend.s0 - S.out, s1 = bend.s1 + S.out;
            if (!open(s0, s1)) continue;
            let ok = true;
            for (let s = s0; s <= s1 && ok; s += 1.5) ok = this.clear(s, outer * (S.qc + 0.6));
            if (ok) list.push({ kind: 'berm', wooden, s0, s1, outer, S, turn: bend.turn });
        }
        // The straights between the bends, each filled from its start
        const order = ['rollers', 'boards', 'table', 'drop', 'boards', 'table', 'kicker'], fast = ['long', 'boards', 'drop', 'rollers', 'long', 'kicker', 'table'];
        const edges = [this.from + R.fromM, ...this.bends.flatMap(b => [b.s0 - 9, b.s1 + 7]), this.to - 30];
        let k = 0;
        for (let e = 0; e + 1 < edges.length; e += 2) {
            const long = edges[e + 1] - edges[e] > 400, set = long ? fast : order;
            for (let s = edges[e]; s < edges[e + 1];) {
                const fall = (this.place(s).y - this.place(Math.min(this.to, s + 20)).y) / 20;
                // (on a slope this steep the trail alone is enough)
                const kind = fall > 0.3 ? null : [0, 1, 2, 3].map(q => set[(k + q) % set.length]).find(name => s + K[name].m <= edges[e + 1] && open(s, s + K[name].m) && (name !== 'drop' || (fall > 0.07 && fall < 0.28)));
                const f = kind && this.feature(kind, s, fall);
                if (!f) { s += 4; continue; }
                list.push(f);
                k++;
                s += K[kind].m + R.gapM + (long ? 22 : 0);
            }
        }
        return list.sort((a, b) => a.s0 - b.s0);
    }

    // One jump or deck that starts at s on a trail that falls `fall` a metre: {kind, s0, s1, half, h(m along it, height of
    // the trail there) its height over the trail}
    feature(kind, s, fall) {
        const K = TrailWorks.KINDS[kind], base = { kind, s0: s, half: K.half, earth: !!K.earth }, soft = t => t * t * (3 - 2 * t);
        if (kind === 'rollers') return { ...base, s1: s + 21, h: m => 0.4 * Math.sin(Math.PI * m / 7) ** 2 };
        if (kind === 'table' || kind === 'long') {
            const a = K.kick, b = a + K.flat, c = b + K.land;
            return { ...base, s1: s + c, lip: a, h: m => K.high * (m < a ? (m / a) ** 1.5 : m < b ? 1 : soft(Math.max(0, (c - m) / K.land))) };
        }
        if (kind === 'boards') return { ...base, s1: s + 20, h: m => 0.38 * Math.min(1, m / 2.5, (20 - m) / 2.5) };
        if (kind === 'drop') {
            // (a deck that runs out level while the trail falls away under it, and stops)
            const m1 = Math.max(7, Math.min(13, 1.15 / fall)), y0 = this.place(s).y;
            return { ...base, s1: s + m1, h: (m, y) => Math.max(0.04, y0 + 0.05 - 0.01 * m - y) };
        }
        if (kind === 'kicker') return { ...base, s1: s + 19, half: 0.85, h: m => (m < 3.4 ? 0.75 * (m / 3.4) ** 1.4 : m < 9 ? 0 : 0.65 * Math.sin(Math.PI * Math.min(1, (m - 9) / 10)) ** 1.5), hump: 9 };
        return null;
    }

    // The height over the trail's own (`roadY`) of what is built at s, u metres to the rider's left: 0 and no more where
    // nothing is. Behind a berm's crest it goes on down below 0 (the higher of it and the land is the ground)
    rise(s, u, roadY) {
        const near = this.cells.get(Math.floor(s / 8));
        let top = 0;
        if (near) for (const f of near) if (s >= f.s0 && s <= f.s1) { const y = this.over(f, s, u, roadY); if (y !== null && (y > top || top === 0)) top = y; }
        return top;
    }

    over(f, s, u, roadY) {
        if (f.kind === 'berm') {
            const S = f.S, q = u * f.outer, t = Math.min(1, (s - f.s0) / S.taper, (f.s1 - s) / S.taper);
            if (q <= S.q0) return null;
            const high = S.high * Math.max(0, t) ** 0.8;
            if (q <= S.qc) return high * ((q - S.q0) / (S.qc - S.q0)) ** 1.7;
            if (q <= S.qc + S.top) return high;
            return S.back && q < S.qc + S.top + 7 ? high - (q - S.qc - S.top) * S.back : null;
        }
        const h = f.h(s - f.s0, roadY), past = Math.abs(u) - f.half, earth = f.earth || (f.hump && s - f.s0 >= f.hump);
        if (past <= 0) return h;
        return earth && past < h ? h - past : null;
    }

    // The ground's height at a place of the ride (`loc`: index, t, lateral) with the works on it
    heightAt(loc, y) {
        const p = this.route.points[loc.index];
        if (!p) return y;
        const n = this.route.points[loc.index + 1] || p, s = p.s + (n.s - p.s) * Math.max(0, Math.min(1, loc.t || 0));
        const up = this.rise(s, loc.lateral, loc.roadY);
        return up === 0 ? y : y === null ? loc.roadY + up : Math.max(y, loc.roadY + up);
    }

    // How deep the rut is at s, 0 to 1: tyres wear one into the earth of a corner. None on a straight, on timber, on a jump or
    // where the trail is a road. The shader draws it (RoadSurface) and `draws` holds a tyre by it: what is not seen does not help
    dugAt(s) {
        const ramp = TrailWorks.RULE.dug.rampM, p = this.route.points[this.route.indexAt(s)];
        if (!p || !p.trail || p.bits & 7 || s < this.from || s > this.to) return 0;
        let deep = 0;
        for (const b of this.ruts) {
            if (b.s0 - ramp > s) break;
            if (s < b.s1 + ramp) deep = Math.max(deep, Math.min(1, (s - b.s0 + ramp) / ramp, (b.s1 + ramp - s) / ramp));
        }
        const near = deep > 0 && this.cells.get(Math.floor(s / 8));
        return near && near.some(f => s >= f.s0 && s <= f.s1 && (f.kind !== 'berm' || f.wooden)) ? 0 : deep;
    }

    // The rut the trail's own ribbon draws at s: [how deep, how far across]. Out on a bank the bank's earth has it (berm)
    rutAt(s) {
        const line = this.lineAt(s);
        return [this.dugAt(s) * (1 - Math.min(1, Math.abs(line) / 0.6)), line];
    }

    // The worn line draws a tyre in, as a shallow rut does: the steering (-1 to 1, + to the rider's left) the trail itself
    // gives a bicycle at `loc` {s, lateral} of the ride. It follows the line on ahead, up on the bank where a bend has one,
    // and takes the rider only part of the way back to its middle. Whole within `inM` of the line, none past `outM`, none
    // for a bicycle that crosses it
    draws(vehicle, loc) {
        const D = TrailWorks.RULE.draw, v = vehicle.speed, s = loc.s;
        if (!(v > D.leastMs) || !Number.isFinite(s) || !Number.isFinite(loc.lateral) || s < this.from || s > this.to) return 0;
        // (a berm's bank holds a tyre more than the flat does, and farther out)
        const here = this.lineAt(s), bank = Math.abs(here) / D.bermM, off = Math.abs(loc.lateral - here) - D.bankM * bank;
        const on = Math.max(0, Math.min(1, (D.outM - off) / (D.outM - D.inM))), held = D.most + D.bank * bank;
        const deep = on > 0 ? this.dugAt(s) : 0;
        if (!(deep > 0)) return 0;
        const ahead = Math.min(this.to, s + Math.max(D.aheadM, v * D.aheadS));
        const at = this.place(ahead, this.lineAt(ahead) + (loc.lateral - here) * D.keeps);
        const dx = at.x - vehicle.position.x, dz = at.z - vehicle.position.z;
        const err = Math.atan2(Math.sin(Math.atan2(dx, dz) - vehicle.yawAngle), Math.cos(Math.atan2(dx, dz) - vehicle.yawAngle));
        if (Math.abs(err) > D.crossDeg * Math.PI / 180) return 0;
        const curve = 2 * Math.sin(err) / Math.max(1.5, Math.hypot(dx, dz)), most = D.leanDeg * Math.PI / 180;
        const lean = Math.max(-most, Math.min(most, -Math.atan(v * v * curve / 9.81)));
        return Math.max(-held, Math.min(held, (vehicle.leanAngle - lean) * D.gain)) * on * deep;
    }

    // Where the worn line runs at s, m from the middle: out on the bank of a berm
    lineAt(s) {
        const near = this.cells.get(Math.floor(s / 8)), f = near && near.find(f => f.kind === 'berm' && s >= f.s0 && s <= f.s1);
        if (!f) return 0;
        // (the trail's points are 4 m apart: between two of them the line goes round the bend, not straight across it)
        const pts = this.route.points, i = Math.min(pts.length - 2, this.route.indexAt(s)), a = pts[i], b = pts[i + 1], long = b.s - a.s;
        const k = Math.max(0, Math.min(1, (s - a.s) / long)), turn = Math.abs(Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading)));
        return f.outer * (TrailWorks.RULE.draw.bermM + long * turn / 2 * k * (1 - k)) * Math.max(0, Math.min(1, (s - f.s0) / f.S.taper, (f.s1 - s) / f.S.taper));
    }

    // How far the ground leans into the bend under a rider at (s, u): radians, + where its left side is the higher
    bankAt(s, u, roadY) {
        const near = this.cells.get(Math.floor(s / 8)), f = near && near.find(f => f.kind === 'berm' && s >= f.s0 && s <= f.s1);
        if (!f || u * f.outer > f.S.qc) return 0;
        return Math.atan((this.rise(s, u + 0.2, roadY) - this.rise(s, u - 0.2, roadY)) / 0.4);
    }

    // How a berm turns a rider who runs up it, m/s2, + to the rider's left: harder the faster and the steeper (`speed` along
    // `yaw`), and not at all one who rides along it. Without it a berm only lifted the bicycle, which went over the top
    turnAt(loc, speed, yaw) {
        const bank = this.bankAt(loc.s, loc.lateral, 0), p = this.route.points[loc.index];
        if (!bank || !p) return 0;
        const slope = Math.abs(Math.tan(bank)), up = Math.max(0, speed * Math.sin(yaw - loc.heading) * Math.sign(bank));
        return -Math.sign(bank) * up * up * slope / TrailWorks.RULE.bendM;
    }

    // The timber edge that a wheel at height y at (s, u) of the trail has run into: {nx, nz, m}, the way out of it and how
    // far that is; null where there is none, or where the wheel is on top. Earth has no edge: it is ridden up from any side
    edgeAt(s, u, y) {
        const near = this.cells.get(Math.floor(s / 8)), E = TrailWorks.RULE.edge;
        // (a footbridge's handrails keep a bicycle on it, and one beside it off it)
        for (const [from, to] of this.rails || (this.rails = this.bridges())) {
            const off = Math.abs(u) - 1.17, reach = 0.3;
            if (s < from - 1 || s > to + 1 || Math.abs(off) >= reach) continue;
            const p = this.place(s), side = (Math.sign(u) || 1) * (off < 0 ? -1 : 1);
            if (y > p.y - 0.9 && y < p.y + 0.8) return { nx: Math.cos(p.heading) * side, nz: -Math.sin(p.heading) * side, m: reach - Math.abs(off) };
        }
        if (near) for (const f of near) {
            if (s < f.s0 || s > f.s1 || (f.earth || (f.kind === 'berm' && !f.wooden))) continue;
            const p = this.place(s), c = Math.cos(p.heading), n = Math.sin(p.heading), out = (along, left, m) => ({ nx: n * along + c * left, nz: c * along - n * left, m });
            if (f.kind === 'berm') {
                const q = u * f.outer, back = f.S.qc + E.skinM * 2;
                if (q > 1.2 && q < back && p.y + this.over(f, s, Math.min(q, f.S.qc) * f.outer, p.y) > y + E.underM) return out(0, f.outer, back - q);
                continue;
            }
            // (a kicker's timber ends at its lip, and it and a drop end in a face)
            const end = f.hump ? f.s0 + 3.4 : f.s1, side = f.half + E.skinM - Math.abs(u), ahead = end - s, over = p.y + f.h(s - f.s0, p.y) - y;
            if (side <= 0 || ahead < 0 || over <= E.stepM) continue;
            if (ahead < side && (ahead < E.deepM || over > E.underM)) return out(1, 0, ahead + 0.02);
            if (side < E.deepM || over > E.underM) return out(0, Math.sign(u) || 1, side);
        }
        return null;
    }

    // ---- what is drawn

    static get EARTH() { return [[0.49, 0.44, 0.38], [0.53, 0.475, 0.41], [0.455, 0.405, 0.35]]; }
    static get WOOD() { return [[0.56, 0.45, 0.32], [0.5, 0.4, 0.29], [0.6, 0.49, 0.36], [0.46, 0.38, 0.29], [0.53, 0.44, 0.34]]; }

    static tone(list, a, b = 0) {
        const r = Math.abs(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1;
        return list[Math.floor(r * list.length)];
    }

    static quad(out, a, b, c, d, colour) {
        for (const [p, q] of [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]]) {
            out.positions.push(p[0], p[1], p[2]);
            const k = Array.isArray(colour[0]) ? colour[q] : colour;
            out.shades.push(k[0], k[1], k[2]);
        }
    }

    // A square beam from a to b, r its half width
    static beam(out, a, b, r, colour) {
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d) || 1, level = Math.hypot(d[0], d[2]) / len;
        const side = level > 0.05 ? [d[2] / (len * level), 0, -d[0] / (len * level)] : [1, 0, 0], n = d.map(v => v / len);
        const up = [side[1] * n[2] - side[2] * n[1], side[2] * n[0] - side[0] * n[2], side[0] * n[1] - side[1] * n[0]];
        const at = (p, i, j) => p.map((v, k) => v + side[k] * i * r + up[k] * j * r), ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        ring.forEach(([i, j], k) => { const [m, l] = ring[(k + 1) % 4]; TrailWorks.quad(out, at(a, i, j), at(a, m, l), at(b, m, l), at(b, i, j), colour); });
        TrailWorks.quad(out, ...ring.map(([i, j]) => at(b, i, j)), colour);
    }

    land(x, z, y) {
        const ground = this.env.ground, h = ground && ground.landY ? ground.landY(x, z, y) : y;
        return Number.isFinite(h) ? h : y;
    }

    point(s, u, up) { const p = this.place(s, u); return [p.x, p.y + up, p.z]; }

    // Planks across the way from m0 to m1 of `f`, on two stringers, on posts to the ground
    deck(out, s0, s1, half, top, { posts = 2.4, thick = 0.05 } = {}) {
        const step = 0.19, board = 0.165, W = TrailWorks.WOOD;
        for (let s = s0; s < s1 - 0.02; s += step) {
            const e = Math.min(s1, s + board), a = top(s), b = top(e), c = TrailWorks.tone(W, s), out1 = half + 0.05 * Math.sin(s * 37), out2 = half + 0.05 * Math.sin(s * 53 + 1);
            const p = [this.point(s, -out1, a), this.point(s, out2, a), this.point(e, out2, b), this.point(e, -out1, b)], low = p.map(q => [q[0], q[1] - thick, q[2]]);
            TrailWorks.quad(out, ...p, c);
            for (let k = 0; k < 4; k++) TrailWorks.quad(out, low[k], low[(k + 1) % 4], p[(k + 1) % 4], p[k], c.map(v => v * 0.8));
        }
        const dark = W[3].map(v => v * 0.85);
        for (let s = s0; s < s1 - 0.1; s += 1) for (const u of [-half * 0.75, half * 0.75]) {
            const e = Math.min(s1, s + 1);
            TrailWorks.beam(out, this.point(s, u, top(s) - thick - 0.07), this.point(e, u, top(e) - thick - 0.07), 0.07, dark);
        }
        for (let s = s0 + 0.2; s < s1; s += posts) this.legs(out, s, half * 0.8, top(s) - thick - 0.1, dark);
        this.legs(out, s1 - 0.15, half * 0.8, top(s1) - thick - 0.1, dark, true);
    }

    legs(out, s, u, up, colour, cross = false) {
        const a = this.point(s, -u, up), b = this.point(s, u, up), fa = this.land(a[0], a[2], a[1] - 1) - 0.25, fb = this.land(b[0], b[2], b[1] - 1) - 0.25;
        if (a[1] - fa < 0.3 && b[1] - fb < 0.3) return;
        TrailWorks.beam(out, [a[0], Math.min(fa, a[1]), a[2]], a, 0.06, colour);
        TrailWorks.beam(out, [b[0], Math.min(fb, b[1]), b[2]], b, 0.06, colour);
        if (cross || a[1] - fa > 1.2) TrailWorks.beam(out, [a[0], Math.max(fa + 0.25, a[1] - 3), a[2]], b, 0.035, colour);
    }

    // The earth of a jump or a hump: its top, its two batters, each on `rise`
    heap(out, f, from = 0) {
        const across = [-1, 1].flatMap(sgn => [[f.half, 0], [f.half, 0.5], [f.half, 1.05]].map(([h, k]) => [sgn, h, k])).sort((a, b) => a[0] * (a[1] + a[2]) - b[0] * (b[1] + b[2]));
        const row = s => { const y = this.place(s).y, h = Math.max(0, f.h(s - f.s0, y)); return across.map(([sgn, half, k]) => this.point(s, sgn * (half + h * k), h * (1 - Math.min(1.05, k)) + 0.02 - (k > 1 ? 0.06 : 0))); };
        this.sheet(out, f.s0 + from, f.s1, 0.5, row);
    }

    sheet(out, s0, s1, step, row) {
        const n = Math.max(1, Math.ceil((s1 - s0) / step)), tone = p => TrailWorks.tone(TrailWorks.EARTH, Math.round(p[0] * 2), Math.round(p[2] * 2)).map(v => v * (p[3] ?? 1));
        let last = row(s0);
        for (let i = 1; i <= n; i++) {
            const next = row(s0 + (s1 - s0) * i / n);
            for (let k = 0; k + 1 < next.length; k++) {
                // (its upper face is its front: a face seen from behind is lit from below)
                const q = [last[k], last[k + 1], next[k + 1], next[k]], [a, b, c, d] = q;
                if ((c[2] - a[2]) * (d[0] - b[0]) - (c[0] - a[0]) * (d[2] - b[2]) < 0) q.reverse();
                TrailWorks.quad(out, ...q, q.map(tone));
            }
            last = next;
        }
    }

    berm(earth, wood, f) {
        const S = f.S, up = (s, q) => { const y = this.over(f, s, q * f.outer, 0); return y === null ? 0 : y; };
        if (!f.wooden) {
            const qs = [1.6, 2, 2.3, S.qc, S.qc + S.top, 3.4, 4, 4.8, 5.8, 7, 9];
            this.sheet(earth, f.s0, f.s1, 0.7, s => {
                // (drawn in to its foot at either end, with its height)
                let under = false;
                const t = Math.sqrt(Math.max(0.0025, Math.min(1, (s - f.s0) / S.taper, (f.s1 - s) / S.taper)));
                // (the rut along the worn line: dark and smooth at its bottom, a pale lip of thrown earth at either side)
                const line = Math.abs(this.lineAt(s)) + 0.05 * Math.sin(s * 1.9), deep = this.dugAt(s) * (0.85 + 0.15 * Math.sin(s * 2.7));
                const cols = [S.q0, ...[-0.34, -0.2, -0.08, 0.08, 0.2, 0.34].map(d => line + d), ...qs.map(full => S.q0 + (full - S.q0) * t)];
                for (let k = 1; k < cols.length; k++) cols[k] = Math.max(cols[k], cols[k - 1]);
                return cols.map(q => {
                    const off = Math.abs(q - line), shade = 1 + deep * (off < 0.1 ? -0.36 : off < 0.22 ? 0.12 : 0);
                    const p = this.point(s, q * f.outer, 0), y = p[1] + up(s, Math.min(q, S.qc + S.top + 6.9)) + 0.02;
                    if (q <= S.qc + S.top) return [p[0], y, p[2], shade];
                    // (behind the crest down to the land and a hand into it, and no further out than that)
                    const land = this.land(p[0], p[2], p[1] - 6);
                    if (under) return under;
                    if (y < land - 0.1) return (under = [p[0], land - 0.15, p[2]]);
                    return [p[0], y, p[2]];
                });
            });
            return;
        }
        const qs = [S.q0, 0.75, 1.05, 1.35, 1.65, 1.95, 2.3, 2.6, S.qc], dark = TrailWorks.WOOD[3].map(v => v * 0.8), len = f.s1 - f.s0, n = Math.ceil(len / 0.5);
        for (let i = 0; i < n; i++) {
            const a = f.s0 + len * i / n, b = f.s0 + len * (i + 1) / n;
            for (let k = 0; k + 1 < qs.length; k++) {
                const c = TrailWorks.tone(TrailWorks.WOOD, k * 3 + Math.floor((i + k * 2) / 5), k), q0 = qs[k] + 0.012, q1 = qs[k + 1] - 0.012;
                TrailWorks.quad(wood, this.point(a, q0 * f.outer, up(a, q0) + 0.03), this.point(a, q1 * f.outer, up(a, q1) + 0.03), this.point(b, q1 * f.outer, up(b, q1) + 0.03), this.point(b, q0 * f.outer, up(b, q0) + 0.03), c);
            }
            TrailWorks.beam(wood, this.point(a, S.qc * f.outer, up(a, S.qc) - 0.02), this.point(b, S.qc * f.outer, up(b, S.qc) - 0.02), 0.06, dark);
        }
        for (let s = f.s0 + 1; s < f.s1 - 0.5; s += 1.6) {
            const top = this.point(s, (S.qc + 0.08) * f.outer, up(s, S.qc)), foot = this.point(s, (S.qc + 0.9) * f.outer, 0);
            TrailWorks.beam(wood, [top[0], Math.min(top[1], this.land(top[0], top[2], top[1] - 2)) - 0.3, top[2]], top, 0.07, dark);
            TrailWorks.beam(wood, [foot[0], this.land(foot[0], foot[2], foot[1] - 1) - 0.2, foot[2]], [top[0], top[1] - 0.25, top[2]], 0.05, dark);
        }
    }

    // The trail's bridge: a plank deck with handrails on trestles
    trestle(out, a, b) {
        const up = () => 0.05, half = 1.15, W = TrailWorks.WOOD, rail = W[0], dark = W[3].map(v => v * 0.85);
        this.deck(out, a, b, half, up, { posts: 1e9, thick: 0.07 });
        for (const u of [-half - 0.02, half + 0.02]) for (let s = a; s < b - 0.05; s += 2) {
            const e = Math.min(b, s + 2);
            TrailWorks.beam(out, this.point(s, u, -0.25), this.point(s, u, 1.12), 0.055, dark);
            for (const y of [0.55, 1.08]) TrailWorks.beam(out, this.point(s, u, y), this.point(e, u, y), y > 1 ? 0.055 : 0.04, rail);
            TrailWorks.beam(out, this.point(s, u * 0.8, -0.28), this.point(e, u * 0.8, -0.28), 0.13, dark);
        }
        for (const u of [-half - 0.02, half + 0.02]) TrailWorks.beam(out, this.point(b, u, -0.25), this.point(b, u, 1.12), 0.055, dark);
        for (let s = a + 3; s < b - 1; s += 5) {
            const l = this.point(s, -half * 0.8, -0.42), r = this.point(s, half * 0.8, -0.42), lf = this.point(s, -half * 1.35, 0), rf = this.point(s, half * 1.35, 0);
            const ly = this.land(lf[0], lf[2], l[1] - 3) - 0.3, ry = this.land(rf[0], rf[2], r[1] - 3) - 0.3;
            if (l[1] - ly < 0.5) continue;
            TrailWorks.beam(out, [lf[0], ly, lf[2]], l, 0.1, dark);
            TrailWorks.beam(out, [rf[0], ry, rf[2]], r, 0.1, dark);
            TrailWorks.beam(out, l, r, 0.1, dark);
            TrailWorks.beam(out, [lf[0], ly + 0.5, lf[2]], [r[0], r[1] - 0.1, r[2]], 0.045, dark);
            TrailWorks.beam(out, [rf[0], ry + 0.5, rf[2]], [l[0], l[1] - 0.1, l[2]], 0.045, dark);
        }
    }

    // ---- the course's own things. One picture holds every print: three banners, the arrow both ways, and the numbers
    static get PRINTS() { return { start: [0, 0, 1024, 160], mid: [0, 160, 1024, 160], finish: [0, 320, 1024, 160], left: [0, 480, 256, 192], right: [256, 480, 256, 192], teal: [520, 490, 40, 40], orange: [580, 490, 40, 40], white: [640, 490, 40, 40], tape: [520, 560, 480, 40] }; }
    static digit(n) { return [n * 96, 680, 96, 128]; }

    static texture() {
        if (TrailWorks.print !== undefined) return TrailWorks.print;
        const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null, c = canvas && canvas.getContext && canvas.getContext('2d');
        if (!c || !c.fillRect) return (TrailWorks.print = null);
        canvas.width = 1024; canvas.height = 1024;
        const P = TrailWorks.PRINTS, fill = (k, colour) => { c.fillStyle = colour; c.fillRect(...P[k]); };
        const banner = (k, back, words, edge) => {
            fill(k, back);
            const [x, y, w, h] = P[k];
            c.fillStyle = edge;
            for (const side of [0, 1]) for (let i = 0; i < 4; i++) { const at = side ? w - 46 - i * 34 : 18 + i * 34; c.beginPath(); c.moveTo(x + at, y + h); c.lineTo(x + at + 16, y + h); c.lineTo(x + at + 56, y); c.lineTo(x + at + 40, y); c.fill(); }
            c.fillStyle = '#ffffff'; c.font = '900 italic 108px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillText(words, x + w / 2, y + h / 2 + 6, 640);
        };
        banner('start', '#0b5563', 'OBERALP TRAIL', '#f08a24');
        banner('mid', '#c4561a', 'TSCHAMUT', '#0b5563');
        banner('finish', '#16181c', 'FINISH', '#f08a24');
        for (const [k, way] of [['left', -1], ['right', 1]]) {
            fill(k, '#f2c316');
            const [x, y, w, h] = P[k];
            c.strokeStyle = '#15171a'; c.lineWidth = 34;
            for (const o of [-52, 24]) { c.beginPath(); c.moveTo(x + w / 2 + way * (o - 20), y + 24); c.lineTo(x + w / 2 + way * (o + 48), y + h / 2); c.lineTo(x + w / 2 + way * (o - 20), y + h - 24); c.stroke(); }
        }
        fill('teal', '#0f7c8f'); fill('orange', '#ef7d1a'); fill('white', '#f4f4f0');
        for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#f4f4f0' : '#cf2323'; c.fillRect(520 + i * 40, 560, 40, 40); }
        c.font = '900 120px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        for (let n = 0; n < 10; n++) { const [x, y, w, h] = TrailWorks.digit(n); c.fillStyle = '#f4f4f0'; c.fillRect(x, y, w, h); c.fillStyle = '#15171a'; c.fillText(String(n), x + w / 2, y + h / 2 + 6); }
        const map = new THREE.CanvasTexture(canvas);
        if (THREE.SRGBColorSpace) map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 8;
        return (TrailWorks.print = map);
    }

    // Trodden earth with its grit and small stones: the heaps' and the berms'. Its picture repeats every 3 m of the plan
    static earthMaterial() {
        if (TrailWorks.soil) return TrailWorks.soil;
        const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null, c = canvas && canvas.getContext && canvas.getContext('2d');
        let map = null;
        if (c && c.fillRect) {
            canvas.width = canvas.height = 512;
            c.fillStyle = '#d8d4cf'; c.fillRect(0, 0, 512, 512);
            let seed = 7;
            const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
            // (each mark again past the edges it crosses, so the picture meets itself)
            const spot = (x, y, a, b, turn, style) => { c.fillStyle = style; for (const i of [-512, 0, 512]) for (const j of [-512, 0, 512]) { if (x + i < -a - b || x + i > 512 + a + b || y + j < -a - b || y + j > 512 + a + b) continue; c.beginPath(); c.ellipse(x + i, y + j, a, b, turn, 0, 7); c.fill(); } };
            for (let k = 0; k < 260; k++) spot(r() * 512, r() * 512, 14 + r() * 46, 10 + r() * 26, r() * 3, `rgba(${r() < 0.5 ? '90,78,66' : '255,246,232'},${0.05 + r() * 0.08})`);
            for (let k = 0; k < 5200; k++) { const v = 90 + r() * 165; spot(r() * 512, r() * 512, 0.6 + r() * 1.6, 0.6 + r() * 1.2, r() * 3, `rgba(${v},${v * 0.95},${v * 0.88},0.55)`); }
            for (let k = 0; k < 150; k++) { const x = r() * 512, y = r() * 512, a = 2 + r() * 5, b = a * (0.55 + r() * 0.35), turn = r() * 3, v = 170 + r() * 80; spot(x + 1, y + 1.6, a, b, turn, 'rgba(60,50,42,0.55)'); spot(x, y, a, b, turn, `rgb(${v},${v},${v})`); }
            map = new THREE.CanvasTexture(canvas);
            map.wrapS = map.wrapT = THREE.RepeatWrapping;
            if (THREE.SRGBColorSpace) map.colorSpace = THREE.SRGBColorSpace;
            map.anisotropy = 8;
        }
        return (TrailWorks.soil = LandShade.patch(new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 }), {}));
    }

    static clothMaterial() {
        return TrailWorks.cloth || (TrailWorks.cloth = LandShade.patch(new THREE.MeshLambertMaterial({ map: TrailWorks.texture(), side: THREE.DoubleSide }), {}));
    }

    // A printed face: a the lower left corner as it is read, b the lower right, c over b, d over a
    static printed(out, a, b, c, d, [x, y, w, h]) {
        const U = v => v / 1024, V = v => 1 - v / 1024, e = 1.5;
        const uv = [[U(x + e), V(y + h - e)], [U(x + w - e), V(y + h - e)], [U(x + w - e), V(y + e)], [U(x + e), V(y + e)]], p = [a, b, c, d];
        for (const k of [0, 1, 2, 0, 2, 3]) { out.positions.push(...p[k]); out.uvs.push(...uv[k]); }
    }

    solid(x, z, heading, along, across, label, chunk) { const w = { x, z, heading, along, across, label, chunk, ground: this.land(x, z, 0) }; this.solids.push(w); chunk.solids.push(w); return w; }

    banner(wood, cloth, s, print, chunk) {
        const u = 3.1, foot = [-1, 1].map(k => { const p = this.point(s, k * u, 0); return [p[0], Math.min(p[1], this.land(p[0], p[2], p[1])) - 0.3, p[2]]; }), top = this.place(s).y + 3.75, steel = [0.16, 0.17, 0.19];
        const [l, r] = [foot[1], foot[0]], up = (p, y) => [p[0], y, p[2]];
        for (const p of [l, r]) { TrailWorks.beam(wood, p, up(p, top), 0.06, steel); this.solid(p[0], p[2], 0, 0.16, 0.16, 'banner pole', chunk); }
        TrailWorks.beam(wood, up(l, top), up(r, top), 0.04, steel);
        // (read by the rider who comes down the trail, and from below)
        const h = this.place(s).heading, off = k => [-Math.sin(h) * 0.07 * k, 0, -Math.cos(h) * 0.07 * k], add = (p, o) => p.map((v, i) => v + o[i]), lo = top - 0.85;
        for (const [k, a, b] of [[1, l, r], [-1, r, l]]) TrailWorks.printed(cloth, add(up(a, lo), off(k)), add(up(b, lo), off(k)), add(up(b, top - 0.03), off(k)), add(up(a, top - 0.03), off(k)), TrailWorks.PRINTS[print]);
    }

    // A board on a post that faces up the trail: an arrow into a bend, or a course marker with its number
    board(wood, cloth, s, u, print, chunk, { wide = 0.62, tall = 0.46, at = 0.75, number = null } = {}) {
        const p = this.place(s, u), y = this.land(p.x, p.z, p.y), h = p.heading, left = [Math.cos(h), 0, -Math.sin(h)], back = [-Math.sin(h) * 0.05, 0, -Math.cos(h) * 0.05];
        const q = (i, up, k = 1) => [p.x + left[0] * i + back[0] * k, y + up, p.z + left[2] * i + back[2] * k];
        TrailWorks.beam(wood, [p.x, y - 0.3, p.z], [p.x, y + at + tall, p.z], 0.035, TrailWorks.WOOD[1]);
        TrailWorks.printed(cloth, q(wide / 2, at, -1), q(-wide / 2, at, -1), q(-wide / 2, at + tall, -1), q(wide / 2, at + tall, -1), TrailWorks.PRINTS.white);
        if (number === null) TrailWorks.printed(cloth, q(wide / 2, at), q(-wide / 2, at), q(-wide / 2, at + tall), q(wide / 2, at + tall), TrailWorks.PRINTS[print]);
        else {
            const text = String(number), w = wide / Math.max(2, text.length), from = w * text.length / 2;
            TrailWorks.printed(cloth, q(wide / 2, at + tall, 1), q(-wide / 2, at + tall, 1), q(-wide / 2, at + tall + 0.12, 1), q(wide / 2, at + tall + 0.12, 1), TrailWorks.PRINTS[print]);
            TrailWorks.printed(cloth, q(wide / 2, at, 0.8), q(-wide / 2, at, 0.8), q(-wide / 2, at + tall, 0.8), q(wide / 2, at + tall, 0.8), TrailWorks.PRINTS.white);
            [...text].forEach((n, k) => TrailWorks.printed(cloth, q(from - k * w, at), q(from - (k + 1) * w, at), q(from - (k + 1) * w, at + tall), q(from - k * w, at + tall), TrailWorks.digit(+n)));
        }
        this.solid(p.x, p.z, h, 0.14, wide, 'marker post', chunk);
    }

    // A tall flag on a bent pole beside a jump
    flag(wood, cloth, s, u, print, chunk) {
        const p = this.place(s, u), y = this.land(p.x, p.z, p.y), h = p.heading + 0.5 * Math.sign(u), way = [Math.sin(h), Math.cos(h)], steel = [0.2, 0.21, 0.23];
        const at = (o, up) => [p.x + way[0] * o, y + up, p.z + way[1] * o], bend = [0, 0, 0.02, 0.06, 0.16, 0.36];
        for (let k = 0; k < 5; k++) {
            const a = k * 0.6, b = a + 0.6;
            TrailWorks.beam(wood, at(bend[k], k ? a : -0.3), at(bend[k + 1], b), 0.016, steel);
            const out = j => at(bend[j] + 0.62 - 0.3 * (j / 5) ** 2, j * 0.6 + 0.05 * (j - 1) - (j === 5 ? 0.3 : 0));
            if (k) TrailWorks.printed(cloth, at(bend[k], a), out(k), out(k + 1), at(bend[k + 1], b), TrailWorks.PRINTS[print]);
        }
        this.solid(p.x, p.z, h, 0.14, 0.14, 'marker post', chunk);
    }

    // Stakes with a tape between them along the outside of a bend
    tape(wood, cloth, f, chunk) {
        const u = f.outer * (f.S.qc + 1.5), stakes = [];
        for (let s = f.s0 + 1; s < f.s1; s += 2.6) { const p = this.place(s, u); stakes.push([p.x, this.land(p.x, p.z, p.y), p.z]); }
        stakes.forEach((p, k) => {
            TrailWorks.beam(wood, [p[0], p[1] - 0.25, p[2]], [p[0], p[1] + 1, p[2]], 0.022, TrailWorks.WOOD[2]);
            const n = stakes[k + 1];
            if (n) TrailWorks.printed(cloth, [p[0], p[1] + 0.84, p[2]], [n[0], n[1] + 0.84, n[2]], [n[0], n[1] + 0.92, n[2]], [p[0], p[1] + 0.92, p[2]], TrailWorks.PRINTS.tape);
        });
    }

    // Where the course's banners stand: its start, the village half way, its end
    banners() {
        const mid = this.row.mid, near = mid ? this.route.project(mid[0], mid[1], null, {}) : null;
        return [[this.from + 16, 'start'], ...(near && near.s > this.from + 200 && near.s < this.to - 200 ? [[near.s, 'mid']] : []), [this.to, 'finish']];
    }

    // The stretches on a bridge
    bridges() {
        const pts = this.route.points, out = [];
        for (let i = 0; i < pts.length; i++) if (pts[i].bits & 2) { let j = i; while (j + 1 < pts.length && pts[j + 1].bits & 2) j++; out.push([pts[i].s, pts[Math.min(pts.length - 1, j)].s]); i = j; }
        return out;
    }

    // A soup's normals shared where its corners meet, so a heap is round and not faceted
    static smooth(g) {
        const P = g.attributes.position.array, N = g.attributes.normal.array, sum = new Map(), key = k => `${Math.round(P[k] * 100)},${Math.round(P[k + 1] * 100)},${Math.round(P[k + 2] * 100)}`;
        for (let k = 0; k < P.length; k += 3) { const q = key(k), s = sum.get(q) || [0, 0, 0], up = N[k + 1] < 0 ? -1 : 1; for (let c = 0; c < 3; c++) s[c] += N[k + c] * up; sum.set(q, s); }
        for (let k = 0; k < P.length; k += 3) { const s = sum.get(key(k)), len = Math.hypot(...s) || 1; for (let c = 0; c < 3; c++) N[k + c] = s[c] / len; }
        return g;
    }

    // One chunk of the trail as a group of up to three meshes, or null while the land under it is not here
    build(chunk) {
        for (let s = chunk.s0; s <= chunk.s1; s += 20) for (const u of [-8, 8]) { const p = this.place(s, u); if (!this.env.hasTileData(`${Math.floor(p.x / WorldData.TILE_M)},${Math.floor(p.z / WorldData.TILE_M)}`)) return null; }
        const earth = { positions: [], shades: [] }, wood = { positions: [], shades: [] }, cloth = { positions: [], uvs: [] };
        const mine = s => s >= chunk.s0 && s < chunk.s1;
        chunk.solids = [];
        for (const f of this.list) {
            if (!mine(f.s0)) continue;
            const y = s => this.place(s).y, top = s => f.h(s - f.s0, y(s));
            if (f.kind === 'berm') {
                this.berm(earth, wood, f);
                if (Math.abs(f.turn) > 1) this.board(wood, cloth, (f.s0 + f.s1) / 2 - 1, f.outer * (f.S.qc + 0.85), f.turn > 0 ? 'left' : 'right', chunk, { at: f.S.high * (f.wooden ? 1 : 0.6) + 0.35 });
                else this.tape(wood, cloth, f, chunk);
            } else if (f.kind === 'kicker') {
                this.deck(wood, f.s0, f.s0 + 3.38, f.half, top, { posts: 1.1 });
                this.heap(earth, f, f.hump);
            } else if (f.earth) {
                this.heap(earth, f);
                if (f.lip) for (const k of [-1, 1]) this.flag(wood, cloth, f.s0 + f.lip, k * (f.half + 1.1), this.list.indexOf(f) % 2 ? 'teal' : 'orange', chunk);
            } else this.deck(wood, f.s0, f.s1, f.half, top);
        }
        for (const [a, b] of this.bridges()) if (mine(a)) this.trestle(wood, a - 1, b + 1);
        for (const [s, print] of this.banners()) if (mine(s) || (s === this.to && chunk.s1 === this.to)) this.banner(wood, cloth, s, print, chunk);
        const M = TrailWorks.RULE.markerM;
        for (let n = 1, s = this.from + 60; s < this.to - 40; n++, s += M) {
            if (!mine(s)) continue;
            let at = s;
            while (at < s + 40 && this.list.some(f => at > f.s0 - 1 && at < f.s1 + 1)) at += 2;
            this.board(wood, cloth, at, n % 2 ? 1.75 : -1.75, n % 2 ? 'teal' : 'orange', chunk, { wide: 0.3, tall: 0.22, at: 0.7, number: n });
        }
        const group = new THREE.Group();
        group.name = 'world-trail-chunk';
        if (earth.positions.length) {
            const g = RoadMesh.geometry(earth.positions, earth.shades), uv = new Float32Array(earth.positions.length / 3 * 2), at = this.place(chunk.s0), x0 = Math.floor(at.x / 3) * 3, z0 = Math.floor(at.z / 3) * 3;
            for (let k = 0; k < uv.length / 2; k++) { uv[k * 2] = (earth.positions[k * 3] - x0) / 3; uv[k * 2 + 1] = (earth.positions[k * 3 + 2] - z0) / 3; }
            g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
            group.add(RoadMesh.mesh(TrailWorks.smooth(g), 'trail-earth', TrailWorks.earthMaterial()));
        }
        if (wood.positions.length) {
            const mesh = RoadMesh.mesh(RoadMesh.bare(RoadMesh.geometry(wood.positions, wood.shades), [[0, wood.positions.length]]), 'trail-timber');
            mesh.castShadow = true;
            group.add(mesh);
        }
        if (cloth.positions.length) {
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(cloth.positions, 3));
            g.setAttribute('uv', new THREE.Float32BufferAttribute(cloth.uvs, 2));
            g.computeVertexNormals();
            g.computeBoundingSphere();
            const mesh = RoadMesh.mesh(g, 'trail-prints', TrailWorks.clothMaterial());
            mesh.castShadow = true;
            group.add(mesh);
        }
        group.traverse(o => { if (o.isMesh) { o.userData.world = 'trail'; o.userData.skipCulling = true; } });
        return group;
    }

    // The chunks near the bike: one is built a call, and each comes and goes by a fade
    update(position, whole = false) {
        if (!this.group) return;
        const now = performance.now(), dt = Math.min(0.05, (now - (this.stepAt || now)) / 1000);
        this.stepAt = now;
        this.falling = this.falling.filter(thing => { thing.tip(dt); return thing.over && thing.over.t < thing.over.s; });
        const seen = TrailWorks.RULE.seenM;
        let built = 0;
        for (const chunk of this.chunks) {
            if (!chunk.mid) { chunk.mid = this.place((chunk.s0 + chunk.s1) / 2); chunk.solids = []; }
            const far = Math.hypot(chunk.mid.x - position.x, chunk.mid.z - position.z);
            if (!chunk.group && far < seen && (whole || !built)) {
                chunk.group = this.build(chunk);
                if (!chunk.group) continue;
                built++;
                this.group.add(chunk.group);
                if (typeof ModelFade !== 'undefined' && ModelFade.appear) ModelFade.appear(chunk.group);
            } else if (chunk.group && far > seen + 120) {
                this.group.remove(chunk.group);
                chunk.group.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
                this.solids = this.solids.filter(w => w.chunk !== chunk);
                chunk.group = null;
                chunk.solids = [];
            }
        }
    }

    // Where a fall on the trail puts the rider back: on its middle, `back` metres or more up from where the bike is, before
    // what is built there and not on it (a start from rest on a lip or a timber berm was the next fall). Null for a bike
    // that left the trail: that one goes on up its own line (Game.roamPose)
    restartPose(p, back) {
        if (!p || !Number.isFinite(p.s) || Math.abs(p.lateral) > TrailWorks.RULE.backM) return null;
        let s = Math.max(this.from + 20, p.s - back);
        for (const f of this.list.slice().reverse()) if (s > f.s0 - 6 && s < f.s1 + 1) s = f.s0 - 6;
        const at = this.place(Math.max(this.from + 2, s));
        return { x: at.x, y: this.env.ground.groundY(at.x, at.z, null), z: at.z, heading: at.heading };
    }

    // The bike has ridden a marker down: it goes over the way the bike went, and lies there for the ride. A thin post on
    // a trail is made to give, so it costs no fall (Vehicle.worldHouse)
    knock(w, vehicle, ground) {
        const thing = typeof Struck !== 'undefined' && w.chunk.group ? Struck.prop(this.group, w.chunk.group.children.filter(m => m.name !== 'trail-earth'), w, { group: true, position: vehicle.position }, ground) : null;
        // (a bent flag's pole springs back instead: it is passed through, once)
        if (!thing) return (w.bent = true);
        thing.sent(vehicle.velocity.x, vehicle.velocity.z);
        this.falling.push(thing);
        return true;
    }

    // A new ride: every marker stands again
    mend() {
        for (const w of this.solids) {
            if (w.struck) Struck.mend(w);
            w.bent = false;
        }
        this.falling.length = 0;
    }

    // A post, a board or a pole at (x, z), as Scenery.props gives one
    at(x, z, margin = 0) {
        for (const w of this.solids) {
            if (w.struck || w.bent) continue;
            const dx = x - w.x, dz = z - w.z;
            if (Math.abs(dx) + Math.abs(dz) > w.along + w.across + 2 * margin) continue;
            const cos = Math.cos(w.heading), sin = Math.sin(w.heading);
            if (Math.abs(dx * cos - dz * sin) > w.across / 2 + margin || Math.abs(dx * sin + dz * cos) > w.along / 2 + margin) continue;
            if (!w.gives && w.label === 'marker post') w.gives = (vehicle, ground) => this.knock(w, vehicle, ground);
            return w;
        }
        return null;
    }
}
