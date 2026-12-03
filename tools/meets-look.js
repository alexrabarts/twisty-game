// A world-look script (tools/terrain-check.mjs world-look --script tools/meets-look.js [--query 'meets=<places>']):
// pictures of the places where two roads meet, for the junction rounds (.agent/system/world.md, "Where two roads
// meet"). Each place is `name:x:z` (a node off the ride: free roam reaches it) or `name:x:z:s` (a ride junction at s),
// joined by `;`. A ride junction is seen from the far and the near chase camera 30 and 15 m before it; every place is
// seen from above (40 m and 16 m up) and from two sides, 22 m off and 9 m up, looking at it. The world streams round the place
// itself, as free roam streams round a rider off the ride.
// With no `meets` (or `meets=named`), the stage's named places below: the junctions the owner sent pictures of, kept
// so each round pictures them again. airolo-lookout j31 (km 5.0, node 31 at about (-118, 10 742)): the ride turns left
// at a shallow Y with side road 140, and a narrow road leaves 140 at the mouth.
const NAMED = {
    'airolo-lookout': 'j31-y:j31'
};
const params = new URLSearchParams(location.search);
const asked = params.get('meets') || 'named';
const query = asked === 'named' ? NAMED[params.get('world')] || '' : asked;
const env = game.environment, route = env.route, nodes = env.data.nodes;
// (or `name:j12`, a ride junction, `name:n415`, a node, by their ids, and `name:s5710`, the ride at s)
const places = query.split(';').filter(Boolean).map(text => {
    const [name, x, z, s] = text.split(':');
    if (z === undefined && x[0] === 'j') {
        const j = env.graph.junctions.find(j => String(j.id) === x || String(j.id) === x.slice(1));
        return { name, x: nodes.x[j.node], z: nodes.z[j.node], s: j.passes[0].sIn };
    }
    if (z === undefined && x[0] === 's') { const p = route.sample(+x.slice(1), {}); return { name, x: p.x, z: p.z, s: +x.slice(1) }; }
    if (z === undefined && x[0] === 'n') return { name, x: nodes.x[+x.slice(1)], z: nodes.z[+x.slice(1)], s: null };
    return { name, x: +x, z: +z, s: s === undefined ? null : +s };
});
const pictures = {}, said = [];
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/png'); };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
const chase = async (s, mode, name) => {
    game.setCameraView(mode);
    await placeAt(s);
    game.worldCamera.reset(game.vehicle.yawAngle);
    twistyDev.step(30, { render: false });
    twistyDev.step(1, { render: true });
    grab(name);
};
// The camera at (x, y, z) looking at (tx, ty, tz), the world streamed round the place
const look = async (place, from, to, name) => {
    twistyDev.freeze();
    const at = route.project(place.x, place.z, null);
    const s = Math.max(env.startS + 1, Math.min(env.endS - 1, at.s));
    const p = route.sample(s, {});
    const v = game.vehicle;
    v.position.set(p.x, p.y, p.z);
    v.yawAngle = p.heading;
    v.speed = 0;
    v.findNearestRoadSegment();
    game.worldRun.reset(s);
    const here = { x: place.x, y: place.y, z: place.z };
    env.update(here, s, null, Infinity);
    await env.streamer.settle(here, s);
    twistyDev.step(3, { render: true });
    env.update(here, s, null, Infinity);
    await env.streamer.settle(here, s);
    env.streamer.pump(Infinity);
    const traffic = game.traffic || {};
    [v.group, ...(traffic.cars || []).map(c => c.carGroup), ...(traffic.motorcycles || []).map(m => m.bikeGroup)].filter(Boolean).forEach(o => { o.visible = false; });
    const camera = game.camera, renderer = game.graphics.renderer, size = renderer.getSize(new THREE.Vector2());
    camera.position.set(from[0], from[1], from[2]);
    camera.up.set(0, 1, 0);
    // (straight down: the up of the picture is the way the ride runs there)
    if (Math.abs(from[0] - to[0]) < 0.01 && Math.abs(from[2] - to[2]) < 0.01) camera.up.set(place.up[0], 0, place.up[1]);
    camera.lookAt(to[0], to[1], to[2]);
    camera.fov = 55;
    camera.aspect = size.x / size.y;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    game.graphics.render(game.scene, camera);
    grab(name);
    [v.group].forEach(o => { o.visible = true; });
};
for (const place of places) {
    if (place.s !== null) {
        await chase(place.s - 30, 'far', `${place.name}-chase-far`);
        await chase(place.s - 15, 'near', `${place.name}-chase-near`);
    }
    await placeAt(Math.max(env.startS + 1, Math.min(env.endS - 1, route.project(place.x, place.z, null).s)));
    place.y = env.ground.groundY(place.x, place.z, null);
    const at = route.project(place.x, place.z, null), p = route.sample(at.s, {}), q = route.sample(at.s + 1, {});
    const len = Math.hypot(q.x - p.x, q.z - p.z) || 1, fx = (q.x - p.x) / len, fz = (q.z - p.z) / len;
    place.up = [fx, fz];
    const target = [place.x, place.y, place.z];
    await look(place, [place.x, place.y + 40, place.z], target, `${place.name}-above`);
    // (and from 16 m: the markings and the verges of the mouth)
    await look(place, [place.x, place.y + 16, place.z], target, `${place.name}-above-near`);
    await look(place, [place.x - fx * 22 + fz * 6, place.y + 9, place.z - fz * 22 - fx * 6], target, `${place.name}-side-a`);
    // (and close: from the ride 12 m before the place, 3 m up, as a rider sees it)
    if (place.s !== null) { const c = route.sample(place.s - 12, {}); await look(place, [c.x, c.y + 3, c.z], target, `${place.name}-close`); }
    await look(place, [place.x + fx * 22 - fz * 6, place.y + 9, place.z + fz * 22 + fx * 6], target, `${place.name}-side-b`);
    said.push({ name: place.name, x: place.x, z: place.z, y: Math.round(place.y * 100) / 100, s: Math.round(at.s), offRide: Math.round(at.distance) });
}
return { places: said, pictures };
