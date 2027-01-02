# Handling

How a bike's own data changes the way it rides. The code is in `js/vehicle.js`.

## The tuning

`js/tuning.js` holds one table (`Tuning.PARAMS`) of the handling's parameters. Each row is a multiplier on the default: 1.00 is the game as it is, and the table itself changes no default. The panel of debug mode moves the multipliers while the owner rides (`.agent/system/ui.md`, "The tuning panel"), and the owner sends the values back as text to be written into the defaults.

A row is `{ id, label, hint, group, min, max, step, scales }`. `scales` lists the numbers the row multiplies, each `{ on, field, inverse }`:

| `on` | The number | How the physics reads it |
| --- | --- | --- |
| `world` | A field of `WorldPhysics`; a path for a nested one (`steerKeys.keyS`, `offroad.top.landCapSpeed`). | `Vehicle.worldPhysics` is `Tuning.view('world', ...)`. A row needs no other code. |
| `bar`, `body` | A field of `Vehicle.BAR`, `Vehicle.BODY`. | `Vehicle.barRule()`, `Vehicle.bodyRule()` (the same `Tuning.view`). |
| `bike` | One of the bike's own numbers (`maxSpeed`, `acceleration`, `brakeForce`, `steeringForce`, `maxLeanAngle`, `wheeliePopMult`, `wheelieThrottleMult`). | `this.tuned(field)` where the number is used. The character's and the bike's multipliers and the mass of the two ("The rider's weight") are in the number already, so they stay on top. |
| `grip` | `dry` or `wet`: the lean's grip. Wet is any weather that takes grip. | `Vehicle.gripTune()`. |
| `camera` | `distance` or `swing` of the chase camera. | `Game.tune('camera', field, value)`. |

`inverse: true` divides, for a number where less is more (a turn radius).

The rows:

| id | Scales | Ride |
| --- | --- | --- |
| `steerRate` | `leanRate`; the bike's `steeringForce` | both |
| `steerFast` | `steerSpeed` (the speed from which the lean rate falls) | world |
| `steerSlow` | `lockRadius`, divided (the turn at full lock under `turnBlendSpeed`) | world |
| `pickUp` | `pickUpBoost` | world |
| `selfRight` | `selfRighting` | world |
| `leanMax` | `leanCapDeg`; the bike's `maxLeanAngle` | both |
| `steerKey` | `steerKeys.keyS`, `steerKeys.featherS` | world |
| `brake` | the bike's `brakeForce` (the front and the rear are one number) | both |
| `brakeLean` | `trailBrakeFloor` | world |
| `engineBrake` | `engineBrake`, `engineBrakeMax` | world |
| `accel` | the bike's `acceleration` | both |
| `topSpeed` | the bike's `maxSpeed`, where the speed is held to it | both |
| `throttle` | `throttleRiseS`, divided (how fast the twist grip opens) | world |
| `gripDry`, `gripWet` | the lean's grip (`lateralFriction`), dry or wet | both |
| `lowside` | `lowsideMargin` (how far over the grip the lean may ask before the bike lowsides) | world |
| `assist` | `lineStrength`, `edgeLeanRate`, `adviceBrake` | world |
| `edgeLean` | `edgeLean.extra` (the grip a bike that runs wide gains near the outside edge; 0 to 1.2 only, "The edge lean") | world |
| `wheeliePop`, `wheelieLift` | the rider's `wheeliePop` and `wheelieThrottle`, over `Vehicle.popShare` and `liftShare` | both |
| `offroadPace` | `landCapSpeed`, of the world, of `offroad` and of `offroad.top` | world |
| `bar` | `Vehicle.BAR` `counter`, `counterMax`, `intoMax` (drawn only) | both |
| `body` | `Vehicle.BODY` `roll`, `shift` (drawn only) | both |
| `camDistance`, `camSwing` | the chase and high cameras' boom (height and length), and their swing with the lean | both |

Rules:

- **At 1 nothing is scaled and nothing is copied.** `Tuning.view` returns the object it was given and `Tuning.field` the number it was given (not the number x 1). `tests/unit/tuning.test.js` rides the same script with `js/tuning.js` not loaded and requires the same state to the last bit. The frozen defaults (`WorldPhysics`, `Vehicle.BAR`, `Vehicle.BODY`) are never written: off 1, a view is a copy.
- **One function gives the multiplier:** `Tuning.of(id)`. It multiplies two sources: the debug panel's (`Tuning.values`, read only in debug mode) and the rider mode's (`Tuning.mode`, "The rider modes" below).
- **Outside debug mode the stored values are not read.** `Tuning.start({ debug, storage })` reads `localStorage` (`twistyTuning`) only with `debug`.
- **A tuned ride keeps no time.** From the first moment a debug multiplier is off 1 the ride is flagged (`Tuning.ride.tuned`), and it stays flagged after Reset until the next ride begins (`Tuning.beginRide`, at `Game.initializeGameWithLeg` and `initializeGameWithWorld`). `Game.watchTuning` then sets a world's `trusted` to false, the flag of the debug skip (`WorldEnvironment.submitAllowed`), and cancels a classic leg's leaderboard session; a restart of the leg starts none. The HUD shows the "tuned" tag.
- **The text.** `Tuning.text()` gives `twisty tuning v1`, then a line `id = 1.08` for each multiplier off 1. `Tuning.parse(text)` reads it back as `{ values, errors }` and refuses an unknown id, a value outside the row's range, a line that is not `id = number` and an id given twice, each with its line number. "The defaults" below says how to write a block into the defaults.

To add a parameter:

1. Add one row to `Tuning.PARAMS`. For a `WorldPhysics`, `Vehicle.BAR` or `Vehicle.BODY` field this is all.
2. For a number of the bike itself, read it with `this.tuned('<field>')` where the physics uses it. Do not write the scaled number back to the bike.
3. Add its measure to `MEASURES` in `tests/unit/tuning.test.js`: a number that the row moves, and the way it moves. The test fails on a row with no measure.

Left out, because no single number scales them cleanly:

- **How hard the bike turns for a lean.** The turn is `g tan(lean) / v^2`, and the lowside reads the same number as the grip demand. A multiplier on the turn alone drops a bike at full lean. `steerRate` (how fast the lean comes) and `leanMax` are the steering authority.
- **A front and a rear brake.** The code has one brake.
- **The off-road pace of a classic leg.** A leg's run-off values belong to each zone of the leg (`LEG_OFFROAD`).

`leanMax` and `gripDry` both move the lean limit and the lowside limit of a world ride together, by nearly the same amount. On a classic leg they differ: `leanMax` is the lean at which the bike falls, `gripDry` the tyre's hold in the turn.

## The defaults

The owner rode with the tuning panel in the wet on cobbled hairpins and sent this block on 2026-11-21 (his second set of that day): "this feels better as a default. we should adjust max lean as part of how daring each character is".

```
twisty tuning v1
steerRate = 1.50
leanMax = 1.08
brake = 0.70
brakeLean = 0.75
```

It is in the defaults now, so the panel reads 1.00 and Road is all ones at that behaviour:

| Row | Number | Before | Now | Where |
| --- | --- | --- | --- | --- |
| `steerRate` | `WorldPhysics.leanRate` | 1.15 rad/s | 1.725 (written `1.15 * 1.5`, one bit under the literal) | `js/world/physics.js` |
| `steerRate` | the bike's `steeringForce`, before the rider's multiplier | 9.5 | 14.25 | the `Vehicle` constructor |
| `brake` | the bike's `brakeForce`, before the rider's multiplier | 20 m/s^2 | 14 | the `Vehicle` constructor |
| `brakeLean` | `WorldPhysics.trailBrakeFloor` | 0.45 | 0.3375 | `js/world/physics.js` |
| `leanMax` | the lean limit of a rider of middle daring | 1 | 1.08 | `RIDER_LEAN` ("The lean limit by the rider") |

The class table (`BIKE_CLASSES`), `LIGHT_BIKE`, `BIKE_LIMITS` and each rider's `physics` are multipliers of those bases and did not change. A classic leg reads `steeringForce`, `brakeForce` and `maxLeanAngle`, so the legs changed too.

What the new numbers mean in Road:

- The full brake upright in a world is 19.6 m/s^2 x the rider's multiplier (28 before). At the lean limit it is 6.6 (12.6 before): `brakeGain` 1.4 x `trailBrakeFloor`.
- A stop from 25 m/s on the bike with the most power to spare takes 12.7 m (9.0 before): 1.40 to 1.41 of the old distance on every bike, a little under 1 / 0.70 because the engine braking and the air's drag did not change. On a leg it is 1 / 0.70.
- From upright to 30 degrees with a key held takes 0.37 s (0.52 before).

What depended on the old numbers, and what holds now:

- **The speed advice** is a lean (`adviceLeanDeg`), not a brake: the advised speeds did not move. The advice's own braking (`adviceBrake`, 4 m/s^2) plans with no more than the brake has at the lean limit (`Vehicle.worldBrakeLeast`). In Road that least is over 4 on every bike, dry and wet, so the advice brakes as before. It is under 4 only in Rain on wet cobbles (3.6 to 4.7 by the bike), where the advice now starts sooner on the bikes under 4.
- **A scripted rider** counts on the same least brake: `advisedPace` in `tests/helpers/world-rider.js` and the pilot of `tools/autopilot.js` (`ap.brake`, 6, or the bike's least where that is less). Both read the lean limit from the bike (`vehicle.worldPhysics`), so the rider's daring, the mode and the panel are in it.
- **The crew and the cars** read none of these numbers (`LANE_DRIVE`, `CREW_PACES`). The braking a vehicle behind the player allows for (`CONTACT.follow.playerBrake`, 9 m/s^2) is still under the player's brake.
- **The board floors** (`tools/world/floors.mjs`) read a lean and the top speed. They assume a rider who brakes and accelerates without limit, so a weaker brake keeps them valid. The lean and one rule of the floors did change: "The lean limit by the rider" and `.agent/system/world-data.md`, "The floors and the rider's lean".
- **The land's speed rule** did not change (`landCrashSpeed`, `landCrashS`). A full brake on the grass now brings a road bike under it in time from 38 m/s (44 before).
- **The key ease** (`steerKeys`) did not change: the owner rode it at 1.00. Tapped keys rock the lean by 0.6 to 1.7 degrees (under 0.6 before; 5.3 to 6.2 with no ease). Taps of half the time now hold 49 degrees (36 before), so a line is set with taps of a third of the time or less.
- **At speed** the world's bike reaches 10 degrees 15% to 25% sooner than a leg's bike (within 10% before), because a leg's steering is a torque and a world's is a rate. The owner left `steerFast` at 1.00.

To apply the next block:

1. Run `node tools/apply-tuning.mjs block.txt` (or pipe the text in). It reads the block with `Tuning.parse` and prints each number the rows scale, its default now and the default to write. It edits no file.
2. Write the numbers. A `world` number is in `js/world/physics.js`. A `bike` number is its base in the `Vehicle` constructor: scale the base, not the class table. Write a product (`1.15 * 1.5`) where the literal is not the same double, so the proof can be to the last bit.
3. Put the block in `BLOCK` and the commit before the change in `BEFORE` in `tests/unit/tuning-defaults.test.js`. It rides the stage and a leg at that commit with the block set through `Tuning` and requires the same ride on the new tree with every multiplier at 1: to the last bit for a rider with no multiplier of their own, and within 1e-9 for the real riders (their own multipliers change the order of two multiplications; the measured difference is 9e-13).
4. Run the tests that read the bike's numbers, and derive again what they pin (the list above). Do not change a test's number without the measure that gives it.

## The lean limit by the rider

A rider's `daring` trait (1 to 5, `CHARACTERS`) sets how far that rider leans the bike. One table holds the rule, `RIDER_LEAN` in `js/vehicle.js`: `{ trait: 'daring', least: 1.02, most: 1.14 }`. `Vehicle.leanOf(character)` is a straight line between the two ends:

| `daring` | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| multiplier | 1.02 | 1.05 | 1.08 | 1.11 | 1.14 |
| lean limit in a world, dry (degrees) | 51 | 52.5 | 54 | 55.5 | 57 |
| speed held in a 30 m bend, dry (m/s) | 19.06 | 19.58 | 20.13 | 20.69 | 21.29 |
| speed held in a 30 m bend, wet (m/s) | 15.95 | 16.39 | 16.84 | 17.31 | 17.81 |

Before the trait every rider held 18.71 m/s dry and 15.66 wet (50 degrees). Wet is a grip of 0.7.

- **Where it acts.** The multiplier is on the bike's own limit, under the rider mode and the debug panel: `maxLeanAngle` in the constructor (a leg), and `leanCapDeg` in the rider's view of the world (`Vehicle.riderWorld`, a frozen copy that `Vehicle.worldPhysics` hands to `Tuning.view`). `WorldPhysics.leanCapDeg` itself stays 50.
- **The lowside moves with it.** The grip cap, the lean limit and the lowside all read `leanCapDeg`. A rider holds full steering at their own limit, and falls from the same share over it (about 1.3 with the steering held) whatever the daring. With full steering held, a step in grip lowsides only below 0.78 for every rider in every mode (0.78 before), so the hairpin grip bound of `WorldLooks` (0.80) holds.
- **No code names a rider.** A character without the trait is the middle (1.08). A new character gets its limit from the trait alone.
- **A bike with a limit of its own** (the scooter, "The bike's own lean limit") holds every rider to it, the most daring too: the daring multiplies up to the bike's limit and no further.
- **The stars.** The handling bar's rider part is the mean of `hairpins` and `daring` (`STAT_BARS`). No star of a shipped rider moved.
- **The crew** read `CREW_PACES` (`corner`, by the `hairpins` trait) and not this table: their cornering pace by daring is the group ride's job.
- **The drawn body lean** (`bodyLean`) is another thing and did not change.
- **The board floors.** The most lean a ride can have is 59.9 degrees (daring 5 in Rain or Road, at the outside edge with the edge lean; 59.3 in Track, which has none), so the floors are worked out at `WorldPhysics.floorLeanDeg` (60), not at the bike's 50. A new rider mode or a wider `RIDER_LEAN` that passes 60 fails `tests/unit/tuning-defaults.test.js`, and a larger `edgeLean.extra` that does fails `tests/unit/world-edge-lean.test.js`: raise `floorLeanDeg` and import again. `.agent/system/world-data.md`, "The floors and the rider's lean", has the rule and the check.

## The rider's weight

The owner: "take rider weight into account. it ought to make Lucy's track bike the fastest", and "lean rate should be linked to bike + rider weight (also change other metrics from only bike to bike + rider)".

Each character has `kg` (CHARACTERS): the rider's weight as a game number. The bikes' numbers were set for an 80 kg rider. One table holds the rule, `RIDER_MASS` in `js/vehicle.js`: `{ referenceKg: 80, leastKg: 40, mostKg: 150, power: { acceleration: 1, steeringForce: 0.5, brakeForce: 0.2, maxSpeed: 0 } }`. With total = the bike's kg + the rider's kg and reference = the bike's kg + 80, each number moves by (reference / total) ^ power (`Vehicle.massScale`). `Vehicle.pairOf(character, bike)` is `Vehicle.physicsOf` with the mass on it, and the `Vehicle` constructor reads it.

Every number of the handling that a mass changes, and what it reads:

| Number | Reads | Why |
| --- | --- | --- |
| acceleration (`acceleration`, world and leg) | total, power 1 | Power to weight: the same engine pulls less mass harder. A light rider on a light, strong bike gains most; on a heavy tourer the rider is a smaller share. |
| lean rate, in and out (a world's `leanRate` x the rider through `Vehicle.leanMass`; a leg's `steeringForce`) | total, power 0.5 | More mass to roll is slower to roll. The pick-up (`pickUpBoost`) multiplies the same rate, so it follows. Half the power keeps it moderate. |
| brake (`brakeForce`, world and leg) | total, power 0.2 | Decided: a little. The tyres hold a heavier load nearly as well, so most of the mass cancels; the lever, the pads and the rider's hand do not grow with the load. A fifth of power to weight. |
| wheelie: the weight part of the pop and `spare` | total | The real rider in both facts (`Vehicle.wheelieOf`, above): a light rider lifts the front more easily and has more power to spare. |
| top speed (`maxSpeed`) | the bike's own | The air holds the top speed, not the mass. So the server's floor speed (`FLOOR_SPEED`) and the board floors stay above every pair. |
| off-road trait, the land's crash speed and slope limits (`offroad`) | the bike's own | Tyres, wheels and travel. |
| jump power, comfort | the rider's and the bike's class | Suspension, not mass. |
| lowside, the crash slide, the rider's fall, a brush and a contact with a car or a rider | no mass | They read the speed, the lean and the grip demand (v^2 kappa / g), none of which has a mass in it. No code read a mass there before (`this.mass` is not read). |

The rule on three bikes, for two made-up riders of 60 and 110 kg (the riders' own weights are only on their CHARACTERS entries):

| Rider kg | Bike kg | Total | Reference / total | Acceleration x | Lean rate x | Brake x |
| --- | --- | --- | --- | --- | --- | --- |
| 60 | 198 (supersport) | 258 | 1.078 | 1.078 | 1.038 | 1.015 |
| 110 | 198 (supersport) | 308 | 0.903 | 0.903 | 0.950 | 0.980 |
| 60 | 146 (trail single) | 206 | 1.097 | 1.097 | 1.047 | 1.019 |
| 110 | 146 (trail single) | 256 | 0.883 | 0.883 | 0.940 | 0.975 |
| 60 | 245 (big adventure) | 305 | 1.066 | 1.066 | 1.032 | 1.013 |
| 110 | 245 (big adventure) | 355 | 0.915 | 0.915 | 0.957 | 0.982 |
| 80 | any | | 1 | 1 | 1 | 1 |

A light rider gains most on a light bike: the rider is a larger share of the total. On a heavy tourer the rider matters less.

The outcome (`tests/unit/rider-mass.test.js`, which prints it). Every rider's best bike, Road mode (0 to 40 m/s at full throttle on the flat):

| The rider's best bike | 0 to 40 m/s, s | Before the rule | The shipped stage on one line, s |
| --- | --- | --- | --- |
| the black supersport, of the lightest rider | 6.08 | 6.65 | 585.07 |
| a naked twin | 6.45 | 6.02 | 589.07 |
| the red supersport | 6.50 | 6.07 | 588.58 |
| the blacked-out naked triple | 6.65 | 6.65 | 591.05 |
| the naked four | 6.98 | 6.77 | 594.45 |
| the matt black naked triple | 7.53 | 7.30 | 599.20 |

The line is the same for every pair: every bend at the speed of the advice's lean (35 degrees), braked for with 0.8 of the bike's own upright brake, the bike's own top speed between. The pull, the brake, the top speed and the lean rate are the pair's. The rides are in a plain node process (`tests/helpers/stage-pairs.mjs`): the whole stage under jest takes ten times as long. The lightest rider's naked twin and triple are next after her superbike (6.17 s, 586.4 s): the class table gives a naked bike nearly a supersport's pull (1.08 against 1.1).

- **No code names a rider or a bike.** The rule reads `kg` from the entries. A character without `kg` weighs 80 and rides as before the rule, to the last bit (`tests/unit/rider-mass.test.js`; `tests/unit/tuning-defaults.test.js` rides its old commit with that character).
- **The rider modes** multiply on top, as on every other number ("The rider modes", "How it stacks").
- **The daring lean** did not change: the mass moves the lean rate, not the lean limit.
- **The stars.** The rider select's bars read `Vehicle.pairOf`, so the acceleration bar (and the handling bar, which reads `steeringForce`) is the pair's.
- **The board floors** assume a rider who accelerates and brakes without limit and read only the lean and the top speed (`tools/world/floors.mjs`). The mass moves neither, so the floors hold and need no new import. The fastest pair's links on the shipped stage are well over 1.5 times their floors.
- **The crew** ride their own pace (`CREW_PACES`, `LANE_DRIVE`); `AIMotorcycle` reads no bike acceleration, so it has no mass rule.

## The bike's own lean limit

The owner: "Tim's scooter should have a lower max lean angle."

A bike can have `leanMaxDeg` in its catalogue entry (`BIKE_MODELS`, and the procedural kind in `Vehicle.BIKES`): the most the bike itself leans, in a world's degrees, before something under it grounds. `Vehicle.leanMostOf` reads it; a bike without it has none (Infinity), and nothing about it changes. The scooter has 45.

- **Why 45.** A scooter grounds its floorboards and its centre stand at about 40 to 45 degrees. 45 is the top of that: it is the least that keeps the tightest turn the game makes at hairpin pace open to the scooter (the floor radius, 5 m, at `turnBlendSpeed`, 7 m/s, needs 44.97 degrees). At 42 a scripted ride of the stage at the advice's speed ran wide into a wall in a 5 m hairpin at 7.4 m/s. Against the riders' own limits (51 to 57 degrees dry) it is a clear loss in a bend: a 30 m bend dry holds 17.15 m/s on the scooter against 19.06 to 21.29.
- **The last word.** The cap is over everything: the rider's daring, the rider mode (Track's `leanMax` 1.04) and the debug panel. In a world `Vehicle.leanHeld` holds `leanCapDeg` to it (a frozen copy, kept, so nothing is allocated a frame), so the grip cap, the soft limit and the lowside read it; the lean limit is held to it too, with the edge lean's extra grip, and the lean itself stops there (the floorboards are down). On a classic leg the limit is the lean at which the bike falls: `legLeanLimit` holds it to the cap x `BIKE_LEAN.legPerWorld` (a leg's base 66.7 degrees stands where a world's 50 stands: 60 degrees for the scooter).
- **A daring rider on it** still has the bike's limit, never more. A rider whose own limit is under the cap keeps their own.
- **The board floors** are worked out at 60 degrees; the cap is under it, so they hold.
- **The advice** is a lean of 35 degrees, under the cap: the advised speeds hold for the scooter.

`tests/unit/rider-mass.test.js` holds the cap with every rider in every mode, held hard over at 4 to 30 m/s, in a world and on a leg.

## A rider far back steers less under the throttle

By the owner's word, Steve has a black mini moto: a racing pocket bike, drawn from the owner's reference picture, that comes up to the rider's knees. The rider sits on the tail with his feet on pegs by the rear wheel, so the centre of mass is far back, and the bike has little steering authority under acceleration.

A bike can have `rearLoad` in its catalogue entry (`BIKE_MODELS`): the share of its steering it loses at full throttle. `Vehicle.rearLoadOf` reads it (0 for a bike without it, held to 0.9), and `Vehicle.steerUnderThrottle(rearLoad, throttle)` gives the share kept, `1 - rearLoad x throttle`. A world scales its lean rate by it with the world's throttle (`worldThrottle`, which rises over `throttleRiseS`); a classic leg scales its steering torque by it with the throttle input of the frame. Only the mini bike (`bike17_minimoto`) has it, 0.45: at full throttle it leans in at 55 % of its rate, at a cruise (0.2) at 91 %. With the throttle shut it steers as quickly as its class makes it (`mini`: `steeringForce` 1.2, the quickest class).

- **Why the throttle, not the speed.** The rider sits back on the extension; the drive lifts the light front, and a light front turns less. Off the throttle the weight comes forward again.
- **The class.** `mini` in `BIKE_CLASSES`: slow (`maxSpeed` 0.62), weak (`acceleration` 0.72), quick to turn (1.2). Its `comfortShake` (0.65) keeps it under a superbike's on the rider card, which `tests/unit/characters.test.js` holds for every rider.

`tests/unit/minimoto.test.js` holds the rule: the mini leans in slower at full throttle than at a cruise, in a world and on a leg, and Steve's first bike leans in the same at any throttle.

## A rider who cannot reach the ground

The owner: "lucy has short legs. make her fall over if she stops on any above a 5 degree incline."

A character can have `footSlopeDeg` (CHARACTERS): the steepest ground on which the rider reaches it with a foot at a stop. One character has it, at 5 degrees (8.7%). A character without it reaches the ground anywhere. The rule is `FOOT_REACH` in `js/vehicle.js` and `Vehicle.footReach`, run once a tick at the end of `updateWorldPhysics`:

| Field | Value | Meaning |
| --- | --- | --- |
| `armSpeed` | 2 m/s | The rule arms once the bike has been over this since the ride began or the last restart. |
| `stopSpeed`, `stopS` | 0.5 m/s, 0.5 s | A stop: under `stopSpeed` for `stopS`. A world's foot down sets the speed to 0, so a stop with the brake or with the throttle shut is one. |
| `hintSpeed`, `hintBand` | 3 m/s, 1 m/s | Slowing under `hintSpeed` on such ground the game says it once, and again only after the bike has been over `hintSpeed + hintBand`: pulling away says nothing. |
| `sideShare` | 0.1 | The slope across the bike picks the side when it is more than this share of the whole slope. |
| `cause` | "Could not reach the ground on the slope" | The crash's cause. Its class is `foot`, the kind `tip` (the slow tip-over). |

- **The incline.** Decided: the total slope of the physics' ground under the bike, not only the slope across it. On the road that is the route's grade: the physics' road is level across (`WorldGround.heightAt` gives the road's height at any lateral), so its whole slope is the grade, whichever way the bike faces. On the land it is the land's own slope (`landSteep`: along and across the heading). Both are read by the physics, never from the drawing.
- **The side.** Downhill across the bike: the grade x sin(the ride's heading - the bike's) on the road, the land's slope across the heading on the land. A bike that faces up or down the slope (the usual stop) goes over to the side of the foot the rider reaches for, the left, the stop pose's (`Vehicle.LEFT`).
- **A restart in place** stands the bike still at the place (`Game.restartInPlace`, `Vehicle.reset`): the rule is not armed until the bike has moved off, so it never tips a bike before it moves, and a restart on a slope is no loop. The fall costs what every crash costs: the restart in place and 5 s, with the cause in the call-out.
- **The note.** `Vehicle.footWarnNew` is set once each time the bike slows under `hintSpeed` on such ground from over `hintSpeed + hintBand`. Nothing on the screen says it (a ride has no messages).
- **A crawl is possible.** Over `stopSpeed` nothing tips: with the throttle on under 1.6 m/s and the brake over 2.4 m/s the bike crawls up an 8 degree road for 20 s and never tips (`tests/unit/rider-foot.test.js`). With the throttle shut under `footDownSpeed` (1 m/s) the world's bike puts a foot down and stops, so a crawl needs a little throttle.
- **The roadworks lights and a queue.** Decided: the rule applies there too. That is the joke and the cost of the character: she keeps rolling slowly, picks her stop, or jumps the light. On the shipped stage no stop line is over 5 degrees: 0 of 6 on the rider's way (4.15 to 4.61 degrees at the line) and 0 of 6 the other way (up to 4.83). One site has ground over 5 degrees within 40 m before its line (5.06 degrees at the most), where a queue behind a rider of the group would stop her. The count is printed by `tests/unit/rider-foot.test.js`.
- **The stopping places** are all on ground she reaches: the steepest grade along any place of the shipped stage is 4.96 degrees. `tests/unit/rider-foot.test.js` fails on a place over the least `footSlopeDeg` of any character, so a new world, a new place or the stop scenes to come must put the bike on ground that level.
- **The crew** riders do not fall, so the character in the crew does not either.
- **Classic legs** have no such rule: a leg has no world physics.
- **No code names a rider.** A made-up character with the trait at 8 degrees stays up at 6 and tips at 10 (the test).

## The rider modes

`js/ridermodes.js` holds one table, `RiderModes.MODES`. A mode is a row: `{ id, name, tone, assist, hint, tune }`. `assist` is a hairpin assist level (a key of `WorldPhysics.assistLevels`). `tune` holds multipliers by the ids of `Tuning.PARAMS`, and only those that are not 1. The rider chooses the mode; the hairpin assist has no setting of its own any more.

| | Rain | Road | Sport | Track |
| --- | --- | --- | --- | --- |
| hairpin assist | `normal` (1) | `normal` (1) | `low` (0.5) | `off` (0) |
| the edge lean's grip at the outside edge ("The edge lean") | 1.12 | 1.12 | 1.06 | 1 |
| `topSpeed` | 0.85 | 1 | 1 | 1 |
| `accel` | 0.8 | 1 | 1 | 1 |
| `throttle` | 0.7 | 1 | 1.25 | 1.5 |
| `brake` | 0.9 | 1 | 1.08 | 1.15 |
| `brakeLean` | 1 | 1 | 1.1 | 1.2 |
| `steerRate` | 0.9 | 1 | 1.1 | 1.2 |
| `steerKey` (time: less is quicker) | 1.15 | 1 | 0.9 | 0.8 |
| `leanMax` | 1 | 1 | 1 | 1.04 |
| `lowside` | 1.1 | 1 | 1 | 1 |
| `wheeliePop`, `wheelieLift` | 0.6 | 1 | 1 | 1 |

Measured on the bike with the most power to spare, on the flat (`tests/unit/rider-modes.test.js` holds the order, not the numbers):

| | Rain | Road | Sport | Track |
| --- | --- | --- | --- | --- |
| top speed, m/s | 69.4 | 81.6 | 81.6 | 81.6 |
| 0 to 20 m/s, s | 3.03 | 2.40 | 2.35 | 2.32 |
| stop from 25 m/s, m | 14.0 | 12.7 | 11.8 | 11.1 |
| stop from 25 m/s in the wet, m | 17.3 | 15.7 | 14.6 | 13.8 |
| upright to 30 degrees with a key held, s | 0.42 | 0.37 | 0.33 | 0.32 |
| tapped keys (0.1 s on, 0.1 s off) at 15 m/s: the lean's rock, degrees | 7.6 | 4.8 | 3.3 | 4.2 |

Before the owner's tuning of 2026-11-21 ("The defaults") the stops were 10.0, 9.0, 8.4 and 7.9 m, the lean-in 0.58, 0.52, 0.48 and 0.43 s and the rock 5.3, 6.3, 6.9 and 7.4 degrees. With no key ease the rock is 6.9, 7.6, 8.4 and 9.1 degrees now. Two things to know: in Rain the ease does not lower the rock at this tap (it did not before either), and Track's shorter taps rock the lean more than Road's (1.5 to 2.7 degrees against 0.6 to 1.7 at 0.08 s on, 0.08 s off), because its key ease is 0.8 of Road's on a lean rate of 1.2.

**Easy**, first in the control, is Road's bike at its full speed, with Rain's wheelie and lowside, and a helper (`guard: true`, "The easy mode's help").

Rules:

- **Road is the bike as it is.** Its `tune` is empty and its assist is the assist's own default, so a ride in Road is the ride with no mode and no tuning loaded, to the last bit. The test rides the same script both ways. Do not give Road a multiplier.
- **Two doors to the physics.** `RiderModes.apply` calls `Tuning.setMode(row.tune)` and `WorldAssist.setLevel(row.assist)`. A third, `RiderGuard.setOn(row.guard)`, acts on the inputs before the physics. No code names a mode, and the physics knows nothing of modes.
- **How it stacks.** A number the physics reads is: the rider's own multiplier x the bike's class (`Vehicle.physicsOf`) x the mass of the bike and its rider (`Vehicle.pairOf`, "The rider's weight") x the mode's multiplier x the debug panel's multiplier (`Tuning.of`). The lean limit has the rider's daring in it the same way ("The lean limit by the rider"), and is then held to the bike's own ("The bike's own lean limit"). The mode does not change the stars on the rider card.
- **One board.** A mode never flags the ride (`Tuning.ride.tuned` rises only with a debug multiplier), and a board is not told the mode. For that reason no mode has `topSpeed` or `accel` over 1: the server's time floor is a speed (`functions/lib/boards.js` `FLOOR_SPEED`), and the fastest bike is close under it.
- **Classic legs.** The mode is in force on a classic leg too. A leg reads the rows marked "both" in the table above (`topSpeed`, `accel`, `brake`, `steerRate`, `leanMax`, the wheelie rows). The rows marked "world" and the hairpin assist do nothing there.
- **Margin.** `leanMax` does not make the lowside further away on a world ride: the lean limit and the lowside limit move together. `lowside` does (Rain). On a classic leg `leanMax` is the lean at which the bike falls, so Rain does not lower it.
- **In a ride the mode changes only while the bike stands** (`RiderModes.canChange`: under `STOP_SPEED`, 0.5 m/s). `.agent/system/ui.md`, "The rider mode", has the control, the key and the tag.
- **Storage.** The choice is kept in `localStorage` under `twistyRiderMode`; the default is Road. An old hairpin assist setting (`twistyHairpinAssist`) is moved once: every level becomes Road, the mode is stored and the old key is removed. A rider whose level was not Road's (`off` or `low`) gets one line on the menu that says so. Road was chosen for all levels because it is the only mode with the bike that rider knows.
- **The group's riders** have their own pace (`Traffic.PACES`) and read no mode.

To add a mode: add one row to `RiderModes.MODES`. Use only ids of `Tuning.PARAMS`, each in its row's range, and a key of `WorldPhysics.assistLevels`. For a new `tone`, add its colour to `.hud-mode[data-tone]` and `.mode-btn.on[data-tone]` in `css/ui.css`. The control, the key, the tag and the storage need no change. If a mode needs a number that has no row, add the row to `Tuning.PARAMS` with its measure (above), not a special case.

## The easy mode's help

The owner (26 December 2026): "a kids/assisted rider mode that guides the player back to the middle of the track if they drift to the edge and automatically brakes if they are going too fast into a corner". The code is `RiderGuard` (`js/world/riderguard.js`), called by the game's physics step between the inputs and `Vehicle.update`. Its numbers are in `RiderGuard.RULE`.

- **Steer.** The steer is the rider's everywhere but at an edge, whatever he does with it: he passes a car as in any mode. At an edge means within 1.8 m of it, or 0.9 s from it as the bike heads and the road bends. There `LanePilot` steers the bike in, and lets go as soon as it heads in at 0.8 m/s. The help only adds steer away from the edge, so a rider who steers in harder is not held back. A bike that drifts out all the same is braked. The first form held the bike in its lane ("too restrictive... i can't even overtake a car") and the second read a run off the road before it came to the edge ("it should still respond to user input unless we're at the edge of the road").
- **Bends.** The brake comes by itself, and the throttle shuts, only for a bend or a crest the bike would not make: at 0.95 of the lean and 0.9 of the brake `LanePilot` takes for the group's riders. There is no limit on the speed: the owner found 56 mph "too slow and no fun", and allows some crashes. A wheelie is the rider's too.
- **At walking pace** the bike does not fall over in this mode, however far it leans.
- **Where.** On the ride's road and to 4 m past its edge, either way along it, and in the open lane of roadworks. On a side road or the open land the inputs are the rider's.
- **Not covered.** Cars and the other riders: it does not brake for them.

`tests/unit/rider-guard.test.js` rides three spans of 2.6 km on the Tremola as a child who holds the throttle and never steers, one who holds the left key, one who holds the right key and one who hits keys at random. The test asks for five times the distance they get on the bike alone, one crash at most in 7.8 km for the one who never steers, and an unchanged steer wherever the bike is not at an edge. It also rides out to the other lane and back on every straight, either way, and asks that the help takes no part in it.

## The edge lean

The owner: "how about we allow the max lean angle to increase as you reach the edge of the road? that would add a slight assist and i think make it a little more playable".

A bike that runs wide has a little more lean to tighten its line with. The data is one row of the world physics table, `WorldPhysics.edgeLean`: `{ fromM: 1.5, fullM: 0.5, extra: 0.12, holdS: 1.5, fadeS: 1 }`. The code is `Vehicle.edgeLean`, read once a tick in `updateWorldPhysics`.

- **Where.** On the carriageway, within `fromM` of the edge the bike leans away from: the outside edge of its turn. The share is a smoothstep of the distance to that edge: 0 at `fromM`, whole from `fullM` to the edge. A lean toward the near edge (the inside of the turn) gets none, and so does a bike past the edge: it never helps a cut.
- **What rises.** The grip the lean reads (the tangent of the lean), by `extra` x the share. The lean limit, the grip cap and the lowside read that one number, so they move together. The tightest turn (`radiusFloor`) is divided by the same share. Under about 8 m/s the lean limit is the lean of that turn and not the grip's, so in a hairpin more grip alone changes nothing.
- **How much.** `extra` is a share of the grip, not of the angle. At the edge the lean limit is about 3 degrees more:

| `daring` | 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- | --- |
| lean limit in a world, dry (degrees) | 51 | 52.5 | 54 | 55.5 | 57 |
| at the outside edge, Rain and Road | 54.13 | 55.58 | 57.03 | 58.46 | 59.89 |
| at the outside edge, Sport | 52.62 | 54.10 | 55.57 | 57.04 | 58.51 |

- **By the rider mode.** It is an assist: the mode's hairpin assist level scales it (`WorldPhysics.assistLevels`). Rain and Road have all of it, Sport half, Track none. The rider's daring is in the limit it multiplies, so it stays on top.
- **It never drops the bike.** 1 + `extra` (1.12) is under `lowsideMargin` (1.15). A bike at the raised limit that loses the extra at once is not over the lowside. The lean comes back to the plain limit with the steering held (`limitReturn`).
- **It is not a rail.** The time in use counts by the share (`edgeLeanUsedS`). The extra is whole for `holdS` of use and gone `fadeS` later. The count starts again when the bike is in the middle half of the road. So a rider cannot ride the outside of a long bend on it.
- **The board floors hold.** With it the most lean of any ride is 59.89 degrees, under `floorLeanDeg` (60). The floors need no new import.
- **The tuning row** is `edgeLean`, 0 to 1.2: at 1.2 the gain is 1.144, still under the lowside margin. 0 is the bike without it.
- **Road is still the bike with no mode.** The edge lean is in the bike with no mode too: the test that rides Road against no mode and no tuning (`tests/unit/rider-modes.test.js`) passes unchanged.
- **Classic legs** have none: a leg has no world physics.

What it is worth, measured (`tests/unit/world-edge-lean.test.js`). A scripted rider comes into every hairpin of a world over the advised speed, holds that speed, steers for the centre line and leans as far as the bike lets it:

- 1 m/s over the advised speed nobody runs off, with the edge lean or without it. The advice is a lean of 35 degrees, and the limit is 51 to 57.
- The speed over the advice at which the rider first puts a wheel past the edge is 3.48 m/s without it and 3.55 m/s with it, the mean of the 35 hairpins of the shipped stage (to 1/16 m/s). The gain is 0 to 0.19 m/s by the hairpin, and no hairpin is worse.
- The reason: a bike at its limit drifts wide through the whole bend. In the last 1.5 m a turn 12% tighter moves the line by about 0.1 m. With the same 12% over the whole outer side of the road the gain is 0.45 m/s (0.25 to 0.75), and with a zone of 3.5 m it is 0.17 m/s.

So it is a slight assist, as asked. A larger one needs a wider zone, which is a rule about the whole road and not about its edge, or a larger `extra`, which needs a higher `floorLeanDeg` (a new import) and a lowside that waits for the lean to come back.

## A brush against a wall

The owner: "also, if we're banked and it's only the tires that contact the wall, i don't think that should cause a crash".

A world's bike meets a wall with its tyres: its place is the line of its tyres. What stands over them is further in or further out by the lean. The data is `WorldPhysics.wallBrush`; the code is `Vehicle.wallTouch` (the verdict), `brush` (what a brush does), `brushStep`, `brushWall`, `brushZone` and `brushHouse`.

| Field | Value | Meaning |
| --- | --- | --- |
| `tyreM` | 0.09 | Half the tyre's width: what may touch the wall. |
| `parts` | bar: half 0.38, height 1.05; shoulder: half 0.24, height 1.35 | What may not. Metres on the upright bike. One set for every bike: the catalogue has no widths. |
| `closeMax` | 3 m/s | The most speed into the wall, along its normal, over all the touches of one contact. |
| `glanceDeg` | 35 | The most the heading may be off the wall's face. |
| `mostS` | 0.8 s | The longest contact. |
| `holdS` | 0.2 s | A touch lasts this long. A touch within it is the same contact. |
| `scrub` | 0.4 /s | The share of the speed lost each second of a contact. |
| `kickDeg` | 2 | The heading is turned this far off the face. |
| `skinM` | 0.02 | The bike is held this far before the face. |
| `deepM` | 0.3 | A bike found further into a wall than this did not touch its face: the crash it was. |
| `slowMs` | 3 m/s | Under this speed a wall is never a crash. |

The rule:

- **The shape.** With the bike leaned `a` away from the wall, a part `half` to the side and `height` up stands `half x cos(a) - height x sin(a)` toward the wall and `height x cos(a) + half x sin(a)` high. A part that stands further toward the wall than `tyreM` is in the wall when the tyres touch it. From 15.3 degrees of lean away every part is inside the line of the tyres.
- **The wall's height.** A part meets only a wall as high as the part. A wall with a drawn height has it in its zone (`WorldGround.zoneAt` `height`): a parapet is `RoadMesh.PARAPET_H_M` (0.8 m), a wall's coping `RoadMesh.COPING_UP_M` (0.5 m). A parapet is under the bars of an upright bike, so the tyres alone meet it. The rock beside a tunnel's road, a rock face of the land and a building have no height: they are as high as the rider.
- **A crash**, with the class it had (`wall`, or `building`): a part meets the wall (upright or leaned toward a high wall); the speed into the wall is over `closeMax`; the heading is over `glanceDeg` off the face; the contact has lasted `mostS`; or the bike is found over `deepM` into the wall (the ride's projection came over from another strand of a ladder, so it did not touch the face).
- **At walking pace no wall is a crash.** Under `slowMs` every touch is a brush, at any angle, any lean and for any time (`wallTouch`). Where the brush finds no face of its own (the bike found deep in the wall, a building), the bike is put back the step it came and stops against the wall (`checkWallCollision`, `worldLand`). Over `slowMs` every rule above is as it was: at 4 m/s head-on is still a crash. The owner ruled it on 2026-11-27: a touch against a wall at walking pace is not a crash.
- **A brush** otherwise. The bike is held `skinM` before the face. It loses the speed it had into the wall, and `scrub` of its speed each second for `holdS` after each touch. Its heading is turned along the face and `kickDeg` off it. The tyre screeches once for each contact (`Game.soundBrush`).
- **Never in a drawn wall with a line.** A wall whose face is a line along the road (`zone.line`: a parapet, the rock beside a tunnel's road) and a building are looked for one step ahead: the place the bike reaches at its heading, and `skinM` more. A brush stops the bike before the face. Nothing is looked for while that place is on the carriageway, so a ride on the road costs nothing more.
- **A rock face of the land is met where the crash was.** Its zone is read on the bike's piece of the ride, and a place one step ahead can be in one the bike never comes to. So the bike is in it for one step, 5 cm at the most (`closeMax` x the step), and is then put back.
- **A brush only takes the place of a crash.** A ride that did not crash before rides as before, to the last bit (`tests/unit/tuning-defaults.test.js` rides the stage that way). The one exception: a bike that passed within `skinM` of a wall with a line now brushes it.
- **One rule for every wall.** A wall zone of the ride (a retaining wall's parapet, a bridge's, tunnel rock, a rock face of the land) has its face along the road. A building's is the nearest side of its wall rect (`Scenery.houseAt`).
- **A wall is no berm and no brake.** The speed into the wall counts over the whole contact, so a wall turns a bike that grazes it and does not carry one round a bend. Under 16 m/s the scrub (6.4 m/s^2 there) is under the brake a bike has at full lean (6.6 in Road, before the rider's multiplier).
- **Classic legs** keep their wall crash: the rule reads the world physics.

Measured (`tests/unit/world-wall-brush.test.js`):

- Leaned 20, 35 and 45 degrees away at 15 m/s, 6 degrees into the wall (1.6 m/s): a brush against every kind of wall, at least 0.96 m/s lost, the bike never past the face.
- Upright or leaned 35 degrees toward a high wall: the crash. Upright at a parapet: a brush. At 16 degrees into the wall (4.1 m/s): a crash at every lean.
- Round the outside rock of a 12 m bend, leaned 50 degrees into the bend: at 17 to 22 m/s the bike brushes 1 to 3 times and rides on at about 9 m/s; at 25 and 30 m/s it crashes.
- The shipped stage: 15 of the 35 hairpins have a wall within 4 m of the outside edge, 14 of them a parapet 0.9 m past the edge. Ridden wide at the advised speed, 13 brush the wall once and ride on (the lean is 7 to 21 degrees), 2 never reach the wall, and none crashes. The fixture world has 2 such hairpins: one brush, and one ride that ends in a roadworks board on the wide line.

## A stop ends with a foot down

The owner fell over three times in 15 minutes when he stopped on an easy road (Tremola km 1.7, 1.8 and 5.2): "Fell over at walking pace: too much lean to put a foot down". The cause: he held a steer key while he braked to a stop, as in a bend. At walking pace the lean limit rose to `lowLeanDeg` (40 degrees), so the held key laid the bike over as it slowed. Under `fallSpeed` it was past `tipLeanDeg` and fell. A scripted stop from 10 m/s with the key held and the brake on fell in 0.5 s.

The rule (`Vehicle.updateWorldPhysics`, `WorldPhysics.stopLean`):

- **On the brake, no counterbalance lean.** With the brake on, the low-speed lean (`lowLeanDeg`) does not apply. The limit is the lean of the tightest turn at that speed, and it falls to nothing as the bike slows. The lean comes back with it.
- **Under `fallSpeed` the steering turns the handlebar.** It leans the bike no further than `stopLean` (0.8) of `tipLeanDeg`. A lean the bike already has is kept.
- **Real lean still falls.** A full-lock U-turn at 2 m/s with the throttle shut tips over, as before.

`tests/unit/world-stop-foot.test.js` holds it: a stop from 10 m/s with the key held, half held or tapped, at full or half brake, and a tap at 3, 2, 1.5 and 1 m/s, each end with a foot down at 0 m/s. Stopped, a key held for 2 s leans the bike no further than `stopLean` of `tipLeanDeg`.

## A wheelie by the bike

Two facts of each bike shape its wheelie. They are in the catalogue entry (`BIKE_MODELS`) and in each procedural kind (`Vehicle.BIKES`). No code names a bike: one rule reads the two facts.

| Fact | Meaning | How to set it for a new bike |
| --- | --- | --- |
| `kg` | The weight of the bike, ready to ride. | The real figure. 145 kg or less is wholly light, 250 kg or more is wholly heavy. |
| `spare` | The power the bike has to spare at speed, 0 to 1. | About 1.75 x the peak kW for each kg of the bike and an 80 kg rider, at most 1. Use 0 for a bike with no clutch and a belt that varies its own gearing (the scooter). |

A bike that names no facts gets `Vehicle.WHEELIE.usual`. Both facts are set for an 80 kg rider; the real rider moves them (`Vehicle.wheelieOf(bike, riderKg)`, "The rider's weight"): the weight part reads the bike's kg plus the rider's over 80, and `spare` is for each kg of both (x (bike + 80) / (bike + rider), at most 1). An 80 kg rider changes nothing.

The rule (`Vehicle.wheelieOf`, `Vehicle.liftShare`, `Vehicle.popShare`; the numbers are in `Vehicle.WHEELIE`):

- **Lift share.** `liftShare = spare / (spare + (speed / fadeSpeed)^2)`. It is 1 at a standstill and falls with the speed. A bike with less power to spare loses it at a lower speed. A bike with `spare` 0 has none at any speed.
- **Throttle.** The throttle's lift in a wheelie is the rider's `wheelieThrottle` x the lift share. The front stays up only while the lift share is about 0.45 or more at full throttle.
- **Pop.** The pop (the wheelie key) is the rider's `wheeliePop` x the weight part x (`tug` + (1 - `tug`) x the lift share). The weight part is `lightPop` for a wholly light bike and `heavyPop` for a wholly heavy bike up to `weightFrom` m/s. It goes to 1 by `weightTo` m/s, because at speed the power lifts the front, not the weight. `tug` is the rider's pull on the bars, which needs no drive.

The results, which `tests/unit/wheelie-pop.test.js` holds over the real catalogue:

- The scooter (`spare` 0) gets a bump of about 4 degrees at any speed. The bump falls back with the throttle open.
- The trail single (light, `spare` 0.1) pops the highest at low speed and holds a wheelie at 8 m/s. It cannot hold one at 25 m/s or more.
- A heavy bike pops a little lower at low speed. A bike with much power holds a wheelie at 40 m/s on the throttle.

The classic legs and a world ride use the same rule: both call `Vehicle.updateWheelie`. The scoring and the flip crash do not read the facts. The riders of the group do not wheelie. The rider select has no wheelie bar (`STAT_BARS`), so no star reads the facts.

## The bike stands on the ground

The owner: "the player body (and bike?) should remain normal to the ground so they are correctly orientated on a slope and don't sink into the ground".

Before, on a world ride, the drawn bike took its pitch from the route's grade at its station (`-atan(worldGrade)`), whichever way the bike faced. On the land it took the slope from the middle of the bike to a point 1.5 m ahead. It took its height from one point under its middle, eased toward it. The lean was measured from the vertical. So a bike that faced down a grade was pitched as if it faced up it, and a bike across a grade was pitched and not rolled. On the steepest grade of the shipped stage (11%), a bike stopped facing down it had its rear tyre 0.20 m in the road and was 14 degrees off the road; across it, 7 degrees in pitch and 7 in roll. On the fixture world's steepest grade (120%, at a junction), the tyres went up to 1.6 m into the road.

The rule now (`Vehicle.groundPose`, the numbers in `Vehicle.GROUND`: `acrossM`, `segments`, `footM`, `steepMost`), on any world, on the road, on the verge and on the land, moving and stopped:

- **The ground is the drawn ground.** `WorldGround.drawnY` is `heightAt` with the ribbon and the verge `RoadMesh.LIFT_M` (2 cm) over the road's height, as `RoadMesh` draws them, and the fill and the land on their triangles. Each place is located within `segments` route segments of the bike's own, so a stack of hairpins reads the bike's own leg.
- **Both tyres touch it.** Each tyre's contact point is under its axle by its own radius (`axles`, from the model). The ground is read at each contact's own place. The bike is pitched to the line between the two, and set down so the rear contact is on the ground. The places are where the last frame's pitch put them, which moves them by millimetres.
- **The bike stays upright on a side slope.** Its drawn roll is the lean, the land's rock, the wobbles and the stop pose's lean, and no tilt of the ground, for the player and the group alike. The tilt is still read, `acrossM` (0.4 m) either side of the middle between the contacts (`groundTilt`): the foot at a stop uses it, and it lifts the bike by the shoulder of its round tyre (`tyreM`), millimetres.
- **A vehicle on four wheels tilts with the ground**, across as well as along (`WorldGround.stand`): the cars of the traffic within `Car.STAND_M` of the player (110 m, eased out to 160 m), the cars of the side roads, and the parked vehicles. A wheel that reads a wall or a drop takes the plane of the wheel opposite it.
- **A face is not ground.** A reading steeper than `steepMost` (1.6, rise over run) from the ground under the bike's middle is a face beside it: a parapet, a wall, the rock by a tunnel, the lip of a drop or a bridge's edge. The line goes on from the middle instead (for a contact, for either side across, and for the foot). Without it, a bike at a bridge's edge was rolled 89 degrees toward the land 40 m under it.
- **A wall's coping is not ground.** The 0.5 m coping (`RoadMesh.WALL_MIN_UP_M`) read 0.4 m beside the bike is a rise of 1.25, under `steepMost`, so the face rule alone let it through: a tyre brushing it read a 32 degree bank and drew the bike at its lean plus 32 (70 degrees at a 38 degree lean). `WorldGround.drawnY` reads the coping band (`wallBand`) as the verge in front of it; the physics still meets it as a wall. (That was while the ground's tilt was part of the drawn roll.) `world-wall-brush.test.js` fails when the drawn ground tilt at a brush is over 3 degrees.
- **The rider follows the bike.** The rider is a child of the bike, so the body takes its pitch and roll.
- **A wheelie** pitches over the ground's pitch, about the rear axle where the ground puts it.
- **A bob on the land only lifts.** The land's bob (`landBumpM`) was up and down; down, it put the tyres into the land.
- **A foot put down** lies on the ground's own plane at its place: the ground is read there and `footM` (0.15 m) ahead and beside it. The ankle stands off that plane along its normal, and rises by as much as the deepest corner of the boot or its sole is under the plane. The leg stretches or bends to reach it.
- **Not changed:** the physics (the bike's position, its speed, every crash rule, `worldGrade` for gravity), a roadworks ramp or heap (the old rule, with the ramp's pitch), a jump, a crash and the fall, and the classic legs.

The procedural bike's front tyre is 0.28 m on an axle 0.3 m up, so it stands 2 cm over the ground. On the land, the drawn tile lies up to `TerrainMesh.SINK_M` (0.12 m) under the land the physics reads beside a node the importer carved for a road, so a tyre or a foot can stand that much over the drawn land there. Nothing is ever under it.

Proofs: `tests/unit/world-ground-contact.test.js` (on `tests/helpers/ground-contact.js`) rides the steepest grade of each world's road and the steepest open land beside it that a bike can stand on, up, down and across, moving and stopped, and a wheelie there; and stands a bike at a bridge deck's edge. It reads the ground by a ray down onto the drawn meshes and the tyres and the boot from their own vertices: no point more than 1 cm in the ground, each tyre within 4 cm of it (16 cm on the land), the bike's axes within 1 degree of the ground's, and the foot down on the ground. Measured now: no tyre point more than 0.3 cm in the drawn ground, the axes within 0.8 degrees of it, the foot on it within 0.2 cm. `node tools/terrain-check.mjs world-ground-shots --world tremola --gpu --out <dir>` takes pictures of the bike stopped on the steepest grade, from the chase camera and from the side.

## Off the ground

The owner (2026-12-02): "apply ramp physics to terrain, so that if i ride up a slope i can jump off the terrain (and probably crash). we should allow for some big jumps at speed."

Before, a world bike's height was eased toward the ground under it each step (`updateElevation`), and only a roadworks ramp or heap could throw it (`Roadworks.surfaces`, at twice gravity). The rule now (`Vehicle.worldContact`, `worldFlight`, `worldTouchDown`; the numbers in `Vehicle.AIR`), on the road, the verge and the land of every world, at the fixed step:

- **Contact.** The bike's middle rides the line between its two contacts, a wheelbase apart (`worldGroundUnder`; a contact read steeper than `GROUND.steepMost` from the middle is a face, as in `groundPose`), at the speed times that line's slope upward. Each step the body goes on as thrown from where it was. Where the ground is over that path, it carries the bike: the ground's curve asked no more than gravity of it (v² κ over a crest, and the slope's change at a lip or a bank's edge). Where the ground is under that path by up to the suspension's give (`travelM` times the jump power, 7 to 15 cm), the bike is light: the wheels follow the ground and carry nothing. Further under, the bike is in the air, with the vertical speed and the pitch rate it has. Air time and launch speed have no cap. Where the ground under the middle steps down in one step further than a face could fall (steeper than `steepMost`), two surfaces of the data meet (a hidden track over the land, a zone's edge): the wheels go down onto it as the height used to, with no throw (a drop's edge is its own crash).
- **The way up** (`Vehicle.climbOnto`). `speed` is the speed over the map, so a bank that left it alone made energy: a 45 degree bank at 28 m/s threw the bike at 38 m/s. The speed ALONG the ground is kept instead as the slope changes (`steepLength`; grades to 0.15 count as flat, as the road physics was tuned), and the speed into the ground at a kink or a tight hollow, summed over `kinkS` and past `kinkFree`, is lost in the suspension. So a rounded foot throws higher than a sharp one.
- **Light.** `groundLoad` is the share of the weight on the tyres: 1 less the downward acceleration asked, over g (0 while light), eased over `loadS` and then held to [0, 1]. A lean turns the bike by it, so a bike light over a crest runs wide. The grip demand (`lastDemand`) is the lean's, whatever the load.
- **Pitch on the ground.** The ground holds the nose at its own pitch and pitch rate (at most `rateMost`: a step's jolt goes into the suspension). Where the ground falls away nose down faster, gravity tips the bike no faster than `pitchFall` about its loaded rear contact. Light, nothing turns it.
- **In the air.** Gravity and the air's drag (`aeroDrag`, on the vertical speed too). No drive, no brake, no grip to turn with: the heading is held, the lean eases upright as on the ground when the rider lets the steering go (`selfRighting`), and no lowside clock runs. The rear wheel is free: the throttle spins it up and the brake stops it, and its change pitches the bike the other way (`pitchUp`, `pitchDown`, in proportion to the speed). The rate it leaves stays.
- **Landing.** Read where the wheels reach the ground: the pitch against the ground's pitch there, the speed into the ground (square to it), the lean. Clean within `noseDeg` (front wheel first) and `tailDeg` (rear first) and under `roughShare` of the hard limit. Rough (`roughLoss` of the speed, a wobble) up to `roughNoseDeg`, `roughTailDeg` and the hard limit (`hardMs` + `hardPerPower` x (jump power - 0.5): 4.5 m/s on the scooter, 6.5 on a jump power of 1, 9 on the dirt bike). Past any of them, a crash. A lean past the grip's own lean limit there is a crash, and past `sideDeg` in a landing over `roughShare`. A skip (under `shortS`) that comes down under `roughShare` is not judged by its lean: the tyres slide on by the ground's own rule, as they would had they never left it (2026-12-26: a rider wide on a verge fell over a skip of 2 cm). The speed along the ground is kept. The causes and their classes: "Bad landing angle: front wheel first" (`nose`, over the bars), "... rear wheel first" and "Landed too hard" (`landing`, a highside), "Landed leaned over" (`sideways`, a lowside). The pick-up runs as for any crash.
- **What does not change.** Walls, parapets, a drop's edge, buildings and the end of the mapped land meet a bike in the air as on the ground. Water and the land's clocks (too steep, too fast) wait until the wheels are down. A roadworks ramp or heap still carries the bike by its own rule (`Roadworks.surfaces`, now at gravity: `LEAVE_G`), and its flight and landing are these. A leg's classic jump is as it was.
- **The game.** A flight under `shortS` (0.25 s) is a skip: no jump sound and no score. The drawn bike in the air takes the flight's pitch and its held lean.
- **The group and the traffic.** On their own plans (`Traffic.realRiders` off) the group's riders never leave the ground, and the traffic's cars always ride their plans. As real bikes, the group's pilot takes each crest at `crestShare` of the speed that would throw the bike (`LanePilot.crests`, `crestLimit`, `crestSpeed`: the grade's fall read over 1.5, 3, 6 and 12 m each side, and the gap under the thrown path kept within the bike's give).

Measured on the shipped rides (the careful rider of the drive tests at the advised pace, each road's whole ride): at 20 m/s one flight, at the end of a gallery at s 3 896 on the Susten folder (0.33 s, clean: the data's grade falls from -2% to -15% in 2 m there), and no crash; the baseline had no crash either. In the pilot's crest limit (the default bike's give) six places are under 25 m/s, each at a bridge's, a tunnel's or a gallery's end where the data's grade steps: Airolo s 5 165, Susten s 444 and 3 895 (13.2 m/s, the lowest), Haslital s 9 592 and 27 860, Furka s 34 030; the pilot's 0.9 share keeps the rider at 20 m/s on the ground at all but the Susten gallery's. At 25 and 30 m/s the careful rider leans at its limit, runs wide where a crest makes the bike light, and its flights are off the road onto the land, where the baseline crashed on the grass at 30 m/s.

Proofs: `tests/unit/world-jumps.test.js` (a rounded crest: no flight under sqrt(g R), light over it, a flight over it; a kicker: no flight at a crawl, a flight at speed to the throw's height; the flight a parabola with the drag, the heading held; no cap; the same ride twice to the last bit; clean, rough, too hard, front, rear and side landings; the throttle and the brake in the air), `tests/unit/world-road-crests.test.js` (no flight on any shipped road at 20 m/s but the listed places, and clean there; the pilot's crest limit lists the same places; a pilot slows for the listed crest and stays on the ground). Pictures: `node tools/terrain-check.mjs world-look --world tremola --gpu --script tools/jump-look.js --out <dir>` (`window.jumpLook` places the run-up).

## Degrees of off-road capability

One fact of a bike says how much of an off-road bike it is on a world's land: `offroad`, 0 to 1, in the catalogue entry (`BIKE_MODELS`) and in each procedural kind (`Vehicle.BIKES`). No code names a bike. A new entry gets its capability from that number alone.

| `offroad` | Meaning | How to set it for a new bike |
| --- | --- | --- |
| none, or 0 | A road bike. It reads the world's own land values (`WorldPhysics.land*`). | Leave it out. |
| about 0.2 | Wide bars and little else: road tyres, short travel. | A scrambler. |
| 0.5 to 0.6 | A big adventure bike: long travel, a 21 inch front, but heavy. | The heavier the bike, the lower. |
| about 0.75 | A light adventure bike on dual-sport tyres. | |
| 1 | It rides most of the map: knobbly tyres, long travel, about 150 kg. | The trail single. |

The rule (`Vehicle.landValues`; the numbers are in `WorldPhysics.offroad` and `WorldPhysics.landCover`):

- **The least.** Each land value moves from the world's own toward `WorldPhysics.offroad`'s by the trait, on a straight line. This is what an off-road bike had before the degrees (c111f28), so no bike is under it.
- **The top.** Each value then moves on from the least toward `offroad.top`'s by the trait to the power `rise` (2). At trait 1 the bike has the top values. At trait 0.5 it has a quarter of the step.
- **The ground.** The two values that set the pace (`offroad.pace`: the speed cap and the rolling drag) take the second step by the ground too. The land cover under the bike gives a share (`landCover[class].pace`: grass 1, scree 0.55, rock 0.4, open forest 0.4, snow 0.35, forest 0.15). The slope gives a share: all of it up to `slopeFrom` (0.2, rise over run), none from `slopeTo` (1.0). On steep or rough ground every off-road bike is back at its least. The cover class is the tile data's (`WorldGround.coverAt`, the cell that colours the land). The slope is the drawn ground's (`Vehicle.worldLand`).
- **Not by the ground:** traction, brake grip, lean grip, the crash speed (`landCrashSpeed`) and the steepest land the bike holds (`landSteepSlope`). They follow the trait only.
- **The slope takes speed, not the bike.** Gravity acts along the land. The pace falls as the slope rises. Past the bike's own `landSteepSlope` for `landSteepS` it falls ("Rode onto a slope too steep to hold"). A road bike's limit is 0.85, the top bike's 1.5.
- **The pace is the bike's at once.** No time on the land is waited for. A cut across a hairpin is held by the cut rule (`.agent/system/world.md`, "A cut is not counted").
- **The power slide** is as before (`.agent/system/world.md`, "Off the road"). It reads the trait.

The results, from `tests/helpers/world-offroad-measure.js` on level ground at full throttle (m/s; the bank is the steepest 3 m bank climbed from the level pace, the slope is the steepest climbed without end, both rise over run). `tests/unit/world-offroad-bikes.test.js` holds the order by trait and each "before" as the least, over the real catalogue.

| Bike | Trait | Grass | Scree | Rock | Forest | Snow | Bank | Slope | Crash speed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Trail single | 1 | 16.8 (6.4) | 12.1 | 10.5 | 8.0 | 10.0 | 1.45 (0.75) | 0.9 (0.6) | 28 (12) |
| Small adventure single | 0.75 | 11.5 (5.7) | 8.9 | 8.1 | 6.6 | 7.8 | 1.2 (0.6) | 0.7 (0.5) | 21 (12) |
| Adventure triple | 0.6 | 9.0 (5.3) | 7.4 | 6.8 | 5.9 | 6.6 | 1.0 (0.55) | 0.6 (0.45) | 17.8 (12) |
| Big adventure tourer | 0.5 | 7.7 (5.1) | 6.5 | 6.1 | 5.5 | 6.0 | 0.9 (0.6) | 0.7 (0.55) | 16 (12) |
| Scrambler | 0.2 | 4.7 (4.3) | 4.5 | 4.5 | 4.4 | 4.4 | 0.45 (0.4) | 0.4 (0.35) | 12.6 (12) |
| A road bike | 0 | 3.8 (3.8) | 3.8 | 3.8 | 3.8 | 3.8 | 0.35 (0.35) | 0.3 (0.3) | 12 (12) |

The number in brackets is the same bike before the degrees. Before, the pace was the same on every cover.

- The slope climbed without end is the engine's as much as the trait's: the big adventure tourer has more power than the adventure triple and out-climbs it there, as it did before. The bank, the pace and the crash speed are in the order of the trait.
- Nobody rides water, a wall, a drop, a drawn building or the land past the detailed tiles (`.agent/system/world.md`, "Off the road").

What the drawn bike shows, with no change to the physics:

- The bump and the rock (`landBumpM`, `landWobbleDeg`) scale with the cover for an off-road bike (`landCover[class].rough`: rock 2, scree 1.7).
- The rider of an off-road bike stands on the pegs on the land from `landStandSpeed` (`landStand` x the trait of the bike's `stand`). Over a jump a rider keeps the height they took off at: on the seat, or on the pegs.
- Any bike on the land from `landDustSpeed` throws a small dust puff every `landDustS` (`Game`).

The classic legs keep `LEG_OFFROAD`: a leg has no land cover and no drawn slope to read.

## The rider's fall

In a crash the rider comes off the bike and falls by the kind of the crash and by the crash's own numbers: its speed, the lean, how fast and how square the bike went into what it hit, and the land where he leaves the bike. The bike's own crash, slide and restart are not changed: this is drawing, with a small motion of its own for the rider. The code is `Vehicle.beginRiderFall`, `riderCrash`, `stepRiderFall`, `holdRiderOut`, `riderGroundY` and `drawRiderFall`, with `Vehicle.riderFallRow`, `riderFallNumbers` and `riderKeyed`; the data is three tables at the end of `js/vehicle.js`.

### The cause and the kind

Whoever raises a crash names the class of its cause. No code reads the words of `crashCause`.

- A world crash: the third argument of `Vehicle.worldCrash(cause, fall, why)`.
- A crash set by hand: `crashWhy = '<class>'` within three lines of `crashed = true`.

`Vehicle.CRASH_CAUSES` gives the kind for each class:

| Class | Raised by | Kind |
| --- | --- | --- |
| `grip` | too much lean for the grip (world and leg) | `lowside` |
| `steep`, `offroad`, `sunk` | a slope too steep to hold; too long off a leg's road; under a leg's surface | `lowside` |
| `rear` | the rear came round in a power slide | `highside` |
| `fast` | too fast over the land | `highside` |
| `flip`, `landing` | a wheelie over the back; a jump landed badly | `highside` |
| `wall`, `car`, `rider`, `building`, `obstacle` | rode into a wall, a car, a rider of the group, a building, a rock or a roadworks machine. A world's wall or building touched by the tyres alone is no crash ("A brush against a wall") | `front` |
| `drop`, `water`, `unmapped` | over an edge, into water, off the mapped land | `drop` |
| `stall` | too slow to stay up | `tip` |

A crash with no class, or a class the table does not have, falls as `RIDER_FALL.fallback` (`lowside`). The class decides the kind at every speed. How slowly the crash happened is in the row's numbers (see "The speed").

Who raises a crash against a thing names its face where it is known: `vehicle.hitFrom(nx, nz, vx, vz)` gives the normal out of the thing toward the bike and the thing's own velocity. A world wall gives its face (`checkWallCollision`), a car its middle and its way (`Game`), a rider of the group the line of the contact and the rider's way (`Traffic.touch`). With no `hitFrom`, the circle of `blockRider` gives the face from its middle. With neither, the hit counts as square.

### The crash's numbers

`Vehicle.riderCrash` reads these once, as he leaves the seat. Nothing is drawn by chance.

| Number | What it is |
| --- | --- |
| `speed` | The speed the bike rode into the crash with (`rodeSpeed`), m/s. |
| `lean` | The bike's lean, degrees. |
| `closing` | The speed into what was hit along its face's normal, the thing's own velocity taken off, m/s. With no hit it is `speed`. |
| `into` | The share of the heading that went into the face: 0 along it, 1 square. With no hit it is 1. |
| `bank`, `highBank` | How far the land falls away toward the low side and toward the high side, from `bankNearM` (1 m) to `bankFarM` (4 m) out, in metres for each metre. Positive falls away. |
| `grade` | The grade along the way he goes, read `gradeM` (2 m) ahead and behind. Positive is uphill. |

### The rows

`Vehicle.RIDER_FALLS` has one row for each kind, and its variants. A row with no `of` is the kind's own row. A row with `of` is a variant of that kind. The first variant whose `when` holds every number of the crash is the row. Else the kind's own row is the row (`Vehicle.riderFallRow`). Each `when` field is `[from, under]`.

| Row | Of | When | What the rider does |
| --- | --- | --- | --- |
| `lowside` | | | Goes down on the low side onto hip and back with the arms out, and slides feet first beside and behind the bike. |
| `lowsideRoll` | `lowside` | `bank` 0.35 or more | Goes down onto the hip and rolls over and over down the bank, arms in. |
| `lowsideTumble` | `lowside` | `speed` 18 or more, `lean` under 28 | Comes down hard, bounces, goes over onto his front and slides face down, feet first. |
| `highside` | | | Is thrown up and over the high side, rolls about the line of travel, and slides on the back. |
| `highsideRoll` | `highside` | `speed` 14 or more, `highBank` 0.35 or more | Is thrown down the bank on the high side and rolls on there. |
| `highsideShort` | `highside` | `speed` under 14 | Goes up a little and over the high side onto the hip, then a half turn onto the back and a short slide. |
| `front` | | | Goes over the bars in a forward roll, lands on the back, and slides or stops against the thing. He leaves with at most `most` m/s, so he lands near what the bike hit. |
| `glance` | `front` | `into` under 0.45 | Goes down on the side and on along the face, held off it, onto the back. |
| `slump` | `front` | `closing` under 7 | Goes forward onto the tank, then off to the low side. He never goes over the bars. |
| `drop` | | | Falls with the bike with loose limbs (`withBike`): he has no slide of his own and goes `off` beside the bike. |
| `dropFeet` | `drop` | `speed` under 10 | Goes down feet first beside the bike, arms up. |
| `tip` | | | Falls beside the bike on the low side and rolls onto the back. |
| `tipRoll` | `tip` | `bank` 0.35 or more | Falls beside the bike and rolls over down the bank. |

The fields of a row:

- `calm`: the row a slow crash of this one is (`tip`; the land's rule picks its variant too). `false`: none.
- `slowS`, `fastS`, `fullSpeed`: the keys play over `slowS` seconds at walking pace and `fastS` from `fullSpeed` m/s. A slow crash is a slow topple. A world ride shows a fall for 1.5 to 2.2 s, so both are at most 1.5.
- `keep`, `most`, `out`, `lift`, `liftPerSpeed`: the throw. He leaves with `keep` of the bike's speed (at most `most`), `out` m/s to the low side (negative: over the high side) and `lift + liftPerSpeed x speed` m/s upward. `out` and `lift` grow from nothing at `walkSpeed` (1.5 m/s) to the whole of them at `fullSpeed`.
- `stop`, `away`: against what was hit he loses `stop` of his speed into it, and goes `away` m/s off its face (the whole of it at `fullSpeed`).
- `topple`: metres to the low side (negative: the high side) his middle goes over the keys, at any speed. It is what carries him off the bike in a slow fall.
- `drag`, `scrub`, `bounce`: on the ground he loses `drag` of his speed and `scrub` m/s each second, so a faster crash slides further. `bounce` is the share of a hard landing he gets back.
- `lean`: multipliers on `out`, `topple`, `drag`, `scrub` and `T` (the keys' time) at a lean of `leanTo` (45 degrees). At `leanFrom` (20 degrees) or less the row is as it stands. A lowside far over has a third of the throw to the side and less friction: a short drop and a long slide.
- `withBike`, `off`: no slide of his own; he goes from the seat to `off`, [to the low side, up, ahead] in metres from the bike.
- `keys`: 3 to 5 poses in order. `at` is the share of the time, and the last is 1.
- `sit`: the pose he sits up to when he lies still. With none he lies as the last key.

### The speed

Every number of a fall is a smooth function of the speed (`Vehicle.riderFallNumbers`). There is no step at any speed:

- **The calm row.** From `calmFrom` (1.5 m/s) to `calmTo` (7 m/s) the row's numbers and poses are blended with its `calm` row's, by a smoothstep. At walking pace every fall is the tip-over. From 7 m/s it is the row alone. A row and its calm row keep their turns within a half turn of each other, so the blend of two poses is a pose.
- **The throw.** `out`, `lift` and `away` are nothing at walking pace and the whole of them from `fullSpeed`.
- **The time.** The keys play over `slowS` at walking pace and `fastS` from `fullSpeed`.
- **The slide.** He leaves with `keep` of the real speed, so friction makes a longer slide of a faster crash.

The variants by speed (`highsideShort` under 14 m/s, `lowsideTumble` from 18, `dropFeet` under 10, `slump` under a closing speed of 7) change the shape of the fall at their bound, but the launch speed and the slide still only rise with the speed. `tests/unit/rider-fall-scale.test.js` checks this for every kind from 2 to 40 m/s.

Measured on a flat plane (`tests/unit/rider-fall-scale.test.js`), at 5 m/s, before and after this rule:

| Kind (row at 5 m/s) | Against the bike, before | After | Rise, before | After |
| --- | --- | --- | --- | --- |
| `lowside` (`lowside`) | 1.56 m/s | 0.97 m/s | 0 m | 0 m |
| `highside` (`highsideShort`) | 2.72 m/s | 1.31 m/s | 0.44 m | 0 m |
| `front` (`slump`) | 1.17 m/s | 1.9 m/s | 0.31 m | 0 m |
| `drop` (`dropFeet`) | 4.77 m/s | 1.15 m/s | 0 m | 0 m |
| `tip` (`tip`) | 3.91 m/s | 1.79 m/s | 0 m | 0 m |

Before, a crash at 3.9 m/s was the tip-over, thrown 4 m/s to the side, and one at 4.1 m/s was its own kind with the whole throw.

### The ground and the thing hit

- **The slope.** On the ground the slope pulls him downhill by gravity times its sine, at most `slopeMost` (1 m/s2). That is less than any row's `scrub`, so he always comes to rest. A gradient over `slopeGrade` (0.5) is an edge or a step, not a slope, and it pulls nobody over. He slides further downhill and less far uphill.
- **The bank.** A steep fall of the land beside him picks a roll (`lowsideRoll`, `highsideRoll`, `tipRoll`).
- **The face.** Against what was hit he loses `stop` of his speed into it and goes `away` off it. A wall that stops the bike dead stops him too (`holdRiderOut`).

A pose is `{ body, arms, legs }`, all in degrees:

- `body` is `[pitch, roll, twist, yaw]`. `pitch` tips the spine forward from upright: 90 is face down and head first, -90 is on the back and feet first, more than 180 is a forward roll. `roll` turns him about the line of travel toward the low side. `twist` turns him about his own spine. `yaw` turns him about the world's up.
- `arms` and `legs` are `[the low side's, the high side's]`, each `[swing, spread, bend]`. `swing` brings the limb forward from hanging along the spine: 90 is straight ahead of the chest, 180 is over the head. `spread` takes it out to its side. `bend` is 0 for straight and 1 for folded.

The blend is a smoothstep from the pose he rode in to the first key, then key to key. The limbs are the rig's own (`Vehicle.rigLimb`): a pose gives each limb's end, and the elbow or knee falls where the limb's lengths put it. The same tables pose the stand-in rider and the modelled rider of every character.

### The rules every kind shares

- **His own place and velocity.** He starts where he sat with the speed and the heading the bike rode into the crash with (`rodeSpeed`, `rodeYaw`: a wall hit replaces the bike's own).
- **On the ground.** The ground is the bike's own (`riderGroundY`: the road's height on the road and its verge, the land on the run-off, and past the edge of a drop the land a falling bike comes down on). Each frame the lowest of 11 points of his body (head, chest, pelvis, each limb's middle joint and end) is set on it, and no point is under the ground there.
- **Out of what is solid** (`holdRiderOut`). A wall or a parapet is the bike's own zone, read `RIDER_FALL.bodyM` nearer the wall than his middle. A drawn building stops him where he was (`Scenery.houseAt`). The thing the bike hit pushes him out of its circle: whoever raises that crash calls `vehicle.blockRider(x, z, radius)`.
- **His own strand.** `riderProject` looks for him within `nearUnits` pieces of the road from where he was last. The bike's wider search goes over to the next strand in a stack of hairpins.
- **The same crash is the same fall.** Every number comes from the crash. Nothing is drawn by chance, and nothing is allocated while he falls (`Vehicle.riderFallState` makes the vectors and the two poses once for a bike).
- **The restart.** `Vehicle.endFall` (from `reset`, and when a crashed bike rides again) puts him on the seat, forgets the thing hit and calls `rest()` on each limb, which restores every piece exactly as it was built.

### To add a cause

1. Name its class where the crash is raised: the third argument of `worldCrash`, or `crashWhy` beside `crashed = true`.
2. For a new class, add one line to `Vehicle.CRASH_CAUSES` with its kind.
3. For a thing the rider must stop against, call `blockRider` there. Where the face of the thing is known, call `hitFrom` too.

`tests/unit/rider-fall.test.js` reads every script and fails on a crash with no class and on a class the table does not have.

### To add a kind or a variant

1. Add one row to `Vehicle.RIDER_FALLS`: the throw, the times, the friction and 3 to 5 keys. Give it a `calm` row whose turns stay within a half turn of its own, or `calm: false`.
2. For a kind, point a class at it in `Vehicle.CRASH_CAUSES`. For a variant, give it `of` and a `when` over the crash's numbers.

No code names a row. `tests/unit/rider-fall.test.js` and `tests/unit/rider-fall-scale.test.js` check the shape of every row and the rule of every variant. `tests/unit/world-rider-fall.test.js` rides every kind over the real stage, and `tests/unit/world-rider-fall-variety.test.js` reaches every row there.

`node tools/terrain-check.mjs world-fall-shots --world tremola --gpu --out <dir>` takes pictures of each kind at 6, 14 and 28 m/s, three moments each, from beside the rider.

### What it does not do

- The group's riders do not fall: a rider that is hit hard shakes and rides on (`.agent/system/world.md`).
- The chase camera follows the bike, not the rider.
- In a stack of hairpins a bike that slides off at speed can go over to the strand above or below. The rider stays on the strand he fell on, so the two end apart. `STRAND_LIMIT` in `tests/unit/world-rider-fall.test.js` holds the count.

## The pick-up

After a crash's fall the bike is put down lying on the side it fell to, and the rider picks it up while the clock runs (`Vehicle.PICKUP`, `pickupFrame`, `beginPickup`, `stepPickup`, `drawPickup`). A restart adds no time (2026-12-01, the owner: "swap the 5 second penalty for an animation of the rider lifting the bike back up and getting back on it"), so the pick-up is the whole cost of a crash, and a ghost shows it second for second.

- **The parts** (`T` 4.9 s in all). The rider gets up from a crouch 2.3 m to the bike's low side and 1.4 m back (`rise`, 0.55 s), walks to its top at 1.8 paces a second with the arms loose at the sides (`walk`, to 1.35 s), turns to it and squats (`squat` 38 degrees of spine with the knees bent `squatBend` 1, to `reach` 1.55 s), takes the low grip and the seat's near edge and lifts the bike upright over 1.55 s as the rider steps in (`raise`, to 3.1 s; the lift is `raised` to the power 1.15, slow off the ground and slowest into upright), turns to face along it from `early` (0.1 s) before the lift's end to `turn` (3.38 s) and steps back to stand beside the seat (`on`, 0.62 m out, up to 0.14 m more beside a bike wide behind the seat (`aside`), and measured along from the seat, `riderBasePos.z`; `Vehicle.pickupLeanStep` stands the rider 6 cm further out on the bike's left, which a stopped bike leans toward, and 6 cm nearer on its right; done by `legFrom` 3.4 s), moves the seat hand to the tank, and gets on (the leg-over, below: `legFrom` 3.4 s to `T`). Each foot is lifted in turn as the rider steps round, so neither slides. The legs hang from the spine, so they swing forward with it in a bend (`under`): a leg left on a tipped spine trails out behind and reads as a plank. With the dip to black before the put-down (`Game.WORLD_PICKUP`) it is about the 5 s a restart once added unseen.
- **The leg-over** (2026-12-02, the owner: "the rider lift their leg over the saddle, not through the bike"; built again 2026-12-27: "the climbing on the bike animation still looks unnatural"). It is worked out in the bike's axes (`Vehicle.drawMount`), feet and hips each on their own way with the legs between them, so no foot slides or hangs:
  - The standing foot stays where it is on the ground until the rider sits. A leg too short for it goes onto its toes.
  - The hips (`Vehicle.mountPose`) bow a little over the standing foot, go across the seat and down onto it, and the trunk turns to the riding pose on the way.
  - The swing foot (`Vehicle.mountAt`, `Vehicle.mountLeg`) goes up behind, over the tail with the leg nearly straight, and down the far side in one movement. Its boot is in line with the shin in the air. The knee faces down with the leg back, out as it crosses and ahead beyond the bike.
  - The left foot ends on the ground where `updateFooting` holds it at a stop; a ghost's ends on its peg.
  - Each bike has its own way for each side, `Vehicle.MOUNT_WAYS`, so the leg clears its seat, tail and luggage. **`node --experimental-vm-modules tools/mount-ways.mjs --write [bike ...]` searches for them and writes them** (about 3 minutes for all): run it when a bike's shape, seat or pegs change or a bike is added, or when `MOUNT` or `PICKUP` change. A bike with no row gets a plain way over the height of its tail (`Vehicle.mountCross`). A boot far over the hips costs the search more, so a loaded bike gets a bent leg in front of its box where that fits.
- **The chase camera** steps 1.6 m to the rider's side over the pick-up (`Game.pickupSwing`, `WORLD_PICKUP.swingM`, eased in and out over `swingS`), on the boom's own swing (`WorldCamera`, `swing.x`): from straight behind, the rider and the half-risen bike read as one shape.
- **One pure frame.** `Vehicle.pickupFrame(t)` gives the bike's lift, his place and turn, his spine's pitch, each limb's [swing, spread, bend] in the fall's own form (`Vehicle.RIDER_FALLS`), the share his hands are on the bike and the share he is back in the riding pose. Nothing in it is drawn from a stream, so a ghost rebuilds it from the put-down's time alone.
- **The drawing** (`Vehicle.drawPickup(rig, t, lay, at)`, for the player and for a ghost's light rider, `Vehicle.pickupRig`). His lowest sole stands on the ground at the bike's place. His hands go to the low grip (the riding hand's place, in the bike's axes) and to the seat, no further than an arm reaches. In the sit he is blended into the pose he was built in, so the end is the riding pose to the last bit (`endFall`).
- **The bike.** It rolls from lying (`layM` 0.3 m over its upright origin, on its tyres' edges and bar end) to the lean a stopped bike stands at on its foot, about its line on the ground. Under `standRoll` it rises nothing (`Vehicle.pickupRise`), so a ghost reads the ground from its drawn pose.
- **Held.** Until he is on it the bike takes no input and stands with its brake on (`Vehicle.update`); then it rides off from rest. A crash during it ends it (`worldCrash`).
- Proofs: `tests/unit/world-pickup.test.js` (the timeline, no jump in a 240th of a second, the bike held, the rider on the ground, the hand on the grip, the riding pose at the end, the ghost within 6 cm of the player through it); `tests/unit/world-pickup-legover.test.js` (on every bike the player can ride and each kind's file, from either side, the swing leg's thigh and shin as capsules as thick as their meshes and the boot as its own box, turned as it is drawn, stay 2 cm out of every point of the bike's drawn surface from the top of the lift to the seat; in the sit only near where the riding pose itself touches; it prints the least gap by bike); pictures: `node tools/terrain-check.mjs world-look --world tremola --gpu --script tools/pickup-look.js --out <dir>`.

## The rider's posture

The owner (2026-12-02): "make the rider lean forward when accelerating, tuck in at higher speeds and lean back/upright when braking". Drawn only: the physics reads none of it (`tests/unit/rider-posture.test.js` rides the same to the last bit with it held at none).

- **Three shares** (`Vehicle.POSTURE`), each 0 to 1, each eased by a critically damped spring (`hz`: pull 1.4, tuck 0.7, brace 1.2; the brakes slammed on from a full tuck raise the spine at most 2.4 rad/s), so nothing snaps:
  - `pull`: the felt acceleration from 1 to 6 m/s^2.
  - `tuck`: the speed from 25 m/s (90 km/h) to 41.7 m/s (150 km/h), smoothstep.
  - `brace`: the felt deceleration from 2.5 m/s^2 (past the engine's braking at road speed) to 10 m/s^2.
- **The felt acceleration** (`Vehicle.feltAccel`) is the bike's own change of speed plus the slope's pull, `g sin(climb)`, the climb read from the drawn group's pitch (at most 0.2 rad). A bike that holds its speed uphill is on the throttle; one that coasts downhill at a steady speed is braking. A coast at 160 km/h slows the bike by about 6.5 m/s^2 (the air and the engine), so the rider braces a little then: the drag is real.
- **The pose** (`Vehicle.postureOf`, `Vehicle.postureRider`). The upper body turns about the hips (the thighs' roots), so the hips stay on the seat. The pitch is `tuck x row.tuck + pull x row.pull x (1 - tuck) - brace x row.brace`; a brace takes the place of the tuck and the pull, and a full tuck with the throttle open is the tuck (deeper put the superbike's spine through its tank). The head turns back up by `row.head` of the pitch, to keep its eyes on the road. A body pitched forward takes its elbows out by `elbowsOut` (1.5) for each radian: a lowered shoulder otherwise hung its elbow into the superbike's tank, and elbows brought in for the tuck did the same and read as flapping from behind. The hands stay on the grips and the feet on the pegs (`Vehicle.holdRider` holds them where the rider without the posture holds them), and the elbows and the knees keep the way they bend in the bike's axes. The roll and the move across the seat in a bend (`Vehicle.riderLean`) are kept on top.
- **Limits.** A brace takes the spine no further back than upright (`backMost` 0): further back read as sitting back, not bracing. No share takes a shoulder further from its grip than `reachMost` (0.97) of the arm, or nearer than `reachLeast` (0.5), or past where it sits without the posture if that is already beyond: the pitch is cut back until it holds, by one bound at every share, so the cut has no step. A bike whose rider sits with near-straight arms (the procedural sport bike) thus rises little under the brakes: the arms straighten and the body cannot go further back without the hips moving.
- **The rows by riding position** (`Vehicle.postureRow`: a race crouch by the pose's style, else by the bike's kind, else the style):

| Row | Bikes | Pull | Tuck | Brace | Head |
| --- | --- | --- | --- | --- | --- |
| race | the superbikes, the pocket racer, the procedural sport bike | 0.26 | 0.45 | 0.3 | 0.5 |
| road | the naked bikes, the retros | 0.3 | 0.16 | 0.22 | 0.5 |
| adv | the adventure bikes, the sports tourer | 0.28 | 0.1 | 0.2 | 0.5 |
| commuter | the scooter | 0.12 | 0.02 | 0.12 | 0.5 |
| mx | the dirt bike | 0.22 | 0.02 | 0.2 | 0.5 |

- **Leaning off the road** (`Vehicle.BODY.land`, `leanRider`, `landPose`; the owner, 2027-01-01). On a road the body goes into the bend, by the rider's `bodyLean`. On the land every rider does the opposite: the bike is pushed down under a body that stays nearly upright, bent forward at the hips, the hips a little to the outside and the head level. It is as much of that as both arms reach. `landShare` changes over in about half a second and holds in the air. The player only: the crew rides the road, and a ghost's trace does not say what it rode on. Drawn only.
- **What it does not do.** The hips do not slide along the seat and the knees do not come in: every detailed bike's knees already meet its tank as built, and in the test a hip moved up to 5 cm along the seat put a thigh or a shin through a side panel or the seat on 9 of the 18 bikes, and the knees brought in by 0.3 on 4.
- **Where it runs.** The player: `Vehicle.drawPosture`, once a physics step (`integrate` marks it due), from the step's change of speed and the group's pitch; at rest in a crash, the fall and the pick-up, and after a reset; less as the rider stands on the pegs (`riderStandFactor`). The crew: `AIMotorcycle.drawPosture`, once a step from its own speed and its climb since the last step; a bike put somewhere outside a step, or whose speed was set (faster than `accelMost` m/s^2), is neither a pull nor a brace. A ghost: `GhostRider.drawPosture` from the trace alone (`GhostRider.motionAt`: the speed over the 200 ms before and the 200 ms after, and the pitch), on the race clock's steps. The trace keeps no new channel, so every trace, the oldest too, shows it; the ghost's shares stay within 0.2 of the player's (0.05 for the tuck) on a recorded ride.
- Proofs: `tests/unit/rider-posture.test.js`. Pictures: `node tools/terrain-check.mjs world-look --world tremola --gpu --script tools/posture-look.js --out <dir>`.

## Slides: friction, sparks and marks

`js/slidemarks.js` holds the one rule for hard and soft ground (`SlideMarks.softAt`: off every carriageway, side road, way and
paved place) and draws the marks.

- What slides is stopped by: `Vehicle.FALL.slideG` (a bike that fell by itself), `Tumble.RULE.grip` (a bike thrown by a hit) and
  `Ragdoll.TUNING.drags` (the rider, on top of the grip of each place of him). Soft ground holds `SlideMarks.SOFT_GRIP` times more
  (`Vehicle.groundHolds`, given to each body as `holds`).
- More `Ragdoll.TUNING.grip` does not stop a rider sooner at speed: it trips him and he rolls further. `drags` acts on all of him.
- A slide throws sparks on hard ground only; on soft ground it throws dirt.
- Marks are one mesh of `SlideMarks.MOST` pieces, the oldest reused. They stay until the leg ends.

## The car to drive (`js/world/drivecar.js`)

- **The brakes.** A braked tyre holds `SPEC.bite` (1.4) times along what it holds to the side, so the circle is an ellipse while the brakes are on: 100 km/h to rest in 24 m (33 on the tyres' own grip felt weak to the player), 30 m with full lock on. Braked and turned at once it holds more both ways (`keen`) and the lock takes off part of the front brakes (`yields`): about 1.2 g each way from 100 km/h.
- **The steering** (`bendFor`): a key or a stick asks for a turn, not for an angle of the wheels. At a walk that is the lock (`lockMost`), at speed a turn that pulls `turnG` to the side, and the two run into each other. The hands take `askS` to ask for it, only `letGoS` to let go: a car that turns on after the key is up is what made it weave at speed. The wheels turn at most `steerRate` rad/s, quicker against a slide, and a tyre pushes to the side only once it has rolled `rollM`.
- **The foot** (`footS`): a throttle key is all or nothing, so it takes 0.35 s to the floor.
- **Oversteer** (`power`, `free`, `lift`): with the help on, most of the lock and the throttle held for 0.2 s start to bring the tail out, to about 25 degrees at town speed, less above 80 km/h and hardly any from 120. Without the help the throttle takes up to 30 % of the rear's side grip, and a slide that is not caught becomes a spin after about 2 s. The foot off in a bend lets the tail step out a little (`lift`).
- **Drift on the throttle** (`drift`, every mode): over 8 degrees of slide with the throttle down and the hands off the wheel or nearly, the front wheels run free and follow the way the car goes, as a real car's do. The foot sets the angle: about 20 degrees at 60 %, 32 at all of it, and off it the car comes straight. The foot is read over the last 0.35 s, so a key can be fed in and out. In Track more than about half lock takes the wheels back from it.
- **What the ends clear** (`shell`, `clears`, `shove`): points at the nose, the tail and the belly meet the ground as the wheels do. Up to about 15 degrees nothing touches, to about 25 the nose scrapes up, and from 30 it stops the car and dents it (`DriveCar.nosedIn`). `tools/car-angles.mjs` measures the angles of every car model.
- **Put back** (`leaves`): in water, off the map, or hung. A road's own deck is dry (`OnFootSession.inWater`): the land's 8 m zones miss parts of a bridge, and the car was put back from the middle of it.
- **The riders' cars** (`js/world/ridercars.js`): `RiderCars.LIST` has each car's kind, colour, wheels and stars, and `CHARACTERS` `cars` who has it. They are open with the rider and are chosen in the garage after the bikes (`twistyCars`, beside the chosen bike). A ride with one chosen has the car out from the first step (`Game.takeCar`), standing in the lane. It passes the stations as a free ride does (`WorldRun.roam`), ends with the card on the line and no stop scene, and is never trusted: no board, no record, no leg opened. Trails are for the bicycle alone.
- **Numbers by kind**: `CarPhysics.SPEC` is the black coupe's, `CarPhysics.KINDS` what another kind has of its own, `CarPhysics.specOf(kind)` the whole. `drives` is the driven axle: 0 is the front one, and then the throttle brings no tail out. What a row leaves out of the stiff things goes by its weight. To add a car: a row in `KINDS`, one in `LIST`, its id in `CHARACTERS`, a picture (`node tools/garage-pictures.mjs --out assets/garage --only <rider>-<car>`), and a run of `tests/unit/drivecar.test.js` with its figures.
- **Wheels of its own**: `tools/blender/car_wheels.py` makes `assets/cars/wheels/<name>.glb` (`wheel`, `wheel_far`, `caliper`). `CarModels` puts them in the place of the model's (`car.ownWheels`); the calipers steer with the hub and do not turn.
- **The test track** (`js/world/testtrack.js`): `?world=airolo-lookout&debug&track`. A flat pad 600 m over the leg with rings, cones, a wet patch and banks of 10 to 50 degrees, the slide drawn over 8 s, and sliders for the numbers of `SPEC`. They are kept on the machine (`twistyCarTune`, with the kind for another car) and hold on the track alone; "Copy the numbers" gives the changed ones as JSON.
- **Doughnut** (`loop`): full lock and full throttle held for a second in first gear under 7.5 m/s. Nothing catches the tail; about 13 km/h, 70 degrees of slide, a circle of 3 m. Letting go ends it.
- **Caught** (`caught`, in every mode): steered against over 10 degrees at the rear axle, the front wheels go where the tail comes in at 1.5 times its angle each second. No moment on the car does it, only the front tyres, and what they cannot hold is a spin. Measured at the rear axle and not at the middle, and not from 4 degrees: a hard bend has that much, and the way into the next bend was taken for a catch.
- **The handbrake** opens the clutch: with the engine on the wheels it did nothing in some gears.
- **Off its wheels** (`js/world/cartumble.js`, `CarPhysics.over`): tipped over 31 degrees from the ground, or in the air and turning, the car is a free body on 18 points with a whole rotation. On its wheels again and calm, the springs take it back. A hit on a wall or a vehicle at over 13 m/s lifts and turns it (`DriveCar.upset`), sooner from the side. Lying still for 1.5 s it is put back on the road.
- **Without the help** (`free`, when the rider mode's `assist` is `off`: Track): no opposite lock by itself, no stability control, and much more wheelspin (`spins`). The front wheels go only where the hands turn them.
- `CarPhysics.envelope(turn, pull)`: one grip circle for each tyre. The angle of what is asked (`atan2` of pulling or braking against turning) shares the grip between the two, so a car can brake hard in a bend and gives up only a part of its turning for it.
- With the help on the front wheels follow the way the front axle goes plus the slip the turn needs, so they never go far past the peak (understeer) and counter-steer by themselves in a slide. They take up by a little slip what the car turns more or less than asked (`holds`).
- `slideFor(v, lock)`: how far the tail may go before the stability control acts. Wide at walking pace with full lock and full throttle, 3 to 4 degrees over 90 km/h. Under it, the engine breaks the rear loose in first gear, less in second.
- `gripAt`: the tarmac is read from the drawn width of the road, since the land's zones are squares of 8 m and called parts of it a verge.

## Bicycles (`js/pedals.js`)

A row of `BIKE_MODELS` with `pedal` is a bicycle: `vehicle.pedals` is then a `Pedals`, and it is the only thing that knows it.
`Pedals.KINDS` holds the numbers. Steve's trail bicycle (`bike21_trail`) is the one in the game.

**Squat and hop** (`Pedals.spring`, `Vehicle.hop`, `KINDS.trail.hop`). Shift held squats the rider into the seat, all the way in 0.45 s. Letting go jumps the bicycle 1.8 to 4.2 m/s up by how far down he was: 0.17 to 0.9 m. Let go up to 0.14 s after a lip still counts, and adds to the throw. The button that lifts the front on a phone or a controller is the squat on this bicycle; Space lifts the front. The body is `Vehicle.BODY.squat`.

**Whip** (`Pedals.whips`, `Vehicle.drawWhip`, `KINDS.trail.whip`). Steered in the air, the rear is flicked out up to 68 degrees and the bicycle laid over, the front wheel still pointing the way it flies. It comes back by itself from 0.24 s before the wheels touch, so it costs no landing; a short skip has none. It is drawn only: the flight, the heading and the camera are as without it. It is for a real jump: a flight of `airS` 0.75 s in all with its top `highM` 1 m off the ground, and `moreS` longer for the whole of it. A hop (0.9 m at most), the rollers, tables and planks give none; the kickers and the high drops do.

**The rut of a trail's corner** (`TrailWorks.draws`, `dugAt`, `RULE.draw`, `RULE.dug`, js/world/trail.js). On a mountain bike trail the tyres are held only in a corner, and only where a rut is drawn in the earth: bends under 32 m of radius that turn 20 degrees or more, easing in and out over 5 m; on an earth berm the rut runs up on the bank. None on a straight, on timber, on a jump, in the air, while crossing at over 50 degrees, or on a road leg. Up to 0.8 of the steering, toward the line ahead, whole within 1.3 m of it and none past 2.8 m (farther out and stronger on a bank); steering against it takes half of it away. `dugAt` feeds the picture too (`roadKind` under -2 in RoadSurface, the shades of `berm`), so what does not show does not help. On the Oberalp trail 1.0 of 6.3 km is rutted.

**Skids** (`Pedals.skids`, `KINDS.trail.skid`). Pedalling never steps the rear out: the power slide of the off-road motorbikes is not this bicycle's. A brake past 0.3 locks the rear wheel, all of it at 0.8. The rear swings by the steering up to 42 degrees on the land, 24 on a hard road, the bicycle comes round after it, and as the brake is let go it goes on the way it points. A locked wheel keeps 40 % of the brake on the land. It draws a line on any ground, throws dirt on the land and a thin smoke on tarmac.

- **Drive.** A push from rest that turns into a power (`wattsPerKg`) and fades to nothing at `spunOutMs`. About 60 km/h on the
  flat: faster than a real rider, so that the group and the clock still make sense. No engine, no gearbox; a freewheel clicks.
- **Off the road.** `world.landHold` marks it. On the land no lean at a walking pace, no speed on grass and no slope under
  68 degrees ends the ride. A landing may be `landing` times as hard as another bike's, and `level` brings the bike level with
  the ground below while it is in the air. Walls, houses, trees, rails, water and drops stay as hard as for every bike.
- **Free riding.** `pedals.roams`: a cut across the land to a later part of the road is accepted. The ride goes on from there
  and its time is not kept (`Game.shortCut`), as with a put-back past closed works.
- **Open from the start.** `free` in the row: `TourSystem.openBikes` counts it apart, so it opens no other bike and holds none back.
- **The body** is the road cyclist's (`js/world/cyclists.js`), skinned over the hidden parts of the motorbike rider. Whatever moves
  those parts (walk, fall, mount, scene) moves it. Its head is level at rotation 0. `vehicle.figure` says that it is on.
- `tests/unit/pedals.test.js` holds these rules.

### Where it may go on a road leg

`Game.roaming` (the trail bicycle on a world leg, on two wheels) turns off the cut rule, the off-route rule and the wrong-way rule. `WorldRun.roam` passes the timing lines a way across the land left out where it meets the road again; only the finish has to be reached, on the road and within 4 m of its height.

- The camera stays behind the bicycle's own heading (`worldCameraInput`: `track`, never `atRide`).
- After a crash `roamPose` puts the rider back on their own line, 12 m further back for each crash in a row.
- The only edge is that of the detailed land (`SideRide.edge`): it slows the bicycle and then holds it. Nobody is put back.
- `Vehicle.freeGround`: the bicycle rides the drawn ground wherever it is (`freeZone`), flies off an edge, slides down what is too steep to hold, and meets a step of 0.9 m or more as a wall (`meetFace`: it stops under 6 m/s, and crashes faster).
- The server judges a time of this bicycle by `roamRule` (`functions/lib/boards.js`): no line has a least time, and the whole ride takes at least the straight distance from start to finish at 1.2 times its top speed.
