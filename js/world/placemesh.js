// PlaceMesh: the few things that make a stopping place (WorldPlaces) read as a stop. The pad itself is ground: RoadMesh
// draws it in the ribbon, in its surface (RoadSurface.PAD), so nothing here lies over it but the paint of a car park's
// bays. Each kind's props are one row of PlaceMesh.KIT; nothing names a place, and nothing drawn carries text.
//
//   viewpoint  a low course of dressed stone along the pad's outer edge with a rail of round steel posts and tubes on
//              it, and a bench of timber slats on cast legs facing out over the drop
//   layby      by its look (WorldPlaces.STYLE): a dirt strip has nothing but sometimes one marker post; a gravel bay
//              sometimes a timber bench or a waste bin; old asphalt sometimes a bin; plain asphalt nothing; the full kind
//              a low kerb along the pad's outer edge, a white marker post with its band and reflector at each end of it,
//              a bench and a bin, and sometimes a picnic table or an information board (a blank panel). The furniture
//              stands on the verge past the pad's outer edge, off the hard standing the riders wait on
//   carpark    the lines of its bays across the pad and a waste bin
// A bin is a round drum on a post with a lid and a rim; a stone or a kerb has its top edges chamfered; a post is
// chamfered at its head. Round parts are prisms of PlaceMesh.ROUND sides with no hidden faces.
//
// One mesh for the places within KIT.reachM of the bike, in RoadMesh's vertex-coloured material (it takes the haze),
// built again when that set changes (every few hundred metres): one draw call, and only the near places' triangles.
// Everything a bike could ride into is solid: `at` answers as Scenery.houseAt does, with the thing's name.
class PlaceMesh {
    static get KIT() {
        return {
            // (600 until the props had round parts, slats and chamfers: a prop is a few pixels from 400 m)
            reachM: 400,
            // Past it, out to farM, a place is its stone course alone, plain boxes of farPieceM: a pale line along the road
            // that is seen from far off and came in at once at 400 m
            farM: 1200, farPieceM: 6,
            colors: { stone: [0.56, 0.55, 0.52], cap: [0.62, 0.61, 0.58], wood: [0.36, 0.3, 0.24], timber: [0.3, 0.26, 0.21], metal: [0.24, 0.26, 0.27], white: [0.9, 0.9, 0.87], band: [0.12, 0.12, 0.12], bin: [0.2, 0.31, 0.23], paint: [0.88, 0.88, 0.84], reflector: [0.95, 0.62, 0.12], frame: [0.27, 0.22, 0.16], panel: [0.72, 0.7, 0.6] },
            // The stone course: insetM in from the pad's outer edge, widthM across, heightM high, laid in pieces of
            // pieceM. The rail stands on it: posts every everyM, bars at `bars` over the stone
            viewpoint: {
                edge: { insetM: 0.1, widthM: 0.4, heightM: 0.35, pieceM: 3 },
                rail: { postM: 0.07, everyM: 2.5, barM: 0.05, bars: [0.35, 0.7], heightM: 0.75 },
                bench: { lengthM: 1.6, depthM: 0.42, seatM: 0.42, backM: 0.85, fromEdgeM: 0.95, fromStartM: 2, slats: 3, backSlats: 2, slatM: 0.035 }
            },
            layby: {
                kerb: { insetM: 0.05, widthM: 0.22, heightM: 0.14, pieceM: 4 },
                post: { sizeM: 0.12, heightM: 1, band: [0.72, 0.86], insetM: 0.35 },
                bin: { sizeM: 0.45, heightM: 0.85, fromEdgeM: 0.55, fromStartM: 1.5 },
                // The furniture on the verge past the hard standing's outer edge: its near side pastM out from it.
                // A picnic table: its top and a seat each side along the road, on two timber trestles. An information
                // board: a blank panel on two posts under a small roof, facing the road
                pastM: 0.42,
                table: { lengthM: 1.6, topM: 0.56, topY: 0.74, seatM: 0.18, seatY: 0.44, seatOutM: 0.36, thickM: 0.045 },
                board: { widthM: 1.1, panelM: 0.7, panelY: 0.85, postM: 0.08, roofM: 0.14, thickM: 0.05 }
            },
            // Bays along the pad for parallel parking: a line across it every everyM, from fromCarriagewayM past the
            // carriageway's edge to insetM short of the hard standing's outer edge
            carpark: {
                bay: { everyM: 5.5, lineM: 0.12, fromCarriagewayM: 0.35, insetM: 0.25, liftM: 0.006 },
                bin: { sizeM: 0.45, heightM: 0.85, fromEdgeM: 0.55, fromStartM: 1.5 }
            }
        };
    }

    // The sides of a round part (a post, a tube, a bin)
    static get ROUND() { return 6; }

    // `places` a WorldPlaces, `route` the ride; builds the props of every open place
    constructor(places, route, areas = []) {
        this.areas = areas;
        this.route = route;
        this.group = new THREE.Group();
        this.group.name = 'world-places';
        this.solids = [];
        // Each place's props: {place, at {x, z}, positions, shades, triangles}; `total` their triangles, `triangles`
        // those drawn now
        this.parts = [];
        this.total = 0;
        this.triangles = 0;
        this.key = null;
        this.mesh = null;
        this.sample = {};
        for (const place of places.list) {
            // (one on a wayside area has that area's own works, RimWorks: nothing of it stands by the ride's pad)
            if (place.area) continue;
            const part = this.build(place);
            if (!part) continue;
            this.parts.push(part);
            this.total += part.triangles;
        }
    }

    // The ground point at ride distance s, `lateral` across: {x, y, z, heading} on the drawn pad
    frame(s, lateral) {
        const p = this.route.sample(s, this.sample);
        return { x: p.x + lateral * Math.cos(p.heading), y: p.y + RoadMesh.LIFT_M, z: p.z - lateral * Math.sin(p.heading), heading: p.heading, width: p.width };
    }

    // How far out on its side a place's pad reaches at ride distance s, from the centre line
    edgeOf(place, s) {
        return this.route.sample(s, this.sample).width / 2 + RoadSurface.VERGE_M + WorldPlaces.padOf(place, s);
    }

    // A box `across` by `up` by `along` standing `lift` over the pad at (s, lateral); `solid` names it for the bike
    box(out, s, lateral, lift, across, up, along, color, solid = null) {
        const f = this.frame(s, lateral);
        RoadMesh.box(out, f.x, f.y + lift + up / 2, f.z, across, up, along, f.heading, color);
        if (solid) this.solids.push({ x: f.x, z: f.z, heading: f.heading, along, across, label: solid });
    }

    // A box whose top edges are chamfered by `bevel` on its four sides: a stone, a kerb or a post's head. No underside
    chamfered(out, s, lateral, lift, across, up, along, bevel, color, top = color, solid = null) {
        const from = out.positions.length;
        const f = this.frame(s, lateral);
        const cos = Math.cos(f.heading), sin = Math.sin(f.heading);
        const at = (lx, ly, lz) => [f.x + lx * cos + lz * sin, f.y + lift + ly, f.z - lx * sin + lz * cos];
        const hx = across / 2, hz = along / 2, b = Math.min(bevel, hx * 0.8, hz * 0.8, up * 0.8), y1 = up - b;
        const low = [at(-hx, 0, -hz), at(hx, 0, -hz), at(hx, 0, hz), at(-hx, 0, hz)];
        const mid = [at(-hx, y1, -hz), at(hx, y1, -hz), at(hx, y1, hz), at(-hx, y1, hz)];
        const high = [at(-hx + b, up, -hz + b), at(hx - b, up, -hz + b), at(hx - b, up, hz - b), at(-hx + b, up, hz - b)];
        for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            RoadMesh.quad(out, low[j], low[i], mid[i], mid[j], color);
            RoadMesh.quad(out, mid[j], mid[i], high[i], high[j], top);
        }
        RoadMesh.quad(out, high[3], high[2], high[1], high[0], top);
        if (solid) this.solids.push({ x: f.x, z: f.z, heading: f.heading, along, across, label: solid });
        if (out.stone) out.stone.push([from, out.positions.length]);
    }

    // A round part from a to b ([x, y, z]), `radius` round and ROUND sided, its ends closed when `caps`
    static round(out, a, b, radius, color, caps = false) {
        const n = PlaceMesh.ROUND;
        const axis = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
        const u = new THREE.Vector3(0, 1, 0).cross(axis);
        if (u.lengthSq() < 1e-6) u.set(1, 0, 0); else u.normalize();
        const v = axis.clone().cross(u).normalize();
        const ring = (p) => Array.from({ length: n }, (_, k) => {
            const t = (k / n) * Math.PI * 2, c = Math.cos(t) * radius, d = Math.sin(t) * radius;
            return [p[0] + u.x * c + v.x * d, p[1] + u.y * c + v.y * d, p[2] + u.z * c + v.z * d];
        });
        const ra = ring(a), rb = ring(b);
        for (let k = 0; k < n; k++) {
            const j = (k + 1) % n;
            RoadMesh.quad(out, ra[k], ra[j], rb[j], rb[k], color);
        }
        if (!caps) return;
        for (let k = 1; k < n - 1; k++) {
            out.positions.push(...rb[0], ...rb[k], ...rb[k + 1], ...ra[0], ...ra[k + 1], ...ra[k]);
            for (let i = 0; i < 6; i++) out.shades.push(...color);
        }
    }

    // Whether a stop's car park covers the pad at (s, lateral): it has its own lines and its own bin. (A bin of a roadside
    // place stood in the middle of the Oberalp's asphalt, and its lines lay across the bays)
    covered(s, lateral) {
        if (!this.areas.length) return false;
        const f = this.frame(s, lateral);
        return this.areas.some(a => StopArea.inside(a.ring, f.x, f.z));
    }

    // A point standing `lift` over the pad at (s, lateral)
    point(s, lateral, lift) {
        const f = this.frame(s, lateral);
        return [f.x, f.y + lift, f.z];
    }

    // A waste bin: a round drum on a post, a lid with its rim, the drum open to nobody: no text, no mark
    bin(out, s, lateral, N, C) {
        if (this.covered(s, lateral)) return;
        const r = N.sizeM / 2;
        PlaceMesh.round(out, this.point(s, lateral, 0), this.point(s, lateral, N.heightM - 0.55), 0.04, C.metal);
        PlaceMesh.round(out, this.point(s, lateral, N.heightM - 0.6), this.point(s, lateral, N.heightM - 0.02), r, C.bin, true);
        PlaceMesh.round(out, this.point(s, lateral, N.heightM - 0.08), this.point(s, lateral, N.heightM + 0.03), r + 0.025, C.metal, true);
        const f = this.frame(s, lateral);
        this.solids.push({ x: f.x, z: f.z, heading: f.heading, along: N.sizeM, across: N.sizeM, label: 'waste bin' });
    }

    // A car park's bay lines: [{s, inner, outer}], inner and outer from the centre line. The paint stops on the hard
    // standing: the shader lays its asphalt from the carriageway's edge out to the pad's depth, and the verge's gravel
    // and grass lie past it
    bayLines(place) {
        const Y = PlaceMesh.KIT.carpark.bay;
        const a = place.s + (place.taper || 0), b = place.s + place.length - (place.taper || 0);
        const lines = Math.floor((b - a) / Y.everyM);
        const lead = (b - a - lines * Y.everyM) / 2;
        const list = [];
        for (let k = 0; k <= lines; k++) {
            const s = a + lead + k * Y.everyM;
            const half = this.route.sample(s, this.sample).width / 2;
            const inner = half + Y.fromCarriagewayM, outer = half + WorldPlaces.padOf(place, s) - Y.insetM;
            if (outer - inner >= 1) list.push({ s, inner, outer });
        }
        return list;
    }

    // The low course of dressed stone along a pad's outer edge, from a to b, in pieces
    course(out, place, a, b) {
        const C = PlaceMesh.KIT.colors, E = PlaceMesh.KIT.viewpoint.edge, side = place.side;
        const pieces = Math.max(1, Math.round((b - a) / E.pieceM)), piece = (b - a) / pieces;
        for (let k = 0; k < pieces; k++) {
            const s = a + (k + 0.5) * piece;
            const lateral = side * (this.edgeOf(place, s) - E.insetM - E.widthM / 2);
            this.chamfered(out, s, lateral, 0, E.widthM, E.heightM, piece - 0.04, 0.05, k % 2 ? C.stone : C.cap, C.cap, 'stone edge');
        }
    }

    // The same course from far off: boxes of KIT.farPieceM with no chamfer, in the stone's mean colour
    farCourse(place, a, b) {
        const K = PlaceMesh.KIT, E = K.viewpoint.edge, out = { positions: [], shades: [] }, colour = K.colors.stone.map((v, i) => (v + K.colors.cap[i]) / 2);
        const pieces = Math.max(1, Math.round((b - a) / K.farPieceM)), piece = (b - a) / pieces;
        for (let k = 0; k < pieces; k++) {
            const s = a + (k + 0.5) * piece;
            this.box(out, s, place.side * (this.edgeOf(place, s) - E.insetM - E.widthM / 2), 0, E.widthM, E.heightM, piece, colour);
        }
        return out;
    }

    // The bench at s by the pad's outer edge, facing out over it: its back toward the road. Slats of timber on two
    // cast legs
    bench(out, place, s, lateral = place.side * (this.edgeOf(place, s) - PlaceMesh.KIT.viewpoint.bench.fromEdgeM), legs = PlaceMesh.KIT.colors.metal) {
        const C = PlaceMesh.KIT.colors, B = PlaceMesh.KIT.viewpoint.bench, side = place.side;
        const gap = (B.depthM - B.slats * 0.1) / (B.slats - 1);
        for (let k = 0; k < B.slats; k++) {
            const across = -B.depthM / 2 + 0.05 + k * (0.1 + gap);
            this.box(out, s, lateral - side * across, B.seatM - B.slatM, 0.1, B.slatM, B.lengthM, C.wood);
        }
        const back = lateral - side * (B.depthM / 2 - 0.03);
        for (let k = 0; k < B.backSlats; k++) this.box(out, s, back, B.seatM + 0.12 + k * 0.2, B.slatM, 0.12, B.lengthM, C.wood);
        for (const end of [-1, 1]) {
            const at = s + end * (B.lengthM / 2 - 0.12);
            // The leg: a foot on the ground, an upright under the seat and one up the back, an arm over the seat
            this.box(out, at, lateral, 0, B.depthM, 0.05, 0.06, legs);
            this.box(out, at, lateral + side * 0.1, 0.05, 0.05, B.seatM - B.slatM - 0.05, 0.05, legs);
            this.box(out, at, back, 0.05, 0.04, B.backM - 0.05, 0.05, legs);
            this.box(out, at, lateral, B.seatM + 0.18, B.depthM - 0.04, 0.04, 0.05, legs);
        }
        // One solid for the whole bench
        const fb = this.frame(s, lateral);
        this.solids.push({ x: fb.x, z: fb.z, heading: fb.heading, along: B.lengthM, across: B.depthM, label: 'bench' });
    }

    // A picnic table at s, its middle `lateral` from the centre line, along the road: the top and a seat each side on
    // two timber trestles. One solid for all of it
    table(out, s, lateral) {
        const C = PlaceMesh.KIT.colors, T = PlaceMesh.KIT.layby.table;
        this.box(out, s, lateral, T.topY - T.thickM, T.topM, T.thickM, T.lengthM, C.wood);
        for (const across of [-1, 1]) this.box(out, s, lateral + across * T.seatOutM, T.seatY - T.thickM, T.seatM, T.thickM, T.lengthM, C.wood);
        for (const end of [-1, 1]) {
            const at = s + end * (T.lengthM / 2 - 0.2);
            // The trestle: a rail across under the seats, a leg each side up to the top, a rail under the top
            this.box(out, at, lateral, T.seatY - T.thickM - 0.07, 2 * T.seatOutM + T.seatM - 0.04, 0.07, 0.07, C.timber);
            for (const across of [-1, 1]) this.box(out, at, lateral + across * 0.2, 0, 0.08, T.topY - T.thickM, 0.08, C.timber);
            this.box(out, at, lateral, T.topY - T.thickM - 0.06, T.topM - 0.06, 0.06, 0.07, C.timber);
        }
        const f = this.frame(s, lateral);
        this.solids.push({ x: f.x, z: f.z, heading: f.heading, along: T.lengthM, across: 2 * T.seatOutM + T.seatM, label: 'picnic table' });
    }

    // An information board at s, `lateral` from the centre line, facing the road: a blank panel in a timber frame on two
    // posts under a small roof. Nothing on it is text
    board(out, place, s, lateral) {
        const C = PlaceMesh.KIT.colors, B = PlaceMesh.KIT.layby.board, side = place.side;
        for (const end of [-1, 1]) this.box(out, s + end * (B.widthM / 2 + B.postM / 2), lateral, 0, B.postM, B.panelY + B.panelM + 0.12, B.postM, C.timber);
        this.box(out, s, lateral, B.panelY - 0.04, B.thickM + 0.02, B.panelM + 0.08, B.widthM + 0.06, C.frame);
        // (the face toward the road: a pale panel with two darker fields, as a map and a key would sit)
        const face = lateral - side * (B.thickM / 2 + 0.012);
        this.box(out, s, face, B.panelY, 0.01, B.panelM, B.widthM, C.panel);
        // (the stops' own map: CarPark.boardFace, which lies out from its panel's middle.)
        const f0 = this.frame(s, face), toward = f0.heading - side * Math.PI / 2;
        CarPark.boardFace(out, f0.x - Math.sin(toward) * 0.034, f0.y + B.panelY + B.panelM / 2, f0.z - Math.cos(toward) * 0.034, toward, B.widthM / 1.24, B.panelM / 0.78);
        this.box(out, s, lateral, B.panelY + B.panelM + 0.1, B.roofM * 2, 0.04, B.widthM + 0.3, C.frame);
        const f = this.frame(s, lateral);
        this.solids.push({ x: f.x, z: f.z, heading: f.heading, along: B.widthM + 2 * B.postM, across: B.roofM * 2, label: 'information board' });
    }

    // A marker post at s, `lateral` from the centre line: white, a dark band with a reflector toward the carriageway
    markerPost(out, place, s, lateral) {
        const C = PlaceMesh.KIT.colors, P = PlaceMesh.KIT.layby.post, side = place.side;
        this.box(out, s, lateral, 0, P.sizeM, P.band[0], P.sizeM, C.white, 'marker post');
        this.box(out, s, lateral, P.band[0], P.sizeM + 0.01, P.band[1] - P.band[0], P.sizeM + 0.01, C.band);
        this.chamfered(out, s, lateral, P.band[1], P.sizeM, P.heightM - P.band[1], P.sizeM, 0.03, C.white);
        this.box(out, s, lateral - side * (P.sizeM / 2 + 0.006), (P.band[0] + P.band[1]) / 2 - 0.04, 0.01, 0.08, 0.04, C.reflector);
    }

    // A layby's props by its look (WorldPlaces.STYLE), the full depth of its pad running from a to b. The kerb and the
    // end posts stand on the pad's outer edge as before; the rest on the verge past it, spread along the pad
    layby(out, place, a, b) {
        const K = PlaceMesh.KIT, C = K.colors, L = K.layby, side = place.side;
        const look = place.look || { style: 'full', kerb: true, posts: true, bin: true };
        // The verge past the hard standing's outer edge (edgeOf is the verge's own outer edge, VERGE_M further): the
        // lateral of the middle of a thing `across` deep whose near side is pastM out from the hard standing
        const past = (s, across) => side * (this.edgeOf(place, s) - RoadSurface.VERGE_M + L.pastM + across / 2);
        if (look.kerb) {
            // (along the hard standing's outer edge, between it and the verge)
            const E = L.kerb;
            const pieces = Math.max(1, Math.round((b - a) / E.pieceM)), piece = (b - a) / pieces;
            for (let k = 0; k < pieces; k++) {
                const s = a + (k + 0.5) * piece;
                this.chamfered(out, s, side * (this.edgeOf(place, s) - RoadSurface.VERGE_M + E.insetM + E.widthM / 2), 0, E.widthM, E.heightM, piece - 0.03, 0.03, k % 2 ? C.stone : C.cap, C.cap, 'kerb');
            }
        }
        if (look.posts) for (const s of [a, b]) this.markerPost(out, place, s, side * (this.edgeOf(place, s) - L.post.insetM));
        else if (look.post) this.markerPost(out, place, b, past(b, L.post.sizeM));
        // Along the pad: the bin near its start, the bench in its middle, the table past the bench, the board near its end
        const mid = (a + b) / 2, B = K.viewpoint.bench;
        if (look.bin) {
            const s = a + L.bin.fromStartM;
            this.bin(out, s, past(s, L.bin.sizeM), L.bin, C);
        }
        if (look.bench) {
            const s = look.table ? mid - B.lengthM / 2 - 0.6 : mid;
            this.bench(out, place, s, past(s, B.depthM), look.timber ? C.timber : C.metal);
        }
        if (look.table) {
            const s = look.bench ? mid + L.table.lengthM / 2 + 0.6 : mid;
            this.table(out, s, past(s, 2 * L.table.seatOutM + L.table.seatM));
        }
        if (look.board) {
            const s = b - L.board.widthM / 2 - 0.8;
            this.board(out, place, s, past(s, L.board.roofM * 2));
        }
    }

    // A hand-laid car park's angled bays (place.bays): lines at angleDeg to the ride, turned in toward the pad's outer
    // edge so a car pulling in along the ride noses into one, widthM apart square to the lines and lengthM long, their
    // backs backM short of the outer edge (in front of the stone course). [{s, lateral, heading, length}] for each line
    // in the ride's frame: its middle and its heading
    static get BACK_M() { return 0.6; }
    echelonLines(place) {
        const Y = place.bays, angle = Y.angleDeg * Math.PI / 180;
        const a = place.s + (place.taper || 0), b = place.s + place.length - (place.taper || 0);
        // How far along the ride a line's two ends lie apart, and the room between two lines along it
        const run = Y.lengthM * Math.cos(angle), step = Y.widthM / Math.sin(angle);
        const lines = Math.floor((b - a - run) / step);
        const list = [];
        for (let k = 0; k <= lines; k++) {
            // A line's back end is the further along the ride: the nose points forward and out
            const back = a + run + k * step + (b - a - run - lines * step) / 2;
            const outer = this.edgeOf(place, back) - PlaceMesh.BACK_M, across = Y.lengthM * Math.sin(angle);
            list.push({ s: back - run / 2, lateral: place.side * (outer - across / 2), heading: place.side * angle, length: Y.lengthM });
        }
        return list;
    }

    build(place) {
        const K = PlaceMesh.KIT, C = K.colors, side = place.side;
        // The full depth of the pad runs between its tapers
        const a = place.s + (place.taper || 0), b = place.s + place.length - (place.taper || 0);
        if (b - a < 2) return null;
        // (`stone`: the runs of it that are dressed stone, `chamfered`; the rest is steel, timber and paint)
        const out = { positions: [], shades: [], stone: [] };
        if (place.kind === 'viewpoint') {
            const E = K.viewpoint.edge, R = K.viewpoint.rail;
            this.course(out, place, a, b);
            // Round posts on the stone, two tubes between each pair, and a cap on each post
            const posts = Math.max(1, Math.round((b - a) / R.everyM)), span = (b - a) / posts;
            const railAt = s => side * (this.edgeOf(place, s) - E.insetM - E.widthM / 2);
            const postS = k => Math.min(b - R.postM, Math.max(a + R.postM, a + k * span));
            for (let k = 0; k <= posts; k++) {
                const s = postS(k), lateral = railAt(s);
                PlaceMesh.round(out, this.point(s, lateral, E.heightM), this.point(s, lateral, E.heightM + R.heightM), R.postM / 2, C.metal, true);
                if (k === posts) continue;
                const t = postS(k + 1);
                for (const h of R.bars) PlaceMesh.round(out, this.point(s, lateral, E.heightM + h), this.point(t, railAt(t), E.heightM + h), R.barM / 2, C.metal);
            }
            if (!place.look || place.look.bench) this.bench(out, place, a + K.viewpoint.bench.fromStartM + K.viewpoint.bench.lengthM / 2);
        } else if (place.kind === 'layby') {
            this.layby(out, place, a, b);
        } else if (place.kind === 'carpark') {
            const paint = C.paint;
            if (place.unmarked) {
                // (open asphalt: whoever comes parks as they like)
            } else if (place.bays) {
                const Y = K.carpark.bay;
                for (const line of this.echelonLines(place)) {
                    if (this.covered(line.s, line.lateral)) continue;
                    const f = this.frame(line.s, line.lateral);
                    RoadMesh.box(out, f.x, f.y + Y.liftM + 0.002, f.z, Y.lineM, 0.004, line.length, f.heading + line.heading, paint);
                }
            } else {
                const Y = K.carpark.bay;
                for (const line of this.bayLines(place)) if (!this.covered(line.s, side * (line.inner + line.outer) / 2)) this.box(out, line.s, side * (line.inner + line.outer) / 2, Y.liftM, line.outer - line.inner, 0.004, Y.lineM, paint);
            }
            if (place.edge === 'stone') this.course(out, place, a, b);
            if (place.bench) this.bench(out, place, b - K.viewpoint.bench.fromStartM - K.viewpoint.bench.lengthM / 2);
            const N = K.carpark.bin;
            const s = a + N.fromStartM;
            this.bin(out, s, side * (this.edgeOf(place, s) - N.fromEdgeM), N, C);
        } else return null;
        if (!out.positions.length) return null;
        const f = this.frame((a + b) / 2, side * this.edgeOf(place, (a + b) / 2));
        return { place: place.id, kind: place.kind, at: { x: f.x, z: f.z }, positions: out.positions, shades: out.shades, stone: out.stone, triangles: out.positions.length / 9, far: place.kind === 'viewpoint' || place.edge === 'stone' ? this.farCourse(place, a, b) : null };
    }

    // The props of the places within KIT.reachM of the bike, as one mesh, built again when that set changes
    update(position) {
        if (!position) return;
        const reach = PlaceMesh.KIT.reachM;
        const near = [], far = [];
        for (const part of this.parts) {
            const d = Math.hypot(part.at.x - position.x, part.at.z - position.z);
            if (d < reach) near.push(part); else if (part.far && d < PlaceMesh.KIT.farM) far.push(part);
        }
        const key = `${near.map(part => part.place).join(',')}|${far.map(part => part.place).join(',')}`;
        if (key === this.key) return;
        this.key = key;
        const old = this.mesh;
        this.mesh = null;
        this.triangles = 0;
        if (!near.length && !far.length) return ModelFade.exchange(this.group, [old], []);
        const positions = [], shades = [], bare = [];
        for (const part of near) {
            let from = positions.length;
            for (const [a, b] of [...part.stone, [part.positions.length, 0]]) {
                if (positions.length + a > from) bare.push([from, positions.length + a]);
                from = positions.length + b;
            }
            for (const v of part.positions) positions.push(v);
            for (const v of part.shades) shades.push(v);
            this.triangles += part.triangles;
        }
        for (const part of far) {
            for (const v of part.far.positions) positions.push(v);
            for (const v of part.far.shades) shades.push(v);
            this.triangles += part.far.positions.length / 9;
        }
        this.mesh = RoadMesh.mesh(RoadMesh.bare(RoadMesh.geometry(positions, shades), bare), 'world-places');
        this.mesh.userData.world = 'place';
        this.mesh.userData.places = near.map(part => part.place);
        this.mesh.userData.skipCulling = true;
        // (what was knocked over in this ride is drawn by itself)
        for (const w of this.solids) if (w.struck) Struck.cut(this.mesh, w, w.ground);
        this.group.add(this.mesh);
        ModelFade.exchange(this.group, [old], [this.mesh]);
    }

    // The prop whose footprint (x, z) is in or within `margin` of: {x, z, heading, along, across, label}, or null
    at(x, z, margin = 0) {
        for (const w of this.solids) {
            if (w.struck) continue;
            const dx = x - w.x, dz = z - w.z;
            if (Math.abs(dx) + Math.abs(dz) > w.along + w.across + 2 * margin) continue;
            const cos = Math.cos(w.heading), sin = Math.sin(w.heading);
            if (Math.abs(dx * cos - dz * sin) <= w.across / 2 + margin && Math.abs(dx * sin + dz * cos) <= w.along / 2 + margin) return this.breaks(w);
        }
        return null;
    }

    // A prop that gives way when a bike rides into it, told how (Vehicle.worldHouse)
    breaks(w) {
        if (!w.strike && typeof Struck !== 'undefined' && Struck.RULE[w.label]) w.strike = (vehicle, ground) => Struck.prop(this.group, [this.mesh], w, vehicle, ground);
        return w;
    }

    // A new ride: every prop stands again
    mend() {
        if (!this.solids.some(w => w.struck)) return;
        for (const w of this.solids) Struck.mend(w);
        this.key = null;
    }

    dispose() {
        if (this.mesh) this.mesh.geometry.dispose();
        this.mesh = null;
        this.parts = [];
        this.solids = [];
    }
}
