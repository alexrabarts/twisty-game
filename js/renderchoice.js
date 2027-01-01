// Which renderer the page loads (index.html, before three.js): WebGPU wherever the browser has it, by the owner's word
// (2027-01-01), else WebGL. `?webgl` asks for WebGL and `?gpu` for WebGPU whatever was found out before.
const RenderChoice = {
    // Set for the visit where WebGPU was there but did not work (give), so the next page does not try it again
    STORE: 'twistyNoWebgpu',

    // A headset's own browser: WebGPU inside a headset is still an experiment there (js/vr.js)
    HEADSET: /OculusBrowser|PicoBrowser|Wolvic/,

    store() { try { return window.sessionStorage; } catch (error) { return null; } },

    gpu(search, nav, storage = RenderChoice.store()) {
        if (!nav || !nav.gpu) return false;
        if (/[?&]gpu\b/.test(search)) return true;
        if (/[?&]webgl\b/.test(search) || RenderChoice.HEADSET.test(nav.userAgent || '')) return false;
        try { return !(storage && storage.getItem(RenderChoice.STORE)); } catch (error) { return true; }
    },

    // WebGPU failed: this visit goes on with WebGL. The address says so where the browser keeps nothing
    give(reason, location = window.location, storage = RenderChoice.store()) {
        console.warn(`WebGPU is not used: ${reason}`);
        let kept = false;
        try { storage.setItem(RenderChoice.STORE, reason); kept = storage.getItem(RenderChoice.STORE) === reason; } catch (error) { kept = false; }
        const url = new URL(location.href), asked = url.searchParams.has('gpu');
        url.searchParams.delete('gpu');
        if (!kept) url.searchParams.set('webgl', '');
        // (the same address is loaded again by reload alone)
        if (kept && !asked) location.reload();
        else location.replace(url.href);
    }
};

if (typeof module !== 'undefined' && module.exports) module.exports = { RenderChoice };
