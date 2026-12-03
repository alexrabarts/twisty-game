/**
 * The HUD rules and the DOM they drive: the controls hint fades after the
 * first seconds (sooner once the rider rides), the FPS counter is off unless
 * asked for, touch controls exist only on touch devices, and per-frame writes
 * reuse text nodes.
 */

import { jest } from '@jest/globals';
import { readFileSync } from 'fs';

const read = name => readFileSync(new URL(`../../js/${name}`, import.meta.url), 'utf8');
(0, eval)(`${read('hud.js')}\n${read('virtualcontrols.js')}\n${read('input.js')}\nglobalThis.HudRules = HudRules; globalThis.Hud = Hud; globalThis.UiIcons = UiIcons; globalThis.VirtualControls = VirtualControls; globalThis.InputHandler = InputHandler;`);

const markup = `
    <p id="raceTimer">0:00.00</p>
    <span id="hudGates"><span id="hudGatePips"></span><b id="hudGateCount">0/5</b></span>
    <span id="score">0</span><span id="comboDisplay"></span>
    <div id="hudSpeed" data-band="-1"><svg><path id="speedFill"/></svg><span id="speed">0</span></div>
    <div id="startCard"><div id="startLeg"></div></div>
    <div id="splitPopup"></div>
    <div id="callouts"></div>
    <div id="hudHint"></div>
    <div class="hud-top"><div class="hud-timer"><div id="hudProgress" hidden><div id="hudProgressBar"><span id="hudProgressMarks"></span></div><b id="hudProgressCount">0/0</b></div>
    <div id="hudGhostStrip" hidden><div class="hud-strip-track"><i class="hud-strip-line"></i><b class="hud-strip-at"></b></div><div class="hud-strip-reads"></div></div></div></div>
    <span id="hudProgressKm"></span><div id="hudStageText"></div>
    <div id="fps" hidden>FPS 0</div>`;

// A window whose media queries answer from `matches`
const fakeWindow = (search = '', matches = {}) => ({
    location: { search },
    localStorage: window.localStorage,
    matchMedia: query => ({ matches: Boolean(matches[query]) })
});

describe('HudRules', () => {
    // No HUD number is ever "Infinity", "NaN" or "∞": one formatter for all of them, and the inputs that went
    // non-finite (a section of no time after a put-down) are guarded where they are made
    test('every shown number goes through one formatter that refuses what is not a finite number', () => {
        for (const bad of [Infinity, -Infinity, NaN, undefined, null, '12']) expect(HudRules.number(bad)).toBe('\u2014');
        expect(HudRules.number(13187.4)).toBe('13,187');
        expect(HudRules.number(1636, { sign: true })).toBe('+1,636');
        expect(HudRules.number(-3, { sign: true })).toBe('-3');
        expect(HudRules.number(41.25, { digits: 1 })).toBe('41.3');
        // A section of no time, no length or a few milliseconds earns finite points, the speed bonus capped
        expect(HudRules.checkpointPoints(800, 0, 2)).toBe(200);
        expect(HudRules.checkpointPoints(Infinity, 30, 1)).toBe(100);
        expect(HudRules.checkpointPoints(800, 0.001, 1)).toBe(100 + Math.floor((HudRules.SECTION_KMH_MAX - 60) * 1.5));
        expect(HudRules.checkpointPoints(1000, 36, 1.5)).toBe(Math.round((100 + 60) * 1.5));
        for (const [d, t, m] of [[800, 0, 1], [0, 0, 1], [800, -1, 5], [NaN, 2, 1], [800, 2, NaN]]) expect(Number.isFinite(HudRules.checkpointPoints(d, t, m))).toBe(true);
        // The pages that write numbers into the HUD and the run's boxes do it through HudRules.number only
        for (const file of ['main.js', 'hud.js']) {
            const src = read(file);
            const raw = [...src.matchAll(/\.toLocaleString\(/g)].length - (file === 'hud.js' ? 1 : 0);
            expect({ file, raw }).toEqual({ file, raw: 0 });
            expect({ file, pointsRaw: /\+\$\{points\}/.test(src) }).toEqual({ file, pointsRaw: false });
        }
    });

    test('the hint shows at the start and is gone after HINT_MS', () => {
        expect(HudRules.hintVisible(0, NaN)).toBe(true);
        expect(HudRules.hintVisible(HudRules.HINT_MS - 1, NaN)).toBe(true);
        expect(HudRules.hintVisible(HudRules.HINT_MS, NaN)).toBe(false);
    });

    test('the first input shortens the hint to HINT_AFTER_INPUT_MS', () => {
        expect(HudRules.hintVisible(1000, 500)).toBe(true);
        expect(HudRules.hintVisible(500 + HudRules.HINT_AFTER_INPUT_MS, 500)).toBe(false);
        // Input never makes the hint last longer than HINT_MS
        expect(HudRules.hintVisible(HudRules.HINT_MS, HudRules.HINT_MS - 100)).toBe(false);
    });

    test('a broken clock hides the hint rather than pinning it on screen', () => {
        expect(HudRules.hintVisible(NaN, NaN)).toBe(false);
    });

    test('the FPS counter is off unless the address or the stored toggle asks', () => {
        expect(HudRules.fpsEnabled('', null)).toBe(false);
        expect(HudRules.fpsEnabled('?fps=1', null)).toBe(true);
        expect(HudRules.fpsEnabled('?leg=2&fps=true', null)).toBe(true);
        expect(HudRules.fpsEnabled('', '1')).toBe(true);
        expect(HudRules.fpsEnabled('?fps=0', '1')).toBe(false);
    });

    test('touch controls are for coarse pointers, not for touch laptops with a mouse', () => {
        expect(HudRules.isTouch(fakeWindow('', { '(pointer: coarse)': true }))).toBe(true);
        expect(HudRules.isTouch(fakeWindow('', { '(any-pointer: coarse)': true }))).toBe(true);
        expect(HudRules.isTouch(fakeWindow('', { '(any-pointer: coarse)': true, '(any-pointer: fine)': true }))).toBe(false);
        expect(HudRules.isTouch(fakeWindow('', { '(pointer: fine)': true }))).toBe(false);
        expect(HudRules.isTouch({})).toBe(false);
    });

    test('the stage clock, line, share and distance read as the world HUD shows them', () => {
        expect(HudRules.stageClock(192400)).toBe('3:12.4');
        expect(HudRules.stageClock(-5)).toBe('0:00.0');
        expect(HudRules.stageLine(8, 14, 'Tremola', 192400)).toBe('Stage 8/14 · Tremola  3:12.4');
        // A ride of one stage: its stage clock is the main clock and "Stage 1/1" says nothing
        expect(HudRules.stageLine(1, 1, 'Tremola', 192400)).toBe('');
        expect(HudRules.stageLabel(1, 1, 'Tremola')).toBe('Tremola');
        expect(HudRules.stageLabel(1, 3, 'Mini 1')).toBe('Stage 1/3 · Mini 1');
        expect(HudRules.stageShare(150, 100, 300)).toBe(0.25);
        expect(HudRules.stageShare(50, 100, 300)).toBe(0);
        expect(HudRules.stageShare(900, 100, 300)).toBe(1);
        expect(HudRules.stageShare(5, 10, 10)).toBe(0);
        expect(HudRules.kmText(3200, 13300)).toBe('km 3.2 / 13.3');
    });

    test('the speed gauge fills with speed and clamps at both ends', () => {
        expect(HudRules.gaugeOffset(0, 150)).toBe(100);
        expect(HudRules.gaugeOffset(75, 150)).toBe(50);
        expect(HudRules.gaugeOffset(200, 150)).toBe(0);
        expect(HudRules.gaugeOffset(-5, 150)).toBe(100);
        expect(HudRules.speedBand(0)).toBe(-1);
        expect(HudRules.speedBand(10)).toBe(0);
        expect(HudRules.speedBand(30)).toBe(1);
        expect(HudRules.speedBand(60)).toBe(2);
    });
});

describe('Hud', () => {
    let hud;

    beforeEach(() => {
        jest.useFakeTimers();
        localStorage.clear();
        document.body.innerHTML = markup;
        document.body.className = '';
        hud = new Hud(document, fakeWindow());
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    test('the hint fades once, when its rule turns false, and comes back for a new run', () => {
        const hint = document.getElementById('hudHint');
        const toggle = jest.spyOn(hint.classList, 'toggle');
        hud.startRun('Leg 1 · Mountain Dawn');
        hud.update(100, NaN);
        expect(hint.classList.contains('hidden')).toBe(false);
        hud.update(800, 600);
        hud.update(600 + HudRules.HINT_AFTER_INPUT_MS, 600);
        expect(hint.classList.contains('hidden')).toBe(true);
        hud.update(4000, 600);
        hud.update(9000, 600);
        expect(toggle).toHaveBeenCalledTimes(1);

        hud.startRun('Leg 1 · Mountain Dawn');
        expect(hint.classList.contains('hidden')).toBe(false);
    });

    test('the leg name and GO wait for the third frame and leave after START_CARD_MS', () => {
        const card = document.getElementById('startCard');
        hud.startRun('Leg 2 · Valley Run');
        hud.update(0, NaN);
        hud.update(16, NaN);
        expect(card.classList.contains('active')).toBe(false);
        hud.update(33, NaN);
        expect(card.classList.contains('active')).toBe(true);
        expect(document.getElementById('startLeg').textContent).toBe('Leg 2 · Valley Run');
        jest.advanceTimersByTime(HudRules.START_CARD_MS);
        expect(card.classList.contains('active')).toBe(false);
    });

    test('FPS is hidden by default; Backquote shows it and the choice is kept', () => {
        const fps = document.getElementById('fps');
        expect(fps.hidden).toBe(true);
        hud.setFps(58);
        expect(fps.textContent).toBe('FPS 0');

        document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backquote' }));
        expect(fps.hidden).toBe(false);
        expect(localStorage.getItem(HudRules.FPS_KEY)).toBe('1');
        hud.setFps(58);
        expect(fps.textContent).toBe('FPS 58');

        const next = new Hud(document, fakeWindow());
        expect(next.fpsVisible).toBe(true);
    });

    test('?fps=1 turns the counter on without a stored choice', () => {
        document.body.innerHTML = markup;
        const shown = new Hud(document, fakeWindow('?fps=1'));
        expect(document.getElementById('fps').hidden).toBe(false);
        expect(shown.fpsVisible).toBe(true);
    });

    test('the timer is written into its existing text node, and only when it changes', () => {
        const timer = document.getElementById('raceTimer');
        const node = timer.firstChild;
        hud.setTime('0:01.23');
        expect(timer.firstChild).toBe(node);
        expect(node.nodeValue).toBe('0:01.23');
        hud.setTime('0:01.23');
        expect(node.nodeValue).toBe('0:01.23');
    });

    test('speed writes the digits, the band and the gauge only on a new whole value', () => {
        hud.setSpeed(55.2, 150);
        const fill = document.getElementById('speedFill');
        expect(document.getElementById('speed').textContent).toBe('55');
        expect(document.getElementById('hudSpeed').dataset.band).toBe('2');
        expect(fill.style.strokeDashoffset).toBe(String(HudRules.gaugeOffset(55, 150)));
        fill.style.strokeDashoffset = 'untouched';
        hud.setSpeed(54.9, 150);
        expect(fill.style.strokeDashoffset).toBe('untouched');
    });

    test('checkpoint pips follow the gates passed', () => {
        hud.setGates(0, 5);
        expect(document.querySelectorAll('#hudGatePips i')).toHaveLength(5);
        hud.setGates(2, 5);
        expect(document.querySelectorAll('#hudGatePips i.on')).toHaveLength(2);
        expect(document.getElementById('hudGateCount').textContent).toBe('2/5');
    });

    test('many gates: a long leg has up to 20 pips, which shrink; 5 gates keep the full size', () => {
        const pips = document.getElementById('hudGatePips');
        hud.setGates(7, 20);
        expect(document.querySelectorAll('#hudGatePips i')).toHaveLength(20);
        expect(document.querySelectorAll('#hudGatePips i.on')).toHaveLength(7);
        expect(document.getElementById('hudGateCount').textContent).toBe('7/20');
        expect('many' in pips.dataset).toBe(true);
        hud.setGates(0, HudRules.MANY_GATES);
        expect('many' in pips.dataset).toBe(false);
        hud.setGates(0, 14);
        expect('many' in pips.dataset).toBe(true);
        hud.setGates(0, 5);
        expect('many' in pips.dataset).toBe(false);
    });

    test('a stage with more gates than MAX_PIPS shows the count and no pips', () => {
        hud.setGates(3, HudRules.MAX_PIPS + 6);
        expect(document.querySelectorAll('#hudGatePips i')).toHaveLength(0);
        expect(document.getElementById('hudGateCount').textContent).toBe(`3/${HudRules.MAX_PIPS + 6}`);
    });

    test('a stage of exactly MAX_PIPS gates still shows every pip, and a new stage starts the pips again', () => {
        hud.setGates(5, HudRules.MAX_PIPS);
        expect(document.querySelectorAll('#hudGatePips i')).toHaveLength(HudRules.MAX_PIPS);
        hud.setGates(0, 3);
        expect(document.querySelectorAll('#hudGatePips i')).toHaveLength(3);
        expect(document.querySelectorAll('#hudGatePips i.on')).toHaveLength(0);
        expect(document.getElementById('hudGateCount').textContent).toBe('0/3');
    });

    test('a world ride shows one progress element: the bar with a tick for each checkpoint, the rider\'s place and the count', () => {
        const box = document.getElementById('hudProgress');
        const pips = document.getElementById('hudGates');
        expect(box.hidden).toBe(true);
        hud.setGates(0, 5);
        hud.showProgress([0.25, 0.5]);
        expect(box.hidden).toBe(false);
        // The pips (free roam's) are out of sight: the checkpoints are shown once
        expect(pips.hidden).toBe(true);
        expect(document.querySelectorAll('#hudProgressMarks i')).toHaveLength(2);
        expect(document.querySelector('#hudProgressMarks i').style.left).toBe('25.00%');
        hud.setGates(1, 2);
        expect(document.getElementById('hudProgressCount').textContent).toBe('1/2');
        expect(document.querySelectorAll('#hudProgressMarks i.on')).toHaveLength(1);
        // (the pips are not written while the bar shows the checkpoints)
        expect(document.getElementById('hudGateCount').textContent).toBe('0/5');
        hud.setProgress(0.4567, 'km 1.2 / 13.3');
        expect(document.getElementById('hudProgressBar').style.getPropertyValue('--at')).toBe('45.7%');
        expect(document.getElementById('hudProgressKm').textContent).toBe('km 1.2 / 13.3');
        expect(document.getElementById('hudStageText').textContent).toBe('');
        hud.hideProgress();
        expect(box.hidden).toBe(true);
        expect(pips.hidden).toBe(false);
        hud.setGates(2, 5);
        expect(document.getElementById('hudGateCount').textContent).toBe('2/5');
    });

    // The ghosts' markers (Game.ghostMarks): the leg record's and the own best's places on the bar, as the race clock
    // puts them, each in its role; a ghost in another stage stands at the bar's end, one whose place is not known hides
    test('a ghost\'s marker sits at its share of the stage, held at the ends, hidden when its place is not known', () => {
        expect(HudRules.ghostShare(1500, 1000, 3000)).toBe(0.25);
        expect(HudRules.ghostShare(500, 1000, 3000)).toBe(0);
        expect(HudRules.ghostShare(4000, 1000, 3000)).toBe(1);
        expect(HudRules.ghostShare(NaN, 1000, 3000)).toBeNull();
        expect(HudRules.ghostShare(1500, 3000, 3000)).toBeNull();
    });

    test('the LR and PB markers move along the bar under the rider\'s, and write only what changed', () => {
        document.getElementById('hudProgressBar').insertAdjacentHTML('beforeend', '<b class="hud-progress-at"></b>');
        hud.showProgress([0.5]);
        hud.setGhostMarks([{ role: 'lr', share: 0.4567 }, { role: 'pb', share: 0.3 }]);
        const marks = () => Array.from(document.querySelectorAll('#hudProgressBar .hud-progress-ghost'));
        expect(marks().map(m => [m.dataset.role, m.style.getPropertyValue('--at'), m.hidden])).toEqual([['lr', '45.7%', false], ['pb', '30%', false]]);
        // (the rider's marker is drawn over them: it is the bar's last child)
        expect(document.getElementById('hudProgressBar').lastElementChild.className).toBe('hud-progress-at');
        const [lr, pb] = marks();
        const setProperty = jest.spyOn(lr.style, 'setProperty');
        hud.setGhostMarks([{ role: 'lr', share: 0.45672 }, { role: 'pb', share: null }]);
        expect(setProperty).not.toHaveBeenCalled();
        expect(pb.hidden).toBe(true);
        hud.setGhostMarks([{ role: 'lr', share: 0.5 }, { role: 'pb', share: 0.31 }]);
        expect(setProperty).toHaveBeenCalledTimes(1);
        expect(marks()).toEqual([lr, pb]);
        expect(pb.hidden).toBe(false);
        // The tags stand apart: the one behind to the left of its pin, the one ahead to the right; one alone is centred
        expect([lr.dataset.side, pb.dataset.side]).toEqual(['right', 'left']);
        hud.setGhostMarks([{ role: 'lr', share: 0.2 }, { role: 'pb', share: 0.31 }]);
        expect([lr.dataset.side, pb.dataset.side]).toEqual(['left', 'right']);
        hud.setGhostMarks([{ role: 'lr', share: 0.2 }, { role: 'pb', share: null }]);
        expect(lr.dataset.side).toBeUndefined();
        expect(HudRules.tagSides([50, 50])).toEqual(['left', 'right']);
        // A new lineup makes its own markers; none leaves none
        hud.setGhostMarks([{ role: 'pb', share: 0.2 }]);
        expect(marks().map(m => m.dataset.role)).toEqual(['pb']);
        hud.setGhostMarks([]);
        expect(marks()).toHaveLength(0);
    });

    // The ghost strip under the bar (HudRules.ghostStrip): the ride round the rider, wide enough for 10 s of his riding
    // and no less than 200 m nor more than 400 m each way, in 50 m steps that a speed near a step does not flip
    test('the strip\'s window is 10 s of riding each way, held between 200 m and 400 m, and steady near a step', () => {
        expect(HudRules.stripHalf(30, undefined)).toBe(300);
        expect(HudRules.stripHalf(0, undefined)).toBe(200);
        expect(HudRules.stripHalf(NaN, undefined)).toBe(200);
        expect(HudRules.stripHalf(80, undefined)).toBe(400);
        expect(HudRules.stripHalf(27, undefined)).toBe(250);
        // (from 250 m: 29 m/s is 290 m, within a step, so it holds; 31 m/s is 310 m, past a step, so it moves)
        expect(HudRules.stripHalf(29, 250)).toBe(250);
        expect(HudRules.stripHalf(31, 250)).toBe(300);
        expect(HudRules.stripHalf(10, 300)).toBe(200);
    });

    test('a strip readout stands on its pin\'s side of the rider, and two swap only when one passes the other', () => {
        expect(HudRules.readSides([75, 41.7])).toEqual(['right', 'left']);
        expect(HudRules.readSides([30, 60])).toEqual(['left', 'right']);
        // (two on the same side of the rider: the one further on at the right)
        expect(HudRules.readSides([70, 90])).toEqual(['left', 'right']);
        expect(HudRules.readSides([20])).toEqual(['left']);
        expect(HudRules.readSides([50])).toEqual(['right']);
        expect(HudRules.readSides([])).toEqual([]);
    });

    test('a live gap reads in tenths with the split\'s sign and colours: plus and red behind, minus and green ahead', () => {
        expect(HudRules.gapText(1234)).toBe('+1.2');
        expect(HudRules.gapText(-380)).toBe('-0.3');
        expect(HudRules.gapText(62500)).toBe('+1:02');
        expect(HudRules.gapText(NaN)).toBe('');
        expect(['ahead', 'behind', 'even', 'even', 'none'].map((tone, i) => [tone, HudRules.gapTone([-380, 1234, 99, -99, NaN][i])])).toEqual([['ahead', 'ahead'], ['behind', 'behind'], ['even', 'even'], ['even', 'even'], ['none', 'none']]);
    });

    test('the strip puts each ghost at its distance from the rider, held at an end with its gap when it is past it', () => {
        // Both ghosts: the leg record 150 m ahead and 6.1 s up on him, the own best 50 m behind and 2.4 s down
        const both = HudRules.ghostStrip(5000, 300, [{ role: 'lr', s: 5150, gapMs: 6100 }, { role: 'pb', s: 4950, gapMs: -2400 }]);
        expect(both).toEqual([
            { role: 'lr', tag: 'LR', at: 75, out: 0, metres: 150, gap: '+6.1', tone: 'behind' },
            { role: 'pb', tag: 'PB', at: 41.7, out: 0, metres: -50, gap: '-2.4', tone: 'ahead' }
        ]);
        // Past the ends: the pin stays at the end, out ahead (1) or behind (-1), and keeps its gap
        const past = HudRules.ghostStrip(5000, 200, [{ role: 'lr', s: 5900, gapMs: 31000 }, { role: 'pb', s: 4100, gapMs: -28000 }]);
        expect(past.map(p => [p.at, p.out, p.gap, p.tone])).toEqual([[100, 1, '+31.0', 'behind'], [0, -1, '-28.0', 'ahead']]);
        // At an end exactly it is still inside
        expect(HudRules.ghostStrip(5000, 200, [{ role: 'lr', s: 5200, gapMs: 0 }])[0]).toMatchObject({ at: 100, out: 0, tone: 'even' });
        // One ghost: one pin; with no time at the rider's place it shows its distance
        expect(HudRules.ghostStrip(5000, 300, [{ role: 'pb', s: 4880, gapMs: NaN }])).toEqual([{ role: 'pb', tag: 'PB', at: 30, out: 0, metres: -120, gap: '-120 m', tone: 'none' }]);
        // None, or none whose place is known, or no rider's place: no pins, so no strip
        expect(HudRules.ghostStrip(5000, 300, [])).toEqual([]);
        expect(HudRules.ghostStrip(5000, 300, [{ role: 'lr', s: NaN, gapMs: 100 }])).toEqual([]);
        expect(HudRules.ghostStrip(NaN, 300, [{ role: 'lr', s: 5100, gapMs: 100 }])).toEqual([]);
    });

    // The live gap, as a split's: the rider's race time at his place less the time the ghost's trace was there
    test('a ghost\'s course gives the time it reached a place, its last pass after a restart that took it back', () => {
        // 10 m/s from s 0, a sample each 100 ms
        const s = [], ms = [];
        for (let i = 0; i <= 100; i++) { s.push(i); ms.push(i * 100); }
        const straight = HudRules.course(s, ms);
        expect(HudRules.courseTime(straight, 50)).toBe(5000);
        expect(HudRules.courseTime(straight, 50.5)).toBeCloseTo(5050, 6);
        expect(HudRules.courseTime(straight, 0)).toBe(0);
        expect(HudRules.courseTime(straight, -5)).toBeNaN();
        expect(HudRules.courseTime(straight, 100.1)).toBeNaN();
        expect(HudRules.courseTime(HudRules.course([], []), 10)).toBeNaN();
        // A restart at sample 60 (s 60) takes it back to s 40, held 3.1 s (31 samples), then it rides on: s 50 is
        // reached on the second pass, at 6 s + 3.1 s + 1 s
        const back = { s: [...s.slice(0, 61), ...Array.from({ length: 31 }, () => 40), ...Array.from({ length: 61 }, (_, k) => 40 + k)], ms: [] };
        back.ms = back.s.map((_, i) => i * 100);
        const course = HudRules.course(back.s, back.ms);
        expect(HudRules.courseTime(course, 50)).toBe(10200);
        expect(HudRules.courseTime(course, 30)).toBe(3000);
        // (a sample off the road, NaN, takes the next one's place)
        expect(HudRules.courseTime(HudRules.course([0, NaN, 20], [0, 100, 200]), 10)).toBe(50);
        // Behind on the clock: the rider at s 50 at 6.2 s is 1.2 s behind the ghost
        expect(Math.round(6200 - HudRules.courseTime(straight, 50))).toBe(1200);
    });

    test('the strip shows only while a ghost rides, and a frame writes only what changed', () => {
        const strip = document.getElementById('hudGhostStrip');
        const pinsOf = () => Array.from(strip.querySelectorAll('.hud-strip-track .hud-strip-pin'));
        const readsOf = () => Array.from(strip.querySelectorAll('.hud-strip-reads .hud-strip-read'));
        hud.setGhostStrip([], 0);
        expect(strip.hidden).toBe(true);
        const two = HudRules.ghostStrip(5000, 300, [{ role: 'lr', s: 5150, gapMs: 6100 }, { role: 'pb', s: 4950, gapMs: -2400 }]);
        hud.setGhostStrip(two, 300);
        expect(strip.hidden).toBe(false);
        expect(pinsOf().map(p => [p.dataset.role, p.style.getPropertyValue('--at')])).toEqual([['lr', '75%'], ['pb', '41.7%']]);
        // Each readout stands on its pin's side of the rider: the leg record's (ahead) at the right, the own best's at the left
        expect(readsOf().map(r => [r.dataset.role, r.dataset.side, r.textContent, r.querySelector('b').className])).toEqual([['lr', 'right', 'LR+6.1', 'delta-behind'], ['pb', 'left', 'PB-2.4', 'delta-ahead']]);
        // (the rider's dot is drawn over the pins: the track's last child)
        expect(strip.querySelector('.hud-strip-track').lastElementChild.className).toBe('hud-strip-at');
        const [lr] = pinsOf();
        const [lrRead] = readsOf();
        const gapNode = lrRead.querySelector('b').firstChild;
        const setProperty = jest.spyOn(lr.style, 'setProperty');
        hud.setGhostStrip(two, 300);
        expect(setProperty).not.toHaveBeenCalled();
        // Past the end: the pin at 100 % with an arrow on (data-out); the readout keeps its place and its text node
        hud.setGhostStrip(HudRules.ghostStrip(5000, 300, [{ role: 'lr', s: 5400, gapMs: 15000 }, { role: 'pb', s: 4950, gapMs: -2400 }]), 300);
        expect([lr.style.getPropertyValue('--at'), lr.dataset.out, lrRead.textContent]).toEqual(['100%', 'ahead', 'LR+15.0']);
        expect(lrRead.querySelector('b').firstChild).toBe(gapNode);
        expect([pinsOf()[0], readsOf()[0]]).toEqual([lr, lrRead]);
        // One ghost: its own pin and readout; none hides the strip
        hud.setGhostStrip(HudRules.ghostStrip(5000, 300, [{ role: 'pb', s: 4950, gapMs: -2400 }]), 300);
        expect([pinsOf().map(p => p.dataset.role), readsOf().map(r => r.dataset.role)]).toEqual([['pb'], ['pb']]);
        hud.setGhostStrip([], 0);
        expect(strip.hidden).toBe(true);
    });

    test('the strip stands under the bar in the timer\'s panel, and under the panel where the screen is narrow', () => {
        const strip = document.getElementById('hudGhostStrip');
        const panel = document.querySelector('.hud-timer');
        expect(strip.parentElement).toBe(panel);
        expect(strip.previousElementSibling.id).toBe('hudProgress');
        expect(strip.classList.contains('apart')).toBe(false);
        // (a phone held upright: the panel there is about 160 px wide)
        const phone = new Hud(document, fakeWindow('', { [HudRules.STRIP_APART_QUERY]: true }));
        expect(strip.previousElementSibling).toBe(panel);
        expect(strip.classList.contains('apart')).toBe(true);
        expect(phone.el.ghostStrip).toBe(strip);
        // And back when the screen is wide again
        new Hud(document, fakeWindow());
        expect(strip.parentElement).toBe(panel);
        expect(strip.classList.contains('apart')).toBe(false);
    });

    test('the progress of a frame writes only what changed', () => {
        hud.showProgress([0.5]);
        hud.setProgress(0.25, 'km 0.5 / 6.0', 'Stage 2/3 · Mini 2  0:03.2');
        const bar = document.getElementById('hudProgressBar');
        const setProperty = jest.spyOn(bar.style, 'setProperty');
        const km = document.getElementById('hudProgressKm').firstChild;
        hud.setProgress(0.25004, 'km 0.5 / 6.0', 'Stage 2/3 · Mini 2  0:03.2');
        expect(setProperty).not.toHaveBeenCalled();
        expect(document.getElementById('hudProgressKm').firstChild).toBe(km);
        hud.setProgress(0.3, 'km 0.5 / 6.0', 'Stage 2/3 · Mini 2  0:03.3');
        expect(setProperty).toHaveBeenCalledTimes(1);
        expect(document.getElementById('hudStageText').textContent).toBe('Stage 2/3 · Mini 2  0:03.3');
    });

    // The rides as their data has them: the shipped world (the Tremola, and leg 12 ridden against it), and the fixture of
    // three. A stage's stations are its own list in the manifest, turned round for a stage ridden against the ride, as
    // WorldData.useStage gives the game them: the folder's file holds every stage's, and a stage reads only its own
    const json = path => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'));
    const stagesOf = folder => {
        const ride = json(`${folder}/ride.json`), manifest = json(`${folder}/manifest.json`);
        return manifest.stages.map(stage => {
            const dir = stage.dir === -1 ? -1 : 1;
            const at = s => (dir === 1 ? s : Math.round((ride.length - s) * 1000) / 1000);
            const [from, to] = dir === 1 ? [stage.from, stage.to] : [at(stage.to), at(stage.from)];
            const own = Array.isArray(stage.stations) ? stage.stations.map(i => ride.stations[i]) : ride.stations.filter(st => st.stage === stage.id);
            const stations = own.map(st => ({ s: at(st.s) })).sort((a, b) => a.s - b.s);
            stations.forEach((st, i) => { st.kind = i === 0 ? 'start' : i === stations.length - 1 ? 'end' : 'gate'; });
            return { id: stage.id, from, to, stations, gates: stations.slice(1, -1) };
        });
    };

    test('the count and the ticks are the data\'s checkpoints of the stage, whatever their number', () => {
        for (const path of ['world', 'tests/fixtures/world/mini']) {
            const stages = stagesOf(path);
            expect(stages.length).toBeGreaterThan(0);
            for (const stage of stages) {
                const gates = stage.gates;
                expect(gates.length).toBeGreaterThan(0);
                const marks = HudRules.progressMarks(stage.stations, stage.from, stage.to);
                expect({ path, stage: stage.id, marks: marks.length }).toEqual({ path, stage: stage.id, marks: gates.length });
                marks.forEach((share, i) => expect(share).toBeCloseTo((gates[i].s - stage.from) / (stage.to - stage.from), 6));
                // The start, the end and a stage boundary are no checkpoint: no tick at either end of the bar
                marks.forEach(share => { expect(share).toBeGreaterThan(0); expect(share).toBeLessThan(1); });
                hud.showProgress(marks);
                hud.setGates(0, gates.length);
                expect(document.querySelectorAll('#hudProgressMarks i')).toHaveLength(gates.length);
                expect(document.getElementById('hudProgressCount').textContent).toBe(`0/${gates.length}`);
            }
        }
    });

    test('the stage text is absent with one stage and present with three', () => {
        const one = json('world/ride.json');
        const three = json('tests/fixtures/world/mini/ride.json');
        expect(one.stages).toHaveLength(1);
        expect(three.stages).toHaveLength(3);
        hud.showProgress([]);
        hud.setProgress(0.1, 'km 0.1 / 13.2', HudRules.stageLine(1, one.stages.length, one.stages[0].name, 3200));
        expect(document.getElementById('hudStageText').textContent).toBe('');
        hud.setProgress(0.1, 'km 0.1 / 6.0', HudRules.stageLine(2, three.stages.length, three.stages[1].name, 3200));
        expect(document.getElementById('hudStageText').textContent).toBe(`Stage 2/3 · ${three.stages[1].name}  0:03.2`);
        // The start card names the stage the same way
        expect(HudRules.stageLabel(1, one.stages.length, 'Road')).toBe('Road');
        expect(HudRules.stageLabel(1, three.stages.length, 'Road')).toBe('Stage 1/3 · Road');
    });

    // index.html and css/ui.css as they ship
    const page = () => {
        const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
        return new DOMParser().parseFromString(html.replace(/<script[\s\S]*?<\/script>/g, ''), 'text/html');
    };

    test('the page holds one progress element, and the pips and the bar are never shown together', () => {
        const doc = page();
        expect(doc.querySelectorAll('.hud-progress-bar')).toHaveLength(1);
        expect(doc.querySelectorAll('#hudProgressCount')).toHaveLength(1);
        // The stage line of the old HUD, with its own clock and its own marks, is gone
        for (const id of ['hudStage', 'hudStageName', 'hudStageKm', 'hudStageMarks', 'hudStageFill']) expect({ id, found: !!doc.getElementById(id) }).toEqual({ id, found: false });
        const real = new Hud(doc, fakeWindow());
        expect(doc.getElementById('hudProgress').hidden).toBe(true);
        real.showProgress([0.5]);
        expect([doc.getElementById('hudProgress').hidden, doc.getElementById('hudGates').hidden]).toEqual([false, true]);
        real.hideProgress();
        expect([doc.getElementById('hudProgress').hidden, doc.getElementById('hudGates').hidden]).toEqual([true, false]);
        const css = readFileSync(new URL('../../css/ui.css', import.meta.url), 'utf8');
        expect(css).toMatch(/\.hud-gates\[hidden\] \{\s*display: none;/);
        expect(css).toMatch(/\.hud-progress\[hidden\] \{\s*display: none;/);
    });

    test('the bike\'s corner keeps empty, named room for the gear, the revs and the rider mode', () => {
        const doc = page();
        const css = readFileSync(new URL('../../css/ui.css', import.meta.url), 'utf8');
        for (const [id, name] of [['hudGear', 'hud-gear'], ['hudRevs', 'hud-revs'], ['hudMode', 'hud-mode']]) {
            const slot = doc.getElementById(id);
            expect({ id, inCorner: !!slot && !!slot.closest('#hudBike'), empty: !!slot && slot.childNodes.length === 0 }).toEqual({ id, inCorner: true, empty: true });
            expect(css).toMatch(new RegExp(`\\.${name} \\{`));
        }
        expect(doc.getElementById('hudSpeed').closest('#hudBike')).not.toBeNull();
    });

    test('the pause panel brings the key hints back, and a new run or a resume lets them go', () => {
        const hint = document.getElementById('hudHint');
        hud.startRun('Road');
        hud.update(HudRules.HINT_MS, NaN);
        expect(hint.classList.contains('hidden')).toBe(true);
        hud.recallHint(true);
        expect(hint.classList.contains('recall')).toBe(true);
        hud.recallHint(false);
        expect([hint.classList.contains('recall'), hint.classList.contains('hidden')]).toEqual([false, true]);
        hud.recallHint(true);
        hud.startRun('Road');
        expect(hint.classList.contains('recall')).toBe(false);
        const src = read('main.js');
        expect(src).toMatch(/recallHint\(true\)/);
        expect(src).toMatch(/recallHint\(false\)/);
    });

    test('the many-gates pips are smaller and closer in css/ui.css', () => {
        const css = readFileSync(new URL('../../css/ui.css', import.meta.url), 'utf8');
        expect(css).toMatch(/#hudGatePips\[data-many\] \{\s*gap: 2px;/);
        expect(css).toMatch(/#hudGatePips\[data-many\] i \{\s*width: calc\(var\(--fs-meta\) \* 0\.4\);/);
    });

    test('call-outs stack without overlap, cap at CALLOUT_LIMIT, merge repeats and leave on time', () => {
        const box = document.getElementById('callouts');
        hud.callout('Cone hit +50', 'warn', 1000);
        hud.callout('Cone hit +50', 'warn', 1000);
        expect(box.children).toHaveLength(1);
        hud.callout('Flip! +200', 'gold', 1000);
        hud.callout('Near miss +100', 'gold', 1000);
        hud.callout('Speed streak +250', 'gold', 1000);
        expect(box.children).toHaveLength(HudRules.CALLOUT_LIMIT);
        expect(box.lastElementChild.className).toBe('callout tone-gold');
        jest.advanceTimersByTime(1000);
        expect(Array.from(box.children).every(child => child.classList.contains('leaving'))).toBe(true);
        jest.advanceTimersByTime(300);
        expect(box.children).toHaveLength(0);
    });

    test('a new run clears the last run\'s split and call-outs', () => {
        hud.showSplit('<div>CHECKPOINT 1/5</div>');
        hud.callout('Cone hit +50', 'warn', 5000);
        document.body.classList.add('run-over');
        hud.startRun('Leg 1 · Mountain Dawn');
        expect(document.getElementById('splitPopup').classList.contains('show')).toBe(false);
        expect(document.getElementById('callouts').children).toHaveLength(0);
        expect(document.body.classList.contains('run-over')).toBe(false);
    });
});

describe('touch controls', () => {
    const realMatchMedia = window.matchMedia;

    afterEach(() => {
        window.matchMedia = realMatchMedia;
        document.body.innerHTML = '';
        document.body.className = '';
    });

    const stubPointer = coarse => {
        window.matchMedia = query => ({ matches: coarse ? /coarse/.test(query) : /fine/.test(query) });
    };

    test('a desktop gets no on-screen buttons until it is touched', () => {
        stubPointer(false);
        const input = new InputHandler();
        expect(input.virtualControls).toBeNull();
        expect(document.querySelector('.virtual-controls-left')).toBeNull();

        window.dispatchEvent(new Event('touchstart'));
        expect(input.virtualControls).not.toBeNull();
        expect(document.body.classList.contains('touch')).toBe(true);
    });

    test('a phone gets labelled thumb buttons that report their keys', () => {
        stubPointer(true);
        const input = new InputHandler();
        const throttle = document.querySelector('.virtual-button.throttle');
        expect(throttle.getAttribute('aria-label')).toBe('Throttle');
        expect(document.querySelectorAll('.virtual-button')).toHaveLength(5);
        expect(document.querySelector('.virtual-button-camera')).not.toBeNull();

        throttle.dispatchEvent(new Event('touchstart', { cancelable: true }));
        expect(input.virtualControls.getKey('KeyW')).toBe(true);
        expect(throttle.classList.contains('pressed')).toBe(true);
        throttle.dispatchEvent(new Event('touchend', { cancelable: true }));
        expect(input.virtualControls.getKey('KeyW')).toBe(false);
    });
});
