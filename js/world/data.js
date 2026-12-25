// WorldData: fetches and decodes the world's binary files (tools/world/encode.mjs
// is the one definition of the format). Same-origin `fetch`, `ArrayBuffer`, typed
// arrays; no worker. No THREE and no DOM, so it loads in the node harness with
// an injected `fetch`.
//
// What is held, and for how long:
//   - the ride layer (manifest, ride.json, the graph tables and every edge chunk
//     the ride uses) is loaded once, before GO, and never evicted. The route
//     contract is synchronous, so the whole ride must be resident.
//   - side-edge chunks, height tiles and cover tiles are loaded on demand and
//     held in LRU maps. A missing tile is never an error for the physics:
//     WorldGround falls back to far.bin and then to the route height.
//
// `?worldData=<path>` picks the folder to read from. It is untrusted input, so
// it is confined to two same-origin folders, and a world read from anywhere but
// the shipped folder never submits a time (`trusted` is false).
class WorldData {
    static get TILE_M() { return 512; }
    static get TILE_N() { return 65; }
    static get CELL_M() { return 8; }
    static get COVER_N() { return 32; }
    static get SAMPLE_BYTES() { return 16; }
    static get NODE_BYTES() { return 16; }
    static get EDGE_BYTES() { return 24; }
    // A side edge shorter than this from a road to a dead end is not a road, nor is a piece shorter than LONE_M that joins
    // no other (dropSpurs); one a path to a house starts from, within SPUR_PATH_M of its end, is kept
    static get SPUR_M() { return 12; }
    static get LONE_M() { return 40; }
    static get SPUR_PATH_M() { return 6; }
    // Two roads that turn by more than this (its cosine) at a stub's mouth meet at a corner
    static get SPUR_BEND_COS() { return 0.8; }
    static get BUILDING_BYTES() { return 16; }
    static get FORMAT() { return 1; }
    static get SHIPPED_BASE() { return 'world/'; }
    // Every shipped data folder and the stages it holds: one continuous ride a folder. The Tremola stays in world/;
    // the legs a later import added are in their own folder under worlds/, so world/ never changes for them
    // (js/world/tour.js lists the legs and their folders: the tour's and the legs shipped before it)
    static get FOLDERS() { return typeof WorldTour !== 'undefined' ? WorldTour.folders() : { 'world/': ['tremola'], 'worlds/gotthard/': ['gotthard-north'] }; }
    static get ALLOWED_BASES() { return ['world/', 'worlds/', 'tests/fixtures/world/']; }

    // The shipped folder that holds stage `id` ('all' and an unknown id: world/)
    static baseFor(id) {
        for (const [base, stages] of Object.entries(WorldData.FOLDERS)) if (stages.includes(id)) return base;
        return WorldData.SHIPPED_BASE;
    }
    static get MAX_TILES() { return 160; }
    static get MAX_CHUNKS() { return 96; }
    static get ZONE() { return { terrain: 0, road: 1, bench: 2, wall: 3, drop: 4, water: 5 }; }

    // The folder a `?worldData=` value names, or an error. Only a relative
    // path under an allowed folder passes: no scheme, no `//`, no `..`, no
    // backslash, no leading slash.
    static resolveBase(param, id = null) {
        if (param === null || param === undefined || param === '') {
            return { base: id === null ? WorldData.SHIPPED_BASE : WorldData.baseFor(id), overridden: false };
        }
        const text = String(param);
        const refused = /^[a-z][a-z0-9+.-]*:/i.test(text) || text.includes('//') || text.includes('\\') ||
            text.startsWith('/') || text.split('/').some(part => part === '..' || part === '.') || /[\0-\x1f?#%]/.test(text);
        const allowed = WorldData.ALLOWED_BASES.some(base => text.startsWith(base));
        if (refused || !allowed) return { base: null, overridden: true, error: `worldData must be a relative path under ${WorldData.ALLOWED_BASES.join(' or ')}` };
        const base = text.endsWith('/') ? text : `${text}/`;
        return { base, overridden: !(base in WorldData.FOLDERS) };
    }

    constructor({ base = WorldData.SHIPPED_BASE, overridden = false, fetchFn = null, digest = null } = {}) {
        this.base = base;
        this.overridden = overridden;
        this.fetchFn = fetchFn || ((url) => fetch(url));
        this.digest = digest;
        this.pending = new Map();
        this.chunks = new Map();
        this.tiles = new Map();
        this.covers = new Map();
        this.manifest = null;
        this.ride = null;
        this.trusted = false;
        this.stats = { fetches: 0, bytes: 0 };
    }

    async fetchBuffer(file, base = this.base) {
        const url = `${base}${file}`;
        if (!this.pending.has(url)) {
            this.pending.set(url, (async () => {
                this.stats.fetches++;
                const response = await this.fetchFn(url);
                if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
                const buffer = await response.arrayBuffer();
                this.stats.bytes += buffer.byteLength;
                return buffer;
            })().finally(() => this.pending.delete(url)));
        }
        return this.pending.get(url);
    }

    async fetchJson(file) {
        return JSON.parse(new TextDecoder().decode(await this.fetchBuffer(file)));
    }

    // Everything the route contract needs, before the first frame
    async load() {
        const manifestBuffer = await this.fetchBuffer('manifest.json');
        this.manifest = JSON.parse(new TextDecoder().decode(manifestBuffer));
        if (this.manifest.format !== WorldData.FORMAT) throw new Error(`world format ${this.manifest.format} is not ${WorldData.FORMAT}`);
        const [ride, junctions, nodes, edges] = await Promise.all([
            this.fetchJson('ride.json'), this.fetchJson('graph/junctions.json'),
            this.fetchBuffer('graph/nodes.bin'), this.fetchBuffer('graph/edges.bin')
        ]);
        this.ride = ride;
        this.junctions = junctions;
        this.decodeNodes(nodes);
        this.decodeEdges(edges);
        // The ways to the buildings (js/world/access.js), where the folder has an access file
        this.access = typeof WorldAccess !== 'undefined' ? await WorldAccess.fetch(this) : null;
        this.dropSpurs();
        this.joinSlips();
        // The side roads that are not plain asphalt (js/world/surfaces.js): their samples carry the class's flag
        this.surfaces = typeof WorldSurfaces !== 'undefined' ? new WorldSurfaces(this) : null;
        // What the files hold, which every stage's view is made from (useStage)
        const m = this.manifest;
        this.file = { ride, junctions, places: [...(m.places || []), ...WorldData.handPlaces(m)], structures: m.structures || [], landmarks: m.landmarks || [], stops: m.stops || [], junctionS: m.junctions || [], limits: m.limits || null, towns: m.towns || [], passes: m.passes || [] };
        this.useStage(null);
        await this.ensureChunks(this.rideChunks());
        this.trusted = await this.checkTrust(manifestBuffer);
        return this;
    }

    // The stopping places laid by hand (WorldPlaces.HAND) for the stages this folder holds that its places do not
    // already hold: in the ride's forward frame as the files are, so a stage ridden against it turns them round with
    // the rest. A row the importer carved is in the folder's places (by its id) and is taken from there; on a folder
    // imported before that, the row lies on its `uncarved` stretch, where the land was already level. The tools load
    // this file without places.js: they read the importer's places only
    static handPlaces(manifest) {
        if (typeof WorldPlaces === 'undefined') return [];
        const ids = new Set((manifest.stages || []).map(st => st.id));
        const held = new Set((manifest.places || []).map(p => p.id));
        return WorldPlaces.HAND.filter(p => ids.has(p.stage) && !held.has(p.id)).map(({ uncarved, ...p }) => ({ ...p, ...(uncarved || {}) }));
    }

    // The data as `stage` rides it (manifest.stages: `dir` 1 the way the ride runs, -1 against it). Every distance in the
    // files is in the ride's own run (the forward frame); a stage ridden against it reads the same files turned round:
    // the ride's path from its other end (each edge the other way), and every distance s along it as length - s, every
    // side as -side, a span [s0, s1] as [length - s1, length - s0], a junction's way in as its way out. The ride holds
    // this stage alone and its own stations, and each stop is named by its part in the stage: its start, its end, or
    // a stop on the way. A stage of `null` ('all': the tools, the tests) keeps the folder's own stages, the ones the
    // importer made, as the files hold them. Call it once, after load and before anything reads the ride.
    useStage(stage) {
        const file = this.file, ride = file.ride, manifest = this.manifest;
        Object.assign(manifest, { places: file.places, structures: file.structures, landmarks: file.landmarks, stops: file.stops, junctions: file.junctionS, limits: file.limits, towns: file.towns, passes: file.passes });
        this.junctions = file.junctions;
        if (!stage) {
            const own = (manifest.stages || []).filter(st => !st.base);
            const ids = new Set(own.map(st => st.id));
            this.ride = { ...ride, stages: ride.stages.filter(st => ids.has(st.id)), stations: ride.stations.filter(st => ids.has(st.stage)) };
            this.stage = null;
            return this;
        }
        const dir = stage.dir === -1 ? -1 : 1;
        const L = ride.length;
        const at = s => (dir === 1 ? s : Math.round((L - s) * 1000) / 1000);
        const span = (s0, s1) => (dir === 1 ? [s0, s1] : [at(s1), at(s0)]);
        const [from, to] = span(stage.from, stage.to);
        const oriented = { ...stage, dir, from, to };
        // (by the stage's own list: a station two stages share, the line between them, is labelled with the first)
        const own = Array.isArray(stage.stations) ? stage.stations.map(i => ride.stations[i]).filter(Boolean) : ride.stations.filter(st => st.stage === stage.id);
        const stations = own.map(st => ({ ...st, stage: stage.id, s: at(st.s) })).sort((p, q) => p.s - q.s);
        stations.forEach((st, i) => { st.kind = i === 0 ? 'start' : i === stations.length - 1 ? 'end' : 'gate'; });
        let path = ride.path;
        if (dir === -1) {
            const lengths = ride.path.map(use => this.edges[use.edgeId].length);
            let s = 0;
            path = ride.path.slice().reverse().map((use, k) => {
                const out = { ...use, dir: -use.dir, sStart: Math.round(s * 1000) / 1000 };
                s += lengths[ride.path.length - 1 - k];
                return out;
            });
        }
        this.ride = { ...ride, path, stages: [oriented], stations };
        this.stage = oriented;
        if (dir === -1) {
            // (`forwardS` keeps where it starts in the forward frame: its look is chosen from that, WorldPlaces.keyOf)
            manifest.places = (manifest.places || []).map(p => ({ ...p, s: at(p.s + p.length), side: -p.side, forwardS: p.s })).sort((p, q) => p.s - q.s);
            manifest.structures = (manifest.structures || []).map(st => { const [s0, s1] = span(st.s0, st.s1); return { ...st, s0, s1 }; }).sort((p, q) => p.s0 - q.s0);
            manifest.landmarks = (manifest.landmarks || []).map(l => ({ ...l, s: at(l.s) })).sort((p, q) => p.s - q.s);
            manifest.junctions = (manifest.junctions || []).map(j => ({ ...j, passes: (j.passes || []).map(at).sort((p, q) => p - q) }));
            // (the speed limits' runs, the towns and the passes of tools/world/limits.mjs; a side road's runs are along
            // its own edge and stay as they are)
            if (manifest.limits) manifest.limits = { ...manifest.limits, ride: (manifest.limits.ride || []).map(([s0, s1, v]) => [...span(s0, s1), v]).reverse() };
            manifest.towns = (manifest.towns || []).map(t => { const [s0, s1] = span(t.s0, t.s1); return { ...t, s0, s1 }; }).sort((p, q) => p.s0 - q.s0);
            manifest.passes = (manifest.passes || []).map(p => ({ ...p, s: at(p.s) })).sort((p, q) => p.s - q.s);
            this.junctions = (file.junctions || []).map(j => ({
                ...j,
                passes: (j.passes || []).map(p => ({ ...p, sIn: at(p.sIn), inEdge: p.outEdge === undefined ? null : p.outEdge, outEdge: p.inEdge === undefined ? null : p.inEdge })).sort((p, q) => p.sIn - q.sIn)
            }));
        }
        // A stop's turn-in as this stage rides past it: against the ride, the far end of the run of the ride beside it
        manifest.stops = (manifest.stops || []).map(stop => {
            const role = stop.id === stage.startStop ? 'start' : stop.id === stage.endStop ? 'end' : (!stage.base && stop.stage === stage.id) ? stop.at : 'via';
            const s = dir === 1 ? stop.s : at(Number.isFinite(stop.s1) ? stop.s1 : stop.s);
            const out = { ...stop, stage: stage.id, at: role, s, side: dir * stop.side };
            // (a stop behind its stage's line is one whose line was kept: the line stays and the scene turns the group)
            if (role === 'end' && s < to) out.keepLine = true; else delete out.keepLine;
            return out;
        });
        return this;
    }

    // Trusted: read from a shipped folder, and the manifest is the one that
    // that folder's SHA256SUMS lists
    async checkTrust(manifestBuffer) {
        if (this.overridden || !(this.base in WorldData.FOLDERS)) return false;
        const digest = this.digest || (typeof crypto !== 'undefined' && crypto.subtle ? async (buffer) => {
            const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
            return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        } : null);
        if (!digest) return false;
        try {
            const sums = new TextDecoder().decode(await this.fetchBuffer('SHA256SUMS', this.base));
            const line = sums.split('\n').find(row => row.trim().endsWith('manifest.json'));
            return !!line && line.trim().split(/\s+/)[0] === await digest(manifestBuffer);
        } catch (error) {
            return false;
        }
    }

    decodeNodes(buffer) {
        const view = new DataView(buffer);
        const count = buffer.byteLength / WorldData.NODE_BYTES;
        this.nodes = { count, x: new Float64Array(count), z: new Float64Array(count), y: new Float64Array(count), degree: new Uint8Array(count), flags: new Uint8Array(count) };
        for (let i = 0; i < count; i++) {
            const o = i * WorldData.NODE_BYTES;
            this.nodes.x[i] = view.getInt32(o, true) / 1000;
            this.nodes.z[i] = view.getInt32(o + 4, true) / 1000;
            this.nodes.y[i] = view.getInt32(o + 8, true) / 1000;
            this.nodes.degree[i] = view.getUint8(o + 12);
            this.nodes.flags[i] = view.getUint8(o + 13);
        }
    }

    decodeEdges(buffer) {
        const view = new DataView(buffer);
        const count = buffer.byteLength / WorldData.EDGE_BYTES;
        const classes = this.manifest.roadClasses;
        this.edges = [];
        for (let i = 0; i < count; i++) {
            const o = i * WorldData.EDGE_BYTES;
            this.edges.push({
                id: view.getUint32(o, true), a: view.getUint32(o + 4, true), b: view.getUint32(o + 8, true),
                length: view.getUint32(o + 12, true) / 1000, first: view.getUint32(o + 16, true), count: view.getUint16(o + 20, true),
                cls: classes[view.getUint8(o + 22)], onRide: (view.getUint8(o + 23) & 1) === 1
            });
        }
    }

    // A short dead-end spur (not a ride edge, one end on a road, the other on a node with no other edge, under SPUR_M) is
    // the stub of a track or a yard the map cut short: a few metres of asphalt that end at a bank or a shore, which a
    // rider who turns into it can only fall off (world-side-roads: Räterichsboden's crest road bank, j210). A piece of road
    // under LONE_M with no road at either end is the same: Innertkirchen had 5 m of asphalt in the middle of a field. Each
    // is marked `spur`: no junction lists it, nothing draws or indexes it, and its nodes no longer count it in their
    // degree. One that leads to a path (js/world/access.js) is a drive's mouth and stays, but at the ride, where none do
    dropSpurs() {
        const rideNodes = new Set(), N = this.nodes;
        for (const e of this.edges) if (e.onRide) { rideNodes.add(e.a); rideNodes.add(e.b); }
        const ways = (this.access && this.access.paths) || [];
        const leads = node => ways.some(p => [0, p.x.length - 1].some(k => Math.hypot(p.x[k] - N.x[node], p.z[k] - N.z[node]) < WorldData.SPUR_PATH_M));
        // Whether the two edges `e` leaves at `node` meet at a corner there, as the crow flies: the stub's mouth paves its
        // outside, and without it a wedge of the corner had no road
        const corner = (e, node) => {
            if (N.degree[node] !== 3) return false;
            const ways = this.edges.filter(q => q !== e && !spurs.has(q.id) && (q.a === node || q.b === node)).map(q => {
                const far = q.a === node ? q.b : q.a, dx = N.x[far] - N.x[node], dz = N.z[far] - N.z[node], l = Math.hypot(dx, dz) || 1;
                return [dx / l, dz / l];
            });
            return ways.length === 2 && -(ways[0][0] * ways[1][0] + ways[0][1] * ways[1][1]) < WorldData.SPUR_BEND_COS;
        };
        const spurs = new Set();
        for (const e of this.edges) {
            if (e.onRide) continue;
            const ends = [e.a, e.b].filter(n => N.degree[n] === 1 && !rideNodes.has(n));
            if (!ends.length || e.length >= (ends.length === 2 ? WorldData.LONE_M : WorldData.SPUR_M)) continue;
            if (!rideNodes.has(e.a) && !rideNodes.has(e.b) && ends.some(leads)) continue;
            if (ends.length === 1 && !rideNodes.has(e.a) && !rideNodes.has(e.b) && corner(e, ends[0] === e.a ? e.b : e.a)) continue;
            e.spur = true;
            spurs.add(e.id);
            N.degree[e.a] -= 1;
            N.degree[e.b] -= 1;
        }
        if (!spurs.size) return;
        for (const j of this.junctions) {
            j.incident = j.incident.filter(i => !spurs.has(i.edgeId));
            for (const pass of j.passes || []) if (pass.barriers) pass.barriers = pass.barriers.filter(b => !spurs.has(b.edgeId));
        }
    }

    // A motorway's slip road leaves its carriageway in the map by a short connector square across to it: drawn as mapped, the
    // slip road ended in a blunt stub over the land, 7 to 12 m to the side of the road it joins (Göschenen, leg 4). The
    // connector goes, and the slip road's last SLIP_M swing over to the node on the carriageway (edgeSamples), so it
    // merges along it as it is built. Its end lies SLIP_UNDER_M under the carriageway, which is drawn over it
    static get SLIP_M() { return 90; }
    static get SLIP_UNDER_M() { return 0.05; }
    static get SLIP_KINDS() { return WorldData.slipKinds || (WorldData.slipKinds = new Set(['Autobahn', 'Autostrasse', 'Einfahrt', 'Ausfahrt', 'Raststaette'])); }
    joinSlips() {
        const N = this.nodes, kinds = WorldData.SLIP_KINDS, at = new Map(), gone = new Set();
        for (const e of this.edges) if (!e.spur) for (const n of [e.a, e.b]) (at.get(n) || at.set(n, []).get(n)).push(e);
        for (const e of this.edges) {
            if (e.cls !== 'Verbindung' || e.spur || e.onRide || e.length >= 2 * WorldData.SPUR_M) continue;
            for (const [end, node] of [[e.a, e.b], [e.b, e.a]]) {
                const slip = at.get(end).filter(q => q !== e), roads = at.get(node).filter(q => q !== e);
                if (N.degree[end] !== 2 || slip.length !== 1 || roads.length !== 2 || [...slip, ...roads].some(q => q.onRide || q.a === q.b || !kinds.has(q.cls))) continue;
                // (a piece of a few metres between the connector and the slip road itself goes with the connector)
                const pieces = [e];
                let road = slip[0], from = end;
                while (road && road.length < 3 * WorldData.SPUR_M) {
                    const far = road.a === from ? road.b : road.a, next = N.degree[far] === 2 ? at.get(far).find(q => q !== road) : null;
                    if (!next || next.onRide || !kinds.has(next.cls) || pieces.includes(next)) { road = null; break; }
                    pieces.push(road);
                    from = far;
                    road = next;
                }
                if (!road || road.a === road.b) continue;
                const key = road.a === from ? 'a' : 'b';
                (road.slips = road.slips || []).push({ key, dx: N.x[node] - N.x[from], dz: N.z[node] - N.z[from], dy: N.y[node] - N.y[from] - WorldData.SLIP_UNDER_M });
                road[key] = node;
                at.get(node).push(road);
                for (const piece of pieces) { piece.spur = true; gone.add(piece.id); for (const n of [piece.a, piece.b]) if (n !== node) N.degree[n] = 0; }
                break;
            }
        }
        if (!gone.size) return;
        for (const j of this.junctions) {
            j.incident = j.incident.filter(i => !gone.has(i.edgeId));
            for (const pass of j.passes || []) if (pass.barriers) pass.barriers = pass.barriers.filter(b => !gone.has(b.edgeId));
        }
    }

    // Where a side road only goes on as another at a node (degree 2), the two rows there lie on one line across the road, the
    // mean of the two ways: each square to its own way left a wedge open over the outside half of the road (a dark crack
    // right across the motorway's deck at km 2.0 of leg 4). Not round a corner of more than MEET_MOST. Once the
    // neighbour's samples are held
    static get MEET_MOST() { return Math.PI / 4; }
    meetEnds(edge, out) {
        const N = this.nodes, n = out.x.length;
        if (!N || !N.degree || edge.onRide || edge.spur || n < 2) return;
        if (!this.endsAt) {
            this.endsAt = new Map();
            for (const e of this.edges) if (!e.spur) for (const node of [e.a, e.b]) (this.endsAt.get(node) || this.endsAt.set(node, []).get(node)).push(e);
        }
        const point = (e, i) => {
            const k = this.chunkOf(e.first + i), chunk = this.chunks.get(k), at = e.first + i - this.manifest.chunks[k].first;
            return chunk ? [chunk.x[at], chunk.z[at]] : null;
        };
        for (const [node, i, j] of [[edge.a, 0, 1], [edge.b, n - 1, n - 2]]) {
            if (N.degree[node] !== 2) continue;
            const next = (this.endsAt.get(node) || []).find(e => e !== edge);
            if (!next || next.onRide || next.slips || next.a === next.b || next.count < 2) continue;
            const p = point(next, next.a === node ? 0 : next.count - 1), q = point(next, next.a === node ? 1 : next.count - 2);
            if (!p || !q || Math.hypot(p[0] - out.x[i], p[1] - out.z[i]) > 0.5) continue;
            // (both as the way out of the node; the mean of the one and the other turned round)
            const own = Math.atan2(out.x[j] - out.x[i], out.z[j] - out.z[i]), other = Math.atan2(p[0] - q[0], p[1] - q[1]);
            const turn = Math.atan2(Math.sin(other - own), Math.cos(other - own));
            if (Math.abs(turn) > WorldData.MEET_MOST) continue;
            out.heading[i] = own + turn / 2 + (i ? Math.PI : 0);
        }
    }

    // A slip road's samples swung over to the carriageway at the ends joinSlips moved
    static swing(edge, out) {
        const n = out.x.length, along = new Float64Array(n);
        for (let i = 1; i < n; i++) along[i] = along[i - 1] + Math.hypot(out.x[i] - out.x[i - 1], out.z[i] - out.z[i - 1]);
        const total = along[n - 1], reach = Math.min(WorldData.SLIP_M, total * (edge.slips.length > 1 ? 0.45 : 0.8));
        for (const { key, dx, dz, dy } of edge.slips) for (let i = 0; i < n; i++) {
            const t = 1 - (key === 'a' ? along[i] : total - along[i]) / reach;
            if (t <= 0) continue;
            const share = t * t * (3 - 2 * t);
            out.x[i] += dx * share;
            out.z[i] += dz * share;
            out.y[i] += dy * share;
        }
        for (let i = 0; i < n; i++) {
            const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
            out.heading[i] = Math.atan2(out.x[b] - out.x[a], out.z[b] - out.z[a]);
        }
        return out;
    }

    // The chunk indexes the ride's edges live in
    rideChunks() {
        const wanted = new Set();
        for (const use of this.ride.path) {
            const edge = this.edges[use.edgeId];
            for (let k = this.chunkOf(edge.first); k <= this.chunkOf(edge.first + edge.count - 1); k++) wanted.add(k);
        }
        return [...wanted].sort((p, q) => p - q);
    }

    // Index of the chunk holding global sample `index`
    chunkOf(index) {
        const list = this.manifest.chunks;
        let lo = 0, hi = list.length - 1;
        while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (list[mid].first <= index) lo = mid; else hi = mid - 1;
        }
        return lo;
    }

    // Chunks whose bounding box is within `radius` of (x, z)
    chunksNear(x, z, radius) {
        const out = [];
        this.manifest.chunks.forEach((c, k) => {
            const [x0, z0, x1, z1] = c.bbox;
            const dx = Math.max(x0 - x, 0, x - x1);
            const dz = Math.max(z0 - z, 0, z - z1);
            if (dx * dx + dz * dz <= radius * radius) out.push(k);
        });
        return out;
    }

    async ensureChunks(list) {
        await Promise.all(list.filter(k => !this.chunks.has(k)).map(async (k) => {
            const meta = this.manifest.chunks[k];
            const view = new DataView(await this.fetchBuffer(meta.file));
            const n = meta.count;
            const chunk = { x: new Float64Array(n), z: new Float64Array(n), y: new Float64Array(n), heading: new Float64Array(n), width: new Float32Array(n), flags: new Uint8Array(n) };
            for (let j = 0; j < n; j++) {
                const o = j * WorldData.SAMPLE_BYTES;
                chunk.x[j] = view.getInt32(o, true) / 1000;
                chunk.z[j] = view.getInt32(o + 4, true) / 1000;
                chunk.y[j] = view.getInt32(o + 8, true) / 1000;
                chunk.heading[j] = view.getInt16(o + 12, true) / 1e4;
                chunk.width[j] = view.getUint8(o + 14) / 10;
                chunk.flags[j] = view.getUint8(o + 15);
            }
            this.chunks.set(k, chunk);
            // (MAX_CHUNKS of side chunks held beside the ride's own, which are never let go: a ride of 45 km pins more
            // chunks than MAX_CHUNKS, and each side chunk loaded then went at once and was asked for again, for ever)
            this.trim(this.chunks, this.pinnedChunks().size + WorldData.MAX_CHUNKS, key => this.pinnedChunks().has(key));
        }));
    }

    pinnedChunks() {
        if (!this.pinned) this.pinned = new Set(this.rideChunks());
        return this.pinned;
    }

    // Evicts the oldest entries beyond `max`, never one `keep` names
    trim(map, max, keep) {
        for (const key of map.keys()) {
            if (map.size <= max) break;
            if (!keep(key)) { map.delete(key); this.heldCount = (this.heldCount || 0) + 1; }
        }
    }

    // The samples of one edge as {x, z, y, heading, width, flags}, or null while
    // any chunk it spans is missing. Typed arrays are copies for an edge
    // that spans chunks and views otherwise.
    edgeSamples(edgeId) {
        const edge = this.edges[edgeId];
        const out = { x: new Float64Array(edge.count), z: new Float64Array(edge.count), y: new Float64Array(edge.count), heading: new Float64Array(edge.count), width: new Float32Array(edge.count), flags: new Uint8Array(edge.count) };
        let at = 0;
        while (at < edge.count) {
            const global = edge.first + at;
            const k = this.chunkOf(global);
            const chunk = this.chunks.get(k);
            if (!chunk) return null;
            const offset = global - this.manifest.chunks[k].first;
            const take = Math.min(edge.count - at, this.manifest.chunks[k].count - offset);
            for (const key of Object.keys(out)) out[key].set(chunk[key].subarray(offset, offset + take), at);
            at += take;
        }
        if (edge.slips) WorldData.swing(edge, out);
        this.meetEnds(edge, out);
        return this.surfaces ? this.surfaces.mark(edgeId, out) : out;
    }

    tileKey(tx, tz) { return `${tx},${tz}`; }

    static tileName(v) { return v < 0 ? `m${-v}` : `${v}`; }

    // Decoded height tile {key, tx, tz, heights: Float32Array, zones: Uint8Array}, or null when not resident
    tile(key) {
        const tile = this.tiles.get(key);
        if (!tile) return null;
        this.tiles.delete(key);
        this.tiles.set(key, tile);
        return tile;
    }

    // Whether the world's data has a height tile for `key` (held or not)
    hasTile(key) {
        if (!this.tileSet) this.tileSet = new Set(this.manifest.tiles.height.map(([tx, tz]) => this.tileKey(tx, tz)));
        return this.tileSet.has(key);
    }

    async ensureTile(key) {
        if (this.tiles.has(key)) return this.tiles.get(key);
        if (!this.hasTile(key)) return null;
        const [tx, tz] = key.split(',').map(Number);
        const view = new DataView(await this.fetchBuffer(`height/h-${WorldData.tileName(tx)}_${WorldData.tileName(tz)}.bin`));
        const n = WorldData.TILE_N * WorldData.TILE_N;
        const base = view.getFloat32(0, true);
        const heights = new Float32Array(n);
        const zones = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
            heights[i] = base + view.getInt16(4 + i * 2, true) / 10;
            zones[i] = view.getUint8(4 + n * 2 + i);
        }
        const tile = { key, tx, tz, heights, zones };
        // (and changed as a part of the world asks: WorldData.reshape)
        for (const fn of this.reshapers || []) fn(tile);
        // (the data it came from, not enumerated: TerrainMesh.colours reads the tiles and covers beside it, so two tiles
        // colour the nodes they share alike)
        Object.defineProperty(tile, 'world', { value: this });
        this.tiles.set(key, tile);
        // (counts every tile or cover that came or went: TerrainMesh.colours reads its tiles beside it again only then)
        this.heldCount = (this.heldCount || 0) + 1;
        this.trim(this.tiles, WorldData.MAX_TILES, k => this.holds && this.holds(k));
        return tile;
    }

    // A change to every height tile as it is decoded, and to every tile held now (the dams make the land between a
    // lake and a dam's face lake: WorldDams.flood)
    reshape(fn) {
        (this.reshapers = this.reshapers || []).push(fn);
        // (over a copy: a change that reads a tile moves it to the end of the held list, which a live walk would meet again)
        for (const tile of [...this.tiles.values()]) fn(tile);
    }

    cover(key) { return this.covers.get(key) || null; }

    async ensureCover(key) {
        if (this.covers.has(key)) return this.covers.get(key);
        if (!this.coverSet) this.coverSet = new Set(this.manifest.tiles.cover.map(([tx, tz]) => this.tileKey(tx, tz)));
        if (!this.coverSet.has(key)) return null;
        const [tx, tz] = key.split(',').map(Number);
        const grid = new Uint8Array(await this.fetchBuffer(`cover/c-${WorldData.tileName(tx)}_${WorldData.tileName(tz)}.bin`));
        this.covers.set(key, grid);
        this.heldCount = (this.heldCount || 0) + 1;
        this.trim(this.covers, WorldData.MAX_TILES, k => this.holds && this.holds(k));
        return grid;
    }

    // The far height grid (one file, loaded once), or null before it arrives
    async ensureFar() {
        if (this.far) return this.far;
        const buffer = await this.fetchBuffer('far.bin');
        const view = new DataView(buffer);
        const nx = view.getUint16(8, true), nz = view.getUint16(10, true);
        const data = new Int16Array(nx * nz);
        for (let i = 0; i < data.length; i++) data[i] = view.getInt16(16 + i * 2, true);
        this.far = { x0: view.getInt32(0, true) / 1000, z0: view.getInt32(4, true) / 1000, nx, nz, cell: view.getUint16(12, true), data };
        return this.far;
    }

    // The far land beyond far.bin (manifest.farLevels, tools/world/farland.mjs) and the cover shares of far.bin's own
    // vertices; an empty list for data with none
    async ensureFarLand() {
        if (this.farLevels) return this.farLevels;
        const levels = this.manifest.farLevels || [];
        this.farLevels = await Promise.all(levels.map(async (entry) => {
            const buffer = await this.fetchBuffer(entry.file);
            const view = new DataView(buffer);
            const nx = view.getUint16(8, true), nz = view.getUint16(10, true);
            const heights = new Int16Array(nx * nz);
            for (let i = 0; i < heights.length; i++) heights[i] = view.getInt16(16 + i * 2, true);
            return { x0: view.getInt32(0, true) / 1000, z0: view.getInt32(4, true) / 1000, nx, nz, cell: view.getUint16(12, true), heights, shares: new Uint8Array(buffer, 16 + nx * nz * 2, nx * nz * 4) };
        }));
        this.farCover = levels.length ? new Uint8Array(await this.fetchBuffer('far/cover0.bin')) : null;
        this.farSink = levels.length ? new Uint8Array(await this.fetchBuffer('far/sink0.bin')) : null;
        return this.farLevels;
    }

    async ensureBuildings() {
        if (this.buildings) return this.buildings;
        const view = new DataView(await this.fetchBuffer('buildings.bin'));
        const list = [];
        // (a mapped building that is a cable car's station is drawn as the station: js/world/cablecars.js)
        const stations = new Set(((this.manifest && this.manifest.cableCars && this.manifest.cableCars.buildings) || []).map(([x, z]) => `${Math.round(x * 1000)},${Math.round(z * 1000)}`));
        for (let o = 0; o + WorldData.BUILDING_BYTES <= view.byteLength; o += WorldData.BUILDING_BYTES) {
            if (stations.size && stations.has(`${view.getInt32(o, true)},${view.getInt32(o + 4, true)}`)) continue;
            list.push({
                x: view.getInt32(o, true) / 1000, z: view.getInt32(o + 4, true) / 1000, w: view.getUint16(o + 8, true) / 10, d: view.getUint16(o + 10, true) / 10,
                heading: view.getInt16(o + 12, true) / 1e4, h: view.getUint8(o + 14) / 2, kind: view.getUint8(o + 15),
                // (its place in the file, which the access file names it by: the stations left out here move the list's own)
                index: o / WorldData.BUILDING_BYTES
            });
        }
        this.buildings = list;
        return list;
    }

    // Height of the far grid at (x, z), bilinear; null outside it or where it has no data
    farHeight(x, z) {
        const far = this.far;
        if (!far) return null;
        const fx = (x - far.x0) / far.cell, fz = (z - far.z0) / far.cell;
        const i = Math.floor(fx), j = Math.floor(fz);
        if (i < 0 || j < 0 || i + 1 >= far.nx || j + 1 >= far.nz) return null;
        const at = (a, b) => far.data[b * far.nx + a];
        const h00 = at(i, j), h10 = at(i + 1, j), h01 = at(i, j + 1), h11 = at(i + 1, j + 1);
        if (h00 === -32768 || h10 === -32768 || h01 === -32768 || h11 === -32768) return null;
        const u = fx - i, v = fz - j;
        return (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v;
    }
}
