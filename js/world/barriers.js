// The rails along the road's edge give way as metal does. A crash barrier (the W-beam) bends out in a long curve and
// catches what hits it; its posts lean, and those nearest come out of the ground. A tube railing or a timber fence is
// strong, but no crash barrier: it bends, and past what it can take it breaks, and the bike goes through.
// Scenery draws the straight ones by the thousand; from the first hit the length about it is drawn by a Barrier, and it
// stays bent for as long as its tile is held
const Barrier = (() => {
    // Each label's (EdgeStyles.LINKS `solid`): the force it gives way at (kN), how far it goes (m), and whether it breaks
    // there. A bike of 200 kg at 14 m/s straight into the beam goes a metre; the railing breaks from about 9 m/s, the
    // fence from about 6
    const KINDS = { guardrail: { kN: 20, mostM: 1.1 }, railing: { kN: 14, mostM: 0.6, breaks: true }, fence: { kN: 8, mostM: 0.4, breaks: true } };
    //   spans    links drawn bent on each side of the hit
    //   stepM    the bend is held every so far along the rail; `cuts` the pieces a link is drawn in
    //   bellM    how far along the rail a dent reaches: the first, and more for each metre of it
    //   rootM    a post pushed further than this at its top is out of the ground, and goes with the rail;
    //            stubM of what was in the ground shows on it
    //   gapM     what a break opens (each way), the ends splayed over endM and hanging by dropM
    const RULE = { spans: 5, stepM: 0.25, cuts: 10, bellM: [2, 2.6], rootM: 0.32, stubM: 0.3, gapM: 1.1, endM: 2.6, splayM: 0.95, dropM: 0.4, tallM: 0.6 };
    const near = (a, b) => Math.abs(a.x - b.x) < 0.02 && Math.abs(a.z - b.z) < 0.02;

    class Bent {
        constructor(scenery, held, site) {
            const { spans, stepM } = RULE, sites = held.stoneSites, all = [...scenery.perTile.values()].flatMap(tile => tile.stoneSites || []), chain = [site];
            this.scenery = scenery; this.held = held;
            this.kind = KINDS[EdgeStyles.LINKS[site.link].solid];
            const free = q => q && !q.barrier && q.link === site.link;
            while (chain.length <= spans) { const next = sites.find(q => near(q, chain[chain.length - 1].next || {})); if (!free(next) || !next.next) break; chain.push(next); }
            const ahead = chain.length;
            while (chain.length < ahead + spans) { const before = sites.find(q => q.next && near(q.next, chain[0])); if (!free(before)) break; chain.unshift(before); }
            this.links = chain;
            // Its line: the way along at the place that was hit, and out of it to the left of that
            const dx = site.next.x - site.x, dz = site.next.z - site.z, l = Math.hypot(dx, dz);
            this.t = { x: dx / l, z: dz / l }; this.n = { x: dz / l, z: -dx / l };
            this.o = { x: chain[0].x, z: chain[0].z };
            // The posts: one at each link's start, and the last one's end where a post of its own stands there
            const end = sites.find(q => near(q, chain[chain.length - 1].next));
            this.posts = [...chain, ...(end && !end.barrier && !end.ownPost ? [end] : [])];
            for (const q of chain) { q.barrier = this; q.ownLink = true; }
            for (const q of this.posts) q.ownPost = true;
            const last = chain[chain.length - 1].next;
            this.from = 0; this.to = this.along(last.x, last.z);
            // (where the rail goes on past its end, on this tile or the next, the bend dies away before it. A free end may move)
            this.held0 = all.some(q => q.next && near(q.next, chain[0])); this.held1 = all.some(q => q.next && near(q, last));
            this.out = new Float32Array(Math.ceil((this.to - this.from) / stepM) + 2);
            this.drop = new Float32Array(this.out.length);
            this.gap = null;
            this.shape();
        }

        along(x, z) { return (x - this.o.x) * this.t.x + (z - this.o.z) * this.t.z; }

        read(list, s) {
            const at = Math.max(0, Math.min(list.length - 1.001, (s - this.from) / RULE.stepM)), i = Math.floor(at);
            return list[i] + (list[i + 1] - list[i]) * (at - i);
        }

        // How far the rail has gone at (x, z), on the ground
        at(x, z, out) {
            const d = this.read(this.out, this.along(x, z));
            out.x = this.n.x * d; out.z = this.n.z * d;
            return out;
        }

        // Whether (x, z) is by the hole in it
        open(x, z) { return !!this.gap && Math.abs(this.along(x, z) - this.gap.s) < RULE.gapM; }

        // Pushed at (x, z) by `deep` m along (px, pz): how much of that it does not take (0: it gave way)
        push(x, z, px, pz, deep) {
            const s = this.along(x, z), sign = px * this.n.x + pz * this.n.z, K = this.kind;
            if (s < this.from || s > this.to || Math.abs(sign) < 0.3) return deep;
            const was = this.read(this.out, s), want = was + Math.sign(sign) * deep;
            if (Math.abs(want) > K.mostM) {
                if (!K.breaks) return deep;
                this.snap(s, Math.sign(want));
                return 0;
            }
            const reach = RULE.bellM[0] + RULE.bellM[1] * Math.abs(want);
            this.out.forEach((d, i) => {
                const at = this.from + i * RULE.stepM, u = Math.abs(at - s) / reach;
                if (u >= 1) return;
                const tie = (this.held0 ? Math.min(1, (at - this.from) / 2) : 1) * (this.held1 ? Math.min(1, Math.max(0, this.to - at) / 2) : 1);
                const bent = want * (1 - u * u) * (1 - u * u) * tie;
                if (Math.sign(bent) !== Math.sign(d) && d !== 0 ? Math.abs(bent) > 0.05 : Math.abs(bent) > Math.abs(d)) this.out[i] = bent;
            });
            this.fresh = false;
            // (near an end that is held it goes less far than it was pushed: from half of that it stops what comes)
            const went = Math.abs(this.read(this.out, s) - was);
            return went > deep / 2 ? 0 : deep - went;
        }

        // It breaks at `s`: a hole, and its two ends bent out of the way and down
        snap(s, way) {
            this.gap = { s };
            this.out.forEach((d, i) => {
                const u = Math.abs(this.from + i * RULE.stepM - s) / RULE.endM;
                if (u >= 1) return;
                this.out[i] = d + way * (1 - u) * (1 - u) * RULE.splayM;
                this.drop[i] = (1 - u) * (1 - u) * RULE.dropM;
            });
            this.fresh = false;
        }

        // The drawn length: its posts and its rail, as they stand unbent, each point with its place along the rail
        shape() {
            const post = EdgeStyles.nearPiece(this.links[0].piece), rail = EdgeStyles.nearLink(this.links[0].link) || EdgeStyles.link(this.links[0].link);
            const rows = (geometry) => geometry.index ? geometry.toNonIndexed() : geometry, v = new THREE.Vector3(), n = new THREE.Vector3();
            const build = (list, material) => {
                const count = list.length / 9, position = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Float32Array(count * 3);
                for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) { position[i * 3 + k] = list[i * 9 + k]; normal[i * 3 + k] = list[i * 9 + 3 + k]; color[i * 3 + k] = list[i * 9 + 6 + k]; }
                const geometry = new THREE.BufferGeometry();
                for (const [name, a] of [['position', position], ['normal', normal], ['color', color]]) geometry.setAttribute(name, new THREE.BufferAttribute(a.slice(), 3));
                // (an instance of one, as the straight ones are: their shader is built)
                const mesh = new THREE.InstancedMesh(geometry, material, 1);
                mesh.setMatrixAt(0, new THREE.Matrix4());
                mesh.name = 'bent-rail'; mesh.frustumCulled = false;
                Object.assign(mesh.userData, { world: 'scenery', single: true, skipCulling: true });
                this.held.group.add(mesh);
                return { mesh, position, normal };
            };
            const attributes = part => { const g = rows(part.geometry); return [g.attributes.position, g.attributes.normal, g.attributes.color]; };
            // (the colours are linear once Graphics has drawn the mesh they are copied from)
            const linear = part => !!part.geometry.userData.linearColors;
            const posts = [], own = [], [pp, pn, pc] = attributes(post);
            for (const q of this.posts) for (let i = 0; i < pp.count; i++) {
                v.fromBufferAttribute(pp, i).applyMatrix4(q.matrix); n.fromBufferAttribute(pn, i).transformDirection(q.matrix);
                posts.push(v.x, v.y, v.z, n.x, n.y, n.z, pc.getX(i), pc.getY(i), pc.getZ(i));
                own.push(q);
            }
            const list = [], place = [], [rp, rn, rc] = attributes(rail), { cuts } = RULE;
            for (const q of this.links) for (let cut = 0; cut < cuts; cut++) for (let i = 0; i < rp.count; i++) {
                const share = (cut + rp.getZ(i) + 0.5) / cuts;
                v.set(rp.getX(i), rp.getY(i), share - 0.5).applyMatrix4(q.kerbMatrix); n.fromBufferAttribute(rn, i).transformDirection(q.kerbMatrix);
                list.push(v.x, v.y, v.z, n.x, n.y, n.z, rc.getX(i), rc.getY(i), rc.getZ(i));
                place.push(q.y + Scenery.STONE_SINK_M + (q.next.y - q.y - Scenery.STONE_SINK_M) * share);
            }
            this.parts = [Object.assign(build(posts, post.material), { own }), Object.assign(build(list, rail.material), { place })];
            [post, rail].forEach((part, i) => { if (linear(part)) this.parts[i].mesh.geometry.userData.linearColors = true; });
            this.fresh = false;
            this.scenery.rankStones(this.scenery.rankBike, true);
        }

        // The drawn length as it is bent now
        draw() {
            if (this.fresh) return;
            this.fresh = true;
            const { t, n } = this, [posts, rail] = this.parts, tall = RULE.tallM;
            // A post goes over about its foot, and with the rail once it is out of the ground
            const stood = new Map(this.posts.map(q => {
                const d = this.read(this.out, this.along(q.x, q.z)), over = Math.sign(d) * Math.max(0, Math.abs(d) - RULE.rootM), a = Math.atan2(d - over, tall) + Math.sign(over) * Math.min(0.6, Math.abs(over) * 1.6);
                return [q, { over, up: Math.min(0.2, Math.abs(over) * 0.8), sin: Math.sin(a), cos: Math.cos(a), foot: q.y + Scenery.STONE_SINK_M }];
            }));
            this.bend(posts, (i, p) => {
                const q = posts.own[i], s = stood.get(q), y = Math.max(p.y - s.foot, s.over ? -RULE.stubM : -9), off = (p.x - q.x) * n.x + (p.z - q.z) * n.z;
                p.move = off * s.cos + y * s.sin - off + s.over; p.y = s.foot + s.up + y * s.cos - off * s.sin;
                p.roll = s; p.turn = 0;
            });
            this.bend(rail, (i, p) => {
                const s = this.along(p.x, p.z), d = this.read(this.out, s), slope = (this.read(this.out, s + 0.2) - this.read(this.out, s - 0.2)) / 0.4;
                p.move = d; p.y -= Math.min(0.25, d * d * 0.22) + this.read(this.drop, s);
                p.roll = null; p.turn = slope;
                // (nothing of the rail in the break itself)
                if (this.gap && Math.abs(s - this.gap.s) < 0.12) p.y = rail.place[i] - 0.4;
            });
        }

        bend(part, how) {
            const { position, normal, mesh } = part, P = mesh.geometry.attributes.position, N = mesh.geometry.attributes.normal, { t, n } = this, p = {};
            for (let i = 0; i < P.count; i++) {
                p.x = position[i * 3]; p.y = position[i * 3 + 1]; p.z = position[i * 3 + 2];
                how(i, p);
                P.setXYZ(i, p.x + n.x * p.move, p.y, p.z + n.z * p.move);
                let a = normal[i * 3] * n.x + normal[i * 3 + 2] * n.z, y = normal[i * 3 + 1], b = normal[i * 3] * t.x + normal[i * 3 + 2] * t.z;
                if (p.roll) [a, y] = [a * p.roll.cos + y * p.roll.sin, y * p.roll.cos - a * p.roll.sin];
                b -= a * p.turn;
                const l = Math.hypot(a, y, b) || 1;
                N.setXYZ(i, (n.x * a + t.x * b) / l, y / l, (n.z * a + t.z * b) / l);
            }
            P.needsUpdate = N.needsUpdate = true;
        }

        dispose() {
            for (const { mesh } of this.parts) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.dispose(); }
        }
    }

    // What a rail a bike is at takes (Scenery.edgeAt's box, `gives`): made at the first push
    class Gives {
        constructor(scenery, held, site) { Object.assign(this, { scenery, held, site }); this.kind = KINDS[EdgeStyles.LINKS[site.link].solid]; this.off = { x: 0, z: 0 }; }

        get newtons() { return this.kind.kN * 1000; }

        at(x, z) { return this.site.barrier ? this.site.barrier.at(x, z, this.off) : null; }

        open(x, z) { return !!this.site.barrier && this.site.barrier.open(x, z); }

        push(x, z, px, pz, deep) {
            const { scenery, held, site } = this;
            if (!site.barrier) {
                if (!held.stoneSites || !site.matrix) return deep;
                const bent = new Bent(scenery, held, site);
                (held.bent || (held.bent = [])).push(bent);
                (scenery.bent || (scenery.bent = new Set())).add(bent);
            }
            return site.barrier.push(x, z, px, pz, deep);
        }
    }

    // Every rail as it is bent now, once a frame
    function draw(scenery) { if (scenery && scenery.bent) for (const bent of scenery.bent) bent.draw(); }

    // A tile's rails go with its stones
    function clear(scenery, held) {
        for (const bent of held.bent || []) { bent.dispose(); scenery.bent.delete(bent); }
        held.bent = null;
    }

    // Every rail straight again, for a new ride
    function mend(scenery) {
        if (!scenery || !scenery.bent || !scenery.bent.size) return;
        for (const { links, posts } of scenery.bent) for (const q of [...links, ...posts]) { q.barrier = null; q.ownLink = q.ownPost = false; }
        for (const held of scenery.perTile.values()) clear(scenery, held);
        scenery.rankStones(scenery.rankBike, true);
    }

    return { KINDS, RULE, Bent, Gives, draw, clear, mend };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = { Barrier };
