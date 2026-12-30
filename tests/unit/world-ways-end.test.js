/**
 * @jest-environment node
 */
// No drive leads to a house that is not there (the owner, of susten-gadmen km 7.6: "what is this road to nowhere?"). Each
// folder's ways are read again by tools/world/unbuilt.mjs, as many at a time as there are cores to spare
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { WorldAccess } = loadGame(undefined, ['WorldAccess']);

test('a way in `unbuilt` has no points, and the others keep their ids and places', () => {
    const json = { kinds: { drive: { width: 3, surface: 'asphalt' } }, buildings: [], unbuilt: [0], paths: [0, 1].map(id => ({ id, kind: 'drive', from: { b: id }, to: { edge: 1 }, x: [100 * id, 1000], z: [0, 0], y: [0, 0] })) };
    const access = new WorldAccess(WorldAccess.decode(json));
    expect(access.paths.map(p => [p.id, p.n])).toEqual([[0, 0], [1, 2]]);
    expect(access.near(5, 0).map(o => o.p.id)).toEqual([1]);
});

describe('every way of the world ends at a house', () => {
    const folders = ['world', ...readdirSync('worlds').filter(f => { try { return !!JSON.parse(readFileSync(`worlds/${f}/manifest.json`)).access; } catch { return false; } })];
    const limit = Math.max(1, Math.min(4, availableParallelism() - 1));
    const read = folder => new Promise(done => execFile(process.execPath, ['--experimental-vm-modules', '--max-old-space-size=4096', 'tools/world/unbuilt.mjs', folder, '--check'], (error, out, err) => done(error ? `${out}${err}`.slice(-600) : 'ok')));
    const results = new Map();
    folders.forEach((folder, i) => { const before = i < limit ? Promise.resolve() : results.get(folders[i - limit]); results.set(folder, before.then(() => read(folder))); });
    test.each(folders)('%s', async folder => { expect(await results.get(folder)).toBe('ok'); }, 900000);
});
