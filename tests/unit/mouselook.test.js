// The mouse's view on a ride (js/mouselook.js): it turns the camera round the bike, goes back once the mouse was still on
// a moving bike, stays put on a standing one, and takes and gives back the pointer with the ride.
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const MouseLook = new Function('THREE', 'window', `${loadScript('mouselook.js')}\nreturn MouseLook;`)(THREE, undefined);

function page() {
    const heard = {}, classes = new Set(), said = { paused: 0, asked: 0, left: 0 };
    const doc = {
        pointerLockElement: null, focus: true, hasFocus: () => doc.focus,
        addEventListener: (type, fn) => { heard[type] = fn; }, removeEventListener: type => { delete heard[type]; },
        body: { classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) } },
        exitPointerLock: () => { said.left++; doc.pointerLockElement = null; heard.pointerlockchange(); }
    };
    const canvas = { requestPointerLock: () => { said.asked++; doc.pointerLockElement = canvas; heard.pointerlockchange(); } };
    const look = new MouseLook(doc, { navigator: { userActivation: { isActive: true } } }, canvas, () => { said.paused++; });
    return { look, doc, heard, classes, said };
}
const pose = () => {
    const camera = new THREE.PerspectiveCamera(75, 1.6, 0.25, 5000);
    camera.position.set(0, 4, -9);
    camera.lookAt(0, 1.5, 4);
    camera.updateMatrixWorld();
    return camera;
};
const bike = { x: 0, y: 0, z: 0 };

describe('the mouse turns the view', () => {
    test('a quarter turn puts the camera beside the bike, the bike where it was on the screen', () => {
        const { look } = page(), camera = pose(), at = new THREE.Vector3(0, 1.3, 0);
        const before = at.clone().project(camera);
        look.yaw = Math.PI / 2;
        look.place(camera, bike, 1);
        expect(Math.abs(camera.position.x)).toBeCloseTo(9, 1);
        expect(camera.position.z).toBeCloseTo(0, 5);
        const after = at.clone().project(camera);
        expect(after.x).toBeCloseTo(before.x, 4);
        expect(after.y).toBeCloseTo(before.y, 4);
    });

    test('a controller\'s stick turns it the same way for as long as it is held, and it goes back when let go on a moving bike', () => {
        const { look } = page(), mouse = page();
        mouse.look.want(true);
        mouse.heard.mousemove({ movementX: 10, movementY: 10 });
        for (let k = 0; k < 60; k++) { look.turn(0.5, 0.5, 1 / 60); look.step(1 / 60, 20); }
        expect(look.yaw).toBeCloseTo(-MouseLook.RULE.stickYaw / 2, 2);
        expect(Math.sign(look.yaw)).toBe(Math.sign(mouse.look.yaw));
        expect(Math.sign(look.pitch)).toBe(Math.sign(mouse.look.pitch));
        const held = look.yaw;
        for (let k = 0; k < 600; k++) { look.turn(0, 0, 1 / 60); look.step(1 / 60, 0); }
        expect(look.yaw).toBe(held);
        for (let k = 0; k < 60 * 9; k++) look.step(1 / 60, 20);
        expect(look.yaw).toBe(0);
    });

    test('the mouse to the right looks right, the mouse up looks up, and the camera stays over the road', () => {
        const { look, heard } = page(), camera = pose();
        look.want(true);
        const from = camera.getWorldDirection(new THREE.Vector3());
        heard.mousemove({ movementX: 100, movementY: -300 });
        look.place(camera, bike, 1);
        const to = camera.getWorldDirection(new THREE.Vector3());
        // (the bike rides to +z, so its right is -x)
        expect(to.x).toBeLessThan(from.x);
        expect(to.y).toBeGreaterThan(from.y + 0.4);
        expect(camera.position.y).toBeGreaterThan(1.3);
    });

    test('something in the way brings the camera in front of it', () => {
        const { look } = page(), camera = pose();
        look.yaw = Math.PI / 2;
        look.place(camera, bike, 10, (a, b) => Math.abs(b.x) > 4);
        expect(Math.abs(camera.position.x)).toBeLessThanOrEqual(4.01);
        expect(Math.abs(camera.position.x)).toBeGreaterThan(2);
    });
});

describe('the way back', () => {
    const run = (look, seconds, speed) => { for (let t = 0; t < seconds; t += 1 / 60) look.step(1 / 60, speed); };

    test('riding: held for three seconds, then back on the ride', () => {
        const { look } = page();
        look.yaw = 1.5;
        run(look, 2.9, 20);
        expect(look.yaw).toBe(1.5);
        run(look, 4, 20);
        expect(look.yaw).toBe(0);
    });

    test('standing: it stays, and the time only starts as the bike moves off', () => {
        const { look } = page();
        look.yaw = 1.5;
        run(look, 60, 0);
        expect(look.yaw).toBe(1.5);
        run(look, 2.5, 5);
        expect(look.yaw).toBe(1.5);
    });
});

describe('the pointer', () => {
    test('taken as the ride has it, given back with no pause as a dialog opens', () => {
        const { look, classes, said } = page();
        look.want(true);
        expect(look.locked).toBe(true);
        expect(classes.has('mouse-look')).toBe(true);
        look.want(false);
        expect(look.locked).toBe(false);
        expect(classes.has('mouse-look')).toBe(false);
        expect(said.paused).toBe(0);
    });

    test('a finger on the screen gives it back and takes none: a taken pointer would hold the on-screen stick', () => {
        const { look, heard, said } = page();
        look.want(true);
        heard.pointerdown({ pointerType: 'touch' });
        look.want(true);
        expect(look.locked).toBe(false);
        const asked = said.asked;
        heard.mousedown();
        look.want(true);
        expect(said.asked).toBe(asked);
        expect(said.paused).toBe(0);
        heard.pointermove({ pointerType: 'mouse' });
        expect(look.hasMouse()).toBe(true);
    });

    test('Escape pauses; a window left does not', () => {
        for (const [focus, paused] of [[true, 1], [false, 0]]) {
            const { look, doc, heard, said } = page();
            look.want(true);
            doc.focus = focus;
            doc.pointerLockElement = null;
            heard.pointerlockchange();
            expect(said.paused).toBe(paused);
        }
    });
});
