// The Blender-made bikes and rider (tools/blender/bike_*.py, rider.py and
// tools/blender/bikes, built into assets/bikes and assets/bikes/detail) in
// place of the parts Vehicle builds from primitives. Vehicle.createMesh
// builds its procedural model first, which stands in while the file loads,
// and then calls BikeModels.dress(): with the files already in, the swap is
// immediate; otherwise it happens when they arrive, or at the next reset if
// the bike is being ridden by then. A file that fails leaves the procedural
// model. Only the files of a bike that is shown are fetched: nothing loads
// with the menu, and the rider select fetches the bike it shows.
//
// The swap keeps Vehicle's contract: the same named parts (wheels, discs,
// forks, bar, lights, rider and limbs), the same paint material on
// this.frame for the crash and wheelie tints, and the rider seated from the
// bike's own grip, peg and seat marks. A detailed bike brings its own axles
// (vehicle.axles), which the wheel spin and the wheelie pivot read, its own
// colours and its own luggage. Physics, handling and the camera read none of it.
//
// The touring crew (AIMotorcycle, js/traffic.js) are the other characters:
// each rides its own bike from that bike's far file (assets/bikes/far, one
// light level made from the detail file by tools/blender/far.py) and wears
// its own first outfit on the light rider (rider_far.glb). A vehicle made
// with { model: 'far' } is drawn from its file's farthest level once that file
// is in memory (standIn); the menu draws none: it shows its one rider in the
// detailed files alone (Game.buildShowcaseBike).
const BikeModels = (() => {
  // The file of each procedural kind of bike (Vehicle.BIKES). These were
  // written with +x on the rider's right, so they are mirrored like the
  // procedural bike (Vehicle.mirrorParts).
  const MODELS = {
    sport: "assets/bikes/sport.glb",
    adventure: "assets/bikes/adventure.glb",
    scooter: "assets/bikes/scooter.glb",
    dirt: "assets/bikes/dirt.glb",
    naked: "assets/bikes/naked.glb",
  };
  // The bikes only the traffic rides and that stand at the stops (js/traffic.js, tools/blender/bikes/cruisers.py): a far
  // file each, no detailed one, since nobody can choose them
  const ROAD = Object.fromEntries(Object.entries({
    road20_cruiser: { torsoLean: 0.1, kneeOut: 0.07, kneeForward: 0.2 },
    road21_bobber: { torsoLean: -0.02, kneeOut: 0.08, kneeForward: 0.24 },
    road22_bagger: { torsoLean: 0.02, kneeOut: 0.09, kneeForward: 0.28 },
    road23_softail: { torsoLean: 0.0, kneeOut: 0.09, kneeForward: 0.28 },
  }).map(([id, pose]) => [id, { id, kind: "naked", far: `assets/bikes/road/${id}.glb`, pose }]));
  const KINDS = Object.fromEntries(Object.entries(MODELS).map(([id, file]) => [id, { id, file, mirror: true }]));
  // The file each character's first bike is read from, by character id
  const BIKES = Object.fromEntries(CHARACTERS.map((character) => [character.id, entry(Vehicle.bikeOf(character)).file]));
  const RIDER = "assets/bikes/rider.glb";
  // Every node of the rider again, light: the crew's rider and a stand-in's
  const RIDER_FAR = "assets/bikes/rider_far.glb";
  const RIDERS = [RIDER, RIDER_FAR];
  // Joint to joint, as tools/blender/rider.py models each limb
  const LENGTHS = { upper_arm: 0.31, forearm: 0.3, thigh: 0.42, shin: 0.42 };
  // Glow of the lit materials, which the reader does not take from the file
  const GLOW = { signal: [0x9a5500, 0.4], reflector: [0x550000, 0.5] };
  // A detailed bike's own colour on these, and the lighting of the palette's
  // material of that name (the lit lens, the see-through screen, the dash)
  const LIT = ["headlight", "glass", "dash"];
  // Beyond this many metres from the camera a detailed bike draws its lod1
  const FAR = 30;
  // Where the hip sits over a seat mark (the top of the seat): the pelvis
  // and the seat's padding under it
  const HIP = 0.12;

  // What is known of a bike, by BIKE_MODELS id or kind
  function entry(id) {
    return BIKE_MODELS[id] || ROAD[id] || KINDS[id] || KINDS.sport;
  }

  // Parsed files, once they are in and made ready (prepare)
  const arrived = new Map();

  function load(url) {
    return SceneAssets.loadModel(url).then((model) => {
      if (!arrived.has(url)) arrived.set(url, RIDERS.includes(url) ? model : prepare(model, url));
      return arrived.get(url);
    });
  }

  function file(vehicle) {
    return entry(vehicle.model || vehicle.bike).file;
  }

  // The bike a character rides in the crew: its `crewBike`, else its first
  function crewBike(character) {
    return Vehicle.crewBikeOf(character);
  }

  // Starts the downloads a ride needs: the rider, the light rider, and each
  // character's first bike and the bike it rides in the crew, each with its far file,
  // or the bikes named. The menu calls none of it.
  function preload(ids = CHARACTERS.flatMap((character) => [Vehicle.bikeOf(character), crewBike(character)])) {
    const urls = new Set([RIDER, RIDER_FAR, ...ids.map((id) => entry(id).file), ...ids.map((id) => entry(id).far).filter(Boolean)]);
    return Promise.all([...urls].map((url) => load(url).catch((error) => {
      console.error(`BikeModels: ${url} did not load; its bike keeps the procedural model:`, error);
      return null;
    })));
  }

  // The files the touring crew rides in (each character's first bike's far file and the light rider), fetched while a
  // world's loading screen is up: with them in, BikeModels.crew dresses each rider as it is made, so the ride starts
  // with the crew on their own bikes. Fetched when the crew was made, they arrived as the group set off bunched up
  // and the riders changed from the procedural bike to their own in plain sight (the owner, 2026-11-23)
  function preloadCrew() {
    const urls = new Set([RIDER_FAR, ...CHARACTERS.map((character) => entry(crewBike(character)).far).filter(Boolean)]);
    return Promise.all([...urls].map((url) => load(url).catch((error) => {
      console.error(`BikeModels: ${url} did not load; its crew rider keeps the procedural bike:`, error);
      return null;
    })));
  }

  // A bike file as its levels of detail ([lod0, lod1], or the file alone
  // when it has no groups), each { meshes, places }, done once per file and
  // in place: mirrored where its entry says so, and each wheel's pivot moved
  // onto its axle (the middle of its tyre), where a file put it elsewhere
  function prepare(model, url) {
    // A far file keeps the handedness of the detail file it was made from
    const known = [...Object.values(BIKE_MODELS), ...Object.values(ROAD), ...Object.values(KINDS)].find((bike) => bike.file === url || bike.far === url);
    const levels = model.groups && model.groups.has("lod0") ? ["lod0", "lod1"].filter((name) => model.groups.has(name)).map((name) => model.groups.get(name)) : [model];
    for (const level of levels) {
      if (known && known.mirror) mirror(level);
      for (const name of ["wheel_rear", "wheel_front"]) centre(level, name);
    }
    return { levels, url };
  }

  // A level's geometry and places mirrored across x, its triangles turned
  // back to face outward
  function mirror(level) {
    const done = new Set();
    for (const primitives of level.meshes.values()) {
      for (const { geometry } of primitives) {
        if (done.has(geometry)) continue;
        done.add(geometry);
        const position = geometry.attributes.position;
        for (let i = 0; i < position.count; i++) position.setX(i, -position.getX(i));
        const normal = geometry.attributes.normal;
        if (normal) {
          const array = normal.array;
          const limit = array instanceof Int8Array ? 127 : array instanceof Int16Array ? 32767 : Infinity;
          for (let i = 0; i < normal.count; i++) array[i * normal.itemSize] = Math.min(limit, -array[i * normal.itemSize]);
        }
        const index = geometry.index;
        if (index) {
          for (let i = 0; i < index.count; i += 3) {
            const b = index.getX(i + 1);
            index.setX(i + 1, index.getX(i + 2));
            index.setX(i + 2, b);
          }
        } else {
          for (const attribute of Object.values(geometry.attributes)) {
            const size = attribute.itemSize;
            const array = attribute.array;
            for (let i = 0; i < attribute.count; i += 3) {
              for (let c = 0; c < size; c++) {
                const t = array[(i + 1) * size + c];
                array[(i + 1) * size + c] = array[(i + 2) * size + c];
                array[(i + 2) * size + c] = t;
              }
            }
          }
        }
        position.needsUpdate = true;
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
      }
    }
    for (const place of level.places.values()) place.x = -place.x;
  }

  // The wheel's pivot onto the middle of its tyre, its geometry moved the other way
  function centre(level, name) {
    const primitives = level.meshes.get(name);
    if (!primitives) return;
    const place = level.places.get(name);
    const box = new THREE.Box3();
    for (const { geometry } of primitives) box.union(geometry.boundingBox);
    const mid = box.getCenter(new THREE.Vector3());
    if (Math.abs(mid.y) < 1e-4 && Math.abs(mid.z) < 1e-4) return;
    for (const { geometry } of primitives) {
      geometry.translate(0, -mid.y, -mid.z);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
    }
    place.y += mid.y;
    place.z += mid.z;
  }

  // A wheel's axle and radius, [y, z, radius], from the drawn level
  function axle(level, name) {
    const box = new THREE.Box3();
    for (const { geometry } of level.meshes.get(name)) box.union(geometry.boundingBox);
    const place = level.places.get(name);
    return [place.y, place.z, (box.max.y - box.min.y) / 2];
  }

  const camel = (name) => name.replace(/_(.)/g, (match, letter) => letter.toUpperCase());

  // One material per name for one bike. On a procedural kind's file the
  // character's paint, its dark shade and its accent are the palette's own
  // (so Vehicle's tints still reach them); the palette's other finishes are
  // used where a name matches, and anything else is the file's colour. A
  // detailed bike keeps every colour of its file, in materials of its own
  // (its paint is the one the tints reach), lit as the palette lights the
  // headlight, the screen and the dash.
  function finishes(vehicle, keep) {
    const palette = vehicle.palette;
    const made = new Map();
    return (source) => {
      const name = source.name;
      if (!made.has(name)) {
        let material = keep ? null : name === "seat" ? palette.leather : palette[camel(name)];
        if (!material || !material.isMaterial) {
          material = source.clone();
          const lit = keep && LIT.includes(name) ? palette[name] : null;
          if (lit) {
            material.emissive.copy(lit.emissive);
            material.emissiveIntensity = lit.emissiveIntensity;
            material.transparent = lit.transparent;
            material.opacity = lit.opacity;
            material.side = lit.side;
          }
          if (GLOW[name]) {
            material.emissive.setHex(GLOW[name][0]);
            material.emissiveIntensity = GLOW[name][1];
          }
        }
        // The baked occlusion rides in the vertex colours
        material.vertexColors = true;
        material.needsUpdate = true;
        made.set(name, material);
      }
      return made.get(name);
    };
  }

  // A node of one level as one object at the node's place: the mesh itself
  // when it has one material, a group of meshes when it has several
  function node(level, name, finish) {
    const primitives = level.meshes.get(name);
    if (!primitives) throw new Error(`model lacks the part ${name}`);
    const meshes = primitives.map(({ geometry, material }) => {
      const mesh = new THREE.Mesh(geometry, finish(material));
      mesh.castShadow = !mesh.material.transparent;
      mesh.receiveShadow = true;
      return mesh;
    });
    const object = meshes.length === 1 ? meshes[0] : new THREE.Group().add(...meshes);
    // (a part's own primitives, which nothing but the part holds: merge may join them)
    if (meshes.length > 1) object.userData.primitives = true;
    object.name = name;
    object.position.copy(level.places.get(name));
    return object;
  }

  // A part of a bike file in `parent`: its first level alone, or every level
  // under one THREE.LOD (which the renderer switches by the distance to the
  // camera) at the first level's place. `single` keeps the first level
  // alone, for a part whose material Vehicle reads off it (the brake lens).
  function part(model, name, finish, parent, single = false) {
    const levels = model.levels || [model];
    const near = node(levels[0], name, finish);
    let object = near;
    if (!single && levels.length > 1 && levels[1].meshes.has(name)) {
      object = new THREE.LOD();
      object.name = name;
      object.position.copy(near.position);
      near.position.set(0, 0, 0);
      const far = node(levels[1], name, finish);
      far.position.sub(object.position);
      object.addLevel(near, 0);
      object.addLevel(far, FAR);
      if (typeof ModelFade !== "undefined") ModelFade.lod(object);
    }
    parent.add(object);
    return object;
  }

  const meshOf = (object, material) => {
    let found = null;
    object.traverse((o) => {
      if (!found && o.isMesh && o.material === material) found = o;
    });
    return found;
  };

  const joint = Vehicle.joint;

  // The rider, seated where Vehicle.buildVariantRider seats its capsules:
  // the same torso lean, hands on the bike's grips and feet on its pegs (the
  // model's own marks). Elbows and knees fall where limbs of a fixed length
  // put them, rather than midway, so an arm or a leg is not shrunk to fit.
  function seat(spec, level, model) {
    const colour = (hex, roughness, metalness, extra) => new THREE.MeshStandardMaterial({ color: hex, roughness, metalness, vertexColors: true, ...extra });
    // Gear a spec leaves out takes the colour that part had before it was
    // a material of its own (Vehicle.buildVariantRider)
    const glove = spec.gloveColor ?? 0x101014;
    const pantsAccent = spec.pantsAccent ?? spec.suitAccent;
    const visor = spec.visorColor ?? 0x0e1218;
    const wear = {
      suit: colour(spec.suitColor, spec.suitRoughness ?? 0.85, 0),
      suit_accent: colour(spec.suitAccent, 0.6, 0.15),
      suit_trim: colour(spec.suitTrim ?? spec.suitAccent, 0.6, 0.15),
      suit_patch: colour(spec.suitPatch ?? spec.suitAccent, 0.6, 0.15),
      glove: colour(glove, 0.9, 0),
      glove_accent: colour(spec.gloveAccent ?? glove, 0.8, 0.05),
      pants: colour(spec.pantsColor ?? spec.suitColor, 0.85, 0),
      pants_accent: colour(pantsAccent, 0.6, 0.15),
      pants_trim: colour(spec.pantsTrim ?? pantsAccent, 0.6, 0.15),
      boot: colour(spec.bootColor ?? glove, 0.9, 0),
      boot_accent: colour(spec.bootAccent ?? spec.suitAccent, 0.6, 0.15),
      sole: colour(0x0c0c0e, 0.9, 0),
      helmet: colour(spec.helmetColor, spec.helmetRoughness ?? 0.12, 0.35, { envMapIntensity: 1.8 }),
      helmet_accent: colour(spec.helmetAccent, 0.2, 0.4),
      helmet_trim: colour(spec.helmetTrim ?? spec.helmetAccent, 0.2, 0.45),
      backpack: colour(spec.backpackColor ?? spec.suitColor, 0.8, 0.05),
      neck: colour(spec.neckColor ?? spec.suitColor, 0.95, 0),
      visor: colour(visor, 0.06, 0.45, { envMapIntensity: 2.0 }),
      visor_accent: colour(spec.visorAccent ?? visor, 0.06, 0.45, { envMapIntensity: 2.0 }),
    };
    const finish = (source) => wear[source.name] || wear.suit;
    const cloth = new Set(typeof RiderDetail !== "undefined" ? RiderDetail.CLOTH.map((name) => wear[name]) : []);
    // A part in the cut the outfit names (`<part>_<style>`), under the part's
    // plain name, which is what the rest of the game finds it by
    const worn = (name, style, parent) => {
      const object = part(model, style ? `${name}_${style}` : name, finish, parent);
      object.name = name;
      return object;
    };
    // The rider's size against the model's. The hip stays on the seat: the
    // torso grows up from it, and the shoulders and the head go with it.
    const tall = (spec.build && spec.build.height) || 1;
    const wide = (spec.build && spec.build.width) || 1;
    const girth = 1 + (wide - 1) * 0.6;
    const rise = 0.17 * (tall - 1);

    const rider = new THREE.Group();
    rider.name = "rider";
    // A limb between two joints: its length along the line, its outer side
    // (the elbow, the kneecap) turned toward `out`
    const limb = (name, style, from, to, out) => {
      const object = worn(name, style, rider);
      const along = new THREE.Vector3().subVectors(to, from);
      const length = along.length();
      along.normalize();
      const front = out.clone().addScaledVector(along, -out.dot(along));
      if (front.lengthSq() < 1e-8) front.set(0, 0, 1).addScaledVector(along, -along.z);
      front.normalize();
      const across = new THREE.Vector3().crossVectors(along, front);
      object.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, along, front));
      object.position.addVectors(from, to).multiplyScalar(0.5);
      object.scale.set(girth, length / LENGTHS[name], girth);
      return object;
    };
    const lean = spec.torsoLean;
    const up = new THREE.Vector3(0, Math.cos(lean), Math.sin(lean));
    const ahead = new THREE.Vector3(0, -Math.sin(lean), Math.cos(lean));
    const onTorso = (object) => {
      object.rotation.x = lean;
      object.scale.set(wide, tall, 1 + (wide - 1) * 0.5);
      object.position.copy(up).multiplyScalar(rise);
    };
    onTorso(worn("torso", spec.torsoStyle, rider));
    if (spec.style === "race") onTorso(part(model, "hump", finish, rider));
    if (spec.backpackColor != null) onTorso(part(model, "backpack", finish, rider));
    if (spec.neckColor != null) onTorso(part(model, "neck", finish, rider));
    // A mark on the back of the jacket, for a kit that names one
    if (spec.backStyle) {
      const back = part(model, `back_${spec.backStyle}`, finish, rider);
      back.name = "back";
      onTorso(back);
    }

    // The head looks up the road rather than down the tank
    const head = new THREE.Group();
    head.name = "head";
    head.position.copy(up).multiplyScalar(0.375 * tall + rise).addScaledVector(ahead, 0.03);
    // (a cyclist's looks level as it rides: whoever walks or stands it up then turns a level head, as a helmet's is)
    head.rotation.x = spec.figure ? 0 : lean * 0.45;
    rider.add(head);
    const helmet = worn("helmet", spec.helmetStyle, head);
    if (spec.style === "mx" || spec.style === "adv") part(model, "peak", finish, head);

    const base = new THREE.Vector3(0, spec.y, spec.z);
    const grip = level.places.get("grip");
    const peg = level.places.get("peg");
    if (!grip || !peg) throw new Error("bike lacks its grip or peg mark");
    const limbs = {};
    const arms = {};
    const legs = {};
    // (a cyclist's own joints on a bicycle, which the body drawn over this shape follows: Pedals.clothe)
    const own = spec.figure, joined = (pair, side) => pair[side].clone().sub(base);
    if (own) head.position.copy(own.neck).sub(base);
    for (const side of [-1, 1]) {
      const shoulder = own ? joined(own.shoulder, side) : up.clone().multiplyScalar(0.165 * tall + rise).setX(side * 0.172 * wide);
      // A mirrored file has its marks on the other side: either side will do
      const hand = own ? joined(own.wrist, side) : new THREE.Vector3(side * Math.abs(grip.x), grip.y, grip.z).sub(base);
      const elbow = own ? joined(own.elbow, side) : joint(shoulder, hand, LENGTHS.upper_arm * tall, LENGTHS.forearm * tall, new THREE.Vector3(side * (0.5 + spec.elbowOut * 4), -0.7, -0.3));
      const bend = elbow.clone().sub(shoulder.clone().add(hand).multiplyScalar(0.5)).normalize();
      const upper = limb("upper_arm", spec.upperArmStyle, shoulder, elbow, bend);
      const lower = limb("forearm", spec.forearmStyle, elbow, hand, bend);
      const glove = worn("glove", spec.gloveStyle, rider);
      glove.position.copy(hand);
      arms[side] = Vehicle.rigLimb({ root: shoulder, mid: elbow, end: hand, pieces: [[upper, "root", "mid"], [lower, "mid", "end"]], carried: { end: [glove] } });

      // The boot stands on the peg; the shin comes down into its ankle
      const sole = own ? joined(own.ankle, side).sub(new THREE.Vector3(0, 0.062, -0.022)) : new THREE.Vector3(side * Math.abs(peg.x), peg.y + 0.05, peg.z).sub(base);
      const ankle = sole.clone().add(new THREE.Vector3(0, 0.062, -0.022));
      const hip = own ? joined(own.hip, side) : up.clone().multiplyScalar(-0.17).setX(side * 0.09 * wide);
      // (a pose's kneeUp lifts the knee over the hip: the crouch on a bike that comes up to the rider's knees)
      const knee = own ? joined(own.knee, side) : joint(hip, ankle, LENGTHS.thigh * tall, LENGTHS.shin * tall, new THREE.Vector3(side * (0.06 + spec.kneeOut * 2), 0.3 + (spec.kneeUp || 0), 1));
      const fold = knee.clone().sub(hip.clone().add(ankle).multiplyScalar(0.5)).normalize();
      const thigh = limb("thigh", spec.thighStyle, hip, knee, fold);
      const shin = limb("shin", spec.shinStyle, knee, ankle, fold);
      const boot = worn("boot", spec.bootStyle, rider);
      boot.position.copy(sole);
      boot.rotation.x = 0.1;

      limbs[side] = { upper, lower, thigh };
      legs[side] = Vehicle.rigLimb({ rider, root: hip, mid: knee, end: ankle, pieces: [[thigh, "root", "mid"], [shin, "mid", "end"]], carried: { end: [boot] } });
    }
    if (spec.scarf != null) {
      const scarf = Vehicle.buildScarf(spec.scarf, lean, 0.27 * tall + rise);
      scarf.traverse((o) => {
        if (!o.isMesh) return;
        // Unshaded occlusion, as the rider's own parts carry baked
        const count = o.geometry.attributes.position.count;
        o.geometry.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(count * 3).fill(255), 3, true));
        o.material.vertexColors = true;
      });
      rider.add(scarf);
    }
    rider.traverse((o) => { if (o.isMesh && cloth.has(o.material)) o.userData.cloth = true; });
    return { rider, helmet, visor: meshOf(helmet, wear.visor), limbs, arms, legs };
  }

  // A detailed bike's rider: the character's spec in the bike's own pose,
  // the hip set on the seat (the file's seat mark, or the entry's), the
  // hands and feet on its grips and pegs as for every bike
  function pose(riderSpec, id, level, figure = null) {
    const known = BIKE_MODELS[id] || ROAD[id];
    if (!known) return riderSpec;
    const spec = { ...riderSpec, ...known.pose };
    const mark = level.places.get("seat");
    const [top, back] = mark ? [mark.y, mark.z] : known.seat;
    if (top === undefined) throw new Error(`${id} has no seat mark and no seat in its entry`);
    const lean = spec.torsoLean;
    spec.y = top + HIP + Math.cos(lean) * 0.17;
    spec.z = back + Math.sin(lean) * 0.17;
    if (figure) Object.assign(spec, { figure, torsoLean: figure.lean, y: figure.base.y, z: figure.base.z });
    const base = new THREE.Vector3(0, spec.y, spec.z);
    spec.hand = level.places.get("grip").clone().sub(base).toArray();
    spec.foot = level.places.get("peg").clone().sub(base).toArray();
    return spec;
  }

  // Puts the modelled bike and rider in the vehicle's group in place of
  // everything that was there (the procedural builder's parts, or a stand-in's).
  // `far` draws the file's farthest level alone, for a stand-in.
  function swap(vehicle, file, riderModel, far = false) {
    const group = vehicle.group;
    const palette = vehicle.palette;
    const known = entry(vehicle.model || vehicle.bike);
    const keep = !!known.keepFileColours;
    const bike = far ? { levels: [file.levels[file.levels.length - 1]] } : file;
    const level = bike.levels[0];
    // (the patches under the tyres are the bike's whatever it is drawn from: ContactShadow)
    const before = group.children.filter((child) => !child.userData.contactShadow);
    const kept = new Set(Object.values(palette).filter((value) => value && value.isMaterial));
    const finish = finishes(vehicle, keep);

    // Built whole before anything is removed: a model that lacks a part
    // throws here and the procedural bike stays as it was
    const fresh = new THREE.Group();
    const body = part(bike, "body", finish, fresh);
    const built = {
      rearWheel: part(bike, "wheel_rear", finish, fresh),
      frontWheel: part(bike, "wheel_front", finish, fresh),
      rearDisc: part(bike, "disc_rear", finish, fresh),
      frontDisc: part(bike, "disc_front", finish, fresh),
      leftFork: part(bike, "fork_left", finish, fresh),
      rightFork: part(bike, "fork_right", finish, fresh),
      handlebar: part(bike, "handlebar", finish, fresh),
    };
    // The dirt bike carries no headlight, modelled or procedural
    if (level.meshes.has("headlight")) built.headlight = part(bike, "headlight", finish, fresh);
    // Luggage is drawn on the bikes whose entry shows it, and can be hidden
    if (level.meshes.has("luggage")) {
      built.luggage = part(bike, "luggage", finish, fresh);
      built.luggage.visible = !!known.luggage;
    }
    // A bicycle's cranks and its two pedals
    const turning = known.pedal && level.meshes.has("crank") ? { crankset: part(bike, "crank", finish, fresh), pedalParts: { 1: part(bike, "pedal_left", finish, fresh), "-1": part(bike, "pedal_right", finish, fresh) } } : {};
    // The lens Vehicle.updateMesh lights under braking, on a material of its own
    const lens = new THREE.MeshStandardMaterial({ color: 0xc40b0b, emissive: 0x000000, emissiveIntensity: 0, roughness: 0.15, metalness: 0.2, vertexColors: true });
    built.brakeLight = part(bike, "brake_light", () => lens, fresh, true);
    const painted = level.meshes.get("body").find((primitive) => primitive.material.name === "paint");
    const paint = keep ? painted && finish(painted.material) : palette.paint;
    const frame = paint && meshOf(body, paint);
    if (!frame) throw new Error("bike body has no painted part");
    const figure = known.pedal && vehicle.pedals ? vehicle.pedals.figure() : null;
    const spec = pose(vehicle.riderSpec, vehicle.model, level, figure);
    const seated = seat(spec, level, riderModel);
    if (figure) {
      // (the body's own pose, which its skin was made in: where the bicycle seats it otherwise, a second shape sits in it)
      const rest = Pedals.rest(), own = figure === rest ? seated : seat({ ...spec, figure: rest, torsoLean: rest.lean, y: rest.base.y, z: rest.base.z }, level, riderModel);
      vehicle.pedals.clothe(seated.rider, own.rider, known.pedal && level.meshes.has("rider_helmet") ? part(bike, "rider_helmet", finish, fresh) : null);
    }
    else if (!far && typeof RiderDetail !== "undefined") RiderDetail.clothe(seated.rider);
    // A detailed bike turns on its own axles; a procedural kind's file was
    // made to the procedural bike's
    const axles = BIKE_MODELS[vehicle.model] ? { rear: axle(level, "wheel_rear"), front: axle(level, "wheel_front") } : vehicle.axles;

    // The new parts carry on from where the old ones were in their motion;
    // a detailed bike's rider sits where its own seat puts him
    const base = new THREE.Vector3(0, spec.y, spec.z);
    seated.rider.position.copy(vehicle.rider.position).add(base).sub(vehicle.riderBasePos || base);
    seated.rider.rotation.copy(vehicle.rider.rotation);
    // The front end's steer and spin are put back by Vehicle.steerFront from
    // the parts' rest pose (Vehicle.rigSteering, below)
    built.rearWheel.rotation.copy(vehicle.rearWheel.rotation);
    // Only the spin: the procedural disc is a cylinder stood on its side by a
    // quarter turn about z, which would lay the modelled disc flat
    built.rearDisc.rotation.x = vehicle.rearDisc.rotation.x;
    // The rider select may have put a flat material on every part by now
    const lit = vehicle.brakeLight.material;
    if (lit.emissive) {
      lens.emissive.copy(lit.emissive);
      lens.emissiveIntensity = lit.emissiveIntensity;
    }

    for (const child of before) {
      group.remove(child);
      child.traverse((object) => {
        if (!object.isMesh) return;
        object.geometry.dispose();
        if (!kept.has(object.material)) object.material.dispose();
      });
    }
    group.add(...fresh.children, seated.rider);

    if (keep) {
      // The file's paint is the bike's colour from here on: the tints work
      // from it and a reset restores it
      palette.paint = paint;
      vehicle.bikeColor = `0x${paint.color.getHexString()}`;
      vehicle.baseColorRGB = { r: paint.color.r, g: paint.color.g, b: paint.color.b };
    }
    if (vehicle.riderBasePos) vehicle.riderBasePos.copy(base);
    Object.assign(vehicle, built, turning, {
      figure,
      frame,
      fuelTank: frame,
      axles,
      riderSpec: spec,
      rider: seated.rider,
      helmet: seated.helmet,
      visor: seated.visor,
      // +x is the rider's left (Vehicle.LEFT)
      leftArm: seated.limbs[1].upper,
      rightArm: seated.limbs[-1].upper,
      leftForearm: seated.limbs[1].lower,
      rightForearm: seated.limbs[-1].lower,
      leftLeg: seated.limbs[1].thigh,
      rightLeg: seated.limbs[-1].thigh,
      arms: seated.arms,
      legs: seated.legs,
      footPlaced: false,
      modelled: true,
      far,
    });
    vehicle.rigSteering();
    if (vehicle.pedals) vehicle.pedals.stand(vehicle);
    if (vehicle.options && vehicle.options.joined && !far) join(vehicle);
    if (vehicle.onModel) vehicle.onModel(vehicle);
  }

  // Swaps the vehicle's procedural model for the modelled one. Returns true
  // if it did so at once, otherwise a promise of whether it did in the end
  // (false: a file failed, the vehicle was torn down first, or the swap is
  // held for the next reset because the bike is being ridden).
  function dress(vehicle) {
    const url = file(vehicle);
    const attempt = () => {
      try {
        swap(vehicle, arrived.get(url), arrived.get(RIDER));
        return true;
      } catch (error) {
        console.error(`BikeModels: ${vehicle.character.id} keeps its procedural model:`, error);
        return false;
      }
    };
    const body = vehicle.pedals && !Pedals.model ? Pedals.load() : null;
    if (arrived.has(url) && arrived.has(RIDER) && !body) return attempt();
    return Promise.all([load(url), load(RIDER), body]).then(() => {
      if (!vehicle.group.parent) return false;
      // update() has run: the bike is on the road in front of the player
      if (vehicle.prevRenderPos) {
        vehicle.modelWaiting = attempt;
        return false;
      }
      return attempt();
    }).catch((error) => {
      console.error(`BikeModels: ${vehicle.character.id} keeps its procedural model:`, error);
      return false;
    });
  }

  // The stand-in of a bike that is shown but not looked at (Vehicle, { model: 'far' }): the bike's own farthest
  // level and the light rider, when the bike's file is in memory. Nothing is fetched for it, so the first time a
  // bike is shown its procedural model stands (returns false), and from then on its own shape does.
  function standIn(vehicle) {
    const url = file(vehicle);
    const rider = arrived.get(RIDER_FAR) || arrived.get(RIDER);
    if (!BIKE_MODELS[vehicle.model] || !arrived.has(url) || !rider) return false;
    try {
      swap(vehicle, arrived.get(url), rider, true);
      return true;
    } catch (error) {
      console.error(`BikeModels: ${vehicle.character.id} keeps its procedural model:`, error);
      return false;
    }
  }

  // three takes the id of every object it makes from Math.random. A crew
  // swap happens when a file arrives or when a rider is out of sight, and
  // must not move the numbers Traffic draws next (as js/carmodels.js), so
  // three draws from a generator of its own while one runs.
  let seed = 0x7c2e51b9;
  const ids = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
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

  // A part's primitives joined into as few meshes as their look allows, each part one draw call or a few: a crew
  // rider was 50 to 59 meshes, and five of them were 280 of the 680 the Tremola's window drew at km 4, against its
  // cap of 800 with 120 kept free (tools/terrain-check.mjs world-budget). The parts stay as they are (each moves on
  // its own: the wheels spin, the limbs are rigged); only the meshes inside one part are joined. Primitives on one
  // material join as they are; those on plain materials take their colour, finish and glow into their vertices and share
  // one material for the whole of `root` (Finish). A material in `own` is read or changed later (the paint a collision
  // flashes, the lens a brake lights, the visor), and one that sees through is kept as it is: those join only with
  // primitives on the same material. Those with textures join where the textures are the same (a detailed bike has one set). The geometry is new: the riders on one bike share theirs
  const joins = new Map();
  const MAPS = ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap"], OTHER_MAPS = ["bumpMap", "emissiveMap", "alphaMap", "lightMap", "envMap", "displacementMap"];

  // A standard material whose roughness, metalness, share of the sky's light and clear coat (`finish`) and glow (`glow`) are each
  // vertex's own. A class, so that a clone keeps them (a ghost is drawn with see-through clones)
  let Finish = null;
  function finishClass() {
    const put = (text, from, to) => {
      if (!text.includes(from)) throw new Error(`BikeModels: three's standard shader has no ${from}`);
      return text.replaceAll(from, to);
    };
    return class extends THREE.MeshStandardMaterial {
      onBeforeCompile(shader) {
        shader.vertexShader = put(put(shader.vertexShader, "#include <common>", "#include <common>\nattribute vec4 finish;\nattribute vec3 glow;\nvarying vec4 vFinish;\nvarying vec3 vGlow;"),
          "#include <begin_vertex>", "#include <begin_vertex>\nvFinish = finish;\nvGlow = glow;");
        let text = put(shader.fragmentShader, "#include <common>", "#include <common>\nvarying vec4 vFinish;\nvarying vec3 vGlow;");
        text = put(text, "#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor *= vFinish.x;");
        text = put(text, "#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= vFinish.y;");
        text = put(text, "#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;");
        text = put(text, "#include <envmap_physical_pars_fragment>", put(THREE.ShaderChunk.envmap_physical_pars_fragment, "* envMapIntensity", "* envMapIntensity * vFinish.z"));
        shader.fragmentShader = text;
      }
      customProgramCacheKey() { return "bike-finish-2"; }
    };
  }

  function merge(root, own = new Set()) {
    const plain = (m) => m && m.isMeshStandardMaterial && !own.has(m) && !m.transparent && !m.alphaTest && !OTHER_MAPS.some((map) => m[map]);
    const maps = (m) => MAPS.map((map) => (m[map] ? m[map].uuid : "")).join() + (m.normalMap ? `${m.normalScale.x},${m.normalScale.y}` : "") + (m.aoMap ? m.aoMapIntensity : "");
    const keyOf = (mesh) => {
      const m = mesh.material;
      if (!plain(m)) return `own:${m.uuid}`;
      return ["look", m.side, m.flatShading, mesh.castShadow, mesh.receiveShadow, maps(m)].join(":");
    };
    const shared = new Map();
    const sharedOf = (m) => {
      const key = `${m.side}:${m.flatShading}:${maps(m)}`;
      if (!shared.has(key)) {
        Finish = Finish || finishClass();
        const one = new Finish({ color: 0xffffff, roughness: 1, metalness: 1, vertexColors: true, side: m.side, flatShading: m.flatShading });
        one.name = "joined";
        for (const map of MAPS) one[map] = m[map];
        one.normalScale.copy(m.normalScale);
        one.aoMapIntensity = m.aoMapIntensity;
        shared.set(key, one);
      }
      return shared.get(key);
    };
    const parts = [];
    root.traverse((o) => { if (o.userData.primitives) parts.push(o); });
    for (const group of parts) {
      const runs = new Map();
      for (const mesh of group.children) {
        if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.children.length || Array.isArray(mesh.material) || !mesh.visible) continue;
        const key = keyOf(mesh);
        if (!runs.has(key)) runs.set(key, []);
        runs.get(key).push(mesh);
      }
      for (const [key, list] of runs) {
        if (list.length < 2) continue;
        const bake = key.startsWith("look:");
        const material = bake ? sharedOf(list[0].material) : list[0].material;
        // (joined once for each set of primitives and colours: the riders on one bike, and the same outfit, share it)
        const id = list.map((m) => `${m.geometry.uuid}:${bake ? lookOf(m.material) : ""}`).join("|") + (bake ? ":bake" : "");
        if (!joins.has(id)) joins.set(id, joinGeometry(list, bake));
        const mesh = new THREE.Mesh(joins.get(id), material);
        // (what it was joined from: the files' geometry and the colours taken into it)
        mesh.userData.joined = { geometries: list.map((m) => m.geometry), colours: bake ? list.map((m) => m.material.color.getHex()) : [], looks: bake ? list.map((m) => m.material) : [] };
        mesh.castShadow = list[0].castShadow;
        mesh.receiveShadow = list[0].receiveShadow;
        for (const old of list) group.remove(old);
        group.add(mesh);
      }
    }
  }

  const lookOf = (m) => [typeof Effects !== "undefined" && Effects.lacquered(m), m.color.getHexString(), m.roughness, m.metalness, m.envMapIntensity, m.emissive.getHexString(), m.emissiveIntensity, !!m.vertexColors].join();

  // The player's own bike in a ride, joined as the crew's are: its two levels are 84 meshes in view and nearly as many
  // again in the shadow map. The bikes of the rider select stay apart: they are shaded material by material
  function join(vehicle) {
    const own = new Set([vehicle.frame, vehicle.fuelTank, vehicle.brakeLight, vehicle.visor].map((mesh) => mesh && mesh.material).filter(Boolean));
    const paint = vehicle.frame.material, visor = vehicle.visor && vehicle.visor.material;
    // (the helmet first, as the crew's: it is lacquered)
    apart(() => { merge(vehicle.helmet, own); merge(vehicle.group, own); });
    vehicle.frame = vehicle.fuelTank = meshOf(vehicle.group, paint);
    if (visor) vehicle.visor = meshOf(vehicle.helmet, visor);
  }

  // The meshes' geometry in their parent's space as one indexed geometry: position, normal and colour (the colour
  // times the material's own where `bake`, with its finish and glow; white where a mesh has none)
  function joinGeometry(list, bake) {
    let vertices = 0, indices = 0;
    for (const mesh of list) {
      const g = mesh.geometry;
      vertices += g.attributes.position.count;
      indices += g.index ? g.index.count : g.attributes.position.count;
    }
    const position = new Float32Array(vertices * 3), normal = new Float32Array(vertices * 3), color = new Float32Array(vertices * 3);
    const finish = bake ? new Float32Array(vertices * 4) : null, glow = bake ? new Float32Array(vertices * 3) : null;
    const index = new (vertices > 65535 ? Uint32Array : Uint16Array)(indices);
    const mapped = MAPS.some((map) => list[0].material[map]), uv = mapped ? new Float32Array(vertices * 2) : null;
    const v = new THREE.Vector3(), matrix = new THREE.Matrix4(), normals = new THREE.Matrix3(), tint = new THREE.Color();
    let at = 0, ix = 0;
    for (const mesh of list) {
      const g = mesh.geometry, m = mesh.material;
      mesh.updateMatrix();
      matrix.copy(mesh.matrix);
      normals.getNormalMatrix(matrix);
      if (!g.attributes.normal) g.computeVertexNormals();
      const pos = g.attributes.position, nor = g.attributes.normal;
      const col = m.vertexColors && g.attributes.color ? g.attributes.color : null;
      if (bake) tint.copy(m.color);
      else tint.setRGB(1, 1, 1);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(matrix);
        position.set([v.x, v.y, v.z], (at + i) * 3);
        v.fromBufferAttribute(nor, i).applyMatrix3(normals).normalize();
        normal.set([v.x, v.y, v.z], (at + i) * 3);
        const r = col ? col.getX(i) : 1, gg = col ? col.getY(i) : 1, b = col ? col.getZ(i) : 1;
        color.set([r * tint.r, gg * tint.g, b * tint.b], (at + i) * 3);
      }
      if (mapped) for (let i = 0; i < pos.count; i++) uv.set([g.attributes.uv.getX(i), g.attributes.uv.getY(i)], (at + i) * 2);
      const coat = typeof Effects !== "undefined" && Effects.lacquered(m) ? 1 : 0;
      if (bake) for (let i = at; i < at + pos.count; i++) {
        finish.set([m.roughness, m.metalness, m.envMapIntensity, coat], i * 4);
        glow.set([m.emissive.r * m.emissiveIntensity, m.emissive.g * m.emissiveIntensity, m.emissive.b * m.emissiveIntensity], i * 3);
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) index[ix++] = g.index.getX(i) + at;
      else for (let i = 0; i < pos.count; i++) index[ix++] = i + at;
      at += pos.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(position, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    out.setAttribute("color", new THREE.BufferAttribute(color, 3));
    if (mapped) out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    if (bake) {
      out.setAttribute("finish", new THREE.BufferAttribute(finish, 4));
      out.setAttribute("glow", new THREE.BufferAttribute(glow, 3));
    }
    out.setIndex(new THREE.BufferAttribute(index, 1));
    // (linear already: the files' colours are normalised bytes, read as linear, and a material's colour is linear;
    // Graphics.fixColorSpaces would decode float colours again)
    out.userData.linearColors = true;
    out.computeBoundingSphere();
    return out;
  }

  // What a crew rider's bike lights and sees through, on a far file's own colours
  function crewFinish(source) {
    const material = source.clone();
    if (source.name === "glass") Object.assign(material, { transparent: true, opacity: 0.32 });
    if (source.name === "headlight") Object.assign(material, { emissive: new THREE.Color(0xffffee), emissiveIntensity: 0.85 });
    if (GLOW[source.name]) {
      material.emissive.setHex(GLOW[source.name][0]);
      material.emissiveIntensity = GLOW[source.name][1];
    }
    material.vertexColors = true;
    return material;
  }

  // A touring-crew rider (AIMotorcycle) as its character: the character's
  // own bike from its far file, in the file's colours, with the light rider
  // in the character's first outfit and build, seated on the bike's own
  // marks. It keeps what AIMotorcycle drives: the wheels it spins, the frame
  // it flashes on a collision and the lens it lights under braking; and it
  // takes what Vehicle.holdRider needs to keep the hands and feet in place
  // while the rider leans (AIMotorcycle.leanRider). Riders on the same bike
  // share its geometry. At once, or before the bike first moves; a bike on
  // the road when its files arrive takes them when it is next out of sight
  // (bike.modelWaiting, which AIMotorcycle.update runs). The files are asked
  // for here and no earlier: with them asked for as a world starts,
  // world-budget once stood 70 000 over with twice the trees in the window
  // (taken to be the tree models held back by six more requests; not proven). A world's loading screen fetches them
  // after the world's own files are in (preloadCrew), so a ride's crew is dressed as it is made.
  function crew(bike) {
    const character = bike.character;
    const id = bike.model;
    const known = BIKE_MODELS[id] || ROAD[id];
    if (!character || !known) return false;
    const attempt = () => apart(() => {
      try {
        const model = arrived.get(known.far);
        const level = model.levels[0];
        const group = bike.bikeGroup;
        const made = new Map();
        const finish = (source) => {
          if (!made.has(source.name)) made.set(source.name, crewFinish(source));
          return made.get(source.name);
        };
        const fresh = new THREE.Group();
        const body = part(model, "body", finish, fresh);
        const rearWheel = part(model, "wheel_rear", finish, fresh);
        const frontWheel = part(model, "wheel_front", finish, fresh);
        if (level.meshes.has("luggage") && known.luggage) part(model, "luggage", finish, fresh);
        const lens = bike.brakeLight.material.clone();
        lens.vertexColors = true;
        const brakeLight = part(model, "brake_light", () => lens, fresh);
        const outfit = Vehicle.outfitOf(character);
        const kit = outfit ? outfit.kit : character.kit;
        const spec = pose(Vehicle.riderSpec({ ...Vehicle.BIKES[known.kind].seat, ...kit }, character, id), id, level);
        const seated = seat(spec, level, arrived.get(RIDER_FAR));
        const visorMaterial = seated.visor && seated.visor.material;
        merge(fresh, new Set([made.get("paint"), lens].filter(Boolean)));
        // (the helmet first, on a material of its own: Effects.coat lacquers it, and shared it made the clothes shine)
        merge(seated.helmet, new Set([visorMaterial].filter(Boolean)));
        merge(seated.rider, new Set([visorMaterial].filter(Boolean)));
        if (visorMaterial) seated.visor = meshOf(seated.helmet, visorMaterial);
        const frame = made.has("paint") && meshOf(body, made.get("paint"));
        if (!frame) throw new Error("crew bike has no painted part");
        seated.rider.position.set(0, spec.y, spec.z);
        rearWheel.rotation.copy(bike.rearWheel.rotation);
        frontWheel.rotation.copy(bike.frontWheel.rotation);

        for (const child of [...group.children]) {
          group.remove(child);
          child.traverse((object) => {
            if (!object.isMesh) return;
            object.geometry.dispose();
            object.material.dispose();
          });
        }
        group.add(...fresh.children, seated.rider);
        if (typeof ModelFade !== "undefined") ModelFade.dress(group);
        Object.assign(bike, {
          frame, rearWheel, frontWheel, brakeLight,
          rider: seated.rider, helmet: seated.helmet, visor: seated.visor, arms: seated.arms, legs: seated.legs,
          riderBasePos: seated.rider.position.clone(),
          // (its shape's lean: the stop scene stands it upright, js/world/stopscene.js)
          riderSpec: spec,
          // The bar of a crew bike does not turn: Vehicle.holdRider reads a rig at rest
          steerRig: { turn: new THREE.Quaternion(), point: new THREE.Vector3() },
          modelled: true,
        });
        return true;
      } catch (error) {
        console.error(`BikeModels: ${character.id} keeps the procedural bike:`, error);
        return false;
      }
    });
    if (arrived.has(known.far) && arrived.has(RIDER_FAR)) return attempt();
    return Promise.all([load(known.far), load(RIDER_FAR)]).then(() => {
      if (!bike.bikeGroup.parent) return false;
      if (bike.wheelRotation) {
        bike.modelWaiting = attempt;
        return false;
      }
      return attempt();
    }).catch((error) => {
      console.error(`BikeModels: ${character.id} keeps the procedural bike:`, error);
      return false;
    });
  }

  // A bike standing with nobody on it (js/world/carpark.js, a stop's own `bikes`), as one geometry in its far file's
  // colours, on the ground at its own middle and leaned onto its side stand. `extra`: `box` a hard case with a bright lid
  // behind the seat, `helmet` the colour of a helmet left on the seat. A promise
  const stood = new Map();
  const STAND_LEAN = 0.17;
  function parked(id, extra = {}) {
    const key = `${id}|${extra.box ? 1 : 0}|${extra.helmet ?? ""}`;
    if (stood.has(key)) return stood.get(key);
    const known = BIKE_MODELS[id] || ROAD[id];
    const made = Promise.all([load(known.far), extra.helmet === undefined ? null : load(RIDER_FAR)]).then(([model, riders]) => apart(() => {
      const level = model.levels[0], lean = new THREE.Matrix4().makeRotationZ(-STAND_LEAN * Vehicle.LEFT), pieces = [];
      const plain = (hex, roughness, metalness) => ({ name: "bag", color: new THREE.Color(hex), roughness, metalness, transparent: false });
      for (const name of ["body", "wheel_rear", "wheel_front", "brake_light", ...(known.luggage ? ["luggage"] : [])]) {
        for (const { geometry, material } of level.meshes.get(name) || []) pieces.push({ geometry, material, matrix: lean.clone().multiply(new THREE.Matrix4().setPosition(level.places.get(name))) });
      }
      const block = (w, h, l, x, y, z, material, turn = null) => {
        const matrix = turn ? turn.clone().setPosition(x, y, z) : new THREE.Matrix4().makeTranslation(x, y, z);
        pieces.push({ geometry: new THREE.BoxGeometry(w, h, l), material, matrix: lean.clone().multiply(matrix) });
      };
      const seat = level.places.get("seat") || new THREE.Vector3(0, 0.82, -0.2);
      if (extra.box) {
        block(0.44, 0.28, 0.38, 0, seat.y + 0.2, seat.z - 0.66, plain(0x17181a, 0.7, 0));
        block(0.45, 0.05, 0.39, 0, seat.y + 0.365, seat.z - 0.66, plain(0xb9bcc0, 0.35, 0.8));
      }
      if (riders) {
        const parts = riders.meshes.get("helmet") || [];
        let low = Infinity;
        for (const { geometry } of parts) { geometry.computeBoundingBox(); low = Math.min(low, geometry.boundingBox.min.y); }
        for (const { geometry, material } of parts) pieces.push({ geometry, material: /visor/.test(material.name) ? plain(0x0e1218, 0.1, 0.4) : plain(material.name === "helmet" ? extra.helmet : 0x1a1b1e, 0.2, 0.3), matrix: lean.clone().multiply(new THREE.Matrix4().makeTranslation(0, seat.y + 0.01 - low, seat.z - 0.22)) });
      }
      // (the stand: from under the engine to the ground on the left, where the lean puts the ground)
      const foot = 0.26 * Vehicle.LEFT, top = new THREE.Vector3(0.09 * Vehicle.LEFT, 0.3, 0.02).applyMatrix4(lean), end = new THREE.Vector3(foot, 0.01, 0.08), line = end.clone().sub(top);
      pieces.push({ geometry: new THREE.BoxGeometry(0.025, line.length(), 0.025), material: plain(0x2a2b2e, 0.6, 0.5), matrix: new THREE.Matrix4().compose(top.clone().add(end).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.normalize()), new THREE.Vector3(1, 1, 1)) });
      const geometry = CarModels.mergeGeometry(pieces);
      geometry.userData.shared = true;
      geometry.computeBoundingSphere();
      return geometry;
    }));
    stood.set(key, made);
    return made;
  }

  // A bike standing with nobody on it, for a lens close to it (StopFilm.rest): its own file's first level, on the ground at
  // its own middle and leaned onto its side stand. The materials are its own, the shapes the file's. A promise of a group
  function fine(id) {
    return load(entry(id).file).then(model => apart(() => {
      const level = model.levels[0], group = new THREE.Group(), lean = new THREE.Group(), made = new Map();
      const finish = (source) => {
        if (!made.has(source.name)) made.set(source.name, Object.assign(source.clone(), { vertexColors: true }));
        return made.get(source.name);
      };
      for (const name of level.meshes.keys()) if (name !== "luggage") lean.add(node(level, name, finish));
      const steel = new THREE.MeshStandardMaterial({ color: 0x2a2b2e, roughness: 0.6, metalness: 0.5 }), side = Vehicle.LEFT;
      const top = new THREE.Vector3(0.09 * side, 0.3, 0.02), end = new THREE.Vector3(0.26 * side, 0.01, 0.08).applyAxisAngle(new THREE.Vector3(0, 0, 1), STAND_LEAN * side), line = end.clone().sub(top);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, line.length(), 10), steel);
      leg.position.copy(top).add(end).multiplyScalar(0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), line.normalize());
      leg.castShadow = true;
      leg.name = "fine-stand";
      lean.add(leg);
      lean.rotation.z = -STAND_LEAN * side;
      group.add(lean);
      group.name = "fine-bike";
      group.userData.free = () => { for (const material of made.values()) material.dispose(); steel.dispose(); leg.geometry.dispose(); };
      return group;
    }));
  }

  return { dress, parked, fine, standIn, crew, crewBike, preload, preloadCrew, file, entry, ROAD, MODELS, BIKES, RIDER, RIDER_FAR, LENGTHS, FAR };
})();
