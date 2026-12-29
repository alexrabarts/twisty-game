// The gravel stands beside the road (js/world/stands.js): the card paints a stand and the script keeps the plants off it
// by one sum, so the two must not drift apart; and each stand lies clear of the ride.
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';

const source = readFileSync(new URL('../../js/world/stands.js', import.meta.url), 'utf8');
const Stands = new Function('THREE', `${source.replace(/if \(typeof module[\s\S]*$/, '')}\nreturn Stands;`)(THREE);

// The shader's standShare as script: its own text, read line by line, so a change to one of the two shows here
const drawn = (x, z) => {
    const glsl = Stands.GLSL.slice(Stands.GLSL.indexOf('vec4 standShare'), Stands.GLSL.indexOf('// Loose stones'));
    const line = name => new RegExp(`float ${name} = (.*);`).exec(glsl)[1];
    const js = text => text.replace(/length\(q\)/g, 'Math.hypot(q.x, q.y)').replace(/\bsin\(/g, 'Math.sin(').replace(/\bfloat\(/g, 'Number(');
    const smoothstep = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
    const run = new Function('p', 'q', 'bare', 'smoothstep', `const d = ${js(line('d'))}, turf = ${js(line('turf'))}; return ${js(line('share'))};`);
    const u = Stands.shared;
    let most = 0;
    for (let k = 0; k < u.uStands.value; k++) {
        const at = u.uStandAt.value[k], t = u.uStandTurn.value[k], ox = x - at.x, oz = z - at.y;
        const p = { x: ox * t.x - oz * t.y, y: ox * t.y + oz * t.x }, q = { x: p.x * at.z, y: p.y * at.w };
        if (q.x * q.x + q.y * q.y <= 1.6) most = Math.max(most, run(p, q, t.z, smoothstep));
    }
    return most;
};

describe('the gravel stands beside the road', () => {
    afterEach(() => Stands.set(''));

    test('a leg with none has none, and no leg has more than the shader holds', () => {
        Stands.set('tremola');
        expect(Stands.shared.uStands.value).toBe(0);
        expect(Stands.share(-13571, 6713)).toBe(0);
        for (const stage of new Set(Stands.SITES.flatMap(s => s.stages))) expect(Stands.SITES.filter(s => s.stages.includes(stage)).length).toBeLessThanOrEqual(Stands.MOST);
    });

    test.each(Stands.SITES.map(s => [s.id, s]))('%s: the plants keep off what is painted, place by place', (id, site) => {
        Stands.set(site.stages[0]);
        let bare = 0, all = 0;
        for (let a = -24; a <= 24; a += 0.7) for (let b = -24; b <= 24; b += 0.7) {
            const x = site.x + a, z = site.z + b, share = Stands.share(x, z);
            expect(Math.abs(share - drawn(x, z))).toBeLessThan(1e-6);
            if (Math.hypot(a, b) < site.across * 0.35) { all++; bare += share; }
        }
        // As much of its middle is stone as it says, or near it
        expect(Math.abs(bare / all - site.bare)).toBeLessThan(0.25);
        expect(Stands.holds(site.x, site.z)).toBe(true);
        expect(Stands.holds(site.x + site.along, site.z + site.along)).toBe(false);
    });

    test('the page and the land both have them', () => {
        const page = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
        expect(page.indexOf('js/world/stands.js')).toBeGreaterThan(page.indexOf('js/world/landshade.js'));
        expect(existsSync(new URL('../../js/world/stands.js', import.meta.url))).toBe(true);
        // (a backtick in the shader's comments ends the text there)
        expect(Stands.GLSL.trim().endsWith('}')).toBe(true);
    });
});
