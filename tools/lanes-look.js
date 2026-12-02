// A world-look script (tools/terrain-check.mjs world-look --script tools/lanes-look.js --query 'lanes=<places>[&rule=old]'):
// where traffic rides across the road, from the near and the far chase camera. Each place is `name:s`, joined by `;`:
// the bike stands at s (or `w<k>`, just past the k-th closed roadworks site), an oncoming car is put AHEAD_M up the road on its lane line, and a car going the bike's way
// FOLLOW_M ahead of the bike. `rule=old` draws the lane of before the lane-centre fix (out at 0.42 of the width, the
// body 0.2 m inside the edge), for a picture to set beside the new one (tests/unit/world-lane-position.test.js).
const params = new URLSearchParams(location.search);
const AHEAD_M = 28, FOLLOW_M = 14;
const env = game.environment, route = env.route;
if (params.get('rule') === 'old') {
    WorldRoute.laneFor = width => Math.max(0, Math.min(width * 0.42, width / 2 - Route.CAR_HALF_WIDTH - WorldRoute.LANE_EDGE_MARGIN_M));
}
const places = (params.get('lanes') || '').split(';').filter(Boolean).map(text => {
    const [name, s] = text.split(':');
    // (`w<k>`: 4 m past the far stop line of the k-th closed roadworks site, where the traffic is back in its lane)
    if (s[0] === 'w') return { name, s: env.roadworks.closed[+s.slice(1)].stopOut + 4 };
    return { name, s: +s };
});
const pictures = {}, said = [];
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
const traffic = game.traffic;
const put = (car, s, direction) => {
    car.direction = direction;
    const u = route.toUnits(s);
    car.currentSegment = Math.floor(u);
    car.segmentProgress = u - car.currentSegment;
    car.currentSpeed = 0;
    car.updatePosition();
    car.carGroup.visible = true;
};
for (const place of places) {
    for (const mode of ['near', 'far']) {
        game.setCameraView(mode);
        await placeAt(place.s);
        game.worldCamera.reset(game.vehicle.yawAngle);
        twistyDev.step(30, { render: false });
        const cars = traffic.cars || [];
        // (a world has one car: the one going the bike's way is made here and goes with the place)
        const Car = cars[0] && cars[0].constructor;
        const follow = Car ? new Car(game.scene, env, { direction: 1, speed: 0, startSegment: 0, color: 0x2f5d8a }) : null;
        (traffic.motorcycles || []).forEach(m => { m.bikeGroup.visible = false; });
        cars.forEach(c => { c.carGroup.visible = false; });
        if (cars[0]) put(cars[0], place.s + AHEAD_M, -1);
        if (follow) put(follow, place.s + FOLLOW_M, 1);
        game.graphics.render(game.scene, game.camera);
        pictures[`${place.name}-${mode}`] = game.graphics.renderer.domElement.toDataURL('image/png');
        if (follow) follow.remove();
        const lane = s => route.laneOffset(s);
        said.push({ place: place.name, mode, width: Math.round(route.sample(place.s, {}).width * 100) / 100, lane: Math.round(lane(place.s + AHEAD_M) * 100) / 100, cars: cars.length });
    }
}
return { pictures, said };
