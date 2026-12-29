// Diversion: the closed road where the ride turns off the road that goes straight on. The owner: "where our route
// deviates from the main road like this, rather than modifying the road geometry, add a roadworks with a diversion sign
// ... that points to the route we take".
//
//   where    a junction the ride turns at by RULE.turn or more, with a two-lane road (RULE.classes) that goes on
//            straighter than the ride does, or a fork: it leaves to the other hand, turning about as much as the ride
//            (RULE.forkMore). A lane or a track is not taken for the way, so it stays open
//   closure  barrier planks across the whole of that road, where it has left the ride's own band; a round board for a
//            road closed to all traffic (2.01: white, a red ring) over an orange arrow (the ordinance's 4.34: a plate
//            shaped as an arrow, black edge, black letters) that points the way the ride goes, and the works' triangle
//   lines    the closed road is the road that goes on, so its white lines are painted straight on into the works from
//            where the ride leaves it. The ride's own lines round the corner are temporary ones, yellow-orange
//            (RoadSurface.setDivert). The road's shape is the map's and stays
//   works    behind the planks, as far as the road runs: cones, a digger at its heap, pallets, a roller
//
//   rings    every roundabout of the rides (RINGS). The map draws the ride through a ring as a road with bends of its own,
//            and the ring is whole beside it. The owner: "keep the full round road but add diversions with road blocks and
//            yellow lines showing the correct way". So each way out the ride does not take has planks across it, the works
//            lie on the ring's closed part, the ring's white paint is left out, and the ride's lines are the temporary ones
//
// The arrow says the word for a diversion in the language of the place: Italian south of the Gotthard, German north of it.
//
// The sites are Roadworks' own (its pieces, its drawing, its falls and its crashes), beside its list of the ride's sites:
// one closes no lane of the ride, holds no light and is no checkpoint's. A road's shape is known once its chunk is here,
// so a site's pieces are made hidden, for the meshes' room, and put in their places when the rider comes near (place).
class Diversion {
    static get RULE() {
        return {
            classes: ['10m Strasse', '8m Strasse', '6m Strasse', 'Autostrasse', 'Ausfahrt', 'Einfahrt', 'Verbindung'],
            // The least the ride turns, and how much straighter the other road must be (radians), read over chordM
            turn: 40 * Math.PI / 180, straighter: 25 * Math.PI / 180, forkMore: 15 * Math.PI / 180, chordM: 25,
            // The most a road may bend at a node and still be the same road
            nodeTurn: 1.3,
            // How far along the road the works may reach, the gap from the ride's edge to the planks, and the end's margin
            reachM: 45, clearM: 1.6, endM: 3,
            planks: 5, plankM: 2.05,
            // The ride's corner is where it bends tighter than cornerM; its temporary lines go on leadM past each end
            cornerM: 45, leadM: 14,
            // Metres of the place where a road is closed before a rider comes: far enough to be there when it is seen
            seenM: 320,
            // A node this near a ring's middle line is on the ring; planks in one mouth of it; the least closed road
            // between the planks of its two ends; metres past the ring's edge where the roads' own paint is left out
            ringM: 5, ringPlanks: 4, ringGapM: 5, ringBareM: 5,
            // The language changes at the canton's border on the Gotthard pass road (local metres of the map's origin)
            italianZ: 4500, italianX: -12000
        };
    }

    // The works behind the planks: the kind, metres past them, the side of the road (1 its left) and the turn
    static get WORKS() {
        return [
            ['cone', 1.6, 0.8, 0], ['cone', 1.6, -0.8, 0], ['cone', 4.5, 0.82, 0], ['cone', 4.5, -0.82, 0],
            ['pallets', 6, 0.55, 0.2], ['heap', 8.5, -0.4, 0.5], ['digger', 12, -0.35, 0.35], ['fence', 11, 0.85, 0],
            ['kerbs', 15.5, 0.6, -0.15], ['roller', 19, 0.35, 0.1], ['pipes', 24, -0.55, 0]
        ];
    }

    // The roundabouts the rides pass, [x, z, radius of the ring's middle line]: the map's own mark (swissTLM3D's
    // KREISEL), its pieces joined end to end, those whose ring the ride touches
    static get RINGS() {
        return [
            [-1607, 1458, 6.6], [650, -492, 4.1], [312, -1185, 13.8], [279, -4515, 8], [-43511, 998, 6.1], [-55201, -2235, 9.7], [-55153, -4018, 15.1],
            [-55656, -5469, 6.3], [-55518, -5643, 7.5], [-55039, -5775, 5.9], [-54653, -5861, 7], [-32074, -10355, 9.5], [-30611, -9787, 9.6],
            [-41610, -13182, 4.4], [-36169, -12296, 7]
        ];
    }

    // The rides' ways through each ring: [{ring, passes: [{junction, s}], mouths: [{junction, s, edgeId}]}], a second time
    // through the same ring as one of its own. From the graph's index alone
    static rings(graph) {
        const out = [], { nodes } = graph;
        if (!nodes || !nodes.x) return out;
        for (const [x, z, radius] of Diversion.RINGS) {
            const on = n => Math.hypot(nodes.x[n] - x, nodes.z[n] - z) < radius + Diversion.RULE.ringM;
            const passes = graph.junctions.filter(j => on(j.node)).flatMap(junction => junction.passes.map(pass => ({ junction, s: pass.sIn }))).sort((a, b) => a.s - b.s);
            const taken = new Set();
            for (let k = 0; k < passes.length;) {
                const group = [passes[k++]];
                while (k < passes.length && passes[k].s - group[group.length - 1].s < 80) group.push(passes[k++]);
                const mouths = [];
                for (const { junction, s } of group) {
                    for (const { edgeId } of junction.incident) {
                        const key = `${edgeId}:${junction.node}`;
                        if (graph.rideEdgeIds.has(edgeId) || taken.has(key)) continue;
                        taken.add(key);
                        const e = graph.edges[edgeId];
                        mouths.push({ junction, s, edgeId, ring: on(e.a) && on(e.b) });
                    }
                }
                if (mouths.length) out.push({ ring: { x, z, radius }, passes: group, mouths });
            }
        }
        return out;
    }

    // The ring's closed part from a mouth, round to where it meets the ride again. Null while a part is not here yet
    static ringRoad(graph, ring, edgeId, node) {
        const rows = [], used = new Set(), { nodes } = graph, on = n => Math.hypot(nodes.x[n] - ring.x, nodes.z[n] - ring.z) < ring.radius + Diversion.RULE.ringM;
        let id = edgeId, from = node, run = 0;
        while (id !== undefined && !used.has(id)) {
            used.add(id);
            const e = graph.samples(id), edge = graph.edges[id];
            if (!e) return null;
            const forward = edge.a === from;
            for (let j = rows.length ? 1 : 0; j < edge.count; j++) {
                const i = forward ? j : edge.count - 1 - j, last = rows[rows.length - 1];
                if (last) run += Math.hypot(e.x[i] - last.x, e.z[i] - last.z);
                rows.push({ x: e.x[i], z: e.z[i], y: e.y[i], heading: e.heading[i] + (forward ? 0 : Math.PI), width: e.width[i], run });
            }
            from = forward ? edge.b : edge.a;
            if (graph.junctions.some(j => j.node === from)) break;
            const next = graph.edgesAt(from).find(q => !used.has(q.id) && !q.onRide && on(q.a) && on(q.b));
            id = next && next.id;
        }
        return rows;
    }

    static wrap(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }

    static word(x, z) {
        const R = Diversion.RULE;
        return z > R.italianZ && x > R.italianX ? 'it' : 'de';
    }

    // The junctions that may need one: [{junction, pass, edgeIds}], from the graph's index alone (no road's shape)
    static candidates(graph) {
        const out = [], R = Diversion.RULE;
        const rings = new Set(graph ? Diversion.rings(graph).flatMap(way => way.passes.map(p => p.junction)) : []);
        for (const junction of (graph && graph.junctions) || []) {
            if (rings.has(junction)) continue;
            const edgeIds = junction.incident.map(i => i.edgeId).filter(id => !graph.rideEdgeIds.has(id) && R.classes.includes(graph.edges[id].cls));
            if (!edgeIds.length) continue;
            for (const pass of junction.passes) out.push({ junction, pass, edgeIds });
        }
        return out;
    }

    // The road from a junction along an edge, straight on through its nodes: chainFrom's rows, and past a node with more
    // roads the two-lane one that goes on straightest. Null while a part of it is not here yet
    static road(graph, edgeId, node, lengthM) {
        const rows = [], used = new Set();
        let id = edgeId, from = node, run = 0;
        while (id !== null && !used.has(id)) {
            used.add(id);
            const e = graph.samples(id), edge = graph.edges[id];
            if (!e) return null;
            const forward = edge.a === from;
            for (let j = rows.length ? 1 : 0; j < edge.count; j++) {
                const i = forward ? j : edge.count - 1 - j, last = rows[rows.length - 1];
                if (last) run += Math.hypot(e.x[i] - last.x, e.z[i] - last.z);
                rows.push({ x: e.x[i], z: e.z[i], y: e.y[i], heading: e.heading[i] + (forward ? 0 : Math.PI), width: e.width[i], run });
                if (run >= lengthM) return rows;
            }
            from = forward ? edge.b : edge.a;
            const heading = rows[rows.length - 1].heading;
            let best = Diversion.RULE.nodeTurn;
            id = null;
            for (const next of graph.edgesAt(from)) {
                if (used.has(next.id) || next.onRide || !Diversion.RULE.classes.includes(next.cls)) continue;
                const n = graph.samples(next.id);
                if (!n) return null;
                const way = n.heading[next.a === from ? 0 : next.count - 1] + (next.a === from ? 0 : Math.PI);
                const off = Math.abs(Diversion.wrap(way - heading));
                if (off < best) { best = off; id = next.id; }
            }
        }
        return rows;
    }

    static at(rows, run) {
        let i = 0;
        while (i < rows.length - 2 && rows[i + 1].run < run) i++;
        const a = rows[i], b = rows[i + 1], t = Math.max(0, Math.min(1, (run - a.run) / Math.max(1e-6, b.run - a.run)));
        return {
            x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, width: a.width + (b.width - a.width) * t,
            heading: a.heading + Diversion.wrap(b.heading - a.heading) * t, grade: (b.y - a.y) / Math.max(0.1, b.run - a.run)
        };
    }

    // Which road a rider would take for the way at a candidate, and where it is closed: {rows, from, turn, heading},
    // null where none is, undefined while the roads are not here yet
    static closure(route, graph, { junction, pass, edgeIds }) {
        const R = Diversion.RULE, s = pass.sIn;
        if (s < R.chordM || s > route.length - R.chordM) return null;
        const { into, turn } = Diversion.bend(route, s);
        if (Math.abs(turn) < R.turn) return null;
        let best = null;
        for (const id of edgeIds) {
            const rows = Diversion.road(graph, id, junction.node, R.reachM);
            if (!rows) return undefined;
            if (rows.length < 2) continue;
            const end = Diversion.at(rows, R.chordM), way = Diversion.wrap(Math.atan2(end.x - rows[0].x, end.z - rows[0].z) - into), off = Math.abs(way);
            const taken = off + R.straighter <= Math.abs(turn) || (way * turn < 0 && off <= Math.abs(turn) + R.forkMore);
            if (!taken || (best && best.off <= off)) continue;
            best = { rows, off, way, turn, heading: into };
        }
        if (!best) return null;
        const length = best.rows[best.rows.length - 1].run, run = Diversion.clearRun(route, best.rows, s);
        return run === null ? null : { ...best, run, length };
    }

    // The planks: the first metre of a road where every part of its width has left the ride's band round s, or null
    static clearRun(route, rows, s) {
        const length = rows[rows.length - 1].run, a = Math.max(0, route.indexAt(s) - 60), b = Math.min(route.points.length - 2, route.indexAt(s) + 60), on = {};
        for (let run = 2; run < length - 1; run += 0.5) {
            const p = Diversion.at(rows, run);
            if ([-1, 0, 1].every((side) => {
                const lat = side * p.width / 2;
                route.nearestSegment(p.x + lat * Math.cos(p.heading), p.z - lat * Math.sin(p.heading), a, b, on);
                return Math.abs(on.distance) >= route.points[on.index].width / 2 + Diversion.RULE.clearM;
            })) return run;
        }
        return null;
    }

    // A site for each candidate, its pieces made and hidden
    static sites(works) {
        const graph = works.env && works.env.graph;
        if (!graph || !graph.edgesAt || !graph.samples) return [];
        return Diversion.ringSites(works).concat(Diversion.candidates(graph).map((from) => {
            const site = { id: `diversion:${from.junction.id}:${Math.round(from.pass.sIn)}`, diversion: true, closed: false, from, s: from.pass.sIn, lights: [], elements: [], waits: true };
            const { x, z } = works.route.sample(Math.max(0, Math.min(works.route.length, site.s)), {});
            Object.assign(site, { x, z });
            const word = Diversion.word(x, z), left = Diversion.bend(works.route, site.s).turn > 0;
            for (let k = 0; k < Diversion.RULE.planks; k++) site.elements.push(Diversion.piece(site, 'planks'));
            site.elements.push(Diversion.piece(site, `divert-${word}-${left ? 'left' : 'right'}`), Object.assign(Diversion.piece(site, 'sign'), { face: true }));
            for (const [kind] of Diversion.WORKS) site.elements.push(Diversion.piece(site, kind));
            return site;
        }).filter(site => site.from.pass.sIn > 0));
    }

    // A site for each way through a ring: for each mouth its planks, an arrow of either hand and a triangle, then the works
    static ringSites(works) {
        const R = Diversion.RULE;
        return Diversion.rings(works.env.graph).map((way) => {
            const s = way.passes[0].s, { x, z } = way.ring, word = Diversion.word(x, z);
            const site = { id: `diversion:ring:${Math.round(x)}:${Math.round(s)}`, diversion: true, closed: false, way, s, x, z, lights: [], elements: [], waits: true };
            for (const mouth of way.mouths) {
                mouth.planks = Array.from({ length: R.ringPlanks }, () => Diversion.piece(site, 'planks'));
                mouth.arrows = ['left', 'right'].map(hand => Diversion.piece(site, `divert-${word}-${hand}`));
                mouth.sign = Object.assign(Diversion.piece(site, 'sign'), { face: true });
                site.elements.push(...mouth.planks, ...mouth.arrows, mouth.sign);
            }
            way.works = way.mouths.some(m => m.ring) ? Diversion.WORKS.map(([kind]) => Diversion.piece(site, kind)) : [];
            site.elements.push(...way.works);
            return site;
        });
    }

    static settleRing(works, site) {
        const { route, env } = works, { graph, ground } = env, R = Diversion.RULE, { way } = site, roads = [];
        for (const mouth of way.mouths) {
            const { node } = mouth.junction, rows = mouth.ring ? Diversion.ringRoad(graph, way.ring, mouth.edgeId, node) : Diversion.road(graph, mouth.edgeId, node, R.reachM);
            if (!rows) return false;
            roads.push(rows);
        }
        site.waits = false;
        const inStop = (x, z) => (env.stopAreas || []).some(area => area.inside && area.inside(x, z));
        site.plan = { ring: way.ring, mouths: [] };
        way.mouths.forEach((mouth, k) => {
            const rows = roads[k], run = rows.length > 1 ? Diversion.clearRun(route, rows, mouth.s) : null;
            if (run === null) return;
            const length = rows[rows.length - 1].run, p = Diversion.at(rows, run);
            // (the ring's other end has planks of its own: one row where the two would stand together)
            if (mouth.ring && site.plan.mouths.some(m => m.ring && Math.hypot(m.x - p.x, m.z - p.z) < R.ringGapM)) return;
            if (inStop(p.x, p.z)) return;
            const stand = (e, at, lat, yaw) => Diversion.stand(e, Diversion.at(rows, at), lat, yaw, ground);
            const count = Math.min(R.ringPlanks, Math.max(1, Math.round(p.width / R.plankM)));
            for (let i = 0; i < count; i++) stand(mouth.planks[i], run + 0.6, (i - (count - 1) / 2) * R.plankM, Math.PI / 2);
            // The arrow, at the mouths a rider looks into: toward the side the ride goes past it
            const into = route.sample(Math.max(0, mouth.s - 8), {}).heading, on = route.sample(Math.min(route.length, mouth.s + 14), {}), off = Diversion.wrap(p.heading - into);
            if (Math.abs(off) < 1.75) {
                const side = (on.x - p.x) * Math.cos(p.heading) - (on.z - p.z) * Math.sin(p.heading), arrow = mouth.arrows[side > 0 ? 0 : 1];
                stand(arrow, run, 0, 0);
                arrow.grade = 0;
                stand(mouth.sign, run - 0.2, Math.sign(-side) * Math.max(1.5, p.width / 2 - 0.6), 0);
            }
            site.plan.mouths.push({ ring: mouth.ring, rows, run, length, x: p.x, z: p.z, width: p.width });
        });
        // The works on the longest closed part of the ring, clear of the planks at its other end
        const part = site.plan.mouths.filter(m => m.ring).sort((a, b) => b.length - a.length)[0];
        if (part) {
            let end = part.length;
            for (const m of site.plan.mouths) if (m !== part && m.ring) for (const q of part.rows) if (q.run > part.run + 1 && Math.hypot(q.x - m.x, q.z - m.z) < 2) end = Math.min(end, q.run);
            Diversion.WORKS.forEach(([, past, share, yaw], i) => {
                const e = way.works[i], half = (e.box.x1 - e.box.x0) / 2, long = Math.max(e.box.z1 - e.box.z0, e.box.x1 - e.box.x0) / 2;
                if (part.run + past + long > end - 1.5) return;
                const room = Math.max(0, part.width / 2 - half), q = Diversion.at(part.rows, part.run + past);
                Diversion.stand(e, q, Math.max(-room, Math.min(room, share * part.width / 2)), yaw, ground);
            });
        }
        if (!site.plan.mouths.length) site.plan = null;
        return Boolean(site.plan);
    }

    // Stands a piece on the drawn road at a row, `lat` to its left
    static stand(e, p, lat, yaw, ground) {
        e.x = p.x + lat * Math.cos(p.heading);
        e.z = p.z - lat * Math.sin(p.heading);
        const drawn = ground && ground.sideRoadY ? ground.sideRoadY(e.x, e.z) : null;
        e.y = (Number.isFinite(drawn) && Math.abs(drawn - p.y) < 1.5 ? drawn : p.y) + RoadMesh.LIFT_M;
        e.heading = p.heading;
        e.yaw = p.heading + yaw;
        e.grade = p.grade;
        e.lat = lat;
        e.hidden = false;
    }

    // The ride's turn at s and the way it comes in, read over chordM: a bend this tight turns the road's own heading
    // past half a circle inside that distance, so the chords are read and not the headings
    static bend(route, s) {
        const R = Diversion.RULE, at = d => route.sample(Math.max(0, Math.min(route.length, s + d)), {});
        const a = at(-R.chordM), n = at(0), b = at(R.chordM), into = Math.atan2(n.x - a.x, n.z - a.z);
        return { into, turn: Diversion.wrap(Math.atan2(b.x - n.x, b.z - n.z) - into) };
    }

    static piece(site, kind) {
        const box = Roadworks.geometries()[kind].boundingBox;
        return {
            kind, role: Roadworks.ROLE[kind] || 'heavy', site, s: site.s, lat: 0, x: site.x, y: 0, z: site.z, yaw: 0, heading: 0, grade: 0, hidden: true,
            box: { x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z, y0: box.min.y, y1: box.max.y }
        };
    }

    // Puts a site's pieces in their places once its roads are here. True when they changed
    static settle(works, site) {
        if (site.way) return Diversion.settleRing(works, site);
        const { route, env } = works, plan = Diversion.closure(route, env.graph, site.from);
        if (plan === undefined) return false;
        site.waits = false;
        site.plan = plan;
        if (!plan) return false;
        const R = Diversion.RULE, ground = env.ground;
        const stand = (e, run, lat, yaw) => {
            if (run > plan.length - R.endM && run > plan.run + 1) return;
            Diversion.stand(e, Diversion.at(plan.rows, run), lat, yaw, ground);
        };
        const width = Diversion.at(plan.rows, plan.run).width, count = Math.min(R.planks, Math.max(1, Math.round(width / R.plankM)));
        const [arrow, triangle] = site.elements.slice(R.planks);
        for (let k = 0; k < count; k++) stand(site.elements[k], plan.run + 0.6, (k - (count - 1) / 2) * R.plankM, Math.PI / 2);
        stand(arrow, plan.run, 0, 0);
        // (it faces the rider who comes along the ride, and stands upright)
        arrow.yaw = plan.heading;
        arrow.grade = 0;
        stand(triangle, plan.run - 0.2, Math.sign(-plan.turn) * Math.max(1.5, width / 2 - 0.6), 0);
        Diversion.WORKS.forEach(([kind, past, share, yaw], i) => {
            const e = site.elements[R.planks + 2 + i], half = Diversion.at(plan.rows, plan.run + past).width / 2;
            const room = Math.max(0, half - Math.min(half, (e.box.x1 - e.box.x0) / 2));
            stand(e, plan.run + past, Math.max(-room, Math.min(room, share * half)), yaw);
        });
        site.lines = Diversion.lines(works, site);
        site.lines.visible = false;
        if (works.group) works.group.add(site.lines);
        return true;
    }

    // Where the ride's corner starts and ends: the metres round s where it bends tighter than cornerM
    static corner(route, s) {
        const step = 2, bends = at => Math.abs(Diversion.wrap(route.sample(at + step, {}).heading - route.sample(at - step, {}).heading)) > 2 * step / Diversion.RULE.cornerM;
        let from = s, to = s;
        while (from > step && s - from < 40 && (s - from < 6 || bends(from))) from -= step;
        while (to < route.length - step && to - s < 40 && (to - s < 6 || bends(to))) to += step;
        return { from, to };
    }

    // The white lines of the closed road from the ride into the works, as a mesh laid on the paving: its centre line
    // and its edge lines. The map often starts such a road with a short piece at an angle, so the road's own paint is left
    // out round its mouth (RoadSurface.setDivert) and these run past the planks to where it starts again
    static lines(works, site) {
        const { route, env } = works, { plan } = site, M = RoadSurface.MARKINGS, ground = env.ground;
        const { from } = Diversion.corner(route, site.s), a = route.sample(from, {}), outer = -Math.sign(plan.turn);
        const pos = [], index = i => route.indexAt(Math.max(0, Math.min(route.length, i)));
        const heightAt = (x, z) => {
            const loc = ground.locate(x, z, { start: index(from - 12), end: index(site.s + 30) });
            const y = loc && Number.isFinite(loc.roadY) ? ground.drawnY(loc) : NaN;
            // (past the ride's edge the closed road's own surface can lie over the ride's verge: the higher is what is seen)
            let own = -Infinity, best = Infinity;
            if (!loc || Math.abs(loc.lateral) > a.width / 2) for (const q of plan.rows) { const d = Math.hypot(q.x - x, q.z - z); if (d < best) { best = d; own = q.y + RoadMesh.LIFT_M; } }
            return Math.max(Number.isFinite(y) ? y : a.y + RoadMesh.LIFT_M, best < 7 ? own : -Infinity) + 0.012;
        };
        // Points of a line: from the ride's own at the corner's start (`lat0` from its centre; null: from where it meets the
        // ride's edge, straight), to the closed road at the planks and on along it to where its own paint starts
        const last = Diversion.at(plan.rows, plan.run), mouth = Diversion.mouth(plan), on = {};
        const points = (lat0, share) => {
            const at = q => { const lat = share(q); return [q.x + lat * Math.cos(q.heading), q.z - lat * Math.sin(q.heading)]; };
            const Q = at(last), dir = [Math.sin(last.heading), Math.cos(last.heading)], out = [];
            if (lat0 === null) {
                for (let back = 0; back < 20; back += 0.5) {
                    const x = Q[0] - dir[0] * back, z = Q[1] - dir[1] * back;
                    route.nearestSegment(x, z, index(site.s - 40), index(site.s + 40), on);
                    if (Math.abs(on.lateral) < route.points[on.index].width / 2) break;
                    out.unshift([x, z]);
                }
            } else {
                const P = [a.x + lat0 * Math.cos(a.heading), a.z - lat0 * Math.sin(a.heading)], reach = Math.hypot(Q[0] - P[0], Q[1] - P[1]), n = Math.max(4, Math.round(reach / 0.5));
                const T = [Math.sin(a.heading) * reach, Math.cos(a.heading) * reach];
                for (let k = 0; k <= n; k++) {
                    const t = k / n;
                    out.push([0, 1].map(c => (2 * t ** 3 - 3 * t * t + 1) * P[c] + (t ** 3 - 2 * t * t + t) * T[c] + (3 * t * t - 2 * t ** 3) * Q[c] + (t ** 3 - t * t) * dir[c] * reach));
                }
            }
            for (let run = plan.run + 0.5; run < plan.run + 20; run += 0.5) {
                const p = at(Diversion.at(plan.rows, run));
                out.push(p);
                if (Math.hypot(p[0] - mouth.x, p[1] - mouth.z) > mouth.radius) break;
            }
            return out;
        };
        const line = (lat0, share, dash, gap) => {
            const P = points(lat0, share), half = M.lineWidthM / 2;
            if (P.length < 2) return;
            const rows = P.map((p, k) => {
                const f = P[Math.min(P.length - 1, k + 1)], g = P[Math.max(0, k - 1)], h = Math.atan2(f[0] - g[0], f[1] - g[1]);
                return [-1, 1].map((side) => { const x = p[0] + side * half * Math.cos(h), z = p[1] - side * half * Math.sin(h); return [x, heightAt(x, z), z]; });
            });
            let along = 0;
            for (let k = 0; k < rows.length - 1; k++) {
                const [[l0, r0], [l1, r1]] = [rows[k], rows[k + 1]], shown = !dash || along % (dash + gap) < dash;
                along += Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]);
                if (shown) pos.push(...l0, ...l1, ...r0, ...r0, ...l1, ...r1);
            }
        };
        line(0, () => 0, M.warning.dashM, M.warning.gapM);
        line(outer * (a.width / 2 - M.edge.insetM), q => outer * (q.width / 2 - M.edge.insetM), 0, 0);
        line(null, q => -outer * (q.width / 2 - M.edge.insetM), 0, 0);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, Diversion.paint());
        mesh.name = 'roadworks:diversion-lines';
        mesh.receiveShadow = true;
        mesh.userData.world = 'roadworks';
        return mesh;
    }

    // The middle of the closed road's mouth and the radius the junction's paint is left out in
    static mouth(plan) {
        const { x, z, width } = Diversion.at(plan.rows, plan.run - Diversion.RULE.clearM);
        return { x, z, radius: width / 2 + 4.5 };
    }

    static paint() {
        if (!Diversion.paintMaterial) {
            const [red, green, blue] = RoadSurface.MARKINGS.paint;
            Diversion.paintMaterial = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
            Diversion.paintMaterial.color.setRGB(red * 0.85, green * 0.85, blue * 0.85, THREE.SRGBColorSpace);
        }
        return Diversion.paintMaterial;
    }

    // What RoadSurface.setDivert reads of the site nearest (x, z), or null
    static markings(works, sites, x, z) {
        const site = sites.filter(q => q.plan).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0];
        if (!site) return null;
        const R = Diversion.RULE;
        if (site.way) {
            const { ring, passes } = site.way;
            return { from: passes[0].s - R.leadM, to: passes[passes.length - 1].s + R.leadM, x: ring.x, z: ring.z, radius: ring.radius + R.ringBareM };
        }
        const { from, to } = Diversion.corner(works.route, site.s);
        return { from: from - R.leadM, to: to + R.leadM, ...Diversion.mouth(site.plan) };
    }

    // The sites near (x, z) that wait for their roads, one a call. True when one was put in its place
    static place(works, x, z) {
        for (const site of works.diversions) {
            if (!site.waits || Math.hypot(site.x - x, site.z - z) > Diversion.RULE.seenM) continue;
            if (Diversion.settle(works, site)) return true;
        }
        return false;
    }

    // The plates' picture: an arrow plate for each word and way, and the round board
    static atlas() {
        if (Diversion.texture) return Diversion.texture;
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 512;
        const g = canvas.getContext('2d');
        g.fillStyle = '#8b8d90';
        g.fillRect(0, 0, 1024, 512);
        const words = { it: 'Deviazione', de: 'Umleitung' };
        for (const [i, [word, left]] of [['it', true], ['it', false], ['de', true], ['de', false]].entries()) {
            // (drawn to the right, in the cell's 640 x 128; the left one is the same shape turned over, its letters not)
            const y = i * 128, X = px => (left ? 640 - px : px);
            const arrow = (points, colour) => {
                g.beginPath();
                points.forEach(([px, py], k) => (k ? g.lineTo(X(px), y + py) : g.moveTo(X(px), y + py)));
                g.closePath();
                g.fillStyle = colour;
                g.fill();
            };
            arrow([[0, 0], [510, 0], [640, 64], [510, 128], [0, 128]], '#1c1a1b');
            arrow([[9, 9], [506, 9], [572, 64], [506, 119], [9, 119]], '#f6842a');
            g.fillStyle = '#1c1a1b';
            g.font = 'bold 84px "Helvetica Neue", Arial, sans-serif';
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText(words[word], X(266), y + 67, 460);
        }
        g.beginPath(); g.arc(832, 192, 180, 0, Math.PI * 2); g.fillStyle = '#c1121c'; g.fill();
        g.beginPath(); g.arc(832, 192, 128, 0, Math.PI * 2); g.fillStyle = '#f4f4f2'; g.fill();
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        texture.name = 'diversion-atlas';
        Diversion.texture = texture;
        return texture;
    }

    // The plates' faces [corners, uvs] for each word and way, toward -z, and the frame they hang on. Seen from -z the
    // element's +x is on the viewer's left, which is the way a left turn goes
    static faces() {
        const out = {}, u = px => px / 1024, v = py => 1 - py / 512, grey = [u(1000), v(490)];
        const low = 1.12, high = 1.6, half = 1.2, tip = half - 2.4 * 130 / 640, z = -0.05;
        const round = [], cy = 2.12, r = 0.42;
        for (let k = 0; k < 16; k++) {
            const a = k * Math.PI / 8, b = (k + 1) * Math.PI / 8;
            const p = t => [r * Math.cos(t), cy + r * Math.sin(t), z], q = t => [u(832 - 180 * Math.cos(t)), v(192 - 180 * Math.sin(t))];
            round.push([[[0, cy, z], p(b), p(a)], [[u(832), v(192)], q(b), q(a)]]);
            round.push([[[0, cy, z + 0.012], [p(a)[0], p(a)[1], z + 0.012], [p(b)[0], p(b)[1], z + 0.012]], [grey, grey, grey]]);
        }
        for (const [i, [word, left]] of [['it', true], ['it', false], ['de', true], ['de', false]].entries()) {
            // The picture's x (0 to 640) grows to the viewer's right, so the element's x falls with it
            const X = px => half - px / 640 * 2 * half, y0 = i * 128, U = px => u(px), end = left ? 130 : 510, back = left ? 640 : 0, point = left ? 0 : 640;
            const at = (px, top) => [X(px), top === 0.5 ? (low + high) / 2 : top ? high : low, z], map = (px, top) => [U(Math.max(0.5, Math.min(639.5, px))), v(y0 + (top === 0.5 ? 64 : top ? 0.5 : 127.5))];
            const [near, far] = left ? [end, back] : [back, end];
            const quad = [[near, 0], [near, 1], [far, 1], [far, 0]], nose = left ? [[point, 0.5], [end, 1], [end, 0]] : [[end, 0], [end, 1], [point, 0.5]];
            const list = [quad, nose].map(corners => [corners.map(c => at(...c)), corners.map(c => map(...c))]);
            const behind = list.map(([corners]) => [corners.slice().reverse().map(p => [p[0], p[1], z + 0.012]), corners.map(() => grey)]);
            out[`divert-${word}-${left ? 'left' : 'right'}`] = [...list, ...behind, ...round];
        }
        return out;
    }

    // The frame: two posts on feet, joined under the plates, and the middle one that carries the round board
    static frame(out) {
        const B = Roadworks.box, metal = Roadworks.COLORS.metal;
        for (const x of [-0.6, 0.6]) {
            B(out, x - 0.025, x + 0.025, 0.01, 1.62, -0.03, 0.02, metal);
            B(out, x - 0.04, x + 0.04, 0.01, 0.07, -0.45, 0.45, metal);
        }
        B(out, -0.6, 0.6, 0.55, 0.6, -0.03, 0.02, metal);
        B(out, -0.6, 0.6, 1.34, 1.39, -0.03, 0.02, metal);
        B(out, -0.025, 0.025, 1.39, 2.4, -0.03, 0.02, metal);
    }
}
