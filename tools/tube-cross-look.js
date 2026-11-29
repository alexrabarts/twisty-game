// A world-look script (tools/terrain-check.mjs world-look --world andermatt-goeschenen --gpu --script
// tools/tube-cross-look.js --out <dir>): pictures of the footpath's underpass under the ride's hairpin at leg 3 s 2 990
// (side road 718 then, a 19 m tube in one segment), where the tube stood 6.5 m high through the hairpin over it. The
// importer leaves that tube out since (a tube kept alone, tools/world/graph.mjs looseKept). From the free-fly place the
// owner saw it from, from above the hairpin, from the chase camera on each arm and from out in front of each portal.
// `window.tubeCrossLook` may set {views: [{name, x, y, z, eyeHeight, bearing, pitch, vfov}], at: [s]}
const opts = window.tubeCrossLook || {};
const pictures = {}, said = { views: [] };
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/png'); };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
// (bearing from north, 90 east: north is -z)
const toward = (from, to) => {
    const dx = to[0] - from[0], dz = to[2] - from[2], d = Math.hypot(dx, dz);
    return { bearing: Math.atan2(dx, -dz) * 180 / Math.PI, pitch: Math.atan2(to[1] - from[1], d) * 180 / Math.PI };
};
const tube = [-121, 1333, -2114];
const views = opts.views || [
    { name: 'owner', x: -129, y: 1347, z: -2104, ...toward([-129, 1347, -2104], tube), vfov: 60 },
    { name: 'above', x: -150, y: 1360, z: -2090, ...toward([-150, 1360, -2090], tube), vfov: 55 },
    { name: 'portal-low', x: -102, z: -2100, eyeHeight: 1.6, bearing: toward([-102, 0, -2100], [-113, 0, -2108]).bearing, pitch: -4, vfov: 60 },
    { name: 'portal-high', x: -138, z: -2126, eyeHeight: 1.6, bearing: toward([-138, 0, -2126], [-129, 0, -2120]).bearing, pitch: -4, vfov: 60 }
];
for (const v of views) {
    await twistyDev.viewPose(v);
    grab(v.name);
    said.views.push({ name: v.name, x: v.x, y: v.y === undefined ? null : Math.round(game.camera.position.y * 10) / 10, z: v.z });
}
// The chase camera on the arms of the hairpin
for (const s of opts.at || [2975, 2998]) {
    game.setCameraView('near');
    await placeAt(s);
    game.worldCamera.reset(game.vehicle.yawAngle);
    twistyDev.step(30, { render: false });
    twistyDev.step(1, { render: true });
    grab(`chase-${s}`);
}
// The side tubes drawn near the place, with their roofs
said.tubes = [];
game.environment.sideGroup.traverse(o => {
    for (const t of (o.userData && o.userData.tubes) || []) {
        if (t.mouth || Math.hypot(t.la[0] - tube[0], t.la[2] - tube[2]) > 60) continue;
        said.tubes.push({ edge: o.userData.edge, roof: Math.round(t.roof * 100) / 100, floor: Math.round(t.la[1] * 100) / 100 });
    }
});
return { pictures, ...said };
