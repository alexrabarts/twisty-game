#!/usr/bin/env node
// The front page's pictures of every rider on every bike of theirs (assets/garage/<rider>-<bike>.webp, Garage.picture),
// drawn from the detailed models the game shows on its stage, all from one side and at one scale. Run it again when a
// model, a rider's first outfit or a list of bikes changes:
//
//   node tools/garage-pictures.mjs --out assets/garage [--only alex-bike18_ybr125]
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const option = name => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : null);
const out = resolve(option('out') || join(root, 'assets/garage'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' };
mkdirSync(out, { recursive: true });

const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const file = join(root, path === '/' ? 'index.html' : path);
    if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    createReadStream(file).pipe(res);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const browser = await puppeteer.launch({ executablePath: option('chrome') || process.env.TWISTY_CHROME || puppeteer.executablePath(), headless: 'new', protocolTimeout: 300000, args: ['--no-sandbox'] });
let failed = 0;
try {
    const [page] = await browser.pages();
    await page.setRequestInterception(true);
    // (nothing but this folder: never the production functions)
    page.on('request', request => (new URL(request.url()).hostname === '127.0.0.1' || /^(data|blob):/.test(request.url()) ? request.continue() : request.abort()));
    await page.goto(`http://127.0.0.1:${server.address().port}/?webgl`, { waitUntil: 'load' });
    await page.waitForFunction('window.game && window.game.showcaseBikes && window.game.graphics.environmentTarget', { polling: 250 });
    const list = await page.evaluate(() => CHARACTERS.flatMap(c => [...c.bikes, ...(c.cars || [])].map(bike => ({ rider: c.id, bike }))));
    for (const { rider, bike } of list) {
        const name = `${rider}-${bike}`;
        if (option('only') && option('only') !== name) continue;
        const data = await page.evaluate(async (riderId, bikeId) => {
            const c = CHARACTERS.find(character => character.id === riderId), scene = new THREE.Scene();
            const isCar = RiderCars.has(bikeId), v = isCar ? new RiderCars.Show(scene, bikeId) : new Vehicle(scene, null, c, bikeId, { model: false, outfit: c.outfits[0].id });
            v.position.set(0, 0, 0);
            v.yawAngle = 0;
            v.updateMesh();
            await new Promise((done, fail) => {
                v.onModel = done;
                setTimeout(() => fail(new Error('the model did not load')), 60000);
                if (isCar) v.dress();
                else BikeModels.dress(v);
                if (v.modelled) done();
            });
            const shop = window.garageShop || (window.garageShop = (() => {
                const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
                renderer.setSize(1200, 800, false);
                renderer.toneMapping = THREE.ACESFilmicToneMapping;
                // A plain studio: a soft box over the bike, one each side, and a dim room
                const room = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
                room.background = new THREE.Color(0x3c4250);
                const box = (w, h, x, y, z, light) => {
                    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(light, light, light), side: THREE.DoubleSide }));
                    m.position.set(x, y, z);
                    m.lookAt(0, 0, 0);
                    room.add(m);
                };
                box(8, 5, 0, 7, 0, 6);
                box(5, 4, 7, 3, 4, 4);
                box(5, 4, -7, 3, 3, 3);
                box(5, 4, 0, 3, -8, 3);
                return { renderer, environment: pmrem.fromScene(room, 0.03).texture };
            })());
            scene.environment = shop.environment;
            const key = new THREE.DirectionalLight(0xfff2e0, 2.2), rim = new THREE.DirectionalLight(0xcfe0ff, 1.6);
            key.position.set(4, 6, 5);
            rim.position.set(-4, 5, -5);
            scene.add(key, rim);
            // (a rider's lamp glow is a sprite of the ride's: it has no place on a clear ground)
            v.group.traverse(o => { if (o.isSprite) o.visible = false; });
            const camera = new THREE.PerspectiveCamera(14.6, 1.5, 0.1, 50);
            camera.position.set(6.4, 1.9, 3.6);
            camera.lookAt(0, 0.79, 0);
            // (a cyclist sits higher than a motorbike's rider: a step back, or the helmet is cut off)
            if (isCar) {
                camera.position.multiplyScalar(1.72);
                camera.lookAt(0, 0.58, -0.1);
            } else if (BIKE_MODELS[bikeId].pedal) {
                camera.position.multiplyScalar(1.14);
                camera.lookAt(0, 0.9, 0);
            }
            shop.renderer.setClearColor(0, 0);
            shop.renderer.render(scene, camera);
            const small = document.createElement('canvas');
            small.width = 480;
            small.height = 320;
            const context = small.getContext('2d');
            context.imageSmoothingQuality = 'high';
            context.drawImage(shop.renderer.domElement, 0, 0, 480, 320);
            return small.toDataURL('image/webp', 0.86);
        }, rider, bike).catch(error => ({ error: error.message }));
        if (data.error) {
            failed++;
            process.stderr.write(`FAIL ${name}: ${data.error.split('\n')[0]}\n`);
            continue;
        }
        writeFileSync(join(out, `${name}.webp`), Buffer.from(data.split(',')[1], 'base64'));
        process.stderr.write(`ok   ${name}\n`);
    }
} finally {
    await browser.close();
    server.close();
}
process.exit(failed ? 1 : 0);
