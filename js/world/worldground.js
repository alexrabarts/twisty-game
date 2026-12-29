// WorldGround: the Ground interface (js/world/ground.js) over the world's
// height tiles. The physics asks it where the road and the land are; it never
// returns undefined or NaN:
//   - inside the road band of the located ride station the height is the
//     route surface, and in a tunnel the route surface wins out to the wall
//   - on a side road (a stub or a side edge in residence) the edge's own
//     samples win inside that edge's band
//   - elsewhere it is the height of the 512 m / 8 m tile on its drawn triangles, then the
//     100 m far grid, then the route height under the nearest ride sample
// The zone beside the road is the tile's zone layer (road, bench, wall, drop,
// water, terrain).
//
// A "located point" (`loc`) is {index, lateral, roadY, along, x, z}: the same
// shape Terrain.locate fills for a leg. zoneAt() is given only index and
// lateral (the vehicle's `located`), so the point is rebuilt from them.
class WorldGround extends Ground {
    // What the bike's run-off physics reads (Terrain's RUNOFF for a leg)
    static get RUNOFF() { return Object.freeze({ drag: 0.35, grip: 0.5, floorSpeed: 6 }); }

    // Metres of bench beside the road band that the importer carves flat
    static get BENCH_M() { return 2; }

    // How far past a retaining wall's face its parapet is still solid (zoneAt)
    static get WALL_BACK_M() { return 0.5; }
    // How far past its inner face a parapet or a coping is solid: the widest of them and WALL_BACK_M (Vehicle.worldZone)
    static get PARAPET_DEEP_M() { return Math.max(RoadMesh.PARAPET_W_M, RoadMesh.COPING_W_M) + 2 * WorldGround.WALL_BACK_M; }
    // How far under a side road over the ride a rider still counts as on it (passRideY)
    static get SIDE_ON_M() { return 1; }

    // Metres past the road edge that a bridge parapet stands (RoadMesh draws it there)
    static get PARAPET_M() { return 0.35; }

    // Metres past the road edge that a viaduct's parapet's inner face stands (RoadMesh.viaduct: on its face's top)
    static viaductParapet() {
        return RoadMesh.VIADUCT_FACE_M - RoadMesh.VIADUCT.parapetW;
    }

    // Metres past the ride's carriageway within which its works make the zone (tunnel rock, a bridge's parapet, a
    // retaining wall and its parapet). Every face of them stands within the verge (a stopping place's 5 m of hard
    // standing included), but a rider thrown in a stack of hairpins reads the strand he fell on (Vehicle.riderProject)
    // up to 12 m out, where the wall between two legs holds him: at 8 m one went through it. Past it the zone is the
    // land's or a side road's: read without a bound, a rider on a side road 88 m from the ride met the ride's wall
    static get WORKS_REACH_M() { return 20; }

    // Metres a fall below the road ends
    static get FALL_M() { return 30; }

    static get SIDE_HASH_M() { return 16; }

    constructor(route, data) {
        super();
        this.route = route;
        this.data = data;
        this.sideHash = new Map();
        this.sideSegments = [];
        this.scratch = {};
        this.wallSide = Object.freeze({ flat: 0, runoff: null, lipDepth: 8 });
        this.roadSide = Object.freeze({ flat: 0, runoff: null, lipDepth: 8 });
        this.benchSide = Object.freeze({ flat: WorldGround.BENCH_M, runoff: null, lipDepth: 8 });
        this.openSide = Object.freeze({ flat: WorldGround.BENCH_M, runoff: WorldGround.RUNOFF, lipDepth: 8 });
    }

    // Whether the ride's bridge has no parapet between its rows i and i + 1 on the side `sign`: a side road leaves over the
    // deck's edge there (RoadMesh.parapetOpen, the same as it is drawn)
    parapetOpen(i, sign) {
        const a = this.route.points[i], b = this.route.points[i + 1];
        if (!a || !b || a.viaduct || b.viaduct) return false;
        const edge = p => { const q = WorldGround.pointAt(p, sign * (p.width / 2 + RoadMesh.BRIDGE_DECK_M), {}); return [q.x, p.y, q.z]; };
        const level = (x, y, z) => { const at = this.sideSegmentY(x, z, RoadMesh.MOUTH_CLEAR_M); return at !== null && Math.abs(at - y) < 1; };
        return RoadMesh.parapetOpen(level, edge(a), edge(b));
    }

    // Side roads in residence: [{x, z, y, width}] typed arrays per edge. They give the height and the road zone inside their band.
    setSideEdges(edges) {
        this.sideHash = new Map();
        this.sideSegments = [];
        const cell = WorldGround.SIDE_HASH_M;
        for (const e of edges) {
            for (let i = 0; i + 1 < e.x.length; i++) {
                const reach = Math.max(e.width[i], e.width[i + 1]) / 2 + 1;
                const ref = this.sideSegments.length;
                this.sideSegments.push({ x0: e.x[i], z0: e.z[i], y0: e.y[i], x1: e.x[i + 1], z1: e.z[i + 1], y1: e.y[i + 1], w0: e.width[i], w1: e.width[i + 1] });
                const x0 = Math.floor((Math.min(e.x[i], e.x[i + 1]) - reach) / cell), x1 = Math.floor((Math.max(e.x[i], e.x[i + 1]) + reach) / cell);
                const z0 = Math.floor((Math.min(e.z[i], e.z[i + 1]) - reach) / cell), z1 = Math.floor((Math.max(e.z[i], e.z[i + 1]) + reach) / cell);
                for (let cx = x0; cx <= x1; cx++) {
                    for (let cz = z0; cz <= z1; cz++) {
                        const key = cx * 65536 + cz;
                        let list = this.sideHash.get(key);
                        if (!list) this.sideHash.set(key, (list = []));
                        list.push(ref);
                    }
                }
            }
        }
    }

    // The road height of a side road whose band holds (x, z), or null; `more` metres past each carriageway edge count as
    // inside (its verge). A stop's area (StopArea, setStopAreas) is a road's surface here too: the bike rides it as a
    // road, and the ride's junction rules read it as a side road where it opens off the ride
    sideRoadY(x, z, more = 0) {
        const side = this.sideSegmentY(x, z, more);
        if (side !== null || !this.stopAreas) return side;
        for (const area of this.stopAreas) if (area.holds(x, z, more)) return area.heightAt(x, z);
        return null;
    }

    // The stops' areas (StopArea), set once before anything reads the ground
    setStopAreas(areas) {
        this.stopAreas = areas && areas.length ? areas : null;
    }

    // The side roads' own band (sideRoadY without the stops' areas)
    sideSegmentY(x, z, more = 0) {
        if (!this.sideSegments.length) return null;
        const list = this.sideHash.get(Math.floor(x / WorldGround.SIDE_HASH_M) * 65536 + Math.floor(z / WorldGround.SIDE_HASH_M));
        if (!list) return null;
        let best = null;
        let bestD = Infinity;
        for (const ref of list) {
            const g = this.sideSegments[ref];
            const dx = g.x1 - g.x0, dz = g.z1 - g.z0;
            const run = dx * dx + dz * dz;
            const t = run === 0 ? 0 : Math.max(0, Math.min(1, ((x - g.x0) * dx + (z - g.z0) * dz) / run));
            const d = Math.hypot(g.x0 + dx * t - x, g.z0 + dz * t - z);
            if (d <= (g.w0 + (g.w1 - g.w0) * t) / 2 + more && d < bestD) {
                bestD = d;
                best = g.y0 + (g.y1 - g.y0) * t;
            }
        }
        return best;
    }

    // Tile height at (x, z) on the drawn triangles (cut to the retaining walls where `cutsOf(key)` gives a tile's cuts,
    // WorldEnvironment.cutsOf), or null while the tile is not resident
    // `cut: false` reads the nodes' own triangles (and no dam)
    // `under`: the land alone, with no dam, railway or way on it (a railway bridge's bed is its deck: what runs under the
    // bridge asks for the land)
    tileHeight(x, z, cut = true, under = false) {
        const m = WorldData.TILE_M;
        const key = `${Math.floor(x / m)},${Math.floor(z / m)}`;
        const tile = this.data.tile(key);
        if (!tile) return null;
        const land = TerrainMesh.heightAt(tile, x, z, cut && this.cutsOf ? this.cutsOf(key) : null);
        if (under) return land;
        // (on a dam its top, as drawn: the land under it is cut, WorldDams)
        const dam = cut && this.dams ? this.dams.heightAt(x, z) : null;
        // (and on a railway's bed its ballast, as drawn: WorldRail.bedAt)
        const bed = cut && this.rail && land !== null ? this.rail.bedAt(x, z, land) : null;
        const top = dam === null || land === null ? land : Math.max(land, dam);
        const railed = bed === null ? top : Math.max(top, bed);
        // (and on a way to a building its bed: WorldAccess.bedAt; the land is laid under it)
        const way = cut && this.access && land !== null ? this.access.bedAt(x, z) : null;
        return way === null ? railed : Math.max(railed, way);
    }

    // Zone code at (x, z): the nearest node of the tile's zone layer; terrain where the tile is missing
    tileZone(x, z) {
        const m = WorldData.TILE_M;
        const tx = Math.floor(x / m), tz = Math.floor(z / m);
        const tile = this.data.tile(`${tx},${tz}`);
        if (!tile) return WorldData.ZONE.terrain;
        const n = WorldData.TILE_N;
        const i = Math.max(0, Math.min(n - 1, Math.round((x - tx * m) / WorldData.CELL_M)));
        const j = Math.max(0, Math.min(n - 1, Math.round((z - tz * m) / WorldData.CELL_M)));
        return tile.zones[j * n + i];
    }

    // The land cover class at (x, z) (WorldPhysics.landCover; tools/world/landcover.mjs COVER): the cell of the
    // tile's cover grid that colours the land there (TerrainMesh.colorAt), 0 where the tile or its cover is not held
    coverAt(x, z) {
        const m = WorldData.TILE_M, n = WorldData.COVER_N;
        const tx = Math.floor(x / m), tz = Math.floor(z / m);
        const cover = this.data.cover ? this.data.cover(`${tx},${tz}`) : null;
        if (!cover) return 0;
        const i = Math.max(0, Math.min(n - 1, Math.floor((x - tx * m) / (m / n))));
        const j = Math.max(0, Math.min(n - 1, Math.floor((z - tz * m) / (m / n))));
        return cover[j * n + i] || 0;
    }

    // Whether the world has (x, z) in detail: a height tile of its data covers it (held or not yet). Past them the
    // land is the far grid's
    mapped(x, z) {
        const m = WorldData.TILE_M;
        return typeof this.data.hasTile !== 'function' || this.data.hasTile(`${Math.floor(x / m)},${Math.floor(z / m)}`);
    }

    // The land's height at (x, z) away from the road band; `fallbackY` is the route height to fall back on
    landY(x, z, fallbackY) {
        const tile = this.tileHeight(x, z);
        if (tile !== null && Number.isFinite(tile)) return tile;
        const far = this.data.farHeight(x, z);
        return far !== null && Number.isFinite(far) ? far : fallbackY;
    }

    // The point beside a ride sample at a signed lateral
    static pointAt(point, lateral, out) {
        out.x = point.x + lateral * Math.cos(point.heading);
        out.z = point.z - lateral * Math.sin(point.heading);
        return out;
    }

    locate(x, z, hint, out = {}) {
        const last = this.route.points.length - 2;
        const start = Math.max(0, Math.min(last, Math.floor(hint ? hint.start : 0)));
        const end = Math.max(start, Math.min(last, Math.ceil(hint ? hint.end : last)));
        // (with no hint, the whole ride through the route's hash where it has one: WorldRoute.nearestWhole)
        if (!hint && start === 0 && end === last && this.route.nearestWhole) this.route.nearestWhole(x, z, this.scratch);
        else this.route.nearestSegment(x, z, start, end, this.scratch);
        const found = this.scratch;
        out.index = found.index;
        out.x = x;
        out.z = z;
        out.roadY = found.y;
        out.lateral = found.lateral;
        out.along = (x - found.x) * Math.sin(found.heading) + (z - found.z) * Math.cos(found.heading);
        // The share of the way from row `index` to the next (the ribbon is drawn linear between its rows)
        out.t = found.along;
        out.width = found.width;
        out.flags = this.route.points[found.index].flags;
        return out;
    }

    halfRoad(loc) {
        const point = this.route.points[Math.max(0, Math.min(this.route.points.length - 1, loc.index))];
        return point.width / 2;
    }

    // The verge's width on the `sign` side of the ride between row `index` and the next, at share `t`: the drawn verge
    // (RoadMesh.verges: RoadSurface.VERGE_M, less on a bridge or in a tube), and a stopping place's hard standing where
    // the ride has one (WorldPlaces: padN, padP).
    // `safe` reads every place, drawn or not (safeN, safeP): what the bike's surface rule calls the verge
    vergeAt(index, sign, t = 0, safe = false) {
        const points = this.route.points;
        const i = Math.max(0, Math.min(points.length - 1, index));
        const a = points[i], b = points[Math.min(points.length - 1, i + 1)];
        const u = Math.max(0, Math.min(1, t || 0));
        if (!safe) {
            // As RoadMesh draws each row's verge (RoadMesh.verges: narrower on a bridge and in a tube, and the hard
            // standing's on top), between the two rows. At VERGE_M on a structure's row, the physics stood on 1.1 m
            // of verge where 0.4 to 0.7 m is drawn, over a drop at a tunnel's portal onto a bridge (leg 4 s 11 066)
            const k = sign > 0 ? 1 : 0, va = RoadMesh.verges(a)[k], vb = RoadMesh.verges(b)[k];
            return va + (vb - va) * u;
        }
        const key = sign > 0 ? 'safeP' : 'safeN', pa = a[key] || 0, pb = b[key] || 0;
        return RoadSurface.VERGE_M + (pa || pb ? pa + (pb - pa) * u : 0);
    }

    groundY(x, z, hint, exact = false, loc = {}) {
        this.locate(x, z, hint, loc);
        return this.heightAt(loc, exact);
    }

    // `lift` is added where the answer is a road's ribbon or its verge (a side road's too): RoadMesh.LIFT_M gives the
    // surface as it is drawn (WorldGround.drawnY), 0 the height the physics rides. `coping` false reads a wall's coping
    // as the verge in front of it
    heightAt(loc, exact = false, lift = 0, coping = true) {
        const half = loc.width !== undefined ? loc.width / 2 : this.halfRoad(loc);
        const reach = Math.abs(loc.lateral);
        // (straight on past the ride's first or last row its road is no more: the lookout's car park lies there, and
        // read as the road's last height the bikes stood 1.1 m down in it)
        if (Math.abs(loc.along) > 1 && Number.isFinite(loc.x)) {
            const past = this.sideRoadY(loc.x, loc.z);
            if (past !== null) return past + lift;
        }
        const roofed = this.roofedAt(loc);
        if (reach <= half || (roofed && reach <= half + WorldGround.BENCH_M + 1)) return loc.roadY + lift;
        const at = this.position(loc);
        const side = this.sideRoadY(at.x, at.z);
        if (side !== null) return side + lift;
        // (a town's sidewalk beside the ride: its kerb's step at the carriageway's edge, its top out to its width)
        if (this.town) {
            const walk = this.town.sidewalkY(loc, half, reach);
            if (walk !== null) return walk + lift;
        }
        // (a way to a building is ridden on its bed as a side road is, over the ride's earthwork too: WorldAccess)
        // (on the ride's verge the higher of the two is what is drawn: at a mouth on a steep ride the way's level bed sank
        // under the verge on one side, and past the way's end stood over it on the other)
        const onVerge = this.access && reach <= half + this.vergeAt(loc.index, loc.lateral, loc.t);
        const way = this.access ? this.access.bedAt(at.x, at.z, onVerge) : null;
        if (way !== null) {
            if (!onVerge) return way + lift;
            if (!this.bridgeOrDrop(loc, half)) return Math.max(way + lift, this.earthworkY(loc, half, reach, lift));
            // (through a wall's line the way takes the coping's place, and the verge is still drawn over a bed below it)
            return this.wallBand(loc, half) ? Math.max(way, loc.roadY) + lift : way + lift;
        }
        const land = this.landY(at.x, at.z, loc.roadY);
        // On a retaining wall of the ride's plan, or the wall that goes on past its end, the verge is the ribbon's up to
        // the wall's side to the road; over the wall's thickness its coping, WALL_MIN_UP_M over the road (wallBand)
        const band = this.wallBand(loc, half);
        if (band && reach >= band.from && reach <= band.to) return loc.roadY + (coping ? RoadMesh.COPING_UP_M : 0) + lift;
        // Past the verge, the ground that closes a narrow gap between the ride and a side road beside it, as it is
        // drawn between two rows that both have it (WorldEnvironment.cleftAt)
        if (this.cleftAt && loc.index >= 0) {
            const sign = Math.sign(loc.lateral || 1), a = this.cleftAt(loc.index, sign), b = this.cleftAt(loc.index + 1, sign);
            const edge = half + this.vergeAt(loc.index, loc.lateral, loc.t), t = Math.max(0, Math.min(1, loc.t || 0));
            // (and at the end of a run, coming down to the land at the next row)
            const run = a ? (b ? a.run + (b.run - a.run) * t : a.run) : b ? b.run : 0;
            // (beside a slope of the ride the higher of the two is drawn: the slope falls from the verge's edge to the
            // fill and under it)
            if ((a || b) && reach > edge && reach - edge <= run) return Math.max(land, a && b ? a.y + (b.y - a.y) * t : a ? a.y + (Math.min(a.y, land) - a.y) * t : b.y + (Math.min(b.y, land) - b.y) * (1 - t), band || this.bridgeOrDrop(loc, half) ? -Infinity : this.earthworkY(loc, half, reach, lift));
        }
        // (on the verge the drawn verge is the top: the land is held under it, and at a tube's portal it is cut away.
        // Read as the higher of the two, the physics stood on the land's uncut height 4 m over the verge drawn at leg
        // 5's s 32 377)
        if (!this.bridgeOrDrop(loc, half)) return reach <= half + this.vergeAt(loc.index, loc.lateral, loc.t) ? this.earthworkY(loc, half, reach, lift) : Math.max(land, this.earthworkY(loc, half, reach, lift));
        if (band) return reach < band.from ? loc.roadY + lift : land;
        // Before a retaining wall the verge is the ribbon's, at the road's height, out to the parapet's inner face (the
        // parapet stands on the last PARAPET_W_M of the verge); on a viaduct out to its parapet
        const point = this.route.points[Math.max(0, Math.min(this.route.points.length - 1, loc.index))];
        if (point.viaduct) return reach < half + WorldGround.viaductParapet() ? loc.roadY + lift : land;
        // (and where a bridge's parapet is open, on the deck out to its edge)
        if (loc.flags && loc.flags.bridge) return reach <= half + RoadMesh.BRIDGE_DECK_M && this.parapetOpen(loc.index, Math.sign(loc.lateral || 1)) ? loc.roadY + lift : land;
        return reach < half + this.vergeAt(loc.index, loc.lateral, loc.t) - RoadMesh.PARAPET_W_M ? loc.roadY + lift : land;
    }

    // How a body on four wheels stands on the ground: `yAt(x, z)` read under each wheel, `base` m apart along `heading`
    // and `track` m apart across it. Fills out {y (the ground's plane under the middle), pitch, roll (radians, rotation.x
    // and rotation.z of an order YXZ; a positive roll is higher on its left)}. A wheel that reads ground steeper than STEEP
    // from the middle is beside a wall or over a drop: it takes the plane of the wheel opposite it. Bikes do not use this:
    // they stay upright on a side slope (Vehicle.groundPose)
    static stand(yAt, x, z, heading, base, track, out = {}) {
        const s = Math.sin(heading), c = Math.cos(heading), b = base / 2, w = track / 2;
        const middle = yAt(x, z);
        if (!Number.isFinite(middle)) return null;
        const most = WorldGround.STEEP * Math.hypot(b, w);
        const read = (along, across) => {
            const y = yAt(x + s * along + c * across, z + c * along - s * across) - middle;
            return Math.abs(y) <= most ? y : null;
        };
        let fl = read(b, w), fr = read(b, -w), rl = read(-b, w), rr = read(-b, -w);
        const pair = (p, q) => (p !== null ? p : q !== null ? -q : 0);
        [fl, rr] = [pair(fl, rr), pair(rr, fl)];
        [fr, rl] = [pair(fr, rl), pair(rl, fr)];
        out.pitch = -Math.atan((fl + fr - rl - rr) / (2 * base));
        out.roll = Math.atan((fl + rl - fr - rr) / (2 * track) * Math.cos(out.pitch));
        out.y = middle + (fl + fr + rl + rr) / 4;
        return out;
    }

    static get STEEP() { return 0.8; }

    // The ground at a located point as it is drawn: the ribbon and the verge RoadMesh.LIFT_M over the road's height,
    // the fill and the land on their triangles (what a wheel or a foot stands on: Vehicle.groundPose). A wall's coping
    // is a face beside the bike, not ground under it: read there, the verge goes on at its height (a tyre against the
    // 0.5 m coping read it as a 32 degree bank and laid the bike down)
    drawnY(loc) {
        return this.heightAt(loc, false, RoadMesh.LIFT_M, false);
    }

    // Where a retaining wall of the ride's plan stands at loc's side (WorldEnvironment.walledAt), or the wall that goes
    // on past its end (taperAt): {from, to}, the reach from the centre line of its side to the road (the coping's inner
    // edge, COPING_W_M in from its face, which stands STONE_PROUD_M out from the verge's edge) and of its face. Null
    // where none stands or the plan is not known
    wallBand(loc, half) {
        if (loc.flags && loc.flags.bridge) return null;
        const sign = Math.sign(loc.lateral || 1);
        const walled = this.walledAt ? this.walledAt(loc.index, sign) : undefined;
        if (walled === undefined) return null;
        const face = half + this.vergeAt(loc.index, loc.lateral, loc.t) + RoadMesh.STONE_PROUD_M;
        if (!walled) {
            // (the wall past an end stands where it holds 0.1 m of the fill's fall or more, as it is drawn, or where
            // it goes on to the next wall)
            const share = this.taperAt ? this.taperAt(loc.index, sign, loc.t) : 0;
            // (and wherever its parapet is drawn, WorldEnvironment.parapetAt: the stone under it is)
            const railed = this.parapetAt && this.parapetAt(loc.index, sign, loc.t ?? 0);
            // (as it is laid at full detail, WorldEnvironment.stoneAt, where it is drawn)
            const laid = this.stoneAt ? this.stoneAt(loc.index, sign, loc.t ?? 0) : undefined;
            if (laid === false) return null;
            if (laid === undefined && !railed && !(this.bridgedAt && this.bridgedAt(loc.index, sign))) {
                if (!(share > 0)) return null;
                const point = this.route.points[Math.max(0, Math.min(this.route.points.length - 1, loc.index))];
                const at = WorldGround.pointAt(point, sign * (face - RoadMesh.STONE_PROUD_M), this.scratchBand || (this.scratchBand = {}));
                if ((loc.roadY - this.landY(at.x, at.z, loc.roadY)) * share < 0.1) return null;
            }
        }
        // (as the coping is drawn there at full detail, WorldEnvironment.copingAt: none where none is laid)
        const drawn = this.copingAt ? this.copingAt(loc.index, sign) : undefined;
        if (drawn === null) return null;
        if (drawn) {
            const u = Math.max(0, Math.min(1, loc.t || 0)), to = drawn[0] + (drawn[2] - drawn[0]) * u, from = drawn[1] + (drawn[3] - drawn[1]) * u;
            return { from: Math.max(half, from), to };
        }
        // (never on the carriageway itself: where a verge narrows by a junction the coping reaches over its edge)
        return { from: Math.max(half, face - RoadMesh.COPING_W_M), to: face };
    }

    // The fill RoadMesh draws beside the road (edgeWorks' apron): the verge at the road's height, then a slope at the
    // importer's batter down from the verge's edge. The 8 m tile triangles lie under it near the edge on a fill.
    // It runs out only as far as it takes to fall from the edge to the land at the edge (as the apron is drawn); where
    // that is further than WorldEnvironment.APRON_RUN_M, the apron's foot stands on the land there and its slope is
    // steeper than the batter (WorldEnvironment.edgeFoot)
    earthworkY(loc, half, reach, lift = 0) {
        const edge = half + this.vergeAt(loc.index, loc.lateral, loc.t);
        if (reach <= edge) return loc.roadY + lift;
        // (none where edgeWorks laid no slope on the segment at full detail, WorldEnvironment.slopeAt: the land is the
        // ground there. A slope the physics read where none is drawn stood 4 m over the land beside a wall's end at the
        // Tremola's s 1 257)
        if (this.slopeAt && this.slopeAt(loc.index, Math.sign(loc.lateral || 1)) === false) return -Infinity;
        const point = this.route.points[Math.max(0, Math.min(this.route.points.length - 1, loc.index))];
        const side = Math.sign(loc.lateral || 1);
        const at = WorldGround.pointAt(point, side * edge, this.scratchEdge || (this.scratchEdge = {}));
        const most = WorldEnvironment.APRON_RUN_M;
        // Past a wall's end the wall's face goes on and holds a share of the fill's fall (RoadMesh.edgeWorks `taper`,
        // WorldEnvironment.taperAt): the slope starts that much under the edge and is that much shorter, as it is drawn
        const held = this.taperAt ? this.taperAt(loc.index, side, loc.t) : 0;
        const run = Math.max(0, loc.roadY - this.landY(at.x, at.z, loc.roadY)) / RoadMesh.BATTER;
        if (run <= most) return reach - edge <= run * (1 - held) ? loc.roadY - run * RoadMesh.BATTER * held - (reach - edge) * RoadMesh.BATTER : -Infinity;
        if (reach - edge > most * (1 - held)) return -Infinity;
        const foot = WorldGround.pointAt(point, side * (edge + most), this.scratchFoot || (this.scratchFoot = {}));
        const slope = Math.max(RoadMesh.BATTER, (loc.roadY - this.landY(foot.x, foot.z, loc.roadY)) / most);
        return loc.roadY - most * slope * held - (reach - edge) * slope;
    }

    // No fill on a bridge (its parapet), and none where the importer marks a retaining wall or a drop just past the
    // verge (where WorldEnvironment.edgeFoot reads it to draw a wall instead of the fill)
    bridgeOrDrop(loc, half) {
        if (loc.flags && loc.flags.bridge) return true;
        // Where the ride's wall plan is known (WorldEnvironment.walledAt), the drawn wall is the wall
        const planned = this.walledAt ? this.walledAt(loc.index, Math.sign(loc.lateral || 1)) : undefined;
        if (planned !== undefined) return planned;
        const point = this.route.points[Math.max(0, Math.min(this.route.points.length - 1, loc.index))];
        const out = WorldGround.pointAt(point, Math.sign(loc.lateral || 1) * (half + this.vergeAt(loc.index, loc.lateral, loc.t) + WorldEnvironment.FOOT_PROBE_M), this.scratchDrop || (this.scratchDrop = {}));
        const zone = this.tileZone(out.x, out.z);
        return zone === WorldData.ZONE.drop || zone === WorldData.ZONE.wall;
    }

    // The road's edge on loc's side stands on a retaining wall with a parapet: a drop node just past the verge (the
    // upper road's wall, WorldEnvironment.edgeFoot) where the land lies RoadMesh.PARAPET_DROP_M or more under the road
    onRetainingWall(loc, half) {
        const point = this.route.points[Math.max(0, Math.min(this.route.points.length - 1, loc.index))];
        const out = WorldGround.pointAt(point, Math.sign(loc.lateral || 1) * (half + this.vergeAt(loc.index, loc.lateral, loc.t) + WorldEnvironment.FOOT_PROBE_M), this.scratchWall || (this.scratchWall = {}));
        const planned = this.walledAt ? this.walledAt(loc.index, Math.sign(loc.lateral || 1)) : undefined;
        if (planned === false || (planned === undefined && this.tileZone(out.x, out.z) !== WorldData.ZONE.drop)) return false;
        const land = this.tileHeight(out.x, out.z);
        const roadY = Number.isFinite(loc.roadY) ? loc.roadY : point.y;
        return land !== null && roadY - land >= RoadMesh.PARAPET_DROP_M;
    }

    // (x, z) of a located point; the point itself when it carries one
    position(loc) {
        if (loc.x !== undefined && loc.z !== undefined) return loc;
        return this.framePoint(loc.index, loc.t, loc.lateral, this.scratchPoint || (this.scratchPoint = {}));
    }

    // The point `lateral` from the ride at share t of the way from row `index` to the next, in the ribbon's own frame
    // (WorldRoute.frame, where the projection measures it): the rows' points and normals, each lerped. Read at the
    // row alone, a point 30 m out on a bend stood up to 7 m from where the bike was (off a side road, over a drop)
    framePoint(index, t, lateral, out) {
        const points = this.route.points, last = points.length - 1;
        const i = Math.max(0, Math.min(last, index));
        const a = points[i];
        const u = i < last && t > 0 ? Math.min(1, t) : 0;
        if (u === 0) return WorldGround.pointAt(a, lateral, out);
        const b = points[i + 1];
        const nx = Math.cos(a.heading) + u * (Math.cos(b.heading) - Math.cos(a.heading));
        const nz = -Math.sin(a.heading) - u * (Math.sin(b.heading) - Math.sin(a.heading));
        out.x = a.x + (b.x - a.x) * u + lateral * nx;
        out.z = a.z + (b.z - a.z) * u + lateral * nz;
        return out;
    }

    // What the ground is at loc.lateral: {kind, side, sign, start}. `start` is how far
    // from the centre line the zone begins, the face the bike is put back to on a wall. A wall that is drawn to a
    // height has it (`height`, metres over the road: a parapet, a wall's coping); a wall whose face is a line along the
    // road at `start` says so (`line`: a parapet, the rock beside a tunnel's road; a rock face of the land is read
    // from the 8 m zone layer and has none). Vehicle.brushWall reads both
    // `loc.t` is how far along its piece loc is: a parapet past a wall's end can start part of the way along one
    // (WorldEnvironment.parapetAt)
    // Whether loc lies in a tube: its segment's two rows are a tunnel's or a gallery's, as the tube is drawn (TubeLining
    // and the portal stand at the last roofed row). Read from the segment's first row alone, the segment from a
    // tunnel's last row out onto a bridge (leg 4 s 11 064.5 to 11 068.4) had the tube's bench at the road's height
    // 8 m out and its rock wall past it, over a drop of 19 m with nothing drawn there
    roofedAt(loc) {
        const points = this.route.points, roof = WorldRoute.FLAG.tunnel | WorldRoute.FLAG.gallery;
        if (!(loc.index >= 0) || !points.length) return loc.flags ? !!(loc.flags.tunnel || loc.flags.gallery) : false;
        const i = Math.min(points.length - 1, loc.index), j = Math.min(points.length - 1, i + 1);
        return !!(points[i].bits & roof) && !!(points[j].bits & roof);
    }

    // Beside a tube of the ride, what a side road's own tube makes of (x, z) at the ride's height y: 'road' on its floor
    // (its carriageway and walkways, out to SIDE_TUBE_FLOOR_M short of its walls, RoadMesh.TUBE_WALL_M past its edge),
    // 'wall' in its walls' band past that, or null with no side road there within `most` of y (another road over or
    // under the tube is not its mouth)
    sideTubeAt(x, z, y, most = WorldGround.SIDE_TUBE_LEVEL_M) {
        const level = y2 => y2 !== null && Math.abs(y2 - y) <= most;
        if (level(this.sideRoadY(x, z, RoadMesh.TUBE_WALL_M - WorldGround.SIDE_TUBE_FLOOR_M))) return 'road';
        if (level(this.sideRoadY(x, z, RoadMesh.TUBE_WALL_M + WorldGround.SIDE_TUBE_WALL_M))) return 'wall';
        return null;
    }

    // How far short of a side tube's wall its floor is ridden, the band of its walls past that, and how far over or under
    // the ride's height a side road is still the mouth's
    static get SIDE_TUBE_FLOOR_M() { return 0.3; }
    static get SIDE_TUBE_WALL_M() { return 1.5; }
    static get SIDE_TUBE_LEVEL_M() { return WorldRoute.ROOF_M - 0.5; }

    zoneAt(loc, halfRoad) {
        const sign = loc.lateral < 0 ? -1 : 1;
        const reach = Math.abs(loc.lateral);
        const at = this.position(loc);
        if (reach <= halfRoad) return { kind: 'road', side: this.roadSide, sign, start: 0 };
        // A town's sidewalk is ridden as a road (TownGround)
        if (this.town && this.town.sidewalkY(loc, halfRoad, reach) !== null) return { kind: 'road', side: this.roadSide, sign, start: halfRoad, paved: true };
        const point = this.route.points[Math.max(0, Math.min(this.route.points.length - 1, loc.index))];
        const works = reach <= halfRoad + WorldGround.WORKS_REACH_M;
        if (works && this.roofedAt(loc)) {
            // A side road that leaves the tube in a tube of its own (leg 3's j39, the underpass to the forts' track) is
            // that road out to its tube's walls, at the ride's level: the ride's rock was a wall over the whole of the
            // drawn mouth and the side tube within WORKS_REACH_M, and a rider who turned in crashed into nothing drawn.
            // Its own tube's walls stand where they are drawn: a wall at the place itself, never the ride's rock line
            // 7 m back toward the ride
            // (past the tube's own walls a side road can be neither over nor under it: it is that road at any height,
            // as past a retaining wall's face. A side road that climbs away beside a falling gallery stood 6 m over
            // the ride's row 10 m past j39's far portal)
            const beside = reach > halfRoad + RoadMesh.TUBE_WALL_M + WorldGround.SIDE_TUBE_WALL_M;
            const tube = this.sideTubeAt(at.x, at.z, point.y, beside ? Infinity : WorldGround.SIDE_TUBE_LEVEL_M);
            if (tube === 'road') return { kind: 'road', side: this.roadSide, sign, start: halfRoad + WorldGround.BENCH_M };
            if (tube === 'wall' && reach > halfRoad + WorldGround.BENCH_M) return { kind: 'wall', side: this.wallSide, sign, start: reach, line: true };
            // Rock beside a tunnel or gallery: a wall just past the kerb
            return { kind: reach <= halfRoad + WorldGround.BENCH_M ? 'shoulder' : 'wall', side: this.benchSide, sign, start: reach <= halfRoad + WorldGround.BENCH_M ? halfRoad : halfRoad + WorldGround.BENCH_M, line: true };
        }
        // A bridge has its parapet at the edge of the deck: past it there is no ground to ride or fall to (a viaduct's
        // stands on its face, at the verge's edge: RoadMesh.viaduct)
        // (but under the deck, a road whose surface is drawn more than SIDE_PASS_M under it is that road: a rider on a
        // side road that passes under the ride's bridge met the deck's parapet as a wall in the open air, gotthard-north
        // and lookout-andermatt j12 and j13, 100 m down their side roads)
        if (works && point.bits & WorldRoute.FLAG.bridge) {
            const under = this.sideRoadY(at.x, at.z);
            if (under !== null && under < point.y - WorldEnvironment.SIDE_PASS_M) return { kind: 'road', side: this.roadSide, sign, start: halfRoad };
        }
        // (past the parapet a side road is that road, at any height, as past a retaining wall's face: the rider on it came
        // along it. Read as the parapet out to WORKS_REACH_M, a side road that leaves by a bridge's end and runs on beside
        // it was a wall on the open road, 5 to 9 m from the one drawn)
        if (works && point.bits & WorldRoute.FLAG.bridge && reach > halfRoad + (point.viaduct ? WorldGround.viaductParapet() : WorldGround.PARAPET_M) + RoadMesh.PARAPET_W_M + WorldGround.WALL_BACK_M && this.sideRoadY(at.x, at.z) !== null) return { kind: 'road', side: this.roadSide, sign, start: halfRoad };
        if (works && point.bits & WorldRoute.FLAG.bridge && !this.parapetOpen(loc.index, sign)) return { kind: 'wall', side: this.wallSide, sign, start: halfRoad + (point.viaduct ? WorldGround.viaductParapet() : WorldGround.PARAPET_M), line: true, height: RoadMesh.PARAPET_H_M };
        // (where the parapet is open the deck runs on to its edge, and the side road that leaves there from it)
        if (works && point.bits & WorldRoute.FLAG.bridge && (reach <= halfRoad + RoadMesh.BRIDGE_DECK_M || this.sideRoadY(at.x, at.z) !== null)) return { kind: 'road', side: this.roadSide, sign, start: halfRoad };
        // Where the road's edge stands on a retaining wall (the importer's drop node just past the verge, where RoadMesh
        // draws the wall and its parapet instead of the fill): the verge is drawn at the road's height up to the
        // parapet, and the parapet is solid, a wall at its inner face. A drop past a bench or open ground stays a fall
        // A retaining wall of the ride's plan, and the wall past its end, stand WALL_MIN_UP_M over the road from the
        // coping's inner edge: a rider who leaves the road there meets the wall's side, that high. Its parapet, where it
        // has one (as it is drawn, WorldEnvironment.parapetAt: along the whole of a wall with a drop of PARAPET_DROP_M
        // or more and on past its end to the wall's closed end), stands on the coping's outer PARAPET_W_M, half a metre
        // further out than the side the tyres meet
        // A row of marker stones on a low wall stands where its parapet would (Scenery.wallRuns, WorldEnvironment.wallStoned)
        const band = works ? this.wallBand(loc, halfRoad) : null;
        if (band) {
            // (past the wall's face a side road is that road, at any height: a rider on it came along it, since one on the
            // ride is stopped at the coping, a wall's width before the face. Held to the ride's height within 1.5 m, a
            // side road that ran down behind the wall at two junctions was a wall to the rider on it)
            if (reach > band.to && this.sideRoadY(at.x, at.z) !== null) return { kind: 'road', side: this.roadSide, sign, start: band.to };
            // (the parapet as drawn is solid over the wall's thickness and WALL_BACK_M past its face, so a sliding bike or
            // a falling rider is not through it in a step; farther out is the land the wall stands over: read as a wall
            // all the way out, a bike cutting across that land met a solid parapet several metres from the one drawn)
            const railed = this.onRetainingWall(loc, halfRoad) || !!(this.wallStoned && this.wallStoned(loc.index, sign)) || (reach <= band.to + WorldGround.WALL_BACK_M && !!(this.parapetAt && this.parapetAt(loc.index, sign, loc.t ?? 0)));
            return reach > band.from ? { kind: 'wall', side: this.wallSide, sign, start: band.from, parapet: railed, line: true, height: RoadMesh.COPING_UP_M } : { kind: 'shoulder', side: this.benchSide, sign, start: halfRoad };
        }
        if (works && this.onRetainingWall(loc, halfRoad)) {
            const parapet = halfRoad + this.vergeAt(loc.index, loc.lateral, loc.t) - RoadMesh.PARAPET_W_M;
            return reach > parapet ? { kind: 'wall', side: this.wallSide, sign, start: parapet, parapet: true, line: true, height: RoadMesh.PARAPET_H_M } : { kind: 'shoulder', side: this.benchSide, sign, start: halfRoad };
        }
        const kind = this.kindAt(at.x, at.z);
        // A town's paving is ridden as a road where the land would be (TownGround.paved)
        if ((kind === 'runoff' || kind === 'shoulder') && this.town && this.town.paved(at.x, at.z)) return { kind: 'road', side: this.roadSide, sign, start: reach, paved: true };
        // Where the zone began: step back toward the road while the kind holds
        let start = reach;
        const probe = {};
        for (let d = reach - 0.5; d > halfRoad; d -= 0.5) {
            this.framePoint(loc.index, loc.t, sign * d, probe);
            if (this.kindAt(probe.x, probe.z) !== kind) break;
            start = d;
        }
        if (start <= halfRoad + 0.5) start = halfRoad;
        return { kind, side: kind === 'runoff' ? this.openSide : kind === 'shoulder' ? this.benchSide : this.wallSide, sign, start };
    }

    // The surface of a side road that passes over or under the ride at loc, for a rider at height y on it, or null: a
    // rider more than SIDE_PASS_M over or under the ride, on a side road that is too, is on that road, also where its
    // carriageway crosses the ride's band in plan. Read as the ride's surface there, a rider on a side road under a
    // bridge was put up on the deck 6 m over it (lookout-andermatt j70), one under a stretch with no bridge in the data 5 m
    // up into the ride's parapet (gotthard-north j13), and one on the road over a tunnel 7 m down into it
    // (lookout-andermatt j88). Under it at any depth, the rider may be falling; over it no further than SIDE_ON_M off
    // the road, so a bike that jumps on the ride is not lifted onto a road above
    passRideY(loc, y, roadY = loc.roadY) {
        const pass = WorldEnvironment.SIDE_PASS_M;
        if (!Number.isFinite(y) || !Number.isFinite(roadY) || Math.abs(y - roadY) <= pass) return null;
        const at = this.position(loc);
        const side = this.sideRoadY(at.x, at.z);
        if (side === null) return null;
        if (y < roadY) return side < roadY - pass ? side : null;
        return side > roadY + pass && y >= side - WorldGround.SIDE_ON_M ? side : null;
    }

    // The surface class ({name, grip, rough}) of the side road under (x, z) at about height y where it is not plain
    // asphalt (js/world/surfaces.js), or null: on a side road as drawn (sideRoadY) and off the ride's own carriageway
    // and verge, so a rider on the timed line who runs by a track's mouth keeps the ride's grip
    surfaceAt(x, z, y = null) {
        // (a gravel track or footpath to a building: WorldAccess.surfaceAt; off the ride's carriageway and verge)
        if (this.access) {
            const way = this.access.surfaceAt(x, z, y);
            if (way) {
                // (the ride's carriageway and verge keep the ride's grip; a place past the ends of the ride's nearest
                // segment, not abreast of it, is off the ride)
                const loc = this.locate(x, z, null, this.surfaceLoc || (this.surfaceLoc = {}));
                if (Math.abs(loc.along) > 1 || Math.abs(loc.lateral) > loc.width / 2 + this.vergeAt(loc.index, Math.sign(loc.lateral) || 1, loc.t)) return way;
            }
        }
        // (the gravel of a stand by the road: js/world/stands.js)
        if (typeof Stands !== 'undefined' && Stands.share(x, z) > 0.5 && this.sideRoadY(x, z) === null) {
            const loc = this.locate(x, z, null, this.surfaceLoc || (this.surfaceLoc = {}));
            if (Math.abs(loc.lateral) > loc.width / 2 + this.vergeAt(loc.index, Math.sign(loc.lateral) || 1, loc.t)) return { ...Stands.GRIP };
        }
        // (a stopping place's loose or old pad, out from the carriageway's edge to its depth: WorldPlaces.PAD_GRIP)
        const pad = this.padSurfaceAt(x, z, y);
        if (pad) return pad;
        const surfaces = this.data && this.data.surfaces;
        if (!surfaces || !surfaces.segments.length || this.sideRoadY(x, z, WorldSurfaces.REACH_M) === null) return null;
        const found = surfaces.at(x, z, y);
        if (!found) return null;
        const loc = this.locate(x, z, null, this.surfaceLoc || (this.surfaceLoc = {}));
        const ride = Math.abs(loc.lateral) <= loc.width / 2 + this.vergeAt(loc.index, Math.sign(loc.lateral) || 1, loc.t);
        return ride && (y === null || Math.abs(loc.roadY - y) <= WorldSurfaces.LEVEL_M) ? null : found;
    }

    // The grip class of a stopping place's pad under (x, z) at about height y (WorldPlaces.PAD_GRIP: dirt, gravel, old
    // asphalt), or null: past the carriageway's edge and no further out than the pad's depth where it is drawn, as
    // WorldPlaces.apply wrote it on the route's points (hardN, hardP: the hard standing of its look, not the whole
    // carved strip). New asphalt grips as the road does
    padSurfaceAt(x, z, y = null) {
        if (typeof WorldPlaces === 'undefined') return null;
        const points = this.route.points;
        if (this.hasPads === undefined) this.hasPads = points.some(p => p.padSurface && WorldPlaces.PAD_GRIP[p.padSurface]);
        if (!this.hasPads) return null;
        const loc = this.locate(x, z, null, this.padLoc || (this.padLoc = {}));
        if (Math.abs(loc.along) > 1 || (y !== null && Number.isFinite(loc.roadY) && Math.abs(loc.roadY - y) > WorldSurfaces.LEVEL_M)) return null;
        const i = Math.max(0, Math.min(points.length - 2, loc.index)), a = points[i], b = points[i + 1];
        const key = loc.lateral < 0 ? 'hardN' : 'hardP';
        const u = Math.max(0, Math.min(1, loc.t || 0)), depth = (a[key] || 0) + ((b[key] || 0) - (a[key] || 0)) * u;
        const out = Math.abs(loc.lateral) - loc.width / 2;
        if (!(depth > 0) || out <= 0 || out > depth) return null;
        const grip = WorldPlaces.PAD_GRIP[(a[key] ? a : b).padSurface];
        return grip ? { ...grip } : null;
    }

    // The bike's zone kind at (x, z): road, shoulder (the bench), runoff, wall or fall
    kindAt(x, z) {
        if (this.sideRoadY(x, z) !== null) return 'road';
        // (a way to a building is ridden as a road: WorldAccess)
        if (this.access && this.access.pathAt(x, z)) return 'road';
        const zones = WorldData.ZONE;
        switch (this.tileZone(x, z)) {
            case zones.road: return 'road';
            case zones.bench: return 'shoulder';
            case zones.wall: return 'wall';
            case zones.drop: return 'fall';
            default: return 'runoff';
        }
    }

    restY(loc) {
        return loc.roadY - WorldGround.FALL_M;
    }

    // The same ground on both sides: the tile's zones carry the difference
    sideAt() {
        return this.openSide;
    }

    // The surface of a lake the bike is in, or null on dry land
    waterLevel(loc) {
        const at = this.position(loc);
        if (this.tileZone(at.x, at.z) !== WorldData.ZONE.water) return null;
        const h = this.tileHeight(at.x, at.z);
        return h === null ? null : h + 0.01;
    }
}
