// A roadworks site's entry in a world ride, for world-look: the light at its stop line, the entry boards past it and
// the verge pieces before a wall, from the far and the near chase and from a rider's eye; then the markers and a
// road sign knocked over (Roadworks.knock, RoadSigns.knock). `window.entryLook` may set {s} (the site nearest it, by
// its entry; by default the site at s 4 290 of airolo-lookout, whose open side stands before a wall with a railing). The pictures go into --out:
//   node tools/terrain-check.mjs world-look --world airolo-lookout --gpu --script tools/roadworks-entry-look.js --out <dir>
const opts = window.entryLook || { s: 4290 };
const env = game.environment, v = game.vehicle, works = env.roadworks, route = env.route;
const sites = (works && works.closed) || [];
if (!sites.length) return { error: 'no closed roadworks site on this ride' };
const site = opts.s === undefined ? sites[0] : sites.slice().sort((a, b) => Math.abs(a.s0 - opts.s) - Math.abs(b.s0 - opts.s))[0];
const pictures = {};
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.renderer.domElement)) el.style.visibility = 'hidden'; });
const settle = async (s, mode) => {
    game.worldLinger = false;
    game.setCameraView(mode);
    await placeAt(s);
    game.worldCamera.reset(v.yawAngle);
    twistyDev.autopilot({ speed: 0 });
    for (let i = 0; i < 60; i++) twistyDev.step(1);
    env.streamer.pump(Infinity);
    twistyDev.step(1, { render: true });
};
const snap = (name) => {
    game.graphics.render(game.scene, game.camera);
    pictures[name] = game.renderer.domElement.toDataURL('image/png');
};
// A camera of the probe's own: at (s, lateral, height over the road) looking at (s, lateral, height)
const point = (s, lat, up) => {
    const p = route.sample(s, {});
    return new THREE.Vector3(p.x + lat * Math.cos(p.heading), p.y + up, p.z - lat * Math.sin(p.heading));
};
const look = (name, eye, target, fov = 50) => {
    const cam = game.camera, keep = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov };
    cam.position.copy(point(...eye));
    cam.fov = fov;
    cam.updateProjectionMatrix();
    cam.lookAt(point(...target));
    cam.updateMatrixWorld();
    snap(name);
    cam.position.copy(keep.p);
    cam.quaternion.copy(keep.q);
    cam.fov = keep.fov;
    cam.updateProjectionMatrix();
};
const line = site.stopIn, half = route.sample(line, {}).width / 2;
await settle(line - 32, 'far');
snap('approach-far');
await settle(line - 14, 'near');
snap('approach-near');
// From the rider's eye in the lane, 15 m before the line; and from over the open lane toward each verge's boards
await settle(line + 80, 'near');
look('eye', [line - 15, -half / 2, 1.4], [line + 2, 0, 1.4], 55);
const gate = line + (Roadworks.GATE_AFTER_M || 0);
look('verge-open', [gate - 6, -site.open * 0.5, 1.7], [gate, site.open * (half + 0.6), 1.0], 50);
look('verge-closed', [gate - 6, site.open * 0.5, 1.7], [gate, -site.open * (half + 0.6), 1.0], 50);
const said = { site: site.id, s0: +site.s0.toFixed(1), stopIn: +line.toFixed(1), side: site.side, open: site.open, pieces: site.elements.filter(e => e.verge).map(e => ({ kind: e.kind, s: +e.s.toFixed(1), lat: +e.lat.toFixed(2), hidden: !!e.hidden })) };
// Knocked over (this code only): the first beacons of the taper, a cone, and the entry boards, toward the way of the
// road; then a road sign near the site
if (works.knock) {
    const first = site.elements.filter(e => e.kind === 'beacon').sort((a, b) => a.s - b.s).slice(0, 3);
    const boards = site.elements.filter(e => (e.kind === 'gate' || e.kind === 'gate1') && !e.hidden && Math.abs(e.s - gate) < 0.1);
    for (const e of [...first, ...boards]) works.knock(e, { yawAngle: e.heading + (e.kind === 'beacon' ? 0.4 : 0) });
    for (let i = 0; i < 120; i++) works.update(null, 1 / 60);
    works.place(v.position.x, v.position.z);
    look('knocked', [gate - 9, -site.open * 0.4, 2.2], [gate + 6, 0, 0.3], 55);
    const signs = env.roadSigns;
    if (signs && signs.knock) {
        const q = signs.signs.filter(o => o.place && !o.place.mount && o.kind !== 'giveway').sort((a, b) => Math.abs(a.place.s - site.s0) - Math.abs(b.place.s - site.s0))[0];
        if (q) {
            await settle(q.place.s - 20 * q.dir, 'near');
            signs.update({ x: q.place.x, z: q.place.z }, true);
            look('sign-standing', [q.place.s - 10 * q.dir, 0, 1.6], [q.place.s, Math.sign(route.project(q.place.x, q.place.z, null).lateral) * (half + 1), 1.2], 55);
            signs.knock(q, route.sample(q.place.s, {}).heading + (q.dir < 0 ? Math.PI : 0));
            for (let i = 0; i < 120; i++) signs.ride(null, 1 / 60);
            look('sign-knocked', [q.place.s - 10 * q.dir, 0, 1.6], [q.place.s, Math.sign(route.project(q.place.x, q.place.z, null).lateral) * (half + 1), 0.4], 55);
            said.sign = { key: q.key, s: +q.place.s.toFixed(1), rest: +q.knock.rest.toFixed(2) };
        }
    }
    said.knocked = [...first, ...boards].map(e => ({ kind: e.kind, rest: +e.knock.rest.toFixed(2) }));
}
return { pictures, said };
