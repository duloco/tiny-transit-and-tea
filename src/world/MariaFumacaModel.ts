import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const PALETTE = {
  green: 0x446e55,
  crimson: 0x8e3b3a,
  brass: 0xd4a448,
  iron: 0x2d2b2a,
  steel: 0x8b929c,
  wood: 0x7c553b,
  cream: 0xf3ead8,
  glow: 0xffc864,
};

export interface MariaFumacaResult {
  group: THREE.Group;
  chimneyAnchor: THREE.Object3D;
}

export function createMariaFumacaLocomotive(): MariaFumacaResult {
  const g = new THREE.Group();

  const greenMat = new THREE.MeshStandardMaterial({ color: PALETTE.green, roughness: 0.7 });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: PALETTE.crimson, roughness: 0.72 });
  const brassMat = new THREE.MeshStandardMaterial({
    color: PALETTE.brass,
    roughness: 0.3,
    metalness: 0.68,
  });
  const ironMat = new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.8 });
  const steelMat = new THREE.MeshStandardMaterial({
    color: PALETTE.steel,
    roughness: 0.32,
    metalness: 0.65,
  });
  const woodMat = new THREE.MeshStandardMaterial({ color: PALETTE.wood, roughness: 0.88 });
  const creamMat = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.8 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: PALETTE.glow,
    emissiveIntensity: 1.2,
    roughness: 0.28,
  });

  // Elongated iron chassis
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.052, 0.68), ironMat);
  chassis.position.set(0, 0.064, 0.01);
  chassis.castShadow = true;
  g.add(chassis);

  // Side running boards (passadiços) with brass edge trim
  for (const side of [-1, 1]) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.016, 0.4), woodMat);
    board.position.set(side * 0.135, 0.115, 0.04);
    board.castShadow = true;
    g.add(board);
  }

  // Front buffer beam + central coupler + grilled cowcatcher (limpa-trilhos)
  const frontBeam = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.038, 0.042), crimsonMat);
  frontBeam.position.set(0, 0.082, 0.345);
  g.add(frontBeam);

  const coupler = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.042, 0.055), ironMat);
  coupler.position.set(0, 0.072, 0.372);
  g.add(coupler);

  const catcherGroup = new THREE.Group();
  catcherGroup.position.set(0, 0.044, 0.362);
  // Central prow spine linking beam down to sharp front V-tip
  const prowSpine = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.068, 0.022), crimsonMat);
  prowSpine.position.set(0, -0.002, 0.042);
  prowSpine.rotation.x = -0.62;
  prowSpine.castShadow = true;
  catcherGroup.add(prowSpine);

  for (const side of [-1, 1]) {
    // Lower V-shaped prow frame converging forward at center (+Z)
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.016, 0.02), crimsonMat);
    barBase.position.set(side * 0.066, -0.022, 0.024);
    barBase.rotation.y = side * 0.44;
    barBase.castShadow = true;
    catcherGroup.add(barBase);

    // Upper support rail directly under the buffer beam
    const barTop = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.012, 0.016), crimsonMat);
    barTop.position.set(side * 0.068, 0.02, -0.008);
    catcherGroup.add(barTop);

    // Tapered diagonal pilot slats sloping cleanly from beam down to the forward V-frame
    for (let k = 0; k < 4; k++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.062, 0.014), crimsonMat);
      const frac = (k + 0.5) / 4;
      const barZ = (1 - frac) * 0.056; // +0.056 at center tip -> 0 at outer corner
      slat.position.set(side * frac * 0.125, -0.002, barZ * 0.5);
      slat.rotation.x = -Math.atan2(barZ + 0.012, 0.044);
      slat.castShadow = true;
      catcherGroup.add(slat);
    }
  }
  g.add(catcherGroup);

  // Front smokebox (charcoal)
  const smokebox = new THREE.Mesh(new THREE.CylinderGeometry(0.106, 0.106, 0.135, 14), ironMat);
  smokebox.rotation.x = Math.PI / 2;
  smokebox.position.set(0, 0.19, 0.255);
  smokebox.castShadow = true;
  g.add(smokebox);

  // Smokebox circular front door + brass ring + center latch
  const door = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.022, 14), ironMat);
  door.rotation.x = Math.PI / 2;
  door.position.set(0, 0.19, 0.326);
  g.add(door);

  const doorRing = new THREE.Mesh(new THREE.TorusGeometry(0.076, 0.008, 6, 16), brassMat);
  doorRing.position.set(0, 0.19, 0.328);
  g.add(doorRing);

  const doorKnob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), brassMat);
  doorKnob.position.set(0, 0.19, 0.342);
  g.add(doorKnob);

  // Crisp smokebox door hinge straps & brass crossbar handle
  for (const hy of [0.165, 0.215]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.009, 0.008), brassMat);
    strap.position.set(-0.042, hy, 0.336);
    g.add(strap);
  }
  const latchBar = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.042, 0.008), brassMat);
  latchBar.position.set(0, 0.19, 0.348);
  latchBar.rotation.z = 0.35;
  g.add(latchBar);

  // Main elongated boiler (forest green)
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.103, 0.103, 0.305, 14), greenMat);
  boiler.rotation.x = Math.PI / 2;
  boiler.position.set(0, 0.19, 0.035);
  boiler.castShadow = true;
  g.add(boiler);

  // 4 brass boiler bands
  for (const bz of [-0.08, -0.005, 0.07, 0.145]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.107, 0.107, 0.014, 14), brassMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, 0.19, bz);
    g.add(band);
  }

  // Side brass handrails along the boiler with bolted mounting stanchions
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.34, 6), brassMat);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(side * 0.118, 0.225, 0.06);
    g.add(rail);
    for (const pz of [-0.08, 0.06, 0.20]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.01, 0.01), brassMat);
      post.position.set(side * 0.106, 0.225, pz);
      g.add(post);
    }
  }

  // Flared smokestack
  const stackBase = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.038, 0.115, 10), ironMat);
  stackBase.position.set(0, 0.315, 0.255);
  stackBase.castShadow = true;
  g.add(stackBase);

  const stackRim = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.036, 10), ironMat);
  stackRim.position.set(0, 0.382, 0.255);
  stackRim.castShadow = true;
  g.add(stackRim);

  const chimneyAnchor = new THREE.Object3D();
  chimneyAnchor.position.set(0, 0.405, 0.255);
  g.add(chimneyAnchor);

  // Brass bell on yoke
  const bell = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.044, 8), brassMat);
  bell.position.set(0, 0.31, 0.155);
  g.add(bell);

  // Green & brass steam dome + tall brass dome
  const steamDome = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.065, 10), greenMat);
  steamDome.position.set(0, 0.305, 0.065);
  g.add(steamDome);
  const steamCap = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 6), brassMat);
  steamCap.position.set(0, 0.336, 0.065);
  g.add(steamCap);

  const brassDome = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.08, 10), brassMat);
  brassDome.position.set(0, 0.31, -0.04);
  g.add(brassDome);
  const brassCap = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 6), brassMat);
  brassCap.position.set(0, 0.348, -0.04);
  g.add(brassCap);

  // Front headlamp with bracket & chimney cap
  const lampBracket = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.018, 0.055), ironMat);
  lampBracket.position.set(0, 0.265, 0.32);
  g.add(lampBracket);

  const lampBody = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.075, 0.064), brassMat);
  lampBody.position.set(0, 0.31, 0.325);
  lampBody.castShadow = true;
  g.add(lampBody);

  const lampCap = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.028, 4), brassMat);
  lampCap.rotation.y = Math.PI / 4;
  lampCap.position.set(0, 0.36, 0.325);
  g.add(lampCap);

  const lampLens = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.016, 10), glowMat);
  lampLens.rotation.x = Math.PI / 2;
  lampLens.position.set(0, 0.31, 0.358);
  g.add(lampLens);

  // Driver's Cab (crimson with cream trim, arched windows, flower boxes & overhanging roof)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.215, 0.21), crimsonMat);
  cab.position.set(0, 0.2, -0.22);
  cab.castShadow = true;
  g.add(cab);

  const cabLowerTrim = new THREE.Mesh(new THREE.BoxGeometry(0.292, 0.02, 0.22), brassMat);
  cabLowerTrim.position.set(0, 0.1, -0.22);
  g.add(cabLowerTrim);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.325, 0.032, 0.255), ironMat);
  roof.position.set(0, 0.322, -0.225);
  roof.castShadow = true;
  g.add(roof);

  const roofVent = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.12), ironMat);
  roofVent.position.set(0, 0.344, -0.22);
  g.add(roofVent);

  for (const side of [-1, 1]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.105, 0.115), creamMat);
    frame.position.set(side * 0.142, 0.222, -0.22);
    g.add(frame);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.078, 0.088), glowMat);
    glass.position.set(side * 0.144, 0.222, -0.22);
    g.add(glass);

    const flowerBox = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.032, 0.095), woodMat);
    flowerBox.position.set(side * 0.152, 0.155, -0.22);
    g.add(flowerBox);
  }

  // Side steam cylinders & piston/connecting rods
  for (const side of [-1, 1]) {
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.11, 10), greenMat);
    cyl.rotation.x = Math.PI / 2;
    cyl.position.set(side * 0.148, 0.085, 0.235);
    g.add(cyl);

    const cylCap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.014, 10), brassMat);
    cylCap.rotation.x = Math.PI / 2;
    cylCap.position.set(side * 0.148, 0.085, 0.292);
    g.add(cylCap);

    const rod = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.02, 0.33), steelMat);
    rod.position.set(side * 0.166, 0.054, 0.025);
    g.add(rod);
  }

  // 2 small front pilot wheel pairs + 3 crimson drive wheel pairs
  for (const wz of [0.275, 0.195]) {
    addWheelPair(g, wz, 0.032, crimsonMat, steelMat);
  }
  for (const wz of [0.08, -0.02, -0.12]) {
    addWheelPair(g, wz, 0.052, crimsonMat, brassMat);
  }

  return { group: g, chimneyAnchor };
}

export function createCoalTender(): THREE.Group {
  const g = new THREE.Group();

  const greenMat = new THREE.MeshStandardMaterial({ color: PALETTE.green, roughness: 0.74 });
  const woodMat = new THREE.MeshStandardMaterial({ color: PALETTE.wood, roughness: 0.88 });
  const ironMat = new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.85 });
  const brassMat = new THREE.MeshStandardMaterial({
    color: PALETTE.brass,
    roughness: 0.35,
    metalness: 0.6,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: PALETTE.glow,
    emissiveIntensity: 1.0,
  });
  const coalMats = [
    new THREE.MeshStandardMaterial({ color: 0x1e1d1f, roughness: 0.88, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x2b292c, roughness: 0.85, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x383539, roughness: 0.82, flatShading: true }),
  ];

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.42), ironMat);
  chassis.position.y = 0.065;
  chassis.castShadow = true;
  g.add(chassis);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.145, 0.38), greenMat);
  body.position.y = 0.158;
  body.castShadow = true;
  g.add(body);

  // Wood side ribs & top rim
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.275, 0.025, 0.4), woodMat);
  rim.position.y = 0.235;
  g.add(rim);

  for (const rz of [-0.12, 0, 0.12]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.14, 0.022), woodMat);
    rib.position.set(0, 0.16, rz);
    g.add(rib);
  }

  // Mounted tender side lanterns with iron brackets & brass caps
  for (const side of [-1, 1]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.01, 0.022), ironMat);
    bracket.position.set(side * 0.132, 0.145, 0.14);
    g.add(bracket);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.018, 4), brassMat);
    cap.rotation.y = Math.PI / 4;
    cap.position.set(side * 0.138, 0.188, 0.14);
    g.add(cap);
    const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.032, 0.024), glowMat);
    lantern.position.set(side * 0.138, 0.165, 0.14);
    g.add(lantern);
  }

  // Dark coal bed mound + dense faceted low-poly coal chunks (merged per material)
  const coalBed = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.045, 0.33), coalMats[0]);
  coalBed.position.set(0, 0.228, 0);
  g.add(coalBed);

  const coalBuckets: THREE.BufferGeometry[][] = [[], [], []];
  for (let i = 0; i < 28; i++) {
    const row = Math.floor(i / 4);
    const col = i % 4;
    const z = -0.13 + row * 0.043 + ((i % 3) - 1) * 0.008;
    const x = -0.072 + col * 0.048 + ((i % 2) - 0.5) * 0.01;
    const centerBias = 1 - Math.hypot(x / 0.11, z / 0.16) * 0.45;
    const y = 0.242 + Math.max(0, centerBias) * 0.032;
    const r = 0.026 + ((i * 7) % 5) * 0.0045;

    const geo: THREE.BufferGeometry =
      i % 2 === 0 ? new THREE.DodecahedronGeometry(r, 0) : new THREE.OctahedronGeometry(r, 0);
    geo.rotateX(i * 0.7);
    geo.rotateY(i * 1.1);
    geo.rotateZ(i * 0.4);
    geo.translate(x, y, z);
    coalBuckets[i % coalMats.length].push(geo);
  }
  for (let b = 0; b < coalBuckets.length; b++) {
    if (coalBuckets[b].length === 0) continue;
    const merged = mergeGeometries(coalBuckets[b], false);
    for (const cg of coalBuckets[b]) cg.dispose();
    if (merged) {
      const coalMesh = new THREE.Mesh(merged, coalMats[b]);
      coalMesh.castShadow = true;
      g.add(coalMesh);
    }
  }

  addWheelPair(g, 0.125, 0.045, ironMat, brassMat);
  addWheelPair(g, -0.125, 0.045, ironMat, brassMat);

  return g;
}

export function createTeaCarriage(bodyColor: number, trimColor: number): THREE.Group {
  const g = new THREE.Group();

  const ironMat = new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.85 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.76 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.82 });
  const brassMat = new THREE.MeshStandardMaterial({
    color: PALETTE.brass,
    roughness: 0.35,
    metalness: 0.6,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: PALETTE.glow,
    emissiveIntensity: 0.85,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.05, 0.46), ironMat);
  chassis.position.y = 0.065;
  chassis.castShadow = true;
  g.add(chassis);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.19, 0.4), bodyMat);
  body.position.y = 0.185;
  body.castShadow = true;
  g.add(body);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.04, 0.44), ironMat);
  roof.position.y = 0.295;
  roof.castShadow = true;
  g.add(roof);

  const clerestory = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.32), trimMat);
  clerestory.position.y = 0.325;
  g.add(clerestory);

  // Dark roof cap trim & 2 brass roof ventilators
  const clCap = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.01, 0.335), ironMat);
  clCap.position.y = 0.342;
  g.add(clCap);
  for (const vz of [-0.085, 0.085]) {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.026, 7), brassMat);
    vent.position.set(0, 0.358, vz);
    g.add(vent);
  }

  for (const wz of [-0.11, 0, 0.11]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.258, 0.082, 0.072), trimMat);
    frame.position.set(0, 0.2, wz);
    g.add(frame);

    const win = new THREE.Mesh(new THREE.BoxGeometry(0.264, 0.06, 0.05), glowMat);
    win.position.set(0, 0.2, wz);
    g.add(win);
  }

  addWheelPair(g, 0.135, 0.045, ironMat, brassMat);
  addWheelPair(g, -0.135, 0.045, ironMat, brassMat);

  return g;
}

/**
 * Cozy Illuminated Dining Carriage (Vagão-Restaurante Iluminado):
 * Deep teal-green body, tall panoramic amber windows, brass window trims,
 * glowing clerestory transom strip & 3 brass roof ventilators.
 */
export function createDiningCarriage(): THREE.Group {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.6, metalness: 0.4 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x264e4b, roughness: 0.68 });
  const creamMat = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.72 });
  const brassMat = new THREE.MeshStandardMaterial({ color: PALETTE.brass, roughness: 0.35, metalness: 0.62 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfff0be,
    emissive: 0xffb84d,
    emissiveIntensity: 1.15,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.05, 0.48), ironMat);
  chassis.position.y = 0.065;
  chassis.castShadow = true;
  g.add(chassis);

  const body = new THREE.Mesh(new THREE.BoxGeometry(0.255, 0.195, 0.43), bodyMat);
  body.position.y = 0.188;
  body.castShadow = true;
  g.add(body);

  // Brass mid-waist stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.264, 0.014, 0.436), brassMat);
  stripe.position.y = 0.145;
  g.add(stripe);

  // Tall panoramic glowing dining windows (3 wide bays each side)
  for (const wz of [-0.125, 0, 0.125]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.264, 0.104, 0.098), creamMat);
    frame.position.set(0, 0.21, wz);
    g.add(frame);

    const win = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.082, 0.078), glowMat);
    win.position.set(0, 0.21, wz);
    g.add(win);

    // Subtle brass mullion bar in the middle of each dining window
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.274, 0.084, 0.008), brassMat);
    bar.position.set(0, 0.21, wz);
    g.add(bar);
  }

  // Overhanging roof with glowing amber clerestory transom & 3 brass vents
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.292, 0.036, 0.46), ironMat);
  roof.position.y = 0.30;
  roof.castShadow = true;
  g.add(roof);

  const clBase = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.032, 0.35), bodyMat);
  clBase.position.y = 0.332;
  g.add(clBase);

  const clGlow = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.014, 0.30), glowMat);
  clGlow.position.y = 0.332;
  g.add(clGlow);

  const clCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.012, 0.365), ironMat);
  clCap.position.y = 0.352;
  g.add(clCap);

  for (const vz of [-0.11, 0, 0.11]) {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.026, 7), brassMat);
    vent.position.set(0, 0.368, vz);
    g.add(vent);
  }

  addWheelPair(g, 0.14, 0.045, ironMat, brassMat);
  addWheelPair(g, -0.14, 0.045, ironMat, brassMat);

  return g;
}

/**
 * Cozy Lavender & Flower Flatbed Carriage (Vagão de Lavanda / Flores):
 * Open wooden garden deck with slatted cream railings, overflowing lavender rows,
 * golden/pink flower beds, and 2 warm corner brass lanterns.
 */
export function createFlowerCarriage(): THREE.Group {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.62, metalness: 0.4 });
  const woodMat = new THREE.MeshStandardMaterial({ color: PALETTE.wood, roughness: 0.85 });
  const creamMat = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.78 });
  const brassMat = new THREE.MeshStandardMaterial({ color: PALETTE.brass, roughness: 0.35, metalness: 0.6 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x5d4330, roughness: 0.94 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x628c4b, roughness: 0.86, flatShading: true });
  const lavA = new THREE.MeshStandardMaterial({ color: 0x8f74c2, roughness: 0.84, flatShading: true });
  const lavB = new THREE.MeshStandardMaterial({ color: 0xb199de, roughness: 0.82, flatShading: true });
  const pinkMat = new THREE.MeshStandardMaterial({ color: 0xe88ba3, roughness: 0.82, flatShading: true });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf0be4b, roughness: 0.82, flatShading: true });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: PALETTE.glow,
    emissiveIntensity: 0.95,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.048, 0.48), ironMat);
  chassis.position.y = 0.064;
  chassis.castShadow = true;
  g.add(chassis);

  // Wooden garden flatbed deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.275, 0.024, 0.44), woodMat);
  deck.position.y = 0.098;
  deck.castShadow = true;
  g.add(deck);

  // Low cream-and-wood planter box walls & corner posts
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.068, 0.40), creamMat);
    wall.position.set(side * 0.125, 0.144, 0);
    g.add(wall);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.014, 0.42), woodMat);
    rail.position.set(side * 0.125, 0.184, 0);
    g.add(rail);
  }
  for (const ez of [-0.20, 0.20]) {
    const endWall = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.068, 0.02), creamMat);
    endWall.position.set(0, 0.144, ez);
    g.add(endWall);
    const endRail = new THREE.Mesh(new THREE.BoxGeometry(0.272, 0.014, 0.026), woodMat);
    endRail.position.set(0, 0.184, ez);
    g.add(endRail);
  }

  // Soil bed inside the flatbed
  const soil = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.032, 0.37), soilMat);
  soil.position.y = 0.132;
  g.add(soil);

  // Lush lavender rows + golden/pink wildflower accents
  const leafGeo = new THREE.IcosahedronGeometry(0.044, 0);
  const bloomGeo = new THREE.ConeGeometry(0.024, 0.092, 5);
  const puffGeo = new THREE.DodecahedronGeometry(0.03, 0);
  for (let row = 0; row < 3; row++) {
    const rx = (row - 1) * 0.072;
    for (let i = 0; i < 6; i++) {
      const rz = -0.145 + i * 0.058;
      const foliage = new THREE.Mesh(leafGeo, leafMat);
      foliage.position.set(rx, 0.165, rz);
      foliage.scale.set(1.0, 0.72, 1.0);
      g.add(foliage);

      if (row === 1) {
        const isGold = i % 2 === 0;
        const accent = new THREE.Mesh(puffGeo, isGold ? goldMat : pinkMat);
        accent.position.set(rx, 0.215 + (i % 2) * 0.016, rz);
        g.add(accent);
      } else {
        const stalk = new THREE.Mesh(bloomGeo, (i + row) % 2 === 0 ? lavA : lavB);
        stalk.position.set(rx + ((i % 2) - 0.5) * 0.012, 0.228, rz);
        stalk.rotation.z = ((i % 3) - 1) * 0.16;
        stalk.castShadow = true;
        g.add(stalk);
      }
    }
  }

  // Two cute brass corner lanterns on the front edge (+Z)
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.095, 0.018), brassMat);
    post.position.set(side * 0.125, 0.19, 0.20);
    g.add(post);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.034, 0.028), glowMat);
    bulb.position.set(side * 0.125, 0.245, 0.20);
    g.add(bulb);
  }

  addWheelPair(g, 0.14, 0.045, ironMat, brassMat);
  addWheelPair(g, -0.14, 0.045, ironMat, brassMat);

  return g;
}

/**
 * Cozy Mail / Postal Carriage (Vagão de Correio):
 * Classic warm ochre & crimson postal coach, double sliding cargo doors,
 * brass envelope emblem, rear mail-sorting veranda with leather sacks, and red tail lantern.
 */
export function createMailCarriage(): THREE.Group {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({ color: PALETTE.iron, roughness: 0.6, metalness: 0.4 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xc9923a, roughness: 0.72 });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: PALETTE.crimson, roughness: 0.7 });
  const creamMat = new THREE.MeshStandardMaterial({ color: PALETTE.cream, roughness: 0.78 });
  const woodMat = new THREE.MeshStandardMaterial({ color: PALETTE.wood, roughness: 0.85 });
  const sackMat = new THREE.MeshStandardMaterial({ color: 0x9b6b43, roughness: 0.9, flatShading: true });
  const brassMat = new THREE.MeshStandardMaterial({ color: PALETTE.brass, roughness: 0.35, metalness: 0.62 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: PALETTE.glow,
    emissiveIntensity: 0.9,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff6b5a,
    emissive: 0xd93828,
    emissiveIntensity: 1.25,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.05, 0.48), ironMat);
  chassis.position.y = 0.065;
  chassis.castShadow = true;
  g.add(chassis);

  // Main postal body shifted slightly forward so rear has a cozy open mail deck
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.252, 0.19, 0.34), bodyMat);
  body.position.set(0, 0.185, 0.05);
  body.castShadow = true;
  g.add(body);

  // Crimson lower skirt band
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.346), crimsonMat);
  skirt.position.set(0, 0.118, 0.05);
  g.add(skirt);

  // Brass side sliding cargo door frame + small cream envelope plaque emblem
  for (const side of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.145, 0.11), crimsonMat);
    door.position.set(side * 0.128, 0.18, 0.05);
    g.add(door);
    const doorBar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.012, 0.15), brassMat);
    doorBar.position.set(side * 0.13, 0.258, 0.05);
    g.add(doorBar);
    // Miniature envelope emblem on forward flank
    const env = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.036, 0.056), creamMat);
    env.position.set(side * 0.13, 0.195, 0.16);
    g.add(env);
    // Small glowing sorting window on rear flank
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.054, 0.052), glowMat);
    win.position.set(side * 0.13, 0.205, -0.065);
    g.add(win);
  }

  // Open rear postal deck with stacked leather mail sacks & wooden parcel crate
  const deckRail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.05, 0.018), woodMat);
  deckRail.position.set(0, 0.135, -0.22);
  g.add(deckRail);
  for (const sx of [-0.12, 0.12]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.16, 0.018), brassMat);
    post.position.set(sx, 0.17, -0.22);
    g.add(post);
  }
  const sackA = new THREE.Mesh(new THREE.DodecahedronGeometry(0.042, 0), sackMat);
  sackA.position.set(-0.06, 0.125, -0.17);
  sackA.scale.set(1.0, 0.9, 1.15);
  g.add(sackA);
  const sackB = new THREE.Mesh(new THREE.DodecahedronGeometry(0.036, 0), sackMat);
  sackB.position.set(-0.01, 0.12, -0.15);
  g.add(sackB);
  const parcel = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.064, 0.068), woodMat);
  parcel.position.set(0.065, 0.122, -0.17);
  parcel.rotation.y = 0.22;
  g.add(parcel);

  // Overhanging roof covering both coach & rear postal deck
  const roof = new THREE.Mesh(new THREE.BoxGeometry(0.292, 0.036, 0.45), ironMat);
  roof.position.set(0, 0.298, 0.0);
  roof.castShadow = true;
  g.add(roof);

  const cl = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.028, 0.28), crimsonMat);
  cl.position.set(0, 0.326, 0.04);
  g.add(cl);

  const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.015, 0.026, 7), brassMat);
  vent.position.set(0, 0.352, 0.04);
  g.add(vent);

  // Classic glowing red tail marker lantern on the rear edge (-Z)
  const tailCap = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.02, 4), brassMat);
  tailCap.rotation.y = Math.PI / 4;
  tailCap.position.set(0, 0.196, -0.232);
  g.add(tailCap);
  const tailBulb = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.032, 0.028), tailMat);
  tailBulb.position.set(0, 0.17, -0.232);
  g.add(tailBulb);

  addWheelPair(g, 0.14, 0.045, ironMat, brassMat);
  addWheelPair(g, -0.14, 0.045, ironMat, brassMat);

  return g;
}

function addWheelPair(
  group: THREE.Group,
  z: number,
  radius: number,
  rimMat: THREE.Material,
  hubMat: THREE.Material,
): void {
  const wheelGeo = new THREE.CylinderGeometry(radius, radius, 0.032, 10);
  wheelGeo.rotateZ(Math.PI / 2);

  const hubGeo = new THREE.CylinderGeometry(radius * 0.42, radius * 0.42, 0.038, 8);
  hubGeo.rotateZ(Math.PI / 2);

  for (const sx of [-0.145, 0.145]) {
    const w = new THREE.Mesh(wheelGeo, rimMat);
    w.position.set(sx, radius, z);
    w.castShadow = true;
    const h = new THREE.Mesh(hubGeo, hubMat);
    h.position.set(sx, radius, z);
    group.add(w, h);
  }
}
