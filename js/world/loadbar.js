// The bar of the loading screen (Game.startWorld): how much of the load is done, from the work itself.
//
// (the owner, 2026-12-26: "the road loading progress bar doesn't do a great job at actually showing progress". It was
// a loop that ran the same however far the load was, and it stood still while the land was built: 2.4 s in one piece on
// a laptop, 10.6 s on a processor a quarter as fast)
//
// A load is a row of steps, each a share of the bar measured on real loads (STEPS). The code that loads says how far
// into a step it is (at), and lets the page draw between two pieces of work (frame). The bar never goes back.
class LoadBar {
    // Each step's share of the load's time, and what the screen says meanwhile
    static get STEPS() {
        return [
            { id: 'files', share: 0.06, text: 'Getting the map' },
            { id: 'models', share: 0.08, text: 'Getting the trees and houses' },
            { id: 'world', share: 0.12, text: 'Raising the mountains' },
            { id: 'land', share: 0.06, text: 'Getting the land' },
            { id: 'build', share: 0.58, text: 'Building the road' },
            { id: 'finish', share: 0.1, text: 'Starting the engines' }
        ];
    }
    // A piece of building between two drawn frames (ms): long enough that the waits for a frame cost little
    static get SLICE_MS() { return 100; }
    // A page out of sight draws no frames, and its load goes on
    static get HIDDEN_MS() { return 120; }

    constructor(doc = document) {
        this.value = 0;
        this.bar = doc.createElement('div');
        this.bar.className = 'world-loading-bar';
        this.bar.setAttribute('role', 'progressbar');
        this.bar.setAttribute('aria-label', 'Loading the road');
        this.bar.setAttribute('aria-valuemin', '0');
        this.bar.setAttribute('aria-valuemax', '100');
        this.fill = doc.createElement('div');
        this.fill.className = 'world-loading-fill';
        this.bar.appendChild(this.fill);
        // (read out by the bar's own value: a line that changes a hundred times is not for a live region)
        this.line = doc.createElement('div');
        this.line.className = 'world-loading-step';
        this.line.setAttribute('aria-hidden', 'true');
        this.step = doc.createElement('span');
        this.share = doc.createElement('span');
        this.line.append(this.step, this.share);
        this.at('files', 0);
    }

    // How much of the whole load is done at `share` of a step
    static of(id, share) {
        let before = 0;
        for (const step of LoadBar.STEPS) {
            if (step.id === id) return before + step.share * Math.max(0, Math.min(1, share || 0));
            before += step.share;
        }
        throw new Error(`unknown load step "${id}"`);
    }

    at(id, share) {
        const value = LoadBar.of(id, share);
        if (value < this.value) return;
        this.value = value;
        const percent = Math.round(value * 100);
        this.fill.style.transform = `scaleX(${value.toFixed(4)})`;
        this.bar.setAttribute('aria-valuenow', String(percent));
        this.step.textContent = LoadBar.STEPS.find(step => step.id === id).text;
        this.share.textContent = `${percent}%`;
    }

    // For WorldEnvironment.load's `breathe`: a drawn frame once SLICE_MS of work has gone by, and nothing before that
    static breather() {
        let since = performance.now();
        return () => (performance.now() - since < LoadBar.SLICE_MS ? null : LoadBar.frame().then(() => { since = performance.now(); }));
    }

    // Resolves once the page has drawn what it holds now
    static frame() {
        return new Promise((resolve) => {
            const late = setTimeout(resolve, LoadBar.HIDDEN_MS);
            if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { clearTimeout(late); setTimeout(resolve, 0); });
        });
    }
}
