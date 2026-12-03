// A world-look script (tools/terrain-check.mjs world-look --script <file>): pictures of the ways to the buildings
// (js/world/access.js) for the critic rounds, the same views with and without the folder's access file. The caller
// puts `const SPOTS = [...]` in front of this body: each {name, s, x, z, y, views: [{name, dx, dz, eye, vfov}]}, the
// ride's s that streams the land round it, the place looked at and each camera's offset from it and height over it.
// Without SPOTS it looks at the first path's middle
const env = game.environment;
const pictures = {}, said = { access: !!env.access, shots: [] };
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/png'); };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
let spots = typeof SPOTS !== 'undefined' ? SPOTS : null;
if (!spots && env.access) {
    const p = env.access.access.paths[0], k = Math.floor(p.n / 2);
    spots = [{ name: 'first', s: env.route.project(p.x[k], p.z[k], null).s, x: p.x[k], z: p.z[k], y: p.y[k], views: [{ name: 'over', dx: 30, dz: 30, eye: 20 }] }];
}
for (const sp of spots || []) {
    await placeAt(sp.s);
    if (env.access) env.access.settle({ x: sp.x, z: sp.z });
    for (const v of sp.views) {
        const x = sp.x + v.dx, z = sp.z + v.dz;
        // (the camera's height from the place looked at: the ground under a camera off the land's tiles reads wrong)
        const y = sp.y + v.eye;
        const bearing = Math.atan2(sp.x - x, -(sp.z - z)) * 180 / Math.PI;
        const pitch = Math.atan2(sp.y - y, Math.hypot(sp.x - x, sp.z - z)) * 180 / Math.PI;
        await twistyDev.viewPose({ x, y, z, bearing, pitch, vfov: v.vfov || 50 });
        grab(`${sp.name}-${v.name}`);
        // (and with the ways' banks and faces hidden: what stays is the land's or the ribbon's)
        if (env.access && (env.access.bankMesh || env.access.wallMesh)) {
            for (const m of [env.access.bankMesh, env.access.wallMesh]) if (m) m.visible = false;
            game.graphics.renderer.render(game.scene, game.camera);
            grab(`${sp.name}-${v.name}-bare`);
            for (const m of [env.access.bankMesh, env.access.wallMesh]) if (m) m.visible = true;
        }
        said.shots.push({ spot: sp.name, view: v.name, x: Math.round(x), z: Math.round(z) });
    }
}
said.triangles = env.access ? env.access.triangles : 0;
return { said, pictures };
