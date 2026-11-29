// A world-look script (tools/terrain-check.mjs world-look --script tools/road-signs-look.js): pictures of the road
// signs (js/world/roadsigns.js) for the critic rounds. For each kind asked for, the first sign of the stage's own way
// that has a place: from the chase camera riding up to it (far and near), and from the road in front of its face at a
// rider's eye. `window.signsLook` may set {kinds: ['curve', 'town', 'giveway', 'tunnel', 'pass', 'limit', 'mounted']}; 'mounted' is the
// first sign of any kind mounted on a bridge's parapet or a wall's coping
const opts = window.signsLook || {};
const env = game.environment, route = env.route, signs = env.roadSigns;
const pictures = {}, said = { counts: signs ? signs.counts() : null, shots: [] };
if (!signs) return { said: { error: 'no road signs in this world' } };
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
const kinds = opts.kinds || ['curve', 'town', 'giveway', 'tunnel', 'pass', 'limit', 'mounted'];
const from = env.startS + 80, to = env.endS - 40;
for (const kind of kinds) {
    // The signs of the stage's own way first (the chase camera looks along it), a hairpin's warning for a curve
    const mounted = kind === 'mounted';
    const list = signs.signs.filter(q => (mounted ? q.kind !== 'giveway' : q.kind === kind) && (kind === 'giveway' || (q.s > from + 40 && q.s < to)))
        .sort((a, b) => (b.dir === 1) - (a.dir === 1) || (kind === 'curve' ? (b.warns && b.warns.hairpin) - (a.warns && a.warns.hairpin) : 0) || (a.s || 0) - (b.s || 0));
    let shot = null;
    for (const q of list.slice(0, mounted ? 60 : 12)) {
        const at = q.kind === 'giveway' ? route.project(q.near.x, q.near.z, null).s : q.s;
        if (!(at > from && at < to)) continue;
        // (a mounted sign already read stands where it was read)
        if (mounted && q.place !== undefined) { if (q.place && q.place.mount) { shot = q; break; } continue; }
        await placeAt(Math.max(from, at - 40 * (q.dir || 1)));
        if (signs.resolve(q) && (!mounted || q.place.mount)) { shot = q; break; }
    }
    if (!shot) { said.shots.push({ kind, none: true }); continue; }
    const p = shot.place;
    const name = `${kind}-${shot.face.replace(/[^a-z0-9-]+/gi, '_')}${shot.place.mount ? `-on-${shot.place.mount}` : ''}`;
    if (shot.kind !== 'giveway' && shot.dir === 1) {
        await chase(p.s - 38, 'far', `${name}-chase-far`);
        await chase(p.s - 22, 'near', `${name}-chase-near`);
    } else if (shot.kind === 'giveway') {
        await chase(Math.max(from, route.project(p.x, p.z, null).s - 45), 'far', `${name}-chase-far`);
    }
    // From in front of its face, 14 m off, toward the road, at a rider's eye
    const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
    const x = p.x + fx * 14 - rx * 2.5, z = p.z + fz * 14 - rz * 2.5;
    const ground = env.ground.groundY(x, z, null);
    const top = p.y + 1.5 + 0.4;
    const bearing = Math.atan2(p.x - x, -(p.z - z)) * 180 / Math.PI;
    const pitch = Math.atan2(top - (ground + 1.5), Math.hypot(p.x - x, p.z - z)) * 180 / Math.PI;
    await twistyDev.viewPose({ x, z, eyeHeight: 1.5, bearing, pitch, vfov: 40 });
    grab(`${name}-face`);
    said.shots.push({ kind, face: shot.face, dir: shot.dir, s: shot.place.s === null ? null : Math.round(shot.place.s), x: Math.round(p.x), z: Math.round(p.z) });
}
said.triangles = signs.triangles;
return { said, pictures };
