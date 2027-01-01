// A trail for the mountain bicycle: a slice of route.json with `trail: true`. Its line runs on the map's paths, which
// stay out of every other world (inspect.mjs isMotorRoad). The line between its waypoints is the one that keeps to
// natural ground and climbs least: a trail is ridden down.
const key = p => `${Math.round(p[0])},${Math.round(p[1])}`;

// Metres of way that a metre of climb is worth
const CLIMB_M = 15;

// The drawn width of a trail, and how tight and how rough it may be (resample.mjs, profile.mjs): a bicycle turns in
// 4 m and takes the ground's own rises. `crestMps`: the speed at which its sharpest crest lets the wheels go
export const TRAIL = Object.freeze({ widthM: 1.8, rMin: 6, rHairpin: 4, carrotM: 4, smoothM: 12, crestMps: 9, lineM: 5 });

export function trailCost(e) {
  if (/spur|kletter|faehre|autozug/i.test(e.cls) || /treppe/i.test(e.structure ?? '')) return 6;
  if (/^[12]m Weg$/.test(e.cls) && /natur/i.test(e.surface ?? '')) return /^1m/.test(e.cls) ? 1 : 1.15;
  if (/^3m/.test(e.cls)) return 2.2;
  return /^\d+m Strasse/.test(e.cls) ? 5 : 2.5;
}

// Marks the edges of the trail through `waypoints` ({e, n}) with `trail`. Returns them in order
export function markTrail(edges, waypoints) {
  const nodes = new Map(), ends = edges.map(e => [key(e.pts[0]), key(e.pts[e.pts.length - 1])]);
  edges.forEach((e, i) => { for (const k of ends[i]) (nodes.get(k) ?? nodes.set(k, []).get(k)).push(i); });
  // (a waypoint is on a path or beside one: the nearest vertex, and the end of its edge that is nearer)
  const nodeNear = (w) => {
    let best = null;
    edges.forEach((e, i) => {
      if (trailCost(e) >= 6) return;
      for (const [p, k] of [[e.pts[0], ends[i][0]], [e.pts[e.pts.length - 1], ends[i][1]]]) {
        const d = Math.hypot(p[0] - w.e, p[1] - w.n);
        if (!best || d < best.d) best = { d, k };
      }
    });
    return best.k;
  };
  const out = [];
  for (let w = 0; w + 1 < waypoints.length; w++) {
    const from = nodeNear(waypoints[w]), to = nodeNear(waypoints[w + 1]);
    const cost = new Map([[from, 0]]), back = new Map(), open = new Set([from]);
    while (open.size) {
      let at = null;
      for (const k of open) if (at === null || cost.get(k) < cost.get(at)) at = k;
      open.delete(at);
      if (at === to) break;
      for (const i of nodes.get(at) ?? []) {
        const e = edges[i], on = ends[i][0] === at;
        let run = 0, climb = 0;
        for (let j = 1; j < e.pts.length; j++) {
          run += Math.hypot(e.pts[j][0] - e.pts[j - 1][0], e.pts[j][1] - e.pts[j - 1][1]);
          const rise = ((e.pts[j][2] ?? 0) - (e.pts[j - 1][2] ?? 0)) * (on ? 1 : -1);
          if (rise > 0) climb += rise;
        }
        const next = ends[i][on ? 1 : 0], sum = cost.get(at) + run * trailCost(e) + climb * CLIMB_M;
        if (sum < (cost.get(next) ?? Infinity)) { cost.set(next, sum); back.set(next, [at, i]); open.add(next); }
      }
    }
    if (!back.has(to)) throw new Error(`no trail between ${waypoints[w].name} and ${waypoints[w + 1].name}`);
    const part = [];
    for (let k = to; k !== from; k = back.get(k)[0]) part.unshift(back.get(k)[1]);
    for (const i of part) { edges[i].trail = true; out.push(edges[i]); }
  }
  return out;
}

// The mapped line of a path shakes by a metre or two from vertex to vertex, and a shake tighter than the bicycle turns
// became a loop of its own in the ride. The line eased over `lineM` (a Gaussian's sigma), its ends where they were;
// heights are eased with it
export function easeLine(pts, lineM = TRAIL.lineM, stepM = 2) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const length = cum[cum.length - 1], n = Math.max(1, Math.round(length / stepM));
  if (length < lineM * 2) return pts;
  const at = [];
  for (let k = 0, i = 0; k <= n; k++) {
    const s = (length * k) / n;
    while (i < pts.length - 2 && cum[i + 1] < s) i++;
    const t = cum[i + 1] > cum[i] ? (s - cum[i]) / (cum[i + 1] - cum[i]) : 0;
    at.push(pts[i].map((v, c) => v + (pts[i + 1][c] - v) * t));
  }
  const reach = Math.ceil((lineM * 3) / stepM);
  return at.map((p, k) => {
    // (the window narrows to nothing at an end, which so stays in its place)
    const most = Math.min(reach, k, n - k), sum = p.map(() => 0);
    let all = 0;
    for (let j = -most; j <= most; j++) {
      const w = Math.exp(-0.5 * ((j * stepM) / lineM) ** 2);
      all += w;
      at[k + j].forEach((v, c) => { sum[c] += v * w; });
    }
    return sum.map(v => v / all);
  });
}
