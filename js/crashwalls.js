// What stands about a crash and gives way to nothing: the walls and parapets of the road, the houses, the props of a
// stopping place, the rails, and the trunk or the rock that was hit. The road's own rules hold only the middle of a bike
// and of a rider out of them (Vehicle.updateRoad, holdRiderOut); this holds every place of the outline out.
class CrashWalls {
    // Read again once the body has gone REFRESH_M, over REACH_M about it; a body whose middle is over LOST_M into a thing
    // is not on this side of it (it went over, or it is on another road), and that thing does not hold it
    static get REACH_M() { return 3; }
    static get REFRESH_M() { return 1; }
    static get LOST_M() { return 0.6; }
    static get THROUGH_M() { return 1.3; }
    // How far apart the places are at which the houses and the rails are asked for, and how far each one looks
    static get ASK_M() { return 0.9; }
    // From the road's edge out: where a wall may begin
    static get OUT_M() { return [0.3, 0.8, 1.5, 2.5, 4]; }

    // `body` (Vehicle) knows the world and the piece of the road it is on; `post` {x, z, r} the round thing that was hit
    constructor(body, post = null) {
        this.body = body;
        this.post = post && { x: post.x, z: post.z, r: post.r, round: true, top: Infinity };
        this.list = [];
        this.x = this.z = Infinity;
        // (the row of the road the body is at, asked of it: its own hint is not read outside it)
        this.index = typeof body.getSegmentSearchRange === 'function' ? body.getSegmentSearchRange(0).start : 0;
        this.found = { nx: 0, ny: 0, nz: 0, deep: 0, yields: null };
        this.mid = { x: 0, y: 0, z: 0 };
    }

    // The things about (x, z), for a body at height y
    near(x, y, z) {
        this.mid.x = x; this.mid.y = y; this.mid.z = z;
        if (Math.hypot(x - this.x, z - this.z) < CrashWalls.REFRESH_M) return this;
        this.x = x; this.z = z;
        const list = this.list = this.post ? [this.post] : [], environment = this.body.environment, scenery = environment && environment.scenery;
        if (scenery && typeof scenery.houseAt === 'function') {
            const step = CrashWalls.ASK_M, n = Math.ceil(CrashWalls.REACH_M / step), seen = new Set();
            for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
                const px = x + i * step, pz = z + j * step;
                for (const w of [scenery.houseAt(px, pz, step * 0.72), typeof scenery.edgeAt === 'function' ? scenery.edgeAt(px, pz, step * 0.72) : null]) {
                    if (!w || w === true || seen.has(w)) continue;
                    seen.add(w);
                    list.push({ box: true, of: w, x: w.x, z: w.z, cos: Math.cos(w.heading), sin: Math.sin(w.heading), across: w.across / 2, along: w.along / 2, top: w.top === undefined ? Infinity : w.top, yields: w.yields || null });
                }
            }
        }
        this.road(x, y, z);
        return this;
    }

    // The road's own walls, a face to each row of it: where the physics stops a bike (WorldGround.zoneAt)
    road(x, y, z) {
        const { body } = this, environment = body.environment, route = environment && environment.route, ground = environment && environment.ground;
        if (!body.worldPhysics || !route || !ground || !route.points || route.points.length < 2 || typeof route.nearestSegment !== 'function') return;
        const last = route.points.length - 2, clamp = i => Math.max(0, Math.min(last, i));
        const at = route.nearestSegment(x, z, clamp(this.index - 12), clamp(this.index + 12), this.on || (this.on = {}));
        this.index = at.index;
        const rows = Math.ceil(CrashWalls.REACH_M / (route.spacingM || 1)) + 1;
        const loc = this.loc || (this.loc = {});
        for (let i = clamp(at.index - rows); i <= clamp(at.index + rows); i++) {
            const a = route.points[i], b = route.points[i + 1], half = (a.width + b.width) / 4, roadY = (a.y + b.y) / 2;
            const length = Math.hypot(b.x - a.x, b.z - a.z), heading = Math.atan2(b.x - a.x, b.z - a.z), px = Math.cos(heading), pz = -Math.sin(heading);
            const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, side = (x - mx) * px + (z - mz) * pz;
            for (const sign of [1, -1]) {
                // (the far side of a wide road is out of reach)
                if (half - sign * side > CrashWalls.REACH_M) continue;
                for (const out of CrashWalls.OUT_M) {
                    Object.assign(loc, { index: i, t: 0.5, lateral: sign * (half + out), roadY, flags: a.flags, x: undefined, z: undefined, width: undefined });
                    const zone = body.worldZone(ground.zoneAt(loc, half), loc, roadY, y);
                    if (zone.kind !== 'wall' || zone.foot) continue;
                    const face = (start, top) => this.list.push({ x: mx + sign * px * start, z: mz + sign * pz * start, nx: -sign * px, nz: -sign * pz, half: length / 2 + 0.05, top });
                    face(zone.start, zone.height ? roadY + zone.height : Infinity);
                    // (a parapet on a retaining wall stands on the outer side of its coping)
                    if (zone.height === RoadMesh.COPING_UP_M && environment.parapetAt && environment.parapetAt(i, sign, 0.5)) {
                        face(zone.start + RoadMesh.COPING_W_M - RoadMesh.PARAPET_W_M, roadY + RoadMesh.COPING_UP_M + RoadMesh.PARAPET_H_M);
                    }
                    break;
                }
            }
        }
    }

    // How deep a place with `radius` about it is in the thing it is deepest in: {nx, ny, nz, deep} with the way out, or
    // null. Over a low wall's top it is free, and near the top the way out is up
    // (`flat`: along the ground only)
    at(x, y, z, radius = 0, flat = false) {
        const { found, mid } = this;
        found.deep = 0;
        for (const w of this.list) {
            // (what has given way to the crash is a body of its own in it, and no wall; to a rider only once it is on its way,
            // for until then nothing else holds him out of it: `rider`, Wreck.meetRiders)
            const gone = w.of && w.of.struck;
            if (gone && (gone.wrecked || gone.person || !this.rider)) continue;
            const over = w.top + radius - y;
            if (over <= 0) continue;
            let deep = 0, nx = 0, nz = 0;
            if (w.round) {
                const dx = x - w.x, dz = z - w.z, far = Math.hypot(dx, dz);
                deep = w.r + radius - far;
                if (deep <= 0) continue;
                nx = far > 1e-6 ? dx / far : 1; nz = far > 1e-6 ? dz / far : 0;
            } else if (w.box) {
                // (a rail that has bent stands where it was pushed to, and where it broke there is none: Barrier)
                const off = w.yields && w.yields.at(x, z), wx = w.x + (off ? off.x : 0), wz = w.z + (off ? off.z : 0);
                if (off && w.yields.open(x, z)) continue;
                const dx = x - wx, dz = z - wz, u = dx * w.cos - dz * w.sin, t = dx * w.sin + dz * w.cos;
                const b = w.along + radius - Math.abs(t);
                if (b <= 0) continue;
                // Out by the side the body's middle is on: a leg reaches through a thin wall and comes back the way it went
                const ex = mid.x - wx, ez = mid.z - wz, mu = ex * w.cos - ez * w.sin, mt = ex * w.sin + ez * w.cos;
                // (a rail is thinner than a fast bike's step: a place that is through it, its middle not, is in it)
                const a = w.across + radius - (w.yields ? Math.sign(mu || 1) * u : Math.abs(u));
                if (a <= 0 || (w.yields && a > CrashWalls.THROUGH_M)) continue;
                const outU = Math.abs(mu) - w.across, outT = Math.abs(mt) - w.along;
                if (Math.max(outU, outT) < -CrashWalls.LOST_M) continue;
                const wayU = Math.sign(mu || 1), wayT = Math.sign(mt || 1), du = w.across + radius - wayU * u, dt = w.along + radius - wayT * t;
                // (a rail goes on from post to post: it has no end between two lengths of it)
                if (w.yields || outU >= 0 && (outT < 0 || du <= dt) || (outT < 0 && outU >= outT)) { deep = du; nx = wayU * w.cos; nz = -wayU * w.sin; }
                else { deep = dt; nx = wayT * w.sin; nz = wayT * w.cos; }
            } else {
                const dx = x - w.x, dz = z - w.z;
                deep = radius - (dx * w.nx + dz * w.nz);
                if (deep <= 0 || Math.abs(dx * w.nz - dz * w.nx) > w.half) continue;
                if ((mid.x - w.x) * w.nx + (mid.z - w.z) * w.nz < -CrashWalls.LOST_M) continue;
                nx = w.nx; nz = w.nz;
            }
            // (onto a rail only what is over it already: it gives way before what comes at its side)
            const up = !flat && over < deep && over < 0.4 && !(w.yields && mid.y < w.top + 0.1), much = up ? over : deep;
            if (much <= found.deep) continue;
            found.deep = much;
            found.yields = up ? null : w.yields || null;
            found.nx = up ? 0 : nx; found.ny = up ? 1 : 0; found.nz = up ? 0 : nz;
        }
        return found.deep > 0 ? found : null;
    }

    // How far to move so that none of `points` (from (x, y, z), turned by `q`) is in anything: {x, z}. A corner needs two goes
    clear(points, { x, y, z }, q = null, radius = 0) {
        const p = this.p || (this.p = new THREE.Vector3()), move = { x: 0, z: 0 };
        this.near(x, y, z);
        for (let go = 0; go < 4; go++) {
            let deep = 0, nx = 0, nz = 0;
            for (const point of points) {
                p.copy(point);
                if (q) p.applyQuaternion(q);
                const hit = this.at(p.x + x + move.x, p.y + y, p.z + z + move.z, radius, true);
                if (hit && hit.deep > deep) ({ deep, nx, nz } = hit);
            }
            if (deep < 1e-4) break;
            move.x += nx * deep; move.z += nz * deep;
        }
        return move;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { CrashWalls };
