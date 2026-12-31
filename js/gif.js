// An animated GIF made in the page (GIF89a): one palette for the whole film, found by median cut over a few of its
// pictures (a palette for each would flicker), an ordered dither so a sky keeps its slope of colour, and LZW. The LZW may
// take a colour close to a pixel's own where that makes a longer run (`loss`): a third less to send, at the same look.
class Gif {
    // `every` how long a picture stands, in the format's hundredths of a second
    constructor(width, height, { every = 7, loss = 0 } = {}) {
        Object.assign(this, { width, height, every, loss, bytes: new Uint8Array(1 << 20), size: 0, count: 0, colours: null });
        this.histogram = new Uint32Array(32768);
        this.near = new Int16Array(32768).fill(-1);
    }

    // One of the pictures the palette is made for (RGBA, four bytes a pixel)
    learn(rgba) {
        for (let i = 0; i < rgba.length; i += 4) this.histogram[(rgba[i] >> 3) << 10 | (rgba[i + 1] >> 3) << 5 | rgba[i + 2] >> 3]++;
    }

    // Up to 256 colours: the box with the widest spread of what is in it is cut at its median, over and over
    static palette(histogram, most = 256) {
        const all = [];
        for (let key = 0; key < histogram.length; key++) if (histogram[key]) all.push([key >> 10, key >> 5 & 31, key & 31, histogram[key]]);
        if (!all.length) return [[0, 0, 0]];
        const boxOf = (list) => {
            let total = 0, axis = 0, spread = 0;
            for (const one of list) total += one[3];
            for (let k = 0; k < 3; k++) {
                let lo = 31, hi = 0;
                for (const one of list) { lo = Math.min(lo, one[k]); hi = Math.max(hi, one[k]); }
                // (the eye tells greens apart best, and blues least)
                const wide = (hi - lo) * [1, 1.2, 0.8][k];
                if (wide > spread) { spread = wide; axis = k; }
            }
            // (by the root of how many: a small red lamp keeps a colour of its own beside a large grey road)
            return { list, total, axis, worth: spread * Math.sqrt(total) };
        };
        const boxes = [boxOf(all)];
        while (boxes.length < most) {
            let best = 0;
            for (let i = 1; i < boxes.length; i++) if (boxes[i].worth > boxes[best].worth) best = i;
            const box = boxes[best];
            if (!(box.worth > 0)) break;
            box.list.sort((a, b) => a[box.axis] - b[box.axis]);
            let sum = 0, cut = 1;
            for (let i = 0; i < box.list.length - 1; i++) {
                sum += box.list[i][3];
                cut = i + 1;
                if (sum >= box.total / 2) break;
            }
            boxes.splice(best, 1, boxOf(box.list.slice(0, cut)), boxOf(box.list.slice(cut)));
        }
        return boxes.map(({ list, total }) => [0, 1, 2].map(k => Math.min(255, Math.round((list.reduce((sum, one) => sum + one[k] * one[3], 0) / total + 0.5) * 8))));
    }

    byte(value) {
        if (this.size >= this.bytes.length) {
            const more = new Uint8Array(this.bytes.length * 2);
            more.set(this.bytes);
            this.bytes = more;
        }
        this.bytes[this.size++] = value;
    }

    word(value) { this.byte(value & 255); this.byte(value >> 8 & 255); }

    text(value) { for (const letter of value) this.byte(letter.charCodeAt(0)); }

    begin() {
        this.colours = Gif.palette(this.histogram);
        this.kin = this.loss > 0 ? this.colours.map(from => Gif.closest(this.colours, from, this.loss)) : null;
        this.text('GIF89a');
        this.word(this.width); this.word(this.height);
        this.byte(0xf7); this.byte(0); this.byte(0);
        for (let i = 0; i < 256; i++) for (let k = 0; k < 3; k++) this.byte(this.colours[i] ? this.colours[i][k] : 0);
        // (played over and over)
        this.byte(0x21); this.byte(0xff); this.byte(11); this.text('NETSCAPE2.0');
        this.byte(3); this.byte(1); this.word(0); this.byte(0);
    }

    // How far one colour is from another, as the eye has it
    static apart([r, g, b], [R, G, B]) { return 3 * (r - R) ** 2 + 4 * (g - G) ** 2 + 2 * (b - B) ** 2; }

    // The colours of a palette within `loss` of one, the nearest first, eight at the most, without itself
    static closest(colours, from, loss) {
        return colours.map((one, i) => [Gif.apart(from, one), i]).filter(([far, i]) => far <= loss && colours[i] !== from).sort((a, b) => a[0] - b[0]).slice(0, 8).map(([, i]) => i);
    }

    // The palette's colour nearest to one of 32,768, found once
    index(key) {
        if (this.near[key] >= 0) return this.near[key];
        const r = (key >> 10) * 8 + 4, g = (key >> 5 & 31) * 8 + 4, b = (key & 31) * 8 + 4;
        let best = 0, least = Infinity;
        for (let i = 0; i < this.colours.length; i++) {
            const far = Gif.apart([r, g, b], this.colours[i]);
            if (far < least) { least = far; best = i; }
        }
        return (this.near[key] = best);
    }

    // One picture (RGBA) of the film
    add(rgba) {
        if (!this.colours) { if (!this.histogram.some(n => n)) this.learn(rgba); this.begin(); }
        const { width, height } = this, pixels = this.pixels || (this.pixels = new Uint8Array(width * height)), D = Gif.DITHER;
        for (let y = 0, i = 0, p = 0; y < height; y++) for (let x = 0; x < width; x++, i++, p += 4) {
            const d = D[(y & 3) * 4 + (x & 3)], r = rgba[p] + d, g = rgba[p + 1] + d, b = rgba[p + 2] + d;
            pixels[i] = this.index((r < 0 ? 0 : r > 255 ? 31 : r >> 3) << 10 | (g < 0 ? 0 : g > 255 ? 31 : g >> 3) << 5 | (b < 0 ? 0 : b > 255 ? 31 : b >> 3));
        }
        this.byte(0x21); this.byte(0xf9); this.byte(4); this.byte(4); this.word(this.every); this.byte(0); this.byte(0);
        this.byte(0x2c); this.word(0); this.word(0); this.word(width); this.word(height); this.byte(0);
        this.squeeze(pixels);
        this.count++;
    }

    // LZW, its codes from 9 to 12 bits, in blocks of up to 255 bytes
    squeeze(pixels) {
        const CLEAR = 256, END = 257, HASH = 16384;
        const keys = this.keys || (this.keys = new Int32Array(HASH)), codes = this.codes || (this.codes = new Uint16Array(HASH));
        let next = END + 1, bits = 9, held = 0, holds = 0, block = 0;
        this.byte(8);
        const open = () => { block = this.size; this.byte(0); };
        const put = (code) => {
            held |= code << holds;
            holds += bits;
            while (holds >= 8) {
                this.byte(held & 255);
                held >>>= 8;
                holds -= 8;
                if (this.size - block === 256) { this.bytes[block] = 255; open(); }
            }
        };
        const { kin } = this;
        const place = (key) => {
            let at = Math.imul(key, 0x9e3779b1) >>> 18;
            while (keys[at] !== -1 && keys[at] !== key) at = at + 1 & HASH - 1;
            return at;
        };
        keys.fill(-1);
        open();
        put(CLEAR);
        let word = pixels[0];
        for (let i = 1; i < pixels.length; i++) {
            const key = word << 8 | pixels[i];
            let at = place(key);
            if (keys[at] === key) { word = codes[at]; continue; }
            // (each pixel is held against its own colour, so what is off never adds up along a run)
            let run = -1;
            if (kin) for (const other of kin[pixels[i]]) {
                const near = place(word << 8 | other);
                if (keys[near] !== -1) { run = codes[near]; break; }
            }
            if (run >= 0) { word = run; continue; }
            put(word);
            if (next < 4096) {
                keys[at] = key;
                codes[at] = next++;
                // (the reader's table is one code behind this one)
                if (next > 1 << bits && bits < 12) bits++;
            } else {
                put(CLEAR);
                keys.fill(-1);
                next = END + 1;
                bits = 9;
            }
            word = pixels[i];
        }
        put(word);
        if (next >= 1 << bits && bits < 12) bits++;
        put(END);
        if (holds > 0) { this.byte(held & 255); if (this.size - block === 256) { this.bytes[block] = 255; open(); } }
        this.bytes[block] = this.size - block - 1;
        if (this.size - block > 1) this.byte(0);
    }

    finish() {
        this.byte(0x3b);
        return this.bytes.subarray(0, this.size);
    }
}
// How much is added to a pixel by its place in a square of four: up to half a step of the 32 levels each way
Gif.DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(n => (n - 7.5) / 2);

if (typeof module !== 'undefined' && module.exports) module.exports = { Gif };
