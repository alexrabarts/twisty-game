// The player's game account in the real page (js/account.js), against the Firebase Authentication emulator.
//
//   node tools/account-check.mjs [--gpu] [--out <dir>] [--chrome <path>]
//
// Starts the auth emulator (`firebase emulators:start --only auth --project demo-twisty`, port 9099; it needs no Java)
// unless one answers already, serves the repo, and loads the game with `?emulator`. The page's js/firebase-config.js is
// served with the demo project in place of the live one. The callables (localhost:5001) are answered here by the
// real handlers (functions/lib) on a memory database, with context.auth read from the ID token the Firebase client
// sends. Every Google host but the script and font CDNs is aborted: nothing reaches the live project.
//
// Checks: the anonymous sign-in on load; a run's start carries the account (the server sees its uid); the settings'
// Account section; the name entry's account line; a Google link (a credential the emulator takes) keeps the uid and
// marks the run verified; deleteMyData removes the account's rows and the account, and the page gets a new one; a page
// whose sign-in cannot reach the service rides on, and its name entry says why. Screenshots at 1280x800 and 390x844 go
// to --out. Exit 0 ok, 1 failures, 2 no Chrome or no emulator.
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const require = createRequire(import.meta.url);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const { createHandlers } = require('../functions/lib/handlers.js');
const { createMemoryDb } = require('../functions/test/support/memory-db.js');

const PROJECT = 'demo-twisty';
const AUTH_HOST = '127.0.0.1:9099';
// The live project's hosts, and every Google host the page has no need of
const BLOCKED_HOSTS = ['cloudfunctions.net', 'firebasedatabase.app', 'firebaseio.com', 'identitytoolkit.googleapis.com', 'securetoken.googleapis.com', 'firebaseapp.com', 'googleapis.com'];
const ALLOWED_GOOGLE = ['fonts.googleapis.com'];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream' };
const argv = process.argv.slice(2);
const option = name => { const at = argv.indexOf(`--${name}`); return at >= 0 ? argv[at + 1] : undefined; };
const out = option('out');
const pause = ms => new Promise(done => setTimeout(done, ms));
const failures = [];
const check = (ok, text) => {
    process.stdout.write(`  ${ok ? 'ok  ' : 'FAIL'} ${text}\n`);
    if (!ok) failures.push(text);
};

function chromePath() {
    const candidate = option('chrome') || process.env.TWISTY_CHROME || process.env.PUPPETEER_EXECUTABLE_PATH;
    if (candidate) return candidate;
    try { return puppeteer.executablePath(); } catch {
        process.stderr.write('Set TWISTY_CHROME or run: npx puppeteer browsers install chrome\n');
        process.exit(2);
    }
}

async function authUp() {
    try {
        const reply = await fetch(`http://${AUTH_HOST}/`);
        return reply.ok;
    } catch {
        return false;
    }
}

// The emulator, started here when none answers; stopped at the end
let emulator = null;
if (!(await authUp())) {
    emulator = spawn('firebase', ['emulators:start', '--only', 'auth', '--project', PROJECT], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let log = '';
    emulator.stdout.on('data', d => { log += d; });
    emulator.stderr.on('data', d => { log += d; });
    for (let i = 0; i < 120 && !(await authUp()); i++) await pause(500);
    if (!(await authUp())) {
        process.stderr.write(`The auth emulator did not start:\n${log.slice(-2000)}\n`);
        try { process.kill(-emulator.pid); } catch { /* gone */ }
        process.exit(2);
    }
}
const stopEmulator = () => { if (emulator) try { process.kill(-emulator.pid, 'SIGINT'); } catch { /* gone */ } };

// The emulator's own REST: delete an account (what firebase-admin's deleteUser does against it)
async function emulatorDeleteUser(uid) {
    const reply = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:delete`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId: uid })
    });
    if (!reply.ok) throw new Error(`delete ${uid}: ${reply.status}`);
}
async function emulatorHasUser(uid) {
    const reply = await fetch(`http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ localId: [uid] })
    });
    const body = await reply.json();
    return Array.isArray(body.users) && body.users.length > 0;
}

// The server: the real handlers on a memory database. The emulator's ID tokens are unsigned JWTs; the claims are read
// as the Functions runtime reads a verified token
class HttpsError extends Error {
    constructor(code, message) { super(message); this.code = code; }
}
const db = createMemoryDb();
const handlers = createHandlers({ db, HttpsError, deleteUser: emulatorDeleteUser });
const seen = [];
function contextOf(header) {
    const token = /^Bearer (.+)$/.exec(header || '');
    if (!token) return {};
    const claims = JSON.parse(Buffer.from(token[1].split('.')[1], 'base64url').toString('utf8'));
    return { auth: { uid: claims.user_id || claims.sub, token: claims } };
}
const STATUS = { 'invalid-argument': 400, 'unauthenticated': 401, 'permission-denied': 403, 'not-found': 404, 'failed-precondition': 400, 'resource-exhausted': 429, 'deadline-exceeded': 504 };
const STATUS_NAME = code => String(code).toUpperCase().replace(/-/g, '_');

// The page's config: the demo project, so the SDK and the emulator agree, and nothing names the live one
const configSource = readFileSync(join(root, 'js/firebase-config.js'), 'utf8')
    .replace(/projectId: "[^"]*"/, `projectId: "${PROJECT}"`)
    .replace(/authDomain: "[^"]*"/, `authDomain: "${PROJECT}.firebaseapp.com"`)
    .replace(/databaseURL: "[^"]*"/, `databaseURL: "http://127.0.0.1:9000?ns=${PROJECT}"`)
    .replace(/storageBucket: "[^"]*"/, `storageBucket: "${PROJECT}.appspot.com"`)
    .replace(/apiKey: "[^"]*"/, 'apiKey: "demo-key"');
// (the comments may name it; no line of code may)
if (configSource.split('\n').some(line => !/^\s*(\/\/|\*|\/\*)/.test(line) && /twisty-game-leaderboard/.test(line))) {
    process.stderr.write('The page config still names the live project\n');
    stopEmulator();
    process.exit(2);
}

const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const file = join(root, path === '/' ? 'index.html' : path);
    if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(file).pipe(res);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const port = server.address().port;

// The callables at the emulator's address (the page's useEmulator('localhost', 5001)): a server of its own, so the
// CORS preflight of a call with an ID token is answered as the functions emulator answers it
const callables = createServer(async (req, res) => {
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('access-control-allow-headers', '*');
    res.setHeader('access-control-allow-methods', 'POST, OPTIONS');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    let body = '';
    for await (const chunk of req) body += chunk;
    const name = new URL(req.url, 'http://x').pathname.split('/').pop();
    const context = contextOf(req.headers.authorization);
    seen.push({ name, uid: context.auth ? context.auth.uid : null, provider: context.auth ? context.auth.token.firebase.sign_in_provider : null });
    try {
        if (typeof handlers[name] !== 'function') throw new HttpsError('not-found', `no callable ${name}`);
        const result = await handlers[name](JSON.parse(body || '{}').data, context);
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ result: result === undefined ? null : result }));
    } catch (error) {
        res.writeHead(STATUS[error.code] || 500, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { status: STATUS_NAME(error.code || 'internal'), message: error.message } }));
    }
});
try {
    await new Promise((done, fail) => { callables.once('error', fail); callables.listen(5001, done); });
} catch (error) {
    process.stderr.write(`Port 5001 is taken (${error.code}): the page's callables go there\n`);
    server.close();
    stopEmulator();
    process.exit(2);
}

// (--gpu draws on this machine's graphics card: the front page's stage drawn in software on a busy machine holds the
// page for longer than the sign-in may take, PlayerAccount.READY_MS, and the sign-in read as failed)
const renderer = argv.includes('--gpu') ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await puppeteer.launch({ protocolTimeout: 300000, executablePath: chromePath(), headless: 'new', args: ['--no-sandbox', ...renderer] });
const blocked = [];

async function openGame(viewport, { authDown = false } = {}) {
    // A page without the sign-in service starts in a context of its own: the first page's account is kept in its
    // origin's IndexedDB, and a page that finds it signs in without the service
    const context = authDown ? await browser.createBrowserContext() : browser;
    const page = await context.newPage();
    await page.setViewport(viewport);
    await page.setRequestInterception(true);
    page.on('request', async request => {
        const url = new URL(request.url());
        if ((url.host === AUTH_HOST || url.host === 'localhost:9099') && authDown) return request.abort('internetdisconnected');
        if (url.host === AUTH_HOST || url.host === 'localhost:9099') return request.continue();
        if (url.pathname === '/js/firebase-config.js' && url.host === `127.0.0.1:${port}`) return request.respond({ status: 200, contentType: 'text/javascript', body: configSource });
        if (BLOCKED_HOSTS.some(host => url.hostname.endsWith(host)) && !ALLOWED_GOOGLE.includes(url.hostname)) {
            blocked.push(request.url());
            return request.abort();
        }
        return request.continue();
    });
    page.on('pageerror', error => failures.push(`page error: ${error.message}`));
    await page.goto(`http://127.0.0.1:${port}/?emulator&webgl`, { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction('window.game && window.playerAccount', { timeout: 120000, polling: 250 });
    return page;
}

const shot = async (page, name) => {
    if (!out) return;
    mkdirSync(out, { recursive: true });
    await page.screenshot({ path: join(out, `${name}.png`) });
};

// No part of an open dialog wider than the screen
const fits = page => page.evaluate(() => {
    const wide = [...document.querySelectorAll('#settings *, #leaderboardEntryOverlay.active *')].filter(el => el.getBoundingClientRect().right > window.innerWidth + 1);
    return wide.length === 0 && document.documentElement.scrollWidth <= window.innerWidth;
});

// A run of an unknown board (protocol 1: 5 gates), from the page's own service; its result
const ride = page => page.evaluate(async () => {
    const service = window.game.leaderboardService;
    const started = await service.startRun('account-check-leg');
    if (started !== true) return { started };
    for (let i = 0; i < 5; i++) service.recordCheckpoint(i, (i + 1) * 20000);
    return service.submitRun('TEST');
});

const status = page => page.evaluate(() => ({ ...window.playerAccount.status(), uid: window.playerAccount.user ? window.playerAccount.user.uid : null }));

try {
    process.stdout.write('account-check: the anonymous account\n');
    const page = await openGame({ width: 1280, height: 800 });
    await page.waitForFunction(() => window.playerAccount.status().state !== 'pending', { timeout: 30000, polling: 200 });
    const first = await status(page);
    check(first.state === 'anonymous' && !!first.uid, `the page signs in anonymously on load (${first.state})`);
    check(await emulatorHasUser(first.uid), 'the emulator holds the anonymous account');

    const run = await ride(page);
    check(run.success === true && run.verified === false, `a guest's run is taken, not verified (${JSON.stringify(run).slice(0, 120)})`);
    const start = seen.find(s => s.name === 'startRun');
    check(!!start && start.uid === first.uid && start.provider === 'anonymous', 'startRun carries the account: the server sees its uid');
    const [row] = Object.values(db.read('leaderboards/account-check-leg') || {});
    check(!!row && row.uid === first.uid && !JSON.stringify(row).includes('@'), 'the row keeps the uid and no email');
    const board = await page.evaluate(() => window.game.leaderboardService.fetchLeaderboard('account-check-leg'));
    check(board.success && !JSON.stringify(board).includes(first.uid), 'the board reply never holds the uid');

    await page.evaluate(() => SettingsDialog.open());
    await page.waitForSelector('[data-section="account"]');
    const section = await page.evaluate(() => {
        const s = document.querySelector('[data-section="account"]');
        const shown = sel => !s.querySelector(sel).hidden;
        return { text: s.textContent, google: shown('[data-account-google]'), out: shown('[data-account-signout]'), del: shown('[data-account-delete]') };
    });
    check(section.google && !section.out && section.del && /guest/.test(section.text), 'the settings show a guest: Sign in with Google and Delete my data');
    check(await fits(page), 'the settings fit 1280 px');
    await page.evaluate(() => document.querySelector('[data-section="account"]').scrollIntoView());
    await shot(page, 'settings-guest-1280');
    // (a phone's width; isMobile would reload the page). The dialog is opened again at that width
    await page.evaluate(() => SettingsDialog.close());
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
    await pause(500);
    await page.evaluate(() => SettingsDialog.open());
    await page.waitForSelector('[data-section="account"]');
    await page.evaluate(() => document.querySelector('[data-section="account"]').scrollIntoView());
    check(await fits(page), 'the settings fit a 390 px phone');
    await shot(page, 'settings-guest-390');
    await page.evaluate(() => SettingsDialog.close());

    // The name entry, with the account line
    await page.evaluate(async () => {
        await window.game.leaderboardService.startRun('account-check-leg');
        window.game.showLeaderboardEntryUI(() => {});
    });
    await page.waitForSelector('#leaderboardEntryOverlay.active');
    const line = await page.evaluate(() => ({ text: document.getElementById('leaderboardAccount').textContent, google: !document.querySelector('#leaderboardAccount [data-account-google]').hidden }));
    check(line.google && /Guest/.test(line.text), 'the name entry offers a guest Sign in with Google');
    check(await fits(page), 'the name entry fits a 390 px phone');
    await shot(page, 'name-entry-guest-390');
    await page.click('#leaderboardCancelBtn');
    await page.setViewport({ width: 1280, height: 800 });

    process.stdout.write('account-check: the Google link\n');
    // The emulator takes an unsigned Google credential; the page links it as linkWithPopup would
    const linked = await page.evaluate(async () => {
        const credential = firebase.auth.GoogleAuthProvider.credential(JSON.stringify({ sub: 'account-check-google-1', email: 'rider@example.invalid', email_verified: true, name: 'Test Rider' }));
        await firebase.auth().currentUser.linkWithCredential(credential);
        await window.playerAccount.afterGoogle();
        return { ...window.playerAccount.status(), uid: firebase.auth().currentUser.uid };
    });
    check(linked.state === 'google' && linked.uid === first.uid, `the Google link keeps the uid (${linked.state})`);
    const googleRun = await ride(page);
    check(googleRun.success === true && googleRun.verified === true, 'a Google account\'s run comes back verified');
    const rows = Object.values(db.read('leaderboards/account-check-leg') || {});
    check(rows.some(r => r.verified === true && r.playerName === 'TEST'), 'its row is marked verified');
    const everything = JSON.stringify(db.read(''));
    check(!everything.includes('rider@example.invalid') && !everything.includes('Test Rider'), 'the database holds no email and no name of the Google account');
    await page.evaluate(() => SettingsDialog.open());
    const googleSection = await page.evaluate(() => {
        const s = document.querySelector('[data-section="account"]');
        return { out: !s.querySelector('[data-account-signout]').hidden, google: !s.querySelector('[data-account-google]').hidden, text: s.textContent };
    });
    check(googleSection.out && !googleSection.google && !googleSection.text.includes('rider@example.invalid') && !googleSection.text.includes('Test Rider'), 'the settings offer Sign out and show no email or name');
    await page.evaluate(() => document.querySelector('[data-section="account"]').scrollIntoView());
    await shot(page, 'settings-google-1280');

    process.stdout.write('account-check: Delete my data\n');
    await page.click('[data-account-delete]');
    await page.click('[data-account-delete]');
    await page.waitForFunction(old => window.playerAccount.user && window.playerAccount.user.uid !== old && window.playerAccount.status().state === 'anonymous', { timeout: 30000, polling: 200 }, first.uid);
    const after = await status(page);
    check(after.uid !== first.uid, 'after the deletion the page rides as a new guest');
    check(!(await emulatorHasUser(first.uid)), 'the old account is gone from the emulator');
    check(!JSON.stringify(db.read('')).includes(first.uid), 'nothing in the database holds the old uid');
    check(Object.values(db.read('leaderboards/account-check-leg') || {}).length === 0, 'its rows left the board');
    await shot(page, 'settings-deleted-1280');
    await page.close();

    process.stdout.write('account-check: no sign-in service\n');
    const down = await openGame({ width: 390, height: 844, deviceScaleFactor: 2 }, { authDown: true });
    await down.waitForFunction(() => window.playerAccount.status().state === 'failed', { timeout: 60000, polling: 250 });
    const noRun = await ride(down);
    check(noRun.started && noRun.started.error === 'no-account', `a run without an account is not started (${JSON.stringify(noRun).slice(0, 120)})`);
    await down.evaluate(() => window.game.showLeaderboardEntryUI(() => {}));
    const why = await down.evaluate(() => document.getElementById('leaderboardErrorMessage').textContent);
    check(/game account/.test(why) && /network|did not answer/.test(why), `the name entry says why: "${why}"`);
    check(await fits(down), 'the message fits a 390 px phone');
    await shot(down, 'name-entry-no-account-390');
    await down.close();
} catch (error) {
    failures.push(`error: ${error.stack || error.message}`);
} finally {
    await browser.close();
    server.close();
    callables.close();
    stopEmulator();
}

const live = blocked.filter(u => /twisty-game-leaderboard|cloudfunctions|identitytoolkit|securetoken/.test(u));
check(live.length === 0, `no request was aimed at the live project (${live.length} aborted)`);
if (failures.length) {
    process.stdout.write(`account-check: ${failures.length} failed\n${failures.map(f => `  ${f}`).join('\n')}\n`);
    process.exit(1);
}
process.stdout.write('account-check: all passed\n');
process.exit(0);
