// world-look --script tools/wet-ride.js [--phone]. A fixed rider's eye and one seeded shower.
const { camera, renderer, graphics, scene, environment, weatherSystem } = game;
game.worldLinger = false;
const mirrors = Effects.LIST.find(effect => effect.id === 'reflections');
mirrors.apply(game, mirrors.presets.high);
const asphalt = Effects.byId('roadMirror');
if (asphalt) asphalt.apply(game, Effects.supported(asphalt, graphics, game) ? asphalt.presets.high : 'off');
const phone = window.innerWidth < 500;
const pictures = {}, rows = [];
const gl = renderer.getContext();
const pixel = new Uint8Array(4);
const draw = () => {
    const reset = renderer.info.autoReset;
    renderer.info.autoReset = false;
    renderer.info.reset();
    graphics.render(scene, camera);
    renderer.info.autoReset = reset;
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
};
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
for (const [distance, timeOfDay] of [[600, 'golden'], [1850, 'twilight']]) {
    const s = environment.startS + distance;
    const p = await placeAt(s);
    const ahead = environment.route.sample(s + 16, {});
    camera.position.set(p.x, p.y + 1.65, p.z);
    camera.lookAt(ahead.x, ahead.y + 0.9, ahead.z);
    const travel = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(25 / 60);
    weatherSystem.random = AtmosphereTrack.seededRandom('shower');
    weatherSystem.prepare(['rain']);
    game.snapAtmosphere(AtmosphereTrack.oneLook({
        timeOfDay, weather: 'rain', weatherIntensity: 1, heightFog: null, shafts: 0, ring: 1,
        fogDensity: 0.0018, baseY: p.y
    }), 0, { environment, weatherSystem });
    graphics.setGlare(1, 1);
    graphics.easeEffects(1);
    const trace = !!graphics.fx.trace;
    if (trace && phone) throw new Error('Screen trace enabled on a phone');
    const rain = weatherSystem.systems.rain;
    rain.points.position.sub(travel);
    const attr = rain.points.geometry.attributes.position;
    const version = attr.version;
    weatherSystem.updateParticles(rain, 1, 1 / 60);
    for (const [width, height] of phone ? [[390, 844]] : [[1440, 900], [1024, 640], [2880, 1800]]) {
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        for (let i = 0; i < 4; i++) draw();
        const times = [[], []];
        for (let i = 0; i < 17; i++) {
            for (const high of (i % 2 ? [1, 0] : [0, 1])) {
                graphics.fx.trace = high === 1 && trace;
                const start = performance.now();
                draw();
                times[high].push(performance.now() - start);
            }
        }
        for (const high of [false, true]) {
            graphics.fx.trace = high && trace;
            draw();
            if (width < 2000) pictures[(high ? '' : 'control') + timeOfDay + width] = renderer.domElement.toDataURL();
        }
        const name = timeOfDay + width;
        if (width < 2000) {
            const changed = pictures[name] !== pictures['control' + name];
            if (changed !== !!trace) throw new Error('Unexpected reflection change at ' + name);
            if (rain.rain) {
                const velocity = rain.rain.uTravel.value;
                const saved = velocity.clone();
                velocity.setScalar(0);
                draw();
                if (pictures[name] === renderer.domElement.toDataURL()) throw new Error('Rider motion did not affect the rain at ' + name);
                velocity.copy(saved);
            }
        }
        rows.push({ width, timeOfDay, ms: median(times[1]), control: median(times[0]), triangles: renderer.info.render.triangles,
            wet: graphics.compositeMaterial?.uniforms.uWet.value, compact: LandShade.compact,
            trace: graphics.compositeMaterial?.uniforms.uTrace?.value, uploads: attr.version - version });
    }
    const samples = [];
    for (let run = 0; run < 7; run++) {
        const start = performance.now();
        for (let i = 0; i < 300; i++) weatherSystem.updateParticles(rain, 1, 1 / 60);
        samples.push((performance.now() - start) * 1000 / 300);
    }
    rows[rows.length - 1].updateUs = median(samples);
}
return { pictures, rows };
