// Quality: one ladder of graphics levels, stepped by the frame time. One table (Quality.LEVELS) holds every level as
// the whole set of settings it draws with; the game applies a level through Game.applyQuality alone, so the table is the
// whole list. No DOM and no THREE. The rules are in .agent/system/graphics.md.
//
// The ladder (QualityLadder) is an object that a caller can fix at a level or release to the frame time ("Auto"): the
// tuning panel of debug mode fixes one to test, and a graphics menu sets or releases it the same way.
//
// A level's settings, each checked by Quality.FIELDS:
//   pixelRatio   the most device pixels to a CSS pixel the frame is drawn at (never more than the screen has)
//   shadowMap    the size of the sun's shadow map in texels, 0 for no shadows
//   msaa         the samples of the HDR scene target (Graphics.sceneTarget), 0 for none (two of four on
//                a dense screen: Quality.samplesOf)
//   bloom        whether the bloom passes run (the glare round the sun and bright paint)
//   treeShare    the share of a world window's trees drawn, the far ones first (the rest are not drawn; a leg has its own trees)
//   treeNear     the most trees of a world window drawn at the near level, the nearest (js/world/scenery.js Scenery.rankTrees)
//   effectMs     under the Auto preset, the most GPU time one effect of js/effects.js may cost (Effects.resolve): an
//                effect dearer than it is held at a cheaper level or off
//   window       the most triangles a world's window draws (js/world/scenery.js Scenery.capsOf scales the scenery's caps
//                from it; Game.budgetWindow keeps the room under it), measured for the level's frame time
//   farAtlas     the side in texels the far houses' atlas is drawn at (js/world/scenery.js Scenery.setFarAtlasSize):
//                half for the levels a phone starts at
//   instances    the most instances of instanced meshes a world's window draws, as a world probe holds it (its
//                LEG_BUDGET): the window's share of 1 400 at 436 000, to the next 100 over, measured for the level's
//                frame time as the window is (.agent/system/graphics.md, "The window of each level")
const Quality = {
    // Lowest first: a step down is one index lower. Full is the game as it was drawn before the ladder, to the last
    // setting; the levels over it add only the dearer effects. The order is by the frame time saved for the look lost,
    // as measured (world-quality --measure): the dearest effects first, then the pixel ratio, then the shadows and the
    // samples, then the trees and the bloom
    LEVELS: [
        { id: 'lowest', label: 'Lowest', pixelRatio: 0.75, shadowMap: 0, msaa: 0, bloom: false, treeShare: 0.4, treeNear: 0, effectMs: 0.2, window: 436000, farAtlas: 512, instances: 1400 },
        { id: 'low', label: 'Low', pixelRatio: 1, shadowMap: 0, msaa: 0, bloom: true, treeShare: 0.6, treeNear: 0, effectMs: 0.25, window: 436000, farAtlas: 512, instances: 1400 },
        { id: 'medium', label: 'Medium', pixelRatio: 1.25, shadowMap: 1024, msaa: 0, bloom: true, treeShare: 0.8, treeNear: 16, effectMs: 0.25, window: 436000, farAtlas: 512, instances: 1400 },
        { id: 'high', label: 'High', pixelRatio: 1.5, shadowMap: 2048, msaa: 4, bloom: true, treeShare: 1, treeNear: 32, effectMs: 0.25, window: 436000, farAtlas: 1024, instances: 1400 },
        { id: 'full', label: 'Full', pixelRatio: 2, shadowMap: 2048, msaa: 4, bloom: true, treeShare: 1, treeNear: 48, effectMs: 0.4, window: 560000, farAtlas: 1024, instances: 1800 },
        { id: 'rich', label: 'Rich', pixelRatio: 2, shadowMap: 2048, msaa: 4, bloom: true, treeShare: 1, treeNear: 48, effectMs: 0.7, window: 560000, farAtlas: 1024, instances: 1800 },
        { id: 'ultra', label: 'Ultra', pixelRatio: 2, shadowMap: 2048, msaa: 4, bloom: true, treeShare: 1, treeNear: 48, effectMs: 99, window: 560000, farAtlas: 1024, instances: 1800 }
    ],

    // What each setting may be. `values`: the only ones allowed; `min`/`max`: a number in the range; `type`: a boolean.
    // `better`: which way is more look (a lower level never has more of a setting than a higher one)
    FIELDS: {
        pixelRatio: { min: 0.5, max: 2, better: 'more' },
        shadowMap: { values: [0, 512, 1024, 2048], better: 'more' },
        msaa: { values: [0, 2, 4], better: 'more' },
        bloom: { type: 'boolean', better: 'more' },
        treeShare: { min: 0.1, max: 1, better: 'more' },
        treeNear: { min: 0, max: 48, better: 'more' },
        effectMs: { min: 0, max: 99, better: 'more' },
        window: { min: 300000, max: 800000, better: 'more' },
        instances: { min: 1000, max: 2400, better: 'more' },
        farAtlas: { values: [512, 1024], better: 'more' }
    },

    // A level's window is WINDOW_SHARE of the budget a world probe holds it to (tools/terrain-check.mjs world-budget):
    // the scenery's held things may stand over the room by Scenery.HOLD_OVER, and the room is measured once a second
    WINDOW_SHARE: 0.97,

    // The triangles a world probe holds a level to (its LEG_BUDGET), from its window: to the next 1 000 over
    // window / WINDOW_SHARE (436 000 gives 450 000)
    budgetOf(level) {
        const l = typeof level === 'object' ? level : Quality.LEVELS[Quality.index(level)];
        return Math.ceil(l.window / Quality.WINDOW_SHARE / 1000) * 1000;
    },

    // The frame time rules, in milliseconds. A frame is the time between two animation frames (what the rider sees);
    // its work is the time from the frame's start to the end of its draw call (the CPU side, which a screen at its
    // refresh rate hides). The ladder reads a window of windowMs at a time, by its median frame:
    //   down   the median over downMs for downWindows windows running: one level down. The line is 40 frames a second (the
    //          owner, 2027-01-01: "that feels good to me and i think is a good trade-off vs 60 fps"), a hair over its 25 ms
    //          so that a steady 40 on a 120 Hz screen holds. On a 60 Hz screen the median passes it as the mean does: when
    //          half the frames take two refreshes
    //   up     the median at the budget (within upSlack) with its work under upWorkShare of the budget, for upWindows
    //          windows running: one level up. So a level goes at 40 and another is only tried from 60: between them nothing
    //          moves
    //   grace  nothing is read for changeGraceMs after a level changes (a new level compiles and settles), nor for
    //          spikeGraceMs after a frame over pauseMs or a hold (a pause or a ride's start). A frame over spikeMs, or
    //          one that built more than buildMs of the world, stays in its window: the median shrugs off the odd one,
    //          so a phone that stalls often still steps down. A frame that built is left out of the median, and a
    //          window that held either never counts toward a step up
    //   rest   a level left for being too slow is not tried again for blockMs, twice as long each time up to blockMaxMs,
    //          however long it had held: a ride from a village to the open road and back does not change it each time
    RULES: {
        budgetMs: 1000 / 60,
        downMs: 1000 / 39,
        upSlack: 1.1,
        upWorkShare: 0.6,
        windowMs: 1000,
        downWindows: 3,
        upWindows: 8,
        changeGraceMs: 1500,
        spikeMs: 100,
        pauseMs: 1000,
        spikeGraceMs: 2000,
        buildMs: 6,
        blockMs: 60000,
        blockMaxMs: 960000
    },

    // The sharpness (class Sharpness): the share of the canvas's pixels a side the frame is drawn at. It moves many times
    // for each step of the ladder, as a change of it needs no shader and costs no frame (measured on both renderers,
    // 26 December 2026), and a step of it is too small to see. In windows of windowMs of steady frames:
    //   down    lateShare of the frames over the ladder's downMs: `down` times the share; hardShare of them and a median over hardMs: `hard`
    //   up      cleanWindows windows running with no late frame and a median under upMs: `up` times the share. An up that is late again within
    //           failMs goes back, and that share is not tried again for retryMs, twice as long each time to retryMaxMs
    //   floor   the least it goes to: floorShare of the level's own pixel ratio, and never under leastRatio
    //   stuck   it helps only where the graphics card is what is slow. With the frame's own work over workShare of it,
    //           or a fall to helpShare that did not take helpMs off the median, the share goes back to what it was and
    //           rests for restMs: the ladder takes over, whose trees and draws are the processor's
    SHARPNESS: {
        windowMs: 250, leastFrames: 6, lateShare: 0.5, down: 0.94, hard: 0.85, hardMs: 30, hardShare: 0.8,
        cleanWindows: 6, upMs: 20, up: 1.03, failMs: 1500, retryMs: 5000, retryMaxMs: 40000,
        floorShare: 0.7, leastRatio: 0.75, workShare: 0.8, helpShare: 0.86, helpMs: 1, restMs: 20000
    },
    // How long the sun's shadows and the bloom take to go before a level without them, and to come with one (s)
    FADE_S: 0.5,

    // The level a ride starts at, by the device: the first row whose every condition holds. A phone does not start at
    // the top: it is touch with a short screen side and many device pixels, and its GPU is a share of a computer's.
    // Conditions: touch (true/false), maxShortSide (CSS px), minDpr, maxCores (logical CPUs; 0 or unknown counts as
    // few), maxMemory (GB, where the browser says). `level` is a level id
    START: [
        { touch: true, maxShortSide: 500, maxCores: 4, level: 'low' },
        { touch: true, maxShortSide: 500, level: 'medium' },
        { touch: true, level: 'high' },
        { maxCores: 2, level: 'medium' },
        { maxMemory: 2, level: 'medium' },
        { level: 'ultra' }
    ],

    // The device as the start rows read it, from a window (or anything with the same fields)
    device(win) {
        const nav = (win && win.navigator) || {};
        const screen = (win && win.screen) || {};
        const width = Number(screen.width || (win && win.innerWidth) || 0);
        const height = Number(screen.height || (win && win.innerHeight) || 0);
        let touch = Number(nav.maxTouchPoints || 0) > 0;
        if (!touch && win && typeof win.matchMedia === 'function') {
            try {
                touch = !!win.matchMedia('(pointer: coarse)').matches;
            } catch (error) {
                console.warn('Quality: the pointer query failed:', error);
            }
        }
        return {
            touch,
            shortSide: Math.min(width, height),
            longSide: Math.max(width, height),
            dpr: Number((win && win.devicePixelRatio) || 1),
            cores: Number(nav.hardwareConcurrency || 0),
            memory: nav.deviceMemory === undefined ? null : Number(nav.deviceMemory)
        };
    },

    // The index of the start level for a device (Quality.device)
    // The level that suited this machine is kept, and the next page starts there: from the top each time, the first 15 s
    // of a ride were the ladder's way down. It is kept once it has held for KEEP_MS, for each renderer, with the pixels of
    // the screen: over PIXELS_LIKE times as many or as few, and the device's own start level counts again
    KEPT: 'twisty-quality-level',
    KEEP_MS: 20000,
    PIXELS_LIKE: 1.3,
    readKept(storage) {
        try {
            const kept = JSON.parse((storage && storage.getItem(Quality.KEPT)) || '{}');
            return kept && typeof kept === 'object' ? kept : {};
        } catch (error) {
            console.warn('Quality: the kept level is not read:', error);
            return {};
        }
    },
    recall(storage, renderer, pixels, start) {
        const kept = Quality.readKept(storage)[renderer], at = kept ? Quality.LEVELS.findIndex(l => l.id === kept.level) : -1;
        if (at < 0 || !(kept.pixels > 0) || !(pixels > 0)) return start;
        return Math.max(kept.pixels / pixels, pixels / kept.pixels) <= Quality.PIXELS_LIKE ? at : start;
    },
    keep(storage, renderer, pixels, index) {
        try {
            storage.setItem(Quality.KEPT, JSON.stringify({ ...Quality.readKept(storage), [renderer]: { level: Quality.LEVELS[index].id, pixels } }));
        } catch (error) {
            console.warn('Quality: the level is not kept:', error);
        }
    },

    startLevel(device, rows = Quality.START) {
        const d = device || {};
        for (const row of rows) {
            if (row.touch !== undefined && !!d.touch !== row.touch) continue;
            if (row.maxShortSide !== undefined && !(d.shortSide > 0 && d.shortSide <= row.maxShortSide)) continue;
            if (row.minDpr !== undefined && !(d.dpr >= row.minDpr)) continue;
            if (row.maxCores !== undefined && d.cores > row.maxCores) continue;
            if (row.maxMemory !== undefined && !(d.memory !== null && d.memory !== undefined && d.memory <= row.maxMemory)) continue;
            return Quality.index(row.level);
        }
        return Quality.LEVELS.length - 1;
    },

    // The index of a level id, or of a number in range; -1 for neither
    index(level) {
        if (Number.isInteger(level)) return level >= 0 && level < Quality.LEVELS.length ? level : -1;
        return Quality.LEVELS.findIndex(l => l.id === level);
    },

    // On a dense screen an edge's steps are half as wide, and two samples a pixel do the work of four: 0.5 to 1.2 ms of 15
    // to 21 at 2880 x 1800. Ultra keeps its four, and WebGPU has one or four and nothing between. `ratio`: the device
    // pixels to a CSS pixel the level is drawn at
    DENSE: Object.freeze({ ratio: 2, samples: 2 }),
    samplesOf(level, ratio, gpu) {
        return gpu || level.id === 'ultra' || ratio < Quality.DENSE.ratio ? level.msaa : Math.min(level.msaa, Quality.DENSE.samples);
    },

    // The problems of one level as a list of text, empty for a valid set of settings
    problems(level) {
        const out = [];
        if (!level || typeof level.id !== 'string' || typeof level.label !== 'string') out.push('a level needs an id and a label');
        for (const [name, rule] of Object.entries(Quality.FIELDS)) {
            const value = level ? level[name] : undefined;
            if (rule.type === 'boolean') {
                if (typeof value !== 'boolean') out.push(`${name} is not true or false`);
            } else if (rule.values) {
                if (!rule.values.includes(value)) out.push(`${name} ${value} is not one of ${rule.values.join(', ')}`);
            } else if (!(typeof value === 'number' && value >= rule.min && value <= rule.max)) {
                out.push(`${name} ${value} is not in ${rule.min} to ${rule.max}`);
            }
        }
        for (const name of Object.keys(level || {})) {
            if (!['id', 'label'].includes(name) && !Quality.FIELDS[name]) out.push(`${name} is not a setting`);
        }
        return out;
    },

    // The settings of a level that WebGPU builds shaders for: a change of one stood the picture still for 0.5 to 2.6 s
    // (71 materials, or a hundred compute passes of the roadside). WebGL changes them in a frame or two
    DEAR: ['shadowMap', 'msaa', 'bloom', 'farAtlas'],
    // and the effects that do. The others are a uniform or a pass of their own and follow the level (all of them were held
    // at first: from Ultra the ground's texture stayed at High, 5 to 8 ms of a frame, and Auto fell on to Medium)
    DEAR_EFFECTS: ['shadows', 'roadside'],
    // On WebGPU the frame time moves the rest alone in a ride, but for one drop of the dear ones, to DEAR_TO's, when the
    // level falls to DEAR_UNDER or lower: the pixels alone were not enough then
    DEAR_UNDER: 1,
    DEAR_TO: 2,

    // The level whose dear settings are in force after a change to `index`, from `held` (undefined: none yet). A rider's
    // own choice and a new ride take the level whole
    dearLevel(held, index, reason) {
        if (held === undefined || reason === 'start' || reason === 'fixed') return index;
        return index <= Quality.DEAR_UNDER ? Math.min(held, Quality.DEAR_TO) : held;
    },

    // A level's settings with the dear ones of another
    withDear(index, held) {
        const level = { ...Quality.LEVELS[index] };
        for (const key of Quality.DEAR) level[key] = Quality.LEVELS[held][key];
        level.dearMs = Quality.LEVELS[held].effectMs;
        return level;
    },

    // A short text of a level for the HUD of debug mode: its number, its label and who chose it
    describe(index, fixed) {
        const level = Quality.LEVELS[index];
        return level ? `Q${index} ${level.label}${fixed ? ' (fixed)' : ' (auto)'}` : '';
    }
};

// The ladder: the level in force, by the frame time unless a caller fixed one. `apply(level, index, reason)` is called
// at once with the start level and again at every change; it is the only effect the ladder has
class QualityLadder {
    constructor({ start = Quality.LEVELS.length - 1, apply = () => {}, levels = Quality.LEVELS, rules = Quality.RULES, now = 0 } = {}) {
        this.levels = levels;
        this.rules = rules;
        this.apply = apply;
        this.auto = Math.max(0, Math.min(levels.length - 1, start));
        this.fixed = null;
        this.graceUntil = now + rules.changeGraceMs;
        // A level's blocks: index -> { until, strikes }
        this.blocks = new Map();
        this.changes = [];
        this.clearWindow();
        this.over = 0;
        this.good = 0;
        this.apply(levels[this.level], this.level, 'start');
    }

    get level() {
        return this.fixed === null ? this.auto : this.fixed;
    }

    get isFixed() {
        return this.fixed !== null;
    }

    clearWindow(at = null) {
        this.window = { start: at, frames: [], work: [] };
    }

    // The ladder holds still until `now + ms`: nothing read in that time counts
    hold(now, ms = this.rules.spikeGraceMs) {
        this.graceUntil = Math.max(this.graceUntil, now + ms);
        this.clearWindow();
        this.over = 0;
        this.good = 0;
    }

    // A caller fixes a level (an index or an id): the frame time no longer moves it
    fix(level, now = 0) {
        const index = typeof level === 'number' ? level : this.levels.findIndex(l => l.id === level);
        if (!(index >= 0 && index < this.levels.length)) throw new Error(`Quality: no level ${level}`);
        const before = this.level;
        this.fixed = index;
        if (index !== before) this.apply(this.levels[index], index, 'fixed');
        this.hold(now, this.rules.changeGraceMs);
        return index;
    }

    // Back to the frame time ("Auto"), from the level last fixed, so a release changes nothing at once
    release(now = 0) {
        if (this.fixed === null) return this.auto;
        this.auto = this.fixed;
        this.fixed = null;
        this.hold(now, this.rules.changeGraceMs);
        return this.auto;
    }

    // One frame: `frameMs` since the last frame, `workMs` its CPU work (null when not known), at `now`. Returns
    // 'down' or 'up' when the level changed, else null. `buildMs` is the time the frame spent building the world.
    // `sharp` is the sharpness (Sharpness): the level goes down only where that has no more to give, and up only from
    // its top
    sample(frameMs, workMs, now, buildMs = 0, sharp = null) {
        const r = this.rules;
        if (!(frameMs > 0)) return null;
        if (frameMs > r.pauseMs) {
            this.hold(now, r.spikeGraceMs);
            return null;
        }
        if (this.fixed !== null || now < this.graceUntil) return null;
        const w = this.window;
        if (w.start === null) w.start = now;
        const built = buildMs > r.buildMs;
        if (built || frameMs > r.spikeMs) w.odd = true;
        if (!built) {
            w.frames.push(frameMs);
            if (Number.isFinite(workMs)) w.work.push(workMs);
        }
        if (now - w.start < r.windowMs) return null;
        if (!w.frames.length) {
            this.clearWindow(now);
            return null;
        }
        const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
        const frame = median(w.frames);
        const work = w.work.length ? median(w.work) : null;
        const odd = w.odd;
        this.clearWindow(now);
        if (frame > r.downMs) {
            this.good = 0;
            if (sharp && !sharp.spent(now)) {
                this.over = 0;
                return null;
            }
            this.over++;
            if (this.over >= r.downWindows && this.auto > 0) return this.step(-1, now);
        } else if (odd) {
            // A window with a hitch or a build says little about the steady frame: it neither counts up nor resets
        } else if ((!sharp || sharp.full) && frame <= r.budgetMs * r.upSlack && (work === null || work <= r.budgetMs * r.upWorkShare)) {
            this.good++;
            this.over = 0;
            const blocked = this.blocks.get(this.auto + 1);
            if (this.good >= r.upWindows && this.auto < this.levels.length - 1 && !(blocked && now < blocked.until)) return this.step(1, now);
        } else {
            // Between the budget and the step down: the level holds
            this.over = 0;
            this.good = 0;
        }
        return null;
    }

    step(by, now) {
        const r = this.rules;
        const from = this.auto;
        if (by < 0) {
            const block = this.blocks.get(from) || { until: 0, strikes: 0 };
            block.until = now + Math.min(r.blockMaxMs, r.blockMs * 2 ** block.strikes);
            block.strikes++;
            this.blocks.set(from, block);
        }
        this.auto = from + by;
        this.over = 0;
        this.good = 0;
        this.hold(now, r.changeGraceMs);
        this.changes.push({ at: now, from, to: this.auto });
        this.apply(this.levels[this.auto], this.auto, by < 0 ? 'down' : 'up');
        return by < 0 ? 'down' : 'up';
    }
}

// The share of the canvas's pixels a side a frame is drawn at, by the frame time (Quality.SHARPNESS)
class Sharpness {
    constructor({ rules = Quality.SHARPNESS, lateMs = Quality.RULES.downMs } = {}) {
        this.rules = rules;
        this.lateMs = lateMs;
        this.share = 1;
        this.setRange(1, 1);
        this.reset();
    }

    // The least and the most share of the level in force. The share is held to the most at once; under the least it
    // climbs from where it is, so a change of level never jumps the picture up
    setRange(floor, ceiling) {
        this.floor = Math.min(floor, ceiling);
        this.ceiling = ceiling;
        this.share = Math.min(this.share, ceiling);
    }

    reset() {
        this.clearWindow();
        this.clean = 0;
        this.fall = null;
        this.raised = null;
        this.block = null;
        this.restUntil = -Infinity;
    }

    clearWindow(at = null) {
        this.window = { start: at, frames: [], work: [] };
    }

    // Whether a slower frame is the ladder's to answer: no share left to give, or none that helps
    spent(now) {
        return this.share <= this.floor * 1.001 || now < this.restUntil;
    }

    get full() {
        return this.share >= this.ceiling * 0.999;
    }

    // A pause, a cut or a change of level: what was being read says nothing about what comes
    hold() {
        this.clearWindow();
        this.clean = 0;
        this.fall = null;
        this.raised = null;
    }

    // One frame, as QualityLadder.sample reads it. Returns whether the share changed
    sample(frameMs, workMs, now, buildMs = 0) {
        const r = this.rules, w = this.window;
        if (!(frameMs > 0) || frameMs > Quality.RULES.pauseMs || buildMs > Quality.RULES.buildMs) return false;
        if (w.start === null) w.start = now;
        w.frames.push(frameMs);
        if (Number.isFinite(workMs)) w.work.push(workMs);
        if (now - w.start < r.windowMs || w.frames.length < r.leastFrames) return false;
        const middle = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
        const frame = middle(w.frames), work = w.work.length ? middle(w.work) : null;
        const late = w.frames.filter(ms => ms > this.lateMs).length;
        this.clearWindow(now);
        if (now < this.restUntil) return false;
        const before = this.share;
        if (late >= w.frames.length * r.lateShare) this.down(frame, work, now, late >= w.frames.length * r.hardShare);
        else if (late === 0 && frame <= r.upMs) this.up(now);
        else this.clean = 0;
        return this.share !== before;
    }

    down(frame, work, now, most = true) {
        const r = this.rules;
        this.clean = 0;
        if (this.raised && now - this.raised.at < r.failMs) {
            const waits = this.block && this.block.share <= this.raised.to * 1.001 ? Math.min(r.retryMaxMs, this.block.ms * 2) : r.retryMs;
            this.block = { share: this.raised.to, ms: waits, until: now + waits };
            this.share = this.raised.from;
            this.raised = null;
            return;
        }
        this.raised = null;
        if (!this.fall) this.fall = { share: this.share, frame };
        const helpless = this.share <= this.fall.share * r.helpShare && frame > this.fall.frame - r.helpMs;
        if (helpless || (work !== null && work > frame * r.workShare)) {
            this.share = this.fall.share;
            this.fall = null;
            this.restUntil = now + r.restMs;
            return;
        }
        this.share = Math.max(Math.min(this.floor, this.share), this.share * (frame > r.hardMs ? r.hard : r.down));
    }

    up(now) {
        const r = this.rules;
        this.fall = null;
        if (this.raised && now - this.raised.at >= r.failMs) {
            if (this.block && this.raised.to >= this.block.share) this.block = null;
            this.raised = null;
        }
        if (this.full || ++this.clean < r.cleanWindows) return;
        const to = Math.min(this.ceiling, this.share * r.up);
        this.clean = 0;
        if (this.block && now < this.block.until && to >= this.block.share * 0.999) return;
        this.raised = { from: this.share, to, at: now };
        this.share = to;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Quality, QualityLadder, Sharpness };
}
