// Runs the unit tests as many small jest processes, some at once: `node tools/test-parts.mjs [--jobs 4] [--out <file>] [file...]`.
// A file of SPLIT rides every stage of the tour and is split into one process a stage. It prints one line a part, then the failures, and
// exits 1 when a part failed. A part takes about 1 GB, so raise --jobs only as far as the machine's memory allows.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UNIT = path.join(ROOT, 'tests/unit');
const LIMIT_MS = 15 * 60 * 1000;

// The files that take minutes as one process. A split file loads its world again in each part, so a shorter one is
// quicker whole. Each must narrow its stages with stagesFor (tests/helpers/world-stages.js).
const SPLIT = ['world-bridge-ends', 'world-deck-ends', 'world-ground-drawn', 'world-lane-position', 'world-meets', 'world-places-clean', 'world-rail-window',
    'world-road-crests', 'world-road-signs', 'world-roadworks-meet', 'world-side-roads', 'world-spikes', 'world-tunnels'];

function options(argv) {
    const o = { jobs: 4, out: null, files: [] };
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--jobs') o.jobs = Number(argv[++i]);
        else if (argv[i] === '--out') o.out = argv[++i];
        else if (argv[i].startsWith('--')) throw new Error(`unknown option ${argv[i]}`);
        else o.files.push(path.basename(argv[i]).replace(/(\.test)?(\.js)?$/, ''));
    }
    if (!Number.isInteger(o.jobs) || o.jobs < 1) throw new Error('--jobs takes a whole number of 1 or more');
    return o;
}

function parts(files, stages) {
    const all = readdirSync(UNIT).filter(f => f.endsWith('.test.js')).map(f => f.replace(/\.test\.js$/, ''));
    const missing = files.filter(f => !all.includes(f));
    if (missing.length) throw new Error(`no such test file: ${missing.join(', ')}`);
    return (files.length ? files : all).flatMap(file => SPLIT.includes(file) ? stages.map(stage => ({ file, stage })) : [{ file, stage: null }]);
}

const plain = text => text.replace(/\x1b\[[0-9;]*m/g, '');
const line = text => plain(text).split('\n    at ')[0].replace(/\s*\n\s*/g, ' | ').slice(0, 600);

function run({ file, stage }, dir) {
    const name = stage ? `${file}@${stage}` : file, json = path.join(dir, `${name}.json`), from = Date.now();
    const env = { ...process.env };
    if (stage) env.WORLD_STAGES = stage;
    return new Promise(done => {
        const child = spawn(process.execPath, ['--experimental-vm-modules', 'node_modules/.bin/jest', '--runInBand', '--forceExit', '--json', `--outputFile=${json}`, '--runTestsByPath', `tests/unit/${file}.test.js`],
            { cwd: ROOT, env, stdio: ['ignore', 'ignore', 'pipe'], timeout: LIMIT_MS, killSignal: 'SIGKILL' });
        let err = '';
        child.stderr.on('data', d => { err = (err + d).slice(-2000); });
        child.on('close', (code, signal) => {
            const secs = Math.round((Date.now() - from) / 1000);
            let r;
            try { r = JSON.parse(readFileSync(json, 'utf8')); } catch {
                return done({ name, state: 'NORESULT', count: signal || `exit ${code}`, secs, faults: [line(err)] });
            }
            // A stage the file does not ride leaves it with no test, or with an empty table: jest calls both a failure
            const files = r.testResults, faults = files.flatMap(f => f.assertionResults.filter(a => a.status === 'failed').map(a => `${a.fullName} :: ${line(a.failureMessages[0] || '')}`));
            const none = stage && !r.numTotalTests && files.every(f => /must contain at least one test|called with an empty Array/.test(f.message));
            if (!none) for (const f of files) if (!f.assertionResults.length && f.message) faults.push(line(f.message));
            done({ name, state: none ? 'NONE' : r.success ? 'PASS' : 'FAIL', count: `${r.numPassedTests}/${r.numTotalTests}`, secs, faults });
        });
    });
}

const { jobs, out, files } = options(process.argv.slice(2));
const { ALL_STAGES } = await import('../tests/helpers/world-stages.js');
const todo = parts(files, ALL_STAGES), dir = mkdtempSync(path.join(tmpdir(), 'test-parts-')), total = todo.length, bad = [], tested = new Set();
if (out) writeFileSync(out, '');
const say = text => { console.log(text); if (out) appendFileSync(out, `${text}\n`); };
await Promise.all(Array.from({ length: jobs }, async () => {
    while (todo.length) {
        const r = await run(todo.shift(), dir), red = r.state === 'FAIL' || r.state === 'NORESULT';
        if (red) bad.push(r);
        if (r.state !== 'NONE') tested.add(r.name.split('@')[0]);
        say([r.name, r.state, r.count, `${r.secs}s`].join('\t') + (red ? r.faults.map(f => `\n  - ${f}`).join('') : ''));
    }
}));
// A file that has no test at any stage tests nothing, and must not pass for that
for (const file of new Set(parts(files, [null]).map(p => p.file))) if (!tested.has(file)) { bad.push({ name: file }); say(`${file}\tNONE at every stage`); }
rmSync(dir, { recursive: true, force: true });
say(`# ${total} parts, ${bad.length} failed${bad.length ? `: ${bad.map(r => r.name).join(' ')}` : ''}`);
process.exitCode = bad.length ? 1 : 0;
