// WorldRail: the railways of a world folder (rail.json, written by tools/world/rail.mjs from swissTLM3D): its tracks,
// its stations and the trains that run on them. This file holds what is not drawn: the data in metres, the land's rule
// at the track bed, the tubes' boxes, the clearances and the timetable. js/world/railmesh.js draws the track, the
// structures and the stations; js/world/railtrains.js the trains. The rules: .agent/system/world.md, "The railways".
//
// A folder with no rail file has no WorldRail: nothing here runs and nothing changes.
class WorldRail {
    // The facts of a sample (tools/world/rail.mjs RAIL_FLAG)
    static get FLAG() { return Object.freeze({ tunnel: 1, bridge: 2, gallery: 4, roofed: 8, rack: 16, crossing: 32, double: 64, siding: 128, shallow: 256, laid: 512, under: 1024 }); }

    // The track's cross section, by gauge (metres; y from the rail's top, which is the data's height):
    //   gauge       between the rails' centres
    //   bedHalf     half the bed at the formation (the ballast's toe), as the importer clears it of the roads
    //   topHalf     half the ballast's top
    //   ballastY    the ballast's top (the sleepers lie in it)
    //   formationY  the land under the bed (WorldRail.shapeTile holds it there)
    //   sleeper     the sleeper's length across, its width along, its depth and its spacing
    //   trackGap    the distance between the two tracks of a double track
    //   tubeHalf    half a tunnel's or gallery's width at the floor, single track; roof its height over the rail
    //   wired       an overhead line: the contact wire's height, the catenary's, the masts' spacing
    static get SECTION() {
        return WorldRail.section || (WorldRail.section = Object.freeze({
            standard: Object.freeze({ gauge: 1.5, bedHalf: 3.0, topHalf: 1.75, ballastY: -0.2, formationY: -0.6, sleeper: [2.6, 0.26, 0.18, 0.6], trackGap: 4.5, tubeHalf: 4.3, roof: 7.0, wired: Object.freeze({ contactY: 5.4, catenaryY: 6.6, mastM: 55 }) }),
            narrow: Object.freeze({ gauge: 1.06, bedHalf: 2.4, topHalf: 1.35, ballastY: -0.18, formationY: -0.5, sleeper: [1.9, 0.22, 0.15, 0.65], trackGap: 3.8, tubeHalf: 3.2, roof: 5.6, wired: Object.freeze({ contactY: 4.9, catenaryY: 5.9, mastM: 45 }) }),
            funicular: Object.freeze({ gauge: 1.0, bedHalf: 1.6, topHalf: 1.0, ballastY: -0.15, formationY: -0.35, sleeper: [1.6, 0.2, 0.15, 0.8], trackGap: 3.0, tubeHalf: 2.8, roof: 4.8, wired: null })
        }));
    }

    // The land's rule at the bed (WorldRail.shapeTile), the importer's bench rule for a road (tools/world/bench.mjs):
    //   CELL_M      the land's node spacing
    //   BATTER      a cut or a fill past the held nodes keeps to 1:1.5
    //   BATTER_M    how far past the held nodes the batter reaches
    //   HUB_M       land never rises within this of a junction of roads, a bed's fill and its batter alike (the importer
    //               keeps track about 30 m from a mouth; the fill of the bed's own nodes reaches the paving past that)
    //   CROSSING_Y  at a level crossing the land under the track stands this far under the rail (the road's carved ground)
    //   CROSSING_EASE_M the formation goes down from there to its own over this length along the track
    //   BRIDGE_UNDER_M  the land under a bridge's deck stays this far under the deck's soffit
    //   DECK_M      a bridge's deck from the rail's top to its soffit
    static get CELL_M() { return 8; }
    static get BATTER() { return 1 / 1.5; }
    static get BATTER_M() { return 16; }
    // How far off a node's cells a track's middle may lie and its bed still take land from beside a road
    static get GRIP_M() { return 1.5; }
    static get HUB_M() { return 40; }
    static get CROSSING_Y() { return -0.12; }
    // A track's end with another track within this is carried on by it
    static get END_NEAR_M() { return 2.6; }
    // A track over this grade (a rack, a funicular) holds the land at its nearest point (shapeTile)
    static get STEEP() { return 0.08; }
    // How far under the formation: between two nodes 8 m apart a line that bends downward falls under the land's plane
    static get STEEP_UNDER_M() { return 0.2; }
    // and how far out from its bed, in cells: the hillside past it keeps its own shape
    static get STEEP_CELLS() { return 1.2; }
    static get CROSSING_EASE_M() { return 15; }
    static get BRIDGE_UNDER_M() { return 1.2; }
    static get DECK_M() { return 1.6; }
    // The tubes' boxes cut the land as far in from a portal as its lining is drawn (PORTAL_BOX_M along the tube), along
    // every gallery, and MOUTH_M in front of a portal
    static get PORTAL_BOX_M() { return 18; }
    // How far from a tunnel's track one beside it is in the same tunnel, metres
    static get BESIDE_M() { return 5; }
    static get MOUTH_M() { return 10; }
    // A bed's pit reaches this many segments past the last with land over the ballast
    static get PIT_PAD() { return 1; }
    // Spatial hash of the track's segments
    static get HASH_M() { return 64; }

    // The rail data of a folder, or null where its manifest names none (or it cannot be read: the world rides without)
    static async fetch(data) {
        const pointer = data.manifest && data.manifest.rail;
        if (!pointer || !pointer.file) return null;
        // The lines whole (tools/world/rail.mjs --whole), for a shipped folder: the folder's own file has no track near a
        // road junction, so a line stopped 30 m short of most level crossings, and three stations were left out
        const read = async (file, base) => WorldRail.decode(JSON.parse(new TextDecoder().decode(await data.fetchBuffer(file, base))));
        const whole = WorldRail.wholeOf(data.base);
        if (whole) {
            try { return await read(whole, ''); } catch (error) { console.warn(`whole rail lines unavailable (${error.message}); the folder's own are used`); }
        }
        try {
            return await read(pointer.file);
        } catch (error) {
            console.warn(`world rail unavailable (${error.message}); the world has no railways`);
            return null;
        }
    }

    static get WHOLE() { return Object.freeze(['world', 'airolo', 'gotthard', 'susten', 'haslital', 'furka', 'medel', 'oberland', 'grindelwald', 'scheidegg', 'trail']); }
    static wholeOf(base) {
        const name = /^(?:worlds\/)?([a-z]+)\/$/.exec(base || '');
        return name && WorldRail.WHOLE.includes(name[1]) && (name[1] === 'world') === (base === 'world/') ? `assets/rail/${name[1]}.json` : null;
    }

    // The file's form read into metres (tools/world/rail.mjs decodeRail is the same)
    static decode(rail) {
        const undelta = vs => { const out = new Float64Array(vs.length); let v = 0; for (let i = 0; i < vs.length; i++) out[i] = (v += vs[i]) / 100; return out; };
        return {
            ...rail,
            pieces: rail.pieces.map(pc => ({ id: pc.id, gauge: pc.gauge, x: undelta(pc.x), z: undelta(pc.z), y: undelta(pc.y), f: Int32Array.from(pc.f), piers: pc.piers || [] }))
        };
    }

    constructor(rail) {
        this.rail = rail;
        this.pieces = rail.pieces.map(pc => WorldRail.piece(pc));
        this.byId = new Map(this.pieces.map(pc => [pc.id, pc]));
        // (by cell, a number: the ground asks for every footing and stone, and a text key for each was the ride's dearest look-up)
        this.hash = new Map();
        for (const pc of this.pieces) {
            for (let i = 0; i + 1 < pc.n; i++) {
                const m = WorldRail.HASH_M;
                const ax = Math.floor(Math.min(pc.x[i], pc.x[i + 1]) / m), bx = Math.floor(Math.max(pc.x[i], pc.x[i + 1]) / m);
                const az = Math.floor(Math.min(pc.z[i], pc.z[i + 1]) / m), bz = Math.floor(Math.max(pc.z[i], pc.z[i + 1]) / m);
                for (let cx = ax; cx <= bx; cx++) for (let cz = az; cz <= bz; cz++) {
                    const k = cx * 65536 + cz;
                    if (!this.hash.has(k)) this.hash.set(k, []);
                    this.hash.get(k).push([pc.id, i]);
                }
            }
        }
        this.closeHills();
        this.joinBridges();
        this.closeCulverts();
        // The ends no other track carries on from: a buffer stop stands there (RailMesh.buffer)
        this.openEnds = new Set();
        for (const pc of this.pieces) for (const end of [0, pc.n - 1]) {
            if (pc.f[end === 0 ? 0 : pc.n - 2] & (WorldRail.FLAG.tunnel | WorldRail.FLAG.bridge)) continue;
            if (!this.near(pc.x[end], pc.z[end], WorldRail.END_NEAR_M).some(o => o.pc !== pc)) this.openEnds.add(`${pc.id}:${end}`);
        }
        this.joinTunnels();
        // (the ends where a service goes on from a double track to a single one, whatever other track lies near)
        const single = new Set();
        for (const { pieces } of rail.routes || []) for (let k = 0; k + 1 < pieces.length; k++) {
            const ends = [[pieces[k], 1], [pieces[k + 1], -1]].map(([[id, dir], way]) => { const pc = this.byId.get(id); return pc && { id, end: dir === way ? pc.n - 1 : 0, double: (pc.f[dir === way ? pc.n - 2 : 0] & WorldRail.FLAG.double) !== 0 }; });
            if (ends[0] && ends[1] && ends[0].double !== ends[1].double) for (const e of ends) single.add(`${e.id}:${e.end}`);
        }
        for (const pc of this.pieces) pc.gap = this.gapOf(pc, single);
        this.hideDoubled(rail.routes || []);
        this.stations = (rail.stations || []).map(st => this.station(st)).filter(Boolean);
        this.routes = (rail.routes || []).map(r => this.route(r)).filter(Boolean);
    }

    // Track the data calls open, or a bridge, with 11 to 200 m of hill over it, up to a tunnel's mouth: the map's tunnels
    // begin late there. Cut open, the land stood in slots 8 m wide, the deepest 100 m, beside the ride at Wassen and
    // over the Schoellenen. From one end's x and z to the other's, each at a sample of one piece
    static get UNDER_HILL() {
        return [
            [1114.7, -8851.6, 1103.8, -8841.3], [798.0, -7514.1, 858.4, -7467.0], [467.5, -7020.3, 464.5, -7023.8], [428.7, -7366.8, 458.3, -7417.8],
            [480.5, -8661.9, 474.7, -8696.2], [461.9, -8842.5, 447.5, -9073.9], [433.2, -8037.9, 432.4, -8052.7], [483.7, -8664.2, 475.6, -8713.3],
            [465.3, -8845.9, 451.1, -9074.6], [451.9, -7414.1, 427.3, -7371.9], [464.7, -7018.0, 473.8, -7008.4], [1063.6, -8787.4, 1071.5, -8798.4],
            [77.9, -1841.4, -21.2, -1972.3], [-17648.5, 8388.6, -17639.5, 8312.7], [-7893.9, 5363.6, -7903.8, 5362.4],
            // (and under a road the map lets it out too early for: at Brienz the mouth stood in the middle of the ride)
            [-42324.8, -13291.7, -42349.3, -13294.2], [-49244.8, -10269.0, -49273.5, -10235.5]
        ];
    }

    // And track it calls open where the land lies 8 to 44 m under it, up to a bridge that begins late: a bank filled the
    // gorge there and the bridge stood beside it over nothing, at Wassen on the hill itself
    static get OVER_GORGE() {
        return [
            [465.3, -8792.6, 461.9, -8842.5], [469.3, -8787.2, 465.3, -8845.9], [1038.6, -8754.0, 1036.4, -8750.1], [758.9, -7545.0, 762.7, -7541.8],
            [784.9, -7528.8, 766.6, -7543.2], [64.3, -4092.6, 73.4, -4126.3], [73.9, -4091.0, 78.8, -4110.2], [78.9, -4092.2, 81.9, -4106.7],
            [84.3, -4148.7, 79.2, -4129.7], [104.2, -4153.3, 101.6, -4143.8], [22.0, -3701.6, 21.4, -3696.8], [-233.3, -3311.4, -221.8, -3332.9],
            [-26234.2, -6082.3, -26171.1, -6091.4], [-8511.2, 5217.3, -8534.5, 5198.5], [-17653.4, 8432.1, -17651.8, 8417.4], [84.3, -4148.7, 79.2, -4129.7], [-47703.1, -11460.8, -47722.7, -11452.2]
        ];
    }

    // A bridge the map gives a length under CULVERT_M is a culvert: the bed goes on over it, and a road that does run
    // under gets its opening as under any bed (RailMesh.underpass). Drawn as a bridge it was one short trough between two
    // blocks of stone longer than itself, standing out of the bed (over Grindelwald, leg 10 km 1.1)
    static get CULVERT_M() { return 9; }
    closeCulverts() {
        const F = WorldRail.FLAG;
        for (const pc of this.pieces) for (let i = 0; i + 1 < pc.n; i++) {
            if (!(pc.f[i] & F.bridge)) continue;
            let j = i;
            while (j + 1 < pc.n && pc.f[j] & F.bridge) j++;
            // (not at a piece's end: the bridge may go on in the next)
            if (i > 0 && j + 1 < pc.n && pc.s[j] - pc.s[i] < WorldRail.CULVERT_M && !(pc.piers || []).some(s => s >= pc.s[i] && s <= pc.s[j])) for (let k = i; k < j; k++) pc.f[k] &= ~F.bridge;
            i = j;
        }
    }

    // Two bridges of one piece with less than JOIN_M of open track between them are one: the map breaks a bridge off where a
    // road goes under it, and the bed there hung between the two as a thin slab with an edge of its own (the Oberalp's rack
    // line, over the road at km 6.6). `pc.joints`: [sample, the way off the gap] at both sides of it, for a pier each
    static get JOIN_M() { return 14; }
    joinBridges() {
        const F = WorldRail.FLAG, solid = F.tunnel | F.crossing | F.gallery;
        for (const pc of this.pieces) {
            pc.joints = [];
            for (let i = 1; i + 1 < pc.n; i++) {
                if (pc.f[i] & F.bridge || !(pc.f[i - 1] & F.bridge)) continue;
                let j = i;
                while (j + 1 < pc.n && !(pc.f[j] & (F.bridge | solid)) && pc.s[j] - pc.s[i] < WorldRail.JOIN_M) j++;
                if (j + 1 >= pc.n || !(pc.f[j] & F.bridge) || pc.s[j] - pc.s[i] >= WorldRail.JOIN_M) continue;
                for (let k = i; k < j; k++) pc.f[k] |= F.bridge;
                pc.joints.push([i, -1], [j, 1]);
                i = j;
            }
        }
    }

    // Lays those stretches in the tunnels and on the bridges they lead to
    closeHills() {
        const F = WorldRail.FLAG;
        for (const [flag, [ax, az, bx, bz]] of [...WorldRail.UNDER_HILL.map(at => [F.tunnel, at]), ...WorldRail.OVER_GORGE.map(at => [F.bridge, at])]) {
            const ends = [[ax, az], [bx, bz]].map(([x, z]) => new Map(this.near(x, z, 1).map(o => [o.pc, o.i + (o.t > 0.5 ? 1 : 0)])));
            for (const [pc, i] of ends[0]) {
                if (!ends[1].has(pc)) continue;
                const j = ends[1].get(pc);
                for (let k = Math.min(i, j); k < Math.max(i, j); k++) pc.f[k] = (pc.f[k] & ~(F.bridge | F.tunnel)) | flag;
            }
        }
    }

    // The tunnels' mouths where tracks lie side by side or a piece ends. A track that goes on from a tunnel's end beside a
    // tunnel is in it as far as that one goes: the map ends four tracks' tunnel at Airolo 17 m apart, and a portal stood
    // on the hill between. `pc.mouths`: the end samples a portal stands at, where a tunnel ends with its piece and open
    // track goes on from it (with none the rails ran into the grass). `pc.shared`: the samples whose portal is not drawn,
    // as a wider one's opening takes that track too
    joinTunnels() {
        const tunnel = WorldRail.FLAG.tunnel, isTunnel = (pc, i) => (pc.f[i] & tunnel) !== 0, last = (pc, end) => (end ? pc.n - 2 : 0);
        for (const pc of this.pieces) { pc.mouths = []; pc.shared = new Set(); }
        const ends = this.pieces.flatMap(pc => [0, pc.n - 1].map(end => ({ pc, end })));
        for (const { pc, end } of ends) {
            if (isTunnel(pc, last(pc, end))) continue;
            if (!this.near(pc.x[end], pc.z[end], WorldRail.END_NEAR_M).some(o => o.pc !== pc && isTunnel(o.pc, o.i))) continue;
            const way = end ? -1 : 1;
            for (let i = last(pc, end); i >= 0 && i + 1 < pc.n; i += way) {
                const x = (pc.x[i] + pc.x[i + 1]) / 2, z = (pc.z[i] + pc.z[i + 1]) / 2, y = (pc.y[i] + pc.y[i + 1]) / 2;
                // (beside it, not past its end: the nearest point of that tunnel is within its piece)
                const by = this.near(x, z, WorldRail.BESIDE_M).find(o => o.pc !== pc && isTunnel(o.pc, o.i) && Math.abs(o.y - y) < 1.5 && !((o.i === 0 && o.t === 0) || (o.i === o.pc.n - 2 && o.t === 1)));
                if (!by) break;
                pc.f[i] |= tunnel | (by.pc.f[by.i] & WorldRail.FLAG.shallow);
            }
        }
        // (and one that ends while another track lies open beside it is as open as that one: near Wassen a mouth stood out
        // on the flat, 60 m before the hill)
        for (const { pc, end } of ends) {
            if (!isTunnel(pc, last(pc, end))) continue;
            const way = end ? -1 : 1, open = i => {
                const x = (pc.x[i] + pc.x[i + 1]) / 2, z = (pc.z[i] + pc.z[i + 1]) / 2, y = (pc.y[i] + pc.y[i + 1]) / 2;
                return this.near(x, z, WorldRail.BESIDE_M).some(o => o.pc !== pc && !isTunnel(o.pc, o.i) && Math.abs(o.y - y) < 1.5 && !((o.i === 0 && o.t === 0) || (o.i === o.pc.n - 2 && o.t === 1)));
            };
            if (!this.near(pc.x[end], pc.z[end], WorldRail.END_NEAR_M).some(o => o.pc !== pc && !isTunnel(o.pc, o.i))) continue;
            for (let i = last(pc, end); i >= 0 && i + 1 < pc.n && isTunnel(pc, i) && open(i); i += way) pc.f[i] &= ~(tunnel | WorldRail.FLAG.shallow);
        }
        for (const { pc, end } of ends) {
            if (isTunnel(pc, last(pc, end)) && this.near(pc.x[end], pc.z[end], WorldRail.END_NEAR_M).some(o => o.pc !== pc && !isTunnel(o.pc, o.i))) pc.mouths.push(end);
        }
        // Every portal, the widest first
        const portals = [];
        for (const pc of this.pieces) {
            const add = (i, into) => portals.push({ pc, i, half: WorldRail.tubeHalf(pc, i), x: pc.x[i], y: pc.y[i], z: pc.z[i], ux: Math.sin(pc.heading[i]) * into, uz: Math.cos(pc.heading[i]) * into });
            for (const end of pc.mouths) add(end, end ? -1 : 1);
            for (let i = 1; i + 1 < pc.n; i++) if (isTunnel(pc, i) !== isTunnel(pc, i - 1)) add(i, isTunnel(pc, i) ? 1 : -1);
        }
        portals.sort((a, b) => b.half - a.half);
        const stands = [];
        for (const p of portals) {
            const by = stands.some(o => {
                const dx = p.x - o.x, dz = p.z - o.z;
                return o.pc !== p.pc && Math.abs(p.y - o.y) < 1.5 && p.ux * o.ux + p.uz * o.uz > 0.9 && Math.abs(dx * o.ux + dz * o.uz) < 6 && Math.abs(dx * o.uz - dz * o.ux) < o.half - 1;
            });
            if (by) p.pc.shared.add(p.i);
            else stands.push(p);
        }
    }

    // A piece with its lengths, headings and the depth of the formation at each sample (eased at a level crossing)
    static piece(pc) {
        const n = pc.x.length;
        const s = new Float64Array(n), heading = new Float64Array(n), formation = new Float64Array(n);
        for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(pc.x[i] - pc.x[i - 1], pc.z[i] - pc.z[i - 1]);
        for (let i = 0; i < n; i++) {
            const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
            heading[i] = Math.atan2(pc.x[b] - pc.x[a], pc.z[b] - pc.z[a]);
        }
        const section = WorldRail.SECTION[pc.gauge];
        const crossings = [];
        for (let i = 0; i < n; i++) if (pc.f[i] & WorldRail.FLAG.crossing) crossings.push(s[i]);
        for (let i = 0; i < n; i++) {
            let near = Infinity;
            for (const c of crossings) near = Math.min(near, Math.abs(s[i] - c));
            const k = Math.min(1, near / WorldRail.CROSSING_EASE_M);
            formation[i] = WorldRail.CROSSING_Y + (section.formationY - WorldRail.CROSSING_Y) * k * k * (3 - 2 * k);
        }
        return { ...pc, n, s, heading, formation, section, length: s[n - 1] };
    }

    // How far either track of a double one lies from the piece's line at each sample: half the tracks' distance, and down
    // to nothing over GAP_EASE_M where the line goes on as a single track, so the two run together into the one. (The
    // rails ended 1.9 m to either side of the next piece's, and the trains, which keep to the line, ran between the two)
    static get GAP_EASE_M() { return 32; }
    gapOf(pc, single = new Set()) {
        const F = WorldRail.FLAG, gap = new Float64Array(pc.n), last = pc.n - 1;
        const double = i => i >= 0 && i < last && (pc.f[i] & F.double) !== 0;
        const goesOn = end => {
            const list = this.near(pc.x[end], pc.z[end], WorldRail.END_NEAR_M).filter(o => o.pc !== pc && ((o.i === 0 && o.t < 0.5) || (o.i === o.pc.n - 2 && o.t > 0.5)));
            return list.length === 0 || list.some(o => o.pc.f[o.i] & F.double);
        };
        const singles = [];
        for (let i = 0; i <= last; i++) {
            const at = double(i) || double(i - 1);
            if (at && (i === 0 || i === last ? single.has(`${pc.id}:${i}`) || !goesOn(i) : double(i) !== double(i - 1))) singles.push(pc.s[i]);
            if (at) gap[i] = pc.section.trackGap / 2;
        }
        for (let i = 0; i <= last; i++) {
            if (!gap[i]) continue;
            const k = Math.min(1, singles.reduce((d, at) => Math.min(d, Math.abs(at - pc.s[i])), Infinity) / WorldRail.GAP_EASE_M);
            gap[i] *= k * k * (3 - 2 * k);
        }
        return gap;
    }

    // A track the trains do not use that lies in the bed of one they do (the importer pushed both off a road onto one
    // line) is not drawn there: its rails ran between the other's
    static get DOUBLED_M() { return 0.9; }
    hideDoubled(routes) {
        const used = new Set(routes.flatMap(r => r.pieces.map(([id]) => id))), F = WorldRail.FLAG;
        for (const pc of this.pieces) {
            if (used.has(pc.id)) continue;
            for (let i = 0; i + 1 < pc.n; i++) {
                if (pc.f[i] & F.tunnel) continue;
                const x = (pc.x[i] + pc.x[i + 1]) / 2, z = (pc.z[i] + pc.z[i + 1]) / 2, y = (pc.y[i] + pc.y[i + 1]) / 2;
                if (this.near(x, z, WorldRail.DOUBLED_M + 3).some(o => used.has(o.pc.id) && !(o.pc.f[o.i] & F.tunnel) && Math.abs(o.y - y) < 1 && o.d < WorldRail.DOUBLED_M + Math.max(o.pc.gap[o.i], o.pc.gap[o.i + 1]))) pc.f[i] |= F.under;
            }
            // (the last stretch before one that is drawn is drawn too: the other track's ballast is cut back beside it
            // there, RailMesh.clip, and both lay over it in one plane)
            const under = Array.from(pc.f, f => !!(f & F.under));
            for (let i = 0; i + 1 < pc.n; i++) if (under[i] && ((i > 0 && !under[i - 1]) || (i + 2 < pc.n && !under[i + 1]))) pc.f[i] &= ~F.under;
        }
    }

    // The point of piece `pc` at metres `at` along it: {x, y, z, heading, i, t, f}
    static pointAt(pc, at) {
        const s = Math.max(0, Math.min(pc.length, at));
        let lo = 0, hi = pc.n - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pc.s[mid] <= s) lo = mid; else hi = mid; }
        const span = pc.s[hi] - pc.s[lo], t = span > 0 ? (s - pc.s[lo]) / span : 0;
        return {
            x: pc.x[lo] + (pc.x[hi] - pc.x[lo]) * t, y: pc.y[lo] + (pc.y[hi] - pc.y[lo]) * t, z: pc.z[lo] + (pc.z[hi] - pc.z[lo]) * t,
            heading: Math.atan2(pc.x[hi] - pc.x[lo], pc.z[hi] - pc.z[lo]), i: lo, t, f: pc.f[lo]
        };
    }

    // The segments near (x, z): [{pc, i, t, d, x, y, z}] with d the distance in plan to the segment, nearest first
    near(x, z, reach) {
        const m = WorldRail.HASH_M, out = [], seen = new Set();
        for (let cx = Math.floor((x - reach) / m); cx <= Math.floor((x + reach) / m); cx++) {
            for (let cz = Math.floor((z - reach) / m); cz <= Math.floor((z + reach) / m); cz++) {
                for (const [id, i] of this.hash.get(cx * 65536 + cz) || []) {
                    const key = id * 1e6 + i;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    const pc = this.byId.get(id);
                    const dx = pc.x[i + 1] - pc.x[i], dz = pc.z[i + 1] - pc.z[i], l2 = dx * dx + dz * dz;
                    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - pc.x[i]) * dx + (z - pc.z[i]) * dz) / l2)) : 0;
                    const px = pc.x[i] + dx * t, pz = pc.z[i] + dz * t;
                    const d = Math.hypot(x - px, z - pz);
                    if (d <= reach) out.push({ pc, i, t, d, x: px, z: pz, y: pc.y[i] + (pc.y[i + 1] - pc.y[i]) * t });
                }
            }
        }
        return out.sort((a, b) => a.d - b.d || a.pc.id - b.pc.id || a.i - b.i);
    }

    // Whether open track's bed lies over (x, z), or within `room` of it: not a tunnel's, nor a bridge's over the land
    // (asked for every tuft and stone near the bike, so it makes no list)
    bedOver(x, z, room = 0) {
        const m = WorldRail.HASH_M, reach = WorldRail.BED_MOST_M + room, F = WorldRail.FLAG;
        for (let cx = Math.floor((x - reach) / m); cx <= Math.floor((x + reach) / m); cx++) {
            for (let cz = Math.floor((z - reach) / m); cz <= Math.floor((z + reach) / m); cz++) {
                const held = this.hash.get(cx * 65536 + cz);
                if (held) for (const [id, i] of held) {
                    const pc = this.byId.get(id);
                    if (pc.f[i] & (F.tunnel | F.bridge)) continue;
                    const dx = pc.x[i + 1] - pc.x[i], dz = pc.z[i + 1] - pc.z[i], l2 = dx * dx + dz * dz;
                    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - pc.x[i]) * dx + (z - pc.z[i]) * dz) / l2)) : 0;
                    if (Math.hypot(x - pc.x[i] - dx * t, z - pc.z[i] - dz * t) < WorldRail.bedHalf(pc, i) + room) return true;
                }
            }
        }
        return false;
    }
    static get BED_MOST_M() { return 6; }

    // The underside of the lowest track that passes over (x, z), or within `room` of it, with its rails over `over`: a
    // bridge's deck, or the bed over a road the map names no bridge for (RailMesh.underpass draws one there, as thick as
    // the room over the road lets it be). Infinity for none, and for a tunnel's
    soffitOver(x, z, over, room = 0) {
        const m = WorldRail.HASH_M, reach = WorldRail.BED_MOST_M + room, F = WorldRail.FLAG;
        let low = Infinity;
        for (let cx = Math.floor((x - reach) / m); cx <= Math.floor((x + reach) / m); cx++) {
            for (let cz = Math.floor((z - reach) / m); cz <= Math.floor((z + reach) / m); cz++) {
                const held = this.hash.get(cx * 65536 + cz);
                if (held) for (const [id, i] of held) {
                    const pc = this.byId.get(id);
                    if (pc.f[i] & F.tunnel || Math.max(pc.y[i], pc.y[i + 1]) <= over) continue;
                    const dx = pc.x[i + 1] - pc.x[i], dz = pc.z[i + 1] - pc.z[i], l2 = dx * dx + dz * dz;
                    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - pc.x[i]) * dx + (z - pc.z[i]) * dz) / l2)) : 0;
                    if (Math.hypot(x - pc.x[i] - dx * t, z - pc.z[i] - dz * t) >= WorldRail.bedHalf(pc, i) + room) continue;
                    const y = pc.y[i] + (pc.y[i + 1] - pc.y[i]) * t;
                    if (y > over) low = Math.min(low, y - WorldRail.DECK_M);
                }
            }
        }
        return low;
    }
    // How far out from the bed's edge a pit is cut (pitsNear), where a cutting's wall stands (RailMesh.cutting)
    static get PIT_SIDE_M() { return 0.3; }
    // Land this far over a gallery's roof line covers the roof's slab
    static get BURIED_M() { return 0.6; }
    // Whether the land lies over the whole of gallery segment i (`height(x, z)`: the land's, null where none is held)
    static buried(pc, i, height) {
        if (!(pc.f[i] & WorldRail.FLAG.gallery)) return false;
        const half = WorldRail.tubeHalf(pc, i), up = pc.section.roof + WorldRail.BURIED_M;
        return [0, 0.5, 1].every(t => {
            const fr = RailMesh.frame(pc, i, t);
            return [-half, 0, half].every(u => { const y = height(fr.x + fr.rx * u, fr.z + fr.rz * u); return y === null || y > fr.y + up; });
        });
    }

    // The half width of the bed at a sample (a double track carries two)
    static bedHalf(pc, i) {
        return pc.section.bedHalf + (pc.f[i] & WorldRail.FLAG.double ? pc.section.trackGap / 2 : 0);
    }

    // The land of a height tile shaped to the track bed, as the importer benches it to a road (tools/world/bench.mjs):
    // every node of a land triangle that reaches into the bed is held at the formation's height (the nearest track's),
    // and the nodes past them keep a 1:1.5 batter, up or down, for BATTER_M. Under a bridge the land stays
    // BRIDGE_UNDER_M under the soffit; in a tunnel it is not touched (the tube's box cuts it near a portal). A node the
    // importer gave a road, a wall, a drop or water (its zone) is never moved: the road keeps its ground.
    // WorldData.reshape runs it on every tile as it is decoded, so the physics and the drawn land read the same land
    shapeTile(tile) {
        const N = 65, cell = WorldRail.CELL_M, x0 = tile.tx * 512, z0 = tile.tz * 512;
        const reach = 3 + cell * Math.SQRT2 + WorldRail.BATTER_M + 6;
        const segs = this.near(x0 + 256, z0 + 256, 256 * Math.SQRT2 + reach);
        if (!segs.length) return 0;
        const count = N * N;
        // per node: the nearest point of open track (d, formation y, held), and the lowest soffit of a bridge over it
        const best = new Float64Array(count).fill(Infinity), target = new Float64Array(count), held = new Uint8Array(count), cap = new Float64Array(count).fill(Infinity), reachOf = new Float64Array(count), deckNear = new Float64Array(count).fill(Infinity);
        const F = WorldRail.FLAG, heights = tile.heights;
        const owner = new Int32Array(count).fill(-1), heldD = new Float64Array(count);
        const laidOver = new Uint8Array(count), grip = new Float64Array(count).fill(Infinity);
        const seen = new Set();
        for (const { pc, i } of segs) {
            const key = pc.id * 1e6 + i;
            if (seen.has(key)) continue;
            seen.add(key);
            // (a segment's facts are its first sample's: segment i runs from sample i to i + 1)
            if (pc.f[i] & F.tunnel) continue;
            // (track `laid` by a road junction cuts the land under its own bed and no more: a batter reaches into the
            // mouth's paving, and a fill lifts land into it)
            const laid = (pc.f[i] & F.laid) !== 0;
            const bridge = (pc.f[i] & F.bridge) !== 0;
            const half = WorldRail.bedHalf(pc, i);
            const portals = WorldRail.portalsNear(pc, i);
            const len = Math.hypot(pc.x[i + 1] - pc.x[i], pc.z[i + 1] - pc.z[i]);
            const steep = Math.abs(pc.y[i + 1] - pc.y[i]) > WorldRail.STEEP * len;
            const steps = Math.max(1, Math.ceil(len));
            for (let k = 0; k <= steps; k++) {
                const t = k / steps;
                const px = pc.x[i] + (pc.x[i + 1] - pc.x[i]) * t, pz = pc.z[i] + (pc.z[i + 1] - pc.z[i]) * t;
                const py = pc.y[i] + (pc.y[i + 1] - pc.y[i]) * t;
                const form = py + pc.formation[i] + (pc.formation[i + 1] - pc.formation[i]) * t;
                const hold = cell + half, far = hold + cell * 0.5 + WorldRail.BATTER_M;
                const ia = Math.max(0, Math.ceil((px - far - x0) / cell)), ib = Math.min(N - 1, Math.floor((px + far - x0) / cell));
                const ja = Math.max(0, Math.ceil((pz - far - z0) / cell)), jb = Math.min(N - 1, Math.floor((pz + far - z0) / cell));
                for (let j = ja; j <= jb; j++) {
                    for (let ii = ia; ii <= ib; ii++) {
                        const nx = x0 + ii * cell, nz = z0 + j * cell, n = j * N + ii;
                        const d = Math.hypot(nx - px, nz - pz);
                        if (d > far) continue;
                        // (the land over a tunnel behind its portal keeps its height: the headwall fronts it)
                        if (portals.some(o => (nx - o.x) * o.ux + (nz - o.z) * o.uz > 0 && Math.abs((nx - o.x) * o.uz - (nz - o.z) * o.ux) < o.half + WorldRail.BATTER_M)) continue;
                        // (held: the node's cells, a square of two cells a side round it, reach within the bed's half. The bed read
                        // as a square too, a node 17 m off by the corner was dug down against a road's wall above Airolo)
                        const short = Math.hypot(Math.max(0, Math.abs(nx - px) - cell), Math.max(0, Math.abs(nz - pz) - cell));
                        const inside = short <= half && !(steep && d > half + cell * WorldRail.STEEP_CELLS);
                        if (inside && !bridge) grip[n] = Math.min(grip[n], short);
                        if (bridge) {
                            if (inside) { cap[n] = Math.min(cap[n], py - WorldRail.DECK_M - WorldRail.BRIDGE_UNDER_M); deckNear[n] = Math.min(deckNear[n], d); }
                            continue;
                        }
                        // (a node two beds hold keeps the lower: no bed has land over it; a node held by none takes the
                        // batter of the nearest)
                        if (laid && !(inside && form < heights[n])) continue;
                        // (on a steep track its own nearest point: the lowest within a cell dug the land up to 11 m from under
                        // a funicular)
                        const own = steep && held[n] && owner[n] === pc.id;
                        if (inside && (!held[n] || (own ? d < heldD[n] : form < target[n]))) { held[n] = 1; laidOver[n] = laid ? 1 : 0; best[n] = Math.min(best[n], d); target[n] = steep ? form - WorldRail.STEEP_UNDER_M : form; reachOf[n] = hold; owner[n] = pc.id; heldD[n] = d; }
                        else if (!held[n] && d < best[n]) { best[n] = d; target[n] = form; reachOf[n] = hold; }
                    }
                }
            }
        }
        let moved = 0;
        const zones = tile.zones;
        // The nodes of a bed held on a fill: the pass that lays steep land back (TerrainMesh.laidBackSteps) keeps them, as
        // it keeps a road's own fill. It dug the land up to 13 m from under the steep lines
        const beds = new Uint8Array(count);
        // (the junctions of the roads near the tile: a mouth's paving reaches past its band and carries no zone of its own,
        // so a bed's fill there lifts land into it, world-meets' landIn)
        const hubs = (this.hubs || []).filter(h => h.x > x0 - WorldRail.HUB_M && h.x < x0 + 512 + WorldRail.HUB_M && h.z > z0 - WorldRail.HUB_M && h.z < z0 + 512 + WorldRail.HUB_M);
        const atHub = n => {
            const nx = x0 + (n % N) * cell, nz = z0 + Math.floor(n / N) * cell;
            return hubs.some(h => Math.hypot(h.x - nx, h.z - nz) < WorldRail.HUB_M);
        };
        const protectedBeside = n => {
            if (!zones) return false;
            const i = n % N, j = (n - i) / N;
            for (let dj = -1; dj <= 1; dj++) {
                for (let di = -1; di <= 1; di++) {
                    const a = i + di, b = j + dj;
                    if ((di || dj) && a >= 0 && a < N && b >= 0 && b < N) {
                        const z = zones[b * N + a];
                        if (z === 1) return true;
                    }
                }
            }
            return false;
        };
        for (let n = 0; n < count; n++) {
            // (a road's batter, zone 2, is earthwork the bed may cut or fill; the road's band, a wall, a drop and water
            // keep theirs)
            if (zones && zones[n] !== 0 && zones[n] !== 2) continue;
            // (track laid by a road junction moves no land beside the road's band: the road lost its verge there, and by the
            // rack line's gallery 11 m of its side. The pits below clear the ballast)
            // (nor does a bed that only just comes into a node's cells: by Airolo it dug 6 m from under the ride's wall)
            if ((laidOver[n] || (held[n] && grip[n] > WorldRail.GRIP_M)) && protectedBeside(n)) continue;
            let h = heights[n];
            if (held[n]) { h = target[n]; beds[n] = 1; }
            else if (best[n] < Infinity) {
                // (the run from the held nodes: the node's distance less the held square's half)
                const run = Math.max(0, best[n] - reachOf[n]) * WorldRail.BATTER;
                h = Math.max(target[n] - run, Math.min(target[n] + run, h));
            }
            // (under a deck the land stays under its soffit, unless open track is nearer: an abutment meets that)
            // (but not beside a road's band: it cut a step into the end of the road's own bridge at Hospental, and the pits below
            // clear what lies under the deck there)
            if (cap[n] < Infinity && (!held[n] || deckNear[n] < best[n]) && h > cap[n] && !protectedBeside(n)) h = cap[n];
            // (a node beside the road band never rises: the drawn triangle between them would lift the land over the
            // road's band, and the pits below close what the bed leaves of the land over the ballast. Nor does a node
            // within HUB_M of a junction: a mouth's paving carries no zone, and the bed's fill lifted land into it, which
            // world-meets reads as landIn)
            if (h > heights[n] && (protectedBeside(n) || atHub(n))) continue;
            // (and a fill's slope lifts a road's batter only where it meets the land by the next node: by a track 30 m over the
            // road before Disentis it ended on the road's bank, whose last nodes stood up as spikes 29 m high)
            if (zones && zones[n] === 2 && !held[n] && h - heights[n] > cell * WorldRail.BATTER) continue;
            if (Math.abs(h - heights[n]) > 1e-4) {
                heights[n] = h;
                moved++;
            }
        }
        if (beds.some(Boolean)) tile.railBed = beds;
        return moved;
    }

    // The pits of the bed near a tile (TerrainMesh.pitCuts, WorldEnvironment.pitsNear): where land the bed may not move
    // (a road's band, a wall, water) leaves land over the ballast after shapeTile, the land inside the bed is cut down to
    // the formation along the run, and a face of land closes the step at its edges, as at a road's retaining wall's cut.
    // `tile` is the shaped height tile. A run of segments with land over the ballast, and PIT_PAD segments either side
    pitsNear(tile) {
        const m = 512, x0 = tile.tx * m, z0 = tile.tz * m, F = WorldRail.FLAG;
        const height = (x, z) => {
            const u = (x - x0) / WorldRail.CELL_M, v = (z - z0) / WorldRail.CELL_M;
            if (u < 0 || v < 0 || u > 64 || v > 64) return null;
            const i = Math.min(63, Math.floor(u)), j = Math.min(63, Math.floor(v)), a = u - i, b = v - j, h = tile.heights;
            // (the triangle the mesh draws: split from the cell's (i + 1, j) corner to its (i, j + 1))
            return a + b <= 1 ? h[j * 65 + i] + (h[j * 65 + i + 1] - h[j * 65 + i]) * a + (h[(j + 1) * 65 + i] - h[j * 65 + i]) * b
                : h[(j + 1) * 65 + i + 1] + (h[(j + 1) * 65 + i] - h[(j + 1) * 65 + i + 1]) * (1 - a) + (h[j * 65 + i + 1] - h[(j + 1) * 65 + i + 1]) * (1 - b);
        };
        const pits = [];
        const segs = this.near(x0 + 256, z0 + 256, 256 * Math.SQRT2 + 10);
        // (a gallery the hill lies over keeps it: its box is cut out of the land under the roof, and a pit dug from the top
        // laid the roof bare in a trench, with the side road above Göschenen standing over it on nothing)
        const buried = (pc, i) => WorldRail.buried(pc, i, height);
        const byPiece = new Map();
        for (const { pc, i } of segs) {
            if (pc.f[i] & (F.tunnel | F.crossing)) continue;
            const deck = (pc.f[i] & F.bridge) !== 0, top = pc.section.topHalf + (pc.f[i] & F.double ? pc.section.trackGap / 2 : 0);
            // (along the segment too: land came through the ballast between two middles)
            const over = [0.1, 0.5, 0.9].some(t => {
                const fr = RailMesh.frame(pc, i, t);
                return [-top, 0, top].some(u => { const y = height(fr.x + fr.rx * u, fr.z + fr.rz * u); return y !== null && y > fr.y + (deck ? -WorldRail.DECK_M : pc.section.ballastY - 0.05); });
            });
            if (!over || buried(pc, i)) continue;
            if (!byPiece.has(pc)) byPiece.set(pc, new Set());
            // (a deck's own segments only: padded, its cut took the foot of the road's bank beside it at Hospental)
            const pad = deck ? 0 : WorldRail.PIT_PAD;
            for (let k = i - pad; k <= i + pad; k++) if (k >= 0 && k < pc.n - 1 && !(pc.f[k] & (F.tunnel | F.crossing)) && ((pc.f[k] & F.bridge) !== 0) === deck && !buried(pc, k)) byPiece.get(pc).add(k);
        }
        for (const [pc, set] of byPiece) {
            const list = [...set].sort((a, b) => a - b);
            const quads = [];
            let lo = Infinity, hi = -Infinity, zlo = Infinity, zhi = -Infinity;
            list.forEach((i, k) => {
                const half = WorldRail.bedHalf(pc, i) + WorldRail.PIT_SIDE_M;
                const a = RailMesh.frame(pc, i), b = RailMesh.frame(pc, i + 1);
                const c = [[a.x - a.rx * half, a.z - a.rz * half], [b.x - b.rx * half, b.z - b.rz * half], [b.x + b.rx * half, b.z + b.rz * half], [a.x + a.rx * half, a.z + a.rz * half]];
                const first = k === 0 || list[k - 1] !== i - 1, last = k === list.length - 1 || list[k + 1] !== i + 1;
                quads.push({ c, f: pc.f[i] & F.bridge ? [a.y - WorldRail.DECK_M - 0.2, b.y - WorldRail.DECK_M - 0.2] : [a.y + pc.formation[i] - 0.05, b.y + pc.formation[i + 1] - 0.05], outer: [true, last, true, first] });
                for (const [x, z] of c) { lo = Math.min(lo, x); hi = Math.max(hi, x); zlo = Math.min(zlo, z); zhi = Math.max(zhi, z); }
            });
            if (quads.length) pits.push({ quads, box: [lo - 1, zlo - 1, hi + 1, zhi + 1], rail: true });
        }
        return pits;
    }

    // The tubes' boxes ({la, ra, rb, lb, roof, mouth?, profile}: WorldEnvironment.setSideTubes), so the land is cut to
    // them as to a road's tube (TerrainMesh.tubeClip): each segment of a gallery, each segment of a tunnel that its
    // portal lines (RailMesh.portal), and MOUTH_M of open track in front of each portal (a mouth: the land is cut, no
    // roof stands). Past the lining a tunnel is not drawn and nothing sees in, so the land over it stays whole however
    // near the roof it lies: cut there too, a shallow tunnel was an open trench along the hillside
    tubeSegments() {
        const F = WorldRail.FLAG, out = [];
        for (const pc of this.pieces) {
            // (segment i is a tube when its first sample says so)
            const tube = i => i >= 0 && i < pc.n - 1 && (pc.f[i] & (F.tunnel | F.gallery)) !== 0;
            const deep = i => i >= 0 && i < pc.n - 1 && (pc.f[i] & F.tunnel) !== 0;
            const portals = [];
            for (let i = 1; i + 1 < pc.n; i++) if (deep(i) !== deep(i - 1)) portals.push(pc.s[i]);
            for (const end of pc.mouths || []) portals.push(pc.s[end]);
            const lined = i => portals.some(p => (p <= pc.s[i] && pc.s[i] - p < WorldRail.PORTAL_BOX_M) || (p >= pc.s[i + 1] && p - pc.s[i + 1] < WorldRail.PORTAL_BOX_M));
            const corners = (i, half) => {
                const h = pc.heading[i], cx = Math.cos(h), sz = Math.sin(h);
                return [[pc.x[i] - half * cx, pc.y[i] + pc.section.formationY, pc.z[i] + half * sz], [pc.x[i] + half * cx, pc.y[i] + pc.section.formationY, pc.z[i] - half * sz]];
            };
            // (at a piece's end the mouth is laid straight on: the open track there is another piece's)
            for (const end of pc.mouths || []) {
                const [la, ra] = corners(end, WorldRail.tubeHalf(pc, end)), h = pc.heading[end], d = (end ? 1 : -1) * WorldRail.MOUTH_M, on = p => [p[0] + Math.sin(h) * d, p[1], p[2] + Math.cos(h) * d];
                out.push({ la, ra, lb: on(la), rb: on(ra), roof: pc.section.roof - pc.section.formationY, mouth: true, rail: true });
            }
            for (let i = 0; i + 1 < pc.n; i++) {
                const half = WorldRail.tubeHalf(pc, i);
                if (tube(i) && ((pc.f[i] & F.gallery) || lined(i))) {
                    const [la, ra] = corners(i, half), [lb, rb] = corners(i + 1, half);
                    out.push({ la, ra, rb, lb, roof: pc.section.roof - pc.section.formationY, profile: 'box', rail: true });
                }
                // the mouth in front of a portal at sample i + 1 (a tube starts there) or at i (one ends there), along the
                // open track
                for (const [portal, step] of [[i + 1, -1], [i, 1]]) {
                    if (portal <= 0 || portal >= pc.n - 1 || tube(portal - 1) === tube(portal)) continue;
                    if (!(step === -1 ? !tube(i) && tube(i + 1) : tube(i - 1) && !tube(i))) continue;
                    let j = portal, walked = 0;
                    while (j + step >= 0 && j + step < pc.n && walked < WorldRail.MOUTH_M) {
                        const [la, ra] = corners(j, half), [lb, rb] = corners(j + step, half);
                        out.push({ la, ra, rb, lb, roof: pc.section.roof - pc.section.formationY, mouth: true, rail: true });
                        walked += Math.abs(pc.s[j + step] - pc.s[j]);
                        j += step;
                    }
                }
            }
        }
        return out;
    }

    // The portals near segment i of a piece (within the batter's reach): {x, z, ux, uz (the way into the tube), half}
    static portalsNear(pc, i) {
        const F = WorldRail.FLAG, out = [];
        const tube = k => k >= 0 && k < pc.n - 1 && (pc.f[k] & F.tunnel) !== 0;
        const reach = WorldRail.BATTER_M + WorldRail.CELL_M * 2;
        for (let k = Math.max(1, i - 8); k <= Math.min(pc.n - 2, i + 9); k++) {
            if (tube(k) === tube(k - 1)) continue;
            if (Math.abs(pc.s[k] - pc.s[i]) > reach + 10) continue;
            const into = tube(k) ? 1 : -1;
            const h = pc.heading[k];
            out.push({ x: pc.x[k], z: pc.z[k], ux: Math.sin(h) * into, uz: Math.cos(h) * into, half: WorldRail.tubeHalf(pc, k) });
        }
        for (const k of pc.mouths || []) if (Math.abs(pc.s[k] - pc.s[i]) <= reach + 10) out.push({ x: pc.x[k], z: pc.z[k], ux: Math.sin(pc.heading[k]) * (k ? -1 : 1), uz: Math.cos(pc.heading[k]) * (k ? -1 : 1), half: WorldRail.tubeHalf(pc, k) });
        return out;
    }

    // Half a tube's width at a sample (a double track's tube carries both)
    static tubeHalf(pc, i) {
        return pc.section.tubeHalf + (pc.f[i] & WorldRail.FLAG.double ? pc.section.trackGap / 2 : 0);
    }

    // A station on its track: {name, piece, s, x, y, z, heading, side, platform: {s0, s1, edge, width, top}, building}
    station(st) {
        const pc = this.byId.get(st.piece);
        if (!pc) return null;
        const s = pc.s[Math.min(st.i, pc.n - 1)];
        // (cut to the length that stands clear of the roads and houses, and laid where it does: centred on the station's
        // point, a shortened platform lay across the road at Innertkirchen Grimseltor. 0: no room for one)
        const half = (st.platformM ?? 100) / 2, mid = st.platformM && Number.isFinite(st.platformS) ? st.platformS : s;
        const p = WorldRail.pointAt(pc, s);
        const top = half === 0 ? 0 : pc.gauge === 'standard' ? 0.55 : 0.35;
        const edge = pc.section.gauge / 2 + (pc.gauge === 'standard' ? 0.95 : 0.8) + (pc.f[st.i] & WorldRail.FLAG.double ? pc.section.trackGap / 2 : 0);
        return { name: st.name, piece: pc.id, gauge: pc.gauge, s, x: p.x, y: p.y, z: p.z, heading: p.heading, side: st.side || 1, platform: { s0: Math.max(0, mid - half), s1: Math.min(pc.length, mid + half), edge, width: st.platformW || 3.5, top }, building: st.building || null };
    }

    // A service as the trains ride it: its path's samples end to end, with the speed each allows and the stops
    route(r) {
        const xs = [], ys = [], zs = [], fs = [], gs = [];
        for (const [id, dir] of r.pieces) {
            const pc = this.byId.get(id);
            if (!pc) return null;
            const order = [];
            for (let k = 0; k < pc.n; k++) order.push(dir === 1 ? k : pc.n - 1 - k);
            for (const k of order) {
                if (xs.length && Math.hypot(pc.x[k] - xs[xs.length - 1], pc.z[k] - zs[zs.length - 1]) < 0.05) continue;
                xs.push(pc.x[k]); ys.push(pc.y[k]); zs.push(pc.z[k]); fs.push(pc.f[k]); gs.push(pc.gap[k]);
            }
        }
        if (xs.length < 2) return null;
        const path = { id: r.id, gauge: r.gauge, n: xs.length, x: Float64Array.from(xs), y: Float64Array.from(ys), z: Float64Array.from(zs), f: Int32Array.from(fs), gap: Float64Array.from(gs), heading: new Float64Array(xs.length), section: WorldRail.SECTION[r.gauge] };
        path.s = new Float64Array(path.n);
        for (let i = 1; i < path.n; i++) path.s[i] = path.s[i - 1] + Math.hypot(path.x[i] - path.x[i - 1], path.z[i] - path.z[i - 1]);
        path.length = path.s[path.n - 1];
        for (let i = 0; i < path.n; i++) {
            const a = Math.max(0, i - 1), b = Math.min(path.n - 1, i + 1);
            path.heading[i] = Math.atan2(path.x[b] - path.x[a], path.z[b] - path.z[a]);
        }
        const car = WorldRail.CAR[r.gauge];
        const cars = Math.max(1, r.cars || 1), trainM = cars * car.length;
        if (path.length < trainM * 2) return null;
        const stops = (r.stops || []).map(stop => Math.max(trainM, Math.min(path.length, stop.s + trainM / 2)));
        return { id: r.id, gauge: r.gauge, path, cars, trainM, intervalS: r.intervalS, speed: r.speed, rackSpeed: r.rackSpeed, dwellS: r.dwellS, stops, runs: [WorldRail.timetable(path, stops, r, trainM, 1), WorldRail.timetable(path, stops.map(s => path.length + trainM - s), r, trainM, -1)] };
    }

    // A car of a train by gauge: its length over the buffers, its bogies' distance from its middle, its kind of model
    static get CAR() {
        return WorldRail.cars || (WorldRail.cars = Object.freeze({
            standard: Object.freeze({ length: 26.4, bogie: 9.5, head: 'std_cab', coach: 'std_coach' }),
            narrow: Object.freeze({ length: 17.6, bogie: 6.2, head: 'narrow_cab', coach: 'narrow_coach' }),
            funicular: Object.freeze({ length: 11, bogie: 3.5, head: 'funicular_car', coach: 'funicular_car' })
        }));
    }
    // A train speeds up and brakes at this (m/s2), and creeps at CREEP between
    static get ACCEL() { return 0.45; }
    static get CREEP() { return 1.5; }

    // The time each sample of a run is reached by a train's head and the speed there, for one way of a service: the run
    // goes from `trainM` (the whole train on the line) to the far end; `stops` are where the head stands at each stop
    // (metres along this way). The speed is the least of the line's (rackSpeed on rack), the braking curve to the next
    // stop and the run-up from the last. Returns {s: head positions, t: times, dwellAt: stop indexes}
    static timetable(path, stops, r, trainM, dir) {
        const n = path.n, total = path.length;
        // the way's own axis: metres from its start (dir -1 runs the path backwards)
        const at = k => (dir === 1 ? path.s[k] : total - path.s[n - 1 - k]);
        const flag = k => path.f[dir === 1 ? k : n - 1 - k];
        const marks = [trainM, ...stops.filter(s => s > trainM + 1 && s < total - 1).sort((a, b) => a - b), total];
        const s = [], v = [];
        for (let k = 0; k < n; k++) {
            const sk = at(k);
            if (sk < trainM) continue;
            s.push(sk);
            v.push(flag(k) & WorldRail.FLAG.rack ? r.rackSpeed : r.speed);
        }
        for (const m of marks) if (!s.some(sk => Math.abs(sk - m) < 0.5)) { const k = s.findIndex(sk => sk > m); s.splice(k < 0 ? s.length : k, 0, m); v.splice(k < 0 ? v.length : k, 0, r.speed); }
        const a = WorldRail.ACCEL;
        for (let k = 0; k < s.length; k++) {
            let next = Infinity, last = Infinity;
            for (const m of marks) { if (m >= s[k] - 1e-6) next = Math.min(next, m - s[k]); if (m <= s[k] + 1e-6) last = Math.min(last, s[k] - m); }
            v[k] = Math.max(WorldRail.CREEP, Math.min(v[k], Math.sqrt(2 * a * next) + WorldRail.CREEP * 0.5, Math.sqrt(2 * a * last) + WorldRail.CREEP));
        }
        // (a stop is two entries at one place: the train arrives, and leaves dwellS later)
        const ss = [s[0]], t = [0];
        for (let k = 1; k < s.length; k++) {
            const dt = (s[k] - s[k - 1]) / Math.max(WorldRail.CREEP, (v[k] + v[k - 1]) / 2);
            ss.push(s[k]);
            t.push(t[t.length - 1] + dt);
            if (k < s.length - 1 && marks.some(m => Math.abs(m - s[k]) < 0.5)) { ss.push(s[k]); t.push(t[t.length - 1] + r.dwellS); }
        }
        return { s: ss, t, dir, duration: t[t.length - 1] };
    }

    // The head of a train `tau` seconds after it left its first stop: metres along the way (0 at its start)
    static headAt(run, tau) {
        const { s, t } = run;
        if (tau <= 0) return s[0];
        if (tau >= t[t.length - 1]) return s[s.length - 1];
        let lo = 0, hi = t.length - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid] <= tau) lo = mid; else hi = mid; }
        const span = t[hi] - t[lo];
        return span > 0 ? s[lo] + (s[hi] - s[lo]) * Math.max(0, Math.min(1, (tau - t[lo]) / span)) : s[hi];
    }

    // A point of a service's path at metres `along` its way (dir -1 reads it backwards): {x, y, z, heading, f}. On a
    // double track the train keeps to the left one of its way, as Swiss trains do
    static pathAt(path, along, dir) {
        const at = dir === 1 ? along : path.length - along;
        const p = WorldRail.pointAt(path, at);
        const k = Math.min(path.n - 1, p.i + 1), off = path.gap ? path.gap[p.i] + (path.gap[k] - path.gap[p.i]) * p.t : 0;
        if (off) {
            // (square to the line's own turn between the samples, as the rails are drawn: RailMesh.frame)
            let turn = path.heading[k] - path.heading[p.i];
            turn = Math.atan2(Math.sin(turn), Math.cos(turn));
            const h = path.heading[p.i] + turn * p.t;
            p.x += Math.cos(h) * off * dir;
            p.z -= Math.sin(h) * off * dir;
        }
        if (dir === -1) p.heading += Math.PI;
        return p;
    }

    // Every train on the line at `time` (seconds of the world's clock): [{route, dir, head (metres along its way),
    // cars: [{x, y, z, heading, pitch, kind, tunnel}]}]. A train leaves each end every intervalS, the two ways half an
    // interval apart, so the timetable is the same at every ride of a world
    trainsAt(time) {
        const out = [];
        for (const route of this.routes) {
            for (const run of route.runs) {
                const phase = run.dir === 1 ? 0 : route.intervalS / 2;
                const first = Math.floor((time - phase - run.duration) / route.intervalS);
                for (let k = first; k <= Math.floor((time - phase) / route.intervalS); k++) {
                    const tau = time - phase - k * route.intervalS;
                    if (tau < 0 || tau > run.duration) continue;
                    const head = WorldRail.headAt(run, tau);
                    out.push({ route: route.id, dir: run.dir, head, tau, left: run.duration - tau, cars: this.carsOf(route, run.dir, head) });
                }
            }
        }
        return out;
    }

    // Whether the car whose middle is at `mid` metres along a route's way stands wholly past the lining of every portal:
    // nothing shows it there, and where the land lies under the tunnel's roof the car came up through the grass
    buried(id, dir, mid) {
        const route = this.routes.find(r => r.id === id), car = WorldRail.CAR[route.gauge], reach = WorldRail.PORTAL_BOX_M + car.length / 2;
        for (let d = -reach; d <= reach + 3; d += 6) if (!(WorldRail.pathAt(route.path, mid + Math.min(d, reach), dir).f & WorldRail.FLAG.tunnel)) return false;
        return true;
    }

    // The cars of a train whose head is at `head` metres along its way: each car on its two bogies
    carsOf(route, dir, head) {
        const car = WorldRail.CAR[route.gauge], out = [];
        for (let k = 0; k < route.cars; k++) {
            const mid = head - car.length * (k + 0.5);
            const a = WorldRail.pathAt(route.path, mid + car.bogie, dir), b = WorldRail.pathAt(route.path, mid - car.bogie, dir);
            const run = Math.hypot(a.x - b.x, a.z - b.z) || 1;
            const kind = k === 0 || k === route.cars - 1 ? car.head : car.coach;
            out.push({
                x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2,
                heading: Math.atan2(a.x - b.x, a.z - b.z), pitch: Math.atan2(a.y - b.y, run),
                kind, back: k === route.cars - 1 && route.cars > 1, mid,
                tunnel: (a.f & WorldRail.FLAG.tunnel) !== 0 && (b.f & WorldRail.FLAG.tunnel) !== 0
            });
        }
        return out;
    }

    // The drawn top of the bed at (x, z), as RailMesh draws it near the camera, or null off every bed: the ballast's top
    // across the sleepers, its shoulders down to the formation at the bed's edge, and past it the embankment at 1:1.5
    // (the physics takes the higher of this and the land: WorldGround.tileHeight). A bridge's deck is its trough; a
    // level crossing's track and a tube's are the road's and the tube's. A double track's bed is one
    bedAt(x, z, land = null) {
        const F = WorldRail.FLAG, m = WorldRail.HASH_M, reach = 16;
        let best = null;
        // (the segments near() finds, read in place: only the highest counts, so none is listed, sorted or told apart)
        for (let cx = Math.floor((x - reach) / m); cx <= Math.floor((x + reach) / m); cx++) for (let cz = Math.floor((z - reach) / m); cz <= Math.floor((z + reach) / m); cz++) {
            const held = this.hash.get(cx * 65536 + cz);
            if (held) for (const [id, i] of held) {
                const pc = this.byId.get(id), f = pc.f[i];
                if (f & (F.tunnel | F.crossing)) continue;
                const dx = pc.x[i + 1] - pc.x[i], dz = pc.z[i + 1] - pc.z[i], l2 = dx * dx + dz * dz;
                const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - pc.x[i]) * dx + (z - pc.z[i]) * dz) / l2)) : 0;
                // (a point past a segment's end belongs to the next segment, except past the piece's own ends)
                if ((t <= 0 && i > 0) || (t >= 1 && i < pc.n - 2)) continue;
                const d = Math.hypot(x - (pc.x[i] + dx * t), z - (pc.z[i] + dz * t));
                if (d > reach) continue;
                const S = pc.section, half = WorldRail.bedHalf(pc, i), top = S.topHalf + (f & F.double ? S.trackGap / 2 : 0);
                const at = pc.y[i] + (pc.y[i + 1] - pc.y[i]) * t, form = at + pc.formation[i] + (pc.formation[i + 1] - pc.formation[i]) * t;
                let y;
                if (f & F.bridge) { if (d > half - 0.4) continue; y = at + S.ballastY - 0.05; if (d <= top) y = at + S.ballastY; }
                else if (d <= top) y = at + S.ballastY;
                else if (d <= half) y = at + S.ballastY + ((form - at - S.ballastY) * (d - top)) / (half - top);
                // (past the edge only where RailMesh.bed draws an embankment: land lower than its skirt reaches)
                else if (land !== null && form - land > 1.4) y = form - (d - half) / 1.5;
                else continue;
                if (best === null || y > best) best = y;
            }
        }
        return best;
    }

    // The track nearest a point, if one lies within `reach`: {pc, i, d, y} (a probe or a test reads the bed's height)
    nearest(x, z, reach = 20) {
        return this.near(x, z, reach)[0] || null;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { WorldRail };
