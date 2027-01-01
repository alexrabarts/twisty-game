// The WebGPU renderer in the place of the WebGL one, wherever the browser has it (js/renderchoice.js). three's WebGPURenderer lacks some of
// what the game asks its renderer for; these stand in for them.
const GpuRenderer = {
    // Whether the page asks for it (index.html then loads three's WebGPU build)
    asked: () => typeof THREE !== 'undefined' && !!THREE.WebGPURenderer,

    // The renderer, ready to draw, or null where this machine has no WebGPU
    async create() {
        const adapter = navigator.gpu && await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
        // (one that draws on the processor is slower than WebGL)
        if (!adapter || (adapter.info && adapter.info.isFallbackAdapter) || adapter.isFallbackAdapter) return null;
        // (no samples for the canvas: the scene's own target has them, and only a finished picture comes here)
        const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: 'high-performance', trackTimestamp: /[?&]gputime\b/.test(location.search) });
        try { await renderer.init(); } catch (error) { console.warn('WebGPU did not start:', error); return null; }
        if (!renderer.backend.isWebGPUBackend) return null;
        GpuRenderer.watch(renderer.backend.device);
        GpuRenderer.fit(renderer);
        GlslMaterials.install(renderer);
        GpuRenderer.keep(renderer._nodes, renderer._pipelines);
        if (typeof GpuForest !== 'undefined') GpuForest.renderer = renderer;
        return renderer;
    },

    // A card that is lost draws nothing more: the page again, on WebGL. A browser may also take the card from a page that
    // nobody looks at: that one loads again as it was when it is looked at
    watch(device) {
        device.lost.then((info) => {
            if (info.reason === 'destroyed') return;
            if (document.visibilityState !== 'hidden') { RenderChoice.give(`the card was lost: ${info.message}`); return; }
            document.addEventListener('visibilitychange', () => location.reload(), { once: true });
        });
    },

    // The shaders and the pipelines kept when nothing draws with them, at most this many of each
    KEPT: 500,

    // three lets a shader go with the last mesh that draws with it. The scenery's meshes are replaced as the window moves,
    // the old ones let go before the new are drawn, so the same shaders were built again each time: 5 for the houses, 100 ms
    // and more on a phone's processor. Each counts one use more here, until KEPT newer ones have come
    keep(nodes, pipelines) {
        const hold = (release) => {
            const held = new Set();
            return (thing, more) => {
                if (held.has(thing)) return;
                held.add(thing);
                thing.usedTimes++;
                if (more) more();
                if (held.size > GpuRenderer.KEPT) {
                    const [oldest] = held;
                    held.delete(oldest);
                    oldest.usedTimes--;
                    release(oldest);
                }
            };
        };
        const keys = new WeakMap();
        const holdState = hold(state => {
            if (state.usedTimes === 0 && nodes.nodeBuilderCache.get(keys.get(state)) === state) nodes.nodeBuilderCache.delete(keys.get(state));
        });
        const { getForRender } = nodes;
        nodes.getForRender = function (object) {
            const state = getForRender.call(this, object), key = this.getForRenderCacheKey(object);
            // (a state of one object's own is not in the cache: nothing else can use it)
            if (this.nodeBuilderCache.get(key) === state) {
                keys.set(state, key);
                holdState(state);
            }
            return state;
        };
        const holdPipeline = hold(pipeline => {
            const { vertexProgram, fragmentProgram } = pipeline;
            if (pipeline.usedTimes === 0) pipelines._releasePipeline(pipeline);
            for (const program of [vertexProgram, fragmentProgram]) if (--program.usedTimes === 0) pipelines._releaseProgram(program);
        });
        const ofRender = pipelines.getForRender;
        pipelines.getForRender = function (...args) {
            const pipeline = ofRender.apply(this, args);
            holdPipeline(pipeline, () => { pipeline.vertexProgram.usedTimes++; pipeline.fragmentProgram.usedTimes++; });
            return pipeline;
        };
    },

    fit(renderer) {
        const { limits } = renderer.backend.device;
        renderer.capabilities = { isWebGL2: true, isWebGPU: true, maxTextureSize: limits.maxTextureDimension2D, getMaxAnisotropy: () => 16 };
        renderer.extensions = { has: name => name === 'EXT_color_buffer_float', get: () => null };
        renderer.properties = { get: () => ({}) };
        renderer.compile = () => {};
        // The number of the draw the game asked for, held through the draws inside it (a shadow's, a mirror's), as WebGL's
        // own count is read
        const { render } = renderer, { info } = renderer;
        let depth = 0;
        info.render.frame = 0;
        renderer.render = function (scene, camera) {
            if (depth === 0) { info.render.frame++; GpuStill.begin(renderer, scene, camera); }
            depth++;
            try { return render.call(this, scene, camera); } finally { depth--; }
        };
        // One write for the values of a buffer that changed, from the first to the last: three sends each on its own
        // (a vector's fourth number is a gap between it and the next), 5 to a buffer of the lights
        const { bindingUtils } = renderer.backend, { updateBinding } = bindingUtils;
        bindingUtils.updateBinding = function (binding) {
            const ranges = binding.updateRanges;
            if (ranges.length > 1) {
                const { start } = ranges[0], last = ranges[ranges.length - 1];
                ranges.length = 0;
                ranges.push({ start, count: last.start + last.count - start });
            }
            return updateBinding.call(this, binding);
        };
        // The text of each material tone maps and writes the screen's colours (GlslMaterials), as on WebGL: the
        // renderer's own pass over the whole picture stays off
        renderer.gameToneMapping = THREE.NoToneMapping;
        renderer.toneMapping = THREE.NoToneMapping;
        renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
        renderer.gameOutput = THREE.LinearSRGBColorSpace;
    }
};

if (typeof module !== 'undefined' && module.exports) module.exports = { GpuRenderer };
