// The people in the traffic: a driver in every modelled car, passengers in some, a coach's rows, and the wave some of
// them give the player (the owner: "include riders (and add drivers/passengers to other vehicles) and make about 50% of
// them wave when passing"). Built from the parts in assets/cars/people.glb (tools/blender/people.py). Everybody in a car
// but the driver's left arm is one mesh, made once for each kind and `look` and shared by its cars, so a car costs four
// more draws near the camera and none past CarModels.MERGED_M, where the panes are dark.
const People = (() => {
  const FILE = "assets/cars/people.glb";
  // The arm in people.glb (m) and where it hangs on the torso, from the hip
  const ARM = { upper: 0.29, lower: 0.26 };
  const SHOULDER = [0.18, 0.385, 0], NECK = [0, 0.5, 0];
  // Where they sit, from tools/blender/car_*.py: the cushion's top as [x, y, z] in the file's frame (y from the road, +x
  // the driver's left), the steering wheel's middle, how far a back leans (radians) and a size that fits under the roof
  // (tests/unit/people-roof.test.js: the tallest head of every look is under it)
  const SEATS = {
    hatchback: { driver: [0.37, 0.5, -0.12], wheel: [0.37, 0.83, 0.34], lean: 0.24, size: 0.94, front: [-0.37, 0.5, -0.12], rear: [[0.36, 0.52, -0.98], [-0.36, 0.52, -0.98]] },
    van: { driver: [0.4, 0.8, 0.28], wheel: [0.4, 1.12, 0.68], lean: 0.12, size: 1, front: [-0.33, 0.8, 0.28], rear: [] },
    sports: { driver: [0.38, 0.39, -0.38], wheel: [0.38, 0.8, 0.28], lean: 0.44, size: 0.88, front: [-0.38, 0.39, -0.38], rear: [] },
    camper: { driver: [0.48, 0.95, 1.84], wheel: [0.48, 1.3, 2.42], lean: 0.12, size: 1, front: [-0.48, 0.95, 1.84], rear: [] },
    coach: { driver: [0.62, 1.67, 5.0], wheel: [0.62, 2.02, 5.42], lean: 0.1, size: 1, front: null,
      // (the rows behind the driver; the right side leaves out the middle door's)
      rear: Array.from({ length: 12 }, (_, n) => 4.05 - 0.82 * n).flatMap((z) => [0.91, 0.45, -0.45, -0.91].filter((x) => x > 0 || z < -1.65 || z > -0.15).map((x) => [x, 1.965, z + 0.28])) },
  };
  Object.assign(SEATS, {
    coupe90: { driver: [0.36, 0.46, -0.1], wheel: [0.36, 0.86, 0.15], lean: 0.24, size: 0.94, front: [-0.36, 0.46, -0.1], rear: [[0.3, 0.51, -0.95], [-0.3, 0.51, -0.95]] },
    coupe00: { driver: [0.37, 0.45, -0.05], wheel: [0.37, 0.88, 0.22], lean: 0.24, size: 0.98, front: [-0.37, 0.45, -0.05], rear: [[0.32, 0.5, -0.97], [-0.32, 0.5, -0.97]] },
    saloon00: { driver: [0.37, 0.48, 0.0], wheel: [0.37, 0.89, 0.27], lean: 0.24, size: 0.96, front: [-0.37, 0.48, 0.0], rear: [[0.34, 0.46, -0.78], [-0.34, 0.46, -0.78]] },
    saloon05: { driver: [0.38, 0.47, -0.05], wheel: [0.38, 0.88, 0.2], lean: 0.24, size: 0.98, front: [-0.38, 0.47, -0.05], rear: [[0.35, 0.5, -1.0], [-0.35, 0.5, -1.0]] },
    tourer05: { driver: [0.38, 0.47, -0.05], wheel: [0.38, 0.88, 0.2], lean: 0.24, size: 0.98, front: [-0.38, 0.47, -0.05], rear: [[0.35, 0.5, -1.0], [-0.35, 0.5, -1.0]] },
    saloon12: { driver: [0.38, 0.47, -0.05], wheel: [0.38, 0.88, 0.2], lean: 0.24, size: 0.98, front: [-0.38, 0.47, -0.05], rear: [[0.35, 0.5, -1.0], [-0.35, 0.5, -1.0]] },
    tourer12: { driver: [0.38, 0.47, -0.05], wheel: [0.38, 0.88, 0.2], lean: 0.24, size: 0.98, front: [-0.38, 0.47, -0.05], rear: [[0.35, 0.5, -1.0], [-0.35, 0.5, -1.0]] },
    hatch05: { driver: [0.38, 0.53, 0.05], wheel: [0.38, 0.92, 0.3], lean: 0.24, size: 1.0, front: [-0.38, 0.53, 0.05], rear: [[0.35, 0.55, -0.85], [-0.35, 0.55, -0.85]] },
    popup: { driver: [0.33, 0.36, -0.32], wheel: [0.33, 0.7, 0.15], lean: 0.36, size: 0.9, front: [-0.33, 0.36, -0.32], rear: [] },
    roadster: { driver: [0.34, 0.36, -0.34], wheel: [0.34, 0.7, 0.09], lean: 0.36, size: 0.9, front: [-0.34, 0.36, -0.34], rear: [] },
    longnose: { driver: [0.34, 0.38, -0.32], wheel: [0.34, 0.72, 0.15], lean: 0.36, size: 0.9, front: [-0.34, 0.38, -0.32], rear: [] },
    highrev: { driver: [0.36, 0.35, -0.4], wheel: [0.36, 0.76, -0.14], lean: 0.44, size: 0.99, front: [-0.36, 0.35, -0.4], rear: [] },
    flatsix: { driver: [0.36, 0.35, -0.25], wheel: [0.36, 0.8, 0.03], lean: 0.44, size: 0.99, front: [-0.36, 0.35, -0.25], rear: [] },
    flatsix96: { driver: [0.36, 0.35, -0.25], wheel: [0.36, 0.8, 0.03], lean: 0.44, size: 0.99, front: [-0.36, 0.35, -0.25], rear: [] },
    flatsix84: { driver: [0.34, 0.31, -0.3], wheel: [0.34, 0.76, -0.02], lean: 0.44, size: 0.96, front: [-0.34, 0.31, -0.3], rear: [] },
    midlight: { driver: [0.32, 0.25, -0.17], wheel: [0.32, 0.68, 0.0], lean: 0.44, size: 0.95, front: [-0.32, 0.25, -0.17], rear: [] },
    tiny: { driver: [0.29, 0.46, -0.05], wheel: [0.29, 0.8, 0.27], lean: 0.24, size: 0.91, front: [-0.29, 0.46, -0.05], rear: [[0.28, 0.38, -0.51], [-0.28, 0.38, -0.51]] },
    bubble: { driver: [0.33, 0.55, 0.0], wheel: [0.33, 0.92, 0.33], lean: 0.24, size: 1.0, front: [-0.33, 0.55, 0.0], rear: [[0.3, 0.56, -0.8], [-0.3, 0.56, -0.8]] },
    crossover: { driver: [0.4, 0.63, 0.0], wheel: [0.4, 1.06, 0.25], lean: 0.2, size: 1.0, front: [-0.4, 0.63, 0.0], rear: [[0.36, 0.65, -0.95], [-0.36, 0.65, -0.95]] },
    offroader: { driver: [0.4, 0.94, 0.07], wheel: [0.4, 1.26, 0.38], lean: 0.14, size: 1.0, front: [-0.4, 0.94, 0.07], rear: [[0.38, 0.94, -0.8], [-0.38, 0.94, -0.8]] },
  });
  // How many different sets of people each kind has: a car's `look` picks one
  const LOOKS = 8;
  // A coach's share of taken seats, and the most of them drawn (each about 700 triangles)
  const COACH = { share: 0.45, most: 16 };
  const SKIN = [0xe8bd9c, 0xd9a47e, 0xc68c64, 0x9a6442, 0x6b4229];
  const HAIR = [0x2a1c14, 0x4a3020, 0x7a5434, 0xb48a52, 0x1a1614, 0x9a9a98, 0xd8d6d0];
  const TOPS = [0x2d4f7c, 0x8c2f2f, 0xe6e2d8, 0x3f6b4a, 0x23262c, 0xc48a2c, 0x6f7f8c, 0x7a4a6a];
  const TROUSERS = [0x2b3444, 0x4a4438, 0x1e2024, 0x5b6470];
  const CAPS = [0xb03028, 0x23406e, 0xe8e4da, 0x2f3134];

  // Waving. A driver lifts the left hand beside the side window; a rider drops the left hand off the bar, out and low
  // (the greeting between riders). `out` is the hand from the shoulder, `sway` its swing (m, times a second).
  const WAVE = {
    car: { out: [0.1, 0.2, 0.3], sway: 0.05, hz: 2.2 },
    bike: { out: [0.47, -0.27, 0.14], sway: 0.02, hz: 1.2 },
    easeS: 0.32,
  };

  const parked = new Map();
  const colour = (hex, roughness) => ({ name: "people", color: new THREE.Color(hex), roughness, metalness: 0, transparent: false });
  const vec = (list) => new THREE.Vector3().fromArray(list);

  // A small seeded stream, so a look is the same people each time and nothing is drawn from Math.random
  function stream(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // One person's colours and head
  function person(draw) {
    const pick = (list) => list[Math.floor(draw() * list.length)];
    const skin = pick(SKIN), top = pick(TOPS);
    return {
      wear: {
        skin: colour(skin, 0.7), hair: colour(pick(HAIR), 0.85), top: colour(top, 0.9), trousers: colour(pick(TROUSERS), 0.9),
        shoe: colour(0x1c1c1e, 0.8), cap: colour(pick(CAPS), 0.85), shades: colour(0x0b0c0e, 0.2), eye: colour(0x16110e, 0.4), lip: colour(0x9a5648, 0.7),
      },
      hair: pick(["hair_short", "hair_short", "hair_long", "hair_bun", "cap"]), glasses: draw() < 0.3, bare: draw() < 0.5,
      tall: 0.94 + 0.1 * draw(), turn: (draw() - 0.5) * 0.5,
    };
  }

  // The pieces of node `name` in a person's colours at `matrix`
  function pieces(model, name, who, matrix, sleeve = false) {
    return (model.meshes.get(name) || []).map(({ geometry, material }) => ({
      geometry, matrix, material: name === "forearm" ? (sleeve ? who.wear.skin : who.wear.top) : who.wear[material.name] || who.wear.top,
    }));
  }

  // A limb's matrix: its middle between two joints, its length along the line
  function along(from, to, length, size) {
    const line = to.clone().sub(from), far = line.length();
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.normalize());
    return new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), turn, new THREE.Vector3(size, far / length, size));
  }

  // An arm from the shoulder to a hand: its joints
  function arm(shoulder, hand, side, size) {
    const elbow = Vehicle.joint(shoulder, hand, ARM.upper * size, ARM.lower * size, new THREE.Vector3(side * 0.5, -1, -0.25));
    return { shoulder, elbow, hand };
  }

  // Takes pieces into `list`, each knowing whose part it is: a crash throws the people about by their parts (Belt)
  function put(list, body, part, parts) {
    for (const piece of parts) list.push({ ...piece, body, part });
  }

  // A seated person: `list` takes the pieces, and the left arm's joints come back when `freeLeft` (it is drawn apart)
  function sit(model, who, seat, { lean, size, wheel = null, legs = true, freeLeft = false }, list) {
    const s = size * who.tall;
    const hip = new THREE.Vector3(seat[0], seat[1] + 0.1 * s, seat[2] - 0.06);
    const back = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -lean);
    const at = (point) => vec(point).multiplyScalar(s).applyQuaternion(back).add(hip);
    const scale = new THREE.Vector3(s, s, s);
    const body = { hip, neck: at(NECK), crown: at(NECK).add(new THREE.Vector3(0, 0.2 * s, 0)), size: s, arms: [], ranges: [] };
    (list.folk || (list.folk = [])).push(body);
    put(list, body, "torso", pieces(model, "torso", who, new THREE.Matrix4().compose(hip, back, scale)));
    // (the head looks ahead whatever the back's lean, a little to a side)
    const face = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean * 0.15, wheel ? 0 : who.turn, 0));
    const head = new THREE.Matrix4().compose(at(NECK), face, scale);
    for (const name of ["head", who.hair, ...(who.glasses ? ["glasses"] : [])]) put(list, body, "head", pieces(model, name, who, head));
    if (legs) put(list, body, "legs", pieces(model, "legs", who, new THREE.Matrix4().compose(hip, new THREE.Quaternion(), scale)));
    let left = null;
    for (const side of [1, -1]) {
      const shoulder = at([side * SHOULDER[0], SHOULDER[1], SHOULDER[2]]);
      const hand = wheel ? new THREE.Vector3(wheel[0] + side * 0.16, wheel[1] + 0.03, wheel[2] - 0.05) : hip.clone().add(new THREE.Vector3(side * 0.09 * s, 0.1 * s, 0.3 * s));
      const joints = arm(shoulder, hand, side, s);
      body.arms.push({ ...joints, side, apart: side === 1 && freeLeft });
      if (side === 1 && freeLeft) {
        left = { ...joints, size: s };
        continue;
      }
      put(list, body, side > 0 ? "upperL" : "upperR", pieces(model, "upper_arm", who, along(shoulder, joints.elbow, ARM.upper, s)));
      put(list, body, side > 0 ? "lowerL" : "lowerR", pieces(model, "forearm", who, along(joints.elbow, joints.hand, ARM.lower, s), who.bare));
      put(list, body, side > 0 ? "lowerL" : "lowerR", pieces(model, "hand_grip", who, new THREE.Matrix4().compose(joints.hand, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), joints.hand.clone().sub(joints.elbow).normalize()), scale)));
    }
    return left;
  }

  // The people of a kind of car in one look, made once: {everybody, arm: {upper, lower, grip, open}, joints}
  function party(model, style, look) {
    const key = `${style}|${look}`;
    if (parked.has(key)) return parked.get(key);
    const seats = SEATS[style], draw = stream(0x51f15e + look * 7919 + style.length * 104729);
    const list = [], driver = person(draw);
    const joints = sit(model, driver, seats.driver, { lean: seats.lean, size: seats.size, wheel: seats.wheel, freeLeft: true }, list);
    // (half the cars have someone beside the driver, and a car with rear seats has them taken in two looks of eight)
    if (seats.front && look % 2) sit(model, person(draw), seats.front, seats, list);
    if (style === "coach") {
      const taken = seats.rear.filter(() => draw() < COACH.share).slice(0, COACH.most);
      for (const seat of taken) sit(model, person(draw), seat, { lean: 0.16, size: 0.98, legs: false }, list);
    } else if (look % 4 === 3) for (const seat of seats.rear) sit(model, person(draw), seat, { lean: 0.2, size: seats.size * (draw() < 0.6 ? 0.78 : 0.95) }, list);
    const one = (name) => CarModels.mergeGeometry(pieces(model, name, driver, new THREE.Matrix4(), driver.bare));
    const made = { everybody: CarModels.mergeGeometry(list), arm: { upper: one("upper_arm"), lower: one("forearm"), grip: one("hand_grip"), open: one("hand") }, joints };
    let from = 0;
    for (const { geometry, body, part } of list) {
      const count = geometry.attributes.position.count;
      body.ranges.push({ part, from, count });
      from += count;
    }
    made.everybody.userData.folk = list.folk;
    for (const geometry of [made.everybody, ...Object.values(made.arm)]) {
      geometry.userData.shared = true;
      geometry.computeBoundingSphere();
    }
    parked.set(key, made);
    return made;
  }

  // Seats the people of `look` in a car: `parent` is the car's near level in the file's frame. Returns what lifts the
  // driver's left arm ({pose(k, t)}: k 0 on the wheel to 1 waving), or null for a kind with no seats here
  function seat(model, style, look, parent) {
    if (!SEATS[style]) return null;
    const { everybody, arm: parts, joints } = party(model, style, ((look % LOOKS) + LOOKS) % LOOKS);
    const mesh = (geometry, name) => {
      const object = new THREE.Mesh(geometry, CarModels.mergedFinish());
      object.name = name;
      object.castShadow = object.receiveShadow = true;
      parent.add(object);
      return object;
    };
    mesh(everybody, "people");
    const { shoulder, elbow, hand, size } = joints;
    const upper = mesh(parts.upper, "driver_arm"), lower = mesh(parts.lower, "driver_arm"), grip = mesh(parts.grip, "driver_hand"), open = mesh(parts.open, "driver_hand");
    for (const [object, from, to, length] of [[upper, shoulder, elbow, ARM.upper], [lower, elbow, hand, ARM.lower]]) along(from, to, length, size).decompose(object.position, object.quaternion, object.scale);
    for (const object of [grip, open]) {
      object.position.copy(hand);
      object.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), hand.clone().sub(elbow).normalize());
      object.scale.setScalar(size);
    }
    open.visible = false;
    const limb = Vehicle.rigLimb({ root: shoulder, mid: elbow, end: hand, pieces: [[upper, "root", "mid"], [lower, "mid", "end"]], carried: { end: [grip, open] } });
    // (the open hand upright, its palm to the front, where the player is)
    const flat = open.quaternion.clone().invert();
    return waver(limb, WAVE.car, (k) => { open.visible = k > 0; grip.visible = k === 0; }, flat);
  }

  // What waves an arm (Vehicle.rigLimb): {pose(k, t)}. `flat` turns the hand from where it holds to upright
  function waver(limb, way, change = null, flat = null) {
    const to = new THREE.Vector3(), turn = new THREE.Quaternion(), roll = new THREE.Quaternion(), axis = new THREE.Vector3(0, 0, 1), still = new THREE.Quaternion();
    let on = false;
    return {
      limb,
      pose(k, t) {
        if (k <= 0) {
          if (on) limb.rest();
          if (on && change) change(0);
          on = false;
          return;
        }
        if (!on && change) change(1);
        on = true;
        const swing = Math.sin(t * way.hz * 2 * Math.PI) * k;
        to.fromArray(way.out).add(limb.root);
        to.x += way.sway * swing;
        to.lerpVectors(limb.end, to, k);
        if (flat) turn.copy(still).slerp(roll.setFromAxisAngle(axis, -0.35 * swing).multiply(flat), k);
        limb.place(to, flat ? turn : null);
      },
    };
  }

  return { FILE, SEATS, LOOKS, WAVE, person, seat, waver };
})();
