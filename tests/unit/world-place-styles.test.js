// The look of the stopping places (WorldPlaces.STYLE; .agent/system/world.md, "Stopping places"). The owner,
// 2026-12-02: "add more variety to the laybys. most of them should just be a dirt strip. paved ones can be of various
// qualities and lengths with various bits of furniture such as benches and railings. more variety but favour the
// simple ones and dirt ones."
// Over every world's committed places: the mix of the laybys' looks, the same look whichever way a stage is ridden, each
// pad inside the strip the importer carved with room for the group, and the riders' slots on the hard standing. On a
// straight synthetic road, a layby of each look: its props by its look, on the verge clear of the carriageway and of
// the riders' slots, solid; and the bike's grip on its pad.
import fs from 'node:fs';
import path from 'node:path';
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { samplesOf, fakeData, allTiles, straight } from '../helpers/world-synthetic.js';

const game = loadGame();
const { WorldRoute, WorldGround, WorldPlaces, PlaceMesh, RoadSurface } = game;
const V = RoadSurface.VERGE_M;
const ROOT = path.resolve(process.cwd(), 'worlds');
const folders = fs.readdirSync(ROOT).filter(f => fs.existsSync(path.join(ROOT, f, 'manifest.json')));
const placesOf = folder => JSON.parse(fs.readFileSync(path.join(ROOT, folder, 'manifest.json'), 'utf8')).places || [];

// Every world's places with their look, as the runtime shapes them from the folder's own list
function shapedAll() {
    const out = [];
    for (const folder of folders) {
        const list = placesOf(folder), looks = WorldPlaces.looks(list);
        for (const p of list) out.push({ folder, raw: p, place: WorldPlaces.shaped(p, looks.get(p) || null) });
    }
    return out;
}

describe('the looks of every world\'s stopping places', () => {
    const all = shapedAll();
    const laybys = all.filter(x => x.raw.kind === 'layby');

    test('most laybys are dirt strips, then gravel bays, and about a quarter paved in mixed quality', () => {
        expect(laybys.length).toBeGreaterThan(50);
        const count = {};
        for (const { place } of laybys) count[place.look.style] = (count[place.look.style] || 0) + 1;
        const share = k => (count[k] || 0) / laybys.length;
        console.log(`layby looks over ${laybys.length} laybys of ${folders.length} worlds: ${JSON.stringify(count)}`);
        for (const [style, want] of WorldPlaces.STYLE.layby.shares) expect(Math.abs(share(style) - want)).toBeLessThan(0.03);
        expect(share('old') + share('plain') + share('full')).toBeGreaterThan(0.22);
        // In each world too: the shares are dealt per folder
        for (const folder of folders) {
            const mine = laybys.filter(x => x.folder === folder);
            if (mine.length < 10) continue;
            const dirt = mine.filter(x => x.place.look.style === 'dirt').length / mine.length;
            expect(Math.abs(dirt - 0.55)).toBeLessThan(0.06);
        }
        // Viewpoints take the surface's quality
        const views = all.filter(x => x.raw.kind === 'viewpoint').map(x => x.place.look.style);
        expect(new Set(views)).toEqual(new Set(['old', 'plain', 'full']));
        // A car park keeps its own look
        for (const x of all.filter(x => x.raw.kind === 'carpark')) expect(x.place).toBe(x.raw);
    });

    test('the look is the same every time, and the same whichever way a stage is ridden', () => {
        const again = shapedAll();
        expect(again.map(x => JSON.stringify(x.place))).toEqual(all.map(x => JSON.stringify(x.place)));
        for (const folder of folders) {
            const list = placesOf(folder);
            const length = Math.max(...list.map(p => p.s + p.length)) + 100;
            // As WorldData.useStage turns a folder round for a stage ridden against it
            const turned = list.map(p => ({ ...p, s: length - (p.s + p.length), side: -p.side, forwardS: p.s })).sort((p, q) => p.s - q.s);
            const looks = WorldPlaces.looks(list), back = WorldPlaces.looks(turned);
            for (const p of list) {
                const q = turned.find(t => t.id === p.id);
                expect(back.get(q)).toBe(looks.get(p));
                if (!looks.get(p)) continue;
                const a = WorldPlaces.shaped(p, looks.get(p)), b = WorldPlaces.shaped(q, back.get(q));
                expect(b.length).toBeCloseTo(a.length, 6);
                expect(b.depth).toBeCloseTo(a.depth, 6);
                expect(b.taper).toBeCloseTo(a.taper, 6);
                // The same stretch of the ride, seen from its other end
                expect(length - (b.s + b.length)).toBeCloseTo(a.s, 1);
            }
        }
    });

    test('each layby lies inside the strip the importer carved, short or long, with slots for the group', () => {
        const problems = [];
        const lengths = { dirt: [], gravel: [], old: [], plain: [], full: [] };
        for (const { folder, raw, place } of laybys) {
            const say = m => problems.push(`${folder} ${raw.id} (${place.look.style}): ${m}`);
            const carved = place.carved;
            expect(carved).toMatchObject({ s: raw.s, length: raw.length, depth: raw.depth });
            lengths[place.look.style].push(place.length);
            if (place.length > carved.length + 1e-6 || place.depth > carved.depth + 1e-6) say(`is ${place.length} by ${place.depth} m, carved ${carved.length} by ${carved.depth}`);
            if (place.s < carved.s - 0.01 || place.s + place.length > carved.s + carved.length + 0.01) say('runs past the carved ends');
            // Never wider than the carve at any point (its taper no steeper than the carve leaves room for)
            for (let s = carved.s; s <= carved.s + carved.length; s += 0.25) {
                if (WorldPlaces.padOf(place, s) > WorldPlaces.padOf(carved, s) + 0.02) say(`is ${WorldPlaces.padOf(place, s).toFixed(2)} m deep at s ${s.toFixed(1)}, carved ${WorldPlaces.padOf(carved, s).toFixed(2)}`);
            }
            const slots = WorldPlaces.slotsOf(place), need = Math.min(WorldPlaces.STYLE.slotsLeast, WorldPlaces.slotsOf(carved));
            if (slots < need) say(`has ${slots} slots, wants ${need}`);
            const D = WorldPlaces.STYLE.dirt.depthM;
            if (place.look.style === 'dirt' && !(place.depth >= D[0] - 1e-6 && place.depth <= D[1] + 1e-6)) say(`is ${place.depth} m deep`);
            if (raw.stop && place.length !== carved.length) say('is a stop\'s own place and is shortened');
        }
        if (problems.length) throw new Error(problems.slice(0, 30).join('\n'));
        const range = list => list.length ? `${Math.min(...list).toFixed(1)} to ${Math.max(...list).toFixed(1)} m` : '-';
        console.log(`layby lengths: ${Object.entries(lengths).map(([k, v]) => `${k} ${range(v)}`).join('; ')}`);
        // Short pull-ins and long bays both
        const every = laybys.map(x => x.place.length);
        expect(Math.min(...every)).toBeLessThan(23);
        expect(Math.max(...every)).toBeGreaterThan(30);
        // The dirt strips favour the short ones
        const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
        expect(mean(lengths.dirt)).toBeLessThan(mean(lengths.full));
    });
});

// A 10 m road along +z at height 100 on flat land, with a layby of each look on the left, one every 100 m
const LOOKS = [
    { style: 'dirt', surface: 'dirt' },
    { style: 'dirt', surface: 'dirt', post: true },
    { style: 'gravel', surface: 'gravel', bench: true, timber: true },
    { style: 'gravel', surface: 'gravel', bin: true, timber: true },
    { style: 'old', surface: 'patched-line', bin: true },
    { style: 'plain', surface: 'plain' },
    { style: 'full', surface: 'asphalt', line: true, kerb: true, posts: true, bench: true, bin: true, table: true, board: true },
    { style: 'full', surface: 'asphalt', line: true, kerb: true, posts: true, bench: true, bin: true, table: false, board: false }
];
const DEPTH = { dirt: 1.8, gravel: 2.2, old: 2.6, plain: 2.6, full: 2.6 };
function world() {
    const route = new WorldRoute(samplesOf(straight(1200)), {});
    const list = LOOKS.map((look, k) => ({ id: `p${k}`, kind: 'layby', source: 'found', s: 150 + 100 * k, side: 1, length: k % 2 ? 21 : 30, depth: DEPTH[look.style], taper: k % 2 ? 3 : 5, surface: look.surface, name: null, look: { ...look } }));
    const places = new WorldPlaces(list, route);
    const ground = new WorldGround(route, fakeData({ tiles: allTiles(-1, 0, -1, 3) }));
    return { route, ground, places, props: new PlaceMesh(places, route) };
}

describe('a layby of each look on a straight synthetic road', () => {
    test('its props are its look\'s, on the verge past the hard standing, clear of the carriageway and of every slot, and solid', () => {
        const env = world();
        const problems = [];
        for (const place of env.places.list) {
            const look = place.look, say = m => problems.push(`${place.id} (${look.style}): ${m}`);
            const mine = env.props.solids.filter(w => { const at = env.route.project(w.x, w.z, null, {}); return at.s >= place.s - 1 && at.s <= place.s + place.length + 1; });
            const labels = mine.map(w => w.label);
            const want = { 'marker post': look.posts ? 2 : look.post ? 1 : 0, bench: look.bench ? 1 : 0, 'waste bin': look.bin ? 1 : 0, 'picnic table': look.table ? 1 : 0, 'information board': look.board ? 1 : 0 };
            for (const [label, n] of Object.entries(want)) if (labels.filter(l => l === label).length !== n) say(`has ${labels.filter(l => l === label).length} ${label}, wants ${n}`);
            if (!!look.kerb !== labels.includes('kerb')) say(`kerb ${labels.includes('kerb')}`);
            if (look.style === 'dirt' && mine.length > 1) say('a dirt strip with more than a marker post');
            // Every slot's bike (0.8 m wide, 2.2 m long, square to the road) and the stretch around it a rider may turn in
            const stops = Array.from({ length: place.slots }, (_, k) => env.places.stopAt(place, k, null, {}));
            for (const w of mine) {
                const at = env.route.project(w.x, w.z, null, {});
                const inner = Math.abs(at.lateral) - w.across / 2;
                if (Math.sign(at.lateral) !== place.side) say(`its ${w.label} is across the road`);
                if (inner < 5 + V) say(`its ${w.label} reaches ${(inner - 5).toFixed(2)} m from the carriageway's edge`);
                // Furniture stands past the hard standing; the full kind's kerb at its edge and end posts on the verge
                if (!['kerb'].includes(w.label) && inner < 5 + WorldPlaces.padOf(place, at.s) + 0.05) say(`its ${w.label} stands on the hard standing`);
                for (const stop of stops) {
                    const out = Math.abs(stop.lateral) + 0.4 + 0.2;
                    if (inner < out && Math.abs(at.s - stop.s) < 1.1 + w.along / 2 + 0.2) say(`its ${w.label} stands in slot at s ${stop.s.toFixed(1)}`);
                }
                if (env.props.at(w.x, w.z, 0) !== w) say(`its ${w.label} is not solid`);
            }
            // The slots themselves: on the hard standing, inside the place
            for (const stop of stops) {
                if (Math.abs(stop.lateral) + 0.4 > 5 + place.depth) say(`slot at s ${stop.s.toFixed(1)} reaches past the hard standing`);
                if (env.props.at(stop.x, stop.z, 0.6)) say(`slot at s ${stop.s.toFixed(1)} meets ${env.props.at(stop.x, stop.z, 0.6).label}`);
            }
            const part = env.props.parts.find(p => p.place === place.id);
            if (part && part.triangles > 1200) say(`costs ${part.triangles} triangles`);
        }
        if (problems.length) throw new Error(problems.join('\n'));
        console.log(`synthetic laybys: ${env.props.parts.map(p => `${p.place} ${p.triangles}`).join(', ')} triangles`);
    });

    test('the bike grips less on dirt and gravel, a little less on old asphalt, as the road on new, and the land is not a pad', () => {
        const env = world();
        const at = (place, out) => {
            const s = place.s + place.length / 2, p = env.route.sample(s, {});
            const lateral = place.side * (5 + out);
            return env.ground.surfaceAt(p.x + lateral * Math.cos(p.heading), p.z - lateral * Math.sin(p.heading), 100);
        };
        const grip = WorldPlaces.PAD_GRIP;
        for (const place of env.places.list) {
            const under = at(place, place.depth / 2);
            if (place.surface === 'asphalt' || place.surface === 'plain') expect(under).toBeNull();
            else expect(under).toMatchObject({ name: grip[place.surface].name, grip: grip[place.surface].grip });
            // The carriageway, the verge past the pad and the other side are not the pad
            expect(at(place, -1)).toBeNull();
            expect(at(place, place.depth + 0.6)).toBeNull();
        }
        expect(grip.dirt.grip).toBeLessThan(1);
        expect(grip.gravel.grip).toBeLessThan(grip.dirt.grip);
        expect(grip.patched.grip).toBeGreaterThan(grip.dirt.grip);
        // Not one of the world's tracks: the camera's hidden-track view does not take a layby for one
        for (const g of Object.values(grip)) expect(Object.keys(game.WorldSurfaces.CLASSES)).not.toContain(g.name);
    });
});
