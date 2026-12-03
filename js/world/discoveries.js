// Discoveries in free roam: the things a rider can find off the timed line, counted on the HUD (`Discoveries 3/24`)
// and kept between rides in this browser (localStorage, per world). Each is found once, the first time the bike comes
// within reach of it:
//   - every open stopping place (WorldPlaces): where a rider stands in it, within placeM
//   - every side road (WorldGraph.sideStubs): the point sideAlongM down it from its junction (its end when shorter),
//     within sideM. A side road's rows stream with its chunk, so its point is found once they are in
//   - the summit: the stage's end, within summitM
//   - a hidden place of the stage (HIDDEN): not in the count or the HUD's total, so nothing tells a rider it is there;
//     found once, with its own note
// A find is kept by where it is (placeKey, sideKey), never by the import's numbering: a re-import renumbers the places
// (a layby split in two shifts every place after it) and the edges (a dropped edge shifts every edge after it), so a
// find kept as `place:p4` would name another place. A saved key matches the item nearest it (matchM; a side road also
// by its bearing from its junction, bearingDeg), and a key saved in the old form is read through LEGACY.
class WorldDiscoveries {
    static get RULE() {
        return Object.freeze({ placeM: 25, sideAlongM: 150, sideM: 30, summitM: 40, everyS: 0.25, matchM: 25, bearingDeg: 30 });
    }

    // By stage: the old-form keys (`place:p<n>`, `side:<edgeId>`, the import's numbering of the data shipped before
    // stable keys) that the re-import of 2026-11-29 renumbered, to the import id that place or side road has now. An old
    // key not listed names the item with that import id
    static get LEGACY() {
        return Object.freeze({});
    }

    static placeKey(at) { return `place@${Math.round(at.x)},${Math.round(at.z)}`; }

    // A side road by its junction node and the bearing (degrees) from there to its edge's other node
    static sideKey(x, z, bearing) { return `side@${Math.round(x)},${Math.round(z)},${Math.round(bearing)}`; }

    // By stage: the hidden places, each where it is found (metres from the import's origin) and within how far
    static get HIDDEN() {
        return Object.freeze({
            // Leg 3: the old fortifications at the top of the track from the gorge's gallery (.agent/system/world.md,
            // "The track to the forts")
            'andermatt-goeschenen': Object.freeze([
                Object.freeze({ id: 'hidden:forts', x: -402, z: -1543, reach: 45, name: 'The old forts', note: 'You found the old forts on the hill. Not on any map.' })
            ])
        });
    }

    static get KEY() { return 'twistyDiscoveries'; }

    // `store` is localStorage or a stand-in; a store that throws (a private window) keeps the finds for this ride only
    constructor(environment, store = null) {
        const R = WorldDiscoveries.RULE, route = environment.route;
        this.env = environment;
        this.store = store;
        this.key = `${WorldDiscoveries.KEY}:${(environment.config && environment.config.id) || 'world'}`;
        this.items = [];
        const words = { layby: 'Lay-by', viewpoint: 'Viewpoint', carpark: 'Car park' };
        for (const place of (environment.places && environment.places.list) || []) {
            const at = environment.places.stopAt(place, 0, null, {});
            this.items.push({ id: WorldDiscoveries.placeKey(at), ref: `place:${place.id}`, name: `${words[place.kind] || 'Stopping place'}, km ${(at.s / 1000).toFixed(1)}`, x: at.x, z: at.z, reach: R.placeM, at: { x: at.x, z: at.z } });
        }
        const graph = environment.graph;
        if (graph && graph.sideStubs) {
            for (const [edgeId, node] of graph.sideStubs()) {
                const junction = graph.junctions.find(j => j.node === node);
                const s = junction && junction.passes && junction.passes.length ? junction.passes[0].sIn : null;
                const edge = graph.edges[edgeId], nodes = graph.nodes;
                const far = edge.a === node ? edge.b : edge.a;
                const at = { x: nodes.x[node], z: nodes.z[node] };
                const bearing = Math.atan2(nodes.x[far] - at.x, nodes.z[far] - at.z) * 180 / Math.PI;
                this.items.push({ id: WorldDiscoveries.sideKey(at.x, at.z, bearing), ref: `side:${edgeId}`, name: Number.isFinite(s) ? `Side road, km ${(s / 1000).toFixed(1)}` : 'Side road', edgeId, node, x: null, z: null, reach: R.sideM, at, bearing });
            }
        }
        const top = route.sample(environment.endS, {});
        this.items.push({ id: 'summit', name: 'The summit', x: top.x, z: top.z, reach: R.summitM });
        for (const place of WorldDiscoveries.HIDDEN[(environment.config && environment.config.id) || ''] || []) this.items.push({ ...place, hidden: true });
        this.found = new Set();
        try {
            const saved = this.store ? JSON.parse(this.store.getItem(this.key) || '[]') : [];
            for (const key of saved) {
                const item = this.match(key, (environment.config && environment.config.id) || '');
                if (item) this.found.add(item.id);
            }
            // (kept again in the stable form, so an old key is read through LEGACY once)
            if (saved.some(key => !this.found.has(key))) this.save();
        } catch (error) {
            console.warn('Discoveries: the saved finds could not be read', error);
        }
        this.clock = 0;
    }

    // The item a saved key names, or null: the same key, else the nearest place or side road to where it is, else an
    // old-form key through LEGACY
    match(key, stage) {
        const R = WorldDiscoveries.RULE;
        const exact = this.items.find(item => item.id === key);
        if (exact) return exact;
        const place = /^place@(-?\d+),(-?\d+)$/.exec(key), side = /^side@(-?\d+),(-?\d+),(-?\d+)$/.exec(key);
        let best = null, bestD = Infinity;
        if (place || side) {
            const x = Number((place || side)[1]), z = Number((place || side)[2]);
            for (const item of this.items) {
                if (!item.at || !item.id.startsWith(place ? 'place@' : 'side@')) continue;
                const d = Math.hypot(item.at.x - x, item.at.z - z);
                if (d > R.matchM) continue;
                if (side) {
                    const turn = Math.abs(((item.bearing - Number(side[3])) % 360 + 540) % 360 - 180);
                    if (turn > R.bearingDeg) continue;
                }
                if (d < bestD) { best = item; bestD = d; }
            }
            return best;
        }
        if (/^(place:p|side:)\d+$/.test(key)) {
            const ref = (WorldDiscoveries.LEGACY[stage] || {})[key] || key;
            return this.items.find(item => item.ref === ref) || null;
        }
        return null;
    }

    // (a hidden place is in neither)
    get total() { return this.items.filter(item => !item.hidden).length; }
    get count() { return this.items.filter(item => !item.hidden && this.found.has(item.id)).length; }

    // Where a side road's point is: sideAlongM down its chain, or its end; null until its rows are in
    resolve(item) {
        const chain = this.env.graph.chainFrom(item.edgeId, item.node, WorldDiscoveries.RULE.sideAlongM);
        if (!chain || !chain.rows || !chain.rows.length) return false;
        const last = chain.rows[chain.rows.length - 1];
        item.x = last.x;
        item.z = last.z;
        return true;
    }

    // The bike at (x, z) after dt: the item found this step, or null (one at a time, every everyS)
    step(x, z, dt) {
        this.clock -= dt;
        if (this.clock > 0) return null;
        this.clock = WorldDiscoveries.RULE.everyS;
        for (const item of this.items) {
            if (this.found.has(item.id)) continue;
            if (item.x === null && !this.resolve(item)) continue;
            if (Math.hypot(item.x - x, item.z - z) > item.reach) continue;
            this.found.add(item.id);
            this.save();
            return item;
        }
        return null;
    }

    save() {
        if (!this.store) return;
        try {
            this.store.setItem(this.key, JSON.stringify([...this.found]));
        } catch (error) {
            console.warn('Discoveries: the finds could not be saved', error);
        }
    }

    // The HUD's line (British English)
    text() {
        return `Discoveries ${this.count}/${this.total}`;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { WorldDiscoveries };
