// Usage: node tools/world/debug/bridge-styles.mjs [stage,...]
// Every deck streamed on the stages (the ride's own bridges and the side roads' decks), each once: its style
// (StructureStyles.overpass), its look, its length and how many piers stand under it. The ride's viaducts (arched
// stone, RoadMesh.viaduct) are counted apart. Prints one line a deck and a count by world and kind
import { loadStage, settleAt } from './load.mjs';

const stages = (process.argv[2] || 'tremola').split(',');
const W = 800;
const total = new Map();
for (const stage of stages) {
    const { game, env } = await loadStage(stage);
    const { RoadMesh } = game;
    const decks = new Map(), viaducts = new Set();
    let kind = 'side', rideAt = null;
    const bridge = RoadMesh.bridge;
    RoadMesh.bridge = function (rows, from, to, ...rest) {
        kind = 'ride';
        // (the whole run of bridge rows on the ride this piece is part of, from the route's own rows)
        const pts = env.route.points, deck = i => pts[i] && (pts[i].bits & 2) && !pts[i].viaduct;
        let a = rows[from].i, b = rows[to].i;
        while (deck(a - 1)) a--;
        while (deck(b + 1)) b++;
        rideAt = { s0: rows[from].s, s1: rows[to].s, run: { s0: pts[a].s, s1: pts[b].s } };
        try { return bridge.call(this, rows, from, to, ...rest); } finally { kind = 'side'; rideAt = null; }
    };
    const viaduct = RoadMesh.viaduct;
    RoadMesh.viaduct = function (rows, from, ...rest) {
        let a = rows[from].i;
        while (env.route.points[a - 1] && env.route.points[a - 1].viaduct === rows[from].viaduct) a--;
        viaducts.add(a);
        return viaduct.call(this, rows, from, ...rest);
    };
    // (each pier counted for the run whose style object it was built with: StructureBuild.pier gets the run's style)
    const built = new Map();
    const pier = game.StructureBuild.pier;
    game.StructureBuild.pier = function (out, p, style, ...rest) {
        built.set(style, (built.get(style) || 0) + 1);
        return pier.call(this, out, p, style, ...rest);
    };
    // (every deck segment drawn stone-faced: where it is, to check none stands on piers)
    const stoneDrawn = new Set();
    const deckOf = game.StructureBuild.deck;
    game.StructureBuild.deck = function (out, la, lb, ra, rb, style, ...rest) {
        if (style.name === 'stone') stoneDrawn.add(kind === 'ride' ? `ride ${Math.round(rideAt.run.s0)}` : `side near ${Math.round(la[0] / 50) * 50},${Math.round(la[2] / 50) * 50}`);
        return deckOf.call(this, out, la, lb, ra, rb, style, ...rest);
    };
    const place = RoadMesh.placePiers;
    RoadMesh.placePiers = function (out, runs, opts = {}) {
        built.clear();
        const piers = place.call(this, out, runs, opts);
        for (const [r, pts] of runs.entries()) {
            if (pts.length < 2) continue;
            const style = (opts.styles || [])[r];
            const length = pts[pts.length - 1].d;
            const own = style ? built.get(style) || 0 : 0;
            const key = kind === 'ride' ? `ride ${Math.round((rideAt.run ? rideAt.run.s0 : rideAt.s0))}` : `side ${Math.round(pts[0].p[0] / 4)},${Math.round(pts[0].p[2] / 4)}`;
            const was = decks.get(key);
            const deck = { kind, style: style ? style.name : '?', look: style ? style.look : '?', length: Math.round(kind === 'ride' && rideAt.run ? rideAt.run.s1 - rideAt.run.s0 : length), piers: own, s: kind === 'ride' ? Math.round(rideAt.s0) : null };
            if (!was) decks.set(key, deck);
            // (a later call's style is the one drawn: the first may be the scrap list's, placed only to ask whether a pier
            // stands, RoadMesh.bridge; a style that differs between two drawn pieces is reported as mixed)
            else { was.piers = Math.max(was.piers, deck.piers); if (was.style !== deck.style && !(was.style === 'stone' && deck.style === 'beam')) was.mixed = `${was.style}/${deck.style}`; was.style = deck.style; }
        }
        return piers;
    };
    for (let s = env.startS; s < env.endS; s += W) await settleAt(env, s + W / 2);
    const world = env.data && env.data.manifest && env.data.manifest.name ? env.data.manifest.name : stage;
    for (const [key, d] of [...decks].sort()) {
        console.log(`${stage}\t${key}\t${d.style}${d.mixed ? ` (mixed ${d.mixed})` : ''}\tlen ${d.length}\tpiers ${d.piers}${d.s !== null ? `\ts ${d.s}` : ''}`);
        const k = `${world} ${d.kind} ${d.style}${d.piers ? '' : ' nopier'}`;
        total.set(k, (total.get(k) || 0) + 1);
    }
    console.log(`${stage}\tviaducts ${viaducts.size}`);
    console.log(`${stage}\tstone drawn at ${[...stoneDrawn].join('; ')}`);
}
for (const [k, n] of [...total].sort()) console.log(`count\t${k}\t${n}`);
