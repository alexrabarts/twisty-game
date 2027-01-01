// Effects: the lighting and screen effects a player can turn on and off, as one table (Effects.LIST). An effect is one
// row: its id, its name, its levels (the first is always 'off', which draws the game as it was before the effect), the
// level it has by default, the level of each preset, its cost as measured, what it needs of the renderer and how it is
// switched (`apply`, called only when its level changes). The settings dialog (js/settings.js) and the presets are
// built from the table, so a new effect is one row. The rules are in .agent/system/rendering.md ("Effects") and the
// cost and the ladder's share in .agent/system/graphics.md.
//
// Under the Auto preset the quality ladder (js/quality.js) caps each effect by its cost: a level's `effectMs` is the
// most GPU time one effect may take, so as the frame time steps the ladder down the dearest effects go first, before
// the pixel ratio does. A fixed preset fixes the ladder's level and leaves every effect as chosen.
const Effects = {
    KEY: 'twistyGraphics',

    // The presets of the dialog's first row. `level` is the ladder level a fixed preset holds (Quality.LEVELS id);
    // Auto has none and hands the level to the frame time
    PRESETS: [
        { id: 'auto', label: 'Auto', hint: 'The frame time chooses the detail and turns the dearest effects off first' },
        { id: 'low', label: 'Low', level: 'low', hint: 'For a slow GPU: no shadows, no samples, no effects' },
        { id: 'balanced', label: 'Balanced', level: 'high', hint: 'A lower pixel ratio, the cheap effects on' },
        { id: 'high', label: 'High', level: 'ultra', hint: 'Every effect at its top level, at full resolution' }
    ],
    DEFAULT_PRESET: 'auto',

    // The level names a row may use, in order of cost, and how the dialog writes them
    LABELS: { off: 'Off', on: 'On', low: 'Low', medium: 'Medium', high: 'High' },

    // cost: the ms each level adds to the drawing of a world frame (the draw and the wait for the GPU), the most of three
    // places: `node tools/terrain-check.mjs world-quality --world tremola --gpu --desk --measure --effects high` at
    // s 1319 by day, with --at 7900 in the rain and with --night (a 2880 x 1800 frame on an Apple M-series GPU; the
    // table and the method: .agent/system/graphics.md, "What the effects cost"). cpu: the draw submit it adds.
    // weather: a part of the weather, which keeps its lightest level on every step of the ladder (`keep` 0).
    // needs: what the renderer must have ('post': float targets; 'depth': the depth texture of the scene target)
    LIST: [
        {
            id: 'ao', name: 'Ambient occlusion', group: 1,
            hint: 'Dark where the bike, stones, wall feet, kerbs and house corners meet the ground',
            levels: ['off', 'low', 'high'], default: 'low', presets: { low: 'off', balanced: 'low', high: 'high' },
            cost: { low: 0.6, high: 1.1 }, cpu: 0.1, needs: 'depth',
            switch: 'Graphics.setEffects({ ao }): a half-resolution pass over the depth and a blur, multiplied in the composite; no material compiles again',
            apply: (game, level) => game.graphics.setEffects({ ao: level === 'high' ? 2 : level === 'low' ? 1 : 0 })
        },
        {
            id: 'air', name: 'Light in the air', group: 1,
            hint: 'Sunbeams past trees, houses and tunnel mouths, and haze that glows toward the sun',
            levels: ['off', 'on'], default: 'on', presets: { low: 'off', balanced: 'on', high: 'on' },
            cost: { on: 0.2 }, cpu: 0.1, needs: 'depth',
            switch: 'Graphics.setEffects({ air }): a half-resolution pass that steps through the sun\'s shadow maps and a blur, added in the composite; no material compiles again',
            apply: (game, level) => game.graphics.setEffects({ air: level === 'on' })
        },
        {
            id: 'landDetail', name: 'Land detail', group: 2,
            hint: 'Grass blades, scree and rock grain near the bike, fading with distance',
            levels: ['off', 'on'], default: 'on', presets: { low: 'off', balanced: 'on', high: 'on' },
            cost: { on: 0.1 }, cpu: 0, needs: null,
            switch: 'LandDetail.set(on): a uniform the land tiles read (LandShade.patch, detail); no material compiles again',
            apply: (game, level) => { if (typeof LandDetail !== 'undefined') LandDetail.set(level === 'on'); }
        },
        {
            id: 'groundTex', name: 'Ground texture', group: 2,
            hint: 'Fields of soil, stones and dry grass (Low), grass, soil, scree and rock textures (Medium), and their relief near the bike (High)',
            levels: ['off', 'low', 'medium', 'high'], default: 'medium', presets: { low: 'off', balanced: 'medium', high: 'high' },
            cost: { low: 0.3, medium: 1.7, high: 2.3 }, cpu: 0, needs: 'arrays',
            // Auto keeps Medium to the Rich level, not by its cost alone: it is the most look for its time of any effect
            // (.agent/system/graphics.md, "The effects on the ladder")
            keep: { medium: 0.7 },
            switch: 'GroundTex.set(game, level): a uniform the land tiles read (LandShade.patch, detail); the textures are made once, in a worker, as the settings are read; no material compiles again',
            prepare: (game, level) => { if (level !== 'off' && typeof GroundTex !== 'undefined') GroundTex.prepare(game); },
            apply: (game, level) => { if (typeof GroundTex !== 'undefined') GroundTex.set(game, level); }
        },
        {
            // On by default since the owner saw it with the ground textures. cpu: the draw submit; making the chunks as the
            // bike moves takes up to GroundCover.BUDGET_MS of a frame's update besides
            id: 'groundCover', name: 'Ground cover', group: 2,
            hint: 'Close by, grass clumps, soil and small stones on the ground, and tufts and stones standing on it',
            levels: ['off', 'on'], default: 'on', presets: { low: 'off', balanced: 'on', high: 'on' },
            cost: { on: 1.3 }, cpu: 0.1, needs: null,
            // Auto keeps it to the Rich level beside the ground texture's Medium, as that row does: by its cost alone
            // only Ultra would draw it
            keep: { on: 0.7 },
            switch: 'GroundCover.set(game, on): a uniform the land tiles read (LandShade.patch, detail), and the instanced tufts and stones round the camera (GroundCover.frame); no material compiles again',
            apply: (game, level) => { if (typeof GroundCover !== 'undefined') GroundCover.set(game, level === 'on'); }
        },
        {
            id: 'roadside', name: 'Roadside', group: 2,
            hint: 'Real grass, broken rock, shrubs and flowers beside the road',
            levels: ['off', 'low', 'high'], default: 'high', presets: { low: 'off', balanced: 'low', high: 'high' },
            // The dearest row and the most look for its time: Auto gives up the others first. A desktop has High down to the
            // Full level; under it, and so on a phone, Low is drawn, and only the Lowest level has none. cpu: the draw submit;
            // making the chunks as the bike moves takes up to budgetMs of a frame besides (Roadside.LEVELS)
            cost: { low: 2.3, high: 5.9 }, cpu: 0.8, needs: null,
            keep: { low: 0.25, high: 0.4 },
            switch: 'Roadside.set(game, level): the chunks of instanced plants and stones round the camera (Roadside.frame) join or leave the scene; no material of the world compiles again',
            apply: (game, level) => { if (typeof Roadside !== 'undefined') Roadside.set(game, level); }
        },
        {
            id: 'shadows', name: 'Sun shadows', group: 3,
            hint: 'Two cascades: sharp near the bike, soft far off; trees, walls and houses throw shadows',
            levels: ['off', 'on'], default: 'on', presets: { low: 'off', balanced: 'off', high: 'on' },
            cost: { on: 0.6 }, cpu: 0.2, needs: 'shadows',
            switch: 'Cascades.set(game, on): the shadowless companion light casts the far cascade, the sun the near one; every material compiles again once, in a ride over some frames before the change shows (js/qualitywarm.js)',
            apply: (game, level) => Cascades.set(game, level === 'on')
        },
        {
            id: 'reflections', name: 'Reflections', group: 4,
            hint: 'The wet road mirrors lamps and headlights; paint, visors and tanks get a clear coat',
            levels: ['off', 'on'], default: 'on', presets: { low: 'off', balanced: 'on', high: 'on' },
            cost: { on: 0.1 }, cpu: 0, needs: 'depth',
            switch: 'Graphics.setEffects({ wet }) in the composite, and the clear coat of the bike\'s materials (Effects.coat, a uniform)',
            apply: (game, level) => {
                game.graphics.setEffects({ wet: level === 'on' });
                Effects.coatUniform.value = level === 'on' ? 1 : 0;
                if (level === 'on') Effects.coatVehicles(game);
            }
        },
        {
            id: 'roadMirror', name: 'Wet asphalt', group: 4,
            hint: 'Reflect the sky and passing scenery on rain-soaked roads. Requires desktop WebGL 2',
            levels: ['off', 'on'], default: 'off', presets: { low: 'off', balanced: 'off', high: 'on' },
            cost: { on: 1.5 }, cpu: 0, needs: 'trace',
            switch: 'Graphics.setEffects({ trace }) traces the scene depth in the existing wet composite',
            apply: (game, level) => game.graphics.setEffects({ trace: level === 'on' })
        },
        {
            // Its cost is the frame with a lake in view (the Gotthard summit's), not the Tremola's: water drawn costs
            // nothing where no lake is (.agent/system/graphics.md, "The lakes")
            id: 'water', name: 'Lake water', group: 4,
            hint: 'Moving water on the lakes: layered waves, the sky in it and the sun\'s glint (Low, Medium), and the mountains mirrored (High)',
            levels: ['off', 'low', 'medium', 'high'], default: 'high', presets: { low: 'low', balanced: 'medium', high: 'high' },
            cost: { low: 0.2, medium: 0.3, high: 1.0 }, cpu: 0.3, needs: null,
            switch: 'Water.set(game, level): uniforms of the one water material (octaves, swell, streaks); High draws the planar reflection, a mirrored camera into a reduced target, only with a lake near and in view; nothing compiles again',
            apply: (game, level) => { if (typeof Water !== 'undefined') Water.set(game, level); }
        },
        {
            id: 'streams', name: 'Streams and falls', group: 4,
            hint: 'Running water in the brooks, rivers and waterfalls beside the road (Low), and mist at the foot of the falls (High)',
            levels: ['off', 'low', 'high'], default: 'high', presets: { low: 'low', balanced: 'high', high: 'high' },
            cost: { low: 0.2, high: 0.3 }, cpu: 0.1, needs: null,
            switch: 'Streams.set(game, level): a strip of one material on each tile a stream crosses, and one draw of points for the mist; hidden, not dropped, when off',
            apply: (game, level) => { if (typeof Streams !== 'undefined') Streams.set(game, level); }
        },
        {
            // (the costs: on against off at seven places of the first leg on the Mac mini, 24 December 2026: 0.5 to 1.7 ms High
            // at the desktop size, 0 to 0.8 ms Low at the phone size)
            id: 'cloudSea', name: 'Sea of cloud', group: 4, weather: true,
            hint: 'Cloud that lies in the valley: ridden up through, and seen from above',
            levels: ['off', 'low', 'high'], default: 'high', presets: { low: 'low', balanced: 'low', high: 'high' },
            cost: { low: 0.4, high: 1.2 }, keep: { low: 0 }, cpu: 0.1, needs: null,
            switch: 'CloudSea.set(game, level): a pass over the depth at a half (High) or a third (Low) of the frame along each side, and its blur, laid on in the composite, or flat sheets where the depth cannot be read; drawn only on a stage with a sea (WorldLooks.seas)',
            apply: (game, level) => { if (typeof CloudSea !== 'undefined') CloudSea.set(game, level); }
        },
        {
            id: 'grade', name: 'Colour grade', group: 5,
            hint: 'Contrast, warm highlights and cool shadows by the time of day',
            levels: ['off', 'on'], default: 'on', presets: { low: 'off', balanced: 'on', high: 'on' },
            cost: { on: 0.2 }, cpu: 0, needs: 'post',
            switch: 'Graphics.setEffects({ grade }): a uniform of the composite; the grade of each time of day is GFX_GRADES',
            apply: (game, level) => game.graphics.setEffects({ grade: level === 'on' })
        },
        {
            id: 'steady', name: 'Steady edges', group: 6,
            hint: 'Joins each frame with those before it, so wires, leaves and far edges do not flicker as you ride',
            levels: ['off', 'on'], default: 'on', presets: { low: 'off', balanced: 'on', high: 'on' },
            // (0.1 and 0.4 ms at 2880 x 1800, where the scene is drawn at 0.9 of the pixels a side and two samples for it; 1 ms
            // at 1440 x 900 on a screen of one device pixel to a CSS pixel, where it is not)
            cost: { on: 0.4 }, cpu: 0.1, needs: 'depth',
            // (Auto keeps it to the Low level: with no samples there, every edge is a stair without it)
            keep: { on: 0.25 },
            switch: 'Graphics.setEffects({ steady }): the scene is drawn a part of a pixel aside each frame, and one pass joins it with the past (js/steady.js); no material compiles again',
            apply: (game, level) => {
                game.graphics.movers = typeof Steady === 'undefined' ? null : () => Steady.movers(game);
                game.graphics.setEffects({ steady: level === 'on' });
            }
        },
        {
            id: 'smoothing', name: 'Edge smoothing', group: 6,
            hint: 'Smooths thin things (rails, wires, grass) after the samples',
            levels: ['off', 'on'], default: 'off', presets: { low: 'off', balanced: 'off', high: 'on' },
            cost: { on: 0.8 }, cpu: 0.1, needs: 'post',
            switch: 'Graphics.setEffects({ smoothing }): the composite draws to a target, and one more full-screen pass smooths its edges',
            apply: (game, level) => game.graphics.setEffects({ smoothing: level === 'on' })
        },
        {
            id: 'streaks', name: 'Headlight glare', group: 6,
            hint: 'Glow and streaks on lamps and oncoming headlights at night and in rain',
            levels: ['off', 'on'], default: 'on', presets: { low: 'off', balanced: 'on', high: 'on' },
            cost: { on: 0.2 }, cpu: 0, needs: 'bloom',
            switch: 'Graphics.setEffects({ streaks }): two passes at a quarter of the bloom, added in the composite by the night and the rain',
            apply: (game, level) => game.graphics.setEffects({ streaks: level === 'on' })
        },
        {
            id: 'visorRain', name: 'Rain on the visor', group: 6, weather: true,
            hint: 'Drops of water on the glass in the rain, round the edges of the view',
            levels: ['off', 'low', 'on'], default: 'on', presets: { low: 'low', balanced: 'on', high: 'on' },
            cost: { low: 0.7, on: 1.1 }, keep: { low: 0 }, cpu: 0.1, needs: 'post',
            switch: 'Graphics.setEffects({ visor, visorFine }): one more full-screen pass (js/visor.js), drawn only while the visor is wet; Low leaves out the small drops and reads the scene once behind each drop, not four times',
            apply: (game, level) => game.graphics.setEffects({ visor: level !== 'off', visorFine: level === 'on' })
        },
        {
            id: 'edgeBlur', name: 'Speed blur', group: 6,
            hint: 'Light motion blur at the screen edges at speed (the game had it before the effects)',
            levels: ['off', 'on'], default: 'on', presets: { low: 'on', balanced: 'on', high: 'on' },
            cost: { on: 0.2 }, cpu: 0, needs: 'post',
            switch: 'Graphics.setEffects({ edgeBlur }): the composite\'s radial blur',
            apply: (game, level) => game.graphics.setEffects({ edgeBlur: level === 'on' })
        }
    ],

    byId(id) {
        return Effects.LIST.find(effect => effect.id === id) || null;
    },

    preset(id) {
        return Effects.PRESETS.find(preset => preset.id === id) || null;
    },

    // The cost of a level of an effect, 0 for 'off'
    costOf(effect, level) {
        return level === 'off' ? 0 : Number(effect.cost[level]) || 0;
    },

    // The ms a level counts as on the ladder: its cost, or its `keep` where a row keeps a level longer than its cost
    // alone would (the look it gives for its time); never less than the cost of the level under it
    keepOf(effect, level) {
        return effect.keep && effect.keep[level] !== undefined ? effect.keep[level] : Effects.costOf(effect, level);
    },

    // Before any level is in force: what a row must make for the level chosen (textures, in the background)
    prepare(game, chosen) {
        for (const effect of Effects.LIST) {
            if (typeof effect.prepare !== 'function' || !Effects.supported(effect, game.graphics, game)) continue;
            try {
                effect.prepare(game, chosen[effect.id] || effect.default);
            } catch (error) {
                console.error(`Effects: ${effect.id} could not prepare:`, error);
            }
        }
    },

    // The problems of one row as a list of text, empty for a valid row
    problems(effect) {
        const out = [];
        if (!effect || typeof effect.id !== 'string' || typeof effect.name !== 'string') return ['an effect needs an id and a name'];
        const levels = effect.levels;
        if (!Array.isArray(levels) || levels[0] !== 'off' || levels.length < 2) out.push(`${effect.id}: the first level must be 'off', and there must be another`);
        if (Array.isArray(levels) && levels.some(level => !Effects.LABELS[level])) out.push(`${effect.id}: a level has no label`);
        if (!Array.isArray(levels) || !levels.includes(effect.default)) out.push(`${effect.id}: no default level`);
        for (const preset of Effects.PRESETS.filter(p => p.level)) {
            if (!effect.presets || !Array.isArray(levels) || !levels.includes(effect.presets[preset.id])) out.push(`${effect.id}: no level for the ${preset.id} preset`);
        }
        for (const level of (levels || []).slice(1)) {
            if (!effect.cost || !(Number(effect.cost[level]) >= 0)) out.push(`${effect.id}: no measured cost for ${level}`);
        }
        // A level kept longer than its cost must still cost the ladder more than the level under it
        for (const [k, level] of (levels || []).entries()) {
            if (k > 1 && Effects.keepOf(effect, level) < Effects.keepOf(effect, levels[k - 1])) out.push(`${effect.id}: ${level} is kept for less than the level under it`);
            if (effect.keep && effect.keep[level] !== undefined && effect.keep[level] > Effects.costOf(effect, level)) out.push(`${effect.id}: ${level} is kept for more than it costs`);
        }
        // The detail decides how the weather is drawn, never whether it is there: it would come and go with the frame time
        if (effect.weather && !(effect.keep && effect.keep[(levels || [])[1]] === 0)) out.push(`${effect.id}: a part of the weather must keep its lightest level at every step of the ladder`);
        if (typeof effect.apply !== 'function') out.push(`${effect.id}: no apply`);
        if (typeof effect.switch !== 'string' || !effect.switch) out.push(`${effect.id}: no text of how it is switched`);
        return out;
    },

    // Whether the renderer can draw an effect (a page without float targets has no post-processing)
    supported(effect, graphics, game = null) {
        if (!graphics) return false;
        if (effect.needs === 'arrays') return !!graphics.renderer?.capabilities?.isWebGL2 && !game?.quality?.device?.touch;
        if (effect.needs === 'post') return !!graphics.postEnabled;
        if (effect.needs === 'trace') return !!graphics.compositeMaterial?.defines?.ROAD_TRACE && !game?.quality?.device?.touch;
        if (effect.needs === 'depth') return !!graphics.atmosphereSupported;
        if (effect.needs === 'bloom') return !!graphics.postEnabled;
        if (effect.needs === 'shadows') return !!(game && game.distantLight);
        return true;
    },

    // The level in force of each effect: the chosen level, or under Auto the highest level up to it that costs no more
    // than `effectMs` (the ladder level's share), and 'off' where the renderer cannot draw it.
    resolve(chosen, effectMs = Infinity, supported = () => true) {
        const out = {};
        for (const effect of Effects.LIST) {
            let at = Math.max(0, effect.levels.indexOf(chosen[effect.id] || effect.default));
            while (at > 0 && Effects.keepOf(effect, effect.levels[at]) > effectMs) at--;
            out[effect.id] = supported(effect) ? effect.levels[at] : 'off';
        }
        return out;
    },

    // What each effect was last switched to on a game, so `apply` runs only at a change
    apply(game, levels) {
        const done = game.effectLevels || (game.effectLevels = {});
        for (const effect of Effects.LIST) {
            const level = levels[effect.id] || 'off';
            if (done[effect.id] === level) continue;
            // A level never applied before is 'off' as the game starts: turning an effect off that was never on is a no-op
            if (done[effect.id] === undefined && level === 'off') { done[effect.id] = level; continue; }
            try {
                effect.apply(game, level);
                done[effect.id] = level;
            } catch (error) {
                console.error(`Effects: ${effect.id} could not be set to ${level}:`, error);
            }
        }
    },

    // A built world mesh (a tile, a section, a side road): what an effect in force adds to it
    dress(game, root) {
        if (game.effectLevels && game.effectLevels.shadows === 'on') Cascades.casters(root, true);
    },

    // Once a frame, before the draw
    frame(game) {
        const levels = game.effectLevels || {};
        if (levels.reflections === 'on') Effects.coatVehicles(game);
        if (levels.groundCover === 'on' && typeof GroundCover !== 'undefined') GroundCover.frame(game);
        if (levels.roadside && levels.roadside !== 'off' && typeof Roadside !== 'undefined') Roadside.frame(game);
        if (typeof Water !== 'undefined') Water.frame(game);
        if (typeof Streams !== 'undefined') Streams.frame(game);
        if (typeof Scenery !== 'undefined') Scenery.blow(game);
        if (typeof GpuForest !== 'undefined') GpuForest.frame(game);
        if (typeof TreeLeaves !== 'undefined') TreeLeaves.frame(game);
        if (typeof CloudSea !== 'undefined') CloudSea.frame(game);
        const g = game.graphics;
        if (levels.air === 'on' && !Effects.air(game) && g) g.air = null;
        if (!g || !g.setGlare) return;
        // The glare and the wet road by the night and the rain (WeatherSystem.mix, RoadSurface.wetness on a world)
        const mix = game.weatherSystem && game.weatherSystem.mix ? game.weatherSystem.mix : null;
        const rain = mix ? Math.min(1, (mix.rain || 0) * (mix.intensity === undefined ? 1 : mix.intensity)) : 0;
        const wet = typeof RoadSurface !== 'undefined' && game.environment && game.environment.isWorld ? RoadSurface.wetness || 0 : rain;
        const night = g.timeKey === 'night' ? 1 : g.timeKey === 'twilight' ? 0.5 : 0;
        g.setGlare(Math.max(night, rain), wet);
        const env = game.environment;
        if (g.setDry) g.setDry(wet > 0.001 && env && env.dryLine && game.camera ? env.dryLine(game.camera.position.x, game.camera.position.z, Graphics.DRY_POINTS, this.dry || (this.dry = { points: [], half: 4 })) : null);
        if (g.setVisor && typeof VisorRain !== 'undefined') g.setVisor(VisorRain.reaching(game));
    },

    // The air for Graphics.renderAir. `near`: the share of the sun's light a metre of it sends on; `light` and `haze`: how
    // strong the beams and the glow of the far haze are, by the time of day; `warm`: how
    // far the sun's colour goes to the orange of a low sun, `cool`: to the blue of clear air under a high one (its glow in
    // white took the blue from the land past 8 km, which the owner's photos have: world-haze); `mist`: how much of the near air a whole fog adds
    AIR: {
        forward: 0.62, mist: 0.006,
times: { day: { near: 0.0011, light: 0.45, haze: 0.06, warm: 0, cool: 0.8 }, golden: { near: 0.0014, light: 0.5, haze: 0.28, warm: 0.3 }, dawn: { near: 0.0018, light: 0.42, haze: 0.3, warm: 0.6 }, sunset: { near: 0.0018, light: 0.42, haze: 0.3, warm: 0.6 }, twilight: { near: 0.001, light: 0.3, haze: 0.15, warm: 0 }, night: { near: 0, light: 0, haze: 0, warm: 0 } }
    },
    air(game) {
        const g = game.graphics, sun = game.directionalLight;
        if (!g || !sun || !(game.environment && game.environment.isWorld) || typeof LandShade === 'undefined') return null;
        const rule = Effects.AIR.times[g.timeKey] || Effects.AIR.times.day, mix = (game.weatherSystem && game.weatherSystem.mix) || {}, share = k => Math.min(1, Math.max(0, mix[k] || 0));
        // (under rain and snow there is no sun in the air, and a thick cloud spreads it until no beam is left)
        const fog = share('fog') * Math.max(0, mix.intensity === undefined ? 1 : mix.intensity), open = (1 - share('rain')) * (1 - share('snow')) / (1 + fog * fog * 2);
        const want = { near: rule.near + Effects.AIR.mist * Math.min(1, fog), beams: rule.light * open, far: rule.haze * open * (1 - Math.min(1, fog)) };
        // Eased, so a time of day or a weather that changes does not step
        const air = g.air || (g.air = { ...want, light: 1, forward: Effects.AIR.forward, color: new THREE.Color(), suns: [] });
        for (const key of ['near', 'beams', 'far']) air[key] += (want[key] - air[key]) * 0.03;
        air.color.copy(sun.color).lerp(Effects.LOW_SUN || (Effects.LOW_SUN = new THREE.Color(1, 0.5, 0.32)), rule.warm * 0.5).lerp(Effects.CLEAR_AIR || (Effects.CLEAR_AIR = new THREE.Color(0.3, 0.55, 1)), (rule.cool || 0) * (1 - Math.min(1, fog))).multiplyScalar(sun.intensity);
        air.light = air.beams + air.far > 0.002 ? 1 : 0;
        air.haze = LandShade.hazeNow();
        air.suns[0] = sun;
        air.suns[1] = game.distantLight;
        return air;
    },

    // The clear coat: a second, sharp lobe of the environment and of the sun over every painted part of every vehicle
    // (the bikes, the cars and coaches, the parked ones, the works' van and digger). One uniform for all; a material is
    // patched once, and at 0 the lobe adds nothing. A material that is several finishes joined says which of its corners
    // are lacquered in a varying, `mask` (BikeModels' joined parts, CarModels' far level)
    coatUniform: { value: 0 },
    coated: new WeakSet(),

    // The names of the finishes that wear it in the model files
    LACQUER: /^(paint(_.*)?|accent|white|stripe(_accent)?|graphic(_dark)?|gloss(_black)?|black_gloss|helmet(_accent)?|visor(_accent)?)$/,
    lacquered(material) {
        return !!material && !material.transparent && Effects.LACQUER.test(material.name || '');
    },

    coat(material, mask = '') {
        if (!material || Effects.coated.has(material) || !material.isMeshStandardMaterial) return;
        Effects.coated.add(material);
        const before = material.onBeforeCompile, keyOf = material.customProgramCacheKey;
        const share = mask ? `uCoat * ${mask}` : 'uCoat';
        // (the lamps' part: each light's own mirror image in the lacquer, a GGX lobe, before its shadow is lost)
        const lobe = 'vec3 irradiance = dotNL * directLight.color;';
        const lights = THREE.ShaderChunk.lights_physical_pars_fragment;
        if (!lights.includes(lobe)) throw new Error("Effects.coat: three's physical light has no irradiance line");
        material.onBeforeCompile = (shader, renderer) => {
            if (before) before.call(material, shader, renderer);
            shader.uniforms.uCoat = Effects.coatUniform;
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nuniform float uCoat;\nvec3 coatLamps = vec3( 0.0 );')
                .replace('#include <lights_physical_pars_fragment>', lights.replace(lobe, `${lobe}
    {
        vec3 coatH = normalize(directLight.direction + geometryViewDir);
        float coatNH = saturate(dot(geometryNormal, coatH)), coatVH = saturate(dot(geometryViewDir, coatH));
        float coatD = coatNH * coatNH * (0.0004 - 1.0) + 1.0;
        coatLamps += irradiance * (0.08 + 0.92 * pow(1.0 - coatVH, 5.0)) * min(24.0, 0.0004 / (4.0 * coatD * coatD));
    }`))
                .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
if (${share} > 0.0) {
    // A clear lacquer over the base: Schlick's Fresnel, the environment at a near-mirror roughness. Square on it
    // mirrors 0.12, three times a real lacquer: at 0.04 it could not be told from the bare paint
    float coatNV = saturate(dot(geometryNormal, geometryViewDir));
    float coatF = (0.08 + 0.92 * pow(1.0 - coatNV, 5.0)) * ${share};
    reflectedLight.directDiffuse *= 1.0 - coatF;
    reflectedLight.directSpecular = reflectedLight.directSpecular * (1.0 - coatF) + coatLamps * ${share};
    reflectedLight.indirectDiffuse *= 1.0 - coatF;
#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    // (the sky's map has no land in it, and a car's side mirrored the sky down to its sill: under the skyline the lacquer
    // mirrors the dark ground, and the line between the two runs along the body)
    float coatUp = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix).y;
    vec3 coatLight = getIBLRadiance(geometryViewDir, geometryNormal, 0.03) * mix(0.22, 1.2, smoothstep(0.02, 0.12, coatUp));
    reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * (1.0 - coatF) + coatLight * coatF;
#endif
}`);
        };
        material.customProgramCacheKey = () => `${keyOf.call(material)}|coat${mask}`;
        material.needsUpdate = true;
    },

    // The coated parts of every bike on the road: its painted finishes by their names, and the frame, the tank, the
    // helmet and the visor of a bike that has no model (the vehicle contract: .agent/system/rendering.md, "Contract").
    // The cars and the works' vehicles are coated where they are made
    coatVehicles(game) {
        const vehicles = [game.vehicle, ...((game.traffic && game.traffic.motorcycles) || [])].filter(Boolean);
        for (const vehicle of vehicles) {
            const parts = [vehicle.frame, vehicle.fuelTank, vehicle.helmet, vehicle.visor];
            const stamp = parts.map(part => (part && part.uuid) || '').join();
            if (vehicle.coated === stamp) continue;
            vehicle.coated = stamp;
            const root = vehicle.group || vehicle.bikeGroup;
            if (root) root.traverse(o => {
                for (const m of o.material ? [].concat(o.material) : []) {
                    if (m.name === 'joined') Effects.coat(m, 'vFinish.w');
                    else if (Effects.lacquered(m)) Effects.coat(m);
                }
            });
            for (const part of parts) {
                if (!part) continue;
                const each = m => { if (m.name !== 'joined') Effects.coat(m); };
                if (part.material) [].concat(part.material).forEach(each);
                if (part.traverse) part.traverse(o => { if (o.material) [].concat(o.material).forEach(each); });
            }
        }
    }
};

// The two shadow cascades. Before them the sun had one shadow box (render.shadowSpan, 120 m) round the bike, and the
// shadowless companion light (Game.distantLight) shone the same way. With them the sun's box is near (NEAR_M, sharp)
// and the companion casts a far one (FAR_M, soft); the light chunk (patched once below) takes the near map where a
// point lies in its box and the far one past it, blended over the near box's rim, for both lights. Trees, walls and
// houses cast while the cascades are on (they cast nothing before them: one 120 m box could not hold their shadows)
const Cascades = {
    NEAR_M: 104,
    FAR_M: 420,
    // How far ahead of the bike each box stands, as a share of its span: centred on the bike, the sharp shadows ended 30 m
    // down the road, where the eye rests, and half the map lay behind the camera. (Not so far that the bike is in the rim
    // below: its own shadow stays sharp)
    AHEAD: 0.18,
    // The rim of the near box over which its shadow goes over to the far one's, as shares of the box, and the near map's
    // radius there in its own texels: as soft at the rim as the far map is (its texel is 4 times as large). A wall's
    // shadow was a sharp line that turned in 7 m into a wide saw's edge (the owner's screenshot, 2026-12-30)
    RIM: [0.02, 0.2],
    RIM_SOFT: 4,
    // The rim of the far box over which its shadow comes, as a share of the box: it ended on a line that ran over the land
    // ahead of the bike, and every shadow jumped in as the line passed it
    FAR_RIM: 0.14,
    // The far map is drawn every other frame: it is the softer one and moves least
    FAR_EVERY: 2,
    // Names of the world meshes that cast while the cascades are on: the trees and houses of a tile (Scenery.buildTile),
    // a section's edge works (walls, aprons, parapets: RoadMesh.addEdgeWorks) and its tunnels and bridges, the stones
    CASTERS: /^(trees:|houses:|landmark:|road-works$|tube-lining$|tunnel$|bridge$|stones$|stone-kerbs$|boulders$)/,

    set(game, on) {
        const far = game.distantLight;
        const sun = game.directionalLight;
        if (!far || !sun) return;
        Cascades.patch();
        Cascades.on = on;
        far.castShadow = on;
        if (on) {
            const s = far.shadow;
            s.bias = -0.0008;
            s.normalBias = 0.25;
            s.camera.near = 1;
            s.camera.far = Cascades.FAR_M * 2.2;
            const half = Cascades.FAR_M / 2;
            Object.assign(s.camera, { left: -half, right: half, top: half, bottom: -half });
            s.camera.updateProjectionMatrix();
            const size = Math.min(2048, sun.shadow.mapSize.x || 2048);
            s.mapSize.set(size, size);
            s.autoUpdate = false;
            s.needsUpdate = true;
        }
        // Every draw moves the far box and asks for its map at its pace, a probe's draw as the game's
        if (game.graphics) game.graphics.onRender = on ? () => Cascades.follow(game) : null;
        // The sun's own box: near while the cascades are on, the leg's span when they are off
        if (game.applyShadowBox) game.applyShadowBox({ shadowSpan: game.appliedShadowSpan || 120 });
        const root = game.environment && game.environment.group;
        if (root) Cascades.casters(root, on);
    },

    // The span of the sun's box: the near cascade's while the cascades are on, else the leg's own
    nearSpan(span) {
        return Cascades.on ? Math.min(span, Cascades.NEAR_M) : span;
    },

    casters(root, on) {
        root.traverse(o => {
            if (!o.isMesh || !Cascades.CASTERS.test(o.name)) return;
            if (o.userData.castBefore === undefined) o.userData.castBefore = o.castShadow;
            o.castShadow = on ? true : o.userData.castBefore;
        });
    },

    // The middle of a box of `span` metres for a map of `size` texels: ahead of `at` where the camera looks, on the map's own
    // grid of texels seen from the sun (`offset`, the way to it), so no shadow's edge crawls as the box moves
    middle(at, camera, offset, span, size) {
        const v = Cascades.vectors || (Cascades.vectors = { ahead: new THREE.Vector3(), sun: new THREE.Vector3(), right: new THREE.Vector3(), up: new THREE.Vector3(), out: new THREE.Vector3() });
        camera.getWorldDirection(v.ahead);
        v.ahead.y = 0;
        if (v.ahead.lengthSq() > 1e-6) v.ahead.normalize().multiplyScalar(span * Cascades.AHEAD);
        v.out.set(at.x, at.y, at.z).add(v.ahead);
        // (the axes the shadow's camera takes: Matrix4.lookAt with y up)
        v.sun.set(offset.x, offset.y, offset.z || 0).normalize();
        v.right.set(0, 1, 0).cross(v.sun);
        if (v.right.lengthSq() < 1e-6) return v.out;
        v.right.normalize();
        v.up.crossVectors(v.sun, v.right);
        const texel = span / (size || 2048);
        for (const axis of [v.right, v.up]) { const d = v.out.dot(axis); v.out.addScaledVector(axis, Math.round(d / texel) * texel - d); }
        return v.out;
    },

    // The far cascade follows the camera's view, ahead of the bike, and is drawn every FAR_EVERY draws (Graphics.render
    // calls it first)
    follow(game) {
        const far = game.distantLight;
        if (!far || !far.castShadow) return;
        const frames = (Cascades.frames = (Cascades.frames || 0) + 1);
        if (frames % Cascades.FAR_EVERY) return;
        const at = game.vehicle ? game.vehicle.position : null;
        if (!at || !game.camera) return;
        const offset = game.sunOffset || { x: 50, y: 80, z: 0 };
        const { x, y, z } = Cascades.middle(at, game.camera, offset, Cascades.FAR_M, far.shadow.mapSize.x);
        const length = Math.hypot(offset.x, offset.y, offset.z || 0) || 1;
        const reach = Cascades.FAR_M;
        far.position.set(x + offset.x / length * reach, y + offset.y / length * reach, z + (offset.z || 0) / length * reach);
        far.target.position.set(x, y, z);
        far.target.updateMatrixWorld();
        far.shadow.needsUpdate = true;
    },

    // three's light chunk with the cascade: when two directional lights cast (the sun near, the companion far), both
    // take one shadow, the near map's inside its box and the far map's past it. With one, the chunk is three's own
    patch() {
        if (Cascades.patched || typeof THREE === 'undefined') return;
        const chunk = THREE.ShaderChunk.lights_fragment_begin;
        const call = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
        const loop = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
        if (!chunk.includes(call) || !chunk.includes(loop)) throw new Error('Cascades: three\'s lights_fragment_begin is not the one the cascade was written for');
        const cascade = `#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2 && defined( RE_Direct )
	float cascadeShadow = 1.0;
	{
		vec4 nearCoord = vDirectionalShadowCoord[ 0 ];
		vec3 c = nearCoord.xyz / nearCoord.w;
		// 1 well inside the near box, 0 at its rim and outside
		float edge = min( min( c.x, 1.0 - c.x ), min( c.y, 1.0 - c.y ) );
		float inner = smoothstep( ${Cascades.RIM[0].toFixed(2)}, ${Cascades.RIM[1].toFixed(2)}, edge ) * step( c.z, 1.0 );
		// (softer toward the rim, from farther in than the change itself)
		float soft = mix( ${Cascades.RIM_SOFT.toFixed(1)}, 1.0, smoothstep( ${Cascades.RIM[0].toFixed(2)}, ${(Cascades.RIM[1] * 1.5).toFixed(2)}, edge ) );
		float nearShadow = 1.0;
		float farShadow = 1.0;
		if ( inner > 0.0 ) nearShadow = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, directionalLightShadows[ 0 ].shadowIntensity, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius * soft, vDirectionalShadowCoord[ 0 ] );
		// (two rings of the far map: with one its texels, 0.8 m long on the ground under a low sun, show as teeth)
		if ( inner < 1.0 ) farShadow = 0.5 * ( getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius * 0.7, vDirectionalShadowCoord[ 1 ] ) + getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowIntensity, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius * 1.9, vDirectionalShadowCoord[ 1 ] ) );
		vec3 f = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w;
		farShadow = mix( 1.0, farShadow, smoothstep( 0.0, ${Cascades.FAR_RIM.toFixed(2)}, min( min( f.x, 1.0 - f.x ), min( f.y, 1.0 - f.y ) ) ) );
		cascadeShadow = mix( farShadow, nearShadow, inner );
	}
#endif
`;
        const shadowed = `#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2
		directLight.color *= ( directLight.visible && receiveShadow ) ? cascadeShadow : 1.0;
		#else
		${call}
		#endif`;
        THREE.ShaderChunk.lights_fragment_begin = chunk.replace(loop, `${cascade}${loop}`).replace(call, shadowed);
        Cascades.patched = true;
    }
};

// The player's choice: a preset and a level for each effect, kept in localStorage (Effects.KEY). Choosing a preset
// sets every effect to that preset's level (Auto: the defaults); an effect changed after keeps the preset
class EffectSettings {
    constructor({ storage = null } = {}) {
        this.storage = storage;
        this.reset(false);
        this.load();
    }

    reset(save = true) {
        this.preset = Effects.DEFAULT_PRESET;
        this.chosen = Object.fromEntries(Effects.LIST.map(effect => [effect.id, effect.default]));
        if (save) this.save();
    }

    load() {
        if (!this.storage) return;
        let saved = null;
        try {
            saved = JSON.parse(this.storage.getItem(Effects.KEY) || 'null');
        } catch (error) {
            console.warn('Effects: the stored graphics settings could not be read; the defaults stand:', error);
            return;
        }
        if (!saved || typeof saved !== 'object') return;
        if (Effects.preset(saved.preset)) this.preset = saved.preset;
        for (const effect of Effects.LIST) {
            const level = saved.effects && saved.effects[effect.id];
            if (effect.levels.includes(level)) this.chosen[effect.id] = level;
        }
    }

    save() {
        if (!this.storage) return;
        try {
            this.storage.setItem(Effects.KEY, JSON.stringify({ preset: this.preset, effects: this.chosen }));
        } catch (error) {
            console.warn('Effects: the graphics settings could not be stored:', error);
        }
    }

    setPreset(id) {
        const preset = Effects.preset(id);
        if (!preset) throw new Error(`Effects: no preset ${id}`);
        this.preset = id;
        for (const effect of Effects.LIST) this.chosen[effect.id] = preset.level ? effect.presets[id] : effect.default;
        this.save();
    }

    set(id, level) {
        const effect = Effects.byId(id);
        if (!effect || !effect.levels.includes(level)) throw new Error(`Effects: no level ${level} of ${id}`);
        this.chosen[id] = level;
        this.save();
    }

    // The ladder level a fixed preset holds, or null for Auto
    fixedLevel() {
        const preset = Effects.preset(this.preset);
        return preset && preset.level ? preset.level : null;
    }

    // The level in force of each effect, under the ladder's share when the preset is Auto
    inForce(effectMs, supported) {
        return Effects.resolve(this.chosen, this.fixedLevel() ? Infinity : effectMs, supported);
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Effects, Cascades, EffectSettings };
}
