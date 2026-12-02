// A world-look script (tools/terrain-check.mjs world-look --script tools/bridge-look.js): pictures of the ride's
// bridges for the bridge rounds. Each bridge named in BRIDGES for the stage (ride metres of its middle, and the side
// of the road to stand on: 1 right, -1 left) from the chase camera riding up to it, high, as a rider sees the deck
// ahead; from the land beside it, 40 m off its middle, at eye height; and from close under its edge, looking up at the
// fascia and a pier. `window.bridgeLook` may set {at: [[s, side], ...]}
const BRIDGES = {
    // (km 5.5: the curved deck on tall piers of the owner's picture; km 7.2 and 7.4: two more decks on piers)
    'airolo-lookout': [[5530, 1], [7160, 1], [7420, -1], [5080, 1]],
    // (arched viaducts in the Schoellenen)
    'andermatt-goeschenen': []
};
const opts = window.bridgeLook || {};
const env = game.environment, route = env.route;
const id = env.stage ? env.stage.id : 'tremola';
const pictures = {}, said = { stage: id, bridges: [] };
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/png'); };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
const look = async (from, at, vfov, name) => {
    const bearing = Math.atan2(at[0] - from[0], -(at[2] - from[2])) * 180 / Math.PI;
    const pitch = Math.atan2(at[1] - from[1], Math.hypot(at[0] - from[0], at[2] - from[2])) * 180 / Math.PI;
    await twistyDev.viewPose({ x: from[0], y: from[1], z: from[2], bearing, pitch, vfov });
    grab(name);
};
for (let [s, side] of opts.at || BRIDGES[id] || []) {
    const mid = route.sample(s, {});
    const back = route.sample(Math.max(5, s - 50), {});
    // (the chase view: 50 m back on the road, 5 m over it, looking at the deck's middle)
    await look([back.x, back.y + 5, back.z], [mid.x, mid.y, mid.z], 55, `bridge-${id}-${s}-ride`);
    // (from the land 40 m off the middle, square to the road, on the side named or, where the land there stands over
    // the deck, the other, at eye height over the ground there)
    const rx = Math.cos(mid.heading), rz = -Math.sin(mid.heading);
    const groundOff = k => env.ground.groundY(mid.x + rx * k * 40, mid.z + rz * k * 40, null);
    if (!(groundOff(side) < mid.y - 2) && groundOff(-side) < mid.y - 2) side = -side;
    const ox = mid.x + rx * side * 40, oz = mid.z + rz * side * 40;
    const gy = env.ground.groundY(ox, oz, null);
    const eye = Number.isFinite(gy) ? gy + 1.7 : mid.y - 6;
    await look([ox, eye, oz], [mid.x, (mid.y + eye) / 2, mid.z], 55, `bridge-${id}-${s}-side`);
    // (close: 14 m off the edge and 12 m along, 2 m over the ground, up at the fascia and the pier under it)
    const ahead = route.sample(s + 12, {});
    const cx = ahead.x + rx * side * 14, cz = ahead.z + rz * side * 14;
    const cy = env.ground.groundY(cx, cz, null);
    await look([cx, (Number.isFinite(cy) ? cy : mid.y - 8) + 2, cz], [mid.x, mid.y - 2, mid.z], 60, `bridge-${id}-${s}-close`);
    said.bridges.push({ s, side, deckY: Math.round(mid.y), groundSide: Number.isFinite(gy) ? Math.round(gy) : null });
}
return { pictures, ...said };
