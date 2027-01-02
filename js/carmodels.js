// The Blender-made traffic cars (tools/blender/car_*.py, built into
// assets/cars) in place of the car Car.createCarModel builds from primitives
// (js/traffic.js). Car builds its procedural model first and then calls
// CarModels.dress(): with the file already in, the swap is immediate;
// otherwise it happens when the file arrives, or the next time the car wraps
// round the leg if it is on the road by then. A file that fails leaves the
// procedural car.
//
// The swap keeps what Car drives: the four wheels it spins on the same hubs,
// the painted body it flashes on a collision, and the four indicators it
// blinks and lights under braking, each on a material of its own. Where the
// car is, how fast it goes and what it hits read none of this.
const CarModels = (() => {
  const CARS = {
    hatchback: "assets/cars/hatchback.glb",
    van: "assets/cars/van.glb",
    coach: "assets/cars/coach.glb",
    sports: "assets/cars/sports.glb",
    camper: "assets/cars/camper.glb",
    // Cars of known shapes, measured off drawings (tools/blender/car_shapes.py says what each is)
    coupe90: "assets/cars/coupe90.glb",
    coupe00: "assets/cars/coupe00.glb",
    saloon00: "assets/cars/saloon00.glb",
    saloon05: "assets/cars/saloon05.glb",
    tourer05: "assets/cars/tourer05.glb",
    saloon12: "assets/cars/saloon12.glb",
    tourer12: "assets/cars/tourer12.glb",
    hatch05: "assets/cars/hatch05.glb",
    popup: "assets/cars/popup.glb",
    roadster: "assets/cars/roadster.glb",
    longnose: "assets/cars/longnose.glb",
    highrev: "assets/cars/highrev.glb",
    flatsix: "assets/cars/flatsix.glb",
    flatsix96: "assets/cars/flatsix96.glb",
    flatsix84: "assets/cars/flatsix84.glb",
    midlight: "assets/cars/midlight.glb",
    tiny: "assets/cars/tiny.glb",
    bubble: "assets/cars/bubble.glb",
    crossover: "assets/cars/crossover.glb",
    offroader: "assets/cars/offroader.glb",
  };
  // Each kind's size in metres: the body's length, width and height (to the top of the roof's housing), its tyres'
  // radius (the hubs' height over the road), the wheels' centre across (`trackRear` the rear pair's, where it is not the front's) and the z of each axle from the middle. A
  // kind on Car's own wheels (0.32 m tyres, 0.76 m out, 1.35 m fore and aft) keeps the hubs Car built; any other gets
  // its hubs from here, two to an axle. `paint` sets the finish of the car's paint on that kind. A kind with a `far` file is drawn from it past `farM` from the camera.
  const LAYOUT = {
    hatchback: { length: 4.3, width: 1.8, height: 1.5, tyre: 0.32, track: 0.76, axles: [1.35, -1.35] },
    van: { length: 4.34, width: 1.84, height: 1.87, tyre: 0.32, track: 0.76, axles: [1.35, -1.35] },
    // A touring coach: a front axle, the drive axle and a tag axle behind it
    coach: { length: 12.4, width: 2.55, height: 3.91, tyre: 0.52, track: 1.07, axles: [3.5, -2.2, -3.55], far: "assets/cars/coach_far.glb", farM: 90,
      // Its paint: a coach's broad white panels in Car's glossy metallic paint flared in the sun
      paint: { roughness: 0.42, metalness: 0.15 } },
    // A two-door sports coupe on Car's own wheels (its tyres sit 4 cm further out on the hub); its far level is in
    // its own file (`body_far`, `wheel_far`, past FAR_M)
    sports: { length: 4.37, width: 1.91, height: 1.25, tyre: 0.32, track: 0.76, axles: [1.35, -1.35] },
    // A semi-integrated motorhome on a van's cab: 16 inch tyres on a long wheelbase. Its body is gloss white panel,
    // not metallic paint; its colour is the traffic's (PAINTS.camper)
    camper: { length: 7.0, width: 2.3, height: 2.9, tyre: 0.355, track: 0.905, axles: [2.55, -1.485], far: "assets/cars/camper_far.glb", farM: 80,
      paint: { roughness: 0.32, metalness: 0.05 } },
    // Each on its own axles, its far level in its own file. `open`: a car with its hood down, its windscreen the one pane
    coupe90: { length: 4.45, width: 1.66, height: 1.36, tyre: 0.315, track: 0.715, axles: [1.35, -1.35] },
    coupe00: { length: 4.51, width: 1.75, height: 1.4, tyre: 0.316, track: 0.745, axles: [1.3625, -1.3625] },
    saloon00: { length: 4.36, width: 1.7, height: 1.43, tyre: 0.307, track: 0.745, axles: [1.3075, -1.3075] },
    saloon05: { length: 4.53, width: 1.78, height: 1.42, tyre: 0.317, track: 0.755, axles: [1.38, -1.38] },
    tourer05: { length: 4.54, width: 1.78, height: 1.44, tyre: 0.317, track: 0.755, axles: [1.38, -1.38] },
    saloon12: { length: 4.62, width: 1.8, height: 1.42, tyre: 0.32, track: 0.765, axles: [1.405, -1.405] },
    tourer12: { length: 4.63, width: 1.8, height: 1.43, tyre: 0.32, track: 0.765, axles: [1.405, -1.405] },
    hatch05: { length: 4.23, width: 1.76, height: 1.49, tyre: 0.316, track: 0.755, axles: [1.285, -1.285] },
    popup: { length: 3.99, width: 1.68, height: 1.15, tyre: 0.289, track: 0.715, axles: [1.1325, -1.1325], open: true },
    roadster: { length: 3.94, width: 1.74, height: 1.22, tyre: 0.308, track: 0.755, axles: [1.13, -1.16], open: true },
    longnose: { length: 4.04, width: 1.76, height: 1.22, tyre: 0.313, track: 0.725, axles: [1.27, -1.27], open: true },
    highrev: { length: 4.17, width: 1.74, height: 1.27, tyre: 0.313, track: 0.735, axles: [1.2, -1.2] },
    flatsix: { length: 4.46, width: 1.8, height: 1.3, tyre: 0.332, track: 0.743, trackRear: 0.767, axles: [1.175, -1.175] },
    flatsix96: { length: 4.46, width: 1.76, height: 1.3, tyre: 0.32, track: 0.735, trackRear: 0.745, axles: [1.175, -1.175] },
    flatsix84: { length: 4.29, width: 1.65, height: 1.32, tyre: 0.313, track: 0.686, trackRear: 0.69, axles: [1.136, -1.136] },
    midlight: { length: 3.82, width: 1.72, height: 1.12, tyre: 0.3, track: 0.735, axles: [1.1, -1.2] },
    tiny: { length: 3.03, width: 1.38, height: 1.34, tyre: 0.265, track: 0.57, axles: [0.91, -0.93] },
    bubble: { length: 3.51, width: 1.63, height: 1.49, tyre: 0.29, track: 0.705, axles: [1.11, -1.16] },
    crossover: { length: 4.68, width: 1.92, height: 1.61, tyre: 0.369, track: 0.82, axles: [1.4035, -1.4035] },
    offroader: { length: 4.51, width: 1.79, height: 1.94, tyre: 0.39, track: 0.745, axles: [1.397, -1.397] },
  };
  // The kinds a ride can do without at first: their files come after the rest (preload)
  const LATER = new Set(["coupe90", "coupe00", "saloon00", "saloon05", "tourer05", "saloon12", "tourer12", "hatch05", "popup", "roadster", "longnose", "highrev", "flatsix", "flatsix96", "flatsix84", "midlight", "tiny", "bubble", "crossover", "offroader"]);
  // One car of each make of finishes is enough to build the traffic's shaders (Game.warmTraffic)
  const WARM = ["hatchback", "van", "coach", "sports", "camper", "hatch05", "popup"];
  // Paints that suit the sports car and the camper (an off-white: a brighter white clips in the sun); the traffic
  // picks a car's colour
  const PAINTS = { sports: [0xb3121c, 0xe0a810, 0x1c3f94, 0xc8ccd2, 0x111214, 0xf2f2ee], camper: [0xecece8, 0xe8e4da] };
  // A file with its own far level (`body_far`, `wheel_far`) draws it beyond this distance from the camera (m)
  const FAR_M = 45;
  // Past this distance (m) a kind with no far file is drawn as a few merged parts (`merged`), and each kind's far
  // level is merged so: a car is 28 draws near, and a road's traffic a kilometre off took more draws than the land
  const MERGED_M = 90;
  // The far level of each kind, merged once and shared by its cars
  const mergedOf = new Map();
  // The colours of Traffic.getRandomCarColor that are a van; the rest are
  // hatchbacks. The colour picks the body, so no random number is drawn for it.
  const VANS = new Set([0xf5f5f5, 0x606060, 0x1a3a6b, 0x1b4d1b]);
  // A model stands on y = 0; a car's origin is at the height of its hubs
  const HUB = 0.32;
  // Glow of the lamps, which the reader does not take from the file
  const GLOW = { headlight: [0xffffee, 0.8], taillight: [0xff0000, 0.3] };
  const INDICATORS = { leftFrontIndicator: "indicator_fl", rightFrontIndicator: "indicator_fr", leftRearIndicator: "indicator_rl", rightRearIndicator: "indicator_rr" };

  // Parsed files, once they are in
  const arrived = new Map();
  // and those on their way: a car that asks for a file preload() has begun waits for the same one
  const coming = new Map();
  // Finishes every car of one file shares (by file, then name: two files may hold a finish of one name in two
  // colours); the paint, the roof and the indicators are a car's own
  const shared = new Map();

  function load(url) {
    if (coming.has(url)) return coming.get(url);
    const file = SceneAssets.loadModel(url).then((model) => {
      // (every car of the kind draws these: a car taken off the road leaves them, disposeGroupResources)
      for (const primitives of model.meshes.values()) for (const { geometry } of primitives) geometry.userData.shared = true;
      arrived.set(url, model);
      return model;
    });
    coming.set(url, file);
    // (one that failed may be asked for again)
    file.catch(() => coming.delete(url));
    return file;
  }

  let ready = null, all = null;
  function preload() {
    if (ready) return ready;
    const early = Object.keys(CARS).filter((style) => !LATER.has(style)).map((style) => CARS[style]);
    const files = [...(typeof People !== "undefined" ? [People.FILE] : []), ...early, ...Object.values(LAYOUT).flatMap((layout) => (layout.far ? [layout.far] : []))];
    const get = (url) => load(url).catch((error) => {
      console.error(`CarModels: ${url} did not load; its cars keep the procedural model:`, error);
      return null;
    });
    ready = Promise.all(files.map(get));
    // (four at a time, behind what the menu and the first ride need)
    const rest = [...LATER].map((style) => CARS[style]);
    const next = () => (rest.length ? get(rest.shift()).then(next) : null);
    all = ready.then(() => Promise.all([next(), next(), next(), next()]));
    return ready;
  }

  // three takes the id of every object it makes from Math.random. A swap
  // makes a few dozen, and must not move the numbers the game itself draws
  // next (the crew's speeds, under a seeded generator), so three draws from
  // this one while a swap runs.
  let state = 0x2f6e2b1;
  const ids = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  function apart(work) {
    const random = Math.random;
    Math.random = ids;
    try {
      return work();
    } finally {
      Math.random = random;
    }
  }

  // A car whose `style` names a kind (the coach) is that kind; otherwise its colour picks a hatchback or a van
  const kind = (car) => (CARS[car.style] ? car.style : VANS.has(car.color) ? "van" : "hatchback");

  // See-through glass is clearer square on and more opaque at a grazing view, as real glass
  // reflects more there: the file's alpha square on, EDGE_ALPHA at the edge
  const EDGE_ALPHA = 0.9;
  // The far side's pane, seen from inside through the near one (a face turned away from the camera), is a solid wall:
  // fully opaque, in the cabin's dark blue-grey (linear) and matt, so the cabin does not open onto the hill or the sky
  // behind it, nor mirror the sky
  const INSIDE_ALPHA = 1;
  const INSIDE_RGB = [0.026, 0.036, 0.052];
  const INSIDE_COLOUR = `vec3( ${INSIDE_RGB.join(", ")} )`;
  function seeThrough(material) {
    const face = material.opacity.toFixed(3);
    material.envMapIntensity = 1.4;
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>
// (three draws a blended double-sided pane in two passes, the back faces first with the winding flipped: there the
// faces turned away from the camera are the ones GL calls front)
#ifdef FLIP_SIDED
bool paneInside = gl_FrontFacing;
#else
bool paneInside = ! gl_FrontFacing;
#endif
if ( paneInside ) diffuseColor.rgb = ${INSIDE_COLOUR};`)
        .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
if ( paneInside ) { roughnessFactor = 0.9; metalnessFactor = 0.0; }`)
        .replace("#include <opaque_fragment>", `float glassFacing = clamp( abs( dot( normalize( vViewPosition ), normal ) ), 0.0, 1.0 );
diffuseColor.a = paneInside ? ${INSIDE_ALPHA.toFixed(3)} : mix( ${EDGE_ALPHA.toFixed(3)}, ${face}, glassFacing );
#include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => `car-glass-${face}`;
  }

  // The clear coat over a car's painted finishes (Effects.coat; a tool that draws a car alone has none)
  const lacquered = (material) => typeof Effects !== "undefined" && Effects.lacquered(material);
  const coat = (material, mask) => {
    if (typeof Effects !== "undefined") Effects.coat(material, mask);
  };

  // A node of a model as one object at the node's place
  function part(model, name, finish, parent) {
    const primitives = model.meshes.get(name);
    if (!primitives) throw new Error(`model lacks the part ${name}`);
    const meshes = primitives.map(({ geometry, material }) => {
      const mesh = new THREE.Mesh(geometry, finish(material));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return mesh;
    });
    const object = meshes.length === 1 ? meshes[0] : new THREE.Group().add(...meshes);
    object.name = name;
    object.position.copy(model.places.get(name));
    parent.add(object);
    return object;
  }

  // A node with its far level where the file has one, under a THREE.LOD that
  // the renderer switches by the camera's distance; returns the near level
  function levels(model, name, finish, parent) {
    if (!model.meshes.has(`${name}_far`)) return part(model, name, finish, parent);
    const lod = new THREE.LOD();
    lod.name = name;
    const near = part(model, name, finish, lod);
    lod.addLevel(near, 0);
    lod.addLevel(part(model, `${name}_far`, finish, lod), FAR_M);
    if (typeof ModelFade !== "undefined") ModelFade.lod(lod);
    parent.add(lod);
    return near;
  }

  // One geometry of `pieces` ([{geometry, matrix, material}]), its finishes in the vertices: `color` the finish's colour
  // on the baked occlusion, `surface` its roughness, metalness and clear coat. A pane is the dark cabin seen through it
  function mergeGeometry(pieces) {
    const count = pieces.reduce((n, { geometry }) => n + geometry.attributes.position.count, 0);
    const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), color = new Float32Array(count * 3), surface = new Float32Array(count * 3);
    const index = [], v = new THREE.Vector3(), turn = new THREE.Matrix3();
    let at = 0;
    for (const { geometry, matrix, material } of pieces) {
      const { position: p, normal: n, color: c } = geometry.attributes;
      const tint = material.transparent ? INSIDE_RGB : [material.color.r, material.color.g, material.color.b];
      turn.getNormalMatrix(matrix);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(matrix).toArray(position, (at + i) * 3);
        v.fromBufferAttribute(n, i).applyMatrix3(turn).normalize().toArray(normal, (at + i) * 3);
        for (let k = 0; k < 3; k++) color[(at + i) * 3 + k] = tint[k] * (c ? [c.getX(i), c.getY(i), c.getZ(i)][k] : 1);
        surface[(at + i) * 3] = material.roughness;
        surface[(at + i) * 3 + 1] = material.metalness;
        surface[(at + i) * 3 + 2] = lacquered(material) ? 1 : 0;
      }
      const list = geometry.index;
      for (let i = 0; i < (list ? list.count : p.count); i++) index.push(at + (list ? list.getX(i) : i));
      at += p.count;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
    geometry.setAttribute("surface", new THREE.BufferAttribute(surface, 3));
    geometry.setIndex(index);
    // (the finishes' colours are linear: Graphics.fixColorSpaces leaves them alone)
    geometry.userData.linearColors = true;
    return geometry;
  }

  let finishes = null;
  function mergedFinish() {
    if (finishes) return finishes;
    finishes = new THREE.MeshStandardMaterial({ name: "car_far", vertexColors: true });
    finishes.userData.shared = true;
    finishes.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 surface;\nvarying vec3 vSurface;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurface = surface;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSurface;")
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vSurface.x;")
        .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vSurface.y;");
    };
    finishes.customProgramCacheKey = () => "car-far-2";
    coat(finishes, "vSurface.z");
    return finishes;
  }

  // A kind's far level in the car's own frame: a geometry for each material the car or its lamps drive (the paint, the
  // roof, a lamp's glow) and one for all the rest. `places` is [{model, name, matrix}]
  function merged(style, places, key = style) {
    if (mergedOf.has(key)) return mergedOf.get(key);
    const buckets = new Map();
    for (const { model, name, matrix } of places) {
      for (const { geometry, material } of model.meshes.get(name)) {
        const own = material.name === "paint" || material.name === "paint_roof" || GLOW[material.name] || material.map;
        const key = own ? material.name : "";
        if (!buckets.has(key)) buckets.set(key, { source: own ? material : null, pieces: [] });
        // (a driven material brings its own colour)
        buckets.get(key).pieces.push({ geometry, matrix, material: own ? { color: { r: 1, g: 1, b: 1 }, roughness: 1, metalness: 0 } : material });
      }
    }
    const list = [...buckets.values()].map(({ source, pieces }) => ({ source, geometry: mergeGeometry(pieces) }));
    for (const { geometry } of list) geometry.userData.shared = true;
    mergedOf.set(key, list);
    return list;
  }

  // A car with wheels of its own (RiderCars, `car.ownWheels`: a file with the nodes wheel, wheel_far and caliper): the
  // kind's model with those in the place of its wheels
  const shod = (model, own) => (own ? { ...model, meshes: new Map([...model.meshes, ...own.meshes]), places: new Map([...model.places, ...own.places]) } : model);

  function swap(car, kindModel, far, people = null) {
    const model = shod(kindModel, car.ownWheels ? arrived.get(car.ownWheels) : null);
    const group = car.carGroup;
    const style = kind(car);
    const layout = LAYOUT[style];
    // The procedural body's own material, so the collision flash still finds it
    const paint = car.body.material;
    if (layout.paint) Object.assign(paint, layout.paint);
    const roof = new THREE.MeshStandardMaterial({ name: "paint_roof", color: car.roofColor === undefined ? car.color : car.roofColor, roughness: 0.25, metalness: 0.7, vertexColors: true });
    coat(paint);
    coat(roof);
    // The red lamps are the car's own: its brakes light them, near and far (Car.setBrakes)
    const tail = model.meshes.get("taillights").find(({ material }) => material.name === "taillight");
    if (!tail) throw new Error("car has no red lamps");
    const brakes = tail.material.clone();
    brakes.emissive.setHex(GLOW.taillight[0]);
    brakes.emissiveIntensity = car.brakeLamp ? car.brakeLamp.emissiveIntensity : GLOW.taillight[1];
    brakes.vertexColors = true;
    if (lacquered(brakes)) coat(brakes);
    const finishOf = (url) => (source) => {
      if (!shared.has(url)) shared.set(url, new Map());
      const own = shared.get(url);
      if (source.name === "paint") return paint;
      if (source.name === "paint_roof") return roof;
      if (source.name === "taillight") return brakes;
      if (!own.has(source.name)) {
        const material = source.clone();
        if (GLOW[source.name]) {
          material.emissive.setHex(GLOW[source.name][0]);
          material.emissiveIntensity = GLOW[source.name][1];
        }
        // The baked occlusion rides in the vertex colours
        material.vertexColors = true;
        // A pane faces out of the car, so from inside the far side's glass would be culled and the cabin would open
        // onto the scenery with nothing in its windows; drawn from both faces (three draws the back faces first) the
        // far side tints what is seen through it, as a window seen through the near one
        if (material.transparent) material.side = THREE.DoubleSide;
        // (an open car has no cabin behind its pane to be dark)
        if (material.transparent && !layout.open) seeThrough(material);
        if (lacquered(material)) coat(material);
        material.userData.shared = true;
        own.set(source.name, material);
      }
      return own.get(source.name);
    };
    const finish = finishOf(CARS[style] + (car.ownWheels || ""));

    // Built whole before anything is removed: a model that lacks a part
    // throws here and the procedural car stays as it was
    const fresh = new THREE.Group();
    fresh.name = "carModel";
    fresh.position.y = -HUB;
    const shell = levels(model, "body", finish, fresh);
    part(model, "headlights", finish, fresh);
    part(model, "taillights", finish, fresh);
    let body = null;
    shell.traverse((object) => {
      if (!body && object.isMesh && object.material === paint) body = object;
    });
    if (!body) throw new Error("car body has no painted part");
    const lamps = {};
    for (const [field, name] of Object.entries(INDICATORS)) {
      const was = car[field].material;
      lamps[field] = part(model, name, (source) => {
        const material = source.clone();
        material.vertexColors = true;
        // It carries on from the blink or the braking it was in
        material.emissive.copy(was.emissive);
        material.emissiveIntensity = was.emissiveIntensity;
        return material;
      }, fresh);
    }
    // One wheel in the file, facing the car's left; the right-hand pair are
    // turned about inside the hub group Car spins
    const hubs = layout.tyre === HUB && !LATER.has(style) ? car.wheels.map((old) => [old.position, old.rotation])
      : layout.axles.flatMap((z) => [1, -1].map((side) => [new THREE.Vector3(side * (z < 0 && layout.trackRear || layout.track), layout.tyre - HUB, z), new THREE.Euler()]));
    const wheels = hubs.map(([position, rotation]) => {
      const hub = new THREE.Group();
      hub.position.copy(position);
      hub.rotation.copy(rotation);
      const near = levels(model, "wheel", finish, hub);
      const wheel = near.parent === hub ? near : near.parent;
      for (const level of wheel.isLOD ? wheel.children : [wheel]) level.position.set(0, 0, 0);
      if (position.x < 0) wheel.rotation.y = Math.PI;
      return hub;
    });
    // A brake's caliper stands while its wheel turns: at the front edge of a rear disc, and at the rear edge of a front one
    const calipers = model.meshes.has("caliper") ? hubs.map(([position]) => {
      const at = new THREE.Group();
      at.position.copy(position);
      const block = part(model, "caliper", finish, at);
      block.position.set(0, 0, 0);
      if (position.x > 0) block.rotation.x = position.z > 0 ? Math.PI : 0;
      else block.rotation[position.z > 0 ? "y" : "z"] = Math.PI;
      return at;
    }) : [];
    // The people in it, in the near level: past MERGED_M the panes are dark (js/people.js)
    const wave = people ? People.seat(people, style, car.look || 0, fresh) : null;
    // Seen-through glass casts no shadow: the sun comes in through the windows
    fresh.traverse((object) => {
      if (object.isMesh && object.material.transparent) object.castShadow = false;
    });
    // A kind with a far file: the model near, the far file's one part past farM (three's LOD, switched as it draws)
    // Any other kind is its own model again, merged past MERGED_M. Its indicators stay its own
    const near = new THREE.Group().add(fresh, ...wheels, ...calipers);
    const distant = new THREE.Group();
    const down = new THREE.Vector3(0, -HUB, 0);
    const placed = (from, name) => ({ model: from, name, matrix: new THREE.Matrix4().setPosition(from.places.get(name).clone().add(down)) });
    const levelOf = (name) => (model.meshes.has(`${name}_far`) ? `${name}_far` : name);
    const places = far ? [placed(far, "far")] : [placed(model, levelOf("body")), placed(model, "headlights"), placed(model, "taillights"),
      ...hubs.map(([position, rotation]) => ({ model, name: levelOf("wheel"),
        matrix: new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation.x, rotation.y + (position.x < 0 ? Math.PI : 0), rotation.z)), new THREE.Vector3(1, 1, 1)) }))];
    const farFinish = far ? finishOf(layout.far) : finish;
    const parts = merged(style, places, style + (car.ownWheels || "")).map(({ source, geometry }) => new THREE.Mesh(geometry, source ? farFinish(source) : mergedFinish()));
    if (!far) for (const lamp of Object.values(lamps)) {
      const twin = lamp.clone();
      twin.position.y -= HUB;
      parts.push(twin);
    }
    for (const mesh of parts) mesh.traverse((object) => { object.castShadow = object.receiveShadow = true; });
    distant.add(...parts);
    const lod = new THREE.LOD();
    lod.name = "carLevels";
    lod.addLevel(near, 0);
    lod.addLevel(distant, far ? layout.farM : MERGED_M);
    // (both levels are drawn while the one goes over to the other: js/world/modelfade.js)
    if (typeof ModelFade !== "undefined") ModelFade.lod(lod);

    for (const child of [...group.children]) {
      group.remove(child);
      child.traverse((object) => {
        if (!object.isMesh) return;
        object.geometry.dispose();
        if (object.material !== paint) object.material.dispose();
      });
    }
    paint.vertexColors = true;
    paint.needsUpdate = true;
    group.add(lod);
    Object.assign(car, lamps, { brakeLamp: brakes, body, wheels, cabin: null, kind: style, calipers, wheelRadius: layout.tyre, modelled: true, waveArm: wave });
  }

  // Swaps the car's procedural model for the modelled one. Returns true if
  // it did so at once, otherwise a promise of whether it did in the end
  // (false: the file failed, the car was removed first, or the swap is held
  // until the car next wraps round the leg, out of sight).
  function dress(car) {
    const url = CARS[kind(car)], ownUrl = car.ownWheels || null;
    const farUrl = LAYOUT[kind(car)].far;
    // (a car whose people did not load drives empty)
    const peopleUrl = typeof People !== "undefined" ? People.FILE : null;
    const folk = () => (peopleUrl && arrived.get(peopleUrl)) || null;
    const attempt = () => {
      try {
        if (farUrl && !arrived.has(farUrl)) throw new Error(`${farUrl} has not arrived`);
        apart(() => swap(car, arrived.get(url), farUrl ? arrived.get(farUrl) : null, folk()));
        return true;
      } catch (error) {
        console.error(`CarModels: a ${kind(car)} keeps its procedural model:`, error);
        return false;
      }
    };
    if (arrived.has(url) && (!ownUrl || arrived.has(ownUrl)) && (!farUrl || arrived.has(farUrl)) && (!peopleUrl || arrived.has(peopleUrl))) return attempt();
    return Promise.all([url, ...(farUrl ? [farUrl] : []), ...(ownUrl ? [ownUrl] : [])].map((file) => (arrived.has(file) ? null : load(file))).concat(peopleUrl && !arrived.has(peopleUrl) ? load(peopleUrl).catch((error) => {
      console.error("CarModels: the people did not load; the cars drive empty:", error);
      arrived.set(peopleUrl, null);
    }) : [])).then(() => {
      if (!car.carGroup.parent) return false;
      // update() has run: the car is on the road and may be in view
      if (car.wheelRotation) {
        car.modelWaiting = attempt;
        return false;
      }
      return attempt();
    }).catch((error) => {
      console.error(`CarModels: a ${kind(car)} keeps its procedural model:`, error);
      return false;
    });
  }

  // Resolves once every kind's file is in
  const everyFile = () => { preload(); return all; };

  // The files of one kind, with a car's own wheels: for a car that is about to be driven
  const want = (style, own = null) => Promise.all([CARS[style], ...(own ? [own] : [])].map((url) => load(url).catch((error) => console.error(`CarModels: ${url} did not load:`, error))));

  return { dress, preload, everyFile, want, WARM, LATER, kind, mergeGeometry, mergedFinish, CARS, LAYOUT, VANS, PAINTS, FAR_M, MERGED_M, HUB };
})();

// In the page the downloads start with the menu; a test loads what it needs
if (typeof window !== "undefined" && typeof fetch === "function") CarModels.preload();
