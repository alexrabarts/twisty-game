// A world-look script (tools/terrain-check.mjs world-look --script tools/town-look.js): pictures of the ground in the
// towns and villages of a stage, for the town ground's before and after. Each spot is a place on the ride: the start
// and the end of the stage, and the first, middle and last of each town of the manifest (`manifest.towns`) on the
// stage. `&townAt=<s,s>` in the page's query names the spots instead. At each spot: the far and the near chase, a
// rider's eye from the verge looking along the street, and a view from 40 m over the road looking down along it
const env = game.environment, route = env.route, data = env.data;
const pictures = {}, said = { shots: [] };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/webp', 0.85); };
const lo = env.startS + 20, hi = env.endS - 20;
const asked = new URLSearchParams(location.search).get('townAt');
let spots = [];
if (asked) spots = asked.split(',').map(Number).filter(Number.isFinite).map(s => ({ s, name: `s${Math.round(s)}` }));
else {
    spots.push({ s: lo, name: 'start' }, { s: hi, name: 'end' });
    for (const t of (data.manifest && data.manifest.towns) || []) {
        const a = Math.max(lo, t.s0), b = Math.min(hi, t.s1);
        if (b - a < 20) continue;
        const tag = t.name.replace(/[^a-z0-9]+/gi, '_');
        spots.push({ s: a + 15, name: `${tag}-in` }, { s: (a + b) / 2, name: `${tag}-mid` }, { s: b - 15, name: `${tag}-out` });
    }
}
const chase = async (s, mode, name) => {
    game.setCameraView(mode);
    await placeAt(s);
    game.worldCamera.reset(game.vehicle.yawAngle);
    twistyDev.step(30, { render: false });
    twistyDev.step(1, { render: true });
    grab(name);
};
for (const spot of spots) {
    const s = Math.min(hi, Math.max(lo, spot.s));
    await chase(s, 'far', `${spot.name}-chase-far`);
    await chase(s, 'near', `${spot.name}-chase-near`);
    const p = route.sample(s, {}), q = route.sample(Math.min(hi, s + 40), {});
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
    const half = (p.width || 7) / 2;
    // From the right verge, 3 m past the carriageway's edge, looking along the street
    const ex = p.x - rx * (half + 3), ez = p.z - rz * (half + 3);
    const bearing = Math.atan2(q.x - ex, -(q.z - ez)) * 180 / Math.PI;
    await twistyDev.viewPose({ x: ex, z: ez, eyeHeight: 1.6, bearing, pitch: -6, vfov: 60 });
    grab(`${spot.name}-street`);
    // From 40 m over the road 30 m back, looking down along it
    const ax = p.x - fx * 30, az = p.z - fz * 30;
    const ay = env.ground.groundY(ax, az, null) + 40;
    const down = Math.atan2(40, 70) * 180 / Math.PI;
    await twistyDev.viewPose({ x: ax, y: ay, z: az, bearing: Math.atan2(fx, -fz) * 180 / Math.PI, pitch: -down, vfov: 60 });
    grab(`${spot.name}-above`);
    said.shots.push({ name: spot.name, s: Math.round(s), x: Math.round(p.x), z: Math.round(p.z) });
}
return { said, pictures };
