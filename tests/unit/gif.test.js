// The GIF the page makes of a replay (js/gif.js), read back by a reader of its own
import { describe, test, expect } from '@jest/globals';
import { loadScript } from '../helpers/load-game.js';

const Gif = new Function(`${loadScript('gif.js')}\nreturn Gif;`)();

function read(b) {
    const word = i => b[i] | b[i + 1] << 8, width = word(6), height = word(8), colours = [], frames = [];
    let i = 13;
    for (let k = 0; k < 256; k++, i += 3) colours.push([b[i], b[i + 1], b[i + 2]]);
    let every = 0;
    while (b[i] !== 0x3b) {
        if (b[i] === 0x21) {
            if (b[i + 1] === 0xf9) every = word(i + 4);
            i += 2;
            while (b[i]) i += b[i] + 1;
            i++;
            continue;
        }
        if (b[i] !== 0x2c) throw new Error(`a strange byte ${b[i]} at ${i}`);
        i += 10;
        const least = b[i++], data = [];
        while (b[i]) { for (let k = 1; k <= b[i]; k++) data.push(b[i + k]); i += b[i] + 1; }
        i++;
        const clear = 1 << least, out = [];
        let table = [], bits = least + 1, held = 0, holds = 0, last = null;
        const reset = () => { table = []; for (let k = 0; k < clear + 2; k++) table.push(k < clear ? [k] : null); bits = least + 1; last = null; };
        reset();
        let ended = false;
        for (const byte of data) {
            held |= byte << holds; holds += 8;
            while (holds >= bits && !ended) {
                const code = held & (1 << bits) - 1;
                held >>>= bits; holds -= bits;
                if (code === clear) { reset(); continue; }
                if (code === clear + 1) { ended = true; break; }
                const entry = code < table.length ? table[code] : [...last, last[0]];
                if (!entry || code > table.length) throw new Error('a code from nowhere');
                for (const p of entry) out.push(p);
                if (last && table.length < 4096) table.push([...last, entry[0]]);
                if (table.length === 1 << bits && bits < 12) bits++;
                last = entry;
            }
        }
        if (!ended) throw new Error('no end');
        frames.push({ out, every });
    }
    return { width, height, colours, frames };
}
const picture = (w, h, at) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([...at(x, y), 255], (y * w + x) * 4); return d; };

describe('the GIF of a replay', () => {
    test('every pixel of every picture comes back near its colour, noise and plain sky alike', () => {
        let state = 7;
        const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
        const w = 120, h = 90, films = [picture(w, h, (x, y) => [x * 2, y * 2, 120]), picture(w, h, () => [random() * 255, random() * 255, random() * 255]), picture(w, h, () => [200, 30, 30])];
        const gif = new Gif(w, h, { every: 7 });
        films.forEach(f => gif.learn(f));
        films.forEach(f => gif.add(f));
        const back = read(gif.finish());
        expect([back.width, back.height, back.frames.length]).toEqual([w, h, 3]);
        const off = back.frames.map(({ out }, n) => {
            expect(out.length).toBe(w * h);
            let sum = 0;
            out.forEach((c, i) => { for (let k = 0; k < 3; k++) sum += Math.abs(back.colours[c][k] - films[n][i * 4 + k]); });
            return sum / (w * h * 3);
        });
        expect(off[0]).toBeLessThan(9);
        expect(off[1]).toBeLessThan(22);
        expect(off[2]).toBeLessThan(7);
        expect(back.frames[0].every).toBe(7);
    });

    test('a longer run of close colours makes it smaller, and each pixel stays near its own colour', () => {
        const w = 200, h = 120, film = picture(w, h, (x, y) => [x + (x * 7 + y * 13) % 9, 90 + y / 2 + (x * 5 + y * 3) % 7, 140]);
        const made = [0, 1500].map(loss => { const gif = new Gif(w, h, { loss }); gif.learn(film); gif.add(film); return gif.finish(); });
        expect(made[1].length).toBeLessThan(made[0].length * 0.9);
        const back = read(made[1]);
        let most = 0;
        back.frames[0].out.forEach((c, i) => { for (let k = 0; k < 3; k++) most = Math.max(most, Math.abs(back.colours[c][k] - film[i * 4 + k])); });
        expect(back.frames[0].out.length).toBe(w * h);
        expect(most).toBeLessThan(45);
    });

    test('sizes that end a block or a code table at any place are read back whole', () => {
        for (let w = 1; w < 90; w += 1) {
            const gif = new Gif(w, 7), film = picture(w, 7, (x, y) => [(x * 37 + y * 91) % 256, x * y % 256, x * 11 % 256]);
            gif.add(film);
            expect(read(gif.finish()).frames[0].out.length).toBe(w * 7);
        }
    });
});
