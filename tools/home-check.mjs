#!/usr/bin/env node
// Browser proof for the home screen (.agent/system/ui.md, "The home screen"): the menu at 1024x640, 1440x900 and a
// phone, upright (390x844, touch) and on its side (844x390), on the plain page as a player opens it.
//   - the rider's panel: its parts (the title, the card, the modes, the buttons) meet nowhere, stay on screen, and on
//     a wide window the panel needs no scrolling;
//   - the rider: the chosen bike is drawn inside the stage box, beside the panel, never under it; it follows the
//     rider, bike and outfit chosen (the showcase's bike is the tour system's choice after each step);
//   - the map (RIDE): its parts meet nowhere and stay on screen, every row of the tour has a line with a hit area
//     and every tour row with a line a pin, no two pins and no two place names meet, nor a pin and a name; a closed
//     leg does not ride; the arrow keys step the legs (wide windows).
// A ride goes back to the menu on a fresh page (Game.returnToMenu), so no menu holds what a ride left behind.
// With --out <dir> it saves a picture of each screen, the map with a leg hovered among them.
//
//   node tools/home-check.mjs [--out <dir>] [--only 1024x640,1440x900,side,phone] [--chrome <path>] [--software]
//
// Drawn by the graphics card: the riders stand in a ride's own world, which a software renderer (--software) takes
// minutes over.
//
// Chrome: --chrome <path>, else TWISTY_CHROME, else puppeteer's own. Never lets a page reach production.
// Exit: 0 every check held, 1 a check failed, 2 no Chrome.
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
// (identitytoolkit, securetoken and firebaseapp.com: the player's sign-in, js/account.js, never made on the live project)
const BLOCKED_HOSTS = ['cloudfunctions.net', 'firebasedatabase.app', 'firebaseio.com', 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com', 'firebaseapp.com'];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream' };
const SIZES = {
    '1024x640': { width: 1024, height: 640, deviceScaleFactor: 1 },
    '1440x900': { width: 1440, height: 900, deviceScaleFactor: 1 },
    side: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true },
    phone: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
};

const argv = process.argv.slice(2);
const option = name => {
    const at = argv.indexOf(`--${name}`);
    return at >= 0 ? argv[at + 1] : undefined;
};
const outDir = option('out');
const only = option('only') ? option('only').split(',') : Object.keys(SIZES);
const gpu = !argv.includes('--software');
if (outDir) mkdirSync(outDir, { recursive: true });

function chromePath() {
    const candidate = option('chrome') || process.env.TWISTY_CHROME || process.env.PUPPETEER_EXECUTABLE_PATH;
    if (candidate) return candidate;
    try {
        return puppeteer.executablePath();
    } catch {
        process.stderr.write('Set TWISTY_CHROME or run: npx puppeteer browsers install chrome\n');
        process.exit(2);
    }
}

function startServer() {
    const server = createServer((req, res) => {
        const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
        const file = join(root, path === '/' ? 'index.html' : path);
        if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) {
            res.writeHead(404).end();
            return;
        }
        res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
        createReadStream(file).pipe(res);
    });
    return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)));
}

const pause = ms => new Promise(done => setTimeout(done, ms));

// Boxes that must not meet and must stay on screen; `inside` names a box each must keep within
function layout(pairs) {
    const problems = [];
    const box = (selector) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return null;
        const r = el.getBoundingClientRect();
        return r.width < 1 || r.height < 1 ? null : r;
    };
    const meet = (a, b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const shown = pairs.items.map(s => [s, box(s)]).filter(([, r]) => r);
    for (const [s, r] of shown) {
        if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) problems.push(`${s} leaves the screen (${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)})`);
    }
    for (let i = 0; i < shown.length; i++) {
        for (let j = i + 1; j < shown.length; j++) {
            if (meet(shown[i][1], shown[j][1])) problems.push(`${shown[i][0]} meets ${shown[j][0]}`);
        }
    }
    // Groups of many (pins, names): none meets another of any group listed
    const many = (pairs.many || []).flatMap(s => [...document.querySelectorAll(s)].filter(el => !el.hidden).map((el, k) => [`${s}[${k}] ${el.textContent.trim()}`, el.getBoundingClientRect()]));
    for (let i = 0; i < many.length; i++) {
        for (let j = i + 1; j < many.length; j++) {
            if (meet(many[i][1], many[j][1])) problems.push(`${many[i][0]} meets ${many[j][0]}`);
        }
    }
    if (pairs.within) {
        const frame = box(pairs.within);
        for (const [s, r] of many) {
            if (frame && (r.left < frame.left - 0.5 || r.right > frame.right + 0.5 || r.top < frame.top - 0.5 || r.bottom > frame.bottom + 0.5)) problems.push(`${s} leaves ${pairs.within}`);
        }
    }
    if (pairs.noScroll) {
        const el = document.querySelector(pairs.noScroll);
        if (el && el.scrollHeight > el.clientHeight + 1) problems.push(`${pairs.noScroll} needs scrolling (${el.scrollHeight} px in ${el.clientHeight})`);
    }
    return problems;
}

// The focused bike, projected: its screen box lies inside the stage box, and it is the rider, bike and outfit chosen
function riderCheck() {
    const problems = [];
    const g = window.game, tour = g.tourSystem;
    const order = tour.riderDisplayOrder();
    const rider = order[tour.riderFocusIndex];
    if (g.showcaseFocusId !== rider.id) problems.push(`the stage shows ${g.showcaseFocusId}, the panel ${rider.id}`);
    const bike = g.showcaseBikes && g.showcaseBikes[rider.id];
    if (!bike) return [...problems, 'no bike on the stage'];
    // The detailed models alone, one rider on one stand: never a procedural or a light bike drawn, never two
    const drawn = Object.entries(g.showcaseBikes).filter(([, v]) => v.group.visible && v.group.parent);
    if (drawn.length !== 1 || drawn[0][0] !== rider.id) problems.push(`the stage draws ${drawn.map(([id]) => id).join(', ') || 'nothing'}, not ${rider.id} alone`);
    drawn.forEach(([id, v]) => { if (!v.modelled || v.far) problems.push(`${id} is drawn as a ${v.far ? 'light' : 'procedural'} model`); });
    // The place they stand in (js/garage.js) is in, and the plain stand it replaces is not drawn
    const place = g.garagePlace;
    if (!place || !place.shown || !place.env.group.visible) problems.push('the place is not drawn round the rider');
    if (g.showcaseExtras.some(o => o.visible)) problems.push('the plain stand is drawn in the place');
    // (a car chosen over the bike has no rider's outfit and no two tyres in line: its own wheels are its model's)
    if (bike.isCar) return tour.getSelectedCar(rider.id) ? problems : [...problems, 'a car is on the stage and none is chosen'];
    if (tour.getSelectedCar(rider.id)) problems.push(`the car ${tour.getSelectedCar(rider.id)} is chosen and a bike is on the stage`);
    if (tour.riderTierFor(rider.id) === 'lit') {
        if (bike.model !== tour.getSelectedBike(rider.id)) problems.push(`the stage's bike is ${bike.model}, the chosen ${tour.getSelectedBike(rider.id)}`);
        const outfit = tour.getSelectedOutfit(rider.id);
        if (outfit && bike.outfit && bike.outfit.id !== outfit) problems.push(`the stage's outfit is ${bike.outfit.id}, the chosen ${outfit}`);
    }
    const stage = document.querySelector('.home-stage').getBoundingClientRect();
    if (stage.width < 48 || stage.height < 48) return [...problems, `the stage box is ${Math.round(stage.width)}x${Math.round(stage.height)}`];
    // (the bike itself, without the dark patches under it)
    const box = new THREE.Box3(), tyres = { front: null, rear: null }, low = new THREE.Vector3(), part = new THREE.Box3();
    bike.group.updateMatrixWorld(true);
    bike.group.traverse((o) => {
        if (!o.isMesh || o.userData.contactShadow) return;
        // (every vertex: a turned wheel's box is larger than the wheel)
        part.setFromObject(o, true);
        box.union(part);
        for (let up = o; up; up = up.parent) {
            const end = up === bike.frontWheel ? 'front' : up === bike.rearWheel ? 'rear' : null;
            if (end && (!tyres[end] || part.min.y < tyres[end].y)) tyres[end] = part.getCenter(low).clone().setY(part.min.y);
        }
    });
    for (const [end, at] of Object.entries(tyres)) {
        const off = at && place && place.env ? at.y - place.env.ground.groundY(at.x, at.z, null) : NaN;
        if (!(Math.abs(off) < 0.01)) problems.push(`the ${end} tyre is ${off.toFixed(3)} m off the ground`);
    }
    g.camera.updateMatrixWorld();
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const cx of [box.min.x, box.max.x]) for (const cy of [box.min.y, box.max.y]) for (const cz of [box.min.z, box.max.z]) {
        const p = new THREE.Vector3(cx, cy, cz).project(g.camera);
        const sx = (p.x + 1) / 2 * innerWidth, sy = (1 - p.y) / 2 * innerHeight;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    // The box's corners overstate the bike seen from a quarter: 10% of the stage is allowed past its edge
    const slack = 0.1;
    if (x0 < stage.left - stage.width * slack || x1 > stage.right + stage.width * slack || y0 < stage.top - stage.height * slack || y1 > stage.bottom + stage.height * slack) {
        problems.push(`the bike (${Math.round(x0)}..${Math.round(x1)}, ${Math.round(y0)}..${Math.round(y1)}) is not inside the stage (${Math.round(stage.left)}..${Math.round(stage.right)}, ${Math.round(stage.top)}..${Math.round(stage.bottom)})`);
    }
    if ((x1 - x0) < stage.width * 0.3 && (y1 - y0) < stage.height * 0.3) problems.push('the bike is drawn small in its stage');
    return problems;
}

// The map's rules that hold at any size: every tour row has a line and a hit area, every tour row with a line its
// pin, and nothing for a leg shipped before the tour; the closed legs are marked so
function mapRows() {
    const problems = [];
    const rows = WorldLegs.LIST.filter(l => l.n);
    for (const leg of rows) {
        const group = document.querySelector(`#world-legs .map-leg[data-leg="${leg.id}"]`);
        if (!group) { problems.push(`leg ${leg.n} has no line`); continue; }
        const hit = group.querySelector('.map-hit');
        if (!hit || getComputedStyle(hit).pointerEvents !== 'stroke' || parseFloat(getComputedStyle(hit).strokeWidth) < 12) problems.push(`leg ${leg.n} has no hit area`);
        if (!document.querySelector(`#world-legs .map-pin[data-leg="${leg.id}"]`)) problems.push(`leg ${leg.n} has no pin`);
    }
    for (const leg of WorldLegs.LIST.filter(l => !l.n)) {
        if (document.querySelector(`#world-legs [data-leg="${leg.id}"]`)) problems.push(`the earlier leg ${leg.id} is on the map`);
    }
    return problems;
}

async function run(browser, port, name) {
    const viewport = SIZES[name];
    const failures = [];
    const errors = [];
    // The browser's own first tab, in front: a second tab would be in the background, where frames stall
    const [page] = await browser.pages();
    await page.bringToFront();
    page.removeAllListeners('request');
    page.removeAllListeners('pageerror');
    page.setDefaultNavigationTimeout(120000);
    page.setDefaultTimeout(60000);
    await page.setViewport(viewport);
    await page.setRequestInterception(true);
    page.on('request', request => {
        const target = new URL(request.url());
        if (BLOCKED_HOSTS.some(host => target.hostname.endsWith(host))) request.abort();
        else request.continue();
    });
    page.on('pageerror', error => errors.push(error.message));
    // (this page has no sign-in: a stand-in account shows the corner a guest sees)
    await page.evaluateOnNewDocument(() => {
        const watchers = new Set(), status = { state: 'anonymous', reason: '', google: false, busy: false };
        const account = {
            status: () => status, blockedReason: () => '', ready: async () => null,
            watch(fn) { watchers.add(fn); return () => watchers.delete(fn); },
            async signInWithGoogle() { status.state = 'google'; status.google = true; watchers.forEach(fn => fn(status)); return { ok: true }; }
        };
        Object.defineProperty(window, 'playerAccount', { get: () => account, set() {} });
    });
    // (nor the online boards: rows of a stand-in service, one leg still empty)
    await page.evaluateOnNewDocument(() => {
        let service = null;
        const names = ['ALP', 'BEX', 'CORSO', 'DOT', 'EMBER', 'FLINT'], bikes = ['bike18_ybr125', 'bike02_speed_triple'];
        const stand = { fetchLeaderboard: async (id, limit) => ({
            success: true, ghosts: [],
            entries: id.includes('disentis-bunker') ? [] : Array.from({ length: Math.min(limit, 34) }, (_, i) => ({ rank: i + 1, playerName: names[(i * 5 + id.length) % (3 + id.length % 4)], totalTime: 412345 + id.length * 9000 + i * 3217, bike: bikes[i % 2], verified: i % 3 === 0, restarts: 0 }))
        }) };
        window.addEventListener('DOMContentLoaded', () => { service = Boards.mount; Boards.mount = box => service(box, stand); Boards.stand = stand; });
    });
    await page.goto(`http://127.0.0.1:${port}/${gpu ? '' : '?webgl'}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction('window.game && window.game.showcaseBikes && document.querySelector(".tour-selector-overlay")', { timeout: 120000, polling: 250 });
    if (!gpu) await page.evaluate(() => { window.game.renderer.setPixelRatio(0.5); });
    if (viewport.hasTouch) await page.evaluate(() => document.body.classList.add('touch'));
    const shot = async (label) => { if (outDir) await page.screenshot({ path: join(outDir, `${name}-${label}.png`) }); };
    const check = (label, problems) => problems.forEach(p => failures.push(`${label}: ${p}`));
    const wide = !viewport.hasTouch;
    // A phone on its side has the wide layout: its choices all in view, no scrolling
    const flat = viewport.width > viewport.height;
    // The modelled bike is fetched on focus: give it time, then let the camera settle
    const settle = async () => { await page.waitForFunction(() => { const g = window.game; const v = g.showcaseBikes && g.showcaseBikes[g.showcaseFocusId]; return !!v && !!v.modelled && !!g.garagePlace && g.garagePlace.shown; }, { timeout: 60000, polling: 200 }).catch(() => null); await pause(1500); };
    // The arrows, or on a phone, which has none, the riders' own tiles
    const step = async (by) => {
        if (wide) return page.click(by > 0 ? '#riderNextBtn' : '#riderPrevBtn');
        return page.evaluate((d) => { const tiles = [...document.querySelectorAll('.rider-tile')]; tiles[tiles.findIndex(t => t.classList.contains('on')) + d].click(); }, by);
    };
    await settle();
    const panelItems = ['.home .tour-title', '#homeAccount', '#homePodium', '.home-roster', '.home .showcase-info', '#gameModeRow', '#riderModeRow', '.home .home-go'];
    // (a phone's choices scroll, its buttons at their foot: read at the end of the scroll, its parts must not meet)
    if (!flat) await page.evaluate(() => { const panel = document.querySelector('.home .character-select-screen'); panel.scrollTop = panel.scrollHeight; });
    check('home panel', await page.evaluate(layout, { items: flat ? panelItems : [], many: flat ? [] : panelItems.slice(3), noScroll: flat ? '.home .character-select-screen' : null }));
    if (!flat) {
        await shot('home-foot');
        await page.evaluate(() => { document.querySelector('.home .character-select-screen').scrollTop = 0; });
    }
    check('home rider', await page.evaluate(riderCheck));
    await shot('home');
    await shot('rider-1');

    // The podium, and every leg's board behind its button
    await page.waitForFunction(() => document.querySelector('#homePodium').dataset.state === 'ready', { timeout: 10000 }).catch(() => failures.push('podium: it never filled'));
    const podium = await page.evaluate(() => [...document.querySelectorAll('.podium-name')].map(el => el.textContent));
    const want = await page.evaluate(async () => Boards.standings((await Boards.load(Boards.stand)).rows).slice(0, 3).map(r => r.name));
    if (podium.join() !== want.join()) failures.push(`podium: it shows ${podium}, the points say ${want}`);
    await page.click('#boardsBtn');
    await page.waitForSelector('#leaderboards .boards-table', { timeout: 10000 });
    check('boards', await page.evaluate(layout, { items: ['.boards-tabs', '.boards-name', '.boards-note', '.boards-list', '.boards .finish-buttons'] }));
    await pause(500);
    await shot('boards-all');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelectorAll('#leaderboards tbody tr').length === 34, { timeout: 10000 }).catch(() => failures.push('boards: leg 1 does not show its 34 rows'));
    await shot('boards-leg');
    await page.evaluate(() => document.querySelector('.boards-tab:last-child').click());
    await page.waitForFunction(() => /record is free/.test(document.querySelector('.boards-list').textContent), { timeout: 10000 }).catch(() => failures.push('boards: an empty leg does not say so'));
    await page.keyboard.press('Escape');
    if (await page.evaluate(() => !!document.getElementById('leaderboards'))) failures.push('boards: Escape left them open');

    // Every rider in turn, locked ones included (dimmed or a silhouette, still the detailed model)
    const riders = await page.evaluate(() => window.game.tourSystem.riderDisplayOrder().length);
    for (let k = 1; k < riders; k++) {
        await step(1);
        await settle();
        check(`rider ${k + 1}`, await page.evaluate(riderCheck));
        await shot(`rider-${k + 1}`);
    }
    for (let k = 1; k < riders; k++) await step(-1);
    await settle();
    check('rider 1 again', await page.evaluate(riderCheck));

    // The rider follows each choice: the next rider, a bike up and down, an outfit
    await step(1);
    await settle();
    check('next rider', await page.evaluate(riderCheck));
    await step(-1);
    await settle();
    const steps = await page.evaluate(() => ({ bike: !!document.querySelector('#bikeNextBtn:not([disabled])'), outfit: !!document.querySelector('#outfitNextBtn:not([disabled])') }));
    if (steps.outfit) {
        // (clear of the buttons that stay at a phone's foot)
        await page.evaluate(() => document.querySelector('#outfitNextBtn').scrollIntoView({ block: 'center' }));
        await page.click('#outfitNextBtn');
        await settle();
        check('next outfit', await page.evaluate(riderCheck));
        await shot('home-outfit');
    }
    if (steps.bike) {
        await page.click('#bikeNextBtn');
        await settle();
        check('next bike', await page.evaluate(riderCheck));
    }

    // The map
    await page.click('#riderContinueBtn');
    await page.waitForFunction(() => document.querySelector('#world-legs .map-pin'), { timeout: 10000 });
    await page.waitForFunction(() => { const img = document.querySelector('#world-legs .map-relief'); return img && img.getAttribute('href'); }, { timeout: 30000, polling: 200 }).catch(() => failures.push('map: the relief was never drawn'));
    await pause(800);
    check('map rows', await page.evaluate(mapRows));
    check('map', await page.evaluate(layout, { items: ['#world-legs .map-head', '#world-legs .map-box', '#world-legs .map-card', '#world-legs .map-go'] }));
    check('map pins and names', await page.evaluate(layout, { items: [], many: ['#world-legs .map-pin', '#world-legs .map-place'], within: '#world-legs .map-frame' }));
    if (wide) check('map beside the rider', await page.evaluate(riderCheck));
    await shot('map');
    // Hover: a leg not yet built shows in the card as coming later; an open one with its numbers
    const hover = async (id, label) => {
        // (a phone's map pans: the pin is brought into view first, as a player would)
        const point = await page.evaluate(sel => { const el = document.querySelector(sel); if (!el) return null; el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, `#world-legs .map-pin[data-leg="${id}"]`);
        if (!point) { failures.push(`map: no pin for ${id}`); return; }
        if (viewport.hasTouch) await page.touchscreen.tap(point.x, point.y);
        else await page.mouse.move(point.x, point.y);
        await pause(300);
        const card = await page.evaluate(() => ({ name: document.querySelector('#world-legs .map-name').textContent, state: document.querySelector('#world-legs .map-state').textContent, stats: [...document.querySelectorAll('#world-legs .map-stat dd')].map(d => d.textContent) }));
        if (!card.name || card.stats.some(s => !s)) failures.push(`map: hovering ${id} shows an empty card`);
        await shot(label);
        return card;
    };
    // A tap on the selected open leg starts a ride. When all the legs have been built, choose a locked one
    // before tapping the first leg so that we still exercise a closed pin and return to an open card.
    const locked = await page.evaluate(() => WorldLegs.LIST.find(l => l.n && !l.planned && !WorldLegs.isOpen(l.id)));
    if (locked) {
        const card = await hover(locked.id, 'map-locked');
        if (card && !/^Finish leg \d+ to open$/.test(card.state)) failures.push(`map: locked leg says "${card.state}"`);
        if (!viewport.hasTouch) await page.click(`#world-legs .map-pin[data-leg="${locked.id}"]`);
        await page.click(`#world-legs .map-pin[data-leg="${locked.id}"]`);
        const closed = await page.evaluate(id => {
            const ride = document.querySelector('#world-legs .map-ride');
            return ride && ride.dataset.leg === id && ride.disabled;
        }, locked.id);
        if (!closed) failures.push('map: a locked leg could be ridden');
    }
    const planned = await page.evaluate(() => (WorldLegs.LIST.find(l => l.planned) || {}).id);
    if (planned) {
        const card = await hover(planned, 'map-hover-later');
        if (card && card.state !== 'Coming later') failures.push(`map: a leg not built says "${card.state}"`);
        // A leg not built does not ride: chosen, RIDE is off, and a second click rides nothing
        if (!viewport.hasTouch) await page.click(`#world-legs .map-pin[data-leg="${planned}"]`);
        await page.click(`#world-legs .map-pin[data-leg="${planned}"]`);
        const still = await page.evaluate(() => ({ open: !!document.getElementById('world-legs'), ride: document.querySelector('#world-legs .map-ride').disabled }));
        if (!still.open || !still.ride) failures.push('map: a leg not built could be ridden');
    }
    const first = await hover('airolo-lookout', 'map-hover');
    if (!first || first.state !== 'Open') failures.push('map: the first leg is not open');
    if (wide) {
        // The keys: right steps to the next leg, left back, through the dialog stack
        const before = await page.evaluate(() => document.getElementById('world-legs').mapState().chosen);
        await page.keyboard.press('ArrowRight');
        const after = await page.evaluate(() => document.getElementById('world-legs').mapState().chosen);
        await page.keyboard.press('ArrowLeft');
        const back = await page.evaluate(() => document.getElementById('world-legs').mapState().chosen);
        const want = await page.evaluate((id) => { const list = WorldLegs.LIST; return list[Math.min(list.length - 1, list.findIndex(l => l.id === id) + 1)].id; }, before);
        if (after !== want || back !== before) failures.push(`map: the arrow keys stepped ${before} -> ${after} -> ${back}, want ${want} and back`);
    }
    // Back to the rider
    await page.click('#world-legs .map-back');
    await pause(400);
    if (await page.evaluate(() => !!document.getElementById('world-legs'))) failures.push('map: Back left the map open');

    // The Google button signs in from the page itself
    const corner = () => page.evaluate(() => { const box = document.querySelector('#homeAccount'); return [...box.querySelectorAll('button')].filter(el => el.offsetWidth).map(el => el.textContent.trim()).join('|'); });
    if (await corner() !== 'Sign in with Google') failures.push(`account: a guest sees "${await corner()}"`);
    await page.click('#homeAccount .google-btn');
    if (await corner() !== '✓ Signed in') failures.push(`account: signed in, it says "${await corner()}"`);
    await shot('home-signed');

    // A ride that won a rider and a bike: the page opens on the reveal, the rider first, then the bike, and RIDE IT NOW
    // goes on to the map with that bike in hand
    await page.evaluate(() => {
        const tour = window.game.tourSystem;
        tour.markWorldLegFinished('airolo-lookout');
        tour.markRideFinished('alex', tour.getSelectedBike('alex'));
    });
    await page.goto(`http://127.0.0.1:${port}/${gpu ? '' : '?webgl'}`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction('window.game && window.game.showcaseBikes && document.getElementById("unlockReveal")', { timeout: 120000, polling: 100 });
    const lit = async () => {
        await page.waitForFunction(() => { const v = window.game.showcaseBikes[window.game.showcaseFocusId]; return v && v.modelled && v.group.visible; }, { timeout: 60000, polling: 50 });
        await shot(`reveal-dark-${await page.evaluate(() => window.game.showcaseFocusId)}`);
        await page.waitForFunction(() => document.body.classList.contains('reveal-lit'), { timeout: 60000, polling: 50 });
        await pause(2600);
        return page.evaluate(() => ({ rider: window.game.showcaseFocusId, name: document.querySelector('.reveal-name').textContent, kind: document.querySelector('.reveal-kind').textContent, bike: window.game.showcaseBikes[window.game.showcaseFocusId].model }));
    };
    const one = await lit();
    if (one.rider !== 'tim' || one.kind !== 'NEW RIDER UNLOCKED') failures.push(`reveal: first ${JSON.stringify(one)}`);
    check('reveal', await page.evaluate(layout, { items: ['.reveal-head', '.reveal-foot'] }));
    await shot('reveal-1');
    await page.click('[data-reveal-go]');
    await page.waitForFunction(() => window.game.showcaseFocusId === 'alex', { timeout: 10000 });
    await page.waitForFunction(() => !document.body.classList.contains('reveal-lit'), { timeout: 60000, polling: 50 });
    const two = await lit();
    const second = await page.evaluate(() => CHARACTERS.find(c => c.id === 'alex').bikes[1]);
    if (two.rider !== 'alex' || two.bike !== second || two.kind !== 'NEW BIKE UNLOCKED') failures.push(`reveal: then ${JSON.stringify(two)}`);
    await page.waitForFunction(() => window.game.garagePlace && window.game.garagePlace.shown, { timeout: 60000, polling: 100 });
    check('reveal rider', await page.evaluate(riderCheck));
    await shot('reveal-2');
    await page.click('[data-reveal-later]');
    await settle();
    check('after the reveal', await page.evaluate(riderCheck));
    await shot('home-won');
    if (await page.evaluate(() => localStorage.getItem('twistyReveals'))) failures.push('reveal: it would be shown again');

    return [...failures, ...errors.map(e => `page error: ${e}`)];
}

const server = await startServer();
const port = server.address().port;
const renderer = gpu ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const launch = () => puppeteer.launch({ protocolTimeout: 300000, executablePath: chromePath(), headless: 'new', args: ['--no-sandbox', ...renderer, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
let failed = 0;
try {
    // A fresh browser for each size: a phone's viewport on a page that rode a leg does not load cleanly
    for (const name of only) {
        if (!SIZES[name]) continue;
        const browser = await launch();
        const failures = await run(browser, port, name).catch(error => [`error: ${error.message.split('\n')[0]}`]);
        await browser.close().catch(() => {});
        failed += failures.length ? 1 : 0;
        process.stderr.write(`${failures.length ? 'FAIL' : 'ok  '} ${name}${failures.length ? `\n      ${failures.join('\n      ')}` : ''}\n`);
    }
} finally {
    server.close();
}
process.stderr.write(`${failed} of ${only.length} sizes failed${outDir ? `; pictures in ${outDir}` : ''}\n`);
process.exit(failed ? 1 : 0);
