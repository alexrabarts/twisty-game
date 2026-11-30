// The timing lines of a world stage's board, as the server judges a ghost against them (functions/world-gates.json,
// GhostTrace.validate): the start line, each checkpoint and the finish, each the ride's centre at the station's s,
// in the world's metres to 0.1 m. Built from the ride alone (WorldData, WorldGraph, WorldRoute), as
// WorldEnvironment.buildStationsAndGates places the stations, so no land or scenery is loaded.
// tools/world/ghost-gates.mjs writes the file; tests/unit/ghost-board.test.js holds it to the data.
import { diskFetch } from './world-fetch.js';

const round = v => Math.round(v * 10) / 10;

export async function stageGates(game, id) {
    const { WorldData, WorldGraph, WorldRoute } = game;
    const { fetchFn } = diskFetch();
    const data = new WorldData({ base: WorldData.resolveBase(null, id).base, fetchFn, digest: async () => '0' });
    await data.load();
    const stage = data.manifest.stages.find(s => s.id === id);
    if (!stage) throw new Error(`no stage ${id}`);
    data.useStage(stage);
    const graph = new WorldGraph(data);
    const route = new WorldRoute(graph.rideSamples(), { stations: data.ride.stations, stages: data.ride.stages, graph });
    const from = data.stage ? data.stage.from : 0, to = data.stage ? data.stage.to : route.length;
    const stations = route.stations.filter(st => st.s >= from - 0.01 && st.s <= to + 0.01);
    const at = (st) => {
        const p = route.sample(st.s, {});
        return [round(p.x), round(p.y), round(p.z)];
    };
    return { start: at(stations[0]), gates: stations.slice(1, -1).map(at), finish: at(stations[stations.length - 1]) };
}

// The board id of a stage: `world-<id>-v<version>` (WorldTour.boardId)
export function boardStage(boardId) {
    const m = /^world-(.+)-v(\d+)$/.exec(boardId);
    return m ? m[1] : null;
}
