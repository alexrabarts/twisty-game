// world-look --phone --script tools/quality-ride.js. Let Auto choose, with real animation frames and streaming.
if (!window.twistyDev) {
    await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.onload = resolve;
        script.onerror = () => reject(new Error('Could not load the ride pilot'));
        script.src = 'tools/autopilot.js';
        document.head.appendChild(script);
    });
}
const ladder = game.quality;
if (!ladder || ladder.isFixed) throw new Error('The ride needs Auto');
const renderer = game.renderer;
const state = () => ({
    level: Quality.LEVELS[ladder.level].id, ratio: renderer.getPixelRatio(), width: renderer.domElement.width,
    shadows: renderer.shadowMap.enabled, bloom: game.graphics.bloomOn, trees: game.treeShare,
    budget: game.windowTriangles, ground: game.effectLevels?.groundTex, s: Math.round(game.vehicle.routeS || 0)
});
const start = state(), rows = [];
const before = game.adaptResolution;
const adapt = Object.getPrototypeOf(game).adaptResolution;
const begun = performance.now();
let previous = null;
game.adaptResolution = function(now) {
    const build = game.environment.streamer.stats.frameBuildMs;
    const work = game.graphics.renderedAt - previous;
    const grace = ladder.graceUntil;
    const level = ladder.level;
    adapt.call(game, now);
    if (previous !== null) rows.push({
        at: Math.round(now - begun), dt: +(now - previous).toFixed(1), work: +work.toFixed(1), build: +build.toFixed(1),
        grace: now < grace, level, change: ladder.level !== level ? state() : null
    });
    previous = now;
};
const pilot = twistyDev.autopilot({ speed: 25 });
try {
    await new Promise(resolve => setTimeout(resolve, 30000));
} finally {
    pilot.on = false;
    game.adaptResolution = before;
}
const groups = [];
for (let i = 0; i < 6; i++) {
    const frames = rows.filter(r => Math.floor(r.at / 5000) === i);
    if (!frames.length) continue;
    const sorted = frames.map(r => r.dt).sort((a, b) => a - b);
    groups.push({ second: i * 5, level: frames[0].level, n: frames.length, median: sorted[Math.floor(sorted.length / 2)],
        p95: sorted[Math.floor(sorted.length * 0.95)], spikes: frames.filter(r => r.dt > Quality.RULES.spikeMs).length,
        builds: frames.filter(r => r.build > Quality.RULES.buildMs).length, held: frames.filter(r => r.grace).length });
}
return { start, end: state(), groups, changes: rows.filter(r => r.change), rows };
