# Graphics levels

The quality ladder is in `js/quality.js`. It has one table of graphics levels, `Quality.LEVELS`. Each level is the full set of settings that the game draws with. The frame time moves the game up and down the ladder. `Game.applyQuality` is the only code that puts a level in force.

## The levels

The lowest level is index 0. Full is the game as it was drawn before the ladder. The two levels over it add only the dearer effects of `js/effects.js` (see "The effects on the ladder").

| Level | `pixelRatio` | `shadowMap` | `msaa` | `bloom` | `treeShare` | `treeNear` | `effectMs` |
|---|---|---|---|---|---|---|---|
| 0 Lowest | 0.75 | 0 (none) | 0 | off | 0.4 | 0 | 0.2 |
| 1 Low | 1 | 0 (none) | 0 | on | 0.6 | 0 | 0.25 |
| 2 Medium | 1.25 | 1024 | 0 | on | 0.8 | 16 | 0.25 |
| 3 High | 1.5 | 2048 | 4 | on | 1 | 32 | 0.25 |
| 4 Full | 2 | 2048 | 4 | on | 1 | 48 | 0.4 |
| 5 Rich | 2 | 2048 | 4 | on | 1 | 48 | 0.7 |
| 6 Ultra | 2 | 2048 | 4 | on | 1 | 48 | 99 |

- `pixelRatio` is a cap. The game never draws more device pixels than the screen has.
- `shadowMap` is the size of the sun's shadow map. 0 turns the shadows off. Every material compiles again once at that change.
- **A change with no pause** (`js/qualitywarm.js`, `Game.changeQuality`). A level with other shadows or samples than the one drawn is made ready first, and the old level is drawn until then. `QualityWarm` compiles every material with the new level's lights, 6 a frame, waits for the driver, then draws each once into a 4 x 4 target with the new samples, 4 a frame. It takes one to two seconds. It has a scene of its own, so the world's lights and materials do not change. The sun keeps its `castShadow` flag at a level with no shadow map, as in the game: a program counts that flag. The Sun shadows effect goes the same way (`Game.applyEffects`). The end of a leg puts a waiting level in force at once (`Game.endWarm`). WebGPU does not use it: there a ride keeps those settings (`Quality.dearLevel`).
- `msaa` is the sample count of `Graphics.sceneTarget`. A change makes the target again on the next frame (`Graphics.setQuality`).
- `bloom` off skips the five bloom passes. The composite then adds no bloom.
- `treeShare` is the share of a world window's trees that the game draws. `Scenery.rankTrees` puts the trees in order from the bike, so the far trees go first. `Game.thinTrees` gives the share to the scenery (`Scenery.setTrees`). A tree is never solid. A classic leg has its own trees and does not use it.
- `treeNear` is the most trees of a world window that the game draws at the near level of detail (see "The trees' levels of detail"). Low and Lowest draw none: their nearest trees are at the mid level, the shapes the legs draw.
- `effectMs` is the most GPU time (ms, as measured) one effect may cost under the Auto preset. An effect dearer than it is held at a cheaper level, or off (`Effects.resolve`). A fixed preset does not read it.
- A tube's relief (the normals of its concrete and rock, `TubeShade.setDetail`) is drawn only at a level with a shadow map (Medium and over); its colours, bays and stains at every level. A uniform: nothing compiles.
- `Quality.FIELDS` holds the permitted values. A lower level never has more of a setting than a higher level. `tests/unit/quality.test.js` holds both rules.

To add a setting, add a column to every level and a row to `Quality.FIELDS`, then read it in `Game.applyQuality`. Keep the Full level equal to the game before the change.

## The trees' levels of detail

A world draws each species of tree (`Scenery.SPECIES`: spruce, larch, pine, fir, beech and ash) at three levels from `assets/trees/alpine.glb` (`tools/blender/tree_alpine.py`, `tree_species.py`):

| Level | Triangles | What it has | Drawn for |
|---|---|---|---|
| near | 750 to 1 270 | the trunk to the leader, each branch a spray with a sawtooth edge, leaf clumps with sky between them | the `treeNear` nearest trees within 140 m (`TREE_NEAR_M`) |
| mid | 174 to 212 | skirts of boughs, one leaf clump to a lobe at its near clumps' reach, or each of a pine's pads melted into one | the next 200 times the share within 420 m (`TREE_MID_CAP`, `TREE_MID_M`) |
| far | 54 to 64 | three notched skirts; a broadleaf's lobes, or a pine's pads, melted into one crown | the rest |

- On WebGPU the trees within 95 m wear leaves or needles over the near level (`js/world/leaves.js`): fewer and wider ones with distance, none at Low and Lowest. The near level's own foliage is drawn in and darkened under them.
- On WebGL the same leaves are on the 16 nearest trees within 75 m (`TreeLeaves.frame`, `TreeLeaves.WEBGL`), at the levels with 32 near trees or more (High and up). The reach shrinks to the first tree past the most, a little each frame, so no leaf appears at once. Their programs are drawn before the ride (`Scenery.warmGroup`) and small meshes of them stay in the scene for a change of level (`QualityWarm`).
- The shrubs (`Scenery.SHRUBS`: the alpine rose, from `assets/trees/shrubs.glb`) take the same three levels and the same rank: near 740 triangles, mid 112, far 20. Low and Lowest draw them at the mid level at the nearest, as the trees.
- One instanced mesh for each part of each shape at each level holds the window's trees (`Scenery.forest`, `trees:<shape>:<level>`). Before, each tile had a mesh for each shape. The window thus has fewer meshes and draw calls.
- `Scenery.rankTrees` chooses again when a tile comes or goes and for every 8 m the bike moves. It draws the nearest trees first. At their far level they share the triangle cap (`TRIANGLE_CAP`) with the houses and the boulders, after room for 16 near trees (`TREE_NEAR_KEPT`). A tree moves up a level only while the cap has room for it. So the window never holds more than the cap.
- Each tree has its own girth (0.88 to 1.12 of its height's width) and its own tint (`Scenery.treeTint`: 0.8 to 1 of its colours, toward blue or yellow). The tint is never over 1 in a channel, so no tree goes past its kind's caps.
- The near level is drawn darker against the palette (`Scenery.LEVEL_SHADE`). Its branches look up more than the mid level's skirts and the sky lights them more. At the palette's middle a near spruce stood lighter and yellower than the same tree one level further off.
- The larch has its own palette (`Vegetation.PALETTE.larch`), a lighter and yellower green. Over 1 650 m (`LARCH_FROM_M`) it takes a larger share of the conifers.
- Before the levels, a tile took its trees when it was built, at about 200 triangles each, until the caps were full. A tile built while the far tiles of the last window held the caps had no trees. Now every tile keeps its tree sites and the rank chooses over the window, so the nearest trees are always drawn.

Measured before and after on the same machine (Apple M-series GPU, the frame time as `world-quality` reads it, `world-budget --every 1000`):

| Measure | Before | After |
|---|---|---|
| Tremola, `world-budget` peak: triangles, instances, meshes | 469 783, 873, 685 | 458 375, 1 239, 673 |
| Gotthard leg, `world-budget` peak: triangles, instances, meshes | 448 971, 1 130, 605 | 448 289, 1 314, 596 |
| Trees drawn in a window, at the most (Tremola, Gotthard leg) | 529, 872 | 900, 900 |
| 2880 x 1800 at s 1319 (`--desk --measure`): frame, GPU | 14.8 ms, 10.2 ms | 13.4 ms, 9.7 ms |
| 960 x 540 at s 1319 (`--measure`): frame, GPU | 9.2 ms, 4.7 ms | 8.1 ms, 4.5 ms |
| Phone (`--phone`, two runs): Low frame | 11.7 and 9.0 ms | 10.9 and 9.5 ms |
| Phone (`--phone`, two runs): Lowest frame | 10.5 and 8.8 ms | 9.6 and 9.1 ms |

- The quality level was held at its start (Ultra on the desk) for every count.
- The Tremola was still over 450 000 triangles at km 2 and km 4 after this change. The window's room now holds every world under it: `.agent/system/world-data.md`, "The window's room".
- A tree costs about 0.1 ms or less of GPU time to draw at s 1319 in each run (`trees-none`). The runs drift by more than that.
- On a phone, Low and Lowest draw no near trees, and their far trees are cheaper than before. The frame time at each level stays inside the runs' drift.

`node tools/terrain-check.mjs world-tree-shots --world tremola --gpu --desk [--at s,s] [--out <dir>]` takes the chase view, a close view of the nearest tree and a middle view of the densest group 60 to 110 m out, at each station, with the window's counts. `tests/unit/treemodels.test.js` holds the levels' budgets and outlines, `tests/unit/world-meshes.test.js` the rank.

## The window's scenery comes and goes without a pop

The window's houses, boulders, tufts and trees are chosen again for every 8 m the bike moves, for every tile that comes or goes, and when the window's room changes (`Scenery.rankCaps`, `rankTrees`). Before this rule the furthest of them came in or went out at once, wherever they stood. `node tools/terrain-check.mjs world-pops --world <stage> --gpu [--from s] [--to s] [--stand 45] [--villages] [--out <dir>]` rides a stretch with every frame drawn and logs each change: what it was, its distance, whether it was in the view, and its cause. It reads the modelled trees, the houses (the far ones too), the boulders, the tufts and the forest's crown clumps. With `--stand` it stops the bike every 1 000 m, waits until the tiles hold still, then steps the quality ladder down and up, `--stand` frames at each level; it reads the frame as well as the things. With `--villages` it rides every village of the stage at 15 and 30 m/s. It fails on a pop in view in the ride, on a thing that comes or goes in view on a stand, and on a house first drawn in view within 250 m of the camera.

Measured on the first 4 km of the Tremola and of leg 3 (the far chase, 18 m/s, the player on the scooter):

| Measure | Tremola before | Tremola after | Leg 3 before | Leg 3 after |
|---|---|---|---|---|
| Pops (a thing's drawn share moves by more than half in one frame) | 41 348 | 24 521, all out of view | 46 469 | 19 920 |
| Pops in view | 14 631 | 0 | 16 889 | 1 (a far tree at 675 m, a tile let go of) |
| In view and out again within 2 s | 4 242 | 0 | 7 637 | 0 |
| Pops in view from the room | 598 | 0 | 335 | 0 |
| Fades in view | 0 | 20 439 | 0 | 15 238 |

The causes before: the rank's own churn as the bike moved (34 to 51% of the pops in view), tiles coming, going or built again (45 to 64%), the room (2 to 4%). Of the room's changes, 80% came from the land's tiles changing their level of detail, the rest from road sections and structures. The riders moved the room in neither ride.

The rules (`js/world/scenery.js`, at `Scenery.FADE_S`):

- **Held in view.** A thing drawn and in the camera's view (`Scenery.setView`, widened by `VIEW_WIDEN` of its distance for the camera's turn between two ranks) stays until it leaves the view or passes `HOLD_REACH` (1.3) times its kind's reach. A change of the room never cuts it. A step down the quality ladder (the trees' share) does, with a fade, once the bike moves on.
- **A stopped bike's view holds still** (`Scenery.holdsStill`). While the bike stays in its 8 m square and no tile comes or goes, a choice made again (a step of the ladder, a change of the room, a fade that ends) brings nothing into the view and takes nothing out of it, by a pop or a fade: a held thing stays at its level (a tree may still change its level, in a fade), and a thing in view that is not drawn is not taken. Out of view the choice changes at once. While the view holds still, the reach of the last choice holds nothing back either. The owner saw distant trees pop in with the bike stopped on the Tremola. The ladder steps by the frame time, and on a busy machine it stepped seven times in 80 s with the bike standing. A step of the trees' share took trees in view away or brought them back (two trees at 510 to 520 m on a stand at the owner's place). A dither over 0.5 s of a tree a few pixels high, in a frame where nothing else moves, reads as a pop. The probe rode at one level and never stood still, so it never saw this.
- **A tile built again.** A side road that changes near a tile builds its scenery again, and the new build can lose a tree, a boulder or a house the old had. What it loses fades out in view, as the things of a tile let go of do (`Scenery.leave` with what the new build keeps); before, it went at once (a far tree at 674 m on leg 3, in every ride).
- **Tufts are drawn within 400 m** (`TUFT_DRAW_M`). At a leg's end the ride has few near rows, and the tufts' cap went to tufts 2 km off, which a tile let go of took at once (197 pops in view on leg 1's last 400 m).
- **Held houses keep to the room.** A held house stays whole only within `HOLD_OVER` of the houses' share, standing or riding; past it the furthest go to their far level, in a fade. Kept whole whatever the room on a stand, a room that fell after a put-down left the houses 13 000 triangles over their share on leg 7.
- **Each thing its own fade.** A thing's fade is kept by its kind and place: a tuft's key is `u`, not `t` (the trees'), and a second of a kind at one place has its own. A tree and a tuft at one place shared one fade, and a tuft on leg 8 came in whole and went in a frame.
- **A thing that changes its level and goes.** A tree or a house that changes its level is drawn whole, its two levels in complementary pixels. When it is cut during the change, it goes from the level that has more of its pixels (`Scenery.settleSwap`). Before, it went at once.
- **The forest's crown clumps** (`TerrainMesh.clumps`, on the middle tiles from 700 m to 2 km) are part of the land's mesh. They came and went with their tile, at once: 7 077 pops in view on the Tremola's first 4 km, which the probe did not read before. The land's shader now draws a clump by a dither at the share its tile's distance from the bike gives (`TerrainMesh.clumpShare`): none where a tile changes its level (`WorldStreamer.TILE_LOD_M`), all of it `CLUMP_FADE_M` (120 m) further on. A tile that comes into the window fades its clumps in over 0.5 s, and a tile that the window lets go fades them out in its 3 s of grace (`TerrainMesh.stepClumps`, each frame from `Game`).
- **Room from out of view.** The held things take their room first. The rest is chosen nearest first in the room that is left, so what the room is short of is taken from what is out of view, the furthest first. Held things may stand `HOLD_OVER` (6 000 triangles) over the room at the most; past that the furthest of them fade out.
- **Fades.** A thing that comes or goes in view, and a tree that changes its level in view, fades over 0.5 s. Out of view it changes at once. A change of level that comes during a fade waits for the fade to end.
- **Tiles.** A tile built again keeps its things and their fades. The things of a tile the window lets go of fade out.
- **The room.** `Game.budgetWindow` counts the riders (the player's bike and rider, the crew, the cars) as a fixed share, `riderRoom`: the most of them shown at once in the last minute, and `Game.RIDERS_LEAST` (60 000) at the least. They move in and out of the window every few seconds, they are not scenery, and a fixed share holds them. Until 2026-12-25 every one of the leg's was held as if drawn. That was 51 022 triangles when the windows were measured, and 135 000 to 189 000 once the bikes and the cars were modelled in full, for the 23 000 to 55 000 on show, so the trees had no room. The rest is the median of the last three measures (one a second), so a section's old mesh beside its new one for a moment moves nothing; `setWindowRoom` keeps its own hysteresis. The trees have `Scenery.TREES_LEAST` (100 000 triangles) of their own whatever the room is, over the window if need be; a probe's budget gives a row that much more (`Scenery.treesOver`).
- **The player's bike** draws 30 776 triangles with its rider on the scooter. It is constant in a ride and moved the room in neither ride. The trail single's detail (bike15, lod0 19 296 triangles, 4 964 more than before) takes those 4 964 from the scenery's room for the whole ride: about one house, or about 90 far trees.

**The fade.** A screen-door dither in the materials the things are drawn with (`Scenery.fadeable`): a fragment whose interleaved gradient noise is under the cut is discarded. No blending, so no sorting and nothing drawn twice in a pixel. A level change draws the two levels in complementary pixels, so the tree is never thinner or doubled. A thing's share is carried in the fourth row of its instance matrix (an affine matrix has 0 there, and the shader sets it back to 0 before it uses the matrix); a tuft's and a house footing's in a vertex attribute, `fadeCut`. Each frame `Scenery.stepFades` writes the shares that move, with no allocation. The sun's shadow fades with the thing (`Scenery.fadeDepth`). The crew's bikes have no switch to fade: they draw their far file only. The player's bike changes from lod0 to lod1 30 m from the camera, which the chase views never reach.

**The cost.** `world-frametime --world tremola --gpu --desk` on the Mac mini (2880 x 1800, the median of five places), before and after in turn, two runs each: 18.4 and 18.6 ms before, 18.6 and 18.4 ms after. `world-budget` held the Tremola and leg 3 at 436 000 or under (now each level's window: "The window of each level"), and `world-steps` holds every step under 16 ms: the caps' choice reads and settles `STEP_THINGS` (400) things a step (read whole, it took 47 ms).

**The levels agree.** `tests/unit/scenery-levels.test.js` holds each lower level to the level above: the trees and the shrub as the world draws them (height within 10%, spread within 20%, base and middle within 2% and 7%, mean colour within 20% and its tint within 0.03), the crew's far bikes against the detail file's lod1 they are made from, and lod1 against lod0 (within 6%, 1%, 15% and 0.06). Drawn in the world's light at the distance each changes (140 m and 420 m), the trees' levels stood within 6% of each other in height and their bases on the same row of pixels. Three far bikes (duke390, panigale_black, z650) are 17 to 21% darker than their lod1 and the z750's lod1 21% darker than its lod0, in `KNOWN`, which may only shrink: `tools/blender/far.py` gives each new corner the occlusion of the nearest old one.

## The window of each level

The window's triangles are a column of the ladder (`Quality.LEVELS` `window`; the owner, 2026-11-30: "the window becomes a measured field of each level"). Before, every device and level kept 436 000 (`Scenery.WINDOW_TRIANGLES`, 3% under the probes' 450 000, chosen 2026-11-15 with no measure behind it).

| Levels | Window | Probe budget (`Quality.budgetOf`) | Instances (`Quality.LEVELS` `instances`) |
|---|---|---|---|
| 0 Lowest, 1 Low, 2 Medium, 3 High | 436 000 | 450 000 | 1 400 |
| 4 Full, 5 Rich, 6 Ultra | 560 000 | 578 000 | 1 800 |

- **The rule.** What the land, the roads, the far land and the riders draw does not change with the level, so the whole difference goes to the scenery: `Scenery.capsOf(window)` scales `TRIANGLE_CAP`, `HOUSE_TRIANGLES`, `TREE_ROOM` and `HOUSE_FLOOR` by `(TRIANGLE_CAP + window - 436 000) / TRIANGLE_CAP`, each keeping its share of the cap. `Game.applyQuality` gives the level's window to the scenery (`Scenery.setWindow`) and measures the room against it at once (`Game.budgetWindow`). A probe holds a level to `window / 0.97` to the next 1 000 (`Quality.WINDOW_SHARE`): `world-budget --levels <i,j|all>` walks the stage once at each level fixed and checks each row against its own level's budget; without it each row is checked at the level in force. The instances scale as the window does: each level's `instances` is 1 400 times its window over 436 000, to the next 100 over (`tests/unit/quality.test.js`), and the probe holds each row to its level's. The meshes (800) do not change.
- **Measured with the probe that lets tiles, the held shot and the fades go** (2026-12-01, `world-budget --levels all --every 500`). The most of each, the walk at each level (triangles; instances):

  | Levels | Tremola | Leg 3 (andermatt-goeschenen) |
  |---|---|---|
  | 0 to 3 (window 436 000) | 425 588 to 434 780; 1 174 to 1 175 | 426 274 to 435 938; 1 091 to 1 092 |
  | 4 to 6 (window 560 000) | 530 531 to 532 324; 1 304 | 525 557 to 528 660; 1 154 to 1 156 |

  Every row is under its level's window. The instances are held by the scenery's own caps, not by the window: `TREE_CAP` 900, `BUILDING_CAP` 300, `BOULDER_CAP` 110 and the marker stones, with the roadworks' props beside them. At a window of 600 000 the scenery draws all it has and the instances do not move (Tremola s 4 000: 1 301; leg 3 s 900: 1 134). So 1 800 is the share the window gives, and the caps keep the window about 500 under it.
  Frame / GPU ms at those peaks (`world-quality --gpu --desk --levels 3,4,5,6`, two runs, the mini unless named): leg 3 s 900 (1 113 instances, 507 000 triangles at Ultra) Ultra 15.1 / 11.5 (laptop), 20.8 / 16.4; Rich 15.8 / 12.0 (laptop), 21.5 / 17.1; Full 12.1 / 8.6 (laptop), 17.2 / 13.1; High 8.1 / 5.3 (laptop), 11.1 / 7.8. Tremola s 4 000 (1 301 instances, 504 000 triangles) Ultra 19.6 / 15.0, 20.0 / 15.2; Rich 19.6 / 14.8, 20.6 / 15.1; Full 18.8 / 11.9, 16.2 / 12.0; High 10.6 / 7.1, 10.9 / 7.2. At a window of 600 000: leg 3 Ultra 21.1 / 16.5, 20.6 / 16.5, Full 16.3 / 12.9, 16.6 / 12.9; Tremola Ultra 18.9 / 14.9, 19.6 / 15.0, Full 15.5 / 11.8, 15.8 / 11.9. These are the same as the frames measured before at these windows (above): the instances add no draw call (one instanced mesh is one call) and their triangles are the window's. Full holds under the step down (20.8 ms) at each.
  - Before, the leg 3 walk at Ultra ended past the finish, where the stop scene's held shot started and raised the land and the scenery's reach. `placeAt` never ended it, so every later level counted the shot: 640 000 to 690 000 triangles, 66 tiles drawn of 29 held, up to 1 475 instances. A put-down now ends the stop scene (`Game.endStopScene`, as Restart leg does), and a row taken while the shot is in force is a note, not the ride's window. `placeAt` also ends the scenery's fades (`Scenery.stepFades`), which step on the frames' dt: on a slow host what had left the window was still counted beside what came in.
- **The held shot** keeps the base window's caps (`StopScene.RAISE` and each stop's `raise` cap hold it under 450 000).
- **A step on a stand.** The view of a stopped bike holds still (`Scenery.holdsStill`): a step down to a smaller window takes nothing out of the view until the bike moves on. The held things may stand over the room by `HOLD_OVER` and by what the window stepped down by while the view held still (`Scenery.holdOver`); before, a room that fell by more than `HOLD_OVER` took held trees in view out. A step back up keeps that allowance until the bike moves: the room is measured against the larger window only at the next `Game.budgetWindow`, after the choice the step asks for, and an allowance given back with the step let 236 trees in view on leg 3 at s 998 fade out in that choice (`world-pops --stand`; `tests/unit/scenery-still.test.js`).
- **The phone's levels** (Lowest to High: `Quality.START` starts a phone or a tablet there) keep 436 000. `tests/unit/quality.test.js` holds it.
- **Full, Rich and Ultra share one window**: the levels over Full differ in their effects only (`tests/unit/effects.test.js`).

Measured with `node tools/terrain-check.mjs world-quality --gpu [--desk | --phone] --at <s> [--window <n>] [--levels <i,j>]` (each level fixed in turn, its window's room measured and the scenery chosen again before it is timed; the median of 40 frames; the window's triangles as `world-budget` counts them) at the densest stations: leg 3 at s 900 (Andermatt: the village and the railway yard; the local rail data present) and the Tremola at s 2 000 (the houses at km 2). `--desk` is 1440 x 900 at a pixel ratio of 2; `--phone` 390 x 844 at 3 with the CPU 4 times slower. On the Mac mini (`heavy -c browser --hosts laptop,mini,mbp`: the runs on the laptop, under a load of 14 to 20, are left out), frame / GPU ms:

| Level (buffer) | Leg 3, 436 000 (two runs) | Leg 3, 600 000 | Tremola, 436 000 (two runs) | Tremola, 600 000 |
|---|---|---|---|---|
| 6 Ultra (2880 x 1800) | 20.2 / 15.5, 24.4 / 18.7 | - | 17.5 / 10.2, 19.0 / 14.6 | - |
| 5 Rich (2880 x 1800) | 23.1 / 18.4 | 20.1 / 15.9 | 15.8 / 11.1, 19.8 / 15.4 | 19.0 / 15.4 |
| 4 Full (2880 x 1800) | 18.6 / 13.5 | 17.0 / 12.7 | 13.5 / 7.9, 16.6 / 12.6 | 15.2 / 11.7 |
| 3 High (2160 x 1350) | 13.6 / 8.9 | 11.4 / 7.6 | 10.1 / 4.6, 10.8 / 7.2 | 10.0 / 6.9 |
| 2 Medium (1800 x 1125) | 7.5 / 4.2 | 7.7 / 4.3 | 7.5 / 3.3, 6.9 / 3.9 | 6.6 / 3.8 |
| 1 Low (1440 x 900) | 6.1 / 2.9 | 5.0 / 2.8 | 8.9 / 4.3, 4.9 / 2.4 | 4.5 / 2.4 |
| 0 Lowest (1080 x 675) | 4.5 / 1.7 | 3.6 / 1.7 | 6.2 / 2.9, 3.9 / 1.4 | 3.3 / 1.4 |
| Window drawn | 417 000 to 422 000 | 535 000 to 539 000 | 424 000 to 437 000 | 454 000 to 487 000 |

The phone page, 436 000 at every level (leg 3; the Tremola), frame / GPU ms: Ultra 18.1 / 7.1, 16.4 / 5.9; Rich 15.7 / 6.7, 12.4 / 6.4; Full 14.5 / 5.5, 10.0 / 4.6; High 8.9 / 3.8, 9.1 / 3.5; Medium 11.3 / 2.5, 7.5 / 2.2; Low 9.4 / 1.9, 8.2 / 1.5; Lowest 6.7 / 1.4, 8.0 / 1.1.

- With the windows now in force (560 000 at Full, Rich and Ultra; two runs, the laptop then the mini), frame / GPU ms: leg 3 Ultra 15.5 / 11.2, 20.4 / 15.8; Rich 15.4 / 11.2, 20.0 / 15.9; Full 12.2 / 8.4, 16.2 / 12.5; High (436 000) 8.4 / 5.0, 10.7 / 7.5, the window drawn 512 000 at Full. The Tremola Ultra 14.8 / 10.3, 18.8 / 14.5; Rich 15.7 / 11.3, 19.5 / 15.3; Full 11.6 / 7.8, 15.5 / 11.6; High 8.2 / 4.5, 10.1 / 6.8, drawn 489 000 at Full.
- At 600 000 the scenery draws all it has (900 trees, the villages whole within 300 m): leg 3 drew 535 000 to 539 000, the Tremola 454 000 to 487 000. A window over about 560 000 is not used on these legs.
- The window's cost is inside the runs' drift on the mini: 120 000 more triangles drawn moved Full by -1.6 to +1.7 ms between runs whose own frames at one window differed by up to 4 ms. Full holds under the step down (20.8 ms) at every run and window. Rich and Ultra are over it at 436 000 already on leg 3 (the effects and the pixels); Auto steps them down to Full there, whatever their window.
- The phone's frame is the CPU's (the throttle): its draw calls, not its triangles. Every level is under the budget at 436 000.

`world-pops --stand` steps the ladder through every window on each stand (see "The window's scenery comes and goes without a pop").

## Houses in a village

The owner saw houses appear near the bike in the villages. The cause was the houses' share of the window (`HOUSE_TRIANGLES`, 77 000), not the stream: a house model is about 4 000 triangles, so the share held about 19 whole houses, nearest first. In a village the next house came in when it was the 19th nearest, 26 to 100 m from the bike. With the streamer settled at every 10 m (so no build was late), houses were first drawn in view within 250 m on every leg with a village: 54 on leg 2 (Andermatt), 146 on leg 3, 187 on leg 6, and more where the room was short.

Now every house within `BUILDING_REACH_M` (450 m) is drawn, `HOUSE_FAR_CAP` (400) at the most. The nearest within `HOUSE_NEAR_M` (300 m) are drawn whole while the share has room, and the rest at a far level (`Scenery.houseLevels`). The far level is made from each model in code ("A far level looks like its model", below). All the far houses are one mesh (`Scenery.farHousesMesh`), with each house as a run of its vertices and its share in `fadeCut`, so a village of a few hundred houses adds no instance to the window's 1 400. A plain hut or wall block far off is in that mesh too, its materials' colours baked into its vertices (`Scenery.bakedPart`): drawn instanced, the huts took two instances each past the parts' cap, and the Tremola stood at 1 406 instances in node. The houses spend no more of the window than the whole houses nearest first came to before, the far ones included (`spend` in `rankCapsSteps`): spent to the share's last triangle, the far houses took the room the trees had (21 far trees from 743 m at the Gotthard leg's km 3, 11 in the chase view). A house that changes its level in view fades from the one level to the other, with its footing whole. On a stand a house keeps its level.

Past 450 m the houses go on at their far level out to `HOUSE_OUT_M` (1 200 m), those in view first, then the nearest, up to `HOUSE_OUT_TRIANGLES` (8 000, less at a smaller window). Up to the base window those triangles are on top of the houses' and the trees' shares, out of the 3% the window keeps spare; at Full and up the trees give the room (on top there, five stations stood over the budget, the worst by 19 000: `world-budget`). At the base window, taken from the shares they cost 27 trees at the Tremola's start and 52 on the Gotthard leg (`world-tree-count`). Before, a village came in house by house from 450 m.

`world-pops --villages` rode the villages of every leg at 15 and 30 m/s: none of their houses (4 059 first drawings) was first drawn in view within 250 m, so the stream was not late at 30 m/s. Before, 123 were on the Gotthard leg, 102 on leg 2 and 299 on leg 3. The far boxes stand where their whole houses stand (the same matrix); a check reads each far house as a thing of its own from the mesh's `farHouses` (its placement and its far box), as world-clearance does.

## A far level looks like its model

The owner saw the village houses swap from their whole model to a far level in the middle distance: some houses read as bright boxes with red roofs, others as flat dark grey blocks, plainly not the houses seen close. Two causes:

- The far houses' colours were decoded twice. The far level's colours are linear, as the whole houses' are, but they were float colours with no `linearColors` mark, so `Graphics.fixColorSpaces` decoded them again as sRGB. The far houses were drawn at 0.1 to 0.5 of their models' luminance. `Scenery.farHousesMesh`, `farHouse` and `bakedPart` now mark their colours linear.
- The far level was a box of the walls and a gable roof from the eaves to the ridge in the mean colour of every face of the model, the hidden ones too: no overhang at the eaves or the verges, no chimney, no balcony, one colour for a plaster storey under timber ones.

`Scenery.farHouse` now makes the far level from the model's own faces. The walls are the plinth's box (`Scenery.wallsOf`). The roof is a slab `FAR_HOUSE.slab` (0.3 m) deep: each slope is the plane through the ridge that fits the model's pitched faces best, and the slab reaches as far as the faces on that plane do (the eaves and the verges). Each piece of the model that stands `FAR_HOUSE.margin` (0.3 m) or more off the walls and the roof is gathered on a 0.5 m grid into blocks, and the largest `FAR_HOUSE.blocks` (3) are boxes: a chimney (run down into the roof), a balcony and its wooden front, a dormer. Each face takes the mean albedo of the model seen square on to it (`Scenery.bakeFace`: the nearest face of the model within 0.5 m in front and 1.2 m behind, a block's through to the wall behind it). A tall face is cut into at most two bands where the colour changes across it (`Scenery.bandFace`): a stone plinth, a plaster storey under logs. Each face is drawn at `FAR_HOUSE.tone` (0.8) of that albedo: the whole house's surface maps, its glass and the shadows of its own eaves and balconies draw it about a fifth darker in the sun than the mean of its colours (in the game's frame, `tools/far-look.js`: at 1 the far houses stood 22 to 27% lighter in the sun, at 0.85 4 to 9%, at 0.75 5 to 9% darker). `tests/helpers/far-pairs.js` takes the tone back out, so the rasteriser compares the albedo. A model with no pitched roof is its box (`Scenery.farBox`). Each window of the model is a pane just proud of its wall in the glass's own colour (`Scenery.panesOf`), and the walls take their colour without the glass. The far level is 38 to 156 triangles where it was 14 (a raise of 24 to 142 a house: the windows take 26 to 66 of it); the houses' share of the window stays as it was, so in the densest village a few fewer houses are whole.

`tests/helpers/far-match.js` measures a pair of levels with no GPU: each drawn by a small rasteriser at the switch distance, from eight sides and two heights (4 and 20 degrees), on a screen 1 080 px high at 70 degrees, 4 x 4 samples a pixel. The outline is the soft IoU of the two masks (worst view). The tone is the mean linear luminance of each under one sun and a sky, with the sun on the camera's side and behind the model, the colours as the GPU reads them. `tests/helpers/far-pairs.js` builds every pair the game swaps: each house and shed model at 100 and 300 m, a hut, each tree and shrub level against the next at `TREE_NEAR_M` and `TREE_MID_M`, the coach at its `farM`, each detailed bike's `lod0` against its `lod1` at `BikeModels.FAR`. `tests/unit/far-match.test.js` holds the targets (IoU 0.9 or more; luminance within 5%, a single view within 15%) and a `KNOWN` table of the pairs that miss them today, which may only shrink. `node tools/far-match.mjs [--groups house,tree] [--views]` prints every number; `node tools/terrain-check.mjs world-look --world <stage> --gpu --script tools/far-look.js --out <dir>` stands a village group and a tree line beside the ride and saves each at both levels from the switch distances, in the sun and in the shade, with the IoU and the luminance from the game's own frame.

Measured (worst view IoU; far luminance over near, mean over the views):

| Pair | Before | After |
|---|---|---|
| Houses and sheds (7 models, 100 and 300 m) | IoU 0.71 to 0.82; -80 to -90% | IoU 0.95 to 0.98; -7 to +4% |
| The village group in the game's frame (`far-look`, 100 and 300 m) | IoU 0.85 to 0.88; -82% in the sun | IoU 0.975 to 0.985; -2 to +2% in the sun and the shade |
| A hut | IoU 1; -67% | IoU 1; 0% |
| Pine, near to mid (140 m) | IoU 0.48 | IoU 0.78 (the mid level is the near tree's pads, each melted into one) |
| Beech and ash, mid to far (420 m) | IoU 0.70 to 0.72 | IoU 0.83 to 0.84 (the far crown is every lobe melted into one, at the reach of the near clumps) |
| Beech and ash, near to mid (140 m) | IoU 0.74 to 0.79 | IoU 0.72 to 0.76 |

What is left (the `KNOWN` table): a conifer's near level has sky between its fronds that its mid level has not (IoU 0.50 to 0.62 at 140 m), the shrub and the conifers' far levels are coarser than their mid ones (0.62 to 0.75 at 420 m), the coach's far file has no roof unit and a shallower windscreen (IoU 0.95, one view +85%; its mirrors are in), and a bike's `lod1` is 6 to 12% darker than its `lod0` (IoU 0.91 to 0.98).

## A house's shaded side

The owner saw the houses cast shadows, but their walls away from the sun were not drawn darker than the walls in it. The cause was the sky, counted twice. The land, the rock, the walls by the road and the trees are Lambert materials: the sky lights them through the hemisphere and the ambient light alone. The houses, their far level, their footings, the forts and the landmarks are standard materials, and a standard material also takes the sky's environment map (`Graphics.updateEnvironment`) at its full strength. With each light put out in turn, the map gave 65 to 85% of a wall's light in the sun and 85 to 95% of a wall's light away from it, the sun only 30 to 50% of the wall in it. The normals were not the cause: every face of every building model has its own normal (`tests/unit/house-normals.test.js`), and the far level is drawn flat.

`LandShade.building` lights a building's materials: the environment map at `LandShade.BUILDING.sky` (0.45), and the colour times `lift` (1.45) in the shader, so the wall in the sun keeps its tone and a far level reads the model's own colours. Glass keeps the full map for its reflections. `LandShade.adopt(parts, { building: true })` gives it to the houses, sheds, forts and landmarks; `Scenery.farHouseMaterial` and `Scenery.footingMaterial` take it too. The huts drawn in code are Lambert and never took the map.

`node tools/terrain-check.mjs world-look --world <stage> --gpu --script tools/house-light-look.js [--query houseLightAblate] --out <dir>` measures it. At the start and each town of the stage it looks square on at the wall of each near and far house that faces the sun most, once in the sun and once with the sun turned half round, so the same pixels face away from it. It fails on a house whose wall away from the sun is drawn over 75% of itself in the sun (encoded luma), and on a median over 60%. A wall the high day sun reaches at a third of its strength reads up to 74%. The owner's photos give about 51% (24% linear) for stone in the sun and in the shade of the same building.

Measured with `tools/house-light-look.js`, ten houses on each stage (six near, four far), the wall away from the sun over itself in the sun, median encoded luma (linear in brackets):

| Stage (time) | Before | After | Near after | Far after |
|---|---|---|---|---|
| Tremola, the start and Airolo (day) | 66% (45%) | 57% (33%) | 52 to 72% | 53 to 58% |
| Airolo up to the lookout, the start and Airolo (dawn) | 59% (35%) | 49% (25%) | 39 to 56% | 46 to 50% |
| Andermatt to Göschenen, the start and Andermatt (dawn) | 53% (29%) | 40% (17%) | 36 to 74% | 35 to 40% |

The median luma of the wall in the sun is within 0.05 of before (0.34 to 0.35 on the Tremola, 0.38 to 0.42 at Airolo, 0.33 to 0.35 at Andermatt). A first round at `sky` 0.3 and `lift` 1.6 gave 55%, 46% and 35%, but the critics read dark timber and stone in shade under the dawn sun as black (a quarter of their sunlit tone); this round keeps them brown. Roofs that face away from a dawn sun are near black before and after: the dawn light's own fill, not the buildings'.

## The effects on the ladder

The effects (`js/effects.js`, rules in [rendering.md](rendering.md), "Effects") are not columns of the levels: each effect carries its own measured cost, and a level carries `effectMs`. `Game.applyEffects` puts in force, for each effect, the highest level up to the player's choice that costs no more than `effectMs` of the level in force (Auto only). So as the frame time steps the ladder down, the step to Rich gives up the effects over 0.7 ms (the high occlusion and the edge smoothing), the step to Full those over 0.4 ms (the shadow cascades and the low occlusion), and only the step from Full to High loses pixel ratio; there only the effects of 0.25 ms or less are left (land detail, reflections, grade, glare, speed blur).

A row may keep a level longer than its cost (`keep` in `Effects.LIST`, read by `Effects.keepOf`): that level counts as `keep` ms on the ladder. Two do. The roadside (`js/world/roadside.js`): its Low counts as 0.25, so a phone has it at every level over Lowest, and its High as 0.4, so a desktop has it down to Full; it is the dearest row and the most look for its time. And the ground texture: its Medium (1.7 ms) counts as 0.7, because it is the most look for its time of any effect. So the ground texture goes down in three steps: the step to Rich gives up its High (the relief, 0.6 ms, hard to see) with the high occlusion and the edge smoothing; the step to Full gives up Medium for Low (1.4 ms, the largest saving there) with the shadow cascades and the low occlusion; the step from Full to High turns Low (0.3 ms) off with the pixel ratio. A step is a uniform: the land's program is the same at every level, the textures are made once in a worker as the settings are read (`Effects.prepare`), so a step never compiles or makes a texture. The ladder's own rules (three windows under 40 frames a second down, eight good windows at 60 up, the grace, and a rest of 1 to 16 minutes for a level that was left for being too slow) are the hysteresis; the ground texture adds none. `world-ground-flip` rides 2.2 km in the far chase while the dialog and the ladder flip it 480 times: no land tile is lost or left undrawn, the land always has a program, and the only frames over 50 ms are the ones that compile (the first change of the cascades).

## What the effects cost

Measured with `node tools/terrain-check.mjs world-quality --world tremola --gpu --desk --measure --rounds 3 --effects high` (and `--effects edgeBlur,ao=low` for the low occlusion) on the Mac mini (`heavy -c browser`, an Apple M-series GPU) at a 1440 x 900 view at a device pixel ratio of 2 (2880 x 1800 pixels, as the owner's screen), in the chase view at s 1319 by day, at s 7900 in the rain (`--at 7900`) and at night (`--night`). Each effect in force is turned off against the frame with every effect on (`fx-<id>`). The number is the draw's time (submit and the wait for the GPU, `savedRenderMs`); the browser's GPU timer read up to eight times as much on that machine and its sums did not add up, so it is not used. Runs drift by about 0.2 ms.

| Effect | Day | Rain | Night | In `Effects.LIST` |
|---|---|---|---|---|
| Ambient occlusion high | 0.9 | 1.1 | 0.5 | 1.1 |
| Ambient occlusion low | 0.6 (day only) | | | 0.6 |
| Edge smoothing | 0.8 | 0.7 | 0.6 | 0.8 |
| Steady edges (at 0.9 of the pixels a side; 1 ms at 1440 x 900 on a plain screen; no phone measured) | 0.1 to 0.4 | | | 0.4 |
| Sun shadows (cascades) | 0.6 (+0.2 submit) | 0.6 | 0.6 | 0.6, CPU 0.2 |
| Headlight glare | 0 (not drawn by day) | 0 | 0.2 | 0.2 |
| Speed blur | 0 | 0.2 | 0.1 | 0.2 |
| Colour grade | 0 | 0 | 0.2 | 0.2 |
| Land detail | 0.1 | 0 | 0 | 0.1 |
| Reflections | 0.1 | 0 | 0.1 | 0.1 |
| Ground texture low / medium / high (`world-quality --desk --measure --parts fx-groundTex` at s 1319, 1600 and 2600 by day, the most of the three; at the Balanced preset's 2160 x 1350 Medium is 0.7 to 1.0) | 0.3 / 1.7 / 2.3 | | | 0.3 / 1.7 / 2.3 (Medium kept as 0.7) |
| Ground cover (s 1600, the defaults and `groundCover`, 5 rounds, two runs: 165,000 more triangles) | 1.0 and 1.3 (GPU 0.9, 1.1) | | | 1.3 |

**Rock by leg.** A crag is blocks of granite (`Roadside.slabGeometry`, shapes 0 to 3), but on the legs in `Roadside.PLATES.stages` it is tilted plates (`platesGeometry`, shapes 4 to 7) in a paler stone (`uRockTone`). To give another leg this rock, add its id there.

The roadside was measured apart (`world-look`, level off, low and high in turn, seven rounds of seven frames, median of the paired differences, the Tremola at s 1319, 5934 and 10900, 23 December 2026): at 2880 x 1800 its Low adds 1.5 to 2.3 ms and its High 4.9 to 5.8 ms to a frame of 20 to 21.5 ms, the draw's submit 0.3 to 0.4 and 0.6 to 0.8 ms of it. Grass is half of it (2.5 to 3.6 ms), shrubs 0.8 to 1.3, the crags 1.0 to 1.2. On the phone page (487 x 1055, the same GPU, so no measure of a real phone) Low adds 1.7 to 2.2 ms.

The whole frame with every effect on drew in 11.6 ms by day. For scale: the pixel ratio from 2 to 1.5 saved 3.4 ms, the samples 1.9 ms, the shadows 1.5 ms.

The defaults (the occlusion low, land detail, the cascades, reflections, grade, glare and speed blur on, the ground texture at Medium; edge smoothing off, since the 4 samples already smooth the edges) and the frame time (`world-frametime`, the median of five places, on the mini):

| View | Before the effects | With the defaults |
|---|---|---|
| 960 x 540 | 4.3 and 4.4 ms (worst 6.6, 5.9) | 5.0 and 5.3 ms (worst 6.9, 7.1) |
| 2880 x 1800 (`--desk`) | 14.2 and 13.7 ms (worst 20.7, 18.8) | 15.7 and 15.4 ms (worst 21.3, 17.9) |

With the ground texture at Medium (the default since it came in) the 2880 x 1800 median was 17.3 ms (worst 22.5) against 16.2 ms (worst 20.4) with it off, one run after the other on the mini. That is over the 16.7 ms budget but under the 20.8 ms that steps the ladder down, so on that machine Auto holds the top level. A slower GPU steps down to Rich and then Full, where Medium and then the textures go first.

Two pairs, each taken one after the other on the same machine. So the defaults keep the owner's size of frame inside the 16.7 ms budget on that GPU, and Auto takes the dearer ones off first where it is slower. No effect adds a triangle to the scene: `world-budget` counted 457,633 before and 457,722 with the defaults at s 2000 (the window was over 450,000 there before the effects too; a third run from another folder counted 532,892 with the game before the effects, so the count moves with the order the models load in). `tests/unit/effects.test.js` holds that no effect in force costs more than its level's share, that a step down never turns an effect on, and that the three dearest effects are off at every level under the full pixel ratio.

A desktop starts at Ultra (`Quality.START`), a phone where it did before (Low, Medium or High), so a phone has only the near-free effects until its frame time shows headroom.

**The weather stays.** A row marked `weather` (the sea of cloud, the rain on the visor) keeps its lightest level at every step of the ladder (`keep` 0), and `Effects.problems` refuses one that does not. The detail decides how the weather is drawn, never whether it is there. Only the player's own choice turns it off.

The settings dialog (`js/settings.js`) sets the preset: Auto releases the ladder (`quality.release`), Low, Balanced and High fix it (`quality.fix`) at `low`, `high` and `ultra`.

## Rain on the visor

`js/visor.js` (`VisorRain`), drawn by `Graphics.renderVisor`. The last pass: the composite (or the edge smoothing) goes to `visorTarget`, and the visor's pass draws that to the canvas with the drops on it. It bends the finished picture, as glass in front of the eye does, so no other pass knows about it. A dry glass skips the pass.

- **The water** (`VisorRain.step`): `amount` rises over 3 s in full rain and falls over 6 s out of it. The rain that reaches the rider (`VisorRain.reaching`) is the weather's rain by its strength, less the cover of a tunnel or a gallery (`tubeShareAt`).
- **Three kinds of drop**: beads that sit and dry, runners that slide down at a low speed, streamers the wind drives outward. How far the last two have gone is added up each frame, so a change of speed changes how fast a drop moves and never where it is.
- **The middle stays clear** (`LOOK.clear`, `LOOK.full`): the rider has to read the road there.
- **The program** is made on the first frame, under the picture, not at the first rain in mid-ride.
- **Backticks**: the shader is a template string, so a backtick in one of its comments ends it.
- **Cost**: 0.6 to 1.1 ms with the glass wet at 2880 x 1800 on the Mac mini, on frames of 23 to 30 ms. It is not in the table above, which is a dry ride's.

## The held shot at a leg's end

At a leg's end the camera flies to the stop's hold and holds there for the card (`StopScene`, [world.md](world.md), "The stop scene at a leg's end"). A view that holds still can draw more than a ride can. `StopScene.RAISE` gives, for each level, what the held shot raises over the level in force. `Game.raiseShot` puts it in force in two parts:

- **From the scene's start:** what is built once. The land's level of detail by distance (`WorldStreamer.tileLodM` over `TILE_LOD_M`, 700 and 2 000 m), the share of trees and the near trees, the reach of the near and mid trees, and the trees' triangle cap (`Scenery.setShot`). The streamer builds it while the camera flies for 9 s, so nothing comes in after the camera holds.
- **Once the camera holds:** what each frame draws. The pixel ratio, the shadow map (4 096, never over the GPU's largest texture), the samples and the effects up to `effectMs`. A new shadow map, render target or program can cost one frame of up to 200 ms. In the fly that showed as a jump of the picture. On a still view it does not show.

The ladder holds its level through the scene (`Game.holdQuality`). `Game.dropShot` puts the level in force again at the end of the scene. A level fixed in the scene (the tuning panel, the settings dialog) keeps the raise over it (`Game.applyQuality`).

| Level | Raise from the start | Raise once it holds |
|---|---|---|
| 0 Lowest | land 1 000 / 2 500 m, trees 0.6 | none |
| 1 Low | land 1 200 / 3 000 m, trees 0.8 | none |
| 2 Medium | land 1 500 / 4 000 m, all trees, mid trees to 600 m | none |
| 3 High | land 2 000 / 5 000 m, all trees, 48 near, mid trees to 800 m, cap x 1.2 | none |
| 4 Full, 5 Rich, 6 Ultra | land 2 500 / 6 000 m, all trees, 48 near, near trees to 220 m, mid to 1 000 m, cap x 1.4 | pixel ratio 2, shadow map 4 096, 4 samples, every effect the player chose |

The held view's own land and ride (`viewM`, `WorldStreamer.setView`) and the window's room for them (`windowScale`, `Game.raiseShot`), from the scene's start:

| Level | `viewM` | `windowScale` |
|---|---|---|
| 0 Lowest | 1 200 m | none |
| 1 Low | 1 500 m | none |
| 2 Medium | 2 000 m | 1.1 |
| 3 High | 2 500 m | 1.2 |
| 4 Full, 5 Rich, 6 Ultra | 4 000 m | 1.5 |

The streamer holds the land tiles and the ride's sections in the view's angle (10 degrees wider each side) out to `viewM`, at the land's level of detail by distance, so the far land in the picture is the tiles' and not the far grid's 100 m cells. A stop's `raise` may cap `viewM` (`Game.shotViewM`). `StopScene.viewHouses` adds the houses in the view out to `viewM`.

**The held-shot budget is 530 000 triangles at Ultra** (was LEG_BUDGET, 450 000), for the owner's ask for more of the roads at a higher detail (2026-12-02). Measured with `world-shot` at Ultra on the Mac mini (2026-12-02): Airolo lookout 433 407 before, 520 814 after; Susten pass 442 061, 487 298; Grimsel pass 336 789, 410 386; Furka 423 961, 454 842. The land's tiles take the most of it (lookout: 198 098 to 271 364). A `viewM` cap cannot hold the lookout to 450 000 and keep the road: at 2 500 m it drew 507 607, at 1 800 m 480 126; the Susten at 2 200 m 456 609. The reason the budget can rise: the held frame stays under the ride's own frame at the same level on the same machine (18.4 ms, "The cost" above). Held frame at the lookout (`world-shot --levels`, Mac mini, the median of 40 frames), before / after:

| Level | Desk frame ms | Desk triangles drawn | Desk heap MB | Phone frame ms | Phone heap MB |
|---|---|---|---|---|---|
| 6 Ultra | 15.3 / 16.8 | 571 728 / 679 191 | 195 / 348 | 13.1 / 17.8 | 192 / 303 |
| 5 Rich | 15.1 / 17.0 | 571 730 / 679 193 | 218 / 357 | 9.4 / 12.9 | 197 / 303 |
| 4 Full | 15.0 / 17.3 | 398 410 / 505 871 | 235 / 368 | 11.6 / 13.1 | 189 / 329 |
| 3 High | 8.7 / 10.2 | 314 930 / 422 395 | 226 / 378 | 6.7 / 10.0 | 209 / 328 |
| 2 Medium | 5.2 / 6.3 | 331 136 / 425 520 | 247 / 394 | 6.2 / 8.8 | 225 / 352 |
| 1 Low | 3.7 / 4.9 | 304 534 / 383 853 | 268 / 431 | 4.4 / 6.6 | 218 / 355 |
| 0 Lowest | 2.6 / 3.6 | 302 350 / 353 545 | 257 / 440 | 3.7 / 5.4 | 239 / 371 |

The probe steps down the levels in one page, so the heap adds up level by level; the held view's tiles add about 110 to 150 MB of heap and 20 more tiles. The worst frame at Medium to Lowest after (26 to 105 ms) is the probe's own step: each level sets another `viewM`, and the tiles are built again in the frames it measures. In the game the level holds through the scene.

Each stop with a held shot has a `raise` cap in its data (tools/world/route.json, then the folder's manifest), so the held shot at Ultra stayed under LEG_BUDGET (450 000) with a margin before `viewM` (the budget is now 530 000, above). The cap takes the lower of the level's raise and its own. Measured with `world-shot` at Ultra (2026-11-26):

| Stop | Cap: land, scenery share | Held shot |
|---|---|---|
| Hospice square (Tremola's end) | 800 / 2 000 m, 1 | 400 560, 420 702 |
| Lookout over Airolo (leg 1's end, the Gotthard leg's) | 1 200 / 3 000 m, 0.55 | 421 628, 405 426 |
| Andermatt hotel (leg 2's end) | 700 / 2 000 m, 0.85 | 377 168 |
| Airolo car park (leg 1's start, the Tremola's) | 1 000 / 2 500 m, 1 | 423 076 |
| Göschenen car park (leg 3's end) | 700 / 2 000 m, 0.85 | 420 351 |
| Susten pass (leg 4's end) | 1 000 / 2 500 m, 1 | 427 565 |
| Gadmen car park (leg 5's end) | 1 000 / 2 500 m, 1 | 410 512 |

Without a cap the held shots read up to 620 334 (Göschenen). The lookout's own land adds little: its scenery (173 000 triangles of trees and houses) is what the share cuts.

A phone or a tablet starts at Lowest to High (`Quality.START`). Those levels raise nothing that each frame pays for. With the pixel ratio 2 and the effects over High, the phone page's held frame went from 6.2 to 8.6 ms (worst 18 ms) on a computer's GPU, so a real phone would stall.

Frame time of the held shot at the Gotthard lookout, without and with the raise (`node tools/terrain-check.mjs world-shot --world gotthard-north --gpu --desk --levels` on the Mac mini, one job alone, 1440 x 900 at a device pixel ratio of 2; the median of 40 frames: the scene's step, the land's update, the draw and its wait):

| Level | Buffer | Frame ms, without / with | GPU ms, without / with | Triangles, without / with |
|---|---|---|---|---|
| 6 Ultra | 2880 x 1800 | 12.1 / 12.5 | 8.9 / 9.5 | 662 559 / 773 115 |
| 5 Rich | 2880 x 1800 | 12.1 / 12.7 | 8.9 / 9.5 | 662 559 / 773 115 |
| 4 Full | 2880 x 1800 | 14.0 / 15.3 | 8.4 / 9.5 | 242 315 / 549 575 |
| 3 High | 2160 x 1350 | 6.9 / 6.8 | 4.8 / 4.8 | 242 315 / 275 837 |
| 2 Medium | 1800 x 1125 | 3.8 / 4.0 | 2.0 / 2.4 | 240 649 / 269 103 |
| 1 Low | 1440 x 900 | 2.6 / 2.6 | 1.3 / 1.4 | 199 767 / 216 873 |
| 0 Lowest | 1080 x 675 | 2.2 / 2.8 | 0.8 / 0.7 | 187 203 / 216 855 |

- Full, Rich and Ultra raise the effects to the player's choice: at Full that turns the ground cover on (the larger count of triangles).
- The fly itself (the same run, every frame drawn): median frame 9.9 ms, the worst 28.1 ms. Before the raise was cut in two parts, frames of 160 and 205 ms came in the fly.
- The phone page (`--phone`: 390 x 844 at 3, touch, the CPU 4 times slower; a computer's GPU), with the raise as it is now at Lowest to Medium: Lowest 4.1 / 4.5 ms, Low 5.5 / 5.7 ms, Medium 6.8 / 6.5 ms, without and with.
- The pictures of each level are written next to the run (`~/Library/Caches/twisty-world/lookout-shots`, outside the repo).

## The lakes

A world's lakes are drawn as water (`js/world/water.js`). The elevation model reads a lake's surface, not its bed, so the land under a lake is flat at the lake's level, and `TerrainMesh` paints it in the water colour. `Water` draws a water surface over that paint. The effect row `water` (`js/effects.js`) chooses the level. Off draws the land's paint alone, as before. The physics never reads the water.

- **The surface.** One mesh for each tile with water nodes (`WorldData.ZONE.water`), built once while the tile's land is drawn, one tile a frame (the largest lake's tile takes up to 12 ms). A water node stands at the highest water node within `LEVEL_REACH` (6 nodes, 48 m) that is within `LEVEL_STEP_M` (1 m) of it, plus `LIFT_M` (3 cm). Thus a lake is level and never under the land at its nodes, and a stream keeps its fall. The reach is inside the padded grid that each tile reads from its neighbours (`PAD`, 8 nodes), so two tiles find the same level at the edge they share. A ring of one land node round the water stands at the water's level with no cover: the water fades out over the land's own paint, so the shore has no hard line. Deep water (64 m or more from the shore) is drawn in blocks of 4 x 4 cells. The largest tile has 3 410 triangles; all the Haslital's water is 28 518 and the Gotthard's 5 440. The window's room (`Scenery.WINDOW_TRIANGLES`) counts them as it counts every mesh.
- **No fight with the land.** The water is transparent, writes no depth and has a polygon offset (-1, -4) over the land it lies on. Where the land rises out of the water, the land is in front.
- **The waves.** One tiling slope texture made in code (`Water.waveField`: 56 waves with whole wave numbers over the tile, so it repeats with no seam), read at three periods, directions and speeds (`OCTAVES`: 41 m, 12.3 m and 3.4 m; 0.5, 0.32 and 0.17 m/s), with a long swell of two sines (`SWELL`) and slow patches of calm and ruffled water (`STREAKS`, the texture's height at 310 m). Each octave fades out with distance, the finest first, so the far water is smoother and has no glitter. The slopes are small (0.022 to 0.03): a calm mountain lake.
- **The light.** Fresnel (Schlick, 0.02 at the normal): looking down the water is dark and the body colour shows; at a grazing view it is a mirror. The sky's reflection is `scene.environment` (the sky baked without its sun), softer with distance. The sun's glint is drawn by the water itself, sharp (two lobes) and broken by the waves. Three's direct specular is left out: the bike's rim and fill lights would make glints of their own. Rain, snow and mist dull the glint.
- **The mirror** (High only). A mirrored camera draws the scene into a target of 0.35 of the drawing buffer's side (at most 1 024 px across), with the near plane cut to the water (three's Reflector). It is drawn once a frame, at the first water mesh in the game camera's view (`Water.beforeRender`), and only for a lake that is level (two in five of its nodes in one half-metre band, `Water.levelOf`), within 1 600 m, in view, over 150 nodes on the tiles it crosses, and that covers 1% of the screen as the eye sees it past the land (`Water.seen`: 16 sights a tile, rays read against the land's height). A lake that crosses tiles is one lake. The mirror leaves out the water, the ground cover and the boulders. Water off the mirrored level (a stream, a pond above the lake) takes the sky's reflection. It draws the sky, the land, the far country, the woods, the houses and the big landmarks (`Water.hiddenOf` hides the rest), and the choice of lake is kept for `PLANAR_ASK_MS`. The mirrored draw moves `renderer.info.render.frame`, so `drawnFrame` is set again after it: without that every water mesh in view drew the mirror once more. A lake with no mirror takes the sky's reflection, darkened for low rays, which would meet the mountains.
- **The colour.** The body is deep teal to dark at depth (`LOOK.deep`) and lighter in the shallows (`LOOK.shallow`), by the distance to the shore (half deep at 22 m). The cover goes from 0 at the ring to 1 at 20 m from the shore, so the shallows show the land's paint through them. The depth is the distance to the shore: the data has no lake bed.
- **Glacier lakes.** `Water.SILT` lists the lakes that glaciers feed, by place and level. Their colour and share go into the mesh as `aSilt` (one value at each vertex): ground rock makes them pale from shore to shore, with half the mirror. A lake that is not in the list keeps the colours above.
- **The haze.** `LandShade.haze`, as every world material. With the far lakes here the water fades from 11 to 14 km; without their file, from 1 800 to 2 600 m into the land's paint.
- **Past the tiles** (`js/world/farlakes.js`). The far land knows forest, rock and ice alone, so the rest of a lake was a meadow. `FarLakes` draws it with the same material: the map's lakes of a hectare or more within 14 km of a world's tiles (`assets/farlakes/<folder>.json`, made by `node tools/world/farlakes.mjs`), cut into the tiles' own grid once, the pieces whose tile is drawn left out. Some 1 200 triangles at Lake Brienz.
- **The mirror in WebGPU.** A target's first row is its top there and its foot in WebGL: `uReflectMatrix` turns y over (`flat`). Without it a lake mirrored the meadow at its shore.

The levels of the row:

| Level | Octaves | Swell, streaks | Mirror | Cost (ms) | Ladder (Auto) |
|---|---|---|---|---|---|
| Low | 2 | no | no | 0.2 | every level |
| Medium | 3 | yes | no | 0.3 | Full and Rich |
| High | 3 | yes | yes | 1.0 | Ultra |

Measured with `world-quality --gpu --desk --measure --rounds 5 --parts fx-water` (a 2880 x 1800 frame on the Mac mini, the water turned off against the frame with it on, the draw's time):

| Place (`--at`) | Water level in force | Draw calls on, off | Render ms saved with it off (5 rounds) |
|---|---|---|---|
| Gotthard north s 11 320, the mirror drawn (before the screen-share rule) | High | 461, 337 | 1.3; 0.7 in a second run |
| Gotthard north s 11 320, lake mirrored by an earlier rule | High | 540, 424 | 1.3 to 1.8 |
| Gotthard north s 11 320, no lake fills 1% of the view | High | 459, 451 | 0.3 |
| Gotthard north s 11 320 | Medium (`--effects preset:high,water=medium`) | 345, 338 | 0.3 |
| Gotthard north s 11 320 | Low | 460, 452 | 0.2 |
| Tremola s 1 319, a pond at Airolo 1 km off and 30 px across (before the screen-share rule: mirrored) | High | 1 194, 734 | 1.5 |
| Tremola s 1 319, after it | High | 917, 916 | 0 (within the drift) |

So the budget: the water adds at most 0.3 ms at every level under Ultra, and at Ultra up to about 1.5 ms (and 120 to 460 draw calls, the scene drawn again) while a lake fills 1% of the view or more; nothing where no lake is drawn. The mini was shared with other jobs: the frame times of separate runs drifted by several ms, so only the paired numbers above are read. A mirror over a forest shore (the Tremola's pond) drew 460 more calls: that is why the mirror needs a lake that fills the view.

`node tools/terrain-check.mjs world-look --world gotthard-north --gpu --desk --script tools/water-look.js --out <dir>` finds each lake the ride passes within 450 m of and takes the far and near chase views, two close views from 6 m over the water, each with the water and without it, and a short sequence of the waves. `tests/unit/world-water.test.js` holds the surface's rules.

## The streams and the falls

The brooks, rivers and waterfalls beside a ride are drawn as running water (`js/world/streams.js`). The effect row `streams` (`js/effects.js`) chooses the level. The physics never reads them.

- **The lines** come from swissTLM3D by `tools/streams/extract.mjs`, into `assets/streams/<folder>.json` (52 to 245 KB, 19 to 84 KB as sent). It writes nothing into a world folder. It reads the land's heights, so run it again after a re-import. Every stream within 900 m of the ride is kept, and out to 2.2 km a steep one that shows as a white line. Dry gullies are left out.
- **Late summer** (`Streams.lateSummer`). The files hold every mapped brook. The game draws one only from where 3 km of stream drain into it (1.5 km with a mapped waterfall): the smaller ones are dry in the season of the ride. A dry bed keeps its trees and boulders out (`streams.beds`), and grass grows over it. A brook ends where the water of the wider one it joins begins.
- **Sunk.** The land has a node every 8 m, so it has no bed for a brook, and a strip on the grass looked stuck on. The fragment shader puts the water 0.2 to 0.6 m below the land: the eye's ray goes on below the surface (`vStreamEye`), so the near bank hides part of the water and the far bank shows as a cut face of turf and earth. It fades out from 50 to 160 m, where it cannot be seen.
- **Cascades** (`Streams.cascade`). A stream of 1.8 m or more on a slope over 0.38 to 0.6 is white from side to side, half as wide again (2 m at most), and runs between crags that `Roadside.block` stands within 5 to 11 m of it, whatever the bank's own slope. Its cut face, and a wide river's, is wet rock.
- **The size.** The map gives none. The kilometres of stream that drain into a point are summed down the net, and `Streams.widthOf` turns them into metres (1 km is about 1 m, the Aare below Guttannen 15 m). A river whose bed the map draws (`Fliessgewaesser` in the ground cover) takes its width from the bed (`bed`), at most `Streams.BED.mostM` and only where the game's land is level across it.
- **Glacier water.** `milk` is the share of the water that comes off a glacier (`iceOf`: each glacier's area goes to the streams that start by it, and is summed down the net with the kilometres). The shader makes that water pale and hides the bed: the Rhone at Gletsch 0.7, the Aare 0.2, the Reuss at Andermatt 0.
- **The low ground.** The land has a node every 8 m, so a mapped line can lie some metres up the bank. The tool moves each line across itself to the low ground (at most 12 m, `settle`).
- **The strip.** One mesh for each tile a stream crosses, laid on the drawn land in rows every 6 m, with a wet stony bank each side. A pair of rows belongs to the tile that holds its middle. It is raised where the land rises between two rows, and each vertex is drawn a little nearer the eye along its own line of sight, so the far land's larger triangles do not cut it.
- **No tiles.** The wave picture repeats every 3 to 5 m on a river. `streamAny` reads another part of it for each patch of about 3 m, chosen by a noise map (`Streams.noiseTexture`, 128 texels over 380 m), and blends neighbours where they are most alike. The same map makes calm stretches and broken ones, 8 to 30 m long (`calm`).
- **The flow.** Each row carries the time the water takes to reach it. The pattern (`streamSheet`) runs down hill with it, faster and longer drawn where it is steep and in the middle of the bed. No patch rides the river: each lives about 1.5 s, is made again elsewhere in the pattern while it is unseen, and every place is at its own moment of that life. Slow eddies and a quick churn push the pattern about, and a second, finer sheet boils up without running. White water stands against the boulders and flickers there. Every rate is a whole number over the 400 s the clock runs.
- **The white** grows with the slope (`whiteOf`): patches on a river, most of a hillside's brook, all of a fall. A span the map calls a waterfall is at least as white as a slope of 1.8.
- **High falls** (`js/world/veil.js`). A mapped fall of 150 m or more (`Veil.DROP_M`) is no strip on the land but a veil in the air in front of the rock: it leaves the lip, gathers speed as a falling thing does up to 27 m/s, widens, comes apart into heads with tails, and sways with the wind at the foot. `Streams` leaves the rows out that it stands for (`run.veiled`) and puts the spray at its foot.
- **Sheer walls.** A land face far steeper than a slope (`LandShade.FAR.sheer`, the last block of the land's detail shader, after GroundTex's colour) is drawn out into tall wet and dry streaks with ribs, rust and a few green ledges. No tree or bush stands on land steeper than `TerrainMesh.SHEER` (`sheerAt`), near or far. The made-up back of a hill at the edge of the drawn tiles (`FarLand.farSides`) has the colour of woods up to the tree line.
- **Far off** a strip under a pixel and a half is widened to that and let through by as much, so it does not flicker.
- **Roads.** The water goes under a road (it fades out at the edge, on rows 0.75 m apart there) and shows under a deck 2 m or more over it. Under a railway bridge the strip lies on the land alone (`WorldGround.tileHeight` with `under`): the height there is the deck's, and a river climbed to the track and fell off it.
- **Nothing stands in it.** `Streams.wet` keeps trees, boulders, grass and the crags' blocks out of the water. The streams are fetched before the first tile is built for this.
- **The mist** (High): one draw of soft points at the foot of each mapped fall of 8 m or more, and of a run as steep in a stream over 2 m wide.
- **Draw order.** The lakes draw at -2 and the streams at -1, so a stream runs into its lake.

Cost, on against off, Mac mini, 24 December 2026: 0 to 1.7 ms on 20 to 30 ms at the desktop size (31 views on five legs), 0 to 1 ms on 5 to 8 ms at the phone size (8 views, one leg; not a real phone). 22 000 to 52 000 triangles.

## What a world frame costs

Measured with `node tools/terrain-check.mjs world-quality --world tremola --gpu --phone --measure --rounds 5` at s 1319 in the chase view. `--phone` is a 390 x 844 view at device pixel ratio 3, touch, and the CPU 4 times slower (Chrome's CPU throttle). Chrome has no GPU throttle, so the GPU was an Apple M-series. The probe turns one part off at a time against the full frame. The GPU time comes from a timer query. The numbers drift by about 0.5 ms from run to run, so read only the order.

| Part off | GPU ms saved (of about 4.8) | CPU ms saved (draw submit, of about 4.8) | Look lost |
|---|---|---|---|
| Pixel ratio 2 to 1.5 / 1 / 0.75 | 1.0 / 1.8 / 2.3 | 0.2 / 0.2 / 0.8 | soft edges, then blocks |
| MSAA 4 to 0 | 0.9 to 1.9 | 0 | jagged edges |
| Houses | 1.6 | 0.1 | the villages (not in the ladder: `js/world/scenery.js`) |
| Trees | 1.0 | 0.1 | the near forest |
| Bloom | 0 to 1.1 | 0 | the glare round the sun and bright paint |
| Far land | 0.6 | 0 | the mountains (not in the ladder) |
| Haze | 0.5 | 0 | the blue of distant land (not in the ladder: `world-haze` holds it) |
| Shadows | 0.3 | 0.5 to 0.7 | the bike's and the cars' shadows |
| Shadow map 2048 to 1024 | 0.3 | 0.5 | softer shadow edges |

The full frame was about 12 ms: update 1 ms, draw submit 4.8 ms, GPU 4.8 ms. The CPU draw submit is as large as the GPU time. It falls with the draw calls (about 620 with traffic in view, about 85 of them the shadow pass). The ladder thus drops the shadows at level 1.

The order of the ladder is the cost saved for the look lost: first the pixel ratio (the largest saving, and a phone screen hides it), then the samples and the shadow map, then the shadows and the far trees, then the bloom.

Frame time at each level, same place and page (`world-quality --phone`, no `--measure`):

| Level | Drawing buffer | GPU ms | Frame ms |
|---|---|---|---|
| 4 Full | 780 x 1688 | 4.6 | 12.7 |
| 3 High | 585 x 1266 | 2.6 | 10.0 |
| 2 Medium | 487 x 1055 | 2.7 | 10.6 |
| 1 Low | 390 x 844 | 2.5 | 8.2 |
| 0 Lowest | 292 x 633 | 1.7 | 7.7 |

`--out <dir>` saves a picture of each level at that place.

## How the frame time steps the ladder

`Game.adaptResolution(now)` runs at the top of every frame. It gives the ladder two times:

- the frame time: the time since the last frame. This is what the rider sees.
- the work: the time from the start of the last frame to the end of its draw (`Graphics.renderedAt`). A screen at its refresh rate hides the frame time below the refresh. The work shows if there is headroom.

`QualityLadder.sample` reads the frames in windows of 1 s (`Quality.RULES.windowMs`), by the median frame:

- **Down**: the median is over 20.8 ms (48 fps) in 2 windows in sequence, and the sharpness (below) has no more to give. The ladder goes one level down.
- **Up**: the median is at the budget (16.7 ms, plus 10%) and the median work is under 60% of the budget, in 5 windows in sequence, with the sharpness at its most. The ladder goes one level up. Up is slow and down is quick, because a dropped frame costs more than a sharper frame gains.
- **Hold**: a median between the two holds the level.
- **Grace**: the ladder reads nothing for 1.5 s after a level change. It reads nothing for 2 s after a frame over 100 ms, after a frame in which the streamer built for more than 6 ms (`streamer.stats.frameBuildMs`), after a pause, and in the first 4 s of a ride (`adaptGraceUntil`). Thus a tile-load spike or a shader compile never counts as a slow window.
- **Retry**: a level that fails within 10 s of a step up to it is blocked for 60 s. Each failure doubles the block, to a maximum of 8 min. Thus a level that is just too slow is not tried again and again.

The rules are data in `Quality.RULES`.

### The sharpness between two levels

A level is a large step, and it was seen as one. `Sharpness` (`js/quality.js`, rules in `Quality.SHARPNESS`) takes small ones first: the frame is drawn at a share of the canvas's pixels a side (`Graphics.sharpness`), and the last pass spreads it over the canvas.

- **Down**: a quarter of the frames of a 250 ms window are late. The share drops by 6%, or by 15% where the median frame is over 30 ms.
- **Up**: 4 windows with no late frame. The share grows by 3%. A step up that fails within 1.5 s is taken back and blocked for 5 s, doubled at each failure to a maximum of 40 s.
- **Of no use**: where the work of the processor fills the frame, or 14% fewer pixels gain less than 1 ms, the share goes back and rests for 20 s. The ladder answers alone.
- **Least**: 0.7 of the level's own ratio, and never under a ratio of 0.75.

The canvas keeps its size, so a change of share costs one resize of the render targets and no blank canvas. A level down keeps the canvas and starts at the share it had. A level a rider fixes, a start and a held picture are drawn whole. A size in pixels must go through the share: `Graphics.holdPoints` and `Graphics.drawnShare` (points, rain, snow, a brook's spray).

Shadows and bloom come in over 0.5 s (`Quality.FADE_S`, `Game.stepFade`) with a level that brings them, and go over 0.5 s before a level that takes them away is put in force.

## The start level

`Quality.startLevel(Quality.device(window))` reads the first row of `Quality.START` that agrees with the device:

| Touch | Short screen side | Logical CPUs | Memory | Level |
|---|---|---|---|---|
| yes | 500 px or less | 4 or fewer | | Low |
| yes | 500 px or less | | | Medium |
| yes | | | | High |
| | | 2 or fewer | | Medium |
| | | | 2 GB or less | Medium |
| | | | | Full |

A phone thus never starts at the top. It goes up only when the frame time shows headroom. A browser that does not give the CPU count counts as few CPUs.

## Fix a level, or let the frame time choose

The ladder is one object, `game.quality`:

- `quality.fix(level)` holds a level (an index or an id). The frame time does not move it.
- `quality.release()` gives the level back to the frame time ("Auto"). It starts from the level that was fixed.
- `quality.level` is the level in force. `quality.isFixed` tells if a caller fixed it.

In debug mode (`?debug`), the HUD shows the level (`Q3 High (auto)`). The tuning panel (T) has a Graphics row: − and + step through Auto and each level. A fixed level is not a tuning. The ride keeps its time. The settings dialog's presets use `fix` and `release` in the same way.

## No two materials fight in the depth buffer

Two faces of different materials that lie in one plane, one over the other, fight in the depth buffer: the frame shows one, then the other, as the camera moves. The digger's grille lay in the face of its body (0 mm apart) and flickered into the yellow from the far chase (the owner, 2026-11-27). A part laid on another part (a grille, a pane, a strip, a door, a lamp) must do one of these:

- **Stand off its face** by more than the depth buffer can part at the distance the game shows it. The camera has a near plane of 0.25 m and a 24 bit depth buffer, so one step of depth is d² / (0.25 × 2²⁴) at d metres: 0.9 mm at 60 m, 5.4 mm at 150 m. The rule needs 3 steps (`DEPTH_STEPS`) at the farthest distance where the overlap is still 4 pixels across (`SIDE_PX`), or at the distance the model is drawn to, whichever is nearer. The check prints the stand-off each place needs (`need`).
- **Be cut into its face.** Leave the face out where the part goes (`Roadworks.wall` cuts a door or a window out of a box's side, and `Roadworks.pane` sets the pane into the hole with its reveals). Then no face lies under the part.
- **Sink its back into the body.** A box whose back is inside the body and whose front stands proud has no face in the body's plane.

`polygonOffset` is the last choice: a model file cannot carry it, and it moves the shadow too.

`tools/model-stats.mjs` holds the check (`coplanar`): it finds faces of two looks (colour, texture, emission) with parallel normals (3°), less than `MAX_GAP` (5 cm) apart and over each other by more than 1 mm², and keeps a place only when a point of the overlap can see out of the model (faces back to back count only when both are double sided; a model that stands on the ground is not seen from under it). `node tools/model-stats.mjs --model <file.glb> [--draw <m>]` prints it for each level. `tests/unit/model-coplanar.test.js` runs it over every `assets/**/*.glb` at each level and over the roadworks' procedural props, each at the distance the game draws it (`DRAW`). Its `KNOWN` table holds the places that fight today, and the table may only shrink. On 2026-11-27 it found 115 places in 39 levels: the detailed bikes (1 to 7 a level, mostly a dark metal over a steel at 0 mm), the five procedural bikes, the hatchback's vent, the tunnel portal (19 places in `portal_arch`, one of them 32 m² of dressed stone over masonry at 0 mm) and the hill ride's bicycle and cart. The roadworks' props are at 0.

## No straight seam in the land's colour

The land of a tile has a colour at each 8 m node (`TerrainMesh.colours`). A change of colour that runs along a straight line reads as a seam, not as nature. On leg 1 at km 4.3 the owner saw one from the far chase: a straight line 500 m long up the hillside, dark green forest on one side and dry grass on the other (2026-11-28). It was the edge between two tiles. Each tile coloured the nodes on their shared edge from its own cover cells, so the colour changed there with no width at all. Inside a tile, each node took the class of its own 16 m cover cell, so a change of cover was a step along the cells' north-south and east-west edges.

The rules now:

- **The cover is a blend.** A cover cell stands for the node on its north-west corner (`tools/world/landcover.mjs`). A node takes a smooth blend of the cells round it, a cubic B-spline two 16 m cells wide (`TerrainMesh.coverWeights`, `COVER_SPREAD`), so a change of cover spreads over about 60 m (32 m until 2026-12-29). The blend is read at a place that noise moves by up to 8 m (`COVER_WARP_M`, `COVER_WARP_SCALE_M`), so its edge does not run along a straight line. Each cover is weathered alone (rock on a steep slope, snow), then the colours mix by their weights.
- **A tile reads the tiles beside it.** The cells, zones and heights past a tile's edge come from the tile beside it (`TerrainMesh.around`, through `tile.world`, the data the tile came from). Two tiles thus colour the nodes they share alike. A tile coloured while a tile beside it was not held is coloured again when its mesh is next built (the cache keeps the tiles and covers it read).
- **The slope that makes rock is read over 5 nodes** (1 4 6 4 1 each way). Read node by node, a crease in the land (a bank laid back from a road under a steeper slope) turned grass to rock inside one 8 m cell, along the crease.
- **Rock and scree meet over a band** of their noise (`LandShade.weather` with `soft`). The far land keeps the split at 0.5 that its haze was matched with.
- **A bench weathers into the land it meets.** A bench node one node from the land takes half of the land's own colour, two nodes from it a quarter (`BENCH_WEATHER`). The road's own nodes, walls, drops and water keep their crisp edges. Water is not blended: a node shows water where its own cell is water, as before.
- The odd nodes (between the 16 m nodes) take the mean of their corners, unless a corner took a blend of covers. Then they are coloured themselves, so the blend's wander shows at 8 m.

The shading normals are not changed. The geometry and the physics are not changed.

`tests/unit/world-land-seams.test.js` holds it. It colours every tile drawn at full detail on every stage (within `WorldStreamer.TILE_LOD_M[0]` of the ride), with the tiles round it held. A step is two nodes side by side, or one node as the two tiles that share it colour it, whose sRGB colours differ by more than 32 (of 255), where that cell holds 0.45 or more of the change across it and the cell each side. A line is a run of steps across one grid line, 32 m long or more. Its `KNOWN` table holds the counts that fail today and may only shrink. Before the change: gotthard-north 1598, tremola 922, airolo-lookout 990, lookout-andermatt 1611, andermatt-goeschenen 560, goeschenen-susten 5638, susten-gadmen 2335, gadmen-innertkirchen 3187, innertkirchen-guttannen 3453, guttannen-grimsel 872, with lines on tile edges in every stage (the owner's: airolo-lookout (0, 10968), 56 m, a step of 123). After: 58, 81, 111, 56, 50, 495, 218, 445, 510, 59, none on a tile edge. What is left is the rock of a steep bank over the grass under it, and narrow features of the cover (a strip of grass 16 m wide between two woods), where a blend wide enough to soften the step would wash the feature out. On 2026-12-29 the blend became twice as wide: 1 401 lines on the twelve stages went to 497, and strips one cell wide are fainter in the ground's colour (the trees on them stand as before).

The cost: a tile's colours take about 2 ms (6.5 ms at most) against 0.5 ms before, once for each tile and the tiles beside it (Tremola, the mini). The frame time on the Tremola does not change (`world-frametime`: median 12.1 ms before, 11.3 ms after; the shader is the same).

## The dams

A dam (`js/world/dams.js`; `.agent/system/world.md`, "Dams") is one `THREE.LOD` in the structures' material: one draw call at either level. On the Grimsel stage, the seven dams are 20 770 triangles near and 2 684 far, all built at load. At desk size (2 880 by 1 800, level 6, the mini) the frame time at each dam's nearest place on the ride is the same with the dams drawn, hidden or casting no shadow, to within the run's noise (the medians differ by -1.0 to +0.4 ms on 13 to 18 ms frames). `world-budget` passes on `guttannen-grimsel`.

## The sea of cloud

A stage can have a sea of cloud in its valley (`js/world/cloudsea.js`, `CloudSea`), as `{ base, top }` in `WorldLooks.seas` (heights are the world's y). **No stage has one now.** Leg 1 had, from 1,290 m to 1,480 m, and the owner took it off on 2026-12-25: it hid the valley from the lookout. The code stays for a stage it suits.

- **The pass.** `Graphics.renderCloudSea` steps a ray for each pixel through the layer, against the depth of the scene. Thus the land cuts the cloud softly. High draws at a half of the frame's side with 24 steps, Low at 0.34 with 14 steps. A 4 x 4 blur that reads the depth removes the pattern of the steps.
- **The steps reach 6 km.** Each step is `grow` times the last. The first length comes from the length of the ray. With a fixed first length, a ray along the tops used all its steps early and drew a flat grey sheet.
- **The colour.** `CloudSea.shade` takes most of the colour out of the sky's cloud shadow. The dawn's mauve made the whole ceiling pink.
- **The light.** Under the layer the sun falls to 12 % (`UNDER`) and the sky's light rises (`CEILING`). `Game.writeTime` keeps the light as written, so `CloudSea.light` can give it back.
- **The flat version.** Some phones cannot read the depth (`Graphics.atmosphereSupported` false). They get five sheets round the camera and the scene's fog. `WeatherSystem.seaFog` adds the density; `CloudSea.fog` changes the colour and gives it back.
- **The physics never reads it.**

## What was not checked

- No real phone was used. The CPU throttle makes the CPU slower, but the GPU was a computer's GPU. A phone GPU is slower and pays more for each pixel, the samples and the shadow map. Thus the measured order of the pixel ratio, the samples and the shadow map is a lower bound of their real cost.
- A screen in low-power mode (30 Hz) gives a frame time of 33 ms. The ladder then steps down to the lowest level, because it cannot tell that from a slow GPU.

## What a frame leaves out

Measured on the laptop at 2880 x 1800, level High, eight places on two legs (`iseltwald-lauterbrunnen`, `goeschenen-susten`): a picture took 20.1 ms on average and takes 17.6; the part of it that is JavaScript 2.8 ms and 2.0; its draw calls 985 and 682.

- **Hidden objects.** `Graphics.passHidden(scene)` works out where things stand for the visible part of the scene alone (about 1,050 of 3,600 objects). A hidden object's `matrixWorld` is old: code that reads one calls `updateMatrixWorld(true)` or `updateWorldMatrix(true, ...)` on it first, which does the whole of it as before.
- **The haze** (`LandShade.hazeTree(group, true)`) looks for new materials among what is visible, and in the whole world every 30th frame.
- **Empty instanced meshes.** One with `count` 0 is still a draw for each material and shadow map. `ParkedCars.show` hides it.
- **The land's textures** are filtered along the view by 2, not 8 or 16 (`GroundTex.ANISOTROPY`): grass and stones stand on this ground, and the pictures are the same to the eye. Where the ground's own textures are on, the older pattern of `GroundCover` under them is not read.
- **Tried and dropped.** Drawing the land last, or everything nearest first: no gain on two of four places and a loss on one (the GPU already skips covered pixels). The land's noise from a texture: at the most 1 ms, and its look would change.
- **Where the time goes now.** The land is still the dearest thing in the picture; next the grass (2.6 ms).
