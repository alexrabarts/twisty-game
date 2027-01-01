# The group ride

In a world the crew rides as a group: `CrewGroup` in `js/traffic.js`. A leg has no group; its crew ride by the legs' own rules.

- **The rules** are one table, `Traffic.GROUP` (`GROUP` in `js/traffic.js`). Every distance, time and chance is there.
- **Each rider's own numbers** are its `group` entry in `CHARACTERS` (`js/vehicle.js`). A character without one rides `GROUP.rider`.
- **The rules read `place` and the numbers, never a name.** `tests/unit/world-group.test.js` fails if a character's name is in the rules' source.
- **The pace by road kind** is the crew's pace as before: the traits by `WorldRoute.kindAt` (`world.md`, "The crew's pace"). The group sets a share of that pace (`ride.factor`) and the least speed of a pass (`ride.floorMs`). The following rule ("Contact") still keeps each rider off the back of what is ahead.
- **The group's pace** is `GROUP.pace` (1.9; 1.6 before 2026-11-26). A rider of the group rides that share of its traits' pace (`AIMotorcycle.takePace`; a world's crew rides at 0.4 of the legs' pace, `trafficSpeedScale`, so this share is what sets its speed on the straights). It takes its bends and gathers speed at the square of it, held at `GROUP.gripMost` (2.45, so `LANE_DRIVE.bike` lateral 4 m/s^2 becomes 9.8, 1 g; 0.9 g before). It brakes hard at `GROUP.brakeMs` (7.5 m/s^2; 6 for every other bike), which the following rule reads for it as the vehicle ahead, and plans its braking at `GROUP.planMost` (7.35 m/s^2), under its hard braking: a plan harder than the hard braking asks for room the rider cannot stop in. `least` and `most` are shares of this pace, so `most` stays the limit. A leg's crew does not read it. The owner asked for a faster group (2026-11-26): a lone rider at 0.9, 1 and 1.2 g rode the Tremola at the same moving speed (19.3 to 19.8 m/s), so the bends did not bind and the pace share did; at 1.9 and 1 g the group rides about 10 % quicker moving ("Pulling over to wait" has the numbers).

A rider takes its bends at its share of its pace (`factor`) to the power `GROUP.bendPower` (0.5; 2 before 2026-11-25, then 1), so a rider that follows at 0.85 of its pace takes its bends at 0.92 of its grip. The 1 g cap (`gripMost`) still holds every bend.

## Past the cars

Behind a car going its way the group does not wait as it does behind one of its own (`GROUP.pass.car`). Every rider wants by, soon, up to 8 m/s faster than the car, on any road that bends no more than `curveMax` 0.02 (never in a hairpin).

- **A row of cars is one pass** (`ride.pass.row`). Cars with less room between them than a rider needs to come back in (`roomM`, 14 m) are passed together, up to the one in front. Before, a rider behind two cars 12 m apart never found room and sat there for the rest of the leg.
- **The riders go by in file.** One behind a rider already out beside the cars starts once that one is `fileM` (9 m) ahead and clear across, holds to its pace, and never closes on it.
- **What keeps it safe is as for any pass** (`CrewGroup.clearRoad`): straight enough for the whole pass, no roadworks, nothing coming within what the pass takes, and a car that has gone by is left `goneM` (30 m) behind first. A pass given up swings back only behind the last car of the row.

## A rider's numbers

| Field | What it is |
| --- | --- |
| `gapS` | The time gap the rider keeps to whoever is next ahead of it (at its own speed, 8 m at least). |
| `gapSpread` | How far the gap wanders: a new gap every 9 s, from this share below `gapS` to twice it above. |
| `least`, `most` | The shares of its own pace it eases to and rises to. `most` is its limit: no rule takes it past this. |
| `wander` | The noise on its pace: a new share within this every 9 s. |
| `spurt` | `{perKm, seconds, gain, country, mountain, hairpin}`: the chance a kilometre of a spell `gain` faster for `seconds`. The chance is weighted by the kind of road. |
| `passPerS` | The chance a second of safe road that it passes one whose place is behind its own. |
| `stop` | `{chance, waitS}`: the chance it pulls in at a stopping place it comes to, and how long it waits (a range). |

| Place | Traits (country mountain hairpins daring) | gapS | spread | least | most | wander | spurt (perKm, s, gain; country/mountain/hairpin) | passPerS | stop |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 5 5 4 3 | 1.6 | 0.4 | 0.85 | 1.2 | 0.04 | none | 0.5 | none |
| 2 | 2 4 3 2 | 2 | 0.4 | 0.85 | 1.2 | 0.05 | 0.5, 15, 1.12; 0/1/0.3 | 0.35 | none |
| 3 | 3 3 3 3 | 1.8 | 0.4 | 0.85 | 1.15 | 0.05 | 0.15, 8, 1.08; 1/1/1 | 0.25 | none |
| 4 | 2 4 5 5 | 1.4 | 0.5 | 0.85 | 1.25 | 0.06 | 0.6, 20, 1.18; 0.1/1/1 | 0.45 | none |
| 5 | 2 2 2 1 | 4.5 | 0.6 | 0.8 | 1.2 | 0.06 | 0.25, 25, 1.15; 1/1/1 | 0.1 | 0.03, 8 to 20 s |
| 6 | 1 1 1 1 | 3 | 0.5 | 0.85 | 1.15 | 0.04 | none | 0.05 | 0.12, 10 to 25 s |

How the numbers follow from the places and the traits:

- The pace on each kind of road comes from the traits: place 1 is quickest on open and mountain road, place 4 round hairpins.
- The nearer the front a rider's place, the higher its `passPerS`.
- Place 5 keeps the longest gap (4.5 s) and the widest spread of it.
- Spells: places 2, 4 and 5. Place 2's are on mountain road, place 4's on mountain road and hairpins, place 5's anywhere. Place 3 has short, rare ones. Places 1 and 6 have none.
- Stops at places: places 5 and 6 only. Place 6 (the lowest traits) stops most and longest. The owner decided (2026-11-25) that place 6 stopped too often and too long (at 0.3 of the places, 25 to 70 s): now 0.12 and 10 to 25 s.

## The rules

All with `GROUP` numbers.

1. **The line.** The line is the riders on the road and the player, front first. A rider keeps its gap to whoever is next ahead of it: each share its gap is off moves its pace by `line.gain` of that share, between its `least` and its `most`, eased in over 2.5 s. It counts the player only once the player is in front: 4 m past the rider's front, or ahead on its lane line. A player alongside or coming past is not followed, so a rider neither races nor brakes for it. A rider that would pass the one ahead closes up to 8 m first. A rider more than 300 m behind the next rider ahead rides at its `most` until it is within 300 m. A rider with nobody within 300 m ahead leads. It waits for the back: as the last on the road drops from 250 m to 600 m behind it, it eases to 0.8 of its pace, and on to 0.65 as it drops on to 900 m (`farM`, `farShare`), so the front pulls over far less ("Pulling over to wait"). The gaps (by speed: tight in hairpins, open on straights), the noise and the spells make the line spread out and bunch up.
2. **The player's pace pulls.** The player is in the line, so the rider behind it keeps its gap to the player. A faster player takes it up to its `most`, and no further. A slow one takes it down to its `least`. Each rider behind does the same to the one ahead of it.
3. **A player who stands or stops.**
   - The player *stands* when it crashed or is slower than 1 m/s. It does not stand in a queue: a vehicle standing within 30 m ahead of it, or a roadworks site within 150 m ahead.
   - The riders up to 400 m behind a standing player stop with it, on their lane, 7 m apart. A rider already nearer stands where it is. One that cannot stop braking at 5 m/s^2 rides on.
   - **A player who fell** (`GROUP.help`, `CrewGroup.help`; the owner, 2026-12-29: "if you crash, have the group pull up ahead of you, not behind"). Every rider from 400 m behind the player to 120 m ahead stops at the edge of the carriageway ahead of it, the nearest 18 m on and 6 m apart, in the order they are in. One from behind goes round what lies on the road at 7 m/s: in its lane, at its edge, or over the middle when no oncoming car is within 130 m; with no way by it holds behind. When the player is put back on the road (`Traffic.clearRiders`, under the dip to black) `gather()` stands them all in their places. They leave once the player has ridden 12 m past them, the furthest first. Near a roadworks site (90 m) and at the end of the ride the rules below hold instead.
   - The player has *stopped* once it crashed or stood for 3 s. The riders ahead of it that are far ahead of it ("Pulling over to wait"; the others ride on at a crawl until they are) go to the next stopping place (`env.places`) on their own side, within 1500 m past the room they need to stop. A rider takes the place a rider ahead of it waits in, when that is in reach. Each takes the next slot (`WorldPlaces.stopAt`: off the carriageway, 2.6 m apart).
   - Where there is no place in reach, a rider does not wait: it rides on (at a crawl ahead of a stopped player) and looks again each second until a place comes in reach. (Before 2026-11-27 it waited on the roadside, 0.5 m in from the carriageway's edge, on the first straight: in its lane on the open road, which the owner ruled out.)
   - A rider moves off its lane into the place over the last 25 m or more (longer at speed: "Sideways moves"), eased by distance (a smootherstep), so its heading has no step. In a place it stands on the place's ground.
   - The player rides again once it is faster than 3 m/s.
   - The riders that wait pull out once the player is 12 m past their place. They also need: the riders in front of them in the place have gone, every vehicle behind is further off than 20 m plus 4 s of its speed, and nobody is within 12 m ahead. So they fall in behind the player.
   - A rider more than 700 m ahead of the last rider of the line waits the same way for it once it is also far ahead of it ("Pulling over to wait"), for 240 s at most, when the player is not behind that rider (then the next rule holds). It pulls out ahead of the first rider whose place is behind its own once that is within 300 m, so the line keeps its order.
   - **Too far ahead of the player** (`GROUP.ahead`). A rider more than 350 m (`aheadM`) up the road from a riding player rides no faster than the player; once it is also far ahead of it ("Pulling over to wait") it pulls in at the next stopping place on its own side within 600 m (`reachM`, past the room it needs to stop), in the next free slot, and waits there. It pulls out once the player is 12 m past it (or after 300 s, `maxS`, if the player never comes), with the same clear road as above, so it falls in behind the player and later passes back toward its place (rule 4). Where no place is in reach it does not wait on the carriageway: it rides no faster than the player (`ride.easing`) and looks again each second, until it is back within 350 m or a place comes in reach. "The player's pace" here is the player's speed eased over 15 s (`paceS`), never under 4 m/s (`leastMs`): held to the player's speed of the moment, a rider 350 m up the road stood in its lane while the player stood at a roadworks light, and crawled while the player came back up to speed or slowed for a hairpin ("Where a rider stops"). 350 m: at the group's pace (about 14 m/s moving on the Tremola slice) it is 25 s of road, two to three legs of a hairpin flight, about as far as the player sees a rider on most of the slice; the leader already eases to 0.8 of its pace as the back drops from 250 m to 600 m behind it (rule 1), so a rider at 350 m is one that got away.
4. **Passes back toward their places.** A rider passes the vehicle next ahead of it (a rider or the player) only when all of these hold:
   - its own place is ahead of that one's (the player's place is its character's `place`);
   - it can ride 2 m/s faster than it within its `most`;
   - the vehicle ahead of that one is 25 m or more further on;
   - no other pass is within 120 m;
   - the road is safe for the whole pass (rule 5).
   Then it passes with its `passPerS` chance a second. It swings 2.2 m toward the centre line over 16 m, holds there until it is 5 m past the other's front, and swings back over 16 m. The other eases to 0.9 of its pace. A rider that sees one close behind it that would pass it, at the start of a 100 m straight, also eases for 8 s to let it by. A pass that runs 60 m past its plan drops back behind the other before it swings in. One that meets an unsafe road while still behind swings back in.
5. **A pass is only where it is safe.** Every bend along the whole pass is gentler than 0.012 per metre, with no hairpin (`kindAt` hairpin share 0.02 or less), checked every 5 m. No roadworks single lane is in it or within 60 m past it, and the rider is not in a single lane. Nothing comes the other way within the pass, plus what such a vehicle covers at 12 m/s meanwhile, plus 60 m. The player is passed only at 4 m/s or more and on its lane line.
6. **The slowest rider stops now and then.** As it comes to each stopping place on its side, a rider with `stop` draws once. On a hit it pulls in, waits its `waitS`, and pulls out when the road behind it is clear. It catches up because the leader waits for the back (rule 1) and, when it is far behind, the riders ahead wait for it (rule 3).
7. **The crew still obey the roadworks.** The lights and queues are as before (`Traffic.holdForRoadworks`). A rider off the road is in no queue. A rider going into or standing in a place follows only those beside the road with it, and nothing on the road follows it. A rider pulling out follows what is on the road ahead.
8. **Crew riders still do not fall**, and contact is as before (`world.md`, "Contact"). A rider waiting in a place is solid. `Traffic.clearRiders` (a restart in place) leaves a rider in a place where it is. A rider it moves rides on its lane, in no pass or wait.

## Pulling over to wait

A rider pulls over into a stopping place to wait only when it is far ahead of the one it waits for (`GROUP.far`, the owner's rule of 2026-11-26): 75 s or more ahead of it (`farS`: the gap over that one's speed, 15 m/s at the least, `paceMs`, so 1125 m or more) and out of its sight. Out of sight: the land of `far.bin` (the world's 100 m grid, `WorldData.farHeight`) stands 1 m or more over the line between their eyes, 1.3 m up, looked at every 20 m, or they are 1500 m or more apart (`sightM`). The far land is the same in a test and in the browser, so the rule rides the same everywhere. Nearer, the rider eases instead of stopping:

- **Ahead of a stopped player** (rule 3; also one gone down a side road) it rides on at its pace for 10 s (`graceS`: a crash's pick-up and its dip to black take about 5 s), then slows at 1 m/s^2 (`easeMs2`) to 8 m/s (`creepMs`), until it is far.
- **Ahead of a riding player** by more than 350 m (`GROUP.ahead`) it rides no faster than the player's pace (its speed eased over 15 s, 4 m/s at the least), so it does not get far unless the player stops.
- **Ahead of the last rider of the line** by more than 700 m (`wait.regroupM`) the leader's wait for the back (rule 1) eases it.

The rule covers every wait for others: for a stopped player, for a player too far behind, for the back of the line. The slowest rider's own stops (rule 6), the holds behind a standing player (a queue on the lane, not a pull-over), the roadworks lights and the stops at a leg's end are as before.

75 s, chosen by measure (no player, seeds 3, 7 and 11): at 60 s the Gotthard leg had up to 21 pull-overs in a ride (seed 11) and its mean speed with the stops fell under the old one (12.48 m/s); 75 s with the leader's ease on to 0.65 at 900 m gave 2 to 7. Before and after (the old rules at seed 11, then 3 and 7), the crew with place 6 in it and no player:

| | Tremola before | Tremola after | Gotthard before | Gotthard after |
| --- | --- | --- | --- | --- |
| Pull-overs to wait in a ride | 9, 3, 3 | 4, 0, 0 | 13, 10, 13 | 7, 3, 2 |
| Their gap | 700 to 1282 m, 47 to 85 s | 1126 to 1142 m, 75 to 76 s | 700 to 1755 m, 47 to 87 s | 1133 to 1571 m, 76 to 105 s |
| Moving speed (m/s) | 18.46, 18.83, 18.86 | 20.14, 20.77, 20.71 | 22.06, 22.35, 22.45 | 24.27, 25.38, 25.40 |
| Mean speed with the stops (m/s) | 12.53, 14.45, 14.51 | 14.58, 14.56, 14.52 | 14.06, 14.12, 13.54 | 14.86, 16.55, 16.52 |
| Stopped share | 0.32, 0.23, 0.23 | 0.27, 0.30, 0.30 | 0.36, 0.37, 0.40 | 0.39, 0.35, 0.35 |

(The pull-overs counted are waits for others; the slowest rider's own stops are not in them. The Tremola's mean speed is set by its roadworks lights: a quicker group comes sooner to the same red light.) With a slow player (12 m/s) the riders ahead now ease to its pace and pull over no more (before: Tremola 18 pull-overs at 350 to 390 m, 23 to 26 s; Gotthard 40 at 350 to 443 m; after: 0). With a player who stands for 180 s (before: Tremola 8 pull-overs at 104 to 403 m, Gotthard 32 at 200 to 404 m) they pull over at 1126 to 1133 m, 75 s, five on each leg.

Two riders going to one place take its free slots in the order they come to it, front first (`CrewGroup.reslot`): one that booked after another but was ahead of it on the road took the slot behind it, and each waited for the other to move (a ride of the measure stood for good).

## Sideways moves

Every sideways move of a rider is a smooth ease within `GROUP.move`: no step in its lateral speed, a cap on its lateral speed and acceleration, and so a longer move at speed.

- **A pass** swings 2.2 m out and back within 1.6 m/s and 1.5 m/s^2 across (`move.pass`): about 2.9 s, so at 20 m/s about 58 m each way (16 m before, at up to 7 m/s and 50 to 120 m/s^2 across). `clearRoad` and the pass's plan take the longer swing. The passer closes on the other only once it is out beside it, 0.4 m clear across (`pass.acrossM`); until then it follows it. Closing before it was out ran a slow swing into the other's back.
- **Into and out of a stopping place** within 1.2 m/s and 1 m/s^2 (`move.place`); a rider moves out of a place at 8 m/s at the most.
- **The drift** (`move.drift`, "Road position") never moves toward a player alongside it (within 3 m along, `road.besideM`), and stops such a move at 2 m/s^2 (`road.stopMs2`); otherwise it moves toward its target at 0.3 m/s at the most, gathering and losing that speed at 0.15 m/s^2, slower at a crawl. It looks ahead 5 s (40 m at the least) for a hairpin or a single lane, so it is in by then.
- A move begun while another runs (a pass given up, a spot moved) keeps the lateral speed it had: the ease carries it (a quintic, 0 at both ends with its change).

Worst lateral speed and acceleration in the probes (Tremola and Gotthard; no player, a slow player, a player who stands), before and after: a pass 10.1 m/s and 72.8 m/s^2, then 1.86 m/s and 2.7 m/s^2 (99 % under 2.3); into and out of a place 4.0 m/s and 35.9 m/s^2, then 2.4 m/s and 3.0 m/s^2 (99 % under 1.2); the drift 0.28 m/s and 2.3 m/s^2, then 0.30 m/s and 0.17 m/s^2 (2 m/s^2 only where it stops a move toward a player alongside). The worst heading a move gives is 18 degrees before, 11 after, at a crawl. `world-group.test.js` holds the caps over two whole rides of the crew.

## Mood

Each rider has a mood (`GROUP.mood`): a slow random walk in -1 to 1 from its own seeded stream. Each second it is pulled back toward 0 over `tauS` (180 s) and moved by a draw within `kick` (0.09), so it takes minutes to cross its range. The rider's daring trait (1 to 5) bounds what the mood does:

- **Pace.** The mood moves the rider's share of its pace by up to 0.05 + 0.02 x daring of it (0.07 to 0.15). Its `least` and `most` still bound the share.
- **Place in the group.** The rider's rank is its `place` less 1.2 + 0.5 x daring places times its mood (up to 1.7 to 3.7 places). A rider passes the rider ahead (rule 4) and closes up to pass when its rank is ahead of that one's, and lets one by when its rank is behind. The player is passed by place only, so the player keeps its own place in the group. So a rider in a good mood pushes to the front and one in a bad mood hangs back. The order of the group changes over a ride, by the passing rules only.
- **Gap.** The mood moves the rider's time gap by up to 35 %: closer in a good mood, further back in a bad one. Close behind another, in its stagger, the rider rides nearly beside it.

## Road position

No rider rides the lane line itself (`GROUP.road`). Each rider has a drift across its lane (+ toward the centre line), which follows a target:

- **Alone**, its own wander: within 0.35 m of its own bias (up to 0.25 m), a new one every 20 s on the mean.
- **Within 45 m behind another bike on its lane** (a rider or the player), a stagger: 0.8 m to one side of that bike's line. Its side swaps every 20 to 60 s. When its side has no room, it takes the other.
- The target is held within 0.3 m toward the edge and 0.9 m toward the centre (0.4 m in a hairpin and before one). It is 0 in a single lane and before one, while it passes, and while it stands behind a stopped player. A rider being passed moves 0.3 m toward the edge.
- The drift moves to the target within `GROUP.move.drift` ("Sideways moves"). A bike that stands does not move across.
- Into a stopping place and out of it the drift fades as the rider moves across to its spot.
- The following rule reads the drift: the player is ahead of a rider on its lane when the player is within 0.95 m of the rider's own line (`AIMotorcycle.sideOf`).

## A spot in a stopping place

A rider that waits in a place stands on a spot of its own around its slot (`CrewGroup.spot`, `GROUP.spot`): moved forward by up to 0.7 m and by up to 0.6 m across, or beside the rider of the slot ahead of it, 1.2 m across from it, when that one stands square (half the time). Half the riders stand within 0.12 rad (7 degrees) of square to the road; the other half are turned by 0.12 to 0.5 rad (29 degrees), nose in or out. Each spot is drawn up to 8 times. It is kept only when it is inside the place (0.3 m clear of the carriageway's edge and of the place's outer edge, clear of the ends) its box, 0.35 m larger, is clear of every other rider's spot in the place, and it is beside each of them (1.15 m or more across) or behind it (2.45 m or more along), and the same to the next slot's plain spot. So no rider rides through another to its spot or queues short of it, and the next rider can always take its plain slot. Else the rider takes the plain slot. The bike turns onto its spot as it moves across into it. Two riders whose spots are side by side do not queue behind each other in the place.

## A player on a side road

A player who takes a side road (`Traffic.playerLeftS`) has stopped for the group: every rider rides on, at a crawl after 10 s, and pulls over only once it is far ahead of where the player left the ride. `world.md`, "Side roads in a timed ride", has the rest.

## Randomness and the seed

Each rider has its own stream (mulberry32), seeded from the world's `groupSeed` when set. Otherwise the seed comes from the riders' own pace draws, so the group adds no draw from `Math.random`. The draws are the noise every 9 s and, once a second, a spell, a pass and a stop at a place. The same seed rides the same ride (`tests/unit/world-group.test.js`). The per-frame work allocates nothing; the group's line and its entries are built once and reused.

## Where a rider stops

A rider of the group stops only in a stopping place (or going into its booked slot), at a roadworks light, in a queue behind a vehicle that stands (the player too: rule 3's hold), or at the stage's end. Never in its lane on the open road (the owner, 2026-11-27, Tremola km 4.0: two riders up the road stood and crawled in their lane on a straight while the player rode at 25 mph). There is no give-way at a junction yet.

The cause was the too-far-ahead rule (rule 3, `GROUP.ahead`): a rider more than 350 m up the road from the player rode no faster than the player's speed of the moment. When the player stood at a roadworks light (the group does not count a player in a queue as standing, so nobody pulls over for it), every such rider stood in its lane 350 to 420 m up the road; when the player came up to speed, they crawled. It was not the player's fall at a stop. Every stop the test below found before the fix was this one: 31 on 8 stages (11 on gotthard-north, 8 on goeschenen-susten, 4 on the Tremola, among them s 4 177, the owner's km 4; the run lost its host before the last two stages), each a rider of place 1, 2 or 3 in `state 'ride'` and `easing`, at 0 m/s, the player 365 to 510 m behind it. None was a fall: a rider of the group is an `AIMotorcycle` on its lane line, not a `Vehicle`, and does not fall (rule 8); the player's fall at a stop (fixed in 3bdd7a3) only made the player stand, which the riders ahead then matched. Now the rider holds the player's speed eased over 15 s and never under 4 m/s, so a player who stands for long is one it gets far from (75 s, "Pulling over to wait"), and it pulls in at a place.

With that fixed, one more kind showed on lookout-andermatt: two riders far ahead of the player who stood 20 s found no place within 1500 m and waited on the roadside, in their lane. A rider now never waits where no place is in reach (rule 3): it rides on and looks again each second (`events.noPlace` counts the looks). After both: no stop in the open road on any of the 10 stages.

`tests/unit/world-group-stops.test.js` rides the whole crew over every stage with a player at 11 m/s who stands 20 s a third of the way along, and fails on a rider under 2 m/s for more than 2 s anywhere else (its `KNOWN` may only shrink).

## Moving off

The group moves off one by one, never all at once like a train (the owner, 2026-11-27; `GROUP.moveOff`). A rider that has stood (under 0.3 m/s for 0.5 s, or from its first step) starts only once the bike in front of it in its queue has moved off, ridden the rider's own gap from where it stood and had the rider's own delay since it moved, whichever is later. The bike in front is the nearest rider on the road or the player within 30 m ahead (`queueM`); in a stopping place it is the last rider to leave that place (`CrewGroup.waiting`, after its slot order and the clear road behind). A rider also stays standing behind a rider in front that still stands, so none starts before the one in front. Nothing waits for a player behind it, and a player who stands holds the riders behind it by the group's hold (rule 3), not by this rule.

Out of a stop's car park the player goes first: no rider moves until the player has moved `startM` (0.5 m) and is past it, or `leadMostS` has gone by since (`CrewGroup.watchStart`; `playerLead` is null while the player is off the ride, so the rule above cannot see it there).

Each rider's numbers come from its traits, with no draw from its stream: the delay from its daring (daring 5, eager, 0.5 s; daring 1, careful, 1.2 s), the gap from its time gap `gapS` (1.4 s, the closest, 3 m; 4.5 s, the one that keeps its distance, 6 m), each moved by up to 15 % by its place (`ride.goDelayS`, `ride.goGapM`). The queue is by ride distance, front first: a start from a car park's bays is in the order of the bays' distance along the ride (two riders at the same distance move off together). It holds at every move-off: a leg's start, a roadworks light, after a hold behind the player, out of a place. There is no give-way at a junction yet.

The band asked for (0.8 to 2 s, 4 to 8 m) cost the group its passes: over five seeds of the Tremola with no player (3, 7, 11, 19, 23), 28 passes in the ten rides against 37 without the move-off, and two seeds that rode the whole stage from place order with no pass and no change of order (1 and 2 before). The riders leave a light spaced out, so fewer are close enough behind another at the start of a straight to pass it. At 0.5 to 1.2 s and 3 to 6 m: 34 passes, and no seed without one that had one before. `world-group.test.js` reads the line's order over those five seeds on the mean.

`tests/unit/world-group-moveoff.test.js`: from standing close behind each other, behind a player who stands then rides on, and out of a stopping place, the start times in queue order rise strictly, each no sooner than the rider's delay after the one in front moved and its gap, and (on the road) no later than 1.5 s after both.

## Drawn between steps

The game steps the ride at 60 a second and draws at the display's rate: a frame holds 0, 1 or 2 steps. It draws the player's bike between its last two steps (`Vehicle.applyRenderInterpolation`), so it lags its last step by a share of a step that changes every frame. Each rider and car was drawn at its last step, so against the drawn player a rider alongside jumped back and forth by up to its speed over 60 (0.18 m at 11 m/s) every few frames: the owner's "jumpy" riders alongside (2026-11-27). Now traffic is drawn the same way (`Traffic.drawn(alpha)` after the steps, `Traffic.stepped()` before them and at the start of each `Traffic.update`): every rule and contact reads the steps' poses, and only the drawn frame is between them. A model moved since its step (a restart in place, a new model) or that moved more than 5 m in a step (`Traffic.DRAW_SNAP_M`) is drawn where it is.

`tests/unit/world-group-smooth.test.js` rides the crew past a player at 11 and 15 m/s drawn at 60 Hz (frames that wander by 3 ms), 120 Hz and 144 Hz, and fails where the player rides steady and a rider within 6 m along of it (along the drawn player's heading, read over a step at least) changes the sign of its speed against the drawn player more than twice a second or accelerates against it at more than 12 m/s^2. `SMOOTH_OFF=1` measures the drawing before: 11 to 23 sign changes a second and 1 243 to 1 761 m/s^2 at the worst; after, none and 8.7 to 11.5 m/s^2 (a rider braking or gathering speed beside the player). The riders' own place-keeping does not hunt: read at 60 Hz with the drawing between steps, which is the steps' own motion, a rider beside a steady player did not change the sign of its speed against it once.

## The riders as real bikes

The owner asked (2026-11-30) whether each rider of the group can be a real `Vehicle` stepped at the fixed 1/60 step, under a pilot that follows what the group's rules ask, so the physics gives each rider its pose (pitch on the ground under both tyres, lean, suspension, wheel spin, a foot down). The rules would still decide what a rider does: its speed, its offset from its lane line, stop and go.

The pilot is `LanePilot` (`js/world/lanepilot.js`), one for the group and for the leg's start and end scenes. It follows any smooth path: an object with `at(t, out)` (x, z, heading, curvature and metres per unit of t). `LanePilot.lane(route, direction)` is a world's lane line either way and `LanePilot.polyline(points)` a path through points. `drive(vehicle, { speed, offset, stopAt }, out)` gives the steer, throttle and brake for `Vehicle.update`. The curvature asked for is the path's own 0.1 s ahead, less the offset over 3.5 m (or 0.55 s of the speed) squared and twice the heading error over that distance. The steer holds the lean of that curvature. At walking pace the handlebar turns the bike (`Vehicle.lowSpeedShare`), so the steer there is the handlebar angle of the turn the lean does not give, trimmed by the turn the bike made in the last step. A bike under the pilot rides with no hairpin assist: the assist's line capture steers toward the road's own line, against the pilot's.

`tools/group-physics-bench.mjs` rides N bikes on a stage, each with its own pace: the bends at the group's 9.8 m/s^2 but under 0.8 of the bike's own lean limit, braked for at 0.8 of its own least brake, and a lane line tighter than 1.3 times `radiusFloor` at 0.65 of `turnBlendSpeed` (the inside lane of a Tremola hairpin is 3.3 m in radius, under the 5 m the bike turns on its lean). `--page-script <file>` writes the same ride for `world-look` (`--phone` there is world-quality's phone: 390 x 844 at 3, the CPU slowed 4 times). The Tremola, 2026-12-01, the mini:

| N | node, ms a step | page desk | page phone | % of 16.7 ms (phone) | most off the line in a hairpin | falls |
|---|---|---|---|---|---|---|
| 3 | 0.08 | 0.05 | 0.21 | 1.3 | 0.44 m | 0 |
| 6 | 0.17 | 0.10 | 0.42 | 2.5 | 0.44 m | 0 |
| 10 | 0.29 | 0.17 | 0.69 | 4.1 | 0.44 m | 0 |

Node rides the whole stage (13.1 km, 36 hairpins); the page its first 3 km (5 hairpins, 0.38 m at most). About 0.03 ms (node), 0.018 ms (desk) and 0.07 ms (phone) a bike a step, the same at every N. Before the pilot read its own bike's limits, a rider with a lower lean limit fell at s 8 447 ("Lost the front on the grass"): the group's 1 g is more than 0.8 of that bike's limit (it holds 7.85 m/s^2), so a rider's pace in a bend has to be its own bike's, not only the group's.

### The riders as real bikes in the game (`Traffic.realRiders`, off)

`AIMotorcycle.stepBody` makes each rider of a world's group a `Vehicle` (`body`, no model of its own) ridden by a `LanePilot` on its lane line at the fixed step. Each step the rules decide as before: they set the rider's speed (`laneSpeed`) and move a plan by it, with its offset from the line (a pass, a drift, a move into a stopping place or out of a bay). The body is asked for that speed plus one second of the rules' change of speed (`BODY.leadS`), toward the plan's offset (with its rate along the line), and to stop where the rules hold it (`stopM`, `planM`: 0.3 m short, at `drive.plan`). It brakes no harder than `drive.brake`, gathers speed no faster than the rules and never passes its `most`. Then the rider's place along its line and its speed are the body's, so the rules go on from where it is; it is never put past where the rules hold it. A body more than 6 m from its plan (a restart, a proof that puts a rider) is put back on it, and so is one that falls: a rider of the crew still does not fall (rule 8). A rider's bends and braking are held within its own bike (`LanePilot.limits`: 0.8 of its lean limit, 0.8 of its least brake; one crew bike holds 7.85 m/s^2, under the group's 1 g).

The model takes the body's pose: its place and height on the ground under both tyres (`Vehicle.groundPose`), its heading, pitch and roll (the ground's tilt and the lean), its wheels at its speed, the rider's lean, and a foot down at a stop by the player's own rule (`Vehicle.updateFooting` on a stand-in object that reads the body's ground). In a stopping place or a bay it goes over to the place's ground, level, across 0.6 m either side of the carriageway's edge (the drawn ground there is the verge or a wall, not the place). Standing, it turns to the plan's heading over 1.5 s (a rider walks the bike round into its spot). Contact reads the drawn pose, so it reads the real bike.

Measured in the page (Tremola, 5 riders, a `world-look` script that times `Traffic.update` with it on and off): the traffic step costs 0.16 ms more on the desk page and 0.55 to 0.6 ms more on the phone page. `tests/unit/world-group-pose.test.js` switches it on and rides the group with no player on two stages: both tyres on the drawn ground within 4 cm, no step of more than its speed, 0.06 rad of heading or roll or 0.03 rad of pitch, the lean within the bike and into the bend at speed, within 0.53 m of its plan's line, no fall, and the lean onto a foot once it has stood a second. Its `KNOWN` table is empty: airolo-lookout's fall moving into a stopping place at 16 m/s and its 4 steps of roll went with `CrewGroup.entry` below. With the moves into and out of places at a walking pace, a rider is up to 0.74 m off its plan's line (the Tremola; 0.67 on airolo-lookout, 0.68 on guttannen-grimsel).

It stays off for the group's moving pace and its passes (2026-12-01, the Tremola). The pilot was the first cause, not the bike: it planned every brake at 0.8 of the bike's brake at full lean (about 5.3 m/s^2 of an upright 20), so it braked early for every bend; its throttle was only a share of the speed short, so the bike fell off its speed in long bends and climbs and the rules rode on from there; it walked any bend under 1.3 of the floor radius at 0.65 of `turnBlendSpeed`. Now (`LanePilot.RULE`, `LanePilot.limits`): bends at 0.9 of the bike's lean, a brake planned at 0.9 of the brake the bike has at the lean of the bend it brakes for (`Vehicle.worldBrakeAt`; upright for a gentle bend, so it trails the brake in), a throttle that holds the speed against drag and grade and gives 6 m/s^2 a m/s short on top (`gainMs2`), and the walk only under 1.1 of the floor radius at 0.8. The group's plan takes the same limits (`takePace`: 7.35 m/s^2 of plan, under the bike's own brake now). The hairpins are now ridden at the plan's speed (rider 6's time in the k > 0.2 bins 2.7 s over the plan's over the stage, against 14 s). With it on, `world-group-pace`: the crew without place 6 14.61 m/s with its stops and 20.50 moving (asked: over 20.5), without place 1 14.28 and 18.79 (asked: over 14 and 19.5); off, 15.79/21.05 and 14.54/20.10. Most of what is left is the group's own rules on a group that is spread differently: a rider being passed rides at 0.9 (`letS`) for longer, the leader eases for the back, and the riders stand less at the lights and creep more (stopped 0.24 of the ride against 0.28 off, so the same mean speed counts as a slower moving speed). In `world-group` with it on, 14 of 16 pass: the reversed line forms in three of five seeds (seeds 11 and 23 end no nearer the order the moods want; it asks all five, and 3 to 7 passes a ride), and the rides with the world's car make 3 passes where it asks more than 3. With the new pilot and it on, `world-group-pose` passes on the Tremola, airolo-lookout and guttannen-grimsel (no fall, no jump, no lean past the bike, at most 0.78 m off its line; 0.46 to 0.96 ms a rider a step in node) and so does `lane-pilot`. The pilot is shared: with the switch off, the scenes (leg start, scene physics, stop scene, end shot), `world-roadworks`, `world-contact`, moveoff, smooth and pose pass.

How the body is asked for the rules' speed (2026-12-01, later). The body is asked for the rules' speed plus `leadS` of their change a second. A step of the rules that reached the speed they head for (`laneSpeed` sets `laneReached`) has a change that is the last of the way there, not a rate: asked for as a rate it put the order metres a second either side of the body's speed each step, and in a 1 400 s ride of five riders the pilot shut the throttle 9 719 times. Now that change is eased from zero over `BODY.rateS` (0.3 s); a step at the rules' own acceleration or braking is asked for at once (a rule that eases a speed down from the body's own, `GROUP.far`'s crawl, still slows it at its rate). Not kept: asking for the rules' target speed itself (riders ahead of a stopped player went on at 12 m/s, not the crawl, and pulled in); a pilot throttle that eases rather than shuts, with a brake of 6 m/s^2 a m/s (riders touched in the reversed line, 20 overlaps on seed 11).

Measured with it on (the Tremola, `world-group-pace`'s rides, 2026-12-02): without place 6 21.38 m/s moving, without place 1 19.39 (asked over 20.5 and 19.5; it was 20.53 and 18.96). The engine is a limit: the crew's bikes pull 9 m/s^2 net at 10 to 15 m/s but 5.5 at 25 m/s (place 5, the weakest, 4.2), and the plan alone gathers 7.35 at any speed. On a 20 to 30 m/s straight the leader's body gathered 6.3, 5.3, 4.7, 4.3, 3.9 m/s^2 each half second where the plan alone gathered 7.35, and the plan rode 33 m/s where the body reached 30. (The earlier finding that 30 m/s^2 more drive gave no gain was a test fault: heavy passes no environment to the job but `CI NODE_ENV NODE_OPTIONS TZ`, so `ENGINE=`, `OVR=`, `MODES=` and the like reached no ride unless given as `heavy ... -- env NAME=value <cmd>`. Given so, 30 m/s^2 more drive took the crew without place 1 from 18.96 to 19.66 and without place 6 to 20.84; a trial given only as `NAME=value heavy ...` rode the code unchanged.) What the real bike does about it, in the rules and the pilot alike: it plans its braking at its own bike's brake (`LanePilot.limits` brake, about 11 m/s^2, not `planMost` 7.35), its hard braking is its upright brake (`brakeAt(0)`, about 18), and the speed it may have before a bend is built back from the farthest bend in reach, each metre braked at the brake its lean leaves there at that speed (upright on the straight, less as it leans in: `laneSpeed` with `drive.brakeAt`, `LanePilot.bendSpeed`). It gathers speed in the plan as hard as its engine pulls where that is more than `drive.accel` (out of a hairpin). A plan gathering only what the engine gives everywhere stopped the group (riders stood 77 % of a ride), so the floor stays. Tried and not kept (2026-12-02): bends at 0.95 of the lean (19.40 and 20.21); a rider that would pass taking its bends past the group's grip by its share (19.47 and 21.40, but it breaks the pace data rule and passed no more); the rider ahead easing its bends to `yield` to let one by, or capping at that one's speed less 2 m/s (it fed back on itself and the group slowed to 18.6); one being passed dropping back from the one ahead of it to make room (three `world-group` tests failed). `world-group` with it on: the reversed line forms in seeds 3, 7, 19 of five (11 and 23 not), and the passes are fewer than off (seed 11: 2 against 5). The gates that hold a pass after the start (`tryPass`, seed 3, after 130 s): `room` (the one ahead of the target is within `roomM`), `road` (no straight long enough) and `far` (the rider that would pass is more than `lookM` back): on a road of bends every rider rides its bends' speed, the pace share never binds, so `keen` closing up and `yield` easing change nothing.

The pass rule with real bikes, trials of 2026-12-02 (not kept; the switch stays off). The owner lowered one rule: the crew without place 1 moving over 19.3 m/s, not 19.5 (`world-group-pace`; real crew engines pull 5.5 m/s^2 net at 25 m/s, place 5 4.2). Measured on the reversed line, five seeds, with the gates counted (`tryPass`): with the switch on, most held ticks are `far` (the rider that would pass is more than 35 m back), then `road` and `room`. Why, in order:

- On the Tremola every rider asks more than its bike gives: `GROUP.pace` 1.9 sets a base speed of about 40 m/s, so on a straight every rider is at full throttle and in a bend every rider is at its bike's lean. No share binds, so a keen rider cannot close on the one ahead, and a rider who eases (`yield`, `letS`) still asks more than its engine gives.
- A pass needs 2 x swing + by of straight (curvature under 0.012, no hairpin). The swing was planned at `baseSpeed * factor` (about 45 m/s, never reached), so 2 x swing alone was 210 to 300 m. The slice has 24 straights of 60 m or more, 12 of 200 m or more, and none from s 7 500 to 10 240 (the hairpin flight).
- The chance (`passPerS` 0.2 a second, on the 1 s tick) let most straights go by before the draw hit.

Trials (each on all five seeds, `world-group`'s measure): the one being passed holds the speed it had when the pass started, and the passer is capped at that plus its gain (`hold`), so the swing is planned at the speed the pass rides (2 x swing fell to about 120 m); one draw a straight, at its start, with the chance of the seconds the straight leaves after the pass (`window`); a rider with a keen one 14 to 120 m behind it takes its bends at 0.85 of its grip and gathers speed at 0.6 of its pull (`letBend`), but not while it chases the one ahead itself (`chase`: without it, every rider of a keen chain eased and none closed); `by` at the bike's own pull and a gain of 7 or 9 m/s; the room ahead of the target 0.6 s of its speed (at least 14 m). The rides with the world's car went from 2 passes to 6 to 9 (rule: more than 3), and the passes per reversed ride from 2 to 5 to 5 to 9. But the line's test failed on seeds 11 and 23 in every trial, and with the switch off too (it passes 5 of 5 off without them): the line sorts in the first 30 s, so its first half is already near the moods' order (displacement 1.0 to 1.3), and the second half drifts with the moods (1.5 to 1.7), because between about 140 s and 830 s the passes are still rare (the hairpin flight, the lights, and a leader that rides away from the one that wants it). The test asks the second half to be nearer than the first. The progress entry of this date names the next steps.

What a real bike changed in the rules (2026-12-01):

- A roadworks light: a vehicle that cannot stop at the line at its braking while its light is amber goes through (`Roadworks.stopDistance` commits it, as one too near when the light left green); the far light stays red until the lane is clear. A body that ran past the line it was held at has run it: it is committed and not put back behind it. What stands ahead (a queue, a slot in a place) still holds it at its place (`holdS`, in metres of ride), never back at the rules' plan: put back on the plan, a body ahead of it stood still and held the plan still for good.
- The body is not the player at the roadworks (`{ crew: true }`: `Vehicle.update` calls `Roadworks.ride` for the player alone). Read as the player, a body was one of the queue at a site, and held every rider behind it at its place for good (the Tremola, three riders at s 2 088 for the rest of a 1 400 s ride).
- Into a stopping place: the move across starts inside the place, from its start to the spot (`pullLeastM`, 6 m, at the least), at the speed that moves across in that room at the move's own limits, 8 m/s at the most and 2.5 m/s at the least (at 1.5 a rider crawled on the road on its way in, `world-group-stops`), and never shorter than the move's own lateral limits take (`CrewGroup.entry`); the rider slows to it first. Out of one: the move back onto the lane ends inside the place at the same rule (`CrewGroup.exit`). A move that started before the place crossed the verge: on airolo-lookout a real bike hit the wall, and at 16 m/s ran onto the grass and fell; on the Tremola at s 5 113 one moving out past the place's end rode onto a slope too steep to hold.
- A rider has arrived in its spot standing within 1 m of it (`arriveM`): a real bike stands a few tenths short of where it is told, and short of one in the slot ahead of it.
- The body is built from its own stream of draws (`AIMotorcycle.bodyDraws`): THREE draws each object's uuid from `Math.random`, and a body built in the ride drew thousands, which moved every later draw of the world's (`world-contact`, "draws nothing from Math.random"; `world-group-moveoff` failed once).
- A rear-ended rider's shake is drawn over the body's roll too (`AIMotorcycle.shake`; `groundRoll` is the ground's share of the drawn roll).

`world-contact`'s rear-end setup rides the player 8 m/s over the rider's speed where it reaches it (the rider is still gathering speed there), not over its speed 25 m before: closing at 8 over its speed at the start, it closed at 7.29.

### A rider in a bay gives way to the player

At a leg's start a rider still in the first 0.6 of its pull-out from a bay (`LegStart.pullOut`) stands while the player is in front of it within 7 m, or moves faster than 1 m/s on the road from 45 m before the bay's start to 4 m past the end of its run (`AIMotorcycle.GIVE_WAY`, `givesWay`). The pull-out crossed the player's line: on guttannen-grimsel the player rode into a crew bike 2.4 s after moving off.

## Proofs

- `tests/unit/world-group-pace.test.js` rides the slice with no player from the riders' places and prints each rider's mean speed and stopped share (PACE), holds the crew with place 6 in it under 0.31 of the ride stopped and over 12 m/s, holds that no rider rides past its `most` and that none overlaps, that every rider's pace is its traits' times `GROUP.pace`, and the too-far-ahead rule: with a player at 6 m/s, riders more than 350 m ahead pull in at a place on their own side, off the carriageway, and pull out only once the player is past, behind it; with no place in reach they ride at the player's pace and none waits on the road.

- `tests/unit/world-group.test.js` rides the real Tremola slice at 60 frames a second:
  - the moods: within -1 to 1, a second moves one by a draw at most, the rank within its bounds, each mood moves over ten minutes;
  - the stagger: a rider close behind another is 0.5 m or more across from it in more than 80 % of the frames, sides swap, a rider alone is on its lane line (within 0.1 m) in less than half of the frames, and the drift stays in its room;
  - the spots in every place with three slots or more: inside the place, not touching, turned both ways, some side by side;
  - the numbers;
  - the line forming from the reverse of the places, and holding near place order;
  - spread and bunching;
  - the player's pull, never past a rider's `most`;
  - a player who stops, then rides on;
  - where a pass may start, and every frame of whole rides with the world's car;
  - `tests/unit/world-group-cars.test.js`: the riders go by the cars down from the lookout, none waits long, none touches a car;
  - the slowest rider's stops;
  - the same seed;
  - no red light crossed.
- `tests/unit/world-contact.test.js` still holds every contact rule with the group riding. Its careful player does not stop for a rider standing in a place.
- `node tools/terrain-check.mjs world-group-shots --world tremola --gpu [--out <dir>]` saves pictures (the start, a straight, a hairpin from the chase view and from above, a stopping place with the riders waiting, from the chase view and from across the road) with each rider's state and place across the road. The default folder is `~/Library/Caches/twisty-world/group-shots`.

## What it does not do

- A rider waits only on its own side of the road. It never crosses the oncoming lane to a place on the far side.
- The pace and the too-far-ahead distance are the same on every road: a world with longer sight lines does not give its riders more room.
- The slowest rider's catch-up after its own stop is slow where the leader's ease (0.8 of its pace) is about the slowest rider's `most`. The line only waits for it from 700 m.
- The roadworks lights set most of the time the group stands. With no player on the Tremola slice, the lights hold each rider about 160 s of a ride of 865 to 1005 s. A quicker group often only comes to the next red light sooner, so the mean speed with the stops moves in steps of a light's cycle, not with the moving speed.
- A pass is always on the centre line's side. Two riders never pass at once within 120 m.
- A rider does not give way to a quicker vehicle coming up behind it: it neither moves over nor speeds up. A player who comes up on the group brakes or passes, as on a real road. A probe pilot that holds its speed and never brakes for a vehicle ahead rides into the group where the group takes a bend slower than it: every world probe of `tools/terrain-check.mjs` rides alone (its pilot drops the crew, `Traffic.dropCrew`, as soon as it rides), so a probe of the camera, the road or the physics cannot fail on a crash of the group's; the probes about the group (`CREW_PROBES`: world-finish, world-shot, world-group-shots, world-place-shots, world-stop-shots, world-roam, world-crew-start) keep it, and so does world-quality, which times the frame as a ride draws it (leg 6, 2026-11-27: "Rode into Lucy" at s 6 224, the riders on their lane through a hairpin at 11 to 15 m/s, none waiting, easing or crawling, the pilot on the road's middle at 20 m/s).

## Lost riders, and the end of the leg

- `GROUP.bringUp` (`CrewGroup.bringUp`): the frontmost rider more than `fromM` (240 m) behind a player it has lost is put in the first free place from `toM` (130 m) behind the player. Both places must be out of sight: `farM` away, or `seenM` away and behind the player's back. Never near roadworks. `events.brought` counts them.
- `GROUP.finish`: a rider ahead of the player waits at most `pastM` past the line and `shortM` short of the road's end. Past the end of the road's data a plan has no length to measure by and runs away.
