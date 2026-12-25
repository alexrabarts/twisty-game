// The WebGPU renderer in the place of the WebGL one, behind ?gpu until it is proven. three's WebGPURenderer lacks some of
// what the game asks its renderer for; these stand in for them.
const GpuRenderer = {
    // Whether the page asks for it (index.html then loads three's WebGPU build)
    asked: () => typeof THREE !== 'undefined' && !!THREE.WebGPURenderer,

    // The renderer, ready to draw, or null where this machine has no WebGPU
    async create() {
        if (!navigator.gpu || !(await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }))) return null;
        const renderer = new THREE.WebGPURenderer({ antialias: true, powerPreference: 'high-performance', trackTimestamp: /[?&]gputime\b/.test(location.search) });
        await renderer.init();
        if (!renderer.backend.isWebGPUBackend) return null;
        GpuRenderer.fit(renderer);
        GlslMaterials.install(renderer);
        if (typeof GpuForest !== 'undefined') GpuForest.renderer = renderer;
        return renderer;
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
            if (depth === 0) info.render.frame++;
            depth++;
            try { return render.call(this, scene, camera); } finally { depth--; }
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
