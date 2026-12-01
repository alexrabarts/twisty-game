// A world-look script (tools/terrain-check.mjs world-look --script tools/house-doors-look.js): pictures of the doors of
// the houses' cellar storeys (Scenery.doorOf, .agent/system/world-data.md "A cellar door on a tall plinth") for the
// critic rounds. It rides the stage every `step` metres, gathers the doors the window draws, and takes `count` of them
// (a garage door, one with a window, the rest the doors nearest the ride), each from in front of its face at a person's
// eye (`near`, 9 m out) and from further off (`wide`, 26 m out), with what it found; and `flights` front doors' steps
// (Scenery.stepsOf: a long one with rails, one along the wall, the rest nearest the ride), from beside them.
// `window.doorsLook` may set {count, flights, step, from, to}
const opts = window.doorsLook || {};
const env = game.environment, route = env.route;
const pictures = {}, said = { doors: [], shots: [] };
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/png'); };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
// (the top graphics level, held, so every house near is drawn whole)
if (game.quality && game.quality.fix) game.quality.fix(Quality.LEVELS.length - 1);
// A camera place out from a face that is clear of every house's walls and steps: `out` metres out, `side` along, the
// first of a few tries that is open
const clearPlace = (cx, cz, nx, nz, out, side) => {
    for (const [o, sd] of [[out, side], [out, -side], [out * 0.7, side], [out * 0.7, -side], [out * 1.3, 0], [out * 0.5, 0]]) {
        const x = cx + nx * o - nz * sd, z = cz + nz * o + nx * sd;
        if (!env.scenery.houseAt(x, z, 0.8)) return [x, z];
    }
    return [cx + nx * out, cz + nz * out];
};
const count = opts.count || 5, step = opts.step || 150;
const from = opts.from ?? env.startS + 40, to = opts.to ?? env.endS - 40;
const found = new Map(), flights = new Map();
// A close look: the window's room raised for the pictures alone (Game.budgetWindow held off), so the houses round the
// door are drawn whole and not at their far level as a village's houses past the nearest few are in a ride; then frames
// run so what came in has faded in whole (Scenery.FADE_S)
const budget = game.budgetWindow;
const closeUp = async (s) => {
    game.budgetWindow = () => {};
    env.scenery.setWindowRoom(2000000);
    const p = route.sample(s, {});
    env.update(p, s, null, Infinity);
    await env.streamer.settle(p, s);
    twistyDev.step(60, { render: true });
};
for (let s = from; s <= to; s += step) {
    await placeAt(s);
    const footing = env.scenery.houseGroup.children.find(m => m.name === 'houses:footing');
    for (const st of (footing && footing.userData.steps) || []) {
        const key = `${Math.round(st.front.x)},${Math.round(st.front.z)}`;
        if (flights.has(key)) continue;
        const at = route.project(st.front.x, st.front.z, null);
        flights.set(key, { st, s: at.s, off: Math.abs(at.lateral ?? 0) });
    }
    for (const d of (footing && footing.userData.doors) || []) {
        const key = `${Math.round(d.rect.x)},${Math.round(d.rect.z)}`;
        if (found.has(key)) continue;
        const f = Scenery.faces(d.rect)[d.face];
        const x = f.cx + f.ux * d.u, z = f.cz + f.uz * d.u;
        const at = route.project(x, z, null);
        found.set(key, { d, f, x, z, s: at.s, off: Math.abs(at.lateral ?? 0) });
    }
}
const all = [...found.values()];
said.counts = { cellar: all.filter(e => e.d.kind === 'cellar').length, garage: all.filter(e => e.d.kind === 'garage').length, window: all.filter(e => e.d.window).length };
// A garage door, a door with a window, then the nearest the ride, each once
const chosen = [];
const take = e => { if (e && !chosen.includes(e) && chosen.length < count) chosen.push(e); };
const byNear = all.slice().sort((a, b) => a.off - b.off);
take(byNear.find(e => e.d.kind === 'garage'));
take(byNear.find(e => e.d.window));
take(byNear.find(e => e.d.kind === 'garage' && e.d.style !== (chosen[0] && chosen[0].d.style)));
for (const e of byNear) take(e);
let n = 0;
for (const e of chosen) {
    const { d, f } = e;
    n++;
    const mid = d.sill + d.height / 2;
    await placeAt(e.s);
    await closeUp(e.s);
    for (const [view, out, side, vfov] of [['near', 9, 2.5, 50], ['wide', 26, 7, 45]]) {
        const [x, z] = clearPlace(e.x, e.z, f.nx, f.nz, out, side);
        const ground = env.ground.tileHeight(x, z);
        const eye = (ground === null ? d.sill : Math.max(ground, d.sill - 1)) + 1.6;
        const bearing = Math.atan2(e.x - x, -(e.z - z)) * 180 / Math.PI;
        const pitch = Math.atan2(mid + (view === 'wide' ? 2.5 : 0.6) - eye, Math.hypot(e.x - x, e.z - z)) * 180 / Math.PI;
        await twistyDev.viewPose({ x, y: eye, z, bearing, pitch, vfov });
        grab(`door${n}-${d.kind}-${view}`);
    }
    said.shots.push({ n, kind: d.kind, style: d.style, window: !!d.window, width: +d.width.toFixed(2), height: +d.height.toFixed(2), plinth: +(d.floor - d.sill).toFixed(2), s: Math.round(e.s), off: Math.round(e.off), x: Math.round(e.x), z: Math.round(e.z), level: d.level });
}
said.doors = all.length;
game.budgetWindow = budget;
// The steps: from out beside the flight, looking back at the door
const runs = [...flights.values()].sort((a, b) => a.off - b.off);
said.flights = { count: runs.length, out: runs.filter(e => e.st.way === 'out').length, wall: runs.filter(e => e.st.way !== 'out').length, rails: runs.filter(e => e.st.rail).length };
const picks = [];
const add = e => { if (e && !picks.includes(e) && picks.length < (opts.flights || 3)) picks.push(e); };
add(runs.find(e => e.st.rail && e.st.way === 'out'));
add(runs.find(e => e.st.way !== 'out'));
for (const e of runs) add(e);
let m = 0;
for (const e of picks) {
    const { st } = e, f = st.front, [nx, nz] = f.facing;
    m++;
    const length = st.n * st.run;
    // (the middle of the landing and flight, seen from out and to one side)
    const mx = (f.x + st.flightFrame.origin[0] + st.flightFrame.t[0] * length / 2) / 2, mz = (f.z + st.flightFrame.origin[1] + st.flightFrame.t[1] * length / 2) / 2;
    await placeAt(e.s);
    await closeUp(e.s);
    const [x, z] = clearPlace(mx, mz, nx, nz, 8, 4);
    const ground = env.ground.tileHeight(x, z);
    const eye = (ground === null ? f.y : ground) + 1.6;
    const bearing = Math.atan2(mx - x, -(mz - z)) * 180 / Math.PI;
    const pitch = Math.atan2(f.y + 0.6 - eye, Math.hypot(mx - x, mz - z)) * 180 / Math.PI;
    await twistyDev.viewPose({ x, y: eye, z, bearing, pitch, vfov: 50 });
    grab(`steps${m}-${st.way}-${st.n}`);
    said.shots.push({ steps: m, way: st.way, n: st.n, rise: +st.rise.toFixed(3), rail: st.rail, s: Math.round(e.s), off: Math.round(e.off), x: Math.round(f.x), z: Math.round(f.z) });
}
return { said, pictures };
