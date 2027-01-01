// WorldPlaces: the stopping places beside the ride (manifest.places, made by tools/world/places.mjs), where a rider
// can pull in and wait clear of the carriageway. No THREE.
//
//   map     a mapped car park or rest area along the ride.
//   found   a stretch the importer found where the map has no place: a `layby` (level verge) or a `viewpoint` (the
//           land falls away past it).
//
// A place with a `surface` is drawn: the ride's verge is `depth` metres wider on that side for the place's length
// (tapered over `taper` at each end), the importer carved the land to it, RoadMesh draws it as hard standing in its
// surface and WorldGround gives it the road's height. It is ground, not scenery; PlaceMesh adds its few props. A found
// `verge` of the first imports has no surface: nothing is drawn or carved for it.
//
// In a place of either kind the strip from the carriageway's edge out to the verge and `depth` past it is the verge to
// the physics (Vehicle.worldSurface): no land drag, no speed cap and no land crash. Nothing is planted there
// (RoadClearance). Traffic, the crew's lane and the hairpin assist read the carriageway only, so none of them treats
// a place as road.
//
// A place: {id, kind, source, s, side, length, depth, taper, surface, name, slots, open}. `s` is where it starts,
// `side` is Route's (Route.LEFT +1, Route.RIGHT -1). A `hand` place (WorldPlaces.HAND) is laid by hand where the owner
// asked for one, on land the importer already benched level with the road: it is drawn and read as any other, and may
// carry `bays` (angled bays, PlaceMesh), `edge` and `bench`.
class WorldPlaces {
    // How far past the carriageway's edge a waiting bike stands at the least, and the room each bike takes along the road
    static get STAND_MIN_M() { return 1.2; }
    static get SLOT_M() { return 2.6; }
    // A waiting bike keeps this clear of each end of a place (after the taper)
    static get END_CLEAR_M() { return 2; }
    // How much gentler than the carve a drawn layby's taper is, so its end stands inside the carved strip
    static get TAPER_MARGIN_M() { return 0.3; }
    // A place this near a roadworks site, or a station's gate, is closed: a rider waiting there would stand in the works
    static get WORKS_CLEAR_M() { return 20; }
    static get STRIP_END_M() { return 1; }

    // The places laid by hand, by stage, with `s` in the folder's forward frame (WorldData turns it round for a stage
    // ridden the other way). The importer carves each one as it carves a map place (tools/world/places.mjs handRows)
    // and writes it into the folder's places, so the runtime takes it from there. On a folder imported before a row
    // was carved, WorldData.handPlaces lays the row's `uncarved` stretch instead, where that folder's land is already
    // level with the road out past its depth (tests/unit/world-hand-places.test.js holds both).
    //   the hairpin car park on the Susten's west side (the owner, 2026-11-28: "this hairpin should have a car park in
    //   it"; 2026-11-30: "it should be on the upper side of the hill"). The hairpin at s 32 192 to 32 231 (apex 32 211)
    //   turns left. swissALTI3D holds a level shelf at the upper leg's height on its left, the hairpin's inside, from
    //   s 32 124 to 32 191 and out to 9 m past the carriageway's edge, with the slope down to the lower leg beyond.
    //   The pad is that shelf, from 32 122 (20 m clear of the roadworks of the checkpoint at 31 963) to 32 188, where
    //   the hairpin begins, 11 m past the verge (the owner, 2026-12-31: "this car park extends all the way to the end
    //   of the hairpin"; the aerial photo has it so, with no bays painted): plain asphalt and a bench, its back the
    //   coping of the retaining wall it stands on over the lower leg. On a folder whose land the importer benched to the
    //   lower leg before the row was carved, the pad stands on a taller wall over that leg (6 to 8 m) and needs no
    //   `uncarved` stretch: until 2026-12-25 it had one on the lower leg, and the game drew the car park
    //   there. The wall's coping stands in the last 0.6 m of a `strip` wider than the hard standing, so the cars keep
    //   their 11 m
    static get HAND() {
        return Object.freeze([
            Object.freeze({ id: 'hand-0', stage: 'susten-gadmen', kind: 'carpark', source: 'hand', s: 32122, side: 1, length: 66, depth: 11, taper: 12, surface: null, name: null, egg: 'drone', area: 'susten-hairpin-park' })
        ]);
    }

    // The look of each drawn place (the owner, 2026-12-02: "most of them should just be a dirt strip. paved ones can be
    // of various qualities and lengths with various bits of furniture"). Chosen here, at runtime, from the place's own
    // key, so a folder imported before it gets it too. Each kind's places of a folder are ranked by their key's hash
    // and dealt the styles in order of `shares`: the folder's mix is the shares to the nearest place, and a place keeps
    // its style for both ways a stage is ridden (its key is its id and where it starts in the folder's forward frame).
    //   dirt    packed earth and fine gravel, ragged into the grass, tyre ruts and dark wet patches; at most a marker post
    //   gravel  loose stone, a little deeper; sometimes one timber bench or a waste bin
    //   old     asphalt patched and cracked, its edge line faded or gone; sometimes a waste bin
    //   plain   asphalt with no line and nothing on it
    //   full    asphalt with its broken edge line, a kerb, a marker post at each end, a bench and a bin, and sometimes a
    //           picnic table or an information board (a blank panel: nothing drawn carries text)
    // A layby's length and depth are its own within the strip the importer carved (`carved`), with tapered ends, and it
    // keeps slots for `slotsLeast` riders (or all the carved strip held). A viewpoint keeps its stone and rail along the
    // drop and takes the surface's quality; a car park keeps its own look (its bays and bin).
    static get STYLE() {
        return Object.freeze({
            layby: Object.freeze({ shares: Object.freeze([['dirt', 0.55], ['gravel', 0.2], ['old', 0.1], ['plain', 0.08], ['full', 0.07]]) }),
            viewpoint: Object.freeze({ shares: Object.freeze([['old', 0.35], ['plain', 0.35], ['full', 0.3]]) }),
            // A layby's depth past the verge [least, most] (never past the carved depth) and the taper at its ends
            // [least, most] (never steeper than the carved taper allows), and how short it may be: lengthBias over 1
            // favours the short ones, from the least that keeps slotsLeast riders' slots up to the carved length
            dirt: Object.freeze({ depthM: [2, 2.5], taperM: [3, 4.5], lengthBias: 1.8, post: 0.3 }),
            gravel: Object.freeze({ depthM: [2.2, 2.6], taperM: [4, 6], lengthBias: 1, bench: 0.3, bin: 0.25 }),
            old: Object.freeze({ taperM: [4, 6], lengthBias: 0.8, line: 0.5, bin: 0.3 }),
            plain: Object.freeze({ taperM: [5, 6], lengthBias: 0.8 }),
            full: Object.freeze({ taperM: [6, 6], lengthBias: 0, table: 0.4, board: 0.35 }),
            // (a viewpoint's bench)
            viewpointBench: 0.75,
            slotsLeast: 5
        });
    }

    // The surface the pad of each style is drawn in (RoadSurface.PAD) and how it grips (Vehicle.syncWorldSurface,
    // WorldGround.surfaceAt): `name` the class under the bike (not one of WorldSurfaces' tracks), `grip` its share of
    // asphalt's, offroadGrip at off-road trait 1, `rough` for what is heard and felt. Asphalt of any age but the old
    // grips as the road does
    static get PAD_GRIP() {
        return Object.freeze({
            dirt: Object.freeze({ name: 'dirt', grip: 0.8, offroadGrip: 0.95, rough: 0.8 }),
            gravel: Object.freeze({ name: 'chippings', grip: 0.78, offroadGrip: 0.93, rough: 0.9 }),
            patched: Object.freeze({ name: 'patched', grip: 0.95, offroadGrip: 0.96, rough: 0.35 }),
            'patched-line': Object.freeze({ name: 'patched', grip: 0.95, offroadGrip: 0.96, rough: 0.35 })
        });
    }

    // A number in [0, 1) from a string (FNV-1a, then mixed)
    static hash(text) {
        let h = 2166136261;
        for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
        h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
        return (h >>> 0) / 4294967296;
    }

    // Places of the map that the photos show as something else, by their key: the strip outside the lower leg of the
    // Susten's hairpin is loose gravel with no wall and no rail
    static get SEEN() { return Object.freeze({ 'p54@32259': Object.freeze({ kind: 'layby', style: 'gravel' }) }); }

    // A place's own key: its id and where it starts in the folder's forward frame (WorldData keeps `forwardS` on a
    // stage ridden the other way)
    static keyOf(place) { return `${place.id}@${Math.round(Number.isFinite(place.forwardS) ? place.forwardS : place.s)}`; }

    // The style of each drawn place of the list ({kind} rows): a Map place -> style name. A place laid by hand keeps
    // what its row says, and a place already shaped (it has its `look`) keeps it
    static looks(list) {
        const out = new Map();
        for (const [kind, rule] of Object.entries(WorldPlaces.STYLE)) {
            if (!rule || !rule.shares) continue;
            const mine = list.filter(p => p.kind === kind && WorldPlaces.drawn(p) && p.source !== 'hand' && !p.look)
                .map(p => ({ p, h: WorldPlaces.hash(WorldPlaces.keyOf(p)) })).sort((a, b) => a.h - b.h);
            mine.forEach(({ p }, k) => {
                const q = (k + 0.5) / mine.length;
                let sum = 0, style = rule.shares[rule.shares.length - 1][0];
                for (const [name, share] of rule.shares) { sum += share; if (q < sum) { style = name; break; } }
                out.set(p, style);
            });
        }
        return out;
    }

    // The place as it is drawn in `style`: its own length, depth and taper inside the carved strip (`carved` keeps the
    // importer's), its pad's surface and its furniture (`look`). A place with no style is as the importer made it
    static shaped(place, style) {
        // (a place laid by hand may stand in a strip deeper than its hard standing, and STRIP_END_M longer at each end so
        // the wall it stands on keeps off the corners too: the wall takes the rest)
        if (place.strip && !place.carved) return { ...place, carved: { s: place.s - WorldPlaces.STRIP_END_M, length: place.length + 2 * WorldPlaces.STRIP_END_M, depth: place.strip, taper: place.taper || 0 } };
        if (!style || place.look) return place;
        const R = WorldPlaces.STYLE, r = k => WorldPlaces.hash(`${WorldPlaces.keyOf(place)}:${k}`);
        const carved = { s: place.s, length: place.length, depth: place.depth, taper: place.taper || 0 };
        const look = { style };
        let { s, length, depth, taper } = carved;
        const surface = { dirt: 'dirt', gravel: 'gravel', old: 'patched', plain: 'plain', full: 'asphalt' }[style];
        look.surface = style === 'old' && r('line') < R.old.line ? 'patched-line' : surface;
        if (place.kind === 'layby') {
            const S = R[style];
            if (S.depthM) depth = Math.min(carved.depth, S.depthM[0] + (S.depthM[1] - S.depthM[0]) * r('depth'));
            const want = S.taperM[0] + (S.taperM[1] - S.taperM[0]) * r('taper');
            // A stop's own place (manifest.stops) parks the whole group: it keeps the carved length
            const shorten = !place.stop && carved.taper > 0;
            const need = Math.min(R.slotsLeast, WorldPlaces.slotsOf(carved));
            // The pad never reaches past the carved strip: where its taper is steeper than the carve's, it starts far
            // enough in from the carved ends (`off`) to stay inside it, with TAPER_MARGIN_M to spare (at the margin's
            // least the pad met the carve at its taper's end, and a 0.10 m step stood there at p41 of the Susten stage)
            const taperFor = off => carved.taper > 0 ? Math.max(want, depth * carved.taper / carved.depth - off + WorldPlaces.TAPER_MARGIN_M, 1) : 0;
            const least = t => 2 * t + 2 * WorldPlaces.END_CLEAR_M + (need - 1) * WorldPlaces.SLOT_M + 0.01;
            if (shorten) {
                const u = S.lengthBias > 0 ? Math.pow(r('length'), S.lengthBias) : 1;
                length = carved.length;
                for (let k = 0; k < 4; k++) {
                    const t = taperFor((carved.length - length) / 2);
                    length = Math.min(carved.length, Math.max(least(t), least(t) + (carved.length - least(t)) * u));
                }
                s = carved.s + (carved.length - length) / 2;
                taper = taperFor((carved.length - length) / 2);
            } else taper = taperFor(0);
            if (WorldPlaces.slotsOf({ length, taper }) < need) ({ s, length, depth, taper } = carved);
            if (style === 'dirt') look.post = r('post') < S.post;
            if (style === 'gravel') { const b = r('furniture'); look.bench = b < S.bench; look.bin = !look.bench && b < S.bench + S.bin; look.timber = true; }
            if (style === 'old') look.bin = r('bin') < S.bin;
            if (style === 'full') Object.assign(look, { line: true, kerb: true, posts: true, bench: true, bin: true, table: r('table') < S.table, board: r('board') < S.board });
        } else if (place.kind === 'viewpoint') {
            look.bench = r('bench') < R.viewpointBench;
        }
        const round = v => Math.round(v * 100) / 100;
        return { ...place, s: round(s), length: round(length), depth: round(depth), taper: round(taper), surface: look.surface, carved, look };
    }

    // The extra verge of a place at ride distance s: its depth, tapered over `taper` at each end, 0 outside it
    // (the importer's padOf: the land is carved to this)
    static padOf(place, s) {
        const into = Math.min(s - place.s, place.s + place.length - s);
        if (into <= 0) return 0;
        return place.depth * (place.taper > 0 ? Math.min(1, into / place.taper) : 1);
    }

    constructor(list, route, { from = 0, to = Infinity, stage = null } = {}) {
        this.route = route;
        const looks = WorldPlaces.looks(list || []);
        this.all = (list || []).map(p => {
            const seen = stage === 'susten-gadmen' ? WorldPlaces.SEEN[WorldPlaces.keyOf(p)] : null;
            const place = WorldPlaces.shaped(seen ? { ...p, kind: seen.kind } : p, seen ? seen.style : looks.get(p) || null);
            return { ...place, slots: WorldPlaces.slotsOf(place), open: (place.s >= from && place.s + place.length <= to) || (!!p.stop && p.stop.startsWith(`${stage}-`)) };
        }).sort((a, b) => a.s - b.s || a.side - b.side);
        this.list = this.all.filter(p => p.open);
        this.apply();
    }

    // How many bikes wait in a place, nose to tail
    static slotsOf(place) {
        const room = place.length - 2 * (place.taper || 0) - 2 * WorldPlaces.END_CLEAR_M;
        return room < 0 ? 0 : Math.floor(room / WorldPlaces.SLOT_M) + 1;
    }

    // Writes each place's extra verge onto the route's points: padN and padP (the -lateral and +lateral side) for a
    // place that is drawn (RoadMesh, WorldGround), safeN and safeP for every place (Vehicle.worldSurface, RoadClearance).
    // The ribbon is widened over the whole strip the importer carved (`carved`), so it lies on the carved land out to
    // its edge as before; hardN and hardP are the hard standing of the place's look inside it (the shader draws the
    // rest of the strip as verge, WorldGround.padSurfaceAt reads the grip of the hard standing alone)
    apply() {
        const points = this.route.points;
        for (const place of this.all) {
            const drawn = WorldPlaces.drawn(place), strip = place.carved || place;
            const key = place.side > 0 ? 'P' : 'N';
            for (let i = this.route.indexAt(Math.max(0, strip.s)); i < points.length && points[i].s <= strip.s + strip.length; i++) {
                const p = points[i];
                const pad = WorldPlaces.padOf(strip, p.s);
                if (drawn && pad > 0) {
                    p[`pad${key}`] = Math.max(p[`pad${key}`] || 0, pad);
                    p[`hard${key}`] = Math.max(p[`hard${key}`] || 0, Math.min(pad, WorldPlaces.padOf(place, p.s)));
                    p.padSurface = place.surface;
                }
                // A place that is not drawn has no taper: its strip runs from its first point to its last
                const safe = drawn ? pad : p.s >= place.s ? place.depth : 0;
                if (safe > 0) p[`safe${key}`] = Math.max(p[`safe${key}`] || 0, safe);
            }
        }
    }

    // Closes the places a roadworks site or a gate stands at: `spans` are [{s0, s1}] along the ride
    close(spans) {
        const clear = WorldPlaces.WORKS_CLEAR_M;
        for (const place of this.all) {
            // A stop's own place (manifest.stops) stays open at its stage's end: the group parks there
            if (place.stop) continue;
            if (spans.some(span => place.s <= span.s1 + clear && place.s + place.length >= span.s0 - clear)) place.open = false;
        }
        this.list = this.all.filter(p => p.open);
        return this;
    }

    // The next open place that starts at or after ride distance s (on `side` when given), or null
    next(s, side = 0) {
        for (const place of this.list) if (place.s >= s && (!side || place.side === side)) return place;
        return null;
    }

    // The open place whose strip holds ride distance s on the side of `lateral`, or null
    at(s, lateral) {
        const side = lateral < 0 ? -1 : 1;
        for (const place of this.list) if (place.side === side && s >= place.s && s <= place.s + place.length) return place;
        return null;
    }

    // Where the rider in `slot` (0 the first to arrive, at the far end; the next behind it) stops in a place:
    // {x, y, z, heading, s, lateral}, clear of the carriageway, facing along the ride, on the ground as `ground` reads
    // it (the road's own height where no ground is given)
    stopAt(place, slot = 0, ground = null, out = {}) {
        const k = Math.max(0, Math.min(Math.max(0, place.slots - 1), slot));
        const s = place.s + place.length - (place.taper || 0) - WorldPlaces.END_CLEAR_M - k * WorldPlaces.SLOT_M;
        const p = this.route.sample(Math.max(place.s, s), this.scratch || (this.scratch = {}));
        // (the middle of the strip with its verge, but on a narrow pad, a dirt strip, no further out than keeps the
        // bike's 0.8 m with a tenth of a metre to spare on the hard standing)
        const stand = Math.max(WorldPlaces.STAND_MIN_M, Math.min((WorldPlaces.verge() + place.depth) / 2, place.depth - 0.5));
        const lateral = place.side * (p.width / 2 + stand);
        out.s = Math.max(place.s, s);
        out.lateral = lateral;
        out.x = p.x + lateral * Math.cos(p.heading);
        out.z = p.z - lateral * Math.sin(p.heading);
        out.heading = p.heading;
        const y = ground ? ground.groundY(out.x, out.z) : p.y;
        out.y = Number.isFinite(y) ? y : p.y;
        return out;
    }

    static verge() { return typeof RoadSurface !== 'undefined' ? RoadSurface.VERGE_M : 1.1; }

    // Whether a place is drawn and carved: it has a surface
    static drawn(place) { return !!place.surface; }
}
