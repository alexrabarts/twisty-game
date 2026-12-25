import { beforeEach, describe, expect, test } from '@jest/globals';
import { loadGame, loadScript, realThree } from '../helpers/load-game.js';

// The sea of cloud (js/world/cloudsea.js): where it lies, what it does to the light and the fog, and that it gives
// both back
const THREE = realThree(), { Color } = THREE, { WorldLooks: Looks, AtmosphereTrack } = loadGame();
// (no stage has a sea now: a stage is given one here)
const WorldLooks = Object.create(Looks, { seas: { value: { 'airolo-lookout': { base: 1290, top: 1480 } } } });
const { CloudSea } = new Function('THREE', 'WorldLooks', 'AtmosphereTrack', `${loadScript('world/cloudsea.js')}\nreturn { CloudSea };`)(THREE, WorldLooks, AtmosphereTrack);
const sea = WorldLooks.seas['airolo-lookout'];
const game = (stage = 'airolo-lookout') => ({
    environment: { isWorld: true, stage: { id: stage } }, camera: { position: { x: 0, y: 1200, z: 0 } }, graphics: { atmosphereSupported: true },
    directionalLight: { intensity: 3 }, hemisphereLight: { intensity: 1 }, distantLight: { intensity: 0.8 },
    baseSunIntensity: 3, baseHemisphereIntensity: 1, baseDistantIntensity: 0.8,
    scene: { fog: { color: new Color(0.9, 0.6, 0.4) } }, weatherSystem: { seaFog: 0, writes: 0, writeFogDensity() { this.writes++; } }
});

beforeEach(() => { CloudSea.level = 'high'; CloudSea.dimmed = false; CloudSea.fogWritten = null; });

test('leg 1 has no sea of cloud, so the valley shows from the lookout', () => {
    expect(Looks.seas['airolo-lookout']).toBeUndefined();
});

describe('the sea of cloud', () => {
    test('lies over the start of leg 1 and under its end', () => {
        expect(CloudSea.over(sea, 1184)).toBe(1);
        expect(CloudSea.over(sea, 1931)).toBe(0);
        let last = 1;
        for (let y = 1184; y <= 1931; y += 10) { const k = CloudSea.over(sea, y); expect(k).toBeLessThanOrEqual(last); last = k; }
    });

    test('is drawn on its own stage alone', () => {
        const on = game(), other = game('tremola');
        CloudSea.frame(on); CloudSea.frame(other);
        expect(on.graphics.cloudSea).toMatchObject({ base: sea.base, top: sea.top, ...CloudSea.LEVELS.high });
        expect(other.graphics.cloudSea).toBeNull();
        expect(other.directionalLight.intensity).toBe(3);
    });

    test('dims the sun under it, and gives the light back when it is switched off', () => {
        const g = game();
        CloudSea.frame(g);
        expect(g.directionalLight.intensity).toBeCloseTo(3 * CloudSea.UNDER);
        expect(g.hemisphereLight.intensity).toBeGreaterThan(1);
        CloudSea.set(g, 'off');
        expect([g.directionalLight.intensity, g.hemisphereLight.intensity, g.distantLight.intensity]).toEqual([3, 1, 0.8]);
        expect(g.graphics.cloudSea).toBeNull();
    });

    test('the fog of the flat sea takes the cloud\'s colour, follows a new time of day and is given back', () => {
        const g = game(), { color } = g.scene.fog, grey = new Color(0.5, 0.5, 0.5);
        for (let i = 0; i < 3; i++) CloudSea.fog(g, 0.011, 0.5, grey);
        expect(color.r).toBeCloseTo(0.7);
        expect(g.weatherSystem.writes).toBe(1);
        color.setRGB(0.1, 0.2, 0.3);
        CloudSea.fog(g, 0.011, 1, grey);
        expect(color.toArray()).toEqual([0.5, 0.5, 0.5]);
        CloudSea.fog(g, 0);
        expect(color.toArray()).toEqual([0.1, 0.2, 0.3]);
        expect(g.weatherSystem.seaFog).toBe(0);
    });

    test('the noise is the same on every machine, tiles, and fills its range', () => {
        const a = CloudSea.noiseData(64), b = CloudSea.noiseData(64);
        expect(a).toEqual(b);
        expect([Math.min(...a), Math.max(...a)]).toEqual([0, 255]);
        let seam = 0, inner = 0;
        for (let y = 0; y < 64; y++) { seam += Math.abs(a[y * 64] - a[y * 64 + 63]); inner += Math.abs(a[y * 64 + 31] - a[y * 64 + 30]); }
        expect(seam).toBeLessThan(inner * 3);
    });
});
