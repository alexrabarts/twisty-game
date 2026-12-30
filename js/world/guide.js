// WorldGuide: the rider's guidance in a world (D7 b and d).
//   - a minimap in a HUD corner: the ride, the side roads in residence, the group's riders, the bike;
//     north up, MAP_SPAN_M across
//   - the off-route rule: more than Route.OFF_ROUTE_M from the ride line or OFF_ROUTE_Y_M over or under it, on a side
//     road's carriageway past the ride's carriageway and verge, or riding
//     against the route at over REVERSE_SPEED for REVERSE_WARN_S, is off (nothing is said: a ride has no messages);
//     RESTART_AFTER_S later (still wrong) it calls `onRestart`, the same path as the
//     C key, with the reason. Any restart resets both timers through reset(). The
//     clock runs from the first warning: a rider who goes on from one cause to the
//     other (back along a side road, then more than 40 m out) is not given 10 s more.
//     Held while `away` (Game.awayFromRide): off the bike, past the finish, at a stop.
// The rule is a pure state machine (`step`), so it runs in the node harness; the
// canvas is built only when there is a document.
class WorldGuide {
    static get MAP_SPAN_M() { return 1500; }
    static get REVERSE_SPEED() { return 3; }
    static get REVERSE_WARN_S() { return 5; }
    static get RESTART_AFTER_S() { return 10; }
    // A rider more than this over or under the ride's surface at the ride's nearest point is off it (a road under its
    // deck stands HEADROOM_M or more under it, and a rider on the ride is never more than a few decimetres off it), and
    // is back on it on its carriageway or within this of its edge
    static get OFF_ROUTE_Y_M() { return 3; }
    static get ON_RIDE_VERGE_M() { return 1.5; }
    static get MAP_SIZE() { return 150; }
    static get MAP_REFRESH_MS() { return 100; }
    static get MARKER_INSET() { return 5; }

    constructor(environment) {
        this.environment = environment;
        this.route = environment.route;
        this.onRestart = null;
        this.reset();
        this.warning = null;
        this.mapAt = 0;
        this.build();
    }

    // Both timers back to zero: called on every restart, so one excursion never costs two penalties
    reset() {
        this.offS = 0;
        this.offRide = false;
        this.reverseS = 0;
        this.warnedS = null;
        this.cause = null;
        this.warning = null;
        this.render();
    }

    // The rule for one frame. `state`: {projection, speed, yaw, dt}. Returns 'restart' on the frame it fires.
    step(state) {
        // Free roam has no ride to be off or against (FreeRoam), and a ride that starts in a bay has not joined it yet
        // (Game.armWorldStart)
        if (this.roam || this.held) return null;
        // Off the bike, past the finish or at a stop (Game.awayFromRide) nobody is off the route: the rule put a rider
        // who walked round the bunker's yard back on the bike after 10 s
        if (this.away) {
            this.reset();
            return null;
        }
        // On the hidden track (Game.updateTrack: a side road the world's data marks with a surface, WorldSurfaces) the
        // rule is held: a rider put back on it after a crash rides on up it, not back to the ride 10 s later. The clock
        // runs, so the track costs its time; it meets the ride only at its own mouth, so it is no cut
        if (this.track) {
            this.offS = 0;
            this.reverseS = 0;
            this.cause = null;
            this.warnedS = null;
            return null;
        }
        const { projection, speed, yaw, dt } = state;
        // Off the ride by height (OFF_ROUTE_Y_M over or under its surface where it projects, whatever the plan distance:
        // a side road that passes under the ride's bridge runs within a few metres of its line in plan), or on another
        // road beside it (a side road's carriageway past the ride's carriageway and verge, whatever the plan distance or
        // the height: a side road that runs beside the ride 10 to 15 m off it at its height kept a rider on it 260 m
        // before a warning, lookout-andermatt j72; a stopping place is not one). Either holds until the rider is back on
        // the ride's carriageway or verge at its height: read alone, a side road that climbs out from under the bridge
        // came within the height again, and one whose bends the rider cut left its band, and each time the warning
        // stopped (lookout-andermatt j70, gotthard-north j4). Read only with the rider's place (state.position)
        const at = state.position;
        const y = at ? at.y : null;
        const level = Number.isFinite(y) && Number.isFinite(projection.y);
        const high = level && Math.abs(y - projection.y) > WorldGuide.OFF_ROUTE_Y_M;
        const beside = Math.abs(projection.lateral) > (projection.width || 0) / 2 + WorldGuide.ON_RIDE_VERGE_M;
        const ground = this.environment && this.environment.ground;
        const onSide = !!(beside && at && ground && typeof ground.sideSegmentY === 'function' && ground.sideSegmentY(at.x, at.z) !== null);
        if (high || onSide) this.offRide = true;
        else if (this.offRide && !beside) this.offRide = false;
        const off = this.route.offRoute(projection) || !!this.offRide;
        const against = speed > WorldGuide.REVERSE_SPEED && Math.cos(yaw - projection.heading) < 0;
        this.offS = off ? this.offS + dt : 0;
        this.reverseS = against && !off ? this.reverseS + dt : 0;
        let cause = null;
        if (off && this.offS > 0) cause = 'off-route';
        // The grace period applies only before a warning. Rejoining backwards is still the same excursion.
        else if (against && (this.cause || this.reverseS >= WorldGuide.REVERSE_WARN_S)) cause = 'wrong-way';
        if (!cause) {
            this.cause = null;
            this.warnedS = null;
            return null;
        }
        this.warnedS = this.cause ? this.warnedS + dt : 0;
        this.cause = cause;
        if (this.warnedS >= WorldGuide.RESTART_AFTER_S) {
            const reason = cause;
            this.reset();
            if (this.onRestart) this.onRestart(reason);
            return 'restart';
        }
        return null;
    }

    // One frame: the rule and (a few times a second) the map
    update(state) {
        const fired = this.step(state);
        this.warning = this.cause ? 'Wrong way' : null;
        this.render(state);
        return fired;
    }

    build() {
        if (typeof document === 'undefined' || !document.body) return;
        // The corner is the stylesheet's (css/ui.css .world-guide): top right, top left on a touch device
        const box = document.createElement('div');
        box.id = 'world-guide';
        box.className = 'world-guide';
        this.canvas = document.createElement('canvas');
        this.canvas.width = this.canvas.height = WorldGuide.MAP_SIZE;
        box.append(this.canvas);
        document.body.appendChild(box);
        document.body.classList.add('world-ride');
        this.box = box;
    }

    render(state) {
        if (!this.box) return;
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (state && now - this.mapAt >= WorldGuide.MAP_REFRESH_MS) {
            this.mapAt = now;
            this.drawMap(state);
        }
    }

    // Where the group's riders stand on the map: [{x, y, color, edge}] in canvas pixels for `riders` ([{x, z, color}],
    // color a number) round `at`, on a map `size` pixels wide that shows `spanM` metres. A rider outside the map is
    // moved to MARKER_INSET pixels inside its edge along the line from the middle to the rider (`edge`). `out` is filled and
    // returned, so the map's refresh allocates nothing
    static markers(riders, at, size, spanM, out = []) {
        const scale = size / spanM, mid = size / 2, most = mid - WorldGuide.MARKER_INSET;
        let n = 0;
        for (const rider of riders || []) {
            if (!rider || !Number.isFinite(rider.x) || !Number.isFinite(rider.z)) continue;
            let dx = (rider.x - at.x) * scale, dy = (rider.z - at.z) * scale;
            const reach = Math.max(Math.abs(dx), Math.abs(dy));
            const edge = reach > most;
            if (edge) { dx *= most / reach; dy *= most / reach; }
            const m = out[n] || (out[n] = {});
            m.x = mid + dx; m.y = mid + dy; m.edge = edge;
            m.color = `#${(rider.color >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
            n++;
        }
        out.length = n;
        return out;
    }

    drawMap(state) {
        const ctx = this.canvas.getContext('2d');
        if (!ctx) return;
        const size = WorldGuide.MAP_SIZE;
        const scale = size / WorldGuide.MAP_SPAN_M;
        const at = state.position;
        const px = x => size / 2 + (x - at.x) * scale;
        // z grows southward (z = -northing), so north is up when z runs down the canvas
        const py = z => size / 2 + (z - at.z) * scale;
        ctx.clearRect(0, 0, size, size);
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(190,190,190,.55)';
        for (const edges of this.environment.sideEdges.values()) {
            for (const e of edges) {
                ctx.beginPath();
                for (let i = 0; i < e.x.length; i += 2) (i === 0 ? ctx.moveTo : ctx.lineTo).call(ctx, px(e.x[i]), py(e.z[i]));
                ctx.stroke();
            }
        }
        const points = this.route.points;
        const half = WorldGuide.MAP_SPAN_M * 0.75;
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffd23f';
        ctx.beginPath();
        let pen = false;
        for (let i = 0; i < points.length; i += 2) {
            const p = points[i];
            if (Math.abs(p.x - at.x) > half || Math.abs(p.z - at.z) > half) { pen = false; continue; }
            if (pen) ctx.lineTo(px(p.x), py(p.z)); else ctx.moveTo(px(p.x), py(p.z));
            pen = true;
        }
        ctx.stroke();
        // The others of the group: a dot each in the rider's own map colour, under the bike's arrow; one off the map
        // is a smaller dot held at the map's edge toward where it is, so the rider sees who is ahead and who behind
        for (const m of WorldGuide.markers(state.riders, at, size, WorldGuide.MAP_SPAN_M, this.markerScratch || (this.markerScratch = []))) {
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.edge ? 2.2 : 3.2, 0, Math.PI * 2);
            ctx.fillStyle = m.color;
            ctx.fill();
            ctx.lineWidth = 1;
            ctx.strokeStyle = 'rgba(8,12,20,.9)';
            ctx.stroke();
        }
        // The bike: an arrow along its heading
        ctx.save();
        ctx.translate(size / 2, size / 2);
        // The arrow is drawn pointing up; a heading of 0 runs along +z, which is down this map
        ctx.rotate(Math.PI - state.yaw);
        ctx.fillStyle = '#ff4a3d';
        ctx.beginPath();
        ctx.moveTo(0, -8); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
    }

    dispose() {
        if (this.box && this.box.parentNode) this.box.parentNode.removeChild(this.box);
        if (typeof document !== 'undefined' && document.body) document.body.classList.remove('world-ride');
        this.box = null;
    }
}
