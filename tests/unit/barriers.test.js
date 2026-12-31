/**
 * @jest-environment node
 */
// A crash barrier bends and still catches a bike, its near posts out of the ground; a railing holds a slow one and
// breaks before a fast one (Barrier), with the loose bike of a crash (Tumble) and the walls it knows (CrashWalls)
import { describe, test, expect } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';

const { THREE, Scenery, EdgeStyles, Barrier } = loadGame(undefined, []);
const RoadMesh = loadGame(undefined, []).RoadMesh;
const Tumble = new Function('THREE', 'module', `${loadScript('tumble.js')}\nreturn Tumble;`)(THREE, undefined);
const CrashWalls = new Function('THREE', 'RoadMesh', 'module', `${loadScript('crashwalls.js')}\nreturn CrashWalls;`)(THREE, RoadMesh, undefined);
const PIECE = { wBeam: 'railPost', tubes: 'tubePost', timberRails: 'timberPost' };

// A row along z at x = 0, on flat ground at 0, over two tiles that meet at z = 50
function row(link, half = 0) {
    const G = Scenery.STONE_GAP_M, sink = Scenery.STONE_SINK_M, tiles = [[], []], q = new THREE.Quaternion();
    for (let z = half; z < 100; z += G) tiles[z < 50 ? 0 : 1].push({ x: 0, y: -sink, z, link, piece: PIECE[link], next: { x: 0, y: 0, z: z + G },
        matrix: new THREE.Matrix4().setPosition(0, -sink, z), kerbMatrix: new THREE.Matrix4().compose(new THREE.Vector3(0, 0, z + G / 2), q, new THREE.Vector3(1, 1, G)) });
    const scenery = { perTile: new Map(tiles.map((stoneSites, i) => [`0,${i}`, { stoneSites, group: new THREE.Group() }])), houseAt: () => null, rankStones() {} };
    scenery.edgeAt = Scenery.prototype.edgeAt;
    return scenery;
}

// A bike sent at it from the +x side: `speed` m/s, `angle` degrees off the row's line
function crash(link, { speed, angle, z = 25, half = 0 }) {
    const scenery = row(link, half), group = new THREE.Group(), a = angle * Math.PI / 180, points = [], DT = 1 / 60;
    group.position.set(1.2, 0, z);
    group.rotation.y = -a;
    for (const x of [-0.35, 0, 0.35]) for (const y of [0.02, 0.5, 1]) for (const l of [-1, -0.5, 0, 0.5, 1]) points.push(new THREE.Vector3(x * (y === 0.5 ? 0.6 : 1), y, l));
    const body = new Tumble.Body(group, points, { v: new THREE.Vector3(-Math.sin(a) * speed, 0, Math.cos(a) * speed), spin: new THREE.Vector3(), ground: () => 0 });
    body.walls = new CrashWalls({ environment: { scenery } });
    for (let t = 0; t < 3; t += DT) body.step(DT, body.v.x * DT, body.v.z * DT);
    Barrier.draw(scenery);
    return { scenery, body, bent: [...(scenery.bent || [])] };
}

describe('a rail at the edge of the road', () => {
    test.each([[14, 90], [22, 40], [25, 20], [30, 60], [30, 90]])('a crash barrier bends and catches a bike at %d m/s and %d degrees', (speed, angle) => {
        const { body, bent } = crash('wBeam', { speed, angle });
        expect(body.c.x).toBeGreaterThan(-Barrier.KINDS.guardrail.mostM - 0.5);
        expect(bent.length).toBeGreaterThan(0);
        const most = Math.min(...bent.flatMap(b => [...b.out]));
        expect(most).toBeLessThan(-0.05);
        expect(most).toBeGreaterThanOrEqual(-Barrier.KINDS.guardrail.mostM - 1e-6);
        expect(bent[0].gap).toBe(null);
    });

    test('the drawn rail goes with it, its ends stay where the straight ones go on, and a post comes out of the ground', () => {
        const { bent: [bent] } = crash('wBeam', { speed: 16, angle: 90 }), [posts, rail] = bent.parts.map(({ mesh }) => mesh.geometry.attributes.position);
        const at = (attribute, test) => { const xs = []; for (let i = 0; i < attribute.count; i++) if (test(attribute.getZ(i))) xs.push(attribute.getX(i)); return xs; };
        const last = bent.links[bent.links.length - 1].next.z;
        expect(Math.min(...at(rail, z => Math.abs(z - 25) < 0.6))).toBeLessThan(-0.6);
        for (const end of [bent.o.z, last]) expect(Math.min(...at(rail, z => Math.abs(z - end) < 0.1))).toBeGreaterThan(-0.25);
        // (all of it is over the ground, and one further off still stands in it)
        const low = z => { let y = Infinity; for (let i = 0; i < posts.count; i++) if (Math.abs(posts.getZ(i) - z) < 0.2) y = Math.min(y, posts.getY(i)); return y; };
        expect(low(25)).toBeGreaterThan(-0.05);
        expect(low(bent.o.z)).toBeLessThan(-0.2);
        for (const p of [posts, rail]) expect([...p.array].every(Number.isFinite)).toBe(true);
    });

    test('where two tiles meet it holds as well', () => {
        for (const z of [48.8, 50, 51]) expect(crash('wBeam', { speed: 16, angle: 90, z }).body.c.x).toBeGreaterThan(-Barrier.KINDS.guardrail.mostM - 0.5);
    });

    test.each(['tubes', 'timberRails'])('%s hold a slow bike and break before a fast one', (link) => {
        const slow = crash(link, { speed: 4, angle: 90 }), fast = crash(link, { speed: 18, angle: 90 });
        expect(slow.body.c.x).toBeGreaterThan(-0.4);
        expect(slow.bent[0].gap).toBe(null);
        expect(fast.bent[0].gap).toBeTruthy();
        expect(fast.body.c.x).toBeLessThan(-2);
        // (and it cost the bike some of its speed)
        expect(fast.scenery.edgeAt(0, fast.bent[0].gap.s + fast.bent[0].o.z, 0.3, 0)).toBe(null);
    });

    test('a new ride has it straight again', () => {
        const { scenery, bent: [bent] } = crash('wBeam', { speed: 16, angle: 90 });
        Barrier.mend(scenery);
        expect(scenery.bent.size).toBe(0);
        expect(bent.parts[0].mesh.parent).toBe(null);
        expect(scenery.edgeAt(0, 25, 0.1, 0)).toBeTruthy();
        expect(scenery.perTile.get('0,0').stoneSites.some(q => q.ownPost || q.ownLink || q.barrier)).toBe(false);
    });
});
