// A made-up railway for the mini fixture world (tests/fixtures/world/mini), in the rows swissTLM3D gives
// (tools/world/rail.mjs reads them the same way): a standard gauge line east of the ride through a tunnel and over a
// bridge, a narrow gauge line west of it with a rack section that crosses the ride on a level crossing, and a station
// on each. Its heights follow the land, eased, so the bed has cuts and fills; across the ride it takes
// the ride's height. Deterministic: no random, the land and the ride read from the folder.
import { landHeight } from './rail.mjs';

// The standard line's plan in the fixture's local metres, from west to east, and where its structures run (metres
// along it)
export const SYNTHETIC = Object.freeze({
  standard: Object.freeze({ from: [60, 200], to: [1000, 120], bend: 30, tunnel: [400, 500], bridge: [650, 700] }),
  narrow: Object.freeze({ from: [-470, 270], to: [-70, 330], bend: -20, rack: [100, 250], bridge: [305, 375] }),
  stations: Object.freeze([Object.freeze({ name: 'Mini Nord', line: 'standard', at: 150, side: 7 }), Object.freeze({ name: 'Mini Sud', line: 'narrow', at: 300, side: -6 })]),
  stepM: 10, easeM: 30
});

// The plan of a line: a gentle curve from `from` to `to`, bowed `bend` metres to the left at its middle
function plan(line, stepM) {
  const [x0, z0] = line.from, [x1, z1] = line.to;
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(len / stepM);
  const nx = -(z1 - z0) / len, nz = (x1 - x0) / len;
  const out = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, bow = Math.sin(Math.PI * t) * line.bend;
    out.push({ x: x0 + (x1 - x0) * t + nx * bow, z: z0 + (z1 - z0) * t + nz * bow, s: len * t });
  }
  return out;
}

// The ride's height where a segment p-q crosses one of its edges, or null
function rideCrossing(world, p, q) {
  for (const e of world.edges) {
    if (!e.onRide) continue;
    for (let i = 0; i + 1 < e.x.length; i++) {
      const rx = q.x - p.x, rz = q.z - p.z, sx = e.x[i + 1] - e.x[i], sz = e.z[i + 1] - e.z[i];
      const den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((e.x[i] - p.x) * sz - (e.z[i] - p.z) * sx) / den, u = ((e.x[i] - p.x) * rz - (e.z[i] - p.z) * rx) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { y: e.y[i] + (e.y[i + 1] - e.y[i]) * u, t };
    }
  }
  return null;
}

// The heights of a line: the land eased over easeM; through a structure the line runs straight from one end's height
// to the other's; across the ride, the ride's height eased in over easeM
function heights(world, pts, line, easeM) {
  const land = pts.map(p => landHeight(world.tiles, p.x, p.z) ?? 0);
  const ys = pts.map((p, i) => {
    let sum = 0, w = 0;
    pts.forEach((q, j) => { if (Math.abs(q.s - p.s) <= easeM / 2) { sum += land[j]; w++; } });
    return sum / w;
  });
  for (const span of [line.tunnel, line.bridge].filter(Boolean)) {
    const a = pts.findIndex(p => p.s >= span[0]), b = pts.findIndex(p => p.s >= span[1]);
    for (let i = a; i <= b; i++) ys[i] = ys[a] + ((ys[b] - ys[a]) * (pts[i].s - pts[a].s)) / (pts[b].s - pts[a].s);
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    const c = rideCrossing(world, pts[i], pts[i + 1]);
    if (!c) continue;
    const at = pts[i].s + (pts[i + 1].s - pts[i].s) * c.t;
    pts.forEach((p, j) => {
      const d = Math.abs(p.s - at);
      if (d < easeM) { const k = d / easeM, w = k * k * (3 - 2 * k); ys[j] = c.y + (ys[j] - c.y) * w; }
    });
  }
  return ys;
}

// The rows: each line cut where its facts change, as swissTLM3D cuts a track into rows
export function syntheticRailRows(world) {
  const { e0, n0 } = world.manifest.origin;
  const toLv95 = (x, z, y) => [x + e0, n0 - z, y];
  const rows = [];
  let id = 1;
  for (const gauge of ['standard', 'narrow']) {
    const line = SYNTHETIC[gauge];
    const pts = plan(line, SYNTHETIC.stepM);
    const ys = heights(world, pts, line, SYNTHETIC.easeM);
    const factsAt = s => ({
      kunstbaute: line.tunnel && s >= line.tunnel[0] && s < line.tunnel[1] ? 'Tunnel' : line.bridge && s >= line.bridge[0] && s < line.bridge[1] ? 'Bruecke' : 'Keine',
      zahnradbahn: line.rack && s >= line.rack[0] && s < line.rack[1] ? 'Wahr' : 'Falsch'
    });
    let start = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = factsAt(pts[i - 1].s), b = factsAt(pts[i].s);
      const last = i === pts.length - 1;
      if (last || a.kunstbaute !== b.kunstbaute || a.zahnradbahn !== b.zahnradbahn) {
        const end = last ? i : i;
        const facts = factsAt(pts[start].s);
        rows.push({
          id: id++, objektart: gauge === 'standard' ? 'Normalspur' : 'Schmalspur', kunstbaute: facts.kunstbaute, zahnradbahn: facts.zahnradbahn,
          anzahl_spuren: 1, ausser_betrieb: 'Falsch', museumsbahn: 'Falsch', standseilbahn: 'Falsch', anschlussgleis: 'Falsch', betriebsbahn: 'Falsch', verkehrsmittel: 'Bahn', name: null,
          geom: { type: 'LineString', coordinates: pts.slice(start, end + 1).map((p, k) => toLv95(p.x, p.z, ys[start + k])) }
        });
        start = i;
      }
    }
  }
  const stationRows = SYNTHETIC.stations.map((st, k) => {
    const line = SYNTHETIC[st.line];
    const pts = plan(line, 1);
    const p = pts[Math.min(pts.length - 1, Math.round(st.at))], q = pts[Math.min(pts.length - 1, Math.round(st.at) + 1)];
    const l = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    const x = p.x - ((q.z - p.z) / l) * st.side, z = p.z + ((q.x - p.x) / l) * st.side;
    return { id: 1000 + k, objektart: 'Haltestelle Bahn', name: st.name, geom: { type: 'Point', coordinates: toLv95(x, z, landHeight(world.tiles, x, z) ?? 0) } };
  });
  return { rows, stationRows };
}
