// The shaders kept when nothing draws with them for a moment (GpuRenderer.keep), on three's own bookkeeping
import { describe, test, expect } from '@jest/globals';
import { loadScript } from '../helpers/load-game.js';

const GpuRenderer = new Function('module', `${loadScript('gpu/renderer.js')}\nreturn GpuRenderer;`)(undefined);

// three's counts of use, as NodeManager and Pipelines keep them
const rig = () => {
    const built = { states: 0, pipelines: 0, programs: 0 };
    const nodes = {
        nodeBuilderCache: new Map(),
        getForRenderCacheKey: o => o.key,
        getForRender(o) {
            if (o.state) return o.state;
            let state = this.nodeBuilderCache.get(o.key);
            if (!state) {
                state = { usedTimes: 0 };
                built.states++;
                if (!o.own) this.nodeBuilderCache.set(o.key, state);
            }
            state.usedTimes++;
            return (o.state = state);
        },
        drop(o) { if (--o.state.usedTimes === 0) this.nodeBuilderCache.delete(o.key); }
    };
    const caches = new Map(), programs = new Set();
    const pipelines = {
        getForRender(o) {
            if (o.pipeline) return o.pipeline;
            let p = caches.get(o.key);
            if (!p) {
                p = { key: o.key, usedTimes: 0, vertexProgram: { usedTimes: 0 }, fragmentProgram: { usedTimes: 0 } };
                programs.add(p.vertexProgram).add(p.fragmentProgram);
                caches.set(o.key, p);
                built.pipelines++;
            }
            for (const q of [p, p.vertexProgram, p.fragmentProgram]) q.usedTimes++;
            return (o.pipeline = p);
        },
        _releasePipeline(p) { caches.delete(p.key); },
        _releaseProgram(p) { programs.delete(p); },
        drop(o) {
            const p = o.pipeline;
            if (--p.usedTimes === 0) this._releasePipeline(p);
            for (const q of [p.vertexProgram, p.fragmentProgram]) if (--q.usedTimes === 0) this._releaseProgram(q);
        }
    };
    const draw = o => { nodes.getForRender(o); pipelines.getForRender(o); return o; };
    return { nodes, pipelines, built, caches, programs, draw, drop: o => { nodes.drop(o); pipelines.drop(o); } };
};

describe('GpuRenderer.keep', () => {
    test('a mesh replaced by one like it builds nothing again', () => {
        const r = rig();
        GpuRenderer.keep(r.nodes, r.pipelines);
        for (let k = 0; k < 5; k++) r.drop(r.draw(r.draw({ key: 'house' })));
        expect(r.built.states).toBe(1);
        expect(r.built.pipelines).toBe(1);
    });

    test('without it, each one is built again', () => {
        const r = rig();
        for (let k = 0; k < 5; k++) r.drop(r.draw({ key: 'house' }));
        expect(r.built.states).toBe(5);
    });

    test('no more than KEPT are kept, and one still drawn stays', () => {
        const r = rig(), most = GpuRenderer.KEPT;
        GpuRenderer.keep(r.nodes, r.pipelines);
        const road = r.draw({ key: 'road' });
        for (let k = 0; k < most + 50; k++) r.drop(r.draw({ key: k }));
        expect(r.nodes.nodeBuilderCache.size).toBe(most + 1);
        expect(r.caches.size).toBe(most + 1);
        expect(r.programs.size).toBe(2 * (most + 1));
        r.drop(road);
        expect(r.nodes.nodeBuilderCache.has('road')).toBe(false);
        expect(r.caches.has('road')).toBe(false);
        expect(r.programs.size).toBe(2 * most);
    });

    test('a shader of one object alone is not kept', () => {
        const r = rig();
        GpuRenderer.keep(r.nodes, r.pipelines);
        const one = r.draw({ key: 'one', own: true });
        expect(one.state.usedTimes).toBe(1);
    });
});
